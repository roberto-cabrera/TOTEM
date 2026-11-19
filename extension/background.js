// Servicio de la extensión TOTEM. Guarda el estado en storage.local (sobrevive a que Chrome
// duerma el service worker) y bloquea con reglas declarativeNetRequest (siguen activas aunque
// el service worker esté dormido).
const RULE_BASE = 1000;
const BEAT_TIMEOUT_MS = 3 * 60 * 1000; // sin latidos de TOTEM en 3 min → la app se cerró
const BLOCKED_URL = chrome.runtime.getURL('blocked.html');

const empty = () => ({ active: false, strict: false, lang: 'en', sites: [], totemTabId: null, lastBeat: 0, allowed: null, openStart: 0, distractions: [] });
async function load() { return { ...empty(), ...((await chrome.storage.local.get('totem')).totem || {}) }; }
async function save(s) { await chrome.storage.local.set({ totem: s }); }

function normalize(site) {
  return String(site).trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').split(/[/?#:]/)[0];
}
function hostOf(url) {
  try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.hostname.toLowerCase() : null; } catch { return null; }
}
const matches = (host, site) => !!host && (host === site || host.endsWith('.' + site));
const blockedSite = (s, host) => s.sites.find((d) => d !== s.allowed && matches(host, d));
const esc = (d) => d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function applyRules(s) {
  const old = await chrome.declarativeNetRequest.getDynamicRules();
  const sites = s.active ? s.sites.filter((d) => d !== s.allowed) : [];
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: old.map((r) => r.id),
    addRules: sites.map((d, i) => ({
      id: RULE_BASE + i,
      priority: 1,
      action: { type: 'redirect', redirect: { regexSubstitution: BLOCKED_URL + '#\\0' } },
      condition: { regexFilter: '^https?://([a-z0-9-]+\\.)*' + esc(d) + '([:/?#].*)?$', resourceTypes: ['main_frame'] },
    })),
  });
}

// las pestañas ya abiertas en webs bloqueadas también pasan a la pantalla de bloqueo
async function sweepTabs(s) {
  if (!s.active) return;
  for (const tab of await chrome.tabs.query({})) {
    if (tab.url && blockedSite(s, hostOf(tab.url))) chrome.tabs.update(tab.id, { url: BLOCKED_URL + '#' + tab.url }).catch(() => {});
  }
}

function toApp(s, type, payload) {
  if (s.totemTabId != null) chrome.tabs.sendMessage(s.totemTabId, { toApp: true, type, payload }).catch(() => {});
}

async function endDistraction(s) {
  if (s.openStart) s.distractions.push({ start: s.openStart, end: Date.now() });
  s.openStart = 0;
  s.allowed = null;
  await save(s);
  await applyRules(s);
  await sweepTabs(s);
}

async function stopAll() {
  const s = await load();
  if (s.openStart) s.distractions.push({ start: s.openStart, end: Date.now() });
  const out = s.distractions;
  await save(empty());
  await applyRules(empty());
  chrome.alarms.clear('totem-watch');
  return out;
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    const s = await load();
    switch (msg.type) {
      case 'hello':
        return { ok: true, version: chrome.runtime.getManifest().version, active: s.active };
      case 'start': {
        const p = msg.payload || {};
        const n = {
          ...empty(), active: true, strict: !!p.strict, lang: p.lang === 'es' ? 'es' : 'en',
          sites: [...new Set((p.sites || []).map(normalize).filter(Boolean))],
          totemTabId: sender.tab ? sender.tab.id : null, lastBeat: Date.now(),
        };
        // una recarga de TOTEM durante la sesión no borra las distracciones ya medidas
        if (s.active && p.resume) { n.distractions = s.distractions; n.allowed = s.allowed; n.openStart = s.openStart; }
        await save(n);
        await applyRules(n);
        await sweepTabs(n);
        chrome.alarms.create('totem-watch', { periodInMinutes: 1 });
        return { ok: true };
      }
      case 'beat':
        if (!s.active) return { ok: false };
        s.lastBeat = Date.now();
        if (sender.tab) s.totemTabId = sender.tab.id;
        await save(s);
        return { ok: true };
      case 'report': {
        const list = [...s.distractions];
        if (s.openStart) list.push({ start: s.openStart, end: Date.now() });
        return { distractions: list };
      }
      case 'stop':
        return { distractions: await stopAll() };
      // ---- desde la pantalla de bloqueo ----
      case 'state':
        return { active: s.active, strict: s.strict, lang: s.lang };
      case 'allowOnce': {
        if (!s.active || s.strict) return { ok: false };
        const host = hostOf(msg.payload.url);
        const site = s.sites.find((d) => matches(host, d));
        if (!site) return { ok: false };
        s.allowed = site;
        s.openStart = Date.now();
        await save(s);
        await applyRules(s);
        toApp(s, 'distraction', { start: s.openStart });
        if (sender.tab) await chrome.tabs.update(sender.tab.id, { url: msg.payload.url });
        return { ok: true };
      }
      case 'backToTotem': {
        if (s.totemTabId == null) return { ok: false };
        const tab = await chrome.tabs.update(s.totemTabId, { active: true }).catch(() => null);
        if (tab) chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
        return { ok: !!tab };
      }
      default:
        return null;
    }
  })().then(reply, () => reply(null));
  return true; // respuesta asíncrona
});

// «Abrir igualmente»: la distracción termina en cuanto la pestaña activa deja esa web
async function checkActive() {
  const s = await load();
  if (!s.active || !s.allowed) return;
  if (Date.now() - s.openStart < 1500) return; // la pestaña aún está navegando hacia la web permitida
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const url = (tab && (tab.pendingUrl || tab.url)) || '';
  if (url.startsWith(BLOCKED_URL)) return;
  if (!tab || !matches(hostOf(url), s.allowed)) await endDistraction(s);
}
chrome.tabs.onActivated.addListener(checkActive);
chrome.tabs.onUpdated.addListener((_id, info) => { if (info.url) checkActive(); });
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const s = await load();
  if (s.active && tabId === s.totemTabId) { s.totemTabId = null; await save(s); } // los latidos dirán si se cerró de verdad
  checkActive();
});
chrome.windows.onFocusChanged.addListener((winId) => { if (winId !== chrome.windows.WINDOW_ID_NONE) checkActive(); });

// TOTEM cerrado: sin latidos durante 3 min → se libera el bloqueo (la sesión ya no cuenta)
chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name !== 'totem-watch') return;
  const s = await load();
  if (s.active && Date.now() - s.lastBeat > BEAT_TIMEOUT_MS) await stopAll();
});

// al arrancar el navegador (o instalar la extensión) no puede haber una sesión viva
chrome.runtime.onStartup.addListener(() => { stopAll(); });
chrome.runtime.onInstalled.addListener(() => { stopAll(); });
