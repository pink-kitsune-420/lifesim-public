#!/usr/bin/env node
// Package Base Edition web zip, standalone HTML, and SHA-256 checksums into release-out/base/.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const skipChecks = process.argv.includes('--skip-checks');

function run(cmd, args) {
  execFileSync(cmd, args, { cwd: root, stdio: 'inherit' });
}

if (!skipChecks) {
  run('npm', ['run', 'public:check']);
  run('npm', ['run', 'boundary:check']);
  run('npm', ['run', 'format:check']);
  run('npm', ['run', 'typecheck']);
  run('npm', ['test']);
  run('npm', ['run', 'licenses']);
  run('npm', ['run', 'sim', '--', '7', '1', '--quiet']);
  run('npm', ['run', 'build']);
  run('npm', ['run', 'build:html']);
}

run('node', ['scripts/bump-version.mjs', '--check', '--base-only']);

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version || '0.0.0';
const distDir = path.join(root, 'apps/web/dist');
const singleHtml = path.join(distDir, 'lifesim.html');
const outDir = path.join(root, 'release-out/base');

if (!fs.existsSync(distDir) || !fs.existsSync(singleHtml)) {
  console.error('Missing built apps/web/dist or lifesim.html. Run "npm run build && npm run build:html" first.');
  process.exit(1);
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const siteStage = path.join(outDir, '.stage-web');
fs.mkdirSync(siteStage, { recursive: true });
for (const entry of fs.readdirSync(distDir)) {
  if (entry === 'lifesim.html') continue;
  fs.cpSync(path.join(distDir, entry), path.join(siteStage, entry), { recursive: true });
}
for (const doc of ['LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md', 'CHANGELOG.md']) {
  const src = path.join(root, doc);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(siteStage, doc));
}

const zipName = `lifesim-${version}-web.zip`;
const htmlName = `lifesim-${version}-standalone.html`;
const zipPath = path.join(outDir, zipName);
const htmlPath = path.join(outDir, htmlName);

// Create portable zip archive using system python3 zipfile module (standard across Linux/macOS/CI).
execFileSync(
  'python3',
  [
    '-c',
    `import os, sys, zipfile
root, out = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as zf:
  for dirpath, _, filenames in os.walk(root):
    for f in sorted(filenames):
      full = os.path.join(dirpath, f)
      zf.write(full, os.path.relpath(full, root))`,
    siteStage,
    zipPath,
  ],
  { stdio: 'inherit' },
);
fs.rmSync(siteStage, { recursive: true, force: true });
fs.copyFileSync(singleHtml, htmlPath);

function sha256File(filePath) {
  const h = crypto.createHash('sha256');
  h.update(fs.readFileSync(filePath));
  return h.digest('hex');
}

const checksumLines = [zipName, htmlName].map((name) => `${sha256File(path.join(outDir, name))}  ${name}`);
fs.writeFileSync(path.join(outDir, 'SHA256SUMS.txt'), checksumLines.join('\n') + '\n', 'utf8');

console.log(`\nPackaged Base Edition release artifacts in ${outDir}:`);
for (const line of checksumLines) console.log(`  ${line}`);
