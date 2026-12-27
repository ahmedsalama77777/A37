import { useState, useEffect } from 'react';
import { Send, RotateCcw, Copy, Check, Save, Trash2, Download } from 'lucide-react';
import type { BotConfig, BotStatusSnapshot } from '../bot/types';
import {
  calculateCycleStats,
  formatCountdownMMSS,
  formatLocalEgyptPhone,
  getSecondsUntilNextPing,
} from '../bot/logic';

interface HostingKeepAliveViewProps {
  snapshot: BotStatusSnapshot;
  nowMs: number;
  busyAction: string | null;
  onSaveConfig: (patch: Partial<BotConfig>) => Promise<{ ok: boolean; error?: string }>;
  onSendPingNow: () => void;
  onResetCycle: () => void;
  onClearMemory: () => void;
}

const DOCKERFILE_SNIPPET = `FROM node:22-alpine

# Required by Baileys / HTTPS connections on minimal Alpine images
RUN apk add --no-cache git ca-certificates

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund --legacy-peer-deps

COPY . .
RUN npm run build && mkdir -p /app/data

ENV NODE_ENV=production
ENV PORT=3000
# Keep Node memory safely within SnapDeploy 512MB RAM limit
ENV NODE_OPTIONS="--max-old-space-size=384"

EXPOSE 3000

HEALTHCHECK --interval=60s --timeout=5s --start-period=20s --retries=3 \\
  CMD wget -qO- http://localhost:3000/health || exit 1

CMD ["npm", "start"]`;

