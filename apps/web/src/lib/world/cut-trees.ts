import { cutTrees, girthOf, grownBack, heightNow, treeId, treeToken, WORTH_FELLING, treeWay, TREE_KINDS, type CutTree } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { isTree, type OpenWorld } from './open-world';
import { leaves as clump, limb } from './plants';
import { box, buildProp, cyl, DEFAULT_PROP_COLORS, hashText, mix, shade, type PropKind, type PropPart } from './prop-parts';
import { lookOf, seasonalParts } from './seasonal';
import type { LooseThing } from './street-things';
import type { Care } from './street.svelte';
import type { WorldAABB } from './world-interfaces';

/** Trees somebody has cut or planted, as things in the world: notched, falling, lying, trimmed, a stump, growing. */

const STUMP = 0.36;
const FRESH = '#e2c08f';
const OLD_CUT = '#a89878';
const BARKS: Record<string, string> = { oak: '#64482f', birch: '#e3dfd4', pine: '#5d4331', 'dead-tree': '#7d7468' };
const barkOf = (kind: string) => BARKS[kind] ?? '#6e4c34';
/** Seconds from the last cut until it lies still. */
export const FALL_S = 2.6;

/** How far over it is after that long, from 0 to a quarter turn: hardly at all, and then all at once. */
export function fallAngle(t: number): number {
  const down = FALL_S - 0.5;
  if (t <= 0) return 0;
  if (t < down) return (Math.PI / 2) * ((Math.exp((2.6 * t) / down) - 1) / (Math.exp(2.6) - 1));
  // It lands, and the branches push it up again a little.
  const k = Math.min(1, (t - down) / 0.5);
  return Math.PI / 2 - Math.sin(k * Math.PI) * 0.05 * (1 - k);
}

/** A trunk or bough shortened to what is above a height, or null when all of it is below. */
function above(p: PropPart, y: number): PropPart | null {
  if (p.s !== 'limb' && p.s !== 'cyl') return p;
  if (p.y >= y) return p;
  if (p.y + p.h <= y + 0.05) return null;
  const k = (y - p.y) / p.h;
  const [lx, lz] = p.lean ?? [0, 0];
  const taper = p.taper ?? 1;
  const w = p.w * (1 - (1 - taper) * k);
  return {
    ...p, s: 'limb', y, h: p.h * (1 - k), x: p.x + lx * k, z: p.z + lz * k, w, d: w, taper: (p.w * taper) / w, lean: [lx * (1 - k), lz * (1 - k)],
  }; // prettier-ignore
}

/** What is above the cut, tipped over its foot by `angle` toward `way`. Boughs under the trunk are crushed flat. */
export function tipped(parts: readonly PropPart[], way: number, angle: number, thick: number): PropPart[] {
  const [ux, uz] = [Math.sin(way), Math.cos(way)];
  const [s, c] = [Math.sin(angle), Math.cos(angle)];
  // It slides off the stump as it goes.
  const from = STUMP - (STUMP - thick * 0.5) * s;
  const turn = (x: number, y: number, z: number): [number, number, number] => {
    const along = x * ux + z * uz;
    const up = y - STUMP;
    const now = along * c + up * s;
    return [x + (now - along) * ux, from + up * c - along * s, z + (now - along) * uz];
  };
  return parts.flatMap((q): PropPart[] => {
    const p = above(q, STUMP);
    if (!p) return [];
    if (p.s === 'limb' || p.s === 'cyl') {
      const [lx, lz] = p.lean ?? [0, 0];
      const a = turn(p.x, p.y, p.z);
      const b = turn(p.x + lx, p.y + p.h, p.z + lz);
      // A limb goes up from its foot.
      const over = b[1] < a[1];
      const [lo, hi] = over ? [b, a] : [a, b];
      const y = Math.max(0.02, lo[1]);
      const taper = p.taper ?? 1;
      return [
        {
          ...p, s: 'limb', x: lo[0], y, z: lo[2], h: Math.max(0.012, hi[1] - y), lean: [hi[0] - lo[0], hi[2] - lo[2]],
          w: over ? p.w * taper : p.w, d: over ? p.w * taper : p.w, taper: over ? 1 / Math.max(0.05, taper) : taper,
        },
      ]; // prettier-ignore
    }
    const mid = turn(p.x, p.y + p.h / 2, p.z);
    const w = p.w + (Math.min(p.w, p.h) - p.w) * s * 0.35;
    const h = p.h + (Math.min(p.w, p.h) * 0.86 - p.h) * s;
    // The underside is pressed into the ground.
    const y = Math.max(-h * 0.22, mid[1] - h / 2);
    return [{ ...p, x: mid[0], y, z: mid[2], w, d: w, h, ...(p.cut === 'needle' && s > 0.5 ? { cut: 'small' as const } : {}) }];
  });
}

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
    if (fell !== null)
      add(`fall${Math.round(fell * 30)}`, tipped(whole, way, fallAngle(fell), thick), t.x + Math.sin(way) * 0.02, t.z + Math.cos(way) * 0.02);
    else {
      const lying = tipped(whole, way, Math.PI / 2, thick);
      // The butt, freshly cut.
      lying.push(
        limb(Math.sin(way) * -0.02, thick * 0.5, Math.cos(way) * -0.02, Math.sin(way) * 0.03, 0.01, Math.cos(way) * 0.03, thick * 0.92, FRESH, 1),
      );
      for (const [i, s] of lengths(lying, way).entries()) add(`l${i}`, s.parts, t.x + s.x, t.z + s.z, 1.1);
      const long = t.h * (t.stage === 'down' ? 0.8 : 0.66);
      for (let d = 0.5; d < long; d += 0.55) block(t.x + Math.sin(way) * d, t.z + Math.cos(way) * d, Math.max(0.3, thick), Math.max(0.3, thick));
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
  /** What the game is told about it. */
  token: string;
}
const ways = new WeakMap<OpenWorld, Map<string, number>>();
/** A bit for each eighth of a turn in which it could come down without hitting anything. */
export function clearWays(open: OpenWorld, t: { x: number; z: number; h: number }): number {
  let known = ways.get(open);
  if (!known) ways.set(open, (known = new Map()));
  const key = `${open.version}|${treeId(t.x, t.z)}|${Math.round(t.h * 2)}|${open.parked.length}`;
  const was = known.get(key);
  if (was !== undefined) return was;
  if (known.size > 200) known.clear();
  let bits = 0;
  for (let e = 0; e < 8; e++) {
    const [ux, uz] = [Math.sin(treeWay(e)), Math.cos(treeWay(e))];
    let free = true;
    for (let d = 1; d <= t.h && free; d += 0.9)
      for (const side of [-0.8, 0, 0.8]) if (free && open.wouldHit(t.x + ux * d + uz * side, t.z + uz * d - ux * side)) free = false;
    if (free) bits |= 1 << e;
  }
  known.set(key, bits);
  return bits;
}

