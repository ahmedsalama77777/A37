import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { ZipArchive } from 'archiver';
import { createServer as createViteServer } from 'vite';
import {
  formatLocalEgyptPhone,
  isValidCompleteEgyptMobile,
  normalizeEgyptPhone,
  parseBotCommand,
} from './src/bot/logic';
import type { BotRole } from './src/bot/types';
import { GeminiBotService } from './server/gemini';
import { loadConfig } from './server/storage';
import { SadoukiyaBotManager } from './server/whatsapp';

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  const initialConfig = loadConfig();
  const gemini = new GeminiBotService();
  const bot = new SadoukiyaBotManager(initialConfig, gemini);

  // If saved auth session exists on disk (e.g. after SnapDeploy restart), auto-reconnect cleanly
  const credsPath = path.resolve(process.cwd(), 'data', 'auth_info', 'creds.json');
  if (fs.existsSync(credsPath)) {
    void bot.startWhatsApp();
  }

  // Lightweight health & ping endpoints for SnapDeploy uptime monitoring
  app.get('/health', (_req, res) => {
    const snap = bot.getSnapshot();
    res.json({
      ok: true,
      bot: snap.config.botName,
      whatsapp: snap.whatsapp.state,
      geminiConfigured: snap.gemini.configured,
      memoryRssMb: snap.runtime.memoryRssMb,
      uptimeSeconds: snap.runtime.uptimeSeconds,
    });
  });

  app.get('/ping', (_req, res) => {
    res.type('text/plain').send('.');
  });

  // Full live snapshot for dashboard
  app.get('/api/status', (_req, res) => {
    res.json(bot.getSnapshot());
  });

  // Update persisted configuration
  app.post('/api/config', (req, res) => {
    try {
      const current = bot.getConfig();
      const body = req.body ?? {};

      // Enforce immutable Developer number (cannot be wiped or cleared)
      const requestedDev =
        typeof body.developerNumber === 'string' && isValidCompleteEgyptMobile(body.developerNumber)
          ? formatLocalEgyptPhone(normalizeEgyptPhone(body.developerNumber))
          : current.developerNumber;

      // Validate bot host number
      const requestedBotNum =
        typeof body.botNumber === 'string' && isValidCompleteEgyptMobile(body.botNumber)
          ? formatLocalEgyptPhone(normalizeEgyptPhone(body.botNumber))
          : current.botNumber;

      // Queen number can be either partial "015" placeholder OR a complete valid 015/01x mobile
      let requestedQueen = current.queenNumber;
      if (typeof body.queenNumber === 'string') {
        const trimmed = body.queenNumber.trim();
        if (!trimmed || trimmed === '015') {
          requestedQueen = '015';
        } else if (isValidCompleteEgyptMobile(trimmed)) {
          requestedQueen = formatLocalEgyptPhone(normalizeEgyptPhone(trimmed));
        } else {
          return res.status(400).json({
            error: 'رقم ست البنات غير مكتمل — اكتب رقم مصري كامل من 11 رقم (مثال: 01551234567).',
          });
        }
      }

      const requestedTarget =
        typeof body.keepAliveTargetNumber === 'string' &&
        isValidCompleteEgyptMobile(body.keepAliveTargetNumber)
          ? formatLocalEgyptPhone(normalizeEgyptPhone(body.keepAliveTargetNumber))
          : current.keepAliveTargetNumber;

      const updated = bot.updateConfig({
        ...current,
        botName: typeof body.botName === 'string' ? body.botName.trim().slice(0, 30) || current.botName : current.botName,
        botNumber: requestedBotNum,
        developerNumber: requestedDev,
        developerName:
          typeof body.developerName === 'string'
            ? body.developerName.trim().slice(0, 30) || current.developerName
            : current.developerName,
        queenNumber: requestedQueen,
        queenName:
          typeof body.queenName === 'string' ? body.queenName.trim().slice(0, 30) || current.queenName : current.queenName,
        queenAlias:
          typeof body.queenAlias === 'string'
            ? body.queenAlias.trim().slice(0, 30) || current.queenAlias
            : current.queenAlias,
        keepAliveEnabled:
          typeof body.keepAliveEnabled === 'boolean' ? body.keepAliveEnabled : current.keepAliveEnabled,
        keepAliveIntervalMinutes:
          typeof body.keepAliveIntervalMinutes === 'number'
            ? body.keepAliveIntervalMinutes
            : current.keepAliveIntervalMinutes,
        keepAliveTargetNumber: requestedTarget,
        keepAliveMessage:
          typeof body.keepAliveMessage === 'string'
            ? body.keepAliveMessage.trim().slice(0, 10) || '.'
            : current.keepAliveMessage,
        snapDeployCycleHours:
          typeof body.snapDeployCycleHours === 'number'
            ? body.snapDeployCycleHours
            : current.snapDeployCycleHours,
        replyStyle: body.replyStyle === 'balanced' ? 'balanced' : 'concise',
        autoReplyEnabled:
          typeof body.autoReplyEnabled === 'boolean' ? body.autoReplyEnabled : current.autoReplyEnabled,
        egyptianNumbersOnly: false,
        customBotTone:
          typeof body.customBotTone === 'string'
            ? body.customBotTone.trim().slice(0, 240) || current.customBotTone
            : current.customBotTone,
      });

      res.json({ ok: true, config: updated, snapshot: bot.getSnapshot() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذّر حفظ الإعدادات' });
    }
  });

  app.post('/api/config/reset-cycle', (_req, res) => {
    const config = bot.resetCycle();
    res.json({ ok: true, config, snapshot: bot.getSnapshot() });
  });

  // WhatsApp connection controls
  app.post('/api/whatsapp/start', async (_req, res) => {
    try {
      void bot.startWhatsApp();
      res.json({ ok: true, message: 'جاري بدء جلسة QR Code...' });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذّر بدء الجلسة' });
    }
  });

  app.post('/api/whatsapp/pair', async (req, res) => {
    try {
      const config = bot.getConfig();
      const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : config.botNumber;
      if (!isValidCompleteEgyptMobile(rawPhone)) {
        return res.status(400).json({
          error: 'أدخل رقم مصري صحيح من 11 رقم لتوليد كود الربط.',
        });
      }
      void bot.startWhatsApp({ requestPairingFor: rawPhone });
      res.json({
        ok: true,
        message: `جاري توليد كود الربط للرقم ${formatLocalEgyptPhone(normalizeEgyptPhone(rawPhone))}...`,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذّر توليد كود الربط' });
    }
  });

  app.post('/api/whatsapp/logout', async (_req, res) => {
    try {
      await bot.logoutWhatsApp();
      res.json({ ok: true, snapshot: bot.getSnapshot() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذّر تسجيل الخروج' });
    }
  });

  // Keep-alive manual ping
  app.post('/api/keepalive/send', async (_req, res) => {
    const result = await bot.triggerKeepAlivePing(true);
    res.json({ ...result, snapshot: bot.getSnapshot() });
  });

  app.post('/api/memory/clear', (_req, res) => {
    gemini.clearMemory();
    bot.addLog({
      type: 'system',
      summary: 'تم مسح ذاكرة المحادثات من الرام لتوفير المساحة.',
      status: 'ok',
    });
    res.json({ ok: true, snapshot: bot.getSnapshot() });
  });

  app.post('/api/logs/clear', (_req, res) => {
    bot.clearLogs();
    res.json({ ok: true, snapshot: bot.getSnapshot() });
  });

  // Live AI simulator endpoint using exact same bot commands & Gemini multimodal brain
  app.post('/api/chat/test', async (req, res) => {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      const rawMedia = req.body?.media;
      const media =
        rawMedia &&
        (rawMedia.type === 'image' || rawMedia.type === 'audio') &&
        typeof rawMedia.data === 'string' &&
        rawMedia.data.length > 0
          ? {
              type: rawMedia.type as 'image' | 'audio',
              mimeType:
                typeof rawMedia.mimeType === 'string'
                  ? rawMedia.mimeType
                  : rawMedia.type === 'image'
                    ? 'image/jpeg'
                    : 'audio/ogg',
              data: rawMedia.data,
            }
          : undefined;

      const roleInput = req.body?.role;
      const role: BotRole =
        roleInput === 'queen' || roleInput === 'developer' ? roleInput : 'user';

      if (!text && !media) {
        return res.status(400).json({ error: 'اكتب رسالة أو ارفع صورة/صوت أولاً للتجربة.' });
      }

      const config = bot.getConfig();
      const chatKey = `simulator:${role}`;
      const senderLabel =
        role === 'queen'
          ? `${config.queenAlias} (${config.queenName})`
          : role === 'developer'
            ? `${config.developerName} · ${formatLocalEgyptPhone(config.developerNumber)}`
            : 'مستخدم تجريبي';

      if (!media) {
        const cmd = parseBotCommand(text, role, config);
        if (cmd.handled) {
          const reply = await bot.executeCommand(cmd, chatKey);
          bot.addLog({
            type: 'command',
            role,
            sender: `محاكي · ${senderLabel}`,
            summary: `تجربة أمر "${text.slice(0, 32)}"`,
            status:
              cmd.action === 'unauthorized' || cmd.action === 'protected_action_blocked'
                ? 'warning'
                : 'ok',
          });
          return res.json({
            ok: true,
            reply,
            isCommand: true,
            latencyMs: 0,
            snapshot: bot.getSnapshot(),
          });
        }
      }

      const start = Date.now();
      const { reply, latencyMs } = await gemini.generateReply({
        chatKey,
        messageText: text,
        role,
        config,
        media,
      });

      const kindLabel = media
        ? media.type === 'audio'
          ? 'رد Gemini على صوت'
          : 'رد Gemini على صورة'
        : 'رد Gemini';

      bot.addLog({
        type: 'message',
        role,
        sender: `محاكي · ${senderLabel}`,
        summary: `${kindLabel} (${latencyMs}ms) في المحاكي`,
        status: 'ok',
      });

      return res.json({
        ok: true,
        reply,
        isCommand: false,
        latencyMs: latencyMs || Date.now() - start,
        snapshot: bot.getSnapshot(),
      });
    } catch (err) {
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'تعذّر توليد الرد من Gemini.',
      });
    }
  });

  // One-click ZIP export ready to upload directly to SnapDeploy
  app.get('/api/export/snapdeploy', (_req, res) => {
    try {
      const rootDir = process.cwd();
      const fileName = 'A37-SnapDeploy.zip';
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);

      const archive = new ZipArchive({ zlib: { level: 9 } });
      archive.on('error', (err: Error) => {
        console.error('[A37] export zip error:', err);
        if (!res.headersSent) {
          res.status(500).json({ error: 'تعذّر ضغط ملفات المشروع.' });
        }
      });
      archive.pipe(res);

      // Include root project files
      const singleFiles = [
        'package.json',
        'package-lock.json',
        'tsconfig.json',
        'vite.config.ts',
        'index.html',
        'server.ts',
        'Dockerfile',
        '.dockerignore',
        'Procfile',
        '.env.example',
        '.gitignore',
        'metadata.json',
      ];
      for (const file of singleFiles) {
        const full = path.join(rootDir, file);
        if (fs.existsSync(full)) {
          archive.file(full, { name: file });
        }
      }

      // Include source folders (excluding tests or runtime auth)
      if (fs.existsSync(path.join(rootDir, 'src'))) {
        archive.directory(path.join(rootDir, 'src'), 'src');
      }
      if (fs.existsSync(path.join(rootDir, 'server'))) {
        archive.directory(path.join(rootDir, 'server'), 'server');
      }

      // Embed pre-configured data/config.json (no API keys, no personal WhatsApp auth session!)
      archive.append(JSON.stringify(bot.getConfig(), null, 2), {
        name: 'data/config.json',
      });

      // Add crisp README for SnapDeploy deployment
      const readme = [
        '# A37 WhatsApp AI Bot — SnapDeploy Ready',
        '',
        '## Setup on SnapDeploy (512MB RAM)',
        '1. Upload this project zip or push to GitHub and connect to SnapDeploy.',
        '2. Set Environment Variable ONCE: GEMINI_API_KEY=your_gemini_key',
        '3. Build Command: npm run build',
        '4. Start Command: npm start',
        '5. Health Check: /health (or /ping)',
        '6. Open your app URL -> ربط واتساب -> scan QR Code from 01032973995.',
        '',
        '## Pre-configured Roles',
        `- Bot Name: ${bot.getConfig().botName}`,
        `- Developer: ${bot.getConfig().developerName} (${bot.getConfig().developerNumber}) — Keep-alive "." every ${bot.getConfig().keepAliveIntervalMinutes}m`,
        `- Queen / VIP: ${bot.getConfig().queenAlias} (${bot.getConfig().queenName}) — ${bot.getConfig().queenNumber}`,
        `- Bot Linked Phone: ${bot.getConfig().botNumber}`,
        '- Replies to ALL numbers worldwide + supports Text, Voice Notes (audio), and Images.',
      ].join('\n');
      archive.append(readme, { name: 'README_SNAPDEPLOY.md' });

      void archive.finalize();
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'فشل تجهيز الملف.' });
      }
    }
  });

  // Catch-all for unknown /api routes
  app.all('/api/{*splat}', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  // Vite dev middleware or production static files
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Prevent unhandled Baileys rejections from taking down the container
  process.on('unhandledRejection', (reason) => {
    console.error('[sadoukiya] unhandledRejection:', reason);
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[sadoukiya] Server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[sadoukiya] Fatal boot error:', err);
  process.exit(1);
});