export function HostingKeepAliveView({
  snapshot,
  nowMs,
  busyAction,
  onSaveConfig,
  onSendPingNow,
  onResetCycle,
  onClearMemory,
}: HostingKeepAliveViewProps) {
  const [keepAliveEnabled, setKeepAliveEnabled] = useState(snapshot.config.keepAliveEnabled);
  const [intervalMinutes, setIntervalMinutes] = useState(snapshot.config.keepAliveIntervalMinutes);
  const [targetNumber, setTargetNumber] = useState(
    formatLocalEgyptPhone(snapshot.config.keepAliveTargetNumber)
  );
  const [pingMessage, setPingMessage] = useState(snapshot.config.keepAliveMessage);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  useEffect(() => {
    setKeepAliveEnabled(snapshot.config.keepAliveEnabled);
    setIntervalMinutes(snapshot.config.keepAliveIntervalMinutes);
    setTargetNumber(formatLocalEgyptPhone(snapshot.config.keepAliveTargetNumber));
    setPingMessage(snapshot.config.keepAliveMessage);
  }, [snapshot.config]);

  const secondsLeft = getSecondsUntilNextPing(snapshot.keepAlive.nextPingAt, nowMs);
  const cycleStats = calculateCycleStats(
    snapshot.config.cycleStartedAt,
    snapshot.config.snapDeployCycleHours,
    nowMs
  );

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  }

  async function handleSaveKeepAlive(e: React.FormEvent) {
    e.preventDefault();
    setSaveMessage(null);
    const res = await onSaveConfig({
      keepAliveEnabled,
      keepAliveIntervalMinutes: Number(intervalMinutes) || 10,
      keepAliveTargetNumber: targetNumber,
      keepAliveMessage: pingMessage || '.',
    });
    if (res.ok) {
      setSaveMessage('تم تحديث إعدادات النبض التلقائي.');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-[#64748B]">
          مصمم خصيصاً لخطة SnapDeploy (512MB RAM · إغلاق بعد 15 دقيقة خمول · دورة 100 ساعة)
        </p>
        <h1 className="mt-1 text-2xl font-bold text-[#0F172A]">النبض والاستضافة</h1>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Keep-Alive Scheduler */}
        <form onSubmit={handleSaveKeepAlive} className="space-y-4 rounded-xl border border-[#E5E7EB] bg-white p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">نبض الإبقاء الحي</h2>
              <p className="mt-1 text-xs text-[#64748B]">
                يرسل نقطة كل {intervalMinutes} دقائق قبل مهلة إغلاق SnapDeploy (15 دقيقة).
              </p>
            </div>
            <div className="text-left font-mono text-2xl font-bold tabular-nums text-[#0F766E]" dir="ltr">
              {snapshot.keepAlive.enabled ? formatCountdownMMSS(secondsLeft) : 'OFF'}
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-3.5">
            <span className="text-sm font-medium text-[#0F172A]">تشغيل إرسال النقطة تلقائياً</span>
            <input
              type="checkbox"
              checked={keepAliveEnabled}
              onChange={(e) => setKeepAliveEnabled(e.target.checked)}
              className="h-5 w-5 accent-[#0F766E]"
            />
          </label>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="ka-target" className="block text-xs font-medium text-[#475569]">
                الرقم المستقبِل
              </label>
              <input
                id="ka-target"
                type="tel"
                dir="ltr"
                value={targetNumber}
                onChange={(e) => setTargetNumber(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 font-mono text-sm text-[#0F172A] focus:border-[#0F766E] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="ka-interval" className="block text-xs font-medium text-[#475569]">
                الفاصل (دقائق)
              </label>
              <input
                id="ka-interval"
                type="number"
                min={1}
                max={14}
                value={intervalMinutes}
                onChange={(e) => setIntervalMinutes(Number(e.target.value))}
                className="mt-1 h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#0F766E] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ka-msg" className="block text-xs font-medium text-[#475569]">
              نص رسالة النبض
            </label>
            <input
              id="ka-msg"
              type="text"
              value={pingMessage}
              onChange={(e) => setPingMessage(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 font-mono text-sm text-[#0F172A] focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          {saveMessage && <p className="text-xs font-medium text-[#15803D]">{saveMessage}</p>}

          {snapshot.keepAlive.lastPingDetail && (
            <p className="rounded-lg bg-[#F8FAFC] px-3 py-2 text-xs text-[#475569]">
              آخر نتيجة: {snapshot.keepAlive.lastPingDetail}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="submit"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 text-sm font-medium text-white transition-colors hover:bg-[#115E59]"
            >
              <Save className="h-4 w-4" />
              حفظ الجدول
            </button>
            <button
              type="button"
              onClick={onSendPingNow}
              disabled={busyAction === 'ping'}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-4 text-sm font-medium text-[#0F172A] transition-colors hover:bg-[#F8FAFC] disabled:opacity-60"
            >
              <Send className="h-4 w-4 text-[#0F766E]" />
              {busyAction === 'ping' ? 'جاري الإرسال...' : 'إرسال نقطة الآن'}
            </button>
          </div>
        </form>

        {/* 100-hour cycle & 512MB RAM monitor */}
        <div className="flex flex-col justify-between space-y-5 rounded-xl border border-[#E5E7EB] bg-white p-6">
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">عداد الـ 100 ساعة على SnapDeploy</h2>
              <p className="mt-1 text-xs text-[#64748B]">
                لتعرف متى يحين موعد تجديد الدورة وإعادة تشغيل الاستضافة.
              </p>
            </div>

            <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-4">
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-bold text-[#0F172A]">
                  <span className="font-mono tabular-nums">{cycleStats.remainingHours}</span>
                  <span className="mr-1.5 text-base font-medium text-[#475569]">ساعة متبقية</span>
                </span>
                <span className="font-mono text-xs tabular-nums text-[#64748B]" dir="ltr">
                  {cycleStats.percentUsed}%
                </span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                <div
                  className="h-full rounded-full bg-[#0F766E] transition-all duration-300"
                  style={{ width: `${Math.max(2, cycleStats.percentUsed)}%` }}
                />
              </div>
              <p className="mt-2 text-xs tabular-nums text-[#64748B]">
                مضى {cycleStats.elapsedHours} من {snapshot.config.snapDeployCycleHours} ساعة
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg border border-[#E5E7EB] p-3.5 text-right">
                <p className="text-xs text-[#64748B]">
                  {snapshot.runtime.isProduction ? 'استهلاك الرام (RSS)' : 'ذاكرة البوت (تطوير)'}
                </p>
                <p className="mt-1 text-lg font-bold text-[#0F172A]">
                  <span dir="ltr" className="inline-block font-mono tabular-nums">
                    {snapshot.runtime.isProduction
                      ? snapshot.runtime.memoryRssMb
                      : snapshot.runtime.memoryHeapMb}{' '}
                    / 512 MB
                  </span>
                </p>
              </div>
              <div className="rounded-lg border border-[#E5E7EB] p-3.5 text-right">
                <p className="text-xs text-[#64748B]">المحادثات المحفوظة بالذاكرة</p>
                <p className="mt-1 text-lg font-bold text-[#0F172A]">
                  <span dir="ltr" className="inline-block font-mono tabular-nums">
                    {snapshot.runtime.cachedChatsCount} / 40
                  </span>
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 border-t border-[#F1F5F9] pt-4">
            <button
              type="button"
              onClick={onResetCycle}
              disabled={busyAction === 'reset_cycle'}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-4 text-sm font-medium text-[#0F172A] transition-colors hover:bg-[#F8FAFC] disabled:opacity-60"
            >
              <RotateCcw className="h-4 w-4" />
              تصفير دورة 100 ساعة
            </button>
            <button
              type="button"
              onClick={onClearMemory}
              disabled={busyAction === 'clear_memory'}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-4 text-sm font-medium text-[#475569] transition-colors hover:bg-[#F8FAFC] disabled:opacity-60"
            >
              <Trash2 className="h-4 w-4" />
              تنظيف الذاكرة
            </button>
          </div>
        </div>
      </div>

      {/* SnapDeploy deployment recipe */}
      <section className="rounded-xl border border-[#E5E7EB] bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">دليل وتحميل ملفات الرفع على SnapDeploy</h2>
            <p className="mt-1 text-sm text-[#64748B]">
              المشروع مجهز بالكامل لخطة 512MB مع أرقام {snapshot.config.developerName} و{snapshot.config.queenName} وإعدادات {snapshot.config.botName}.
            </p>
          </div>
          <a
            href="/api/export/snapdeploy"
            download="A37-SnapDeploy.zip"
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#0F766E] px-5 text-sm font-medium text-white transition-colors hover:bg-[#115E59]"
          >
            <Download className="h-4 w-4" />
            تحميل الملفات (ZIP)
          </a>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5">
              <div>
                <p className="text-xs text-[#64748B]">Build Command</p>
                <code className="font-mono text-xs text-[#0F172A]">npm run build</code>
              </div>
              <button
                type="button"
                onClick={() => void copyText('build', 'npm run build')}
                aria-label="نسخ أمر البناء"
                className="p-1.5 text-[#64748B] hover:text-[#0F766E]"
              >
                {copiedKey === 'build' ? <Check className="h-4 w-4 text-[#15803D]" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5">
              <div>
                <p className="text-xs text-[#64748B]">Start Command</p>
                <code className="font-mono text-xs text-[#0F172A]">npm start</code>
              </div>
              <button
                type="button"
                onClick={() => void copyText('start', 'npm start')}
                aria-label="نسخ أمر التشغيل"
                className="p-1.5 text-[#64748B] hover:text-[#0F766E]"
              >
                {copiedKey === 'start' ? <Check className="h-4 w-4 text-[#15803D]" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5">
              <div>
                <p className="text-xs text-[#64748B]">Health Check URL</p>
                <div className="flex items-center gap-2 text-xs text-[#0F172A]">
                  <code className="font-mono" dir="ltr">/health</code>
                  <span className="text-[#64748B]">و</span>
                  <code className="font-mono" dir="ltr">/ping</code>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void copyText('health', '/health')}
                aria-label="نسخ رابط الفحص"
                className="p-1.5 text-[#64748B] hover:text-[#0F766E]"
              >
                {copiedKey === 'health' ? <Check className="h-4 w-4 text-[#15803D]" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>

            <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#475569]">
              متغير البيئة المطلوب في SnapDeploy:{' '}
              <code className="font-mono font-semibold text-[#0F172A]">GEMINI_API_KEY</code>
              <br />
              المنفذ:{' '}
              <code className="font-mono font-semibold text-[#0F172A]">PORT=3000</code>
            </div>
          </div>

          <div className="flex flex-col overflow-hidden rounded-lg border border-[#E5E7EB] bg-[#0F172A]">
            <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-2">
              <span className="font-mono text-xs text-[#CBD5E1]">Dockerfile</span>
              <button
                type="button"
                onClick={() => void copyText('docker', DOCKERFILE_SNIPPET)}
                className="inline-flex items-center gap-1 text-xs text-[#CBD5E1] hover:text-white"
              >
                {copiedKey === 'docker' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedKey === 'docker' ? 'تم النسخ' : 'نسخ'}
              </button>
            </div>
            <pre className="overflow-x-auto p-3.5 text-left font-mono text-xs leading-relaxed text-[#E2E8F0]" dir="ltr">
              {DOCKERFILE_SNIPPET}
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
