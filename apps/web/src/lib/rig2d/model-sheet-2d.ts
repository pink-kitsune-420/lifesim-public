import type { ArtStylePreset, RigPalette } from '@lifesim/bundled';
import { evaluateUniversalHuman, resolveMorphWeights, type EvaluatedUniversalHuman } from '../rig3d/universal-human-data';
import { resolveStyleProfile } from '../rig3d/style-profile';

/**
 * 2D "model sheet": the torso's real silhouette, baked once per body from the same evaluated
 * geometry the 3D rig uses. For every 15° of yaw and every few centimetres of height it stores the
 * left and right edge of the trunk relative to the projected spine, in metres. The 2D puppet keeps
 * its own joints and drawing style but takes its trunk widths and front/back profile from here,
 * so the shape matches the 3D body at every angle instead of blending two hand-made outlines.
 *
 * Pure CPU math, no GPU: works in every render mode. About 5 KB per body.
 */

export const SHEET_YAWS = 24;
const T0 = -0.5;
const T1 = 1.2;
const ROWS = 35;
const DT = (T1 - T0) / (ROWS - 1);

/** Bones whose vertices form the trunk. Arms and legs are drawn as separate limbs in 2D. */
const TRUNK_BONES = ['hips', 'spine', 'chest', 'neck', 'lShoulder', 'rShoulder'];

