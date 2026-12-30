import type { ArtStylePreset, RigPalette } from '@lifesim/bundled';
import { evaluateUniversalHuman, resolveMorphWeights, type EvaluatedUniversalHuman } from '../rig3d/universal-human-data';
import { resolveStyleProfile } from '../rig3d/style-profile';
import { bodyPaletteForStyle, bodyShapeCacheKey } from '../rig3d/anime-body-shape';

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
  const hips = J('hips'),
    neck = J('neck');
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
    let best = 0,
      bone = -1;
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
    const x = bodyPos[3 * v]! - axisX(t),
      z = bodyPos[3 * v + 2]! - axisZ(t);
    // Each vertex informs the rows within one spacing, so thin bands never come up empty.
    const r0 = Math.max(0, Math.ceil((t - T0) / DT - 1)),
      r1 = Math.min(ROWS - 1, Math.floor((t - T0) / DT + 1));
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
        const a = r - d >= 0 ? k * ROWS + r - d : -1,
          b = r + d < ROWS ? k * ROWS + r + d : -1;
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
  const r0 = Math.min(ROWS - 2, Math.floor(rf)),
    ft = rf - r0;
  const yf = ((((yawRad / (2 * Math.PI)) * SHEET_YAWS) % SHEET_YAWS) + SHEET_YAWS) % SHEET_YAWS;
  const k0 = Math.floor(yf) % SHEET_YAWS,
    k1 = (k0 + 1) % SHEET_YAWS,
    fy = yf - Math.floor(yf);
  const at = (arr: Float32Array, k: number) => lerp(arr[k * ROWS + r0]!, arr[k * ROWS + r0 + 1]!, ft);
  const l = lerp(at(sheet.left, k0), at(sheet.left, k1), fy);
  const r = lerp(at(sheet.right, k0), at(sheet.right, k1), fy);
  return flipX ? [-r, -l] : [l, r];
}

