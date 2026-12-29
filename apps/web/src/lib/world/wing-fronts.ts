import { usualWindow, type BlueprintOpening, type BlueprintSide, type BuildingBlueprint, type MassingVolume } from '@lifesim/bundled';
import { canDress, farGlass, farParts, frontParts, isBarn, roofParts, STONE, wallLook, type Dressable, type FrontTier } from './house-fronts';
import { civicStone, isClassical } from './landmark-fronts';
import { box, cyl, shade, type PropPart } from './prop-parts';

// Large buildings are put together from wings: the nave and the tower of a chapel, the hall and the cells of a
// courthouse. Each wing is dressed here as if it were a house of its own, with windows wherever its wall is in the open.

export interface Wing {
  /** The wing, described as a house. */
  bp: Dressable;
  vol: MassingVolume;
  /** How far its middle and its floor are from those of the whole building. */
  x: number;
  y: number;
  z: number;
}

/** Wings without windows: they guard something, or somebody. */
const BLIND = new Set(['curtain', 'cellblock', 'gatehouse']);
const SIDES: readonly BlueprintSide[] = ['s', 'n', 'e', 'w'];
export const outward = (side: BlueprintSide): [number, number] => (side === 's' ? [0, 1] : side === 'n' ? [0, -1] : side === 'e' ? [1, 0] : [-1, 0]);

/** Which side of the cells the yard is on, where there is one. */
export function yardSide(bp: BuildingBlueprint): 's' | 'n' | null {
  const [cells, yard] = ['cellblock', 'yard'].map((role) => bp.massing.volumes.find((v) => v.role === role));
  return cells && yard ? (yard.z > cells.z ? 's' : 'n') : null;
}
/** The yard a wing of cells looks on to. */
export const yardOf = (bp: BuildingBlueprint, cells: MassingVolume): MassingVolume | undefined =>
  bp.massing.volumes.find((v) => v.role === 'yard' && Math.abs(v.x - cells.x) < 0.6);
/** How far along its wall the court's door to the cells is: across from theirs. */
export const cellsBeside = (bp: BuildingBlueprint, court: MassingVolume): number =>
  (bp.massing.volumes.find((v) => v.role === 'cellblock')?.z ?? court.z) - court.z;

/** The way through a wing's wall at street level, where it has one. The same as where you can walk. */
export function wingDoor(bp: BuildingBlueprint, vol: MassingVolume, side: BlueprintSide): BlueprintOpening | null {
  const role = vol.role ?? '';
  const front = vol.z + vol.d / 2 >= bp.footprint.d / 2 - 0.6;
  const yard = role === 'cellblock' ? yardSide(bp) : null;
  const has =
    vol.doorSides?.includes(side) ??
    (yard === side ||
      (side === 's'
        ? front || ['main', 'keep', 'nave', 'belltower', 'ticket-office', 'courtroom', 'grand-hall'].includes(role)
        : side === 'n'
          ? role === 'lobby' || role === 'belltower'
          : role === 'wing' || role === (side === 'w' ? 'cellblock' : 'courtroom')));
  if (!has) return null;
  const flat = side === 's' || side === 'n';
  const span = flat ? vol.w : vol.d;
  const w = Math.min(span * 0.45, role === 'ticket-office' || role === 'lobby' || yard === side ? 1.4 : 1.8);
  const reach = span / 2 - w / 2 - 0.15;
  const aside = role !== 'courtroom' ? 0 : side === 's' ? -vol.x : side === 'e' ? cellsBeside(bp, vol) : 0;
  const offset = Math.max(-reach, Math.min(reach, aside));
  const kind = side === 's' && offset === 0 && !behind(bp, vol, 's', 0, 0) ? 'door' : 'wide-door';
  return { kind, storey: 0, side, offset, w, h: 2.35 };
}

