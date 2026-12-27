import { useState, useRef, useEffect } from 'react';
import { Send, Trash2, AlertCircle, Image as ImageIcon, Mic, X } from 'lucide-react';
import type { BotRole, BotStatusSnapshot, ChatSimulationMessage } from '../bot/types';
import { formatLocalEgyptPhone } from '../bot/logic';

interface ChatSimulatorViewProps {
  snapshot: BotStatusSnapshot;
  onSnapshotUpdate: (next: BotStatusSnapshot) => void;
}

interface PendingMedia {
  type: 'image' | 'audio';
  mimeType: string;
  data: string; // raw base64 (without data:... prefix)
  name: string;
}

export function ChatSimulatorView({ snapshot, onSnapshotUpdate }: ChatSimulatorViewProps) {
  const [role, setRole] = useState<BotRole>('queen');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [pendingMedia, setPendingMedia] = useState<PendingMedia | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  const [messages, setMessages] = useState<ChatSimulationMessage[]>([
    {
      id: 'welcome',
      role: 'outgoing',
      senderRole: 'queen',
      senderLabel: snapshot.config.botName,
      text: `أهلاً بيك في محاكي ${snapshot.config.botName}. اختر الدور بالأعلى وجرّب نص أو صورة أو رسالة صوتية أو أمر مثل !حالة.`,
      timestamp: new Date().toISOString(),
    },
  ]);

  const listEndRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const devPhone = formatLocalEgyptPhone(snapshot.config.developerNumber);

  const quickPrompts = [
    { label: '!حالة', text: '!حالة' },
    { label: '!مساعدة', text: '!مساعدة' },
    { label: '!نقطة', text: '!نقطة' },
    { label: `اختبار حماية ${snapshot.config.developerName}`, text: `امسح ${snapshot.config.developerName} ${devPhone}` },
    { label: 'تحية قصيرة', text: 'ازيك عامل ايه؟' },
  ];

  function handleFileSelected(type: 'image' | 'audio', file: File | undefined) {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-size`,
          role: 'outgoing',
          senderRole: role,
          senderLabel: snapshot.config.botName,
          text: 'الملف أكبر من 8 ميجا — اختر صورة أو ملف صوتي أصغر.',
          timestamp: new Date().toISOString(),
          error: true,
        },
      ]);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setPendingMedia({
        type,
        mimeType: (file.type || (type === 'image' ? 'image/jpeg' : 'audio/ogg')).split(';')[0],
        data: base64,
        name: file.name,
      });
    };
    reader.readAsDataURL(file);
  }

  async function sendMessage(textToSend?: string) {
    const text = (textToSend ?? input).trim();
    const mediaToSend = textToSend ? null : pendingMedia;
    if ((!text && !mediaToSend) || sending) return;

    const senderLabel =
      role === 'queen'
        ? `${snapshot.config.queenAlias} (${snapshot.config.queenName})`
        : role === 'developer'
          ? `${snapshot.config.developerName} · ${devPhone}`
          : 'مستخدم عادي';

    const displayText = mediaToSend
      ? `${mediaToSend.type === 'image' ? '🖼️ صورة: ' : '🎙️ صوت: '}${mediaToSend.name}${text ? `\n${text}` : ''}`
      : text;

    const userMsg: ChatSimulationMessage = {
      id: `${Date.now()}-in`,
      role: 'incoming',
      senderRole: role,
      senderLabel,
      text: displayText,
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) {
      setInput('');
      setPendingMedia(null);
    }
    setSending(true);

    try {
      const res = await fetch('/api/chat/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role,
          text,
          media: mediaToSend
            ? {
                type: mediaToSend.type,
                mimeType: mediaToSend.mimeType,
                data: mediaToSend.data,
              }
            : undefined,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `${Date.now()}-err`,
            role: 'outgoing',
            senderRole: role,
            senderLabel: snapshot.config.botName,
            text: data.error || 'تعذّر توليد الرد.',
            timestamp: new Date().toISOString(),
            error: true,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `${Date.now()}-out`,
            role: 'outgoing',
            senderRole: role,
            senderLabel: snapshot.config.botName,
            text: data.reply,
            timestamp: new Date().toISOString(),
            isCommand: Boolean(data.isCommand),
            latencyMs: data.latencyMs,
          },
        ]);
        if (data.snapshot) {
          onSnapshotUpdate(data.snapshot);
        }
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-net`,
          role: 'outgoing',
          senderRole: role,
          senderLabel: snapshot.config.botName,
          text: err instanceof Error ? err.message : 'حدث خطأ في الاتصال بالخادم.',
          timestamp: new Date().toISOString(),
          error: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-[#64748B]">
            رد سريع + فهم الصوت والصور بنفس نظام الصلاحيات عبر{' '}
            <span className="font-mono text-[#0F172A]" dir="ltr">{snapshot.gemini.model}</span>
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[#0F172A]">المحادثة والتجربة</h1>
        </div>

        <button
          type="button"
          onClick={() =>
            setMessages([
              {
                id: `${Date.now()}-reset`,
                role: 'outgoing',
                senderRole: role,
                senderLabel: snapshot.config.botName,
                text: `تم تنظيف المحاكي. جاهز لتجربة جديدة.`,
                timestamp: new Date().toISOString(),
              },
            ])
          }
          className="inline-flex h-9 items-center gap-1.5 self-start whitespace-nowrap rounded-lg border border-[#D1D5DB] bg-white px-3.5 text-xs font-medium text-[#475569] transition-colors hover:bg-[#F8FAFC] sm:self-auto"
        >
          <Trash2 className="h-3.5 w-3.5" />
          مسح الشاشة
        </button>
      </div>

      {/* Role switcher */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <span className="text-sm font-medium text-[#334155]">تحدّث بصفة:</span>
        <div className="flex flex-wrap gap-1.5 rounded-lg bg-[#F1F5F9] p-1" role="tablist" aria-label="اختر دور المرسل">
          <button
            type="button"
            role="tab"
            aria-selected={role === 'queen'}
            onClick={() => setRole('queen')}
            className={`h-9 whitespace-nowrap rounded-md px-3.5 text-sm font-medium transition-colors ${
              role === 'queen' ? 'bg-white text-[#9F1239] shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            {snapshot.config.queenAlias} ({snapshot.config.queenName})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={role === 'developer'}
            onClick={() => setRole('developer')}
            className={`h-9 whitespace-nowrap rounded-md px-3.5 text-sm font-medium transition-colors ${
              role === 'developer' ? 'bg-white text-[#0F766E] shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            {snapshot.config.developerName} ({devPhone})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={role === 'user'}
            onClick={() => setRole('user')}
            className={`h-9 whitespace-nowrap rounded-md px-3.5 text-sm font-medium transition-colors ${
              role === 'user' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            مستخدم عادي (الكل)
          </button>
        </div>
      </div>

      {/* Chat panel */}
      <div className="flex h-[440px] flex-col overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
        <div className="flex-1 space-y-4 overflow-y-auto bg-[#F8FAFC] p-5">
          {messages.map((msg) => {
            const isIncoming = msg.role === 'incoming';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isIncoming ? 'items-start' : 'items-end'}`}
              >
                <div className="mb-1 flex items-center gap-2 text-xs text-[#64748B]">
                  <span>{msg.senderLabel}</span>
                  {typeof msg.latencyMs === 'number' && msg.latencyMs > 0 && (
                    <span className="font-mono tabular-nums" dir="ltr">· {msg.latencyMs}ms</span>
                  )}
                  {msg.isCommand && <span>· أمر نظام</span>}
                </div>
                <div
                  className={`max-w-[85%] whitespace-pre-line rounded-xl px-4 py-3 text-sm leading-relaxed ${
                    msg.error
                      ? 'border border-[#B91C1C]/30 bg-[#FEF2F2] text-[#991B1B]'
                      : isIncoming
                        ? 'bg-[#0F766E] text-white'
                        : 'border border-[#E5E7EB] bg-white text-[#0F172A]'
                  }`}
                >
                  {msg.error && <AlertCircle className="mb-1 ml-1.5 inline-block h-4 w-4" />}
                  {msg.text}
                </div>
              </div>
            );
          })}
          {sending && (
            <div className="flex items-center justify-end text-xs text-[#64748B]">
              {snapshot.config.botName} يقرأ ويرد بسرعة...
            </div>
          )}
          <div ref={listEndRef} />
        </div>

        {/* Pending media preview */}
        {pendingMedia && (
          <div className="flex items-center justify-between border-t border-[#E5E7EB] bg-[#F0FDF4] px-4 py-2 text-xs text-[#14532D]">
            <span>
              {pendingMedia.type === 'image' ? 'صورة مرفقة:' : 'ملف صوتي مرفق:'} {pendingMedia.name}
            </span>
            <button
              type="button"
              onClick={() => setPendingMedia(null)}
              aria-label="إزالة المرفق"
              className="p-0.5 hover:text-[#991B1B]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Quick commands */}
        <div className="flex items-center gap-2 overflow-x-auto border-t border-[#E5E7EB] bg-white px-4 py-2.5">
          {quickPrompts.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => void sendMessage(p.text)}
              disabled={sending}
              className="h-8 shrink-0 whitespace-nowrap rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 text-xs font-medium text-[#334155] transition-colors hover:border-[#0F766E]/40 hover:text-[#0F766E] disabled:opacity-50"
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Input bar with Image + Audio upload */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="flex items-center gap-2 border-t border-[#E5E7EB] bg-white p-3"
        >
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              handleFileSelected('image', e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <input
            ref={audioInputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              handleFileSelected('audio', e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            title="رفع صورة للتجربة"
            aria-label="رفع صورة للتجربة"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white text-[#475569] transition-colors hover:bg-[#F8FAFC] hover:text-[#0F766E]"
          >
            <ImageIcon className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => audioInputRef.current?.click()}
            title="رفع صوت للتجربة"
            aria-label="رفع صوت للتجربة"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white text-[#475569] transition-colors hover:bg-[#F8FAFC] hover:text-[#0F766E]"
          >
            <Mic className="h-4 w-4" />
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`اكتب رسالة أو ارفع صورة/صوت بصفتك ${
              role === 'queen' ? snapshot.config.queenName : role === 'developer' ? snapshot.config.developerName : 'مستخدم عادي'
            }...`}
            aria-label="نص الرسالة التجريبية"
            className="h-11 min-w-0 flex-1 rounded-lg border border-[#CBD5E1] bg-white px-4 text-sm text-[#0F172A] focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
          />
          <button
            type="submit"
            disabled={sending || (!input.trim() && !pendingMedia)}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#0F766E] px-5 text-sm font-medium text-white transition-colors hover:bg-[#115E59] disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            إرسال
          </button>
        </form>
      </div>
    </div>
  );
}
