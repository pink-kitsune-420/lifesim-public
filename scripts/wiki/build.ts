// Writes the wiki as plain pages beside the game: `npm run wiki`, or as part of `npm run build`.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  itemArtSvg,
  WIKI_KINDS,
  wikiOf,
  wikiWorlds,
  type WikiEntry,
  type WikiFact,
  type WikiText,
} from '@lifesim/bundled';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const outAt = process.argv.indexOf('--out');
const out = resolve(outAt > 0 ? process.argv[outAt + 1]! : join(root, 'apps/web/dist/wiki'));
const version = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }).version;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const anchor = (id: string) => id.slice(id.indexOf('/') + 1);
const href = (id: string) => `${id.slice(0, id.indexOf('/'))}.html#${encodeURIComponent(anchor(id))}`;
const slug = (s: string) => `g-${s.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

const games = wikiWorlds(BUNDLED_MODS, [...DEFAULT_MODS]);
const entries = wikiOf(games);
/** The same pictures the shops show, a file each so a page only fetches the ones on screen. */
const pictures = new Map<string, string>(
  games.flatMap(({ game }) =>
    game.content.items.all().map((i) => [`items/${i.id}`, itemArtSvg({ id: i.id, label: i.label, tags: i.tags })] as const),
  ),
);
const picture = (e: WikiEntry) =>
  pictures.has(e.id) ? `<img src="items/${encodeURIComponent(anchor(e.id))}.svg" alt="" width="72" height="72" loading="lazy">\n` : '';
const worlds = entries.filter((e) => e.kind === 'worlds');
const nameOf = new Map(worlds.map((w) => [anchor(w.id), w.title]));

const words = (line: readonly WikiText[]) =>
  line.map((t) => (typeof t === 'string' ? esc(t) : `<a href="${href(t.to)}">${esc(t.text)}</a>`)).join('');
/** How many lines are shown before the rest folds away. */
const SHOWN = 8;
/** A line that starts with a place is about the world that place is in, and goes when another is picked. */
const worldOf = new Map(entries.filter((e) => e.kind === 'places').map((e) => [e.id, e.worlds[0]!]));
const about = (line: readonly WikiText[]) => (typeof line[0] === 'object' ? worldOf.get(line[0].to) : undefined);
const list = (lines: readonly WikiText[][]) =>
  `<ul>${lines.map((l) => `<li${about(l) ? ` data-world="${about(l)}"` : ''}>${words(l)}</li>`).join('')}</ul>`;
function fact(f: WikiFact): string {
  const body =
    f.lines.length === 1
      ? words(f.lines[0]!)
      : f.lines.length <= SHOWN
        ? list(f.lines)
        : `<details><summary>${f.lines.length} in all</summary>${list(f.lines)}</details>`;
  return `<div${f.spoiler ? ' class="spoiler"' : ''}><dt>${esc(f.label)}</dt><dd>${body}</dd></div>`;
}
function found(e: WikiEntry): string {
  if (e.kind !== 'items' && e.kind !== 'recipes') return '';
  const names = e.worlds.map((w) => nameOf.get(w)!);
  return `<div><dt>Found in</dt><dd>${names.length === worlds.length ? 'Every world' : esc(names.join(', '))}</dd></div>`;
}
const article = (e: WikiEntry) =>
  `<article id="${esc(anchor(e.id))}" data-worlds="${e.worlds.join(' ')}"${e.spoiler ? ' class="spoiler"' : ''}>
${picture(e)}<h3><a href="${href(e.id)}">${esc(e.title)}</a></h3>
${e.about ? `<p>${esc(e.about)}</p>\n` : ''}<dl>${e.facts.map(fact).join('')}${found(e)}</dl>
</article>`;

const count = (kind: string) => entries.filter((e) => e.kind === kind).length;
const page = (title: string, active: string, body: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark light">
<title>${esc(title)}</title>
<link rel="icon" href="../icons/icon-192.png">
<link rel="stylesheet" href="wiki.css">
<script src="index.js" defer></script>
<script src="wiki.js" defer></script>
</head>
<body>
<a class="skip" href="#main">Skip to the page</a>
<header class="top">
<a class="home" href="index.html">LifeSim <span>Wiki</span></a>
<div class="search" role="search"><input id="q" type="search" placeholder="Search the wiki" aria-label="Search the wiki" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="hits"><ul id="hits" role="listbox" hidden></ul></div>
<a class="play" href="../index.html">Play</a>
</header>
<nav class="kinds" aria-label="Sections">${WIKI_KINDS.map((k) => `<a href="${k.id}.html"${k.id === active ? ' aria-current="page"' : ''}>${k.label}</a>`).join('')}</nav>
${body}
<footer>Made from the game itself, version ${esc(version)}. Packs and mods can change any of this in your own worlds.</footer>
</body>
</html>
`;
const settings = `<div class="settings"><label>World <select id="world"><option value="">All worlds</option>${worlds.map((w) => `<option value="${esc(anchor(w.id))}">${esc(w.title)}</option>`).join('')}</select></label><label class="tick"><input type="checkbox" id="spoilers"> Show spoilers</label></div>`;

