import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { tNow } from './i18n';
import { getState, setState } from './store';
import type { BlockedApp, Interval, Lang } from './types';

export interface GuardRequirement { key: string; label: string; detail: string }

export interface GuardStatus { ready: boolean; missing: GuardRequirement[] }

export interface GuardReport { distractions: Interval[]; guardLost: boolean }

export interface Guard {
  kind: 'android' | 'windows' | 'browser' | 'none';
  listApps(): Promise<BlockedApp[]>;
  status(): Promise<GuardStatus>;
  openSetting(key: string): Promise<void>;
  start(opts: { apps: string[]; strict: boolean; lang: Lang }): Promise<void>;
  stop(): Promise<void>;
  allowOnce(app: string): Promise<void>;
  report(): Promise<GuardReport>;
  /** Windows: TOTEM detectó una app bloqueada y muestra la decisión en su ventana. */
  onBlocked(cb: (app: BlockedApp) => void): () => void;
  /** Android y navegador: se eligió «Abrir igualmente» en la pantalla de bloqueo. */
  onDistraction(cb: (start: number) => void): () => void;
  /** Navegador: comprueba que la extensión sigue activa durante la sesión. */
  heartbeat?(): Promise<boolean>;
}

const req = (key: string): GuardRequirement => {
  const [label, detail] = tNow().perms[key];
  return { key, label, detail };
};

// ---------- Android (plugin nativo FocusGuard: datos de uso + pantalla superpuesta) ----------
interface FocusGuardPlugin {
  listApps(): Promise<{ apps: BlockedApp[] }>;
  status(): Promise<{ usage: boolean; overlay: boolean; dnd: boolean; notifications: boolean; battery: boolean }>;
  openSetting(o: { key: string }): Promise<void>;
  start(o: { apps: string[]; strict: boolean; lang: Lang }): Promise<void>;
  stop(): Promise<void>;
  allowOnce(o: { app: string }): Promise<void>;
  report(): Promise<{ distractions: Interval[]; guardLost: boolean }>;
  addListener(ev: 'distraction', cb: (e: { start: number }) => void): Promise<PluginListenerHandle>;
}

function androidGuard(): Guard {
  const P = registerPlugin<FocusGuardPlugin>('FocusGuard');
  return {
    kind: 'android',
    listApps: async () => (await P.listApps()).apps,
    status: async () => {
      const s = await P.status();
      const missing: GuardRequirement[] = [];
      if (!s.usage) missing.push(req('usage'));
      if (!s.overlay) missing.push(req('overlay'));
      if (!s.notifications) missing.push(req('notifications'));
      if (!s.dnd) missing.push(req('dnd'));
      if (!s.battery) missing.push(req('battery'));
      return { ready: s.usage && s.overlay, missing };
    },
    openSetting: (key) => P.openSetting({ key }),
    start: (o) => P.start(o),
    stop: () => P.stop(),
    allowOnce: (app) => P.allowOnce({ app }),
    report: () => P.report(),
    onBlocked: () => () => {},
    onDistraction: (cb) => {
      const h = P.addListener('distraction', (e) => cb(e.start));
      return () => { void h.then((x) => x.remove()); };
    },
  };
}

// ---------- Windows (Electron) ----------
interface TotemBridge {
  listApps(): Promise<BlockedApp[]>;
  start(o: { apps: string[]; strict: boolean }): Promise<void>;
  stop(): Promise<void>;
  allowOnce(app: string): Promise<void>;
  report(): Promise<GuardReport>;
  onBlocked(cb: (app: BlockedApp) => void): () => void;
  setSessionLock(o: { active: boolean; strict: boolean; lang: Lang }): void;
  setLang(lang: Lang): void;
  notify(title: string, body: string): void;
}

declare global { interface Window { totem?: TotemBridge } }

function windowsGuard(b: TotemBridge): Guard {
  return {
    kind: 'windows',
    listApps: () => b.listApps(),
    status: async () => ({ ready: true, missing: [] }),
    openSetting: async () => {},
    start: async (o) => { b.setSessionLock({ active: true, strict: o.strict, lang: o.lang }); await b.start(o); },
    stop: async () => { b.setSessionLock({ active: false, strict: false, lang: tNowLang() }); await b.stop(); },
    allowOnce: (app) => b.allowOnce(app),
    report: () => b.report(),
    onBlocked: (cb) => b.onBlocked(cb),
    onDistraction: () => () => {},
  };
}

