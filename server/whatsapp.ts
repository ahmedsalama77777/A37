import makeWASocket, {
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
  type WASocket,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import QRCode from 'qrcode';
import {
  formatLocalEgyptPhone,
  normalizeEgyptPhone,
  parseBotCommand,
  resolveSenderRole,
  shouldBotRespondInChat,
  stripBotMention,
  toWhatsAppJid,
} from '../src/bot/logic';
import type {
  ActivityLogEntry,
  BotConfig,
  BotRole,
  RoleCommandResult,
  WhatsAppConnectionState,
} from '../src/bot/types';
import { GeminiBotService } from './gemini';
import { getAuthDirPath, loadLogs, saveConfig, saveLogs, wipeAuthDir } from './storage';

const silentLogger = pino({ level: 'silent' });

export class SadoukiyaBotManager {
  private sock: WASocket | null = null;
  private config: BotConfig;
  private gemini: GeminiBotService;
  private logs: ActivityLogEntry[];

  private state: WhatsAppConnectionState = 'disconnected';
  private connectedPhone: string | null = null;
  private connectedAt: string | null = null;
  private qrDataUrl: string | null = null;
  private pairingCode: string | null = null;
  private lastError: string | null = null;
  private reconnectAttempts = 0;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private isStarting = false;
  private manualStop = false;

  // Keep-alive scheduler
  private keepAliveTimer: NodeJS.Timeout | null = null;
  private nextPingAt: string | null = null;
  private lastPingAt: string | null = null;
  private lastPingStatus: 'ok' | 'skipped' | 'error' | null = null;
  private lastPingDetail: string | null = null;
  private totalPingsSent = 0;

  private startedAt = new Date().toISOString();
  private startedAtMs = Date.now();

  constructor(initialConfig: BotConfig, gemini: GeminiBotService) {
    this.config = initialConfig;
    this.gemini = gemini;
    this.logs = loadLogs();
    this.scheduleNextKeepAlive();
    this.addLog({
      type: 'system',
      summary: `تم تشغيل خادم ${this.config.botName} بنجاح — نبض كل ${this.config.keepAliveIntervalMinutes} دقائق لرقم ${formatLocalEgyptPhone(this.config.keepAliveTargetNumber)}`,
      status: 'ok',
    });
  }

  public getConfig(): BotConfig {
    return this.config;
  }

  public updateConfig(next: BotConfig): BotConfig {
    const intervalChanged =
      next.keepAliveIntervalMinutes !== this.config.keepAliveIntervalMinutes ||
      next.keepAliveEnabled !== this.config.keepAliveEnabled;
    this.config = saveConfig(next);
    if (intervalChanged) {
      this.scheduleNextKeepAlive();
    }
    this.addLog({
      type: 'system',
      summary: `تم حفظ إعدادات البوت (المطور: ${formatLocalEgyptPhone(this.config.developerNumber)} · ${this.config.queenAlias}: ${this.config.queenNumber})`,
      status: 'ok',
    });
    return this.config;
  }

  public resetCycle(): BotConfig {
    this.config = saveConfig({
      ...this.config,
      cycleStartedAt: new Date().toISOString(),
    });
    this.addLog({
      type: 'system',
      summary: `تم تصفير عداد دورة SnapDeploy (${this.config.snapDeployCycleHours} ساعة)`,
      status: 'ok',
    });
    return this.config;
  }

  public addLog(entry: Omit<ActivityLogEntry, 'id' | 'timestamp'>): void {
    const full: ActivityLogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.logs = [full, ...this.logs].slice(0, 80);
    saveLogs(this.logs);
  }

  public clearLogs(): void {
    this.logs = [];
    saveLogs([]);
  }

  public getSnapshot() {
    const mem = process.memoryUsage();
    const uptimeSeconds = Math.floor((Date.now() - this.startedAtMs) / 1000);
    const startMs = Date.parse(this.config.cycleStartedAt);
    const elapsedHours = Math.max(0, (Date.now() - (Number.isFinite(startMs) ? startMs : Date.now())) / 3600000);
    const totalHours = this.config.snapDeployCycleHours;
    const remainingHours = Math.max(0, totalHours - elapsedHours);
    const geminiStatus = this.gemini.getStatus();

    return {
      config: this.config,
      whatsapp: {
        state: this.state,
        connectedPhone: this.connectedPhone,
        qrDataUrl: this.qrDataUrl,
        pairingCode: this.pairingCode,
        lastError: this.lastError,
        reconnectAttempts: this.reconnectAttempts,
        connectedAt: this.connectedAt,
        isBaileysActive: Boolean(this.sock),
      },
      gemini: {
        configured: geminiStatus.configured,
        model: geminiStatus.model,
        lastLatencyMs: geminiStatus.lastLatencyMs,
        totalReplies: geminiStatus.totalReplies,
        lastError: geminiStatus.lastError,
      },
      keepAlive: {
        enabled: this.config.keepAliveEnabled,
        intervalMinutes: this.config.keepAliveIntervalMinutes,
        nextPingAt: this.nextPingAt,
        lastPingAt: this.lastPingAt,
        lastPingStatus: this.lastPingStatus,
        lastPingDetail: this.lastPingDetail,
        totalPingsSent: this.totalPingsSent,
      },
      runtime: {
        startedAt: this.startedAt,
        uptimeSeconds,
        memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
        memoryHeapMb: Math.round(mem.heapUsed / (1024 * 1024)),
        memoryLimitMb: 512,
        isProduction: process.env.NODE_ENV === 'production',
        cycleHoursTotal: totalHours,
        cycleElapsedHours: Number(elapsedHours.toFixed(2)),
        cycleRemainingHours: Number(remainingHours.toFixed(2)),
        cachedChatsCount: geminiStatus.cachedChatsCount,
      },
      recentLogs: this.logs,
    };
  }

  private scheduleNextKeepAlive(): void {
    if (this.keepAliveTimer) {
      clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = null;
    }

    if (!this.config.keepAliveEnabled) {
      this.nextPingAt = null;
      return;
    }

    const intervalMs = Math.max(1, this.config.keepAliveIntervalMinutes) * 60 * 1000;
    this.nextPingAt = new Date(Date.now() + intervalMs).toISOString();

    this.keepAliveTimer = setInterval(() => {
      void this.triggerKeepAlivePing(false);
    }, intervalMs);

    if (typeof this.keepAliveTimer.unref === 'function') {
      this.keepAliveTimer.unref();
    }
  }

  public async triggerKeepAlivePing(manual = false): Promise<{
    sent: boolean;
    status: 'ok' | 'skipped' | 'error';
    detail: string;
  }> {
    const intervalMs = Math.max(1, this.config.keepAliveIntervalMinutes) * 60 * 1000;
    if (this.config.keepAliveEnabled) {
      this.nextPingAt = new Date(Date.now() + intervalMs).toISOString();
    }

    const targetLocal = formatLocalEgyptPhone(this.config.keepAliveTargetNumber);
    const jid = toWhatsAppJid(this.config.keepAliveTargetNumber);
    const dotMessage = this.config.keepAliveMessage || '.';
    this.lastPingAt = new Date().toISOString();

    if (!this.sock || this.state !== 'connected') {
      const detail = `واتساب غير مربوط حالياً — سيتم إرسال "${dotMessage}" إلى ${targetLocal} تلقائياً فور مسح الـ QR.`;
      this.lastPingStatus = 'skipped';
      this.lastPingDetail = detail;
      this.addLog({
        type: 'keepalive',
        summary: manual ? `فحص نبض يدوي: ${detail}` : `تخطي نبض تلقائي (غير مربوط): ${targetLocal}`,
        status: 'warning',
      });
      return { sent: false, status: 'skipped', detail };
    }

    try {
      await this.sock.sendMessage(jid, { text: dotMessage });
      this.totalPingsSent += 1;
      const detail = `تم إرسال "${dotMessage}" بنجاح إلى ${targetLocal} لإبقاء SnapDeploy نشطاً.`;
      this.lastPingStatus = 'ok';
      this.lastPingDetail = detail;
      this.addLog({
        type: 'keepalive',
        sender: targetLocal,
        summary: manual ? `نبض يدوي ناجح ("${dotMessage}") → ${targetLocal}` : `نبض تلقائي ("${dotMessage}") → ${targetLocal}`,
        status: 'ok',
      });
      return { sent: true, status: 'ok', detail };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const detail = `فشل إرسال نقطة النبض إلى ${targetLocal}: ${errMsg}`;
      this.lastPingStatus = 'error';
      this.lastPingDetail = detail;
      this.addLog({
        type: 'keepalive',
        sender: targetLocal,
        summary: detail,
        status: 'error',
      });
      return { sent: false, status: 'error', detail };
    }
  }

  public async startWhatsApp(options?: { requestPairingFor?: string }): Promise<void> {
    if (this.isStarting) return;
    this.manualStop = false;
    this.isStarting = true;
    this.lastError = null;
    this.pairingCode = null;
    this.qrDataUrl = null;
    this.state = 'connecting';

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    // Close any previous socket cleanly
    if (this.sock) {
      try {
        this.sock.ev.removeAllListeners('connection.update');
        this.sock.ev.removeAllListeners('creds.update');
        this.sock.ev.removeAllListeners('messages.upsert');
        this.sock.end(undefined);
      } catch {
        // ignore close error
      }
      this.sock = null;
    }

    try {
      const authDir = getAuthDirPath();
      const { state, saveCreds } = await useMultiFileAuthState(authDir);
      let version: [number, number, number] | undefined;
      try {
        const fetched = await fetchLatestBaileysVersion();
        version = fetched.version;
      } catch {
        // Fallback to Baileys bundled version if GitHub check times out
      }

      const sock = makeWASocket({
        ...(version ? { version } : {}),
        auth: state,
        logger: silentLogger,
        printQRInTerminal: false,
        browser: ['A37 Bot', 'Chrome', '1.0.0'],
        markOnlineOnConnect: false,
        syncFullHistory: false, // Saves significant RAM on 512MB SnapDeploy
        generateHighQualityLinkPreview: false,
      });

      this.sock = sock;

      sock.ev.on('creds.update', () => {
        void saveCreds();
      });

      // If user explicitly requested Pairing Code
      if (options?.requestPairingFor && !sock.authState.creds.registered) {
        const cleanPhone = normalizeEgyptPhone(options.requestPairingFor);
        setTimeout(async () => {
          try {
            if (!this.sock || this.sock !== sock) return;
            const code = await sock.requestPairingCode(cleanPhone);
            this.pairingCode = code;
            this.state = 'pairing_ready';
            this.addLog({
              type: 'connection',
              summary: `تم توليد كود الربط لرقم ${formatLocalEgyptPhone(cleanPhone)}`,
              status: 'ok',
            });
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            this.lastError = `تعذّر توليد كود الربط: ${msg}`;
            this.state = 'error';
            this.addLog({
              type: 'error',
              summary: this.lastError,
              status: 'error',
            });
          }
        }, 1800);
      }

      sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr && !options?.requestPairingFor) {
          try {
            this.qrDataUrl = await QRCode.toDataURL(qr, {
              width: 300,
              margin: 2,
              color: { dark: '#0F172A', light: '#FFFFFF' },
            });
            this.state = 'qr_ready';
            this.addLog({
              type: 'connection',
              summary: `جاهز لمسح QR Code لربط رقم ${formatLocalEgyptPhone(this.config.botNumber)}`,
              status: 'ok',
            });
          } catch (err) {
            this.lastError = err instanceof Error ? err.message : 'فشل توليد صورة QR';
          }
        }

        if (connection === 'open') {
          this.reconnectAttempts = 0;
          this.qrDataUrl = null;
          this.pairingCode = null;
          this.lastError = null;
          this.state = 'connected';
          this.connectedAt = new Date().toISOString();
          const rawId = sock.user?.id ?? '';
          this.connectedPhone = formatLocalEgyptPhone(normalizeEgyptPhone(rawId)) || this.config.botNumber;
          this.addLog({
            type: 'connection',
            sender: this.connectedPhone,
            summary: `تم ربط واتساب بنجاح على رقم ${this.connectedPhone}`,
            status: 'ok',
          });
        }

        if (connection === 'close') {
          const statusCode = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)
            ?.output?.statusCode;
          const isLoggedOut = statusCode === DisconnectReason.loggedOut;

          if (isLoggedOut) {
            this.state = 'logged_out';
            this.connectedPhone = null;
            this.qrDataUrl = null;
            this.pairingCode = null;
            wipeAuthDir();
            this.addLog({
              type: 'connection',
              summary: 'تم تسجيل الخروج من واتساب. امسح QR جديد لإعادة الربط.',
              status: 'warning',
            });
            return;
          }

          this.state = 'disconnected';
          this.lastError =
            (lastDisconnect?.error instanceof Error ? lastDisconnect.error.message : null) ||
            'انقطع الاتصال بواتساب — جاري إعادة المحاولة تلقائياً';

          if (!this.manualStop) {
            this.reconnectAttempts += 1;
            const delayMs = Math.min(30000, 3000 * Math.pow(1.4, Math.min(this.reconnectAttempts, 6)));
            this.addLog({
              type: 'connection',
              summary: `انقطاع مؤقت — إعادة اتصال خلال ${Math.round(delayMs / 1000)} ثانية (محاولة ${this.reconnectAttempts})`,
              status: 'warning',
            });
            this.reconnectTimer = setTimeout(() => {
              void this.startWhatsApp();
            }, delayMs);
            if (typeof this.reconnectTimer.unref === 'function') {
              this.reconnectTimer.unref();
            }
          }
        }
      });

      sock.ev.on('messages.upsert', async (event) => {
        if (event.type !== 'notify') return;
        for (const msg of event.messages) {
          if (!msg.message || !msg.key.remoteJid) continue;
          const remoteJid = msg.key.remoteJid;
          if (remoteJid === 'status@broadcast') continue;

          // Ignore our own outbound messages (except keep-alive self-note ignored)
          if (msg.key.fromMe) continue;

          const imageMsg = msg.message.imageMessage;
          const audioMsg = msg.message.audioMessage;
          const extendedMsg = msg.message.extendedTextMessage;
          const contextInfo =
            extendedMsg?.contextInfo || imageMsg?.contextInfo || audioMsg?.contextInfo || null;
          const isGroup = remoteJid.endsWith('@g.us');

          const rawText =
            msg.message.conversation ||
            extendedMsg?.text ||
            imageMsg?.caption ||
            '';

          if (!rawText.trim() && !imageMsg && !audioMsg) continue;

          // Skip pure keep-alive dot messages
          if (!imageMsg && !audioMsg && rawText.trim() === (this.config.keepAliveMessage || '.')) {
            continue;
          }

          // In WhatsApp groups, respond ONLY when replying to the bot or mentioning the bot
          const botJidOrNumber = sock.user?.id || this.config.botNumber;
          const botLid = (sock.user as { lid?: string } | undefined)?.lid || null;

          if (
            !shouldBotRespondInChat({
              isGroup,
              text: rawText,
              botNumber: botJidOrNumber,
              botName: this.config.botName,
              botLid,
              mentionedJids: contextInfo?.mentionedJid ?? [],
              quotedParticipant: contextInfo?.participant ?? null,
            })
          ) {
            continue;
          }

          const text = isGroup
            ? stripBotMention(rawText, botJidOrNumber, this.config.botName, botLid)
            : rawText;

          const senderJid = msg.key.participant || remoteJid;
          const role = resolveSenderRole(senderJid, this.config);
          const normalizedSender = normalizeEgyptPhone(senderJid);
          const localPhone = formatLocalEgyptPhone(normalizedSender) || normalizedSender || remoteJid;

          // Process each message independently so slow media never blocks quick text chats
          void (async () => {
            try {
              // Show "typing..." immediately while preparing response
              void sock.sendPresenceUpdate('composing', remoteJid).catch(() => {});

              let mediaPayload:
                | { type: 'image' | 'audio'; mimeType: string; data: string }
                | undefined;

              if (imageMsg || audioMsg) {
                const buffer = (await downloadMediaMessage(
                  msg,
                  'buffer',
                  {},
                  { logger: silentLogger, reuploadRequest: sock.updateMediaMessage }
                )) as Buffer;

                const MAX_BYTES = 8 * 1024 * 1024;
                if (buffer && buffer.length > 0 && buffer.length <= MAX_BYTES) {
                  mediaPayload = {
                    type: imageMsg ? 'image' : 'audio',
                    mimeType: (imageMsg?.mimetype || audioMsg?.mimetype || (imageMsg ? 'image/jpeg' : 'audio/ogg'))
                      .split(';')[0]
                      .trim(),
                    data: buffer.toString('base64'),
                  };
                } else if (buffer && buffer.length > MAX_BYTES) {
                  await sock.sendMessage(
                    remoteJid,
                    { text: 'حجم الملف كبير شوية، ابعت صورة أو فويس أقل من 8 ميجا.' },
                    { quoted: msg }
                  );
                  return;
                }
              }

              const response = await this.handleIncomingText({
                chatKey: remoteJid,
                senderLabel: localPhone,
                role,
                text,
                media: mediaPayload,
              });

              if (response) {
                await sock.sendMessage(remoteJid, { text: response }, { quoted: msg });
              }
            } catch (err) {
              const errMsg = err instanceof Error ? err.message : String(err);
              this.addLog({
                type: 'error',
                role,
                sender: localPhone,
                summary: `خطأ أثناء الرد على ${localPhone}: ${errMsg}`,
                status: 'error',
              });
            }
          })();
        }
      });
    } catch (err) {
      this.state = 'error';
      this.lastError = err instanceof Error ? err.message : String(err);
      this.addLog({
        type: 'error',
        summary: `تعذّر بدء جلسة واتساب: ${this.lastError}`,
        status: 'error',
      });
    } finally {
      this.isStarting = false;
    }
  }

  public async logoutWhatsApp(): Promise<void> {
    this.manualStop = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.sock) {
      try {
        await this.sock.logout();
      } catch {
        try {
          this.sock.end(undefined);
        } catch {
          // ignore
        }
      }
      this.sock = null;
    }
    wipeAuthDir();
    this.state = 'disconnected';
    this.connectedPhone = null;
    this.connectedAt = null;
    this.qrDataUrl = null;
    this.pairingCode = null;
    this.lastError = null;
    this.addLog({
      type: 'connection',
      summary: 'تم قطع الاتصال ومسح بيانات جلسة واتساب.',
      status: 'warning',
    });
  }

  /**
   * Execute a command result against live bot state and return final reply text.
   */
  public async executeCommand(cmdResult: RoleCommandResult, chatKey: string): Promise<string> {
    if (cmdResult.action === 'status') {
      const snap = this.getSnapshot();
      const waLabel =
        snap.whatsapp.state === 'connected' ? `متصل (${snap.whatsapp.connectedPhone})` : 'غير مربوط';
      const geminiLabel = snap.gemini.configured ? 'متصل' : 'غير مضبوط';
      return [
        `حالة ${this.config.botName}:`,
        `• واتساب: ${waLabel}`,
        `• Gemini: ${geminiLabel} (${snap.gemini.model})`,
        `• النبض: ${snap.keepAlive.enabled ? `كل ${snap.keepAlive.intervalMinutes} د إلى ${formatLocalEgyptPhone(this.config.keepAliveTargetNumber)}` : 'متوقف'}`,
        `• الذاكرة: ${snap.runtime.memoryRssMb}MB / 512MB`,
        `• المتبقي من دورة ${snap.runtime.cycleHoursTotal}س: ${snap.runtime.cycleRemainingHours} ساعة`,
      ].join('\n');
    }

    if (cmdResult.action === 'ping_now') {
      const result = await this.triggerKeepAlivePing(true);
      return result.detail;
    }

    if (cmdResult.action === 'clear_memory') {
      this.gemini.clearMemory(chatKey);
      return cmdResult.reply || 'تم مسح الذاكرة.';
    }

    if (cmdResult.action === 'keepalive_on') {
      this.updateConfig({ ...this.config, keepAliveEnabled: true });
      return cmdResult.reply || 'تم تشغيل النبض.';
    }

    if (cmdResult.action === 'keepalive_off') {
      this.updateConfig({ ...this.config, keepAliveEnabled: false });
      return cmdResult.reply || 'تم إيقاف النبض.';
    }

    if (cmdResult.action === 'autoreply_on') {
      this.updateConfig({ ...this.config, autoReplyEnabled: true });
      return cmdResult.reply || 'تم تفعيل الرد التلقائي.';
    }

    if (cmdResult.action === 'autoreply_off') {
      this.updateConfig({ ...this.config, autoReplyEnabled: false });
      return cmdResult.reply || 'تم إيقاف الرد التلقائي.';
    }

    if (cmdResult.action === 'set_bot_name' && cmdResult.payload) {
      this.updateConfig({ ...this.config, botName: cmdResult.payload });
      return cmdResult.reply || `تم تغيير اسم البوت إلى ${cmdResult.payload}`;
    }

    if (cmdResult.action === 'set_queen_alias' && cmdResult.payload) {
      this.updateConfig({ ...this.config, queenAlias: cmdResult.payload });
      return cmdResult.reply || `تم تحديث لقبك إلى ${cmdResult.payload}`;
    }

    if (cmdResult.action === 'reset_cycle') {
      this.resetCycle();
      return cmdResult.reply || 'تم تصفير عداد الساعات.';
    }

    return cmdResult.reply || 'تم التنفيذ.';
  }

  public async handleIncomingText(params: {
    chatKey: string;
    senderLabel: string;
    role: BotRole;
    text: string;
    media?: {
      type: 'image' | 'audio';
      mimeType: string;
      data: string;
    };
  }): Promise<string | null> {
    if (!params.media) {
      const cmd = parseBotCommand(params.text, params.role, this.config);
      if (cmd.handled) {
        const reply = await this.executeCommand(cmd, params.chatKey);
        this.addLog({
          type: 'command',
          role: params.role,
          sender: params.senderLabel,
          summary: `أمر "${params.text.slice(0, 32)}" من ${params.senderLabel}`,
          status:
            cmd.action === 'unauthorized' || cmd.action === 'protected_action_blocked'
              ? 'warning'
              : 'ok',
        });
        return reply;
      }
    }

    if (!this.config.autoReplyEnabled) {
      return null;
    }

    const { reply, latencyMs } = await this.gemini.generateReply({
      chatKey: params.chatKey,
      messageText: params.text,
      role: params.role,
      config: this.config,
      media: params.media,
    });

    const kindLabel = params.media
      ? params.media.type === 'audio'
        ? 'رد على فويس'
        : 'رد على صورة'
      : 'رد ذكي';

    this.addLog({
      type: 'message',
      role: params.role,
      sender: params.senderLabel,
      summary: `${kindLabel} (${latencyMs}ms) على ${params.senderLabel}`,
      status: 'ok',
    });

    return reply;
  }
}
