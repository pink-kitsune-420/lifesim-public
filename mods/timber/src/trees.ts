// Trees that somebody has taken a tool to. Views grow the woods and say which trees stand within reach; from the first
// cut on, a tree is written down here, so that it is the same stump for everybody and after every load.
import { MINUTES_PER_DAY, type Game, type Id, type World } from '@lifesim/engine';
import { worldPositionOf } from '@lifesim/mod-core-life';

/** What has been done to it so far. `pruned`: still up, short of a bough or two. `young`: planted by hand, and growing. */
export type TreeStage = 'pruned' | 'notched' | 'down' | 'limbed' | 'stump' | 'young';

export interface CutTree {
  /** Where its foot is, in tenths of a metre: `2301:-604`. */
  id: string;
  kind: string;
  x: number;
  z: number;
  /** How tall it was when it was cut, in metres, and how tall its kind gets there. */
  h: number;
  full: number;
  stage: TreeStage;
  /** Which way it comes down, or lies: an angle like a walker's, 0 toward +z and a quarter turn toward +x. */
  way?: number;
  /** When it got to this stage. */
  at: number;
  by?: Id;
  /** Put there by somebody, where no tree stood before. */
  planted?: true;
  /** A bit for every bough that has been cut off it. */
  lost?: number;
  /** It lies across a road, or on something of somebody else's: people will come and clear it away. */
  blocks?: true;
  /** How far over it got before something held it up: an angle, a quarter turn if left out. */
  rest?: number;
}

export const cutTrees = (world: World): Record<string, CutTree> => (world.flags.timber as unknown as Record<string, CutTree> | undefined) ?? {};
export const treeId = (x: number, z: number): string => `${Math.round(x * 10)}:${Math.round(z * 10)}`;

/** Whose land it stands on: the town's own trees are not to be cut. */
export type Standing = 'town' | 'wild';
/** A tree as a view sees it. `clear` has a bit for each eighth of a turn it could fall without hitting anything. */
export interface Bough {
  /** Which one it is, counted the same way in every view. */
  n: number;
  /** How high up it leaves the trunk, in metres, and toward which eighth of a turn. */
  y: number;
  eighth: number;
  /** Centimetres through, where it does. */
  thick: number;
}
/** Something a tree would come down on. */
export interface Hit {
  /** Falling which way. */
  eighth: number;
  /**
   * `mine` is a vehicle of whoever looks at the tree, and `ref` says which; for a `thing` it is what kind of thing, and
   * for a `road` it says 'path' or 'pavement' when it is only that. A `line` is a wire overhead, and `ref` which one.
   */
  what: 'road' | 'roof' | 'car' | 'mine' | 'thing' | 'line';
  x: number;
  z: number;
  /** Metres from the tree to where it lands on it, and how high that is. */
  far: number;
  up: number;
  ref?: string;
  place?: Id;
}
export interface TreeSeen {
  kind: string;
  x: number;
  z: number;
  h: number;
  clear: number;
  standing: Standing;
  /** What stands in the other ways. One that is neither clear nor listed here is not to be had at all. */
  hits?: readonly Hit[];
  boughs?: readonly Bough[];
}
const listed = (list: readonly (readonly (string | number)[])[] | undefined) =>
  (list ?? []).map((v) => v.map((q) => encodeURIComponent(q)).join('~')).join('+');
/** Views say which trees someone stands beside by ids of this kind among the things in reach. */
export const treeToken = (t: TreeSeen): string =>
  [
    'tree',
    t.kind,
    Math.round(t.x * 10),
    Math.round(t.z * 10),
    Math.round(t.h * 10),
    t.clear,
    t.standing,
    listed(
      t.hits?.map((h) => [
        h.eighth,
        h.what,
        Math.round(h.x * 10),
        Math.round(h.z * 10),
        Math.round(h.far * 10),
        Math.round(h.up * 10),
        h.ref ?? '',
        h.place ?? '',
      ]),
    ),
    listed(t.boughs?.map((b) => [b.n, Math.round(b.y * 10), b.eighth, Math.round(b.thick)])),
  ].join(':');
