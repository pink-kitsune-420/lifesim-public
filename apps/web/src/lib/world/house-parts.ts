import {
  besideEdge,
  FLIGHT,
  frameBounds,
  HOUSE_UNIT as UNIT,
  STOREY,
  type BuildingPart,
  type ExtraSlot,
  type Fitting,
  type Frame,
  type HouseSide,
  type Placed,
} from '@lifesim/bundled';
import { limb } from './plants';
import { box, cyl, hashText, seededRandom, shade, type PropPart } from './prop-parts';

// A house drawn straight from its standing 1.5 m pieces: footings, floors, posts, beams, walls (with real openings), low walls,
// stairs, ladders, flat and pitched roofs, gutters and chimneys. Paint (`p.c`) overrides the material colour on any piece.

const THICK = 0.24;
const THIN = 0.14;
/** The least a house stands clear of the ground. */
const CLEAR = 0.3;
const PEG = '#c9a878';
const STRING = '#f3efe2';
const GLASS = '#8fb6cc';
export const LIT = '#ffd98f';
const CANDLE = '#d99a4e';
const EAVES = 0.42;

export interface HouseLook {
  part: (id: string | undefined) => BuildingPart | undefined;
  fittings?: Partial<Record<ExtraSlot, Fitting>>;
  /** How far the ground falls under it, so that its floor is level. */
  fall: number;
  /** What its windows are: panes, shutters, or boards. */
  windows: 'glass' | 'shutters' | 'boards';
  /** Somebody lives there: a light in the windows, or a candle where there are no wires. */
  light: 'lamp' | 'candle' | null;
  seed: number;
}

/** How high the ground floor lies over the lowest ground under it. */
export const plinthOf = (fall: number): number => Math.round((fall + CLEAR) * 100) / 100;
/** How much a gable roof rises from eaves to ridge for a depth in metres. */
export const riseOf = (depthM: number, style: string): number =>
  Math.min(3.4, depthM * (style === 'thatch' ? 0.5 : style === 'panel' ? 0.14 : style === 'sheet' ? 0.26 : 0.38));

const FALLBACK_LOOK: BuildingPart['look'] = { style: 'boards', c: '#c7b8a0', trim: '#8c7a62' };
const lookOf = (p: Placed, l: HouseLook): BuildingPart['look'] => {
  const base = l.part(p.part)?.look ?? FALLBACK_LOOK;
  return p.c ? { ...base, c: p.c, trim: base.trim ?? shade(p.c, -0.22) } : base;
};

/** Build a helper that places parts flush on the outer face `(fx, fz)` of a wall: `u` along it, `v` up from `y0`. */
function wallPlacer(fx: number, fz: number, y0: number, side: HouseSide) {
  const [out, flat] = [side === 'n' || side === 'w' ? -1 : 1, side === 'n' || side === 's'];
  return (u: number, v: number, w: number, h: number, thick: number, c: string, glow = false): PropPart => {
    const [x, z] = flat ? [fx + u, fz + (out * thick) / 2] : [fx + (out * thick) / 2, fz + u];
    return box(x, y0 + v, z, flat ? w : thick, h, flat ? thick : w, c, glow || undefined);
  };
}

