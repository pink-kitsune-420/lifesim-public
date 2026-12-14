import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { HairBackId, HairBangsId, HairTextureId, RigPalette } from '@lifesim/bundled';
import type { RigStyleProfile } from './style-profile';

export interface ModularHairSlots {
  root: THREE.Group;
  scalpMesh: THREE.Mesh;
  bangsGroup: THREE.Group;
  sidesGroup: THREE.Group;
  backGroup: THREE.Group;
  geometries: THREE.BufferGeometry[];
}

export interface UniversalHeadHairAnchors {
  /** Left-to-right half-width of the upper skull in meters (~0.080..0.092m). */
  headRx: number;
  /** Front-to-back half-depth of the skull in meters (~0.098..0.114m). */
  headRz: number;
  /** Vertical reference span from chin-base to crown (~0.22..0.26m). */
  headH: number;
  /** Origin in head-bone local coordinates where normalized hair space (refY = 0..1) starts. */
  origin: THREE.Vector3;
  /** Cranial center Z in head-bone local coordinates. */
  skullCenterZ: number;
  /** Upper-skull reference vertices (in head-bone local coordinates) for collision-free fitting. */
  skullSamples: Float32Array;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function textureWaveOffset(texture: HairTextureId, t: number, phase: number): number {
  const amp = texture === 'coily' ? 0.11 : texture === 'curly' ? 0.075 : texture === 'wavy' ? 0.036 : 0.005;
  const freq = texture === 'coily' ? 14 : texture === 'curly' ? 10 : 5.8;
  return amp * Math.sin(t * freq + phase) * THREE.MathUtils.smoothstep(t, 0.16, 0.56);
}

/** Build a watertight sculpted crescent-cross-section 3D hair lock along a CatmullRom curve using a twist-free Bishop frame. */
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

  const skullOrigin = new THREE.Vector3(0, 0.065, 0.0);
  const prevOutward = new THREE.Vector3();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const pos = curve.getPoint(t);
    const tangent = curve.getTangent(t).normalize();

    const radial = new THREE.Vector3().subVectors(pos, skullOrigin);
    if (radial.lengthSq() < 0.0001) radial.set(0, 0.6, 0.8);
    radial.normalize();

    const projRadial = radial.clone().addScaledVector(tangent, -radial.dot(tangent));
    if (projRadial.lengthSq() < 0.0001) projRadial.set(0, 0, 1);
    projRadial.normalize();

    let outward: THREE.Vector3;
    if (i === 0) {
      outward = projRadial;
    } else {
      // Parallel-transport previous frame and softly guide toward skull outward to hug head cleanly without twisting
      const transported = prevOutward.clone().addScaledVector(tangent, -prevOutward.dot(tangent));
      if (transported.lengthSq() < 0.0001) transported.copy(projRadial);
      else transported.normalize();
      if (transported.dot(projRadial) > -0.2) {
        transported.lerp(projRadial, 0.25).normalize();
      }
      outward = transported;
    }
    prevOutward.copy(outward);

    const across = new THREE.Vector3().crossVectors(outward, tangent);
    if (across.lengthSq() < 0.0001) across.set(1, 0, 0);
    across.normalize();

    const rootEase = t < 0.16 ? 0.42 + (t / 0.16) * 0.58 : 1;
    const tipTaper = 1 - Math.pow(t, 2.2);
    const w = (baseWidth * (1 - t) + tipWidth * t) * rootEase * (0.18 + 0.82 * tipTaper);
    const th = thickness * (0.24 + 0.76 * (1 - t * 0.78));