/** The nearest tree or trunk within `reach` of someone, if it is one that something can be done about. */
export function treeNear(game: Game, open: OpenWorld, me: { x: number; z: number }, reach: number, tooled: boolean): TreeNear | null {
  let best: (Omit<TreeNear, 'token'> & { h: number; far: number }) | null = null;
  const offer = (t: Omit<TreeNear, 'token'> & { h: number }, far: number) => {
    if (far <= reach && (!best || far < best.far)) best = { ...t, far };
  };
  for (const t of Object.values(cutTrees(game.world))) {
    const [dx, dz] = [me.x - t.x, me.z - t.z];
    if (Math.abs(dx) > 14 + reach || Math.abs(dz) > 14 + reach || !TREE_KINDS[t.kind]) continue;
    const grown = grownBack(game.world, t);
    const lies = t.stage === 'down' || t.stage === 'limbed';
    if (!lies && t.stage !== 'notched' && !(tooled && (grown ?? 0) >= WORTH_FELLING) && !(t.stage === 'stump' && grown === null)) continue;
    const [ux, uz] = [Math.sin(t.way ?? 0), Math.cos(t.way ?? 0)];
    const along = lies ? Math.max(0, Math.min(t.h * 0.66, dx * ux + dz * uz)) : 0;
    offer(
      { id: t.id, kind: t.kind, x: t.x, z: t.z, h: grown === null ? t.h : heightNow(t, grown), cut: t },
      Math.hypot(dx - ux * along, dz - uz * along) - 0.2,
    );
  }
  if (tooled)
    for (const c of open.near(me.x, me.z, 4))
      for (const o of c.objects)
        if (isTree(o) && TREE_KINDS[o.kind])
          offer({ id: treeId(o.x, o.z), kind: o.kind, x: o.x, z: o.z, h: heightOf(o.parts) }, Math.hypot(me.x - o.x, me.z - o.z) - 0.2);
  if (!best) return null;
  const { h, far: _, ...t } = best as Omit<TreeNear, 'token'> & { h: number; far: number };
  const standing = open.chunkAt(t.x, t.z).town ? 'town' : 'wild';
  return { ...t, token: treeToken({ kind: t.kind, x: t.x, z: t.z, h, clear: clearWays(open, { ...t, h }), standing }) };
}

const SAYS: Record<string, string> = {
  notched: 'Notched, and ready to come down',
  down: 'Down, with its branches on',
  limbed: 'Trimmed to a bare trunk',
  stump: 'A stump',
  young: 'Growing',
};
export const treeSays = (t: TreeNear, clear: boolean): string => (t.cut ? SAYS[t.cut.stage]! : clear ? 'Standing' : 'Hemmed in on every side');
export const TREE_VERB: Record<string, string> = { notched: 'Fell it', down: 'Trim it', limbed: 'Saw it up', stump: 'Plant here' };

/** What can be done with a tree, with logs, or with open ground and a sapling. */
export function treeCare(game: Game, id: string, t: { kind: string; says: string } | null): Care {
  const [, x, z] = id.split(':');
  const which = id.startsWith('tree:')
    ? /^timber\.(notch|fell|limb|buck|plant)$/
    : id.startsWith('soil')
      ? /^timber\.plant$/
      : /^timber\.(split|planks)$/;
  const choices = game
    .options(game.player.id)
    .filter((o) => which.test(o.actionId) && (!/notch|fell|limb|buck/.test(o.actionId) || o.variant?.startsWith(`${x}:${z}`)))
    .map((o) => ({ key: o.key, label: o.label, reason: o.enabled ? null : (o.reason ?? 'Not now.') }));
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
