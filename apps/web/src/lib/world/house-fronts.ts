import { emblemOf, hangingSign } from './sign-painting';
import type { BlueprintOpening, BuildingBlueprint } from '@lifesim/bundled';
import { ball, box, cyl, shade, type PropPart, type WallFinish } from './prop-parts';

// What is put on the outside of a house: frames, shutters, lintels, bands, balconies, gutters, dormers and the board with
// its name. The house seen from the next street and the one you stand in front of are dressed by the same code, so it
// doesn't change into another one as you walk up. Everything follows from the blueprint, so any world can use it.

/** The kinds of building dressed here. The others have builders of their own. */
const DRESSED = new Set<string>(['modern', 'medieval', 'industrial', 'steampunk', 'arcane', 'solarpunk']);
export const isDressed = (bp: Pick<BuildingBlueprint, 'kit' | 'archetype'>): boolean => DRESSED.has(bp.kit) && bp.archetype === 'legacy-box';

/** Whether buildings of this kind can be dressed here at all, also wing by wing (see wing-fronts.ts). */
export const canDress = (bp: Pick<BuildingBlueprint, 'kit'>): boolean => DRESSED.has(bp.kit);
/** A house, or a wing of something larger that may be all of stone. */
export type Dressable = BuildingBlueprint & { stone?: boolean };

/** Built for beasts, carts and hay: boards for walls, and no windows to speak of. */
export const isBarn = (bp: Pick<BuildingBlueprint, 'category' | 'archetype'>): boolean => bp.category === 'barn' || bp.archetype === 'open-barn';

/** `near` is what you can walk up to, `mid` the same house from across the square. */
export type FrontTier = 'near' | 'mid';
type Side = 'n' | 's' | 'e' | 'w';

const FOOT = 0.3;
const OAK = '#5a3f2b';
const IRON = '#33363b';
const RUBBLE = '#a7a196';
export const STONE = RUBBLE;
const SILL = 0.9;
const SHOP_SILL = 0.38;

export const sillOf = (op: BlueprintOpening): number => op.sill ?? (op.kind === 'shopfront' ? SHOP_SILL : SILL);
/** How tall a window's glass comes out in a storey of this height. */
export const glassHeight = (op: BlueprintOpening, storeyH: number): number => Math.min(op.h, storeyH - sillOf(op) - 0.18);

/** One of a few, always the same for the same house. `salt` keeps one choice from settling the next. */
const pick = <T>(bp: Pick<BuildingBlueprint, 'seed'>, salt: number, of: readonly T[]): T =>
  of[(Math.imul((bp.seed ^ (salt * 0x9e3779b1)) >>> 0, 2654435761) >>> 13) % of.length]!;

export interface WallLook {
  colour: string;
  finish?: WallFinish;
}

/** Reddish enough for brick. */
function ruddy(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  return r > g * 1.18 && r > b * 1.35;
}

/** What the walls of a storey are made of. */
export function wallLook(bp: Dressable, storey: number): WallLook {
  const colour = bp.wallColor;
  if (bp.stone) return { colour, finish: bp.kit === 'medieval' ? 'rubble' : 'ashlar' };
  if (isBarn(bp) && bp.kit !== 'arcane') {
    const planks =
      bp.kit === 'medieval' ? ['#8d7050', '#7d6448', '#96795a'] : bp.kit === 'modern' ? ['#9a4338', '#8a4a3a', '#6f7a64'] : ['#7d6248', '#8a6a4c'];
    return { colour: pick(bp, 29, planks), finish: 'boards' };
  }
  switch (bp.kit) {
    case 'modern': {
      if (ruddy(colour) ? pick(bp, 1, [1, 1, 0]) : pick(bp, 1, [1, 0, 0, 0]))
        return { colour: shade(colour, ruddy(colour) ? -0.16 : -0.06), finish: 'brick' };
      // A rendered house often stands on a storey of brick.
      if (storey === 0 && bp.storeys > 1 && pick(bp, 2, [1, 0])) return { colour: pick(bp, 3, ['#a9715a', '#8f7f72', '#b08a6c']), finish: 'brick' };
      return { colour, finish: 'plaster' };
    }
    case 'medieval':
      return storey === 0 && stoneFoot(bp)
        ? { colour: pick(bp, 4, [RUBBLE, '#b1a894', '#9d998f']), finish: 'rubble' }
        : { colour, finish: 'plaster' };
    case 'industrial':
    case 'steampunk':
      return { colour, finish: 'brick' };
    case 'arcane':
      return { colour, finish: 'ashlar' };
    case 'solarpunk':
      return storey === 0 || pick(bp, 5, [1, 0, 0])
        ? { colour: pick(bp, 6, ['#b98d5f', '#a97f55', '#c39a6b']), finish: 'boards' }
        : { colour, finish: 'plaster' };
    case 'primitive':
      return { colour, finish: 'earth' };
    case 'ruined':
      return { colour, finish: 'plaster' };
    default:
      return { colour };
  }
}

/** Medieval: a ground floor of field stone under the timber. */
const stoneFoot = (bp: BuildingBlueprint): boolean => bp.storeys > 1 && (bp.category === 'venue' || bp.category === 'civic' || !!pick(bp, 7, [1, 0]));

export function plinthLook(bp: BuildingBlueprint): WallLook {
  if (bp.kit === 'medieval') return { colour: shade(RUBBLE, -0.12), finish: 'rubble' };
  if (DRESSED.has(bp.kit)) return { colour: bp.stylePack.plinthColor, finish: bp.kit === 'solarpunk' || bp.kit === 'arcane' ? 'ashlar' : 'plaster' };
  return { colour: bp.stylePack.plinthColor };
}

/** The wood or metal of window frames and doorposts. */
export function frameColour(bp: BuildingBlueprint): string {
  switch (bp.kit) {
    case 'modern':
      return pick(bp, 8, ['#f4efe4', '#f4efe4', '#4a5058', '#e9e4d8']);
    case 'industrial':
      return pick(bp, 8, ['#d9d2c2', '#3f4a44', '#4a3a30']);
    case 'steampunk':
      return pick(bp, 8, ['#8f6233', '#4a3527', '#3e4f49']);
    case 'arcane':
      return pick(bp, 8, ['#4b4468', '#57503f']);
    case 'solarpunk':
      return '#8a6440';
    default:
      return bp.trimColor;
  }
}

/** Dressed stone round openings, along storeys and under the eaves. */
const stoneOf = (bp: BuildingBlueprint): string =>
  bp.kit === 'industrial' ? '#a3937e' : bp.kit === 'steampunk' ? '#8c7862' : bp.kit === 'arcane' ? shade(bp.wallColor, -0.1) : '#d3cabb';

