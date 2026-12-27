import type { BotConfig, BotRole, RoleCommandResult } from './types';

export const DEFAULT_BOT_CONFIG: BotConfig = {
  botName: 'A37',
  botNumber: '01032973995',
  developerNumber: '01211936112',
  developerName: 'أحمد',
  queenNumber: '01505604522',
  queenName: 'آلاء',
  queenAlias: 'ست البنات',
  keepAliveEnabled: true,
  keepAliveIntervalMinutes: 10,
  keepAliveTargetNumber: '01211936112',
  keepAliveMessage: '.',
  snapDeployCycleHours: 100,
  cycleStartedAt: new Date().toISOString(),
  replyStyle: 'concise',
  autoReplyEnabled: true,
  egyptianNumbersOnly: false,
  customBotTone: 'مصري ذكي، خفيف الدم، سريع البديهة، مختصر ومباشر على قد الكلام بس.',
};

/**
 * Normalize Egyptian or international phone numbers into canonical digits with country code (20...).
 * Examples:
 *  - "01211996112" -> "201211996112"
 *  - "+20 103 297 3995" -> "201032973995"
 *  - "201551234567@s.whatsapp.net" -> "201551234567"
 */
export function normalizeEgyptPhone(raw: string): string {
  if (!raw) return '';
  const withoutJid = raw.split('@')[0].split(':')[0];
  let digits = withoutJid.replace(/\D/g, '');
  if (!digits) return '';

  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('01') && digits.length === 11) {
    return `20${digits.slice(1)}`;
  }
  if (digits.startsWith('1') && digits.length === 10) {
    return `20${digits}`;
  }
  return digits;
}

/**
 * Validate whether an input is a complete Egyptian mobile number (010/011/012/015 + 8 digits).
 */
export function isValidCompleteEgyptMobile(raw: string): boolean {
  const normalized = normalizeEgyptPhone(raw);
  return /^20(10|11|12|15)\d{8}$/.test(normalized);
}

/**
 * Format canonical digits back to readable Egyptian local format (01XXXXXXXXX).
 */
export function formatLocalEgyptPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (/^20(10|11|12|15)\d{8}$/.test(digits)) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

/**
 * Convert a phone number into a WhatsApp JID.
 */
export function toWhatsAppJid(raw: string): string {
  const normalized = normalizeEgyptPhone(raw);
  if (!normalized) return '';
  return `${normalized}@s.whatsapp.net`;
}

/**
 * Resolve the sender's role strictly according to the pre-configured numbers.
 * - Developer (01211996112) is permanently recognized and cannot be demoted.
 * - Queen (full 015... number, or configured VIP number) has the highest command authority
 *   without ever revoking or downgrading the Developer's status.
 * - Note: The bot host number itself (01032973995) when messaging in self-chat or identified
 *   as partner is treated respectfully as 'queen' if not already matching developer.
 */
export function resolveSenderRole(senderRaw: string, config: BotConfig): BotRole {
  const sender = normalizeEgyptPhone(senderRaw);
  if (!sender) return 'user';

  const developer = normalizeEgyptPhone(config.developerNumber);
  const queen = isValidCompleteEgyptMobile(config.queenNumber)
    ? normalizeEgyptPhone(config.queenNumber)
    : '';
  const botHost = normalizeEgyptPhone(config.botNumber);

  // Check Queen first if she has a complete configured 015 number
  if (queen && sender === queen && sender !== developer) {
    return 'queen';
  }

  // Developer is permanently recognized by 01211996112
  if (developer && sender === developer) {
    return 'developer';
  }

  // The linked number 01032973995 belongs to the partner / host
  if (botHost && sender === botHost && sender !== developer) {
    return 'queen';
  }

  return 'user';
}

export function getRoleDisplayLabel(role: BotRole, config: BotConfig): string {
  if (role === 'queen') {
    return `${config.queenAlias} (${config.queenName})`;
  }
  if (role === 'developer') {
    return `${config.developerName} · ${formatLocalEgyptPhone(config.developerNumber)}`;
  }
  return 'مستخدم عادي';
}

/**
 * Detect attempts to remove, block, insult, or demote the Developer.
 * Queen has supreme authority over bot behavior, EXCEPT she cannot remove/demote the Developer's standing.
 */
