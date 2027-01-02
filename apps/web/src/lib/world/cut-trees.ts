import { cutTrees, girthOf, grownBack, heightNow, treeId, treeToken, WORTH_FELLING, treeWay, TREE_KINDS, type CutTree } from '@lifesim/bundled';
import { CUT_AT, galeToken, isWholeTree, type TreeHit } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { boughsOf, without } from './boughs';
import { isTree, type OpenWorld } from './open-world';
import { leaves as clump, limb } from './plants';
import { box, buildProp, cyl, DEFAULT_PROP_COLORS, hashText, mix, shade, type PropKind, type PropPart } from './prop-parts';
import { lookOf, seasonalParts } from './seasonal';
import type { LooseThing } from './street-things';
import type { Care } from './street.svelte';
import { fallAngle, STUMP, tipped } from './tipping';
import type { WorldAABB } from './world-interfaces';

export { fallAngle, FALL_S, justFell, tipped } from './tipping';

/** Trees somebody has cut or planted, as things in the world: notched, falling, lying, trimmed, a stump, growing. */

const FRESH = '#e2c08f';
const OLD_CUT = '#a89878';
const BARKS: Record<string, string> = {
  oak: '#64482f',
  birch: '#e3dfd4',
  pine: '#5d4331',
  'dead-tree': '#7d7468',
  palm: '#85684b',
  cypress: '#5f4733',
  willow: '#6a533b',
  'dome-flora': '#4f6478',
};
const barkOf = (kind: string) => BARKS[kind] ?? '#6e4c34';
const scaled = (parts: readonly PropPart[], k: number): PropPart[] =>
  parts.map((p) => ({
    ...p, x: p.x * k, y: p.y * k, z: p.z * k, w: p.w * k, h: p.h * k, d: p.d * k, ...(p.lean ? { lean: [p.lean[0] * k, p.lean[1] * k] as [number, number] } : {}),
  })); // prettier-ignore
const heightOf = (parts: readonly PropPart[]) => parts.reduce((m, p) => Math.max(m, p.y + p.h), 0);
/** Where the leaves are, seen from above. */
function crownOf(parts: readonly PropPart[]): { x: number; z: number; wide: number } | null {
  const green = parts.filter((p) => p.s === 'leaves');
  if (!green.length) return null;
  const mean = (of: (p: PropPart) => number) => green.reduce((m, p) => m + of(p), 0) / green.length;
  const [x, z] = [mean((p) => p.x), mean((p) => p.z)];
  return { x, z, wide: green.reduce((m, p) => Math.max(m, Math.hypot(p.x - x, p.z - z) + p.w / 2), 0.2) };
}
const thickOf = (t: CutTree) => girthOf(t) / 100;

function stump(t: CutTree, age: number): PropPart[] {
  const w = thickOf(t);
  const top = mix(FRESH, OLD_CUT, Math.min(1, age / 8));
  const bark = barkOf(t.kind);
  return [
    limb(0, 0, 0, 0, STUMP, 0, w * 1.35, shade(bark, -0.06), 0.8),
    cyl(0, STUMP - 0.005, 0, w * 1.02, 0.02, top),
    cyl(0, STUMP + 0.014, 0, w * 0.6, 0.006, shade(top, -0.14)),
    cyl(0, STUMP + 0.018, 0, w * 0.46, 0.006, top),
  ];
}
/** The trunk by itself, with the stubs of its boughs. */
function pole(t: CutTree): PropPart[] {
  const w = thickOf(t);
  const long = t.h * 0.66;
  const bark = barkOf(t.kind);
  const out = [limb(0, STUMP, 0, 0, long, 0, w, bark, 0.5)];
  for (let i = 0; i < 5; i++) {
    const at = 0.4 + i * 0.12;
    const a = i * 2.3 + (hashText(t.id) % 7);
    const r = (w / 2) * (1 - at * 0.5);
    out.push(limb(Math.cos(a) * r * 0.7, STUMP + long * at, Math.sin(a) * r * 0.7, Math.cos(a) * 0.09, 0.05, Math.sin(a) * 0.09, 0.07, FRESH, 0.9));
  }
  return out;
}

/** The whole tree as it stood, in the colours of the season. */
function standing(open: OpenWorld, t: CutTree, look: ReturnType<typeof lookOf>): PropPart[] {
  return without(asGrown(open, t, look), t.lost ?? 0);
}
function asGrown(open: OpenWorld, t: CutTree, look: ReturnType<typeof lookOf>): PropPart[] {
  const was = open.untouched(t.id);
  if (was && was.kind === t.kind) return was.parts;
  const seed = hashText(t.id);
  const parts = buildProp(t.kind as PropKind, 0.7, 0.7, DEFAULT_PROP_COLORS, seed % 100000);
  return look ? seasonalParts(t.kind, t.id, parts, look) : parts;
}

