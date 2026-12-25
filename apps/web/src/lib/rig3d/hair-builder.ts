import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { HairBackId, HairBangsId, HairTextureId, RigPalette } from '@lifesim/bundled';
import type { RigStyleProfile } from './style-profile';

import { addStrandDirections } from './hair-geometry';
import { hairBinding } from './hair-motion';
import { buildSculptedHairLockGeometry, lockGeometry, separateLocks, type LockRing } from './hair-lock';
import { INK_TAPER_ATTR } from './ink-lines';
import { createSkullFitter, buildSmoothScalpCap, type UniversalHeadHairAnchors } from './hair-scalp';
export type { UniversalHeadHairAnchors } from './hair-scalp';
export { buildSculptedHairLockGeometry } from './hair-lock';

export interface ModularHairSlots {
  root: THREE.Group;
  scalpMesh: THREE.Mesh;
  bangsGroup: THREE.Group;
  sidesGroup: THREE.Group;
  backGroup: THREE.Group;
  geometries: THREE.BufferGeometry[];
}

function textureWaveOffset(texture: HairTextureId, t: number, phase: number): number {
  const amp = texture === 'coily' ? 0.11 : texture === 'curly' ? 0.075 : texture === 'wavy' ? 0.036 : 0.005;
  const freq = texture === 'coily' ? 14 : texture === 'curly' ? 10 : 5.8;
  return amp * Math.sin(t * freq + phase) * THREE.MathUtils.smoothstep(t, 0.16, 0.56);
}

