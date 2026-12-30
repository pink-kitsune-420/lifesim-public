import { growEars } from './auricle';
import { mouthTreatmentOf, muzzleByHead, snoutAmount } from './muzzle-fit';
import { resolveBodyPlanDescriptor } from './body-plan';
import { nailBedAttribute } from './nail-beds';
import { supportToes } from './toe-support';
import { fitLegBends } from './leg-weights';
import { blendFingerHinges, fitHands, preserveHandShape } from './hand-articulation';
import { alignSleeveQuads, bindGarmentOpenings, createShellDrape, garmentBoundary, garmentSupport } from './garment-support';
import { buildChestCompression, hangOverChest } from './chest-compression';
import * as THREE from 'three';
import { fitProportions, type FitDelta } from './bind-proportions';
import { frameBlendOf, profileContour, anatomyExtensionsOf, isAdultHooksAllowed, resolvePhysique, type RigPalette } from '@lifesim/bundled';
import type { ArtStyleRender } from '@lifesim/images';
import type { UniversalSkinLandmarks } from './face-texture-painter';
import { shapedFaceArchetype, type ResolvedFaceArchetype, type RigStyleProfile } from './style-profile';
import rawAssetJson from './universal-human.json';

interface BakedTarget {
  idx?: string;
  d?: string;
  lashIdx?: string;
  lashD?: string;
  teethIdx?: string;
  teethD?: string;
  tongueIdx?: string;
  tongueD?: string;
  skirtIdx?: string;
  skirtD?: string;
  joints?: number[];
  eyeL?: [number, number, number];
  eyeR?: [number, number, number];
  eyeScale?: number;
}

interface RawHumanJson {
  meta: {
    posQuant: number;
    neckSplitY: number;
    vertexCount: number;
    boneNames: string[];
    parentIndices: number[];
  };
  joints: number[];
  eyeCenters: {
    l: [number, number, number];
    r: [number, number, number];
    radius: number;
  };
  landmarks: UniversalSkinLandmarks;
  oralLandmarks?: {
    oralRear: { center: [number, number, number]; rx: number; ry: number };
    tmjPivot: [number, number, number];
    palateApex: [number, number, number];
    neckLumen: { yTop: number; yBot: number; zCenter: number; maxSafeRx: number; maxSafeRz: number };
    earLobeL: [number, number, number];
    earLobeR: [number, number, number];
  };
  body: {
    pos: string;
    skinIdx: string;
    skinW: string;
    allTris: string;
    sternumDrape: string;
    head: { lipRings: number[][]; src: string; uv: string; tris: string };
    torso: { src: string; uv: string; tris: string; garmentMask: string };
  };
  extras: {
    eyeL: { pos: string; norm: string; uv: string; tris: string; radius: number };
    eyeR: { pos: string; norm: string; uv: string; tris: string; radius: number };
    eyelashes: { pos: string; uv: string; tris: string; skinIdx: string; skinW: string; isUpper?: string };
    teeth: { pos: string; uv: string; tris: string; isLower: string };
    tongue: { pos: string; uv: string; tris: string };
    skirt: { pos: string; uv: string; tris: string; skinIdx: string; skinW: string };
  };
  targets: Record<string, BakedTarget>;
}

export interface DecodedTarget {
  idx?: Uint16Array;
  d?: Int16Array;
  lashIdx?: Uint16Array;
  lashD?: Int16Array;
  teethIdx?: Uint16Array;
  teethD?: Int16Array;
  tongueIdx?: Uint16Array;
  tongueD?: Int16Array;
  skirtIdx?: Uint16Array;
  skirtD?: Int16Array;
  joints?: Float32Array;
  eyeL?: [number, number, number];
  eyeR?: [number, number, number];
  eyeScale: number;
}

export interface DecodedHumanAsset {
  meta: RawHumanJson['meta'];
  joints: Float32Array;
  eyeCenterL: [number, number, number];
  eyeCenterR: [number, number, number];
  eyeRadius: number;
  landmarks: UniversalSkinLandmarks;
  oralLandmarks: {
    oralRear: { center: [number, number, number]; rx: number; ry: number };
    tmjPivot: [number, number, number];
    palateApex: [number, number, number];
    neckLumen: { yTop: number; yBot: number; zCenter: number; maxSafeRx: number; maxSafeRz: number };
    earLobeL: [number, number, number];
    earLobeR: [number, number, number];
  };
  bodyPos: Int16Array;
  bodySkinIdx: Uint8Array;
  bodySkinW: Uint8Array;
  allTris: Uint16Array;
  sternumDrape: Uint8Array;
  lipRings: number[][];
  headSrc: Uint16Array;
  headUv: Float32Array;
  headTris: Uint16Array;
  torsoSrc: Uint16Array;
  torsoUv: Float32Array;
  torsoTris: Uint16Array;
  garmentMask: Uint8Array;
  eyeL: { pos: Float32Array; norm: Float32Array; uv: Float32Array; tris: Uint16Array; radius: number };
  eyeR: { pos: Float32Array; norm: Float32Array; uv: Float32Array; tris: Uint16Array; radius: number };
  eyelashes: { pos: Int16Array; uv: Float32Array; tris: Uint16Array; skinIdx: Uint8Array; skinW: Uint8Array; isUpper: Uint8Array };
  teeth: { pos: Int16Array; uv: Float32Array; tris: Uint16Array; isLower: Uint8Array };
  tongue: { pos: Int16Array; uv: Float32Array; tris: Uint16Array };
  skirt: { pos: Int16Array; uv: Float32Array; tris: Uint16Array; skinIdx: Uint8Array; skinW: Uint8Array };
  targets: Record<string, DecodedTarget>;
  /** Shoulder faces above the torso UV split, in (mask, a, b, c) source groups. */
  shoulderCuts?: Uint16Array;
}

function decodeBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function toInt16(b64: string): Int16Array {
  const bytes = decodeBytes(b64);
  return new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
}

function toUint16(b64: string): Uint16Array {
  const bytes = decodeBytes(b64);
  return new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
}

function toFloat32(b64: string): Float32Array {
  const bytes = decodeBytes(b64);
  return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
}

function toNormUv(b64: string): Float32Array {
  const u16 = toUint16(b64);
  const f = new Float32Array(u16.length);
  for (let i = 0; i < u16.length; i++) f[i] = u16[i]! / 65535;
  return f;
}

let cachedAsset: DecodedHumanAsset | null = null;

export function getUniversalHumanAsset(): DecodedHumanAsset {
  if (cachedAsset) return cachedAsset;
  const raw = rawAssetJson as unknown as RawHumanJson;

  const targets: Record<string, DecodedTarget> = {};
  for (const [k, t] of Object.entries(raw.targets)) {
    targets[k] = {
      idx: t.idx ? toUint16(t.idx) : undefined,
      d: t.d ? toInt16(t.d) : undefined,
      lashIdx: t.lashIdx ? toUint16(t.lashIdx) : undefined,
      lashD: t.lashD ? toInt16(t.lashD) : undefined,
      teethIdx: t.teethIdx ? toUint16(t.teethIdx) : undefined,
      teethD: t.teethD ? toInt16(t.teethD) : undefined,
      tongueIdx: t.tongueIdx ? toUint16(t.tongueIdx) : undefined,
      tongueD: t.tongueD ? toInt16(t.tongueD) : undefined,
      skirtIdx: t.skirtIdx ? toUint16(t.skirtIdx) : undefined,
      skirtD: t.skirtD ? toInt16(t.skirtD) : undefined,
      joints: t.joints ? new Float32Array(t.joints) : undefined,
      eyeL: t.eyeL,
      eyeR: t.eyeR,
      eyeScale: t.eyeScale ?? 0,
    };
  }

  cachedAsset = {
    meta: raw.meta,
    joints: new Float32Array(raw.joints),
    eyeCenterL: raw.eyeCenters.l,
    eyeCenterR: raw.eyeCenters.r,
    eyeRadius: raw.eyeCenters.radius,
    landmarks: raw.landmarks,
    oralLandmarks: raw.oralLandmarks ?? {
      oralRear: { center: [0, 1.501, 0.054], rx: 0.023, ry: 0.031 },
      tmjPivot: [0, 1.522, 0.076],
      palateApex: [0, 1.511, 0.115],
      neckLumen: { yTop: 1.466, yBot: 1.386, zCenter: 0.072, maxSafeRx: 0.042, maxSafeRz: 0.038 },
      earLobeL: [0.071, 1.506, 0.049],
      earLobeR: [-0.071, 1.506, 0.049],
    },
    bodyPos: toInt16(raw.body.pos),
    bodySkinIdx: decodeBytes(raw.body.skinIdx),
    bodySkinW: decodeBytes(raw.body.skinW),
    allTris: toUint16(raw.body.allTris),
    sternumDrape: decodeBytes(raw.body.sternumDrape),
    lipRings: raw.body.head.lipRings,
    headSrc: toUint16(raw.body.head.src),
    headUv: toNormUv(raw.body.head.uv),
    headTris: toUint16(raw.body.head.tris),
    torsoSrc: toUint16(raw.body.torso.src),
    torsoUv: toNormUv(raw.body.torso.uv),
    torsoTris: toUint16(raw.body.torso.tris),
    garmentMask: decodeBytes(raw.body.torso.garmentMask),
    eyeL: {
      pos: toFloat32(raw.extras.eyeL.pos),
      norm: toFloat32(raw.extras.eyeL.norm),
      uv: toFloat32(raw.extras.eyeL.uv),
      tris: toUint16(raw.extras.eyeL.tris),
      radius: raw.extras.eyeL.radius,
    },
    eyeR: {
      pos: toFloat32(raw.extras.eyeR.pos),
      norm: toFloat32(raw.extras.eyeR.norm),
      uv: toFloat32(raw.extras.eyeR.uv),
      tris: toUint16(raw.extras.eyeR.tris),
      radius: raw.extras.eyeR.radius,
    },
    eyelashes: {
      pos: toInt16(raw.extras.eyelashes.pos),
      uv: toFloat32(raw.extras.eyelashes.uv),
      tris: toUint16(raw.extras.eyelashes.tris),
      skinIdx: decodeBytes(raw.extras.eyelashes.skinIdx),
      skinW: decodeBytes(raw.extras.eyelashes.skinW),
      isUpper: raw.extras.eyelashes.isUpper ? decodeBytes(raw.extras.eyelashes.isUpper) : new Uint8Array(raw.extras.eyelashes.uv.length).fill(1),
    },
    teeth: {
      pos: toInt16(raw.extras.teeth.pos),
      uv: toFloat32(raw.extras.teeth.uv),
      tris: toUint16(raw.extras.teeth.tris),
      isLower: decodeBytes(raw.extras.teeth.isLower),
    },
    tongue: {
      pos: toInt16(raw.extras.tongue.pos),
      uv: toFloat32(raw.extras.tongue.uv),
      tris: toUint16(raw.extras.tongue.tris),
    },
    skirt: {
      pos: toInt16(raw.extras.skirt.pos),
      uv: toNormUv(raw.extras.skirt.uv),
      tris: toUint16(raw.extras.skirt.tris),
      skinIdx: decodeBytes(raw.extras.skirt.skinIdx),
      skinW: decodeBytes(raw.extras.skirt.skinW),
    },
    targets,
  };
  supportToes(cachedAsset);
  smoothArmTransitions(cachedAsset);
  blendFingerHinges(cachedAsset);
  extendShoulders(cachedAsset);
  buildChestCompression(cachedAsset);
  // Paired shallow muscle volumes in the welded neutral mesh's local coordinates.
  // Build this target once so fitted clothing and live previews use the exact same field.
  const ids: number[] = [],
    delta: number[] = [];
  const q = cachedAsset.meta.posQuant;
  const pos = cachedAsset.bodyPos;
  for (let i = 0; i < pos.length; i += 3) {
    const x = Math.abs(pos[i]! / q),
      y = pos[i + 1]! / q,
      z = pos[i + 2]! / q;
    const u = (x - 0.078) / 0.083,
      v = (y - 1.251) / 0.105;
    const r = Math.max(0, 1 - u * u - v * v);
    const front = clamp((z - 0.022) / 0.071, 0, 1);
    // Blend into the clavicular fibres above the original muscle belly.
    // The ridge rises laterally and fades before the arm and sternum.
    const fan = Math.max(0, 1 - ((x - 0.077) / 0.075) ** 2 - ((y - 1.301 - 0.23 * (x - 0.077)) / 0.055) ** 2);
    const lift = Math.round(q * (0.014 * r * r + 0.0035 * fan ** 3) * front * front * (3 - 2 * front));
    if (lift) {
      ids.push(i / 3);
      delta.push(0, 0, lift);
    }
  }
  cachedAsset.targets.pectoral = { idx: Uint16Array.from(ids), d: Int16Array.from(delta), eyeScale: 0 };
  // Bone-neutral torso fields on the welded source. Positive Z faces forward.
  // Restrict the cage to below the shoulder socket and fade out before the arms.
  const falloff = (v: number) => Math.max(0, 1 - v * v) ** 3;
  const target = (name: string, axis: 0 | 2, offset: (x: number, y: number, z: number) => number) => {
    const indices: number[] = [],
      shifts: number[] = [];
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i]! / q,
        y = pos[i + 1]! / q,
        z = pos[i + 2]! / q;
      if (y < 0.82 || y > 1.38 || Math.abs(x) > 0.242) continue;
      const shift = Math.round(q * offset(x, y, z));
      if (!shift) continue;
      indices.push(i / 3);
      shifts.push(axis === 0 ? shift : 0, 0, axis === 2 ? shift : 0);
    }
    cachedAsset!.targets[name] = { idx: Uint16Array.from(indices), d: Int16Array.from(shifts), eyeScale: 0 };
  };
  const rib = (x: number, y: number) => falloff((y - 1.176) / 0.2) * falloff(Math.max(0, Math.abs(x) - 0.172) / 0.07);
  target('rib_width', 0, (x, y) => 0.092 * x * rib(x, y));
  target('rib_depth', 2, (x, y, z) => 0.094 * z * rib(x, y));
  const anterior = (z: number) => falloff(Math.max(0, 0.107 - z) / 0.085);
  target('belly_softness', 2, (x, y, z) => 0.033 * falloff(x / 0.174) * falloff((y - 0.988) / 0.166) * anterior(z));
  target('abdominal', 2, (x, y, z) => {
    // Paired rectus columns with soft tendinous intersections and a
    // diagonal flank. Leave the midline and costal margins continuous.
    const a = Math.abs(x);
    const column = falloff((a - 0.039) / 0.046);
    const span = falloff((y - 1.063) / 0.172);
    const bands = 0.66 + 0.34 * Math.cos(((y - 1.054 + 0.09 * a) * 2 * Math.PI) / 0.067);
    const flank = falloff((a - 0.094 - 0.22 * (y - 1.038)) / 0.045);
    return anterior(z) * span * (0.01 * column * bands + 0.005 * flank);
  });
  return cachedAsset;
}

