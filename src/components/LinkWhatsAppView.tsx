import { useState } from 'react';
import { QrCode, KeyRound, RefreshCw, LogOut, CheckCircle2, Copy, Check } from 'lucide-react';
import type { BotStatusSnapshot } from '../bot/types';
import { formatLocalEgyptPhone } from '../bot/logic';

interface LinkWhatsAppViewProps {
  snapshot: BotStatusSnapshot;
  busyAction: string | null;
  onStartQr: () => void;
  onRequestPairing: (phone: string) => void;
  onLogout: () => void;
}

export function LinkWhatsAppView({
  snapshot,
  busyAction,
  onStartQr,
  onRequestPairing,
  onLogout,
}: LinkWhatsAppViewProps) {
  const [mode, setMode] = useState<'qr' | 'pairing'>('qr');
  const [pairingPhone, setPairingPhone] = useState(
    formatLocalEgyptPhone(snapshot.config.botNumber)
  );
  const [copiedCode, setCopiedCode] = useState(false);

  const isConnected = snapshot.whatsapp.state === 'connected';
  const qrUrl = snapshot.whatsapp.qrDataUrl;
  const pairingCode = snapshot.whatsapp.pairingCode;

  async function handleCopyCode() {
    if (!pairingCode) return;
    try {
      await navigator.clipboard.writeText(pairingCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-[#64748B]">
            الرقم المخصص للربط:{' '}
            <span className="font-mono font-semibold tabular-nums text-[#0F172A]" dir="ltr">
              {formatLocalEgyptPhone(snapshot.config.botNumber)}
            </span>
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[#0F172A]">ربط واتساب بالبوت</h1>
        </div>

        <div className="inline-flex rounded-lg border border-[#E5E7EB] bg-[#F1F5F9] p-1" role="tablist" aria-label="طريقة الربط">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'qr'}
            onClick={() => setMode('qr')}
            className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 text-sm font-medium transition-colors ${
              mode === 'qr' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            <QrCode className="h-4 w-4" />
            QR Code
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'pairing'}
            onClick={() => setMode('pairing')}
            className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 text-sm font-medium transition-colors ${
              mode === 'pairing' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            <KeyRound className="h-4 w-4" />
            كود الربط
          </button>
        </div>
      </div>

      {/* Connected state */}
      {isConnected && (
        <div className="flex flex-col gap-4 rounded-xl border border-[#15803D]/30 bg-[#F0FDF4] p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#15803D]" />
            <div>
              <h2 className="text-base font-semibold text-[#14532D]">واتساب مربوط ويعمل الآن</h2>
              <p className="mt-0.5 text-sm text-[#166534]">
                الحساب المتصل:{' '}
                <span className="font-mono font-semibold tabular-nums" dir="ltr">
                  {snapshot.whatsapp.connectedPhone || formatLocalEgyptPhone(snapshot.config.botNumber)}
                </span>{' '}
                · الجلسة محفوظة تلقائياً في{' '}
                <span className="font-mono text-xs">data/auth_info</span>.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            disabled={busyAction === 'logout'}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[#B91C1C]/30 bg-white px-4 text-sm font-medium text-[#B91C1C] transition-colors hover:bg-[#FEF2F2] disabled:opacity-60"
          >
            <LogOut className="h-4 w-4" />
            {busyAction === 'logout' ? 'جاري الفصل...' : 'فصل الحساب'}
          </button>
        </div>
      )}

      {/* Error banner */}
      {snapshot.whatsapp.lastError && (
        <div className="rounded-xl border border-[#B91C1C]/25 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
          آخر ملاحظة اتصال: {snapshot.whatsapp.lastError}
        </div>
      )}

      {/* Main linking workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="flex flex-col items-center justify-center rounded-xl border border-[#E5E7EB] bg-white p-8 text-center">
          {mode === 'qr' ? (
            <>
              <div className="flex h-[260px] w-[260px] items-center justify-center overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]">
                {qrUrl ? (
                  <img
                    src={qrUrl}
                    alt={`رمز QR لربط واتساب ببوت ${snapshot.config.botName}`}
                    className="h-full w-full object-contain p-2"
                  />
                ) : (
                  <div className="space-y-2 px-6 text-center">
                    <QrCode className="mx-auto h-10 w-10 text-[#94A3B8]" />
                    <p className="text-sm font-medium text-[#334155]">
                      {snapshot.whatsapp.state === 'connecting'
                        ? 'جاري تجهيز رمز QR...'
                        : 'اضغط بالأسفل لتوليد رمز QR'}
                    </p>
                    <p className="text-xs text-[#64748B]">
                      يتحدث الرمز تلقائياً من محرك Baileys
                    </p>
                  </div>
                )}
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={onStartQr}
                  disabled={busyAction === 'start_qr'}
                  className="inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#0F766E] px-5 text-sm font-medium text-white transition-colors hover:bg-[#115E59] disabled:opacity-60"
                >
                  <RefreshCw className={`h-4 w-4 ${busyAction === 'start_qr' || snapshot.whatsapp.state === 'connecting' ? 'animate-spin' : ''}`} />
                  {qrUrl ? 'تحديث QR Code' : 'توليد QR Code'}
                </button>
                {!isConnected && (
                  <button
                    type="button"
                    onClick={onLogout}
                    disabled={busyAction === 'logout'}
                    className="inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[#D1D5DB] bg-white px-4 text-sm font-medium text-[#334155] transition-colors hover:bg-[#F8FAFC] disabled:opacity-60"
                  >
                    إعادة تعيين الجلسة
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="w-full max-w-sm space-y-4 text-right">
              <div>
                <label htmlFor="pairing-phone" className="block text-sm font-medium text-[#0F172A]">
                  رقم واتساب الذي سيعمل عليه البوت
                </label>
                <input
                  id="pairing-phone"
                  type="tel"
                  dir="ltr"
                  value={pairingPhone}
                  onChange={(e) => setPairingPhone(e.target.value)}
                  placeholder="01032973995"
                  className="mt-1.5 h-11 w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 font-mono text-base text-[#0F172A] focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                />
              </div>

              <button
                type="button"
                onClick={() => onRequestPairing(pairingPhone)}
                disabled={busyAction === 'pair'}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-5 text-sm font-medium text-white transition-colors hover:bg-[#115E59] disabled:opacity-60"
              >
                <KeyRound className="h-4 w-4" />
                {busyAction === 'pair' ? 'جاري توليد الكود...' : 'توليد كود الربط (8 أرقام)'}
              </button>

              {pairingCode && (
                <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-4 text-center">
                  <p className="text-xs text-[#64748B]">أدخل هذا الكود في واتساب</p>
                  <p className="mt-2 font-mono text-2xl font-bold tracking-[0.25em] text-[#0F172A]" dir="ltr">
                    {pairingCode}
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#0F766E] hover:underline"
                  >
                    {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedCode ? 'تم النسخ' : 'نسخ الكود'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Instructions panel */}
        <div className="flex flex-col justify-between rounded-xl border border-[#E5E7EB] bg-white p-6">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">خطوات الربط السريع</h2>
            <ol className="mt-4 space-y-3.5 text-sm leading-relaxed text-[#334155]">
              <li>
                <span className="font-semibold text-[#0F172A]">01.</span> افتح واتساب على الهاتف الخاص بالرقم{' '}
                <span className="font-mono font-semibold tabular-nums" dir="ltr">
                  {formatLocalEgyptPhone(snapshot.config.botNumber)}
                </span>
                .
              </li>
              <li>
                <span className="font-semibold text-[#0F172A]">02.</span> ادخل على القائمة ثم{' '}
                <span className="font-medium text-[#0F172A]">الأجهزة المرتبطة</span> واضغط{' '}
                <span className="font-medium text-[#0F172A]">ربط جهاز</span>.
              </li>
              <li>
                <span className="font-semibold text-[#0F172A]">03.</span> وجّه الكاميرا نحو رمز QR الظاهر بجانبك أو اختر{' '}
                <span className="font-medium text-[#0F172A]">الربط برقم الهاتف</span> وأدخل الكود.
              </li>
              <li>
                <span className="font-semibold text-[#0F172A]">04.</span> بمجرد الاتصال، يبدأ البوت تلقائياً بإرسال نقطة (
                <span className="font-mono font-semibold">{snapshot.config.keepAliveMessage}</span>) كل{' '}
                {snapshot.config.keepAliveIntervalMinutes} دقائق إلى{' '}
                <span className="font-mono font-semibold tabular-nums" dir="ltr">
                  {formatLocalEgyptPhone(snapshot.config.keepAliveTargetNumber)}
                </span>{' '}
                لإبقاء SnapDeploy شغالاً.
              </li>
            </ol>
          </div>

          <div className="mt-6 border-t border-[#F1F5F9] pt-4 text-xs leading-relaxed text-[#64748B]">
            حالة محرك الاتصال: إعادة الاتصال التلقائي مفعّلة مع حفظ الجلسة محلياً لتفادي تسجيل الخروج بعد إعادة التشغيل.
          </div>
        </div>
      </div>
    </div>
  );
}
