#!/usr/bin/env node
// Enforce clean Base Edition repository boundaries before commit, CI, and release:
// 1. Version parity across Base manifests.
// 2. Zero workstation path or private LAN/Tailscale IP leaks in tracked text files.
// 3. Zero stray "SFW" UI toggle strings or explicit/adult-coded UI labels in Base app/package sources.
// 4. Hard ADULT_AGE = 18 floor intact in packages/engine/src/safety.ts.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const BINARY_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.woff', '.woff2', '.zip', '.pdf', '.icns', '.glb', '.vrm']);

const LEAK_RULES = [
  {
    name: 'workstation path',
    regex: new RegExp('(?:/home/' + 'yuki|/Users/' + '[A-Za-z0-9._-]+)', 'g'),
  },
  {
    name: 'Tailscale hostname',
    regex: /\btail[a-z0-9-]+\.ts\.net\b/gi,
  },
  {
    name: 'private Tailscale/LAN IP',
    regex: /\b(?:100\.(?:6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})\b/g,
  },
];

const BASE_UI_EXPLICIT_RULES = [
  {
    name: 'explicit Base UI copy',
    regex:
      /\b(?:Orifice controllers|Available orifices|Sync All Active Orifices|Reset All Orifices|Opening \/ Dilation|Muscle Clench|Tapered Dilator|Anatomical Probe|Rose Silicone|Deep Insert|Slow Stroke|Fast Stroke|Synced Stroke|Clench Pulse|Speculum-style dilator|Bead chain|Curved shaft)\b/,
  },
];

const errors = [];

// 1. Base manifest version parity
try {
  execFileSync('node', [path.join(root, 'scripts/bump-version.mjs'), '--check', '--base-only'], {
    cwd: root,
    stdio: 'pipe',
    encoding: 'utf8',
  });
} catch (err) {
  errors.push(`Base manifest version parity failed:\n${err.stderr || err.stdout || err.message}`);
}

// 2. Scan tracked files for leaks & stray SFW copy
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);

for (const relPath of tracked) {
  if (relPath === 'scripts/check-base-boundary.mjs') continue;
  const ext = path.extname(relPath).toLowerCase();
  if (BINARY_EXTS.has(ext)) continue;

  const absPath = path.join(root, relPath);
  if (!fs.existsSync(absPath)) continue;
  const content = fs.readFileSync(absPath, 'utf8');
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const rule of LEAK_RULES) {
      rule.regex.lastIndex = 0;
      if (rule.regex.test(line)) {
        errors.push(`${relPath}:${i + 1}: disallowed ${rule.name} leak -> ${line.trim().slice(0, 120)}`);
      }
    }

    if ((relPath.startsWith('apps/web/src/') || relPath.startsWith('packages/')) && /\bSFW\b/.test(line)) {
      errors.push(`${relPath}:${i + 1}: disallowed "SFW" copy in Base source -> ${line.trim().slice(0, 120)}`);
    }

    if (relPath.startsWith('apps/web/src/components/') || relPath === 'apps/web/src/lib/rig3d/object-profiles.ts') {
      for (const rule of BASE_UI_EXPLICIT_RULES) {
        if (rule.regex.test(line)) {
          errors.push(`${relPath}:${i + 1}: disallowed ${rule.name} in Base UI -> ${line.trim().slice(0, 120)}`);
        }
      }
    }
  }
}

// 3. Verify hard ADULT_AGE = 18 floor
const safetyPath = path.join(root, 'packages/engine/src/safety.ts');
if (!fs.existsSync(safetyPath)) {
  errors.push('Missing packages/engine/src/safety.ts');
} else {
  const safetySrc = fs.readFileSync(safetyPath, 'utf8');
  if (!/export\s+const\s+ADULT_AGE\s*=\s*18\b/.test(safetySrc)) {
    errors.push('packages/engine/src/safety.ts must define `export const ADULT_AGE = 18`');
  }
}

if (errors.length > 0) {
  console.error('Base boundary check failed:\n' + errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}

console.log(`Base boundary check passed across ${tracked.length} tracked files.`);
