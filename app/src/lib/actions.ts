import { audio } from './audio';
import { guard } from './guard';
import { bonusToday, DAILY_BONUS_CAP } from './levels';
import { cancelBlockNotifications, ensureNotificationPermission, scheduleBlockNotifications, schedulePresenceNotification } from './notify';
import { detectClockTamper, finalize, live, STOPWATCH_MAX_SECONDS, worthKeeping } from './session';
import { getState, INSTANCE_ID, setState, uid } from './store';
import { SOUNDS } from './sounds';
import type { ActiveSession, Block, FinalStatus, Mode, SessionRecord, ViolationCode } from './types';

export interface StartConfig {
  mode: Mode;
  subjectId: string;
  strict: boolean;
  blocks: Block[];
  templateId: string | null;
  startedAt?: number;   // Manada: inicio común, ya corregido al reloj local
  packCode?: string;
}

/** La Manada se entera de cómo terminó cada sesión sin que este módulo dependa de ella. */
export const sessionEndHooks: ((r: SessionRecord | null, s: ActiveSession) => void)[] = [];

/** Para todos los sonidos de ambiente y los deja desactivados en el mezclador. */
export function stopAllSounds() {
  audio.stopAll();
  setState((x) => ({ ...x, mixer: { ...x.mixer, on: {} } }));
}

export async function startSession(cfg: StartConfig) {
  const st = getState();
  if (st.active) return;
  audio.ensure(); // dentro del gesto del usuario (o del «Listo» de la Manada)
  void ensureNotificationPermission();

  const now = Date.now();
  beatFails = 0;
  const startedAt = Math.min(cfg.startedAt ?? now, now);
  const s: ActiveSession = {
    id: uid(),
    subjectId: cfg.subjectId,
    mode: cfg.mode,
    strict: cfg.strict,
    blocks: cfg.mode === 'TIMERS' ? cfg.blocks : [],
    startedAt,
    instanceId: INSTANCE_ID,
    lastWall: now,
    lastPresenceOk: now,
    distractions: [],
    soundIds: Object.keys(st.mixer.on).filter((k) => st.mixer.on[k]),
    packCode: cfg.packCode,
  };

  // el bloqueo se activa antes de que empiece a contar el tiempo
  await guard.start({ apps: st.settings.blocklist.map((a) => a.id), strict: cfg.strict, lang: st.settings.lang });

  const { startedAt: _ignored, packCode: _p, ...last } = cfg;
  setState((x) => ({
    ...x, active: s, summaryId: null,
    settings: cfg.packCode ? x.settings : { ...x.settings, last },
  }));

  audio.setMaster(st.mixer.master);
  for (const id of s.soundIds) void audio.play(id, st.mixer.volumes[id] ?? SOUNDS.find((d) => d.id === id)?.defaultVolume ?? 0.6);
  if (s.mode === 'TIMERS') {
    audio.scheduleSession(s.startedAt, s.blocks, st.settings.breakBehavior, st.settings.chimeVolume);
    void scheduleBlockNotifications(s.startedAt, s.blocks);
  } else {
    void schedulePresenceNotification(s.lastPresenceOk + st.settings.presenceMinutes * 60_000);
  }
}

let ending = false;

export async function endSession(status: FinalStatus, at: number, reason?: ViolationCode) {
  const st = getState();
  const s = st.active;
  if (!s || ending) return;
  ending = true;
  try {
    let report = { distractions: [] as ActiveSession['distractions'], guardLost: false };
    try { report = await guard.report(); } catch { /* sin bloqueo nativo */ }
    try { await guard.stop(); } catch { /* ya detenido */ }
    audio.clearSchedule();
    // la sesión terminó: el sonido de fondo se apaga con un fundido (no se queda sonando)
    stopAllSounds();
    void cancelBlockNotifications();

    const merged: ActiveSession = {
      ...s,
      distractions: report.distractions.length ? report.distractions : s.distractions.filter((d) => d.end > 0),
    };
    const record = finalize(merged, status, at, reason);
    // una sesión de manada se guarda siempre, aunque sea corta: el resultado de la sala depende de ella
    const keep = worthKeeping(record) || !!record.packCode;
    setState((x) => ({
      ...x,
      active: null,
      sessions: keep ? [record, ...x.sessions] : x.sessions,
      summaryId: keep ? record.id : 'discarded',
    }));
    sessionEndHooks.forEach((h) => h(keep ? record : null, s));
  } finally {
    ending = false;
  }
}

