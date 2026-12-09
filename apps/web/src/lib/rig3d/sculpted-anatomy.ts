import * as THREE from 'three';
import type { RigPalette } from '@lifesim/bundled';
import anatomy from './studio-anatomy.json';
import { resolveEyeSocketSpec, type EyeSocketSpec } from './face-landmarks';
import { resolveStyleProfile, type RigStyleProfile } from './style-profile';

// The baker stores little-endian 16-bit words. Positions and UVs use four decimal places.
function words(encoded: string, signed: boolean) {
  const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  const result = new Uint16Array(bytes.length / 2);
  for (let i = 0; i < result.length; i++) result[i] = view.getUint16(i * 2, true);
  return signed ? new Int16Array(result.buffer) : result;
}

function unpack(record: { position: string; index: string; uv?: string }) {
  const geometry = new THREE.BufferGeometry();
  const attribute = (value: string, size: number) =>
    new THREE.BufferAttribute(
      Float32Array.from(words(value, true), (n) => n / 10000),
      size,
    );
  geometry.setAttribute('position', attribute(record.position, 3));
  if (record.uv) geometry.setAttribute('uv', attribute(record.uv, 2));
  geometry.setIndex(new THREE.Uint16BufferAttribute(words(record.index, false), 1));
  return geometry;
}

// These immutable reference surfaces are decoded once. Each rig owns its fitted copies.
const reference = { head: unpack(anatomy.head), buzz: unpack(anatomy.buzz), hand: unpack(anatomy.hand) };

let cachedHeadAdjacency: number[][] | null = null;
function headAdjacency(): number[][] {
  if (cachedHeadAdjacency) return cachedHeadAdjacency;
  const count = reference.head.getAttribute('position').count;
  const index = reference.head.getIndex()!;
  const sets: Set<number>[] = Array.from({ length: count }, () => new Set<number>());
  for (let t = 0; t < index.count; t += 3) {
    const a = index.getX(t);
    const b = index.getX(t + 1);
    const c = index.getX(t + 2);
    sets[a]!.add(b).add(c);
    sets[b]!.add(a).add(c);
    sets[c]!.add(a).add(b);
  }
  cachedHeadAdjacency = sets.map((s) => [...s]);
  return cachedHeadAdjacency;
}

function taubinSmoothMasked(coords: Float32Array, adj: number[][], weights: Float32Array, passes: number, lambda = 0.46, mu = -0.47): void {
  if (passes <= 0) return;
  const n = weights.length;
  const tmp = new Float32Array(coords.length);
  const step = (factor: number) => {
    tmp.set(coords);
    for (let i = 0; i < n; i++) {
      const w = weights[i]!;
      if (w <= 0.001) continue;
      const nbrs = adj[i]!;
      if (!nbrs.length) continue;
      let sx = 0,
        sy = 0,
        sz = 0;
      for (let k = 0; k < nbrs.length; k++) {
        const j = nbrs[k]! * 3;
        sx += tmp[j]!;
        sy += tmp[j + 1]!;
        sz += tmp[j + 2]!;
      }
      const inv = 1 / nbrs.length;
      const i3 = i * 3;
      const cx = tmp[i3]!;
      const cy = tmp[i3 + 1]!;
      const cz = tmp[i3 + 2]!;
      const f = factor * w;
      coords[i3] = cx + f * (sx * inv - cx);
      coords[i3 + 1] = cy + f * (sy * inv - cy);
      coords[i3 + 2] = cz + f * (sz * inv - cz);
    }
  };
  for (let p = 0; p < passes; p++) {
    step(lambda);
    step(mu);
  }
}

export interface HeadFeatureAnchors {
  headH: number;
  headR: number;
  leftEyeCenter: THREE.Vector3;
  rightEyeCenter: THREE.Vector3;
  eyeRadius: number;
  eyeHalfWidth: number;
  eyeHalfHeight: number;
  eyeSocketSpec: EyeSocketSpec;
  browY: number;
  browZ: number;
  mouthCenter: THREE.Vector3;
  earCenterX: number;
  earTopY: number;
  earBottomY: number;
  earZ: number;
}

export interface HeadExpressionMorphs {
  basePositions: Float32Array;
  smile: Float32Array;
  smirk: Float32Array;
  frown: Float32Array;
  open: Float32Array;
}