const SEGMENT = 1.5;
/** A long thing lying down, in lengths, so that each is in front of or behind whoever stands at it. */
function lengths(parts: readonly PropPart[], way: number): { x: number; z: number; parts: PropPart[] }[] {
  const [ux, uz] = [Math.sin(way), Math.cos(way)];
  const bins = new Map<number, PropPart[]>();
  const put = (x: number, z: number, p: PropPart) => {
    const k = Math.max(0, Math.floor((x * ux + z * uz) / SEGMENT));
    bins.set(k, [...(bins.get(k) ?? []), p]);
  };
  for (const p of parts) {
    const [lx, lz] = p.lean ?? [0, 0];
    const n = p.s === 'limb' && p.w > 0.12 ? Math.max(1, Math.ceil(Math.hypot(lx, lz) / SEGMENT)) : 1;
    const taper = p.taper ?? 1;
    for (let i = 0; i < n; i++) {
      const [a, b] = [i / n, (i + 1) / n];
      const w = p.w * (1 + (taper - 1) * a);
      const q: PropPart = n === 1 ? p : { ...p, x: p.x + lx * a, z: p.z + lz * a, y: p.y + p.h * a, h: Math.max(0.012, p.h / n), lean: [lx / n, lz / n], w, d: w, taper: (p.w * (1 + (taper - 1) * b)) / w }; // prettier-ignore
      put(q.x + (q.lean?.[0] ?? 0) / 2, q.z + (q.lean?.[1] ?? 0) / 2, q);
    }
  }
  return [...bins].map(([k, list]) => {
    const [x, z] = [ux * (k + 0.5) * SEGMENT, uz * (k + 0.5) * SEGMENT];
    return { x, z, parts: list.map((p) => ({ ...p, x: p.x - x, z: p.z - z })) };
  });
}