const unlisted = (text: string | undefined): string[][] => (text ? text.split('+').map((v) => v.split('~').map(decodeURIComponent)) : []);
/** In a gale, the trees round about that it could bring down are told in the same way: the wind needs to know them too. */
export const galeToken = (t: TreeSeen): string => `gale-${treeToken(t)}`;
/** And that there is open ground in front of them to plant one in. */
export const soilToken = (x: number, z: number): string => ['soil', Math.round(x * 10), Math.round(z * 10)].join(':');

const reach = (game: Game, who: Id): Id[] => {
  const pos = worldPositionOf(game.world, who);
  return (pos?.room === null && pos.beside) || [];
};
/** The trees within reach, the ones nobody has touched included. */
export type TreeHere = TreeSeen & { id: string; cut?: CutTree; hits: Hit[]; boughs: Bough[] };
export const treesHere = (game: Game, who: Id): TreeHere[] => told(game, who, 'tree');
export const treesInGale = (game: Game, who: Id): TreeHere[] => told(game, who, 'gale-tree');
function told(game: Game, who: Id, as: string): TreeHere[] {
  const cut = cutTrees(game.world);
  return reach(game, who).flatMap((b) => {
    const [what, kind, x, z, h, clear, standing, hit, bough] = b.split(':');
    if (what !== as || !KINDS[kind!]) return [];
    const id = `${x}:${z}`;
    const seen = { id, kind: kind!, x: Number(x) / 10, z: Number(z) / 10, h: Number(h) / 10, clear: Number(clear), standing: standing as Standing };
    if (Object.values(seen).some((v) => Number.isNaN(v))) return [];
    const hits = unlisted(hit).map(([e, w, hx, hz, far, up, ref, place]): Hit => ({
      eighth: Number(e), what: w as Hit['what'], x: Number(hx) / 10, z: Number(hz) / 10, far: Number(far) / 10, up: Number(up) / 10, ...(ref ? { ref } : {}), ...(place ? { place } : {}),
    })); // prettier-ignore
    const lost = cut[id]?.lost ?? 0;
    const boughs = unlisted(bough)
      .map(([n, y, e, thick]): Bough => ({ n: Number(n), y: Number(y) / 10, eighth: Number(e), thick: Number(thick) }))
      .filter((b) => !(lost & (1 << b.n)));
    return [{ ...seen, hits, boughs, ...(cut[id] ? { cut: cut[id] } : {}) }];
  });
}
export function soilHere(game: Game, who: Id): { x: number; z: number } | null {
  const [, x, z] =
    reach(game, who)
      .find((b) => b.startsWith('soil:'))
      ?.split(':')
      .map(Number) ?? [];
  return Number.isFinite(x) && Number.isFinite(z) ? { x: x! / 10, z: z! / 10 } : null;
}

export interface TreeKind {
  label: string;
  /** Centimetres through the trunk for every metre of height. */
  girth: number;
  /** How hard the wood is: 1 is an ordinary hardwood. */
  hard: number;
  /** Shoots come up from the stump by themselves; otherwise a seedling has to find the place first. */
  shoots: boolean;
  /** Metres it reaches, for one planted by hand. */
  tall: number;
}
export const KINDS: Readonly<Record<string, TreeKind>> = {
  oak: { label: 'Oak', girth: 9.5, hard: 1.35, shoots: true, tall: 6.2 },
  tree: { label: 'Lime', girth: 6, hard: 0.85, shoots: true, tall: 5.6 },
  birch: { label: 'Birch', girth: 4.2, hard: 0.95, shoots: true, tall: 5.2 },
  pine: { label: 'Pine', girth: 5.2, hard: 0.7, shoots: false, tall: 6.8 },
  'dead-tree': { label: 'Dead tree', girth: 7, hard: 0.8, shoots: false, tall: 4 },
};
/** Through the trunk at the foot, in centimetres. */
export const girthOf = (t: { kind: string; h: number }): number => Math.round((KINDS[t.kind]?.girth ?? 5) * t.h);
/** Two-metre lengths in the trunk. A thick one is split where it lies, or nobody could shift it. */
export const logsIn = (t: { kind: string; h: number }): number => Math.max(1, Math.round((t.h * girthOf(t)) / 78));
const bitsIn = (n: number): number => n.toString(2).split('1').length - 1;
export const sticksIn = (t: { kind: string; h: number; lost?: number }): number =>
  Math.max(1, Math.round(t.h * (t.kind === 'oak' ? 0.9 : 0.6)) - bitsIn(t.lost ?? 0));