export const LIMB_SEGMENTS = ['lUpperArm', 'lForearm', 'rUpperArm', 'rForearm', 'lThigh', 'lShin', 'rThigh', 'rShin'] as const;
export type LimbSegment = (typeof LIMB_SEGMENTS)[number];
const LIMB_CHILD: Record<LimbSegment, string> = {
  lUpperArm: 'lForearm',
  lForearm: 'lHand',
  rUpperArm: 'rForearm',
  rForearm: 'rHand',
  lThigh: 'lShin',
  lShin: 'lFoot',
  rThigh: 'rShin',
  rShin: 'rFoot',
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
    let best = 0,
      bone = -1;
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
    const A = J(seg),
      B = J(LIMB_CHILD[seg]);
    const neg = new Float32Array(SHEET_YAWS * LROWS).fill(Infinity);
    const pos = new Float32Array(SHEET_YAWS * LROWS).fill(-Infinity);
    for (let k = 0; k < SHEET_YAWS; k++) {
      const c = Math.cos((2 * Math.PI * k) / SHEET_YAWS),
        s = Math.sin((2 * Math.PI * k) / SHEET_YAWS);
      // Screen space at this yaw (x right, y down), same as the 2D stage.
      const ax = A[0] * c + A[2] * s,
        ay = -A[1];
      const dx = B[0] * c + B[2] * s - ax,
        dy = -B[1] - ay;
      const d2 = dx * dx + dy * dy;
      if (d2 < 1e-8) continue;
      const dl = Math.sqrt(d2),
        nx = -dy / dl,
        ny = dx / dl;
      for (let v = 0; v < boneOf.length; v++) {
        let maxR = LROWS - 1;
        if (boneOf[v] !== bi) {
          if (seg !== 'lThigh' && seg !== 'rThigh') continue;
          let wBi = 0;
          for (let k = 0; k < 4; k++) if (asset.bodySkinIdx[v * 4 + k] === bi) wBi += asset.bodySkinW[v * 4 + k]!;
          // Medial hip-root vertices belong primarily to hips; include them on proximal rows so
          // the upper thigh bridges smoothly to the pelvis without a concave S-notch.
          if (wBi < 64) continue;
          maxR = 1;
        }
        const px = bodyPos[3 * v]! * c + bodyPos[3 * v + 2]! * s - ax,
          py = -bodyPos[3 * v + 1]! - ay;
        const t = (px * dx + py * dy) / d2;
        if (t < -0.12 || t > 1.12) continue;
        const off = px * nx + py * ny;
        const rf = t * (LROWS - 1);
        const r0 = Math.max(0, Math.ceil(rf - 1)),
          r1 = Math.min(maxR, Math.floor(rf + 1));
        if (r0 > r1) continue;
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
  const r0 = Math.min(LROWS - 2, Math.floor(rf)),
    ft = rf - r0;
  const yf = ((((yawRad / (2 * Math.PI)) * SHEET_YAWS) % SHEET_YAWS) + SHEET_YAWS) % SHEET_YAWS;
  const k0 = Math.floor(yf) % SHEET_YAWS,
    k1 = (k0 + 1) % SHEET_YAWS,
    fy = yf - Math.floor(yf);
  const at = (arr: Float32Array, k: number) => lerp(arr[k * LROWS + r0]!, arr[k * LROWS + r0 + 1]!, ft);
  const n = lerp(at(sheet.neg, k0), at(sheet.neg, k1), fy);
  const p = lerp(at(sheet.pos, k0), at(sheet.pos, k1), fy);
  // Mirroring the view reverses the normal's side.
  return flipX ? [-p, -n] : [n, p];
}

/**
 * The body's midline around the pelvis: the cut through the middle of the body from the lower belly,
 * round the crotch and up between the buttocks. Points are in the pelvis frame, in metres from the
 * hip-socket centre: y toward the neck, z forward (x, the socket axis, is zero on the midline).
 * The 2D puppet projects it with the live camera, so anything placed on it (by mods) sits where
 * the 3D body has that surface, and turns and tilts with it.
 */
export interface PelvisSheet {
  y: Float32Array;
  z: Float32Array;
  /** Arc length (metres) from the first (front) sample. */
  s: Float32Array;
  /** Arc length of the lowest point: the crotch. */
  sLow: number;
}

const MID_TH0 = -40;
const MID_TH1 = 215;
const MID_STEP = 3;
/** Centre of the angular sweep, below the sockets so the crotch is seen from inside. */
const MID_CY = -0.02;

/** Pelvis frame of a body: origin at the hip-socket centre, right toward the left socket, up toward the neck. */
export function pelvisFrame(lHip: readonly number[], rHip: readonly number[], neck: readonly number[]) {
  const o = [(lHip[0]! + rHip[0]!) / 2, (lHip[1]! + rHip[1]!) / 2, (lHip[2]! + rHip[2]!) / 2];
  const norm = (v: number[]) => {
    const l = Math.hypot(v[0]!, v[1]!, v[2]!) || 1;
    return v.map((n) => n / l);
  };
  const r = norm([lHip[0]! - rHip[0]!, lHip[1]! - rHip[1]!, lHip[2]! - rHip[2]!]);
  const n0 = [neck[0]! - o[0]!, neck[1]! - o[1]!, neck[2]! - o[2]!];
  const d = n0[0]! * r[0]! + n0[1]! * r[1]! + n0[2]! * r[2]!;
  const u = norm([n0[0]! - d * r[0]!, n0[1]! - d * r[1]!, n0[2]! - d * r[2]!]);
  const f = [r[1]! * u[2]! - r[2]! * u[1]!, r[2]! * u[0]! - r[0]! * u[2]!, r[0]! * u[1]! - r[1]! * u[0]!];
  return { o, r, u, f };
}

/**
 * Bake the pelvis midline from an evaluated body. Exported for tests.
 */
export function bakePelvisSheet(ev: EvaluatedUniversalHuman, offsetX = 0): PelvisSheet {
  const { asset, bodyPos, joints } = ev;
  const names = asset.meta.boneNames;
  const J = (n: string) => {
    const i = names.indexOf(n);
    return [joints[3 * i]!, joints[3 * i + 1]!, joints[3 * i + 2]!];
  };
  const { o, r, u, f } = pelvisFrame(J('lThigh'), J('rThigh'), J('neck'));
  const trunk = new Set(['hips', 'spine'].map((n) => names.indexOf(n)));
  const count = asset.meta.vertexCount;
  const keep = new Uint8Array(count);
  for (let v = 0; v < count; v++) {
    let best = 0,
      bone = -1;
    for (let k = 0; k < 4; k++) {
      const w = asset.bodySkinW[v * 4 + k]!;
      if (w > best) {
        best = w;
        bone = asset.bodySkinIdx[v * 4 + k]!;
      }
    }
    // Trunk skin only: thighs that meet at the midline would otherwise pull the profile down them.
    keep[v] = trunk.has(bone) ? 1 : 0;
  }
  const local = (v: number) => {
    const dx = bodyPos[3 * v]! - o[0]!,
      dy = bodyPos[3 * v + 1]! - o[1]!,
      dz = bodyPos[3 * v + 2]! - o[2]!;
    return [dx * r[0]! + dy * r[1]! + dz * r[2]! - offsetX, dx * u[0]! + dy * u[1]! + dz * u[2]!, dx * f[0]! + dy * f[1]! + dz * f[2]!];
  };
  const bins = Math.round((MID_TH1 - MID_TH0) / MID_STEP) + 1;
  const R = new Float32Array(bins).fill(-1);
  const tris = asset.allTris;
  for (let t = 0; t + 2 < tris.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = tris[t + e]!,
        b = tris[t + ((e + 1) % 3)]!;
      if (!keep[a] || !keep[b]) continue;
      const A = local(a),
        B = local(b);
      if (A[0]! < 0 === B[0]! < 0) continue;
      const k = A[0]! / (A[0]! - B[0]!);
      const y = A[1]! + k * (B[1]! - A[1]!),
        z = A[2]! + k * (B[2]! - A[2]!);
      if (y > 0.14 || Math.abs(z) > 0.3) continue;
      const th = (Math.atan2(MID_CY - y, z) * 180) / Math.PI;
      const thw = th < MID_TH0 - 90 ? th + 360 : th;
      const i = Math.round((thw - MID_TH0) / MID_STEP);
      if (i < 0 || i >= bins) continue;
      const rr = Math.hypot(MID_CY - y, z);
      if (rr > R[i]!) R[i] = rr;
    }
  }
  // Fill gaps between measured bins, hold the ends, then smooth out single-bin facets.
  const known = [...R.keys()].filter((i) => R[i]! > 0);
  if (!known.length) throw new Error('pelvis midline: no trunk skin on the midline');
  for (let i = 0; i < bins; i++) {
    if (R[i]! > 0) continue;
    const lo = known.filter((k) => k < i).pop(),
      hi = known.find((k) => k > i);
    R[i] = lo === undefined ? R[hi!]! : hi === undefined ? R[lo]! : lerp(R[lo]!, R[hi]!, (i - lo) / (hi - lo));
  }
  const Rs = R.map((_, i) => (R[Math.max(0, i - 1)]! + 2 * R[i]! + R[Math.min(bins - 1, i + 1)]!) / 4);
  const y = new Float32Array(bins),
    z = new Float32Array(bins),
    s = new Float32Array(bins);
  let sLow = 0,
    yLow = Infinity;
  for (let i = 0; i < bins; i++) {
    const th = ((MID_TH0 + i * MID_STEP) * Math.PI) / 180;
    y[i] = MID_CY - Rs[i]! * Math.sin(th);
    z[i] = Rs[i]! * Math.cos(th);
    if (i) s[i] = s[i - 1]! + Math.hypot(y[i]! - y[i - 1]!, z[i]! - z[i - 1]!);
    if (y[i]! < yLow) {
      yLow = y[i]!;
      sLow = s[i]!;
    }
  }
  return { y, z, s, sLow };
}

/** Point and unit tangent (toward the back) of the midline at arc length s (metres), clamped to its ends. */
export function pelvisMidlineAt(sheet: PelvisSheet, s: number): { y: number; z: number; ty: number; tz: number } {
  const { y, z, s: S } = sheet;
  const n = S.length;
  const sc = Math.min(S[n - 1]!, Math.max(0, s));
  let lo = 0,
    hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (S[mid]! <= sc) lo = mid;
    else hi = mid;
  }
  const t = (sc - S[lo]!) / Math.max(1e-9, S[hi]! - S[lo]!);
  const dy = y[hi]! - y[lo]!,
    dz = z[hi]! - z[lo]!,
    dl = Math.hypot(dy, dz) || 1;
  return { y: lerp(y[lo]!, y[hi]!, t), z: lerp(z[lo]!, z[hi]!, t), ty: dy / dl, tz: dz / dl };
}

