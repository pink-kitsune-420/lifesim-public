import * as THREE from 'three';
import { resolvePhysique, type RigPalette } from '@lifesim/bundled';
import type { ArtStyleRender } from '@lifesim/images';
import type { UniversalSkinLandmarks } from './face-texture-painter';
import type { RigStyleProfile } from './style-profile';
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
  return cachedAsset;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export interface EvaluatedUniversalHuman {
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
  scaleXZ: number;
  scaleY: number;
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

export function resolveMorphWeights(pal: RigPalette, render: ArtStyleRender, _profile: RigStyleProfile): Record<string, number> {
  const phys = pal.physique ?? resolvePhysique({ spec: {}, age: pal.age ?? 26 });
  const build = pal.buildScale ?? 1.0;

  let genderFem = 0;
  if (pal.chestStyle === 'developed') genderFem += 0.82;
  else if (pal.chestStyle === 'flat') genderFem -= 0.82;
  if (pal.pronouns) {
    const p = pal.pronouns.toLowerCase();
    if (p.includes('she')) genderFem = Math.max(genderFem, 0.72);
    else if (p.includes('he/') || p === 'he') genderFem = Math.min(genderFem, -0.72);
  }
  genderFem = clamp(genderFem, -1, 1);

  const fat = clamp(((pal.bodyFatPct ?? 24) - 24) / 30 + (build - 1.0) * 1.15, -0.85, 1.05);
  const muscle = clamp(((pal.muscleTonePct ?? 42) - 42) / 38 + phys.definitionVisibility * 0.25, -0.85, 1.05);
  const breast = clamp(
    ((pal.chestScale ?? 1.0) - 1.0) * 2.1 + (pal.chestStyle === 'developed' ? 0.28 : pal.chestStyle === 'flat' ? -0.65 : 0),
    -0.9,
    1.15,
  );

  const faceShape = pal.faceShape ?? 'oval';
  const eyeShape = pal.eyeShape ?? 'almond';
  const noseStyle = pal.noseStyle ?? 'delicate';
  const lipFullness = pal.lipFullness ?? 'medium';

  const weights: Record<string, number> = {
    gender_female: genderFem,
    body_weight: fat,
    body_muscle: muscle,
    age_old: clamp(((pal.age ?? 26) - 34) / 42, 0, 1),
    breast_cup: breast,
    shoulders_broad: clamp(((pal.shoulderScale ?? 1.0) - 1.0) * 2.0, -1, 1),
    hip_wide: clamp(((pal.hipScale ?? 1.0) - 1.0) * 2.0, -1, 1),
    waist_slim: clamp((1.0 - (pal.waistScale ?? 1.0)) * 2.0, -1, 1),
    face_oval: faceShape === 'oval' ? 0.7 : 0,
    face_round: faceShape === 'round' ? 0.85 : 0,
    face_square: faceShape === 'square' ? 0.85 : 0,
    face_heart: faceShape === 'heart' ? 0.85 : 0,
    face_diamond: faceShape === 'diamond' ? 0.85 : 0,
    face_long: faceShape === 'long' ? 0.8 : 0,
    jaw_width: clamp(((pal.jawWidthScale ?? 1.0) - 1.0) * 2.4, -1.1, 1.1),
    chin_height: clamp(((pal.chinLengthScale ?? 1.0) - 1.0) * 2.4, -1.1, 1.1),
    eyes_size: clamp(((pal.eyeSizePct ?? 100) - 100) / 20 + (render.eyeScale - 1.0) * 1.1, -0.9, 1.25),
    eyes_tilt: eyeShape === 'cat' ? 0.8 : eyeShape === 'almond' ? 0.42 : eyeShape === 'downturned' ? -0.75 : eyeShape === 'round' ? 0.08 : 0,
    eyes_epicanthus: eyeShape === 'monolid' ? 0.9 : eyeShape === 'almond' ? 0.2 : 0,
    nose_width: noseStyle === 'broad' ? 0.72 : noseStyle === 'button' ? -0.35 : -0.15,
    nose_bridge: noseStyle === 'aquiline' ? 0.72 : noseStyle === 'delicate' ? -0.25 : 0,
    nose_upturned: noseStyle === 'button' ? 0.65 : noseStyle === 'aquiline' ? -0.3 : 0,
    lips_fullness: lipFullness === 'full' ? 0.78 : lipFullness === 'thin' ? -0.72 : lipFullness === 'heart' ? 0.35 : 0.1,
    brows_height: pal.browShape === 'high-arch' ? 0.45 : pal.browShape === 'straight' ? -0.2 : 0,
    brows_angle: pal.browShape === 'angled' || pal.browShape === 'high-arch' ? 0.55 : 0,
  };

  return weights;
}

export function computeSmoothNormals(pos: Float32Array, tris: Uint16Array, out: Float32Array): void {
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
  for (let i = 0; i < out.length; i += 3) {
    const l = Math.hypot(out[i]!, out[i + 1]!, out[i + 2]!) || 1;
    out[i] = out[i]! / l;
    out[i + 1] = out[i + 1]! / l;
    out[i + 2] = out[i + 2]! / l;
  }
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

  const joints = new THREE.Vector3() ? new Float32Array(asset.joints) : new Float32Array(asset.joints);
  const eyeCenterL = new THREE.Vector3(...asset.eyeCenterL);
  const eyeCenterR = new THREE.Vector3(...asset.eyeCenterR);
  let eyeScale = 1.0;

  const weights = resolveMorphWeights(pal, render, profile);
  for (const [tname, w] of Object.entries(weights)) {
    if (Math.abs(w) < 0.005) continue;
    const t = asset.targets[tname];
    if (!t) continue;
    const s = w * invQ;
    if (t.idx && t.d) {
      for (let i = 0; i < t.idx.length; i++) {
        const dst = t.idx[i]! * 3;
        const src = i * 3;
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

  // Track base-to-morphed head joint translation so oralLandmarks stay locked to the head across chestStyle/age morphs
  const headJointIdx = asset.meta.boneNames.indexOf('head');
  const headMorphDx = headJointIdx >= 0 ? joints[headJointIdx * 3]! - asset.joints[headJointIdx * 3]! : 0;
  const headMorphDy = headJointIdx >= 0 ? joints[headJointIdx * 3 + 1]! - asset.joints[headJointIdx * 3 + 1]! : 0;
  const headMorphDz = headJointIdx >= 0 ? joints[headJointIdx * 3 + 2]! - asset.joints[headJointIdx * 3 + 2]! : 0;

  // Non-uniform height scaling (preserves X/Z build width while scaling stature smoothly)
  const scaleY = clamp(pal.heightScale ?? 1.0, 0.75, 1.32);
  const buildDelta = (pal.buildScale ?? 1.0) - 1.0;
  const scaleXZ = clamp(1.0 + buildDelta * 0.92, 0.78, 1.38);
  const neckY = asset.meta.neckSplitY;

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

  const xformOralPt = (pt: [number, number, number]) =>
    new THREE.Vector3((pt[0] + headMorphDx) * eyeHeadXz, (pt[1] + headMorphDy) * scaleY + yShift, (pt[2] + headMorphDz) * eyeHeadXz);
  const ol = asset.oralLandmarks;
  const oralLandmarks = {
    oralRearCenter: xformOralPt(ol.oralRear.center),
    oralRearRx: ol.oralRear.rx * eyeHeadXz,
    oralRearRy: ol.oralRear.ry * scaleY,
    tmjPivot: xformOralPt(ol.tmjPivot),
    palateApex: xformOralPt(ol.palateApex),
    neckLumen: {
      yTop: (ol.neckLumen.yTop + headMorphDy) * scaleY + yShift,
      yBot: (ol.neckLumen.yBot + headMorphDy) * scaleY + yShift,
      zCenter: (ol.neckLumen.zCenter + headMorphDz) * eyeHeadXz,
      maxSafeRx: ol.neckLumen.maxSafeRx * eyeHeadXz,
      maxSafeRz: ol.neckLumen.maxSafeRz * eyeHeadXz,
    },
    earLobeL: xformOralPt(ol.earLobeL),
    earLobeR: xformOralPt(ol.earLobeR),
  };

  const bodyNormals = new Float32Array(bodyPos.length);
  computeSmoothNormals(bodyPos, asset.allTris, bodyNormals);

  return {
    asset,
    bodyPos,
    bodyNormals,
    lashPos,
    skirtPos,
    teethPos,
    tonguePos,
    joints,
    eyeCenterL,
    eyeCenterR,
    oralLandmarks,
    eyeScale: clamp(eyeScale * scaleY * 0.3 + eyeScale * 0.7, 0.78, 1.35),
    scaleXZ,
    scaleY,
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
  for (let i = 0; i < t.idx.length; i++) {
    const dst = t.idx[i]! * 3;
    out[dst] = t.d[i * 3]! * invQ * ev.scaleXZ;
    out[dst + 1] = t.d[i * 3 + 1]! * invQ * ev.scaleY;
    out[dst + 2] = t.d[i * 3 + 2]! * invQ * ev.scaleXZ;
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
  geo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(sIdx, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sW, 4));
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(tris), 1));
  return geo;
}

/** Build torso skin geometry, culling occluded triangles strictly covered by active garments (preserving a 2-ring border around hems). */
export function buildTorsoSkinGeometry(ev: EvaluatedUniversalHuman, occludedGarmentMask = 0): THREE.BufferGeometry {
  const { asset } = ev;
  if (occludedGarmentMask === 0) {
    return buildSubmeshGeometry(asset.torsoSrc, asset.torsoUv, asset.torsoTris, ev);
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
  const keptTris: number[] = [];
  for (let ti = 0; ti < numTris; ti++) {
    const ia = torsoTris[ti * 3]!;
    const ib = torsoTris[ti * 3 + 1]!;
    const ic = torsoTris[ti * 3 + 2]!;
    if ((garmentMask[ti]! & occludedGarmentMask) === 0 || borderVert[ia] || borderVert[ib] || borderVert[ic]) {
      keptTris.push(ia, ib, ic);
    }
  }
  return buildSubmeshGeometry(torsoSrc, asset.torsoUv, new Uint16Array(keptTris), ev);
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

  // Mask out inverted-hull ink outlines on oral interior & anterior inner-face features (lips, nostrils, lids)
  const outlineMask = new Float32Array(asset.headSrc.length);
  const headXz = 1 + (ev.scaleXZ - 1) * 0.35;
  const frontZ = ev.eyeCenterL.z - 0.024 * headXz;
  const lowY = ev.oralLandmarks.palateApex.y - 0.05 * ev.scaleY;
  const highY = ev.eyeCenterL.y + 0.026 * ev.scaleY;
  const maxInnerX = 0.05 * headXz;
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
    outlineMask[i] = 1 - clamp(inFront * inX * inYLo * inYHi, 0, 1);
  }
  geo.setAttribute('aOutlineMask', new THREE.BufferAttribute(outlineMask, 1));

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
  const { asset, bodyPos, bodyNormals, lashPos, teethPos, tonguePos, scaleY, scaleXZ } = ev;
  const invQ = 1 / asset.meta.posQuant;
  const headXz = 1 + (scaleXZ - 1) * 0.35;

  const hPos = headGeo.getAttribute('position') as THREE.BufferAttribute;
  const hNorm = headGeo.getAttribute('normal') as THREE.BufferAttribute;
  const hPosArr = hPos.array as Float32Array;
  const hNormArr = hNorm.array as Float32Array;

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
    hNormArr[i * 3] = bodyNormals[sv * 3]!;
    hNormArr[i * 3 + 1] = bodyNormals[sv * 3 + 1]!;
    hNormArr[i * 3 + 2] = bodyNormals[sv * 3 + 2]!;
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
    hNorm.needsUpdate = true;
    lPos.needsUpdate = true;
    if (tPos) tPos.needsUpdate = true;
    if (tgPos) tgPos.needsUpdate = true;
    return;
  }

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
          const mid = asset.lipRings[0]![0]! * 3;
          const dy = (bodyPos[v + 1]! - bodyPos[mid + 1]!) / scaleY;
          const dz = (bodyPos[v + 2]! - bodyPos[mid + 2]!) / headXz;
          const dx = (bodyPos[v]! - bodyPos[mid]!) / headXz;
          const distance = Math.sqrt(dx * dx * 0.25 + dy * dy + dz * dz * 0.6);
          mobility -= (1 - lipOpen) * (1 - THREE.MathUtils.smoothstep(distance, 0.012, 0.05));
        }
        const dx = t.d[i * 3]! * sx * mobility;
        const dy = t.d[i * 3 + 1]! * sy * mobility;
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

  headGeo.computeVertexNormals();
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
  bitMask: number;
  offsetM: number;
  drapeStrength?: number;
  minY?: number;
  maxY?: number;
  freezeMinYEdge?: boolean;
  freezeMaxYEdge?: boolean;
}

/** Extract a smooth fitted clothing shell directly from masked torso quads. */
export function buildFittedGarmentGeometry(ev: EvaluatedUniversalHuman, opts: GarmentSliceOptions): THREE.BufferGeometry {
  const { asset, bodyPos, bodyNormals, joints } = ev;
  const { torsoSrc, torsoTris, garmentMask, bodySkinIdx, bodySkinW, sternumDrape } = asset;

  // Estimate sternum bridge Z plane from upper chest front vertices so cloth drapes over cleavage nicely
  const drapeStrength = opts.drapeStrength ?? 0;
  let sternumBridgeZ = joints[2 * 3 + 2]! + 0.135;
  if (drapeStrength > 0) {
    let maxChestZ = -Infinity;
    for (let i = 0; i < sternumDrape.length; i++) {
      if (
        sternumDrape[i]! === 0 &&
        Math.abs(bodyPos[i * 3]!) > 0.06 &&
        Math.abs(bodyPos[i * 3]!) < 0.12 &&
        bodyPos[i * 3 + 1]! > joints[2 * 3 + 1]! - 0.12
      ) {
        if (bodyPos[i * 3 + 2]! > maxChestZ) maxChestZ = bodyPos[i * 3 + 2]!;
      }
    }
    if (Number.isFinite(maxChestZ)) sternumBridgeZ = maxChestZ * 0.94;
  }

  const localMap = new Map<number, number>();
  const outSrc: number[] = [];
  const outTris: number[] = [];

  for (let ti = 0; ti < garmentMask.length; ti++) {
    if ((garmentMask[ti]! & opts.bitMask) === 0) continue;
    const ia = torsoTris[ti * 3]!;
    const ib = torsoTris[ti * 3 + 1]!;
    const ic = torsoTris[ti * 3 + 2]!;
    const sa = torsoSrc[ia]!;
    const sb = torsoSrc[ib]!;
    const sc = torsoSrc[ic]!;
    if (opts.minY !== undefined || opts.maxY !== undefined) {
      const cy = (bodyPos[sa * 3 + 1]! + bodyPos[sb * 3 + 1]! + bodyPos[sc * 3 + 1]!) / 3;
      if (opts.minY !== undefined && cy < opts.minY) continue;
      if (opts.maxY !== undefined && cy > opts.maxY) continue;
    }

    for (const sv of [sa, sb, ic === undefined ? sa : sc]) {
      let li = localMap.get(sv);
      if (li === undefined) {
        li = outSrc.length;
        localMap.set(sv, li);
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
  }
  const ySpan = Math.max(0.05, maxGy - minGy);

  for (let i = 0; i < count; i++) {
    const sv = outSrc[i]!;
    let px = bodyPos[sv * 3]!;
    const py = bodyPos[sv * 3 + 1]!;
    let pz = bodyPos[sv * 3 + 2]!;
    const nx = bodyNormals[sv * 3]!;
    const ny = bodyNormals[sv * 3 + 1]!;
    const nz = bodyNormals[sv * 3 + 2]!;

    // Push cleanly outward along welded smooth normal
    px += nx * opts.offsetM;
    const pyOff = py + ny * opts.offsetM;
    pz += nz * opts.offsetM;

    if (drapeStrength > 0 && sternumDrape[sv]! > 0 && pz < sternumBridgeZ) {
      const dw = (sternumDrape[sv]! / 255) * drapeStrength;
      pz = pz + (sternumBridgeZ - pz) * dw;
    }

    pos[i * 3] = px;
    pos[i * 3 + 1] = pyOff;
    pos[i * 3 + 2] = pz;

    uv[i * 2] = 0.5 + px * 1.4;
    uv[i * 2 + 1] = (py - minGy) / ySpan;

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

  // Smooth open boundary loops (collar, sleeve cuffs, waist hem, shorts hem) so garment edges are crisp curves
  if (outTris.length > 0 && count > 0) {
    const edgeCount = new Map<string, [number, number, number]>();
    for (let i = 0; i < outTris.length; i += 3) {
      const tri = [outTris[i]!, outTris[i + 1]!, outTris[i + 2]!];
      for (let e = 0; e < 3; e++) {
        const a = tri[e]!;
        const b = tri[(e + 1) % 3]!;
        const lo = a < b ? a : b;
        const hi = a < b ? b : a;
        const key = `${lo}_${hi}`;
        const prev = edgeCount.get(key);
        if (prev) prev[2] += 1;
        else edgeCount.set(key, [lo, hi, 1]);
      }
    }
    const boundaryAdj = new Map<number, number[]>();
    for (const [a, b, c] of edgeCount.values()) {
      if (c === 1) {
        let la = boundaryAdj.get(a);
        if (!la) {
          la = [];
          boundaryAdj.set(a, la);
        }
        la.push(b);
        let lb = boundaryAdj.get(b);
        if (!lb) {
          lb = [];
          boundaryAdj.set(b, lb);
        }
        lb.push(a);
      }
    }
    const tmp = new Float32Array(pos.length);
    for (let pass = 0; pass < 3; pass++) {
      tmp.set(pos);
      for (const [vi, nbrs] of boundaryAdj.entries()) {
        if (nbrs.length !== 2) continue;
        const p3 = vi * 3;
        const py = tmp[p3 + 1]!;
        if (opts.freezeMinYEdge && opts.minY !== undefined && Math.abs(py - opts.minY) < 0.03) continue;
        if (opts.freezeMaxYEdge && opts.maxY !== undefined && Math.abs(py - opts.maxY) < 0.03) continue;
        const n0 = nbrs[0]! * 3;
        const n1 = nbrs[1]! * 3;
        const avgX = 0.5 * (tmp[n0]! + tmp[n1]!);
        const avgY = 0.5 * (tmp[n0 + 1]! + tmp[n1 + 1]!);
        const avgZ = 0.5 * (tmp[n0 + 2]! + tmp[n1 + 2]!);
        const sv = outSrc[vi]!;
        pos[p3] = pos[p3]! * 0.45 + avgX * 0.55 + bodyNormals[sv * 3]! * 0.0004;
        pos[p3 + 1] = pos[p3 + 1]! * 0.45 + avgY * 0.55 + bodyNormals[sv * 3 + 1]! * 0.0004;
        pos[p3 + 2] = pos[p3 + 2]! * 0.45 + avgZ * 0.55 + bodyNormals[sv * 3 + 2]! * 0.0004;
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(sIdx, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sW, 4));
  geo.setIndex(outTris);
  geo.computeVertexNormals();
  return geo;
}
