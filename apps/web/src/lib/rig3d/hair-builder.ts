import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { HairBackId, HairBangsId, HairTextureId, RigPalette } from '@lifesim/bundled';
import { buildSculptedHeadData, type HeadFeatureAnchors } from './sculpted-anatomy';
import type { RigStyleProfile } from './style-profile';

export interface ModularHairSlots {
  root: THREE.Group;
  scalpMesh: THREE.Mesh;
  bangsGroup: THREE.Group;
  sidesGroup: THREE.Group;
  backGroup: THREE.Group;
  geometries: THREE.BufferGeometry[];
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function textureWaveOffset(texture: HairTextureId, t: number, phase: number): number {
  const amp = texture === 'coily' ? 0.12 : texture === 'curly' ? 0.08 : texture === 'wavy' ? 0.04 : 0.005;
  const freq = texture === 'coily' ? 15 : texture === 'curly' ? 10.5 : 6.0;
  return amp * Math.sin(t * freq + phase) * THREE.MathUtils.smoothstep(t, 0.15, 0.55);
}

/** Build a sculpted crescent-cross-section 3D hair lock along a CatmullRom curve. */
export function buildSculptedHairLockGeometry(
  pts: THREE.Vector3[],
  baseWidth: number,
  tipWidth: number,
  thickness: number,
  segments = 18,
  camber = 0.14,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts);
  const crossPts = 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const pos = curve.getPoint(t);
    const tangent = curve.getTangent(t).normalize();

    const radial = new THREE.Vector3(pos.x, 0.06 * pos.y, pos.z);
    if (radial.lengthSq() < 0.0001) radial.set(0, 0, 1);
    radial.normalize();
    const across = new THREE.Vector3().crossVectors(radial, tangent);
    if (across.lengthSq() < 0.0001) across.set(1, 0, 0);
    across.normalize();
    const outward = new THREE.Vector3().crossVectors(tangent, across).normalize();

    const rootEase = t < 0.1 ? 0.72 + (t / 0.1) * 0.28 : 1;
    const tipTaper = 1 - Math.pow(t, 2.2);
    const w = (baseWidth * (1 - t) + tipWidth * t) * rootEase * (0.28 + 0.72 * tipTaper);
    const th = thickness * (0.3 + 0.7 * (1 - t * 0.78));