/** Resuelve el resultado de la Manada en mi sesión y aplica el bonus con el tope diario. */
export function applyPackVerdict(sessionId: string, verdict: 'SURVIVED' | 'BROKEN', multiplier: number) {
  setState((x) => {
    const r = x.sessions.find((s) => s.id === sessionId);
    if (!r || r.packVerdict !== 'PENDING') return x;
    let bonus = 0;
    let capped = false;
    if (verdict === 'SURVIVED' && r.status === 'COMPLETED') {
      const raw = Math.round(r.effectiveSeconds * (multiplier - 1));
      const left = Math.max(0, DAILY_BONUS_CAP - bonusToday(x.sessions, r.endedAt));
      bonus = Math.min(raw, left);
      capped = bonus < raw;
    }
    return {
      ...x,
      sessions: x.sessions.map((s) => (s.id === sessionId ? { ...s, packVerdict: verdict, bonusSeconds: bonus, bonusCapped: capped } : s)),
    };
  });
}

export function stopFormally() {
  void endSession('STOPPED', Date.now());
}

export function confirmPresence() {
  const now = Date.now();
  setState((x) => (x.active ? { ...x, active: { ...x.active, lastPresenceOk: now } } : x));
  void schedulePresenceNotification(now + getState().settings.presenceMinutes * 60_000);
}

/** Salta lo que queda de la pausa actual (solo sin Modo Estricto). */
export function skipBreak() {
  const st = getState();
  const s = st.active;
  if (!s || s.strict || s.mode !== 'TIMERS') return;
  const l = live(s, Date.now(), st.settings.presenceMinutes);
  if (!l.current || l.current.type !== 'BREAK') return;
  const remaining = Math.ceil(l.remainingMs / 1000);
  const blocks = s.blocks.map((b, i) => (i === l.current!.index ? { ...b, seconds: Math.max(1, b.seconds - remaining) } : b));
  const updated = { ...s, blocks };
  setState((x) => ({ ...x, active: updated }));
  audio.scheduleSession(updated.startedAt, blocks, st.settings.breakBehavior, st.settings.chimeVolume);
  void scheduleBlockNotifications(updated.startedAt, blocks);
}

export function startDistraction(at = Date.now()) {
  setState((x) => (x.active ? { ...x, active: { ...x.active, distractions: [...x.active.distractions, { start: at, end: 0 }] } } : x));
}

let lastWallWrite = 0;
let lastBeatAt = 0;
let beatFails = 0;

/** Se llama cada segundo y al volver a primer plano. */
export function tick() {
  const st = getState();
  const s = st.active;
  if (!s) return;
  const now = Date.now();

  if (detectClockTamper(s, now)) { void endSession('INVALIDATED', s.lastWall, 'V_CLOCK_TAMPER'); return; }

  const l = live(s, now, st.settings.presenceMinutes);
  if (s.mode === 'TIMERS' && l.finished) {
    const end = s.startedAt + s.blocks.reduce((a, b) => a + b.seconds, 0) * 1000;
    void endSession('COMPLETED', end);
    return;
  }
  if (s.mode === 'STOPWATCH') {
    if (l.maxReached) { void endSession('STOPPED', s.startedAt + STOPWATCH_MAX_SECONDS * 1000); return; }
    // sin confirmar a tiempo: se cierra en el último control superado
    if (l.presenceExpired) { void endSession('STOPPED', s.lastPresenceOk); return; }
  }
  // navegador: si la extensión deja de responder (desactivada o desinstalada), se invalida
  if (guard.kind === 'browser' && guard.heartbeat && now - lastBeatAt > 20_000) {
    lastBeatAt = now;
    void guard.heartbeat().then((ok) => {
      beatFails = ok ? 0 : beatFails + 1;
      if (beatFails >= 3 && getState().active?.id === s.id) void endSession('INVALIDATED', Date.now(), 'V_PERMISSION_REVOKED');
    });
  }
  if (now - lastWallWrite > 10_000) {
    lastWallWrite = now;
    setState((x) => (x.active ? { ...x, active: { ...x.active, lastWall: now } } : x));
  }
}

/** Al arrancar: una sesión activa de otro proceso significa que TOTEM se cerró a la fuerza. */
export function recoverOnBoot() {
  const s = getState().active;
  if (!s) return;
  if (s.instanceId !== INSTANCE_ID) {
    void guard.stop().catch(() => {});
    void endSession('INVALIDATED', s.lastWall, 'V_APP_KILLED');
    return;
  }
  // misma instancia (recarga de la vista): reprogramar audio y avisos
  const st = getState();
  if (s.mode === 'TIMERS') audio.scheduleSession(s.startedAt, s.blocks, st.settings.breakBehavior, st.settings.chimeVolume);
}

/** Al volver a primer plano: comprobar si se retiró un permiso de bloqueo durante la sesión. */
export async function checkGuardIntegrity() {
  const s = getState().active;
  if (!s || guard.kind !== 'android') return;
  try {
    const r = await guard.report();
    if (r.guardLost) void endSession('INVALIDATED', Date.now(), 'V_PERMISSION_REVOKED');
  } catch { /* sin plugin */ }
}

export function dismissSummary() {
  setState((x) => ({ ...x, summaryId: null }));
}
