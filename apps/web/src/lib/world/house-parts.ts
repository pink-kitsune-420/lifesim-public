import {
  besideEdge,
  FLIGHT,
  frameBounds,
  frameId,
  HOUSE_UNIT as UNIT,
  STOREY,
  underFlight,
  type ArchitectureMetrics,
  type BuildingPart,
  type ExtraSlot,
  type Fitting,
  type Frame,
  type FurnitureFitTag,
  type House,
  type HouseSide,
  type Placed,
} from '@lifesim/bundled';
import type { LadderSpec } from './house-climb';
import { limb } from './plants';
import { box, cyl, hashText, seededRandom, shade, type PropPart } from './prop-parts';
import type { WorldAABB } from './world-interfaces';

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
  /** House id and open door keys (`${houseId}:${frameId}`) so doors swing open visually when walked through. */
  houseId?: string;
  unfinished?: boolean;
  /** Render glass window panes translucent so furnished interiors show straight through. */
  clearGlass?: boolean;
  openDoors?: ReadonlySet<string>;
  /** Non-standard occupant architecture metrics (omitted for `'standard'` so legacy houses stay bit-for-bit identical). */
  architecture?: ArchitectureMetrics;
  /** Non-standard accepted furniture fits (omitted for `'standard'`). */
  acceptedFits?: readonly FurnitureFitTag[];
}

/** Storey height for a house under its scale tradition (exact `STOREY` for `'standard'`). */
export const houseStorey = (l: Pick<HouseLook, 'architecture'>): number => l.architecture?.storeyHeightM ?? STOREY;
/** Doorway width inside a 1.5 m house wall segment (exact `1.02` for `'standard'`). */
export const houseDoorW = (l: Pick<HouseLook, 'architecture'>): number =>
  l.architecture ? Math.max(0.72, Math.min(1.26, l.architecture.doorWidthM)) : 1.02;
/** Doorway height inside a house wall of height `wallH` (exact `Math.min(2.14, wallH - 0.2)` for `'standard'`). */
export const houseDoorH = (l: Pick<HouseLook, 'architecture'>, wallH: number): number =>
  l.architecture ? Math.min(l.architecture.doorHeightM, wallH - 0.14) : Math.min(2.14, wallH - 0.2);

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

/** Greedily merge integer grid cells `(x, z)` into maximal axis-aligned rectangles (`x1`/`z1` exclusive). */
function mergeRects(cells: readonly { x: number; z: number }[]): { x0: number; x1: number; z0: number; z1: number }[] {
  const key = (x: number, z: number) => `${x}:${z}`;
  const left = new Set(cells.map((c) => key(c.x, c.z)));
  const sorted = [...cells].sort((a, b) => a.z - b.z || a.x - b.x);
  const out: { x0: number; x1: number; z0: number; z1: number }[] = [];
  for (const c of sorted) {
    if (!left.has(key(c.x, c.z))) continue;
    let x1 = c.x + 1;
    while (left.has(key(x1, c.z))) x1++;
    let z1 = c.z + 1;
    outer: for (; ; z1++) {
      for (let x = c.x; x < x1; x++) {
        if (!left.has(key(x, z1))) break outer;
      }
    }
    for (let z = c.z; z < z1; z++) for (let x = c.x; x < x1; x++) left.delete(key(x, z));
    out.push({ x0: c.x, x1, z0: c.z, z1 });
  }
  return out;
}

/** Group sorted numbers into contiguous integer runs `[start, endExclusive)`. */
function contiguousRuns<T>(items: readonly T[], posOf: (item: T) => number): { u0: number; u1: number; items: T[] }[] {
  const sorted = [...items].sort((a, b) => posOf(a) - posOf(b));
  const runs: { u0: number; u1: number; items: T[] }[] = [];
  for (const item of sorted) {
    const u = posOf(item);
    const prev = runs.at(-1);
    if (prev && u === prev.u1) {
      prev.u1 = u + 1;
      prev.items.push(item);
    } else {
      runs.push({ u0: u, u1: u + 1, items: [item] });
    }
  }
  return runs;
}