/** Exterior wall siding/texture across one 1.5 m segment, anchored at its outer face `(fx, fz)`. */
function skin(fx: number, fz: number, y0: number, side: HouseSide, p: Placed, look: BuildingPart['look'], rnd: () => number): PropPart[] {
  if (p.opening) return [];
  const at = wallPlacer(fx, fz, y0, side);
  const { style, c, trim = shade(c, -0.25) } = look;
  const many = (n: number, f: (i: number) => PropPart) => Array.from({ length: n }, (_, i) => f(i));
  if (style === 'boards') return many(5, (i) => at(0, 0.46 + i * 0.48, UNIT, 0.035, 0.03, shade(c, -0.16)));
  if (style === 'logs') return many(7, (i) => at(0, 0.02 + i * 0.41, UNIT, 0.32, 0.08, shade(c, ((i * 7) % 3) * 0.05 - 0.05)));
  if (style === 'brick')
    return [
      at(0, 0, UNIT, 0.32, 0.045, shade(c, -0.22)),
      ...many(5, () => at((rnd() - 0.5) * 1.15, 0.42 + Math.floor(rnd() * 14) * 0.16, 0.28, 0.095, 0.025, shade(c, rnd() < 0.5 ? -0.12 : 0.12))),
    ];
  if (style === 'stone')
    return many(5, (i) =>
      at((rnd() - 0.5) * 1.0, 0.05 + ((i % 6) + rnd() * 0.4) * 0.42, 0.36 + rnd() * 0.24, 0.26, 0.035, shade(c, (rnd() - 0.6) * 0.24)),
    );
  if (style === 'timbered') {
    const flat = side === 'n' || side === 's';
    const out = side === 'n' || side === 'w' ? -0.035 : 0.035;
    const way = rnd() < 0.5 ? 1 : -1;
    const brace = flat
      ? limb(fx - way * 0.6, y0 + 0.15, fz + out, way * 0.55, 1.15, 0, 0.11, trim, 1)
      : limb(fx + out, y0 + 0.15, fz - way * 0.6, 0, 1.15, way * 0.55, 0.11, trim, 1);
    return [
      at(0, 0, UNIT, 0.14, 0.06, trim),
      at(0, 1.34, UNIT, 0.11, 0.055, trim),
      at(0, STOREY - 0.18, UNIT, 0.16, 0.06, trim),
      at(-UNIT / 2 + 0.06, 0, 0.11, STOREY - 0.16, 0.07, trim),
      brace,
    ];
  }
  if (style === 'sheet')
    return [
      ...many(4, (i) => at(-0.56 + i * 0.375, 0, 0.08, STOREY - 0.16, 0.03, shade(c, -0.14))),
      at((rnd() - 0.5) * 0.7, rnd() * 1.0, 0.55 + rnd() * 0.3, 0.9 + rnd() * 0.4, 0.04, rnd() < 0.5 ? trim : shade(c, 0.14)),
    ];
  if (style === 'panel')
    return [at(0, 0.86, UNIT, 0.11, 0.03, trim), at(-UNIT / 2 + 0.03, 0, 0.045, STOREY - 0.16, 0.03, shade(c, -0.24)), at(0, 1.9, UNIT, 0.04, 0.025, shade(c, -0.18))]; // prettier-ignore
  return [];
}