// A steep change in upper-arm influence across a short edge can turn the underarm inside
// out when the arms lower. Smooth just the mixed chest/arm weights once on welded source
// vertices, before both the skin and its fitted clothes inherit them. Keep the four slots.
function smoothArmTransitions({ meta, bodySkinIdx: indices, bodySkinW: weights, bodyPos, allTris }: DecodedHumanAsset) {
  const chest = meta.boneNames.indexOf('chest');
  const arms = [meta.boneNames.indexOf('lUpperArm'), meta.boneNames.indexOf('rUpperArm')];
  const forearms = [meta.boneNames.indexOf('lForearm'), meta.boneNames.indexOf('rForearm')];
  const wrists = ['lHand', 'rHand'].map((n) => meta.boneNames.indexOf(n));
  const tips = ['lThumb2', 'rThumb2', 'lPinky1', 'rPinky1'].map((n) => meta.boneNames.indexOf(n));
  const web = new Map<number, [number, number]>();
  const hinge = new Set<number>();
  const mixed = new Map<number, Set<number>>();
  for (let i = 0; i < weights.length; i += 4) {
    const bones = indices.subarray(i, i + 4);
    // The forearm transitions around a narrow ring. One pass on edges
    // shared with the corresponding upper arm keeps the inside of the
    // elbow from folding over without reducing the requested flexion.
    const a = arms.indexOf(bones[0]!);
    const b = arms.indexOf(bones[1]!);
    if ((a >= 0 && bones[1] === forearms[a]) || (b >= 0 && bones[0] === forearms[b])) {
      hinge.add(i / 4);
      mixed.set(i / 4, new Set());
      continue;
    }
    // The thumb web and heel of the little finger can share a
    // short edge directly with the palm. Keep other weights intact.
    let tip = -1;
    for (let j = 0; j < 4; j++)
      if (tips.includes(bones[j]!)) {
        tip = j;
        break;
      }
    if (tip >= 0 && weights[i + tip]) {
      const palm = bones.indexOf(wrists[tips.indexOf(bones[tip]!) % 2]!);
      if (palm >= 0 && weights[i + palm]) {
        web.set(i / 4, [tip, palm]);
        mixed.set(i / 4, new Set());
        continue;
      }
    }
    const c = bones.indexOf(chest);
    if (c >= 0 && weights[i + c] && arms.some((b) => bones.includes(b))) mixed.set(i / 4, new Set());
  }
  for (let t = 0; t < allTris.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const row = mixed.get(allTris[t + k]!);
      if (row) row.add(allTris[t + ((k + 1) % 3)]!).add(allTris[t + ((k + 2) % 3)]!);
    }
  // Short edges can carry a large change in influence where the arm turns
  // into the torso. Diffuse in proportion to inverse squared edge length.
  const passes = 5;
  for (let pass = 0; pass < passes; pass++) {
    const before = weights.slice();
    for (const [v, row] of mixed) {
      const i = v * 4;
      const bones = indices.subarray(i, i + 4);
      const elbow = hinge.has(v);
      if (elbow && pass > 0) continue;
      const digit = web.get(v);
      if (digit && pass >= 1) continue;
      const a = digit ? digit[0] : elbow ? 0 : bones.findIndex((b) => arms.includes(b));
      const c = digit ? digit[1] : elbow ? 1 : bones.indexOf(chest);
      let sum = 0,
        mass = 0;
      for (const other of row) {
        const dx = bodyPos[v * 3]! - bodyPos[other * 3]!;
        const dy = bodyPos[v * 3 + 1]! - bodyPos[other * 3 + 1]!;
        const dz = bodyPos[v * 3 + 2]! - bodyPos[other * 3 + 2]!;
        const w = 1 / Math.max(1, dx * dx + dy * dy + dz * dz);
        mass += w;
        for (let k = other * 4; k < other * 4 + 4; k++) if (indices[k] === bones[a]) sum += before[k]! * w;
      }
      if (!mass) continue;
      const transfer = clamp(Math.round((sum / mass - before[i + a]!) * (digit ? 0.52 : elbow ? 0.66 : 0.5)), -before[i + a]!, before[i + c]!);
      weights[i + a]! += transfer;
      weights[i + c]! -= transfer;
      // The rear axillary fold spans chest and upper arm. With the
      // shoulder raised, the arm side can overtake the torso side.
      // Blend once towards an equal share on this mixed strip only.
      // Keep the baked total and all other influences exactly intact.
      if (!elbow && !digit && pass === passes - 1) {
        const q = meta.posQuant,
          y = bodyPos[v * 3 + 1]! / q,
          z = bodyPos[v * 3 + 2]! / q,
          x = Math.abs(bodyPos[v * 3]! / q),
          smooth = THREE.MathUtils.smoothstep;
        const band =
          smooth(x, 0.1, 0.144) *
          (1 - smooth(x, 0.168, 0.21)) *
          smooth(y, 1.18, 1.23) *
          (1 - smooth(y, 1.253, 1.304)) *
          (1 - smooth(z, -0.025, 0.02));
        const share = Math.round(band * 0.12 * (weights[i + c]! - weights[i + a]!));
        weights[i + a]! += share;
        weights[i + c]! -= share;
      }
    }
  }
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export interface EvaluatedUniversalHuman {
  cranium?: Float32Array;
  /** Head vertices of the human ears folded flat under an animal's. */
  tuckedEars?: number[];
  jawExtension?: number;
  handAxes?: ReturnType<typeof fitHands>;
  asset: DecodedHumanAsset;
  bodyPos: Float32Array;
  bodyNormals: Float32Array;
  lashPos: Float32Array;
  skirtPos: Float32Array;
  teethPos: Float32Array;
  tonguePos: Float32Array;
  joints: Float32Array;
  eyeCenterL: THREE.Vector3;
  eyeCenterR: THREE.Vector3;
  oralLandmarks: {
    oralRearCenter: THREE.Vector3;
    oralRearRx: number;
    oralRearRy: number;
    tmjPivot: THREE.Vector3;
    palateApex: THREE.Vector3;
    neckLumen: { yTop: number; yBot: number; zCenter: number; maxSafeRx: number; maxSafeRz: number };
    earLobeL: THREE.Vector3;
    earLobeR: THREE.Vector3;
  };
  eyeScale: number;
  headSize: number;
  scaleXZ: number;
  scaleY: number;
  /** The proportion fit's delta map; null at default proportions. See bodyMorphDirection. */
  fitDelta: FitDelta | null;
}

export const GARMENT_BITS = {
  UNDERWEAR_TOP: 1,
  TANK: 2,
  TEE: 4,
  LONGSLEEVE: 8,
  UNDERWEAR_BOTTOM: 16,
  SHORTS: 32,
  TROUSERS: 64,
  SHOES: 128,
} as const;

// The head texture includes the top of the trapezius. Complete a shirt
// across that texture boundary, keeping skin and cloth on the original
// welded source indices. All cuts use the unscaled reference shape.
function extendShoulders(asset: DecodedHumanAsset) {
  const { bodyPos: p, meta, garmentMask } = asset;
  const { TANK, TEE, LONGSLEEVE } = GARMENT_BITS;
  const extra: number[] = [];
  const collar = TEE | LONGSLEEVE;
  function maskFor(a: number, b: number, c: number, mask: number) {
    const div = 3 * meta.posQuant;
    const mean = (k: number) => (p[a * 3 + k]! + p[b * 3 + k]! + p[c * 3 + k]!) / div;
    const y = mean(1);
    if (y < 1.214 || y > 1.426) return mask;
    const x = Math.abs(mean(0)),
      z = mean(2);
    const r = (x / 0.076) ** 2 + ((z - 0.012) / (z > 0.012 ? 0.082 : 0.081)) ** 2;
    const scoop = (x / 0.093) ** 2 + ((z - 0.015) / (z > 0.015 ? 0.101 : 0.092)) ** 2;
    if (y > 1.326 && x < 0.19) {
      if (r >= 1 && x < 0.18) mask |= collar;
      else if (r < 1) mask &= ~collar;
    }
    const limit = 0.141 + 0.036 * Math.max(0, Math.min(1, (1.272 - y) / 0.058));
    if (y > 1.214) {
      mask &= ~TANK;
      if (mask & TEE && x < limit && (y <= 1.292 || scoop >= 1)) mask |= TANK;
    }
    return mask;
  }
  for (let i = 0; i < garmentMask.length; i++) {
    const v = (j: number) => asset.torsoSrc[asset.torsoTris[3 * i + j]!]!;
    garmentMask[i] = maskFor(v(0), v(1), v(2), garmentMask[i]!);
  }
  for (let i = 0; i < asset.headTris.length; i += 3) {
    const v = (j: number) => asset.headSrc[asset.headTris[i + j]!]!;
    const a = v(0),
      b = v(1),
      c = v(2);
    const mask = maskFor(a, b, c, 0);
    if (mask) extra.push(mask, a, b, c);
  }
  asset.shoulderCuts = Uint16Array.from(extra);
}
const BODY_TARGETS = {
  frame: 'gender_female',
  shoulders: 'shoulders_broad',
  waist: 'waist_slim',
  hips: 'hip_wide',
  muscle: 'body_muscle',
  build: 'body_weight',
} as const;

export function bodyMorphControls(pal: RigPalette) {
  const includeAdult = pal.dressState === 'uncensored' && Number.isFinite(pal.age) && isAdultHooksAllowed(pal.age);
  const controls = new Map<string, string>();
  for (const extension of anatomyExtensionsOf({ includeAdult })) {
    for (const field of extension.fields ?? []) {
      const id = field.bodyMorph;
      if (field.kind !== 'slider' || !id || !Object.hasOwn(BODY_TARGETS, id)) continue;
      controls.set(extension.id + ':' + field.key, BODY_TARGETS[id]);
    }
  }
  return controls;
}

/** Muzzles that sit on a narrower face, unlike the long faces of horses, cattle and lizards. */
const TAPERED_MUZZLES: ReadonlySet<string> = new Set(['canine', 'feline', 'wolf', 'mask', 'rodent', 'bat']);

/** The short muzzles, whose teeth still fit above a small chin. */
const SMALL_CHINS: ReadonlySet<string> = new Set(['feline', 'mask', 'rodent', 'bat']);

/**
 * What makes each kind of face itself. The bare model has a broad, square jaw, so every one of them says how far to leave it.
 * A small chin comes from `chinWidth`. Much `jawWidth` below nought makes a straight V from ear to chin, and past -0.9 the
 * cheeks cave in and the chin folds to a spike.
 */
const FACE_ARCHETYPE_DELTAS: Record<
  ResolvedFaceArchetype,
  {
    eyesSize: number;
    eyesWidth: number;
    eyesHeight: number;
    eyesTilt: number;
    noseWidth: number;
    noseBridge: number;
    noseLength: number;
    chinWidth: number;
    chinHeight: number;
    jawWidth: number;
    /** The same two for a head with a muzzle or beak, which covers what they would spoil on a person. */
    underSnout: { chinWidth: number; jawWidth: number };
    cheekbones: number;
    browsHeight: number;
    browsAngle: number;
    lipsWidth: number;
    lipsFull: number;
  }
> = {
  'soft-moe': {
    eyesSize: 0.55,
    eyesWidth: 0.24,
    eyesHeight: 0.56,
    eyesTilt: 0.06,
    noseWidth: -0.34,
    noseBridge: -0.36,
    noseLength: -0.6,
    chinWidth: -0.85,
    chinHeight: -0.7,
    jawWidth: -0.3,
    underSnout: { chinWidth: -0.95, jawWidth: -1.25 },
    cheekbones: -0.1,
    browsHeight: 0.14,
    browsAngle: -0.12,
    lipsWidth: -0.6,
    lipsFull: 0,
  },
  'sharp-cool': {
    eyesSize: 0.2,
    eyesWidth: 0.34,
    eyesHeight: -0.14,
    eyesTilt: 0.42,
    noseWidth: -0.12,
    noseBridge: 0.18,
    noseLength: -0.1,
    chinWidth: -0.75,
    chinHeight: -0.15,
    jawWidth: -0.45,
    underSnout: { chinWidth: -0.85, jawWidth: -0.8 },
    cheekbones: 0.48,
    browsHeight: -0.12,
    browsAngle: 0.32,
    lipsWidth: -0.25,
    lipsFull: -0.06,
  },
  'classic-90s': {
    eyesSize: 0.5,
    eyesWidth: 0.18,
    eyesHeight: 0.62,
    eyesTilt: -0.04,
    noseWidth: -0.38,
    noseBridge: -0.22,
    noseLength: -0.35,
    chinWidth: -0.92,
    chinHeight: -0.4,
    jawWidth: -0.42,
    underSnout: { chinWidth: -1.15, jawWidth: -1.35 },
    cheekbones: 0.08,
    browsHeight: 0.28,
    browsAngle: 0.08,
    lipsWidth: -0.6,
    lipsFull: -0.1,
  },
  manhwa: {
    eyesSize: 0.18,
    eyesWidth: 0.22,
    eyesHeight: 0.16,
    eyesTilt: 0.18,
    noseWidth: -0.08,
    noseBridge: 0.26,
    noseLength: 0,
    chinWidth: -0.45,
    chinHeight: -0.1,
    jawWidth: -0.45,
    underSnout: { chinWidth: -0.5, jawWidth: -0.85 },
    cheekbones: 0.38,
    browsHeight: 0.04,
    browsAngle: 0.16,
    lipsWidth: -0.1,
    lipsFull: 0.22,
  },
  'modern-anime': {
    eyesSize: 0.45,
    eyesWidth: 0.14,
    eyesHeight: 0.34,
    eyesTilt: 0.12,
    noseWidth: -0.22,
    noseBridge: -0.18,
    noseLength: -0.55,
    chinWidth: -0.9,
    chinHeight: -0.7,
    jawWidth: -0.35,
    underSnout: { chinWidth: -1.1, jawWidth: -1.25 },
    cheekbones: 0.1,
    browsHeight: 0.08,
    browsAngle: 0.06,
    lipsWidth: -0.5,
    lipsFull: 0.04,
  },
  realistic: {
    eyesSize: 0.1,
    eyesWidth: 0,
    eyesHeight: 0,
    eyesTilt: 0,
    noseWidth: -0.2,
    noseBridge: 0,
    noseLength: 0,
    chinWidth: -0.3,
    chinHeight: 0.05,
    jawWidth: -0.5,
    underSnout: { chinWidth: -0.44, jawWidth: -0.85 },
    cheekbones: 0.3,
    browsHeight: 0,
    browsAngle: 0,
    lipsWidth: -0.4,
    lipsFull: 0,
  },
};

/** A face type's own numbers, over the face it starts from. Whatever a mod asks for, the face stays one that can be drawn. */
function faceShapeOf(shape: Readonly<Record<string, number>>, from: (typeof FACE_ARCHETYPE_DELTAS)[ResolvedFaceArchetype]) {
  const out: Record<string, number> = {};
  for (const key of Object.keys(from)) {
    const v = shape[key];
    if (key !== 'underSnout' && typeof v === 'number' && Number.isFinite(v)) out[key] = clamp(v, -1, 1);
  }
  return out;
}

export function faceControlValue(
  like: ResolvedFaceArchetype | undefined,
  key: 'eyesSize' | 'eyesHeight' | 'eyesTilt' | 'jawWidth' | 'chinWidth' | 'chinHeight',
) {
  return FACE_ARCHETYPE_DELTAS[like ?? 'modern-anime'][key];
}

/** How a chosen face type differs from the modern anime one, which is what the 2D heads are drawn after. Null while none is chosen. */
export function faceDifference(
  face: ArtStyleRender['face'],
): Record<'eyesSize' | 'eyesHeight' | 'eyesTilt' | 'jawWidth' | 'chinWidth' | 'chinHeight', number> | null {
  if (!face) return null;
  const plain = FACE_ARCHETYPE_DELTAS['modern-anime'];
  const from = FACE_ARCHETYPE_DELTAS[face.like as ResolvedFaceArchetype] ?? plain;
  const to = { ...from, ...faceShapeOf(face.shape, from) };
  const by = (key: 'eyesSize' | 'eyesHeight' | 'eyesTilt' | 'jawWidth' | 'chinWidth' | 'chinHeight') => to[key] - plain[key];
  return {
    eyesSize: by('eyesSize'),
    eyesHeight: by('eyesHeight'),
    eyesTilt: by('eyesTilt'),
    jawWidth: by('jawWidth'),
    chinWidth: by('chinWidth'),
    chinHeight: by('chinHeight'),
  };
}

export function resolveMorphWeights(pal: RigPalette, render: ArtStyleRender, profile: RigStyleProfile): Record<string, number> {
  const phys = pal.physique ?? resolvePhysique({ spec: {}, age: pal.age ?? 26 });
  const build = pal.buildScale ?? 1.0;

  const genderFem = frameBlendOf(pal) / 100;
  const contour = (pal.chestContourPct ?? profileContour(pal.chestStyle)) / 100;
  // A monotone curve through the original flat, subtle and full weights.
  const projection = -0.65 + contour * (1.67 - 0.74 * contour);

  const fat = clamp(((pal.bodyFatPct ?? 24) - 24) / 28 + (build - 1.0) * 1.25, -0.95, 1.15);
  const muscle = clamp(((pal.muscleTonePct ?? 42) - 42) / 36 + phys.definitionVisibility * 0.28, -0.9, 1.15);
  // The former hard floor made the first 17 contour steps identical
  // at minimum size. Compress only the lowest part of the range, with
  // unit slope at the join and the same -0.9 endpoint at size 75.
  const raw = ((pal.chestScale ?? 1.0) - 1.0) * 2.1 + projection;
  const excess = Math.max(0, -0.82 - raw);
  const breast = clamp(raw < -0.82 ? -0.82 - excess / (1 + excess * (1 / 0.08 - 1 / 0.355)) : raw, -0.9, 1.15);

  const from = FACE_ARCHETYPE_DELTAS[shapedFaceArchetype(pal.faceArchetype, profile)];
  const ad = profile.face ? { ...from, ...faceShapeOf(profile.face.shape, from) } : from;
  // A masculine frame keeps more of its jaw, whatever the style.
  const slender = 0.82 + (genderFem < 0 ? 0.3 : 0.2) * genderFem;
  // A muzzle, beak or snout needs the room for its teeth: a human chin is not its to have.
  const { headMorph } = resolveBodyPlanDescriptor(pal);
  const kind = mouthTreatmentOf(pal, headMorph);
  const own =
    kind === 'human'
      ? 1
      : kind === 'snout'
        ? THREE.MathUtils.lerp(0.75, SMALL_CHINS.has(muzzleByHead[headMorph]!.shape) ? 0.4 : 0.14, Math.min(1, snoutAmount(pal, headMorph)))
        : 0.14;

  const faceShape = pal.faceShape ?? 'oval';
  // A face shape narrows the same jaw the style does. At full strength together they leave no cheek and a spike for a chin.
  // The square one widens it instead, and at more than a third its corners stand out under the ears.
  // A snout covers all of that, and its own fit already allows for it.
  const human = kind === 'human';
  const shape = human ? 0.55 : 1;
  const taper = human ? ad : ad.underSnout;
  const broad = human ? 0.25 * Math.max(0, -genderFem) : 0;
  const [jawFloor, chinFloor] = human ? [-0.8, -0.95] : [-1.6, -1.3];
  const eyeShape = pal.eyeShape ?? 'almond';
  const noseStyle = pal.noseStyle ?? 'delicate';
  const lipFullness = pal.lipFullness ?? 'medium';

  const softness = clamp((pal.bellySoftnessPct ?? 0) / 100, 0, 1);
  const relief = (0.72 + 0.28 * muscle) * (1 - 0.52 * Math.max(0, fat)) * (1 - 0.67 * softness);
  const weights: Record<string, number> = {
    rib_width: clamp((pal.ribWidthPct ?? 0) / 100, -1, 1),
    rib_depth: clamp((pal.ribDepthPct ?? 0) / 100, -1, 1),
    belly_softness: softness,
    abdominal: clamp((pal.abdominalPct ?? 0) / 100, 0, 1) * relief,
    gender_female: genderFem,
    body_weight: fat,
    body_muscle: muscle,
    age_old: clamp(((pal.age ?? 26) - 34) / 42, 0, 1),
    breast_cup: breast,
    chest_compression: Math.max(0, -breast) * THREE.MathUtils.smoothstep(-breast, 0.1, 0.46),
    pectoral: clamp((pal.pectoralPct ?? 0) / 100, 0, 1),
    shoulders_broad: clamp(((pal.shoulderScale ?? 1.0) - 1.0) * 2.5, -1.15, 1.25),
    hip_wide: clamp(((pal.hipScale ?? 1.0) - 1.0) * 2.5, -1.15, 1.25),
    waist_slim: clamp((1.0 - (pal.waistScale ?? 1.0)) * 2.5, -1.15, 1.25),
    face_oval: faceShape === 'oval' ? 0.92 * shape : 0,
    face_round: faceShape === 'round' ? 1.08 * shape : 0,
    face_square: faceShape === 'square' ? 1.08 * (human ? 0.32 : 1) : 0,
    face_heart: faceShape === 'heart' ? 1.08 * shape : 0,
    face_diamond: faceShape === 'diamond' ? 1.08 * shape : 0,
    face_long: faceShape === 'long' ? 1.02 * shape : 0,
    jaw_width: clamp(((pal.jawWidthScale ?? 1.0) - 1.0) * 2.8 + taper.jawWidth * slender * own + broad, jawFloor, 1.15),
    chin_height: clamp(((pal.chinLengthScale ?? 1.0) - 1.0) * 2.4 + ad.chinHeight * own, -1.0, 1.0),
    chin_width: clamp(
      (faceShape === 'heart' ? -0.35 * shape : faceShape === 'square' ? 0.35 * shape : 0) + taper.chinWidth * slender * own,
      chinFloor,
      0.9,
    ),
    cheekbones: clamp((faceShape === 'diamond' ? 0.55 * shape : faceShape === 'round' ? -0.25 : 0) + ad.cheekbones, -0.8, 1.0),
    eyes_size: clamp(((pal.eyeSizePct ?? 100) - 100) / 18 + (render.eyeScale - 1.0) * 1.15 + ad.eyesSize, -0.9, 1.38),
    eyes_width: clamp((eyeShape === 'narrow' ? 0.28 : eyeShape === 'wide' ? 0.18 : 0) + ad.eyesWidth, -0.8, 1.0),
    eyes_height: clamp((eyeShape === 'wide' ? 0.44 : eyeShape === 'narrow' ? -0.32 : 0) + ad.eyesHeight, -0.8, 1.1),
    eyes_tilt: clamp(
      (eyeShape === 'upturned' ? 0.85 : eyeShape === 'almond' ? 0.42 : eyeShape === 'downturned' ? -0.78 : eyeShape === 'wide' ? 0.08 : 0) +
        ad.eyesTilt,
      -1.0,
      1.0,
    ),
    eyes_epicanthus: eyeShape === 'hooded' ? 0.85 : eyeShape === 'almond' ? 0.2 : 0,
    nose_width: clamp((noseStyle === 'broad' ? 0.82 : noseStyle === 'button' ? -0.35 : -0.12) + ad.noseWidth, -0.9, 1.0),
    nose_bridge: clamp((noseStyle === 'aquiline' ? 0.82 : noseStyle === 'delicate' ? -0.22 : 0) + ad.noseBridge, -0.9, 1.0),
    nose_length: clamp((noseStyle === 'aquiline' ? 0.24 : noseStyle === 'button' ? -0.28 : 0) + ad.noseLength, -0.8, 0.8),
    nose_upturned: noseStyle === 'button' ? 0.72 : noseStyle === 'aquiline' ? -0.32 : 0,
    lips_fullness: clamp(
      (lipFullness === 'full' ? 0.86 : lipFullness === 'thin' ? -0.78 : lipFullness === 'heart' ? 0.4 : 0.1) + ad.lipsFull - (own < 1 ? 0.95 : 0),
      -1.0,
      1.05,
    ),
    lips_width: clamp((lipFullness === 'heart' ? -0.22 : 0) + ad.lipsWidth * (own < 1 ? 0.3 : 1), -0.8, 0.8),
    brows_height: clamp((pal.browShape === 'high-arch' ? 0.5 : pal.browShape === 'straight' ? -0.22 : 0) + ad.browsHeight, -0.8, 0.9),
    brows_angle: clamp((pal.browShape === 'angled' || pal.browShape === 'high-arch' ? 0.6 : 0) + ad.browsAngle, -0.8, 1.0),
  };

  // Only opt-in, namespaced slider values can override built-in targets.
  // The evaluated mesh, joints and garment shell all consume this same shape.
  if (pal.customAnatomy)
    for (const [key, target] of bodyMorphControls(pal)) {
      const raw = pal.customAnatomy[key];
      if (typeof raw === 'number' && Number.isFinite(raw)) weights[target] = clamp(raw / 100, -1, 1);
    }
  return weights;
}

export function computeSmoothNormals(
  pos: Float32Array,
  tris: Uint16Array,
  out: Float32Array,
  subset?: { rows: Uint32Array; baseline: Float32Array; scratch: Float32Array },
): void {
  const dst = out;
  if (subset) out = subset.scratch;
  out.fill(0);
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i]! * 3;
    const b = tris[i + 1]! * 3;
    const c = tris[i + 2]! * 3;
    const ax = pos[a]!,
      ay = pos[a + 1]!,
      az = pos[a + 2]!;
    const ux = pos[b]! - ax,
      uy = pos[b + 1]! - ay,
      uz = pos[b + 2]! - az;
    const vx = pos[c]! - ax,
      vy = pos[c + 1]! - ay,
      vz = pos[c + 2]! - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    out[a]! += nx;
    out[a + 1]! += ny;
    out[a + 2]! += nz;
    out[b]! += nx;
    out[b + 1]! += ny;
    out[b + 2]! += nz;
    out[c]! += nx;
    out[c + 1]! += ny;
    out[c + 2]! += nz;
  }
  if (subset) dst.set(subset.baseline);
  const rows = subset?.rows;
  const count = rows?.length ?? out.length / 3;
  for (let k = 0; k < count; k++) {
    const i = rows ? rows[k]! : 3 * k;
    const l = Math.hypot(out[i]!, out[i + 1]!, out[i + 2]!) || 1;
    dst[i] = out[i]! / l;
    dst[i + 1] = out[i + 1]! / l;
    dst[i + 2] = out[i + 2]! / l;
  }
}