/** What a front door is painted. */
export function doorColour(bp: BuildingBlueprint): string {
  if (bp.kit === 'modern') return pick(bp, 9, ['#8a4b34', '#2f5a57', '#33475f', '#6b2f3a', '#50603f', '#c08a3a']);
  if (bp.kit === 'industrial') return pick(bp, 9, ['#2f4a3a', '#5a2c2a', '#2f3d55', '#3b322b']);
  if (bp.kit === 'steampunk') return pick(bp, 9, ['#5d3a22', '#3e5a50', '#6b3b2a']);
  if (bp.kit === 'medieval') return '#5c3c24';
  if (bp.kit === 'arcane') return '#3b2f4f';
  if (bp.kit === 'solarpunk') return pick(bp, 9, ['#6c8a58', '#8a6440', '#4f7d72']);
  return bp.accentColor;
}

/** Bars over the glass, as [across, up, wide, high] from the foot of its middle. */
function bars(bp: BuildingBlueprint, op: BlueprintOpening, h: number): [number, number, number, number][] {
  const w = op.w;
  const t = 0.05;
  if (op.kind === 'shopfront') return [[0, 0, t, h], [0, h * 0.74, w, t]]; // prettier-ignore
  if (op.balcony) return [[0, 0, 0.09, h]];
  switch (bp.kit) {
    case 'medieval':
      return [[0, 0, 0.06, h], [0, h * 0.33, w, 0.025], [0, h * 0.66, w, 0.025], [-w / 4, 0, 0.025, h], [w / 4, 0, 0.025, h]]; // prettier-ignore
    case 'industrial':
      return [[0, h * 0.5 - 0.03, w, 0.07], [0, 0, 0.035, h], [0, h * 0.76, w, 0.03], [0, h * 0.25, w, 0.03]]; // prettier-ignore
    case 'steampunk':
      return [[0, h * 0.68, w, 0.06], [-w / 6, 0, 0.035, h], [w / 6, 0, 0.035, h]]; // prettier-ignore
    case 'arcane':
      return [[0, 0, 0.05, h], [0, h * 0.62, w, 0.05]]; // prettier-ignore
    case 'solarpunk':
      return [[-w * 0.18, 0, 0.06, h]];
    default:
      return pick(bp, 10, [0, 1]) ? [[0, 0, 0.06, h]] : [[0, h * 0.7, w, 0.05], [0, 0, 0.05, h * 0.7]]; // prettier-ignore
  }
}

/** Puts parts on a wall: `along` it, `up` from the ground, standing `out` from its face. */
function wallKit(bp: BuildingBlueprint) {
  const { w, d } = bp.footprint;
  return (side: Side, along: number, up: number, wide: number, high: number, out: number, c: string, more?: Partial<PropPart>, off = 0): PropPart => {
    const sign = side === 's' || side === 'e' ? 1 : -1;
    const flat = side === 's' || side === 'n';
    const at = sign * ((flat ? d : w) / 2 + off + out / 2);
    const p = flat ? box(along, up, at, wide, high, out, c) : box(at, up, along, out, high, wide, c);
    return more ? Object.assign(p, more) : p;
  };
}

/** A splayed stone over an opening. */
const splay = (wide: number, out: number, flat: boolean): Partial<PropPart> => ({ top: flat ? [wide + 0.22, out] : [out, wide + 0.22] });

/** Which windows there are: the back one behind a stair or on a shallow house is left out, as in the wall itself. */
export type ShowsOpening = (op: BlueprintOpening) => boolean;

/** Where a bay stands out from the upper storeys, as the middle of a row of windows; most houses have none. */
export function bayAt(bp: Dressable): number | null {
  if (bp.stone || isBarn(bp) || bp.storeys < 2 || (bp.category !== 'home' && bp.category !== 'infill') || !pick(bp, 31, [1, 0, 1, 0, 0])) return null;
  const upper = bp.windows.filter((o) => o.side === 's' && o.storey === 1 && !o.balcony);
  if (upper.length < 3) return null;
  return upper[pick(bp, 32, [1, upper.length - 2])]!.offset;
}
const inBay = (op: BlueprintOpening, bay: number | null): boolean =>
  bay !== null && op.side === 's' && op.storey > 0 && !op.balcony && Math.abs(op.offset - bay) < 0.05;

