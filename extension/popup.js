// Estado de la extensión al pulsar su icono.
chrome.storage.local.get('totem', ({ totem }) => {
  const s = totem || { active: false, lang: navigator.language.startsWith('es') ? 'es' : 'en', sites: [] };
  const es = (s.lang || '').startsWith('es') || (!s.active && navigator.language.startsWith('es'));
  const h = document.getElementById('h');
  const p = document.getElementById('p');
  const list = document.getElementById('list');
  if (s.active) {
    h.textContent = es ? 'Sesión en curso' : 'Session in progress';
    p.textContent = s.strict ? (es ? 'Modo Estricto. Webs bloqueadas:' : 'Strict Mode. Blocked websites:') : (es ? 'Webs bloqueadas:' : 'Blocked websites:');
    for (const d of s.sites) { const li = document.createElement('li'); li.textContent = d; list.appendChild(li); }
  } else {
    h.textContent = es ? 'Sin sesión activa' : 'No active session';
    p.textContent = es
      ? 'Abre TOTEM, elige las webs en Ajustes → Webs bloqueadas y empieza una sesión.'
      : 'Open TOTEM, choose the websites in Settings → Blocked websites and start a session.';
  }
});