export interface CutTrees {
  things: LooseThing[];
  solid: WorldAABB[];
}
/** Everything there is of one tree right now. `fell` is for how many seconds it has been falling. */
export function cutTreeParts(game: Game, open: OpenWorld, t: CutTree, fell: number | null = null): CutTrees {
  const things: LooseThing[] = [];
  const solid: WorldAABB[] = [];
  const look = lookOf(game.world);
  const ground = (x: number, z: number) => open.groundAt(x, z);
  const grown = grownBack(game.world, t);
  const days = Math.floor((game.world.time - t.at) / 1440);
  const base = `${t.id}|${t.kind}|${t.stage}|${look?.season}${look?.snow ? '*' : ''}`;
  const add = (tag: string, parts: PropPart[], x = t.x, z = t.z, w = 0.8) => {
    const over = crownOf(parts);
    things.push({
      key: `tree:${base}|${tag}`, kind: 'tree', id: `tree:${t.id}`, label: TREE_KINDS[t.kind]?.label ?? 'Tree', x, y: ground(x, z), z, yawRad: 0, w, d: w, h: heightOf(parts), parts,
      ...(over ? { crown: { ...over, x: x + over.x, z: z + over.z } } : {}),
    }); // prettier-ignore
  };
  const block = (x: number, z: number, w: number, heightM: number) => solid.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - w / 2, maxZ: z + w / 2, heightM, baseM: ground(x, z) }); // prettier-ignore
  const way = t.way ?? 0;
  const thick = thickOf(t);

  if (t.stage === 'pruned') {
    const parts = standing(open, t, look);
    add(`up${t.lost}`, parts);
    block(t.x, t.z, 0.4, heightOf(parts));
    return { things, solid };
  }
  if (t.stage === 'notched') {
    const parts = standing(open, t, look);
    const [ux, uz] = [Math.sin(way), Math.cos(way)];
    // A mouth on the side it will fall to, and the chips under it.
    const r = thick / 2;
    parts.length &&
      add('up', [
        ...parts,
        // Its floor is level and its roof slants back, so it is deepest in the middle.
        ...[0, 1, 2, 3].map((i) => {
          const wide = r * (1.3 - i * 0.12);
          const out = r * (1.03 + i * 0.012) - wide / 2;
          return box(ux * out, STUMP + i * 0.045, uz * out, wide, 0.047, wide, shade(FRESH, [0, -0.36, -0.24, -0.1][i]!));
        }),
        ...[0, 1, 2, 3, 4].map((i) => box(ux * (r + 0.2 + (i % 3) * 0.12) + Math.sin(i * 5) * 0.16, 0, uz * (r + 0.2 + (i % 3) * 0.12) + Math.cos(i * 7) * 0.16, 0.07, 0.02, 0.05, FRESH)),
      ]); // prettier-ignore
    block(t.x, t.z, 0.4, heightOf(parts));
    return { things, solid };
  }
  if (t.stage !== 'young') {
    // The stump goes once what grows from it is a tree again.
    if (grown === null || grown < 0.55) {
      add(`stump${Math.min(9, days)}`, stump(t, days), t.x, t.z, Math.max(0.4, thick * 1.2));
      block(t.x, t.z, thick, STUMP);
    }
  }
  if (t.stage === 'down' || t.stage === 'limbed') {
    const whole = t.stage === 'down' ? standing(open, t, look) : pole(t);
    const rest = t.rest ?? Math.PI / 2;
    if (fell !== null)
      add(
        `fall${Math.round(fell * 30)}`,
        tipped(whole, way, (fallAngle(fell) * rest) / (Math.PI / 2), thick),
        t.x + Math.sin(way) * 0.02,
        t.z + Math.cos(way) * 0.02,
      );
    else {
      const lying = tipped(whole, way, rest, thick);
      // The butt, freshly cut.
      lying.push(
        limb(Math.sin(way) * -0.02, thick * 0.5, Math.cos(way) * -0.02, Math.sin(way) * 0.03, 0.01, Math.cos(way) * 0.03, thick * 0.92, FRESH, 1),
      );
      for (const [i, s] of lengths(lying, way).entries()) add(`l${i}`, s.parts, t.x + s.x, t.z + s.z, 1.1);
      const long = t.h * (t.stage === 'down' ? 0.8 : 0.66) * Math.sin(rest);
      // Held up by something, there is room to walk under the far end.
      for (let d = 0.5; d < long && (d * Math.cos(rest)) / Math.sin(rest) < 1.5; d += 0.55)
        block(t.x + Math.sin(way) * d, t.z + Math.cos(way) * d, Math.max(0.3, thick), Math.max(0.3, thick));
    }
  }
  if (grown !== null) {
    const parts = standing(open, t, look);
    const tall = heightOf(parts) || 1;
    const k = heightNow(t, Math.round(grown * 40) / 40) / tall;
    // From one side of the stump, until the stump has rotted away.
    const off = t.stage === 'stump' && grown < 0.55 ? thick * 0.7 : 0;
    add(`grow${Math.round(grown * 40)}`, scaled(parts, Math.min(1, k)), t.x + off, t.z + off * 0.3, 0.5);
    if (grown > 0.3) block(t.x + off, t.z + off * 0.3, 0.15 + grown * 0.25, tall * k);
  }
  return { things, solid };
}

/** Seconds a cut bough takes to come down and be still. */
export const BOUGH_S = 1.5;
/** The boughs in `lost` on their way down, that long after they were cut. */
export function boughsFalling(game: Game, open: OpenWorld, t: CutTree, lost: number, seconds: number): LooseThing[] {
  return boughsOf(grownParts(game, open, { id: t.id, kind: t.kind, cut: t })).flatMap((b) => {
    if (!(lost & (1 << b.n))) return [];
    // It drops as it hung, and what is under it gives a little where it lands.
    const fell = 4.9 * seconds * seconds;
    const parts = [...b.parts].map((p) => {
      const y = Math.max(0.03, p.y - fell);
      return p.s === 'leaves' ? { ...p, y, h: Math.max(p.h * 0.45, p.h - Math.max(0, fell - p.y) * 0.4) } : { ...p, y };
    });
    const y = open.groundAt(t.x, t.z);
    return [{ key: `bough:${t.id}|${b.n}|${Math.round(seconds * 30)}`, kind: 'tree' as const, id: `bough:${t.id}`, label: 'Bough', x: t.x, y, z: t.z, yawRad: 0, w: 0.8, d: 0.8, h: heightOf(parts), parts }]; // prettier-ignore
  });
}

/** All of them near a point. Those in `falling` are left to whoever moves them. */
export function cutTreesAround(game: Game, open: OpenWorld, x: number, z: number, falling: ReadonlySet<string>): CutTrees {
  const out: CutTrees = { things: [], solid: [] };
  for (const t of Object.values(cutTrees(game.world))) {
    if (Math.hypot(t.x - x, t.z - z) > 110 || falling.has(t.id)) continue;
    const one = cutTreeParts(game, open, t);
    out.things.push(...one.things);
    out.solid.push(...one.solid);
  }
  return out;
}