/** Everything on the outside walls but the glass. In the near tier each part carries the storey it belongs to. */
export function frontParts(bp: Dressable, tier: FrontTier, shows: ShowsOpening, pane = '#9bc4da'): PropPart[] {
  const near = tier === 'near';
  const { w, d } = bp.footprint;
  const fH = bp.storeyH;
  const on = wallKit(bp);
  const out: PropPart[] = [];
  let level = 0;
  const put = (...ps: PropPart[]) => {
    for (const p of ps) {
      if (near) p.houseLayer = { level, role: 'wall', ext: true, facadeOnly: true };
      out.push(p);
    }
  };
  const band = (y: number, high: number, deep: number, c: string, finish?: WallFinish) => {
    const more = finish ? { finish } : undefined;
    for (const s of ['s', 'n'] as const) put(on(s, 0, y, w + deep * 2, high, deep, c, more));
    for (const s of ['e', 'w'] as const) put(on(s, 0, y, d, high, deep, c, more));
  };
  const corners = (y: number, wide: number, high: number, deep: number, c: string, finish?: WallFinish) => {
    for (const s of ['s', 'n'] as const)
      for (const k of [-1, 1]) put(on(s, k * (w / 2 - wide / 2 + deep), y, wide, high, deep, c, finish ? { finish } : undefined));
    for (const s of ['e', 'w'] as const)
      for (const k of [-1, 1]) put(on(s, k * (d / 2 - wide / 2), y, wide, high, deep, c, finish ? { finish } : undefined));
  };
  const frame = frameColour(bp);
  const stone = stoneOf(bp);
  const door = bp.doors.find((o) => o.side === 's' && o.storey === 0);
  const doorHalf = (door?.w ?? 1) / 2;
  const doorTop = FOOT + Math.min(door?.h ?? 2.06, fH - 0.16);
  const home = bp.category === 'home';
  /** Has its board where a hood would be. */
  const shop = !home && bp.category !== 'infill';
  const leaves = (x: number, y: number, z: number, lw: number, lh: number, ld: number, c: string, n: number): PropPart => ({
    s: 'leaves',
    cut: 'small',
    seed: bp.seed + n,
    x,
    y,
    z,
    w: lw,
    h: lh,
    d: ld,
    c,
  });

  const bay = bayAt(bp);
  /** A room's window built out over the street on brackets, one above the other as far as the eaves. */
  const buildBay = (op: BlueprintOpening, y0: number) => {
    const [wide, deep] = [op.w + 0.62, 0.62];
    const [foot, h] = [y0 + sillOf(op), glassHeight(op, fH)];
    const look = wallLook(bp, op.storey);
    const [u, z] = [op.offset, d / 2 + deep / 2];
    const wood = bp.kit === 'medieval' ? OAK : frame;
    const skin = look.finish ? { finish: look.finish } : {};
    if (op.storey === 1)
      for (const k of [-1, 1])
        put(on('s', u + k * (wide / 2 - 0.16), y0 - 0.42, 0.14, 0.42, 0.1, bp.kit === 'medieval' ? OAK : stone, { top: [0.14, deep * 1.7] }));
    put(
      { ...box(u, y0 - 0.04, z, wide, foot - y0 + 0.04, deep, look.colour), ...skin },
      box(u, foot - 0.06, z + 0.03, wide + 0.12, 0.08, deep + 0.06, wood),
    );
    const glass = (p: PropPart): PropPart => (near ? { ...p, glass: true } : p);
    put(glass(box(u, foot, d / 2 + deep - 0.06, wide - 0.1, h, 0.04, pane)));
    for (const k of [-1, 1]) {
      put(glass(box(u + k * (wide / 2 - 0.06), foot, z, 0.04, h, deep - 0.1, pane)));
      put(box(u + k * (wide / 2 - 0.05), foot, d / 2 + deep - 0.05, 0.11, h, 0.11, wood));
    }
    for (const [dx, dy, bw, bh] of bars(bp, { ...op, w: wide - 0.2 }, h)) put(box(u + dx, foot + dy, d / 2 + deep - 0.03, bw, bh, 0.05, wood));
    const above = y0 + fH - (foot + h);
    put(box(u, foot + h, z + 0.02, wide + 0.06, 0.12, deep + 0.04, wood), {
      ...box(u, foot + h + 0.12, z, wide, above - 0.12, deep, look.colour),
      ...skin,
    });
    if (op.storey === bp.storeys - 1)
      put({ ...box(u, y0 + fH - 0.16, z + 0.05, wide + 0.24, 0.16, deep + 0.16, bp.kit === 'medieval' ? OAK : stone), top: [wide + 0.1, deep] });
  };

  /** Plants in a box under a window: a few clumps side by side, with something in flower between them. */
  const windowBox = (x: number, y: number, z: number, wide: number, c: string, n: number): PropPart[] =>
    [-1, 0, 1].map((k) => leaves(x + (k * wide) / 3.1, y - (k ? 0.03 : 0), z, wide / 2.5, 0.36 + (k ? 0 : 0.06), 0.3, k ? '#5f8a4a' : c, n + k * 7));

  for (let lv = 0; lv < bp.storeys; lv++) {
    level = lv;
    const y0 = FOOT + lv * fH;
    // --- The walls of this storey.
    if (isBarn(bp)) {
      corners(y0, 0.2, fH, 0.06, bp.kit === 'medieval' ? OAK : bp.kit === 'modern' ? '#efe8da' : frame);
      if (lv > 0) band(y0 - 0.1, 0.18, 0.06, bp.kit === 'medieval' ? OAK : bp.kit === 'modern' ? '#efe8da' : frame);
    } else if (bp.kit === 'medieval' && bp.stone) {
      corners(y0, 0.34, fH, 0.035, shade(RUBBLE, 0.16), 'ashlar');
      if (lv > 0) band(y0 - 0.1, 0.16, 0.07, shade(RUBBLE, 0.1));
    } else if (bp.kit === 'medieval') {
      const stoneHere = lv === 0 && stoneFoot(bp);
      if (!stoneHere) {
        corners(y0, 0.2, fH, 0.07, OAK);
        const n = Math.max(3, Math.round(w / 2.3));
        const rail = 0.8;
        for (const s of ['s', 'n'] as const) {
          for (let i = 1; i < n; i++) {
            const x = -w / 2 + (i * w) / n;
            const clear = [...bp.windows, ...bp.doors].every((o) => o.side !== s || o.storey !== lv || Math.abs(o.offset - x) > o.w / 2 + 0.16);
            // Where a window is in the way the post stops at its sill.
            if (clear) put(on(s, x, y0, 0.16, fH, 0.055, OAK));
            else if (s === 's' && !(lv === 0 && Math.abs(x) < doorHalf + 0.3)) put(on(s, x, y0, 0.16, rail, 0.055, OAK));
          }
          const gap = lv === 0 && s === 's' ? doorHalf + 0.12 : 0;
          if (!gap) put(on(s, 0, y0 + rail, w, 0.13, 0.05, OAK));
          else for (const k of [-1, 1]) put(on(s, k * (w / 4 + gap / 2), y0 + rail, w / 2 - gap, 0.13, 0.05, OAK));
        }
        for (const s of ['e', 'w'] as const) put(on(s, 0, y0 + rail, d, 0.13, 0.05, OAK));
        // Braces lean into the corners.
        for (const k of [-1, 1]) put(on('s', k * (w / 2 - 0.3), y0, 0.13, rail, 0.045, OAK, { lean: [-k * 0.62, 0] }));
        if (near && w > 9) for (const k of [-1, 1]) put(on('s', k * (w / 2 - w / n - 0.2), y0, 0.13, rail, 0.045, OAK, { lean: [-k * 0.62, 0] }));
      }
      if (lv > 0) {
        // The ends of the floor beams carry the wall above.
        band(y0 - 0.12, 0.24, 0.13, OAK);
        if (near) for (let x = -w / 2 + 0.4; x < w / 2 - 0.2; x += 0.78) put(on('s', x, y0 - 0.27, 0.15, 0.15, 0.16, shade(OAK, -0.12)));
      }
      if (lv === bp.storeys - 1) band(y0 + fH - 0.18, 0.18, 0.07, OAK);
    } else if (bp.kit === 'modern') {
      if (lv > 0 && (wallLook(bp, lv - 1).finish !== wallLook(bp, lv).finish || pick(bp, 11, [1, 0]))) band(y0 - 0.09, 0.16, 0.05, stone);
    } else if (bp.kit === 'industrial' || bp.kit === 'steampunk') {
      if (near) {
        // Corner stones, long and short by turns.
        const n = 7;
        for (let i = 0; i < n; i++)
          for (const k of [-1, 1]) {
            const wide = i % 2 ? 0.26 : 0.42;
            put(on('s', k * (w / 2 - wide / 2 + 0.03), y0 + (i * fH) / n, wide, fH / n - 0.02, 0.035, i % 2 ? shade(stone, -0.05) : stone));
          }
      } else for (const k of [-1, 1]) put(on('s', k * (w / 2 - 0.15), y0, 0.36, fH, 0.035, stone, { finish: 'ashlar' }));
      if (lv > 0) band(y0 - 0.1, 0.17, 0.08, bp.kit === 'steampunk' ? '#5b4634' : stone);
      if (bp.kit === 'steampunk' && lv > 0) put(on('s', 0, y0 + 0.07, w + 0.1, 0.045, 0.05, bp.trimColor));
    } else if (bp.kit === 'arcane') {
      if (lv > 0) {
        band(y0 - 0.12, 0.2, 0.1, stone);
        put(on('s', 0, y0 + 0.08, w + 0.08, 0.05, 0.05, bp.trimColor));
      }
    } else if (bp.kit === 'solarpunk') {
      corners(y0, 0.22, fH, 0.07, '#8a6440');
      if (lv > 0) band(y0 - 0.11, 0.2, 0.09, '#8a6440');
    }

    // --- Round every window.
    for (const op of bp.windows) {
      if (op.storey !== lv || !shows(op)) continue;
      const front = op.side === 's';
      const flat = front || op.side === 'n';
      const sill = sillOf(op);
      const h = glassHeight(op, fH);
      const [foot, top] = [y0 + sill, y0 + sill + h];
      const u = op.offset;
      const n = Math.round(u * 10) + lv * 31;
      if (front && near) for (const [dx, dy, bw, bh] of bars(bp, op, h)) put(on('s', u + dx, foot + dy, bw, bh, 0.05, frame, undefined, -0.11));
      if (inBay(op, bay)) {
        buildBay(op, y0);
        continue;
      }
      if (op.balcony) {
        const [bw, deep] = [op.w + 0.7, 1];
        const rail = pick(bp, 12, ['#4a5058', '#e9e4d8', '#6d5a48']);
        put(on('s', u, y0 - 0.12, bw, 0.13, deep, stone));
        if (pick(bp, 13, [1, 0])) {
          // Panels, or bars.
          put(on('s', u, y0 + 0.08, bw, 0.86, 0.05, shade(rail, 0.12), undefined, deep - 0.05));
          for (const k of [-1, 1]) put(on('s', u + k * (bw / 2 - 0.025), y0 + 0.08, 0.05, 0.86, deep - 0.05, shade(rail, 0.12)));
        } else {
          const m = near ? Math.round(bw / 0.15) : 5;
          for (let i = 0; i <= m; i++) put(on('s', u - bw / 2 + 0.02 + (i / m) * (bw - 0.04), y0, 0.03, 0.95, 0.03, rail, undefined, deep - 0.05));
        }
        put(on('s', u, y0 + 0.95, bw, 0.05, 0.07, rail, undefined, deep - 0.07));
        for (const k of [-1, 1]) put(on('s', u + k * (bw / 2 - 0.02), y0 + 0.95, 0.05, 0.05, deep, rail));
        if (near && pick(bp, 14 + n, [1, 0])) {
          const c = pick(bp, 15 + n, ['#5f8a4a', '#6d9a55', '#4f7d4d']);
          put(
            on('s', u + bw * 0.3, y0 + 0.01, 0.34, 0.3, 0.3, '#a8623f', undefined, 0.5),
            leaves(u + bw * 0.3, y0 + 0.26, d / 2 + 0.66, 0.6, 0.6, 0.5, c, n),
          );
        }
        continue;
      }
      if (op.kind === 'shopfront') {
        const c = shade(doorColour(bp), -0.12);
        put(on('s', u, FOOT, op.w + 0.24, sill - 0.04, 0.06, c));
        for (const k of [-1, 1]) put(on('s', u + k * (op.w / 2 + 0.07), FOOT, 0.14, sill + h + 0.1, 0.09, shade(c, 0.1)));
        put(on('s', u, top, op.w + 0.24, 0.1, 0.1, shade(c, 0.1)), on('s', u, top + 0.1, op.w, 0.07, 0.13, bp.stylePack.glowColor, { glow: true }));
        continue;
      }
      if (!front && !near) {
        if (op.side !== 'n')
          put(on(op.side, u, foot - 0.08, op.w + 0.16, 0.08, 0.08, bp.kit === 'medieval' || bp.kit === 'solarpunk' ? frame : stone));
        continue;
      }
      switch (bp.kit) {
        case 'medieval': {
          if (bp.stone) {
            const dressed = shade(RUBBLE, 0.16);
            put(
              on(op.side, u, foot - 0.1, op.w + 0.3, 0.1, 0.1, dressed),
              on(op.side, u, top, op.w + 0.2, 0.24, 0.05, dressed, splay(op.w + 0.2, 0.05, flat)),
            );
            if (front) for (const k of [-1, 1]) put(on('s', u + k * (op.w / 2 + 0.07), foot, 0.14, h, 0.05, dressed));
            break;
          }
          put(on(op.side, u, foot - 0.07, op.w + 0.2, 0.09, 0.1, OAK), on(op.side, u, top - 0.01, op.w + 0.2, 0.1, 0.08, OAK));
          if (front && pick(bp, 16 + n, [1, 1, 1, 0])) {
            const c = pick(bp, 17, ['#7a5a3a', '#5e6e4c', '#7d4438', '#56687a']);
            for (const k of [-1, 1]) put(on('s', u + k * (op.w / 2 + 0.24), foot, 0.42, h, 0.045, c, { finish: 'boards' }));
          }
          if (front && lv > 0 && pick(bp, 18 + n, [1, 0, 0])) {
            put(on('s', u, foot - 0.2, op.w, 0.17, 0.22, '#6b4a30'));
            if (near) put(...windowBox(u, foot - 0.08, d / 2 + 0.13, op.w, pick(bp, 19 + n, ['#6f9a4f', '#b5564f', '#c9a24a']), n));
          }
          break;
        }
        case 'industrial':
        case 'steampunk':
          put(on(op.side, u, foot - 0.1, op.w + 0.24, 0.1, 0.12, stone));
          put(on(op.side, u, top, op.w + 0.06, 0.27, 0.045, stone, splay(op.w + 0.06, 0.045, flat)));
          if (front) put(on('s', u, top - 0.02, 0.17, 0.34, 0.085, bp.kit === 'steampunk' ? bp.trimColor : shade(stone, 0.1)));
          break;
        case 'arcane': {
          put(on(op.side, u, foot - 0.12, op.w + 0.26, 0.12, 0.13, stone));
          if (front) {
            // A pointed hood over a slim window.
            put({ s: 'gable', across: true, x: u, y: top + 0.02, z: d / 2 + 0.06, w: op.w + 0.36, h: 0.44, d: 0.12, c: stone });
            for (const k of [-1, 1]) put(on('s', u + k * (op.w / 2 + 0.08), foot, 0.12, h, 0.08, stone));
          } else put(on(op.side, u, top, op.w + 0.26, 0.13, 0.1, stone));
          break;
        }
        case 'solarpunk':
          put(on(op.side, u, foot - 0.07, op.w + 0.16, 0.07, 0.1, frame));
          if (front) put(on('s', u, top + 0.05, op.w + 0.3, 0.06, 0.5, '#a97f55'));
          if (front && pick(bp, 20 + n, [1, 0])) {
            put(on('s', u, foot - 0.28, op.w - 0.1, 0.22, 0.27, '#a97f55', { finish: 'boards' }));
            if (near) put(...windowBox(u, foot - 0.12, d / 2 + 0.16, op.w, pick(bp, 21 + n, ['#4f9a55', '#79a84a', '#3f8c4f']), n));
          }
          break;
        default: {
          put(on(op.side, u, foot - 0.08, op.w + 0.16, 0.08, 0.1, stone));
          if (front && wallLook(bp, lv).finish === 'brick') put(on('s', u, top, op.w + 0.12, 0.2, 0.025, stone));
          else if (front && pick(bp, 22, [1, 0])) {
            for (const k of [-1, 1]) put(on('s', u + k * (op.w / 2 + 0.06), foot, 0.12, h, 0.03, stone));
            put(on('s', u, top, op.w + 0.24, 0.12, 0.03, stone));
          }
        }
      }
    }
  }

  // --- Buttresses, posts and pipes that run up the whole front.
  const wallTop = FOOT + bp.storeys * fH;
  level = 0;
  if (bp.kit === 'arcane') {
    for (const k of [-1, 1])
      put(
        on('s', k * (w / 2 - 0.2), 0, 0.5, wallTop - 0.3, 0.32, shade(bp.wallColor, -0.05), { finish: 'ashlar', top: [0.38, 0.1], lean: [0, -0.11] }),
      );
    level = bp.storeys - 1;
    band(wallTop - 0.24, 0.24, 0.16, stone);
    if (near) for (let x = -w / 2 + 0.35; x < w / 2 - 0.2; x += 0.62) put(on('s', x, wallTop - 0.42, 0.18, 0.18, 0.13, stone));
  }
  if (bp.kit === 'industrial' || bp.kit === 'steampunk') {
    level = bp.storeys - 1;
    band(wallTop - 0.2, 0.2, 0.17, bp.kit === 'steampunk' ? '#5b4634' : stone);
    if (near) for (let x = -w / 2 + 0.3; x < w / 2 - 0.2; x += 0.46) put(on('s', x, wallTop - 0.34, 0.16, 0.14, 0.13, stone));
  }
  if (bp.kit === 'steampunk') {
    // Steam comes up from the street in a pipe with a gauge on it.
    level = 0;
    const fronts = bp.windows.filter((o) => o.side === 's' && o.storey === bp.storeys - 1).length;
    const x = -w / 2 + w / Math.max(2, fronts);
    const pipe = bp.trimColor;
    put(on('s', x, 0.1, 0.13, wallTop - 0.4, 0.13, pipe, { line: true }, 0.05));
    for (let y = 1.1; y < wallTop - 0.4; y += near ? 1.55 : 3.1) put(on('s', x, y, 0.21, 0.1, 0.2, shade(pipe, -0.25)));
    if (near)
      put(
        { ...ball(x, 1.62, d / 2 + 0.23, 0.34, '#efe6cf'), w: 0.34, h: 0.34, d: 0.08 },
        on('s', x, 1.79, 0.02, 0.12, 0.02, '#7a2c22', undefined, 0.27),
      );
  }

  // --- Round the front door.
  level = 0;
  if (door && door.kind === 'door') {
    const wide = door.w;
    const hoodY = hoodYOf(bp);
    const deep = HOOD[bp.kit]!;
    const posts = (c: string, pw: number, deep: number) => {
      for (const k of [-1, 1]) put(on('s', k * (wide / 2 + pw / 2 + 0.06), 0, pw, doorTop + 0.02, deep, c));
      put(on('s', 0, doorTop + 0.02, wide + pw * 2 + 0.2, 0.16, deep + 0.04, c));
    };
    const lampY = isScaled(bp) ? Math.min(1.92, doorTop - 0.14) : 1.92;
    const lamp = (k: number, c = '#ffd98f') =>
      put(
        on('s', k * (wide / 2 + 0.52), lampY, 0.16, 0.26, 0.16, c, { glow: true }, 0.04),
        on('s', k * (wide / 2 + 0.52), lampY + 0.26, 0.22, 0.05, 0.24, IRON),
      );
    if (bp.kit === 'medieval') {
      posts(OAK, 0.16, 0.12);
      lamp(1);
      if (home) {
        // A little roof of its own keeps the rain off the step.
        put(on('s', 0, hoodY, wide + 1, 0.3, 0.05, '#7d5a3c', { finish: 'boards', lean: [0, 0.05 - deep] }, deep - 0.05));
        for (const k of [-1, 1]) put(on('s', k * (wide / 2 + 0.34), hoodY - 0.5, 0.09, 0.56, 0.09, OAK, { lean: [0, 0.5] }));
      }
      if (near)
        put(
          cyl(-w / 2 + 0.7, 0, d / 2 + 0.42, 0.56, 0.82, '#7a5636', 0.92),
          cyl(-w / 2 + 0.7, 0.55, d / 2 + 0.42, 0.6, 0.06, IRON, 1),
          cyl(-w / 2 + 0.7, 0.2, d / 2 + 0.42, 0.6, 0.06, IRON, 1),
        );
    } else if (bp.kit === 'industrial') {
      posts(stone, 0.2, 0.12);
      if (home) put(on('s', 0, hoodY, wide + 1, 0.12, deep, stone));
      lamp(1);
      if (near)
        put(
          on('s', -wide / 2 - 0.72, 0, 0.05, 0.22, 0.3, IRON, undefined, 0.16),
          on('s', -wide / 2 - 0.72, 0.18, 0.26, 0.04, 0.05, IRON, undefined, 0.3),
        );
    } else if (bp.kit === 'steampunk') {
      posts('#5b4634', 0.18, 0.13);
      if (home) put(on('s', 0, hoodY, wide + 1, 0.1, deep, bp.trimColor));
      for (const k of [-1, 1]) lamp(k, '#ffcf7a');
    } else if (bp.kit === 'arcane') {
      posts(stone, 0.2, 0.16);
      if (home) put({ s: 'gable', across: true, x: 0, y: hoodY - 0.04, z: d / 2 + deep / 2, w: wide + 1.1, h: 0.62, d: deep, c: stone });
      for (const k of [-1, 1]) lamp(k, bp.stylePack.glowColor);
    } else if (bp.kit === 'solarpunk') {
      posts(frame, 0.12, 0.1);
      if (!shop) put(on('s', 0, hoodY, wide + 1.7, 0.1, home ? deep : 0.6, '#a97f55', { finish: 'boards' }));
      if (near)
        for (const k of [-1, 1])
          put(
            on('s', k * 1.9, 0, 0.56, 0.44, 0.44, '#a97f55', { finish: 'boards' }, 0.12),
            leaves(k * 1.9, 0.36, d / 2 + 0.34, 0.8, 0.8, 0.6, '#4f9a55', k + 3),
          );
      lamp(1, '#e9fff2');
    } else {
      posts(frame, 0.09, 0.07);
      if (!shop) put(on('s', 0, hoodY, wide + 1.1, 0.1, deep, pick(bp, 23, ['#5b6168', '#d3cabb', '#8a6a4c'])));
      lamp(1, '#fff0c9');
      if (near && home) {
        put(on('s', wide / 2 + 0.52, 1.42, 0.16, 0.26, 0.04, '#5b6168'));
        put(on('s', 1.62, 0, 0.42, 0.38, 0.42, '#a8623f', { top: [0.5, 0.5] }, 0.12), leaves(1.62, 0.3, d / 2 + 0.34, 0.72, 0.86, 0.6, '#5f8a4a', 5));
      }
    }
  }
  // Something green has got a hold on some of them.
  if (near && bp.kit !== 'modern' && bp.kit !== 'steampunk' && pick(bp, 24, bp.kit === 'solarpunk' ? [1, 1, 0] : [1, 0, 0]))
    for (let i = 0; i < 5; i++)
      put(
        leaves(
          w / 2 - 0.42 - (i % 2) * 0.3,
          0.2 + i * 0.72,
          d / 2 + 0.1,
          0.95 - i * 0.08,
          1.05,
          0.26,
          pick(bp, 25, ['#4d7a45', '#5f8a4a', '#6d8f4a']),
          i + 40,
        ),
      );
  return out;
}