// Shape the bind surface before deriving normals, garments and collision
// samples. The bend follows each ankle even on wide or asymmetric rigs.
function fitDigitigradeLegs(asset: DecodedHumanAsset, pos: Float32Array, joints: Float32Array, width: number) {
  const joint = (name: string) => new THREE.Vector3().fromArray(joints, asset.meta.boneNames.indexOf(name) * 3);
  for (const side of ['l', 'r']) {
    const knee = joint(side + 'Shin');
    const ankle = joint(side + 'Foot');
    const toe = joint(side + 'Toe');
    const length = knee.y - ankle.y;
    const reach = toe.z - ankle.z;
    if (!(length > 0 && reach > 0)) continue;
    const drop = ankle.y - toe.y;
    const span = Math.hypot(reach, drop);
    const upY = reach / span,
      upZ = drop / span;
    const radius = reach * 0.24;
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i]!,
        y = pos[i + 1]!,
        z = pos[i + 2]!;
      const h = (y - ankle.y) / length;
      if (h > 0.56 || x * ankle.x <= 0) continue;
      if (h > 0) {
        const rear = 1 - THREE.MathUtils.smoothstep((z - ankle.z) / width, -0.035, 0.03);
        const bulge = Math.exp(-(((h - 0.27) / 0.12) ** 2)) * THREE.MathUtils.smoothstep(h, 0, 0.15);
        pos[i + 2] = z - rear * width * 0.028 * bulge;
      }
      // The metatarsal narrows into the pad. Keep the original toe weights
      // so the transition bends around the same hinge as the new digits.
      const t = (z - ankle.z) / reach;
      // In a raised stance the weight rests on the digits. Round the
      // heel underneath the ankle in the ankle-to-toe frame. Taper the
      // correction out before reaching the independent toe hinge.
      const depth = (ankle.y - y) * upY + (ankle.z - z) * upZ;
      if (depth > 0 && t < 0.85) {
        const lift = (depth - radius * Math.tanh(depth / radius)) * (1 - THREE.MathUtils.smoothstep(t, 0.28, 0.85));
        pos[i + 1] = y + lift * upY;
        pos[i + 2] = pos[i + 2]! + lift * upZ;
      }
      if (t <= 0.18 || h > 0.12) continue;
      const taper = THREE.MathUtils.smoothstep(t, 0.18, 1.1);
      const padRoot = THREE.MathUtils.smoothstep(t, 0.18, 0.78);
      const arch = 1 - THREE.MathUtils.smoothstep(y, toe.y, ankle.y);
      const instep = THREE.MathUtils.smoothstep(t, 0.18, 0.56) * (1 - THREE.MathUtils.smoothstep(h, -0.04, 0.09));
      pos[i] = THREE.MathUtils.lerp(x, ankle.x, 0.72 * taper + 0.22 * instep * (1 - taper));
      pos[i + 1] = THREE.MathUtils.lerp(pos[i + 1]!, toe.y, 0.52 * padRoot * arch);
      const excess = Math.max(0, t - 0.72);
      pos[i + 2] = pos[i + 2]! - excess * reach * 0.54;
    }
  }
}

// A horse's face runs in one long line from the forehead to the muzzle, with
// no step below the eyes. Measure the midline profile, then raise the face
// between the eyes toward the straight line from brow to muzzle. The eyes
// and lids stay put: the raise narrows to the space between the inner corners.
function equineProfile(headSrc: ArrayLike<number>, pos: Float32Array, eye: THREE.Vector3, lipY: number, unit: number) {
  const { smoothstep, clamp } = THREE.MathUtils;
  const drop = eye.y - lipY;
  const bins = 36;
  const lo = -0.8,
    hi = 1.0;
  const front = new Array<number>(bins).fill(-Infinity);
  const sources = new Set(Array.from(headSrc));
  const binOf = (y: number) => clamp(Math.floor(((y - lo) / (hi - lo)) * bins), 0, bins - 1);
  for (const source of sources) {
    const i = source * 3;
    const x = Math.abs(pos[i]! - eye.x) / unit;
    const y = (pos[i + 1]! - eye.y) / drop;
    const z = (pos[i + 2]! - eye.z) / unit;
    // The back of the skull has a midline too.
    if (x > 0.006 || y < lo || y > hi || z < -0.02) continue;
    const b = binOf(y);
    front[b] = Math.max(front[b]!, z);
  }
  // Where no point of the midline falls in a slice, go straight on from the one below to the one above.
  const found = front.flatMap((z, b) => (Number.isFinite(z) ? [b] : []));
  if (!found.length) return;
  for (let b = 0; b < bins; b++) {
    if (Number.isFinite(front[b]!)) continue;
    const below = found.filter((f) => f < b).at(-1) ?? found[0]!;
    const above = found.find((f) => f > b) ?? found.at(-1)!;
    front[b] = front[below]! + (front[above]! - front[below]!) * (above === below ? 0 : (b - below) / (above - below));
  }
  const at = (y: number) => front[binOf(y)]!;
  const top = 0.9,
    bottom = -0.6;
  const brow = at(top),
    muzzle = at(bottom);
  for (const source of sources) {
    const i = source * 3;
    const x = Math.abs(pos[i]! - eye.x) / unit;
    const y = (pos[i + 1]! - eye.y) / drop;
    if (y <= bottom || y >= top) continue;
    const surface = at(y);
    const z = (pos[i + 2]! - eye.z) / unit;
    const line = brow + ((top - y) / (top - bottom)) * (muzzle - brow);
    const raise = 0.7 * Math.max(0, line - surface);
    if (!raise) continue;
    const below = smoothstep(-y, 0.15, 0.5);
    const across = 1 - smoothstep(x, 0.012 + 0.02 * below, 0.022 + 0.035 * below);
    const onFront = smoothstep(z, surface - 0.03, surface - 0.012);
    const ends = smoothstep(y, bottom, bottom + 0.15) * (1 - smoothstep(y, top - 0.25, top));
    pos[i + 2] = pos[i + 2]! + raise * across * onFront * ends * unit;
  }
}

export interface EvaluatedUniversalHumanSkeleton {
  asset: DecodedHumanAsset;
  joints: Float32Array;
  scaleY: number;
  scaleXZ: number;
  handAxes: ReturnType<typeof fitHands>;
}

const EMPTY_F32 = new Float32Array(0);
const soleDropCache = new WeakMap<DecodedHumanAsset, number>();
function assetSoleDrop(asset: DecodedHumanAsset): number {
  const cached = soleDropCache.get(asset);
  if (cached !== undefined) return cached;
  const invQ = 1 / asset.meta.posQuant;
  let minY = Infinity;
  for (let i = 1; i < asset.bodyPos.length; i += 3) {
    const y = asset.bodyPos[i]! * invQ;
    if (y < minY) minY = y;
  }
  const lAnkle = asset.meta.boneNames.indexOf('lFoot');
  const rAnkle = asset.meta.boneNames.indexOf('rFoot');
  const ankleY = Math.min(lAnkle >= 0 ? asset.joints[lAnkle * 3 + 1]! : 0, rAnkle >= 0 ? asset.joints[rAnkle * 3 + 1]! : 0);
  const drop = Number.isFinite(minY) ? ankleY - minY : 0;
  soleDropCache.set(asset, drop);
  return drop;
}

/**
 * Fast skeleton-only evaluation for figures that discard the MakeHuman mesh (e.g. 3D anime chibis).
 * Mirrors `evaluateUniversalHuman` joint morphs, proportion fitting, non-uniform scaling, hand shape, and floor shift
 * without allocating or morphing ~30,000 vertices.
 */
