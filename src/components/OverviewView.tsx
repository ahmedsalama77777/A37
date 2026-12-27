import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Download,
  QrCode,
  Send,
  Trash2,
  MessageSquare,
  ShieldCheck,
} from 'lucide-react';
import type { BotStatusSnapshot } from '../bot/types';
import {
  calculateCycleStats,
  formatCountdownMMSS,
  formatLocalEgyptPhone,
  getSecondsUntilNextPing,
  isValidCompleteEgyptMobile,
} from '../bot/logic';

interface OverviewViewProps {
  snapshot: BotStatusSnapshot;
  nowMs: number;
  busyAction: string | null;
  onNavigate: (tab: 'overview' | 'link' | 'simulator' | 'roles' | 'hosting') => void;
  onSendPingNow: () => void;
  onClearMemory: () => void;
  onClearLogs: () => void;
}

function getWhatsAppLabel(state: BotStatusSnapshot['whatsapp']['state']): {
  text: string;
  colorClass: string;
} {
  switch (state) {
    case 'connected':
      return { text: 'متصل ويعمل', colorClass: 'text-[#15803D]' };
    case 'qr_ready':
      return { text: 'في انتظار مسح QR', colorClass: 'text-[#B45309]' };
    case 'pairing_ready':
      return { text: 'كود الربط جاهز', colorClass: 'text-[#B45309]' };
    case 'connecting':
      return { text: 'جاري الاتصال', colorClass: 'text-[#0F766E]' };
    case 'logged_out':
      return { text: 'تم تسجيل الخروج', colorClass: 'text-[#B91C1C]' };
    case 'error':
      return { text: 'تعذّر الاتصال', colorClass: 'text-[#B91C1C]' };
    default:
      return { text: 'غير مربوط بعد', colorClass: 'text-[#475569]' };
  }
}

