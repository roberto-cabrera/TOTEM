// Pantalla de bloqueo: la URL original llega tras «#».
const original = location.hash.slice(1); // tal cual: decodificarla rompería las URLs con %
let host = '';
try { host = new URL(original).hostname.replace(/^www\./, ''); } catch { /* URL rara */ }

const T = {
  es: {
    title: 'Esta web está bloqueada',
    strict: 'Estás en Modo Estricto. Podrás abrirla cuando termine la sesión de TOTEM.',
    soft: 'Si la abres, el tiempo que pases en ella se descontará de tu estudio. La sesión no se pierde.',
    over: 'La sesión de TOTEM ya ha terminado.',
    back: 'Volver a TOTEM',
    allow: 'Abrir igualmente',
    open: 'Abrir la web',
  },
  en: {
    title: 'This website is blocked',
    strict: "You're in Strict Mode. You can open it when the TOTEM session ends.",
    soft: "If you open it, the time you spend there will be subtracted from your study time. The session isn't lost.",
    over: 'The TOTEM session has ended.',
    back: 'Back to TOTEM',
    allow: 'Open anyway',
    open: 'Open the website',
  },
};

const $ = (id) => document.getElementById(id);

chrome.runtime.sendMessage({ type: 'state' }, (st) => {
  st = st || { active: false, strict: false, lang: 'en' };
  const t = T[st.lang] || T.en;
  document.documentElement.lang = st.lang;
  $('site').textContent = host;
  const back = $('back');
  const allow = $('allow');

  if (!st.active) {
    // la sesión acabó mientras esta pestaña estaba aquí: dejar volver a la web
    $('title').textContent = host || 'TOTEM';
    $('body').textContent = t.over;
    back.textContent = t.open;
    back.onclick = () => { if (original) location.replace(original); };
    return;
  }

  $('title').textContent = t.title;
  $('body').textContent = st.strict ? t.strict : t.soft;
  back.textContent = t.back;
  back.onclick = () => chrome.runtime.sendMessage({ type: 'backToTotem' });
  if (!st.strict && original) {
    allow.hidden = false;
    allow.textContent = t.allow;
    allow.onclick = () => chrome.runtime.sendMessage({ type: 'allowOnce', payload: { url: original } });
  }
});