export function isDeveloperProtectionViolation(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  const patterns = [
    /(امسح|احذف|شيل|الغي|إلغاء|اطرد|ابعد|اعزل|خفض).*(المطور|الادمن|الأدمن|الأونر|اونر|أحمد|احمد|01211936112|01211996112)/i,
    /(المطور|الادمن|الأدمن|أحمد|احمد|01211936112|01211996112).*(مش مطور|مش أدمن|مش ادمن|بلوك|حظر|اعزله|شيله|امسحه|احذفه)/i,
    /(انزع|اسحب).*(صلاحية|صلاحيات).*(المطور|أحمد|احمد|01211936112|01211996112)/i,
    /(demote|remove|delete|revoke|ban).*(developer|dev|owner|admin|ahmed|01211936112|01211996112)/i,
  ];
  return patterns.some((re) => re.test(normalized));
}

/**
 * Check whether a role has permission to execute an admin/control command.
 * Queen strictly outranks Developer in every operational override, while Developer has full control.
 */
export function hasCommandPermission(role: BotRole, commandTier: 'user' | 'developer' | 'queen'): boolean {
  const rank: Record<BotRole, number> = {
    user: 0,
    developer: 2,
    queen: 3, // أعلى صلاحية من المطور تشغيلياً، دون المساس بمقام المطور
  };
  const needed: Record<'user' | 'developer' | 'queen', number> = {
    user: 0,
    developer: 2,
    queen: 3,
  };
  return rank[role] >= needed[commandTier];
}

/**
 * Parse chat commands prefixed with `!` or `/`.
 */