/** Exterior wall siding/texture across a continuous span of length `spanLen` and height `spanH`, anchored at outer face center `(fx, fz)`. */
function skinSpan(
  fx: number,
  fz: number,
  y0: number,
  spanLen: number,
  spanH: number,
  side: HouseSide,
  look: BuildingPart['look'],
  rnd: () => number,
  storeyH = STOREY,
): PropPart[] {
  if (spanLen < 0.04 || spanH < 0.08) return [];
  const at = wallPlacer(fx, fz, y0, side);
  const { style, c, trim = shade(c, -0.25) } = look;
  const out: PropPart[] = [];
  const area = (spanLen * spanH) / (UNIT * storeyH);
  if (style === 'boards') {
    for (let i = 0; i < 6; i++) {
      const y = 0.46 + i * 0.48;
      if (y < spanH - 0.05) out.push(at(0, y, spanLen, 0.035, 0.03, shade(c, -0.16)));
    }
    return out;
  }
  if (style === 'logs') {
    for (let i = 0; i < 7; i++) {
      const y = 0.02 + i * 0.41;
      if (y < spanH - 0.15) out.push(at(0, y, spanLen, 0.32, 0.08, shade(c, ((i * 7) % 3) * 0.05 - 0.05)));
    }
    return out;
  }
  if (style === 'brick') {
    out.push(at(0, 0, spanLen, Math.min(0.32, spanH), 0.045, shade(c, -0.22)));
    const count = Math.max(0, Math.round(5 * area));
    const usableW = Math.max(0, spanLen - 0.32);
    const maxRow = Math.floor(Math.max(0, spanH - 0.52) / 0.16);
    if (usableW > 0.05 && maxRow >= 0) {
      for (let i = 0; i < count; i++) {
        out.push(
          at((rnd() - 0.5) * usableW, 0.42 + Math.floor(rnd() * (maxRow + 1)) * 0.16, 0.28, 0.095, 0.025, shade(c, rnd() < 0.5 ? -0.12 : 0.12)),
        );
      }
    }
    return out;
  }
  if (style === 'stone') {
    const count = Math.max(0, Math.round(5 * area));
    const usableW = Math.max(0, spanLen - 0.42);
    if (usableW > 0.05) {
      for (let i = 0; i < count; i++) {
        const y = 0.05 + rnd() * Math.max(0, spanH - 0.34);
        out.push(
          at((rnd() - 0.5) * usableW, y, Math.min(spanLen, 0.36 + rnd() * 0.24), Math.min(0.26, spanH - y), 0.035, shade(c, (rnd() - 0.6) * 0.24)),
        );
      }
    }
    return out;
  }
  if (style === 'timbered') {
    const flat = side === 'n' || side === 's';
    const outOff = side === 'n' || side === 'w' ? -0.035 : 0.035;
    out.push(at(0, 0, spanLen, Math.min(0.14, spanH), 0.06, trim));
    if (spanH > 1.46) out.push(at(0, 1.34, spanLen, 0.11, 0.055, trim));
    if (spanH > storeyH - 0.32) out.push(at(0, storeyH - 0.18, spanLen, 0.16, 0.06, trim));
    const posts = Math.floor(spanLen / UNIT);
    for (let i = 1; i <= posts; i++) {
      const u = -spanLen / 2 + i * UNIT;
      if (u < spanLen / 2 - 0.18) out.push(at(u, 0, 0.11, spanH, 0.07, trim));
    }
    if (spanH > 2.2 && spanLen >= 1.2) {
      const way = rnd() < 0.5 ? 1 : -1;
      out.push(
        flat
          ? limb(fx - way * 0.45, y0 + 0.15, fz + outOff, way * 0.45, 1.15, 0, 0.11, trim, 1)
          : limb(fx + outOff, y0 + 0.15, fz - way * 0.45, 0, 1.15, way * 0.45, 0.11, trim, 1),
      );
    }
    return out;
  }
  if (style === 'sheet') {
    const ribs = Math.max(1, Math.floor(spanLen / 0.375));
    const startU = -((ribs - 1) * 0.375) / 2;
    for (let i = 0; i < ribs; i++) out.push(at(startU + i * 0.375, 0, 0.08, spanH, 0.03, shade(c, -0.14)));
    if (spanH > 1.6 && spanLen > 0.9) {
      const pw = Math.min(spanLen - 0.1, 0.55 + rnd() * 0.3);
      const ph = Math.min(spanH - 0.2, 0.9 + rnd() * 0.4);
      out.push(at((rnd() - 0.5) * Math.max(0, spanLen - pw), rnd() * Math.max(0, spanH - ph), pw, ph, 0.04, rnd() < 0.5 ? trim : shade(c, 0.14)));
    }
    return out;
  }
  if (style === 'panel') {
    if (spanH > 0.98) out.push(at(0, 0.86, spanLen, 0.11, 0.03, trim));
    if (spanH > 1.98) out.push(at(0, 1.9, spanLen, 0.04, 0.025, shade(c, -0.18)));
    const seams = Math.floor(spanLen / UNIT);
    for (let i = 1; i <= seams; i++) {
      const u = -spanLen / 2 + i * UNIT;
      if (u < spanLen / 2 - 0.15) out.push(at(u, 0, 0.045, spanH, 0.03, shade(c, -0.24)));
    }
    return out;
  }
  if (style === 'curtain') {
    // Unitized skyscraper glazing with dark anodized aluminum vertical mullions & horizontal spandrel bands.
    out.push(at(0, 0, spanLen, Math.min(0.46, spanH), 0.05, trim));
    if (spanH > 2.2) out.push(at(0, spanH - 0.36, spanLen, 0.36, 0.05, trim));
    if (spanH > 1.3) out.push(at(0, 1.15, spanLen, 0.08, 0.045, trim));
    const bays = Math.max(1, Math.round(spanLen / 1.5));
    for (let i = 0; i <= bays; i++) {
      const u = -spanLen / 2 + (i * spanLen) / bays;
      out.push(at(u, 0, 0.085, spanH, 0.06, trim));
    }
    return out;
  }
  if (style === 'battlement') {
    // Heavy dressed ashlar stone courses with projecting parapet stringcourse.
    const count = Math.max(1, Math.round(6 * area));
    const usableW = Math.max(0.1, spanLen - 0.36);
    for (let i = 0; i < count; i++) {
      const y = 0.08 + rnd() * Math.max(0.1, spanH - 0.38);
      out.push(
        at((rnd() - 0.5) * usableW, y, Math.min(spanLen, 0.42 + rnd() * 0.28), Math.min(0.3, spanH - y), 0.04, shade(c, (rnd() - 0.5) * 0.18)),
      );
    }
    out.push(at(0, Math.max(0.1, spanH - 0.18), spanLen, 0.16, 0.08, trim));
    return out;
  }
  if (style === 'industrial') {
    // Warm brick dado lower wall, corrugated steel upper siding & high clerestory window band.
    const dado = Math.min(1.08, spanH);
    out.push(at(0, 0, spanLen, dado, 0.05, c));
    if (spanH > dado + 0.12) {
      out.push(at(0, dado, spanLen, 0.08, 0.07, '#bfc4c9'));
      out.push(at(0, dado + 0.08, spanLen, spanH - dado - 0.08, 0.035, trim));
      const ribs = Math.max(1, Math.floor(spanLen / 0.42));
      for (let i = 0; i < ribs; i++) {
        const u = -spanLen / 2 + ((i + 0.5) * spanLen) / ribs;
        out.push(at(u, dado + 0.1, 0.06, spanH - dado - 0.12, 0.048, shade(trim, -0.15)));
      }
    }
    if (spanH > 2.65) out.push(at(0, 2.08, Math.max(0.2, spanLen - 0.16), 0.48, 0.06, '#a5cde0'));
    return out;
  }
  if (style === 'caisson') {
    out.push(at(0, 0, spanLen, Math.min(0.22, spanH), 0.055, trim));
    return out;
  }
  if (style === 'adobe') {
    out.push(at(0, 0, spanLen, Math.min(0.28, spanH), 0.045, trim));
    const courses = Math.max(1, Math.round(spanH / 0.45));
    for (let i = 1; i < courses; i++) {
      out.push(at(0, (i * spanH) / courses, spanLen, 0.03, 0.025, shade(c, -0.14)));
    }
    return out;
  }
  if (style === 'brass') {
    out.push(at(0, 0, spanLen, Math.min(0.24, spanH), 0.05, trim));
    if (spanH > 1.2) out.push(at(0, spanH * 0.52, spanLen, 0.08, 0.05, trim));
    const seams = Math.max(1, Math.floor(spanLen / 1.1));
    for (let i = 0; i <= seams; i++) {
      const u = -spanLen / 2 + (i * spanLen) / seams;
      out.push(at(u, 0, 0.075, spanH, 0.055, trim));
      if (spanH > 1.6) {
        out.push(at(u, 0.5, 0.11, 0.06, 0.065, shade(c, 0.2)));
        out.push(at(u, spanH - 0.5, 0.11, 0.06, 0.065, shade(c, 0.2)));
      }
    }
    return out;
  }
  if (style === 'rune') {
    out.push(at(0, 0, spanLen, Math.min(0.24, spanH), 0.05, shade(c, -0.2)));
    if (spanH > 1.4) out.push(at(0, spanH * 0.48, Math.max(0.2, spanLen - 0.16), 0.055, 0.045, trim, true));
    const pillars = Math.max(1, Math.round(spanLen / 1.8));
    for (let i = 1; i < pillars; i++) {
      const u = -spanLen / 2 + (i * spanLen) / pillars;
      out.push(at(u, 0.24, 0.08, Math.max(0.2, spanH - 0.48), 0.05, shade(c, -0.18)));
    }
    return out;
  }
  if (style === 'launchpad') {
    out.push(at(0, 0, spanLen, Math.min(0.32, spanH), 0.055, '#2b2d30'));
    const stripes = Math.max(2, Math.floor(spanLen / 0.65));
    for (let i = 0; i < stripes; i++) {
      if (i % 2 !== 0) continue;
      const u = -spanLen / 2 + ((i + 0.5) * spanLen) / stripes;
      out.push(at(u, 0.06, spanLen / stripes - 0.04, 0.18, 0.065, trim));
    }
    return out;
  }
  if (style === 'dome') {
    out.push(at(0, 0, spanLen, Math.min(0.24, spanH), 0.05, trim));
    if (spanH > 1.8) out.push(at(0, spanH - 0.22, spanLen, 0.16, 0.05, trim));
    const ribs = Math.max(1, Math.floor(spanLen / 1.2));
    for (let i = 0; i <= ribs; i++) {
      const u = -spanLen / 2 + (i * spanLen) / ribs;
      out.push(at(u, 0.22, 0.08, Math.max(0.2, spanH - 0.44), 0.055, shade(trim, -0.12)));
    }
    if (spanH > 1.6 && spanLen >= 1.2) {
      out.push(at(0, spanH * 0.54, 0.52, 0.36, 0.055, trim));
      out.push(at(0, spanH * 0.58, 0.38, 0.26, 0.065, '#8fd0eb'));
    }
    return out;
  }
  if (style === 'portal') {
    out.push(at(0, 0, spanLen, Math.min(0.28, spanH), 0.055, shade(c, -0.22)));
    const pilasters = Math.max(1, Math.round(spanLen / 1.5));
    for (let i = 0; i <= pilasters; i++) {
      const u = -spanLen / 2 + (i * spanLen) / pilasters;
      out.push(at(u, 0.2, 0.14, Math.max(0.2, spanH - 0.32), 0.07, '#c89b4b'));
    }
    if (spanH > 1.3) {
      out.push(at(0, spanH * 0.42, Math.max(0.2, spanLen - 0.28), 0.09, 0.06, trim, true));
      out.push(at(0, spanH * 0.72, Math.max(0.2, spanLen - 0.36), 0.08, 0.06, '#a884f5', true));
    }
    return out;
  }
  return [];
}

/** Width of an opening inside a 1.5 m wall segment. */
const openingWidth = (opening: NonNullable<Placed['opening']>): number => (opening === 'door' ? 1.02 : opening === 'wide' ? 1.24 : 0.96);