export interface SculptedHeadResult {
  geometry: THREE.BufferGeometry;
  anchors: HeadFeatureAnchors;
  morphs: HeadExpressionMorphs;
}

const DEFAULT_ANIME_PROFILE: RigStyleProfile = resolveStyleProfile({
  shading: 0.62,
  cel: false,
  rimLight: 0.55,
  rimColor: '#ffe6c4',
  line: 0.85,
  lineColor: '#2a2230',
  eyeScale: 1.22,
  lashes: 0.8,
  irisGradient: true,
  catchlights: 2,
  hairSheen: 0.7,
  hairStrands: 4,
  blush: 0.32,
  saturation: 1.05,
  warmth: 0.12,
  nose: 'shaded',
  backdrop: 'sunlit',
  texture: 0.08,
});

export function buildSculptedHeadData(
  pal: RigPalette,
  headH: number,
  headR: number,
  neckLen: number,
  neckR: number,
  softness: number,
  profile: RigStyleProfile = DEFAULT_ANIME_PROFILE,
  buzz = false,
): SculptedHeadResult {
  const geometry = (buzz ? reference.buzz : reference.head).clone();
  const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
  const eye = resolveEyeSocketSpec(pal, profile);

  const jawWidth: Record<string, number> = {
    oval: 1.0,
    round: 1.05,
    square: 1.11,
    heart: 0.89,
    diamond: 0.93,
    long: 0.94,
  };
  const jawScale = (jawWidth[pal.faceShape ?? 'oval'] ?? 1) * Math.max(0.8, Math.min(1.2, pal.jawWidthScale ?? 1));
  const chinScale = Math.max(0.8, Math.min(1.2, pal.chinLengthScale ?? 1));
  const lip = pal.lipFullness === 'full' ? 0.032 : pal.lipFullness === 'thin' ? -0.018 : pal.lipFullness === 'heart' ? 0.016 : 0;

  const count = positions.count;
  const refCoords = new Float32Array(count * 3);
  const smoothWeights = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    let x = positions.getX(i);
    let y = positions.getY(i);
    let z = positions.getZ(i);

    const front = THREE.MathUtils.smoothstep(z, 0.25, 0.84);

    if (!buzz) {
      // 1. Recessed orbital eye sockets for 3D eyeballs (never inflate 2D bumps over MakeHuman sockets)
      const dxEye = (Math.abs(x) - eye.refCenterX) / eye.refRadiusX;
      const dyEye = (y - eye.refCenterY) / eye.refRadiusY;
      const rEye = Math.hypot(dxEye, dyEye);

      if (z > 0.55 && rEye < 1.38) {
        if (rEye < 1.16) {
          const cavity = 1 - THREE.MathUtils.smoothstep(rEye, 0.48, 1.16);
          const targetZ = 0.715 + 0.045 * rEye * rEye;
          z = THREE.MathUtils.lerp(z, Math.min(z, targetZ), cavity);
        }
        const expand = Math.max(0, profile.eyeHeightScale * eye.userEyeScale - 1);
        if (expand > 0.01) {
          const rimRing = THREE.MathUtils.smoothstep(rEye, 0.45, 0.92) * (1 - THREE.MathUtils.smoothstep(rEye, 0.92, 1.38));
          y += Math.sign(y - eye.refCenterY) * 0.012 * expand * rimRing;
        }
      }

      // 2. Nose refinement (slims MakeHuman bridge/tip cleanly for anime/cel, preserves natural bridge for realism)
      const noseMask = front * Math.exp(-Math.pow(x / 0.16, 2) - Math.pow((y - 0.285) / 0.085, 2));
      const bridgeMask = front * Math.exp(-Math.pow(x / 0.115, 2) - Math.pow((y - 0.365) / 0.075, 2));
      const tipMask = front * Math.exp(-Math.pow(x / 0.12, 2) - Math.pow((y - 0.268) / 0.045, 2));
      if (profile.noseRefinement > 0.05) {
        x *= 1 - profile.noseRefinement * 0.14 * noseMask;
        z -= profile.noseRefinement * 0.03 * tipMask;
        z -= profile.noseRefinement * 0.016 * bridgeMask;
      }
      if (pal.noseStyle === 'aquiline') {
        z += bridgeMask * 0.055 + noseMask * 0.035;
      } else if (pal.noseStyle === 'straight') {
        z += bridgeMask * 0.034;
      } else if (pal.noseStyle === 'button') {
        z -= noseMask * 0.042;
        y += tipMask * 0.014;
      } else if (pal.noseStyle === 'broad') {
        x *= 1 + 0.13 * noseMask;
      } else {
        x *= 1 - 0.07 * noseMask;
        z -= 0.012 * tipMask;
      }

      // 3. Mandibular jaw corner (restricted to true jaw angle y in [-0.02, 0.22] so cheeks never puff out)
      const jawAngle =
        Math.exp(-Math.pow((y - 0.105) / 0.098, 2)) * THREE.MathUtils.smoothstep(Math.abs(x), 0.23, 0.6) * THREE.MathUtils.smoothstep(z, -0.1, 0.65);
      x *= 1 + (jawScale - 1) * 0.72 * jawAngle;
      if (pal.faceShape === 'square') {
        y -= 0.026 * jawAngle * THREE.MathUtils.smoothstep(Math.abs(x), 0.42, 0.75);
      }

      // 4. Zygomatic cheekbone & buccal fullness
      const zygoma = front * Math.exp(-Math.pow((Math.abs(x) - 0.56) / 0.22, 2) - Math.pow((y - 0.31) / 0.085, 2));
      const buccal = front * Math.exp(-Math.pow((Math.abs(x) - 0.43) / 0.21, 2) - Math.pow((y - 0.205) / 0.078, 2));
      const zygomaBoost = pal.faceShape === 'diamond' ? 0.042 : pal.faceShape === 'heart' ? 0.024 : pal.faceShape === 'round' ? 0.022 : 0;
      const buccalBoost = (pal.faceShape === 'round' ? 0.044 : 0) + softness * 0.032 - (pal.faceShape === 'heart' ? 0.018 : 0);
      x *= 1 + zygomaBoost * zygoma + buccalBoost * buccal;
      z += 0.018 * zygomaBoost * zygoma;

      // 5. Monotonic chin length & taper (strictly zero above y=0.116 so lower lip never folds)
      const chinWeight = front * (1 - THREE.MathUtils.smoothstep(y, 0.032, 0.116)) * Math.exp(-Math.pow(x / 0.54, 4));
      const baseChinShift = pal.faceShape === 'long' ? -0.045 : pal.faceShape === 'round' ? 0.024 : pal.faceShape === 'heart' ? -0.014 : 0;
      const chinDelta = THREE.MathUtils.clamp(baseChinShift - 0.16 * (chinScale - 1), -0.085, 0.036);
      y += chinDelta * chinWeight;
      z += (pal.faceShape === 'heart' ? 0.024 : 0.012) * chinWeight;
      if (pal.faceShape === 'heart') {
        x *= 1 - 0.08 * chinWeight;
      }

      // 6. Crisp jawline / submental cervicomental tuck (eliminates double-chin sag in profile)
      const submental =
        THREE.MathUtils.smoothstep(y, -0.078, -0.02) *
        (1 - THREE.MathUtils.smoothstep(y, -0.01, 0.075)) *
        THREE.MathUtils.smoothstep(z, 0.18, 0.68) *
        Math.exp(-Math.pow(x / 0.55, 2));
      y += 0.038 * submental;
      z -= 0.095 * submental;

      // 7. Lip fullness
      const lipMask = front * Math.exp(-Math.pow(x / 0.21, 2) - Math.pow((y - 0.151) / 0.038, 2));
      z += lip * lipMask;

      // 8. Compute Taubin smoothing mask (soften cheek/nasolabial/jaw folds without blurring eyes, nose tip, lips, or ears)
      const inSkinBand =
        THREE.MathUtils.smoothstep(z, 0.22, 0.45) * THREE.MathUtils.smoothstep(y, -0.04, 0.06) * (1 - THREE.MathUtils.smoothstep(y, 0.5, 0.64));
      const eyeProtect = THREE.MathUtils.smoothstep(rEye, 1.15, 1.48);
      const noseProtect = 1 - Math.exp(-Math.pow(x / 0.14, 2) - Math.pow((y - 0.28) / 0.07, 2));
      const mouthProtect = 1 - Math.exp(-Math.pow(x / 0.22, 2) - Math.pow((y - 0.151) / 0.042, 2));
      const earProtect = 1 - THREE.MathUtils.smoothstep(Math.abs(x), 0.66, 0.8);
      smoothWeights[i] = inSkinBand * eyeProtect * noseProtect * mouthProtect * earProtect;
    }

    refCoords[i * 3] = x;
    refCoords[i * 3 + 1] = y;
    refCoords[i * 3 + 2] = z;
  }

  if (!buzz && profile.cheekSmoothPasses > 0) {
    taubinSmoothMasked(refCoords, headAdjacency(), smoothWeights, profile.cheekSmoothPasses);
  }

  // Scale to meters and join lower throat/nape cleanly to the neck cylinder without dragging the chin
  const basePositions = new Float32Array(count * 3);
  const smile = new Float32Array(count * 3);
  const smirk = new Float32Array(count * 3);
  const frown = new Float32Array(count * 3);
  const open = new Float32Array(count * 3);

  const mouthY = 0.151 * headH;

  for (let i = 0; i < count; i++) {
    const x = refCoords[i * 3]!;
    const y = refCoords[i * 3 + 1]!;
    const z = refCoords[i * 3 + 2]!;

    const join = (1 - THREE.MathUtils.smoothstep(y, -0.105, 0.015)) * (1 - THREE.MathUtils.smoothstep(z, 0.24, 0.62));
    const a = Math.atan2(x / 0.61, (z + 0.28) / 0.48);
    const ny = (y + 0.12) * headH - neckLen - 0.024;
    const wx = THREE.MathUtils.lerp(x * headR, Math.sin(a) * neckR * 1.16, join);
    const wy = THREE.MathUtils.lerp(y * headH, ny, join);
    const wz = THREE.MathUtils.lerp(z * headR, Math.cos(a) * neckR * 1.09, join);

    positions.setXYZ(i, wx, wy, wz);
    basePositions[i * 3] = wx;
    basePositions[i * 3 + 1] = wy;
    basePositions[i * 3 + 2] = wz;

    if (!buzz && wz > 0.55 * headR) {
      const mFront = THREE.MathUtils.smoothstep(wz, 0.72 * headR, 1.0 * headR);
      const dyMouth = wy - mouthY;
      const absX = Math.abs(wx);
      const xScale = headR / 0.097;
      const yScale = headH / 0.233;

      const mouthBandY = Math.exp(-Math.pow((dyMouth + 0.002 * yScale) / (0.021 * yScale), 2));
      const mouthMask = mFront * mouthBandY * (1 - THREE.MathUtils.smoothstep(absX, 0.024 * xScale, 0.036 * xScale));
      const cornerRamp = THREE.MathUtils.smoothstep(absX, 0.004 * xScale, 0.025 * xScale);
      const cheekLift =
        mFront * Math.exp(-Math.pow((absX - 0.034 * xScale) / (0.018 * xScale), 2) - Math.pow((wy - 0.31 * headH) / (0.022 * yScale), 2));

      smile[i * 3] = Math.sign(wx) * 0.0014 * mouthMask * cornerRamp;
      smile[i * 3 + 1] = (0.0004 + 0.0024 * cornerRamp) * mouthMask + 0.0014 * cheekLift;
      smile[i * 3 + 2] = -0.0018 * mouthMask * cornerRamp + 0.0012 * cheekLift;

      const smirkSide = wx >= 0 ? THREE.MathUtils.smoothstep(wx, 0, 0.024 * xScale) : -0.18 * cornerRamp;
      smirk[i * 3] = wx > 0 ? 0.0016 * mouthMask * cornerRamp : 0;
      smirk[i * 3 + 1] = 0.0038 * mouthMask * smirkSide;
      smirk[i * 3 + 2] = -0.0018 * mouthMask * Math.max(0, smirkSide);

      frown[i * 3 + 1] = -0.0024 * mouthMask * cornerRamp;
      frown[i * 3 + 2] = -0.0006 * mouthMask * cornerRamp;

      const lowerLipZone =
        mFront * Math.exp(-Math.pow(wx / (0.016 * xScale), 2)) * Math.exp(-Math.pow((dyMouth + 0.005 * yScale) / (0.007 * yScale), 2));
      open[i * 3 + 1] = -0.0035 * lowerLipZone;
      open[i * 3 + 2] = -0.0012 * lowerLipZone;
    }
  }

  geometry.computeVertexNormals();

  if (buzz) {
    const n = geometry.getAttribute('normal');
    const point = new THREE.Vector3(),
      direction = new THREE.Vector3();
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).addScaledVector(direction.fromBufferAttribute(n, i), headH * 0.01);
      positions.setXYZ(i, point.x, point.y, point.z);
    }
  }

  const eyeY = eye.refCenterY * headH;
  const eyeX = eye.refCenterX * headR;
  const eyeZ = 0.808 * headR;
  const eyeRadius = 0.168 * headR * profile.eyeWidthScale * eye.userEyeScale;

  return {
    geometry,
    anchors: {
      headH,
      headR,
      leftEyeCenter: new THREE.Vector3(eyeX, eyeY, eyeZ),
      rightEyeCenter: new THREE.Vector3(-eyeX, eyeY, eyeZ),
      eyeRadius,
      eyeHalfWidth: eye.refRadiusX * headR * 0.94,
      eyeHalfHeight: eye.refRadiusY * headH * 0.96,
      eyeSocketSpec: eye,
      browY: 0.482 * headH,
      browZ: 0.968 * headR,
      mouthCenter: new THREE.Vector3(0, mouthY, 1.052 * headR),
      earCenterX: 0.86 * headR,
      earTopY: 0.56 * headH,
      earBottomY: 0.21 * headH,
      earZ: -0.04 * headR,
    },
    morphs: { basePositions, smile, smirk, frown, open },
  };
}