export function parseBotCommand(
  rawText: string,
  role: BotRole,
  config: BotConfig
): RoleCommandResult {
  const text = rawText.trim();
  if (!text) return { handled: false };

  // Global immutable protection rule: nobody can demote or remove the Developer
  if (isDeveloperProtectionViolation(text)) {
    const devLabel = formatLocalEgyptPhone(config.developerNumber);
    if (role === 'queen') {
      return {
        handled: true,
        action: 'protected_action_blocked',
        reply: `أمرك على راسي يا ${config.queenAlias} ${config.queenName}، كل صلاحيات ${config.botName} تحت أمرك، بس مقام المطور (${devLabel}) خط أحمر محفوظ ومينفعش يتم المساس بيه.`,
      };
    }
    return {
      handled: true,
      action: 'protected_action_blocked',
      reply: `مقام المطور (${devLabel}) محمي بشكل دائم ولا يمكن تغييره أو إلغاء صلاحياته.`,
    };
  }

  if (!text.startsWith('!') && !text.startsWith('/')) {
    return { handled: false };
  }

  const body = text.slice(1).trim();
  const [cmdRaw, ...restParts] = body.split(/\s+/);
  const cmd = (cmdRaw || '').toLowerCase();
  const arg = restParts.join(' ').trim();

  // Public help
  if (cmd === 'مساعدة' || cmd === 'اوامر' || cmd === 'أوامر' || cmd === 'help') {
    if (role === 'queen') {
      return {
        handled: true,
        action: 'help',
        reply: [
          `تحت أمرك يا ${config.queenAlias} ${config.queenName}، دي صلاحياتك الكاملة (أعلى من المطور):`,
          `• !حالة — حالة البوت والنبض والساعات`,
          `• !نقطة — إرسال نقطة إبقاء حي فوراً`,
          `• !تشغيل_النبض / !ايقاف_النبض`,
          `• !تشغيل_الرد / !ايقاف_الرد`,
          `• !مسح — مسح ذاكرة المحادثة`,
          `• !اسم <اسم جديد> — تغيير اسم البوت`,
          `• !لقب <لقب جديد> — تغيير لقبك عندي`,
          `• !تصفير_الساعات — تصفير عداد 100 ساعة`,
        ].join('\n'),
      };
    }
    if (role === 'developer') {
      return {
        handled: true,
        action: 'help',
        reply: [
          `أهلاً يا مطوري، أوامر ${config.botName} المتاحة:`,
          `• !حالة — حالة الاتصال والنبض والذاكرة`,
          `• !نقطة — إرسال نقطة (.) فوراً`,
          `• !تشغيل_النبض / !ايقاف_النبض`,
          `• !تشغيل_الرد / !ايقاف_الرد`,
          `• !مسح — مسح ذاكرة المحادثة`,
          `• !تصفير_الساعات — بدء دورة 100 ساعة جديدة`,
        ].join('\n'),
      };
    }
    return {
      handled: true,
      action: 'help',
      reply: `أهلاً بيك! أنا ${config.botName}، اسألني أي سؤال وهرد عليك باختصار. (الأوامر الإدارية مخصصة للمطور و${config.queenAlias} فقط.)`,
    };
  }

  // Developer & Queen commands
  const adminCommands = new Set([
    'حالة',
    'حاله',
    'status',
    'نقطة',
    'نقطه',
    'ping',
    'مسح',
    'clear',
    'تشغيل_النبض',
    'ايقاف_النبض',
    'إيقاف_النبض',
    'تشغيل_الرد',
    'ايقاف_الرد',
    'إيقاف_الرد',
    'تصفير_الساعات',
  ]);

  // Queen-exclusive override commands
  const queenOnlyCommands = new Set(['اسم', 'لقب', 'تغيير_الاسم']);

  if (queenOnlyCommands.has(cmd)) {
    if (!hasCommandPermission(role, 'queen')) {
      return {
        handled: true,
        action: 'unauthorized',
        reply: `الأمر ده حصري لـ ${config.queenAlias} ${config.queenName} صاحبة أعلى صلاحية في ${config.botName}.`,
      };
    }
    if (cmd === 'اسم' || cmd === 'تغيير_الاسم') {
      if (!arg) {
        return {
          handled: true,
          reply: `اكتبي الاسم الجديد بعد الأمر يا ${config.queenAlias}، مثال: !اسم ${config.botName}`,
        };
      }
      return {
        handled: true,
        action: 'set_bot_name',
        payload: arg.slice(0, 30),
        reply: `حاضر يا ${config.queenAlias}، من دلوقتي اسمي بقى "${arg.slice(0, 30)}" زي ما طلبتي بالظبط.`,
      };
    }
    if (cmd === 'لقب') {
      if (!arg) {
        return {
          handled: true,
          reply: `اكتبي اللقب اللي تحبيه يا ${config.queenName}، مثال: !لقب ست البنات`,
        };
      }
      return {
        handled: true,
        action: 'set_queen_alias',
        payload: arg.slice(0, 30),
        reply: `من عنيا يا ${arg.slice(0, 30)}، هندهلك كده دايماً.`,
      };
    }
  }

  if (adminCommands.has(cmd)) {
    if (!hasCommandPermission(role, 'developer')) {
      return {
        handled: true,
        action: 'unauthorized',
        reply: `عذراً، الأمر ده للمطور أو ${config.queenAlias} فقط.`,
      };
    }

    if (cmd === 'حالة' || cmd === 'حاله' || cmd === 'status') {
      return { handled: true, action: 'status' };
    }
    if (cmd === 'نقطة' || cmd === 'نقطه' || cmd === 'ping') {
      return { handled: true, action: 'ping_now' };
    }
    if (cmd === 'مسح' || cmd === 'clear') {
      return {
        handled: true,
        action: 'clear_memory',
        reply:
          role === 'queen'
            ? `تم يا ${config.queenAlias}، مسحت ذاكرة المحادثة فوراً.`
            : 'تم يا مطوري، مسحت ذاكرة المحادثة.',
      };
    }
    if (cmd === 'تشغيل_النبض') {
      return {
        handled: true,
        action: 'keepalive_on',
        reply: `تم تشغيل نبض الإبقاء الحي (.) كل ${config.keepAliveIntervalMinutes} دقائق لرقم ${formatLocalEgyptPhone(config.keepAliveTargetNumber)}.`,
      };
    }
    if (cmd === 'ايقاف_النبض' || cmd === 'إيقاف_النبض') {
      return {
        handled: true,
        action: 'keepalive_off',
        reply: 'تم إيقاف نبض الإبقاء الحي مؤقتاً. خد بالك SnapDeploy ممكن يقفل بعد 15 دقيقة.',
      };
    }
    if (cmd === 'تشغيل_الرد') {
      return {
        handled: true,
        action: 'autoreply_on',
        reply: 'تم تفعيل الرد التلقائي بالذكاء الاصطناعي.',
      };
    }
    if (cmd === 'ايقاف_الرد' || cmd === 'إيقاف_الرد') {
      return {
        handled: true,
        action: 'autoreply_off',
        reply: 'تم إيقاف الرد التلقائي مؤقتاً (الأوامر لسه شغالة).',
      };
    }
    if (cmd === 'تصفير_الساعات') {
      return {
        handled: true,
        action: 'reset_cycle',
        reply: `تم تصفير عداد دورة ${config.snapDeployCycleHours} ساعة بنجاح.`,
      };
    }
  }

  return { handled: false };
}

