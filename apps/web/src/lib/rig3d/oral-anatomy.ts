import { resolveBodyPlanDescriptor } from './body-plan';
import { gestureProgress, motionProfile } from './motion-style';
import { createMouthCavityMaterial } from './universal-human-material';
import { createThroatPath } from './throat-path';
import { DEFAULT_GUM_COLOR, type GumMotion } from './gum-motion';
import { updateDynamicNormals } from './dynamic-normals';
import { buildToothBandGeometry, createDrawnMouth, type DrawnMouth, type ToothBandSlot } from './drawn-mouth';
import * as THREE from 'three';
import {
  hexToRgb,
  mixHex,
  resolveDentalChart,
  VISIBLE_LOWER_TEETH,
  VISIBLE_UPPER_TEETH,
  type CharacterRamps,
  type ResolvedDentalChart,
  type ResolvedTooth,
  type RigPalette,
} from '@lifesim/bundled';
import type { ArtStyleRender } from '@lifesim/images';
import type { RigStyleProfile } from './style-profile';
import type { EvaluatedUniversalHuman } from './universal-human-data';
import { sampleVisemeTimeline, textToVisemeTimeline, type VisemeTimeline } from './viseme-engine';

export type OralAnimationMode = 'auto' | 'rest' | 'speaking' | 'yawn' | 'wide-open' | 'swallow';
export type OralActionId = NonNullable<NonNullable<RigPalette['oralState']>['action']>;
export type LickStyleId = 'upward-sweep' | 'tip-flicks' | 'side-swirl' | 'lip-lick';
export type OralMotionDriver = 'both' | 'head' | 'hand';

export type OralAnimationInput = NonNullable<RigPalette['oralState']>;

export interface OralUpdateContext {
  gum?: GumMotion;
  spit?: { gather: number; release: number };
  inspectingMouth?: boolean;
  skinnedLiningVisible?: boolean;
  /** Nobody can see into it: a closed mouth on somebody in the street. The tongue stays as it was. */
  shut?: boolean;
  baseJawOpen: number;
  expression: string;
  exertionPct: number;
  hydrationPct: number;
  speaking: boolean;
  breathPhase?: number;
  nostrilFlareOverride?: number;
  cheekPuffOverride?: number;
  portRings?: readonly { s: number; radius: Float32Array; rest: Float32Array }[];
  portEngaged?: boolean;
}

export interface ResolvedOralProp {
  kind: string;
  diameterMm: number;
  aspectRatio: number;
  lengthMm: number;
  insertionDepthMm: number;
  pitchDeg: number;
  yawDeg: number;
  animateMotion: boolean;
  handHeld: boolean;
}

export interface OralFrameResult {
  effectiveJawOpen: number;
  lipOpen: number;
  lipPurse: number;
  lipRoll: number;
  cheekPuff: number;
  mouthWide: number;
  buccalPressure: number;
  strawDiameterMm: number;
  popsicleMode: 'none' | 'lick' | 'suck';
  throatExpansion: number;
  hyoidLift: number;
  nostrilFlare: number;
  neckStrain: number;
  visemeId: string;
  effectiveProp: ResolvedOralProp;
  headPitchOffset: number;
  headYawOffset: number;
  headRollOffset: number;
  headForwardOffset: number;
  propStrokeOffsetM: number;
  wetnessLevel: number;
  salivaBridgeActive: boolean;
  motionDriver: OralMotionDriver;
  lickStyle: LickStyleId;
  reactiveEyeDroop: number;
  reactiveEyeClose: number;
  reactiveGazeBiasY: number;
  reactiveBrowLift: number;
  reactiveBrowFurrow: number;
  reactiveNostrilFlare: number;
  reactiveFlushBoost: number;
}

export interface OralDebugMetrics {
  jawOpen: number;
  throatExpansion: number;
  throatRadiusMm: number;
  uvulaZ: number;
  tongueMidZ: number;
  visibleTeethCount: number;
  tongueMinLateralClearanceMm: number;
  tongueMinIncisalClearanceMm: number;
}

export interface OralEffectorState {
  active: boolean;
  position: THREE.Vector3;
  normal: THREE.Vector3;
  velocity: THREE.Vector3;
  radiusMm: number;
  wetness01: number;
}