/** Draw a wall segment (solid, or framed around a real door/window opening). */
function wallSegment(
  cx: number,
  cz: number,
  fx: number,
  fz: number,
  y0: number,
  flat: boolean,
  thick: number,
  high: number,
  p: Placed,
  look: BuildingPart['look'],
  l: HouseLook,
  extSide: HouseSide | null,
): PropPart[] {
  const seg = (u: number, v: number, len: number, h: number, c = look.c): PropPart =>
    flat ? box(cx + u, y0 + v, cz, len, h, thick, c) : box(cx, y0 + v, cz + u, thick, h, len, c);
  if (!p.opening) return [seg(0, 0, UNIT, high)];

  const trim = look.trim ?? shade(look.c, 0.25);
  const lit = l.light === 'lamp' ? LIT : l.light === 'candle' ? CANDLE : null;
  if (p.opening === 'door') {
    const openW = 1.02;
    const openH = Math.min(2.14, high - 0.2);
    const pier = (UNIT - openW) / 2;
    const parts: PropPart[] = [
      seg(-(openW + pier) / 2, 0, pier, high),
      seg((openW + pier) / 2, 0, pier, high),
      seg(0, openH, openW, high - openH),
      // Door jambs and lintel.
      flat
        ? box(cx - openW / 2 - 0.03, y0, cz, 0.06, openH, thick + 0.05, trim)
        : box(cx, y0, cz - openW / 2 - 0.03, thick + 0.05, openH, 0.06, trim),
      flat
        ? box(cx + openW / 2 + 0.03, y0, cz, 0.06, openH, thick + 0.05, trim)
        : box(cx, y0, cz + openW / 2 + 0.03, thick + 0.05, openH, 0.06, trim),
      flat ? box(cx, y0 + openH, cz, openW + 0.14, 0.07, thick + 0.06, trim) : box(cx, y0 + openH, cz, thick + 0.06, 0.07, openW + 0.14, trim),
    ];
    if (extSide) {
      const leaf = ['#7a4632', '#4d6b57', '#5a6f8a', '#8d6844'][Math.floor(l.seed % 4)]!;
      const at = wallPlacer(fx, fz, y0, extSide);
      parts.push(
        flat ? box(cx, y0 + 0.02, cz, openW - 0.04, openH - 0.04, 0.06, leaf) : box(cx, y0 + 0.02, cz, 0.06, openH - 0.04, openW - 0.04, leaf),
        at(0.36, 1.0, 0.07, 0.07, 0.05, '#d6b25a'),
      );
    }
    return parts;
  }

  const openW = p.opening === 'wide' ? 1.24 : 0.96;
  const sill = 0.88;
  const openH = 1.24;
  const pier = (UNIT - openW) / 2;
  const parts: PropPart[] = [
    seg(0, 0, UNIT, sill),
    seg(-(openW + pier) / 2, sill, pier, openH),
    seg((openW + pier) / 2, sill, pier, openH),
    seg(0, sill + openH, UNIT, Math.max(0.1, high - sill - openH)),
  ];
  const glassC = lit ?? (l.windows === 'glass' ? GLASS : '#3b3129');
  if (extSide && l.windows === 'boards') {
    const at = wallPlacer(fx, fz, y0, extSide);
    parts.push(...[0, 1, 2].map((i) => at(0, sill + 0.1 + i * 0.4, openW + 0.18, 0.24, 0.05, shade('#9c7a52', i * 0.07 - 0.07))));
  } else {
    parts.push(
      flat
        ? box(cx, y0 + sill, cz, openW, openH, 0.045, glassC, !!lit || undefined)
        : box(cx, y0 + sill, cz, 0.045, openH, openW, glassC, !!lit || undefined),
      flat ? box(cx, y0 + sill + openH / 2, cz, openW, 0.045, 0.08, trim) : box(cx, y0 + sill + openH / 2, cz, 0.08, 0.045, openW, trim),
      flat
        ? box(cx, y0 + sill - 0.04, cz, openW + 0.16, 0.07, thick + 0.1, shade(trim, -0.06))
        : box(cx, y0 + sill - 0.04, cz, thick + 0.1, 0.07, openW + 0.16, shade(trim, -0.06)),
      flat
        ? box(cx, y0 + sill + openH, cz, openW + 0.14, 0.06, thick + 0.06, trim)
        : box(cx, y0 + sill + openH, cz, thick + 0.06, 0.06, openW + 0.14, trim),
    );
    if (extSide && l.windows === 'shutters' && p.opening !== 'wide') {
      const at = wallPlacer(fx, fz, y0, extSide);
      parts.push(...[-1, 1].map((s) => at(s * (openW / 2 + 0.14), sill, 0.26, openH, 0.045, '#6d5138')));
    }
  }
  return parts;
}

/** Detect clean rectangular gable blocks that are fully built so they draw as smooth gable prisms. */
function completeGables(
  frame: Frame,
  all: Frame,
): { used: Set<string>; blocks: { level: number; x0: number; x1: number; z0: number; z1: number; along: 'x' | 'z'; part: string; c?: string }[] } {
  const used = new Set<string>();
  const blocks: { level: number; x0: number; x1: number; z0: number; z1: number; along: 'x' | 'z'; part: string; c?: string }[] = [];
  const roofs = Object.entries(frame).filter(([, p]) => p.kind === 'roof' && p.step !== undefined);
  const byLevel = new Map<number, [string, Placed][]>();
  for (const e of roofs) {
    const list = byLevel.get(e[1].level) ?? [];
    list.push(e);
    byLevel.set(e[1].level, list);
  }
  for (const [level, list] of byLevel) {
    const allAt = Object.entries(all).filter(([, p]) => p.kind === 'roof' && p.level === level && p.step !== undefined);
    if (list.length !== allAt.length || !list.length) continue;
    const xs = list.map(([, p]) => p.x);
    const zs = list.map(([, p]) => p.z);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs) + 1, Math.min(...zs), Math.max(...zs) + 1];
    if (list.length !== (x1 - x0) * (z1 - z0)) continue;
    const along: 'x' | 'z' = list.every(([, p]) => p.to === 'n' || p.to === 's')
      ? 'x'
      : list.every(([, p]) => p.to === 'e' || p.to === 'w')
        ? 'z'
        : 'x';
    const ok = list.every(([, p]) => (along === 'x' ? p.to === 'n' || p.to === 's' : p.to === 'e' || p.to === 'w'));
    if (!ok) continue;
    const first = list[0]![1];
    const uniform = list.every(([, p]) => p.part === first.part && p.c === first.c);
    if (!uniform) continue;
    blocks.push({ level, x0, x1, z0, z1, along, part: first.part, ...(first.c ? { c: first.c } : {}) });
    for (const [id] of list) used.add(id);
  }
  return { used, blocks };
}

