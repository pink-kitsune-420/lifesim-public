// Which tests have to do with a change. Nearly every file here leads to every other one sooner or later, so "everything
// that depends on it" would be everything. What counts is how directly a test uses the changed code, and how many of the
// names on the changed lines it mentions.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { ALWAYS, AREAS } from './areas.mjs';

const IMPORT =
  /(?:^|[\s;}])(import|export)\s+(?:type\s+)?([^'"`;]*?)\s*from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|^\s*import\s+['"]([^'"]+)['"]/gm;
const OWN = /^export\s+(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:const|let|function\*?|class|interface|type|enum)\s+([\w$]+)/gm;

const isFile = (p) => existsSync(p) && statSync(p).isFile();
/** The names in `{ a, type b, c as d }`: what each is called where it comes from, and here. Null for all of them. */
function namesIn(clause) {
  const braces = clause.match(/\{([^}]*)\}/);
  const outside = clause.replace(/\{[^}]*\}/, '');
  if (!braces || outside.includes('*')) return null;
  return braces[1]
    .split(',')
    .map((n) => n.trim().replace(/^type\s+/, ''))
    .filter(Boolean)
    .map((n) => n.split(/\s+as\s+/))
    .map(([from, to]) => ({ from, to: to ?? from }));
}

/** Who uses whom, looking through the files that only hand things on. `files` are paths from `root`. */
export function graphOf(root, files, read = (f) => readFileSync(join(root, f), 'utf8')) {
  const known = new Set(files);
  const packages = new Map();
  for (const f of files) {
    const m = f.match(/^((?:packages|mods)\/[^/]+)\/src\/index\.ts$/);
    if (!m || !isFile(join(root, m[1], 'package.json'))) continue;
    packages.set(JSON.parse(readFileSync(join(root, m[1], 'package.json'), 'utf8')).name, f);
  }
  const find = (from, to) => {
    if (!to.startsWith('.')) return packages.get(to) ?? null;
    const at = normalize(join(dirname(from), to)).replaceAll('\\', '/');
    return [at, `${at}.ts`, `${at}.mjs`, `${at}/index.ts`, at.replace(/\.js$/, '.ts')].find((p) => known.has(p)) ?? null;
  };
  const info = new Map();
  for (const f of files) {
    const text = read(f);
    const uses = [];
    for (const m of text.matchAll(IMPORT)) {
      const to = find(f, m[3] ?? m[4] ?? m[5]);
      if (to) uses.push({ to, names: m[3] ? namesIn(m[2]) : null, on: m[1] === 'export', all: m[1] === 'export' && /^\s*\*/.test(m[2] ?? '') });
    }
    info.set(f, { uses, own: new Set([...text.matchAll(OWN)].map((m) => m[1])) });
  }
  /** The file a name is really from, through any number of files that only pass it on. */
  const memo = new Map();
  const origin = (file, name, seen = new Set()) => {
    const key = `${file}|${name}`;
    if (memo.has(key)) return memo.get(key);
    if (seen.has(file)) return null;
    seen.add(file);
    const it = info.get(file);
    let found = it.own.has(name) ? file : null;
    for (const u of it.uses) {
      if (found) break;
      if (u.on && u.names) {
        const n = u.names.find((q) => q.to === name);
        if (n) found = origin(u.to, n.from, seen) ?? u.to;
      } else if (u.all) found = origin(u.to, name, seen);
    }
    memo.set(key, found);
    return found;
  };
  const usedBy = new Map();
  for (const [f, { uses }] of info)
    for (const u of uses) {
      const to = u.names && !u.on ? u.names.map((n) => origin(u.to, n.from) ?? u.to) : u.on ? [] : [u.to];
      for (const t of to) if (t !== f) (usedBy.get(t) ?? usedBy.set(t, new Set()).get(t)).add(f);
    }
  return usedBy;
}

/** How many steps each file is from the nearest changed one; no further than `most`. */
export function distances(usedBy, changed, most = 3) {
  const far = new Map(changed.map((f) => [f, 0]));
  let edge = [...changed];
  for (let d = 1; d <= most; d++) {
    const next = [];
    for (const f of edge)
      for (const by of usedBy.get(f) ?? [])
        if (!far.has(by)) {
          far.set(by, d);
          next.push(by);
        }
    edge = next;
  }
  return far;
}

