import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BOT_CONFIG,
  normalizeEgyptPhone,
  isValidCompleteEgyptMobile,
  formatLocalEgyptPhone,
  toWhatsAppJid,
  resolveSenderRole,
  parseBotCommand,
  buildSystemInstruction,
  isDeveloperProtectionViolation,
  calculateCycleStats,
  formatCountdownMMSS,
  trimConversationHistory,
  shouldBotRespondInChat,
  stripBotMention,
} from './logic';

test('normalizes Egyptian phone numbers into canonical international format', () => {
  assert.equal(normalizeEgyptPhone('01211936112'), '201211936112');
  assert.equal(normalizeEgyptPhone('+20 103 297 3995'), '201032973995');
  assert.equal(normalizeEgyptPhone('00201505604522'), '201505604522');
  assert.equal(normalizeEgyptPhone('201211936112@s.whatsapp.net'), '201211936112');
  assert.equal(normalizeEgyptPhone('201032973995:14@s.whatsapp.net'), '201032973995');
});

test('validates complete Egyptian mobile numbers including partial 015 check', () => {
  assert.equal(isValidCompleteEgyptMobile('01211936112'), true);
  assert.equal(isValidCompleteEgyptMobile('01032973995'), true);
  assert.equal(isValidCompleteEgyptMobile('01505604522'), true);
  assert.equal(isValidCompleteEgyptMobile('015'), false);
  assert.equal(isValidCompleteEgyptMobile('12345'), false);
});

test('formats local number and WhatsApp JID cleanly', () => {
  assert.equal(formatLocalEgyptPhone('201211936112'), '01211936112');
  assert.equal(toWhatsAppJid('01211936112'), '201211936112@s.whatsapp.net');
});

test('resolves roles accurately for developer, queen (+201505604522 and 010), and regular user', () => {
  assert.equal(normalizeEgyptPhone('+201505604522'), '201505604522');
  assert.equal(isValidCompleteEgyptMobile('+201505604522'), true);
  assert.equal(resolveSenderRole('+201505604522', DEFAULT_BOT_CONFIG), 'queen');
  assert.equal(resolveSenderRole('01505604522', DEFAULT_BOT_CONFIG), 'queen');
  assert.equal(resolveSenderRole('01211936112', DEFAULT_BOT_CONFIG), 'developer');
  assert.equal(resolveSenderRole('201211936112@s.whatsapp.net', DEFAULT_BOT_CONFIG), 'developer');
  assert.equal(resolveSenderRole('01032973995', DEFAULT_BOT_CONFIG), 'queen');
  assert.equal(resolveSenderRole('01112345678', DEFAULT_BOT_CONFIG), 'user');
});

test('queen outranks developer on exclusive commands while developer cannot be demoted', () => {
  const config = { ...DEFAULT_BOT_CONFIG };

  // Queen can rename the bot
  const queenRename = parseBotCommand('!اسم ملكة_البوت', 'queen', config);
  assert.equal(queenRename.handled, true);
  assert.equal(queenRename.action, 'set_bot_name');
  assert.equal(queenRename.payload, 'ملكة_البوت');

  // Developer cannot use queen-exclusive override
  const devRename = parseBotCommand('!اسم بوت_جديد', 'developer', config);
  assert.equal(devRename.handled, true);
  assert.equal(devRename.action, 'unauthorized');

  // Even Queen cannot remove/demote Developer Ahmed
  assert.equal(isDeveloperProtectionViolation('امسح المطور 01211936112'), true);
  const protectedTry = parseBotCommand('امسح المطور 01211936112', 'queen', config);
  assert.equal(protectedTry.handled, true);
  assert.equal(protectedTry.action, 'protected_action_blocked');
  assert.match(protectedTry.reply || '', /خط أحمر|محفوظ/);

  // Regular user is blocked from admin commands
  const userStatus = parseBotCommand('!حالة', 'user', config);
  assert.equal(userStatus.handled, true);
  assert.equal(userStatus.action, 'unauthorized');
});

test('builds concise Arabic system prompts tailored to each role', () => {
  const queenPrompt = buildSystemInstruction('queen', DEFAULT_BOT_CONFIG);
  assert.match(queenPrompt, /A37/);
  assert.match(queenPrompt, /ست البنات/);
  assert.match(queenPrompt, /آلاء/);
  assert.match(queenPrompt, /يا قلبي/);
  assert.match(queenPrompt, /يا لولتي/);
  assert.match(queenPrompt, /مرات المطور/);
  assert.match(queenPrompt, /مالوش غيرها/);
  assert.match(queenPrompt, /على قد السؤال والكلام بس/);
  assert.match(queenPrompt, /01211936112/);
  assert.match(queenPrompt, /أحمد/);

  const devPrompt = buildSystemInstruction('developer', DEFAULT_BOT_CONFIG);
  assert.match(devPrompt, /أحمد/);
  assert.match(devPrompt, /01211936112/);
  assert.equal(DEFAULT_BOT_CONFIG.egyptianNumbersOnly, false);
});

test('computes 100-hour cycle stats, countdown formatting, and RAM-safe history trimming', () => {
  const now = Date.parse('2026-12-27T12:00:00Z');
  const start = new Date(now - 25 * 60 * 60 * 1000).toISOString();
  const stats = calculateCycleStats(start, 100, now);
  assert.equal(stats.elapsedHours, 25);
  assert.equal(stats.remainingHours, 75);
  assert.equal(stats.percentUsed, 25);

  assert.equal(formatCountdownMMSS(600), '10:00');
  assert.equal(formatCountdownMMSS(65), '01:05');

  const trimmed = trimConversationHistory([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 4);
  assert.deepEqual(trimmed, [7, 8, 9, 10]);
});

test('responds in groups ONLY when replied to or mentioned, and always in DMs', () => {
  const base = {
    botNumber: '01032973995',
    botName: 'A37',
    botLid: '9988776655@lid',
  };

  // Private DM always responds
  assert.equal(shouldBotRespondInChat({ ...base, isGroup: false, text: 'ازيك' }), true);

  // Random group chatter without reply/mention is ignored
  assert.equal(
    shouldBotRespondInChat({ ...base, isGroup: true, text: 'صباح الخير يا شباب' }),
    false
  );

  // Group reply (quoted message) to bot phone JID or LID triggers response
  assert.equal(
    shouldBotRespondInChat({
      ...base,
      isGroup: true,
      text: 'تمام كمّل',
      quotedParticipant: '201032973995@s.whatsapp.net',
    }),
    true
  );
  assert.equal(
    shouldBotRespondInChat({
      ...base,
      isGroup: true,
      text: 'ايوة',
      quotedParticipant: '9988776655:4@lid',
    }),
    true
  );

  // Group mention via mentionedJid (phone or LID) or @A37 text triggers response
  assert.equal(
    shouldBotRespondInChat({
      ...base,
      isGroup: true,
      text: '@201032973995 قولي الساعة كام',
      mentionedJids: ['201032973995@s.whatsapp.net'],
    }),
    true
  );
  assert.equal(
    shouldBotRespondInChat({
      ...base,
      isGroup: true,
      text: 'يا @A37 عامل ايه؟',
    }),
    true
  );

  // Mention tag stripped cleanly for Gemini prompt
  assert.equal(
    stripBotMention('@201032973995 قولي ملخص', base.botNumber, base.botName, base.botLid),
    'قولي ملخص'
  );
  assert.equal(
    stripBotMention('يا @A37 عامل ايه', base.botNumber, base.botName, base.botLid),
    'يا عامل ايه'
  );
});
