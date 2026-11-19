import type { SessionRecord } from './types';

export interface LevelDef { level: number; animal: string; id: string; minHours: number }

export const LEVELS: LevelDef[] = [
  { level: 1, animal: 'Hormiga', id: 'ant', minHours: 0 },
  { level: 2, animal: 'Ardilla', id: 'squirrel', minHours: 15 },
  { level: 3, animal: 'Zorro', id: 'fox', minHours: 50 },
  { level: 4, animal: 'Lobo', id: 'wolf', minHours: 150 },
  { level: 5, animal: 'Oso', id: 'bear', minHours: 350 },
  { level: 6, animal: 'Ballena', id: 'whale', minHours: 600 },
  { level: 7, animal: 'Elefante', id: 'elephant', minHours: 800 },
];

export interface LevelInfo {
  def: LevelDef;
  next: LevelDef | null;
  totalSeconds: number;
  remainingSeconds: number | null;
  progress: number; // 0..1 dentro del tramo actual
}

export function levelFor(totalSeconds: number): LevelInfo {
  const h = totalSeconds / 3600;
  let idx = 0;
  for (let i = 0; i < LEVELS.length; i++) if (LEVELS[i].minHours <= h) idx = i;
  const def = LEVELS[idx];
  const next = LEVELS[idx + 1] ?? null;
  if (!next) return { def, next, totalSeconds, remainingSeconds: null, progress: 1 };
  const span = (next.minHours - def.minHours) * 3600;
  const into = totalSeconds - def.minHours * 3600;
  return { def, next, totalSeconds, remainingSeconds: Math.max(0, next.minHours * 3600 - totalSeconds), progress: into / span };
}

/** Horas reales: las que cuentan en las estadísticas. */
export function validSeconds(sessions: SessionRecord[]): number {
  return sessions.reduce((acc, s) => (s.status === 'COMPLETED' || s.status === 'STOPPED' ? acc + s.effectiveSeconds : acc), 0);
}

export function bonusSeconds(sessions: SessionRecord[]): number {
  return sessions.reduce((acc, s) => (s.status === 'COMPLETED' ? acc + (s.bonusSeconds ?? 0) : acc), 0);
}

/** Horas de progreso: reales + bonus de manada. Son las que deciden el tótem. */
export function progressSeconds(sessions: SessionRecord[]): number {
  return validSeconds(sessions) + bonusSeconds(sessions);
}

export const DAILY_BONUS_CAP = 3600;

/** Bonus ya concedido hoy (día natural local, por hora de fin de la sesión). */
export function bonusToday(sessions: SessionRecord[], now = Date.now()): number {
  const day = new Date(now).toDateString();
  return sessions.reduce((acc, s) => (new Date(s.endedAt).toDateString() === day ? acc + (s.bonusSeconds ?? 0) : acc), 0);
}

export function fmtHours(seconds: number): string {
  const totalMin = Math.floor(seconds / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}
