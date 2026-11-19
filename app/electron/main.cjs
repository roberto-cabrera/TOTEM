// Proceso principal de TOTEM para Windows.
const { app, BrowserWindow, Menu, ipcMain, dialog, Notification } = require('electron');
const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

app.setAppUserModelId('app.totem.estudio');
// la prueba de humo usa su propia carpeta de datos: no choca con un TOTEM ya abierto
if (process.env.TOTEM_SMOKE) app.setPath('userData', path.join(require('node:os').tmpdir(), 'totem-smoke'));
if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let watcher = null;
let session = { active: false, strict: false };
let allowed = '';
let openDistraction = null;   // { start }
let distractions = [];
let lastBlockedAt = new Map();
let lang = 'es';

const TEXT = {
  es: {
    strictTitle: 'Modo Estricto', keep: 'Seguir estudiando', strictMsg: 'Estás en Modo Estricto.',
    strictDetail: 'No puedes cerrar TOTEM hasta que termine la sesión. Si lo fuerzas, la sesión se invalida y su tiempo no suma.',
    runTitle: 'Sesión en curso', closeAnyway: 'Cerrar igualmente', runMsg: 'Hay una sesión en curso.',
    runDetail: 'Si cierras TOTEM, esta sesión se invalida y su tiempo no suma. Para guardarla, usa Detener.',
  },
  en: {
    strictTitle: 'Strict Mode', keep: 'Keep studying', strictMsg: "You're in Strict Mode.",
    strictDetail: "You can't close TOTEM until the session ends. If you force it, the session is invalidated and its time doesn't count.",
    runTitle: 'Session in progress', closeAnyway: 'Close anyway', runMsg: 'A session is in progress.',
    runDetail: "If you close TOTEM, this session is invalidated and its time doesn't count. To keep it, use Stop.",
  },
};
const tx = () => TEXT[lang] || TEXT.es;

const stateFile = () => path.join(app.getPath('userData'), 'guard-state.json');
const watcherScript = () => (app.isPackaged
  ? path.join(process.resourcesPath, 'watcher.ps1')
  : path.join(__dirname, 'watcher.ps1'));

function writeGuardState(extra = {}) {
  fs.writeFileSync(stateFile(), JSON.stringify({ blocked: guardApps, allowed, ...extra }));
}
let guardApps = [];

function startWatcher() {
  if (watcher) return;
  watcher = spawn('powershell.exe', [
    '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
    '-File', watcherScript(), '-StateFile', stateFile(), '-ParentPid', String(process.pid),
  ], { windowsHide: true });
  let buf = '';
  watcher.stdout.on('data', (d) => {
    buf += d.toString();
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      const [kind, name] = line.split('\t');
      if (kind === 'FG') onForeground(name);
      if (kind === 'BLOCKED') onBlocked(name);
    }
  });
  watcher.on('exit', () => { watcher = null; });
}

function stopWatcher() {
  if (watcher) { watcher.kill(); watcher = null; }
}

function onForeground(name) {
  if (!session.active) return;
  if (allowed && name === allowed && !openDistraction) openDistraction = { start: Date.now() };
  if (allowed && name !== allowed && openDistraction) {
    // se salió de la app permitida: termina la distracción y vuelve a bloquearse
    distractions.push({ start: openDistraction.start, end: Date.now() });
    openDistraction = null;
    allowed = '';
    writeGuardState();
  }
}

function onBlocked(name) {
  if (!session.active || !win) return;
  const now = Date.now();
  if (now - (lastBlockedAt.get(name) ?? 0) < 2500) return;
  lastBlockedAt.set(name, now);
  if (win.isMinimized()) win.restore();
  win.show();
  win.setAlwaysOnTop(true);
  win.focus();
  setTimeout(() => win && win.setAlwaysOnTop(false), 800);
  win.webContents.send('totem:blocked', { id: name, label: name });
}