/** Build all geometry parts for a house from its standing `frame` (and `draft` for pegs/string and exterior wall detection). */
export function frameParts(frame: Frame, draft: Frame, l: HouseLook): PropPart[] {
  const all: Frame = { ...draft, ...frame };
  const b = frameBounds(all);
  const ox = ((b.x0 + b.x1) * UNIT) / 2;
  const oz = ((b.z0 + b.z1) * UNIT) / 2;
  const sx = (x: number) => x * UNIT - ox;
  const sz = (z: number) => z * UNIT - oz;
  const base = plinthOf(l.fall);
  const rnd = seededRandom(l.seed);
  const out: PropPart[] = [];

  const hasGround = (level: number, x: number, z: number) => !!all[`floor:${level}:${x}:${z}`] || (level === 0 && !!all[`footing:0:${x}:${z}`]);
  const builtAny = (kind: Placed['kind']) => Object.values(frame).some((p) => p.kind === kind);
  const draftHas = (kind: Placed['kind']) => Object.values(draft).some((p) => p.kind === kind);
  const wallLookOn = (level: number): BuildingPart['look'] => {
    const sample = Object.values(all).find((p) => p.kind === 'wall' && p.level === level) ?? Object.values(all).find((p) => p.kind === 'wall');
    return sample ? lookOf(sample, l) : FALLBACK_LOOK;
  };

  // Pegs and string while footings remain unbuilt.
  if (draftHas('footing')) {
    const [w, d] = [(b.x1 - b.x0) * UNIT, (b.z1 - b.z0) * UNIT];
    for (const [a, c] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const)
      out.push({ ...cyl((a * w) / 2, 0, (c * d) / 2, 0.08, l.fall + 0.72, PEG), line: true });
    const line = (x: number, z: number, lw: number, ld: number): PropPart => ({ ...box(x, l.fall + 0.58, z, lw, 0.03, ld, STRING), line: true });
    out.push(line(0, -d / 2, w, 0.03), line(0, d / 2, w, 0.03), line(-w / 2, 0, 0.03, d), line(w / 2, 0, 0.03, d));
  }

  // Footings.
  for (const p of Object.values(frame)) {
    if (p.kind !== 'footing') continue;
    const look = lookOf(p, l);
    const [px, pz] = [sx(p.x + 0.5), sz(p.z + 0.5)];
    if (look.style === 'posts') {
      for (const [a, c] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ] as const)
        out.push(cyl(px + a * 0.56, 0, pz + c * 0.56, 0.16, base - 0.1, look.c));
    } else {
      out.push(box(px, 0, pz, UNIT + 0.02, base, UNIT + 0.02, look.c));
    }
  }

  // Floors.
  for (const p of Object.values(frame)) {
    if (p.kind !== 'floor') continue;
    const look = lookOf(p, l);
    const thick = p.level ? 0.16 : 0.1;
    out.push(box(sx(p.x + 0.5), base + p.level * STOREY - thick, sz(p.z + 0.5), UNIT, thick, UNIT, look.c));
  }

  // Posts.
  for (const p of Object.values(frame)) {
    if (p.kind !== 'post') continue;
    const look = lookOf(p, l);
    out.push(box(sx(p.x), base + p.level * STOREY, sz(p.z), 0.22, STOREY, 0.22, look.c));
  }

  // Beams.
  for (const p of Object.values(frame)) {
    if (p.kind !== 'beam') continue;
    const look = lookOf(p, l);
    const flat = p.axis === 'x';
    const [cx, cz] = flat ? [sx(p.x + 0.5), sz(p.z)] : [sx(p.x), sz(p.z + 0.5)];
    out.push(box(cx, base + p.level * STOREY + STOREY - 0.22, cz, flat ? UNIT : 0.22, 0.22, flat ? 0.22 : UNIT, look.c));
  }

  // Walls and low walls.
  const extEdges = new Set<string>();
  const exteriorCorners = new Set<string>();
  for (const p of Object.values(frame)) {
    if (p.kind !== 'wall' && p.kind !== 'low') continue;
    const look = lookOf(p, l);
    const flat = p.axis === 'x';
    const y0 = base + p.level * STOREY;
    const [[ax, az], [bx, bz]] = besideEdge(p.x, p.z, p.axis ?? 'x') as [[number, number], [number, number]];
    const aIn = hasGround(p.level, ax, az);
    const bIn = hasGround(p.level, bx, bz);
    const isExt = aIn !== bIn;
    const extSide: HouseSide | null = !isExt ? null : flat ? (aIn ? 's' : 'n') : aIn ? 'e' : 'w';
    const thick = p.kind === 'low' ? 0.18 : isExt ? THICK : THIN;
    const inward = extSide ? ((extSide === 'n' || extSide === 'w' ? 1 : -1) * thick) / 2 : 0;
    const fx = flat ? sx(p.x + 0.5) : sx(p.x);
    const fz = flat ? sz(p.z) : sz(p.z + 0.5);
    const cx = flat ? fx : fx + inward;
    const cz = flat ? fz + inward : fz;
    if (p.kind === 'low') {
      out.push(box(cx, y0, cz, flat ? UNIT : thick, 1.0, flat ? thick : UNIT, look.c));
      out.push(box(cx, y0 + 1.0, cz, flat ? UNIT + 0.04 : thick + 0.06, 0.08, flat ? thick + 0.06 : UNIT + 0.04, look.trim ?? shade(look.c, -0.2)));
      continue;
    }
    const wallH = STOREY - 0.16;
    out.push(...wallSegment(cx, cz, fx, fz, y0, flat, thick, wallH, p, look, l, extSide));
    if (extSide) {
      out.push(...skin(fx, fz, y0, extSide, p, look, rnd));
      extEdges.add(`${p.level}:${p.x}:${p.z}:${p.axis}`);
      exteriorCorners.add(`${p.level}:${p.x}:${p.z}:${p.part}`);
      exteriorCorners.add(`${p.level}:${p.x + (flat ? 1 : 0)}:${p.z + (flat ? 0 : 1)}:${p.part}`);
      if (p.level === 0 && p.opening === 'door') {
        const at = wallPlacer(fx, fz, 0, extSide);
        const steps = Math.max(1, Math.ceil(base / 0.22) - 1);
        for (let i = 0; i < steps; i++) out.push(at(0, 0, 1.35, (base * (steps - i)) / (steps + 1), 0.36 + i * 0.3, '#b9b2a6'));
      }
    }
  }
  // Subtle trim caps only at real outer corners where two perpendicular exterior walls meet.
  for (const key of exteriorCorners) {
    const [lvl, xStr, zStr, partId] = key.split(':');
    const [level, gx, gz] = [Number(lvl), Number(xStr), Number(zStr)];
    const hasX = extEdges.has(`${level}:${gx}:${gz}:x`) || extEdges.has(`${level}:${gx - 1}:${gz}:x`);
    const hasZ = extEdges.has(`${level}:${gx}:${gz}:z`) || extEdges.has(`${level}:${gx}:${gz - 1}:z`);
    if (!hasX || !hasZ) continue;
    const baseLook = l.part(partId)?.look ?? FALLBACK_LOOK;
    out.push(box(sx(gx), base + level * STOREY, sz(gz), 0.26, STOREY - 0.16, 0.26, baseLook.trim ?? shade(baseLook.c, -0.2)));
  }

  // Stairs.
  for (const p of Object.values(frame)) {
    if (p.kind !== 'stairs') continue;
    const look = lookOf(p, l);
    const y0 = base + p.level * STOREY;
    const steps = 10;
    const to = p.to ?? 'n';
    const [dx, dz] = to === 'n' ? [0, -1] : to === 's' ? [0, 1] : to === 'e' ? [1, 0] : [-1, 0];
    const run = FLIGHT * UNIT;
    const treadD = run / steps;
    const rise = STOREY / steps;
    const startX = sx(p.x + 0.5) - dx * (UNIT / 2);
    const startZ = sz(p.z + 0.5) - dz * (UNIT / 2);
    for (let i = 0; i < steps; i++) {
      const dist = (i + 0.5) * treadD;
      const cx = startX + dx * dist;
      const cz = startZ + dz * dist;
      const stepH = (i + 1) * rise;
      out.push(box(cx, y0 + i * rise, cz, dx ? treadD : UNIT - 0.22, rise, dz ? treadD : UNIT - 0.22, i % 2 ? look.c : shade(look.c, -0.07)));
      // Solid riser support under every other step keeps the flight visually grounded.
      if (i > 0 && i % 2 === 1)
        out.push(box(cx, y0, cz, dx ? treadD * 0.6 : UNIT - 0.3, stepH - rise, dz ? treadD * 0.6 : UNIT - 0.3, shade(look.c, -0.22)));
    }
  }

  // Ladders.
  for (const p of Object.values(frame)) {
    if (p.kind !== 'ladder') continue;
    const look = lookOf(p, l);
    const y0 = base + p.level * STOREY;
    const flat = p.axis === 'x';
    const [cx, cz] = flat ? [sx(p.x + 0.5), sz(p.z)] : [sx(p.x), sz(p.z + 0.5)];
    for (const s of [-0.24, 0.24]) out.push(box(flat ? cx + s : cx, y0, flat ? cz : cz + s, 0.06, STOREY + 0.15, 0.06, shade(look.c, -0.15)));
    for (let i = 0; i < 9; i++) out.push(box(cx, y0 + 0.22 + i * 0.3, cz, flat ? 0.54 : 0.05, 0.045, flat ? 0.05 : 0.54, look.c));
  }

  // Roofs.
  const { used, blocks } = completeGables(frame, all);
  let maxRoofTop = base + b.storeys * STOREY;
  for (const g of blocks) {
    const over = l.part(g.part)?.look ?? FALLBACK_LOOK;
    const c = g.c ?? over.c;
    const [w, d] = [(g.x1 - g.x0) * UNIT, (g.z1 - g.z0) * UNIT];
    const [cx, cz] = [sx((g.x0 + g.x1) / 2), sz((g.z0 + g.z1) / 2)];
    const top = base + g.level * STOREY;
    const depth = g.along === 'x' ? d : w;
    const rise = riseOf(depth, over.style);
    const thick = over.style === 'thatch' ? 0.46 : 0.18;
    const across = g.along === 'z';
    out.push({
      s: 'gable',
      x: cx,
      y: top - 0.05,
      z: cz,
      w: across ? w + EAVES * 2 : w + 0.2,
      h: rise + thick,
      d: across ? d + 0.2 : d + EAVES * 2,
      c,
      ...(across ? { across: true } : {}),
    });
    const wall = wallLookOn(g.level - 1);
    const endC = wall.style === 'stone' || wall.style === 'brick' || wall.style === 'panel' ? wall.c : shade(wall.c, -0.05);
    for (const s of [-1, 1]) {
      out.push({
        s: 'gable',
        x: across ? cx : cx + s * (w / 2 + 0.06),
        y: top - 0.05,
        z: across ? cz + s * (d / 2 + 0.06) : cz,
        w: across ? w - 0.1 : 0.08,
        h: Math.max(0.2, rise - 0.12),
        d: across ? 0.08 : d - 0.1,
        c: endC,
        ...(across ? { across: true } : {}),
      });
    }
    out.push(
      box(
        cx,
        top + rise + thick - 0.14,
        cz,
        across ? (over.style === 'thatch' ? 0.56 : 0.3) : w + 0.3,
        0.18,
        across ? d + 0.3 : over.style === 'thatch' ? 0.56 : 0.3,
        shade(c, -0.2),
      ),
    );
    maxRoofTop = Math.max(maxRoofTop, top + rise + thick);
  }
  const partialRoofs = draftHas('roof') && builtAny('roof');
  for (const [id, p] of Object.entries(frame)) {
    if (p.kind !== 'roof' || used.has(id)) continue;
    const look = lookOf(p, l);
    const top = base + p.level * STOREY;
    const [px, pz] = [sx(p.x + 0.5), sz(p.z + 0.5)];
    if (p.step === undefined || !p.to) {
      out.push(box(px, top - 0.06, pz, UNIT + 0.08, 0.2, UNIT + 0.08, look.c));
      maxRoofTop = Math.max(maxRoofTop, top + 0.14);
      continue;
    }
    const slope = Math.min(0.65, look.style === 'thatch' ? 0.62 : look.style === 'panel' ? 0.18 : look.style === 'sheet' ? 0.34 : 0.48);
    const yLow = top - 0.05 + p.step * slope;
    const rows = 4;
    const [dx, dz] = p.to === 'n' ? [0, -1] : p.to === 's' ? [0, 1] : p.to === 'e' ? [1, 0] : [-1, 0];
    if (partialRoofs) out.push(limb(px - (dx * UNIT) / 2, yLow, pz - (dz * UNIT) / 2, dx * UNIT, slope, dz * UNIT, 0.1, '#b98d5e', 1));
    for (let i = 0; i < rows; i++) {
      const f = (i + 0.5) / rows - 0.5;
      const rx = px + dx * f * UNIT;
      const rz = pz + dz * f * UNIT;
      const ry = yLow + ((i + 0.5) / rows) * slope;
      const span = UNIT / rows + 0.05;
      out.push(
        box(
          rx,
          ry,
          rz,
          dx ? span : UNIT + (p.step === 0 ? 0.06 : 0),
          0.15,
          dz ? span : UNIT + (p.step === 0 ? 0.06 : 0),
          shade(look.c, i % 2 ? 0 : -0.07),
        ),
      );
    }
    maxRoofTop = Math.max(maxRoofTop, yLow + slope + 0.15);
  }

  // Optional house-wide fittings once completed.
  if (l.fittings?.gutter?.done) {
    const gc = l.part(l.fittings.gutter.part)?.look.c ?? '#5d666d';
    const [w, d] = [(b.x1 - b.x0) * UNIT, (b.z1 - b.z0) * UNIT];
    const eavesY = base + b.storeys * STOREY;
    for (const s of [-1, 1]) {
      out.push(box(0, eavesY - 0.14, s * (d / 2 + EAVES + 0.04), w + 0.3, 0.13, 0.14, gc));
      out.push(box(w / 2 - 0.12, eavesY - 0.3, s * (d / 2 + EAVES / 2 + 0.05), 0.11, 0.11, EAVES + 0.1, gc));
      out.push({ ...box(w / 2 - 0.12, 0.12, s * (d / 2 + 0.12), 0.11, Math.max(0.5, eavesY - 0.4), 0.11, gc), line: true });
    }
  }
  if (l.fittings?.chimney?.done) {
    const look = l.part(l.fittings.chimney.part)?.look ?? { style: 'brick', c: '#a45c46', trim: '#7f4634' };
    const x = sx(b.x0);
    const high = maxRoofTop + 0.7;
    out.push(
      box(x - 0.45, 0, 0, 0.78, base + 1.4, 1.4, look.c),
      box(x - 0.42, base + 1.4, 0, 0.64, Math.max(0.5, high - base - 1.4), 0.76, shade(look.c, 0.04)),
      box(x - 0.42, high, 0, 0.82, 0.16, 0.94, look.trim ?? shade(look.c, -0.2)),
    );
  }
  return out;
}