export interface TorsoSheet {
  /** Bind heights (metres) of the hips and neck joints: t = 0 at the hips, 1 at the neck. */
  hipsY: number;
  neckY: number;
  /** Bind distance hips → neck, to scale metres to the 2D frame. */
  hipNeckM: number;
  /** [yaw * ROWS + row] → min / max of the projected trunk edge relative to the spine (metres). */
  left: Float32Array;
  right: Float32Array;
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

/** Bake the trunk table from an evaluated body. Exported for tests and tools. */
export function bakeTorsoSheet(ev: EvaluatedUniversalHuman): TorsoSheet {
  const { asset, bodyPos, joints } = ev;
  const names = asset.meta.boneNames;
  const J = (n: string) => {
    const i = names.indexOf(n);
    return { x: joints[3 * i]!, y: joints[3 * i + 1]!, z: joints[3 * i + 2]! };
  };
  const hips = J('hips'), neck = J('neck');
  const thighs = new Set([names.indexOf('lThigh'), names.indexOf('rThigh')]);
  const trunk = new Set(TRUNK_BONES.map((n) => names.indexOf(n)));
  const span = neck.y - hips.y;
  // Offsets are measured from the straight hips → neck line: the 2D trunk is laid out along the
  // same line between its projected hips and neck (the bind spine itself arches back ~3 cm).
  const axisX = (t: number) => lerp(hips.x, neck.x, t);
  const axisZ = (t: number) => lerp(hips.z, neck.z, t);

  const left = new Float32Array(SHEET_YAWS * ROWS).fill(Infinity);
  const right = new Float32Array(SHEET_YAWS * ROWS).fill(-Infinity);
  const cos = Array.from({ length: SHEET_YAWS }, (_, k) => Math.cos((2 * Math.PI * k) / SHEET_YAWS));
  const sin = Array.from({ length: SHEET_YAWS }, (_, k) => Math.sin((2 * Math.PI * k) / SHEET_YAWS));
  const count = asset.meta.vertexCount;
  for (let v = 0; v < count; v++) {
    // Dominant bone of the vertex.
    let best = 0, bone = -1;
    for (let k = 0; k < 4; k++) {
      const w = asset.bodySkinW[v * 4 + k]!;
      if (w > best) {
        best = w;
        bone = asset.bodySkinIdx[v * 4 + k]!;
      }
    }
    const y = bodyPos[3 * v + 1]!;
    const t = (y - hips.y) / span;
    // Upper-thigh flesh belongs to the hip outline above the crotch, not lower down the leg.
    if (!trunk.has(bone) && !(thighs.has(bone) && t > -0.12)) continue;
    if (t < T0 - DT || t > T1 + DT) continue;
    const x = bodyPos[3 * v]! - axisX(t), z = bodyPos[3 * v + 2]! - axisZ(t);
    // Each vertex informs the rows within one spacing, so thin bands never come up empty.
    const r0 = Math.max(0, Math.ceil((t - T0) / DT - 1)), r1 = Math.min(ROWS - 1, Math.floor((t - T0) / DT + 1));
    for (let k = 0; k < SHEET_YAWS; k++) {
      const p = x * cos[k]! + z * sin[k]!;
      for (let r = r0; r <= r1; r++) {
        const i = k * ROWS + r;
        if (p < left[i]!) left[i] = p;
        if (p > right[i]!) right[i] = p;
      }
    }
  }
  // Fill any empty rows from their neighbours.
  for (let k = 0; k < SHEET_YAWS; k++) {
    for (let r = 0; r < ROWS; r++) {
      const i = k * ROWS + r;
      if (Number.isFinite(left[i]!)) continue;
      for (let d = 1; d < ROWS; d++) {
        const a = r - d >= 0 ? k * ROWS + r - d : -1, b = r + d < ROWS ? k * ROWS + r + d : -1;
        const src = a >= 0 && Number.isFinite(left[a]!) ? a : b >= 0 && Number.isFinite(left[b]!) ? b : -1;
        if (src >= 0) {
          left[i] = left[src]!;
          right[i] = right[src]!;
          break;
        }
      }
    }
  }
  return { hipsY: hips.y, neckY: neck.y, hipNeckM: Math.hypot(neck.x - hips.x, neck.y - hips.y, neck.z - hips.z), left, right };
}

/**
 * Trunk edges (metres, screen-right positive) at normalised height t (0 hips … 1 neck) and yaw,
 * interpolated between rows and between the baked yaws. flipX mirrors the view.
 */
export function torsoEdgesAt(sheet: TorsoSheet, t: number, yawRad: number, flipX = false): [number, number] {
  const tc = Math.min(T1, Math.max(T0, t));
  const rf = (tc - T0) / DT;
  const r0 = Math.min(ROWS - 2, Math.floor(rf)), ft = rf - r0;
  const yf = ((((yawRad / (2 * Math.PI)) * SHEET_YAWS) % SHEET_YAWS) + SHEET_YAWS) % SHEET_YAWS;
  const k0 = Math.floor(yf) % SHEET_YAWS, k1 = (k0 + 1) % SHEET_YAWS, fy = yf - Math.floor(yf);
  const at = (arr: Float32Array, k: number) => lerp(arr[k * ROWS + r0]!, arr[k * ROWS + r0 + 1]!, ft);
  const l = lerp(at(sheet.left, k0), at(sheet.left, k1), fy);
  const r = lerp(at(sheet.right, k0), at(sheet.right, k1), fy);
  return flipX ? [-r, -l] : [l, r];
}

export const LIMB_SEGMENTS = ['lUpperArm', 'lForearm', 'rUpperArm', 'rForearm', 'lThigh', 'lShin', 'rThigh', 'rShin'] as const;
export type LimbSegment = (typeof LIMB_SEGMENTS)[number];
const LIMB_CHILD: Record<LimbSegment, string> = {
  lUpperArm: 'lForearm', lForearm: 'lHand', rUpperArm: 'rForearm', rForearm: 'rHand',
  lThigh: 'lShin', lShin: 'lFoot', rThigh: 'rShin', rShin: 'rFoot',
};
const LROWS = 13;

/**
 * One limb segment's flesh edges along its bone: for each yaw and each of 13 stations from the
 * proximal joint (t = 0) to the distal one (t = 1), the signed offset (metres) of the outermost
 * vertex on either side of the projected bone, measured along the 2D normal (-dy, dx) in screen
 * space (y down). This is the same normal the 2D limb drawer uses.
 */
export interface LimbSheet {
  neg: Float32Array;
  pos: Float32Array;
}

/** Bake every limb segment's table from an evaluated body. Exported for tests and tools. */
export function bakeLimbSheets(ev: EvaluatedUniversalHuman): Record<LimbSegment, LimbSheet> {
  const { asset, bodyPos, joints } = ev;
  const names = asset.meta.boneNames;
  const J = (n: string) => {
    const i = names.indexOf(n);
    return [joints[3 * i]!, joints[3 * i + 1]!, joints[3 * i + 2]!] as const;
  };
  const out = {} as Record<LimbSegment, LimbSheet>;
  const boneOf = new Int16Array(asset.meta.vertexCount);
  for (let v = 0; v < boneOf.length; v++) {
    let best = 0, bone = -1;
    for (let k = 0; k < 4; k++) {
      const w = asset.bodySkinW[v * 4 + k]!;
      if (w > best) {
        best = w;
        bone = asset.bodySkinIdx[v * 4 + k]!;
      }
    }
    boneOf[v] = bone;
  }
  for (const seg of LIMB_SEGMENTS) {
    const bi = names.indexOf(seg);
    const A = J(seg), B = J(LIMB_CHILD[seg]);
    const neg = new Float32Array(SHEET_YAWS * LROWS).fill(Infinity);
    const pos = new Float32Array(SHEET_YAWS * LROWS).fill(-Infinity);
    for (let k = 0; k < SHEET_YAWS; k++) {
      const c = Math.cos((2 * Math.PI * k) / SHEET_YAWS), s = Math.sin((2 * Math.PI * k) / SHEET_YAWS);
      // Screen space at this yaw (x right, y down), same as the 2D stage.
      const ax = A[0] * c + A[2] * s, ay = -A[1];
      const dx = B[0] * c + B[2] * s - ax, dy = -B[1] - ay;
      const d2 = dx * dx + dy * dy;
      if (d2 < 1e-8) continue;
      const dl = Math.sqrt(d2), nx = -dy / dl, ny = dx / dl;
      for (let v = 0; v < boneOf.length; v++) {
        if (boneOf[v] !== bi) continue;
        const px = bodyPos[3 * v]! * c + bodyPos[3 * v + 2]! * s - ax, py = -bodyPos[3 * v + 1]! - ay;
        const t = (px * dx + py * dy) / d2;
        if (t < -0.12 || t > 1.12) continue;
        const off = px * nx + py * ny;
        const rf = t * (LROWS - 1);
        const r0 = Math.max(0, Math.ceil(rf - 1)), r1 = Math.min(LROWS - 1, Math.floor(rf + 1));
        for (let r = r0; r <= r1; r++) {
          const i = k * LROWS + r;
          if (off < neg[i]!) neg[i] = off;
          if (off > pos[i]!) pos[i] = off;
        }
      }
    }
    for (let i = 0; i < neg.length; i++) {
      if (!Number.isFinite(neg[i]!)) neg[i] = -0.03;
      if (!Number.isFinite(pos[i]!)) pos[i] = 0.03;
    }
    out[seg] = { neg, pos };
  }
  return out;
}

/** Edge offsets [neg, pos] (metres along the 2D normal) at station t and yaw. */
export function limbEdgesAt(sheet: LimbSheet, t: number, yawRad: number, flipX = false): [number, number] {
  const rf = Math.min(1, Math.max(0, t)) * (LROWS - 1);
  const r0 = Math.min(LROWS - 2, Math.floor(rf)), ft = rf - r0;
  const yf = ((((yawRad / (2 * Math.PI)) * SHEET_YAWS) % SHEET_YAWS) + SHEET_YAWS) % SHEET_YAWS;
  const k0 = Math.floor(yf) % SHEET_YAWS, k1 = (k0 + 1) % SHEET_YAWS, fy = yf - Math.floor(yf);
  const at = (arr: Float32Array, k: number) => lerp(arr[k * LROWS + r0]!, arr[k * LROWS + r0 + 1]!, ft);
  const n = lerp(at(sheet.neg, k0), at(sheet.neg, k1), fy);
  const p = lerp(at(sheet.pos, k0), at(sheet.pos, k1), fy);
  // Mirroring the view reverses the normal's side.
  return flipX ? [-p, -n] : [n, p];
}

export interface ModelSheet {
  torso: TorsoSheet;
  limbs: Record<LimbSegment, LimbSheet>;
}

const cache = new Map<string, ModelSheet>();

/** The model sheet for this character, baked on first use and cached by body signature. */
export function modelSheetFor(palette: RigPalette, style: ArtStylePreset): ModelSheet | null {
  try {
    // Keyed on what shapes the body: the resolved morph weights plus the chest profile inputs.
    const profile = resolveStyleProfile(style.render);
    const key = JSON.stringify([resolveMorphWeights(palette, style.render, profile), palette.chestStyle, palette.chestContourPct, palette.buildScale]);
    let sheet = cache.get(key);
    if (!sheet) {
      const ev = evaluateUniversalHuman(palette, style.render, profile);
      sheet = { torso: bakeTorsoSheet(ev), limbs: bakeLimbSheets(ev) };
      if (cache.size > 24) cache.delete(cache.keys().next().value!);
      cache.set(key, sheet);
    }
    return sheet;
  } catch {
    return null;
  }
}
