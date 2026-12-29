import type { BuildingBlueprint, MassingVolume } from '@lifesim/bundled';
import { doorColour, frameColour, isBarn, type FrontTier } from './house-fronts';
import { box, cyl, shade, type PropPart } from './prop-parts';
import { wingOf, yardSide } from './wing-fronts';

// What makes a barn a barn and a court a court: the doors a cart goes through and the loft over them, columns and a
// pediment, arches and floodlights, the lights over a theatre's door. Laid over the walls that wing-fronts.ts and
// house-fronts.ts give every building. Everything here stands outside, and goes when you are within.

type Tier = FrontTier | 'far';
const FOOT = 0.3;
const OAK = '#5a3f2b';
const IRON = '#33363b';
const DARK = '#2a211b';
const HAY = '#d2b25a';

/** Worlds that build their courts and theatres with columns. */
const CLASSICAL = new Set<string>(['modern', 'industrial', 'steampunk', 'arcane']);
export const isClassical = (bp: BuildingBlueprint): boolean => CLASSICAL.has(bp.kit);

/** The pale stone of public buildings. */
export function civicStone(bp: BuildingBlueprint): string {
  return bp.kit === 'arcane' ? bp.wallColor : bp.kit === 'steampunk' ? '#b9a78c' : bp.kit === 'industrial' ? '#bdb19c' : '#d8d0c0';
}
const ashlar = (p: PropPart): PropPart => ({ ...p, finish: 'ashlar' });
const boards = (p: PropPart): PropPart => ({ ...p, finish: 'boards' });

/** Everything a building of this kind has over and above its walls and roof. */
export function landmarkParts(bp: BuildingBlueprint, tier: Tier): PropPart[] {
  if (isBarn(bp)) return tier === 'far' ? [] : barn(bp, tier);
  switch (bp.archetype) {
    case 'courthouse-jail':
      return court(bp, tier);
    case 'prison':
      return tier === 'far' ? [] : outside(prison(bp), tier);
    case 'stadium-arena':
      return stadium(bp, tier);
    case 'casino-theatre':
      return theatre(bp, tier);
    case 'courtyard-mansion':
      return tier === 'far' || !isClassical(bp) ? [] : doorcase(bp);
    case 'rail-depot':
      return tier === 'far' ? [] : stationClock(bp);
    default:
      return [];
  }
}

// --- Barns

