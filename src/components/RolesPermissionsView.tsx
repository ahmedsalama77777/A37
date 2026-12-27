import { useState, useEffect } from 'react';
import { Save, ShieldCheck, Crown, CheckCircle2, AlertCircle } from 'lucide-react';
import type { BotConfig, BotStatusSnapshot } from '../bot/types';
import {
  formatLocalEgyptPhone,
  isValidCompleteEgyptMobile,
  normalizeEgyptPhone,
} from '../bot/logic';

interface RolesPermissionsViewProps {
  snapshot: BotStatusSnapshot;
  onSaveConfig: (patch: Partial<BotConfig>) => Promise<{ ok: boolean; error?: string }>;
}

export function RolesPermissionsView({ snapshot, onSaveConfig }: RolesPermissionsViewProps) {
  const [botName, setBotName] = useState(snapshot.config.botName);
  const [botNumber, setBotNumber] = useState(formatLocalEgyptPhone(snapshot.config.botNumber));
  const [queenNumber, setQueenNumber] = useState(snapshot.config.queenNumber);
  const [queenName, setQueenName] = useState(snapshot.config.queenName);
  const [queenAlias, setQueenAlias] = useState(snapshot.config.queenAlias);
  const [replyStyle, setReplyStyle] = useState<'concise' | 'balanced'>(snapshot.config.replyStyle);
  const [autoReplyEnabled, setAutoReplyEnabled] = useState(snapshot.config.autoReplyEnabled);
  const [customBotTone, setCustomBotTone] = useState(snapshot.config.customBotTone);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  // Keep synced when external updates occur (e.g. via Queen chat command !اسم)
  useEffect(() => {
    setBotName(snapshot.config.botName);
    setBotNumber(formatLocalEgyptPhone(snapshot.config.botNumber));
    setQueenNumber(snapshot.config.queenNumber);
    setQueenName(snapshot.config.queenName);
    setQueenAlias(snapshot.config.queenAlias);
    setReplyStyle(snapshot.config.replyStyle);
    setAutoReplyEnabled(snapshot.config.autoReplyEnabled);
    setCustomBotTone(snapshot.config.customBotTone);
  }, [snapshot.config]);

  const queenValid = isValidCompleteEgyptMobile(queenNumber);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const result = await onSaveConfig({
      botName,
      botNumber,
      queenNumber,
      queenName,
      queenAlias,
      replyStyle,
      autoReplyEnabled,
      egyptianNumbersOnly: false,
      customBotTone,
    });
    setSaving(false);
    if (result.ok) {
      setFeedback({ type: 'ok', text: 'تم حفظ الأرقام والإعدادات بشكل دائم في السيرفر.' });
    } else {
      setFeedback({ type: 'error', text: result.error || 'تعذّر حفظ الإعدادات.' });
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-[#64748B]">
          الأرقام الأساسية محفورة وجاهزة مسبقاً — تُحفظ دائماً في{' '}
          <span className="font-mono text-[#0F172A]">data/config.json</span>
        </p>
        <h1 className="mt-1 text-2xl font-bold text-[#0F172A]">الأرقام والصلاحيات والشخصية</h1>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'ok'
              ? 'border-[#15803D]/30 bg-[#F0FDF4] text-[#14532D]'
              : 'border-[#B91C1C]/30 bg-[#FEF2F2] text-[#991B1B]'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          {feedback.text}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Numbers section */}
          <div className="space-y-4 rounded-xl border border-[#E5E7EB] bg-white p-6">
            <h2 className="text-base font-semibold text-[#0F172A]">الأرقام المعتمدة</h2>

            {/* Locked Developer */}
            <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-4">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-sm font-semibold text-[#0F172A]">
                  <ShieldCheck className="h-4 w-4 text-[#0F766E]" />
                  رقم المطور (محمي ولا يمكن تغييره أو إلغاؤه)
                </label>
                <span className="text-xs font-medium text-[#0F766E]">مقفل دائماً</span>
              </div>
              <p className="mt-2 font-mono text-base font-semibold tabular-nums text-[#0F172A]" dir="ltr">
                {formatLocalEgyptPhone(snapshot.config.developerNumber)}
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                مقام المطور خط أحمر محفوظ دائماً، وهو أيضاً الرقم المستقبِل لنبض النقطة (.) كل 10 دقائق.
              </p>
            </div>

            {/* Queen / VIP */}
            <div>
              <label htmlFor="queen-number" className="flex items-center gap-1.5 text-sm font-medium text-[#9F1239]">
                <Crown className="h-4 w-4" />
                رقم {queenAlias} ({queenName})
              </label>
              <input
                id="queen-number"
                type="tel"
                dir="ltr"
                value={queenNumber}
                onChange={(e) => setQueenNumber(e.target.value)}
                placeholder="01505604522"
                className="mt-1.5 h-11 w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 font-mono text-base text-[#0F172A] focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
              />
              <p className="mt-1 text-xs text-[#64748B]">
                {queenValid
                  ? `رقم مكتمل ومفعل (+${normalizeEgyptPhone(queenNumber)}) — لها أعلى صلاحية تشغيلية بالكامل.`
                  : 'اكتب الرقم كاملاً من 11 رقم ليتم التعرف عليها تلقائياً من أول رسالة.'}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="queen-name" className="block text-sm font-medium text-[#334155]">
                  الاسم
                </label>
                <input
                  id="queen-name"
                  type="text"
                  value={queenName}
                  onChange={(e) => setQueenName(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] focus:border-[#0F766E] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="queen-alias" className="block text-sm font-medium text-[#334155]">
                  اللقب المفضل
                </label>
                <input
                  id="queen-alias"
                  type="text"
                  value={queenAlias}
                  onChange={(e) => setQueenAlias(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] focus:border-[#0F766E] focus:outline-none"
                />
              </div>
            </div>

            {/* Bot Host number */}
            <div>
              <label htmlFor="bot-number" className="block text-sm font-medium text-[#334155]">
                رقم البوت المربوط بـ QR Code
              </label>
              <input
                id="bot-number"
                type="tel"
                dir="ltr"
                value={botNumber}
                onChange={(e) => setBotNumber(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 font-mono text-sm text-[#0F172A] focus:border-[#0F766E] focus:outline-none"
              />
            </div>
          </div>

          {/* Persona & Concise AI config */}
          <div className="space-y-4 rounded-xl border border-[#E5E7EB] bg-white p-6">
            <h2 className="text-base font-semibold text-[#0F172A]">شخصية البوت وأسلوب الرد</h2>

            <div>
              <label htmlFor="bot-name" className="block text-sm font-medium text-[#334155]">
                اسم البوت
              </label>
              <input
                id="bot-name"
                type="text"
                value={botName}
                onChange={(e) => setBotName(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div>
              <span className="block text-sm font-medium text-[#334155]">طول الرد</span>
              <div className="mt-1.5 flex rounded-lg border border-[#E5E7EB] bg-[#F1F5F9] p-1">
                <button
                  type="button"
                  onClick={() => setReplyStyle('concise')}
                  className={`h-9 flex-1 rounded-md text-sm font-medium transition-colors ${
                    replyStyle === 'concise' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569]'
                  }`}
                >
                  مختصر ومباشر (موصى به)
                </button>
                <button
                  type="button"
                  onClick={() => setReplyStyle('balanced')}
                  className={`h-9 flex-1 rounded-md text-sm font-medium transition-colors ${
                    replyStyle === 'balanced' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569]'
                  }`}
                >
                  متوازن
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="bot-tone" className="block text-sm font-medium text-[#334155]">
                توجيه اللهجة والأسلوب
              </label>
              <textarea
                id="bot-tone"
                rows={3}
                value={customBotTone}
                onChange={(e) => setCustomBotTone(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#CBD5E1] bg-white p-3 text-sm text-[#0F172A] focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[#E5E7EB] p-3.5">
              <div>
                <p className="text-sm font-medium text-[#0F172A]">تفعيل الرد التلقائي بالذكاء الاصطناعي</p>
                <p className="text-xs text-[#64748B]">عند الإيقاف، تعمل أوامر التحكم والنبض فقط</p>
              </div>
              <input
                type="checkbox"
                checked={autoReplyEnabled}
                onChange={(e) => setAutoReplyEnabled(e.target.checked)}
                className="h-5 w-5 accent-[#0F766E]"
              />
            </label>

            <div className="rounded-lg border border-[#15803D]/25 bg-[#F0FDF4] p-3.5 text-xs leading-relaxed text-[#14532D]">
              <p className="font-semibold">الكل في الخاص · ريبلاي ومنشن فقط في المجموعات</p>
              <p className="mt-1">
                {botName} يرد تلقائياً على جميع الأرقام (مصرية وغير مصرية) في الخاص، وفي المجموعات لا يرد إلا عند عمل ريبلاي لكلامه أو منشن له، ويدعم الصوت والصور.
              </p>
            </div>

            <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-3.5 text-xs leading-relaxed text-[#475569]">
              <p className="font-semibold text-[#0F172A]">ربط Google Gemini</p>
              <p className="mt-1">
                الحالة:{' '}
                <span className={snapshot.gemini.configured ? 'font-semibold text-[#15803D]' : 'font-semibold text-[#B45309]'}>
                  {snapshot.gemini.configured ? 'متصل عبر متغيرات البيئة' : 'ينتظر إضافة GEMINI_API_KEY في الاستضافة'}
                </span>
                . يقرأ السيرفر المفتاح تلقائياً في كل تشغيل بدون نسيانه أبداً.
              </p>
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-6 text-sm font-medium text-white transition-colors hover:bg-[#115E59] disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {saving ? 'جاري الحفظ...' : 'حفظ الأرقام والإعدادات'}
          </button>
        </div>
      </form>

      {/* Permission Matrix */}
      <section className="rounded-xl border border-[#E5E7EB] bg-white">
        <div className="border-b border-[#E5E7EB] px-5 py-4">
          <h2 className="text-base font-semibold text-[#0F172A]">مصفوفة الصلاحيات</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-[#E5E7EB] text-xs font-medium text-[#64748B]">
                <th className="px-5 py-3 font-medium">الصلاحية / الأمر</th>
                <th className="px-5 py-3 font-medium text-[#9F1239]">{snapshot.config.queenAlias} ({snapshot.config.queenName})</th>
                <th className="px-5 py-3 font-medium text-[#0F766E]">
                  {snapshot.config.developerName} ({formatLocalEgyptPhone(snapshot.config.developerNumber)})
                </th>
                <th className="px-5 py-3 font-medium">أي رقم آخر (الكل)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              <tr>
                <td className="px-5 py-3 text-[#0F172A]">محادثة ذكية مختصرة + صوت وصور</td>
                <td className="px-5 py-3 text-[#15803D]">مسموح (يا قلبي 🥰 / يا لولتي)</td>
                <td className="px-5 py-3 text-[#15803D]">مسموح كالمطور {snapshot.config.developerName}</td>
                <td className="px-5 py-3 text-[#334155]">مسموح (مصري وغير مصري)</td>
              </tr>
              <tr>
                <td className="px-5 py-3 text-[#0F172A]">أوامر التحكم (!حالة · !نقطة · !مسح · !ايقاف_النبض)</td>
                <td className="px-5 py-3 text-[#15803D]">مسموح</td>
                <td className="px-5 py-3 text-[#15803D]">مسموح</td>
                <td className="px-5 py-3 text-[#B91C1C]">ممنوع</td>
              </tr>
              <tr>
                <td className="px-5 py-3 text-[#0F172A]">صلاحيات حصرية عليا (!اسم · !لقب)</td>
                <td className="px-5 py-3 font-medium text-[#15803D]">مسموح (أعلى من المطور)</td>
                <td className="px-5 py-3 text-[#64748B]">مخصص لـ {snapshot.config.queenAlias}</td>
                <td className="px-5 py-3 text-[#B91C1C]">ممنوع</td>
              </tr>
              <tr>
                <td className="px-5 py-3 text-[#0F172A]">حذف أو خفض مقام المطور</td>
                <td className="px-5 py-3 font-medium text-[#B45309]">ممنوع — خط أحمر محفوظ</td>
                <td className="px-5 py-3 font-medium text-[#B45309]">محمي بشكل دائم</td>
                <td className="px-5 py-3 text-[#B91C1C]">ممنوع</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