export interface TreeNear {
  id: string;
  kind: string;
  x: number;
  z: number;
  cut?: CutTree;
  h: number;
  /** What the game is told about it. */
  token: string;
}
export interface Ways {
  /** A bit for each eighth of a turn in which it could come down without hitting anything. */
  clear: number;
  /** And what is there in the others. A way that is in neither is not to be had. */
  hits: TreeHit[];
}
const ways = new WeakMap<OpenWorld, Map<string, Ways>>();
export function waysDown(open: OpenWorld, t: { x: number; z: number; h: number }): Ways {
  let known = ways.get(open);
  if (!known) ways.set(open, (known = new Map()));
  const key = `${open.version}|${treeId(t.x, t.z)}|${Math.round(t.h * 2)}|${open.parked.length}`;
  const was = known.get(key);
  if (was !== undefined) return was;
  if (known.size > 200) known.clear();
  const out: Ways = { clear: 0, hits: [] };
  for (let e = 0; e < 8; e++) {
    const [ux, uz] = [Math.sin(treeWay(e)), Math.cos(treeWay(e))];
    const found = new Map<string, TreeHit & { lean: number }>();
    let stop = false;
    // Its crown catches any wire that hangs within reach of the way it falls.
    const wire = t.h >= 3.5 ? open.wireAcross(t, { x: t.x + ux * t.h * 0.8, z: t.z + uz * t.h * 0.8 }) : null;
    if (wire) found.set('line', { ...wire, what: 'line', eighth: e, up: 6, lean: Infinity });
    for (let d = 1; d <= t.h && !stop; d += 0.6)
      for (const side of [0, -0.8, 0.8]) {
        const on = open.landingOn(t.x + ux * d + uz * side, t.z + uz * d - ux * side);
        if (on === 'stop') stop = true;
        if (!on || on === 'stop') continue;
        // Of a house, the place that holds it up soonest; a road is one road.
        const id = on.what === 'road' ? `road${on.ref ?? ''}` : `${on.what}|${on.x}|${on.z}`;
        const lean = on.what === 'road' ? Infinity : Math.atan2(d, Math.max(0.05, on.up - CUT_AT));
        if (lean < (found.get(id)?.lean ?? Infinity) || !found.has(id)) found.set(id, { ...on, eighth: e, far: d, lean });
      }
    if (stop) continue;
    if (!found.size) out.clear |= 1 << e;
    // The nearest few; a fence is a row of short ones.
    const near = [...found.values()].sort((a, b) => a.far - b.far);
    out.hits.push(...near.filter((h, i) => near.findIndex((q) => q.what === h.what && q.ref === h.ref) > i - 2).slice(0, 5).map(({ lean: _, ...h }) => h)); // prettier-ignore
  }
  known.set(key, out);
  return out;
}

/** All the parts of a standing tree, the boughs somebody has cut off it included. */
export function grownParts(game: Game, open: OpenWorld, t: { id: string; kind: string; cut?: CutTree }): PropPart[] {
  if (t.cut) return asGrown(open, t.cut, lookOf(game.world));
  return open.untouched(t.id)?.parts ?? [];
}

/** The nearest tree or trunk within `reach` of someone, if it is one that something can be done about. */
export function treeNear(game: Game, open: OpenWorld, me: { x: number; z: number }, reach: number, tooled: boolean): TreeNear | null {
  let best: (Omit<TreeNear, 'token'> & { far: number }) | null = null;
  const offer = (t: Omit<TreeNear, 'token'>, far: number) => {
    if (far <= reach && (!best || far < best.far)) best = { ...t, far };
  };
  for (const t of Object.values(cutTrees(game.world))) {
    const [dx, dz] = [me.x - t.x, me.z - t.z];
    if (Math.abs(dx) > 14 + reach || Math.abs(dz) > 14 + reach || !TREE_KINDS[t.kind]) continue;
    const grown = grownBack(game.world, t);
    const lies = t.stage === 'down' || t.stage === 'limbed';
    const whole = isWholeTree(game.world, { cut: t });
    if (!lies && t.stage !== 'notched' && !whole && !(tooled && (grown ?? 0) >= WORTH_FELLING) && !(t.stage === 'stump' && grown === null)) continue;
    const [ux, uz] = [Math.sin(t.way ?? 0), Math.cos(t.way ?? 0)];
    const along = lies ? Math.max(0, Math.min(t.h * 0.66 * Math.sin(t.rest ?? Math.PI / 2), dx * ux + dz * uz)) : 0;
    offer(
      { id: t.id, kind: t.kind, x: t.x, z: t.z, h: grown === null ? t.h : heightNow(t, grown), cut: t },
      Math.hypot(dx - ux * along, dz - uz * along) - 0.2,
    );
  }
  for (const c of open.near(me.x, me.z, 4))
    for (const o of c.objects)
      if (isTree(o) && TREE_KINDS[o.kind])
        offer({ id: treeId(o.x, o.z), kind: o.kind, x: o.x, z: o.z, h: heightOf(o.parts) }, Math.hypot(me.x - o.x, me.z - o.z) - 0.2);
  if (!best) return null;
  const { h, far: _, ...t } = best as Omit<TreeNear, 'token'> & { far: number };
  const standing = open.chunkAt(t.x, t.z).town ? 'town' : 'wild';
  const up = !t.cut || isWholeTree(game.world, t);
  const boughs = up ? boughsOf(grownParts(game, open, t)).map(({ n, y, eighth, thick }) => ({ n, y, eighth, thick })) : [];
  return { ...t, h, token: treeToken({ kind: t.kind, x: t.x, z: t.z, h, ...waysDown(open, { ...t, h }), standing, boughs }) };
}

