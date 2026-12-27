export type BotRole = 'queen' | 'developer' | 'user';

export type WhatsAppConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'qr_ready'
  | 'pairing_ready'
  | 'connected'
  | 'logged_out'
  | 'error';

export type ReplyStyle = 'concise' | 'balanced';

export interface BotConfig {
  botName: string;
  botNumber: string; // رقم البوت المربوط عليه (01032973995)
  developerNumber: string; // رقم المطور (01211996112) — محمي وغير قابل للحذف أو خفض الصلاحية
  developerName: string;
  queenNumber: string; // رقم ست البنات / ملك (015...) — أعلى صلاحية دون المساس بمقام المطور
  queenName: string;
  queenAlias: string;
  keepAliveEnabled: boolean;
  keepAliveIntervalMinutes: number; // الافتراضي 10 دقائق
  keepAliveTargetNumber: string; // الافتراضي 01211996112
  keepAliveMessage: string; // نقطة "."
  snapDeployCycleHours: number; // الافتراضي 100 ساعة
  cycleStartedAt: string; // ISO timestamp
  replyStyle: ReplyStyle;
  autoReplyEnabled: boolean;
  egyptianNumbersOnly: boolean; // تجاهل الأرقام غير المصرية تلقائياً (+20 فقط)
  customBotTone: string;
}

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  type: 'keepalive' | 'message' | 'command' | 'connection' | 'system' | 'error';
  role?: BotRole;
  sender?: string;
  summary: string;
  status: 'ok' | 'warning' | 'error';
}

export interface BotStatusSnapshot {
  config: BotConfig;
  whatsapp: {
    state: WhatsAppConnectionState;
    connectedPhone: string | null;
    qrDataUrl: string | null;
    pairingCode: string | null;
    lastError: string | null;
    reconnectAttempts: number;
    connectedAt: string | null;
    isBaileysActive: boolean;
  };
  gemini: {
    configured: boolean;
    model: string;
    lastLatencyMs: number | null;
    totalReplies: number;
    lastError: string | null;
  };
  keepAlive: {
    enabled: boolean;
    intervalMinutes: number;
    nextPingAt: string | null;
    lastPingAt: string | null;
    lastPingStatus: 'ok' | 'skipped' | 'error' | null;
    lastPingDetail: string | null;
    totalPingsSent: number;
  };
  runtime: {
    startedAt: string;
    uptimeSeconds: number;
    memoryRssMb: number;
    memoryHeapMb: number;
    memoryLimitMb: number;
    isProduction: boolean;
    cycleHoursTotal: number;
    cycleElapsedHours: number;
    cycleRemainingHours: number;
    cachedChatsCount: number;
  };
  recentLogs: ActivityLogEntry[];
}

export interface RoleCommandResult {
  handled: boolean;
  reply?: string;
  action?:
    | 'status'
    | 'ping_now'
    | 'clear_memory'
    | 'help'
    | 'keepalive_on'
    | 'keepalive_off'
    | 'autoreply_on'
    | 'autoreply_off'
    | 'set_bot_name'
    | 'set_queen_alias'
    | 'reset_cycle'
    | 'protected_action_blocked'
    | 'unauthorized';
  payload?: string;
}

export interface ChatSimulationMessage {
  id: string;
  role: 'incoming' | 'outgoing';
  senderRole: BotRole;
  senderLabel: string;
  text: string;
  timestamp: string;
  isCommand?: boolean;
  error?: boolean;
  latencyMs?: number;
}