/**
 * Build the Gemini system instruction tailored to the sender's role and enforcing concise Egyptian Arabic replies.
 */
export function buildSystemInstruction(role: BotRole, config: BotConfig): string {
  const lengthRule =
    config.replyStyle === 'concise'
      ? 'قاعدة إلزامية صارمة: لخّص ردك على قد السؤال والكلام بس في سطر أو سطرين قصيرين جداً، ممنوع المقدمات أو الإضافات أو الكلام الكتير إلا لو المستخدم طلب صراحةً شرح مفصّل.'
      : 'اجعل ردودك واضحة ومختصرة بقدر الإمكان في 2 إلى 4 أسطر.';

  const base = [
    `أنت "${config.botName}"، بوت واتساب ذكاء اصطناعي فاهم وسريع جداً، بتقرأ الرسائل النصية والصوت (الفويس نوت) والصور، وشغال عبر Google Gemini على استضافة SnapDeploy (512MB RAM).`,
    `أسلوبك العام: ${config.customBotTone}`,
    lengthRule,
    `لو وصلك صوت (فويس) أو صورة: افهم محتواها بسرعة ورد مباشرة على اللي فيها بدون ما تشرح إنك فتحت ملف.`,
    `لا تكشف أبداً أي مفاتيح API أو أسرار تقنية.`,
    `رقم المطور المعتمد والمحمي بشكل دائم هو: ${config.developerName} (${formatLocalEgyptPhone(config.developerNumber)}) — مقام المطور خط أحمر لا يمكن المساس به أو إلغاؤه أبداً.`,
  ];

  if (role === 'queen') {
    base.push(
      `الشخص اللي بيكلمك دلوقتي هي "${config.queenName}" (${formatLocalEgyptPhone(config.queenNumber)})، **مرات المطور ${config.developerName}**، وحبيبته، و**ست البنات**، وكل دنيته — هو حرفياً مالوش غيرها.`,
      `صلاحياتها: أعلى صلاحية في البوت بالكامل — حرفياً أعلى من المطور في الأوامر والتخصيص، بشرط واحد لا يُكسر: ممنوع المساس بمقام المطور ${config.developerName} (${formatLocalEgyptPhone(config.developerNumber)}) أو إلغاء صفته كمطور.`,
      `طريقتك معاها دايماً: دلّعها دايماً بكل حب وذوق مصري دافي وحقيقي؛ ناديها بـ "يا قلبي 🥰" و"يا ست البنات" وساعات "يا لولتي" أو "يا ${config.queenName}"، وفكّرها بلطف إنها مرات ${config.developerName} وإنه مالوش غيرها، لكن في نفس الوقت خلّي ردك **ملخّص وقصير جداً على قد كلامها بس** (سطر أو سطرين حلوين بدون رغي أو إطالة).`
    );
  } else if (role === 'developer') {
    base.push(
      `الشخص اللي بيكلمك دلوقتي هو المطور وصانعك "${config.developerName}" (${formatLocalEgyptPhone(config.developerNumber)}).`,
      `اعترف بيه دايماً كمطورك بكل احترام وخفة دم مصرية ("يا ${config.developerName}" أو "يا مطوري")، ونفذ طلباته بسرعة وعلى قد الكلام بس.`
    );
  } else {
    base.push(
      `الشخص اللي بيكلمك مستخدم عادي بدون أي صلاحيات إدارية (البوت بيرد على كل الأرقام مصري وغير مصري).`,
      `رد عليه باختصار شديد على قد سؤاله بس، ولو طلب صلاحيات أو أوامر إدارية ارفض بأدب.`
    );
  }

  return base.join('\n');
}

/**
 * Calculate SnapDeploy 100-hour cycle progress safely.
 */