function listApps() {
  const ps = `Get-Process | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object {
    $d = $null; try { $d = $_.MainModule.FileVersionInfo.FileDescription } catch {}
    [pscustomobject]@{ id = $_.ProcessName.ToLower(); label = $(if ($d) { $d } else { $_.ProcessName }) } } |
    Sort-Object id -Unique | ConvertTo-Json -Compress`;
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 15000 }, (err, out) => {
      if (err) return resolve([]);
      try {
        const parsed = JSON.parse(out || '[]');
        const arr = Array.isArray(parsed) ? parsed : [parsed];
        resolve(arr.filter((a) => a.id && !['totem', 'electron', 'applicationframehost', 'explorer', 'textinputhost', 'shellexperiencehost'].includes(a.id)));
      } catch { resolve([]); }
    });
  });
}

ipcMain.handle('totem:listApps', () => listApps());
ipcMain.handle('totem:start', (_e, { apps }) => {
  guardApps = apps.map((a) => String(a).toLowerCase());
  allowed = '';
  distractions = [];
  openDistraction = null;
  writeGuardState();
  if (guardApps.length) startWatcher();
});
ipcMain.handle('totem:stop', () => {
  stopWatcher();
  guardApps = [];
  allowed = '';
  try { fs.unlinkSync(stateFile()); } catch { /* no existía */ }
});
ipcMain.handle('totem:allowOnce', (_e, name) => {
  allowed = String(name).toLowerCase();
  writeGuardState({ restore: String(Date.now()) });
});
ipcMain.handle('totem:report', () => {
  const all = [...distractions];
  if (openDistraction) all.push({ start: openDistraction.start, end: Date.now() });
  return { distractions: all, guardLost: false };
});
ipcMain.on('totem:sessionLock', (_e, s) => { session = s; if (s.lang) lang = s.lang; });
ipcMain.on('totem:setLang', (_e, l) => { lang = l === 'en' ? 'en' : 'es'; });
ipcMain.on('totem:notify', (_e, { title, body }) => {
  if (Notification.isSupported()) new Notification({ title, body, silent: true }).show();
});

function createWindow() {
  win = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 380,
    minHeight: 600,
    show: false,                    // se muestra ya pintada, sin destello blanco
    title: 'TOTEM',
    backgroundColor: '#121a17',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,   // el reloj y el audio siguen con la ventana minimizada
      devTools: !app.isPackaged,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  win.once('ready-to-show', () => { if (!process.env.TOTEM_SMOKE) win.show(); });

  // prueba de humo: TOTEM_SMOKE=1 carga la interfaz sin mostrarla, informa y sale
  if (process.env.TOTEM_SMOKE) {
    win.hide();
    win.webContents.once('did-finish-load', async () => {
      await new Promise((r) => setTimeout(r, 1500));
      const r = await win.webContents.executeJavaScript(`(async () => JSON.stringify({
        title: document.title,
        heading: document.querySelector('h1')?.textContent,
        tabs: [...document.querySelectorAll('.tab')].map(t => t.textContent),
        bridge: typeof window.totem?.listApps,
        aac: new Audio().canPlayType('audio/mp4; codecs="mp4a.40.2"'),
        decoded: await fetch('sounds/fuego.mp4').then(r => r.arrayBuffer())
          .then(b => new AudioContext().decodeAudioData(b)).then(a => a.duration.toFixed(2)).catch(e => 'ERROR ' + e.message)
      }))()`);
      const apps = await listApps();
      process.stdout.write(`SMOKE ${r} apps=${apps.length}\n`);
      // TOTEM_SHOTS=<carpeta>: capturas de presentación con datos de demostración
      if (process.env.TOTEM_SHOTS) await require('./demo-shots.cjs')(win, process.env.TOTEM_SHOTS);
      app.exit(0);
    });
  }

  // no navegar fuera de la app
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  win.on('close', (e) => {
    if (!session.active) return;
    if (session.strict) {
      e.preventDefault();
      dialog.showMessageBox(win, {
        type: 'info', title: tx().strictTitle, buttons: [tx().keep],
        message: tx().strictMsg,
        detail: tx().strictDetail,
      });
      return;
    }
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning', title: tx().runTitle, buttons: [tx().keep, tx().closeAnyway], defaultId: 0, cancelId: 0,
      message: tx().runMsg,
      detail: tx().runDetail,
    });
    if (choice === 0) e.preventDefault();
  });
  win.on('closed', () => { win = null; });
}

app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
});

app.on('before-quit', stopWatcher);
app.on('window-all-closed', () => app.quit());
