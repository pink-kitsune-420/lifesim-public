// Fails if any installed dependency (direct or transitive) uses a license that isn't compatible with releasing
// this project under Apache-2.0. Fonts may be OFL-1.1 (bundled as-is with their license files).
//   npm run licenses
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const ALLOWED = new Set([
  'MIT',
  'MIT-0',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  '0BSD',
  'Apache-2.0',
  'BlueOak-1.0.0',
  'CC0-1.0',
  'CC-BY-4.0',
  'Unlicense',
  'Python-2.0',
  'OFL-1.1',
]);
/** Packages whose license field is missing or non-SPDX but which were checked by hand. Reason required. */
const BUILD_ONLY_MPL =
  'MPL-2.0, build tool used by Vite; not shipped in the game bundle, and MPL is file-level copyleft that does not affect our code';
/** Permissive licenses that only appear among the desktop app's Rust crates. */
const ALLOWED_RUST = new Set(['Unicode-3.0', 'Zlib', 'Apache-2.0 WITH LLVM-exception']);
const RUST_MPL =
  "MPL-2.0, Tauri's CSS parsing and the dirs crate's option-ext, compiled into the desktop binary unmodified; file-level copyleft that does not affect our code (sources on crates.io)";
const REVIEWED: Record<string, string> = {
  cssparser: RUST_MPL,
  'cssparser-macros': RUST_MPL,
  selectors: RUST_MPL,
  'dtoa-short': RUST_MPL,
  'option-ext': RUST_MPL,
  // Mozilla's list of trusted certificate authorities, so the phone relay can reach an HTTPS AI endpoint (T-804).
  'webpki-roots':
    'CDLA-Permissive-2.0, a permissive data license (no copyleft); its only condition, sharing the license text or a link, is met in THIRD_PARTY_NOTICES.md',
  lightningcss: BUILD_ONLY_MPL,
  'lightningcss-linux-x64-gnu': BUILD_ONLY_MPL,
  'lightningcss-linux-x64-musl': BUILD_ONLY_MPL,
  'lightningcss-linux-arm64-gnu': BUILD_ONLY_MPL,
  'lightningcss-linux-arm64-musl': BUILD_ONLY_MPL,
  'lightningcss-darwin-arm64': BUILD_ONLY_MPL,
  'lightningcss-darwin-x64': BUILD_ONLY_MPL,
  'lightningcss-win32-x64-msvc': BUILD_ONLY_MPL,
  'lightningcss-win32-arm64-msvc': BUILD_ONLY_MPL,
};

function licenseOf(pkg: Record<string, unknown>): string {
  const l = pkg.license ?? (pkg.licenses as { type?: string }[] | undefined)?.map((x) => x.type).join(' OR ');
  return typeof l === 'string' ? l : typeof l === 'object' && l && 'type' in l ? String((l as { type: string }).type) : 'UNKNOWN';
}

/** Accept "A OR B" if any side is allowed; "A AND B" only if all are. */
function ok(expr: string, extra = new Set<string>()): boolean {
  // Old crates write "MIT/Apache-2.0" for "MIT OR Apache-2.0".
  const clean = expr
    .replace(/[()]/g, '')
    .replace(/\s*\/\s*/g, ' OR ')
    .trim();
  if (clean.includes(' OR ')) return clean.split(' OR ').some((p) => ok(p, extra));
  if (clean.includes(' AND ')) return clean.split(' AND ').every((p) => ok(p, extra));
  return ALLOWED.has(clean) || extra.has(clean);
}

const seen = new Map<string, string>();
function walk(dir: string): void {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    if (entry.name.startsWith('.')) continue;
    const path = join(dir, entry.name);
    if (entry.name.startsWith('@')) {
      walk(path);
      continue;
    }
    const pj = join(path, 'package.json');
    if (existsSync(pj)) {
      const pkg = JSON.parse(readFileSync(pj, 'utf8')) as Record<string, unknown>;
      const name = String(pkg.name ?? entry.name);
      if (!name.startsWith('@lifesim/')) seen.set(`${name}@${pkg.version}`, licenseOf(pkg));
    }
    walk(join(path, 'node_modules'));
  }
}
walk(join(ROOT, 'node_modules'));

const bad = [...seen.entries()].filter(([id, lic]) => !ok(lic) && !REVIEWED[id.replace(/@[^@]+$/, '')]);
const counts = new Map<string, number>();
for (const lic of seen.values()) counts.set(lic, (counts.get(lic) ?? 0) + 1);
console.log(
  `${seen.size} packages: ${[...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([l, n]) => `${l} ${n}`)
    .join(', ')}`,
);
if (bad.length) {
  console.error(`\nNot allowed for an Apache-2.0 release (add to ALLOWED only after checking, or replace the package):`);
  for (const [id, lic] of bad) console.error(`  ${id}: ${lic}`);
  process.exit(1);
}

// The desktop app's Rust crates (apps/desktop/src-tauri/Cargo.lock), when cargo is installed.
const MANIFEST = join(ROOT, 'apps/desktop/src-tauri/Cargo.toml');
let cargo: string | undefined;
try {
  cargo = execFileSync('cargo', ['--version'], { encoding: 'utf8' });
} catch {
  console.log('Rust crates: not checked (cargo is not installed; only needed for the desktop app).');
}
if (cargo && existsSync(MANIFEST)) {
  const meta = JSON.parse(
    execFileSync('cargo', ['metadata', '--format-version', '1', '--locked', '--manifest-path', MANIFEST], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'inherit'],
    }),
  ) as { packages: { name: string; version: string; license: string | null; source: string | null }[] };
  const crates = meta.packages.filter((p) => p.source); // not our own crate
  const badCrates = crates.filter((p) => !ok(p.license ?? 'UNKNOWN', ALLOWED_RUST) && !REVIEWED[p.name]);
  console.log(`${crates.length} Rust crates for the desktop app.`);
  if (badCrates.length) {
    console.error(`\nRust crates not allowed for an Apache-2.0 release:`);
    for (const p of badCrates) console.error(`  ${p.name}@${p.version}: ${p.license}`);
    process.exit(1);
  }
}
console.log('Checked dependency license declarations passed the project allowlist. See THIRD_PARTY_NOTICES.md for redistribution notices.');