/** How far the hood over a home's front door stands out, and with it the plate that hangs from it. */
const HOOD: Record<string, number> = { modern: 0.85, medieval: 0.72, industrial: 0.42, steampunk: 0.5, arcane: 0.34, solarpunk: 1 };
const HOOD_Y = 2.94;
const isScaled = (bp: Pick<BuildingBlueprint, 'scaleTraditionId'>): boolean => !!bp.scaleTraditionId && bp.scaleTraditionId !== 'standard';
const hoodYOf = (bp: Pick<BuildingBlueprint, 'storeyH' | 'scaleTraditionId'>): number =>
  isScaled(bp) ? Math.min(HOOD_Y, 0.3 + bp.storeyH - 0.34) : HOOD_Y;

/** The board a building's name is on: small and by the door on somebody's home, across the front of a shop. Above it nothing sticks out. */
export function nameBoard(bp: BuildingBlueprint): PropPart[] {
  const { w, d } = bp.footprint;
  const c =
    bp.kit === 'medieval'
      ? '#3b2a1d'
      : bp.kit === 'solarpunk'
        ? '#e4d3a8'
        : bp.kit === 'arcane'
          ? '#2f2b4a'
          : shade(bp.kit === 'modern' ? doorColour(bp) : bp.trimColor, -0.5);
  const wood = bp.kit === 'medieval' || bp.kit === 'solarpunk' ? { finish: 'boards' as const } : {};
  if (bp.category === 'home') {
    const deep = HOOD[bp.kit] ?? 0.4;
    return [{ ...box(0, hoodYOf(bp) - 0.3, d / 2 + deep + 0.03, 1.9, 0.3, 0.06, c), ...wood, board: true }];
  }
  const wide = Math.min(w - 1.6, 5.6);
  // On a low house the board hangs before the gutter, which would lie over its upper edge otherwise.
  const low = bp.storeys === 1 && (bp.roof === 'gable' || bp.roof === 'spire') ? 0.34 : 0;
  // Beside the board there has to be wall left for the arm.
  const arm = wide / 2 + 0.3;
  const hangs = bp.kit !== 'modern' && emblemOf(bp.placeKind, bp.kit) && arm < w / 2 - 0.1;
  const boardY = isScaled(bp) ? Math.min(2.78, 0.3 + bp.storeyH - 0.72) : 2.78;
  return [
    { ...box(0, boardY, d / 2 + 0.12 + low, wide, 0.62, 0.24, c), ...wood, board: true },
    box(0, boardY + 0.62, d / 2 + 0.15 + low, wide + 0.12, 0.07, 0.3, shade(c, 0.2)),
    ...(hangs ? hangingSign(arm, boardY - 0.12, d / 2, c, IRON).map((p) => ({ ...p, ...(p.hangs ? wood : {}) })) : []),
  ];
}