    for (let j = 0; j < crossPts; j++) {
      const angle = (j / crossPts) * Math.PI * 2;
      const sx = Math.cos(angle);
      const sy = Math.sin(angle);
      const arch = camber * w * (1 - sx * sx);
      const vx = pos.x + across.x * sx * w + outward.x * (sy * th + arch);
      const vy = pos.y + across.y * sx * w + outward.y * (sy * th + arch);
      const vz = pos.z + across.z * sx * w + outward.z * (sy * th + arch);
      positions.push(vx, vy, vz);
      uvs.push(0.5 + 0.5 * sx, 1 - t);
    }
  }

  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < crossPts; j++) {
      const next = (j + 1) % crossPts;
      const a = i * crossPts + j;
      const aNext = i * crossPts + next;
      const b = (i + 1) * crossPts + j;
      const bNext = (i + 1) * crossPts + next;
      // Right-handed (across, outward, tangent): (aNext-a)=+outward, (b-a)=+tangent -> outward x tangent = +across (outward)
      indices.push(a, aNext, b, aNext, bNext, b);
    }
  }

  // Closed root & tip pole caps (0 boundary edges)
  const rootPos = curve.getPoint(0);
  const rootCapIdx = positions.length / 3;
  positions.push(rootPos.x, rootPos.y, rootPos.z);
  uvs.push(0.5, 1);
  for (let j = 0; j < crossPts; j++) {
    const next = (j + 1) % crossPts;
    indices.push(rootCapIdx, next, j);
  }

  const tipPos = curve.getPoint(1);
  const tipCapIdx = positions.length / 3;
  positions.push(tipPos.x, tipPos.y, tipPos.z);
  uvs.push(0.5, 0);
  const lastRing = segments * crossPts;
  for (let j = 0; j < crossPts; j++) {
    const next = (j + 1) % crossPts;
    indices.push(tipCapIdx, lastRing + j, lastRing + next);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build a spherical max-radius lookup over ALL morphed upper-skull vertices (36 azimuth x 22 elevation)
 * and push hair vertices outside the 3x3 local maximum + minClearance so no crown scalp pokes through.
 */
function createSkullFitter(anchors: UniversalHeadHairAnchors) {
  const cx = anchors.origin.x;
  const cy = anchors.origin.y + anchors.headH * 0.54;
  const cz = anchors.skullCenterZ;
  const samples = anchors.skullSamples;

  const NAZ = 36;
  const NEL = 22;
  const grid = new Float32Array(NAZ * NEL);
  for (let s = 0; s < samples.length; s += 3) {
    const sx = samples[s]! - cx;
    const sy = samples[s + 1]! - cy;
    const sz = samples[s + 2]! - cz;
    const r = Math.hypot(sx, sy, sz);
    if (r < 0.01) continue;
    const phi = Math.atan2(sx, sz); // -pi..pi
    const cosT = Math.max(-1, Math.min(1, sy / r));
    const el = Math.acos(cosT); // 0..pi
    const ai = Math.min(NAZ - 1, Math.max(0, Math.floor(((phi + Math.PI) / (Math.PI * 2)) * NAZ)));
    const ei = Math.min(NEL - 1, Math.max(0, Math.floor((el / Math.PI) * NEL)));
    const idx = ei * NAZ + ai;
    if (r > grid[idx]!) grid[idx] = r;
  }

  // Fill empty pole/sparse cells via 2-pass neighbor max so crown vertices never fall through grid==0
  for (let pass = 0; pass < 2; pass++) {
    const prev = grid.slice();
    for (let ei = 0; ei < NEL; ei++) {
      for (let ai = 0; ai < NAZ; ai++) {
        if (prev[ei * NAZ + ai]! > 0) continue;
        let best = 0;
        for (let de = -1; de <= 1; de++) {
          const e2 = Math.min(NEL - 1, Math.max(0, ei + de));
          for (let da = -1; da <= 1; da++) {
            const a2 = (ai + da + NAZ) % NAZ;
            const v = prev[e2 * NAZ + a2]!;
            if (v > best) best = v;
          }
        }
        if (best > 0) grid[ei * NAZ + ai] = best;
      }
    }
  }

  // Every lock on this head uses the same morphed skull.
  return (geo: THREE.BufferGeometry, minClearance = 0.0065) => {
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      if (vy < anchors.origin.y + anchors.headH * 0.25) continue;

      const dx = vx - cx;
      const dy = vy - cy;
      const dz = vz - cz;
      const len = Math.hypot(dx, dy, dz);
      if (len < 0.001) continue;
      const phi = Math.atan2(dx, dz);
      const el = Math.acos(Math.max(-1, Math.min(1, dy / len)));
      const ai = Math.min(NAZ - 1, Math.max(0, Math.floor(((phi + Math.PI) / (Math.PI * 2)) * NAZ)));
      const ei = Math.min(NEL - 1, Math.max(0, Math.floor((el / Math.PI) * NEL)));

      let maxR = 0;
      for (let de = -1; de <= 1; de++) {
        const e2 = Math.min(NEL - 1, Math.max(0, ei + de));
        for (let da = -1; da <= 1; da++) {
          const a2 = (ai + da + NAZ) % NAZ;
          const val = grid[e2 * NAZ + a2]!;
          if (val > maxR) maxR = val;
        }
      }

      const crownBoost = dy > 0 ? 0.0022 : 0;
      if (maxR > 0 && len < maxR + minClearance + crownBoost) {
        const scale = (maxR + minClearance + crownBoost) / len;
        pos.setXYZ(i, cx + dx * scale, cy + dy * scale, cz + dz * scale);
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  };
}

function buildSmoothScalpCap(
  fit: ReturnType<typeof createSkullFitter>,
  anchors: UniversalHeadHairAnchors,
  bangs: HairBangsId,
  back: HairBackId,
  waveAmp: number,
): THREE.BufferGeometry {
  const { headRx, headRz, headH, origin, skullCenterZ } = anchors;
  const rows = 28;
  const sectors = 64;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const isUpdo = back === 'top-bun' || back === 'low-ponytail' || back === 'twin-braids';
  const napeRefY = back === 'cropped' ? 0.17 : isUpdo ? 0.22 : 0.24;
  const frontHairlineY = bangs === 'none' || bangs === 'pushed-back' ? 0.72 : 0.71;

  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    for (let j = 0; j <= sectors; j++) {
      const u = j / sectors;
      const phi = (u - 0.5) * Math.PI * 2;
      const angle = Math.abs(phi);

      const temple = THREE.MathUtils.smoothstep(angle, 0.55, 1.35);
      const earArch = 0.15 * Math.exp(-Math.pow(angle - 1.65, 2) / 0.14);
      const backBlend = THREE.MathUtils.smoothstep(angle, 1.72, 2.72);

      const hemRefY = THREE.MathUtils.lerp(frontHairlineY, 0.34 + earArch, temple) * (1 - backBlend) + napeRefY * backBlend;
      const equator = 0.48;
      const rise = 0.535;
      const maxTheta = Math.acos(clamp((hemRefY - equator) / rise, -0.58, 0.98));
      const theta = maxTheta * t;

      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const rimTuck = Math.pow(Math.max(0, (t - 0.88) / 0.12), 2) * 0.03;
      const fullness = 1.078 + waveAmp * 0.12 * (isUpdo ? 0.25 : 1) * sinT - rimTuck;

      const x = origin.x + headRx * Math.sin(phi) * sinT * fullness;
      const napeTuck = backBlend * Math.max(0, t - 0.62) * 0.12 * headRz;
      const z = skullCenterZ + headRz * Math.cos(phi) * sinT * (fullness + 0.03) + napeTuck;
      const y = origin.y + headH * (equator + rise * cosT);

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
  fit(geo, 0.0075);
  return geo;
}

function buildDrapedBackCurtain(
  fit: ReturnType<typeof createSkullFitter>,
  anchors: UniversalHeadHairAnchors,
  back: HairBackId,
  texture: HairTextureId,
  endRefY: number,
): THREE.BufferGeometry {
  const { headRx, headRz, headH, origin, skullCenterZ } = anchors;
  const rows = 20;
  const cols = 36;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const isBob = back === 'chin-bob';
  const isCropped = back === 'cropped';
  const waveAmp = texture === 'coily' ? 0.11 : texture === 'curly' ? 0.075 : texture === 'wavy' ? 0.036 : 0.007;
  const angSpan = isCropped ? 0.34 : 0.42;

  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    for (let c = 0; c <= cols; c++) {
      const f = c / cols;
      const ang = THREE.MathUtils.lerp(Math.PI * (1 - angSpan), Math.PI * (1 + angSpan), f);
      const edgeTaper = Math.sin(f * Math.PI);
      const tipWave = (0.02 * Math.sin(f * Math.PI * 8) + 0.01 * Math.cos(f * Math.PI * 5)) * t * edgeTaper;

      const equator = 0.48;
      const rise = 0.525;
      const crownSplit = 0.36;

      let refY: number;
      let radialNorm: number;
      if (t <= crownSplit) {
        const s = t / crownSplit;
        const thetaStart = THREE.MathUtils.lerp(0.95, 0.55, edgeTaper);
        const theta = THREE.MathUtils.lerp(thetaStart, Math.PI * 0.52, s);
        refY = equator + rise * Math.cos(theta);
        radialNorm = 1.07 * Math.sin(theta) * (0.95 + 0.05 * edgeTaper);
      } else {
        const d = (t - crownSplit) / (1 - crownSplit);
        const startY = equator + rise * Math.cos(Math.PI * 0.52);
        const targetEndY = endRefY + (1 - edgeTaper) * (isCropped ? 0.08 : 0.12);
        refY = THREE.MathUtils.lerp(startY, targetEndY, d) + tipWave;
        const flare = isCropped
          ? -0.22 * Math.pow(d, 1.2)
          : isBob
            ? 0.05 * Math.sin(d * Math.PI) - 0.08 * d * d
            : 0.14 * THREE.MathUtils.smoothstep(d, 0.12, 0.85);
        radialNorm = (1.07 + flare) * (0.95 + 0.05 * edgeTaper);
      }

      const rx = headRx * radialNorm;
      const rz = headRz * radialNorm;
      const wave = waveAmp * headRx * Math.sin(t * (texture === 'coily' ? 14 : 7) + f * Math.PI * 6) * THREE.MathUtils.smoothstep(t, 0.25, 0.65);
      const backPush = !isBob && !isCropped ? -0.26 * headRz * THREE.MathUtils.smoothstep(t, 0.36, 0.78) : 0;

      const x = origin.x + Math.sin(ang) * rx + wave * 0.65;
      const z = skullCenterZ + Math.cos(ang) * rz + backPush + wave * 0.35;
      const y = origin.y + headH * refY;

      positions.push(x, y, z);
      uvs.push(f, 1 - t);
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + cols + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  fit(geo, 0.0115);
  return geo;
}

// One unmounted shape per editing view. Keep only CPU geometry and fitted
// coordinates. A colour change always picks up the new materials. A change
// to even one skull sample invalidates the fit.
interface HairFit {
  bangs: HairBangsId;
  back: HairBackId;
  texture: HairTextureId;
  anchors: UniversalHeadHairAnchors;
  parts: {
    slot: number;
    name: string;
    geometry: THREE.BufferGeometry;
    position: THREE.Vector3;
    rotation: THREE.Euler;
  }[];
}

const lastFit = new WeakMap<object, HairFit>();

function sameHead(a: UniversalHeadHairAnchors, b: UniversalHeadHairAnchors) {
  if (
    a.headRx !== b.headRx ||
    a.headRz !== b.headRz ||
    a.headH !== b.headH ||
    a.skullCenterZ !== b.skullCenterZ ||
    !a.origin.equals(b.origin) ||
    a.skullSamples.length !== b.skullSamples.length
  )
    return false;
  for (let i = 0; i < a.skullSamples.length; i++) if (!Object.is(a.skullSamples[i], b.skullSamples[i])) return false;
  return true;
}

/** Build modular 4-slot 3D hair (scalp/cap, bangs, sides, back) aligned to MakeHuman's morphed skull. */
export function buildUniversalHairSlots(opts: {
  fitScope?: object;
  pal: RigPalette;
  anchors: UniversalHeadHairAnchors;
  profile: RigStyleProfile;
  bangs: HairBangsId;
  back: HairBackId;
  texture: HairTextureId;
  hairMat: THREE.Material;
  strandMat?: THREE.Material;
  accentMat: THREE.Material;
  addTrackedMesh: (mesh: THREE.Mesh, outline?: boolean) => THREE.Mesh;
}): ModularHairSlots {
  const { anchors, bangs, back, texture, hairMat, strandMat, accentMat, addTrackedMesh } = opts;

  const activeStrandMat = strandMat ?? hairMat;
  const { headRx, headRz, headH, origin, skullCenterZ } = anchors;
  const headR = (headRx + headRz) * 0.5;

  const p = (nx: number, refY: number, nz: number): THREE.Vector3 =>
    new THREE.Vector3(origin.x + nx * headRx, origin.y + refY * headH, skullCenterZ + nz * headRz);

  const root = new THREE.Group();
  root.name = 'hair_group';
  const bangsGroup = new THREE.Group();
  bangsGroup.name = 'hair_bangs';
  const sidesGroup = new THREE.Group();
  sidesGroup.name = 'hair_sides';
  const backGroup = new THREE.Group();
  backGroup.name = 'hair_back';
  const geometries: THREE.BufferGeometry[] = [];

  const scope = opts.fitScope;
  const slots = [bangsGroup, sidesGroup, backGroup, root];
  const finish = (scalpMesh: THREE.Mesh) => {
    if (back === 'buzz') root.add(scalpMesh, bangsGroup, sidesGroup, backGroup);
    else root.add(bangsGroup, sidesGroup, scalpMesh, backGroup);
    return { root, scalpMesh, bangsGroup, sidesGroup, backGroup, geometries };
  };
  const cached = scope && lastFit.get(scope);
  if (cached && cached.bangs === bangs && cached.back === back && cached.texture === texture && sameHead(cached.anchors, anchors)) {
    let scalpMesh: THREE.Mesh | undefined;
    for (const part of cached.parts) {
      const geometry = part.geometry.clone();
      geometries.push(geometry);
      const target = slots[part.slot]!;
      const mesh = new THREE.Mesh(geometry, target === root ? hairMat : target === backGroup ? accentMat : activeStrandMat);
      mesh.name = part.name;
      mesh.position.copy(part.position);
      mesh.rotation.copy(part.rotation);
      addTrackedMesh(mesh, false);
      if (target === root) scalpMesh = mesh;
      else target.add(mesh);
    }
    return finish(scalpMesh!);
  }
  const parts: HairFit['parts'] = [];
  const mount = (target: THREE.Group, mesh: THREE.Mesh) => {
    if (scope)
      parts.push({
        slot: slots.indexOf(target),
        name: mesh.name,
        geometry: mesh.geometry.clone(),
        position: mesh.position.clone(),
        rotation: mesh.rotation.clone(),
      });
    addTrackedMesh(mesh, false);
    if (target !== root) target.add(mesh);
    else if (scope)
      lastFit.set(scope, {
        bangs,
        back,
        texture,
        anchors: { ...anchors, origin: anchors.origin.clone(), skullSamples: anchors.skullSamples.slice() },
        parts,
      });
  };
  const fit = createSkullFitter(anchors);
  const waveAmp = texture === 'coily' ? 0.16 : texture === 'curly' ? 0.11 : texture === 'wavy' ? 0.05 : 0.01;

  if (back === 'buzz') {
    const buzzGeo = buildSmoothScalpCap(fit, anchors, 'none', 'cropped', 0.0);
    geometries.push(buzzGeo);
    const scalpMesh = new THREE.Mesh(buzzGeo, hairMat);
    scalpMesh.name = 'hair_cap';
    mount(root, scalpMesh);
    return finish(scalpMesh);
  }

  const scalpGeo = buildSmoothScalpCap(fit, anchors, bangs, back, waveAmp);
  const backHairParts: THREE.BufferGeometry[] = [scalpGeo];

  const addLock = (target: THREE.Group, pts: THREE.Vector3[], baseW: number, tipW: number, thick: number, segs = 18, clearance = 0.0115) => {
    // Broad silky ribbon geometry sitting cleanly above scalpGeo (0.0115+ vs 0.0075) with zero Z-fighting
    const geo = buildSculptedHairLockGeometry(pts, baseW * 1.08, Math.max(tipW * 1.32, baseW * 0.48), thick * 0.78, segs, 0.12);
    fit(geo, clearance);
    geometries.push(geo);
    const m = new THREE.Mesh(geo, activeStrandMat);
    mount(target, m);
  };

  const addBackLockPart = (pts: THREE.Vector3[], baseW: number, tipW: number, thick: number, segs = 18) => {
    const geo = buildSculptedHairLockGeometry(pts, baseW * 1.18, tipW * 1.15, thick, segs, 0.1);
    fit(geo, 0.0095);
    backHairParts.push(geo);
  };

  // Bangs (hugging true cranium forehead & temples cleanly without duck-bill projection)
  if (bangs !== 'none') {
    if (bangs === 'pushed-back') {
      for (const side of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          const sx = side * (0.14 + k * 0.22);
          addLock(
            bangsGroup,
            [p(sx * 0.62, 0.72, 0.8), p(sx * 0.8, 0.87, 0.58), p(sx * 0.89, 0.96, 0.16), p(sx * 0.86, 0.88, -0.34)],
            headR * 0.2,
            headR * 0.15,
            headR * 0.022,
            18,
            0.0105,
          );
        }
      }
    } else if (bangs === 'curtain' || bangs === 'parted') {
      const isCurtain = bangs === 'curtain';
      for (const side of [-1, 1]) {
        const counts = isCurtain ? 3 : 2;
        for (let k = 0; k < counts; k++) {
          const spread = 0.24 + k * 0.2;
          const midRefY = isCurtain ? 0.68 + k * 0.025 : 0.71 + k * 0.025;
          const tipRefY = isCurtain ? 0.45 + k * 0.04 : 0.52 + k * 0.04;
          const tipNz = isCurtain ? 0.66 - k * 0.15 : 0.62 - k * 0.13;
          addLock(
            bangsGroup,
            [
              p(side * 0.05, 0.93, 0.36),
              p(side * spread, 0.81, 0.88),
              p(side * (spread + 0.38), midRefY, 0.79 - k * 0.09),
              p(side * (spread + 0.52), tipRefY, tipNz),
            ],
            headR * (0.22 - k * 0.02),
            headR * 0.14,
            headR * 0.024,
          );
        }
      }
    } else if (bangs === 'side-swept') {
      for (let k = 0; k < 4; k++) {
        const f = k / 3;
        const startX = THREE.MathUtils.lerp(-0.34, 0.18, f);
        const midX = THREE.MathUtils.lerp(0.06, 0.62, f);
        const endX = THREE.MathUtils.lerp(0.42, 0.9, f);
        const endY = THREE.MathUtils.lerp(0.67, 0.56, f);
        addLock(
          bangsGroup,
          [p(-0.26, 0.92, 0.4), p(startX, 0.81, 0.9), p(midX, (0.75 + endY) * 0.5, 0.86 - f * 0.08), p(endX, endY, 0.7 - f * 0.18)],
          headR * 0.21,
          headR * 0.14,
          headR * 0.023,
        );
      }
    } else if (bangs === 'wispy' || bangs === 'blunt') {
      const isBlunt = bangs === 'blunt';
      const count = 6;
      for (let k = 0; k < count; k++) {
        const u = (k / (count - 1)) * 2 - 1;
        const nx = u * 0.6;
        const nzArch = Math.cos(u * 0.65) * 0.88;
        const lenJitter = isBlunt ? 0.008 * Math.cos(k * 2.1) : 0.02 * Math.sin(k * 2.7) + 0.008;
        const tipY = (isBlunt ? 0.66 : 0.64) + lenJitter + Math.abs(u) * (isBlunt ? 0.008 : -0.024);
        const sweepX = nx * (isBlunt ? 1.02 : 1.06) + (isBlunt ? 0 : Math.sin(k * 1.9) * 0.025);
        addLock(
          bangsGroup,
          [p(nx * 0.5, 0.93, 0.36), p(nx * 0.86, 0.83, nzArch * 0.92), p(nx, 0.73, nzArch * 0.98), p(sweepX, tipY, nzArch * 0.94)],
          headR * (isBlunt ? 0.22 : 0.17),
          headR * (isBlunt ? 0.17 : 0.095),
          headR * (isBlunt ? 0.028 : 0.022),
        );
      }
    }
  }

  // Sides / softly tucked temple framing locks (positioned behind cheekbones, curving naturally with jaw)
  const isUpdo = back === 'top-bun' || back === 'low-ponytail' || back === 'twin-braids';
  const sideEndRefY = back === 'cropped' ? 0.34 : back === 'chin-bob' ? 0.1 : isUpdo ? 0.26 : back === 'shoulder' ? -0.18 : -0.42;
  for (const side of [-1, 1]) {
    const strands = back === 'cropped' ? 1 : 2;
    for (let s = 0; s < strands; s++) {
      const nzFront = 0.24 - s * 0.16;
      const nxBase = side * (0.98 + s * 0.04);
      const pts: THREE.Vector3[] = [];
      const steps = 6;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const refY = THREE.MathUtils.lerp(0.74, sideEndRefY + s * 0.08, t);
        const wOff = textureWaveOffset(texture, t, side * 1.2 + s);
        const inward = back === 'chin-bob' ? -0.08 * t * t : back === 'cropped' ? -0.04 * t : 0.06 * Math.sin(t * Math.PI);
        pts.push(p(nxBase + side * inward + wOff * 0.5, refY, nzFront + (back === 'chin-bob' ? 0.06 * t : -0.14 * t) + wOff * 0.3));
      }
      addLock(sidesGroup, pts, headR * (back === 'cropped' ? 0.16 : 0.22), headR * 0.14, headR * 0.026);
    }
  }

  // Back Volume
  const lengthBottomRefY: Record<HairBackId, number> = {
    buzz: 0.25,
    cropped: 0.16,
    'chin-bob': 0.04,
    shoulder: -0.34,
    'mid-back': -0.95,
    'waist-long': -1.62,
    'half-up': -0.78,
    'top-bun': 0.22,
    'low-ponytail': 0.2,
    'twin-braids': 0.2,
  };

  if (back === 'top-bun') {
    const bunGeo = new THREE.SphereGeometry(headR * 0.39, 22, 16);
    bunGeo.scale(1.06, 0.86, 1.0);
    const bp = p(0, 1.0, -0.34);
    bunGeo.translate(bp.x, bp.y, bp.z);
    backHairParts.push(bunGeo);
    const tieGeo = new THREE.TorusGeometry(headR * 0.3, 0.0042, 8, 20);
    geometries.push(tieGeo);
    const tie = new THREE.Mesh(tieGeo, accentMat);
    const tp = p(0, 0.9, -0.29);
    tie.rotation.x = Math.PI * 0.36;
    tie.position.copy(tp);
    mount(backGroup, tie);
  } else if (back === 'low-ponytail') {
    const tieGeo = new THREE.TorusGeometry(headR * 0.15, 0.0045, 8, 16);
    geometries.push(tieGeo);
    const tie = new THREE.Mesh(tieGeo, accentMat);
    tie.position.copy(p(0, 0.22, -1.04));
    mount(backGroup, tie);

    for (let k = -2; k <= 2; k++) {
      const ox = k * 0.1;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 7; i++) {
        const t = i / 7;
        const wOff = textureWaveOffset(texture, t, k * 1.1);
        pts.push(
          p(
            ox * (0.4 + 1.25 * Math.sin(t * Math.PI * 0.8)) + wOff,
            THREE.MathUtils.lerp(0.24, -1.28, t),
            -(1.04 + 0.42 * Math.sin(t * Math.PI * 0.65)) - Math.abs(k) * 0.04,
          ),
        );
      }
      addBackLockPart(pts, headR * 0.22, headR * 0.09, headR * 0.045);
    }
  } else if (back === 'twin-braids') {
    for (const side of [-1, 1]) {
      addBackLockPart(
        [p(side * 0.55, 0.54, -0.86), p(side * 0.72, 0.38, -0.8), p(side * 0.68, 0.24, -0.68)],
        headR * 0.22,
        headR * 0.12,
        headR * 0.05,
      );
      for (let cord = 0; cord < 3; cord++) {
        const pts: THREE.Vector3[] = [];
        for (let step = 0; step <= 26; step++) {
          const t = step / 26;
          const angle = (cord * Math.PI * 2) / 3 + t * Math.PI * 7;
          const taper = 1 - t * 0.5;
          pts.push(
            p(
              side * (0.68 + 0.28 * Math.sin(t * Math.PI * 0.75)) + 0.09 * taper * Math.cos(angle),
              0.24 - 1.16 * t,
              -0.68 + 1.44 * t + 0.08 * taper * Math.sin(angle),
            ),
          );
        }
        addBackLockPart(pts, headR * 0.095, headR * 0.045, headR * 0.045, 22);
      }
      const tieGeo = new THREE.TorusGeometry(headR * 0.08, 0.004, 8, 12);
      geometries.push(tieGeo);
      const tie = new THREE.Mesh(tieGeo, accentMat);
      tie.position.copy(p(side * 0.88, -0.82, 0.6));
      tie.rotation.x = Math.PI * 0.5;
      mount(backGroup, tie);
    }
  } else {
    backHairParts.push(buildDrapedBackCurtain(fit, anchors, back, texture, lengthBottomRefY[back]));
    if (back === 'half-up') {
      const halfBunGeo = new THREE.SphereGeometry(headR * 0.26, 16, 12);
      const hp = p(0, 0.76, -0.88);
      halfBunGeo.translate(hp.x, hp.y, hp.z);
      backHairParts.push(halfBunGeo);
      const tieGeo = new THREE.TorusGeometry(headR * 0.19, 0.004, 8, 16);
      geometries.push(tieGeo);
      const tie = new THREE.Mesh(tieGeo, accentMat);
      tie.position.copy(p(0, 0.74, -0.84));
      tie.rotation.x = Math.PI * 0.32;
      mount(backGroup, tie);
    }
  }

  const mergedCapGeo = mergeGeometries(backHairParts, false) ?? scalpGeo;
  for (const part of backHairParts) {
    if (part !== mergedCapGeo) part.dispose();
  }
  geometries.push(mergedCapGeo);
  const scalpMesh = new THREE.Mesh(mergedCapGeo, hairMat);
  scalpMesh.name = 'hair_cap';
  mount(root, scalpMesh);
  return finish(scalpMesh);
}