export interface OralAnatomyRig {
  path: ReturnType<typeof createThroatPath>;
  group: THREE.Group;
  lowerOralPivot: THREE.Group;
  setHideBaseTongue: (hide: boolean) => void;
  update: (dtSeconds: number, elapsedSeconds: number, ctx: OralUpdateContext) => OralFrameResult;
  setOralState: (next: Partial<OralAnimationInput>) => void;
  getDebugMetrics: () => OralDebugMetrics;
  getEffectorWorld: () => OralEffectorState;
  dispose: () => void;
  /** How a painted face draws the open mouth (null without one). */
  drawnMouth: DrawnMouth | null;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function makeOralTexture(
  w: number,
  h: number,
  fallbackHex: string,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.Texture {
  if (typeof document === 'undefined') {
    const rgb = hexToRgb(fallbackHex);
    const dt = new THREE.DataTexture(new Uint8Array([rgb.r, rgb.g, rgb.b, 255]), 1, 1, THREE.RGBAFormat);
    dt.colorSpace = THREE.SRGBColorSpace;
    dt.needsUpdate = true;
    return dt;
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createPalateMucosalMaterial(profile: RigStyleProfile, hydrationPct: number): { material: THREE.MeshPhysicalMaterial; map: THREE.Texture } {
  const dry = 1 - clamp(hydrationPct / 100, 0, 1);
  const map = makeOralTexture(512, 512, '#a84f5c', (ctx, W, H) => {
    // v=1 (top canvas y=0) anterior hard palate -> v=0 (bottom canvas y=H) deep posterior pharynx
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#b56b71');
    g.addColorStop(0.28, '#a2525b');
    g.addColorStop(0.55, '#82313f');
    g.addColorStop(0.8, '#4e1220');
    g.addColorStop(1, '#260710');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Subtle transverse palatine rugae ridges anteriorly
    ctx.save();
    for (let r = 0; r < 6; r++) {
      const y = H * (0.07 + r * 0.036);
      ctx.strokeStyle = r % 2 === 0 ? 'rgba(232, 166, 170, 0.24)' : 'rgba(110, 34, 46, 0.18)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(W * 0.2, y);
      ctx.quadraticCurveTo(W * 0.5, y - 10, W * 0.8, y);
      ctx.stroke();
    }
    // Midline palatine raphe
    ctx.strokeStyle = 'rgba(230, 174, 178, 0.2)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(W * 0.5, H * 0.04);
    ctx.lineTo(W * 0.5, H * 0.52);
    ctx.stroke();

    // Subtle capillary mottling on soft palate & fauces
    for (let i = 0; i < 42; i++) {
      const vx = (((i * 197 + 13) % 460) / 460) * W * 0.84 + W * 0.08;
      const vy = H * (0.28 + (((i * 311 + 29) % 100) / 100) * 0.44);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 28, 46, 0.14)' : 'rgba(218, 128, 134, 0.1)';
      ctx.beginPath();
      ctx.ellipse(vx, vy, 12 + (i % 5) * 3, 5 + (i % 3) * 2, (i % 7) * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });

  const material = new THREE.MeshPhysicalMaterial({
    map,
    color: new THREE.Color('#ffffff'),
    emissive: new THREE.Color('#280810'),
    emissiveIntensity: profile.celMix > 0.5 ? 0.34 : 0.2,
    roughness: 0.22 + dry * 0.18,
    metalness: 0.0,
    clearcoat: 0.62 - dry * 0.28,
    clearcoatRoughness: 0.16 + dry * 0.2,
    envMapIntensity: 0.24,
    vertexColors: true,
    side: THREE.FrontSide,
  });
  return { material, map };
}

function createDetailedTongueMaterial(profile: RigStyleProfile, hydrationPct: number): { material: THREE.MeshPhysicalMaterial; map: THREE.Texture } {
  const dry = 1 - clamp(hydrationPct / 100, 0, 1);
  const map = makeOralTexture(512, 512, '#bc6b74', (ctx, W, H) => {
    // v=0 (y=H) posterior base -> v=1 (y=0) anterior tip
    const g = ctx.createLinearGradient(0, H, 0, 0);
    g.addColorStop(0, '#6a232d');
    g.addColorStop(0.35, '#9d4651');
    g.addColorStop(0.75, '#c46c75');
    g.addColorStop(1, '#d3848b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Subtle darker lateral edges
    const edgeG = ctx.createLinearGradient(0, 0, W, 0);
    edgeG.addColorStop(0, 'rgba(92, 26, 36, 0.38)');
    edgeG.addColorStop(0.18, 'rgba(92, 26, 36, 0)');
    edgeG.addColorStop(0.82, 'rgba(92, 26, 36, 0)');
    edgeG.addColorStop(1, 'rgba(92, 26, 36, 0.38)');
    ctx.fillStyle = edgeG;
    ctx.fillRect(0, 0, W, H);

    // Median lingual sulcus groove
    const sulcus = ctx.createLinearGradient(0, H * 0.85, 0, H * 0.12);
    sulcus.addColorStop(0, 'rgba(72, 20, 28, 0.45)');
    sulcus.addColorStop(1, 'rgba(130, 50, 58, 0.18)');
    ctx.strokeStyle = sulcus;
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(W * 0.5, H * 0.86);
    ctx.lineTo(W * 0.5, H * 0.14);
    ctx.stroke();

    // Fine dorsal papillae micro-texture (subtle, organic, non-noisy)
    if (profile.celMix < 0.75) {
      for (let i = 0; i < 650; i++) {
        const px = (((i * 223 + 17) % 509) / 509) * (W * 0.76) + W * 0.12;
        const py = (((i * 389 + 41) % 503) / 503) * (H * 0.78) + H * 0.1;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(240, 178, 182, 0.14)' : 'rgba(116, 38, 48, 0.13)';
        ctx.beginPath();
        ctx.arc(px, py, 1.3 + (i % 3) * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });

  const material = new THREE.MeshPhysicalMaterial({
    map,
    roughness: 0.24 + dry * 0.22,
    metalness: 0.0,
    clearcoat: 0.68 - dry * 0.32,
    clearcoatRoughness: 0.16 + dry * 0.22,
    envMapIntensity: 0.32,
    vertexColors: true,
    side: THREE.FrontSide,
  });
  return { material, map };
}

function createSculptedEnamelMaterial(chart: ResolvedDentalChart, profile: RigStyleProfile): THREE.MeshPhysicalMaterial {
  const dry = 0.0;
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#ffffff'),
    roughness: clamp(0.18 + (1 - chart.enamelBrightness) * 0.18 + (profile.celMix > 0.6 ? 0.08 : 0), 0.14, 0.42),
    metalness: 0.0,
    clearcoat: 0.78 - dry,
    clearcoatRoughness: 0.1,
    envMapIntensity: 0.42,
    vertexColors: true,
  });
}

function createGumMaterial(
  chart: ResolvedDentalChart,
  ramps: CharacterRamps,
  profile: RigStyleProfile,
): { material: THREE.MeshPhysicalMaterial; map: THREE.Texture } {
  const baseGum = mixHex('#b8686e', ramps.skin.subsurface, 0.34);
  const vitGum = mixHex('#a55c63', baseGum, chart.gumVitality);
  const map = makeOralTexture(256, 256, '#ffffff', (ctx, W, H) => {
    ctx.fillStyle = '#fff8f6';
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 900; i++) {
      const x = (((i * 73 + 19) % 251) / 251) * W;
      const y = (((i * 151 + 37) % 257) / 257) * H;
      const radius = 0.35 + (i % 4) * 0.22;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 232, 229, 0.24)' : 'rgba(112, 38, 51, 0.10)';
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(123, 45, 57, 0.07)';
    ctx.lineWidth = 0.65;
    for (let i = 0; i < 24; i++) {
      const x = (((i * 97 + 11) % 239) / 239) * W;
      const y = (((i * 59 + 23) % 241) / 241) * H;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + 5, y - 4, x + 9, y + 6, x + 15, y + 2);
      ctx.stroke();
    }
  });
  const material = new THREE.MeshPhysicalMaterial({
    map,
    color: new THREE.Color(vitGum),
    emissive: new THREE.Color('#280810'),
    emissiveIntensity: profile.celMix > 0.5 ? 0.3 : 0.18,
    roughness: 0.28 + (1 - chart.gumVitality) * 0.16,
    metalness: 0.0,
    clearcoat: 0.58 * chart.gumVitality,
    clearcoatRoughness: 0.18,
    envMapIntensity: 0.26,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  return { material, map };
}

interface ArchMetrics {
  halfWidth: number;
  frontZ: number;
  backZ: number;
  gumY: number;
  biteY: number;
}

function measureArchMetrics(ev: EvaluatedUniversalHuman, headJoint: THREE.Vector3, isLower: boolean): ArchMetrics {
  const { teethPos, asset } = ev;
  const isLoArr = asset.teeth.isLower;
  let maxAbsX = 0;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < isLoArr.length; i++) {
    if ((isLoArr[i]! === 1) !== isLower) continue;
    const x = teethPos[i * 3]! - headJoint.x;
    const y = teethPos[i * 3 + 1]! - headJoint.y;
    const z = teethPos[i * 3 + 2]! - headJoint.z;
    maxAbsX = Math.max(maxAbsX, Math.abs(x));
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }

  // Tuck arches strictly behind inner lips so wide-open jaws and smiles never clip through lower or upper lips
  const halfWidth = Math.max(0.021, (Number.isFinite(maxAbsX) ? maxAbsX : 0.032) * (isLower ? 0.74 : 0.84));
  const frontZ = (Number.isFinite(maxZ) ? maxZ : 0.092) - (isLower ? 0.0085 : 0.0042);
  const backZ = (Number.isFinite(minZ) ? minZ : 0.047) + 0.001;
  const biteY = isLower ? maxY - 0.0046 : minY - 0.0048;
  const rawSpan = Math.abs(biteY - (isLower ? minY : maxY));
  const crownSpan = clamp(rawSpan * 0.56, 0.0072, 0.009);
  const gumY = biteY + (isLower ? -crownSpan : crownSpan);
  return { halfWidth, frontZ, backZ, gumY, biteY };
}

function sampleArchPoint(s: number, m: ArchMetrics): { x: number; z: number; yaw: number } {
  const k = 1.18;
  const sinK = Math.sin(k);
  const depth = Math.max(0.028, m.frontZ - m.backZ);
  const x = (m.halfWidth * Math.sin(s * k)) / sinK;
  const cosDen = 1 - Math.cos(1.24);
  const z = m.frontZ - (depth * (1 - Math.cos(s * 1.24))) / cosDen;
  const dx = (m.halfWidth * k * Math.cos(s * k)) / sinK;
  const dz = (-depth * 1.24 * Math.sin(s * 1.24)) / cosDen;
  const yaw = Math.atan2(-dz, dx);
  return { x, z, yaw };
}

const SLOT_WIDTH_WEIGHTS = [0.9, 0.94, 0.72, 0.72, 0.78, 0.72, 0.94, 0.94, 0.72, 0.78, 0.72, 0.72, 0.94, 0.9];

// The same angular samples describe every crown, including chipped and
// restored teeth. Precompute dimensionless factors only, in double precision.
const crownCircle = Array.from({ length: 16 }, (_, a) => {
  const ang = (a / 16) * Math.PI * 2;
  const cs = Math.cos(ang),
    sn = Math.sin(ang);
  const sq = (x: number) => Math.sign(x) * Math.pow(Math.abs(x), 0.76);
  return { ang, cs, sn, x: sq(cs), z: sq(sn), edge: Math.pow(Math.abs(cs), 2.4), shade: Math.pow(Math.abs(cs), 7) };
});

const lowerGumThickness = 0.0033;
const lowerVestibuleDepth = 0.0036;
const gumRadialScale = 1.12;
const lowerGumProjection = lowerGumThickness * gumRadialScale + lowerVestibuleDepth;

function buildDentalArchMeshes(
  chart: ResolvedDentalChart,
  metrics: ArchMetrics,
  isLower: boolean,
  enamelMat: THREE.Material,
  gumMat: THREE.Material,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
  fangLength = 0,
  bandSlots?: ToothBandSlot[],
): THREE.Group {
  const archGroup = new THREE.Group();
  archGroup.name = isLower ? 'dental_arch_lower' : 'dental_arch_upper';

  const numbers = isLower ? VISIBLE_LOWER_TEETH : VISIBLE_UPPER_TEETH;
  const toothMap = new Map<number, ResolvedTooth>();
  for (const t of chart.teeth) toothMap.set(t.number, t);

  const totalW = SLOT_WIDTH_WEIGHTS.reduce((a, b) => a + b, 0);
  const spanS = 1.74; // -0.87 .. +0.87
  let cursor = -spanS * 0.5;

  const enamelPos: number[] = [];
  const enamelCol: number[] = [];
  const enamelIdx: number[] = [];

  const goldPos: number[] = [];
  const goldIdx: number[] = [];

  const cBase = new THREE.Color();
  const cCervix = new THREE.Color();
  const cTip = new THREE.Color();
  const cTmp = new THREE.Color();

  const warmTint = new THREE.Color('#dfd0b0');
  const brightBase = new THREE.Color('#f4efe5');

  const bracketAnchors: THREE.Vector3[] = [];
  const bracketYaws: number[] = [];
  const dirSign = isLower ? 1 : -1; // upper grows down (-Y), lower grows up (+Y)
  const crownBaseH = Math.max(0.0072, Math.abs(metrics.biteY - metrics.gumY));

  for (let slot = 0; slot < numbers.length; slot++) {
    const num = numbers[slot]!;
    const tooth = toothMap.get(num)!;
    const wNorm = SLOT_WIDTH_WEIGHTS[slot]!;
    const sWidth = (wNorm / totalW) * spanS;
    const sCenter = cursor + sWidth * 0.5 + (tooth.gapMm / 1000) * 14;
    cursor += sWidth;

    const pt = sampleArchPoint(sCenter, metrics);
    if (tooth.condition === 'missing') continue;

    const ptL = sampleArchPoint(sCenter - sWidth * 0.48, metrics);
    const ptR = sampleArchPoint(sCenter + sWidth * 0.48, metrics);
    const slotHalfChord = Math.hypot(ptR.x - ptL.x, ptR.z - ptL.z) * 0.5;

    const isCanine = tooth.kind === 'canine';
    // The fang is a shaped upper canine. Missing, restored and tinted
    // teeth follow the same dental chart as their neighbors.
    const hasFang = isCanine && !isLower && fangLength > 0;
    const isCentral = tooth.kind === 'incisor-central';
    const isLateral = tooth.kind === 'incisor-lateral';
    const isMolar = tooth.kind === 'molar';

    const prominence =
      isCanine && chart.profile.alignment === 'prominent-canines' ? 1.14 : isCentral ? 1.04 : isLateral ? 0.92 : isMolar ? 0.82 : 0.92;
    const crownH = crownBaseH * prominence;
    const gapScale = chart.profile.alignment === 'slight-gap' && isCentral ? 0.86 : 1.04;
    const halfW = Math.max(0.0018, slotHalfChord * gapScale);
    const halfD = isMolar ? halfW * 0.96 : tooth.kind === 'premolar' ? halfW * 0.82 : halfW * 0.54;

    const isGold = tooth.condition === 'gold-crown';
    bandSlots?.push({ s0: sCenter - sWidth * 0.5, s1: sCenter + sWidth * 0.5, gold: isGold });
    const dstPos = isGold ? goldPos : enamelPos;
    const dstIdx = isGold ? goldIdx : enamelIdx;
    const baseVert = dstPos.length / 3;

    // Color setup per tooth
    const shadeFactor = clamp(chart.enamelWarmth + tooth.shade * 0.45, 0, 0.9);
    const posteriorAO = 1 - Math.abs(sCenter) * 0.22;
    cBase.copy(brightBase).lerp(warmTint, shadeFactor);
    if (tooth.condition === 'crowned' || tooth.condition === 'implant') {
      cBase.lerp(new THREE.Color('#fbf9f4'), 0.65);
    } else if (tooth.condition === 'filled') {
      cBase.lerp(new THREE.Color('#bcb6ac'), 0.25);
    }
    cBase.multiplyScalar(chart.enamelBrightness * 0.26 + 0.74).multiplyScalar(posteriorAO);
    cCervix.copy(cBase).lerp(new THREE.Color('#d29a93'), 0.22);
    cTip.copy(cBase).lerp(new THREE.Color('#eef2f6'), 0.22);

    const rotYaw = pt.yaw + THREE.MathUtils.degToRad(tooth.rotDeg);
    const cosY = Math.cos(rotYaw);
    const sinY = Math.sin(rotYaw);

    const radialSegs = crownCircle.length;
    const vRings = 6;
    const isChipped = tooth.condition === 'chipped' || tooth.condition === 'cracked';
    const naturalHeight = 1 + Math.sin(slot * 2.17 + (isLower ? 0.8 : 0)) * 0.022;
    const naturalEmbrasure = Math.sin(slot * 1.73) * halfW * 0.035;
    const sculptedCrownH = crownH * naturalHeight;

    // Keep a consistent tip position when the chart already makes the
    // canine taller. The fang sweeps outward past the lower gum line.
    const fang = hasFang ? fangLength - (prominence - 0.92) * crownBaseH : 0;
    const fangOffset = hasFang ? 0.0013 : 0;
    for (let r = 0; r <= vRings; r++) {
      const vt = r / vRings;
      const edgeBevel = THREE.MathUtils.smoothstep(vt, 0.68, 1);
      const bodyBulge = Math.sin(vt * Math.PI) * 0.075;
      const depthScale = (isMolar || tooth.kind === 'premolar' ? 0.94 - vt * 0.1 : 1.0 - Math.pow(vt, 1.65) * 0.58) * (1 - edgeBevel * 0.16);
      const widthScale = (0.88 + bodyBulge + vt * 0.1) * (1 - edgeBevel * 0.2);
      const taper = fang ? THREE.MathUtils.smoothstep(vt, 0.32, 1) : 0;
      const y = metrics.gumY + dirSign * (sculptedCrownH * vt + fang * taper);

      for (let a = 0; a < radialSegs; a++) {
        const { ang, cs, sn, x, z, edge, shade } = crownCircle[a]!;
        const lx = x * halfW * widthScale * (1 - 0.89 * taper) + naturalEmbrasure * Math.sin(vt * Math.PI * 0.5);
        let lz = z * halfD * depthScale * (1 - 0.74 * taper) + fangOffset * taper;
        let ly = y;

        const labialConvexity = Math.max(0, sn) * Math.sin(vt * Math.PI) * halfD * 0.13;
        lz += labialConvexity;
        if (!isMolar && tooth.kind !== 'premolar') {
          ly -= dirSign * sculptedCrownH * 0.065 * edgeBevel * edge;
        } else if (vt > 0.5) {
          const cusp = Math.cos(ang * 2 + slot * 0.37) * 0.00055 * THREE.MathUtils.smoothstep(vt, 0.5, 1);
          ly += dirSign * cusp;
        }

        if (vt > 0.7 && isCanine && !fang) {
          const centerFactor = Math.max(0, 1 - Math.abs(cs) * 1.15);
          ly += (dirSign * sculptedCrownH * (chart.profile.alignment === 'prominent-canines' ? 0.2 : 0.11) * centerFactor * (vt - 0.7)) / 0.3;
        }
        let chippedCorner = false;
        if (isChipped && vt > 0.72 && cs > 0.22) {
          ly -= dirSign * sculptedCrownH * 0.28 * ((vt - 0.72) / 0.28) * Math.min(1, (cs - 0.22) / 0.55);
          lz *= 0.85;
          chippedCorner = true;
        }

        const wx = pt.x + lx * cosY + lz * sinY;
        const wz = pt.z - lx * sinY + lz * cosY;
        dstPos.push(wx, ly, wz);

        if (!isGold) {
          if (vt < 0.35) cTmp.copy(cCervix).lerp(cBase, vt / 0.35);
          else cTmp.copy(cBase).lerp(cTip, (vt - 0.35) / 0.65);
          const interdentalAO = 1 - shade * (0.055 + 0.045 * (1 - vt));
          cTmp.multiplyScalar(interdentalAO);
          if (chippedCorner) cTmp.multiplyScalar(0.84);
          enamelCol.push(Math.round(cTmp.r * 255), Math.round(cTmp.g * 255), Math.round(cTmp.b * 255));
        }
      }
    }

    // Side quads
    for (let r = 0; r < vRings; r++) {
      for (let a = 0; a < radialSegs; a++) {
        const next = (a + 1) % radialSegs;
        const i0 = baseVert + r * radialSegs + a;
        const i1 = baseVert + r * radialSegs + next;
        const i2 = baseVert + (r + 1) * radialSegs + a;
        const i3 = baseVert + (r + 1) * radialSegs + next;
        if (isLower) dstIdx.push(i0, i2, i1, i1, i2, i3);
        else dstIdx.push(i0, i1, i2, i1, i3, i2);
      }
    }
    // The cervical pole is tucked into the gingiva rather than exposed as a flat cap.
    const rootCapIdx = dstPos.length / 3;
    dstPos.push(pt.x, metrics.gumY - dirSign * 0.0008, pt.z);
    if (!isGold) {
      enamelCol.push(Math.round(cCervix.r * 255), Math.round(cCervix.g * 255), Math.round(cCervix.b * 255));
    }
    for (let a = 0; a < radialSegs; a++) {
      const next = (a + 1) % radialSegs;
      if (isLower) dstIdx.push(rootCapIdx, baseVert + a, baseVert + next);
      else dstIdx.push(rootCapIdx, baseVert + next, baseVert + a);
    }

    // Rounded incisal/occlusal dome avoids a flat fan at the visible crown tip.
    const capCenterIdx = dstPos.length / 3;
    const capY = metrics.gumY + dirSign * sculptedCrownH * (isCanine ? 1.08 : isMolar ? 0.94 : 1.025);
    if (fang) {
      const offsetX = naturalEmbrasure * cosY + fangOffset * sinY;
      const offsetZ = -naturalEmbrasure * sinY + fangOffset * cosY;
      dstPos.push(pt.x + offsetX, metrics.gumY + dirSign * (sculptedCrownH * 1.04 + fang), pt.z + offsetZ);
    } else dstPos.push(pt.x, capY, pt.z);
    if (!isGold) {
      enamelCol.push(Math.round(cTip.r * 255), Math.round(cTip.g * 255), Math.round(cTip.b * 255));
    }
    const topRing = baseVert + vRings * radialSegs;
    for (let a = 0; a < radialSegs; a++) {
      const next = (a + 1) % radialSegs;
      if (isLower) dstIdx.push(capCenterIdx, topRing + next, topRing + a);
      else dstIdx.push(capCenterIdx, topRing + a, topRing + next);
    }

    if (slot >= 2 && slot <= 11) {
      const labialOffset = halfD * 0.88;
      bracketAnchors.push(
        new THREE.Vector3(pt.x + Math.sin(rotYaw) * labialOffset, metrics.gumY + dirSign * crownH * 0.48, pt.z + Math.cos(rotYaw) * labialOffset),
      );
      bracketYaws.push(rotYaw);
    }
  }

  if (enamelPos.length > 0) {
    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute('position', new THREE.Float32BufferAttribute(enamelPos, 3));
    tGeo.setAttribute('color', new THREE.Uint8BufferAttribute(enamelCol, 3, true));
    tGeo.setIndex(enamelIdx);
    tGeo.computeVertexNormals();
    geometries.push(tGeo);
    const tMesh = new THREE.Mesh(tGeo, enamelMat);
    tMesh.name = isLower ? 'teeth_lower' : 'teeth_upper';
    archGroup.add(tMesh);
  }

  if (goldPos.length > 0) {
    const gGeo = new THREE.BufferGeometry();
    gGeo.setAttribute('position', new THREE.Float32BufferAttribute(goldPos, 3));
    gGeo.setIndex(goldIdx);
    gGeo.computeVertexNormals();
    geometries.push(gGeo);
    const goldMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e6b94c'),
      metalness: 0.88,
      roughness: 0.2,
      envMapIntensity: 0.8,
    });
    materials.push(goldMat);
    const gMesh = new THREE.Mesh(gGeo, goldMat);
    gMesh.name = isLower ? 'gold_teeth_lower' : 'gold_teeth_upper';
    archGroup.add(gMesh);
  }

  // Closed full-volume gingiva with rolled papillae, a labial vestibule, and a lingual apron.
  const gumSegs = 64;
  const gumRings = 10;
  const gPos: number[] = [];
  const gUv: number[] = [];
  const gCol: number[] = [];
  const gIdx: number[] = [];
  const gDeep = new THREE.Color('#9c4e56');
  const gRim = new THREE.Color('#d28990');
  const gC = new THREE.Color();

  for (let i = 0; i <= gumSegs; i++) {
    const u = i / gumSegs;
    const sRaw = u * 2 - 1;
    const s = sRaw * 0.89;
    const pt = sampleArchPoint(s, metrics);
    const outX = Math.sin(pt.yaw);
    const outZ = Math.cos(pt.yaw);
    const papilla = Math.pow(0.5 + 0.5 * Math.cos(u * Math.PI * 28), 1.3);
    const endTaper = Math.abs(sRaw) > 0.88 ? THREE.MathUtils.lerp(1, 0.55, (Math.abs(sRaw) - 0.88) / 0.12) : 1;
    const thick = (isLower ? lowerGumThickness : 0.0038) * endTaper;
    const centerY = metrics.gumY - dirSign * (isLower ? 0.0024 : 0.003);

    for (let r = 0; r < gumRings; r++) {
      const ang = (r / gumRings) * Math.PI * 2;
      const cs = Math.cos(ang);
      const sn = Math.sin(ang);
      const outer = Math.max(0, cs);
      const inner = Math.max(0, -cs);
      // Leave a channel for a projecting upper canine on each side of
      // the lower arch. Follow the same arch coordinates as the tooth slots.
      const recess = isLower && fangLength ? Math.exp(-(((Math.abs(s) - 0.33) / 0.17) ** 2)) : 0;
      const vestibule = Math.pow(outer, 2.5) * (isLower ? lowerVestibuleDepth - 0.0024 * recess : 0.005);
      const apron = Math.pow(inner, 2.5) * (isLower ? 0.007 : 0.0045);
      const radial = cs * thick * gumRadialScale + vestibule - apron;
      const papillaLift = papilla * (isLower ? 0.00032 : 0.00048) * Math.pow(Math.max(0, -sn), 1.9) * (0.65 + outer * 0.35);
      const vertical = sn * (isLower ? 0.003 : 0.004) - outer * outer * (isLower ? 0.001 : 0.0015) - inner * inner * (isLower ? 0.0006 : 0.0002);
      const vx = pt.x + outX * radial;
      const vy = centerY + dirSign * (vertical + papillaLift);
      const vz = pt.z + outZ * radial;
      gPos.push(vx, vy, vz);
      gUv.push(u, r / gumRings);
      gC.copy(gDeep)
        .lerp(gRim, 0.38 + (sn + 1) * 0.28)
        .multiplyScalar(1 - Math.abs(s) * 0.09);
      gCol.push(Math.round(gC.r * 255), Math.round(gC.g * 255), Math.round(gC.b * 255));
    }
  }
  for (let i = 0; i < gumSegs; i++) {
    for (let r = 0; r < gumRings; r++) {
      const next = (r + 1) % gumRings;
      const a = i * gumRings + r;
      const b = a + gumRings;
      const aNext = i * gumRings + next;
      const bNext = (i + 1) * gumRings + next;
      if (isLower) gIdx.push(a, b, aNext, aNext, b, bNext);
      else gIdx.push(a, aNext, b, aNext, bNext, b);
    }
  }
  for (const end of [0, gumSegs]) {
    const u = end / gumSegs;
    const s = (u * 2 - 1) * 0.89;
    const pt = sampleArchPoint(s, metrics);
    const cap = gPos.length / 3;
    gPos.push(pt.x, metrics.gumY - dirSign * 0.0025, pt.z);
    gUv.push(u, 0.5);
    gCol.push(Math.round(gDeep.r * 255), Math.round(gDeep.g * 255), Math.round(gDeep.b * 255));
    for (let r = 0; r < gumRings; r++) {
      const next = (r + 1) % gumRings;
      const a = end * gumRings + r;
      const b = end * gumRings + next;
      if ((end === 0) === isLower) gIdx.push(cap, a, b);
      else gIdx.push(cap, b, a);
    }
  }
  const gumGeo = new THREE.BufferGeometry();
  gumGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
  gumGeo.setAttribute('uv', new THREE.Float32BufferAttribute(gUv, 2));
  gumGeo.setAttribute('color', new THREE.Uint8BufferAttribute(gCol, 3, true));
  gumGeo.setIndex(gIdx);
  gumGeo.computeVertexNormals();
  geometries.push(gumGeo);
  const gumMesh = new THREE.Mesh(gumGeo, gumMat);
  gumMesh.name = isLower ? 'gums_lower' : 'gums_upper';
  archGroup.add(gumMesh);

  // Orthodontics (metal-braces, ceramic-braces, clear-aligner)
  const ortho = chart.profile.orthodontics;
  if (ortho !== 'none' && bracketAnchors.length >= 2) {
    if (ortho === 'clear-aligner') {
      const alignerCurvePts: THREE.Vector3[] = [];
      for (let i = 0; i <= 16; i++) {
        const s = ((i / 16) * 2 - 1) * 0.9;
        const p = sampleArchPoint(s, metrics);
        alignerCurvePts.push(new THREE.Vector3(p.x, metrics.gumY + dirSign * crownBaseH * 0.56, p.z + 0.0006));
      }
      const alignerGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(alignerCurvePts), 28, 0.002, 8, false);
      geometries.push(alignerGeo);
      const alignerMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#eef7ff'),
        transparent: true,
        opacity: 0.22,
        roughness: 0.06,
        clearcoat: 1.0,
        depthWrite: false,
      });
      materials.push(alignerMat);
      const alignerMesh = new THREE.Mesh(alignerGeo, alignerMat);
      alignerMesh.name = isLower ? 'braces_lower' : 'braces_upper';
      archGroup.add(alignerMesh);
    } else {
      const isCeramic = ortho === 'ceramic-braces';
      const braceMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(isCeramic ? '#ebe8e1' : '#b8c2cc'),
        metalness: isCeramic ? 0.12 : 0.85,
        roughness: isCeramic ? 0.26 : 0.22,
      });
      const wireMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#cfd6de'),
        metalness: 0.9,
        roughness: 0.18,
      });
      materials.push(braceMat, wireMat);

      const bracesGroup = new THREE.Group();
      bracesGroup.name = isLower ? 'braces_lower' : 'braces_upper';
      const bGeo = new THREE.BoxGeometry(0.0021, 0.0017, 0.0012);
      geometries.push(bGeo);
      for (let i = 0; i < bracketAnchors.length; i++) {
        const bm = new THREE.Mesh(bGeo, braceMat);
        bm.position.copy(bracketAnchors[i]!);
        bm.rotation.y = bracketYaws[i]!;
        bracesGroup.add(bm);
      }
      const wirePts = bracketAnchors.map((v, idx) => {
        const yaw = bracketYaws[idx]!;
        return new THREE.Vector3(v.x + Math.sin(yaw) * 0.0005, v.y, v.z + Math.cos(yaw) * 0.0005);
      });
      const wireGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wirePts), 28, 0.00038, 6, false);
      geometries.push(wireGeo);
      bracesGroup.add(new THREE.Mesh(wireGeo, wireMat));
      archGroup.add(bracesGroup);
    }
  }

  return archGroup;
}

