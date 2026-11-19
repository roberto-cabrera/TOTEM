// Capturas de presentación (README, release). Solo se usa con TOTEM_SMOKE=1 TOTEM_SHOTS=<carpeta>.
// Carga datos de DEMOSTRACIÓN (sesiones ficticias) en el almacenamiento de un perfil temporal.
const fs = require('node:fs');
const path = require('node:path');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DAY = 86_400_000;

function demoState(theme) {
  const now = Date.now();
  const subjects = [
    { id: 'general', name: '' },
    { id: 'math', name: 'Mathematics' },
    { id: 'phys', name: 'Physics' },
    { id: 'hist', name: 'History' },
    { id: 'eng', name: 'English' },
  ];
  const plan = [['math', 2.5], ['phys', 1.7], ['hist', 1.2], ['eng', 0.9], ['math', 2.1], ['phys', 2.4], ['hist', 1.6]];
  const sessions = [];
  for (let d = 0; d < 26; d++) {
    const [subjectId, h] = plan[d % plan.length];
    const start = now - d * DAY - 3 * 3600_000;
    const eff = Math.round(h * 3600 * (0.85 + ((d * 37) % 30) / 100));
    sessions.push({
      id: `demo-${d}`, subjectId, mode: d % 3 ? 'TIMERS' : 'STOPWATCH', strict: d % 2 === 0,
      startedAt: start, endedAt: start + eff * 1000 + 600_000,
      status: d === 9 ? 'INVALIDATED' : 'COMPLETED', invalidReason: d === 9 ? 'V_APP_KILLED' : undefined,
      effectiveSeconds: d === 9 ? 0 : eff, distractionCount: d % 4 === 1 ? 1 : 0, distractionSeconds: d % 4 === 1 ? 240 : 0,
    });
  }
  return {
    subjects, sessions, active: null, pack: null, summaryId: null, celebratedLevel: 3,
    settings: {
      lang: 'en', theme, localId: 'demo', packName: '', presenceMinutes: 50, chimeVolume: 0.7, breakBehavior: 'CONTINUE',
      blocklist: [{ id: 'com.instagram.android', label: 'Instagram' }, { id: 'com.zhiliaoapp.musically', label: 'TikTok' }, { id: 'com.google.android.youtube', label: 'YouTube' }],
      last: { mode: 'TIMERS', subjectId: 'math', strict: true, templateId: 'pomodoro-azul', blocks: [
        { type: 'STUDY', seconds: 1500 }, { type: 'BREAK', seconds: 300 }, { type: 'STUDY', seconds: 1500 }, { type: 'BREAK', seconds: 300 },
        { type: 'STUDY', seconds: 1500 }, { type: 'BREAK', seconds: 300 }, { type: 'STUDY', seconds: 1500 }] },
    },
    mixer: { master: 0.8, volumes: { lluvia: 0.55, 'pomodoro-ruido-azul': 0.7, fuego: 0.35 }, on: {} },
  };
}

module.exports = async function shots(win, dir) {
  const wc = win.webContents;
  // una ventana oculta no siempre se puede capturar: mostrarla fuera de la pantalla, sin foco
  win.setPosition(-5000, 0);
  win.showInactive();
  const js = (code) => wc.executeJavaScript(code);
  const reload = async () => { const p = new Promise((r) => wc.once('did-finish-load', r)); wc.reload(); await p; await sleep(2600); };
  const save = async (name) => { await sleep(450); fs.writeFileSync(path.join(dir, name + '.png'), (await wc.capturePage()).toPNG()); console.log('  shot', name); };
  const tab = (label) => js(`[...document.querySelectorAll('.tab')].find(t => t.textContent.trim() === ${JSON.stringify(label)})?.click()`);

  for (const [size, w, h] of [['desktop', 1280, 800], ['mobile', 390, 844]]) {
    win.setContentSize(w, h);
    for (const theme of ['dark', 'light']) {
      await js(`localStorage.setItem('totem.state.v1', ${JSON.stringify(JSON.stringify(demoState(theme)))})`);
      await reload();
      await tab('Focus'); await save(`${size}-${theme}-focus`);
      await tab('Sounds');
      await js(`for (const n of ['Rain', 'Fire']) [...document.querySelectorAll('.nature')].find(b => b.textContent.includes(n))?.click();
        document.querySelector('.switch')?.click();`);
      await sleep(1500);
      await save(`${size}-${theme}-sounds`);
      await js(`document.querySelectorAll('.mix-title .btn')[0]?.click()`);
      await tab('Totem'); await save(`${size}-${theme}-totem`);
      await tab('Stats'); await save(`${size}-${theme}-stats`);
      await tab('Focus');
      await js(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Start')?.click()`);
      await sleep(2500);
      // ya han pasado 9 min 20 s del primer bloque: avanzar el reloj de la sesión para la foto
      await js(`(() => { const k='totem.state.v1'; const s=JSON.parse(localStorage.getItem(k)); s.active.startedAt -= 560000; s.active.lastWall = Date.now(); localStorage.setItem(k, JSON.stringify(s)); })()`);
      await reload();
      await save(`${size}-${theme}-session`);
      await js(`localStorage.removeItem('totem.state.v1')`);
    }
  }
};
