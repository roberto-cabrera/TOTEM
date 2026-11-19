// Genera el icono de TOTEM para web, Windows y Android a partir de la silueta del lobo (game-icons.net, CC BY 3.0).
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const icons = require('@iconify-json/game-icons/icons.json');
const body = icons.icons['wolf-howl'].body;
const GROUND = '#121a17';
const EMBER = '#E9A94F';

const glyph = (color) => body.replaceAll('currentColor', color);

// icono completo: fondo de musgo redondeado + silueta en ascua
const full = (size, round = false) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  ${round ? `<circle cx="256" cy="256" r="256" fill="${GROUND}"/>` : `<rect width="512" height="512" rx="112" fill="${GROUND}"/>`}
  <g transform="translate(96 88) scale(0.625)">${glyph(EMBER)}</g>
</svg>`;

// primer plano adaptativo de Android: 108 dp con zona segura de 66 dp en el centro
const foreground = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <g transform="translate(141 133) scale(0.449)">${glyph(EMBER)}</g>
</svg>`;

const mono = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">${glyph('#ffffff')}</svg>`;

const png = (svg, out) => {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  return sharp(Buffer.from(svg)).png().toFile(out);
};

await png(full(512), 'public/icon.png');
await png(full(1024), 'build/icon.png');

const res = 'android/app/src/main/res';
const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(dens)) {
  await png(full(48 * k), `${res}/mipmap-${d}/ic_launcher.png`);
  await png(full(48 * k, true), `${res}/mipmap-${d}/ic_launcher_round.png`);
  await png(foreground(108 * k), `${res}/mipmap-${d}/ic_launcher_foreground.png`);
  await png(mono(24 * k), `${res}/drawable-${d}/ic_stat_totem.png`);
}
// logo transparente para la pantalla de carga de la app (lobo y luna, como el icono)
const logo = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">${glyph(EMBER)}</svg>`;
await png(logo(264), 'public/logo.png');

// arranque nativo de Android anterior a la 12: fondo de la marca con el logo centrado
for (const dir of fs.readdirSync(res).filter((d) => d.startsWith('drawable'))) {
  const file = `${res}/${dir}/splash.png`;
  if (!fs.existsSync(file)) continue;
  const { width, height } = await sharp(file).metadata();
  const side = Math.round(Math.min(width, height) * 0.32);
  const mark = await sharp(Buffer.from(logo(side))).png().toBuffer();
  await sharp({ create: { width, height, channels: 4, background: GROUND } })
    .composite([{ input: mark, left: Math.round((width - side) / 2), top: Math.round((height - side) / 2) }])
    .png().toFile(file + '.tmp');
  fs.renameSync(file + '.tmp', file);
}

fs.writeFileSync(`${res}/values/ic_launcher_background.xml`,
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${GROUND}</color>\n</resources>\n`);
console.log('iconos generados');
