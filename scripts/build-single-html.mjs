import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webDir = path.join(rootDir, 'apps', 'web');
const distDir = path.join(webDir, 'dist');
const singleDistDir = path.join(webDir, '.single-html-dist');
const outPath = path.join(distDir, 'lifesim.html');

// Ensure base web dist exists (for licenses & directory structure).
fs.mkdirSync(distDir, { recursive: true });

// Build a single-bundle variant (codeSplitting: false, assetsInlineLimit high) into a temp dir
// so apps/web/dist/ keeps its code-split web build while lifesim.html stays 100% self-contained.
const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
const fallbackViteBin = path.join(webDir, 'node_modules', 'vite', 'bin', 'vite.js');
const resolvedVite = fs.existsSync(viteBin) ? viteBin : fallbackViteBin;

fs.rmSync(singleDistDir, { recursive: true, force: true });

try {
  const res = spawnSync(process.execPath, [resolvedVite, 'build'], {
    cwd: webDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      LIFESIM_SINGLE_FILE: '1',
      LIFESIM_OUT_DIR: '.single-html-dist',
    },
  });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    throw new Error(`Single-file Vite build failed with exit code ${res.status}`);
  }

  const indexPath = path.join(singleDistDir, 'index.html');
  if (!fs.existsSync(indexPath)) {
    throw new Error('.single-html-dist/index.html missing after single-file build.');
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
      const abs = path.join(singleDistDir, rel);
      return fs.existsSync(abs) ? `href="${toDataUri(abs)}"` : m;
    });

  // Inline CSS bundle and embed local font/image url() assets as base64 data URIs (skip legacy .woff when .woff2 is present).
  html = html.replace(/<link[^>]+rel=["']stylesheet["'][^>]*href=["']\.\/(assets\/[^"']+\.css)["'][^>]*>/gi, (m, relCss) => {
    const cssAbs = path.join(singleDistDir, relCss);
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

  // Inline the single JS module bundle cleanly before </body> using callback (avoids $-replacement pitfalls).
  let inlinedScript = '';
  html = html.replace(/<script[^>]+src=["']\.\/(assets\/[^"']+\.js)["'][^>]*><\/script>\s*/gi, (m, relJs) => {
    const jsAbs = path.join(singleDistDir, relJs);
    if (!fs.existsSync(jsAbs)) return m;
    const rawJs = fs.readFileSync(jsAbs, 'utf8');
    if (/\bimport\(["']\.\//.test(rawJs)) {
      throw new Error(`Single-file JS ${relJs} still contains relative dynamic import("./..."). Ensure codeSplitting: false is active.`);
    }
    const js = rawJs.replace(/<\/script/gi, '<\\/script');
    inlinedScript += `<script type="module">${js}</script>\n`;
    return '';
  });

  if (/<script[^>]+src=["']\.\/assets\//i.test(html)) {
    throw new Error('Standalone lifesim.html still references external ./assets/ scripts.');
  }

  if (inlinedScript) {
    html = html.replace(/<\/body>/i, () => `${inlinedScript}  </body>`);
  }

  // The single-file distribution must carry the notices even when copied alone.
  const notices = ['lifesim.txt', 'notices.md', 'makehuman.txt', 'dependencies.md']
    .map((file) => fs.readFileSync(path.join(singleDistDir, 'licenses', file), 'utf8'))
    .join('\n\n');
  const safeNotices = notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  html = html.replace(/<\/body>/i, () => '<pre hidden id="lifesim-licenses">' + safeNotices + '</pre></body>');
  fs.writeFileSync(outPath, html, 'utf8');
  const mb = (Buffer.byteLength(html, 'utf8') / (1024 * 1024)).toFixed(2);
  console.log(`Built standalone single-file HTML: ${path.relative(rootDir, outPath)} (${mb} MB)`);
} finally {
  fs.rmSync(singleDistDir, { recursive: true, force: true });
}