/** Building material as it lies there: how much of a heap one of each is, and what it looks like. */
type Heap = (n: number, rnd: () => number) => PropPart[];
const HEAPS: readonly [tag: string, heap: Heap][] = [
  ['material:brick', (n) => stack(n / 3, 4, (i, y) => box(((i % 2) - 0.5) * 0.62, y, (Math.floor(i / 2) - 0.5) * 0.62, 0.56, 0.4, 0.56, i % 3 ? '#b8684f' : '#ad5f48'))],
  ['material:mortar', (n) => stack(n / 2, 3, (i, y) => box(((i % 3) - 1) * 0.5, y, i % 2 ? 0.06 : -0.06, 0.46, 0.17, 0.72, i % 2 ? '#cfc9ba' : '#c2bbaa'))],
  ['material:stone', (n, r) => stack(n, 6, (i, y) => box((r() - 0.5) * (1.4 - y), y * 0.8, (r() - 0.5) * (1.2 - y), 0.5, 0.34, 0.42, shade('#a09a8e', (r() - 0.5) * 0.2)))],
  ['material:beam', (n) => stack(n / 3, 4, (i, y) => box(0, y, ((i % 4) - 1.5) * 0.26, 2.6, 0.2, 0.2, i % 2 ? '#c59d6c' : '#b98d5e'))],
  ['material:wood', (n) => stack(n / 8, 1, (i, y) => box(0, y, 0, 2.5, 0.16, 0.8, i % 2 ? '#d3b07f' : '#c6a06c'))],
  ['material:log', (n) => stack(n / 4, 3, (i, y) => box(0, y, ((i % 3) - 1) * 0.34, 2.2, 0.3, 0.3, i % 2 ? '#7d5c3d' : '#8d6844'))],
  ['material:tile', (n) => stack(n / 2, 4, (i, y) => box(((i % 2) - 0.5) * 0.56, y, (Math.floor(i / 2) - 0.5) * 0.44, 0.5, 0.36, 0.36, i % 2 ? '#a9553f' : '#b26049'))],
  ['material:sheet', (n) => stack(n / 6, 1, (i, y) => box(0, y, 0, 2, 0.08, 0.95, i % 2 ? '#9aa1a7' : '#8c9298'))],
  ['material:hull', (n) => stack(n / 4, 1, (i, y) => box(0, y, 0, 1.6, 0.14, 1.1, i % 2 ? '#cfd5d8' : '#bcc4c9'))],
  ['material:straw', (n) => stack(n / 3, 3, (i, y) => box(((i % 3) - 1) * 0.72, y, 0, 0.66, 0.42, 0.9, i % 2 ? '#dcc06d' : '#d0b25c'))],
  ['material:stick', (n) => stack(n / 6, 3, (i, y) => box(0, y, ((i % 3) - 1) * 0.36, 1.7, 0.24, 0.3, i % 2 ? '#7a6148' : '#8b7156'))],
  ['material:daub', (n) => [cyl(0, 0, 0, Math.min(1.9, 0.7 + n * 0.07), Math.min(0.9, 0.3 + n * 0.03), '#9b7c57', 0.3)]],
  ['material:glass', () => [box(0, 0, 0, 1.3, 0.1, 0.5, '#8d6844'), box(0, 0.1, 0.05, 1.2, 1.1, 0.12, '#a9c8d6')]],
  ['material:metal', (n) => stack(n / 4, 4, (i, y) => box(0, y, ((i % 4) - 1.5) * 0.18, 2.2, 0.12, 0.12, i % 2 ? '#7d868d' : '#b87a4b'))],
]; // prettier-ignore
function stack(n: number, row: number, one: (i: number, y: number) => PropPart): PropPart[] {
  const out: PropPart[] = [];
  let [y, high] = [0, 0];
  for (let i = 0; i < Math.min(24, Math.max(1, Math.ceil(n))); i++) {
    if (i && i % row === 0) y += high;
    const p = one(i, y);
    high = p.h;
    out.push(p);
  }
  return out;
}
/** The heaps beside a house, one for each kind of thing lying there. */
export function heapsOf(stock: Readonly<Record<string, number>>, tagsOf: (item: string) => readonly string[], seed: number): PropPart[][] {
  const rnd = seededRandom(seed);
  return HEAPS.flatMap(([tag, heap]) => {
    const n = Object.entries(stock).reduce((sum, [id, k]) => sum + (tagsOf(id).includes(tag) ? k : 0), 0);
    return n > 0 ? [heap(n, rnd)] : [];
  });
}