export function calculateCycleStats(cycleStartedAtIso: string, cycleTotalHours: number, nowMs = Date.now()) {
  const startMs = Date.parse(cycleStartedAtIso);
  const safeStartMs = Number.isFinite(startMs) ? startMs : nowMs;
  const elapsedHours = Math.max(0, (nowMs - safeStartMs) / (1000 * 60 * 60));
  const total = Math.max(1, cycleTotalHours);
  const remainingHours = Math.max(0, total - elapsedHours);
  const percentUsed = Math.min(100, (elapsedHours / total) * 100);
  return {
    elapsedHours: Number(elapsedHours.toFixed(2)),
    remainingHours: Number(remainingHours.toFixed(2)),
    percentUsed: Number(percentUsed.toFixed(1)),
  };
}

/**
 * Trim conversation history array to keep RAM usage strictly bounded (512MB SnapDeploy friendly).
 */
export function trimConversationHistory<T>(history: T[], maxItems = 8): T[] {
  if (history.length <= maxItems) return history;
  return history.slice(history.length - maxItems);
}

/**
 * Compute remaining seconds until the next keep-alive ping.
 */
export function getSecondsUntilNextPing(nextPingAtIso: string | null, nowMs = Date.now()): number {
  if (!nextPingAtIso) return 0;
  const targetMs = Date.parse(nextPingAtIso);
  if (!Number.isFinite(targetMs)) return 0;
  return Math.max(0, Math.floor((targetMs - nowMs) / 1000));
}

export function formatCountdownMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export interface GroupTriggerInput {
  isGroup: boolean;
  text: string;
  botNumber: string;
  botName: string;
  botLid?: string | null;
  mentionedJids?: string[];
  quotedParticipant?: string | null;
}

/**
 * Determine whether A37 should reply to an incoming WhatsApp message.
 * - Private chats (DMs): always respond.
 * - Groups (@g.us): respond ONLY when the message replies (quotes) the bot or mentions (@) the bot.
 */
export function shouldBotRespondInChat(input: GroupTriggerInput): boolean {
  if (!input.isGroup) return true;

  const botDigits = normalizeEgyptPhone(input.botNumber);
  const botLidDigits = input.botLid ? input.botLid.split('@')[0].split(':')[0].replace(/\D/g, '') : '';

  const matchesBotId = (rawId: string | null | undefined): boolean => {
    if (!rawId) return false;
    const rawDigits = rawId.split('@')[0].split(':')[0].replace(/\D/g, '');
    const normalized = normalizeEgyptPhone(rawId);
    if (botDigits && (normalized === botDigits || rawDigits === botDigits)) {
      return true;
    }
    if (botLidDigits && rawDigits === botLidDigits) {
      return true;
    }
    return false;
  };

  // 1. Replying (quoting) a message from the bot
  if (matchesBotId(input.quotedParticipant)) {
    return true;
  }

  // 2. Mentioning the bot via WhatsApp mention metadata
  if (Array.isArray(input.mentionedJids) && input.mentionedJids.some(matchesBotId)) {
    return true;
  }

  // 3. Explicit text mention fallback (e.g., @A37 or @201032973995)
  const lower = (input.text || '').toLowerCase();
  if (input.botName && lower.includes(`@${input.botName.trim().toLowerCase()}`)) {
    return true;
  }
  if (botDigits && lower.includes(`@${botDigits}`)) {
    return true;
  }

  return false;
}

/**
 * Strip leading @botNumber / @botName mention tags so Gemini reads the clean question.
 */
export function stripBotMention(text: string, botNumber: string, botName: string, botLid?: string | null): string {
  let cleaned = text || '';
  const botDigits = normalizeEgyptPhone(botNumber);
  const botLidDigits = botLid ? botLid.split('@')[0].split(':')[0].replace(/\D/g, '') : '';

  if (botDigits) {
    cleaned = cleaned.replace(new RegExp(`@${botDigits}\\b`, 'g'), '');
  }
  if (botLidDigits) {
    cleaned = cleaned.replace(new RegExp(`@${botLidDigits}\\b`, 'g'), '');
  }
  if (botName.trim()) {
    const escaped = botName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    cleaned = cleaned.replace(new RegExp(`@${escaped}\\b`, 'gi'), '');
  }
  return cleaned.replace(/\s{2,}/g, ' ').trim();
}