/** In a gale: the few trees round about that it might get hold of. Always the same ones for the same spot. */
export function galeTrees(game: Game, open: OpenWorld, me: { x: number; z: number }): string[] {
  const cut = cutTrees(game.world);
  // Counted from the middle of a stretch of land, so that a step to one side does not change them.
  const [mx, mz] = [Math.round(me.x / 20) * 20, Math.round(me.z / 20) * 20];
  return open
    .near(mx, mz, 40)
    .flatMap((c) =>
      c.objects.filter((o) => isTree(o) && TREE_KINDS[o.kind] && Math.hypot(o.x - mx, o.z - mz) < 40).map((o) => ({ o, town: !!c.town })),
    )
    .filter(({ o }) => !cut[treeId(o.x, o.z)] && heightOf(o.parts) > 2)
    .sort((a, b) => hashText(treeId(a.o.x, a.o.z)) - hashText(treeId(b.o.x, b.o.z)))
    .slice(0, 4)
    .map(({ o, town }) => {
      const at = { kind: o.kind, x: o.x, z: o.z, h: heightOf(o.parts) };
      const boughs = boughsOf(o.parts).map(({ n, y, eighth, thick }) => ({ n, y, eighth, thick }));
      return galeToken({ ...at, ...waysDown(open, at), standing: town ? 'town' : 'wild', boughs });
    });
}

const SAYS: Record<string, string> = {
  pruned: 'Standing, short of a bough or two',
  notched: 'Notched, and ready to come down',
  down: 'Down, with its branches on',
  limbed: 'Trimmed to a bare trunk',
  stump: 'A stump',
  young: 'Growing',
};
export const treeSays = (t: TreeNear, clear: boolean): string => (t.cut ? SAYS[t.cut.stage]! : clear ? 'Standing' : 'Hemmed in on every side');
export const TREE_VERB: Record<string, string> = { notched: 'Fell it', down: 'Trim it', limbed: 'Saw it up', stump: 'Plant here' };

/** What the view does by itself, up in a tree. */
export const CLIMB = { up: 'timber.up', down: 'timber.down' } as const;
/** What can be done with a tree, with logs, or with open ground and a sapling. */
export function treeCare(game: Game, id: string, t: { kind: string; says: string } | null, up: { up: number; top: number } | null = null): Care {
  const [, x, z] = id.split(':');
  const which = id.startsWith('tree:')
    ? /^timber\.(climb|notch|fell|prune|limb|buck|plant)$/
    : id.startsWith('soil')
      ? /^timber\.plant$/
      : /^timber\.(split|planks)$/;
  const choices = game
    .options(game.player.id)
    .filter((o) => which.test(o.actionId) && (!/climb|notch|fell|prune|limb|buck/.test(o.actionId) || o.variant?.startsWith(`${x}:${z}`)))
    .sort((a, b) => Number(b.actionId === 'timber.climb') - Number(a.actionId === 'timber.climb'))
    .map((o) => ({ key: o.key, label: o.label, reason: o.enabled ? null : (o.reason ?? 'Not now.') }));
  if (up) {
    if (up.up < up.top - 0.3) choices.unshift({ key: CLIMB.up, label: 'Climb higher', reason: null });
    choices.push({ key: CLIMB.down, label: 'Climb down', reason: null });
  }
  const name = t ? (TREE_KINDS[t.kind]?.label ?? 'Tree') : id.startsWith('soil') ? 'Open ground' : 'Logs';
  return {
    id,
    name,
    feeling: t?.says ?? '',
    needs: [],
    choices,
    none: t ? 'There is nothing to be done with it from here.' : 'You have nothing to do that with.',
  };
}
