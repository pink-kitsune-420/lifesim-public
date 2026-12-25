// The Act tree (T-1404): everything the player can do right now, as one tree a UI walks with a path back. Go (places
// by area, nearest first), Do (what this place offers, by group, with Not yet and its reasons) and People (each person
// here, then what you can do with them). Every listed option is in it exactly once. Typing searches it by words; mods
// add the words players use for things labels say differently (`api.words`).
//
// Setting-free: areas are the world's districts, groups are action categories, and a trip is any option in the
// 'Travel' category whose data names a destination (`data.to`).

import type { ActionOption, Game } from './game';
import { shortLabel } from './menu';
import { money } from './text';

export interface ActLeaf {
  kind: 'leaf';
  label: string;
  /** Where it is, how you'd get there, or why not yet. */
  note?: string;
  option: ActionOption;
}
export interface ActBranch {
  kind: 'branch';
  label: string;
  note?: string;
  children: ActNode[];
  /** A person's branch: who. */
  who?: string;
}
export type ActNode = ActLeaf | ActBranch;

/** A leaf with the labels of the branches above it. */
export interface Found {
  leaf: ActLeaf;
  trail: string[];
}

export const TREE = { go: 'Go', do: 'Do', people: 'People', notYet: 'Not yet', otherWays: 'Other ways to get there' } as const;

/** A trip's data (core-life's travel, or any mod's option in 'Travel' with a destination). */
interface Trip {
  to: string;
  label?: string;
  minutes?: number;
  cost?: number;
  energy?: number;
  closed?: boolean;
  opening?: string;
}
const tripOf = (o: ActionOption): Trip | null =>
  o.category === 'Travel' && o.data && typeof o.data === 'object' && !Array.isArray(o.data) && typeof (o.data as { to?: unknown }).to === 'string'
    ? (o.data as unknown as Trip)
    : null;

/** Walking is the way to go when it is this quick; otherwise the cheapest way that works, quickest first. */
const WALK_IS_FINE = 25;

/**
 * Build the tree from `game.options()` (only `listed` options; `auto` ones are never listed). `order` ranks Do's
 * groups (unknown ones after, by name).
 */
