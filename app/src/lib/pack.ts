/**
 * Manada: salas de estudio sincronizadas.
 *
 * Transporte: MQTT sobre WebSocket seguro contra un broker público (sin cuentas ni servidor propio).
 * Cada sala vive bajo `${PREFIX}/${code}/`:
 *   room           (retenido, lo publica el anfitrión)  configuración, estado, hora de inicio y lista de salida
 *   m/<id>         (retenido, lo publica cada miembro)  nombre y estado: JOINED, READY, RUNNING, FINISHED, BROKE, LEFT
 *   p/<id>         (retenido, testamento MQTT)          conectado / desconectado
 * El veredicto lo calcula cada cliente con los mismos datos: sobrevive si todos los de la lista de
 * salida terminan; se rompe si alguno rompe el bloqueo, se va o no termina antes del plazo.
 */
import mqtt, { type MqttClient } from 'mqtt';
import { applyPackVerdict, sessionEndHooks, startSession } from './actions';
import { audio } from './audio';
import { schedulePackStart } from './notify';
import { totalSeconds } from './session';
import { getState, setState } from './store';
import type { Block, PackMember, PackRoom, PackState } from './types';

// El broker de cada sala va codificado en su código (primer carácter), para que todos usen el mismo.
const BROKERS = ['wss://test.mosquitto.org:8081/mqtt', 'wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const PREFIX = 'totem-estudio-7f3a/v1';
const MULTIPLIER = 1.15;
const MAX_MEMBERS = 8;
const START_DELAY_MS = 10_000;
const LATE_JOIN_LIMIT_MS = 60_000;
const VERDICT_GRACE_MS = 5 * 60_000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I

export type PackError = 'notFound' | 'started' | 'full' | 'closed' | 'network';

let client: MqttClient | null = null;
let clientCode: string | null = null;
let pending: Promise<MqttClient> | null = null;
let pendingCode: string | null = null;
let startTimer: ReturnType<typeof setTimeout> | null = null;
let verdictTimer: ReturnType<typeof setInterval> | null = null;

const topic = (code: string, rest: string) => `${PREFIX}/${code}/${rest}`;
const me = () => getState().settings.localId;

function brokerOf(code: string): number {
  return Math.max(0, CODE_ALPHABET.indexOf(code[0] ?? 'A')) % BROKERS.length;
}

export function newCode(broker = 0): string {
  for (;;) {
    const a = new Uint32Array(6);
    crypto.getRandomValues(a);
    const code = [...a].map((n) => CODE_ALPHABET[n % CODE_ALPHABET.length]).join('');
    if (brokerOf(code) === broker) return code;
  }
}

function patchPack(fn: (p: PackState) => PackState) {
  setState((x) => (x.pack ? { ...x, pack: fn(x.pack) } : x));
}

// ---------- conexión ----------

function connect(code: string): Promise<MqttClient> {
  if (client && clientCode === code) return Promise.resolve(client);
  if (pending && pendingCode === code) return pending;
  disconnect();
  const id = me();
  pendingCode = code;
  pending = new Promise<MqttClient>((resolve, reject) => {
    const c = mqtt.connect(BROKERS[brokerOf(code)], {
      clientId: `totem_${id.slice(0, 8)}_${Math.random().toString(36).slice(2, 8)}`,
      clean: true,
      reconnectPeriod: 3000,
      connectTimeout: 9000,
      keepalive: 30,
      will: { topic: topic(code, `p/${id}`), payload: '0', qos: 1, retain: true },
    });
    const fail = setTimeout(() => { c.end(true); reject(new Error('network')); }, 10_000);
    c.on('message', (t, payload) => onMessage(code, t, payload.toString()));
    // en cada (re)conexión: anunciar presencia y suscribirse otra vez
    c.on('connect', () => {
      c.publish(topic(code, `p/${id}`), '1', { qos: 1, retain: true });
      c.subscribe(topic(code, '#'), { qos: 1 });
    });
    c.once('connect', () => {
      clearTimeout(fail);
      client = c;
      clientCode = code;
      resolve(c);
    });
  }).finally(() => { pending = null; pendingCode = null; });
  return pending;
}

function disconnect() {
  if (client) client.end(true);
  client = null;
  clientCode = null;
}

function publish(code: string, rest: string, body: unknown, retain = true) {
  const payload = body === null ? '' : JSON.stringify(body);
  if (client && clientCode === code) { client.publish(topic(code, rest), payload, { qos: 1, retain }); return; }
  // sin conexión todavía (p. ej. al reabrir tras un cierre forzado): conectar y enviar
  connect(code).then((c) => c.publish(topic(code, rest), payload, { qos: 1, retain })).catch(() => {});
}

function publishMe(state: PackMember['state'], effective?: number) {
  const p = getState().pack;
  if (!p) return;
  const m: PackMember = { id: me(), name: getState().settings.packName.trim() || '?', state, effective, ts: Date.now() };
  patchPack((x) => ({ ...x, members: { ...x.members, [m.id]: m } }));
  publish(p.code, `m/${m.id}`, m);
}

function publishRoom(room: PackRoom) {
  patchPack((x) => ({ ...x, room }));
  publish(room.code, 'room', room);
}

// ---------- mensajes ----------

function onMessage(code: string, t: string, raw: string) {
  const p = getState().pack;
  if (!p || p.code !== code) return;
  const rest = t.slice(`${PREFIX}/${code}/`.length);
  try {
    if (rest === 'room') {
      if (!raw) return;
      const room = JSON.parse(raw) as PackRoom;
      patchPack((x) => ({ ...x, room }));
      onRoomUpdate(room);
    } else if (rest.startsWith('m/')) {
      const id = rest.slice(2);
      patchPack((x) => {
        const members = { ...x.members };
        if (!raw) delete members[id];
        else members[id] = JSON.parse(raw) as PackMember;
        return { ...x, members };
      });
    } else if (rest.startsWith('p/')) {
      const id = rest.slice(2);
      patchPack((x) => ({ ...x, online: { ...x.online, [id]: raw === '1' } }));
    }
  } catch { /* mensaje ajeno o corrupto: se ignora */ }
  checkVerdict();
}

function onRoomUpdate(room: PackRoom) {
  const p = getState().pack!;
  if (room.status !== 'RUNNING' || !room.startAt || !room.roster?.includes(me())) return;
  if (p.localStart) return; // ya programado
  const offset = (room.hostNow ?? Date.now()) - Date.now(); // reloj anfitrión − reloj local
  const localStart = room.startAt - offset;
  patchPack((x) => ({ ...x, localStart }));
  scheduleStart();
}

/** Arranca la sesión común a su hora (o enseguida si la app estaba en segundo plano). */
export function scheduleStart() {
  const p = getState().pack;
  if (!p?.localStart || !p.room || p.sessionId || getState().active) return;
  if (startTimer) clearTimeout(startTimer);
  const wait = p.localStart - Date.now();
  if (wait < -LATE_JOIN_LIMIT_MS) {
    // llegó demasiado tarde: cuenta como abandono y la sala pierde el bonus
    publishMe('LEFT');
    return;
  }
  void schedulePackStart(p.localStart);
  startTimer = setTimeout(() => {
    const cur = getState().pack;
    if (!cur?.room || cur.sessionId || getState().active) return;
    void startSession({
      mode: 'TIMERS', strict: true, blocks: cur.room.blocks, subjectId: cur.subjectId,
      templateId: null, startedAt: cur.localStart, packCode: cur.code,
    }).then(() => {
      const s = getState().active;
      if (s) patchPack((x) => ({ ...x, sessionId: s.id }));
      publishMe('RUNNING');
      startVerdictLoop();
    });
  }, Math.max(0, wait));
}

// ---------- veredicto ----------

export function verdictOf(p: PackState): { verdict: 'SURVIVED' | 'BROKEN' | null; brokenBy: string } {
  const room = p.room;
  if (!room?.roster?.length || !room.startAt) return { verdict: null, brokenBy: '' };
  const roster = room.roster.map((id) => p.members[id]);
  const bad = roster.find((m) => !m || m.state === 'BROKE' || m.state === 'LEFT');
  if (bad) return { verdict: 'BROKEN', brokenBy: bad?.name ?? '' };
  if (roster.every((m) => m!.state === 'FINISHED')) return { verdict: 'SURVIVED', brokenBy: '' };
  const deadline = (p.localStart ?? room.startAt) + totalSeconds(room.blocks) * 1000 + VERDICT_GRACE_MS;
  if (Date.now() > deadline) {
    const missing = roster.find((m) => m!.state !== 'FINISHED');
    return { verdict: 'BROKEN', brokenBy: missing?.name ?? '' };
  }
  return { verdict: null, brokenBy: '' };
}

function checkVerdict() {
  const p = getState().pack;
  if (!p || p.verdict || !p.sessionId) return;
  const rec = getState().sessions.find((s) => s.id === p.sessionId);
  if (!rec) return; // mi sesión sigue en curso
  const { verdict } = verdictOf(p);
  if (!verdict) return;
  applyPackVerdict(p.sessionId, verdict, p.room?.multiplier ?? MULTIPLIER);
  patchPack((x) => ({ ...x, verdict }));
  if (verdictTimer) { clearInterval(verdictTimer); verdictTimer = null; }
}

function startVerdictLoop() {
  if (verdictTimer) return;
  verdictTimer = setInterval(checkVerdict, 15_000);
}

// la sesión de manada terminó: anunciarlo a la sala
sessionEndHooks.push((record, s) => {
  const p = getState().pack;
  if (!s.packCode || !p || p.code !== s.packCode) return;
  if (record) patchPack((x) => ({ ...x, sessionId: record.id }));
  if (record?.status === 'COMPLETED') publishMe('FINISHED', record.effectiveSeconds);
  else publishMe('BROKE');
  startVerdictLoop();
  checkVerdict();
});

// ---------- acciones de la interfaz ----------

export async function createRoom(blocks: Block[], subjectId: string): Promise<PackError | null> {
  // probar los brokers en orden; el elegido queda codificado en el código de la sala
  for (let b = 0; b < BROKERS.length; b++) {
    const code = newCode(b);
    setState((x) => ({ ...x, pack: { code, role: 'host', subjectId, room: null, members: {}, online: {} } }));
    try {
      await connect(code);
    } catch {
      continue;
    }
    publishRoom({ v: 1, code, hostId: me(), blocks, multiplier: MULTIPLIER, status: 'LOBBY' });
    publishMe('JOINED');
    return null;
  }
  setState((x) => ({ ...x, pack: null }));
  return 'network';
}

export async function joinRoom(code: string, subjectId: string): Promise<PackError | null> {
  code = code.trim().toUpperCase();
  setState((x) => ({ ...x, pack: { code, role: 'member', subjectId, room: null, members: {}, online: {} } }));
  try {
    await connect(code);
  } catch {
    setState((x) => ({ ...x, pack: null }));
    return 'network';
  }
  // el mensaje retenido de la sala llega nada más suscribirse
  const room = await new Promise<PackRoom | null>((resolve) => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      const r = getState().pack?.room ?? null;
      if (r || Date.now() - t0 > 6000) { clearInterval(iv); resolve(r); }
    }, 150);
  });
  const fail = (e: PackError) => { disconnect(); setState((x) => ({ ...x, pack: null })); return e; };
  if (!room) return fail('notFound');
  if (room.status === 'CLOSED') return fail('closed');
  if (room.status !== 'LOBBY') return fail('started');
  const members = Object.values(getState().pack?.members ?? {}).filter((m) => m.state !== 'LEFT' && m.id !== me());
  if (members.length >= MAX_MEMBERS) return fail('full');
  publishMe('JOINED');
  return null;
}