export function OverviewView({
  snapshot,
  nowMs,
  busyAction,
  onNavigate,
  onSendPingNow,
  onClearMemory,
  onClearLogs,
}: OverviewViewProps) {
  const waStatus = getWhatsAppLabel(snapshot.whatsapp.state);
  const secondsLeft = getSecondsUntilNextPing(snapshot.keepAlive.nextPingAt, nowMs);
  const cycleStats = calculateCycleStats(
    snapshot.config.cycleStartedAt,
    snapshot.config.snapDeployCycleHours,
    nowMs
  );
  const displayRamMb = snapshot.runtime.isProduction
    ? snapshot.runtime.memoryRssMb
    : snapshot.runtime.memoryHeapMb;
  const ramPercent = Math.min(
    100,
    Math.round((displayRamMb / Math.max(1, snapshot.runtime.memoryLimitMb)) * 100)
  );
  const queenComplete = isValidCompleteEgyptMobile(snapshot.config.queenNumber);

  return (
    <div className="space-y-6">
      {/* Top concise intro + primary CTA */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-[#64748B]">
            بوت واتساب ذكاء اصطناعي · نموذج{' '}
            <span className="font-mono text-[#0F172A]" dir="ltr">{snapshot.gemini.model}</span>
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
            مركز تشغيل {snapshot.config.botName}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onSendPingNow}
            disabled={busyAction === 'ping'}
            className="inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[#D1D5DB] bg-white px-4 text-sm font-medium text-[#0F172A] transition-colors hover:bg-[#F1F5F9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E] disabled:opacity-60"
          >
            <Send className="h-4 w-4 text-[#0F766E]" />
            {busyAction === 'ping' ? 'جاري الإرسال...' : 'إرسال نقطة الآن'}
          </button>

          <button
            type="button"
            onClick={() => onNavigate('link')}
            className="inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#0F766E] px-4 text-sm font-medium text-white transition-colors hover:bg-[#115E59] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E]"
          >
            <QrCode className="h-4 w-4" />
            {snapshot.whatsapp.state === 'connected' ? 'إدارة اتصال واتساب' : 'ربط عبر QR Code'}
          </button>
        </div>
      </div>

      {/* Warning banner only when Queen number is incomplete or Gemini key missing */}
      {(!queenComplete || !snapshot.gemini.configured) && (
        <div className="flex flex-col gap-3 rounded-xl border border-[#F59E0B]/35 bg-[#FFFBEB] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#B45309]" />
            <div className="space-y-1 text-sm text-[#78350F]">
              {!queenComplete && (
                <p>
                  رقم {snapshot.config.queenAlias} ({snapshot.config.queenName}) غير مكتمل —{' '}
                  <span className="font-mono font-semibold" dir="ltr">
                    {snapshot.config.queenNumber}
                  </span>
                </p>
              )}
              {!snapshot.gemini.configured && (
                <p>
                  مفتاح Gemini غير متاح في متغيرات البيئة حالياً — أضف{' '}
                  <span className="font-mono font-semibold" dir="ltr">GEMINI_API_KEY</span> في إعدادات الاستضافة أو Secrets ليعمل الرد الذكي.
                </p>
              )}
            </div>
          </div>
          {!queenComplete && (
            <button
              type="button"
              onClick={() => onNavigate('roles')}
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#D97706]/40 bg-white px-3.5 text-xs font-semibold text-[#92400E] transition-colors hover:bg-[#FEF3C7]"
            >
              إكمال الرقم
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* 4-column flat operational KPI strip */}
      <section aria-label="المؤشرات الرئيسية" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 text-right">
          <p className="text-xs font-medium text-[#64748B]">حالة واتساب</p>
          <p className={`mt-2 flex items-center gap-2 text-lg font-bold ${waStatus.colorClass}`}>
            {snapshot.whatsapp.state === 'connected' ? (
              <span className="h-2 w-2 rounded-full bg-[#15803D]" aria-hidden="true" />
            ) : null}
            {waStatus.text}
          </p>
          <p className="mt-2 text-xs text-[#64748B]">
            <span dir="ltr" className="inline-block font-mono tabular-nums">
              {snapshot.whatsapp.connectedPhone || formatLocalEgyptPhone(snapshot.config.botNumber)}
            </span>
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 text-right">
          <p className="text-xs font-medium text-[#64748B]">
            النبض القادم ({snapshot.config.keepAliveMessage})
          </p>
          <p className="mt-2 text-2xl font-bold text-[#0F172A]">
            {snapshot.keepAlive.enabled ? (
              <span dir="ltr" className="inline-block font-mono tabular-nums">
                {formatCountdownMMSS(secondsLeft)}
              </span>
            ) : (
              'متوقف'
            )}
          </p>
          <p className="mt-1.5 text-xs text-[#64748B]">
            كل {snapshot.keepAlive.intervalMinutes} د إلى{' '}
            <span className="inline-block font-mono tabular-nums" dir="ltr">
              {formatLocalEgyptPhone(snapshot.config.keepAliveTargetNumber)}
            </span>
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 text-right">
          <p className="text-xs font-medium text-[#64748B]">دورة SnapDeploy</p>
          <p className="mt-2 text-2xl font-bold text-[#0F172A]">
            <span className="font-mono tabular-nums">{cycleStats.remainingHours}</span>
            <span className="mr-1.5 font-sans text-sm font-normal text-[#64748B]">ساعة متبقية</span>
          </p>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
            <div
              className="h-full rounded-full bg-[#0F766E] transition-all duration-300"
              style={{ width: `${Math.max(2, cycleStats.percentUsed)}%` }}
            />
          </div>
          <p className="mt-1.5 text-xs tabular-nums text-[#64748B]">
            مضى {cycleStats.elapsedHours} من أصل {snapshot.config.snapDeployCycleHours} ساعة
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 text-right">
          <p className="text-xs font-medium text-[#64748B]">
            {snapshot.runtime.isProduction ? 'الذاكرة (SnapDeploy)' : 'ذاكرة البوت (تطوير)'}
          </p>
          <p className="mt-2 text-2xl font-bold text-[#0F172A]">
            <span dir="ltr" className="inline-block font-mono tabular-nums">
              {displayRamMb}
              <span className="ml-1 text-sm font-normal text-[#64748B]">
                / {snapshot.runtime.memoryLimitMb} MB
              </span>
            </span>
          </p>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                ramPercent > 82 ? 'bg-[#B91C1C]' : ramPercent > 65 ? 'bg-[#B45309]' : 'bg-[#0F766E]'
              }`}
              style={{ width: `${Math.max(4, ramPercent)}%` }}
            />
          </div>
          <p className="mt-1.5 text-xs text-[#64748B]">
            Gemini: {snapshot.gemini.configured ? 'جاهز للرد' : 'ينتظر المفتاح'} · {snapshot.gemini.totalReplies} رد
          </p>
        </div>
      </section>

      {/* Main 2-column balanced workspace: Pre-configured Numbers + Quick Controls */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-[#E5E7EB] bg-white lg:col-span-2">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4">
            <h2 className="text-base font-semibold text-[#0F172A]">الأرقام المربوطة والصلاحيات</h2>
            <button
              type="button"
              onClick={() => onNavigate('roles')}
              className="text-xs font-medium text-[#0F766E] transition-colors hover:underline"
            >
              تعديل الصلاحيات
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-[#E5E7EB] text-xs font-medium text-[#64748B]">
                  <th className="px-5 py-3 font-medium">الدور</th>
                  <th className="px-5 py-3 font-medium">الرقم</th>
                  <th className="px-5 py-3 font-medium">مستوى الصلاحية</th>
                  <th className="px-5 py-3 font-medium">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                <tr className="transition-colors hover:bg-[#F8FAFC]">
                  <td className="px-5 py-3.5 font-medium text-[#9F1239]">
                    {snapshot.config.queenAlias} ({snapshot.config.queenName})
                  </td>
                  <td className="px-5 py-3.5 font-mono text-xs tabular-nums text-[#0F172A]" dir="ltr">
                    {snapshot.config.queenNumber}
                  </td>
                  <td className="px-5 py-3.5 text-[#334155]">أعلى صلاحية تشغيلية (تتجاوز المطور)</td>
                  <td className="px-5 py-3.5 text-xs">
                    {queenComplete ? (
                      <span className="inline-flex items-center gap-1 text-[#15803D]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        مفعل
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[#B45309]">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        ناقص أرقام
                      </span>
                    )}
                  </td>
                </tr>
                <tr className="transition-colors hover:bg-[#F8FAFC]">
                  <td className="px-5 py-3.5 font-medium text-[#0F172A]">
                    {snapshot.config.developerName}
                  </td>
                  <td className="px-5 py-3.5 font-mono text-xs tabular-nums text-[#0F172A]" dir="ltr">
                    {formatLocalEgyptPhone(snapshot.config.developerNumber)}
                  </td>
                  <td className="px-5 py-3.5 text-[#334155]">
                    صلاحية كاملة + مستقبل نبض (<span className="font-mono">{snapshot.config.keepAliveMessage}</span>)
                  </td>
                  <td className="px-5 py-3.5 text-xs">
                    <span className="inline-flex items-center gap-1 text-[#0F766E]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      محمي دائماً
                    </span>
                  </td>
                </tr>
                <tr className="transition-colors hover:bg-[#F8FAFC]">
                  <td className="px-5 py-3.5 font-medium text-[#0F172A]">
                    حساب البوت ({snapshot.config.botName})
                  </td>
                  <td className="px-5 py-3.5 font-mono text-xs tabular-nums text-[#0F172A]" dir="ltr">
                    {formatLocalEgyptPhone(snapshot.config.botNumber)}
                  </td>
                  <td className="px-5 py-3.5 text-[#334155]">الرقم الذي يتم ربطه بـ QR Code</td>
                  <td className="px-5 py-3.5 text-xs text-[#64748B]">{waStatus.text}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-[#E5E7EB] bg-white p-5">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">إجراءات سريعة</h2>
            <p className="mt-1 text-xs text-[#64748B]">
              اختبار البوت أو تنظيف الذاكرة للحفاظ على أداء السيرفر ضمن 512MB.
            </p>
            <div className="mt-4 space-y-2.5">
              <a
                href="/api/export/snapdeploy"
                download="A37-SnapDeploy.zip"
                className="flex h-10 w-full items-center justify-between rounded-lg bg-[#0F766E] px-3.5 text-sm font-medium text-white transition-colors hover:bg-[#115E59]"
              >
                <span className="flex items-center gap-2">
                  <Download className="h-4 w-4" />
                  تحميل ملفات {snapshot.config.botName} لـ SnapDeploy
                </span>
                <span className="font-mono text-xs opacity-90">ZIP</span>
              </a>

              <button
                type="button"
                onClick={() => onNavigate('simulator')}
                className="flex h-10 w-full items-center justify-between rounded-lg border border-[#E5E7EB] px-3.5 text-sm font-medium text-[#0F172A] transition-colors hover:bg-[#F8FAFC]"
              >
                <span className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-[#0F766E]" />
                  تجربة الصوت والصور والرد الذكي
                </span>
                <ArrowLeft className="h-4 w-4 text-[#94A3B8]" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('hosting')}
                className="flex h-10 w-full items-center justify-between rounded-lg border border-[#E5E7EB] px-3.5 text-sm font-medium text-[#0F172A] transition-colors hover:bg-[#F8FAFC]"
              >
                <span className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-[#0F766E]" />
                  إعدادات SnapDeploy والنبض
                </span>
                <ArrowLeft className="h-4 w-4 text-[#94A3B8]" />
              </button>

              <button
                type="button"
                onClick={onClearMemory}
                disabled={busyAction === 'clear_memory'}
                className="flex h-10 w-full items-center justify-between rounded-lg border border-[#E5E7EB] px-3.5 text-sm font-medium text-[#0F172A] transition-colors hover:bg-[#F8FAFC] disabled:opacity-60"
              >
                <span className="flex items-center gap-2">
                  <Trash2 className="h-4 w-4 text-[#64748B]" />
                  {busyAction === 'clear_memory' ? 'جاري التنظيف...' : 'مسح ذاكرة المحادثات من الرام'}
                </span>
                <span className="font-mono text-xs tabular-nums text-[#64748B]">
                  {snapshot.runtime.cachedChatsCount}
                </span>
              </button>
            </div>
          </div>

          <div className="mt-5 border-t border-[#F1F5F9] pt-4 text-xs text-[#64748B]">
            إجمالي نقاط الإبقاء الحي المرسلة:{' '}
            <span className="font-mono font-semibold tabular-nums text-[#0F172A]">
              {snapshot.keepAlive.totalPingsSent}
            </span>
          </div>
        </div>
      </section>

      {/* Activity log table */}
      <section className="rounded-xl border border-[#E5E7EB] bg-white">
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4">
          <h2 className="text-base font-semibold text-[#0F172A]">آخر الأحداث والعمليات</h2>
          {snapshot.recentLogs.length > 0 && (
            <button
              type="button"
              onClick={onClearLogs}
              className="text-xs font-medium text-[#64748B] transition-colors hover:text-[#B91C1C]"
            >
              مسح السجل
            </button>
          )}
        </div>

        {snapshot.recentLogs.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-[#64748B]">
            لا توجد أحداث مسجّلة حتى الآن. ابدأ بربط واتساب أو تجربة المحاكي.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-[#E5E7EB] text-xs font-medium text-[#64748B]">
                  <th className="px-5 py-2.5 font-medium">الوقت</th>
                  <th className="px-5 py-2.5 font-medium">النوع</th>
                  <th className="px-5 py-2.5 font-medium">التفاصيل</th>
                  <th className="px-5 py-2.5 font-medium">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {snapshot.recentLogs.slice(0, 12).map((log) => (
                  <tr key={log.id} className="transition-colors hover:bg-[#F8FAFC]">
                    <td className="whitespace-nowrap px-5 py-3 font-mono text-xs tabular-nums text-[#64748B]" dir="ltr">
                      {new Date(log.timestamp).toLocaleTimeString('ar-EG', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-xs text-[#475569]">
                      {log.type === 'keepalive'
                        ? 'نبض'
                        : log.type === 'command'
                          ? 'أمر'
                          : log.type === 'message'
                            ? 'رسالة'
                            : log.type === 'connection'
                              ? 'اتصال'
                              : log.type === 'error'
                                ? 'خطأ'
                                : 'نظام'}
                    </td>
                    <td className="px-5 py-3 text-[#0F172A]">{log.summary}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-xs font-medium">
                      {log.status === 'ok' ? (
                        <span className="text-[#15803D]">تم</span>
                      ) : log.status === 'warning' ? (
                        <span className="text-[#B45309]">تنبيه</span>
                      ) : (
                        <span className="text-[#B91C1C]">خطأ</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