/** Build the complete, anatomically aligned & animated oral + pharyngeal + 28-crown dental rig. */
export function createOralAnatomyRig(opts: {
  head: THREE.Bone;
  neck: THREE.Bone;
  chest: THREE.Bone;
  ev: EvaluatedUniversalHuman;
  headJoint: THREE.Vector3;
  pal: RigPalette;
  ramps: CharacterRamps;
  render: ArtStyleRender;
  profile: RigStyleProfile;
  /** Draw the open mouth the way anime does (a painted face): flat colours and one tooth band per arch. */
  drawn?: boolean;
}): OralAnatomyRig {
  const { ev, headJoint, pal, ramps, profile } = opts;
  const hydrationPct = pal.hydrationPct ?? 78;
  const chart =
    pal.dental ??
    resolveDentalChart({}, { actorId: pal.actorId ? String(pal.actorId) : undefined, age: pal.age, hygienePct: pal.hygienePct, hydrationPct });

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const group = new THREE.Group();
  group.name = 'oral_anatomy';

  const palatePack = createPalateMucosalMaterial(profile, hydrationPct);
  const tonguePack = createDetailedTongueMaterial(profile, hydrationPct);
  const enamelMat = createSculptedEnamelMaterial(chart, profile);
  const gumPack = createGumMaterial(chart, ramps, profile);
  const gumMat = gumPack.material;
  materials.push(palatePack.material, tonguePack.material, enamelMat, gumMat);
  textures.push(palatePack.map, tonguePack.map, gumPack.map);

  const upMetrics = measureArchMetrics(ev, headJoint, false);
  const loMetrics = measureArchMetrics(ev, headJoint, true);
  // Preserve the overbite as the underside of a shorter muzzle turns
  // in toward the chin. The lower gum and tongue use this same arch.
  // Gum thickness is in world units. A small head needs the same
  // clearance at its outer surface before rotating down.
  const overbite = ev.jawExtension ? ev.jawExtension * Math.max(0, 1 - ev.scaleY) + lowerGumProjection * Math.max(0, 1 - ev.headSize) : 0;
  loMetrics.frontZ -= overbite;

  // Measure evaluated tongue bounds in head-local space
  let tgMinX = Infinity,
    tgMaxX = -Infinity,
    tgMinY = Infinity,
    tgMaxY = -Infinity,
    tgMinZ = Infinity,
    tgMaxZ = -Infinity;
  for (let i = 0; i < ev.tonguePos.length; i += 3) {
    const x = ev.tonguePos[i]! - headJoint.x;
    const y = ev.tonguePos[i + 1]! - headJoint.y;
    const z = ev.tonguePos[i + 2]! - headJoint.z;
    tgMinX = Math.min(tgMinX, x);
    tgMaxX = Math.max(tgMaxX, x);
    tgMinY = Math.min(tgMinY, y);
    tgMaxY = Math.max(tgMaxY, y);
    tgMinZ = Math.min(tgMinZ, z);
    tgMaxZ = Math.max(tgMaxZ, z);
  }
  const tgHalfW = Math.min(loMetrics.halfWidth * 0.72, Math.max(0.014, (tgMaxX - tgMinX) * 0.44));
  const tgFrontZ = Math.min(loMetrics.frontZ - 0.005, tgMaxZ - 0.003);
  const tgBackZ = tgMinZ;

  // Landmarks in head-local coordinates
  const ol = ev.oralLandmarks;
  const tmjLocal = ol.tmjPivot.clone().sub(headJoint);
  // A longer mandible needs less rotation for the same vertical
  // incisor travel. Keep the tongue, gums and teeth on the same hinge.
  const jawReach = loMetrics.frontZ - tmjLocal.z;
  const jawRatio = ev.jawExtension && jawReach > ev.jawExtension ? ((jawReach - ev.jawExtension + overbite) * ev.scaleY) / jawReach : 1;
  const rearLocal = ol.oralRearCenter.clone().sub(headJoint);
  const palateApexLocal = ol.palateApex.clone().sub(headJoint);
  const safeRx = Math.max(0.018, ol.neckLumen.maxSafeRx - 0.005);
  const safeRz = Math.max(0.016, ol.neckLumen.maxSafeRz - 0.005);

  // -------------------------------------------------------------------------
  // 1. Hard Palate, Soft Palate (Velum) & Faucial Arches (`palate_and_fauces`)
  // -------------------------------------------------------------------------
  const palCols = 18;
  const palRows = 14;
  const palPos: number[] = [];
  const palUv: number[] = [];
  const palCol: number[] = [];
  const palIdx: number[] = [];
  const palBasePos: number[] = [];
  const palLiftWeights: number[] = [];
  const palFaucialWeights: number[] = [];

  const palFrontZ = upMetrics.frontZ - 0.004;
  const palBackZ = rearLocal.z + 0.01;
  // Cap hard palate dome at true oral roof (~8.5mm above upper gumline) rather than upper nasopharynx apex
  const palRoofY = clamp(palateApexLocal.y - 0.011, upMetrics.gumY + 0.006, upMetrics.gumY + 0.0095);
  const palSideY = upMetrics.gumY - 0.0015;
  const palC1 = new THREE.Color('#b86d73');
  const palC2 = new THREE.Color('#8e3946');
  const palC3 = new THREE.Color('#5a1726');
  const tmpC = new THREE.Color();

  for (let r = 0; r <= palRows; r++) {
    const rt = r / palRows; // 0 = anterior behind incisors -> 1 = posterior soft palate + faucial border
    const zBase = THREE.MathUtils.lerp(palFrontZ, palBackZ, rt);
    const archHalfW = THREE.MathUtils.lerp(upMetrics.halfWidth * 0.78, Math.max(0.017, ol.oralRearRx * 0.96), Math.pow(rt, 0.75));
    const softVelumT = THREE.MathUtils.smoothstep(rt, 0.55, 1.0);

    for (let c = 0; c <= palCols; c++) {
      const ct = (c / palCols) * 2 - 1; // -1 .. +1
      const dome = Math.cos(ct * Math.PI * 0.5);
      // Faucial pillars curve downward along lateral margins in posterior third
      const pillarDrop = softVelumT * Math.pow(Math.abs(ct), 1.7) * 0.016;
      const x = ct * archHalfW;
      const y = THREE.MathUtils.lerp(palSideY, palRoofY, Math.pow(dome, 0.68)) - softVelumT * 0.0045 - pillarDrop;
      const z = zBase - (1 - Math.abs(ct)) * 0.003 * rt;

      palPos.push(x, y, z);
      palBasePos.push(x, y, z);
      palUv.push(c / palCols, 1 - rt);
      palLiftWeights.push(softVelumT * (1 - Math.pow(Math.abs(ct), 2.2) * 0.55));
      palFaucialWeights.push(softVelumT * Math.sign(ct) * Math.abs(ct));

      if (rt < 0.55) tmpC.copy(palC1).lerp(palC2, rt / 0.55);
      else tmpC.copy(palC2).lerp(palC3, (rt - 0.55) / 0.45);
      tmpC.multiplyScalar(0.84 + 0.16 * (1 - Math.abs(ct)));
      palCol.push(Math.round(tmpC.r * 255), Math.round(tmpC.g * 255), Math.round(tmpC.b * 255));
    }
  }
  // Wind (a, b, a+1) so surface normals point downward (-Y) directly into the mouth cavity
  for (let r = 0; r < palRows; r++) {
    for (let c = 0; c < palCols; c++) {
      const a = r * (palCols + 1) + c;
      const b = a + palCols + 1;
      palIdx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const palateGeo = new THREE.BufferGeometry();
  palateGeo.setAttribute('position', new THREE.Float32BufferAttribute(palPos, 3));
  palateGeo.setAttribute('uv', new THREE.Float32BufferAttribute(palUv, 2));
  palateGeo.setAttribute('color', new THREE.Uint8BufferAttribute(palCol, 3, true));
  palateGeo.setIndex(palIdx);
  palateGeo.computeVertexNormals();
  geometries.push(palateGeo);
  const palateMesh = new THREE.Mesh(palateGeo, palatePack.material);
  palateMesh.name = 'palate_and_fauces';
  group.add(palateMesh);

  // -------------------------------------------------------------------------
  // 2. Sculpted Watertight Animated Uvula (`uvula`)
  // -------------------------------------------------------------------------
  const uvSegR = 16;
  const uvSegH = 12;
  const uvPos: number[] = [];
  const uvUv: number[] = [];
  const uvCol: number[] = [];
  const uvIdx: number[] = [];
  const uvulaLen = 0.0152;
  const uvulaBaseY = palRoofY - 0.0042;
  const uvulaBaseZ = palBackZ + 0.0068;

  for (let h = 0; h < uvSegH; h++) {
    const t = h / uvSegH; // 0 = root ring .. <1 = rounded distal ring
    const profileR =
      t < 0.08
        ? 0.0028
        : t < 0.3
          ? THREE.MathUtils.lerp(0.0028, 0.002, (t - 0.08) / 0.22)
          : Math.sin(Math.pow((t - 0.18) / 0.82, 0.82) * Math.PI * 0.96) * 0.0033;
    const rad = Math.max(0.0007, profileR);
    const yLocal = -t * uvulaLen;
    const zCurve = Math.sin(t * Math.PI * 0.5) * 0.0012;

    for (let s = 0; s < uvSegR; s++) {
      const ang = (s / uvSegR) * Math.PI * 2;
      uvPos.push(Math.cos(ang) * rad, yLocal, Math.sin(ang) * rad * 0.85 + zCurve);
      uvUv.push(s / uvSegR, 1 - t);
      tmpC.copy(palC2).lerp(new THREE.Color('#c9707a'), t * 0.55);
      uvCol.push(Math.round(tmpC.r * 255), Math.round(tmpC.g * 255), Math.round(tmpC.b * 255));
    }
  }
  for (let h = 0; h < uvSegH - 1; h++) {
    for (let s = 0; s < uvSegR; s++) {
      const next = (s + 1) % uvSegR;
      const a = h * uvSegR + s;
      const aNext = h * uvSegR + next;
      const b = (h + 1) * uvSegR + s;
      const bNext = (h + 1) * uvSegR + next;
      uvIdx.push(a, aNext, b, aNext, bNext, b);
    }
  }
  // Closed dorsal root cap & closed rounded tip apex (0 boundary edges)
  const uvRootCenter = uvPos.length / 3;
  uvPos.push(0, 0, 0);
  uvUv.push(0.5, 1);
  uvCol.push(Math.round(palC2.r * 255), Math.round(palC2.g * 255), Math.round(palC2.b * 255));
  for (let s = 0; s < uvSegR; s++) {
    const next = (s + 1) % uvSegR;
    uvIdx.push(uvRootCenter, next, s);
  }
  const uvTipCenter = uvPos.length / 3;
  uvPos.push(0, -uvulaLen, 0.0012);
  uvUv.push(0.5, 0);
  tmpC.copy(palC2).lerp(new THREE.Color('#c9707a'), 0.55);
  uvCol.push(Math.round(tmpC.r * 255), Math.round(tmpC.g * 255), Math.round(tmpC.b * 255));
  const uvLastRing = (uvSegH - 1) * uvSegR;
  for (let s = 0; s < uvSegR; s++) {
    const next = (s + 1) % uvSegR;
    uvIdx.push(uvTipCenter, uvLastRing + s, uvLastRing + next);
  }

  const uvulaGeo = new THREE.BufferGeometry();
  uvulaGeo.setAttribute('position', new THREE.Float32BufferAttribute(uvPos, 3));
  uvulaGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvUv, 2));
  uvulaGeo.setAttribute('color', new THREE.Uint8BufferAttribute(uvCol, 3, true));
  uvulaGeo.setIndex(uvIdx);
  uvulaGeo.computeVertexNormals();
  geometries.push(uvulaGeo);
  const uvulaMesh = new THREE.Mesh(uvulaGeo, palatePack.material);
  uvulaMesh.name = 'uvula';
  uvulaMesh.position.set(0, uvulaBaseY, uvulaBaseZ);
  group.add(uvulaMesh);

  // -------------------------------------------------------------------------
  // 3. Expandable pharyngeal lumen with inward-facing triangles.
  const thRadial = 28;
  const thRings = 16;
  const thPos: number[] = [];
  const thUv: number[] = [];
  const thCol: number[] = [];
  const thIdx: number[] = [];
  const thBaseRadii: [number, number][] = [];

  const path = createThroatPath(opts.head, opts.neck, opts.chest, palRoofY + 0.009, palBackZ - 0.001, ev.scaleXZ, thRings, thRadial);

  const thC0 = new THREE.Color('#581925');
  const thC1 = new THREE.Color('#2c0811');
  const thC2 = new THREE.Color('#120207');

  for (let r = 0; r < thRings; r++) {
    const t = r / (thRings - 1);
    const rx = THREE.MathUtils.lerp(Math.min(safeRx * 0.9, Math.max(0.019, ol.oralRearRx * 0.96)), 0.0115, Math.pow(t, 0.85));
    const ry = THREE.MathUtils.lerp(Math.min(safeRz * 0.72, clamp(ol.oralRearRy * 0.42, 0.0115, 0.0145)), 0.0102, Math.pow(t, 0.85));
    thBaseRadii.push([rx, ry]);
  }

  for (let r = 0; r < thRings; r++) {
    const t = r / (thRings - 1);
    const [rx, ry] = thBaseRadii[r]!;
    for (let s = 0; s < thRadial; s++) {
      const ang = (s / thRadial) * Math.PI * 2;
      const cs = Math.cos(ang);
      const sn = Math.sin(ang);
      const v = path.point(r, cs * rx, sn * ry);
      thPos.push(v.x, v.y, v.z);
      thUv.push(s / thRadial, 0.45 * (1 - t));
      if (t < 0.45) tmpC.copy(thC0).lerp(thC1, t / 0.45);
      else tmpC.copy(thC1).lerp(thC2, (t - 0.45) / 0.55);
      thCol.push(Math.round(tmpC.r * 255), Math.round(tmpC.g * 255), Math.round(tmpC.b * 255));
    }
  }
  for (let r = 0; r < thRings - 1; r++) {
    for (let s = 0; s < thRadial; s++) {
      const next = (s + 1) % thRadial;
      const a = r * thRadial + s;
      const b = r * thRadial + next;
      const c = (r + 1) * thRadial + s;
      const d = (r + 1) * thRadial + next;
      // (+T) x (+N2) = -N1 (strictly inward into throat lumen)
      thIdx.push(a, c, b, b, c, d);
    }
  }
  // Closed top nasopharyngeal dome cap (r=0) pointing down into lumen (-Y)
  const thTopCapIdx = thPos.length / 3;
  thPos.push(...path.point(0, 0, 0, -0.004).toArray());
  thUv.push(0.5, 0.45);
  thCol.push(Math.round(thC0.r * 255), Math.round(thC0.g * 255), Math.round(thC0.b * 255));
  // Closed deep bottom lumen shadow cap pointing up into throat (-T)
  const thCapIdx = thPos.length / 3;
  thPos.push(...path.point(thRings - 1, 0, 0, 0.004).toArray());
  thUv.push(0.5, 0);
  thCol.push(14, 3, 7);
  const lastRingStart = (thRings - 1) * thRadial;
  for (let s = 0; s < thRadial; s++) {
    thIdx.push(thCapIdx, lastRingStart + ((s + 1) % thRadial), lastRingStart + s);
  }

  const openThroatCount = thIdx.length;
  for (let s = 0; s < thRadial; s++) {
    thIdx.push(thTopCapIdx, s, (s + 1) % thRadial);
  }

  const throatGeo = new THREE.BufferGeometry();
  throatGeo.setAttribute('position', new THREE.Float32BufferAttribute(thPos, 3));
  throatGeo.setAttribute('uv', new THREE.Float32BufferAttribute(thUv, 2));
  throatGeo.setAttribute('color', new THREE.Uint8BufferAttribute(thCol, 3, true));
  throatGeo.setIndex(thIdx);
  throatGeo.computeVertexNormals();
  geometries.push(throatGeo);
  // Use one pigment gradient. The palate atlas already contains a deep
  // shadow that otherwise multiplies the lining almost to black.
  const throatMat = createMouthCavityMaterial();
  throatMat.userData.oralLining = true;
  palatePack.material.userData.oralLining = true;
  materials.push(throatMat);
  const wall = new THREE.Vector3();
  const nextWall = new THREE.Vector3();
  const throatMesh = new THREE.Mesh(throatGeo, throatMat);
  throatMesh.name = 'pharynx_throat';
  group.add(throatMesh);

  // -------------------------------------------------------------------------
  // 3b. Continuous Watertight Inner-Cheek Buccal & Floor Chamber (`buccal_chamber`)
  //     Clamped strictly inside evaluated head_skin exterior Z across |x| so zero cheek protrusion occurs
  // -------------------------------------------------------------------------
  const CH_BINS = 30;
  const CH_BIN_W = 0.002;
  const skinMaxZByBin = new Float32Array(CH_BINS).fill(-Infinity);
  const yCheekLo = loMetrics.gumY - 0.032;
  const yCheekHi = upMetrics.gumY + 0.022;
  for (let i = 0; i < ev.asset.headSrc.length; i++) {
    const vi = ev.asset.headSrc[i]! * 3;
    const x = ev.bodyPos[vi]! - headJoint.x;
    const y = ev.bodyPos[vi + 1]! - headJoint.y;
    const z = ev.bodyPos[vi + 2]! - headJoint.z;
    if (z > 0.025 && y >= yCheekLo && y <= yCheekHi) {
      const bin = Math.min(CH_BINS - 1, Math.floor(Math.abs(x) / CH_BIN_W));
      if (z > skinMaxZByBin[bin]!) skinMaxZByBin[bin] = z;
    }
  }
  for (let b = 0; b < CH_BINS; b++) {
    if (Number.isFinite(skinMaxZByBin[b]!)) continue;
    let lVal = -Infinity;
    let rVal = -Infinity;
    for (let l = b - 1; l >= 0; l--)
      if (Number.isFinite(skinMaxZByBin[l]!)) {
        lVal = skinMaxZByBin[l]!;
        break;
      }
    for (let r = b + 1; r < CH_BINS; r++)
      if (Number.isFinite(skinMaxZByBin[r]!)) {
        rVal = skinMaxZByBin[r]!;
        break;
      }
    skinMaxZByBin[b] =
      Number.isFinite(lVal) && Number.isFinite(rVal)
        ? (lVal + rVal) * 0.5
        : Number.isFinite(lVal)
          ? lVal
          : Number.isFinite(rVal)
            ? rVal
            : upMetrics.frontZ;
  }
  const safeCheekZ = (absX: number): number => {
    const f = clamp(absX / CH_BIN_W, 0, CH_BINS - 1.001);
    const b0 = Math.floor(f);
    const zSurf = THREE.MathUtils.lerp(skinMaxZByBin[b0]!, skinMaxZByBin[Math.min(CH_BINS - 1, b0 + 1)]!, f - b0);
    return zSurf - 0.0062;
  };

  const bcRadial = thRadial;
  const bcRings = 12;
  const bcPos: number[] = [];
  const bcUv: number[] = [];
  const bcCol: number[] = [];
  const bcIdx: number[] = [];

  // Start behind the upper incisors, leaving room for the lip corners
  // to draw in at maximum aperture.
  const bcFrontZ = ev.jawExtension ? palFrontZ : upMetrics.frontZ - 0.002;
  const bcBackZ = palBackZ - 0.003;
  const bcTopY = palRoofY + 0.001;
  const bcRestBotY = loMetrics.gumY - 0.0035;
  const bcCFront = new THREE.Color('#a3515c');
  const bcCMid = new THREE.Color('#7f2e3c');
  const bcCBack = new THREE.Color('#531522');

  for (let r = 0; r < bcRings; r++) {
    const t = r / (bcRings - 1);
    const zBase = THREE.MathUtils.lerp(bcFrontZ, bcBackZ, t);
    const rx = THREE.MathUtils.lerp(
      upMetrics.halfWidth * 0.96 + Math.sin(t * Math.PI) * 0.0042,
      Math.min(safeRx * 0.94, Math.max(0.0195, ol.oralRearRx + 0.002)),
      Math.pow(t, 0.9),
    );
    const topY = THREE.MathUtils.lerp(bcTopY, palRoofY + 0.001, Math.pow(t, 1.2));
    for (let s = 0; s < bcRadial; s++) {
      const ang = (s / bcRadial) * Math.PI * 2;
      const cs = Math.cos(ang);
      const sn = Math.sin(ang); // -1 = palate roof, +1 = floor of mouth (using T=(0,0,-1), N2=(0,-1,0))
      const vx = cs * rx;
      const vy = sn < 0 ? THREE.MathUtils.lerp(upMetrics.biteY, topY, -sn) : THREE.MathUtils.lerp(upMetrics.biteY, bcRestBotY, sn);
      const cornerCurve = cs * cs * (1 - t) * 0.015;
      const vz = Math.min(zBase - cornerCurve, safeCheekZ(Math.abs(vx)));
      bcPos.push(vx, vy, vz);
      bcUv.push(s / bcRadial, 1 - t * 0.65);
      if (t < 0.55) tmpC.copy(bcCFront).lerp(bcCMid, t / 0.55);
      else tmpC.copy(bcCMid).lerp(bcCBack, (t - 0.55) / 0.45);
      bcCol.push(Math.round(tmpC.r * 255), Math.round(tmpC.g * 255), Math.round(tmpC.b * 255));
    }
  }
  for (let r = 0; r < bcRings - 1; r++) {
    for (let s = 0; s < bcRadial; s++) {
      const next = (s + 1) % bcRadial;
      const a = r * bcRadial + s;
      const b = r * bcRadial + next;
      const c = (r + 1) * bcRadial + s;
      const d = (r + 1) * bcRadial + next;
      bcIdx.push(a, c, b, b, c, d);
    }
  }
  const buccalGeo = new THREE.BufferGeometry();
  buccalGeo.setAttribute('position', new THREE.Float32BufferAttribute(bcPos, 3));
  buccalGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bcUv, 2));
  buccalGeo.setAttribute('color', new THREE.Uint8BufferAttribute(bcCol, 3, true));
  buccalGeo.setIndex(bcIdx);
  buccalGeo.computeVertexNormals();
  geometries.push(buccalGeo);
  const buccalMesh = new THREE.Mesh(buccalGeo, palatePack.material);
  buccalMesh.name = 'buccal_chamber';
  group.add(buccalMesh);

  // -------------------------------------------------------------------------
  // 4. Lower Jaw Pivot (`lowerOralPivot` around evaluated TMJ hinge) + Teeth & Closed-Loft Tongue
  // -------------------------------------------------------------------------
  const { headMorph } = resolveBodyPlanDescriptor(pal);
  const fangLength = (headMorph === 'vampire' ? 0.0068 : headMorph === 'ghoul' ? 0.0054 : headMorph === 'werewolf' ? 0.0062 : 0) * ev.headSize;
  const upperSlots: ToothBandSlot[] = [];
  const lowerSlots: ToothBandSlot[] = [];
  const upperArchGroup = buildDentalArchMeshes(chart, upMetrics, false, enamelMat, gumMat, geometries, materials, fangLength, upperSlots);
  group.add(upperArchGroup);

  const lowerOralPivot = new THREE.Group();
  lowerOralPivot.name = 'lower_oral_pivot';
  lowerOralPivot.position.copy(tmjLocal);
  group.add(lowerOralPivot);

  const lowerArchGroup = buildDentalArchMeshes(chart, loMetrics, true, enamelMat, gumMat, geometries, materials, fangLength, lowerSlots);
  lowerArchGroup.position.copy(tmjLocal).negate();
  lowerOralPivot.add(lowerArchGroup);

  // A painted face draws the teeth as one band per arch: a ribbon along the arch, from inside the gum to the biting
  // edge, behind the tooth fronts. The teeth themselves are unchanged.
  const toothBand = (slots: ToothBandSlot[], m: ArchMetrics, isLower: boolean) => {
    const dir = isLower ? 1 : -1;
    const crown = Math.max(0.0072, Math.abs(m.biteY - m.gumY));
    // 0.8 mm toward the lips: in front of the tongue's edge (which rests on the lower teeth), behind any braces.
    const sample = (s: number) => {
      const p = sampleArchPoint(s, m);
      return { x: p.x + Math.sin(p.yaw) * 0.0008, z: p.z + Math.cos(p.yaw) * 0.0008 };
    };
    const geo = buildToothBandGeometry(slots, sample, m.gumY - dir * 0.0015, m.gumY + dir * crown * 1.1);
    geometries.push(geo);
    const band = new THREE.Mesh(geo);
    band.name = isLower ? 'teeth_band_lower' : 'teeth_band_upper';
    band.visible = false;
    (isLower ? lowerArchGroup : upperArchGroup).add(band);
    return band;
  };
  const upperBand = opts.drawn ? toothBand(upperSlots, upMetrics, false) : null;
  const lowerBand = opts.drawn ? toothBand(lowerSlots, loMetrics, true) : null;

  // Watertight Closed Radial-Loft Tongue Mesh (22 radial x 28 rings + closed base & tip poles).
  const tgRadial = 22;
  const tgRings = 28;
  const tgPos: number[] = [];
  const tgBase: number[] = [];
  const tgUv: number[] = [];
  const tgCol: number[] = [];
  const tgIdx: number[] = [];
  const tgVt: number[] = [];
  const tgAng: number[] = [];

  const tgBaseY = loMetrics.gumY + 0.0022;
  const tgHeight = Math.max(0.0076, Math.abs(loMetrics.biteY - loMetrics.gumY) * 0.92);
  const tgSafeHalfW = loMetrics.halfWidth * 0.6;
  const tgTopCol = new THREE.Color('#df999f');
  const tgSideCol = new THREE.Color('#b8606a');
  const tgUnderCol = new THREE.Color('#8e3d49');
  const archFrontZ = loMetrics.frontZ - 0.008;

  const sampleLowerArchInnerProfile = (z: number): number => {
    if (z <= loMetrics.backZ) return loMetrics.halfWidth * 0.42;
    if (z >= loMetrics.frontZ) return loMetrics.halfWidth * 0.52;
    let lo = 0;
    let hi = 0.89;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) * 0.5;
      if (sampleArchPoint(mid, loMetrics).z > z) lo = mid;
      else hi = mid;
    }
    const pt = sampleArchPoint((lo + hi) * 0.5, loMetrics);
    return Math.max(0.005, Math.abs(pt.x) - loMetrics.halfWidth * 0.16);
  };
  const incisalFloorLocalY = loMetrics.biteY - tmjLocal.y + 0.0016;
  const enforceLowerArchClearance = (lx: number, ly: number, lz: number): [number, number, number] => {
    const headZ = lz + tmjLocal.z;
    let x = lx;
    let y = ly;
    if (headZ > loMetrics.backZ - 0.002 && headZ < archFrontZ) {
      const halfWidth = sampleLowerArchInnerProfile(headZ) - 0.0018;
      x = clamp(lx + tmjLocal.x, -halfWidth, halfWidth) - tmjLocal.x;
    }
    if (headZ >= archFrontZ) {
      y = Math.max(y, incisalFloorLocalY);
    }
    return [x, y, lz];
  };

  const evalTongueRingVertex = (vt: number, ang: number): [number, number, number] => {
    const z = THREE.MathUtils.lerp(tgBackZ + 0.002, tgFrontZ, vt);
    const wEnv = vt > 0.45 ? Math.sqrt(Math.max(0, 1 - Math.pow((vt - 0.45) / 0.55, 2))) : 0.88 + (vt / 0.45) * 0.12;
    const hEnv = Math.max(vt < 0.5 ? 0.42 : 0, Math.sin(Math.pow(clamp(vt, 0.01, 0.999), 0.72) * Math.PI));
    const cs = Math.cos(ang);
    const sn = Math.sin(ang); // +1 = dorsal surface, -1 = ventral underside
    const x = cs * tgSafeHalfW * wEnv;
    const archCrown = Math.sin(vt * Math.PI * 0.85) * 0.0036;
    const sulcus = sn > 0 ? Math.exp(-(cs * cs) / 0.24) * 0.0011 * Math.sin(vt * Math.PI) * sn : 0;
    const frenulum =
      sn < 0
        ? THREE.MathUtils.smoothstep(vt, 0.32, 0.52) * (1 - THREE.MathUtils.smoothstep(vt, 0.68, 0.88)) * Math.exp(-(cs * cs) / 0.06) * 0.0014 * -sn
        : 0;
    const midY = tgBaseY + (1 - vt) * -0.0015 + (vt > 0.75 ? -0.001 * ((vt - 0.75) / 0.25) : 0);
    const y =
      midY +
      (sn >= 0 ? sn * (tgHeight * 0.58 * Math.max(0.18, hEnv) + archCrown) - sulcus : sn * (tgHeight * 0.32 * Math.max(0.18, hEnv)) - frenulum);
    const ringMinOffset = -tgHeight * 0.32 * Math.max(0.18, hEnv);
    const ringVentralY = midY - tmjLocal.y + ringMinOffset;
    const zBlend = THREE.MathUtils.smoothstep(z, archFrontZ - 0.004, archFrontZ + 0.002);
    const ringLift = Math.max(0, incisalFloorLocalY - ringVentralY) * zBlend;
    return enforceLowerArchClearance(x - tmjLocal.x, y - tmjLocal.y + ringLift, z - tmjLocal.z);
  };

  for (let r = 0; r < tgRings; r++) {
    const vt = 0.04 + (r / (tgRings - 1)) * 0.93; // 0.04 .. 0.97 interior rings
    for (let s = 0; s < tgRadial; s++) {
      const ang = (s / tgRadial) * Math.PI * 2;
      const [lx, ly, lz] = evalTongueRingVertex(vt, ang);
      const sn = Math.sin(ang);
      tgPos.push(lx, ly, lz);
      tgBase.push(lx, ly, lz);
      tgUv.push(Math.cos(ang) * 0.5 + 0.5, vt);
      tgVt.push(vt);
      tgAng.push(ang);

      if (sn >= 0) {
        tmpC
          .copy(tgSideCol)
          .lerp(tgTopCol, sn * 0.85)
          .multiplyScalar(0.75 + 0.25 * vt);
      } else {
        tmpC
          .copy(tgSideCol)
          .lerp(tgUnderCol, -sn * 0.88)
          .multiplyScalar(0.78 + 0.22 * vt);
      }
      tgCol.push(Math.round(tmpC.r * 255), Math.round(tmpC.g * 255), Math.round(tmpC.b * 255));
    }
  }
  for (let r = 0; r < tgRings - 1; r++) {
    for (let s = 0; s < tgRadial; s++) {
      const next = (s + 1) % tgRadial;
      const a = r * tgRadial + s;
      const b = r * tgRadial + next;
      const c = (r + 1) * tgRadial + s;
      const d = (r + 1) * tgRadial + next;
      // Frame N1=+X, N2=+Y, T=+Z => (+N2) x (+T) = +N1 (outward!)
      tgIdx.push(a, b, c, b, d, c);
    }
  }
  // Posterior base pole (vt=0) and anterior rounded tip apex pole (vt=1)
  const tgBasePole = tgPos.length / 3;
  const [, by, bz] = evalTongueRingVertex(0.0, 0);
  const bx = -tmjLocal.x;
  tgPos.push(bx, by, bz);
  tgBase.push(bx, by, bz);
  tgUv.push(0.5, 0);
  tgVt.push(0);
  tgAng.push(0);
  tgCol.push(Math.round(tgUnderCol.r * 210), Math.round(tgUnderCol.g * 210), Math.round(tgUnderCol.b * 210));
  for (let s = 0; s < tgRadial; s++) {
    tgIdx.push(tgBasePole, (s + 1) % tgRadial, s);
  }

  const tgTipPole = tgPos.length / 3;
  const [, ty, tz] = evalTongueRingVertex(1.0, 0);
  const tx = -tmjLocal.x;
  tgPos.push(tx, ty, tz);
  tgBase.push(tx, ty, tz);
  tgUv.push(0.5, 1);
  tgVt.push(1);
  tgAng.push(Math.PI * 0.5);
  tgCol.push(Math.round(tgTopCol.r * 245), Math.round(tgTopCol.g * 245), Math.round(tgTopCol.b * 245));
  const tgLastRing = (tgRings - 1) * tgRadial;
  for (let s = 0; s < tgRadial; s++) {
    tgIdx.push(tgTipPole, tgLastRing + s, tgLastRing + ((s + 1) % tgRadial));
  }

  const tongueGeo = new THREE.BufferGeometry();
  tongueGeo.setAttribute('position', new THREE.Float32BufferAttribute(tgPos, 3));
  tongueGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tgUv, 2));
  tongueGeo.setAttribute('color', new THREE.Uint8BufferAttribute(tgCol, 3, true));
  tongueGeo.setIndex(tgIdx);
  tongueGeo.computeVertexNormals();
  geometries.push(tongueGeo);

  const tongueMesh = new THREE.Mesh(tongueGeo, tonguePack.material);
  tongueMesh.name = 'tongue';
  let hideBaseTongue = false;
  lowerOralPivot.add(tongueMesh);

  const chewingGum =
    pal.bubbleGum === 'chew' || (pal.bubbleGum && pal.bubbleGum !== 'off' && pal.gumChew && pal.gumChew !== 'off')
      ? new THREE.Mesh(
          new THREE.SphereGeometry(1, 22, 14),
          new THREE.MeshPhysicalMaterial({ color: pal.gumColor ?? DEFAULT_GUM_COLOR, roughness: 0.32, clearcoat: 0.7 }),
        )
      : undefined;
  if (chewingGum) {
    chewingGum.name = 'chewing_gum';
    chewingGum.visible = false;
    geometries.push(chewingGum.geometry);
    materials.push(chewingGum.material);
    lowerOralPivot.add(chewingGum);
  }

  // Subtle translucent wet contact bridge between lower lip/tongue tip and prop surface
  const salivaGeo = new THREE.CylinderGeometry(0.0011, 0.0016, 0.01, 10, 4);
  salivaGeo.rotateX(Math.PI * 0.5);
  const salivaMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#fff5f7'),
    roughness: 0.06,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  geometries.push(salivaGeo);
  materials.push(salivaMat);
  const salivaBridgeMesh = new THREE.Mesh(salivaGeo, salivaMat);
  salivaBridgeMesh.name = 'saliva_bridge';
  salivaBridgeMesh.userData.isNonStructural = true;
  salivaBridgeMesh.visible = false;
  group.add(salivaBridgeMesh);

  // -------------------------------------------------------------------------
  // 5. Animation State & Live Deformation Controller
  // -------------------------------------------------------------------------
  const state = {
    mode: (pal.oralState?.mode ?? (pal.speaking ? 'speaking' : 'auto')) as OralAnimationMode,
    action: (pal.oralState?.action ?? pal.oralState?.mode ?? (pal.speaking ? 'speaking' : 'auto')) as OralActionId,
    actionSpeed: pal.oralState?.actionSpeed ?? 1,
    actionIntensity: pal.oralState?.actionIntensity ?? 0.85,
    lickStyle: (pal.oralState?.lickStyle ?? 'upward-sweep') as LickStyleId,
    motionDriver: (pal.oralState?.motionDriver ?? 'both') as OralMotionDriver,
    wetness: pal.oralState?.wetness ?? -1,
    salivaBridge: pal.oralState?.salivaBridge ?? false,
    naturalRhythm: pal.oralState?.naturalRhythm ?? false,
    jawOpen: pal.oralState?.jawOpen ?? -1,
    lipOpen: pal.oralState?.lipOpen ?? -1,
    lipPurse: pal.oralState?.lipPurse ?? 0,
    lipRoll: pal.oralState?.lipRoll ?? 0,
    cheekPuff: pal.oralState?.cheekPuff ?? 0,
    strawDiameterMm: pal.oralState?.strawDiameterMm ?? 0,
    popsicleMode: pal.oralState?.popsicleMode ?? ('none' as 'none' | 'lick' | 'suck'),
    throatExpansion: pal.oralState?.throatExpansion ?? -1,
    tongueOut: pal.oralState?.tongueOut ?? -1,
    tongueLift: pal.oralState?.tongueLift ?? 0,
    tongueLateral: pal.oralState?.tongueLateral ?? 0,
    tongueGroove: pal.oralState?.tongueGroove ?? 0,
    tongueTipCurl: pal.oralState?.tongueTipCurl ?? 0,
    speechText: pal.oralState?.speechText ?? '',
    swallowTrigger: pal.oralState?.swallowTrigger ?? 0,
    prop: {
      kind: pal.oralState?.prop?.kind ?? 'none',
      diameterMm: pal.oralState?.prop?.diameterMm ?? 14,
      aspectRatio: pal.oralState?.prop?.aspectRatio ?? 1,
      lengthMm: pal.oralState?.prop?.lengthMm ?? 110,
      insertionDepthMm: pal.oralState?.prop?.insertionDepthMm ?? 14,
      pitchDeg: pal.oralState?.prop?.pitchDeg ?? 0,
      yawDeg: pal.oralState?.prop?.yawDeg ?? 0,
      animateMotion: pal.oralState?.prop?.animateMotion ?? false,
      handHeld: pal.oralState?.prop?.handHeld ?? true,
    } as ResolvedOralProp,
  };

  let visemeTimeline: VisemeTimeline = textToVisemeTimeline(state.speechText);
  let curAction = 'auto';
  let curJaw = 0;
  let curThroatExp = 0;
  let curTongueOut = 0;
  let curTongueLift = 0;
  let curTongueLateral = 0;
  let curTongueGroove = 0;
  let curTongueTipCurl = 0;
  let curLipPurse = 0;
  let curLipRoll = 0;
  let curCheekPuff = 0;
  let lastSwallowTrigger = state.swallowTrigger;
  let curContactFlatten = 0;
  let curWetness = 0.35;
  let actionStartElapsed = -1;
  let swallowTimer = -1;
  let scheduledSwallow: 'idle' | 'sip' | null = null;
  let nextIdleSwallowAt = 11.5;
  let curThroatRadiusMm = thBaseRadii[3]![0] * 1000;
  let curUvulaZ = uvulaBaseZ;
  let curTongueMidZ = (tgBackZ + tgFrontZ) * 0.5;
  let curTongueMinLateralClearanceMm = 0;
  let curTongueMinIncisalClearanceMm = 0;
  const effTipPos = new THREE.Vector3();
  const effPrevTipPos = new THREE.Vector3();
  const effTipNorm = new THREE.Vector3(0, 0, 1);
  const effTipVel = new THREE.Vector3();
  let effHasPrev = false;

  const setOralState = (next: Partial<OralAnimationInput>) => {
    const previousAction = state.action;
    if (next.mode !== undefined) {
      state.mode = next.mode;
      if (next.action === undefined) state.action = next.mode;
    }
    if (next.action !== undefined) {
      state.action = next.action;
      if (
        next.action === 'auto' ||
        next.action === 'rest' ||
        next.action === 'speaking' ||
        next.action === 'yawn' ||
        next.action === 'wide-open' ||
        next.action === 'swallow'
      ) {
        state.mode = next.action;
      }
    }
    if (next.actionSpeed !== undefined) state.actionSpeed = clamp(next.actionSpeed, 0.25, 2.5);
    if (next.actionIntensity !== undefined) state.actionIntensity = clamp(next.actionIntensity, 0, 1);
    if (
      previousAction !== state.action ||
      (next.lickStyle !== undefined && next.lickStyle !== state.lickStyle) ||
      (next.popsicleMode !== undefined && next.popsicleMode !== state.popsicleMode)
    )
      actionStartElapsed = -1;
    if (next.lickStyle !== undefined) state.lickStyle = next.lickStyle;
    if (next.motionDriver !== undefined) state.motionDriver = next.motionDriver;
    if (next.wetness !== undefined) state.wetness = next.wetness;
    if (next.salivaBridge !== undefined) state.salivaBridge = next.salivaBridge;
    if (next.naturalRhythm !== undefined) state.naturalRhythm = next.naturalRhythm;
    if (next.jawOpen !== undefined) state.jawOpen = next.jawOpen;
    if (next.lipOpen !== undefined) state.lipOpen = next.lipOpen;
    if (next.lipPurse !== undefined) state.lipPurse = next.lipPurse;
    if (next.lipRoll !== undefined) state.lipRoll = next.lipRoll;
    if (next.cheekPuff !== undefined) state.cheekPuff = next.cheekPuff;
    if (next.strawDiameterMm !== undefined) state.strawDiameterMm = next.strawDiameterMm;
    if (next.popsicleMode !== undefined) state.popsicleMode = next.popsicleMode;
    if (next.throatExpansion !== undefined) state.throatExpansion = next.throatExpansion;
    if (next.tongueOut !== undefined) state.tongueOut = next.tongueOut;
    if (next.tongueLift !== undefined) state.tongueLift = next.tongueLift;
    if (next.tongueLateral !== undefined) state.tongueLateral = next.tongueLateral;
    if (next.tongueGroove !== undefined) state.tongueGroove = next.tongueGroove;
    if (next.tongueTipCurl !== undefined) state.tongueTipCurl = next.tongueTipCurl;
    if (next.speechText !== undefined && next.speechText !== state.speechText) {
      state.speechText = next.speechText;
      visemeTimeline = textToVisemeTimeline(state.speechText);
    }
    if (next.prop !== undefined) {
      state.prop = {
        ...state.prop,
        ...next.prop,
      };
    }
    if (next.swallowTrigger !== undefined && next.swallowTrigger !== lastSwallowTrigger) {
      lastSwallowTrigger = next.swallowTrigger;
      scheduledSwallow = null;
      swallowTimer = 0;
    }
    if (next.mode === 'swallow' || next.action === 'swallow') {
      scheduledSwallow = null;
      swallowTimer = 0;
    }
  };

  const drawnMouth =
    upperBand && lowerBand
      ? createDrawnMouth({
          group,
          upperBand,
          lowerBand,
          lowerGumY: loMetrics.gumY,
        })
      : null;
  if (drawnMouth) materials.push(...drawnMouth.materials);

  /** The tongue has been given its shape once. */
  let tongueShaped = false;
  const update = (dtSeconds: number, elapsedSeconds: number, ctx: OralUpdateContext): OralFrameResult => {
    const dt = clamp(dtSeconds, 0, 0.1);
    const speed = clamp(state.actionSpeed, 0.25, 2.5);
    const intensity = clamp(state.actionIntensity, 0, 1);
    const effectiveAction: OralActionId =
      state.popsicleMode === 'lick'
        ? 'lick'
        : state.popsicleMode === 'suck'
          ? 'suck'
          : state.action === 'auto' && ctx.speaking
            ? 'speaking'
            : state.action === 'auto' && state.mode !== 'auto'
              ? state.mode
              : state.action;
    const mode =
      effectiveAction === 'speaking' ||
      effectiveAction === 'yawn' ||
      effectiveAction === 'wide-open' ||
      effectiveAction === 'rest' ||
      effectiveAction === 'swallow'
        ? effectiveAction
        : state.mode;

    // A scheduled idle or sip swallow must yield if a new action
    // arrives mid-cycle. Explicit swallows still own their full gesture.
    const idleAllowed = !ctx.spit && !ctx.gum && effectiveAction === 'auto' && state.jawOpen < 0 && state.lipOpen < 0 && ctx.baseJawOpen < 0.25;
    if ((scheduledSwallow === 'idle' && !idleAllowed) || (scheduledSwallow === 'sip' && effectiveAction !== 'sip')) {
      swallowTimer = -1;
      scheduledSwallow = null;
    }
    if (idleAllowed && swallowTimer < 0 && elapsedSeconds >= nextIdleSwallowAt) {
      scheduledSwallow = 'idle';
      swallowTimer = 0;
      nextIdleSwallowAt = elapsedSeconds + 13.5;
    }

    let swallowPhase = -1;
    if (swallowTimer >= 0) {
      swallowTimer += dt * speed;
      if (swallowTimer <= 1.15) swallowPhase = swallowTimer / 1.15;
      else {
        swallowTimer = -1;
        scheduledSwallow = null;
        if (state.mode === 'swallow') state.mode = 'auto';
        if (state.action === 'swallow') state.action = 'auto';
      }
    }

    if (actionStartElapsed < 0) actionStartElapsed = elapsedSeconds;
    const tScaled = elapsedSeconds * speed;
    const tAction = Math.max(0, elapsedSeconds - actionStartElapsed) * speed;
    const rhythmDrift = state.naturalRhythm ? Math.sin(tAction * 0.43) * 0.25 + Math.cos(tAction * 0.19) * 0.14 : 0;
    const tMod = tAction + 0.22 + rhythmDrift;
    const buildUp = state.naturalRhythm ? clamp(0.76 + Math.min(0.38, elapsedSeconds * 0.016), 0.76, 1.14) : 1;
    const effIntensity = clamp(intensity * buildUp, 0.1, 1.35);

    const viseme = effectiveAction === 'speaking' ? sampleVisemeTimeline(visemeTimeline, tScaled, true) : null;
    // Keep speech on the audio clock. Voluntary cycles begin at selection.
    // Manual poses, object clearance, swallowing and gum retain priority below.
    const style = pal.motionStyle;
    const gain = motionProfile(style).expressionGain;
    const styled = style === 'natural' || style === 'exaggerated';
    const cycleClock = styled ? tAction : tScaled;
    const yawnWave = 0.5 - 0.5 * Math.cos(cycleClock * 1.25);
    const yawnCurve = effectiveAction === 'yawn' ? Math.pow(gestureProgress(yawnWave, style), 1.35) : 0;

    // Resolve effective prop (unified parametric cylinder/oval, straw, or popsicle)
    const strawDiameterMm = clamp(state.strawDiameterMm, 0, 16);
    const explicitPropActive = state.prop.kind && state.prop.kind !== 'none';
    const effectiveProp: ResolvedOralProp = explicitPropActive
      ? {
          kind: state.prop.kind,
          diameterMm: clamp(state.prop.diameterMm, 3, 38),
          aspectRatio: clamp(state.prop.aspectRatio, 0.3, 1.35),
          lengthMm: clamp(state.prop.lengthMm, 35, 300),
          insertionDepthMm: clamp(state.prop.insertionDepthMm, 0, 240),
          pitchDeg: clamp(state.prop.pitchDeg, -35, 35),
          yawDeg: clamp(state.prop.yawDeg, -35, 35),
          animateMotion: !!state.prop.animateMotion,
          handHeld: state.prop.handHeld !== false,
        }
      : strawDiameterMm > 0
        ? {
            kind: 'straw',
            diameterMm: strawDiameterMm,
            aspectRatio: 1,
            lengthMm: 95,
            insertionDepthMm: 10,
            pitchDeg: 0,
            yawDeg: 0,
            animateMotion: false,
            handHeld: false,
          }
        : state.popsicleMode !== 'none'
          ? {
              kind: 'popsicle',
              diameterMm: state.popsicleMode === 'suck' ? 12 : 16,
              aspectRatio: state.popsicleMode === 'suck' ? 1 : 0.48,
              lengthMm: 85,
              insertionDepthMm: state.popsicleMode === 'suck' ? 12 : 0,
              pitchDeg: 0,
              yawDeg: 0,
              animateMotion: state.popsicleMode === 'suck',
              handHeld: false,
            }
          : {
              kind: 'none',
              diameterMm: 0,
              aspectRatio: 1,
              lengthMm: 0,
              insertionDepthMm: 0,
              pitchDeg: 0,
              yawDeg: 0,
              animateMotion: false,
              handHeld: false,
            };

    const driverScaleHead = state.motionDriver === 'head' ? 1.25 : state.motionDriver === 'hand' ? 0.25 : 0.72;
    const driverScaleHand = state.motionDriver === 'hand' ? 1.2 : state.motionDriver === 'head' ? 0.0 : 0.72;

    let propStrokeOffsetM = 0;
    if (effectiveProp.kind !== 'none' && (effectiveProp.animateMotion || effectiveAction === 'insert-cylinder' || effectiveAction === 'suck')) {
      const pCycle = (((tMod * 0.44) % 1) + 1) % 1;
      const strokeShape =
        pCycle < 0.44
          ? 0.5 - 0.5 * Math.cos((pCycle / 0.44) * Math.PI)
          : pCycle < 0.52
            ? 1
            : pCycle < 0.94
              ? 0.5 + 0.5 * Math.cos(((pCycle - 0.52) / 0.42) * Math.PI)
              : 0;
      const baseDepth = effectiveProp.insertionDepthMm > 0 ? effectiveProp.insertionDepthMm : 14;
      const travelMm = Math.min(24, baseDepth * 0.62) * driverScaleHand;
      propStrokeOffsetM = (strokeShape - 0.45) * travelMm * 0.001;
      if (effectiveProp.animateMotion) {
        effectiveProp.insertionDepthMm = clamp(baseDepth * (0.48 + 0.65 * strokeShape), 0, 240);
      }
    }

    const propContactHeightMm =
      effectiveProp.kind !== 'none' && (effectiveProp.insertionDepthMm > 0 || effectiveProp.kind === 'straw' || state.popsicleMode === 'suck')
        ? effectiveProp.diameterMm * effectiveProp.aspectRatio
        : 0;

    let targetJaw = ctx.baseJawOpen;
    let actionLipOpen = -1;
    let actionLipPurse = 0;
    let actionLipRoll = 0;
    let actionCheekPuff = 0;
    let actionMouthWide = 0;
    let targetThroat = clamp(ctx.baseJawOpen * 0.55, 0, 0.5);
    let targetTongueOut = 0;
    let targetTongueLift = 0;
    let targetTongueLateral = 0;
    let targetTongueGroove = 0;
    let targetTongueTipCurl = 0;
    let targetContactFlatten = 0;

    let headPitchOffset = 0;
    let headYawOffset = 0;
    let headRollOffset = 0;
    let headForwardOffset = 0;
    let reactiveEyeDroop = 0;
    let reactiveEyeClose = 0;
    let reactiveGazeBiasY = 0;
    let reactiveBrowLift = 0;
    let reactiveBrowFurrow = 0;
    let reactiveNostrilFlare = 0;
    let reactiveFlushBoost = 0;

    if (effectiveAction === 'wide-open') {
      targetJaw = Math.max(targetJaw, 0.88);
      targetThroat = 0.65;
      reactiveBrowLift = 0.25;
      reactiveEyeDroop = 0.08;
    } else if (effectiveAction === 'yawn') {
      targetJaw = Math.max(targetJaw, 0.16 + yawnCurve * Math.min(0.84, 0.8 * gain));
      targetThroat = 0.2 + yawnCurve * 0.74;
      actionMouthWide = 0.34 * yawnCurve * gain;
      headPitchOffset = -0.14 * yawnCurve * driverScaleHead * gain;
      reactiveEyeClose = clamp(yawnCurve * 0.82, 0, 1);
      reactiveNostrilFlare = yawnCurve * 0.35;
    } else if (effectiveAction === 'speaking' && viseme) {
      targetJaw = Math.max(targetJaw, viseme.jawOpen * effIntensity);
      actionLipOpen = viseme.lipOpen;
      actionLipPurse = viseme.lipPurse * effIntensity;
      actionLipRoll = viseme.lipRoll * effIntensity;
      actionMouthWide = viseme.lipWide * effIntensity;
      targetThroat = 0.18 + viseme.palateLift * 0.45;
      targetTongueOut = viseme.tongueOut * effIntensity;
      targetTongueLift = viseme.tongueLift * effIntensity;
      targetTongueLateral = viseme.tongueLateral * effIntensity;
      reactiveBrowLift = 0.12 + 0.08 * Math.sin(tScaled * 1.9);
    } else if (effectiveAction === 'rest') {
      targetJaw = 0;
    } else if (effectiveAction === 'lick' || state.popsicleMode === 'lick') {
      const hasPropTarget = effectiveProp.kind !== 'none';
      if (state.lickStyle === 'tip-flicks') {
        const p = (((tMod * 0.88) % 1) + 1) % 1;
        const burst = p < 0.76 ? Math.sin((p / 0.76) * 2 * Math.PI) : 0;
        const flickEnv = p < 0.76 ? Math.pow(Math.max(0, Math.abs(burst)), 0.7) : 0;
        const altSign = p < 0.38 ? -1 : 1;
        targetJaw = Math.max(targetJaw, 0.36 * clamp(effIntensity, 0.5, 1.15));
        actionLipOpen = 0.28 * effIntensity;
        actionLipPurse = 0.18;
        targetTongueOut = clamp((0.36 + 0.64 * flickEnv) * Math.max(0.75, effIntensity), 0, 1);
        targetTongueLift = clamp((-0.12 + 0.88 * flickEnv) * effIntensity, -1, 1);
        targetTongueLateral = altSign * 0.38 * flickEnv * effIntensity;
        targetTongueTipCurl = 0.82 * flickEnv * effIntensity;
        targetTongueGroove = 0.16;
        targetContactFlatten = hasPropTarget ? 0.35 * flickEnv : 0;
        headPitchOffset = -0.045 * flickEnv * driverScaleHead;
        headYawOffset = altSign * 0.025 * flickEnv * driverScaleHead;
        reactiveEyeDroop = 0.18;
        reactiveGazeBiasY = 0.08;
        reactiveFlushBoost = 0.08 * effIntensity;
      } else if (state.lickStyle === 'side-swirl') {
        const p = (((tMod * 0.52) % 1) + 1) % 1;
        const lat = Math.sin(p * Math.PI * 2);
        const arc = 0.5 - 0.5 * Math.cos(p * Math.PI * 2);
        const retract = p > 0.86 ? 1 - (p - 0.86) / 0.14 : 1;
        targetJaw = Math.max(targetJaw, 0.42 * effIntensity);
        actionLipOpen = 0.34 * effIntensity;
        actionLipPurse = 0.14;
        targetTongueOut = clamp((0.46 + 0.54 * arc) * retract * Math.max(0.75, effIntensity), 0, 1);
        targetTongueLift = clamp((-0.15 + 0.82 * Math.pow(arc, 0.85)) * effIntensity, -1, 1);
        targetTongueLateral = lat * 0.78 * effIntensity;
        targetTongueTipCurl = 0.45 * arc * effIntensity;
        targetContactFlatten = hasPropTarget ? 0.65 * arc * retract : 0;
        headRollOffset = lat * 0.06 * driverScaleHead;
        headYawOffset = -lat * 0.045 * driverScaleHead;
        headPitchOffset = (0.04 - 0.08 * arc) * driverScaleHead;
        reactiveEyeDroop = 0.24;
        reactiveGazeBiasY = 0.1;
        reactiveFlushBoost = 0.12 * effIntensity;
      } else if (state.lickStyle === 'lip-lick') {
        const p = (((tMod * 0.48) % 1) + 1) % 1;
        const traceW = p < 0.76 ? Math.sin((p / 0.76) * Math.PI) : 0;
        const cornerPos = p < 0.76 ? Math.cos((p / 0.76) * Math.PI) : 0;
        targetJaw = Math.max(targetJaw, (0.32 + 0.16 * traceW) * effIntensity);
        actionLipOpen = 0.48 + 0.18 * traceW;
        actionLipPurse = 0.18 * (1 - traceW * 0.4);
        actionLipRoll = -0.22 * traceW;
        targetTongueOut = clamp((0.38 + 0.62 * traceW) * Math.max(0.75, effIntensity), 0, 1);
        targetTongueLift = clamp((0.12 + 0.56 * traceW) * effIntensity, -1, 1);
        targetTongueLateral = cornerPos * 0.84 * effIntensity;
        targetTongueTipCurl = 0.58 * traceW * effIntensity;
        headRollOffset = cornerPos * 0.035 * driverScaleHead;
        headPitchOffset = -0.025 * traceW * driverScaleHead;
        reactiveEyeDroop = 0.22;
        reactiveGazeBiasY = 0.12;
        reactiveBrowLift = 0.14 * traceW;
        reactiveFlushBoost = 0.09 * effIntensity;
      } else {
        const p = (((tMod * 0.6) % 1) + 1) % 1;
        let out = 0;
        let lift = -0.25;
        let curl = 0;
        let flat = 0;
        let jawArc = 0.42;
        if (p < 0.14) {
          const u = p / 0.14;
          const ease = u * u * (3 - 2 * u);
          out = 0.78 * ease;
          lift = -0.45 * ease;
          jawArc = 0.34 + 0.16 * ease;
        } else if (p < 0.54) {
          const u = (p - 0.14) / 0.4;
          const ease = u * u * (3 - 2 * u);
          out = 0.78 + 0.18 * Math.sin(u * Math.PI);
          lift = -0.45 + 1.32 * ease;
          curl = 0.22 + 0.56 * ease;
          flat = hasPropTarget ? Math.sin(u * Math.PI) * 0.88 : 0.22 * Math.sin(u * Math.PI);
          jawArc = 0.5 - 0.1 * ease;
        } else if (p < 0.72) {
          const u = (p - 0.54) / 0.18;
          out = 0.78 * (1 - u * 0.45);
          lift = 0.87 - u * 0.52;
          curl = 0.78 - u * 0.2;
          flat = hasPropTarget ? 0.35 * (1 - u) : 0;
          jawArc = 0.4 - u * 0.12;
        } else if (p < 0.88) {
          const u = (p - 0.72) / 0.16;
          const ease = u * u * (3 - 2 * u);
          out = 0.43 * (1 - ease);
          lift = 0.35 * (1 - ease);
          curl = 0.58 * (1 - ease);
          jawArc = 0.28 - 0.1 * ease;
        } else {
          out = 0.03;
          lift = 0;
          jawArc = 0.18;
        }
        targetJaw = Math.max(targetJaw, clamp(0.32 + jawArc * 0.35, 0.32, 0.52) * effIntensity);
        actionLipOpen = clamp((0.46 + jawArc * 0.42) * effIntensity, 0, 1);
        actionLipPurse = 0.18;
        targetTongueOut = clamp(out * Math.max(0.8, effIntensity), 0, 1);
        targetTongueLift = clamp(lift * effIntensity, -1, 1);
        targetTongueLateral = Math.sin(p * Math.PI * 2) * 0.14 * effIntensity;
        targetTongueTipCurl = clamp(curl * effIntensity, -1, 1);
        targetTongueGroove = 0.18;
        targetContactFlatten = flat;
        headPitchOffset = (p < 0.18 ? 0.045 : p < 0.6 ? -0.075 * clamp((lift + 0.45) / 1.3, 0, 1) : 0.01) * driverScaleHead;
        headForwardOffset = (p < 0.65 ? 0.009 * out : 0) * driverScaleHead;
        reactiveEyeDroop = 0.26;
        reactiveGazeBiasY = p < 0.5 ? -0.05 : 0.12;
        reactiveBrowLift = p > 0.35 && p < 0.7 ? 0.14 : 0.04;
        reactiveNostrilFlare = 0.18 * effIntensity;
        reactiveFlushBoost = 0.14 * effIntensity;
      }
    } else if (effectiveAction === 'suck' || state.popsicleMode === 'suck') {
      const p = (((tMod * 0.48) % 1) + 1) % 1;
      const drawPhase = p < 0.55 ? Math.sin((p / 0.55) * Math.PI) : 0;
      const vel = Math.cos(p * Math.PI * 2);
      targetJaw = Math.max(targetJaw, 0.26 + 0.08 * drawPhase);
      actionLipPurse = clamp((0.76 + drawPhase * 0.22) * effIntensity, 0, 1);
      actionLipRoll = clamp((-0.24 - vel * 0.18) * effIntensity, -1, 1);
      actionCheekPuff = -clamp((0.55 + drawPhase * 0.4) * effIntensity, 0, 1);
      targetTongueOut = 0.14;
      targetTongueGroove = 0.68 * effIntensity;
      targetThroat = 0.22 + drawPhase * 0.24;
      headPitchOffset = (0.045 * Math.sin(p * Math.PI * 2) + 0.025) * driverScaleHead;
      headForwardOffset = 0.012 * drawPhase * driverScaleHead;
      reactiveEyeDroop = 0.36;
      reactiveGazeBiasY = 0.15;
      reactiveBrowFurrow = 0.12 * drawPhase;
      reactiveNostrilFlare = 0.28 * drawPhase * effIntensity;
      reactiveFlushBoost = 0.22 * effIntensity;
    } else if (effectiveAction === 'sip') {
      const sipPhase = (((tMod * 0.55) % 1) + 1) % 1;
      const draw = sipPhase < 0.65 ? Math.sin((sipPhase / 0.65) * Math.PI) : 0;
      if (sipPhase >= 0.68 && sipPhase < 0.73 && swallowTimer < 0) {
        scheduledSwallow = 'sip';
        swallowTimer = 0;
      }
      targetJaw = Math.max(targetJaw, 0.16);
      actionLipPurse = 0.84 * effIntensity;
      actionCheekPuff = -0.68 * draw * effIntensity;
      actionLipRoll = -0.22;
      headPitchOffset = (sipPhase > 0.68 ? -0.04 : 0.02 * draw) * driverScaleHead;
      reactiveEyeDroop = 0.16;
    } else if (effectiveAction === 'chew') {
      const chewWave = gestureProgress(0.5 - 0.5 * Math.cos(cycleClock * 4.6), style);
      const grind = Math.sin(cycleClock * 2.3);
      targetJaw = Math.max(targetJaw, (0.04 + chewWave * 0.34) * effIntensity);
      actionLipOpen = 0.02 + chewWave * 0.06;
      actionCheekPuff = 0.26 * (0.5 + 0.5 * Math.sin(tScaled * 2.3)) * effIntensity;
      targetTongueLateral = grind * 0.68 * effIntensity;
      targetTongueLift = chewWave * 0.38;
      headPitchOffset = 0.02 * chewWave * driverScaleHead;
      headYawOffset = grind * 0.015 * driverScaleHead;
    } else if (effectiveAction === 'kiss') {
      const p = (((tMod * 0.42) % 1) + 1) % 1;
      // Return all the way to neutral before the next loop. The old
      // cosine ended at 55% effort and snapped to zero on wrap.
      const progress = p < 0.55 ? p / 0.55 : (1 - p) / 0.45;
      const kissPulse = gestureProgress(0.5 - 0.5 * Math.cos(progress * Math.PI), style);
      targetJaw = 0.04;
      actionLipOpen = 0.02;
      actionLipPurse = clamp(0.95 * kissPulse * effIntensity, 0, 1);
      actionLipRoll = clamp(0.64 * kissPulse * effIntensity, -1, 1);
      actionCheekPuff = -0.34 * kissPulse * effIntensity;
      headPitchOffset = -0.055 * kissPulse * driverScaleHead;
      headRollOffset = 0.05 * kissPulse * driverScaleHead;
      headForwardOffset = 0.016 * kissPulse * driverScaleHead;
      reactiveEyeClose = clamp(kissPulse * 0.85, 0, 1);
      reactiveEyeDroop = 0.4;
      reactiveFlushBoost = 0.16 * effIntensity;
    } else if (effectiveAction === 'blow') {
      const exhale = 0.2 + 0.8 * gestureProgress(0.5 + 0.5 * Math.sin(cycleClock * 1.9), style);
      targetJaw = 0.14;
      actionLipOpen = 0.1;
      actionLipPurse = 0.8 * effIntensity;
      actionLipRoll = 0.3 * effIntensity;
      actionCheekPuff = 0.9 * exhale * effIntensity;
      targetThroat = 0.32 * exhale;
      reactiveNostrilFlare = 0.15 * exhale;
    } else if (effectiveAction === 'insert-cylinder') {
      const p = (((tMod * 0.44) % 1) + 1) % 1;
      const cycle =
        p < 0.44 ? 0.5 - 0.5 * Math.cos((p / 0.44) * Math.PI) : p < 0.52 ? 1 : p < 0.94 ? 0.5 + 0.5 * Math.cos(((p - 0.52) / 0.42) * Math.PI) : 0;
      const dirVel = p < 0.44 ? 1 : p < 0.52 ? 0.2 : p < 0.94 ? -1 : 0;
      actionLipPurse = clamp((0.56 + cycle * 0.18) * effIntensity, 0, 1);
      actionLipRoll = clamp((-0.28 * dirVel + 0.08 * (1 - cycle)) * effIntensity, -1, 1);
      actionCheekPuff = -clamp((0.26 + 0.48 * cycle) * effIntensity, 0, 1);
      targetTongueGroove = 0.72 * effIntensity;
      targetContactFlatten = 0.45 * cycle;
      targetThroat = 0.38 + clamp(effectiveProp.insertionDepthMm / 65, 0, 0.58);
      headPitchOffset = (0.065 * cycle - 0.015) * driverScaleHead;
      headForwardOffset = 0.014 * cycle * driverScaleHead;
      reactiveEyeDroop = 0.42;
      reactiveGazeBiasY = 0.16;
      reactiveBrowLift = 0.14 * cycle;
      reactiveNostrilFlare = (0.22 + 0.28 * cycle) * effIntensity;
      reactiveFlushBoost = (0.18 + 0.16 * cycle) * effIntensity;
    }

    if (
      styled &&
      !ctx.portEngaged &&
      (effectiveAction === 'chew' ||
        effectiveAction === 'speaking' ||
        effectiveAction === 'sip' ||
        effectiveAction === 'kiss' ||
        effectiveAction === 'blow')
    ) {
      targetJaw = clamp(Math.max(ctx.baseJawOpen, targetJaw * gain), 0, 1);
      if (actionLipOpen >= 0) actionLipOpen = clamp(actionLipOpen * gain, 0, 1);
      actionLipPurse *= gain;
      actionLipRoll *= gain;
      actionCheekPuff *= gain;
      actionMouthWide *= gain;
      headPitchOffset *= gain;
      headYawOffset *= gain;
      headRollOffset *= gain;
      headForwardOffset *= gain;
      reactiveEyeClose = clamp(reactiveEyeClose * gain, 0, 1);
    }

    // Drive the same jaw, tongue, cheek and lip targets as ordinary chewing.
    // Explicit oral actions, contact and manual overrides retain priority.
    const gum =
      swallowPhase < 0 && !ctx.portEngaged && effectiveProp.kind === 'none' && (effectiveAction === 'auto' || effectiveAction === 'rest')
        ? ctx.gum
        : undefined;
    if (gum) {
      targetJaw = Math.max(gum.jaw, ctx.baseJawOpen);
      actionLipOpen = gum.lip;
      actionCheekPuff = gum.cheek;
      targetTongueLift = gum.lift * 0.35;
      targetTongueLateral = -gum.lateral;
      headPitchOffset = gum.jaw * 0.055;
      headYawOffset = gum.lateral * 0.022;
    }

    if (ctx.spit && !ctx.portEngaged && effectiveProp.kind === 'none' && swallowPhase < 0) {
      const { gather, release } = ctx.spit;
      const blend = Math.max(gather, release);
      const strength = style === 'exaggerated' ? 1.3 : 1;
      targetJaw = THREE.MathUtils.lerp(targetJaw, 0.055 + 0.19 * release * strength, blend);
      actionLipOpen = 0.025 + 0.26 * release * strength;
      actionLipPurse = (0.63 * gather + 0.18 * release) * strength;
      actionCheekPuff = (0.5 * gather - 0.18 * release) * strength;
      targetTongueLift = 0.42 * gather;
      targetTongueGroove = 0.64 * release;
      headPitchOffset += 0.055 * release * strength;
    }

    // Automatic anatomical clearance for any inserted cylinder/oval prop
    if (propContactHeightMm > 0) {
      const neededJaw = clamp(propContactHeightMm / 36, 0.14, 0.92);
      targetJaw = Math.max(targetJaw, neededJaw);
      const deepRatio = clamp((effectiveProp.insertionDepthMm - 18) / 34, 0, 1);
      targetThroat = Math.max(targetThroat, deepRatio * 0.65);
    }

    if (state.jawOpen >= 0) targetJaw = clamp(state.jawOpen, 0, 1);
    if (state.throatExpansion >= 0) targetThroat = clamp(state.throatExpansion, 0, 1);
    if (state.tongueOut >= 0) targetTongueOut = clamp(state.tongueOut, 0, 1);
    if (Math.abs(state.tongueLift) > 0.001) targetTongueLift = clamp(state.tongueLift, -1, 1);
    if (Math.abs(state.tongueLateral) > 0.001) targetTongueLateral = clamp(state.tongueLateral, -1, 1);
    if (state.tongueGroove > 0.001) targetTongueGroove = clamp(state.tongueGroove, 0, 1);
    if (Math.abs(state.tongueTipCurl) > 0.001) targetTongueTipCurl = clamp(state.tongueTipCurl, -1, 1);

    if (swallowPhase >= 0) {
      targetJaw = Math.min(targetJaw, 0.08);
      targetTongueOut = 0;
    }

    const targetLipPurse = clamp(state.lipPurse > 0 ? state.lipPurse : actionLipPurse, 0, 1);
    const targetLipRoll = clamp(Math.abs(state.lipRoll) > 0.001 ? state.lipRoll : actionLipRoll, -1, 1);
    const targetCheekPuff = clamp(
      ctx.cheekPuffOverride !== undefined && Math.abs(ctx.cheekPuffOverride) > 0.001
        ? ctx.cheekPuffOverride
        : Math.abs(state.cheekPuff) > 0.001
          ? state.cheekPuff
          : actionCheekPuff,
      -1,
      1,
    );

    const autoWetness =
      effectiveAction === 'lick' || effectiveAction === 'suck' || effectiveAction === 'insert-cylinder' || state.popsicleMode !== 'none'
        ? 0.85
        : effectiveAction === 'kiss' || effectiveAction === 'sip'
          ? 0.62
          : clamp(ctx.hydrationPct / 100, 0.15, 0.65) * 0.55;
    const targetWetness = state.wetness >= 0 ? clamp(state.wetness, 0, 1) : autoWetness;

    // Same response at 60 Hz, with no per-frame minimum that speeds up
    // smoothing on high refresh displays. Zero dt is an explicit pose sample.
    const lerpRate = dt > 0 ? 1 - Math.pow(1 - 10.5 / 60, dt * 60) : 1;
    const biteRate = gum ? 1 : lerpRate;
    curAction = effectiveAction;
    curJaw = THREE.MathUtils.lerp(curJaw, targetJaw, state.jawOpen >= 0 ? 1 : biteRate);
    curThroatExp = THREE.MathUtils.lerp(curThroatExp, targetThroat, lerpRate);
    curTongueOut = THREE.MathUtils.lerp(curTongueOut, targetTongueOut, lerpRate);
    curTongueLift = THREE.MathUtils.lerp(curTongueLift, targetTongueLift, biteRate);
    curTongueLateral = THREE.MathUtils.lerp(curTongueLateral, targetTongueLateral, biteRate);
    curTongueGroove = THREE.MathUtils.lerp(curTongueGroove, targetTongueGroove, lerpRate);
    curTongueTipCurl = THREE.MathUtils.lerp(curTongueTipCurl, targetTongueTipCurl, lerpRate);
    curLipPurse = THREE.MathUtils.lerp(curLipPurse, targetLipPurse, lerpRate);
    curContactFlatten = THREE.MathUtils.lerp(curContactFlatten, targetContactFlatten, lerpRate);
    curLipRoll = THREE.MathUtils.lerp(curLipRoll, targetLipRoll, lerpRate);
    curCheekPuff = THREE.MathUtils.lerp(curCheekPuff, targetCheekPuff, biteRate);
    curWetness = THREE.MathUtils.lerp(curWetness, targetWetness, lerpRate * 0.65);

    tonguePack.material.roughness = clamp(0.36 - curWetness * 0.24, 0.1, 0.45);
    tonguePack.material.clearcoat = clamp(0.35 + curWetness * 0.62, 0.2, 1.0);
    tonguePack.material.clearcoatRoughness = clamp(0.28 - curWetness * 0.22, 0.04, 0.35);
    tonguePack.material.envMapIntensity = 0.28 + curWetness * 0.42;

    // Visibility & progressive occlusion culling
    const relaxed = ctx.expression === 'neutral' || ctx.expression === 'calm' || mode === 'rest';
    const atRest = curJaw < 0.001 && curTongueOut < 0.001 && propContactHeightMm === 0 && relaxed;
    const lipOpen =
      propContactHeightMm > 0
        ? 0
        : state.lipOpen >= 0
          ? clamp(state.lipOpen, 0, 1)
          : actionLipOpen >= 0
            ? clamp(actionLipOpen, 0, 1)
            : atRest
              ? 0
              : -1;
    const aperture = lipOpen < 0 ? curJaw : Math.max(lipOpen, propContactHeightMm > 0 ? clamp(propContactHeightMm / 30, 0.08, 1) : 0);
    const inspecting = !!ctx.inspectingMouth;
    const isVisible = inspecting || lipOpen < 0 || aperture > 0;
    group.visible = isVisible;
    // Mouth inspection always shows the anatomy.
    drawnMouth?.update(!inspecting, aperture);

    const breathPhase = ctx.breathPhase ?? Math.sin(elapsedSeconds * 1.75);
    const hyoidLift = swallowPhase >= 0 ? Math.sin(swallowPhase * Math.PI) * 0.85 : curThroatExp * 0.25;
    const nostrilFlare = clamp(
      Math.max(
        curThroatExp * 0.55 + yawnCurve * 0.4 + clamp(ctx.exertionPct / 100, 0, 1) * 0.35 + Math.max(0, breathPhase) * 0.14,
        ctx.nostrilFlareOverride ?? 0,
      ),
      0,
      1,
    );
    const neckStrain = clamp(hyoidLift * 0.55 + curThroatExp * 0.28 + (curCheekPuff > 0.3 ? curCheekPuff * 0.2 : 0), 0, 0.85);
    const hasPropForBridge = effectiveProp.kind !== 'none' || !!ctx.portEngaged;
    const salivaBand =
      state.salivaBridge &&
      hasPropForBridge &&
      isVisible &&
      (curTongueOut > 0.24 || !!ctx.portEngaged || effectiveAction === 'lick' || effectiveAction === 'suck' || effectiveAction === 'insert-cylinder');

    const frame: OralFrameResult = {
      effectiveJawOpen: curJaw,
      lipOpen,
      lipPurse: curLipPurse,
      lipRoll: curLipRoll,
      cheekPuff: curCheekPuff,
      mouthWide: actionMouthWide,
      buccalPressure: curCheekPuff,
      strawDiameterMm,
      popsicleMode: state.popsicleMode,
      throatExpansion: curThroatExp,
      hyoidLift,
      nostrilFlare,
      neckStrain,
      visemeId: viseme?.id ?? (swallowPhase >= 0 ? 'SWALLOW' : effectiveAction.toUpperCase()),
      effectiveProp,
      headPitchOffset,
      headYawOffset,
      headRollOffset,
      headForwardOffset,
      propStrokeOffsetM,
      wetnessLevel: curWetness,
      salivaBridgeActive: salivaBand,
      motionDriver: state.motionDriver,
      lickStyle: state.lickStyle,
      reactiveEyeDroop,
      reactiveEyeClose,
      reactiveGazeBiasY,
      reactiveBrowLift,
      reactiveBrowFurrow,
      reactiveNostrilFlare,
      reactiveFlushBoost,
    };
    salivaBridgeMesh.visible = salivaBand;
    tongueMesh.visible = !hideBaseTongue;
    // External attachments follow this pivot even when teeth and tongue are culled.
    // 1. TMJ Jaw rotation on lower teeth + gums + tongue (calibrated against MakeHuman open inner lower lip)
    const jawAngle = jawRatio === 1 ? curJaw * 0.44 : Math.asin(jawRatio * Math.sin(curJaw * 0.44));
    lowerOralPivot.rotation.x = jawAngle;
    lowerOralPivot.rotation.y = gum?.roll ?? 0;
    if (chewingGum) chewingGum.visible = !!gum && isVisible && !hideBaseTongue && gum.fade > 0.01;
    lowerOralPivot.position.set(tmjLocal.x, tmjLocal.y - curJaw * 0.0048, tmjLocal.z - curJaw * 0.0072);

    if (!isVisible) return frame;

    const showDeepThroat = inspecting || aperture > 0.22;
    const showPalate = inspecting || aperture > 0.14;
    // The head already supplies a continuous, animated cheek wall. Only
    // render the procedural chamber in an isolated anatomy view.
    const showBuccal = inspecting || (!ctx.skinnedLiningVisible && aperture > 0.08);
    throatGeo.setDrawRange(0, inspecting ? openThroatCount : thIdx.length);
    throatMesh.visible = showDeepThroat;
    uvulaMesh.visible = showDeepThroat;
    palateMesh.visible = showPalate;
    buccalMesh.visible = showBuccal;

    // 2. Soft palate lift & faucial pillar dilation
    // breathPhase already computed above from ctx.breathPhase
    const exertionScale = 0.04 + clamp(ctx.exertionPct / 100, 0, 1) * 0.07;
    const swallowVelumLift = swallowPhase >= 0 ? Math.sin(Math.min(1, swallowPhase * 2) * Math.PI) * 0.65 : 0;
    const palateLift = clamp(curThroatExp * 0.72 + yawnCurve * 0.35 + swallowVelumLift, 0, 1.15);

    if (showPalate) {
      const pAttr = palateGeo.getAttribute('position') as THREE.BufferAttribute;
      const pArr = pAttr.array as Float32Array;
      for (let i = 0; i < palLiftWeights.length; i++) {
        const lw = palLiftWeights[i]!;
        const fw = palFaucialWeights[i]!;
        pArr[i * 3] = palBasePos[i * 3]! + fw * curThroatExp * 0.0046;
        pArr[i * 3 + 1] = palBasePos[i * 3 + 1]! + lw * (palateLift * 0.0045 + breathPhase * 0.0004);
        pArr[i * 3 + 2] = palBasePos[i * 3 + 2]! - lw * swallowVelumLift * 0.0018;
      }
      pAttr.needsUpdate = true;
      updateDynamicNormals(palateGeo);
      palateGeo.computeBoundingBox();
    }

    const dilationAmt = clamp(curThroatExp * 0.48 + breathPhase * exertionScale, -0.05, 0.56);
    const [th0BaseRx] = thBaseRadii[0]!;
    const th0Mul = Math.max(0.45, 1 + dilationAmt * 0.35);
    const th0Rx = Math.min(safeRx, th0BaseRx * th0Mul);

    if (showDeepThroat) {
      // 3. Uvula animation (tracks soft palate lift + gentle breathing flutter + vocal shimmer)
      const uvulaY = uvulaBaseY + palateLift * 0.002 + swallowVelumLift * 0.002;
      const uvulaZ = uvulaBaseZ - swallowVelumLift * 0.0018;
      uvulaMesh.position.set(0, uvulaY, uvulaZ);
      const speakJitter = mode === 'speaking' ? Math.sin(elapsedSeconds * 24) * 0.08 : 0;
      uvulaMesh.rotation.x = 0.14 + breathPhase * 0.07 + curThroatExp * 0.18 + speakJitter;
      uvulaMesh.rotation.z = Math.sin(elapsedSeconds * 1.35) * 0.045;
      curUvulaZ = uvulaZ;

      // 4. Follow the current neck posture while preserving local dilation.
      path.update(palateLift * 0.0022);
      const tAttr = throatGeo.getAttribute('position') as THREE.BufferAttribute;
      const tArr = tAttr.array as Float32Array;
      const wavePos = swallowPhase >= 0 ? swallowPhase * (thRings - 0.5) : -10;

      const portRings = ctx.portEngaged && ctx.portRings?.length ? ctx.portRings : null;
      for (let r = 0; r < thRings; r++) {
        const t = r / (thRings - 1);
        const [baseRx, baseRy] = thBaseRadii[r]!;
        const bell = r === 0 ? 0.35 : Math.sin(((r - 0.3) / (thRings - 1)) * Math.PI);
        const swallowConstrict = swallowPhase >= 0 ? Math.exp(-Math.pow(r - wavePos, 2) / 1.7) * 0.44 : 0;
        const mul = Math.max(0.45, 1 + dilationAmt * bell - swallowConstrict);

        const rx = Math.min(safeRx, baseRx * mul);
        const ry = Math.min(safeRz, baseRy * (1 + (mul - 1) * 0.9));
        path.radius[r] = Math.min(rx, ry);
        if (r === Math.round((thRings - 1) * 0.27)) curThroatRadiusMm = rx * 1000;

        // Sample matching deeper oral port ring (s in [0.42..0.95]) when partner/prop contact is active.
        const portRing = portRings ? portRings[Math.min(portRings.length - 1, Math.round((0.42 + 0.53 * t) * (portRings.length - 1)))] : null;
        for (let s = 0; s < thRadial; s++) {
          const idx = r * thRadial + s;
          const ang = (s / thRadial) * Math.PI * 2;
          const cs = Math.cos(ang);
          const sn = Math.sin(ang);
          let rXEff = rx;
          let rYEff = ry;
          if (portRing?.radius?.length) {
            const pIdx = Math.floor(((ang / (Math.PI * 2)) % 1) * portRing.radius.length) % portRing.radius.length;
            const pRadM = Math.max(0, (portRing.radius[pIdx] ?? 0) * 0.001);
            rXEff = Math.min(safeRx, Math.max(rx, pRadM * 1.04));
            rYEff = Math.min(safeRz, Math.max(ry, pRadM * 0.96));
          }
          path.point(r, cs * rXEff, sn * rYEff).toArray(tArr, idx * 3);
        }
      }
      path.point(0, 0, 0, -0.004).toArray(tArr, thTopCapIdx * 3);
      path.point(thRings - 1, 0, 0, 0.004).toArray(tArr, thCapIdx * 3);
      if (inspecting) {
        // Seat the velum on the upper arc of the open passage. Carry its
        // free margins out to the wall instead of ending them in midair.
        const arch = palateGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let c = 0; c <= palCols; c++) {
          const index = thRadial * (1.5 + c / (2 * palCols));
          const start = Math.floor(index) === thRadial * 2 ? thRadial : Math.floor(index);
          wall.fromBufferAttribute(tAttr, start);
          nextWall.fromBufferAttribute(tAttr, start + 1 === thRadial * 2 ? thRadial : start + 1);
          wall.lerp(nextWall, index % 1);
          const last = palRows * (palCols + 1) + c;
          for (let row = palRows - 4; row <= palRows; row++) {
            const i = last - (palRows - row) * (palCols + 1);
            const t = THREE.MathUtils.smoothstep(row, palRows - 5, palRows);
            arch.setXYZ(
              i,
              THREE.MathUtils.lerp(arch.getX(i), wall.x, t),
              THREE.MathUtils.lerp(arch.getY(i), wall.y, t),
              THREE.MathUtils.lerp(arch.getZ(i), wall.z, t),
            );
          }
        }
        const apex = palRows * (palCols + 1) + palCols / 2;
        uvulaMesh.position.set(arch.getX(apex), arch.getY(apex) + 0.001, arch.getZ(apex));
        updateDynamicNormals(palateGeo);
        palateGeo.computeBoundingBox();
      }
      tAttr.needsUpdate = true;
      updateDynamicNormals(throatGeo);
      throatGeo.computeBoundingBox();
    }

    if (showBuccal) {
      // 4b. Dynamic Buccal Cheek & Floor-of-Mouth Tracking (tracks jaw opening & throat expansion seamlessly)
      const bAttr = buccalGeo.getAttribute('position') as THREE.BufferAttribute;
      const bArr = bAttr.array as Float32Array;
      for (let r = 0; r < bcRings; r++) {
        const t = r / (bcRings - 1);
        const zBase = THREE.MathUtils.lerp(bcFrontZ, inspecting ? path.point(0, 0, 0).z : bcBackZ, t);
        const rx = THREE.MathUtils.lerp(
          upMetrics.halfWidth * 0.96 + Math.sin(t * Math.PI) * 0.0042,
          Math.min(safeRx * 0.94, Math.max(th0Rx + 0.001, ol.oralRearRx + 0.002)),
          Math.pow(t, 0.9),
        );
        const topY = THREE.MathUtils.lerp(bcTopY + palateLift * 0.002 * THREE.MathUtils.smoothstep(t, 0.5, 1), palRoofY + 0.001, Math.pow(t, 1.2));
        const botY = THREE.MathUtils.lerp(bcRestBotY - curJaw * 0.024, loMetrics.gumY - 0.004 - curJaw * 0.018, Math.pow(t, 1.15));
        const midY = (topY + botY) * 0.5;
        for (let s = 0; s < bcRadial; s++) {
          const idx = r * bcRadial + s;
          const ang = (s / bcRadial) * Math.PI * 2;
          const cs = Math.cos(ang);
          const sn = Math.sin(ang);
          const vx = cs * rx;
          const vy = sn < 0 ? THREE.MathUtils.lerp(midY, topY, -sn) : THREE.MathUtils.lerp(midY, botY, sn);
          const zPull = sn > 0 ? (1 - t) * curJaw * 0.011 * sn : 0;
          const cornerCurve = cs * cs * (1 - t) * 0.015;
          const vz = Math.min(zBase - cornerCurve - zPull, safeCheekZ(Math.abs(vx)));
          bArr[idx * 3] = vx;
          bArr[idx * 3 + 1] = vy;
          bArr[idx * 3 + 2] = vz;
          if (inspecting) {
            // Match the live throat entrance vertex for vertex. Keep the
            // chamber's Z spacing up to the last ring so it cannot fold back.
            const inlet = throatGeo.getAttribute('position');
            const blend = THREE.MathUtils.smoothstep(t, 0.46, 1);
            bArr[idx * 3] = THREE.MathUtils.lerp(vx, inlet.getX(s), blend);
            bArr[idx * 3 + 1] = THREE.MathUtils.lerp(vy, inlet.getY(s), blend);
            if (r === bcRings - 1) bArr[idx * 3 + 2] = inlet.getZ(s);
          }
        }
      }
      bAttr.needsUpdate = true;
      updateDynamicNormals(buccalGeo);
      buccalGeo.computeBoundingBox();
    }

    if (ctx.shut && tongueShaped) {
      effHasPrev = false;
      return frame;
    }
    tongueShaped = true;

    // 5. Spine-Curved Watertight Tongue Deformation (posterior depression, deep protrusion, lateral sweep, contact pad, curl, prop clearance)
    const tgAttr = tongueGeo.getAttribute('position') as THREE.BufferAttribute;
    const tgArr = tgAttr.array as Float32Array;
    const propInsertClearance =
      propContactHeightMm > 0 ? clamp(effectiveProp.insertionDepthMm / 26, 0.2, 1.1) * clamp(propContactHeightMm / 16, 0.35, 1.35) : 0;
    const postDepress = curThroatExp * 0.0082 + curJaw * 0.003 + yawnCurve * 0.0024 + propInsertClearance * 0.0048;
    const speakRipple = mode === 'speaking' ? Math.sin(elapsedSeconds * 8.2) * 0.002 : 0;
    const swallowPress = swallowPhase >= 0 ? Math.sin(Math.min(1, swallowPhase * 1.4) * Math.PI) * 0.0042 : 0;
    let midZSum = 0;
    let midZCount = 0;
    let tipWorldY = 0;
    let tipWorldZ = 0;
    let minLateralClearance = Infinity;
    let minIncisalClearance = Infinity;

    // The jaw carries the tongue blade, but the root is supported by
    // the hyoid. Compensate the hinge's backward travel near the root
    // and let the posterior surface settle toward the floor of the mouth.
    const jawCos = Math.cos(jawAngle);
    const jawSin = Math.sin(jawAngle);
    const rootY = tgBase[tgBasePole * 3 + 1]!;
    const rootZ = tgBase[tgBasePole * 3 + 2]!;
    const retract = rootZ * (1 - jawCos) - rootY * jawSin + curJaw * 0.0072;
    const settle = (0.008 + curJaw * 0.006) * ev.scaleXZ;
    for (let i = 0; i < tgVt.length; i++) {
      const vt = tgVt[i]!;
      const ang = tgAng[i]!;
      const isTopW = 0.5 + 0.5 * Math.sin(ang);
      const centerW = Math.exp(-Math.pow(Math.cos(ang), 2) * 3.2);
      let lx = tgBase[i * 3]!;
      let ly = tgBase[i * 3 + 1]!;
      let lz = tgBase[i * 3 + 2]!;

      const postW = THREE.MathUtils.smoothstep(vt, 0.02, 0.16) * (1 - THREE.MathUtils.smoothstep(vt, 0.28, 0.8));
      const rootSink = (1 - THREE.MathUtils.smoothstep(vt, 0.02, 0.8)) * postDepress * 0.78;
      ly -= rootSink + postDepress * 0.22 * postW * isTopW;

      const protW = THREE.MathUtils.smoothstep(vt, 0.12, 0.98);
      const outerTipW = THREE.MathUtils.smoothstep(vt, 0.62, 1.0);
      const curveArch = Math.sin(Math.pow(clamp((vt - 0.12) / 0.88, 0, 1), 0.82) * Math.PI * 0.85);
      const deepProtM = curTongueOut * 0.092;
      // Elevate tongue blade cleanly above lower tooth biting edges (biteY) & lower lip rim before emerging
      const liftOverIncisors = curTongueOut * (curveArch * 0.0095 + Math.pow(protW, 0.65) * 0.011);

      const padZone = THREE.MathUtils.smoothstep(vt, 0.48, 0.95);
      const flatAmt = curContactFlatten * padZone;
      const taper = 1 - curTongueOut * (0.04 - flatAmt * 0.16) * protW;
      lx *= taper;
      ly += Math.sin(ang) * 0.0014 * protW * curTongueOut;
      if (flatAmt > 0.001 && Math.sin(ang) > 0) {
        ly -= flatAmt * 0.002 * Math.sin(ang);
      }

      const pitchBend = (curTongueLift * 0.48 + curTongueTipCurl * 0.32) * outerTipW;
      const tipFold = curTongueTipCurl * 0.35 * Math.pow(THREE.MathUtils.smoothstep(vt, 0.68, 1.0), 1.3);
      const forwardStep = deepProtM * protW * Math.cos(pitchBend * 0.35);
      const vertStep = Math.sin(pitchBend * 0.85) * (0.005 + curTongueOut * 0.0065) * outerTipW;

      // Compensate mandible rotation on protruding anterior tongue so it threads level through open teeth & lips
      const jawAimLift = jawAngle * Math.max(0, lz + forwardStep) * 1.08 * protW * curTongueOut;
      lz += forwardStep - Math.max(0, tipFold) * 0.003;
      ly += liftOverIncisors + jawAimLift + vertStep + tipFold * 0.0035;
      lx += curTongueLateral * (0.0125 + curTongueOut * 0.004) * Math.pow(protW, 1.15);

      ly -= (curTongueGroove + propInsertClearance * 0.45) * 0.0028 * Math.max(0, Math.sin(ang)) * centerW * protW * (1 - outerTipW * 0.65);
      if (propInsertClearance > 0) {
        ly -= propInsertClearance * 0.0042 * protW * (0.4 + 0.6 * isTopW);
      }
      ly += speakRipple * Math.sin(vt * Math.PI * 1.4);

      if (swallowPress > 0) {
        const bolus = Math.exp(-Math.pow(vt - (1 - swallowPhase), 2) / 0.14);
        ly += swallowPress * (0.5 + 0.5 * bolus) * (1 - Math.abs(Math.cos(ang)) * 0.3);
      }

      const anchor = 1 - THREE.MathUtils.smoothstep(vt, 0, 0.94);
      const down = settle * (1 - THREE.MathUtils.smoothstep(vt, 0.32, 0.95));
      ly += jawSin * retract * anchor - jawCos * down;
      lz += jawCos * retract * anchor + jawSin * down;
      tgArr[i * 3] = lx;
      tgArr[i * 3 + 1] = ly;
      tgArr[i * 3 + 2] = lz;
    }

    // Lift each ring uniformly above the lower incisal arch before enforcing the hard floor so
    // ventral vertices never get pushed above dorsal vertices (preserving natural tongue thickness).
    for (let r = 0; r < tgRings; r++) {
      const start = r * tgRadial;
      let ringMinY = Infinity;
      let ringMaxHeadZ = -Infinity;
      for (let s = 0; s < tgRadial; s++) {
        const idx = (start + s) * 3;
        ringMinY = Math.min(ringMinY, tgArr[idx + 1]!);
        ringMaxHeadZ = Math.max(ringMaxHeadZ, tgArr[idx + 2]! + tmjLocal.z);
      }
      if (ringMaxHeadZ >= archFrontZ - 0.006 && ringMinY < incisalFloorLocalY) {
        const zBlend = ringMaxHeadZ >= archFrontZ ? 1 : THREE.MathUtils.smoothstep(ringMaxHeadZ, archFrontZ - 0.006, archFrontZ);
        const lift = (incisalFloorLocalY - ringMinY) * zBlend;
        for (let s = 0; s < tgRadial; s++) {
          const idx = (start + s) * 3;
          tgArr[idx + 1] = tgArr[idx + 1]! + lift;
        }
        if (r === tgRings - 1) {
          tgArr[tgTipPole * 3 + 1] = Math.max(tgArr[tgTipPole * 3 + 1]! + lift, incisalFloorLocalY + 0.0007);
        }
      }
    }

    for (let i = 0; i < tgVt.length; i++) {
      const vt = tgVt[i]!;
      const ang = tgAng[i]!;
      let lx = tgArr[i * 3]!;
      let ly = tgArr[i * 3 + 1]!;
      let lz = tgArr[i * 3 + 2]!;
      [lx, ly, lz] = enforceLowerArchClearance(lx, ly, lz);
      tgArr[i * 3] = lx;
      tgArr[i * 3 + 1] = ly;
      tgArr[i * 3 + 2] = lz;

      const headX = lx + tmjLocal.x;
      const headY = ly + tmjLocal.y;
      const headZ = lz + tmjLocal.z;
      if (headZ > loMetrics.backZ - 0.002 && headZ < archFrontZ) {
        minLateralClearance = Math.min(minLateralClearance, sampleLowerArchInnerProfile(headZ) - 0.0018 - Math.abs(headX));
      }
      if (headZ >= archFrontZ) {
        minIncisalClearance = Math.min(minIncisalClearance, headY - (loMetrics.biteY + 0.0016));
      }

      if (vt >= 0.95) {
        tipWorldY = ly + lowerOralPivot.position.y;
        tipWorldZ = lz + lowerOralPivot.position.z;
        effTipPos.set(lx + lowerOralPivot.position.x, tipWorldY, tipWorldZ);
      }
      if (Math.sin(ang) > 0.35 && vt >= 0.42 && vt <= 0.58) {
        midZSum += lz + lowerOralPivot.position.z;
        midZCount++;
      }
    }
    curTongueMinLateralClearanceMm = Number.isFinite(minLateralClearance) ? minLateralClearance * 1000 : 0;
    curTongueMinIncisalClearanceMm = Number.isFinite(minIncisalClearance) ? minIncisalClearance * 1000 : 0;
    if (midZCount > 0) curTongueMidZ = midZSum / midZCount;
    if (chewingGum?.visible && gum) {
      // Ride the live dorsal surface between the two highest vertices.
      // The gum spreads under compression and rolls forward to the lips.
      const ring = 20 + 6 * (1 - gum.fade);
      const lo = Math.floor(ring);
      const a = lo * tgRadial + 5;
      const b = Math.min(tgRings - 1, lo + 1) * tgRadial + 5;
      const sample = (axis: number) =>
        THREE.MathUtils.lerp(
          (tgAttr.getComponent(a, axis) + tgAttr.getComponent(a + 1, axis)) / 2,
          (tgAttr.getComponent(b, axis) + tgAttr.getComponent(b + 1, axis)) / 2,
          ring - lo,
        );
      const h = (0.0016 + 0.0031 * gum.lift) * gum.fade;
      const spread = Math.sqrt(0.0031 / Math.max(0.0016, h)) * gum.fade;
      chewingGum.position.set(sample(0), sample(1) + h * 0.65, sample(2));
      chewingGum.scale.set(0.0068 * spread, h, 0.0047 * spread);
      chewingGum.rotation.y = gum.side * 0.45;
      Object.assign(chewingGum.userData, { lift: gum.lift, jaw: curJaw, lip: lipOpen, side: gum.side, fade: gum.fade });
    }
    tgAttr.needsUpdate = true;
    updateDynamicNormals(tongueGeo);
    tongueGeo.computeBoundingBox();

    if (salivaBand) {
      const spanM = Math.max(0.008, 0.016 + curTongueOut * 0.01);
      salivaBridgeMesh.position.set(curTongueLateral * 0.004, (loMetrics.gumY + tipWorldY) * 0.5 - curJaw * 0.006, tipWorldZ + 0.008);
      salivaBridgeMesh.scale.set(0.75 + curWetness * 0.35, 0.75 + curWetness * 0.35, spanM / 0.01);
      salivaMat.opacity = clamp(0.18 + curWetness * 0.28, 0.14, 0.45);
    }

    group.updateWorldMatrix(true, false);
    lowerOralPivot.localToWorld(effTipPos);
    effTipNorm.set(0, 0.15, 1).transformDirection(lowerOralPivot.matrixWorld).normalize();
    if (effHasPrev && dtSeconds > 1e-4) {
      effTipVel.copy(effTipPos).sub(effPrevTipPos).divideScalar(dtSeconds);
    } else {
      effTipVel.set(0, 0, 0);
    }
    effPrevTipPos.copy(effTipPos);
    effHasPrev = true;

    return frame;
  };

  const getDebugMetrics = (): OralDebugMetrics => ({
    jawOpen: curJaw,
    throatExpansion: curThroatExp,
    throatRadiusMm: Math.round(curThroatRadiusMm * 100) / 100,
    uvulaZ: curUvulaZ,
    tongueMidZ: curTongueMidZ,
    visibleTeethCount: chart.teeth.filter((t) => t.slotIndex >= 0 && t.condition !== 'missing').length,
    tongueMinLateralClearanceMm: curTongueMinLateralClearanceMm,
    tongueMinIncisalClearanceMm: curTongueMinIncisalClearanceMm,
  });

  const getEffectorWorld = (): OralEffectorState => ({
    active: curTongueOut > 0.08 || curAction === 'lick' || curAction === 'suck',
    position: effTipPos.clone(),
    normal: effTipNorm.clone(),
    velocity: effTipVel.clone(),
    radiusMm: 10,
    wetness01: curWetness,
  });

  const dispose = () => {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
  };

  const setHideBaseTongue = (hide: boolean) => {
    hideBaseTongue = !!hide;
    tongueMesh.visible = !hideBaseTongue;
  };

  return { path, group, lowerOralPivot, setHideBaseTongue, update, setOralState, getDebugMetrics, getEffectorWorld, dispose, drawnMouth };
}
