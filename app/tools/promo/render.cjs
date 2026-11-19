// Renderiza las imágenes de presentación del README a partir de capturas reales de la app.
// Uso (desde app/):  npx electron tools/promo/render.cjs <carpeta-capturas> <carpeta-salida>
// Las capturas se generan con: TOTEM_SMOKE=1 TOTEM_SHOTS=<carpeta> npx electron .
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'totem-promo-')));

const [shots, out] = process.argv.slice(-2).map((p) => path.resolve(p));
const SLIDES = { hero: [1280, 720], block: [1280, 720], totem: [1280, 720], sound: [1280, 720], platforms: [1280, 720] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// siluetas de animales tomadas del propio código de la app
const src = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'lib', 'animals.ts'), 'utf8');
const animals = ['ant', 'squirrel', 'fox', 'wolf', 'bear', 'whale', 'elephant'].map((id) => {
  const m = src.match(new RegExp(`\\b${id}: \\{ size: (\\d+), body: ("(?:[^"\\\\]|\\\\.)*") \\}`));
  return { id, size: Number(m[1]), body: JSON.parse(m[2]) };
});

app.whenReady().then(async () => {
  fs.mkdirSync(out, { recursive: true });
  const win = new BrowserWindow({ width: 1280, height: 720, show: false, useContentSize: true, backgroundColor: '#121a17' });
  win.setPosition(-6000, 0);
  win.showInactive();
  // primera carga de calentamiento: la ventana recién creada aún no tiene superficie que capturar
  await win.loadFile(path.join(__dirname, 'promo.html'), { query: { slide: 'hero', shots: pathToFileURL(shots).href } });
  await sleep(1500);
  for (const [slide, [w, h]] of Object.entries(SLIDES)) {
    win.setContentSize(w, h);
    await sleep(800); // tras cambiar de tamaño, la superficie tarda en estar lista
    await win.loadFile(path.join(__dirname, 'promo.html'), { query: { slide, shots: pathToFileURL(shots).href } });
    await win.webContents.executeJavaScript(`renderSlide(${JSON.stringify(animals)})`);
    await sleep(1200); // que pinte
    let img = await win.webContents.capturePage();
    for (let i = 0; i < 5 && img.isEmpty(); i++) { await sleep(800); img = await win.webContents.capturePage(); } // la primera puede salir vacía
    fs.writeFileSync(path.join(out, `${slide}.png`), img.toPNG());
    console.log('  promo', slide, img.getSize());
  }
  app.quit();
}).catch((e) => { console.error('ERR', e); app.exit(1); });