/** Whether another wing stands right against the wall there. */
function behind(bp: BuildingBlueprint, vol: MassingVolume, side: BlueprintSide, along: number, storey: number): boolean {
  const [nx, nz] = outward(side);
  const x = vol.x + (nx ? nx * (vol.w / 2 + 0.25) : along);
  const z = vol.z + (nz ? nz * (vol.d / 2 + 0.25) : along);
  const level = (vol.baseStorey ?? 0) + storey;
  return bp.massing.volumes.some((v) => {
    if (v === vol || v.isVoid || v.kind === 'courtyard' || v.kind === 'canopy') return false;
    const from = v.baseStorey ?? 0;
    if (level < from || level >= from + v.storeys) return false;
    const [dx, dz] = [Math.abs(x - v.x) / (v.w / 2), Math.abs(z - v.z) / (v.d / 2)];
    return v.kind === 'rect' ? dx < 1 && dz < 1 : Math.hypot(dx, dz) < 1;
  });
}

function windowsOf(bp: BuildingBlueprint, vol: MassingVolume, doors: readonly BlueprintOpening[]): BlueprintOpening[] {
  if (BLIND.has(vol.role ?? '') || isBarn(bp) || (bp.archetype === 'casino-theatre' && vol.role === 'grand-hall')) return [];
  // Behind the walls of a castle there are slits.
  const usual = usualWindow(bp.kit);
  const one =
    bp.archetype === 'castle-keep'
      ? { w: 0.4, h: 1.3, sill: 1.05, apart: 3.2 }
      : // A works hall is lit by few and large ones.
        vol.role === 'factory' && vol.w >= 16
        ? { ...usual, w: 2.4, h: Math.max(usual.h, 1.6), apart: 4 }
        : usual;
  const out: BlueprintOpening[] = [];
  for (let storey = 0; storey < vol.storeys; storey++)
    for (const side of SIDES) {
      if (storey === 0 && (vol.openSides?.includes(side) || (side === 'n' && vol.d <= 8.5))) continue;
      const span = side === 's' || side === 'n' ? vol.w : vol.d;
      if (span < one.w + 1.2) continue;
      const n = Math.max(1, Math.floor((span - 0.9) / one.apart));
      const door = storey === 0 ? doors.find((o) => o.side === side) : undefined;
      for (let i = 0; i < n; i++) {
        const offset = ((i + 0.5) / n - 0.5) * span;
        if (door && Math.abs(offset - door.offset) < (door.w + one.w) / 2 + 0.35) continue;
        if ([-1, 0, 1].some((k) => behind(bp, vol, side, offset + k * (one.w / 2 + 0.15), storey))) continue;
        out.push({ kind: 'window', storey, side, offset, w: one.w, h: one.h, sill: one.sill });
      }
    }
  return out;
}

/** A wing as a house, or null where the building's kind or shape has a look of its own. */
export function wingOf(bp: BuildingBlueprint, vol: MassingVolume): Wing | null {
  if (!canDress(bp) || vol.kind !== 'rect' || vol.isVoid) return null;
  const court = bp.archetype === 'courthouse-jail' && isClassical(bp);
  const stone = court || vol.wallStyle === 'stone';
  const doors = SIDES.map((side) => wingDoor(bp, vol, side)).filter((o) => o !== null);
  return {
    vol,
    x: vol.x,
    y: (vol.baseStorey ?? 0) * bp.storeyH,
    z: vol.z,
    bp: {
      ...bp,
      footprint: { ...bp.footprint, w: vol.w, d: vol.d },
      storeys: vol.storeys,
      roof: ROOFS.has(vol.roof ?? bp.roof) ? ((vol.roof ?? bp.roof) as BuildingBlueprint['roof']) : 'flat',
      wallColor: court
        ? shade(civicStone(bp), vol.role === 'cellblock' ? -0.1 : 0)
        : (vol.wallColor ?? (stone && bp.kit === 'medieval' ? STONE : bp.wallColor)),
      roofColor: vol.roofColor ?? bp.roofColor,
      category: isBarn(bp) ? 'barn' : 'civic',
      hasChimney: false,
      hasSmokestack: false,
      hasAwning: false,
      doors,
      windows: windowsOf(bp, vol, doors),
      stone,
    },
  };
}

/** Puts what was made for the wing where the wing stands. */
export function atWing(wing: Wing, parts: readonly PropPart[]): PropPart[] {
  const up = wing.vol.baseStorey ?? 0;
  return parts.map((p) => ({
    ...p,
    x: p.x + wing.x,
    y: p.y + wing.y,
    z: p.z + wing.z,
    ...(p.houseLayer ? { houseLayer: { ...p.houseLayer, level: p.houseLayer.level + up, volumeId: wing.vol.id } } : {}),
  }));
}

