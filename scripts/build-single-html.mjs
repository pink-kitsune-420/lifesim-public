import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(rootDir, 'apps', 'web', 'dist');
const indexPath = path.join(distDir, 'index.html');
const outPath = path.join(distDir, 'lifesim.html');

if (!fs.existsSync(indexPath)) {
  throw new Error('apps/web/dist/index.html missing — run `npm run build` first.');
}

const MIME = {
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.vrm': 'model/gltf-binary',
};

function toDataUri(absPath) {
  const ext = path.extname(absPath).toLowerCase();
  const mime = MIME[ext] || 'application/octet-stream';
  const buf = fs.readFileSync(absPath);
  return `data:${mime};base64,${buf.toString('base64')}`;
}

let html = fs
  .readFileSync(indexPath, 'utf8')
  .replace(/<link[^>]+rel=["']manifest["'][^>]*>\s*/gi, '')
  .replace(/href=["']\.\/(icons\/[^"']+)["']/g, (m, rel) => {
    const abs = path.join(distDir, rel);
    return fs.existsSync(abs) ? `href="${toDataUri(abs)}"` : m;
  });

// Inline CSS bundle and embed local font/image url() assets as base64 data URIs (skip legacy .woff when .woff2 is present).
html = html.replace(/<link[^>]+rel=["']stylesheet["'][^>]*href=["']\.\/(assets\/[^"']+\.css)["'][^>]*>/gi, (m, relCss) => {
  const cssAbs = path.join(distDir, relCss);
  if (!fs.existsSync(cssAbs)) return m;
  let css = fs.readFileSync(cssAbs, 'utf8');
  css = css.replace(/,?\s*url\((['"]?)([^'")]+\.woff)\1\)\s*format\(['"]woff['"]\)/gi, '');
  css = css.replace(/url\((['"]?)([^'")]+)\1\)/g, (um, _q, assetUrl) => {
    if (assetUrl.startsWith('data:')) return um;
    const resolved = path.resolve(path.dirname(cssAbs), assetUrl);
    if (!fs.existsSync(resolved)) return um;
    return `url("${toDataUri(resolved)}")`;
  });
  css = css.replace(/<\/style/gi, '<\\/style');
  return `<style>${css}</style>`;
});

// Extract JS module bundle and inline it cleanly before </body> using callback (avoids $-replacement pitfalls).
let inlinedScript = '';
html = html.replace(/<script[^>]+src=["']\.\/(assets\/[^"']+\.js)["'][^>]*><\/script>\s*/gi, (m, relJs) => {
  const jsAbs = path.join(distDir, relJs);
  if (!fs.existsSync(jsAbs)) return m;
  const js = fs.readFileSync(jsAbs, 'utf8').replace(/<\/script/gi, '<\\/script');
  inlinedScript += `<script type="module">${js}</script>\n`;
  return '';
});

if (inlinedScript) {
  html = html.replace(/<\/body>/i, () => `${inlinedScript}  </body>`);
}

// The single-file distribution must carry the notices even when copied alone.
const notices = ['lifesim.txt', 'notices.md', 'makehuman.txt', 'dependencies.md']
  .map((file) => fs.readFileSync(path.join(distDir, 'licenses', file), 'utf8'))
  .join('\n\n');
const safeNotices = notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
html = html.replace(/<\/body>/i, () => '<pre hidden id="lifesim-licenses">' + safeNotices + '</pre></body>');
fs.writeFileSync(outPath, html, 'utf8');
const mb = (Buffer.byteLength(html, 'utf8') / (1024 * 1024)).toFixed(2);
console.log(`Built standalone single-file HTML: ${path.relative(rootDir, outPath)} (${mb} MB)`);