/** A striped awning, sloping down from the wall. */
export function awningParts(bp: BuildingBlueprint): PropPart[] {
  const { w, d } = bp.footprint;
  const n = Math.max(4, Math.round(w / 0.9));
  const awnY = isScaled(bp) ? Math.min(2.55, 0.3 + bp.storeyH - 0.42) : 2.55;
  return Array.from({ length: n }, (_, i) => {
    const c = i % 2 ? '#fbf3e2' : bp.accentColor;
    const x = -w / 2 + (i + 0.5) * (w / n);
    return [
      { ...box(x, awnY, d / 2 + 1.05, w / n, 0.2, 0.05, c), lean: [0, -1] as [number, number] },
      box(x, awnY - 0.15, d / 2 + 1.06, w / n, 0.16, 0.04, shade(c, -0.08)),
    ];
  }).flat();
}

/** How high a pitched roof rises over the walls. */
export function roofRise(bp: BuildingBlueprint): number {
  const d = bp.footprint.d;
  if (bp.kit === 'medieval') return Math.min(3.9, d * 0.44);
  if (bp.kit === 'arcane') return Math.min(4.2, d * 0.44);
  return Math.min(2.8, d * 0.32);
}

/** What lies on a pitched roof. */
function roofLook(bp: BuildingBlueprint): WallLook {
  if (bp.kit === 'medieval')
    return bp.storeys === 1 && pick(bp, 26, [1, 1, 0]) ? { colour: '#b0914f', finish: 'thatch' } : { colour: bp.roofColor, finish: 'tiles' };
  if (bp.kit === 'steampunk') return { colour: bp.roofColor, finish: 'seamed' };
  if (bp.kit === 'modern') return ruddy(bp.roofColor) ? { colour: bp.roofColor, finish: 'tiles' } : { colour: bp.roofColor, finish: 'slate' };
  return { colour: bp.roofColor, finish: 'slate' };
}