export function evaluateUniversalHumanSkeleton(pal: RigPalette, render: ArtStyleRender, profile: RigStyleProfile): EvaluatedUniversalHumanSkeleton {
  const asset = getUniversalHumanAsset();
  const joints = new Float32Array(asset.joints);
  const weights = resolveMorphWeights(pal, render, profile);
  for (const [tname, w] of Object.entries(weights)) {
    if (!w) continue;
    const t = asset.targets[tname];
    if (!t?.joints) continue;
    for (let i = 0; i < joints.length; i++) joints[i] = joints[i]! + t.joints[i]! * w;
  }
  fitProportions(pal, asset, joints, EMPTY_F32, EMPTY_F32, [], []);

  const scaleY = clamp(pal.heightScale ?? 1.0, 0.75, 1.32);
  const buildDelta = (pal.buildScale ?? 1.0) - 1.0;
  const scaleXZ = clamp(1.0 + buildDelta * 0.92, 0.78, 1.38);
  const neckJointIdx = asset.meta.boneNames.indexOf('neck');
  const neckY =
    neckJointIdx >= 0 ? asset.meta.neckSplitY + (joints[neckJointIdx * 3 + 1]! - asset.joints[neckJointIdx * 3 + 1]!) : asset.meta.neckSplitY;
  for (let i = 0; i < joints.length; i += 3) {
    const y = joints[i + 1]!;
    const headBlend = y > neckY ? clamp((y - neckY) / 0.08, 0, 1) : 0;
    const xz = 1 + (scaleXZ - 1) * (1 - headBlend * 0.65);
    joints[i] = joints[i]! * xz;
    joints[i + 1] = y * scaleY;
    joints[i + 2] = joints[i + 2]! * xz;
  }
  preserveHandShape(asset, EMPTY_F32, joints, scaleXZ, scaleY);

  const lAnkle = asset.meta.boneNames.indexOf('lFoot');
  const rAnkle = asset.meta.boneNames.indexOf('rFoot');
  const ankleY = Math.min(lAnkle >= 0 ? joints[lAnkle * 3 + 1]! : 0, rAnkle >= 0 ? joints[rAnkle * 3 + 1]! : 0);
  const footRatio = (pal.footPct ?? 100) / 100;
  const yShift = assetSoleDrop(asset) * footRatio * scaleY - ankleY;
  for (let i = 1; i < joints.length; i += 3) joints[i] = joints[i]! + yShift;

  return { asset, joints, scaleY, scaleXZ, handAxes: fitHands(asset.meta.boneNames, joints) };
}

export function evaluateUniversalHuman(pal: RigPalette, render: ArtStyleRender, profile: RigStyleProfile): EvaluatedUniversalHuman {
  const asset = getUniversalHumanAsset();
  const invQ = 1 / asset.meta.posQuant;
  const bodyCount = asset.meta.vertexCount;

  const bodyPos = new Float32Array(bodyCount * 3);
  for (let i = 0; i < bodyPos.length; i++) bodyPos[i] = asset.bodyPos[i]! * invQ;

  const lashPos = new Float32Array(asset.eyelashes.pos.length);
  for (let i = 0; i < lashPos.length; i++) lashPos[i] = asset.eyelashes.pos[i]! * invQ;

  const skirtPos = new Float32Array(asset.skirt.pos.length);
  for (let i = 0; i < skirtPos.length; i++) skirtPos[i] = asset.skirt.pos[i]! * invQ;

  const teethPos = new Float32Array(asset.teeth.pos.length);
  for (let i = 0; i < teethPos.length; i++) teethPos[i] = asset.teeth.pos[i]! * invQ;

  const tonguePos = new Float32Array(asset.tongue.pos.length);
  for (let i = 0; i < tonguePos.length; i++) tonguePos[i] = asset.tongue.pos[i]! * invQ;

  const joints = new Float32Array(asset.joints);
  const eyeCenterL = new THREE.Vector3(...asset.eyeCenterL);
  const eyeCenterR = new THREE.Vector3(...asset.eyeCenterR);
  let eyeScale = 1.0;

  const weights = resolveMorphWeights(pal, render, profile);
  const flatContour = clamp((pal.chestContourPct ?? profileContour(pal.chestStyle)) / 100, 0, 1);
  const explicitFlatProfile = pal.chestStyle === 'flat' || pal.chestStyle === 'post-top' || pal.chestStyle === 'bound';
  const genderFemVal = weights['gender_female'] ?? 0;
  // Activate anatomical rib-wall flattening only on explicit flat/post-top/bound profiles where neutral/feminine
  // base geometry retains a breast mound (gender_female > -0.35), preserving linear morph preview & masculine base.
  const flatFrameFactor = clamp((genderFemVal + 0.35) / 0.35, 0, 1);
  const flatWeight = explicitFlatProfile && flatContour < 0.36 ? clamp((0.36 - flatContour) / 0.24, 0, 1) * flatFrameFactor : 0;
  // Pre-build a smooth breast-region attenuation mask from the asset's own `breast_cup` morph target ONLY when
  // flattening (flat/post-top/bound, contour < 36%) so `gender_female` shapes the skeletal frame without forcing
  // breast volume onto flat characters while preserving full rounded MakeHuman breast volume on subtle/balanced/developed.
  const breastTarget = asset.targets['breast_cup'];
  let breastMask: Float32Array | null = null;
  if (flatWeight > 0 && breastTarget?.idx && breastTarget?.d && (weights['gender_female'] ?? 0) > 0) {
    breastMask = new Float32Array(bodyCount);
    for (let i = 0; i < breastTarget.idx.length; i++) {
      const vi = breastTarget.idx[i]!;
      const dz = breastTarget.d[i * 3 + 2]! * invQ;
      if (dz > 0.001) {
        breastMask[vi] = clamp((dz - 0.001) / 0.012, 0, 1) * flatWeight;
      }
    }
  }

  for (const [tname, w] of Object.entries(weights)) {
    if (!w) continue;
    const t = asset.targets[tname];
    if (!t) continue;
    const s = w * invQ;
    if (t.idx && t.d) {
      const stripChest = tname === 'gender_female' && w > 0 && breastMask !== null;
      for (let i = 0; i < t.idx.length; i++) {
        const vi: number = t.idx[i]!;
        const dst = vi * 3;
        const src = i * 3;
        if (stripChest) {
          const m = breastMask![vi]!;
          if (m > 0) {
            const keep = 1 - m;
            const dx = t.d[src]! * s;
            const dy = t.d[src + 1]! * s;
            const dz = t.d[src + 2]! * s;
            bodyPos[dst] = bodyPos[dst]! + dx * (1 - 0.55 * m);
            bodyPos[dst + 1] = bodyPos[dst + 1]! + (dy < 0 ? dy * keep : dy);
            bodyPos[dst + 2] = bodyPos[dst + 2]! + (dz > 0 ? dz * keep : dz);
            continue;
          }
        }
        bodyPos[dst] = bodyPos[dst]! + t.d[src]! * s;
        bodyPos[dst + 1] = bodyPos[dst + 1]! + t.d[src + 1]! * s;
        bodyPos[dst + 2] = bodyPos[dst + 2]! + t.d[src + 2]! * s;
      }
    }
    if (t.lashIdx && t.lashD) {
      for (let i = 0; i < t.lashIdx.length; i++) {
        const dst = t.lashIdx[i]! * 3;
        const src = i * 3;
        lashPos[dst] = lashPos[dst]! + t.lashD[src]! * s;
        lashPos[dst + 1] = lashPos[dst + 1]! + t.lashD[src + 1]! * s;
        lashPos[dst + 2] = lashPos[dst + 2]! + t.lashD[src + 2]! * s;
      }
    }
    if (t.teethIdx && t.teethD) {
      for (let i = 0; i < t.teethIdx.length; i++) {
        const dst = t.teethIdx[i]! * 3;
        const src = i * 3;
        teethPos[dst] = teethPos[dst]! + t.teethD[src]! * s;
        teethPos[dst + 1] = teethPos[dst + 1]! + t.teethD[src + 1]! * s;
        teethPos[dst + 2] = teethPos[dst + 2]! + t.teethD[src + 2]! * s;
      }
    }
    if (t.tongueIdx && t.tongueD) {
      for (let i = 0; i < t.tongueIdx.length; i++) {
        const dst = t.tongueIdx[i]! * 3;
        const src = i * 3;
        tonguePos[dst] = tonguePos[dst]! + t.tongueD[src]! * s;
        tonguePos[dst + 1] = tonguePos[dst + 1]! + t.tongueD[src + 1]! * s;
        tonguePos[dst + 2] = tonguePos[dst + 2]! + t.tongueD[src + 2]! * s;
      }
    }
    if (t.skirtIdx && t.skirtD) {
      for (let i = 0; i < t.skirtIdx.length; i++) {
        const dst = t.skirtIdx[i]! * 3;
        const src = i * 3;
        skirtPos[dst] = skirtPos[dst]! + t.skirtD[src]! * s;
        skirtPos[dst + 1] = skirtPos[dst + 1]! + t.skirtD[src + 1]! * s;
        skirtPos[dst + 2] = skirtPos[dst + 2]! + t.skirtD[src + 2]! * s;
      }
    }
    if (t.joints) {
      for (let i = 0; i < joints.length; i++) joints[i] = joints[i]! + t.joints[i]! * w;
    }
    if (t.eyeL) {
      eyeCenterL.x += t.eyeL[0] * w;
      eyeCenterL.y += t.eyeL[1] * w;
      eyeCenterL.z += t.eyeL[2] * w;
    }
    if (t.eyeR) {
      eyeCenterR.x += t.eyeR[0] * w;
      eyeCenterR.y += t.eyeR[1] * w;
      eyeCenterR.z += t.eyeR[2] * w;
    }
    eyeScale += t.eyeScale * w;
  }

  // Post-morph anatomical flat-chest wall flattening pass (canonical pre-scale meters):
  // MakeHuman's base mesh retains a +10 mm neutral mound and `gender_female` deepens the sternum/inframammary
  // crease even after `breastMask`, leaving +17..+23 mm breast mounds on feminine flat/post-top/bound characters.
  if (flatWeight > 0) {
    const smoothstep = (edge0: number, edge1: number, x: number) => {
      const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
      return t * t * (3 - 2 * t);
    };
    const binCount = 15;
    const yMin = 1.09;
    const yMax = 1.33;
    const dyBin = (yMax - yMin) / (binCount - 1);
    const sternZ = new Float64Array(binCount);
    sternZ.fill(-Infinity);
    for (let i = 0; i < bodyPos.length; i += 3) {
      const ax = Math.abs(bodyPos[i]!);
      const y = bodyPos[i + 1]!;
      const z = bodyPos[i + 2]!;
      if (ax > 0.024 || z < 0.06 || y < yMin - dyBin || y > yMax + dyBin) continue;
      const bi = clamp(Math.round((y - yMin) / dyBin), 0, binCount - 1);
      if (z > sternZ[bi]!) sternZ[bi] = z;
    }
    // Fill any empty sternum bins by interpolating from nearest populated neighbors, then smooth.
    for (let b = 0; b < binCount; b++) {
      if (Number.isFinite(sternZ[b]!)) continue;
      let l = b - 1;
      while (l >= 0 && !Number.isFinite(sternZ[l]!)) l--;
      let r = b + 1;
      while (r < binCount && !Number.isFinite(sternZ[r]!)) r++;
      if (l >= 0 && r < binCount) {
        sternZ[b] = sternZ[l]! + ((b - l) / (r - l)) * (sternZ[r]! - sternZ[l]!);
      } else if (l >= 0) {
        sternZ[b] = sternZ[l]!;
      } else if (r < binCount) {
        sternZ[b] = sternZ[r]!;
      } else {
        sternZ[b] = 0.132;
      }
    }
    for (let pass = 0; pass < 2; pass++) {
      const prev = sternZ.slice();
      for (let b = 1; b < binCount - 1; b++) {
        sternZ[b] = prev[b - 1]! * 0.25 + prev[b]! * 0.5 + prev[b + 1]! * 0.25;
      }
    }
    const sampleSternZ = (y: number) => {
      const f = clamp((y - yMin) / dyBin, 0, binCount - 1);
      const i0 = Math.floor(f);
      const i1 = Math.min(binCount - 1, i0 + 1);
      return sternZ[i0]! + (sternZ[i1]! - sternZ[i0]!) * (f - i0);
    };

    const flatMask = new Float32Array(bodyCount);
    for (let i = 0; i < bodyPos.length; i += 3) {
      const ax = Math.abs(bodyPos[i]!);
      const y = bodyPos[i + 1]!;
      const z = bodyPos[i + 2]!;
      if (z <= 0.065 || ax <= 0.012 || ax >= 0.134 || y <= 1.11 || y >= 1.31) continue;
      const wy = smoothstep(1.11, 1.155, y) * (1 - smoothstep(1.255, 1.31, y));
      const wx = smoothstep(0.012, 0.036, ax) * (1 - smoothstep(0.095, 0.134, ax));
      const mask = flatWeight * wy * wx;
      if (mask <= 0.001) continue;
      flatMask[(i / 3) | 0] = mask;

      const sz = sampleSternZ(y);
      const pecGaussian = Math.exp(-Math.pow((ax - 0.055) / 0.04, 2) - Math.pow((y - 1.225) / 0.045, 2));
      const ribFalloff = 0.018 * Math.pow(clamp(ax / 0.122, 0, 1.1), 2.1);
      const targetZ = sz + 0.0022 * pecGaussian - ribFalloff;
      const dz = targetZ - z;
      if (dz < 0) {
        // Pull protruding breast mound back flush with the natural pectoral rib wall.
        bodyPos[i + 2] = z + dz * mask * 0.96;
      } else if (y < 1.21) {
        // Lift pinched inframammary crease vertices so no underbust shadow shelf remains.
        const creaseMask = mask * (1 - smoothstep(1.175, 1.21, y));
        bodyPos[i + 2] = z + dz * creaseMask * 0.9;
      }
    }

    // Gentle local Laplacian relaxation over the flattened chest patch prevents Z-only crushing
    // from inverting steep medial/upper overhangs on flat feminine frames (f1-flat / s1-flat).
    const activeVerts: number[] = [];
    const nbrs = new Map<number, Set<number>>();
    for (let i = 0; i < asset.torsoTris.length; i += 3) {
      const a = asset.torsoSrc[asset.torsoTris[i]!]!;
      const b = asset.torsoSrc[asset.torsoTris[i + 1]!]!;
      const c = asset.torsoSrc[asset.torsoTris[i + 2]!]!;
      if (flatMask[a]! <= 0.01 && flatMask[b]! <= 0.01 && flatMask[c]! <= 0.01) continue;
      for (const [u, v] of [
        [a, b],
        [b, c],
        [c, a],
      ] as const) {
        if (flatMask[u]! > 0.01) {
          let set = nbrs.get(u);
          if (!set) {
            set = new Set();
            nbrs.set(u, set);
            activeVerts.push(u);
          }
          set.add(v);
        }
        if (flatMask[v]! > 0.01) {
          let set = nbrs.get(v);
          if (!set) {
            set = new Set();
            nbrs.set(v, set);
            activeVerts.push(v);
          }
          set.add(u);
        }
      }
    }
    if (activeVerts.length > 0) {
      const prev = new Float32Array(bodyPos.length);
      for (let pass = 0; pass < 8; pass++) {
        prev.set(bodyPos);
        for (const vi of activeVerts) {
          const adj = nbrs.get(vi)!;
          if (adj.size === 0) continue;
          let sx = 0,
            sy = 0,
            sz = 0;
          for (const ni of adj) {
            sx += prev[ni * 3]!;
            sy += prev[ni * 3 + 1]!;
            sz += prev[ni * 3 + 2]!;
          }
          const inv = 1 / adj.size;
          const w = flatMask[vi]! * 0.48;
          const base = vi * 3;
          bodyPos[base] = prev[base]! + (sx * inv - prev[base]!) * w;
          bodyPos[base + 1] = prev[base + 1]! + (sy * inv - prev[base + 1]!) * w;
          bodyPos[base + 2] = prev[base + 2]! + (sz * inv - prev[base + 2]!) * w;
        }
      }
    }
  }

  const headSize = pal.headScale ?? 1;
  const fitDelta = fitProportions(pal, asset, joints, bodyPos, skirtPos, [lashPos, teethPos, tonguePos], [eyeCenterL, eyeCenterR]);

  // Track base-to-morphed head joint translation so oralLandmarks stay locked to the head across chestStyle/age morphs
  const headJointIdx = asset.meta.boneNames.indexOf('head');
  const headMorphDx = headJointIdx >= 0 ? joints[headJointIdx * 3]! - asset.joints[headJointIdx * 3]! : 0;
  const headMorphDy = headJointIdx >= 0 ? joints[headJointIdx * 3 + 1]! - asset.joints[headJointIdx * 3 + 1]! : 0;
  const headMorphDz = headJointIdx >= 0 ? joints[headJointIdx * 3 + 2]! - asset.joints[headJointIdx * 3 + 2]! : 0;

  // Non-uniform height scaling (preserves X/Z build width while scaling stature smoothly)
  const scaleY = clamp(pal.heightScale ?? 1.0, 0.75, 1.32);
  const buildDelta = (pal.buildScale ?? 1.0) - 1.0;
  const scaleXZ = clamp(1.0 + buildDelta * 0.92, 0.78, 1.38);
  const neckJointIdx = asset.meta.boneNames.indexOf('neck');
  const neckY =
    neckJointIdx >= 0 ? asset.meta.neckSplitY + (joints[neckJointIdx * 3 + 1]! - asset.joints[neckJointIdx * 3 + 1]!) : asset.meta.neckSplitY;

  const scaleArr = (arr: Float32Array, isBody = false) => {
    for (let i = 0; i < arr.length; i += 3) {
      const y = arr[i + 1]!;
      const headBlend = isBody && y > neckY ? clamp((y - neckY) / 0.08, 0, 1) : 0;
      const xz = 1 + (scaleXZ - 1) * (1 - headBlend * 0.65);
      arr[i] = arr[i]! * xz;
      arr[i + 1] = y * scaleY;
      arr[i + 2] = arr[i + 2]! * xz;
    }
  };

  scaleArr(bodyPos, true);
  scaleArr(lashPos, true);
  scaleArr(skirtPos, false);
  scaleArr(teethPos, true);
  scaleArr(tonguePos, true);
  scaleArr(joints, true);
  preserveHandShape(asset, bodyPos, joints, scaleXZ, scaleY);
  eyeCenterL.y *= scaleY;
  eyeCenterR.y *= scaleY;
  const eyeHeadXz = 1 + (scaleXZ - 1) * 0.35;
  eyeCenterL.x *= eyeHeadXz;
  eyeCenterL.z *= eyeHeadXz;
  eyeCenterR.x *= eyeHeadXz;
  eyeCenterR.z *= eyeHeadXz;

  // Floor alignment so feet rest cleanly at y = 0
  let minY = Infinity;
  for (let i = 1; i < bodyPos.length; i += 3) {
    if (bodyPos[i]! < minY) minY = bodyPos[i]!;
  }
  const yShift = Number.isFinite(minY) ? -minY : 0;
  const shiftArr = (arr: Float32Array) => {
    for (let i = 1; i < arr.length; i += 3) arr[i] = arr[i]! + yShift;
  };
  shiftArr(bodyPos);
  shiftArr(lashPos);
  shiftArr(skirtPos);
  shiftArr(teethPos);
  shiftArr(tonguePos);
  shiftArr(joints);
  eyeCenterL.y += yShift;
  eyeCenterR.y += yShift;

  const localHead = (v: number, i: number) => v + (headSize - 1) * (v - asset.joints[headJointIdx * 3 + i]!);
  const xformOralPt = (pt: [number, number, number]) =>
    new THREE.Vector3(
      (localHead(pt[0], 0) + headMorphDx) * eyeHeadXz,
      (localHead(pt[1], 1) + headMorphDy) * scaleY + yShift,
      (localHead(pt[2], 2) + headMorphDz) * eyeHeadXz,
    );
  const ol = asset.oralLandmarks;
  const oralLandmarks = {
    oralRearCenter: xformOralPt(ol.oralRear.center),
    oralRearRx: ol.oralRear.rx * headSize * eyeHeadXz,
    oralRearRy: ol.oralRear.ry * headSize * scaleY,
    tmjPivot: xformOralPt(ol.tmjPivot),
    palateApex: xformOralPt(ol.palateApex),
    neckLumen: {
      yTop: (localHead(ol.neckLumen.yTop, 1) + headMorphDy) * scaleY + yShift,
      yBot: (localHead(ol.neckLumen.yBot, 1) + headMorphDy) * scaleY + yShift,
      zCenter: (localHead(ol.neckLumen.zCenter, 2) + headMorphDz) * eyeHeadXz,
      maxSafeRx: ol.neckLumen.maxSafeRx * headSize * eyeHeadXz,
      maxSafeRz: ol.neckLumen.maxSafeRz * headSize * eyeHeadXz,
    },
    earLobeL: xformOralPt(ol.earLobeL),
    earLobeR: xformOralPt(ol.earLobeR),
  };

  const plan = resolveBodyPlanDescriptor(pal);
  if (plan.lowerBody === 'digitigrade') fitDigitigradeLegs(asset, bodyPos, joints, scaleXZ);
  let jawExtension = 0;
  const profileFit = muzzleByHead[plan.headMorph];
  const snout = mouthTreatmentOf(pal, plan.headMorph) === 'snout' ? snoutAmount(pal, plan.headMorph) : 1;
  if (profileFit && mouthTreatmentOf(pal, plan.headMorph) !== 'human') {
    // Project the *animated* face together with the front of the dental
    // arches and tongue. The throat, hinge and eyelids stay in place.
    const eye = eyeCenterL.clone().lerp(eyeCenterR, 0.5);
    const lipY = bodyPos[asset.lipRings[0]![0]! * 3 + 1]!;
    const { smoothstep } = THREE.MathUtils;
    jawExtension = profileFit.reach * snout * headSize * eyeHeadXz;
    const project = (p: Float32Array, i: number) => {
      const x = Math.abs(p[i]! - eye.x) / (headSize * eyeHeadXz);
      const y = (p[i + 1]! - eye.y) / (eye.y - lipY);
      const z = (p[i + 2]! - eye.z) / (headSize * eyeHeadXz);
      const cheek = 1 - smoothstep(x, 0.025, profileFit.shape === 'equine' ? 0.068 : 0.061);
      const muzzle = smoothstep(y, -1.76, -1.27) * (1 - smoothstep(y, -0.62, -0.12));
      // A long muzzle needs a full chin beneath the lower arch. Widen
      // the transition into the sides of the jaw below the lower lip.
      const chin = profileFit.shape === 'equine' ? smoothstep(-y, 1, 1.16) : 0;
      const forward = smoothstep(z, -0.019 - chin * 0.006, 0.027 - chin * 0.004);
      let bridge = 0;
      if (profileFit.shape === 'equine' && p === bodyPos) {
        const band = smoothstep(-y, 0.3, 0.55) * (1 - smoothstep(-y, 0.61, 0.77));
        const across = 1 - smoothstep(x, 0.018, 0.032);
        bridge = (0.037 - 16 * x * x - z) * 0.72 * band * across * smoothstep(z, 0.011, 0.026);
      }
      p[i + 2] = p[i + 2]! + jawExtension * cheek * muzzle * forward + bridge * headSize * eyeHeadXz;
    };
    for (const source of new Set(asset.headSrc)) project(bodyPos, source * 3);
    for (const points of [teethPos, tonguePos]) {
      for (let i = 0; i < points.length; i += 3) project(points, i);
    }
    if (TAPERED_MUZZLES.has(profileFit.shape)) {
      // A muzzle stands out from the face only if the face narrows behind it. Draw the cheeks and jaw in toward it, and
      // leave the mouth itself, the eyes and the neck where they are.
      const mm = headSize * eyeHeadXz * 0.001;
      const small = SMALL_CHINS.has(profileFit.shape);
      // Dogs and wolves have a long row of teeth, so their cheeks only narrow behind it.
      const inner = small ? 26 : 36;
      for (const source of new Set(asset.headSrc)) {
        const k = source * 3;
        const x = Math.abs(bodyPos[k]! - eye.x) / mm;
        const y = (bodyPos[k + 1]! - eye.y) / mm;
        const z = (bodyPos[k + 2]! - eye.z) / mm;
        const side = smoothstep(x, inner, inner + 21) * smoothstep(-y, 8, 62) * (1 - smoothstep(-y, 104, 132)) * smoothstep(z, -92, -48);
        const chin = Number(small) * smoothstep(x, 8, 34) * smoothstep(-y, 72, 104) * (1 - smoothstep(-y, 112, 136)) * smoothstep(z, -60, -10);
        bodyPos[k] = eye.x + (bodyPos[k]! - eye.x) * (1 - 0.24 * snout * Math.max(side, chin));
      }
    }
    if (profileFit.shape === 'equine') equineProfile(asset.headSrc, bodyPos, eye, lipY, headSize * eyeHeadXz);
  }
  if (['giant', 'dwarf', 'gnome', 'goblin'].includes(plan.headMorph)) {
    // Reshape the existing bridge and brow in the eye frame, preserving
    // their animated skin weights and the lips, nostrils and eyelid loops.
    const mid = eyeCenterL.clone().lerp(eyeCenterR, 0.5);
    const scale = headSize * 0.001;
    const { smoothstep } = THREE.MathUtils;
    for (const source of new Set(asset.headSrc)) {
      const k = source * 3;
      const x = (bodyPos[k]! - mid.x) / scale;
      const y = (bodyPos[k + 1]! - mid.y) / (scale * scaleY);
      const z = (bodyPos[k + 2]! - mid.z) / scale;
      if (z < -24 || y < -49 || y > 55) continue;
      const broad = plan.headMorph === 'giant' || plan.headMorph === 'dwarf';
      const hooked = plan.headMorph === 'goblin';
      const tip = smoothstep(z, 0, 18) * smoothstep(y, -49, -36) * (1 - smoothstep(y, -30, -3)) * (1 - smoothstep(Math.abs(x), 5, hooked ? 18 : 24));
      const brow = smoothstep(z, -24, -5) * Math.exp(-(((Math.abs(x) - 34) / 29) ** 2) - ((y - 25) / 10) ** 2) * smoothstep(y, 8, 19);
      bodyPos[k] = bodyPos[k]! + scale * x * tip * (hooked ? -0.12 : broad ? 0.22 : 0.33);
      bodyPos[k + 1] = bodyPos[k + 1]! + scale * tip * (hooked ? -4 : broad ? 0 : 1.6);
      bodyPos[k + 2] = bodyPos[k + 2]! + scale * (tip * (hooked ? 14 : broad ? 2 : 6) + brow * (broad ? 5.5 : 1.5));
    }
  }
  if (['bovine', 'kobold'].includes(plan.headMorph)) {
    // Shape cheek/muzzle width on the already-projected snout while keeping lip rings & eyelids intact.
    const mid = eyeCenterL.clone().lerp(eyeCenterR, 0.5);
    const scale = headSize * 0.001;
    const isBovine = plan.headMorph === 'bovine';
    const { smoothstep } = THREE.MathUtils;
    for (const source of new Set(asset.headSrc)) {
      const k = source * 3;
      const xRaw = (bodyPos[k]! - mid.x) / scale;
      const xAbs = Math.abs(xRaw);
      const y = (bodyPos[k + 1]! - mid.y) / (scale * scaleY);
      const z = (bodyPos[k + 2]! - mid.z) / scale;
      if (z < 4 || y < -96 || y > -16 || xAbs > 58) continue;
      const mask = smoothstep(z, 4, 40) * smoothstep(y, -96, -70) * (1 - smoothstep(y, -36, -16)) * (1 - smoothstep(xAbs, 16, 58));
      if (isBovine) {
        // Broad, gentle bovine muzzle flare.
        bodyPos[k] = mid.x + scale * xRaw * (1 + 0.14 * mask);
      } else {
        // Narrow tapered reptilian kobold snout with a gently sloped upper bridge.
        bodyPos[k] = mid.x + scale * xRaw * (1 - 0.25 * mask);
        const upperSlope = smoothstep(y, -58, -28) * smoothstep(z, 18, 48);
        bodyPos[k + 1] = bodyPos[k + 1]! - scale * scaleY * 4.5 * upperSlope * mask;
      }
    }
  }
  const surface = growEars(asset, bodyPos, plan.headMorph, oralLandmarks, headSize);
  const bodyNormals = new Float32Array(surface.bodyPos.length);
  computeSmoothNormals(surface.bodyPos, surface.asset.allTris, bodyNormals);

  return {
    ...surface,
    jawExtension,
    handAxes: fitHands(asset.meta.boneNames, joints),
    bodyNormals,
    lashPos,
    skirtPos,
    teethPos,
    tonguePos,
    joints,
    eyeCenterL,
    eyeCenterR,
    oralLandmarks,
    headSize,
    eyeScale: headSize * clamp(eyeScale * scaleY * 0.3 + eyeScale * 0.7, 0.78, 1.35),
    scaleXZ,
    scaleY,
    fitDelta,
  };
}

