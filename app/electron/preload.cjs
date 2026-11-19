const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('totem', {
  listApps: () => ipcRenderer.invoke('totem:listApps'),
  start: (o) => ipcRenderer.invoke('totem:start', o),
  stop: () => ipcRenderer.invoke('totem:stop'),
  allowOnce: (app) => ipcRenderer.invoke('totem:allowOnce', app),
  report: () => ipcRenderer.invoke('totem:report'),
  setSessionLock: (s) => ipcRenderer.send('totem:sessionLock', s),
  setLang: (l) => ipcRenderer.send('totem:setLang', l),
  notify: (title, body) => ipcRenderer.send('totem:notify', { title, body }),
  onBlocked: (cb) => {
    const h = (_e, app) => cb(app);
    ipcRenderer.on('totem:blocked', h);
    return () => ipcRenderer.removeListener('totem:blocked', h);
  },
});
