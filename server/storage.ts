import fs from 'node:fs';
import path from 'node:path';
import type { ActivityLogEntry, BotConfig } from '../src/bot/types';
import { DEFAULT_BOT_CONFIG } from '../src/bot/logic';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const LOGS_FILE = path.join(DATA_DIR, 'logs.json');
const MAX_LOGS = 80;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadConfig(): BotConfig {
  try {
    ensureDataDir();
    if (!fs.existsSync(CONFIG_FILE)) {
      const initial: BotConfig = {
        ...DEFAULT_BOT_CONFIG,
        cycleStartedAt: new Date().toISOString(),
      };
      saveConfig(initial);
      return initial;
    }
    const raw = fs.readFileSync(CONFIG_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<BotConfig>;
    const needsQueenMigration =
      !parsed.queenNumber || parsed.queenNumber.trim() === '015' || parsed.queenNumber.trim() === '';
    const needsQueenNameMigration =
      !parsed.queenName || parsed.queenName.trim() === 'ملك';
    const needsDevMigration =
      !parsed.developerNumber || parsed.developerNumber.trim() === '01211996112';
    const needsNameMigration =
      !parsed.botName || parsed.botName.trim() === 'سدوكيه';
    const needsDevNameMigration =
      !parsed.developerName || parsed.developerName.trim() === 'المطور';
    const needsTargetMigration =
      !parsed.keepAliveTargetNumber || parsed.keepAliveTargetNumber.trim() === '01211996112';
    const needsGlobalReplyMigration = parsed.egyptianNumbersOnly === true;

    const merged: BotConfig = {
      ...DEFAULT_BOT_CONFIG,
      ...parsed,
      botName: needsNameMigration ? DEFAULT_BOT_CONFIG.botName : parsed.botName!.trim(),
      developerNumber: needsDevMigration
        ? DEFAULT_BOT_CONFIG.developerNumber
        : parsed.developerNumber!.trim(),
      developerName: needsDevNameMigration
        ? DEFAULT_BOT_CONFIG.developerName
        : parsed.developerName!.trim(),
      keepAliveTargetNumber: needsTargetMigration
        ? DEFAULT_BOT_CONFIG.keepAliveTargetNumber
        : parsed.keepAliveTargetNumber!.trim(),
      queenNumber: needsQueenMigration ? DEFAULT_BOT_CONFIG.queenNumber : parsed.queenNumber!.trim(),
      queenName: needsQueenNameMigration ? DEFAULT_BOT_CONFIG.queenName : parsed.queenName!.trim(),
      egyptianNumbersOnly: false,
    };
    if (
      needsQueenMigration ||
      needsQueenNameMigration ||
      needsDevMigration ||
      needsNameMigration ||
      needsDevNameMigration ||
      needsTargetMigration ||
      needsGlobalReplyMigration
    ) {
      saveConfig(merged);
    }
    return merged;
  } catch {
    return { ...DEFAULT_BOT_CONFIG };
  }
}

export function saveConfig(config: BotConfig): BotConfig {
  ensureDataDir();
  const safe: BotConfig = {
    ...config,
    botName: (config.botName || 'A37').trim().slice(0, 30),
    developerNumber:
      config.developerNumber && config.developerNumber.trim().length >= 10
        ? config.developerNumber.trim()
        : DEFAULT_BOT_CONFIG.developerNumber,
    keepAliveIntervalMinutes: Math.min(14, Math.max(1, Number(config.keepAliveIntervalMinutes) || 10)),
    snapDeployCycleHours: Math.min(1000, Math.max(1, Number(config.snapDeployCycleHours) || 100)),
    keepAliveMessage: (config.keepAliveMessage || '.').trim().slice(0, 10) || '.',
  };
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(safe, null, 2), 'utf-8');
  return safe;
}

export function loadLogs(): ActivityLogEntry[] {
  try {
    ensureDataDir();
    if (!fs.existsSync(LOGS_FILE)) return [];
    const raw = fs.readFileSync(LOGS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_LOGS);
  } catch {
    return [];
  }
}

export function saveLogs(logs: ActivityLogEntry[]): void {
  try {
    ensureDataDir();
    fs.writeFileSync(LOGS_FILE, JSON.stringify(logs.slice(0, MAX_LOGS), null, 2), 'utf-8');
  } catch {
    // Keep server resilient if disk is momentarily busy
  }
}

export function getAuthDirPath(): string {
  const dir = path.join(DATA_DIR, 'auth_info');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function wipeAuthDir(): void {
  const dir = path.join(DATA_DIR, 'auth_info');
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
