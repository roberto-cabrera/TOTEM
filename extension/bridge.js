// Puente entre la página de TOTEM y la extensión. Solo atiende mensajes de la propia página
// marcados como { source: 'totem-app' }; no lee ni modifica nada más de las webs.
window.addEventListener('message', (e) => {
  if (e.source !== window || !e.data || e.data.source !== 'totem-app') return;
  const { id, type, payload } = e.data;
  try {
    chrome.runtime.sendMessage({ from: 'app', type, payload }, (res) => {
      void chrome.runtime.lastError;
      window.postMessage({ source: 'totem-ext', id, type, payload: res ?? null }, '*');
    });
  } catch {
    // la extensión se recargó o se desinstaló: la app lo detecta porque no hay respuesta
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.toApp) window.postMessage({ source: 'totem-ext', type: msg.type, payload: msg.payload }, '*');
});