function tNowLang(): Lang {
  return tNow().locale.startsWith('es') ? 'es' : 'en';
}

function noGuard(): Guard {
  return {
    kind: 'none',
    listApps: async () => [],
    status: async () => ({ ready: true, missing: [] }),
    openSetting: async () => {},
    start: async () => {},
    stop: async () => {},
    allowOnce: async () => {},
    report: async () => ({ distractions: [], guardLost: false }),
    onBlocked: () => () => {},
    onDistraction: () => () => {},
  };
}

// ---------- Navegador (extensión TOTEM para Chrome, Edge y Brave) ----------
// La página habla con la extensión por window.postMessage; un script puente de la extensión
// reenvía los mensajes a su service worker y devuelve las respuestas.
const SUGGESTED_SITES = ['youtube.com', 'instagram.com', 'tiktok.com', 'x.com', 'twitter.com', 'facebook.com',
  'reddit.com', 'twitch.tv', 'netflix.com', 'discord.com', 'web.whatsapp.com', 'pinterest.com', 'primevideo.com', 'disneyplus.com'];

function extensionBridge() {
  let seq = 0;
  const pending = new Map<number, (v: unknown) => void>();
  const listeners = new Set<(type: string, payload: unknown) => void>();
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.source !== 'totem-ext') return;
    if (typeof d.id === 'number' && pending.has(d.id)) { pending.get(d.id)!(d.payload); pending.delete(d.id); }
    else listeners.forEach((l) => l(d.type, d.payload));
  });
  const call = <T,>(type: string, payload?: unknown, timeout = 2000) => new Promise<T>((resolve, reject) => {
    const id = ++seq;
    pending.set(id, resolve as (v: unknown) => void);
    window.postMessage({ source: 'totem-app', id, type, payload }, '*');
    setTimeout(() => { if (pending.delete(id)) reject(new Error('timeout')); }, timeout);
  });
  return { call, on: (l: (type: string, payload: unknown) => void) => { listeners.add(l); return () => { listeners.delete(l); }; } };
}

export function normalizeSite(input: string): string {
  return input.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').split(/[/?#:\s]/)[0];
}

function browserGuard(b: ReturnType<typeof extensionBridge>): Partial<Guard> {
  return {
    kind: 'browser',
    listApps: async () => SUGGESTED_SITES.map((d) => ({ id: d, label: d })),
    status: async () => ({ ready: true, missing: [] }),
    start: async (o) => { await b.call('start', { sites: o.apps, strict: o.strict, lang: o.lang }); },
    stop: async () => { await b.call('stop').catch(() => {}); },
    report: async () => {
      const r = await b.call<{ distractions: Interval[] } | null>('report');
      return { distractions: r?.distractions ?? [], guardLost: false };
    },
    heartbeat: async () => {
      try { return !!(await b.call<{ ok: boolean } | null>('beat'))?.ok; } catch { return false; }
    },
  };
}

function webGuard(): Guard {
  const g = noGuard();
  if (typeof window === 'undefined') return g;
  const b = extensionBridge();
  // la app se suscribe al arrancar, antes de saber si hay extensión: escuchar ya en el puente
  g.onDistraction = (cb) => b.on((type, p) => { if (type === 'distraction') cb((p as { start: number }).start); });
  const hello = (tries: number) => {
    b.call<{ ok: boolean } | null>('hello', null, 1200).then((r) => {
      if (!r?.ok) return;
      Object.assign(g, browserGuard(b));
      // una recarga durante la sesión: la extensión retoma el bloqueo sin perder lo medido
      const st = getState();
      if (st.active) {
        void b.call('start', { sites: st.settings.blocklist.map((a) => a.id), strict: st.active.strict, lang: st.settings.lang, resume: true });
      }
      setState((x) => ({ ...x })); // volver a pintar: ahora hay bloqueo de webs
    }).catch(() => { if (tries > 0) setTimeout(() => hello(tries - 1), 800); });
  };
  hello(3);
  return g;
}

export const guard: Guard =
  Capacitor.getPlatform() === 'android' ? androidGuard()
    : typeof window !== 'undefined' && window.totem ? windowsGuard(window.totem)
      : webGuard();