/** Poles and planks along the west side while the walls and the roof go up. */
export function scaffold(size: { d: number; storeys: number }, fall: number): PropPart[] {
  const D = size.d;
  const [pole, plank] = ['#9aa1a7', '#c9a56f'];
  const high = plinthOf(fall) + size.storeys * STOREY;
  const out: PropPart[] = [];
  const n = Math.max(1, Math.round(D / 3));
  for (let i = 0; i <= n; i++) for (const x of [-0.5, 0.5]) out.push({ ...cyl(x, 0, -D / 2 + (i * D) / n, 0.08, high + 0.9, pole), line: true });
  for (let y = 1.7; y < high; y += 2.1) out.push(box(0, y, 0, 0.95, 0.07, D + 0.2, plank), { ...box(-0.5, y + 0.95, 0, 0.05, 0.05, D, pole), line: true }); // prettier-ignore
  return out;
}
/** A plank across two trestles, with a saw left lying on it. */
export const trestles = (): PropPart[] => {
  const wood = '#b98d5e';
  return [
    ...[-0.7, 0.7].flatMap((x) => [box(x, 0.72, 0, 0.1, 0.1, 0.8, wood), ...[-0.32, 0.32].map((z) => limb(x, 0, z * 1.25, 0, 0.74, -z * 0.6, 0.07, wood, 1))]),
    box(0, 0.82, 0, 2.3, 0.06, 0.34, '#d3b07f'),
    box(0.35, 0.88, 0.02, 0.5, 0.03, 0.12, '#aeb8c2'),
    box(0.05, 0.88, 0.02, 0.14, 0.05, 0.13, '#b4473d'),
  ];
}; // prettier-ignore
export const houseSeed = (id: string): number => hashText(`house|${id}`);