/**
 * Displacement of every body vertex per unit weight of one morph target, as evaluateUniversalHuman applies it (posQuant,
 * then the build/height scale; the head blend is left out, so use it for targets below the neck). Lets a rig preview a
 * body-proportion slider live by adding Δweight × this, then rebuild once the slider is let go (T-2554).
 */
export function bodyMorphDirection(ev: EvaluatedUniversalHuman, target: string): Float32Array | null {
  const t = ev.asset.targets[target];
  if (!t?.idx || !t.d) return null;
  const invQ = 1 / ev.asset.meta.posQuant;
  const out = new Float32Array(ev.bodyPos.length);
  const fitted = new THREE.Vector3();
  for (let i = 0; i < t.idx.length; i++) {
    const dst = t.idx[i]! * 3;
    let dx = t.d[i * 3]! * invQ,
      dy = t.d[i * 3 + 1]! * invQ,
      dz = t.d[i * 3 + 2]! * invQ;
    // The body was morphed, then warped to its proportions, then scaled: map the delta the same way.
    if (ev.fitDelta) ({ x: dx, y: dy, z: dz } = ev.fitDelta(t.idx[i]!, dx, dy, dz, fitted));
    out[dst] = dx * ev.scaleXZ;
    out[dst + 1] = dy * ev.scaleY;
    out[dst + 2] = dz * ev.scaleXZ;
  }
  return out;
}

export function buildSubmeshGeometry(src: Uint16Array, uv: Float32Array, tris: Uint16Array, ev: EvaluatedUniversalHuman): THREE.BufferGeometry {
  const count = src.length;
  const pos = new Float32Array(count * 3);
  const norm = new Float32Array(count * 3);
  const sIdx = new Uint8Array(count * 4);
  const sW = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const sv = src[i]!;
    const p3 = sv * 3;
    const d3 = i * 3;
    pos[d3] = ev.bodyPos[p3]!;
    pos[d3 + 1] = ev.bodyPos[p3 + 1]!;
    pos[d3 + 2] = ev.bodyPos[p3 + 2]!;
    norm[d3] = ev.bodyNormals[p3]!;
    norm[d3 + 1] = ev.bodyNormals[p3 + 1]!;
    norm[d3 + 2] = ev.bodyNormals[p3 + 2]!;

    const s4 = sv * 4;
    const d4 = i * 4;
    sIdx[d4] = ev.asset.bodySkinIdx[s4]!;
    sIdx[d4 + 1] = ev.asset.bodySkinIdx[s4 + 1]!;
    sIdx[d4 + 2] = ev.asset.bodySkinIdx[s4 + 2]!;
    sIdx[d4 + 3] = ev.asset.bodySkinIdx[s4 + 3]!;
    sW[d4] = ev.asset.bodySkinW[s4]! / 255;
    sW[d4 + 1] = ev.asset.bodySkinW[s4 + 1]! / 255;
    sW[d4 + 2] = ev.asset.bodySkinW[s4 + 2]! / 255;
    sW[d4 + 3] = ev.asset.bodySkinW[s4 + 3]! / 255;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
  fitLegBends(ev, src, sIdx, sW);
  geo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(sIdx, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sW, 4));
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(tris), 1));
  return geo;
}

// Preserve connectivity under a garment for local contact and pressure.
// Keep those triangles off the draw index and out of the GPU upload.
const coveredFaces = new WeakMap<THREE.BufferGeometry, Uint16Array>();
export function coveredSkinFaces(geo: THREE.BufferGeometry) {
  return coveredFaces.get(geo);
}