const ROOFS = new Set<string>(['gable', 'sawtooth', 'green', 'flat']);
const FOOT = 0.3;

/** The roof of a wing, where it is one that a house could have; otherwise the building's own is kept. */
export function wingRoof(wing: Wing, whole: BuildingBlueprint, tier: FrontTier | 'far', pane: string): PropPart[] | null {
  const { vol, bp } = wing;
  const kind = vol.roof ?? whole.roof;
  const up = bp.storeys;
  let parts: PropPart[];
  if (kind === 'vault') {
    // A steep roof along the length of the hall.
    const h = Math.min(4.2, vol.w * 0.42);
    const y = FOOT + up * bp.storeyH;
    const look = wallLook(bp, up - 1);
    const skin = { finish: whole.kit === 'medieval' ? ('tiles' as const) : ('slate' as const) };
    parts = [{ s: 'gable', across: true, x: 0, y, z: 0, w: vol.w + 0.7, h, d: vol.d + 0.1, c: bp.roofColor, ...skin }];
    if (tier !== 'far')
      for (const k of [-1, 1])
        parts.push({
          s: 'gable',
          across: true,
          x: 0,
          y,
          z: k * (vol.d / 2 + 0.06),
          w: vol.w,
          h: h * (vol.w / (vol.w + 0.7)),
          d: 0.05,
          c: look.colour,
          ...(look.finish ? { finish: look.finish } : {}),
        });
  } else if (kind === 'spire' && bp.stone) {
    // As wide as the tower at its foot, and as high as the cross on top of it stands.
    const dia = Math.min(vol.w, vol.d);
    const [y, c] = [FOOT + up * bp.storeyH, bp.wallColor];
    parts = [
      { ...box(0, y - 0.02, 0, vol.w + 0.3, 0.24, vol.d + 0.3, shade(c, 0.12)), finish: 'ashlar' },
      { ...cyl(0, y + 0.22, 0, dia * 1.02, Math.max(2.2, dia * 0.65) + 0.5, bp.roofColor, 0.04), finish: 'tiles' },
    ];
  } else if (!ROOFS.has(kind) || (kind !== 'gable' && Math.min(vol.w, vol.d) < 6.5)) return null;
  else parts = tier === 'far' ? farParts(bp, pane).filter((p) => !p.flush && p.y >= FOOT + up * bp.storeyH - 0.05) : roofParts(bp, tier, pane);
  for (const p of parts) if (tier === 'near') p.houseLayer = { level: up, role: 'roof' };
  return atWing(wing, parts);
}

/** The walls of a wing from across the square: glass laid on solid walls. */
export function midWing(wing: Wing, pane: string, door: string): PropPart[] {
  const { bp } = wing;
  const { w, d } = bp.footprint;
  const out: PropPart[] = [];
  for (let lv = 0; lv < bp.storeys; lv++) {
    const look = wallLook(bp, lv);
    out.push({ ...box(0, FOOT + lv * bp.storeyH, 0, w, bp.storeyH, d, look.colour), ...(look.finish ? { finish: look.finish } : {}) });
  }
  for (const op of bp.windows) out.push(...farGlass(bp, op, pane));
  for (const op of bp.doors)
    if (op.kind === 'door') out.push(box(op.offset, FOOT, d / 2 + 0.03, op.w, Math.min(op.h, bp.storeyH - 0.16), 0.06, door));
  out.push(...frontParts(bp, 'mid', () => true, pane));
  return atWing(wing, out);
}

/** Its windows from so far off that they run together, a strip to a storey. */
export function farRows(wing: Wing, pane: string): PropPart[] {
  const { bp } = wing;
  const { w, d } = bp.footprint;
  const out: PropPart[] = [];
  for (const lv of new Set([0, bp.storeys - 1]))
    if (bp.windows.some((o) => o.side === 's' && o.storey === lv))
      out.push({ ...box(0, FOOT + lv * bp.storeyH + 1.05, d / 2 + 0.025, Math.max(0.8, w - 1.4), 0.9, 0.04, pane), flush: true });
  return atWing(wing, out);
}