export function applyHeadExpressionMorph(
  geometry: THREE.BufferGeometry,
  morphs: HeadExpressionMorphs,
  weights: { smile?: number; smirk?: number; frown?: number; open?: number },
): void {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const arr = pos.array as Float32Array;
  const s = weights.smile ?? 0;
  const k = weights.smirk ?? 0;
  const f = weights.frown ?? 0;
  const o = weights.open ?? 0;
  const { basePositions, smile, smirk, frown, open } = morphs;

  for (let i = 0; i < arr.length; i++) {
    arr[i] = basePositions[i]! + s * smile[i]! + k * smirk[i]! + f * frown[i]! + o * open[i]!;
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
}

export function sculptedHead(
  pal: RigPalette,
  headH: number,
  headR: number,
  neckLen: number,
  neckR: number,
  softness: number,
  _eyeScale: number,
  buzz = false,
): THREE.BufferGeometry {
  return buildSculptedHeadData(pal, headH, headR, neckLen, neckR, softness, DEFAULT_ANIME_PROFILE, buzz).geometry;
}

export function sculptedHand(buildScale: number, targetWristR?: number): THREE.BufferGeometry {
  const g = reference.hand.clone();
  // Centre the proximal wrist loop on the forearm, matching the exact forearm wristR so there is zero step seam.
  const pos = g.getAttribute('position');
  const baseWristR = (targetWristR ?? 0.021 * buildScale) / Math.max(0.001, buildScale);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const join = THREE.MathUtils.smoothstep(y, -0.036, 0.004);
    const x = pos.getX(i) + 0.009,
      z = pos.getZ(i) + 0.0015;
    const angle = Math.atan2(x / 0.021, z / 0.0185);
    const radius = baseWristR * (1.03 - 0.05 * THREE.MathUtils.smoothstep(y, -0.004, 0.01));
    const px = THREE.MathUtils.lerp(x, Math.sin(angle) * radius, join);
    const pz = THREE.MathUtils.lerp(z, Math.cos(angle) * radius * 0.89, join);
    const twist = 0.36 * (1 - join);
    pos.setXYZ(
      i,
      (px * Math.cos(twist) + pz * Math.sin(twist)) * buildScale,
      y * buildScale,
      (pz * Math.cos(twist) - px * Math.sin(twist)) * buildScale,
    );
  }
  g.computeVertexNormals();
  return g;
}
