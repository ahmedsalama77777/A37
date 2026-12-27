import { GoogleGenAI } from '@google/genai';
import type { BotConfig, BotRole } from '../src/bot/types';
import { buildSystemInstruction, trimConversationHistory } from '../src/bot/logic';

const MODEL_ID = 'gemini-3.5-flash-lite';
const MAX_CHATS_IN_RAM = 40; // Lean memory ceiling for 512MB SnapDeploy instances
const MAX_TURNS_PER_CHAT = 8;
const TEXT_TIMEOUT_MS = 18000;
const MEDIA_TIMEOUT_MS = 35000;

interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

export class GeminiBotService {
  private memories = new Map<string, ChatTurn[]>();
  private lastLatencyMs: number | null = null;
  private totalReplies = 0;
  private lastError: string | null = null;
  private cachedClient: GoogleGenAI | null = null;
  private cachedApiKey: string | null = null;

  private getClient(): GoogleGenAI | null {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) return null;
    if (this.cachedClient && this.cachedApiKey === apiKey) {
      return this.cachedClient;
    }
    this.cachedApiKey = apiKey;
    this.cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    return this.cachedClient;
  }

  public isConfigured(): boolean {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    return Boolean(apiKey && apiKey.length > 5 && apiKey !== 'MY_GEMINI_API_KEY');
  }

  public getStatus() {
    return {
      configured: this.isConfigured(),
      model: MODEL_ID,
      lastLatencyMs: this.lastLatencyMs,
      totalReplies: this.totalReplies,
      lastError: this.lastError,
      cachedChatsCount: this.memories.size,
    };
  }

  public clearMemory(chatKey?: string): void {
    if (chatKey) {
      this.memories.delete(chatKey);
    } else {
      this.memories.clear();
    }
  }

  private saveTurn(chatKey: string, userText: string, modelText: string): void {
    const existing = this.memories.get(chatKey) ?? [];
    const updated = trimConversationHistory(
      [
        ...existing,
        { role: 'user' as const, text: userText },
        { role: 'model' as const, text: modelText },
      ],
      MAX_TURNS_PER_CHAT
    );
    // Refresh insertion order for simple LRU eviction
    this.memories.delete(chatKey);
    this.memories.set(chatKey, updated);

    if (this.memories.size > MAX_CHATS_IN_RAM) {
      const oldestKey = this.memories.keys().next().value;
      if (oldestKey) this.memories.delete(oldestKey);
    }
  }

  public async generateReply(params: {
    chatKey: string;
    messageText: string;
    role: BotRole;
    config: BotConfig;
    media?: {
      type: 'image' | 'audio';
      mimeType: string;
      data: string; // base64
    };
  }): Promise<{ reply: string; latencyMs: number }> {
    const client = this.getClient();
    if (!client) {
      const msg =
        'مفتاح Gemini غير مضبوط على السيرفر حالياً. أضف GEMINI_API_KEY في متغيرات البيئة (Secrets / SnapDeploy Env) ثم أعد المحاولة.';
      this.lastError = msg;
      throw new Error(msg);
    }

    const systemInstruction = buildSystemInstruction(params.role, params.config);
    const history = this.memories.get(params.chatKey) ?? [];

    // Clean MIME type (e.g. "audio/ogg; codecs=opus" -> "audio/ogg")
    const normalizedMime = params.media
      ? params.media.mimeType.split(';')[0].trim() || (params.media.type === 'image' ? 'image/jpeg' : 'audio/ogg')
      : '';

    const currentUserContent: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'audio'; mime_type: string; data: string }
    > = [];

    if (params.media) {
      currentUserContent.push({
        type: params.media.type,
        mime_type: normalizedMime,
        data: params.media.data,
      });
    }

    const fallbackPrompt =
      params.media?.type === 'audio'
        ? 'اسمع الرسالة الصوتية دي ورد عليها باختصار شديد.'
        : params.media?.type === 'image'
          ? 'اقرأ/افهم الصورة دي ورد باختصار شديد.'
          : '';

    currentUserContent.push({
      type: 'text',
      text: params.messageText.trim() || fallbackPrompt,
    });

    const inputBlocks =
      history.length === 0
        ? params.media
          ? currentUserContent
          : params.messageText
        : [
            ...history.map((turn) =>
              turn.role === 'user'
                ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: turn.text }] }
                : {
                    type: 'model_output' as const,
                    content: [{ type: 'text' as const, text: turn.text }],
                  }
            ),
            {
              type: 'user_input' as const,
              content: currentUserContent,
            },
          ];

    const start = Date.now();
    let lastErr: unknown = null;
    const timeoutMs = params.media ? MEDIA_TIMEOUT_MS : TEXT_TIMEOUT_MS;

    // Retry up to 2 times with short backoff for transient hiccups only
    for (let attempt = 0; attempt < 2; attempt++) {
      let timer: NodeJS.Timeout | undefined;
      try {
        const timeoutPromise = new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            reject(new Error(`TIMEOUT: تجاوز الرد مهلة ${Math.round(timeoutMs / 1000)} ثانية`));
          }, timeoutMs);
        });

        const interaction = await Promise.race([
          client.interactions.create({
            model: MODEL_ID,
            input: inputBlocks,
            system_instruction: systemInstruction,
            generation_config: {
              thinking_level: 'minimal',
            },
            store: false,
          }),
          timeoutPromise,
        ]);

        if (timer) clearTimeout(timer);

        const text = (interaction.output_text ?? '').trim();
        if (!text) {
          throw new Error('لم يُرجع Gemini نصاً للرد.');
        }

        const latencyMs = Date.now() - start;
        this.lastLatencyMs = latencyMs;
        this.totalReplies += 1;
        this.lastError = null;

        const memoryNote = params.media
          ? `[${params.media.type === 'audio' ? 'رسالة صوتية' : 'صورة'}] ${params.messageText.trim()}`
          : params.messageText;
        this.saveTurn(params.chatKey, memoryNote.trim(), text);

        return { reply: text, latencyMs };
      } catch (err) {
        if (timer) clearTimeout(timer);
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        // Do not wait/retry on auth, quota, invalid argument, or timeout errors
        if (/API_KEY_INVALID|401|403|400|429|PERMISSION_DENIED|RESOURCE_EXHAUSTED|TIMEOUT/i.test(msg)) {
          break;
        }
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
      }
    }

    const rawMsg = lastErr instanceof Error ? lastErr.message : String(lastErr);
    let friendly = `تعذّر التواصل مع Gemini: ${rawMsg}`;
    if (/API_KEY_INVALID|401|403|PERMISSION_DENIED/i.test(rawMsg)) {
      friendly = 'مفتاح GEMINI_API_KEY غير صالح أو مرفوض. تحقّق منه في إعدادات البيئة (Secrets / SnapDeploy).';
    } else if (/429|RESOURCE_EXHAUSTED|quota/i.test(rawMsg)) {
      friendly = 'تم تجاوز حد الطلبات المؤقت لمفتاح Gemini. انتظر لحظة وجرّب تاني.';
    } else if (/TIMEOUT/i.test(rawMsg)) {
      friendly = 'تأخر رد السيرفر مؤقتاً، ابعت الرسالة تاني لو سمحت.';
    }
    this.lastError = friendly;
    throw new Error(friendly);
  }
}