/** Draw only the opening region (lintel, sill, trim, glass/shutters/boards, door leaf, steps). Side piers merge into adjacent walls. */
function openingParts(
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
  rnd: () => number,
): PropPart[] {
  const seg = (v: number, len: number, h: number, c = look.c): PropPart =>
    flat ? box(cx, y0 + v, cz, len, h, thick, c) : box(cx, y0 + v, cz, thick, h, len, c);
  const openW = p.opening === 'door' ? houseDoorW(l) : openingWidth(p.opening!);
  const trim = look.trim ?? shade(look.c, 0.25);
  const lit = l.light === 'lamp' ? LIT : l.light === 'candle' ? CANDLE : null;
  if (p.opening === 'door') {
    const openH = houseDoorH(l, high);
    const parts: PropPart[] = [
      seg(openH, openW, high - openH),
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
      const doorKey = l.houseId ? `${l.houseId}:${frameId(p)}` : '';
      const isOpen = !!l.unfinished || (!!doorKey && !!l.openDoors?.has(doorKey));
      if (isOpen) {
        // Swing the door leaf inward on its left jamb so the doorway is visibly open to walk through.
        const inward = extSide === 'n' || extSide === 'w' ? 1 : -1;
        parts.push(
          flat
            ? box(cx - openW / 2 + 0.05, y0 + 0.02, cz + inward * (openW / 2 - 0.04), 0.06, openH - 0.04, openW - 0.08, leaf)
            : box(cx + inward * (openW / 2 - 0.04), y0 + 0.02, cz - openW / 2 + 0.05, openW - 0.08, openH - 0.04, 0.06, leaf),
        );
      } else {
        const at = wallPlacer(fx, fz, y0, extSide);
        parts.push(
          flat ? box(cx, y0 + 0.02, cz, openW - 0.04, openH - 0.04, 0.06, leaf) : box(cx, y0 + 0.02, cz, 0.06, openH - 0.04, openW - 0.04, leaf),
          at(0.36, 1.0, 0.07, 0.07, 0.05, '#d6b25a'),
        );
      }
    }
    return parts;
  }

  const sill = l.architecture ? Math.min(0.88, Math.max(0.5, high * 0.3)) : 0.88;
  const openH = l.architecture ? Math.min(1.24, Math.max(0.65, high - sill - 0.22)) : 1.24;
  const parts: PropPart[] = [seg(0, openW, sill), seg(sill + openH, openW, Math.max(0.1, high - sill - openH))];
  if (extSide) parts.push(...skinSpan(fx, fz, y0, openW, sill, extSide, look, rnd, houseStorey(l)));
  const seeThrough = !!l.clearGlass && l.windows === 'glass';
  const glassC = seeThrough ? (lit ? '#ffe8b0' : '#7ea8c4') : (lit ?? (l.windows === 'glass' ? GLASS : '#3b3129'));
  if (extSide && l.windows === 'boards') {
    const at = wallPlacer(fx, fz, y0, extSide);
    parts.push(...[0, 1, 2].map((i) => at(0, sill + 0.1 + i * 0.4, openW + 0.18, 0.24, 0.05, shade('#9c7a52', i * 0.07 - 0.07))));
  } else {
    const pane = flat
      ? box(cx, y0 + sill, cz, openW, openH, 0.045, glassC, seeThrough ? undefined : !!lit || undefined)
      : box(cx, y0 + sill, cz, 0.045, openH, openW, glassC, seeThrough ? undefined : !!lit || undefined);
    if (seeThrough) pane.glass = true;
    parts.push(
      pane,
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

/** Merge built rectangular gable slices (including half-built roofs) into smooth gable prisms. */
function completeGables(
  frame: Frame,
  all: Frame,
): {
  used: Set<string>;
  blocks: {
    level: number;
    x0: number;
    x1: number;
    z0: number;
    z1: number;
    along: 'x' | 'z';
    part: string;
    c?: string;
    openA?: boolean;
    openB?: boolean;
  }[];
} {
  const used = new Set<string>();
  const blocks: {
    level: number;
    x0: number;
    x1: number;
    z0: number;
    z1: number;
    along: 'x' | 'z';
    part: string;
    c?: string;
    openA?: boolean;
    openB?: boolean;
  }[] = [];
  const allRoofs = Object.entries(all).filter(([, p]) => p.kind === 'roof' && p.step !== undefined);
  const byLevel = new Map<number, [string, Placed][]>();
  for (const e of allRoofs) {
    const list = byLevel.get(e[1].level) ?? [];
    list.push(e);
    byLevel.set(e[1].level, list);
  }
  for (const [level, allList] of byLevel) {
    if (!allList.length) continue;
    const along: 'x' | 'z' = allList.every(([, p]) => p.to === 'n' || p.to === 's')
      ? 'x'
      : allList.every(([, p]) => p.to === 'e' || p.to === 'w')
        ? 'z'
        : 'x';
    if (!allList.every(([, p]) => (along === 'x' ? p.to === 'n' || p.to === 's' : p.to === 'e' || p.to === 'w'))) continue;
    const bySlice = new Map<number, [string, Placed][]>();
    for (const e of allList) {
      const s = along === 'x' ? e[1].x : e[1].z;
      const list = bySlice.get(s) ?? [];
      list.push(e);
      bySlice.set(s, list);
    }
    const sliceCoords = [...bySlice.keys()].sort((a, b) => a - b);
    const sliceSet = new Set(sliceCoords);
    interface CompleteSlice {
      s: number;
      c0: number;
      c1: number;
      part: string;
      c?: string;
      ids: string[];
    }
    const complete: CompleteSlice[] = [];
    for (const s of sliceCoords) {
      const entries = bySlice.get(s)!;
      if (entries.length < 2) continue;
      const cs = entries.map(([, p]) => (along === 'x' ? p.z : p.x)).sort((a, b) => a - b);
      const [c0, c1] = [cs[0]!, cs.at(-1)! + 1];
      if (c1 - c0 !== entries.length) continue;
      const firstBuilt = frame[entries[0]![0]];
      if (!firstBuilt) continue;
      const ok = entries.every(([id]) => {
        const bp = frame[id];
        return bp && bp.part === firstBuilt.part && bp.c === firstBuilt.c;
      });
      if (!ok) continue;
      complete.push({
        s,
        c0,
        c1,
        part: firstBuilt.part,
        ...(firstBuilt.c ? { c: firstBuilt.c } : {}),
        ids: entries.map(([id]) => id),
      });
    }
    const merged: CompleteSlice[][] = [];
    for (const sl of complete) {
      const prev = merged.at(-1);
      const last = prev?.at(-1);
      if (prev && last && sl.s === last.s + 1 && sl.c0 === last.c0 && sl.c1 === last.c1 && sl.part === last.part && sl.c === last.c) {
        prev.push(sl);
      } else {
        merged.push([sl]);
      }
    }
    for (const run of merged) {
      const first = run[0]!;
      const last = run.at(-1)!;
      const s0 = first.s;
      const s1 = last.s + 1;
      blocks.push({
        level,
        x0: along === 'x' ? s0 : first.c0,
        x1: along === 'x' ? s1 : first.c1,
        z0: along === 'x' ? first.c0 : s0,
        z1: along === 'x' ? first.c1 : s1,
        along,
        part: first.part,
        ...(first.c ? { c: first.c } : {}),
        openA: sliceSet.has(s0 - 1),
        openB: sliceSet.has(s1),
      });
      for (const sl of run) for (const id of sl.ids) used.add(id);
    }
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
  const storeyH = houseStorey(l);
  const rnd = seededRandom(l.seed);
  const out: PropPart[] = [];
  const push = (houseLayer: NonNullable<PropPart['houseLayer']>, ...ps: PropPart[]) => {
    for (const p of ps) out.push({ ...p, houseLayer });
  };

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

  // Footings (merge solid slabs into continuous plinth rectangles; keep pier posts individual).
  // Lower covered footings by the ground-floor thickness so wood floorboards never z-fight the plinth.
  const footingGroups = new Map<string, { part: string; c?: string; covered: boolean; cells: { x: number; z: number }[] }>();
  for (const p of Object.values(frame)) {
    if (p.kind !== 'footing') continue;
    const look = lookOf(p, l);
    if (look.style === 'posts') {
      const [px, pz] = [sx(p.x + 0.5), sz(p.z + 0.5)];
      for (const [a, c] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ] as const)
        push({ level: 0, role: 'base' }, cyl(px + a * 0.56, 0, pz + c * 0.56, 0.16, base - 0.1, look.c));
      continue;
    }
    const covered = !!frame[`floor:0:${p.x}:${p.z}`];
    const key = `${p.part}|${p.c ?? ''}|${covered ? 1 : 0}`;
    const g = footingGroups.get(key) ?? { part: p.part, ...(p.c ? { c: p.c } : {}), covered, cells: [] };
    g.cells.push({ x: p.x, z: p.z });
    footingGroups.set(key, g);
  }
  for (const g of footingGroups.values()) {
    const look = lookOf({ kind: 'footing', level: 0, x: 0, z: 0, part: g.part, ...(g.c ? { c: g.c } : {}) }, l);
    const h = g.covered ? Math.max(0.05, base - 0.1) : base;
    for (const r of mergeRects(g.cells)) {
      push(
        { level: 0, role: 'base' },
        box(sx((r.x0 + r.x1) / 2), 0, sz((r.z0 + r.z1) / 2), (r.x1 - r.x0) * UNIT + 0.02, h, (r.z1 - r.z0) * UNIT + 0.02, look.c),
      );
    }
  }

  // Floors (merge same-level, same-material, same-paint rectangles to remove 1.5 m seams).
  const floorGroups = new Map<string, { level: number; part: string; c?: string; cells: { x: number; z: number }[] }>();
  for (const p of Object.values(frame)) {
    if (p.kind !== 'floor') continue;
    const key = `${p.level}|${p.part}|${p.c ?? ''}`;
    const g = floorGroups.get(key) ?? { level: p.level, part: p.part, ...(p.c ? { c: p.c } : {}), cells: [] };
    g.cells.push({ x: p.x, z: p.z });
    floorGroups.set(key, g);
  }
  for (const g of floorGroups.values()) {
    const look = lookOf({ kind: 'floor', level: g.level, x: 0, z: 0, part: g.part, ...(g.c ? { c: g.c } : {}) }, l);
    const thick = g.level ? 0.16 : 0.1;
    for (const r of mergeRects(g.cells)) {
      push(
        { level: g.level, role: g.level === 0 ? 'base' : 'floor' },
        box(
          sx((r.x0 + r.x1) / 2),
          base + g.level * storeyH - thick,
          sz((r.z0 + r.z1) / 2),
          (r.x1 - r.x0) * UNIT,
          thick,
          (r.z1 - r.z0) * UNIT,
          look.c,
        ),
      );
    }
  }

  // Posts.
  for (const p of Object.values(frame)) {
    if (p.kind !== 'post') continue;
    const look = lookOf(p, l);
    push({ level: p.level, role: 'wall' }, box(sx(p.x), base + p.level * storeyH, sz(p.z), 0.22, storeyH, 0.22, look.c));
  }

  // Beams (merge contiguous co-linear runs).
  const beamGroups = new Map<string, { level: number; axis: 'x' | 'z'; fixed: number; part: string; c?: string; items: Placed[] }>();
  for (const p of Object.values(frame)) {
    if (p.kind !== 'beam') continue;
    const axis = p.axis ?? 'x';
    const fixed = axis === 'x' ? p.z : p.x;
    const key = `${p.level}|${axis}|${fixed}|${p.part}|${p.c ?? ''}`;
    const g = beamGroups.get(key) ?? { level: p.level, axis, fixed, part: p.part, ...(p.c ? { c: p.c } : {}), items: [] };
    g.items.push(p);
    beamGroups.set(key, g);
  }
  for (const g of beamGroups.values()) {
    const flat = g.axis === 'x';
    const look = lookOf(g.items[0]!, l);
    for (const run of contiguousRuns(g.items, (p) => (flat ? p.x : p.z))) {
      const len = (run.u1 - run.u0) * UNIT;
      const mid = (run.u0 + run.u1) / 2;
      const [cx, cz] = flat ? [sx(mid), sz(g.fixed)] : [sx(g.fixed), sz(mid)];
      push(
        { level: g.level, role: 'wall' },
        box(cx, base + g.level * storeyH + storeyH - 0.22, cz, flat ? len : 0.22, 0.22, flat ? 0.22 : len, look.c),
      );
    }
  }

  // Walls and low walls (merge contiguous co-linear spans seamlessly across solid runs and opening piers).
  const extEdges = new Set<string>();
  const exteriorCorners = new Set<string>();
  interface EdgeGroup {
    kind: 'wall' | 'low';
    level: number;
    axis: 'x' | 'z';
    fixed: number;
    extSide: HouseSide | null;
    part: string;
    c?: string;
    items: Placed[];
  }
  const edgeGroups = new Map<string, EdgeGroup>();
  for (const p of Object.values(frame)) {
    if (p.kind !== 'wall' && p.kind !== 'low') continue;
    const axis = p.axis ?? 'x';
    const flat = axis === 'x';
    const [[ax, az], [bx, bz]] = besideEdge(p.x, p.z, axis) as [[number, number], [number, number]];
    const aIn = hasGround(p.level, ax, az);
    const bIn = hasGround(p.level, bx, bz);
    const isExt = aIn !== bIn;
    const extSide: HouseSide | null = !isExt ? null : flat ? (aIn ? 's' : 'n') : aIn ? 'e' : 'w';
    const fixed = flat ? p.z : p.x;
    const key = `${p.kind}|${p.level}|${axis}|${fixed}|${extSide ?? ''}|${p.part}|${p.c ?? ''}`;
    const g = edgeGroups.get(key) ?? { kind: p.kind, level: p.level, axis, fixed, extSide, part: p.part, ...(p.c ? { c: p.c } : {}), items: [] };
    g.items.push(p);
    edgeGroups.set(key, g);
    if (p.kind === 'wall' && extSide) {
      extEdges.add(`${p.level}:${p.x}:${p.z}:${axis}`);
      exteriorCorners.add(`${p.level}:${p.x}:${p.z}:${p.part}`);
      exteriorCorners.add(`${p.level}:${p.x + (flat ? 1 : 0)}:${p.z + (flat ? 0 : 1)}:${p.part}`);
    }
  }
  for (const g of edgeGroups.values()) {
    const flat = g.axis === 'x';
    const y0 = base + g.level * storeyH;
    const look = lookOf(g.items[0]!, l);
    const thick = g.kind === 'low' ? 0.18 : g.extSide ? THICK : THIN;
    const inward = g.extSide ? ((g.extSide === 'n' || g.extSide === 'w' ? 1 : -1) * thick) / 2 : 0;
    const runs = contiguousRuns(g.items, (p) => (flat ? p.x : p.z));
    const wLayer: NonNullable<PropPart['houseLayer']> = { level: g.level, role: 'wall', ext: !!g.extSide };
    if (g.kind === 'low') {
      for (const run of runs) {
        const len = (run.u1 - run.u0) * UNIT;
        const mid = (run.u0 + run.u1) / 2;
        const fx = flat ? sx(mid) : sx(g.fixed);
        const fz = flat ? sz(g.fixed) : sz(mid);
        const cx = flat ? fx : fx + inward;
        const cz = flat ? fz + inward : fz;
        push(
          wLayer,
          box(cx, y0, cz, flat ? len : thick, 1.0, flat ? thick : len, look.c),
          box(cx, y0 + 1.0, cz, flat ? len + 0.04 : thick + 0.06, 0.08, flat ? thick + 0.06 : len + 0.04, look.trim ?? shade(look.c, -0.2)),
        );
      }
      continue;
    }
    const wallH = storeyH - 0.16;
    const flushSpan = (a: number, b: number) => {
      const len = b - a;
      if (len <= 0.01) return;
      const mid = (a + b) / 2;
      const fx = flat ? mid - ox : sx(g.fixed);
      const fz = flat ? sz(g.fixed) : mid - oz;
      const cx = flat ? fx : fx + inward;
      const cz = flat ? fz + inward : fz;
      push(wLayer, flat ? box(cx, y0, cz, len, wallH, thick, look.c) : box(cx, y0, cz, thick, wallH, len, look.c));
      if (g.extSide) push(wLayer, ...skinSpan(fx, fz, y0, len, wallH, g.extSide, look, rnd, storeyH));
    };
    for (const run of runs) {
      let cursor = run.u0 * UNIT;
      for (const p of run.items) {
        if (!p.opening) continue;
        const u = flat ? p.x : p.z;
        const openW = p.opening === 'door' ? houseDoorW(l) : openingWidth(p.opening);
        const pier = (UNIT - openW) / 2;
        const openA = u * UNIT + pier;
        const openB = (u + 1) * UNIT - pier;
        flushSpan(cursor, openA);
        const fx = flat ? sx(p.x + 0.5) : sx(p.x);
        const fz = flat ? sz(p.z) : sz(p.z + 0.5);
        const cx = flat ? fx : fx + inward;
        const cz = flat ? fz + inward : fz;
        push(wLayer, ...openingParts(cx, cz, fx, fz, y0, flat, thick, wallH, p, look, l, g.extSide, rnd));
        if (g.extSide && p.level === 0 && p.opening === 'door') {
          const at = wallPlacer(fx, fz, 0, g.extSide);
          const steps = Math.max(1, Math.ceil(base / 0.22) - 1);
          for (let i = 0; i < steps; i++)
            push({ level: 0, role: 'base' }, at(0, 0, 1.35, (base * (steps - i)) / (steps + 1), 0.36 + i * 0.3, '#b9b2a6'));
        }
        cursor = openB;
      }
      flushSpan(cursor, run.u1 * UNIT);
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
    push(
      { level, role: 'wall', ext: true },
      box(sx(gx), base + level * storeyH, sz(gz), 0.26, storeyH - 0.16, 0.26, baseLook.trim ?? shade(baseLook.c, -0.2)),
    );
  }

  // Stairs (or smooth sloped ramps with safety curbs for wide-plan / inclusive scale traditions).
  for (const p of Object.values(frame)) {
    if (p.kind !== 'stairs') continue;
    const look = lookOf(p, l);
    const y0 = base + p.level * storeyH;
    const to = p.to ?? 'n';
    const [dx, dz] = to === 'n' ? [0, -1] : to === 's' ? [0, 1] : to === 'e' ? [1, 0] : [-1, 0];
    const run = FLIGHT * UNIT;
    const startX = sx(p.x + 0.5) - dx * (UNIT / 2);
    const startZ = sz(p.z + 0.5) - dz * (UNIT / 2);
    if (l.architecture?.needsRamp) {
      const segs = 12;
      const segLen = run / segs;
      const rise = storeyH / segs;
      const deckW = UNIT - 0.16;
      const curbC = shade(look.c, -0.22);
      for (let i = 0; i < segs; i++) {
        const dist = (i + 0.5) * segLen;
        const cx = startX + dx * dist;
        const cz = startZ + dz * dist;
        const sy = y0 + i * rise;
        push(
          { level: p.level, role: 'stair' },
          box(cx, sy, cz, dx ? segLen + 0.02 : deckW, rise + 0.08, dz ? segLen + 0.02 : deckW, i % 3 === 0 ? shade(look.c, -0.05) : look.c),
        );
        for (const side of [-1, 1]) {
          const ox = dx ? 0 : side * (deckW / 2 - 0.04);
          const oz = dz ? 0 : side * (deckW / 2 - 0.04);
          push(
            { level: p.level, role: 'stair' },
            box(cx + ox, sy + rise, cz + oz, dx ? segLen + 0.02 : 0.08, 0.12, dz ? segLen + 0.02 : 0.08, curbC),
          );
        }
      }
      continue;
    }
    const steps = l.architecture ? Math.max(6, Math.round(storeyH / l.architecture.stairRiserM)) : 10;
    const treadD = run / steps;
    const rise = storeyH / steps;
    for (let i = 0; i < steps; i++) {
      const dist = (i + 0.5) * treadD;
      const cx = startX + dx * dist;
      const cz = startZ + dz * dist;
      const stepH = (i + 1) * rise;
      push(
        { level: p.level, role: 'stair' },
        box(cx, y0 + i * rise, cz, dx ? treadD : UNIT - 0.22, rise, dz ? treadD : UNIT - 0.22, i % 2 ? look.c : shade(look.c, -0.07)),
      );
      // Solid riser support under every other step keeps the flight visually grounded.
      if (i > 0 && i % 2 === 1)
        push(
          { level: p.level, role: 'stair' },
          box(cx, y0, cz, dx ? treadD * 0.6 : UNIT - 0.3, stepH - rise, dz ? treadD * 0.6 : UNIT - 0.3, shade(look.c, -0.22)),
        );
    }
  }

  // Ladders.
  for (const p of Object.values(frame)) {
    if (p.kind !== 'ladder') continue;
    const look = lookOf(p, l);
    const y0 = base + p.level * storeyH;
    const flat = p.axis === 'x';
    const [cx, cz] = flat ? [sx(p.x + 0.5), sz(p.z)] : [sx(p.x), sz(p.z + 0.5)];
    const rungs = l.architecture ? Math.max(6, Math.round(storeyH / 0.3)) : 9;
    const rungStep = l.architecture ? storeyH / (rungs + 1) : 0.3;
    for (const s of [-0.24, 0.24]) out.push(box(flat ? cx + s : cx, y0, flat ? cz : cz + s, 0.06, storeyH + 0.15, 0.06, shade(look.c, -0.15)));
    for (let i = 0; i < rungs; i++)
      out.push(box(cx, y0 + (l.architecture ? (i + 1) * rungStep : 0.22 + i * 0.3), cz, flat ? 0.54 : 0.05, 0.045, flat ? 0.05 : 0.54, look.c));
  }

  // Roofs.
  const { used, blocks } = completeGables(frame, all);
  let maxRoofTop = base + b.storeys * storeyH;
  for (const g of blocks) {
    const over = l.part(g.part)?.look ?? FALLBACK_LOOK;
    const c = g.c ?? over.c;
    const [w, d] = [(g.x1 - g.x0) * UNIT, (g.z1 - g.z0) * UNIT];
    const [cx, cz] = [sx((g.x0 + g.x1) / 2), sz((g.z0 + g.z1) / 2)];
    const top = base + g.level * storeyH;
    const depth = g.along === 'x' ? d : w;
    const rise = riseOf(depth, over.style);
    const thick = over.style === 'thatch' ? 0.46 : 0.18;
    const across = g.along === 'z';
    const rLayer: NonNullable<PropPart['houseLayer']> = { level: g.level, role: 'roof' };
    push(rLayer, {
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
    // Offset end-wall triangles cleanly outside the roof prism end face to prevent coplanar z-fighting.
    for (const s of [-1, 1]) {
      if ((s === -1 && g.openA) || (s === 1 && g.openB)) continue;
      push(rLayer, {
        s: 'gable',
        x: across ? cx : cx + s * (w / 2 + 0.135),
        y: top - 0.05,
        z: across ? cz + s * (d / 2 + 0.135) : cz,
        w: across ? w - 0.1 : 0.06,
        h: Math.max(0.2, rise - 0.08),
        d: across ? 0.06 : d - 0.1,
        c: endC,
        ...(across ? { across: true } : {}),
      });
    }
    push(
      rLayer,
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
    const top = base + p.level * storeyH;
    const [px, pz] = [sx(p.x + 0.5), sz(p.z + 0.5)];
    const rLayer: NonNullable<PropPart['houseLayer']> = { level: p.level, role: 'roof' };
    if (p.step === undefined || !p.to) {
      push(rLayer, box(px, top - 0.06, pz, UNIT + 0.08, 0.2, UNIT + 0.08, look.c));
      if (look.style === 'truss') {
        // Wide-span industrial sawtooth skylight ridge with angled glazing strip.
        push(
          rLayer,
          { s: 'gable', x: px, y: top + 0.14, z: pz, w: UNIT, h: 0.72, d: UNIT, c: look.c },
          box(px, top + 0.22, pz + UNIT * 0.26, UNIT - 0.08, 0.34, 0.06, look.trim ?? '#9ab6c9'),
        );
        maxRoofTop = Math.max(maxRoofTop, top + 0.88);
      } else if (look.style === 'battlement') {
        // Castle flat parapet merlons along exposed exterior roof edges.
        const isOpen = (nx: number, nz: number) => !frame[`roof:${p.level}:${nx}:${nz}`];
        const merlonC = shade(look.c, -0.06);
        if (isOpen(p.x, p.z - 1)) {
          push(rLayer, box(px, top + 0.14, pz - UNIT / 2 + 0.14, UNIT, 0.36, 0.26, merlonC));
          push(rLayer, box(px - 0.38, top + 0.5, pz - UNIT / 2 + 0.14, 0.56, 0.54, 0.28, look.c));
          push(rLayer, box(px + 0.38, top + 0.5, pz - UNIT / 2 + 0.14, 0.56, 0.54, 0.28, look.c));
        }
        if (isOpen(p.x, p.z + 1)) {
          push(rLayer, box(px, top + 0.14, pz + UNIT / 2 - 0.14, UNIT, 0.36, 0.26, merlonC));
          push(rLayer, box(px - 0.38, top + 0.5, pz + UNIT / 2 - 0.14, 0.56, 0.54, 0.28, look.c));
          push(rLayer, box(px + 0.38, top + 0.5, pz + UNIT / 2 - 0.14, 0.56, 0.54, 0.28, look.c));
        }
        if (isOpen(p.x - 1, p.z)) {
          push(rLayer, box(px - UNIT / 2 + 0.14, top + 0.14, pz, 0.26, 0.36, UNIT, merlonC));
          push(rLayer, box(px - UNIT / 2 + 0.14, top + 0.5, pz, 0.28, 0.54, 0.58, look.c));
        }
        if (isOpen(p.x + 1, p.z)) {
          push(rLayer, box(px + UNIT / 2 - 0.14, top + 0.14, pz, 0.26, 0.36, UNIT, merlonC));
          push(rLayer, box(px + UNIT / 2 - 0.14, top + 0.5, pz, 0.28, 0.54, 0.58, look.c));
        }
        maxRoofTop = Math.max(maxRoofTop, top + 1.05);
      } else if (look.style === 'solar') {
        push(
          rLayer,
          box(px, top + 0.14, pz, UNIT - 0.16, 0.08, UNIT - 0.16, look.c),
          box(px, top + 0.18, pz, UNIT - 0.14, 0.03, 0.04, look.trim ?? '#89a3bd'),
          box(px, top + 0.18, pz - 0.35, UNIT - 0.14, 0.03, 0.03, look.trim ?? '#89a3bd'),
          box(px, top + 0.18, pz + 0.35, UNIT - 0.14, 0.03, 0.03, look.trim ?? '#89a3bd'),
        );
        maxRoofTop = Math.max(maxRoofTop, top + 0.24);
      } else if (look.style === 'living') {
        push(
          rLayer,
          box(px, top + 0.14, pz, UNIT - 0.08, 0.14, UNIT - 0.08, look.trim ?? '#826444'),
          box(px, top + 0.24, pz, UNIT - 0.2, 0.1, UNIT - 0.2, look.c),
          box(px + 0.25, top + 0.32, pz - 0.2, 0.36, 0.12, 0.36, shade(look.c, 0.18)),
        );
        maxRoofTop = Math.max(maxRoofTop, top + 0.44);
      } else if (look.style === 'slate') {
        push(rLayer, box(px, top + 0.14, pz, UNIT + 0.04, 0.06, UNIT + 0.04, look.trim ?? shade(look.c, -0.2)));
        maxRoofTop = Math.max(maxRoofTop, top + 0.22);
      } else if (look.style === 'brass') {
        push(
          rLayer,
          box(px, top + 0.14, pz, UNIT + 0.04, 0.08, UNIT + 0.04, look.c),
          box(px, top + 0.22, pz, 0.12, 0.06, UNIT + 0.02, look.trim ?? '#b8893e'),
        );
        maxRoofTop = Math.max(maxRoofTop, top + 0.28);
      } else if (look.style === 'dome') {
        const rib = look.trim ?? '#dce4eb';
        push(
          rLayer,
          box(px, top + 0.12, pz, UNIT - 0.04, 0.16, UNIT - 0.04, look.c),
          box(px, top + 0.28, pz, UNIT - 0.28, 0.22, UNIT - 0.28, shade(look.c, 0.08)),
          box(px, top + 0.5, pz, 0.1, 0.08, UNIT - 0.18, rib),
          box(px, top + 0.5, pz, UNIT - 0.18, 0.08, 0.1, rib),
        );
        maxRoofTop = Math.max(maxRoofTop, top + 0.62);
      } else {
        maxRoofTop = Math.max(maxRoofTop, top + 0.14);
      }
      continue;
    }
    const slope = Math.min(0.65, look.style === 'thatch' ? 0.62 : look.style === 'panel' ? 0.18 : look.style === 'sheet' ? 0.34 : 0.48);
    const yLow = top - 0.05 + p.step * slope;
    const rows = 4;
    const [dx, dz] = p.to === 'n' ? [0, -1] : p.to === 's' ? [0, 1] : p.to === 'e' ? [1, 0] : [-1, 0];
    if (partialRoofs) push(rLayer, limb(px - (dx * UNIT) / 2, yLow, pz - (dz * UNIT) / 2, dx * UNIT, slope, dz * UNIT, 0.1, '#b98d5e', 1));
    for (let i = 0; i < rows; i++) {
      const f = (i + 0.5) / rows - 0.5;
      const rx = px + dx * f * UNIT;
      const rz = pz + dz * f * UNIT;
      const ry = yLow + ((i + 0.5) / rows) * slope;
      const span = UNIT / rows + 0.05;
      push(
        rLayer,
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
    const eavesY = base + b.storeys * storeyH;
    const gLayer: NonNullable<PropPart['houseLayer']> = { level: b.storeys, role: 'roof' };
    for (const s of [-1, 1]) {
      push(
        gLayer,
        box(0, eavesY - 0.14, s * (d / 2 + EAVES + 0.04), w + 0.3, 0.13, 0.14, gc),
        box(w / 2 - 0.12, eavesY - 0.3, s * (d / 2 + EAVES / 2 + 0.05), 0.11, 0.11, EAVES + 0.1, gc),
        { ...box(w / 2 - 0.12, 0.12, s * (d / 2 + 0.12), 0.11, Math.max(0.5, eavesY - 0.4), 0.11, gc), line: true },
        // Angled discharge shoe & ground storm drain grate at the foot of the downpipe.
        box(w / 2 - 0.12, 0.07, s * (d / 2 + 0.22), 0.12, 0.09, 0.22, gc),
        box(w / 2 - 0.12, 0.01, s * (d / 2 + 0.28), 0.28, 0.03, 0.26, '#363b40'),
      );
    }
  }
  if (l.fittings?.plumbing?.done) {
    const [w] = [(b.x1 - b.x0) * UNIT];
    const stackX = w / 2 + 0.12;
    const eavesY = base + b.storeys * storeyH;
    out.push(
      // Exterior cast-iron soil & vent stack with cleanout tee, gully hopper, collars & roof vent cowl.
      { ...box(stackX, 0.05, -0.3, 0.12, eavesY + 0.35, 0.12, '#3d4349'), line: true },
      box(stackX, 0.01, -0.3, 0.26, 0.06, 0.26, '#5a5f64'),
      box(stackX + 0.06, 0.52, -0.3, 0.11, 0.12, 0.12, '#4f565d'),
      box(stackX, eavesY + 0.38, -0.3, 0.18, 0.09, 0.18, '#555d64'),
      // Water supply riser & blue-lidded kerb stopcock box beside the plinth.
      box(stackX, 0.01, 0.55, 0.38, 0.04, 0.38, '#4a4e54'),
      box(stackX, 0.04, 0.55, 0.28, 0.03, 0.28, '#2b6da8'),
    );
  }
  if (l.fittings?.chimney?.done) {
    const partId = l.fittings.chimney.part;
    const isFlue = partId === 'chimney.flue';
    const look = l.part(partId)?.look ?? { style: 'brick', c: '#a45c46', trim: '#7f4634' };
    const x = sx(b.x0);
    const high = maxRoofTop + (isFlue ? 0.9 : 0.75);
    if (isFlue) {
      out.push(
        cyl(x - 0.36, Math.max(0.2, base + 0.5), 0, 0.2, Math.max(1.2, high - Math.max(0.2, base + 0.5)), '#3b4248'),
        cyl(x - 0.36, maxRoofTop - 0.05, 0, 0.36, 0.14, '#50575e', 0.65),
        cyl(x - 0.36, high, 0, 0.34, 0.09, '#2e3338', 0.45),
      );
    } else {
      out.push(
        box(x - 0.45, 0, 0, 0.78, base + 1.4, 1.4, look.c),
        box(x - 0.42, base + 1.4, 0, 0.64, Math.max(0.5, high - base - 1.4), 0.76, shade(look.c, 0.04)),
        box(x - 0.42, high, 0, 0.86, 0.16, 0.98, look.trim ?? shade(look.c, -0.2)),
        // Twin terracotta chimney pots atop the masonry cap.
        cyl(x - 0.42, high + 0.16, -0.22, 0.2, 0.34, '#b8684f', 0.82),
        cyl(x - 0.42, high + 0.16, 0.22, 0.2, 0.34, '#b8684f', 0.82),
      );
    }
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

/** Poles, planks and a climbable ladder along the west side while the walls and the roof go up. */
export function scaffold(size: { d: number; storeys: number }, fall: number): PropPart[] {
  const D = size.d;
  const [pole, plank, rung] = ['#9aa1a7', '#c9a56f', '#b98d5e'];
  const high = plinthOf(fall) + size.storeys * STOREY;
  const out: PropPart[] = [];
  const n = Math.max(1, Math.round(D / 3));
  for (let i = 0; i <= n; i++) for (const x of [-0.5, 0.5]) out.push({ ...cyl(x, 0, -D / 2 + (i * D) / n, 0.08, high + 0.9, pole), line: true });
  for (let y = 1.7; y < high; y += 2.1)
    out.push(box(0, y, 0, 0.95, 0.07, D + 0.2, plank), { ...box(-0.5, y + 0.95, 0, 0.05, 0.05, D, pole), line: true });
  // Access ladder at the south end of the scaffold.
  const lz = D / 2 + 0.14;
  for (const x of [-0.24, 0.24]) out.push({ ...box(x, 0, lz, 0.06, high + 0.4, 0.06, shade(rung, -0.15)), line: true });
  for (let y = 0.28; y < high; y += 0.34) out.push(box(0, y, lz, 0.52, 0.045, 0.05, rung));
  return out;
}

/** Per-piece colliders, climbable ladders and exterior door markers for a house. */
export function houseGeometry(
  h: House,
  l: HouseLook,
  y: number,
): { solids: WorldAABB[]; ladders: LadderSpec[]; houseDoors: { key: string; x: number; z: number }[] } {
  const all: Frame = { ...h.draft, ...h.frame };
  const base = plinthOf(l.fall);
  const storeyH = houseStorey(l);
  const solids: WorldAABB[] = [];
  const houseDoors: { key: string; x: number; z: number }[] = [];
  const wx = (gx: number) => h.at.x + gx * UNIT;
  const wz = (gz: number) => h.at.z + gz * UNIT;
  const hasGround = (level: number, x: number, z: number) => !!all[`floor:${level}:${x}:${z}`] || (level === 0 && !!all[`footing:0:${x}:${z}`]);

  for (const p of Object.values(h.frame)) {
    if (p.kind === 'footing') {
      solids.push({ minX: wx(p.x), maxX: wx(p.x + 1), minZ: wz(p.z), maxZ: wz(p.z + 1), baseM: y, heightM: base });
    } else if (p.kind === 'floor') {
      const thick = p.level ? 0.16 : 0.1;
      solids.push({
        minX: wx(p.x),
        maxX: wx(p.x + 1),
        minZ: wz(p.z),
        maxZ: wz(p.z + 1),
        baseM: y + base + p.level * storeyH - thick,
        heightM: thick,
      });
    } else if (p.kind === 'post') {
      const [px, pz] = [wx(p.x), wz(p.z)];
      solids.push({ minX: px - 0.11, maxX: px + 0.11, minZ: pz - 0.11, maxZ: pz + 0.11, baseM: y + base + p.level * storeyH, heightM: storeyH });
    } else if (p.kind === 'beam') {
      const flat = p.axis === 'x';
      const [cx, cz] = flat ? [wx(p.x + 0.5), wz(p.z)] : [wx(p.x), wz(p.z + 0.5)];
      const [hw, hd] = flat ? [UNIT / 2, 0.11] : [0.11, UNIT / 2];
      solids.push({
        minX: cx - hw,
        maxX: cx + hw,
        minZ: cz - hd,
        maxZ: cz + hd,
        baseM: y + base + p.level * storeyH + storeyH - 0.22,
        heightM: 0.22,
      });
    } else if (p.kind === 'wall' || p.kind === 'low') {
      const flat = p.axis === 'x';
      const y0 = y + base + p.level * storeyH;
      const [[ax, az], [bx, bz]] = besideEdge(p.x, p.z, p.axis ?? 'x') as [[number, number], [number, number]];
      const aIn = hasGround(p.level, ax, az);
      const bIn = hasGround(p.level, bx, bz);
      const isExt = aIn !== bIn;
      const extSide: HouseSide | null = !isExt ? null : flat ? (aIn ? 's' : 'n') : aIn ? 'e' : 'w';
      const thick = p.kind === 'low' ? 0.18 : isExt ? THICK : THIN;
      const inward = extSide ? ((extSide === 'n' || extSide === 'w' ? 1 : -1) * thick) / 2 : 0;
      const cx = flat ? wx(p.x + 0.5) : wx(p.x) + inward;
      const cz = flat ? wz(p.z) + inward : wz(p.z + 0.5);
      const [hw, hd] = flat ? [UNIT / 2, thick / 2] : [thick / 2, UNIT / 2];
      if (p.kind === 'low') {
        solids.push({ minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd, baseM: y0, heightM: 1.08 });
        continue;
      }
      const wallH = storeyH - 0.16;
      if (p.opening === 'door') {
        // Leave a walkable doorway between two piers and under the lintel (exact 1.14 m × 2.14 m for standard houses).
        const pier = l.architecture ? Math.max(0.08, (UNIT - houseDoorW(l)) / 2) : 0.18;
        const openH = l.architecture ? houseDoorH(l, wallH) : 2.14;
        if (flat) {
          solids.push(
            { minX: cx - UNIT / 2, maxX: cx - UNIT / 2 + pier, minZ: cz - hd, maxZ: cz + hd, baseM: y0, heightM: wallH },
            { minX: cx + UNIT / 2 - pier, maxX: cx + UNIT / 2, minZ: cz - hd, maxZ: cz + hd, baseM: y0, heightM: wallH },
            { minX: cx - UNIT / 2 + pier, maxX: cx + UNIT / 2 - pier, minZ: cz - hd, maxZ: cz + hd, baseM: y0 + openH, heightM: wallH - openH },
          );
        } else {
          solids.push(
            { minX: cx - hw, maxX: cx + hw, minZ: cz - UNIT / 2, maxZ: cz - UNIT / 2 + pier, baseM: y0, heightM: wallH },
            { minX: cx - hw, maxX: cx + hw, minZ: cz + UNIT / 2 - pier, maxZ: cz + UNIT / 2, baseM: y0, heightM: wallH },
            { minX: cx - hw, maxX: cx + hw, minZ: cz - UNIT / 2 + pier, maxZ: cz + UNIT / 2 - pier, baseM: y0 + openH, heightM: wallH - openH },
          );
        }
        if (extSide) {
          const fx = flat ? wx(p.x + 0.5) : wx(p.x);
          const fz = flat ? wz(p.z) : wz(p.z + 0.5);
          houseDoors.push({ key: `${h.id}:${frameId(p)}`, x: fx, z: fz });
          if (p.level === 0) {
            const [outX, outZ] = extSide === 'n' ? [0, -1] : extSide === 's' ? [0, 1] : extSide === 'w' ? [-1, 0] : [1, 0];
            const steps = Math.max(1, Math.ceil(base / 0.22) - 1);
            for (let i = 0; i < steps; i++) {
              const sh = (base * (steps - i)) / (steps + 1);
              const sd = 0.36 + i * 0.3;
              const sx = fx + (outX * sd) / 2;
              const sz = fz + (outZ * sd) / 2;
              solids.push({
                minX: sx - (flat ? 0.68 : sd / 2),
                maxX: sx + (flat ? 0.68 : sd / 2),
                minZ: sz - (flat ? sd / 2 : 0.68),
                maxZ: sz + (flat ? sd / 2 : 0.68),
                baseM: y,
                heightM: sh,
              });
            }
          }
        }
      } else {
        solids.push({ minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd, baseM: y0, heightM: wallH });
      }
    } else if (p.kind === 'stairs') {
      const cells = underFlight(p);
      const xs = cells.map(([x]) => x);
      const zs = cells.map(([, z]) => z);
      const [minX, maxX, minZ, maxZ] = [wx(Math.min(...xs)), wx(Math.max(...xs) + 1), wz(Math.min(...zs)), wz(Math.max(...zs) + 1)];
      const to = p.to ?? 'n';
      const pad = 0.08;
      solids.push({
        minX: minX + (to === 'n' || to === 's' ? pad : 0),
        maxX: maxX - (to === 'n' || to === 's' ? pad : 0),
        minZ: minZ + (to === 'e' || to === 'w' ? pad : 0),
        maxZ: maxZ - (to === 'e' || to === 'w' ? pad : 0),
        baseM: y + base + p.level * storeyH,
        heightM: storeyH,
        ramp: { to, low: 0, high: storeyH },
      });
    }
  }

  // Roofs (matching gable prisms and single-square slopes).
  const { used, blocks } = completeGables(h.frame, all);
  for (const g of blocks) {
    const over = l.part(g.part)?.look ?? FALLBACK_LOOK;
    const depth = g.along === 'x' ? (g.z1 - g.z0) * UNIT : (g.x1 - g.x0) * UNIT;
    const rise = riseOf(depth, over.style);
    const thick = over.style === 'thatch' ? 0.46 : 0.18;
    solids.push({
      minX: wx(g.x0),
      maxX: wx(g.x1),
      minZ: wz(g.z0),
      maxZ: wz(g.z1),
      baseM: y + base + g.level * storeyH - 0.05,
      heightM: rise + thick,
      roof: { from: thick, rise, across: g.along === 'z' },
    });
  }
  for (const [id, p] of Object.entries(h.frame)) {
    if (p.kind !== 'roof' || used.has(id)) continue;
    const look = lookOf(p, l);
    const top = y + base + p.level * storeyH;
    if (p.step === undefined || !p.to) {
      solids.push({ minX: wx(p.x), maxX: wx(p.x + 1), minZ: wz(p.z), maxZ: wz(p.z + 1), baseM: top - 0.06, heightM: 0.2 });
      continue;
    }
    const slope = Math.min(0.65, look.style === 'thatch' ? 0.62 : look.style === 'panel' ? 0.18 : look.style === 'sheet' ? 0.34 : 0.48);
    const yLow = top - 0.05 + p.step * slope;
    solids.push({
      minX: wx(p.x),
      maxX: wx(p.x + 1),
      minZ: wz(p.z),
      maxZ: wz(p.z + 1),
      baseM: yLow,
      heightM: slope + 0.15,
      ramp: { to: p.to, low: 0.15, high: slope + 0.15 },
    });
  }

  // Group vertically stacked ladders at the same (x, z, axis) into single continuous climbs.
  const ladderGroups = new Map<string, Placed[]>();
  for (const p of Object.values(h.frame)) {
    if (p.kind !== 'ladder') continue;
    const key = `${p.x}:${p.z}:${p.axis ?? 'x'}`;
    const list = ladderGroups.get(key) ?? [];
    list.push(p);
    ladderGroups.set(key, list);
  }
  const ladders: LadderSpec[] = [];
  for (const [key, list] of ladderGroups) {
    list.sort((a, b) => a.level - b.level);
    const first = list[0]!;
    const last = list.at(-1)!;
    const flat = first.axis === 'x';
    const [[ax, az], [bx, bz]] = besideEdge(first.x, first.z, first.axis ?? 'x') as [[number, number], [number, number]];
    const topHasA = !!all[`floor:${last.level + 1}:${ax}:${az}`] || !!all[`roof:${last.level + 1}:${ax}:${az}`];
    const topHasB = !!all[`floor:${last.level + 1}:${bx}:${bz}`] || !!all[`roof:${last.level + 1}:${bx}:${bz}`];
    // Step off onto whichever side has a floor/roof at the top.
    const stepSide: HouseSide = flat ? (topHasA ? 'n' : topHasB ? 's' : 'n') : topHasA ? 'w' : topHasB ? 'e' : 'w';
    const [dx, dz] = stepSide === 'n' ? [0, -1] : stepSide === 's' ? [0, 1] : stepSide === 'w' ? [-1, 0] : [1, 0];
    const [lx, lz] = flat ? [wx(first.x + 0.5), wz(first.z)] : [wx(first.x), wz(first.z + 0.5)];
    const y0 = y + base + first.level * storeyH;
    const y1 = y + base + (last.level + 1) * storeyH;
    ladders.push({
      id: `ladder:${h.id}:${key}`,
      houseId: h.id,
      kind: 'ladder',
      x: lx,
      z: lz,
      faceYaw: Math.atan2(dx, dz),
      y0,
      y1,
      topAt: { x: lx + dx * 0.55, z: lz + dz * 0.55, y: y1 },
      bottomAt: { x: lx - dx * 0.55, z: lz - dz * 0.55, y: y0 },
    });
  }

  return { solids, ladders, houseDoors };
}

/** Walkable plank colliders and climbable access ladder for an active scaffold on the west side of a house. */
export function scaffoldGeometry(
  houseId: string,
  x: number,
  z: number,
  groundY: number,
  size: { d: number; storeys: number },
  fall: number,
): { solids: WorldAABB[]; ladder: LadderSpec } {
  const high = plinthOf(fall) + size.storeys * STOREY;
  const solids: WorldAABB[] = [];
  const decks: number[] = [];
  for (let py = 1.7; py < high; py += 2.1) {
    solids.push({ minX: x - 0.5, maxX: x + 0.5, minZ: z - size.d / 2 - 0.1, maxZ: z + size.d / 2 + 0.1, baseM: groundY + py, heightM: 0.08 });
    decks.push(groundY + py + 0.08);
  }
  const lz = z + size.d / 2 + 0.18;
  const ladder: LadderSpec = {
    id: `scaffold:${houseId}`,
    houseId,
    kind: 'scaffold',
    x,
    z: lz,
    faceYaw: Math.PI,
    y0: groundY,
    y1: groundY + high,
    decks,
    topAt: { x, z: z + size.d / 2 - 0.45, y: decks.at(-1) ?? groundY + high },
    bottomAt: { x, z: lz + 0.6, y: groundY },
  };
  return { solids, ladder };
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

/** Local-to-`h.at` outline geometry for a single placed/hovered piece in build mode (valid green, blocked red, active gold, draft blue). */
export function piecePreviewParts(piece: Placed, fall: number, color: string, architecture?: ArchitectureMetrics): PropPart[] {
  const base = plinthOf(fall);
  const edgeC = shade(color, -0.25);
  const storeyH = architecture?.storeyHeightM ?? STOREY;
  const y0 = base + piece.level * storeyH;
  const gx = (x: number) => x * UNIT;
  const gz = (z: number) => z * UNIT;
  const out: PropPart[] = [];
  const rail = (x: number, y: number, z: number, w: number, h: number, d: number) => out.push({ ...box(x, y, z, w, h, d, edgeC), line: true });

  switch (piece.kind) {
    case 'footing':
      out.push(box(gx(piece.x + 0.5), 0.02, gz(piece.z + 0.5), UNIT, Math.max(0.18, base - 0.02), UNIT, color));
      rail(gx(piece.x + 0.5), Math.max(0.18, base - 0.02), gz(piece.z + 0.5), UNIT, 0.04, 0.04);
      break;
    case 'floor':
      out.push(box(gx(piece.x + 0.5), y0 - 0.12, gz(piece.z + 0.5), UNIT, 0.14, UNIT, color));
      rail(gx(piece.x + 0.5), y0 + 0.02, gz(piece.z), UNIT, 0.04, 0.04);
      rail(gx(piece.x + 0.5), y0 + 0.02, gz(piece.z + 1), UNIT, 0.04, 0.04);
      break;
    case 'post':
      out.push(box(gx(piece.x), y0, gz(piece.z), 0.28, storeyH, 0.28, color));
      rail(gx(piece.x), y0 + storeyH - 0.04, gz(piece.z), 0.34, 0.06, 0.34);
      break;
    case 'beam': {
      const flat = (piece.axis ?? 'x') === 'x';
      const [cx, cz] = flat ? [gx(piece.x + 0.5), gz(piece.z)] : [gx(piece.x), gz(piece.z + 0.5)];
      out.push(box(cx, y0 + storeyH - 0.26, cz, flat ? UNIT : 0.26, 0.26, flat ? 0.26 : UNIT, color));
      break;
    }
    case 'low': {
      const flat = (piece.axis ?? 'x') === 'x';
      const [cx, cz] = flat ? [gx(piece.x + 0.5), gz(piece.z)] : [gx(piece.x), gz(piece.z + 0.5)];
      out.push(box(cx, y0, cz, flat ? UNIT : 0.22, 1.06, flat ? 0.22 : UNIT, color));
      rail(cx, y0 + 1.06, cz, flat ? UNIT : 0.26, 0.06, flat ? 0.26 : UNIT);
      break;
    }
    case 'wall': {
      const flat = (piece.axis ?? 'x') === 'x';
      const [cx, cz] = flat ? [gx(piece.x + 0.5), gz(piece.z)] : [gx(piece.x), gz(piece.z + 0.5)];
      const wallH = storeyH - 0.16;
      const thick = 0.22;
      if (!piece.opening) {
        out.push(box(cx, y0, cz, flat ? UNIT : thick, wallH, flat ? thick : UNIT, color));
      } else {
        const openW = piece.opening === 'door' ? houseDoorW({ architecture }) : piece.opening === 'wide' ? 1.24 : 0.96;
        const pier = (UNIT - openW) / 2;
        const openH = architecture ? houseDoorH({ architecture }, wallH) : 2.14;
        const seg = (u: number, v: number, len: number, h: number) =>
          out.push(flat ? box(cx + u, y0 + v, cz, len, h, thick, color) : box(cx, y0 + v, cz + u, thick, h, len, color));
        seg(-(openW + pier) / 2, 0, pier, wallH);
        seg((openW + pier) / 2, 0, pier, wallH);
        if (piece.opening === 'door') seg(0, openH, openW, wallH - openH);
        else {
          const sill = architecture ? Math.min(0.88, Math.max(0.5, wallH * 0.3)) : 0.88;
          const winH = architecture ? Math.min(1.24, Math.max(0.65, wallH - sill - 0.22)) : 1.24;
          seg(0, 0, openW, sill);
          seg(0, sill + winH, openW, wallH - sill - winH);
        }
      }
      rail(cx, y0 + wallH, cz, flat ? UNIT : thick + 0.04, 0.05, flat ? thick + 0.04 : UNIT);
      break;
    }
    case 'stairs': {
      const to = piece.to ?? 'n';
      const [dx, dz] = to === 'n' ? [0, -1] : to === 's' ? [0, 1] : to === 'e' ? [1, 0] : [-1, 0];
      const steps = 6;
      const run = FLIGHT * UNIT;
      const tread = run / steps;
      const rise = storeyH / steps;
      const sx0 = gx(piece.x + 0.5) - dx * (UNIT / 2);
      const sz0 = gz(piece.z + 0.5) - dz * (UNIT / 2);
      for (let i = 0; i < steps; i++) {
        out.push(
          box(
            sx0 + dx * (i + 0.5) * tread,
            y0 + i * rise,
            sz0 + dz * (i + 0.5) * tread,
            dx ? tread : UNIT - 0.2,
            rise,
            dz ? tread : UNIT - 0.2,
            color,
          ),
        );
      }
      break;
    }
    case 'ladder': {
      const flat = (piece.axis ?? 'x') === 'x';
      const [cx, cz] = flat ? [gx(piece.x + 0.5), gz(piece.z)] : [gx(piece.x), gz(piece.z + 0.5)];
      for (const s of [-0.24, 0.24]) out.push(box(flat ? cx + s : cx, y0, flat ? cz : cz + s, 0.07, storeyH + 0.15, 0.07, color));
      for (let i = 0; i < 6; i++) out.push(box(cx, y0 + 0.35 + i * 0.45, cz, flat ? 0.56 : 0.06, 0.05, flat ? 0.06 : 0.56, edgeC));
      break;
    }
    case 'roof': {
      const cx = gx(piece.x + 0.5);
      const cz = gz(piece.z + 0.5);
      if (piece.step === undefined || !piece.to) {
        out.push(box(cx, y0 - 0.04, cz, UNIT, 0.18, UNIT, color));
      } else {
        const slope = 0.48;
        const yLow = y0 - 0.05 + piece.step * slope;
        const [dx, dz] = piece.to === 'n' ? [0, -1] : piece.to === 's' ? [0, 1] : piece.to === 'e' ? [1, 0] : [-1, 0];
        for (let i = 0; i < 3; i++) {
          const f = (i + 0.5) / 3 - 0.5;
          out.push(
            box(
              cx + dx * f * UNIT,
              yLow + ((i + 0.5) / 3) * slope,
              cz + dz * f * UNIT,
              dx ? UNIT / 3 + 0.04 : UNIT,
              0.16,
              dz ? UNIT / 3 + 0.04 : UNIT,
              color,
            ),
          );
        }
      }
      break;
    }
  }
  return out;
}

/** Blueprint outlines for every unbuilt piece waiting in `h.draft` (gold for the active target, blue for the rest). */
export function draftOutlineParts(h: House, fall: number, activeId?: string, architecture?: ArchitectureMetrics): PropPart[] {
  const out: PropPart[] = [];
  for (const [id, p] of Object.entries(h.draft)) {
    out.push(...piecePreviewParts(p, fall, id === activeId ? '#fbbf24' : '#60a5fa', architecture));
  }
  return out;
}

/**
 * Per-piece cutaway for a modular house (Step 4 "See inside"):
 * keeps the ground slab, active storey floor, stairs, ladders, back walls, and side walls 100% solid,
 * while removing only roofs, upper floors, and near-side walls between the player and the camera.
 * Returns `null` when the player is clear of the house (or standing on top of the roof).
 */
export function splitHouseCut(
  o: {
    x: number;
    y: number;
    z: number;
    w: number;
    d: number;
    h: number;
    parts: PropPart[];
    solid?: boolean;
    houseFall?: number;
    houseStoreyH?: number;
    blueprint?: {
      storeyH: number;
      front?: string;
      massing?: {
        hasCourtyard?: boolean;
        volumes: readonly { id: string; kind: string; x: number; z: number; w: number; d: number; isVoid?: boolean }[];
      };
    };
  },
  who: { x: number; y: number; z: number },
  camDir: { x: number; z: number },
): { behind: PropPart[]; front: PropPart[]; level: number; key: string } | null {
  const fall = o.houseFall ?? 0;
  const base = plinthOf(fall);
  const storeyH = o.blueprint?.storeyH ?? o.houseStoreyH ?? STOREY;
  const dx = who.x - o.x;
  const dz = who.z - o.z;
  const insideXZ = Math.abs(dx) < o.w / 2 - 0.05 && Math.abs(dz) < o.d / 2 - 0.05;
  // Solid non-walkable exterior buildings and modular town buildings only cut away when actually inside.
  if ((o.solid || o.blueprint) && !insideXZ) return null;
  const roofParts = o.parts.filter((p) => p.houseLayer?.role === 'roof');
  if (roofParts.length > 0) {
    const maxRoofY = roofParts.reduce((m, p) => Math.max(m, o.y + p.y + p.h), o.y + base + storeyH);
    // Standing on top of the roof: keep the whole house and roof 100% solid underneath.
    if (insideXZ && who.y >= maxRoofY - 0.65) return null;
  } else if (insideXZ && who.y >= o.y + o.h - 0.15) {
    return null;
  }
  // Also skip if standing above a lower sloped roof edge directly underfoot.
  if (
    insideXZ &&
    roofParts.some(
      (p) =>
        Math.abs(who.x - (o.x + p.x)) <= p.w / 2 + 0.15 &&
        Math.abs(who.z - (o.z + p.z)) <= p.d / 2 + 0.15 &&
        who.y >= o.y + p.y + (p.s === 'gable' ? 0.1 : -0.15) &&
        who.y >= o.y + base + p.houseLayer!.level * storeyH - 0.1,
    )
  ) {
    return null;
  }

  const len = Math.hypot(camDir.x, camDir.z) || 1;
  const [nx, nz] = [camDir.x / len, camDir.z / len];
  const behindWall =
    !insideXZ &&
    (() => {
      for (let t = 0.2; t <= 16; t += 0.4) {
        const px = who.x + nx * t;
        const pz = who.z + nz * t;
        if (Math.abs(px - o.x) < o.w / 2 && Math.abs(pz - o.z) < o.d / 2 && who.y < o.y + o.h - 0.5) return true;
      }
      return false;
    })();
  if (!insideXZ && !behindWall) return null;

  const level = Math.max(0, Math.floor((who.y - o.y - base + 0.55) / storeyH));
  const behind: PropPart[] = [];
  const front: PropPart[] = [];

  // Per-wing cutaway roof culling for multi-volume buildings (castles, courtyard mansions, courthouses, rail depots).
  const volumes = o.blueprint?.massing?.volumes;
  const multiVolume = !!volumes && volumes.length > 1;
  const culledRoofVols = new Set<string>();
  /** Wings close in front of the player: their walls would hide them. */
  const wingsInFront = new Set<string>();
  if (multiVolume && volumes) {
    const localX = who.x - o.x;
    const localZ = who.z - o.z;
    for (const v of volumes) {
      if (v.isVoid || v.kind === 'courtyard') continue;
      // Drawn the other way round when its front is to the north.
      const [vx, vz] = o.blueprint?.front === 'north' ? [-v.x, -v.z] : [v.x, v.z];
      const insideVol = Math.abs(localX - vx) <= v.w / 2 + 0.35 && Math.abs(localZ - vz) <= v.d / 2 + 0.35;
      // Cull roof of the wing containing the player OR any wing lying between the player and the camera.
      const toVolX = vx - localX;
      const toVolZ = vz - localZ;
      const alongVol = toVolX * nx + toVolZ * nz;
      const perpVol = Math.abs(toVolX * -nz + toVolZ * nx);
      const blocksCam = alongVol > -0.5 && alongVol < Math.max(o.w, o.d) && perpVol < Math.max(v.w, v.d) * 0.65;
      if (insideVol || blocksCam) culledRoofVols.add(v.id);
      const reach = Math.abs(nx) * (v.w / 2) + Math.abs(nz) * (v.d / 2);
      const across = Math.abs(nz) * (v.w / 2) + Math.abs(nx) * (v.d / 2);
      if (!insideVol && alongVol - reach > -0.3 && alongVol - reach < 9 && perpVol < across + 2.5) {
        wingsInFront.add(v.id);
        culledRoofVols.add(v.id);
      }
    }
  }

  for (const p of o.parts) {
    const layer = p.houseLayer;
    // A wing that hides nobody stays whole: a roof without the wall under it hangs in the air.
    const whole = multiVolume && !!layer?.volumeId && !culledRoofVols.has(layer.volumeId) && !wingsInFront.has(layer.volumeId);
    if (layer && !whole) {
      if (layer.role === 'roof') {
        if (!multiVolume || !layer.volumeId || culledRoofVols.has(layer.volumeId)) continue;
      }
      if (layer.facadeOnly && insideXZ) continue;
      if (layer.role === 'stair' && layer.level > level) continue;
      if (layer.role === 'floor' && layer.level > level) continue;
      if (layer.role === 'wall' && layer.level > level) continue;
      if (layer.role === 'wall' && layer.level <= level) {
        if (layer.level < level && !layer.ext) continue;
        const px = o.x + p.x;
        const pz = o.z + p.z;
        const along = (px - who.x) * nx + (pz - who.z) * nz;
        const isWallFacingCam = (p.w > p.d && Math.abs(nz) > Math.abs(nx)) || (p.d > p.w && Math.abs(nx) > Math.abs(nz));
        if (layer.volumeId && wingsInFront.has(layer.volumeId) && layer.level === level) continue;
        if (layer.ext && layer.level === level) {
          if (layer.outNx !== undefined && layer.outNz !== undefined) {
            // Radial / per-wing outward-normal cutaway: hides camera-facing arcs while preserving back arcs 100%.
            if (layer.outNx * nx + layer.outNz * nz > 0.18) continue;
          } else {
            const onSouth = p.z > o.d / 2 - 0.65;
            const onNorth = p.z < -o.d / 2 + 0.65;
            const onEast = p.x > o.w / 2 - 0.65;
            const onWest = p.x < -o.w / 2 + 0.65;
            const onCorner = (onSouth || onNorth) && (onEast || onWest);
            const horizFace = (onSouth && nz > 0.15) || (onNorth && nz < -0.15);
            const vertFace = (onEast && nx > 0.15) || (onWest && nx < -0.15);
            if (onCorner) {
              if (horizFace || vertFace) continue;
            } else if (onSouth || onNorth || onEast || onWest) {
              // Cull whole exterior faces pointing toward the camera so far/back walls never half-strip.
              if (horizFace || vertFace) continue;
            } else if (along > 0.2 && (isWallFacingCam || Math.max(p.w, p.d) <= 0.36)) {
              // Fallback for interior-offset exterior walls and narrow trim/jamb/mullion pieces on culled walls.
              continue;
            }
          }
        }
      }
    }
    const along = (o.x + p.x - who.x) * nx + (o.z + p.z - who.z) * nz;
    if (!layer || layer.role === 'base' || layer.role === 'floor' || layer.role === 'stair' || along <= 0.2) behind.push(p);
    else front.push(p);
  }
  const key = `${level}:${Math.round(nx * 4)}:${Math.round(nz * 4)}:${behind.length}:${front.length}`;
  return { behind, front, level, key };
}