function smooth01(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/**
 * Simplified 3D surface shell of the pelvis and upper thighs in pelvis-local coordinates (metres),
 * used for the lower-pelvis silhouette and 3D wrap/buttock/cleft shading.
 */
export interface PelvisShell {
  /** Pelvis-local positions [x0,y0,z0,...] (metres, hips+spine+upper-thighs). */
  pos: Float32Array;
  /** Smooth outward unit vertex normals [nx0,ny0,nz0,...] in pelvis-local space. */
  norm: Float32Array;
  /** 1 = trunk (hips/spine, used for lower silhouette), 0 = upper thigh. */
  isTrunk: Uint8Array;
  /** Smooth fade weight [0..1] tapering to 0 at waist (y >= 0.125) and upper thigh (y <= -0.155). */
  fade: Float32Array;
  /** Geometric crease/cleft AO hint [0..1] (intergluteal cleft, infragluteal curve, groin fold). */
  ao: Float32Array;
  /** Triangle vertex indices (3 per triangle). */
  tris: Uint16Array;
}

/** Bake the pelvis + upper-thigh surface shell from an evaluated body. Exported for tests. */
export function bakePelvisShell(ev: EvaluatedUniversalHuman): PelvisShell {
  const { asset, bodyPos, joints } = ev;
  const names = asset.meta.boneNames;
  const J = (n: string) => {
    const i = names.indexOf(n);
    return [joints[3 * i]!, joints[3 * i + 1]!, joints[3 * i + 2]!];
  };
  const { o, r, u, f } = pelvisFrame(J('lThigh'), J('rThigh'), J('neck'));
  const trunkSet = new Set(['hips', 'spine'].map((n) => names.indexOf(n)));
  const thighSet = new Set(['lThigh', 'rThigh'].map((n) => names.indexOf(n)));
  const count = asset.meta.vertexCount;
  const mapIdx = new Int32Array(count).fill(-1);
  const posList: number[] = [];
  const trunkList: number[] = [];
  const fadeList: number[] = [];

  for (let v = 0; v < count; v++) {
    let best = 0,
      bone = -1;
    for (let k = 0; k < 4; k++) {
      const w = asset.bodySkinW[v * 4 + k]!;
      if (w > best) {
        best = w;
        bone = asset.bodySkinIdx[v * 4 + k]!;
      }
    }
    const isTrunk = trunkSet.has(bone);
    if (!isTrunk && !thighSet.has(bone)) continue;
    const dx = bodyPos[3 * v]! - o[0]!,
      dy = bodyPos[3 * v + 1]! - o[1]!,
      dz = bodyPos[3 * v + 2]! - o[2]!;
    const lx = dx * r[0]! + dy * r[1]! + dz * r[2]!;
    const ly = dx * u[0]! + dy * u[1]! + dz * u[2]!;
    const lz = dx * f[0]! + dy * f[1]! + dz * f[2]!;
    if (ly < -0.16 || ly > 0.13) continue;
    mapIdx[v] = posList.length / 3;
    posList.push(lx, ly, lz);
    trunkList.push(isTrunk ? 1 : 0);
    fadeList.push(smooth01((0.125 - ly) / 0.07) * smooth01((ly + 0.105) / 0.05));
  }

  const nv = posList.length / 3;
  const pos = new Float32Array(posList);
  const isTrunk = new Uint8Array(trunkList);
  const fade = new Float32Array(fadeList);
  const norm = new Float32Array(nv * 3);
  const triList: number[] = [];
  const srcTris = asset.allTris;

  for (let t = 0; t + 2 < srcTris.length; t += 3) {
    const a = mapIdx[srcTris[t]!]!,
      b = mapIdx[srcTris[t + 1]!]!,
      c = mapIdx[srcTris[t + 2]!]!;
    if (a < 0 || b < 0 || c < 0) continue;
    triList.push(a, b, c);
    const ax = pos[3 * a]!,
      ay = pos[3 * a + 1]!,
      az = pos[3 * a + 2]!;
    const e1x = pos[3 * b]! - ax,
      e1y = pos[3 * b + 1]! - ay,
      e1z = pos[3 * b + 2]! - az;
    const e2x = pos[3 * c]! - ax,
      e2y = pos[3 * c + 1]! - ay,
      e2z = pos[3 * c + 2]! - az;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    norm[3 * a]! += nx;
    norm[3 * a + 1]! += ny;
    norm[3 * a + 2]! += nz;
    norm[3 * b]! += nx;
    norm[3 * b + 1]! += ny;
    norm[3 * b + 2]! += nz;
    norm[3 * c]! += nx;
    norm[3 * c + 1]! += ny;
    norm[3 * c + 2]! += nz;
  }

  let outDot = 0;
  for (let i = 0; i < nv; i++) {
    outDot += norm[3 * i]! * pos[3 * i]! + norm[3 * i + 1]! * pos[3 * i + 1]! * 0.3 + norm[3 * i + 2]! * pos[3 * i + 2]!;
  }
  const nSign = outDot < 0 ? -1 : 1;
  for (let i = 0; i < nv; i++) {
    let nx = norm[3 * i]! * nSign,
      ny = norm[3 * i + 1]! * nSign,
      nz = norm[3 * i + 2]! * nSign;
    let l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) {
      nx = pos[3 * i]!;
      ny = pos[3 * i + 1]! * 0.3;
      nz = pos[3 * i + 2]!;
      l = Math.hypot(nx, ny, nz) || 1;
    }
    norm[3 * i] = nx / l;
    norm[3 * i + 1] = ny / l;
    norm[3 * i + 2] = nz / l;
  }

  // Cheek posterior depth by height band so the intergluteal cleft recess can be measured against
  // the real buttock cheeks rather than a fixed threshold.
  const CBINS = 10;
  const cheekZ = new Float32Array(CBINS).fill(Infinity);
  for (let i = 0; i < nv; i++) {
    if (!isTrunk[i]) continue;
    const lx = Math.abs(pos[3 * i]!),
      ly = pos[3 * i + 1]!,
      lz = pos[3 * i + 2]!;
    if (lx < 0.038 || lx > 0.085 || lz > -0.02) continue;
    const b = Math.min(CBINS - 1, Math.max(0, Math.floor(((ly + 0.12) / 0.22) * CBINS)));
    if (lz < cheekZ[b]!) cheekZ[b] = lz;
  }
  for (let b = 0; b < CBINS; b++) {
    if (Number.isFinite(cheekZ[b]!)) continue;
    for (let d = 1; d < CBINS; d++) {
      if (b - d >= 0 && Number.isFinite(cheekZ[b - d]!)) {
        cheekZ[b] = cheekZ[b - d]!;
        break;
      }
      if (b + d < CBINS && Number.isFinite(cheekZ[b + d]!)) {
        cheekZ[b] = cheekZ[b + d]!;
        break;
      }
    }
    if (!Number.isFinite(cheekZ[b]!)) cheekZ[b] = -0.08;
  }

  const ao = new Float32Array(nv);
  for (let i = 0; i < nv; i++) {
    const lx = pos[3 * i]!,
      ly = pos[3 * i + 1]!,
      lz = pos[3 * i + 2]!;
    const ny = norm[3 * i + 1]!;
    const ax = Math.abs(lx);
    let recess = 0;
    if (lz < -0.02 && ax < 0.034) {
      const b = Math.min(CBINS - 1, Math.max(0, Math.floor(((ly + 0.12) / 0.22) * CBINS)));
      recess = Math.min(1, Math.max(0, (lz - cheekZ[b]!) / 0.032)) * smooth01((0.034 - ax) / 0.02);
    }
    let infra = 0;
    if (lz < -0.018 && ly < -0.01 && ny < -0.2) {
      infra = smooth01((-ny - 0.2) / 0.45) * smooth01((-0.01 - ly) / 0.05);
    }
    let groin = 0;
    if (lz > 0.005 && ly < -0.03 && ax > 0.02 && ax < 0.095 && ny < -0.15) {
      groin = 0.45 * smooth01((-ny - 0.15) / 0.45) * smooth01((-0.03 - ly) / 0.04);
    }
    ao[i] = Math.min(1, Math.max(recess, infra, groin));
  }

  return { pos, norm, isTrunk, fade, ao, tris: new Uint16Array(triList) };
}