/** Build torso skin geometry, culling occluded triangles strictly covered by active garments (preserving a 2-ring border around hems). */
export function buildTorsoSkinGeometry(ev: EvaluatedUniversalHuman, occludedGarmentMask = 0, trunkWaist = false): THREE.BufferGeometry {
  const { asset } = ev;
  if (occludedGarmentMask === 0) {
    return buildSubmeshGeometry(asset.torsoSrc, asset.torsoUv, asset.torsoTris, ev).setAttribute('nailBed', nailBedAttribute(asset));
  }
  const { torsoSrc, torsoTris, garmentMask } = asset;
  const numTris = garmentMask.length;
  const exposedVert = new Uint8Array(torsoSrc.length);
  for (let ti = 0; ti < numTris; ti++) {
    if ((garmentMask[ti]! & occludedGarmentMask) === 0) {
      const ia = torsoTris[ti * 3]!;
      const ib = torsoTris[ti * 3 + 1]!;
      const ic = torsoTris[ti * 3 + 2]!;
      exposedVert[ia] = 1;
      exposedVert[ib] = 1;
      exposedVert[ic] = 1;
    }
  }
  const borderVert = new Uint8Array(exposedVert);
  for (let ti = 0; ti < numTris; ti++) {
    const ia = torsoTris[ti * 3]!;
    const ib = torsoTris[ti * 3 + 1]!;
    const ic = torsoTris[ti * 3 + 2]!;
    if (exposedVert[ia] || exposedVert[ib] || exposedVert[ic]) {
      borderVert[ia] = 1;
      borderVert[ib] = 1;
      borderVert[ic] = 1;
    }
  }
  // The head renders independently of the torso mask. Treat its shared
  // boundary as exposed, even where the whole torso side lies under a shirt.
  const head = getHeadSrcLookup(asset.headSrc);
  for (let i = 0; i < torsoSrc.length; i++) if (head.has(torsoSrc[i]!)) borderVert[i] = 1;
  const keptTris: number[] = [];
  const hidden: number[] = [];
  for (let ti = 0; ti < numTris; ti++) {
    const ia = torsoTris[ti * 3]!;
    const ib = torsoTris[ti * 3 + 1]!;
    const ic = torsoTris[ti * 3 + 2]!;
    // The replacement cloth leaves the human hip contour after the first
    // edge loop. A second row of human thigh faces protrudes through it.
    const border = trunkWaist && garmentMask[ti]! & GARMENT_BITS.UNDERWEAR_BOTTOM ? exposedVert : borderVert;
    if ((garmentMask[ti]! & occludedGarmentMask) === 0 || border[ia] || border[ib] || border[ic]) {
      keptTris.push(ia, ib, ic);
    } else hidden.push(ia, ib, ic);
  }
  const geo = buildSubmeshGeometry(torsoSrc, asset.torsoUv, new Uint16Array(keptTris), ev);
  geo.setAttribute('nailBed', nailBedAttribute(asset));
  if (hidden.length) coveredFaces.set(geo, new Uint16Array(hidden));
  return geo;
}

// UV splits must not introduce a lighting edge when an expression refreshes
// the face. Leave the skin and mouth lining on distinct material boundaries.
// All local indices refer to the unmodified head bake, shared by every rig.
type HeadTopology = { faces: Uint16Array; copies: Uint32Array; neck: Uint32Array };
const headTopology = new WeakMap<DecodedHumanAsset, HeadTopology>();
function indexHeadNormals(asset: DecodedHumanAsset, triangles: Uint16Array, lining: Set<number>) {
  if (headTopology.has(asset)) return;
  const torso = torsoSourceLookup(asset.torsoSrc);
  const representatives = Uint16Array.from(asset.headSrc, (_, i) => i);
  const copies: number[] = [],
    neck: number[] = [];
  for (const [src, ids] of getHeadSrcLookup(asset.headSrc)) {
    const first = ids[0]!;
    for (const id of ids) {
      if (torso.has(src)) neck.push(3 * id, 3 * src);
      else if (id !== first && lining.has(id) === lining.has(first)) {
        representatives[id] = first;
        copies.push(3 * id, 3 * first);
      }
    }
  }
  headTopology.set(asset, {
    faces: Uint16Array.from(triangles, (i) => representatives[i]!),
    copies: new Uint32Array(copies),
    neck: new Uint32Array(neck),
  });
}

function copyHeadTriples(to: Float32Array, from: Float32Array, pairs: Uint32Array) {
  for (let i = 0; i < pairs.length; i += 2) {
    const dst = pairs[i]!,
      src = pairs[i + 1]!;
    to[dst] = from[src]!;
    to[dst + 1] = from[src + 1]!;
    to[dst + 2] = from[src + 2]!;
  }
}

/** Update the posed head using the same area weighting as the body. Shared
 * neck vertices use the full bind surface on both sides of the split. */
export function refreshHeadNormals(ev: EvaluatedUniversalHuman, geometry: THREE.BufferGeometry) {
  const plan = headTopology.get(ev.asset);
  if (!plan) {
    geometry.computeVertexNormals();
    return;
  }
  const normals = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const n = normals.array as Float32Array;
  computeSmoothNormals(geometry.getAttribute('position').array as Float32Array, plan.faces, n);
  copyHeadTriples(n, n, plan.copies);
  copyHeadTriples(n, ev.bodyNormals, plan.neck);
  normals.needsUpdate = true;
}

export function buildHeadGeometry(ev: EvaluatedUniversalHuman): THREE.BufferGeometry {
  const { asset } = ev;
  const geo = buildSubmeshGeometry(asset.headSrc, asset.headUv, asset.headTris, ev);
  const positions = geo.getAttribute('position');
  // The bake splits the UVs at the contact edge. Every lining triangle shares
  // its source vertices with the adjacent lip or lining across that seam.
  const skinTris: number[] = [];
  const oralTris: number[] = [];
  for (let i = 0; i < asset.headTris.length; i += 3) {
    const a = asset.headTris[i]!;
    const isLining = Math.abs(asset.headUv[a * 2 + 1]! - 0.518) < 0.001;
    (isLining ? oralTris : skinTris).push(a, asset.headTris[i + 1]!, asset.headTris[i + 2]!);
  }
  const orderedTris = new Uint16Array(skinTris.length + oralTris.length);
  orderedTris.set(skinTris);
  orderedTris.set(oralTris, skinTris.length);
  geo.setIndex(new THREE.BufferAttribute(orderedTris, 1));
  const oralSet = new Set(oralTris);
  let minOralZ = Infinity;
  let maxOralZ = -Infinity;
  for (const i of oralSet) {
    const z = positions.getZ(i);
    minOralZ = Math.min(minOralZ, z);
    maxOralZ = Math.max(maxOralZ, z);
  }
  const colors = new Uint8Array(asset.headSrc.length * 3).fill(255);
  const front = new THREE.Color('#b7676d');
  const middle = new THREE.Color('#7e3541');
  const back = new THREE.Color('#3d111c');
  const tissue = new THREE.Color();
  for (const i of oralSet) {
    const depth = THREE.MathUtils.clamp((maxOralZ - positions.getZ(i)) / Math.max(0.001, maxOralZ - minOralZ), 0, 1);
    if (depth < 0.55) tissue.copy(front).lerp(middle, depth / 0.55);
    else tissue.copy(middle).lerp(back, (depth - 0.55) / 0.45);
    colors[i * 3] = Math.round(tissue.r * 255);
    colors[i * 3 + 1] = Math.round(tissue.g * 255);
    colors[i * 3 + 2] = Math.round(tissue.b * 255);
  }
  geo.setAttribute('color', new THREE.Uint8BufferAttribute(colors, 3, true));

  // Mask out inverted-hull ink outlines on oral interior, anterior inner-face features, and spherical eye-socket zones
  const outlineMask = new Float32Array(asset.headSrc.length);
  const headXz = ev.headSize * (1 + (ev.scaleXZ - 1) * 0.35);
  const frontZ = ev.eyeCenterL.z - 0.032 * headXz;
  const lowY = ev.oralLandmarks.palateApex.y - 0.05 * ev.scaleY;
  const highY = ev.eyeCenterL.y + 0.028 * ev.scaleY;
  const maxInnerX = 0.056 * headXz;
  const eyeR = Math.max(ev.asset.eyeL.radius, ev.asset.eyeR.radius) * ev.eyeScale;
  const eyeInnerR = Math.max(0.021 * headXz, eyeR * 1.95);
  const eyeOuterR = eyeInnerR + 0.012 * headXz;
  for (let i = 0; i < asset.headSrc.length; i++) {
    if (oralSet.has(i)) {
      outlineMask[i] = 0;
      continue;
    }
    const lx = positions.getX(i);
    const ly = positions.getY(i);
    const lz = positions.getZ(i);
    const inFront = THREE.MathUtils.smoothstep(lz, frontZ - 0.008, frontZ + 0.006);
    const inX = 1 - THREE.MathUtils.smoothstep(Math.abs(lx), maxInnerX * 0.72, maxInnerX * 1.15);
    const inYLo = THREE.MathUtils.smoothstep(ly, lowY - 0.012, lowY + 0.004);
    const inYHi = 1 - THREE.MathUtils.smoothstep(ly, highY - 0.004, highY + 0.012);
    const dL = Math.hypot(lx - ev.eyeCenterL.x, (ly - ev.eyeCenterL.y) * 1.15, (lz - ev.eyeCenterL.z) * 0.95);
    const dR = Math.hypot(lx - ev.eyeCenterR.x, (ly - ev.eyeCenterR.y) * 1.15, (lz - ev.eyeCenterR.z) * 0.95);
    const eyeKeep = THREE.MathUtils.smoothstep(Math.min(dL, dR), eyeInnerR, eyeOuterR);
    outlineMask[i] = Math.min(1 - clamp(inFront * inX * inYLo * inYHi, 0, 1), eyeKeep);
  }
  geo.setAttribute('aOutlineMask', new THREE.BufferAttribute(outlineMask, 1));

  // Sphericalized anime face normals + anterior face mask so 2D anime lighting
  // reads like clean drawn illustration instead of realistic 3D bridge/socket triangles.
  // The same ellipsoid is the head's designed-shading volume (shade-proxy.ts): aShadeProxy starts as it, w = 1 (no
  // bias), and the rig's shade-proxy manager blends in the neck where the skin does.
  const faceFlatNormal = new Float32Array(asset.headSrc.length * 4);
  const faceFlatMask = new Float32Array(asset.headSrc.length);
  const sphCy = (ev.eyeCenterL.y + ev.oralLandmarks.palateApex.y) * 0.52;
  const sphCz = ev.eyeCenterL.z - 0.068 * headXz;
  const faceMaxX = 0.076 * headXz;
  const faceFrontZ = ev.eyeCenterL.z - 0.042 * headXz;
  const faceLowY = ev.oralLandmarks.palateApex.y - 0.065 * ev.scaleY;
  const faceHighY = ev.eyeCenterL.y + 0.052 * ev.scaleY;
  for (let i = 0; i < asset.headSrc.length; i++) {
    const px = positions.getX(i);
    const py = positions.getY(i);
    const pz = positions.getZ(i);
    const nx = px;
    const ny = (py - sphCy) * 0.84;
    const nz = (pz - sphCz) * 1.15;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    faceFlatNormal[i * 4] = nx / nLen;
    faceFlatNormal[i * 4 + 1] = ny / nLen;
    faceFlatNormal[i * 4 + 2] = nz / nLen;
    faceFlatNormal[i * 4 + 3] = 1;
    if (oralSet.has(i)) {
      faceFlatMask[i] = 0;
      continue;
    }
    const fZ = THREE.MathUtils.smoothstep(pz, faceFrontZ - 0.014, faceFrontZ + 0.012);
    const fX = 1 - THREE.MathUtils.smoothstep(Math.abs(px), faceMaxX * 0.68, faceMaxX * 1.05);
    const fYLo = THREE.MathUtils.smoothstep(py, faceLowY - 0.012, faceLowY + 0.012);
    const fYHi = 1 - THREE.MathUtils.smoothstep(py, faceHighY - 0.008, faceHighY + 0.016);
    faceFlatMask[i] = clamp(fZ * fX * fYLo * fYHi, 0, 1);
  }
  geo.setAttribute('aShadeProxy', new THREE.BufferAttribute(faceFlatNormal, 4));
  geo.setAttribute('aFaceFlatMask', new THREE.BufferAttribute(faceFlatMask, 1));
  // Chin: the most forward midline point below the mouth (the under-jaw shadow starts behind it).
  let chin: [number, number, number] | undefined;
  for (let i = 0; i < asset.headSrc.length; i++) {
    const px = positions.getX(i);
    const py = positions.getY(i);
    const pz = positions.getZ(i);
    if (Math.abs(px) > 0.015 * headXz || oralSet.has(i)) continue;
    if (py > ev.oralLandmarks.palateApex.y - 0.035 * ev.scaleY || py < ev.oralLandmarks.palateApex.y - 0.1 * ev.scaleY) continue;
    if (!chin || pz > chin[2]) chin = [px, py, pz];
  }
  geo.userData.shadeHead = { cy: sphCy, cz: sphCz, sy: 0.84, sz: 1.15, chin };

  indexHeadNormals(asset, orderedTris, oralSet);
  refreshHeadNormals(ev, geo);
  geo.addGroup(0, skinTris.length, 0);
  geo.addGroup(skinTris.length, oralTris.length, 1);
  return geo;
}