    for (let j = 0; j <= crossPts; j++) {
      const u = j / crossPts;
      const angle = u * Math.PI * 2;
      const sx = Math.cos(angle);
      const sy = Math.sin(angle);
      const arch = camber * w * (1 - sx * sx);
      const vx = pos.x + across.x * sx * w + outward.x * (sy * th + arch);
      const vy = pos.y + across.y * sx * w + outward.y * (sy * th + arch);
      const vz = pos.z + across.z * sx * w + outward.z * (sy * th + arch);
      positions.push(vx, vy, vz);
      uvs.push(u, 1 - t);
    }
  }

  const cols = crossPts + 1;
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < crossPts; j++) {
      const a = i * cols + j;
      const b = a + cols;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Smooth form-fitting inner scalp cap with inward-tucked hairline border (zero forehead black edge). */
function buildSmoothScalpCap(headR: number, headH: number, bangs: HairBangsId, back: HairBackId, waveAmp: number): THREE.BufferGeometry {
  const rows = 24;
  const sectors = 64;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const isUpdo = back === 'top-bun' || back === 'low-ponytail' || back === 'twin-braids';
  const napeRefY = back === 'cropped' ? 0.17 : isUpdo ? 0.22 : 0.24;
  const frontHairlineY = bangs === 'none' || bangs === 'pushed-back' ? 0.67 : 0.63;

  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    for (let j = 0; j <= sectors; j++) {
      const u = j / sectors;
      const phi = (u - 0.5) * Math.PI * 2;
      const angle = Math.abs(phi);

      const temple = THREE.MathUtils.smoothstep(angle, 0.58, 1.38);
      const earArch = 0.16 * Math.exp(-Math.pow(angle - 1.68, 2) / 0.14);
      const backBlend = THREE.MathUtils.smoothstep(angle, 1.75, 2.75);

      const hemRefY = THREE.MathUtils.lerp(frontHairlineY, 0.34 + earArch, temple) * (1 - backBlend) + napeRefY * backBlend;
      const equator = 0.45;
      const rise = 0.505;
      const maxTheta = Math.acos(clamp((hemRefY - equator) / rise, -0.55, 0.98));
      const theta = maxTheta * t;

      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      // Tuck hairline edge smoothly into skull so no sharp edge or rim shadow hangs over forehead
      const rimTuck = Math.pow(Math.max(0, (t - 0.84) / 0.16), 2) * 0.08;
      const fullness = 1.07 + waveAmp * 0.14 * (isUpdo ? 0.3 : 1) * sinT - rimTuck;

      const x = headR * Math.sin(phi) * sinT * fullness;
      const napeTuck = backBlend * Math.max(0, t - 0.55) * 0.22 * headR;
      const z = headR * (Math.cos(phi) * sinT * (fullness + 0.035) - 0.04) + napeTuck;
      const y = headH * (equator + rise * cosT);

      positions.push(x, y, z);
      uvs.push(u, 1 - t);
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let j = 0; j < sectors; j++) {
      const a = r * (sectors + 1) + j;
      const b = a + sectors + 1;
      if (r > 0) indices.push(a, b, a + 1);
      indices.push(a + 1, b, b + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Continuous smooth draped back hair curtain behind the ears (zero spiky gaps or temple horns). */
function buildDrapedBackCurtain(headR: number, headH: number, back: HairBackId, texture: HairTextureId, endRefY: number): THREE.BufferGeometry {
  const rows = 20;
  const cols = 36;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const isBob = back === 'chin-bob';
  const isCropped = back === 'cropped';
  const waveAmp = texture === 'coily' ? 0.12 : texture === 'curly' ? 0.08 : texture === 'wavy' ? 0.04 : 0.008;
  const angSpan = isCropped ? 0.34 : 0.42; // 0.58*PI .. 1.42*PI wraps cleanly behind ears

  for (let r = 0; r <= rows; r++) {
    const t = r / rows; // 0 = crown-back origin, 1 = bottom hem
    for (let c = 0; c <= cols; c++) {
      const f = c / cols; // 0..1 across back arc
      const ang = THREE.MathUtils.lerp(Math.PI * (1 - angSpan), Math.PI * (1 + angSpan), f);
      const edgeTaper = Math.sin(f * Math.PI); // 0 at outer side edges, 1 at center back

      // Subtle soft scalloped tips at bottom hem (gentle organic wave, never spiky triangles)
      const tipWave = (0.022 * Math.sin(f * Math.PI * 8) + 0.012 * Math.cos(f * Math.PI * 5)) * t * edgeTaper;
      const equator = 0.45;
      const rise = 0.505;
      const crownSplit = 0.36;

      let refY: number;
      let radialNorm: number;
      if (t <= crownSplit) {
        // Follow the spherical scalp dome from top-back crown down to the occipital equator
        const s = t / crownSplit;
        const thetaStart = THREE.MathUtils.lerp(0.95, 0.55, edgeTaper);
        const theta = THREE.MathUtils.lerp(thetaStart, Math.PI * 0.52, s);
        refY = equator + rise * Math.cos(theta);
        radialNorm = 1.065 * Math.sin(theta) * (0.95 + 0.05 * edgeTaper);
      } else {
        const d = (t - crownSplit) / (1 - crownSplit);
        const startY = equator + rise * Math.cos(Math.PI * 0.52);
        const targetEndY = endRefY + (1 - edgeTaper) * (isCropped ? 0.08 : 0.12);
        refY = THREE.MathUtils.lerp(startY, targetEndY, d) + tipWave;
        const flare = isCropped
          ? -0.22 * Math.pow(d, 1.2)
          : isBob
            ? 0.05 * Math.sin(d * Math.PI) - 0.09 * d * d
            : 0.15 * THREE.MathUtils.smoothstep(d, 0.1, 0.85);
        radialNorm = (1.065 + flare) * (0.95 + 0.05 * edgeTaper);
      }

      const radial = headR * radialNorm;
      const wave = waveAmp * headR * Math.sin(t * (texture === 'coily' ? 14 : 7) + f * Math.PI * 6) * THREE.MathUtils.smoothstep(t, 0.25, 0.65);
      const backPush = !isBob && !isCropped ? -0.3 * headR * THREE.MathUtils.smoothstep(t, 0.36, 0.78) : 0;

      const x = Math.sin(ang) * radial + wave * 0.7;
      const z = Math.cos(ang) * radial - 0.04 * headR + backPush + wave * 0.35;
      const y = headH * refY;

      positions.push(x, y, z);
      uvs.push(f, 1 - t);
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + cols + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildModularHairRig(opts: {
  pal: RigPalette;
  anchors: HeadFeatureAnchors;
  profile: RigStyleProfile;
  neckLen: number;
  neckR: number;
  softness: number;
  bangs: HairBangsId;
  back: HairBackId;
  texture: HairTextureId;
  hairMat: THREE.Material;
  accentMat: THREE.Material;
  addTrackedMesh: (mesh: THREE.Mesh, outline?: boolean, outlineScale?: number) => THREE.Mesh;
}): ModularHairSlots {
  const { pal, anchors, profile, neckLen, neckR, softness, bangs, back, texture, hairMat, accentMat, addTrackedMesh } = opts;
  const { headR, headH } = anchors;

  const root = new THREE.Group();
  root.name = 'hair_group';
  const bangsGroup = new THREE.Group();
  bangsGroup.name = 'hair_bangs';
  const sidesGroup = new THREE.Group();
  sidesGroup.name = 'hair_sides';
  const backGroup = new THREE.Group();
  backGroup.name = 'hair_back';
  const geometries: THREE.BufferGeometry[] = [];

  const waveAmp = texture === 'coily' ? 0.16 : texture === 'curly' ? 0.11 : texture === 'wavy' ? 0.05 : 0.01;

  // 1. Slot: Scalp Cap
  if (back === 'buzz') {
    const buzzData = buildSculptedHeadData(pal, headH, headR, neckLen, neckR, softness, profile, true);
    geometries.push(buzzData.geometry);
    const scalpMesh = new THREE.Mesh(buzzData.geometry, hairMat);
    scalpMesh.name = 'hair_cap';
    addTrackedMesh(scalpMesh, false);
    root.add(scalpMesh, bangsGroup, sidesGroup, backGroup);
    return { root, scalpMesh, bangsGroup, sidesGroup, backGroup, geometries };
  }

  const scalpGeo = buildSmoothScalpCap(headR, headH, bangs, back, waveAmp);
  const backHairParts: THREE.BufferGeometry[] = [scalpGeo];

  const addLock = (target: THREE.Group, pts: THREE.Vector3[], baseW: number, tipW: number, thick: number, segs = 18) => {
    const geo = buildSculptedHairLockGeometry(pts, baseW, tipW, thick, segs);
    geometries.push(geo);
    const m = new THREE.Mesh(geo, hairMat);
    addTrackedMesh(m, false);
    target.add(m);
  };

  const addBackLockPart = (pts: THREE.Vector3[], baseW: number, tipW: number, thick: number, segs = 18) => {
    backHairParts.push(buildSculptedHairLockGeometry(pts, baseW, tipW, thick, segs));
  };

  // 2. Slot: Bangs (wide soft-cambered locks anchored into the crown cap, zero gaps or puff)
  if (bangs !== 'none') {
    if (bangs === 'pushed-back') {
      for (const side of [-1, 1]) {
        for (let k = 0; k < 2; k++) {
          const sx = side * (0.16 + k * 0.26) * headR;
          addLock(
            bangsGroup,
            [
              new THREE.Vector3(sx * 0.68, headH * 0.68, headR * 0.88),
              new THREE.Vector3(sx * 0.88, headH * 0.81, headR * 0.72),
              new THREE.Vector3(sx * 0.96, headH * 0.87, headR * 0.24),
              new THREE.Vector3(sx * 0.92, headH * 0.79, -headR * 0.32),
            ],
            headR * 0.3,
            headR * 0.2,
            headR * 0.026,
          );
        }
      }
    } else if (bangs === 'curtain' || bangs === 'parted') {
      const isCurtain = bangs === 'curtain';
      for (const side of [-1, 1]) {
        const counts = isCurtain ? 3 : 2;
        for (let k = 0; k < counts; k++) {
          const spread = 0.12 + k * 0.2;
          const tipY = headH * (isCurtain ? 0.34 + k * 0.05 : 0.48 + k * 0.04);
          const tipZ = headR * (isCurtain ? 0.91 - k * 0.14 : 0.82 - k * 0.12);
          addLock(
            bangsGroup,
            [
              new THREE.Vector3(side * 0.03 * headR, headH * 0.88, headR * 0.42),
              new THREE.Vector3(side * spread * headR, headH * 0.73, headR * 1.03),
              new THREE.Vector3(side * (spread + 0.34) * headR, (headH * 0.7 + tipY) * 0.5, headR * (1.0 - k * 0.06)),
              new THREE.Vector3(side * (spread + 0.52) * headR, tipY, tipZ),
            ],
            headR * (0.28 - k * 0.03),
            headR * 0.09,
            headR * 0.045,
          );
        }
      }
    } else if (bangs === 'side-swept') {
      for (let k = 0; k < 5; k++) {
        const f = k / 4;
        const startX = THREE.MathUtils.lerp(-0.36, 0.14, f) * headR;
        const midX = THREE.MathUtils.lerp(-0.08, 0.52, f) * headR;
        const endX = THREE.MathUtils.lerp(0.16, 0.82, f) * headR;
        const endY = headH * THREE.MathUtils.lerp(0.56, 0.44, f);
        addLock(
          bangsGroup,
          [
            new THREE.Vector3(-0.3 * headR, headH * 0.87, headR * 0.5),
            new THREE.Vector3(startX, headH * 0.73, headR * 1.04),
            new THREE.Vector3(midX, (headH * 0.68 + endY) * 0.5, headR * (1.04 - f * 0.07)),
            new THREE.Vector3(endX, endY, headR * (0.93 - f * 0.24)),
          ],
          headR * (0.25 - f * 0.02),
          headR * 0.08,
          headR * 0.044,
        );
      }
      addLock(
        bangsGroup,
        [
          new THREE.Vector3(-0.34 * headR, headH * 0.86, headR * 0.48),
          new THREE.Vector3(-0.58 * headR, headH * 0.69, headR * 0.92),
          new THREE.Vector3(-0.8 * headR, headH * 0.45, headR * 0.66),
        ],
        headR * 0.24,
        headR * 0.08,
        headR * 0.044,
      );
    } else if (bangs === 'wispy' || bangs === 'blunt') {
      const isBlunt = bangs === 'blunt';
      const count = 7;
      for (let k = 0; k < count; k++) {
        const u = (k / (count - 1)) * 2 - 1;
        const x = u * headR * 0.62;
        const zArch = headR * Math.cos(u * 0.65) * 1.07;
        const lenJitter = isBlunt ? 0.01 * Math.cos(k * 2.1) : 0.04 * Math.sin(k * 2.7) + 0.02;
        const tipY = headH * ((isBlunt ? 0.56 : 0.54) + lenJitter + Math.abs(u) * (isBlunt ? 0.01 : -0.02));
        const sweepX = x * (isBlunt ? 1.04 : 1.12) + (isBlunt ? 0 : Math.sin(k * 1.9) * 0.04 * headR);
        addLock(
          bangsGroup,
          [
            new THREE.Vector3(x * 0.55, headH * 0.89, headR * 0.46),
            new THREE.Vector3(x * 0.9, headH * 0.75, zArch * 1.0),
            new THREE.Vector3(x, headH * 0.65, zArch * 1.02),
            new THREE.Vector3(sweepX, tipY, zArch * 0.97),
          ],
          headR * (isBlunt ? 0.26 : 0.16),
          headR * (isBlunt ? 0.19 : 0.055),
          headR * (isBlunt ? 0.048 : 0.038),
        );
      }
    }
  }
  root.add(bangsGroup);

  // 3. Slot: Side / Temple Locks (frame cheeks naturally in front of ears; zero horn protrusions)
  const isUpdo = back === 'top-bun' || back === 'low-ponytail' || back === 'twin-braids';
  const sideEndRefY = back === 'cropped' ? 0.34 : back === 'chin-bob' ? 0.08 : isUpdo ? 0.25 : back === 'shoulder' ? -0.22 : -0.48;

  for (const side of [-1, 1]) {
    const strands = back === 'cropped' ? 1 : 2;
    for (let s = 0; s < strands; s++) {
      const zFront = headR * (0.48 - s * 0.16);
      const xBase = side * headR * (0.91 + s * 0.03);
      const pts: THREE.Vector3[] = [];
      const steps = 6;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const y = headH * THREE.MathUtils.lerp(0.73, sideEndRefY + s * 0.08, t);
        const wOff = textureWaveOffset(texture, t, side * 1.2 + s) * headR;
        // Tuck the root cleanly inside the scalp dome at t=0 before framing the cheek
        const rootTuck = t < 0.25 ? -0.18 * headR * (1 - t / 0.25) : 0;
        const inward = back === 'chin-bob' ? -0.14 * headR * t * t : back === 'cropped' ? -0.05 * headR * t : 0.04 * headR * Math.sin(t * Math.PI);
        const px = xBase + side * (inward + rootTuck) + wOff * 0.65;
        const pz = zFront + (back === 'chin-bob' ? 0.12 * headR * t : -0.16 * headR * t) + wOff * 0.45;
        pts.push(new THREE.Vector3(px, y, pz));
      }
      addLock(sidesGroup, pts, headR * (back === 'cropped' ? 0.17 : 0.22), headR * (back === 'cropped' ? 0.06 : 0.09), headR * 0.046);
    }
  }
  root.add(sidesGroup);

  // 4. Slot: Back Volume & Length
  const lengthBottomRefY: Record<HairBackId, number> = {
    buzz: 0.25,
    cropped: 0.15,
    'chin-bob': 0.02,
    shoulder: -0.36,
    'mid-back': -0.92,
    'waist-long': -1.58,
    'half-up': -0.75,
    'top-bun': 0.22,
    'low-ponytail': 0.2,
    'twin-braids': 0.2,
  };

  if (back === 'top-bun') {
    const bunGeo = new THREE.SphereGeometry(headR * 0.42, 22, 16);
    bunGeo.scale(1.06, 0.86, 1.0);
    bunGeo.translate(0, headH * 0.96, -headR * 0.34);
    backHairParts.push(bunGeo);
    const tieGeo = new THREE.TorusGeometry(headR * 0.33, 0.0045, 8, 20);
    geometries.push(tieGeo);
    const tie = new THREE.Mesh(tieGeo, accentMat);
    tie.rotation.x = Math.PI * 0.36;
    tie.position.set(0, headH * 0.87, -headR * 0.29);
    addTrackedMesh(tie, false);
    backGroup.add(tie);
  } else if (back === 'low-ponytail') {
    const tieGeo = new THREE.TorusGeometry(headR * 0.16, 0.005, 8, 16);
    geometries.push(tieGeo);
    const tie = new THREE.Mesh(tieGeo, accentMat);
    tie.position.set(0, headH * 0.21, -headR * 1.04);
    addTrackedMesh(tie, false);
    backGroup.add(tie);

    for (let k = -2; k <= 2; k++) {
      const ox = k * headR * 0.1;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 7; i++) {
        const t = i / 7;
        const wOff = textureWaveOffset(texture, t, k * 1.1) * headR;
        pts.push(
          new THREE.Vector3(
            ox * (0.4 + 1.3 * Math.sin(t * Math.PI * 0.8)) + wOff,
            headH * THREE.MathUtils.lerp(0.22, -1.28, t),
            -headR * (1.04 + 0.44 * Math.sin(t * Math.PI * 0.65)) - Math.abs(k) * 0.04 * headR,
          ),
        );
      }
      addBackLockPart(pts, headR * 0.25, headR * 0.1, headR * 0.055);
    }
  } else if (back === 'twin-braids') {
    for (const side of [-1, 1]) {
      const gather = new THREE.Vector3(side * headR * 0.68, headH * 0.22, -headR * 0.68);
      addBackLockPart(
        [
          new THREE.Vector3(side * headR * 0.55, headH * 0.52, -headR * 0.86),
          new THREE.Vector3(side * headR * 0.72, headH * 0.36, -headR * 0.8),
          gather,
        ],
        headR * 0.24,
        headR * 0.14,
        headR * 0.06,
      );
      for (let cord = 0; cord < 3; cord++) {
        const pts: THREE.Vector3[] = [];
        for (let step = 0; step <= 28; step++) {
          const t = step / 28;
          const angle = (cord * Math.PI * 2) / 3 + t * Math.PI * 7;
          const taper = 1 - t * 0.5;
          pts.push(
            new THREE.Vector3(
              headR * (side * (0.68 + 0.3 * Math.sin(t * Math.PI * 0.75)) + 0.1 * taper * Math.cos(angle)),
              headH * (0.22 - 1.18 * t),
              headR * (-0.68 + 1.46 * t + 0.09 * taper * Math.sin(angle)),
            ),
          );
        }
        addBackLockPart(pts, headR * 0.11, headR * 0.05, headR * 0.055, 24);
      }
      const tieGeo = new THREE.TorusGeometry(headR * 0.09, 0.004, 8, 12);
      geometries.push(tieGeo);
      const tie = new THREE.Mesh(tieGeo, accentMat);
      tie.position.set(side * headR * 0.9, headH * -0.82, headR * 0.62);
      tie.rotation.x = Math.PI * 0.5;
      addTrackedMesh(tie, false);
      backGroup.add(tie);
    }
  } else {
    // Seamless draped hair curtain for cropped, chin-bob, shoulder, mid-back, waist-long, half-up
    backHairParts.push(buildDrapedBackCurtain(headR, headH, back, texture, lengthBottomRefY[back]));

    if (back === 'half-up') {
      const halfBunGeo = new THREE.SphereGeometry(headR * 0.28, 16, 12);
      halfBunGeo.translate(0, headH * 0.74, -headR * 0.88);
      backHairParts.push(halfBunGeo);
      const tieGeo = new THREE.TorusGeometry(headR * 0.21, 0.004, 8, 16);
      geometries.push(tieGeo);
      const tie = new THREE.Mesh(tieGeo, accentMat);
      tie.position.set(0, headH * 0.72, -headR * 0.84);
      tie.rotation.x = Math.PI * 0.32;
      addTrackedMesh(tie, false);
      backGroup.add(tie);
    }
  }

  const mergedCapGeo = mergeGeometries(backHairParts, false) ?? scalpGeo;
  for (const part of backHairParts) {
    if (part !== mergedCapGeo) part.dispose();
  }
  geometries.push(mergedCapGeo);
  const scalpMesh = new THREE.Mesh(mergedCapGeo, hairMat);
  scalpMesh.name = 'hair_cap';
  // Keep hair_cap outline disabled to avoid dark BackSide rims along open hairline/hem borders
  addTrackedMesh(scalpMesh, false);
  root.add(scalpMesh, backGroup);

  return { root, scalpMesh, bangsGroup, sidesGroup, backGroup, geometries };
}