const wordsOf = (text) => new Set(text.match(/[A-Za-z_$][\w$-]{3,}/g) ?? []);
/** How much a text has to do with some words: one that few texts have says more than one they all have. */
export function kinship(words, texts) {
  const sets = [...texts].map(([name, text]) => [name, wordsOf(text)]);
  const rare = new Map();
  for (const w of words) {
    const n = sets.reduce((k, [, s]) => k + (s.has(w) ? 1 : 0), 0);
    if (n) rare.set(w, Math.log((sets.length + 1) / n));
  }
  // A long text mentions a lot of everything, so its length counts against it.
  return new Map(sets.map(([name, s]) => [name, [...rare].reduce((k, [w, r]) => k + (s.has(w) ? r : 0), 0) / Math.sqrt(s.size + 50)]));
}

/** The best ones that fit in so many seconds. What was changed itself always goes along, and the very best may be slow. */
export function within(list, seconds, longest = Infinity, best = 6) {
  const picked = [];
  const left = [];
  let used = 0;
  for (const t of [...list].sort((a, b) => b.score - a.score || a.seconds - b.seconds)) {
    if (t.must || (used + t.seconds <= seconds && (t.seconds <= longest || picked.filter((p) => !p.must).length < best))) {
      picked.push(t);
      used += t.seconds;
    } else left.push(t);
  }
  return { picked, left };
}

export function pickUnits({ tests, far, changed, words, texts, seconds, longest, times, broad }) {
  const kin = kinship(words, texts);
  const top = Math.max(1, ...kin.values());
  return within(
    tests
      .filter((t) => far.has(t) || broad.includes(t))
      .map((file) => {
        const d = far.get(file) ?? 9;
        const must = changed.includes(file) || broad.includes(file);
        return { file, must, far: d, score: ([2, 1, 0.6, 0.3][d] ?? 0) + (4 * kin.get(file)) / top, seconds: times[file] ?? 3 };
      }),
    seconds,
    longest,
  );
}

export const areasOf = (changed) =>
  Object.entries(AREAS)
    .filter(([, a]) => changed.some((f) => a.code.test(f)))
    .map(([id]) => id);

/** Whether a browser test is called after one of the changed files: `wiki.ts` and `wiki.spec.ts`, `RoomPlan` and `rooms`. */
const split = (t) =>
  t
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length > 3)
    .map((w) => w.replace(/s$/, ''));
const PLAIN = new Set(['world', 'studio', 'test', 'component', 'package', 'bundled', 'live', 'index', 'svelte', 'core', 'life', 'phase']);

export function pickSpecs({ specs, changed, words, texts, seconds, times }) {
  const code = changed.filter((f) => /\.(ts|svelte|mjs|css|html)$/.test(f) && !/\/test\/|^e2e\//.test(f));
  const areas = areasOf(code);
  const share = Object.fromEntries(areas.map((a) => [a, code.filter((f) => AREAS[a].code.test(f)).length / code.length]));
  const called = new Set(code.flatMap((f) => split(f.replace(/\.[a-z.]+$/, ''))).filter((w) => !PLAIN.has(w)));
  const kin = kinship(words, texts);
  const top = Math.max(1, ...kin.values());
  const nameOf = (f) => f.replace(/^e2e\//, '').replace(/\.spec\.ts$/, '');
  return {
    areas,
    ...within(
      specs
        .map((file) => {
          const must = changed.includes(file) || ALWAYS.includes(nameOf(file));
          const near = Math.max(0, ...areas.filter((a) => AREAS[a].specs.test(nameOf(file))).map((a) => share[a]));
          const named = split(nameOf(file)).some((w) => called.has(w));
          return { file, must, here: near > 0 || named, score: kin.get(file) / top + near + (named ? 0.5 : 0), seconds: times[file] ?? 30 };
        })
        .filter((t) => t.must || t.here),
      seconds,
      Infinity,
      2,
    ),
  };
}
