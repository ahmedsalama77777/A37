import { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard,
  QrCode,
  MessageSquare,
  ShieldCheck,
  Activity,
  Menu,
  X,
  RefreshCw,
  Download,
} from 'lucide-react';
import type { BotConfig, BotStatusSnapshot } from './bot/types';
import { OverviewView } from './components/OverviewView';
import { LinkWhatsAppView } from './components/LinkWhatsAppView';
import { ChatSimulatorView } from './components/ChatSimulatorView';
import { RolesPermissionsView } from './components/RolesPermissionsView';
import { HostingKeepAliveView } from './components/HostingKeepAliveView';

type TabKey = 'overview' | 'link' | 'simulator' | 'roles' | 'hosting';

const NAV_ITEMS: Array<{ key: TabKey; label: string; icon: typeof LayoutDashboard }> = [
  { key: 'overview', label: 'نظرة عامة', icon: LayoutDashboard },
  { key: 'link', label: 'ربط واتساب', icon: QrCode },
  { key: 'simulator', label: 'المحادثة والتجربة', icon: MessageSquare },
  { key: 'roles', label: 'الأرقام والصلاحيات', icon: ShieldCheck },
  { key: 'hosting', label: 'النبض والاستضافة', icon: Activity },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<BotStatusSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'warning' | 'error'; text: string } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const showNotice = useCallback((type: 'ok' | 'warning' | 'error', text: string) => {
    setNotice({ type, text });
  }, []);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/status');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as BotStatusSnapshot;
      setSnapshot(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'تعذّر الاتصال بخادم البوت');
    } finally {
      setLoading(false);
    }
  }, []);

  // Poll server snapshot every 3s (and every 1.5s while QR or pairing code is pending)
  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    const isPendingAuth =
      snapshot?.whatsapp.state === 'connecting' ||
      snapshot?.whatsapp.state === 'qr_ready' ||
      snapshot?.whatsapp.state === 'pairing_ready';
    const interval = setInterval(() => {
      void fetchStatus();
    }, isPendingAuth ? 1800 : 4000);
    return () => clearInterval(interval);
  }, [fetchStatus, snapshot?.whatsapp.state]);

  // Smooth 1-second local clock tick for live 10-minute keep-alive countdown
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Auto-dismiss transient notice
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  async function handleSaveConfig(patch: Partial<BotConfig>): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'تعذّر حفظ الإعدادات' };
      }
      if (data.snapshot) setSnapshot(data.snapshot);
      showNotice('ok', 'تم حفظ التغييرات بنجاح.');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'خطأ في الشبكة' };
    }
  }

  async function handleStartQr() {
    setBusyAction('start_qr');
    try {
      const res = await fetch('/api/whatsapp/start', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'فشل بدء جلسة QR');
      showNotice('ok', data.message || 'جاري تجهيز رمز QR...');
      setTimeout(() => void fetchStatus(), 900);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'تعذّر بدء الاتصال');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRequestPairing(phone: string) {
    setBusyAction('pair');
    try {
      const res = await fetch('/api/whatsapp/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذّر توليد كود الربط');
      showNotice('ok', data.message || 'جاري توليد كود الربط...');
      setTimeout(() => void fetchStatus(), 1500);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'تعذّر توليد كود الربط');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleLogout() {
    setBusyAction('logout');
    try {
      const res = await fetch('/api/whatsapp/logout', { method: 'POST' });
      const data = await res.json();
      if (data.snapshot) setSnapshot(data.snapshot);
      showNotice('warning', 'تم فصل حساب واتساب ومسح الجلسة.');
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'تعذّر تسجيل الخروج');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSendPingNow() {
    setBusyAction('ping');
    try {
      const res = await fetch('/api/keepalive/send', { method: 'POST' });
      const data = await res.json();
      if (data.snapshot) setSnapshot(data.snapshot);
      showNotice(data.status === 'ok' ? 'ok' : data.status === 'error' ? 'error' : 'warning', data.detail);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'تعذّر إرسال النقطة');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleResetCycle() {
    setBusyAction('reset_cycle');
    try {
      const res = await fetch('/api/config/reset-cycle', { method: 'POST' });
      const data = await res.json();
      if (data.snapshot) setSnapshot(data.snapshot);
      showNotice('ok', 'تم تصفير عداد دورة الـ 100 ساعة.');
    } catch {
      showNotice('error', 'تعذّر تصفير العداد');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleClearMemory() {
    setBusyAction('clear_memory');
    try {
      const res = await fetch('/api/memory/clear', { method: 'POST' });
      const data = await res.json();
      if (data.snapshot) setSnapshot(data.snapshot);
      showNotice('ok', 'تم تنظيف ذاكرة المحادثات من الرام.');
    } catch {
      showNotice('error', 'تعذّر مسح الذاكرة');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleClearLogs() {
    try {
      const res = await fetch('/api/logs/clear', { method: 'POST' });
      const data = await res.json();
      if (data.snapshot) setSnapshot(data.snapshot);
    } catch {
      // ignore
    }
  }

  const currentNavLabel = NAV_ITEMS.find((i) => i.key === activeTab)?.label || 'نظرة عامة';
  const botDisplayName = snapshot?.config.botName || 'A37';

  return (
    <div dir="rtl" className="min-h-screen bg-[#F6F7F8] text-[#0F172A]">
      <div className="flex min-h-screen">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 flex-col border-l border-[#E5E7EB] bg-white lg:flex">
          <div className="flex h-16 items-center border-b border-[#E5E7EB] px-6">
            <a
              href="#overview"
              onClick={(e) => {
                e.preventDefault();
                setActiveTab('overview');
              }}
              className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0"
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
                className="shrink-0 text-[#0F766E]"
              >
                <rect x="2" y="2" width="20" height="20" rx="6" fill="currentColor" />
                <path
                  d="M8.5 12.2L10.9 14.6L15.7 9.6"
                  stroke="white"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>{botDisplayName}</span>
            </a>
          </div>

          <nav className="flex-1 space-y-1 p-3" aria-label="القائمة الرئيسية">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`flex h-10 w-full items-center gap-3 rounded-lg px-3.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#0F766E]/10 text-[#0F766E]'
                      : 'text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="border-t border-[#E5E7EB] p-4 text-xs leading-relaxed text-[#64748B]">
            <p className="font-medium text-[#334155]">SnapDeploy · 512MB</p>
            <p className="mt-0.5 tabular-nums">نبض كل {snapshot?.config.keepAliveIntervalMinutes ?? 10} دقائق</p>
          </div>
        </aside>

        {/* Mobile drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="قائمة التنقل">
            <div
              className="fixed inset-0 bg-[#0F172A]/40"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative flex w-72 max-w-[82vw] flex-col bg-white shadow-xl">
              <div className="flex h-16 items-center justify-between border-b border-[#E5E7EB] px-5">
                <span className="text-lg font-bold text-[#0F172A]">{botDisplayName}</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="إغلاق القائمة"
                  className="rounded-lg p-2 text-[#475569] hover:bg-[#F1F5F9]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="flex-1 space-y-1 p-3">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.key);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex h-11 w-full items-center gap-3 rounded-lg px-3.5 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-[#0F766E]/10 text-[#0F766E]'
                          : 'text-[#475569] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </aside>
          </div>
        )}

        {/* Content area */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Clean minimal top bar */}
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#E5E7EB] bg-white px-4 sm:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="فتح القائمة"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E5E7EB] text-[#334155] lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="flex min-w-0 items-center gap-2 text-sm text-[#64748B]">
                <span className="hidden sm:inline">{botDisplayName}</span>
                <span className="hidden sm:inline" aria-hidden="true">/</span>
                <span className="truncate font-semibold text-[#0F172A]">{currentNavLabel}</span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <a
                href="/api/export/snapdeploy"
                download="A37-SnapDeploy.zip"
                aria-label="تحميل ملفات البوت ZIP مع ملف Docker"
                title="تحميل ملفات البوت (ZIP) شاملة Dockerfile"
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0F766E] px-3 text-xs font-medium text-white transition-colors hover:bg-[#115E59]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>تحميل ZIP</span>
              </a>
              <button
                type="button"
                onClick={() => void fetchStatus()}
                aria-label="تحديث البيانات"
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-[#334155] transition-colors hover:bg-[#F8FAFC]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">تحديث</span>
              </button>
            </div>
          </header>

          {/* Notice toast inline */}
          {notice && (
            <div className="px-4 pt-4 sm:px-8">
              <div
                role="status"
                className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-sm ${
                  notice.type === 'ok'
                    ? 'border-[#15803D]/30 bg-[#F0FDF4] text-[#14532D]'
                    : notice.type === 'warning'
                      ? 'border-[#D97706]/35 bg-[#FFFBEB] text-[#92400E]'
                      : 'border-[#B91C1C]/30 bg-[#FEF2F2] text-[#991B1B]'
                }`}
              >
                <span>{notice.text}</span>
                <button
                  type="button"
                  onClick={() => setNotice(null)}
                  aria-label="إغلاق التنبيه"
                  className="mr-3 p-0.5 opacity-70 hover:opacity-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* Main scrollable viewport */}
          <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-8 sm:py-8">
            {loading ? (
              <div className="space-y-4">
                <div className="h-10 w-56 animate-pulse rounded-lg bg-[#E5E7EB]" />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {[0, 1, 2, 3].map((idx) => (
                    <div key={idx} className="h-28 animate-pulse rounded-xl bg-[#E5E7EB]" />
                  ))}
                </div>
              </div>
            ) : loadError || !snapshot ? (
              <div className="rounded-xl border border-[#B91C1C]/25 bg-white p-8 text-center">
                <p className="text-base font-semibold text-[#991B1B]">تعذّر تحميل حالة البوت</p>
                <p className="mt-1 text-sm text-[#64748B]">{loadError || 'تحقّق من تشغيل الخادم ثم أعد المحاولة.'}</p>
                <button
                  type="button"
                  onClick={() => void fetchStatus()}
                  className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F766E] px-4 text-sm font-medium text-white hover:bg-[#115E59]"
                >
                  إعادة المحاولة
                </button>
              </div>
            ) : activeTab === 'overview' ? (
              <OverviewView
                snapshot={snapshot}
                nowMs={nowMs}
                busyAction={busyAction}
                onNavigate={setActiveTab}
                onSendPingNow={() => void handleSendPingNow()}
                onClearMemory={() => void handleClearMemory()}
                onClearLogs={() => void handleClearLogs()}
              />
            ) : activeTab === 'link' ? (
              <LinkWhatsAppView
                snapshot={snapshot}
                busyAction={busyAction}
                onStartQr={() => void handleStartQr()}
                onRequestPairing={(phone) => void handleRequestPairing(phone)}
                onLogout={() => void handleLogout()}
              />
            ) : activeTab === 'simulator' ? (
              <ChatSimulatorView
                snapshot={snapshot}
                onSnapshotUpdate={(next) => setSnapshot(next)}
              />
            ) : activeTab === 'roles' ? (
              <RolesPermissionsView
                snapshot={snapshot}
                onSaveConfig={handleSaveConfig}
              />
            ) : (
              <HostingKeepAliveView
                snapshot={snapshot}
                nowMs={nowMs}
                busyAction={busyAction}
                onSaveConfig={handleSaveConfig}
                onSendPingNow={() => void handleSendPingNow()}
                onResetCycle={() => void handleResetCycle()}
                onClearMemory={() => void handleClearMemory()}
              />
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