export type Pace = 'story' | 'slow' | 'real' | 'never';
/** Days until something shows at a stump, and from there until it is a tree again. */
const DAYS: Record<Pace, [rest: number, grow: number]> = { story: [6, 34], slow: [28, 224], real: [365, 9125], never: [Infinity, 34] };
const paceOf = (world: World): Pace => {
  const p = world.options?.['timber.regrowth'];
  return typeof p === 'string' && p in DAYS ? (p as Pace) : 'story';
};
/** How far it has grown back, from 0 to 1; null while it is still a tree, a trunk or only a stump. */
export function grownBack(world: World, t: CutTree): number | null {
  if (t.stage !== 'stump' && t.stage !== 'young') return null;
  // What is dead stays dead.
  if (t.kind === 'dead-tree') return null;
  const [rest, grow] = DAYS[paceOf(world)];
  const wait = t.stage === 'young' ? 0 : KINDS[t.kind]?.shoots ? rest : rest * 2;
  const g = ((world.time - t.at) / MINUTES_PER_DAY - wait) / grow;
  return g < 0 ? null : Math.min(1, g);
}
/** Whether the boughs somebody cut off have grown again. */
export const healed = (world: World, t: CutTree): boolean =>
  t.stage === 'pruned' && (world.time - t.at) / MINUTES_PER_DAY > DAYS[paceOf(world)].reduce((a, b) => a + b);
/** How tall something that far along stands. */
export const heightNow = (t: CutTree, grown: number): number => t.full * (0.16 + 0.84 * grown);
/** Tall enough to be worth an axe. */
export const WORTH = 0.35;

/** Still a tree to look at: nobody has touched it, or it has only lost boughs, or it has grown back. */
export const isStanding = (world: World, t: { cut?: CutTree }): boolean =>
  !t.cut || t.cut.stage === 'pruned' || (grownBack(world, t.cut) ?? 0) >= WORTH;

/** One with all its boughs still to lose: not one that is only just coming up again, or already half cut through. */
export const isWhole = (world: World, t: { cut?: CutTree }): boolean => !t.cut || t.cut.stage === 'pruned' || grownBack(world, t.cut) === 1;

const EIGHTH = Math.PI / 4;
export const eighthOf = (way: number): number => ((Math.round(way / EIGHTH) % 8) + 8) % 8;
export const wayOf = (eighth: number): number => eighth * EIGHTH;
/** Where the cut is, above the ground. */
export const CUT_AT = 0.36;
/** How far over it gets when it comes down on these: onto a roof, or only against a wall it is too short to clear. */
export function restOn(t: { h: number }, hits: readonly Hit[]): number {
  const long = t.h * 0.92;
  return hits.reduce((least, h) => {
    if (h.what === 'road' || h.what === 'thing' || h.what === 'line') return least;
    const up = Math.max(0.05, h.up - CUT_AT);
    return Math.min(least, Math.hypot(h.far, up) < long ? Math.atan2(h.far, up) : Math.asin(Math.min(1, h.far / long)));
  }, Math.PI / 2);
}
/** Whether a point is where the tree would land. */
export function under(t: { x: number; z: number; h: number }, way: number, at: { x: number; z: number }): boolean {
  const [dx, dz] = [at.x - t.x, at.z - t.z];
  const along = dx * Math.sin(way) + dz * Math.cos(way);
  const off = Math.abs(dx * Math.cos(way) - dz * Math.sin(way));
  return along > 0.2 && along < t.h + 1 && off < 1.2 + along * 0.18;
}