/** Where smoke leaves the chimney, or null where there is none. */
export function chimneyTop(bp: BuildingBlueprint): { x: number; y: number; z: number } | null {
  if (!bp.hasChimney || !isDressed(bp)) return null;
  const { w, d } = bp.footprint;
  const wall = FOOT + bp.storeys * bp.storeyH;
  return { x: -w * 0.28, y: wall + (bp.roof === 'gable' || bp.roof === 'spire' ? roofRise(bp) + 0.75 : 1.75) + 0.44, z: -d * 0.16 };
}

/** A second gable that faces the street, over the bay where there is one. */
function frontGable(bp: Dressable): { x: number; wide: number; high: number; deep: number } | null {
  const { w, d } = bp.footprint;
  const bay = bayAt(bp);
  if (bp.stone || isBarn(bp) || w < 9 || roofLook(bp).finish === 'thatch' || !(bay !== null || pick(bp, 33, [1, 0, 0]))) return null;
  const wide = Math.min(4.4, w * 0.34);
  const rise = roofRise(bp);
  const high = Math.min(rise * 0.82, wide * 0.55);
  const half = d / 2 + 0.4;
  // As far back as the slope of the roof behind it is lower than its ridge.
  return { x: bay ?? pick(bp, 34, [-1, 1]) * w * 0.27, wide, high, deep: half * (high / rise) + 0.3 };
}