export function buildTree(game: Game, options: ActionOption[] = game.options(), order: string[] = []): ActBranch {
  const me = game.world.playerId;
  const here = game.place(game.player.location);
  const present = new Set(game.presentAt(here.id, me).map((c) => c.id));
  const listed = options.filter((o) => o.listed);
  const rank = (c: string) => {
    const i = order.indexOf(c);
    return i < 0 ? order.length : i;
  };

  // ---- Go ----
  const byPlace = new Map<string, { o: ActionOption; t: Trip }[]>();
  const trips = new Set<ActionOption>();
  for (const o of listed) {
    const t = tripOf(o);
    if (!t || !game.world.places[t.to]) continue;
    trips.add(o);
    byPlace.set(t.to, [...(byPlace.get(t.to) ?? []), { o, t }]);
  }
  const areas = new Map<string, { name: string; best: number; leaves: ActLeaf[]; others: ActLeaf[] }>();
  for (const [to, ways] of byPlace) {
    const place = game.world.places[to]!;
    const ok = ways.filter((w) => w.o.enabled);
    const walk = ok.find((w) => w.t.label?.toLowerCase() === 'walk' || w.o.variant?.startsWith('walk:'));
    // Too far to walk: the cheapest other way (your own bike, else the bus), the quickest of those; else walk.
    const ride = ok.filter((w) => w !== walk).sort((a, b) => (a.t.cost ?? 0) - (b.t.cost ?? 0) || a.o.minutes - b.o.minutes)[0];
    const main = (walk && walk.o.minutes <= WALK_IS_FINE ? walk : (ride ?? walk)) ?? ways[0]!;
    const area = game.world.districts[place.district]?.name ?? place.district ?? '';
    const a = areas.get(area) ?? { name: area, best: Infinity, leaves: [], others: [] };
    a.best = Math.min(a.best, main.o.minutes);
    const how = [
      main.t.label,
      main.t.cost ? money(main.t.cost) : '',
      main.t.energy ? `−${main.t.energy} energy` : '',
      main.t.closed ? ['closed when you get there', main.t.opening && 'opens ' + main.t.opening].filter(Boolean).join(' · ') : '',
    ]
      .filter(Boolean)
      .join(', ');
    a.leaves.push({ kind: 'leaf', label: place.name, note: main.o.enabled ? how || undefined : main.o.reason, option: main.o });
    for (const w of ways)
      if (w !== main)
        a.others.push({
          kind: 'leaf',
          label: w.o.label,
          note: !w.o.enabled
            ? w.o.reason
            : [
                w.t.energy ? `−${w.t.energy} energy` : '',
                w.t.closed ? ['Closed when you get there', w.t.opening && 'opens ' + w.t.opening].filter(Boolean).join(' · ') : '',
              ]
                .filter(Boolean)
                .join(' · ') || undefined,
          option: w.o,
        });
    areas.set(area, a);
  }
  const hereArea = game.world.districts[here.district]?.name ?? here.district ?? '';
  const goChildren: ActBranch[] = [...areas.values()]
    .sort((a, b) => (a.name === hereArea ? -1 : b.name === hereArea ? 1 : a.best - b.best || a.name.localeCompare(b.name)))
    .map((a) => {
      a.leaves.sort((x, y) => x.option.minutes - y.option.minutes || x.label.localeCompare(y.label));
      const children: ActNode[] = [...a.leaves];
      if (a.others.length) children.push({ kind: 'branch', label: `${TREE.otherWays} (${a.others.length})`, children: a.others });
      return { kind: 'branch', label: a.name, note: a.name === hereArea ? 'Where you are' : `From ${minutes(a.best)}`, children };
    });

  // ---- People ----
  const people: ActBranch[] = [...present].map((id) => {
    const name = game.displayName(me, id);
    const v = game.vars(id);
    const mine = listed.filter((o) => o.target === id);
    const known = !!game.rel(me, id).flags.knowsName;
    return {
      kind: 'branch',
      who: id,
      label: known ? name : name.charAt(0).toUpperCase() + name.slice(1),
      note: known ? undefined : "You haven't met",
      children: [...mine.filter((o) => o.enabled), ...mine.filter((o) => !o.enabled)].map((o) => ({
        kind: 'leaf' as const,
        label: shortLabel(o.label, name, v.them, v.their),
        note: o.enabled ? undefined : o.reason,
        option: o,
      })),
    };
  });

  // ---- Do: everything else (options about someone who isn't here, such as a text, go by their group) ----
  const rest = listed.filter((o) => !trips.has(o) && !(o.target && present.has(o.target)));
  const groups = new Map<string, ActLeaf[]>();
  for (const o of rest.filter((x) => x.enabled))
    groups.set(o.category, [...(groups.get(o.category) ?? []), { kind: 'leaf', label: o.label, option: o }]);
  const doChildren: ActNode[] = [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([label, children]) => ({ kind: 'branch', label, children }));
  const notYet = rest.filter((o) => !o.enabled);
  if (notYet.length)
    doChildren.push({
      kind: 'branch',
      label: `${TREE.notYet} (${notYet.length})`,
      note: 'With the reason for each',
      children: notYet.map((o) => ({ kind: 'leaf', label: o.label, note: o.reason, option: o })),
    });

  return {
    kind: 'branch',
    label: 'Act',
    children: [
      { kind: 'branch', label: TREE.go, note: 'Places, nearest first', children: goChildren },
      { kind: 'branch', label: TREE.do, note: `Here at ${here.name}`, children: doChildren },
      { kind: 'branch', label: TREE.people, note: people.length ? `${people.length} here` : 'Nobody here', children: people },
    ],
  };
}

const minutes = (m: number) => (m >= 60 ? `${Math.round(m / 6) / 10} h` : `${m} min`);

/** Every leaf under `node`, with the branch labels above it. */
export function leavesOf(node: ActBranch, trail: string[] = []): Found[] {
  const out: Found[] = [];
  for (const c of node.children) {
    if (c.kind === 'leaf') out.push({ leaf: c, trail });
    else out.push(...leavesOf(c, [...trail, c.label]));
  }
  return out;
}