export interface ModelSheet {
  torso: TorsoSheet;
  limbs: Record<LimbSegment, LimbSheet>;
  pelvis?: PelvisSheet | null;
  pelvisShell?: PelvisShell | null;
}

const MAX_MODEL_SHEETS = 128;
const cache = new Map<string, ModelSheet>();
let frameBakeBudget = Infinity;
let deferredThisFrame = false;

/** Limit new CPU model-sheet bakes per frame so a crowd appearing at once never freezes the page. */
export function beginModelSheetFrame(budget = 1): void {
  frameBakeBudget = budget;
  deferredThisFrame = false;
}

/** End a budgeted model-sheet frame. Returns `true` if any uncached sheet was deferred to a later frame. */
export function endModelSheetFrame(): boolean {
  const deferred = deferredThisFrame;
  frameBakeBudget = Infinity;
  deferredThisFrame = false;
  return deferred;
}

/** Rest-pose proportion inputs read by fitProportions (bind-proportions.ts); they change the baked shape too. */
const PROPORTION_KEYS = [
  'headScale',
  'legLenScale',
  'torsoLenScale',
  'armScale',
  'thighScale',
  'neckPct',
  'neckLenPct',
  'upperArmLenPct',
  'forearmLenPct',
  'upperLegLenPct',
  'lowerLegLenPct',
  'handPct',
  'footPct',
  'calfPct',
  'shoulderSlopePct',
  'armBalancePct',
  'thighBalancePct',
  'hipDepthPct',
  'muscleTonePct',
  'bodyFatPct',
  'deltoidPct',
  'backTonePct',
] as const satisfies readonly (keyof RigPalette)[];