function barn(bp: BuildingBlueprint, tier: FrontTier): PropPart[] {
  const near = tier === 'near';
  const main = bp.massing.volumes.find((v) => v.role === 'main' && v.kind === 'rect') ?? bp.massing.volumes[0]!;
  const face = main.z + main.d / 2;
  const trim = bp.kit === 'medieval' ? OAK : bp.kit === 'modern' ? '#efe8da' : frameColour(bp);
  const leaf = bp.kit === 'medieval' ? '#7a5a3a' : shade(doorColour(bp), -0.05);
  const gap = bp.archetype === 'open-barn' ? Math.min(main.w * 0.45, 1.8) : (bp.doors.find((o) => o.side === 's')?.w ?? 1.8);
  const out: PropPart[] = [];
  /** A plank door with a frame and a cross over it, flat against the wall. */
  const plank = (x: number, y: number, w: number, h: number, z: number) => {
    out.push(boards(box(x, y, z + 0.05, w, h, 0.08, leaf)));
    for (const k of [0, 1]) out.push(box(x, y + k * (h - 0.13), z + 0.11, w, 0.13, 0.05, trim));
    for (const k of [-1, 1]) out.push(box(x + k * (w / 2 - 0.06), y, z + 0.11, 0.12, h, 0.05, trim));
    const run = w - 0.24;
    for (const k of near ? [-1, 1] : [1]) out.push({ ...box(x - (k * run) / 2, y + 0.1, z + 0.1, 0.1, h - 0.2, 0.04, trim), lean: [k * run, 0] });
  };
  // Two leaves slid open, on a rail over the way in.
  const w = Math.min(1.7, Math.max(1.2, gap * 0.72));
  for (const k of [-1, 1]) plank(k * (gap / 2 + w / 2 + 0.12), FOOT, w, 2.28, face);
  out.push(box(0, FOOT + 2.32, face + 0.12, gap + w * 2 + 0.5, 0.07, 0.07, IRON));
  // Air for the beasts, high up where they can't put a foot through.
  const reach = main.w / 2 - (gap / 2 + w + 0.6);
  if (reach > 1)
    for (const k of [-1, 1]) {
      const x = k * (main.w / 2 - reach / 2 - 0.1);
      out.push(box(x, 1.72, face + 0.02, 0.74, 0.52, 0.04, DARK));
      for (const [dy, h] of [[-0.09, 0.09], [0.52, 0.09]] as const) out.push(box(x, 1.72 + dy, face + 0.04, 0.96, h, 0.08, trim)); // prettier-ignore
      for (const s of [-1, 1]) out.push(box(x + s * 0.42, 1.72, face + 0.04, 0.1, 0.52, 0.08, trim));
      if (near) for (const s of [-0.12, 0.12]) out.push(box(x + s, 1.72, face + 0.05, 0.03, 0.52, 0.03, IRON));
    }
  // The loft: a hatch in the upper wall, with a beam to haul the hay up by.
  if (main.storeys > 1) {
    const y = FOOT + bp.storeyH + 0.62;
    const h = Math.min(1.55, bp.storeyH - 0.9);
    out.push(box(0, y, face + 0.02, 1.3, h, 0.05, DARK), box(0, y, face + 0.06, 1.2, h * 0.42, 0.1, HAY));
    for (const k of [-1, 1]) plank(k * 1.02, y - 0.04, 0.7, h + 0.08, face);
    out.push(box(0, y + h + 0.12, face + 0.55, 0.16, 0.18, 1.3, OAK));
    if (near) out.push(box(0, y + h - 0.42, face + 1.05, 0.035, 0.56, 0.035, '#b79f74'), cyl(0, y + h - 0.02, face + 1.05, 0.2, 0.14, IRON));
  }
  if (near) {
    // Bales by the wall, one on two.
    const x = -main.w / 2 + 1;
    const z = face + 0.55;
    for (const [dx, dy] of [
      [-0.46, 0],
      [0.46, 0],
      [0, 0.44],
    ] as const)
      // prettier-ignore
      out.push({ ...box(x + dx, (bp.archetype === 'open-barn' ? FOOT : 0) + dy, z, 0.86, 0.44, 0.5, shade(HAY, dx * 0.08)), finish: 'thatch' });
  }
  return outside(out, tier);
}

// --- Courts

/** Columns under a frieze with the court's name on it, and a pediment over that. Null where the porch is plain posts. */
export function porticoOf(bp: BuildingBlueprint, vol: MassingVolume, tier: Tier): PropPart[] | null {
  if (vol.role !== 'portico' || !isClassical(bp)) return null;
  const stone = civicStone(bp);
  const light = shade(stone, 0.1);
  const out: PropPart[] = [];
  const top = 2.7;
  // An even number, so that none stands before the door.
  const n = Math.max(4, Math.round(vol.w / 2.4 / 2) * 2);
  const [rx, rz] = [vol.w / 2 - 0.3, vol.d / 2 - 0.3];
  if (tier === 'far')
    return [
      ...[-1, 1].map((k) => box(vol.x + k * rx, FOOT, vol.z + rz, 0.4, top - FOOT, 0.4, light)),
      box(vol.x, top, vol.z, vol.w, 0.9, vol.d, stone),
      {
        s: 'gable',
        across: true,
        x: vol.x,
        y: top + 0.9,
        z: vol.z + 0.06,
        w: vol.w + 0.3,
        h: Math.min(1.9, vol.w * 0.15),
        d: vol.d + 0.16,
        c: light,
      },
    ];
  for (let i = 0; i < n; i++) {
    const x = vol.x - rx + (i / (n - 1)) * rx * 2;
    // Those at the back only at the corners, half in the wall.
    for (const z of i === 0 || i === n - 1 ? [rz, -rz] : [rz]) {
      out.push(cyl(x, FOOT, vol.z + z, 0.38, top - FOOT, light, 0.84));
      out.push(box(x, FOOT, vol.z + z, 0.5, 0.14, 0.5, light), box(x, top - 0.14, vol.z + z, 0.48, 0.14, 0.48, light));
    }
  }
  const rise = Math.min(1.9, vol.w * 0.15);
  out.push(ashlar(box(vol.x, top, vol.z, vol.w, 0.78, vol.d, stone)), box(vol.x, top + 0.78, vol.z + 0.06, vol.w + 0.3, 0.12, vol.d + 0.16, light));
  out.push({ s: 'gable', across: true, x: vol.x, y: top + 0.9, z: vol.z + 0.06, w: vol.w + 0.3, h: rise, d: vol.d + 0.16, c: light });
  {
    // Set back within its edges, with the scales in the middle.
    const z = vol.z + vol.d / 2 + 0.15;
    const k = 0.78;
    out.push({ s: 'gable', across: true, x: vol.x, y: top + 0.98, z, w: vol.w * k, h: rise * k, d: 0.03, c: shade(stone, -0.12) });
    const gold = '#b98f3e';
    const y = top + 1.02;
    const s = rise * 0.5;
    out.push(box(vol.x, y, z + 0.04, 0.05, s, 0.04, gold), box(vol.x, y + s * 0.86, z + 0.04, s * 1.1, 0.05, 0.04, gold));
    for (const e of [-1, 1])
      out.push(
        box(vol.x + e * s * 0.5, y + s * 0.4, z + 0.04, 0.025, s * 0.46, 0.03, gold),
        box(vol.x + e * s * 0.5, y + s * 0.32, z + 0.04, s * 0.42, 0.07, 0.05, gold),
      );
    // Steps the whole width of it.
    for (const [i, h] of [0.2, 0.1].entries())
      out.push(ashlar(box(vol.x, 0, vol.z + vol.d / 2 + 0.16 + i * 0.32, vol.w - 0.2 + i * 0.3, h, 0.32, stone)));
  }
  return out;
}