mkdirSync(join(out, 'fonts'), { recursive: true });
const files: [string, string][] = [];
for (const k of WIKI_KINDS) {
  const mine = entries.filter((e) => e.kind === k.id);
  const groups = new Map<string, WikiEntry[]>();
  for (const e of mine) groups.set(e.group, [...(groups.get(e.group) ?? []), e]);
  // Places and jobs are grouped by world, in the order of the worlds; the rest by name.
  const order = [...groups].sort(([a], [b]) => (k.id === 'items' || k.id === 'recipes' ? a.localeCompare(b) : 0));
  if (k.id === 'items' || k.id === 'recipes') for (const [, list] of order) list.sort((a, b) => a.title.localeCompare(b.title));
  files.push([
    `${k.id}.html`,
    page(
      `${k.label} · LifeSim Wiki`,
      k.id,
      `<div class="columns">
<aside><details class="contents" open><summary>On this page</summary><ul>${order.map(([g, list]) => `<li><a href="#${slug(g)}">${esc(g)}</a> <small>${list.length}</small></li>`).join('')}</ul></details></aside>
<main id="main">
<h1>${k.label}</h1>
<p class="lead">${esc(k.about)}</p>
${settings}
<p class="none" role="status" hidden>Nothing here for this world.</p>
${order.map(([g, list]) => `<section id="${slug(g)}"><h2>${esc(g)}</h2>\n${list.map(article).join('\n')}</section>`).join('\n')}
</main>
</div>`,
    ),
  ]);
}
files.push([
  'index.html',
  page(
    'LifeSim Wiki',
    '',
    `<main id="main" class="front">
<h1>Look it up</h1>
<p class="lead">What there is in every world, where to find it, and what it is good for.</p>
<ul class="doors">${WIKI_KINDS.map((k) => `<li><a href="${k.id}.html"><strong>${k.label}</strong> <small>${count(k.id)}</small></a><p>${esc(k.about)}</p></li>`).join('')}</ul>
<h2>Worlds to live in</h2>
<ul class="atlas">${worlds.map((w) => `<li><a href="${href(w.id)}"><strong>${esc(w.title)}</strong></a><span>${esc(w.group)}</span></li>`).join('')}</ul>
</main>`,
  ),
]);
files.push([
  'index.js',
  `window.WIKI=${JSON.stringify(entries.map((e) => [e.title, WIKI_KINDS.find((k) => k.id === e.kind)!.one, e.group, href(e.id), e.spoiler ? 1 : 0])).replace(/</g, '\\u003c')};\n`,
]);
for (const [name, text] of files) writeFileSync(join(out, name), text);
mkdirSync(join(out, 'items'), { recursive: true });
for (const e of entries.filter((e) => pictures.has(e.id))) {
  const url = pictures.get(e.id)!;
  writeFileSync(join(out, 'items', `${anchor(e.id)}.svg`), decodeURIComponent(url.slice(url.indexOf(',') + 1)));
}
for (const f of ['wiki.css', 'wiki.js']) copyFileSync(join(here, f), join(out, f));
const need = createRequire(join(root, 'apps/web/package.json'));
const fonts = {
  'atkinson.woff2': '@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-400-normal.woff2',
  'atkinson-bold.woff2': '@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-700-normal.woff2',
  'literata.woff2': '@fontsource-variable/literata/files/literata-latin-wght-normal.woff2',
};
for (const [name, from] of Object.entries(fonts)) copyFileSync(need.resolve(from), join(out, 'fonts', name));
console.log(`wiki: ${entries.length} entries in ${worlds.length} worlds → ${out}`);