interface HairFit {
  key: string;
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

// One unmounted set of CPU buffers per editing view. A cache hit
// clones the buffers and picks up the current rig and materials.
const lastFit = new WeakMap<object, HairFit>();

function sameHead(a: UniversalHeadHairAnchors, b: UniversalHeadHairAnchors) {
  if (
    a.shoulderFall !== b.shoulderFall ||
    a.frontDepth?.length !== b.frontDepth?.length ||
    a.frontDepth?.some((d, i) => d !== b.frontDepth?.[i]) ||
    a.backDepth?.length !== b.backDepth?.length ||
    a.backDepth?.some((d, i) => d !== b.backDepth?.[i]) ||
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
  skeleton?: THREE.Skeleton;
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

  const drape = back === 'shoulder' || back === 'mid-back' || back === 'waist-long' || back === 'half-up';
  const { key, mesh: bound } = hairBinding(back === 'buzz' ? undefined : opts.skeleton, anchors.shoulderFall);
  const strands = opts.profile.theme === 'editorial-realism';
  const follow: typeof bound = (geometry, ...rest) => {
    if (strands) addStrandDirections(geometry);
    return bound(geometry, ...rest);
  };
  const activeStrandMat = strandMat ?? hairMat;
  const root = new THREE.Group();
  root.name = 'hair_group';
  const bangsGroup = new THREE.Group();
  bangsGroup.name = 'hair_bangs';
  const sidesGroup = new THREE.Group();
  sidesGroup.name = 'hair_sides';
  const backGroup = new THREE.Group();
  backGroup.name = 'hair_back';
  const outlinesGroup = new THREE.Group();
  outlinesGroup.name = 'hair_outlines';
  const geometries: THREE.BufferGeometry[] = [];

  const scope = opts.fitScope;
  const slots = [bangsGroup, sidesGroup, backGroup, root];
  const finish = (scalpMesh: THREE.Mesh) => {
    if (back === 'buzz') root.add(scalpMesh, outlinesGroup, bangsGroup, sidesGroup, backGroup);
    else root.add(bangsGroup, sidesGroup, scalpMesh, outlinesGroup, backGroup);
    return { root, scalpMesh, bangsGroup, sidesGroup, backGroup, geometries };
  };
  const cached = scope && lastFit.get(scope);
  if (
    cached &&
    cached.key === key &&
    cached.bangs === bangs &&
    cached.back === back &&
    cached.texture === texture &&
    sameHead(cached.anchors, anchors)
  ) {
    let scalpMesh: THREE.Mesh | undefined;
    for (const part of cached.parts) {
      const geometry = part.geometry.clone();
      geometries.push(geometry);
      const target = slots[part.slot]!;
      const mesh = follow(geometry, target === root ? hairMat : target === backGroup ? accentMat : activeStrandMat, drape && target === root);
      mesh.name = part.name;
      mesh.position.copy(part.position);
      mesh.rotation.copy(part.rotation);
      addTrackedMesh(mesh, false);
      const siblingOl = mesh.userData.siblingOutline as THREE.Object3D | undefined;
      if (siblingOl) outlinesGroup.add(siblingOl);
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
    const siblingOl = mesh.userData.siblingOutline as THREE.Object3D | undefined;
    if (siblingOl) outlinesGroup.add(siblingOl);
    if (target !== root) {
      target.add(mesh);
    } else if (scope)
      lastFit.set(scope, {
        key,
        bangs,
        back,
        texture,
        anchors: {
          ...anchors,
          origin: anchors.origin.clone(),
          frontDepth: anchors.frontDepth?.slice(),
          backDepth: anchors.backDepth?.slice(),
          skullSamples: anchors.skullSamples.slice(),
        },
        parts,
      });
  };
  const fit = createSkullFitter(anchors);
  const { origin, skullCenterZ } = anchors;
  const {
    scale: { x: headRx, z: headRz },
    height: headH,
  } = fit;
  const headR = (headRx + headRz) * 0.5;

  const p = (nx: number, refY: number, nz: number): THREE.Vector3 =>
    new THREE.Vector3(origin.x + nx * headRx, origin.y + refY * headH, skullCenterZ + nz * headRz);

  const waveAmp = texture === 'coily' ? 0.16 : texture === 'curly' ? 0.11 : texture === 'wavy' ? 0.05 : 0.01;

  if (back === 'buzz') {
    const buzzGeo = buildSmoothScalpCap(fit, anchors, 'none', 'buzz', texture, 0.0);
    geometries.push(buzzGeo);
    const scalpMesh = new THREE.Mesh(buzzGeo, hairMat);
    scalpMesh.name = 'hair_cap';
    mount(root, scalpMesh);
    return finish(scalpMesh);
  }

  const scalpGeo = buildSmoothScalpCap(fit, anchors, bangs, back, texture, waveAmp);
  const backHairParts: THREE.BufferGeometry[] = [scalpGeo];
  // Per-vertex hull taper (ink-lines INK_TAPER_ATTR) for parts that want thinner lines in places, merged with the cap.
  const partInkTaper = new Map<THREE.BufferGeometry, Float32Array>();

  const addLock = (target: THREE.Group, pts: THREE.Vector3[], baseW: number, tipW: number, thick: number, segs = 18, clearance = 0.0115) => {
    // The guide starts under the cap, then rises clear at the temple.
    const twist = texture === 'coily' ? 1 : texture === 'curly' ? 0.68 : 0;
    const hanging = target === sidesGroup && clearance > 0.018;
    let path = fit.guide(pts, clearance + 0.0015 + twist * (hanging ? 0.014 : 0.004));
    if (twist > 0) {
      const curve = new THREE.CatmullRomCurve3(path);
      const length = curve.getLength();
      const side = target === sidesGroup;
      const s = Math.sign(path[0]!.x - origin.x);
      const n = target.children.length;
      const phase = n * 2.33 + (side ? s * 0.94 : 0);
      const wave = length * (side ? 48 : 33) * (1 + 0.15 * twist);
      const amplitude = twist * (side ? 0.0122 : 0.007) * THREE.MathUtils.smoothstep(length, 0.02, 0.175);
      const detail = Math.max(segs, Math.ceil(2.84 * wave));
      segs = detail;
      path = curve.getSpacedPoints(detail);
      for (let i = 0; i < path.length; i++) {
        const t = i / detail,
          w = path[i]!;
        const turns = phase + t * wave;
        const a = amplitude * THREE.MathUtils.smoothstep(t, 0.08, 0.63);
        w.x += a * (0.9 * Math.sin(turns) + s * 1.14);
        w.z += a * (0.83 * Math.cos(turns) + 0.82);
        if (side) {
          if (hanging) w.x += s * 0.013 * twist * Math.sin(Math.PI * t) ** 2;
          fit.push(w, 0.0058 + 0.013 * THREE.MathUtils.smoothstep(t, 0.02, 0.38));
        } else fit.push(w, 0.0043 + 0.0053 * THREE.MathUtils.smoothstep(t, 0.018, 0.28) - 0.002 * THREE.MathUtils.smoothstep(t, 0.68, 1));
      }
    }
    if (hanging) segs = Math.max(segs, 26);
    const geo = buildSculptedHairLockGeometry(
      path,
      baseW * (1.005 - 0.111 * twist),
      Math.max(tipW * 1.26, baseW * 0.48),
      thick * (1.45 + 0.33 * twist),
      segs,
      0.12,
      fit.center,
    );
    geometries.push(geo);
    const m = follow(geo, activeStrandMat);
    mount(target, m);
  };

  // Fringe and temple guides use the fitted head axes.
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
        // Out of the parting right at the hairline and away over the temple. Without them bare scalp shows below it.
        for (const [y, z, reach] of [
          [0.885, 0.62, 0],
          [0.825, 0.8, 0.05],
        ] as const) {
          addLock(
            bangsGroup,
            [
              p(side * 0.012, y, z),
              p(side * (0.2 - reach), y - 0.045, z + 0.13),
              p(side * (0.5 - reach), y - 0.125 + reach, 0.84),
              p(side * (0.8 - reach), y - 0.21, 0.6),
            ],
            headR * 0.15,
            headR * 0.1,
            headR * 0.017,
          );
        }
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
        const nx = u * (isBlunt ? 0.63 : 0.677);
        const nzArch = Math.cos(u * 0.65) * 0.88;
        const lenJitter = isBlunt ? 0.008 * Math.cos(k * 2.1) : 0.024 * Math.cos(k * 3.55) - 0.006;
        const tipY = (isBlunt ? 0.668 : 0.672) + lenJitter + Math.abs(u) * (isBlunt ? 0.008 : -0.024);
        const sweepX = nx * (isBlunt ? 1.02 : 1.05) + (isBlunt ? 0 : 0.125 + 0.068 * Math.sin(k * 2.33));
        addLock(
          bangsGroup,
          [
            p(nx * 0.69 - 0.16, 0.952, 0.095),
            p(nx * 0.86 - 0.153, 0.902, nzArch * 0.75),
            p(nx - 0.122, 0.8, nzArch * 0.965),
            p(nx - 0.04, 0.708, nzArch),
            p(sweepX, tipY, nzArch * 0.897),
          ],
          headR * (isBlunt ? 0.22 : 0.187),
          headR * (isBlunt ? 0.17 : 0.117),
          headR * (isBlunt ? 0.032 : 0.029),
        );
      }
    }
  }