/** Sync live expression + blink deltas onto head_skin, eyelashes, teeth (lower arch jaw tracking), and tongue. */
export function applyLiveFaceExpressions(
  ev: EvaluatedUniversalHuman,
  headGeo: THREE.BufferGeometry,
  lashGeo: THREE.BufferGeometry,
  exprWeights: Record<string, number>,
  teethGeo?: THREE.BufferGeometry,
  tongueGeo?: THREE.BufferGeometry,
  headJoint?: THREE.Vector3,
  hyoidLift = 0,
  lipOpen = -1,
): void {
  const { asset, bodyPos, lashPos, teethPos, tonguePos, scaleXZ } = ev;
  const scaleY = ev.scaleY * ev.headSize;
  const invQ = 1 / asset.meta.posQuant;
  const headXz = ev.headSize * (1 + (scaleXZ - 1) * 0.35);

  const hPos = headGeo.getAttribute('position') as THREE.BufferAttribute;
  const hPosArr = hPos.array as Float32Array;

  const lPos = lashGeo.getAttribute('position') as THREE.BufferAttribute;
  const lPosArr = lPos.array as Float32Array;

  const tPos = teethGeo ? (teethGeo.getAttribute('position') as THREE.BufferAttribute) : null;
  const tPosArr = tPos ? (tPos.array as Float32Array) : null;
  const tgPos = tongueGeo ? (tongueGeo.getAttribute('position') as THREE.BufferAttribute) : null;
  const tgPosArr = tgPos ? (tgPos.array as Float32Array) : null;

  const hjx = headJoint?.x ?? 0;
  const hjy = headJoint?.y ?? 0;
  const hjz = headJoint?.z ?? 0;

  const src = asset.headSrc;
  for (let i = 0; i < src.length; i++) {
    const sv = src[i]!;
    hPosArr[i * 3] = bodyPos[sv * 3]!;
    hPosArr[i * 3 + 1] = bodyPos[sv * 3 + 1]!;
    hPosArr[i * 3 + 2] = bodyPos[sv * 3 + 2]!;
  }
  lPosArr.set(lashPos);
  if (tPosArr) {
    for (let i = 0; i < teethPos.length; i += 3) {
      tPosArr[i] = teethPos[i]! - hjx;
      tPosArr[i + 1] = teethPos[i + 1]! - hjy;
      tPosArr[i + 2] = teethPos[i + 2]! - hjz;
    }
  }
  if (tgPosArr) {
    for (let i = 0; i < tonguePos.length; i += 3) {
      tgPosArr[i] = tonguePos[i]! - hjx;
      tgPosArr[i + 1] = tonguePos[i + 1]! - hjy;
      tgPosArr[i + 2] = tonguePos[i + 2]! - hjz;
    }
  }

  let hasExpr = false;
  for (const w of Object.values(exprWeights)) {
    if (Math.abs(w) > 0.004) {
      hasExpr = true;
      break;
    }
  }
  if (!hasExpr && hyoidLift <= 0.005) {
    hPos.needsUpdate = true;
    refreshHeadNormals(ev, headGeo);
    lPos.needsUpdate = true;
    if (tPos) tPos.needsUpdate = true;
    if (tgPos) tgPos.needsUpdate = true;
    return;
  }

  const rim = asset.lipRings[0]!;
  const mid = rim[0]! * 3;
  const right = rim[12]! * 3;
  const left = rim[26]! * 3;
  const headLookup = getHeadSrcLookup(asset.headSrc);
  for (const [k, w] of Object.entries(exprWeights)) {
    if (Math.abs(w) < 0.004) continue;
    const t = asset.targets[k];
    if (!t) continue;
    const sx = w * invQ * headXz;
    const sy = w * invQ * scaleY;
    const sz = w * invQ * headXz;
    if (t.idx && t.d) {
      for (let i = 0; i < t.idx.length; i++) {
        const list = headLookup.get(t.idx[i]!);
        if (!list) continue;
        // Preserve jaw movement at the chin while freeing the nearby lips to
        // close. Use bind-space distances so the transition follows each head.
        let mobility = 1;
        if (lipOpen >= 0 && (k === 'expr_mouth_open' || k === 'expr_mouth_wide')) {
          const v = t.idx[i]! * 3;
          const dy = (bodyPos[v + 1]! - bodyPos[mid + 1]!) / scaleY;
          const dz = (bodyPos[v + 2]! - bodyPos[mid + 2]!) / headXz;
          const dx = (bodyPos[v]! - bodyPos[mid]!) / headXz;
          const distance = Math.sqrt(dx * dx * 0.25 + dy * dy + dz * dz * 0.6);
          mobility -= (1 - lipOpen) * (1 - THREE.MathUtils.smoothstep(distance, 0.012, 0.05));
        }
        let dx = t.d[i * 3]! * sx * mobility;
        const dy = t.d[i * 3 + 1]! * sy * mobility;
        // The wide jaw morph draws the cheek inward while the lining
        // descends almost vertically. Keep lateral support over the jaw.
        if (k === 'expr_mouth_open') {
          const v = t.idx[i]! * 3;
          const x = bodyPos[v]! - bodyPos[mid]!;
          if (x * dx < 0) {
            // Support starts at the corner, where the outer cheek and
            // inner sleeve move together when the lips are pursed.
            const corner = x > 0 ? right : left;
            const halfWidth = Math.abs(bodyPos[corner]! - bodyPos[mid]!);
            const cornerY = bodyPos[corner + 1]!;
            const lateral = Math.abs(x) / halfWidth;
            const down = (cornerY - bodyPos[v + 1]!) / scaleY;
            const cheek = THREE.MathUtils.smoothstep(lateral, 0.55, 1.08) * (1 - THREE.MathUtils.smoothstep(lateral, 1.65, 2.25));
            dx *= 1 - cheek * THREE.MathUtils.smoothstep(down, -0.006, 0.002);
          }
        }
        const dz = t.d[i * 3 + 2]! * sz * mobility;
        for (const li of list) {
          hPosArr[li * 3]! += dx;
          hPosArr[li * 3 + 1]! += dy;
          hPosArr[li * 3 + 2]! += dz;
        }
      }
    }
    if (t.lashIdx && t.lashD) {
      for (let i = 0; i < t.lashIdx.length; i++) {
        const li = t.lashIdx[i]!;
        lPosArr[li * 3]! += t.lashD[i * 3]! * sx;
        lPosArr[li * 3 + 1]! += t.lashD[i * 3 + 1]! * sy;
        lPosArr[li * 3 + 2]! += t.lashD[i * 3 + 2]! * sz;
      }
    }
    if (tPosArr && t.teethIdx && t.teethD) {
      for (let i = 0; i < t.teethIdx.length; i++) {
        const ti = t.teethIdx[i]!;
        tPosArr[ti * 3]! += t.teethD[i * 3]! * sx;
        tPosArr[ti * 3 + 1]! += t.teethD[i * 3 + 1]! * sy;
        tPosArr[ti * 3 + 2]! += t.teethD[i * 3 + 2]! * sz;
      }
    }
    if (tgPosArr && t.tongueIdx && t.tongueD) {
      for (let i = 0; i < t.tongueIdx.length; i++) {
        const ti = t.tongueIdx[i]!;
        tgPosArr[ti * 3]! += t.tongueD[i * 3]! * sx;
        tgPosArr[ti * 3 + 1]! += t.tongueD[i * 3 + 1]! * sy;
        tgPosArr[ti * 3 + 2]! += t.tongueD[i * 3 + 2]! * sz;
      }
    }
  }

  if (hyoidLift > 0.005) {
    const nl = ev.oralLandmarks.neckLumen;
    const hLift = clamp(hyoidLift, 0, 1);
    for (let i = 0; i < src.length; i++) {
      const py = hPosArr[i * 3 + 1]!;
      const px = hPosArr[i * 3]!;
      const pz = hPosArr[i * 3 + 2]!;
      if (py >= nl.yBot + 0.01 && py <= nl.yTop + 0.012 && Math.abs(px) < 0.032 * headXz && pz > nl.zCenter) {
        const wy = Math.sin(((py - nl.yBot) / Math.max(0.02, nl.yTop - nl.yBot + 0.012)) * Math.PI);
        const wx = 1 - THREE.MathUtils.smoothstep(Math.abs(px), 0.012 * headXz, 0.032 * headXz);
        const w = clamp(wy * wx, 0, 1) * hLift;
        hPosArr[i * 3 + 1] = py + w * 0.0018 * scaleY;
        hPosArr[i * 3 + 2] = pz + w * 0.0014 * headXz;
      }
    }
  }

  // The torso owns the shared boundary. Expression and swallow offsets
  // are local to the head and must end at the same source positions.
  const seam = headTopology.get(asset)?.neck;
  if (seam) copyHeadTriples(hPosArr, bodyPos, seam);
  refreshHeadNormals(ev, headGeo);
  hPos.needsUpdate = true;
  lPos.needsUpdate = true;
  if (tPos) {
    teethGeo!.computeVertexNormals();
    tPos.needsUpdate = true;
  }
  if (tgPos) {
    tongueGeo!.computeVertexNormals();
    tgPos.needsUpdate = true;
  }
}

const cachedHeadLookupMap = new WeakMap<Uint16Array, Map<number, number[]>>();
function getHeadSrcLookup(headSrc: Uint16Array): Map<number, number[]> {
  let map = cachedHeadLookupMap.get(headSrc);
  if (map) return map;
  map = new Map<number, number[]>();
  for (let i = 0; i < headSrc.length; i++) {
    const sv = headSrc[i]!;
    let list = map.get(sv);
    if (!list) {
      list = [];
      map.set(sv, list);
    }
    list.push(i);
  }
  cachedHeadLookupMap.set(headSrc, map);
  return map;
}

export interface GarmentSliceOptions {
  /** An elevated heel leaves the front cuff free of a shoe collar. */
  digitigrade?: boolean;
  splitFront?: boolean;
  /** Inner panel under a separate opening shell, with reduced sleeve compression. */
  lining?: boolean;
  bitMask: number;
  offsetM: number;
  drapeStrength?: number;
  retainSources?: boolean;
  /** At a fitted seam, let the other garment own shared faces and match its edge. */
  join?: { bitMask: number; offsetM: number };
  minY?: number;
  maxY?: number;
  freezeMinYEdge?: boolean;
  freezeMaxYEdge?: boolean;
}

const torsoIndices = new WeakMap<Uint16Array, Map<number, number>>();
export function torsoSourceLookup(source: Uint16Array) {
  let index = torsoIndices.get(source);
  if (!index) {
    index = new Map();
    for (let i = 0; i < source.length; i++) if (!index.has(source[i]!)) index.set(source[i]!, i);
    torsoIndices.set(source, index);
  }
  return index;
}

/** Extract a smooth fitted clothing shell directly from masked torso quads. */
const garmentSources = new WeakMap<THREE.BufferGeometry, Uint16Array>();
export function garmentSourceIndices(geo: THREE.BufferGeometry) {
  return garmentSources.get(geo);
}

/** Visit the welded rest surface and each of its fitted layers. Source
 * slots identify the skeleton binding even when a front cut duplicates
 * a point. Loose accessories do not contribute a clearance envelope. */
export function visitFittedSurface(
  ev: EvaluatedUniversalHuman,
  panels: readonly THREE.BufferGeometry[],
  read: (id: number, x: number, y: number, z: number) => void,
) {
  const positions = ev.bodyPos;
  for (let v = 0; v < positions.length; v += 3) read(v / 3, positions[v]!, positions[v + 1]!, positions[v + 2]!);
  for (const geo of panels) {
    const source = garmentSourceIndices(geo);
    if (!source) continue;
    const p = geo.getAttribute('position');
    for (let v = 0; v < source.length; v++) read(source[v]!, p.getX(v), p.getY(v), p.getZ(v));
  }
}

