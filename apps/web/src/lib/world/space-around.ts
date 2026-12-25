import { drifterOver, groundOfDistrict, METRES_PER_UNIT, OPEN_SPACE, worldMapChunkDb, type PortDef, type Space } from '@lifesim/bundled';
import type { World } from '@lifesim/engine';
import type { Around } from './flying';
import { boundsOf, drifterParts, type OutThere } from './open-space';
import { box, buildProp, cyl, DEFAULT_PROP_COLORS, hashText, seededRandom, shade, turnParts, type PropPart } from './prop-parts';
import { buildCraft } from './space-props';
import type { LooseThing } from './street-things';

// What floats about near a world, for whoever goes up there in a skiff: rocks to go round, a buoy that says where this
// is, something old and broken, the station if there is one, and now and then a thing worth having. The same for
// everybody who is near the same world.

/** How high above the zero of open space somebody comes out, and how far there is to go up, down and away. */
export const COMES_OUT = 40;
export const SPACE = { low: 6, high: 86, reach: 240 } as const;
/** Half as wide as a skiff is, all round. */
const SKIFF_R = 2.5;
/** How near its side something can be brought in. */
export const HOOK_M = 5;

const STEEL = '#5a6778';
const SHELL = '#dbe3ea';
const CYAN = '#46d3ff';

interface Solid {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}
export interface SpaceAround extends Around {
  /** Everything that floats there. */
  things: readonly LooseThing[];
  /** What there is to bring in, or null. */
  drifter: OutThere | null;
}

/** The middle of open space on the street plane, or null before anybody has been there. */
export function spaceMiddle(world: World): { x: number; z: number } | null {
  const at = world.districts[OPEN_SPACE] && worldMapChunkDb.districtWorldCoords(world, OPEN_SPACE);
  return at ? { x: at.x * METRES_PER_UNIT, z: at.y * METRES_PER_UNIT } : null;
}

/** A station seen from outside: a plate with a town on it, and all the machinery nobody in the town thinks about. */
export function stationParts(rnd: () => number): PropPart[] {
  const parts: PropPart[] = [
    box(0, 8, 0, 64, 1.6, 34, STEEL),
    box(0, 9.6, 0, 62, 0.3, 32, '#8f9aa8'),
    box(0, 8.5, 0, 64.6, 0.5, 34.6, CYAN, true),
    // Under it: tanks, and a long keel with a dish at the end.
    box(0, 4.6, 0, 40, 3.4, 12, shade(STEEL, -0.2)),
    cyl(-13, 2, 0, 9, 3, SHELL, 0.8),
    cyl(0, 1, 0, 9, 4, SHELL, 0.8),
    cyl(13, 2, 0, 9, 3, SHELL, 0.8),
    // The arm the ships come in along.
    box(39, 8.3, 0, 16, 1, 9, '#8f9aa8'),
    ...[33.5, 39, 44.5].flatMap((x) => [-4, 4].map((z) => box(x, 9.3, z, 0.4, 0.3, 0.4, '#ffb14a', true))),
  ];
  for (const side of [-1, 1])
    for (let i = 0; i < 7; i++) {
      const [x, z] = [-25 + i * 8.2, side * (6 + rnd() * 5)];
      const [w, h, d] = [5 + rnd() * 2, 2.6 + rnd() * 5, 5 + rnd() * 3];
      const c = shade(SHELL, rnd() * 0.2 - 0.14);
      parts.push(box(x, 9.9, z, w, h, d, c), box(x, 9.9 + h, z, w * 0.7, 0.5, d * 0.7, shade(c, -0.18)));
      for (let y = 1.1; y < h - 0.6; y += 1.5)
        parts.push(box(x, 9.9 + y, z, w * 0.7, 0.45, d + 0.1, '#ffe0a3', true), box(x, 9.9 + y, z, w + 0.1, 0.45, d * 0.7, '#ffe0a3', true));
    }
  for (const [x, z] of [[-31, -16], [31, -16], [-31, 16], [31, 16]] as const) parts.push(cyl(x, 9.6, z, 0.7, 9, SHELL, 0.7), box(x, 18.6, z, 0.8, 0.8, 0.8, '#bff1ff', true)); // prettier-ignore
  return parts;
}
const buoyParts = (): PropPart[] => [
  cyl(0, 0, 0, 1.6, 0.5, STEEL, 0.8),
  cyl(0, 0.5, 0, 0.7, 2.4, '#e08a3c', 0.8),
  cyl(0, 1.4, 0, 0.76, 0.4, SHELL),
  box(0, 0.9, 0, 4.4, 0.06, 0.9, '#2f4f7c'),
  cyl(0, 2.9, 0, 0.9, 0.12, STEEL),
  box(0, 3, 0, 0.5, 0.5, 0.5, '#ff6a5a', true),
];