/** The roof and all that stands on it. */
export function roofParts(bp: BuildingBlueprint, tier: FrontTier, paneTone: string): PropPart[] {
  const near = tier === 'near';
  const { w, d } = bp.footprint;
  const y = FOOT + bp.storeys * bp.storeyH;
  const out: PropPart[] = [];
  const stone = stoneOf(bp);
  const chimney = chimneyTop(bp);
  const upper = wallLook(bp, bp.storeys - 1);
  if (bp.roof === 'gable' || bp.roof === 'spire') {
    const { colour, finish } = roofLook(bp);
    const rise = roofRise(bp);
    const deep = d + (finish === 'thatch' ? 1.1 : 0.8);
    const half = deep / 2;
    const skin = finish ? { finish } : {};
    out.push({ s: 'gable', x: 0, y, z: 0, w: w + 0.24, h: rise, d: deep, c: colour, ...skin });
    // The end walls go up to it.
    for (const k of [-1, 1])
      out.push({
        s: 'gable',
        x: k * (w / 2 + 0.13),
        y,
        z: 0,
        w: 0.06,
        h: rise * (1 - 0.34 / half),
        d: deep - 0.68,
        c: upper.colour,
        ...(upper.finish ? { finish: upper.finish } : {}),
      });
    out.push(box(0, y + rise - 0.1, 0, w + 0.34, 0.16, finish === 'thatch' ? 0.62 : 0.26, shade(colour, -0.2)));
    if (bp.kit !== 'medieval')
      for (const k of [-1, 1]) out.push(box(0, y - 0.04, k * (half + 0.03), w + 0.3, 0.12, 0.13, bp.kit === 'steampunk' ? bp.trimColor : '#4d555c'));
    const front = frontGable(bp);
    if (front) {
      const { x, wide, high, deep: run } = front;
      const z = d / 2 + 0.32 - run / 2;
      out.push(
        { s: 'gable', across: true, x, y: y - 0.02, z, w: wide + 0.5, h: high, d: run, c: colour, ...skin },
        {
          s: 'gable',
          across: true,
          x,
          y: y - 0.02,
          z: d / 2 + 0.33,
          w: wide,
          h: high * (wide / (wide + 0.5)),
          d: 0.06,
          c: upper.colour,
          ...(upper.finish ? { finish: upper.finish } : {}),
        },
        box(x, y + high * 0.2, d / 2 + 0.37, 0.62, high * 0.42, 0.05, frameColour(bp)),
        box(x, y + high * 0.2 + 0.05, d / 2 + 0.4, 0.5, high * 0.42 - 0.1, 0.03, paneTone),
      );
    }
    // Windows in the roof, where there is room for somebody under it.
    if (!front && rise > 2.6 && finish !== 'thatch' && w > 8 && pick(bp, 27, [1, 1, 0])) {
      const n = pick(bp, 28, w > 12 ? [2, 3] : [1, 2]);
      const [z0, z1] = [half * 0.64, half * 0.2];
      const foot = y + rise * (1 - z0 / half) - 0.06;
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * (w - 1.6);
        if (chimney && Math.abs(x - chimney.x) < 0.2 && z1 < 0) continue;
        out.push(
          { ...box(x, foot, (z0 + z1) / 2, 1.16, 1, z0 - z1, upper.colour), ...(upper.finish ? { finish: upper.finish } : {}) },
          { s: 'gable', across: true, x, y: foot + 1, z: (z0 + z1) / 2 + 0.05, w: 1.46, h: 0.5, d: z0 - z1 + 0.24, c: colour, ...skin },
          { s: 'gable', across: true, x, y: foot + 1, z: z0 + 0.15, w: 1.2, h: 0.36, d: 0.06, c: upper.colour },
          box(x, foot + 0.2, z0 + 0.02, 0.84, 0.76, 0.04, frameColour(bp)),
          box(x, foot + 0.26, z0 + 0.05, 0.7, 0.64, 0.03, paneTone),
        );
        if (near) out.push(box(x, foot + 0.26, z0 + 0.075, 0.05, 0.64, 0.03, frameColour(bp)));
      }
    }
    if (bp.roof === 'spire') {
      if (bp.category !== 'infill')
        out.push(
          cyl(0, y + rise - 0.2, 0, 0.8, 0.5, stone, 0.7),
          cyl(0, y + rise + 0.3, 0, 0.44, 0.12, bp.trimColor, 1),
          cyl(0, y + rise + 0.42, 0, 0.36, 1.9, bp.accentColor, 0.1, true),
        );
      for (const k of [-1, 1]) out.push(cyl(k * (w / 2 + 0.05), y + rise, 0, 0.14, 0.7, bp.trimColor, 0.2));
    }
  } else if (bp.roof === 'dome') {
    const dia = Math.min(w, d) * 0.7;
    const lead = shade(bp.roofColor, -0.3);
    out.push(box(0, y, 0, w + 0.24, 0.3, d + 0.24, '#5b4634'), { ...box(0, y + 0.3, 0, w - 0.1, 0.06, d - 0.1, lead), finish: 'seamed' });
    for (const k of [-1, 1]) out.push(box(0, y + 0.3, k * (d / 2 - 0.06), w, 0.34, 0.16, stone));
    // Drum, two courses of copper and a lantern on top.
    out.push(
      cyl(0, y + 0.36, 0, dia, 0.7, upper.colour),
      cyl(0, y + 1.06, 0, dia * 1.05, 0.12, bp.trimColor),
      cyl(0, y + 1.18, 0, dia, 0.95, bp.roofColor, 0.82),
      cyl(0, y + 2.13, 0, dia * 0.82, 0.75, shade(bp.roofColor, 0.07), 0.42),
      cyl(0, y + 2.88, 0, dia * 0.24, 0.55, '#ffe0a0', 0.9, true),
      cyl(0, y + 3.43, 0, dia * 0.3, 0.5, bp.trimColor, 0.1),
    );
  } else if (bp.roof === 'sawtooth') {
    const bays = Math.max(2, Math.round(w / 3.4));
    out.push(box(0, y, 0, w + 0.24, 0.28, d + 0.24, stone));
    for (let i = 0; i < bays; i++)
      out.push({
        s: 'gable',
        x: -w / 2 + ((i + 0.5) * w) / bays,
        y: y + 0.28,
        z: 0,
        w: w / bays - 0.12,
        h: 1.35,
        d: d - 0.2,
        c: bp.roofColor,
        across: true,
        finish: 'slate',
      });
  } else if (bp.roof === 'green') {
    out.push(box(0, y, 0, w + 0.3, 0.34, d + 0.3, '#8a6440'), { ...box(0, y + 0.34, 0, w - 0.1, 0.05, d - 0.1, bp.roofColor), finish: 'earth' });
    const n = Math.max(2, Math.floor(w / 3));
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * (w - 0.8);
      out.push(
        { ...box(x, y + 0.5, 0.1 + d * 0.16, 2, 0.8, 0.07, '#22406a'), lean: [0, -1.1] },
        box(x, y + 0.36, d * 0.16 - 0.9, 0.1, 0.86, 0.1, '#8b949c'),
      );
    }
    if (near)
      for (let i = 0; i < 5; i++)
        out.push({
          s: 'leaves',
          cut: 'small',
          seed: bp.seed + i,
          x: ((i + 0.5) / 5 - 0.5) * (w - 0.6),
          y: y + 0.26,
          z: d / 2 - 0.25,
          w: 1.4,
          h: 0.55,
          d: 0.6,
          c: i % 2 ? '#5fa04f' : '#418a4c',
        });
    if (bp.category !== 'infill')
      out.push(cyl(-w * 0.34, y + 0.36, -d * 0.26, 0.12, 2, '#eef2f4', 0.85), cyl(-w * 0.34, y + 1.5, -d * 0.26, 0.46, 1, '#d5e6dc', 0.95));
  } else {
    out.push(box(0, y, 0, w + 0.22, 0.26, d + 0.22, stone), { ...box(0, y + 0.26, 0, w - 0.1, 0.06, d - 0.1, bp.roofColor), finish: 'asphalt' });
    out.push(
      box(w * 0.22, y + 0.32, -d * 0.1, 2.2, 1.5, 1.8, shade(upper.colour, -0.08)),
      box(-w * 0.04, y + 0.32, d * 0.16, 1.2, 0.7, 0.9, '#9aa5ad'),
    );
    if (near) out.push(box(w * 0.4, y + 0.3, d * 0.2, 0.04, 1.6, 0.04, '#6b737a'), box(w * 0.4, y + 1.7, d * 0.2, 0.7, 0.03, 0.03, '#6b737a'));
  }
  if (chimney) {
    const from = bp.roof === 'gable' || bp.roof === 'spire' ? y + roofRise(bp) * 0.45 : y + 0.3;
    const top = chimney.y - 0.44;
    const brick = bp.kit === 'medieval' || bp.kit === 'arcane';
    out.push(
      { ...box(chimney.x, from, chimney.z, 0.94, top - from, 0.72, brick ? shade(RUBBLE, -0.1) : '#8f5a48'), finish: brick ? 'rubble' : 'brick' },
      box(chimney.x, top, chimney.z, 1.08, 0.12, 0.86, '#cfc7b8'),
    );
    for (const k of [-0.2, 0.2]) out.push(cyl(chimney.x + k, top + 0.12, chimney.z, 0.22, 0.32, '#b8684f', 0.82));
  }
  return out;
}