export function buildFittedGarmentGeometry(
  ev: EvaluatedUniversalHuman,
  opts: GarmentSliceOptions,
  adjustment?: {
    ease: number;
    drapeStrength: number;
    register(fit: (ease: number, drapeStrength: number, shape?: EvaluatedUniversalHuman) => void): void;
  },
): THREE.BufferGeometry {
  const { asset, bodyPos } = ev;
  const { torsoSrc, torsoTris, garmentMask, bodySkinIdx, bodySkinW, sternumDrape } = asset;

  const drapeStrength = opts.drapeStrength ?? 0;
  // Compact source ids. Zero is unseen. Use a second range only for the
  // panel on the other side of a front split.
  const sourceCount = bodyPos.length / 3;
  const localMap = new Uint32Array(opts.splitFront ? sourceCount * 2 : sourceCount);
  const outSrc: number[] = [];
  const outTris: number[] = [];
  const seam: number[] = [];
  const join = opts.join;
  const adjoining = join ? new Uint8Array(bodyPos.length / 3) : null;
  // Adjacent sections share these source vertices. Identify the actual
  // join rather than guessing from its height after the fabric moves.
  const cut = opts.freezeMinYEdge || opts.freezeMaxYEdge ? new Uint8Array(bodyPos.length / 3) : null;
  const shoulder = asset.shoulderCuts ?? [];
  for (let ti = 0; ti < garmentMask.length + shoulder.length / 4; ti++) {
    const h = 4 * (ti - garmentMask.length);
    const mask = h < 0 ? garmentMask[ti]! : shoulder[h]!;
    const shared = join && (mask & join.bitMask) !== 0;
    if (!shared && !(mask & opts.bitMask)) continue;
    const sa = h >= 0 ? shoulder[h + 1]! : torsoSrc[torsoTris[ti * 3]!]!;
    const sb = h >= 0 ? shoulder[h + 2]! : torsoSrc[torsoTris[ti * 3 + 1]!]!;
    const sc = h >= 0 ? shoulder[h + 3]! : torsoSrc[torsoTris[ti * 3 + 2]!]!;
    if (shared && adjoining) {
      adjoining[sa] = adjoining[sb] = adjoining[sc] = 1;
      continue;
    }
    if (opts.minY !== undefined || opts.maxY !== undefined) {
      const cy = (bodyPos[sa * 3 + 1]! + bodyPos[sb * 3 + 1]! + bodyPos[sc * 3 + 1]!) / 3;
      const below = opts.minY !== undefined && cy < opts.minY;
      const above = opts.maxY !== undefined && cy > opts.maxY;
      if (below || above) {
        if (cut && ((below && opts.freezeMinYEdge) || (above && opts.freezeMaxYEdge))) cut[sa] = cut[sb] = cut[sc] = 1;
        continue;
      }
    }

    const panel = bodyPos[3 * sa]! + bodyPos[3 * sb]! + bodyPos[3 * sc]! < 0 ? -1 : 1;
    for (let corner = 0; corner < 3; corner++) {
      const sv = corner === 0 ? sa : corner === 1 ? sb : sc;
      const zipper = opts.splitFront && Math.abs(bodyPos[sv * 3]!) < 0.0005 && bodyPos[sv * 3 + 2]! > 0.012;
      const slot = zipper && panel < 0 ? sourceCount + sv : sv;
      let li = localMap[slot]! - 1;
      if (li < 0) {
        li = outSrc.length;
        localMap[slot] = li + 1;
        if (zipper) seam.push(panel * (li + 1));
        outSrc.push(sv);
      }
      outTris.push(li);
    }
  }

  const count = outSrc.length;
  const pos = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const sIdx = new Uint8Array(count * 4);
  const sW = new Float32Array(count * 4);

  let minGy = Infinity;
  let maxGy = -Infinity;
  for (let i = 0; i < count; i++) {
    const sv = outSrc[i]!;
    const py = bodyPos[sv * 3 + 1]!;
    if (py < minGy) minGy = py;
    if (py > maxGy) maxGy = py;
    const s4 = sv * 4;
    const d4 = i * 4;
    sIdx[d4] = bodySkinIdx[s4]!;
    sIdx[d4 + 1] = bodySkinIdx[s4 + 1]!;
    sIdx[d4 + 2] = bodySkinIdx[s4 + 2]!;
    sIdx[d4 + 3] = bodySkinIdx[s4 + 3]!;
    sW[d4] = bodySkinW[s4]! / 255;
    sW[d4 + 1] = bodySkinW[s4 + 1]! / 255;
    sW[d4 + 2] = bodySkinW[s4 + 2]! / 255;
    sW[d4 + 3] = bodySkinW[s4 + 3]! / 255;
  }
  const ySpan = Math.max(0.05, maxGy - minGy);

  const pinned = (i: number) => !!cut?.[outSrc[i]!];
  const boundaryAdj = garmentBoundary(outTris, count, pinned);
  const upper = opts.bitMask & (GARMENT_BITS.TANK | GARMENT_BITS.TEE | GARMENT_BITS.LONGSLEEVE);
  if (upper) alignSleeveQuads(outSrc, outTris, opts.splitFront);
  const layered = opts.lining || opts.splitFront;
  const drapeShell = upper && opts.splitFront ? createShellDrape(asset, outSrc, outTris) : undefined;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  fitLegBends(ev, outSrc, sIdx, sW, true);
  geo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(sIdx, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sW, 4));
  if (
    opts.retainSources ||
    opts.bitMask &
      (GARMENT_BITS.TROUSERS |
        GARMENT_BITS.SHORTS |
        GARMENT_BITS.UNDERWEAR_TOP |
        GARMENT_BITS.UNDERWEAR_BOTTOM |
        GARMENT_BITS.TANK |
        GARMENT_BITS.TEE |
        GARMENT_BITS.LONGSLEEVE)
  )
    garmentSources.set(geo, Uint16Array.from(outSrc));
  geo.setIndex(outTris);
  if (opts.splitFront) geo.userData.frontSeam = seam;
  // Only the offset and bridge blend vary while adjusting fit. Reuse the
  // cut, boundary graph, source map, UV layout and original skin binding.
  const tmp = new Float32Array(pos.length);

  const passes = 5;
  const fit = (ease: number, drapeStrength: number, shape: EvaluatedUniversalHuman = ev) => {
    const { bodyPos, bodyNormals, joints } = shape;
    let { base, normal: dir } = garmentSupport(shape);
    // One layer of cloth hangs by itself. A jacket and its lining are fitted to each other.
    if (upper && !layered) {
      base = base.slice();
      dir = dir.slice();
      hangOverChest(shape.asset, base, dir);
    }
    const lowerPanel = opts.bitMask & (GARMENT_BITS.SHORTS | GARMENT_BITS.TROUSERS);
    const thighY = joints[13 * 3 + 1]! - 0.135;
    // Keep room for an ordinary shoe collar at either fit extreme. Fade
    // to the full requested trouser ease over the lower shin.
    const hem = opts.bitMask & GARMENT_BITS.TROUSERS;
    const names = shape.asset.meta.boneNames;
    // Extra lining clearance is only needed when a long forearm folds across a short torso.
    const armJoint = (name: string) => new THREE.Vector3().fromArray(joints, names.indexOf(name) * 3);
    const elbow = armJoint('lForearm');
    const reachRatio = elbow.distanceTo(armJoint('lHand')) / Math.max(0.001, elbow.distanceTo(armJoint('lUpperArm')));
    const longReach = THREE.MathUtils.smoothstep(reachRatio, 1.06, 1.22);
    const ankleL = hem ? joints[names.indexOf('lFoot') * 3 + 1]! : 0;
    const ankleR = hem ? joints[names.indexOf('rFoot') * 3 + 1]! : 0;
    const kneeL = hem ? joints[names.indexOf('lShin') * 3 + 1]! : 0;
    const kneeR = hem ? joints[names.indexOf('rShin') * 3 + 1]! : 0;
    // Re-evaluate the sternum bridge on the current shape while dragging.
    let sternumBridgeZ = joints[2 * 3 + 2]! + 0.135;
    const headBone = names.indexOf('head');
    if (drapeStrength > 0) {
      let maxChestZ = -Infinity;
      for (let i = 0; i < sternumDrape.length; i++) {
        if (
          sternumDrape[i]! === 0 &&
          // The cheeks of a large head hang in front of the ribs; they are not part of the chest.
          bodySkinIdx[i * 4]! !== headBone &&
          Math.abs(bodyPos[i * 3]!) > 0.06 &&
          Math.abs(bodyPos[i * 3]!) < 0.12 &&
          bodyPos[i * 3 + 1]! > joints[2 * 3 + 1]! - 0.12
        ) {
          if (bodyPos[i * 3 + 2]! > maxChestZ) maxChestZ = bodyPos[i * 3 + 2]!;
        }
      }
      if (Number.isFinite(maxChestZ)) sternumBridgeZ = maxChestZ * 0.94;
    }

    for (let i = 0; i < count; i++) {
      const sv = outSrc[i]!;
      let px = base[sv * 3]!;
      let py = base[sv * 3 + 1]!;
      let pz = base[sv * 3 + 2]!;
      const nx = dir[sv * 3]!;
      const ny = dir[sv * 3 + 1]!;
      const nz = dir[sv * 3 + 2]!;

      // Push cleanly outward along welded smooth normal
      let offset = ease * (join && adjoining?.[sv] ? join.offsetM : opts.offsetM);
      if (hem && py < (px > 0 ? kneeL : kneeR)) {
        const ankle = px > 0 ? ankleL : ankleR;
        const knee = px > 0 ? kneeL : kneeR;
        const shin = knee - ankle;
        const ankleBand = 1 - THREE.MathUtils.smoothstep(py - ankle, 0.13 * shin, 0.43 * shin);
        offset = THREE.MathUtils.lerp(offset, opts.offsetM * (1 + 0.2 * (ease - 1)), ankleBand);
      }
      if (drapeStrength > 0 && (!join || !adjoining?.[sv])) {
        const bone = bodySkinIdx[4 * sv]!;
        // Bridge a downward-facing crease across the ribs. A normal offset
        // alone is too short as the chest and spine rotate relative to one
        // another. Scale by the material drape and the layer allowance.
        if ((bone === 1 || bone === 2) && nz > 0.25 && ny < -0.024 && py > joints[1]!) {
          const front = THREE.MathUtils.smoothstep(nz, 0.25, 0.72);
          const crease = THREE.MathUtils.smoothstep(-ny, 0.024, 0.36);
          offset += opts.offsetM * drapeStrength * front * crease;
        }
        // Share the space at the axilla between sleeve and side seam.
        // Only compress the sleeve side, with full ease on the rib cage
        // and along an unsleeved armhole.
        if (opts.bitMask & (GARMENT_BITS.TEE | GARMENT_BITS.LONGSLEEVE)) {
          let sleeve = 0;
          for (let j = 0; j < 4; j++) {
            const joint = bodySkinIdx[4 * sv + j]!;
            if (joint === 6 || joint === 10) sleeve += bodySkinW[4 * sv + j]! / 255;
          }
          if (sleeve > 0.4 && sleeve < 1) {
            const shoulderY = joints[(px > 0 ? 6 : 10) * 3 + 1]!;
            const trunk = shoulderY - joints[1]!;
            const fold = THREE.MathUtils.smoothstep(shoulderY - py, 0.055 * trunk, 0.15 * trunk);
            const overlap = 4 * sleeve * (1 - sleeve);
            offset *= 1 - (opts.lining ? 0.09 : 0.35) * fold * overlap * THREE.MathUtils.smoothstep(sleeve, 0.4, 0.64);
          }
        }
      }
      // Across the front of the shoulder a smoothed support point can
      // drift into the neighbouring triangle as the arm rotates. Keep
      // the actual skin point there. Under the free collar leave room
      // for edge smoothing and the different pull of adjacent joints.
      if (upper) {
        const k = asset.meta.posQuant;
        const y = asset.bodyPos[sv * 3 + 1]! / k;
        if (layered && y > 1.049 && y < 1.305) {
          // Ease measured on the reference pattern. Use the fitted normal
          // at the lower crease, then let the heavier layer fall over it.
          const z = asset.bodyPos[sv * 3 + 2]! / k,
            x = Math.abs(asset.bodyPos[sv * 3]! / k);
          const smooth = THREE.MathUtils.smoothstep;
          const down = smooth(-ny, 0.06, 0.38) * smooth(nz, 0.095, 0.45);
          const ring = smooth(z, 0.052, 0.116) * smooth(y, 1.08, 1.15) * (1 - smooth(y, 1.185, 1.246));
          const region = smooth(y, 1.09, 1.158) * (1 - smooth(y, 1.25, 1.305));
          const front = region * smooth(z, 0.056, 0.113) * (1 - smooth(x, 0.105, 0.156));
          const side = region * smooth(z, 0.03, 0.093) * smooth(x, 0.07, 0.124) * (1 - smooth(x, 0.138, 0.174));
          const fold = (1 - smooth(y, 1.177, 1.2)) * front;
          // A curved lining needs a little more ease at the underside.
          // Let the outer layer bridge it instead of tracing that fold.
          const space = opts.lining ? 0.003 - 0.001 * smooth(x, 0.078, 0.108) : 0.002;
          offset += space * down * ring + 0.0016 * side;
          py -= 0.002 * fold;
          pz += 0.002 * fold;
          // Leave room where the short inner sleeve turns onto the arm.
          const pit = region * smooth(x, 0.114, 0.147) * (1 - smooth(x, 0.18, 0.24)) * (1 - smooth(Math.abs(z), 0.037, 0.09));
          offset += pit * (opts.lining ? 0.001 * smooth(y, 1.237, 1.252) : 0.0007);
          if (!opts.lining) {
            // Maintain clearance around the high-curvature elbow ring
            // on the outer sleeve without inflating the inner fold.
            const elbow = smooth(x, 0.245, 0.291) * (1 - smooth(x, 0.347, 0.405)) * smooth(y, 1.05, 1.097) * (1 - smooth(y, 1.134, 1.196));
            offset += 0.0002 * elbow;
          }
          if (opts.lining) {
            const slope =
              smooth(y, 1.096, 1.147) *
              (1 - smooth(y, 1.186, 1.236)) *
              smooth(z, 0.052, 0.118) *
              smooth(x, 0.069, 0.097) *
              (1 - smooth(x, 0.114, 0.147));
            py -= 0.002 * slope;
            // Keep a small amount of the pattern's original spacing at
            // the upper turn of the lining. Closely spaced rows can
            // otherwise reverse when the surface springs forward.
            const dx = x - 0.104,
              dy = y - 1.214,
              dz = z - 0.147;
            const keep = 0.14 * shape.scaleXZ * (1 - smooth(dx * dx + dy * dy + dz * dz, 0.006 ** 2, 0.019 ** 2));
            px += Math.sign(px) * dx * keep;
            py += dy * keep;
            pz += dz * keep;
            // Follow the underside of the arm more closely than the
            // outer shell. Keep clearance on the higher sleeve rim.
            offset += pit * 0.0006 * smooth(y, 1.244, 1.267);
            // The short lining turns early at its free edge. Preserve
            // the local contour where a long sleeve would bridge it.
            // Keep a share of the eased shape at the cut edge so the
            // lining does not turn through the arm at full flexion.
            const rim =
              smooth(x, 0.216, 0.258) *
              (1 - smooth(x, 0.28, 0.326)) *
              smooth(y, 1.137, 1.184) *
              (1 - smooth(y, 1.22, 1.251)) *
              smooth(z, 0.025, 0.057) *
              0.87;
            const turn =
              rim + pit * (1 - smooth(x, 0.156, 0.174)) * (1 - smooth(z, 0.02, 0.05)) * smooth(y, 1.187, 1.218) * (1 - smooth(y, 1.241, 1.26));
            px += (bodyPos[sv * 3]! - base[sv * 3]!) * turn;
            py += (bodyPos[sv * 3 + 1]! - base[sv * 3 + 1]!) * turn;
            pz += (bodyPos[sv * 3 + 2]! - base[sv * 3 + 2]!) * turn;
          } else {
            const drop = smooth(y, 1.049, 1.131) * (1 - smooth(y, 1.15, 1.186)) * smooth(z, 0.04, 0.098) * (1 - smooth(x, 0.124, 0.17));
            const relief = front * smooth(y, 1.102, 1.155) * (1 - smooth(y, 1.182, 1.227)) * smooth(x, 0.043, 0.072);
            py -= 0.013 * drop + 0.003 * relief;
            // Give the side panel room beside the lining. At the front
            // of the armhole taper that ease to avoid a ridge on flexion.
            const cap =
              smooth(y, 1.237, 1.28) *
              (1 - smooth(y, 1.298, 1.335)) *
              smooth(z, 0.023, 0.085) *
              smooth(x, 0.122, 0.151) *
              (1 - smooth(x, 0.166, 0.202));
            // Leave room for the lining when a short torso brings the elbow up against the front armhole.
            const shoulderEase = (1 - smooth(shape.scaleY, 0.84, 0.98)) * smooth(y, 1.212, 1.238) * (1 - smooth(y, 1.268, 1.296));
            const armhole = smooth(x, 0.127, 0.152) * (1 - smooth(x, 0.17, 0.204)) * smooth(z, 0.01, 0.045);
            offset += 0.002 * front - 0.003 * cap + 0.003 * longReach * shoulderEase * armhole;
            px += Math.sign(px) * 0.004 * side;
            pz += 0.0018 * side;
          }
        }
        if (y > 1.316) {
          const x = Math.abs(asset.bodyPos[sv * 3]! / k),
            z = asset.bodyPos[sv * 3 + 2]! / k;
          const smooth = THREE.MathUtils.smoothstep;
          const collar = smooth(y, 1.324, 1.378) * smooth(z, 0.008, 0.054) * (1 - smooth(x, 0.09, 0.133));
          const cap = smooth(y, 1.316, 1.39) * smooth(z, -0.015, 0.05) * smooth(x, 0.084, 0.133);
          px += (bodyPos[3 * sv]! - base[3 * sv]!) * cap;
          py += (bodyPos[3 * sv + 1]! - base[3 * sv + 1]!) * cap;
          pz += (bodyPos[3 * sv + 2]! - base[3 * sv + 2]!) * cap;
          offset += cap * 0.00275 + collar * 0.006;
        }
      }
      // Let the cloth bridge a little of the upper thigh in a deep
      // fold. Use the same transverse allowance at both sides of a cut.
      if (lowerPanel) {
        const t = (py - thighY) / 0.16;
        const easeM = 0.00125 * Math.max(0, 1 - t * t) ** 2;
        px += nx * easeM;
        pz += nz * easeM;
      }
      px += nx * offset;
      // Closely facing panels can meet before they reach the requested
      // ease. On the midline keep the two halves in their original order.
      const sourceX = bodyPos[sv * 3]!;
      if (sourceX !== 0) {
        const side = Math.sign(sourceX);
        // Retain a little width beside the stitched centre line. The
        // adjacent rows still need room to turn through a bend.
        const a = Math.abs(sourceX);
        const keep = lowerPanel ? Math.min(a, 0.0009 * shape.scaleXZ) : 0;
        px = side * Math.max(px * side, 0.4 * a, keep);
      }
      const pyOff = py + ny * offset;
      pz += nz * offset;

      if (drapeStrength > 0 && sternumDrape[sv]! > 0 && pz < sternumBridgeZ) {
        const dw = (sternumDrape[sv]! / 255) * drapeStrength;
        pz = pz + (sternumBridgeZ - pz) * dw;
      }

      pos[i * 3] = px;
      pos[i * 3 + 1] = pyOff;
      pos[i * 3 + 2] = pz;

      uv[i * 2] = 0.5 + px * 1.4;
      uv[i * 2 + 1] = (py - minGy) / ySpan;
    }
    drapeShell?.(pos, tmp, dir);
    for (let pass = 0; pass < passes; pass++) {
      tmp.set(pos);
      for (const [vi, nbrs] of boundaryAdj.entries()) {
        if (nbrs.length !== 2) continue;
        const p3 = vi * 3;
        if (pinned(vi)) continue;
        const n0 = nbrs[0]! * 3;
        const n1 = nbrs[1]! * 3;
        const avgX = 0.5 * (tmp[n0]! + tmp[n1]!);
        const avgY = 0.5 * (tmp[n0 + 1]! + tmp[n1 + 1]!);
        const avgZ = 0.5 * (tmp[n0 + 2]! + tmp[n1 + 2]!);
        const sv = outSrc[vi]!;
        const nx = bodyNormals[sv * 3]!,
          ny = bodyNormals[sv * 3 + 1]!,
          nz = bodyNormals[sv * 3 + 2]!;
        // Near the top of the foot, smoothing along the shin can
        // pull one cuff row up to its neighbour. Keep the lateral
        // smoothing and preserve the instep's height and depth.
        let front = 0;
        if (hem && !opts.digitigrade) {
          const left = bodyPos[3 * sv]! > 0;
          const ankle = left ? ankleL : ankleR;
          const shin = (left ? kneeL : kneeR) - ankle;
          if (shin > 0)
            front =
              (1 - THREE.MathUtils.smoothstep((bodyPos[3 * sv + 1]! - ankle) / shin, 0.094, 0.21)) *
              THREE.MathUtils.smoothstep(bodyPos[3 * sv + 2]! / shape.scaleXZ, 0.018, 0.052);
        }
        // The rear of the armhole follows the shoulder blade. Leave
        // more of its original arc than on a long, free hem.
        let boundaryRate = 0.55;
        if (upper) {
          const trunk = joints[6 * 3 + 1]! - joints[1]!;
          if (trunk > 0) {
            const high = THREE.MathUtils.smoothstep((bodyPos[sv * 3 + 1]! - joints[1]!) / trunk, 0.34, 0.6);
            const side = THREE.MathUtils.smoothstep(Math.abs(bodyPos[sv * 3]!) / shape.scaleXZ, 0.085, 0.13);
            const rear = 1 - THREE.MathUtils.smoothstep(bodyPos[sv * 3 + 2]! / shape.scaleXZ, -0.01, 0.018);
            boundaryRate -= 0.31 * high * side * rear;
          }
        }
        const dx = (avgX - pos[p3]!) * boundaryRate,
          dy = (avgY - pos[p3 + 1]!) * boundaryRate * (1 - 0.88 * front),
          dz = (avgZ - pos[p3 + 2]!) * boundaryRate * (1 - 0.92 * front);
        // Project most of an inward step onto the local tangent and
        // leave a small rolled edge over the skin.
        const lift = 0.0009 / passes - Math.min(0, dx * nx + dy * ny + dz * nz) * 0.85;
        pos[p3]! += dx + lift * nx;
        pos[p3 + 1]! += dy + lift * ny;
        pos[p3 + 2]! += dz + lift * nz;
      }
    }

    // Free-edge relaxation includes different neighbours at the ends
    // of the zip. Give a closed pair one position before opening it.
    // Match on the shared source, even when the two sides are asymmetric.
    for (const index of seam) {
      const i = Math.abs(index) - 1;
      pos[3 * i] = 0;
      if (index < 0) continue;
      const j = localMap[sourceCount + outSrc[i]!]! - 1;
      if (j < 0) continue;
      pos[3 * i + 1] = pos[3 * j + 1] = (pos[3 * i + 1]! + pos[3 * j + 1]!) * 0.5;
      pos[3 * i + 2] = pos[3 * j + 2] = (pos[3 * i + 2]! + pos[3 * j + 2]!) * 0.5;
    }
    geo.getAttribute('position').needsUpdate = true;
    geo.getAttribute('uv').needsUpdate = true;
    geo.computeVertexNormals();
    geo.boundingSphere = null;
    geo.boundingBox = null;
  };
  const ease = adjustment?.ease ?? 1;
  const drape = adjustment?.drapeStrength ?? drapeStrength;
  if (upper) {
    // Keep a refit and a fresh build in agreement even if the character
    // was saved with a non-default ease or drape.
    fit(1, drapeStrength);
    bindGarmentOpenings(ev, outTris, boundaryAdj, pos, sIdx, sW);
  }
  if (!upper || ease !== 1 || drape !== drapeStrength) fit(ease, drape);
  adjustment?.register(fit);
  return geo;
}
