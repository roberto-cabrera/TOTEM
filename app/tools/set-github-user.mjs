// Sustituye el marcador TU_USUARIO por tu usuario de GitHub en todo el proyecto.
// Uso (desde app/):  node tools/set-github-user.mjs tu-usuario
import fs from 'node:fs';
import path from 'node:path';

const user = process.argv[2];
if (!user || !/^[a-z\d](?:[a-z\d-]{0,38})$/i.test(user)) {
  console.error('Uso: node tools/set-github-user.mjs <usuario-de-github>');
  process.exit(1);
}
const root = path.resolve(import.meta.dirname, '..', '..');
const files = [
  'app/src/config.ts', 'app/package.json', 'extension/manifest.json',
  'README.md', 'PRIVACY.md', 'extension/LEEME.md', 'RELEASE_NOTES.md',
];
for (const rel of files) {
  const f = path.join(root, rel);
  if (!fs.existsSync(f)) continue;
  const s = fs.readFileSync(f, 'utf8');
  if (s.includes('TU_USUARIO')) {
    fs.writeFileSync(f, s.replaceAll('TU_USUARIO', user));
    console.log('actualizado', rel);
  }
}