  // Guide side locks around the temple and clear of the jaw.
  const isUpdo = back === 'top-bun' || back === 'low-ponytail' || back === 'twin-braids';
  const sideEndRefY = back === 'cropped' ? 0.426 : back === 'chin-bob' ? 0.1 : isUpdo ? 0.26 : back === 'shoulder' ? -0.18 : -0.42;
  for (const side of [-1, 1]) {
    const strands = back === 'cropped' ? 1 : 2;
    for (let s = 0; s < strands; s++) {
      const nzFront = 0.41 - s * 0.134;
      const nxBase = side * (0.98 + s * 0.04);
      const pts: THREE.Vector3[] = [];
      const steps = 6;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const refY = THREE.MathUtils.lerp(0.885, sideEndRefY + s * 0.08, t);
        const wOff = textureWaveOffset(texture, t, side * 1.2 + s);
        const inward = back === 'chin-bob' ? -0.08 * t * t : back === 'cropped' ? -0.046 * t : 0.06 * Math.sin(t * Math.PI);
        if (back === 'cropped' || isUpdo) {
          pts.push(
            p(
              nxBase + side * inward + wOff * 0.5,
              refY,
              nzFront + 0.128 * Math.sin(t * 3.65) - 0.1 * (1 - t) + (back === 'cropped' ? -0.14 : -0.089) * t + wOff * 0.3,
            ),
          );
        } else {
          const front = THREE.MathUtils.smoothstep(-refY, -0.19, 0.49);
          const edge = THREE.MathUtils.smoothstep(t, 0, 0.39);
          const clearFront = back === 'shoulder' || back === 'mid-back' || back === 'waist-long' || back === 'half-up' ? 1 : 0;
          const nx = 1.019 + s * 0.045 + (0.176 + 0.063 * waveAmp) * Math.sin(t * Math.PI) + (0.19 + 0.12 * clearFront) * front;
          const nz = 0.281 + 0.205 * Math.sin(t * 3.1) + (0.694 + 0.26 * clearFront) * front - s * 0.157;
          pts.push(p(side * nx + wOff * 0.76, refY, nz + wOff * 0.88 + 0.071 * edge));
        }
      }
      addLock(
        sidesGroup,
        pts,
        headR * (back === 'cropped' ? 0.155 : 0.199),
        headR * 0.14,
        headR * 0.033,
        18,
        back === 'cropped' ? 0.0076 : isUpdo ? 0.0103 : 0.022,
      );
    }
  }

  // Bind plaits, tails and buns to the same fitted envelope.
  const fall = anchors.shoulderFall ?? headH * 0.865;
  const tieAt = (position: THREE.Vector3, direction: THREE.Vector3, radius: number, thickness = 0.0038, flat = false) => {
    const tieGeo = new THREE.TorusGeometry(radius, thickness, 8, 24);
    geometries.push(tieGeo);
    if (flat) {
      // A plait is wider across the three cords than it is deep.
      const x = new THREE.Vector3(1, 0, 0).projectOnPlane(direction).normalize();
      const y = new THREE.Vector3().crossVectors(direction, x);
      tieGeo.scale(1, 0.71, 1).applyMatrix4(new THREE.Matrix4().makeBasis(x, y, direction));
    } else tieGeo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction));
    tieGeo.translate(position.x, position.y, position.z);
    const tie = follow(tieGeo, accentMat);
    mount(backGroup, tie);
  };
  function attach(v: THREE.Vector3, gap: number) {
    const distance = fit.support(v) + gap;
    return v.sub(fit.center).setLength(distance).add(fit.center);
  }
  if (back === 'top-bun' || back === 'half-up') {
    const high = back === 'top-bun';
    const radius = headR * (high ? 0.434 : 0.3);
    const base = attach(high ? p(0.012, 0.998, -0.36) : p(0.006, 0.76, -0.96), high ? 0.005 : 0.008);
    const axis = base.clone().sub(fit.center).normalize();
    const centre = base.clone().addScaledVector(axis, 0.81 * radius);
    const coil = new THREE.SphereGeometry(radius, high ? 32 : 26, high ? 20 : 16);
    const pos = coil.getAttribute('position');
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const u = v.y / radius;
      const sin = Math.sqrt(Math.max(0, 1 - u * u));
      const phi = Math.atan2(v.z, v.x);
      const fullness = (1 + 0.064 * sin * Math.sin(7 * phi + 3.6 * u) + 0.044 * Math.cos(3 * phi - 2 * u) * sin) * (1.005 - 0.055 * u);
      v.x *= 1.11 * fullness;
      v.z *= fullness;
      v.y *= 0.805 - 0.145 * THREE.MathUtils.smoothstep(u, 0.855, 1);
      v.applyQuaternion(turn).add(centre);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    coil.computeVertexNormals();
    // Share normals across the meridian and both duplicated pole rows,
    // including the two unused corner copies of the sphere grid.
    const normal = coil.getAttribute('normal');
    const sectors = high ? 32 : 26,
      rows = high ? 20 : 16;
    const copy = new THREE.Vector3();
    for (let r = 0; r <= rows; r++) {
      const pole = r === 0 || r === rows;
      const first = r * (sectors + 1);
      v.set(0, 0, 0);
      for (let j = 0; j <= sectors; j += pole ? 1 : sectors) v.add(copy.fromBufferAttribute(normal, first + j));
      v.normalize();
      for (let j = 0; j <= sectors; j += pole ? 1 : sectors) normal.setXYZ(first + j, v.x, v.y, v.z);
    }
    backHairParts.push(coil);
    tieAt(base.clone().addScaledVector(axis, 0.22 * radius), axis, radius * 0.79, high ? 0.0042 : 0.0035);
  } else if (back === 'low-ponytail') {
    const root = attach(p(0, 0.442, -0.925), 0.0058);
    const band = root.clone().add(new THREE.Vector3(0, -0.012, -0.026));
    const z = -(Math.max(0.139, ...(anchors.backDepth ?? [])) + 0.036);
    const end = Math.min(origin.y - 1.28 * headH, -fall * 1.66);
    const arc = new THREE.CatmullRomCurve3([
      root,
      band,
      new THREE.Vector3(0, -fall * 0.291, Math.min(band.z - 0.029, z + 0.022)),
      new THREE.Vector3(0, -fall * 0.598, z - 0.008),
      new THREE.Vector3(0, -fall * 1.08, z - 0.013),
      new THREE.Vector3(0, end, z + 0.005),
    ]);
    const count = 52;
    const tufts: LockRing[][] = [[], [], [], [], []];
    const across = new THREE.Vector3(1, 0, 0);
    const lengths = arc.getLengths(),
      bandDistance = band.distanceTo(root);
    const at = (lengths.find((d) => d >= bandDistance) ?? bandDistance) / arc.getLength();
    tieAt(arc.getPointAt(at), arc.getTangentAt(at), headR * 0.177, 0.0044);
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const tangent = arc.getTangentAt(t);
      const pos = arc.getPointAt(t);
      const outward = tangent.clone().cross(across).normalize();
      const open = THREE.MathUtils.smoothstep(t, at, 0.47);
      const stem = 1 - THREE.MathUtils.smoothstep(t, 0, at);
      const width = headR * (0.063 + 0.112 * stem + 0.112 * open) * (1 - 0.32 * THREE.MathUtils.smoothstep(t, 0.61, 1));
      for (let k = -2; k <= 2; k++) {
        const sway = textureWaveOffset(texture, t, k * 1.13);
        const end = THREE.MathUtils.smoothstep(t, 0.58 + 0.043 * Math.cos(k * 3.8), 1);
        const flare = 0.022 * Math.sin(t * 8 + k * 0.4) * open;
        const section = pos
          .clone()
          .addScaledVector(across, k * width + 0.049 * sway + flare * 0.13)
          .addScaledVector(outward, headR * (0.035 * (2 - k * k) + 0.023 * Math.sin(k * 2.33)) * open + 0.04 * sway);
        if (stem > 0) {
          const start = root.clone().addScaledVector(across, k * headR * 0.175);
          section.addScaledVector(attach(start.clone(), 0.0056).sub(start), stem);
        }
        tufts[k + 2]!.push({
          pos: section,
          across,
          outward,
          w: headR * (0.076 + 0.029 * stem + 0.052 * open) * (1 - 0.82 * end),
          th: headR * (0.077 + 0.061 * stem + 0.074 * open) * (1 - 0.78 * end) * (1 - 0.13 * Math.abs(k)),
        });
      }
    }
    separateLocks(tufts);
    for (let i = 0; i < tufts.length; i++) {
      const tuft = tufts[i]!;
      const tip = tuft[count]!.pos.clone().addScaledVector(arc.getTangentAt(1), 0.007 + 0.009 * (1 + Math.sin(i * 2.44)));
      backHairParts.push(lockGeometry(tuft, 0.054, tuft[0]!.pos.clone().addScaledVector(arc.getTangentAt(0), -0.0035), tip));
    }
  } else if (back === 'twin-braids') {
    for (const side of [-1, 1]) {
      const edge = Math.max(headRx * 1.23, 0.092);
      const root = attach(p(side * 0.707, 0.534, -0.84), 0.0061);
      const behind = new THREE.Vector3(side * (edge - 0.005), -fall * 0.093, -0.063);
      const joined = new THREE.Vector3(side * (edge + 0.004), -fall * 0.22, -0.036);
      const points = new THREE.CatmullRomCurve3([root, behind, joined]);
      const path = [
        root,
        points.getPoint(0.46),
        joined,
        new THREE.Vector3(side * (edge + 0.014), -fall * 0.318, 0.022),
        new THREE.Vector3(side * (edge + 0.011), -fall * 0.495, 0.068),
      ];
      const front = anchors.frontDepth;
      const drop = Math.max(0.001, fall);
      for (let j = 3; j <= 7; j++) {
        const z = Math.max(0.078, front?.[j] ?? 0, front?.[j - 1] ?? 0, front?.[j + 1] ?? 0) + 0.016;
        path.push(new THREE.Vector3(side * (edge + 0.017 - 0.009 * (j - 3)), (-drop * j) / 4, z));
      }
      const arc = new THREE.CatmullRomCurve3(path);
      const count = 84;
      const cords: LockRing[][] = [[], [], []];
      // Where each cord crosses the middle of the braid (1) or runs along its edge (0): the hull thins in the middle,
      // so the braid keeps its outline and its lobes get light inner lines instead of a full outline each.
      const crossing: number[][] = [[], [], []];
      const across = new THREE.Vector3(1, 0, 0),
        cross = new THREE.Vector3();
      const radial = root.clone().sub(fit.center).normalize();
      for (let i = 0; i <= count; i++) {
        const t = i / count,
          pos = arc.getPointAt(t),
          dir = arc.getTangentAt(t);
        if (!i) {
          across.crossVectors(dir, radial).normalize();
          if (across.x < 0) across.negate();
        } else if (t < 0.18) across.lerp(new THREE.Vector3(1, 0, 0), 0.18);
        across.projectOnPlane(dir).normalize();
        cross.crossVectors(dir, across).normalize();
        const fly = THREE.MathUtils.smoothstep(t, 0.86, 1);
        const plait =
          headR *
          (0.315 + 0.685 * THREE.MathUtils.smoothstep(t, 0.012, 0.2)) *
          (1 - 0.088 * t) *
          (1 - 0.46 * THREE.MathUtils.smoothstep(t, 0.705, 0.846));
        const turn = THREE.MathUtils.clamp((t - 0.068) / 0.763, 0, 1);
        const lift = THREE.MathUtils.smoothstep(t, 0.001, 0.065);
        const tie = THREE.MathUtils.smoothstep(t, 0.75, 0.855);
        for (let cord = 0; cord < 3; cord++) {
          const angle = (cord * Math.PI * 2) / 3 + turn * 2 * Math.PI * 3.5;
          crossing[cord]!.push(1 - Math.abs(Math.sin(angle)) * lift);
          cords[cord]!.push({
            pos: pos
              .clone()
              .addScaledVector(across, side * (0.145 - 0.042 * lift - 0.036 * tie) * Math.sin(angle) * plait)
              .addScaledVector(cross, (0.014 + 0.065 * lift - 0.044 * tie) * Math.sin(2 * angle) * plait),
            across: across.clone(),
            outward: cross.clone(),
            w: plait * (0.074 + 0.045 * lift) * (1 - 0.66 * fly),
            th: plait * (0.072 + 0.012 * lift) * (1 - 0.64 * fly),
          });
        }
      }
      separateLocks(cords);
      const start = arc.getTangentAt(0),
        end = arc.getTangentAt(1);
      cords.forEach((cord, ci) => {
        const rootPos = cord[0]!.pos.clone().addScaledVector(start, -0.002);
        const tip = cord[count]!.pos.clone().addScaledVector(end, 0.004);
        const geo = lockGeometry(cord, 0, rootPos, tip);
        // lockGeometry lays out one ring of vertices per cord sample, then the root and tip caps.
        const n = geo.getAttribute('position').count;
        const per = Math.floor((n - 2) / cord.length);
        const taper = new Float32Array(n);
        const ring = crossing[ci]!;
        for (let v = 0; v < n; v++) {
          const i = v < per * cord.length ? Math.floor(v / per) : v === n - 2 ? 0 : cord.length - 1;
          taper[v] = 0.72 * THREE.MathUtils.smoothstep(ring[i]!, 0.35, 0.85);
        }
        partInkTaper.set(geo, taper);
        backHairParts.push(geo);
      });
      tieAt(arc.getPointAt(0.842), arc.getTangentAt(0.842), headR * 0.108, 0.0032, true);
    }
  }

  const mergedCapGeo = backHairParts.length === 1 ? scalpGeo : (mergeGeometries(backHairParts, false) ?? scalpGeo);
  if (partInkTaper.size && mergedCapGeo !== scalpGeo) {
    const taper = new Float32Array(mergedCapGeo.getAttribute('position').count);
    let at = 0;
    for (const part of backHairParts) {
      const own = partInkTaper.get(part);
      if (own) taper.set(own, at);
      at += part.getAttribute('position').count;
    }
    if (at === taper.length) mergedCapGeo.setAttribute(INK_TAPER_ATTR, new THREE.BufferAttribute(taper, 1));
  }
  for (const part of backHairParts) {
    if (part !== mergedCapGeo) part.dispose();
  }
  geometries.push(mergedCapGeo);
  const scalpMesh = follow(mergedCapGeo, hairMat, drape);
  scalpMesh.name = 'hair_cap';
  mount(root, scalpMesh);
  return finish(scalpMesh);
}