function court(bp: BuildingBlueprint, tier: Tier): PropPart[] {
  const hall = bp.massing.volumes.find((v) => v.role === 'courtroom');
  const cells = bp.massing.volumes.find((v) => v.role === 'cellblock');
  const out: PropPart[] = [];
  if (hall) {
    const y = FOOT + hall.storeys * bp.storeyH + (hall.roof === 'hip' ? hipRise(hall.w, hall.d) + 0.12 : 0.24);
    if (tier === 'far')
      out.push(
        isClassical(bp)
          ? cyl(hall.x, y - 0.3, hall.z, Math.min(2.6, hall.w * 0.3) * 0.84, 2.5, '#9aa99c', 0.5)
          : box(hall.x, y - 0.3, hall.z, 1.3, 1.9, 1.2, bp.trimColor),
      );
    else if (isClassical(bp)) {
      // A lantern on the roof, under a dome gone green.
      const [r, stone] = [Math.min(2.6, hall.w * 0.3), civicStone(bp)];
      out.push(ashlar(box(hall.x, y - 0.3, hall.z, r, 0.7, r, stone)), cyl(hall.x, y + 0.4, hall.z, r * 0.8, 0.9, shade(stone, 0.08), 1));
      out.push(cyl(hall.x, y + 1.3, hall.z, r * 0.98, 0.12, shade(stone, 0.12), 1), cyl(hall.x, y + 1.42, hall.z, r * 0.84, 0.42, '#7fa392', 0.8));
      out.push(cyl(hall.x, y + 1.84, hall.z, r * 0.67, 0.36, '#88ab99', 0.42), cyl(hall.x, y + 2.2, hall.z, 0.12, 0.9, '#b98f3e', 0.2));
      for (const [dx, dz] of [
        [0, 1],
        [0, -1],
        [1, 0],
        [-1, 0],
      ] as const)
        // prettier-ignore
        out.push(box(hall.x + dx * r * 0.39, y + 0.5, hall.z + dz * r * 0.39, dx ? 0.08 : 0.42, 0.7, dx ? 0.42 : 0.08, '#f1dca4', true));
    } else {
      // A bell to call the moot.
      const wood = bp.kit === 'medieval' ? OAK : bp.trimColor;
      for (const k of [-1, 1]) out.push(box(hall.x + k * 0.5, y - 0.3, hall.z, 0.14, 1.5, 0.9, wood));
      out.push(cyl(hall.x, y + 0.45, hall.z, 0.56, 0.5, '#b08a3e', 0.6), {
        s: 'gable',
        x: hall.x,
        y: y + 1.2,
        z: hall.z,
        w: 1.5,
        h: 0.6,
        d: 1.4,
        c: bp.roofColor,
      });
    }
  }
  if (cells && tier !== 'far') {
    // Small windows high up, with bars.
    const [zs, xe] = [cells.z + cells.d / 2, cells.x + cells.w / 2];
    const bar = (x: number, z: number, side: boolean) => {
      const [w, d] = side ? [0.05, 0.7] : [0.7, 0.05];
      out.push(box(x, 1.75, z, w, 0.55, d, DARK), box(x, 1.65, z, side ? 0.14 : 0.92, 0.1, side ? 0.92 : 0.14, shade(civicStone(bp), -0.12)));
      for (const k of [-0.22, 0, 0.22]) out.push(box(x + (side ? 0.05 : k), 1.75, z + (side ? k : 0.05), 0.04, 0.55, 0.04, IRON));
    };
    const m = Math.max(1, Math.floor(cells.w / 1.9));
    const yard = yardSide(bp) === 's';
    for (let i = 0; i < m; i++) {
      const x = ((i + 0.5) / m - 0.5) * cells.w;
      // Not over the door to the yard.
      if (!yard || Math.abs(x) > 1.25) bar(cells.x + x, zs + 0.01, false);
    }
    for (const k of [-0.32, 0.32]) bar(xe + 0.01, cells.z + k * cells.d, true);
  }
  return outside(out, tier);
}