export function setReady(ready: boolean) {
  if (ready) audio.ensure(); // el gesto del usuario habilita el audio para el arranque automático
  publishMe(ready ? 'READY' : 'JOINED');
}

export function setPackSubject(subjectId: string) {
  patchPack((x) => ({ ...x, subjectId }));
}

export function hostStart() {
  const p = getState().pack;
  if (!p?.room || p.role !== 'host') return;
  const ready = Object.values(p.members).filter((m) => m.state === 'READY');
  const now = Date.now();
  publishRoom({ ...p.room, status: 'RUNNING', startAt: now + START_DELAY_MS, hostNow: now, roster: ready.map((m) => m.id) });
  onRoomUpdate(getState().pack!.room!);
}

export function leaveRoom() {
  const p = getState().pack;
  if (startTimer) { clearTimeout(startTimer); startTimer = null; }
  if (verdictTimer) { clearInterval(verdictTimer); verdictTimer = null; }
  if (p && client) {
    const running = p.room?.status === 'RUNNING';
    if (!running) {
      // en la sala de espera: borrar mi rastro (mensajes retenidos vacíos)
      publish(p.code, `m/${me()}`, null);
      if (p.role === 'host') publish(p.code, 'room', { ...p.room, status: 'CLOSED' });
    } else if (!p.sessionId && !getState().active) {
      publishMe('LEFT');
    }
    publish(p.code, `p/${me()}`, null);
  }
  setTimeout(disconnect, 400);
  setState((x) => ({ ...x, pack: null }));
}

/** Al abrir la app: si había una sala, reconectar para recibir su estado retenido. */
export function resumePack() {
  const p = getState().pack;
  if (!p) return;
  connect(p.code).then(() => {
    if (p.localStart && !p.sessionId) scheduleStart();
    if (p.sessionId && !p.verdict) startVerdictLoop();
  }).catch(() => { /* sin red: se reintentará al volver a primer plano */ });
}

export function isConnected(): boolean {
  return !!client?.connected;
}
