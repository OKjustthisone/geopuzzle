import {
  PUZZLE_MODES,
  type GameHistoryRecord,
  type PuzzleModeType,
} from '../types/puzzle';

const HISTORY_STORAGE_KEY = 'geo-puzzle-history-v1';

export function formatTimerClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationZh(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}时${String(mins).padStart(2, '0')}分${String(secs).padStart(2, '0')}秒`;
  }
  if (mins > 0) {
    return `${mins}分${String(secs).padStart(2, '0')}秒`;
  }
  return `${secs}秒`;
}

export function formatLocalDateParts(ts: number): { date: string; time: string } {
  const d = new Date(ts);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return {
    date: `${yyyy}-${mm}-${dd}`,
    time: `${hh}:${mi}:${ss}`,
  };
}

export function loadHistoryRecords(): GameHistoryRecord[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is GameHistoryRecord =>
        Boolean(r) &&
        typeof r.id === 'string' &&
        typeof r.modeType === 'string' &&
        typeof r.date === 'string' &&
        typeof r.time === 'string' &&
        typeof r.durationSeconds === 'number',
    );
  } catch {
    return [];
  }
}

export function saveHistoryRecords(records: GameHistoryRecord[]): void {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors
  }
}

export function createHistoryRecord(params: {
  modeType: PuzzleModeType;
  durationSeconds: number;
  placedCount: number;
  totalCount: number;
  hintsUsed: number;
  completed: boolean;
  timestamp?: number;
}): GameHistoryRecord {
  const now = params.timestamp ?? Date.now();
  const { date, time } = formatLocalDateParts(now);
  const meta = PUZZLE_MODES[params.modeType];
  return {
    id: `${params.modeType}-${now}-${Math.random().toString(36).slice(2, 7)}`,
    modeType: params.modeType,
    modeLabel: meta?.shortLabel ?? params.modeType,
    date,
    time,
    completedAt: now,
    durationSeconds: Math.max(0, Math.floor(params.durationSeconds)),
    placedCount: params.placedCount,
    totalCount: params.totalCount,
    hintsUsed: params.hintsUsed,
    completed: params.completed,
  };
}
