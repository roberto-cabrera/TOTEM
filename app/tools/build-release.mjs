// Compila todo lo que se publica en una versión de GitHub y lo deja en release-assets/ con
// nombres fijos (los enlaces «releases/latest/download/…» de la app dependen de ellos).
// Uso (desde app/):  node tools/build-release.mjs
// Requisitos: Node 22, JDK 21 (JAVA_HOME) y Android SDK 35 (ANDROID_HOME o android/local.properties).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const app = path.resolve(import.meta.dirname, '..');
const out = path.join(app, '..', 'release-assets');
const win = process.platform === 'win32';

function run(cmd, args, cwd = app) {
  console.log(`\n▶ ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: win });
  if (r.status !== 0) { console.error(`✖ falló: ${cmd}`); process.exit(1); }
}

const config = fs.readFileSync(path.join(app, 'src/config.ts'), 'utf8');
if (config.includes('TU_USUARIO')) console.warn('⚠ El usuario de GitHub sigue siendo TU_USUARIO: ejecuta antes tools/set-github-user.mjs');
const { version } = JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8'));

run('npx', ['tsc', '-b']);
run('npx', ['vite', 'build']);

// Android (APK firmada; la clave está en android/keystore.properties, que no se publica)
run('npx', ['cap', 'sync', 'android']);
const androidDir = path.join(app, 'android');
run(win ? `"${path.join(androidDir, 'gradlew.bat')}"` : './gradlew', ['assembleRelease'], androidDir);

// Windows (instalador y portable)
run('npx', ['electron-builder', '--win']);

// Versión web en un único archivo
fs.mkdirSync(out, { recursive: true });
run('node', ['tools/inline-html.mjs', path.join(out, 'TOTEM.html')]);

// Extensión del navegador en .zip
const zip = path.join(out, 'totem-extension.zip');
fs.rmSync(zip, { force: true });
const ext = path.join(app, '..', 'extension');
if (win) run('powershell', ['-NoProfile', '-Command', `Compress-Archive -Path '${ext}\\*' -DestinationPath '${zip}'`]);
else run('zip', ['-r', zip, '.'], ext);

const copy = (from, to) => { fs.copyFileSync(path.join(app, from), path.join(out, to)); console.log('  ✔', to); };
console.log('\nArchivos de la versión', version);
copy('android/app/build/outputs/apk/release/app-release.apk', 'TOTEM.apk');
copy(`release/TOTEM-Setup-${version}.exe`, 'TOTEM-Setup.exe');
copy(`release/TOTEM-Portable-${version}.exe`, 'TOTEM-Portable.exe');
console.log(`\nListo: ${out}`);