/** The branch at a path of labels from the root (stops where a label no longer matches). */
export function branchAt(root: ActBranch, path: string[]): { node: ActBranch; path: string[] } {
  let node = root;
  const went: string[] = [];
  for (const label of path) {
    const next = node.children.find((c): c is ActBranch => c.kind === 'branch' && (c.label === label || stripCount(c.label) === label));
    if (!next) break;
    node = next;
    went.push(next.label);
  }
  return { node, path: went };
}
const stripCount = (label: string) => label.replace(/ \(\d+\)$/, '');

// ---- words ---------------------------------------------------------------------------------------------------------

const STOP = new Set(
  `i i'm im me my mine a an the to some something for of in on at and or with go going get got have having do doing
  want wanna would like let's lets let maybe just please bit little quick quickly now then up out off it this that
  there here about try could can will should feel think need really kind sort`.split(/\s+/),
);

/** A rough stem, so "showers", "showering" and "shower" meet. */
export const stem = (w: string) =>
  w
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/(ies|ing|ed|es|s|y|e)$/, '')
    .replace(/(.)\1$/, '$1');

/** The words of a line that mean something (no "a", "to", "want"...). */
export const wordsOf = (text: string) =>
  (text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []).filter((w) => !STOP.has(w) && w.length > 1).map((w) => w.replace(/'s$/, ''));

/** Words a player might use for `word`, from every mod's `api.words` (stemmed). */
function synonyms(game: Game, word: string): string[] {
  const def = game.content.words.get(word) ?? game.content.words.get(stem(word));
  return (def?.means ?? []).map(stem);
}

/** How well an option answers to typed words: a word in its label counts most, one meaning the same less, one in its details least. */
export function scoreOption(game: Game, o: ActionOption, typed: string[], extra: string[] = []): number {
  const destination = tripOf(o)?.to;
  const place = destination ? game.world.places[destination] : undefined;
  const set = (parts: string[]) => new Set(parts.flatMap(wordsOf).map(stem));
  const label = set([o.label, ...(place ? [place.name] : [])]);
  const more = set([o.category, o.description ?? '', ...extra, ...(place ? [place.kind, ...place.tags] : [])]);
  let score = 0;
  for (const w of typed) {
    const s = stem(w);
    const like = synonyms(game, w);
    if (label.has(s)) score += 3;
    else if (like.some((x) => label.has(x))) score += 2;
    else if (more.has(s) || like.some((x) => more.has(x))) score += 1;
  }
  return score;
}

/**
 * Search the tree by what the player typed ("get something to eat"): the leaves that share a meaningful word with
 * it, best first (ties: enabled, the usual way before other ways, then what matters now, then the quickest). Disabled leaves come with their reason.
 */
export function searchTree(game: Game, root: ActBranch, query: string): Found[] {
  const typed = wordsOf(query);
  if (!typed.length) return [];
  const scored = leavesOf(root).map((f) => ({ f, score: scoreOption(game, f.leaf.option, typed, [f.leaf.label, ...f.trail]) }));
  // Only good matches: at least half as good as the best (one word in a place's tags doesn't list every shop).
  const best = Math.max(0, ...scored.map((x) => x.score));
  return scored
    .filter((x) => x.score > 0 && x.score >= best / 2)
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(b.f.leaf.option.enabled) - Number(a.f.leaf.option.enabled) ||
        // The usual way to a place before the other ways there.
        a.f.trail.length - b.f.trail.length ||
        (b.f.leaf.option.urgency ?? 0) - (a.f.leaf.option.urgency ?? 0) ||
        a.f.leaf.option.minutes - b.f.leaf.option.minutes,
    )
    .map((x) => x.f);
}

/** Rows a player sees at each level of the tree (for the sim's measure of how much is on screen). */
export function levelSizes(root: ActBranch): number[] {
  const out = [root.children.length];
  for (const c of root.children) if (c.kind === 'branch') out.push(...levelSizes(c));
  return out;
}