// --- Prisons

/** Small barred windows high up, a lamp over the gate, and a post to watch from on the outer corners of the yards. */
function prison(bp: BuildingBlueprint): PropPart[] {
  const out: PropPart[] = [];
  const stone = shade(bp.wallColor, -0.14);
  const old = bp.kit === 'medieval' || bp.kit === 'arcane';
  const bars = (x: number, z: number, side: number) => {
    const d = side ? 0.05 : 0;
    out.push(box(x, 1.95, z, side ? 0.05 : 0.8, 0.6, side ? 0.8 : 0.05, DARK), box(x, 1.85, z, side ? 0.14 : 1, 0.1, side ? 1 : 0.14, stone));
    for (const k of [-0.27, -0.09, 0.09, 0.27])
      out.push(box(x + (side ? side * d : k), 1.95, z + (side ? k : 0.05), side ? 0.04 : 0.045, 0.6, side ? 0.045 : 0.04, IRON));
  };
  for (const v of bp.massing.volumes) {
    const zs = v.z + v.d / 2;
    if (v.role === 'cellblock') {
      const n = Math.max(2, Math.floor(v.w / 2.4));
      if (v.id !== 'wing-b')
        for (let i = 0; i < n; i++) {
          const x = ((i + 0.5) / n - 0.5) * v.w;
          if (Math.abs(x) > 1.2) bars(v.x + x, zs + 0.01, 0);
        }
      const side = Math.sign(v.x);
      if (side) for (const k of [-0.3, 0, 0.3]) bars(v.x + side * (v.w / 2 + 0.01), v.z + k * v.d, side);
    }
    if (v.role === 'guardhouse') {
      // On the windows there are.
      for (const o of wingOf(bp, v)?.bp.windows ?? []) {
        if (o.side !== 's') continue;
        const n = Math.max(3, Math.round(o.w / 0.2));
        for (let i = 0; i < n; i++)
          out.push(box(v.x + o.offset + ((i + 0.5) / n - 0.5) * o.w, FOOT + (o.sill ?? 1), zs + 0.09, 0.045, o.h, 0.04, IRON));
        for (const k of [0.25, 0.75]) out.push(box(v.x + o.offset, FOOT + (o.sill ?? 1) + o.h * k, zs + 0.1, o.w + 0.1, 0.05, 0.03, IRON));
      }
      // Two piers at the gate, with the name of it over them.
      for (const k of [-1, 1])
        out.push(
          box(v.x + k * 1.3, FOOT, zs + 0.2, 0.5, 2.25, 0.4, stone),
          box(v.x + k * 1.3, FOOT + 2.25, zs + 0.2, 0.62, 0.14, 0.5, shade(stone, 0.06)),
        );
      out.push(box(v.x + 1.3, FOOT + 1.75, zs + 0.46, 0.2, 0.3, 0.16, '#f1dca4', true));
    }
    if (v.role === 'yard') {
      const x = v.x + Math.sign(v.x) * (v.w / 2 - 0.95);
      const z = zs - 0.95;
      const top = 3.4;
      // Four legs, a floor to stand on, a rail and a roof.
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) out.push(box(x + a * 0.72, FOOT, z + b * 0.72, 0.16, top + 2, 0.16, old ? OAK : IRON)); // prettier-ignore
      out.push(box(x, FOOT + top - 0.12, z, 1.8, 0.12, 1.8, stone));
      for (const [a, b] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) out.push(box(x + a * 0.82, FOOT + top, z + b * 0.82, a ? 0.1 : 1.74, 0.85, a ? 1.74 : 0.1, bp.wallColor)); // prettier-ignore
      out.push(cyl(x, FOOT + top + 2, z, 2.4, 0.8, bp.roofColor, 0.08));
      out.push(cyl(x, FOOT + top + 1.55, z + 0.95, 0.3, 0.3, '#f1dca4', 0.8));
    }
  }
  return out;
}