/** Its parts as solids, but for the thin ones. */
function solidsOf(t: LooseThing): Solid[] {
  return turnParts(t.parts, Math.round(t.yawRad / (Math.PI / 2)))
    .filter((p) => Math.min(p.w, p.d) > 0.5 && p.h > 0.4)
    .map((p) => ({
      minX: t.x + p.x - p.w / 2,
      maxX: t.x + p.x + p.w / 2,
      minY: t.y + p.y,
      maxY: t.y + p.y + p.h,
      minZ: t.z + p.z - p.d / 2,
      maxZ: t.z + p.z + p.d / 2,
    }));
}

/** What is there, near one world or on the way to the next. */
export function spaceAround(world: World, port: PortDef | null, space: Space): SpaceAround | null {
  const middle = spaceMiddle(world);
  if (!middle) return null;
  const things: LooseThing[] = [];
  const rocks: { x: number; y: number; z: number; r: number }[] = [];
  const solids: Solid[] = [];
  let drifter: OutThere | null = null;
  const float = (id: string, label: string, x: number, y: number, z: number, parts: PropPart[], yawRad = 0): LooseThing => {
    const t: LooseThing = {
      key: `space:${space.near}:${id}`,
      kind: 'adrift',
      id,
      label,
      x: middle.x + x,
      y,
      z: middle.z + z,
      yawRad,
      ...boundsOf(parts),
      parts,
    };
    things.push(t);
    return t;
  };
  // Under way there is only the dark.
  if (port && space.until === undefined) {
    const rnd = seededRandom(hashText(`${space.near} rocks`) || 1);
    float('buoy', `${port.label} buoy`, -7, COMES_OUT - 3, 19, buoyParts());
    const station = groundOfDistrict(world, port.district)?.adrift ? { x: 34, z: 92, r: 50 } : null;
    if (station) solids.push(...solidsOf(float('station', port.label, station.x, 26, station.z, stationParts(rnd))));
    const wreck = { x: -88 - rnd() * 30, z: 40 - rnd() * 90, r: 16 };
    solids.push(
      ...solidsOf(
        float(
          'wreck',
          'A wreck',
          wreck.x,
          COMES_OUT - 8 + rnd() * 16,
          wreck.z,
          buildCraft(22, 13, { hull: '#4c4f58', trim: '#3a302c', light: '#2b2f36' }, { flying: true }).map(({ glow: _out, ...p }) => (_out ? { ...p, c: '#20242b' } : p)),
          (Math.floor(rnd() * 4) * Math.PI) / 2,
        ),
      ),
    ); // prettier-ignore
    for (let i = 0; rocks.length < 34 && i < 120; i++) {
      const [way, far] = [rnd() * Math.PI * 2, 24 + rnd() ** 0.7 * 170];
      const w = 1.6 + rnd() ** 2 * (far > 60 ? 13 : 5);
      const [x, z] = [Math.sin(way) * far, Math.cos(way) * far];
      const y = 14 + rnd() * 58;
      const crowded = [station, wreck].some((o) => o && Math.hypot(o.x - x, o.z - z) < o.r + w);
      if (crowded || rocks.some((r) => Math.hypot(r.x - middle.x - x, r.y - y - w / 2, r.z - middle.z - z) < r.r + w + 5)) continue;
      const parts = buildProp('space-rock', w, w, DEFAULT_PROP_COLORS, hashText(`${space.near} ${i}`));
      const t = float(`rock-${i}`, 'A rock', x, y, z, parts);
      rocks.push({ x: t.x, y: y + w / 2, z: t.z, r: w * 0.47 });
    }
    const d = drifterOver(world, space.near);
    if (d) {
      const [x, y, z] = [Math.sin(d.way) * d.metres, COMES_OUT + d.up * 1.5, Math.cos(d.way) * d.metres];
      const thing = float(d.id, d.label, x, y, z, drifterParts(d.what), ((hashText(d.id) % 4) * Math.PI) / 2);
      drifter = { id: d.id, label: d.label, kind: 'drifter', x: thing.x, y, z: thing.z, thing };
    }
  }
  return {
    ...SPACE,
    middle,
    things,
    drifter,
    touch(x, feet, z) {
      const y = feet + 1.7;
      let best: ReturnType<Around['touch']> = null;
      const out = (dx: number, dy: number, dz: number, r: number) => {
        const far = Math.hypot(dx, dy, dz);
        const deep = SKIFF_R + r - far;
        if (deep <= 0 || deep <= (best?.deep ?? 0)) return;
        best = far > 1e-4 ? { x: dx / far, y: dy / far, z: dz / far, deep } : { x: 0, y: 1, z: 0, deep };
      };
      for (const r of rocks) out(x - r.x, y - r.y, z - r.z, r.r);
      for (const b of solids) {
        const near = (v: number, lo: number, hi: number) => v - Math.max(lo, Math.min(hi, v));
        out(near(x, b.minX, b.maxX), near(y, b.minY, b.maxY), near(z, b.minZ, b.maxZ), 0);
      }
      return best;
    },
  };
}
