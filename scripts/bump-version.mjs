#!/usr/bin/env node
// Atomically sync and verify LifeSim version numbers across Base manifests
// and the sibling Uncensored Edition add-on package.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

const rawArgs = process.argv.slice(2);
const baseOnly = rawArgs.includes('--base-only');
const checkMode = rawArgs.includes('--check');
const checkTagIdx = rawArgs.indexOf('--check-tag');
const checkTagMode = checkTagIdx !== -1;

const positional = rawArgs.filter((arg, idx) => {
  if (arg.startsWith('-')) return false;
  if (checkTagMode && idx === checkTagIdx + 1) return false;
  return true;
});

function readJsonVersion(filePath) {
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return data.version || '';
}

function writeJsonVersion(filePath, nextVersion) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const updated = raw.replace(/("version"\s*:\s*)"[^"]+"/, `$1"${nextVersion}"`);
  if (updated === raw && readJsonVersion(filePath) !== nextVersion) {
    throw new Error(`Could not locate "version" field in ${filePath}`);
  }
  fs.writeFileSync(filePath, updated, 'utf8');
}

function readCargoTomlVersion(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const match = raw.match(/\[package\][\s\S]*?^version\s*=\s*"([^"]+)"/m);
  return match ? match[1] : '';
}

function writeCargoTomlVersion(filePath, nextVersion) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const updated = raw.replace(/(\[package\][\s\S]*?^version\s*=\s*)"[^"]+"/m, `$1"${nextVersion}"`);
  if (updated === raw && readCargoTomlVersion(filePath) !== nextVersion) {
    throw new Error(`Could not locate [package] version in ${filePath}`);
  }
  fs.writeFileSync(filePath, updated, 'utf8');
}

function readCargoLockDesktopVersion(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const match = raw.match(/\[\[package\]\]\s*\nname = "lifesim-desktop"\s*\nversion = "([^"]+)"/);
  return match ? match[1] : '';
}

function writeCargoLockDesktopVersion(filePath, nextVersion) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const updated = raw.replace(/(\[\[package\]\]\s*\nname = "lifesim-desktop"\s*\nversion = )"[^"]+"/, `$1"${nextVersion}"`);
  if (updated === raw && readCargoLockDesktopVersion(filePath) !== nextVersion) {
    throw new Error(`Could not locate lifesim-desktop block in ${filePath}`);
  }
  fs.writeFileSync(filePath, updated, 'utf8');
}

function getTargets() {
  const targets = [
    {
      label: 'package.json',
      filePath: path.join(root, 'package.json'),
      read: readJsonVersion,
      write: writeJsonVersion,
    },
    {
      label: 'apps/desktop/src-tauri/tauri.conf.json',
      filePath: path.join(root, 'apps/desktop/src-tauri/tauri.conf.json'),
      read: readJsonVersion,
      write: writeJsonVersion,
    },
    {
      label: 'apps/desktop/src-tauri/Cargo.toml',
      filePath: path.join(root, 'apps/desktop/src-tauri/Cargo.toml'),
      read: readCargoTomlVersion,
      write: writeCargoTomlVersion,
    },
    {
      label: 'apps/desktop/src-tauri/Cargo.lock',
      filePath: path.join(root, 'apps/desktop/src-tauri/Cargo.lock'),
      read: readCargoLockDesktopVersion,
      write: writeCargoLockDesktopVersion,
    },
  ];

  const siblingPkg = path.resolve(root, '../lifesim-uncensored/package.json');
  if (!baseOnly && fs.existsSync(siblingPkg)) {
    targets.push({
      label: '../lifesim-uncensored/package.json',
      filePath: siblingPkg,
      read: readJsonVersion,
      write: writeJsonVersion,
    });
  }

  return targets;
}

function checkParity(expectedTagVersion = '') {
  const targets = getTargets();
  const rows = targets.map((t) => ({
    label: t.label,
    version: t.read(t.filePath),
  }));
  const expected = rows[0].version;
  const mismatches = rows.filter((r) => !r.version || r.version !== expected);

  if (mismatches.length > 0) {
    console.error('Version mismatch across LifeSim manifests:');
    for (const row of rows) {
      const flag = row.version === expected ? 'OK' : `MISMATCH (expected ${expected})`;
      console.error(`  ${row.label.padEnd(38)} ${row.version || '<missing>'}  [${flag}]`);
    }
    process.exit(1);
  }

  if (expectedTagVersion) {
    if (expectedTagVersion !== expected) {
      console.error(`Tag/version mismatch: tag specifies "${expectedTagVersion}" but manifests are "${expected}".`);
      process.exit(1);
    }
    console.log(`Version parity OK (${expected}) and matches tag v${expectedTagVersion}.`);
  } else {
    console.log(`Version parity OK (${expected}) across ${rows.length} manifest(s).`);
  }
}

if (checkMode || checkTagMode) {
  let tagArg = '';
  if (checkTagMode) {
    const explicit = rawArgs[checkTagIdx + 1] && !rawArgs[checkTagIdx + 1].startsWith('-') ? rawArgs[checkTagIdx + 1] : '';
    const envTag = process.env.GITHUB_REF_NAME || process.env.CI_COMMIT_TAG || '';
    const rawTag = explicit || (envTag.startsWith('v') ? envTag : '');
    if (rawTag) {
      tagArg = rawTag.replace(/^v/, '');
      if (!SEMVER_RE.test(tagArg)) {
        console.error(`Invalid tag/version format: "${rawTag}"`);
        process.exit(1);
      }
    }
  }
  checkParity(tagArg);
  process.exit(0);
}

const inputVersion = (positional[0] || '').replace(/^v/, '');
if (!inputVersion || !SEMVER_RE.test(inputVersion)) {
  console.error(
    'Usage:\n' +
      '  node scripts/bump-version.mjs <version> [--base-only]\n' +
      '  node scripts/bump-version.mjs --check [--base-only]\n' +
      '  node scripts/bump-version.mjs --check-tag [v<version>] [--base-only]',
  );
  process.exit(1);
}

const targets = getTargets();
for (const target of targets) {
  const prev = target.read(target.filePath);
  target.write(target.filePath, inputVersion);
  console.log(`Updated ${target.label}: ${prev || '<unset>'} -> ${inputVersion}`);
}

checkParity();