// --- Stadiums and arenas

/** How wide the way in is between its two pillars. */
export const gateWidth = (bowl: MassingVolume): number => Math.max(bowl.w, bowl.d) * Math.sin(Math.PI / Math.max(14, bowl.sides ?? 12)) - 0.5;

function stadium(bp: BuildingBlueprint, tier: Tier): PropPart[] {
  const bowl = bp.massing.volumes.find((v) => v.kind === 'bowl');
  if (!bowl) return [];
  const old = !(bp.kit === 'modern' || bp.kit === 'solarpunk' || bp.kit === 'industrial' || bp.kit === 'steampunk');
  const out: PropPart[] = [];
  const [rx, rz] = [bowl.w / 2, bowl.d / 2];
  const tiers = bowl.tiers ?? 3;
  // The same ring that `tieredBowlWedgeParts` builds: its outermost row, seen from outside.
  const n = Math.max(14, bowl.sides ?? 12);
  const step = (1 - (bowl.innerRatio ?? 0.52)) / tiers;
  const mid = 1 - step / 2;
  const deep = Math.max(0.95, Math.min(rx, rz) * step * 1.08);
  const high = tiers * Math.max(1.2, (bowl.storeys * bp.storeyH * 0.85) / tiers);
  const wide = 2 * Math.max(rx, rz) * Math.sin(Math.PI / n);
  const wall = bowl.wallColor ?? bp.wallColor;
  const stone = shade(wall, 0.08);
  const within = old ? DARK : '#4b6474';
  /** Rows of arches, one to a storey. */
  const rows = Math.max(2, Math.round(high / 3.4));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.PI / 2;
    const [nx, nz] = [Math.cos(a), Math.sin(a)];
    const yaw = Math.atan2(nx, nz);
    /** Puts a box on the outside of this stretch of wall: `u` along it, `out` from its face. */
    const on = (u: number, y: number, w: number, h: number, d: number, c: string, off = 0, glow = false): PropPart => {
      const r = deep / 2 + off + d / 2;
      return { ...box(bowl.x + nx * (rx * mid + r) + nz * u, y, bowl.z + nz * (rz * mid + r) - nx * u, w, h, d, c, glow || undefined), yaw };
    };
    const gate = i === 0;
    if (tier !== 'far') {
      // Pillars between two rows of arches, a ledge over each.
      out.push(on(-wide / 2, 0, 0.5, high + 0.28, 0.34, stone));
      if (!gate) {
        const m = Math.max(1, Math.round(wide / (rows > 2 ? 4.6 : 2.6)));
        for (let j = 0; j < m; j++) {
          const u = ((j + 0.5) / m - 0.5) * (wide - 0.5);
          const w = Math.min(rows > 2 ? 3 : 1.7, (wide - 0.5) / m - 0.5);
          for (let k = 0; k < rows; k++) {
            // The ways in at the bottom, lower openings over them.
            const [y, h] = k ? [(high * (k + 0.12)) / rows, (high * 0.52) / rows] : [0.12, Math.min(2.3, high * 0.45)];
            // prettier-ignore
            out.push(on(u, y, w, h, 0.05, within), { ...on(u, y + h, w, w * 0.22, 0.05, within), top: [w * 0.6, 0.05] });
            if (tier === 'near' && !old) out.push(on(u, y, 0.07, h + w * 0.2, 0.05, '#e8e4da', 0.03), on(u, y + h, w, 0.06, 0.05, '#e8e4da', 0.03));
          }
        }
        for (let k = 1; k < rows; k++) out.push(on(0, (high * k) / rows, wide, 0.16, 0.16, stone));
      }
      out.push(on(0, high - 0.12, wide + 0.1, 0.2, 0.24, stone));
      // Cloth in the colours of the house down every other pillar, and a flag over it.
      if (i % 2 === 0) {
        if (old && !gate) out.push(on(-wide / 2, high * 0.3, 0.62, high * 0.62, 0.04, bp.accentColor, 0.36));
        const pole = on(-wide / 2, high + 0.28, 0.07, 2.1, 0.07, '#8d9298');
        out.push(pole, { ...on(-wide / 2 + 0.52, high + 1.72, 0.96, 0.56, 0.03, i % 4 ? '#f3ead6' : bp.accentColor), sharp: true });
      }
    }
    if (old || gate) continue;
    // A roof over the upper rows, held from behind.
    const inner = Math.min(rx, rz) * step * 1.5;
    const r = deep / 2 + 0.3;
    out.push({
      ...box(
        bowl.x + nx * (rx * mid + r - inner / 2),
        high + 2,
        bowl.z + nz * (rz * mid + r - inner / 2),
        wide * 1.03,
        0.14,
        inner,
        shade(bp.accentColor, 0.25),
      ),
      yaw,
    });
    if (tier !== 'far') out.push(on(0, high, 0.16, 2, 0.16, '#8d9298', -0.2), on(wide / 2, high, 0.16, 2, 0.16, '#8d9298', -0.2));
  }
  if (!old)
    // Floodlights at the four corners.
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const) {
      // prettier-ignore
      const [x, z] = [bowl.x + sx * rx * 0.8, bowl.z + sz * rz * 0.8];
      const top = high + 7.5;
      out.push(cyl(x, 0, z, 0.5, top, '#8d9298', 0.5));
      const yaw = Math.atan2(-sx * rx, -sz * rz);
      out.push({ ...box(x, top - 0.2, z, 2.6, 1.5, 0.22, '#5b6168'), yaw });
      if (tier === 'far') continue;
      const [ux, uz] = [Math.sin(yaw), Math.cos(yaw)];
      for (let j = 0; j < 8; j++) {
        const u = ((j % 4) - 1.5) * 0.6;
        out.push({ ...box(x + ux * 0.15 + uz * u, top + (j > 3 ? 0.68 : 0), z + uz * 0.15 - ux * u, 0.46, 0.46, 0.08, '#fff6da', true), yaw });
      }
    }
  if (tier !== 'far') {
    // The field: a line across the middle, and a goal at either end or a rail for the horses.
    const [ix, iz] = [rx * (bowl.innerRatio ?? 0.52), rz * (bowl.innerRatio ?? 0.52)];
    if (!old) {
      // Along the longer way. A large field has real goals, and lines that fit them.
      const y = 0.21;
      const [long, broad, turned] = iz > ix ? [iz, ix, true] : [ix, iz, false];
      const [half, goal] = broad > 14 ? [3.66, 2.44] : [1.2, 1.7];
      const post = Math.max(0.09, half * 0.033);
      const at = (a: number, up: number, b: number, w: number, h: number, d: number, c: string): PropPart =>
        turned ? box(bowl.x + b, up, bowl.z + a, d, h, w, c) : box(bowl.x + a, up, bowl.z + b, w, h, d, c);
      const line = (a: number, b: number, w: number, d: number) => out.push(at(a, y, b, w, 0.015, d, '#eef2ea'));
      const chalk = post * 0.9;
      line(0, 0, chalk, broad * 1.5);
      for (const k of [-1, 1]) {
        const a = k * long * 0.74;
        for (const s of [-1, 1]) out.push(at(a, y, s * half, post, goal, post, '#f5f5f0'));
        out.push(at(a, y + goal, 0, post, post, half * 2 + post, '#f5f5f0'));
        const box16 = half * 1.5;
        line(a - k * box16 * 0.5, 0, chalk, half * 3);
        if (broad > 14) for (const s of [-1, 1]) line(a - k * box16 * 0.25, s * half * 1.5, box16 * 0.5, chalk);
      }
    } else {
      out.push(box(bowl.x, 0.2, bowl.z, ix * 1.1, 0.9, 0.08, OAK));
      for (const k of [-1, -0.33, 0.33, 1]) out.push(box(bowl.x + k * ix * 0.55, 0.2, bowl.z, 0.12, 1.05, 0.14, shade(OAK, -0.1)));
    }
  }
  return tier === 'near' ? out.map((p) => ({ ...p, houseLayer: { level: 0, role: 'base' as const, volumeId: bowl.id } })) : out;
}