/** The model sheet for this character, baked on first use and cached by body signature (true LRU). */
export function modelSheetFor(
  palette: RigPalette,
  style: ArtStylePreset,
  opts?: { needPelvis?: true },
): (ModelSheet & { pelvis: PelvisSheet; pelvisShell: PelvisShell }) | null;
export function modelSheetFor(palette: RigPalette, style: ArtStylePreset, opts: { needPelvis: boolean }): ModelSheet | null;
export function modelSheetFor(palette: RigPalette, style: ArtStylePreset, opts?: { needPelvis?: boolean }): ModelSheet | null {
  try {
    const needPelvis = opts?.needPelvis ?? true;
    // Keyed on what shapes the body: the resolved morph weights plus the chest profile inputs.
    const profile = resolveStyleProfile(style.render);
    // The same body the 3D rig builds for this style (anime proportions when they are on).
    palette = bodyPaletteForStyle(palette, profile);
    const fit = PROPORTION_KEYS.map((k) => palette[k] ?? null);
    const key = JSON.stringify([
      bodyShapeCacheKey(profile),
      resolveMorphWeights(palette, style.render, profile),
      palette.chestStyle,
      palette.chestContourPct,
      palette.buildScale,
      fit,
    ]);
    let sheet = cache.get(key);
    if (sheet) {
      // Refresh LRU order.
      cache.delete(key);
      cache.set(key, sheet);
      if (!needPelvis || (sheet.pelvis && sheet.pelvisShell)) return sheet;
      if (frameBakeBudget <= 0) {
        deferredThisFrame = true;
        return sheet;
      }
      frameBakeBudget--;
      const ev = evaluateUniversalHuman(palette, style.render, profile);
      sheet.pelvis = bakePelvisSheet(ev);
      sheet.pelvisShell = bakePelvisShell(ev);
      return sheet;
    }
    if (frameBakeBudget <= 0) {
      deferredThisFrame = true;
      return null;
    }
    frameBakeBudget--;
    const ev = evaluateUniversalHuman(palette, style.render, profile);
    sheet = {
      torso: bakeTorsoSheet(ev),
      limbs: bakeLimbSheets(ev),
      ...(needPelvis ? { pelvis: bakePelvisSheet(ev), pelvisShell: bakePelvisShell(ev) } : {}),
    };
    if (cache.size >= MAX_MODEL_SHEETS) cache.delete(cache.keys().next().value!);
    cache.set(key, sheet);
    return sheet;
  } catch {
    return null;
  }
}
