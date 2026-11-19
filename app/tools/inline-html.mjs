// Empaqueta la compilación web (dist/) en un único TOTEM.html autónomo: JS, CSS, fuentes,
// imágenes y sonidos van incrustados como data URI, así que funciona sin servidor ni internet
// (salvo la Manada, que necesita conexión).  Uso: node tools/inline-html.mjs <salida.html>
import fs from 'node:fs';
import path from 'node:path';

const dist = 'dist';
const out = process.argv[2] || 'TOTEM.html';
const mime = { '.mp4': 'audio/mp4', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml' };
const dataUri = (file) => `data:${mime[path.extname(file)] ?? 'application/octet-stream'};base64,${fs.readFileSync(file).toString('base64')}`;

let html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');

// CSS: incrustar las fuentes que referencia y meterlo en <style>
html = html.replace(/<link rel="stylesheet"[^>]*href="\.\/(assets\/[^"]+\.css)"[^>]*>/g, (_, href) => {
  let css = fs.readFileSync(path.join(dist, href), 'utf8');
  css = css.replace(/url\(\.?\/?(?:assets\/)?([^)"']+\.(?:woff2?|png|svg))\)/g, (m, f) => {
    const p = path.join(dist, 'assets', path.basename(f));
    return fs.existsSync(p) ? `url(${dataUri(p)})` : m;
  });
  return `<style>${css}</style>`;
});

// JS: cambiar las rutas de sonidos e imágenes por data URI y meterlo en línea
html = html.replace(/<script type="module" crossorigin src="\.\/(assets\/[^"]+\.js)"><\/script>/g, (_, src) => {
  let js = fs.readFileSync(path.join(dist, src), 'utf8');
  js = js.replace(/(["'`])(?:\.\/)?(sounds\/[a-z0-9-]+\.mp4|logo\.png|icon\.png)\1/g, (m, q, f) => `${q}${dataUri(path.join(dist, f))}${q}`);
  return `<script type="module">${js.replace(/<\/script/g, '<\/script')}</script>`;
});
html = html.replace(/href="\.\/icon\.png"/, `href="${dataUri(path.join(dist, 'icon.png'))}"`);

// quedan módulos auxiliares de Capacitor separados (web-*.js): incrustarlos como import dinámico
const left = [...html.matchAll(/["'](?:\.\/)?(assets\/[^"']+\.js)["']/g)].map((m) => m[1]);
for (const f of new Set(left)) {
  const code = fs.readFileSync(path.join(dist, f), 'utf8');
  html = html.split(`./${f}`).join(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}

fs.writeFileSync(out, html);
const rest = html.match(/(?:src|href)="\.\/[^"]+"/g);
console.log(`${out}: ${(fs.statSync(out).size / 1e6).toFixed(1)} MB${rest ? '  ¡referencias sin incrustar! ' + rest.join(' ') : ''}`);