// --- Theatres, large houses and stations

function theatre(bp: BuildingBlueprint, tier: Tier): PropPart[] {
  const lobby = bp.massing.volumes.find((v) => v.role === 'lobby');
  const hall = bp.massing.volumes.find((v) => v.role === 'grand-hall');
  if (!lobby || !hall) return [];
  const out: PropPart[] = [];
  const [front, upper] = [lobby.z + lobby.d / 2, hall.z + hall.d / 2];
  const gold = '#c79a45';
  const paint = doorColour(bp);
  const electric = bp.kit === 'modern' || bp.kit === 'solarpunk' || bp.kit === 'steampunk';
  // A canopy over the pavement, with a row of lights along its edge.
  const w = Math.min(lobby.w - 0.6, 7.4);
  const steps = theatreSteps(bp, hall, gold);
  if (tier === 'far') return steps;
  out.push(box(0, 3.48, front + 0.75, w, 0.3, 1.5, shade(paint, -0.15)), box(0, 3.5, front + 1.52, w + 0.08, 0.08, 0.05, gold), box(0, 3.7, front + 1.52, w + 0.08, 0.08, 0.05, gold)); // prettier-ignore
  const m = tier === 'near' ? Math.round(w / 0.42) : 6;
  for (let i = 0; i < m; i++)
    out.push(box(((i + 0.5) / m - 0.5) * w, 3.595, front + 1.53, tier === 'near' ? 0.11 : w / m - 0.3, 0.09, 0.06, '#ffe6a6', true));
  // What is on tonight, in frames beside the doors.
  const n = Math.max(1, Math.floor((lobby.w / 2 - 1.5) / 2.6));
  const inks = ['#a5413a', '#2f5a6b', '#d0a24a', '#4f6b45', '#6b3f6a'];
  for (const k of [-1, 1])
    for (let i = 0; i < n; i++) {
      const x = k * (1.62 + i * (lobby.w / 2 - 1.5) * (1 / n));
      if (Math.abs(x) > lobby.w / 2 - 0.5) continue;
      const c = inks[(bp.seed + i * 2 + (k + 1)) % inks.length]!;
      out.push(box(x, 0.95, front + 0.03, 0.82, 1.26, 0.06, gold), box(x, 1.01, front + 0.05, 0.7, 1.14, 0.04, '#f2e6cb'), box(x, 1.32, front + 0.06, 0.62, 0.74, 0.04, c)); // prettier-ignore
      if (tier === 'near')
        out.push(box(x, 1.12, front + 0.06, 0.5, 0.07, 0.04, '#3a322c'), box(x + 0.08 * k, 1.5, front + 0.075, 0.2, 0.42, 0.03, shade(c, 0.35)));
    }
  // Nobody wants daylight in a theatre: its hall has pillars of wall where a house has windows.
  const plain = shade(hall.wallColor ?? bp.wallColor, 0.07);
  const tall = hall.storeys * bp.storeyH;
  const [across, deep] = [Math.max(2, Math.round(hall.w / 4.4)), Math.max(2, Math.round(hall.d / 4.4))];
  for (let i = 0; i <= across; i++) for (const k of [-1, 1]) out.push(box((i / across - 0.5) * (hall.w - 0.7), FOOT, hall.z + k * (hall.d / 2 + 0.09), 0.7, tall, 0.18, plain)); // prettier-ignore
  for (let i = 0; i <= deep; i++) for (const k of [-1, 1]) out.push(box(k * (hall.w / 2 + 0.09), FOOT, hall.z + (i / deep - 0.5) * (hall.d - 0.7), 0.18, tall, 0.7, plain)); // prettier-ignore
  out.push(...steps);
  const y = FOOT + hall.storeys * bp.storeyH;
  const rise = Math.min(4.2, hall.w * 0.42);
  const strip = electric ? '#ffd98f' : gold;
  for (const k of [-1, 0, 1]) out.push(box(k * 0.62, y + 0.2, upper + 0.3, 0.16, rise * 0.72, 0.1, strip, electric));
  return outside(out, tier);
}

