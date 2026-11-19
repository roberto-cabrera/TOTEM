import type { ActiveSession, Block, BlockResult, FinalStatus, Interval, SessionRecord, ViolationCode } from './types';

export const MIN_VALID_SECONDS = 60;
export const STOPWATCH_MAX_SECONDS = 12 * 3600;
export const PRESENCE_GRACE_SECONDS = 5 * 60;
const CLOCK_BACKWARDS_TOLERANCE_MS = 5000;

export interface BlockWindow { index: number; type: Block['type']; start: number; end: number } // ms absolutos

export function blockWindows(s: Pick<ActiveSession, 'startedAt' | 'blocks'>): BlockWindow[] {
  let t = s.startedAt;
  return s.blocks.map((b, index) => {
    const w = { index, type: b.type, start: t, end: t + b.seconds * 1000 };
    t = w.end;
    return w;
  });
}

export function totalSeconds(blocks: Block[]): number {
  return blocks.reduce((a, b) => a + b.seconds, 0);
}

export function studySeconds(blocks: Block[]): number {
  return blocks.reduce((a, b) => (b.type === 'STUDY' ? a + b.seconds : a), 0);
}

function overlapMs(a: Interval, start: number, end: number): number {
  return Math.max(0, Math.min(a.end, end) - Math.max(a.start, start));
}

function closedDistractions(s: ActiveSession, now: number): Interval[] {
  return s.distractions.map((d) => ({ start: d.start, end: d.end > 0 ? d.end : now }));
}

export interface Live {
  now: number;
  elapsedMs: number;
  current: BlockWindow | null;   // null en cronómetro
  remainingMs: number;           // del bloque actual (temporizadores)
  effectiveMs: number;           // estudio que computaría si se detuviera ahora (sin redondeo)
  finished: boolean;             // todos los bloques completados
  presenceDue: boolean;          // cronómetro: toca confirmar presencia
  presenceExpired: boolean;      // cronómetro: venció el margen sin confirmar
  maxReached: boolean;           // cronómetro: 12 h
}

export function live(s: ActiveSession, now: number, presenceMinutes: number): Live {
  const elapsedMs = Math.max(0, now - s.startedAt);
  const dist = closedDistractions(s, now);

  if (s.mode === 'STOPWATCH') {
    const distractMs = dist.reduce((a, d) => a + overlapMs(d, s.startedAt, now), 0);
    const dueAt = s.lastPresenceOk + presenceMinutes * 60_000;
    return {
      now, elapsedMs, current: null, remainingMs: 0,
      effectiveMs: Math.max(0, elapsedMs - distractMs),
      finished: false,
      presenceDue: now >= dueAt,
      presenceExpired: now >= dueAt + PRESENCE_GRACE_SECONDS * 1000,
      maxReached: elapsedMs >= STOPWATCH_MAX_SECONDS * 1000,
    };
  }

  const wins = blockWindows(s);
  const last = wins[wins.length - 1];
  const finished = !last || now >= last.end;
  const current = finished ? null : wins.find((w) => now >= w.start && now < w.end) ?? null;
  let effectiveMs = 0;
  for (const w of wins) {
    if (w.type !== 'STUDY') continue;
    const end = Math.min(w.end, now);
    if (end <= w.start) continue;
    const d = dist.reduce((a, iv) => a + overlapMs(iv, w.start, end), 0);
    effectiveMs += Math.max(0, end - w.start - d);
  }
  return {
    now, elapsedMs, current,
    remainingMs: current ? current.end - now : 0,
    effectiveMs, finished,
    presenceDue: false, presenceExpired: false, maxReached: false,
  };
}

/** Comprueba las reglas que invalidan la sesión con independencia del modo. */
export function detectClockTamper(s: ActiveSession, now: number): boolean {
  return now < s.lastWall - CLOCK_BACKWARDS_TOLERANCE_MS;
}

export function finalize(
  s: ActiveSession,
  status: FinalStatus,
  at: number,
  reason?: ViolationCode,
): SessionRecord {
  const dist = closedDistractions(s, at).filter((d) => d.end > d.start);
  const distractionMsTotal = dist.reduce((a, d) => a + overlapMs(d, s.startedAt, at), 0);

  let effectiveSeconds = 0;
  let blocks: BlockResult[] | undefined;

  if (s.mode === 'STOPWATCH') {
    effectiveSeconds = Math.floor(Math.max(0, at - s.startedAt - distractionMsTotal) / 1000);
  } else {
    blocks = blockWindows(s).map((w) => {
      const end = Math.min(w.end, at);
      const actualMs = Math.max(0, end - w.start);
      const completed = at >= w.end;
      if (w.type === 'STUDY' && actualMs > 0) {
        const d = dist.reduce((a, iv) => a + overlapMs(iv, w.start, end), 0);
        const ms = Math.max(0, actualMs - d);
        // bloque completo: cuenta entero; bloque interrumpido: solo minutos enteros
        effectiveSeconds += completed ? Math.floor(ms / 1000) : Math.floor(ms / 60_000) * 60;
      }
      return { type: w.type, planned: (w.end - w.start) / 1000, actual: Math.floor(actualMs / 1000), completed };
    });
  }

  if (status === 'INVALIDATED') effectiveSeconds = 0;

  return {
    id: s.id,
    subjectId: s.subjectId,
    mode: s.mode,
    strict: s.strict,
    startedAt: s.startedAt,
    endedAt: at,
    status,
    invalidReason: reason,
    effectiveSeconds,
    distractionCount: dist.length,
    distractionSeconds: Math.floor(distractionMsTotal / 1000),
    blocks,
    packCode: s.packCode,
    packVerdict: s.packCode ? 'PENDING' : undefined,
  };
}

/** Las sesiones válidas de menos de un minuto no se guardan como historial. */
export function worthKeeping(r: SessionRecord): boolean {
  if (r.status === 'INVALIDATED') return true;
  return r.effectiveSeconds >= MIN_VALID_SECONDS;
}

export function fmtClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