/** A house so far off that only its walls, its roof and its rows of windows show: the same height and colours as close by. */
export function farParts(bp: BuildingBlueprint, paneTone: string): PropPart[] {
  const { w, d } = bp.footprint;
  const y = FOOT + bp.storeys * bp.storeyH;
  const foot = plinthLook(bp);
  const [low, up] = [wallLook(bp, 0), wallLook(bp, bp.storeys - 1)];
  const laid = (p: PropPart, look: WallLook): PropPart => (look.finish ? { ...p, finish: look.finish } : p);
  const one = low.colour === up.colour;
  const out: PropPart[] = [
    box(0, 0, 0, w + 0.08, FOOT, d + 0.08, foot.colour),
    laid(box(0, FOOT, 0, w, one ? y - FOOT : bp.storeyH, d, low.colour), low),
    ...(one ? [] : [laid(box(0, FOOT + bp.storeyH, 0, w, y - FOOT - bp.storeyH, d, up.colour), up)]),
  ];
  const pitched = bp.roof === 'gable' || bp.roof === 'spire';
  if (pitched) {
    const look = roofLook(bp);
    out.push(laid({ s: 'gable', x: 0, y, z: 0, w: w + 0.24, h: roofRise(bp), d: d + (look.finish === 'thatch' ? 1.1 : 0.8), c: look.colour }, look));
    if (bp.roof === 'spire' && bp.category !== 'infill') out.push(cyl(0, y + roofRise(bp) - 0.2, 0, 0.4, 2.52, bp.accentColor, 0.1, true));
  } else if (bp.roof === 'dome') {
    const dia = Math.min(w, d) * 0.7;
    out.push(box(0, y, 0, w + 0.24, 0.5, d + 0.24, '#5b4634'), cyl(0, y + 0.5, 0, dia, 3.43, bp.roofColor, 0.3));
  } else if (bp.roof === 'sawtooth') {
    out.push({ s: 'gable', x: 0, y, z: 0, w, h: 1.63, d: d - 0.2, c: bp.roofColor, across: true });
  } else if (bp.roof === 'green') {
    out.push(box(0, y, 0, w + 0.3, 0.38, d + 0.3, bp.roofColor));
    // The solar panels, as one long row.
    out.push({ ...box(0, y + 0.5, 0.1 + d * 0.16, w - 1.2, 0.8, 0.07, '#22406a'), lean: [0, -1.1] });
    if (bp.category !== 'infill') out.push(cyl(-w * 0.34, y + 0.36, -d * 0.26, 0.3, 2.14, '#d5e6dc', 0.95));
  } else {
    out.push(box(0, y, 0, w + 0.22, 0.32, d + 0.22, bp.roofColor), box(w * 0.22, y + 0.32, -d * 0.1, 2.2, 1.5, 1.8, shade(up.colour, -0.08)));
  }
  const chimney = chimneyTop(bp);
  if (chimney) {
    const from = pitched ? y + roofRise(bp) * 0.45 : y + 0.3;
    out.push(box(chimney.x, from, chimney.z, 0.94, chimney.y - from, 0.72, '#8f5a48'));
  }
  if (bp.hasSmokestack) out.push(cyl(w * 0.34, y, -d * 0.24, 0.72, 4.6, bp.trimColor, 0.72));
  for (const lv of new Set([0, bp.storeys - 1]))
    if (bp.windows.some((o) => o.side === 's' && o.storey === lv))
      out.push({ ...box(0, FOOT + lv * bp.storeyH + 1.05, d / 2 + 0.025, Math.max(0.8, w - 1.4), 0.9, 0.04, paneTone), flush: true });
  return out;
}

/** Barred glass in a wall seen from further off: one frame, one pane, one bar. */
export function farGlass(bp: BuildingBlueprint, op: BlueprintOpening, paneTone: string): PropPart[] {
  const on = wallKit(bp);
  const y0 = FOOT + op.storey * bp.storeyH;
  const [foot, h] = [y0 + sillOf(op), glassHeight(op, bp.storeyH)];
  const flush = { flush: true as const };
  const pane = on(op.side as Side, op.offset, foot, op.w, h, 0.03, paneTone, flush);
  if (op.side !== 's') return [pane];
  const frame = frameColour(bp);
  return [
    pane,
    ...bars(bp, op, h)
      .slice(0, 2)
      .map(([dx, dy, bw, bh]) => on('s', op.offset + dx, foot + dy, bw, bh, 0.02, frame, flush, 0.03)),
  ];
}