/** The front of the hall goes up in steps before its roof. */
function theatreSteps(bp: BuildingBlueprint, hall: MassingVolume, gold: string): PropPart[] {
  const [y, z] = [FOOT + hall.storeys * bp.storeyH, hall.z + hall.d / 2];
  const rise = Math.min(4.2, hall.w * 0.42);
  const wall = shade(bp.wallColor, 0.06);
  return (
    [
      [0.92, 0.4],
      [0.62, 0.74],
      [0.32, 1.08],
    ] as const
  ).flatMap(([k, share]) => [
    // prettier-ignore
    ashlar(box(0, y - 0.1, z + 0.12, hall.w * k, rise * share, 0.3, wall)),
    box(0, y - 0.1 + rise * share, z + 0.13, hall.w * k + 0.16, 0.12, 0.42, gold),
  ]);
}

/** Pilasters beside a great house's door and a pediment over its name. */
function doorcase(bp: BuildingBlueprint): PropPart[] {
  const front = Math.max(...bp.massing.volumes.filter((v) => v.kind === 'rect' && Math.abs(v.x) < 0.5).map((v) => v.z + v.d / 2), -99);
  if (front < -90) return [];
  const [stone, light] = [civicStone(bp), shade(civicStone(bp), 0.1)];
  const out: PropPart[] = [];
  const w = Math.min(bp.footprint.w - 1.6, 5.6) + 0.5;
  for (const k of [-1, 1]) out.push(cyl(k * 1.42, FOOT, front + 0.3, 0.4, 2.42, light, 0.86), box(k * 1.42, 0, front + 0.3, 0.6, FOOT, 0.6, stone));
  out.push(box(0, 3.46, front + 0.32, w, 0.12, 0.66, light), {
    s: 'gable',
    across: true,
    x: 0,
    y: 3.58,
    z: front + 0.3,
    w,
    h: 0.8,
    d: 0.6,
    c: light,
  });
  out.push({ s: 'gable', across: true, x: 0, y: 3.64, z: front + 0.62, w: w * 0.78, h: 0.62, d: 0.04, c: shade(stone, -0.12) });
  return outside(out, 'near');
}

/** A clock on the roof, to be late by. */
function stationClock(bp: BuildingBlueprint): PropPart[] {
  const office = bp.massing.volumes.find((v) => v.role === 'ticket-office');
  if (!office || bp.kit === 'medieval' || bp.kit === 'primitive') return [];
  const y = FOOT + office.storeys * bp.storeyH + 0.5;
  const [x, z] = [office.x, office.z + office.d * 0.12];
  const c = frameColour(bp);
  const out = [box(x, y, z, 1.3, 1.9, 1.2, bp.wallColor), box(x, y + 1.9, z, 1.6, 0.12, 1.5, c), { ...box(x, y + 2.02, z, 1.5, 0.8, 1.4, bp.roofColor), top: [0.1, 0.1] as [number, number] }]; // prettier-ignore
  out.push(box(x, y + 0.85, z + 0.61, 0.96, 0.9, 0.05, c), box(x, y + 0.92, z + 0.64, 0.8, 0.76, 0.04, '#f4ecd8', true));
  out.push(box(x, y + 1.3, z + 0.67, 0.05, 0.3, 0.02, IRON), box(x + 0.1, y + 1.27, z + 0.67, 0.24, 0.05, 0.02, IRON));
  return outside(out, 'near').map((p) => ({
    ...p,
    houseLayer: { ...p.houseLayer!, role: 'roof' as const, level: office.storeys, volumeId: office.id },
  }));
}

/** How high a hipped roof rises. */
export const hipRise = (w: number, d: number): number => Math.min(2.6, Math.min(w, d) * 0.3);

const outside = (parts: PropPart[], tier: Tier): PropPart[] =>
  tier === 'near' ? parts.map((p) => ({ ...p, houseLayer: { level: 0, role: 'wall' as const, ext: true, facadeOnly: true as const } })) : parts;
