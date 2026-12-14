import * as THREE from 'three';
import { hairGeometry } from './hair-geometry';
import type { HairBangsId, HairBackId, HairTextureId } from '@lifesim/bundled';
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
  /** Sampled cranium and nape in the same rest frame as the origin. */
  skullSamples: Float32Array;
  /** Vertical distance from the head joint to the shoulders in metres. */
  shoulderFall?: number;
  /** Trunk support distances in successive quarter-shoulder drops. */
  backDepth?: Float32Array;
  frontDepth?: Float32Array;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/** Fit one continuous envelope to the sampled cranium in ellipsoid space.
 * Projecting separate vertices of a lock can collapse both surfaces onto
 * the very same point. Project a guide first, then sweep full sections. */
export function createSkullFitter(anchors: UniversalHeadHairAnchors) {
  const { origin, skullCenterZ, skullSamples: samples } = anchors;
  let height = 0,
    x = 0,
    z = 0;
  for (let i = 0; i < samples.length; i += 3) height = Math.max(height, samples[i + 1]! - origin.y);
  height = height || anchors.headH;
  const center = new THREE.Vector3(origin.x, origin.y + height * 0.55, skullCenterZ);
  for (let i = 0; i < samples.length; i += 3) {
    if (samples[i + 1]! < center.y + height * 0.05) continue;
    x = Math.max(x, Math.abs(samples[i]! - center.x));
    z = Math.max(z, Math.abs(samples[i + 2]! - center.z));
  }
  const scale = new THREE.Vector3(x || anchors.headRx, height * 0.45, z || anchors.headRz);
  const normalized = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i += 3) {
    const dx = (samples[i]! - center.x) / scale.x;
    const dy = (samples[i + 1]! - center.y) / scale.y;
    const dz = (samples[i + 2]! - center.z) / scale.z;
    // Ear tips are external to the scalp.
    normalized[i] = dy < 0.14 && dz < 0.24 ? clamp(dx, -0.98, 0.98) : dx;
    normalized[i + 1] = dy;
    normalized[i + 2] = dz;
  }
  // Keep the exact support value for every direction, using a bound on
  // groups of nearby samples to skip points that cannot change the result.
  const divisions = 6;
  const bucket = (v: number) => clamp(Math.floor((v + 1) * 0.5 * divisions), 0, divisions - 1);
  const groups = new Int32Array(divisions ** 3);
  // Lists hold offsets plus one. Zero terminates a list.
  const next = new Int32Array(normalized.length / 3);
  const boxes = new Float32Array(groups.length * 6);
  const active: number[] = [];
  for (let i = 0; i < normalized.length; i += 3) {
    const x = normalized[i]!,
      y = normalized[i + 1]!,
      z = normalized[i + 2]!;
    const g = bucket(x) + divisions * (bucket(y) + divisions * bucket(z));
    const b = g * 6;
    if (!groups[g]) {
      active.push(g);
      boxes[b] = boxes[b + 3] = x;
      boxes[b + 1] = boxes[b + 4] = y;
      boxes[b + 2] = boxes[b + 5] = z;
    } else {
      boxes[b] = Math.min(boxes[b]!, x);
      boxes[b + 3] = Math.max(boxes[b + 3]!, x);
      boxes[b + 1] = Math.min(boxes[b + 1]!, y);
      boxes[b + 4] = Math.max(boxes[b + 4]!, y);
      boxes[b + 2] = Math.min(boxes[b + 2]!, z);
      boxes[b + 5] = Math.max(boxes[b + 5]!, z);
    }
    next[i / 3] = groups[g]!;
    groups[g] = i + 1;
  }
  function project(nx: number, ny: number, nz: number) {
    let r = 0.72;
    const ix = nx < 0 ? 0 : 3,
      iy = ny < 0 ? 1 : 4,
      iz = nz < 0 ? 2 : 5;
    for (const g of active) {
      const b = 6 * g;
      if (boxes[b + ix]! * nx + boxes[b + iy]! * ny + boxes[b + iz]! * nz <= r) continue;
      for (let i = groups[g]! - 1; i >= 0; i = next[i / 3]! - 1) {
        const dot = normalized[i]! * nx + normalized[i + 1]! * ny + normalized[i + 2]! * nz;
        if (dot > r) r = dot;
      }
    }
    return r;
  }
  const NAZ = 36,
    NEL = 20;
  const grid = new Float32Array(NAZ * (NEL + 1));
  for (let e = 0; e <= NEL; e++) {
    const theta = (e * Math.PI) / NEL;
    for (let a = 0; a < NAZ; a++) {
      const phi = (a * 2 * Math.PI) / NAZ;
      const nx = Math.sin(theta) * Math.sin(phi),
        ny = Math.cos(theta),
        nz = Math.sin(theta) * Math.cos(phi);
      grid[e * NAZ + a] = project(nx, ny, nz);
    }
  }
  const dir = new THREE.Vector3();
  function support(v: THREE.Vector3) {
    dir.copy(v).sub(center).divide(scale).normalize();
    const az = (Math.atan2(dir.x, dir.z) * NAZ) / (2 * Math.PI);
    const el = clamp((Math.acos(clamp(dir.y, -1, 1)) * NEL) / Math.PI, 0, NEL - 0.00001);
    const e = Math.floor(el),
      a = Math.floor(az);
    const i0 = e * NAZ + ((a + NAZ) % NAZ),
      i1 = e * NAZ + ((a + 1 + NAZ) % NAZ);
    const r = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(grid[i0]!, grid[i1]!, az - a),
      THREE.MathUtils.lerp(grid[i0 + NAZ]!, grid[i1 + NAZ]!, az - a),
      el - e,
    );
    return dir.multiply(scale).length() * r;
  }
  function push(v: THREE.Vector3, gap: number, pin = 0) {
    const fade = THREE.MathUtils.smoothstep((v.y - origin.y) / height, 0.15, 0.4);
    if (!fade) return v;
    const goal = support(v) + gap,
      len = v.distanceTo(center);
    if (len > 0.001)
      v.sub(center)
        .multiplyScalar(1 + ((goal - len) / len) * fade * (goal < len ? pin : 1))
        .add(center);
    return v;
  }
  function guide(pts: THREE.Vector3[], gap: number) {
    const curve = new THREE.CatmullRomCurve3(pts);
    const path = curve.getSpacedPoints(14);
    const work = new THREE.Vector3();
    for (let i = 0; i < path.length; i++) {
      const t = i / (path.length - 1);
      const root = THREE.MathUtils.smoothstep(t, 0, 0.44);
      const tip = THREE.MathUtils.smoothstep(t, 0.66, 1);
      push(path[i]!, THREE.MathUtils.lerp(0.00525, gap, root) - 0.005 * tip, 1 - THREE.MathUtils.smoothstep(t, 0.43, 0.75));
    }
    for (let pass = 0; pass < 5; pass++) {
      const before = path.map((v) => v.clone());
      for (let i = 1; i < path.length - 1; i++) path[i]!.lerp(work.addVectors(before[i - 1]!, before[i + 1]!).multiplyScalar(0.5), 0.65);
    }
    return path;
  }
  return { center, scale, height, guide, push, support };
}

// The rear lengths start on the last row of the scalp. Keep UV copies at
// the back only, and weld their normals after building the entire surface.
export function buildSmoothScalpCap(
  fit: ReturnType<typeof createSkullFitter>,
  anchors: UniversalHeadHairAnchors,
  bangs: HairBangsId,
  back: HairBackId,
  texture: HairTextureId,
  waveAmp: number,
): THREE.BufferGeometry {
  const { origin, skullCenterZ } = anchors;
  const { scale, height } = fit;
  const buzz = back === 'buzz';
  const cropped = back === 'cropped';
  const isUpdo = back === 'top-bun' || back === 'low-ponytail' || back === 'twin-braids';
  const end: Partial<Record<HairBackId, number>> = { 'chin-bob': 0.04, shoulder: -0.34, 'mid-back': -0.95, 'waist-long': -1.62, 'half-up': -0.56 };
  const bottom = end[back];
  const twist = texture === 'coily' ? 1 : texture === 'curly' ? 0.68 : 0;
  const rows = cropped ? 32 : 28,
    sectors = twist && bottom !== undefined ? 96 : cropped ? 80 : 64;
  const positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  const nape = cropped ? 0.283 : buzz ? 0.288 : 0.289;
  const front = bangs === 'none' || bangs === 'pushed-back' ? 0.757 : 0.749;
  const fall = anchors.shoulderFall ?? height * 0.86;
  const depth = anchors.backDepth;
  const spine = new Float32Array(12);
  for (let i = 0; i < spine.length; i++) {
    const observed = Math.max(depth?.[i] ?? 0, depth?.[i - 1] ?? 0, depth?.[i + 1] ?? 0);
    spine[i] = Math.max(0.106, observed + 0.022);
  }
  for (let i = 1; i < spine.length - 1; i++) spine[i] = (spine[i - 1]! + 2 * spine[i]! + spine[i + 1]!) * 0.25;
  const share = bottom === undefined ? 1 : 0.75 / (1.38 - bottom);
  const v = new THREE.Vector3();
  const cols = sectors + 1;
  const rim = (sectors * 5) / 16;
  const put = (i: number, u: number, t: number) => {
    positions.push(v.x, v.y, v.z);
    uvs.push(u, 1 - t);
    if (i <= 0) return;
    const next = positions.length / 3 - 1;
    const a = next - cols - 1,
      b = next - 1;
    if (next > cols * 2 - 1) indices.push(a, b, a + 1);
    indices.push(a + 1, b, next);
  };
  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    for (let j = 0; j <= sectors; j++) {
      const u = j / sectors,
        phi = (u - 0.5) * 2 * Math.PI,
        angle = Math.abs(phi);
      const brow = front + 0.0075 * Math.sin(8 * angle - 0.56) * Math.exp(-angle * 1.2) + 0.004 * Math.sin(5 * phi);
      const temple = THREE.MathUtils.lerp(brow, 0.67, THREE.MathUtils.smoothstep(angle, 0.51, 1.02));
      const burn = THREE.MathUtils.lerp(temple, 0.465, THREE.MathUtils.smoothstep(angle, 0.9, 1.29));
      const ear = THREE.MathUtils.lerp(burn, 0.613, THREE.MathUtils.smoothstep(angle, 1.22, 1.58));
      const border = THREE.MathUtils.lerp(
        ear,
        nape + 0.027 * Math.sin(7 * phi + 0.43) * Math.sin(phi * 2) - 0.011 * Math.cos(5 * phi),
        THREE.MathUtils.smoothstep(angle, 1.78, 2.39),
      );
      const hem = bottom === undefined ? border : THREE.MathUtils.lerp(temple, 0.635, THREE.MathUtils.smoothstep(angle, 0.84, 1.15));
      const maxTheta = Math.acos(clamp((hem - 0.55) / 0.45, -0.92, 0.99));
      const theta = maxTheta * t + 0.094 * (1 - Math.exp(-r * 0.83)) * (1 - t);
      const sinT = Math.sin(theta),
        cosT = Math.cos(theta);
      const x = scale.x * Math.sin(phi) * sinT;
      const z = scale.z * Math.cos(phi) * sinT;
      v.set(origin.x + x, fit.center.y + scale.y * cosT, skullCenterZ + z);
      const free = bottom === undefined ? 0 : THREE.MathUtils.smoothstep(angle, 0.795, 1.17);
      const tuck = THREE.MathUtils.smoothstep(t, 0.79, 1) * (1 - free);
      const fullness = buzz ? 0.0024 : 0.008 + waveAmp * 0.022 * (isUpdo ? 0.25 : 1) * sinT;
      const style = bottom === undefined ? 0 : free * THREE.MathUtils.smoothstep(t, 0.57, 1) * 0.008;
      const bulge = (buzz ? 0 : 0.00165) * Math.sin(11 * phi - 1.37 * t) * sinT * sinT;
      const wavePhase = phi * (twist > 0.8 ? 12 : 9) + 1.6 * Math.sin(7.6 * t + Math.cos(4 * phi));
      const waves = Math.sin(wavePhase) * 0.69 + 0.34 * Math.sin(10 * t + Math.sin(6 * phi));
      const crop = buzz
        ? 0
        : twist *
          (isUpdo ? 0.45 : 1) *
          (0.21 + 0.79 * THREE.MathUtils.smoothstep(angle, 0.46, 1.45)) *
          (0.006 + 0.013 * sinT + 0.0091 * waves * sinT * sinT);
      const gap = THREE.MathUtils.lerp(fullness + bulge + style + crop, 0.0016, tuck);
      const distance = fit.support(v) + gap;
      v.sub(fit.center).setLength(distance).add(fit.center);
      if (back === 'low-ponytail' && angle > 1.72) {
        // Pull the nape toward the tie while keeping the ear opening.
        const x = (v.x - origin.x) / scale.x;
        const y = (v.y - origin.y - 0.442 * height) / scale.y;
        const gather = (1 - tuck) * THREE.MathUtils.smoothstep(angle, 1.71, 2.49);
        const f = x * x + 0.82 * y * y;
        const ribs = Math.sin(Math.atan2(x, y) * 9 + 0.79 * f) * THREE.MathUtils.smoothstep(f, 0, 0.24);
        v.z -= gather * (0.02 * Math.exp(-3.25 * f) + (0.0029 + 0.0023 * ribs) * Math.exp(-1.12 * f));
      }
      put(r ? j : 0, u, t * share);
    }
  }
  let lengthRows = 0;
  if (bottom !== undefined) {
    const bob = back === 'chin-bob';
    const curl = texture === 'coily' ? 1 : texture === 'curly' ? 0.68 : texture === 'wavy' ? 0.36 : 0.09;
    lengthRows = Math.max(24, Math.ceil((26 + 17 * twist) * (0.63 - bottom)));
    for (let r = 1; r <= lengthRows; r++) {
      const t = r / lengthRows;
      for (let j = 0; j <= sectors; j++) {
        if (j > rim && j < sectors - rim) continue;
        const u = j / sectors,
          phi = (u - 0.5) * 2 * Math.PI;
        const id = (rows * cols + j) * 3;
        const dx = positions[id]! - origin.x,
          dz = positions[id + 2]! - skullCenterZ;
        const y0 = positions[id + 1]!;
        const f = j <= rim ? j / rim : (j - sectors) / rim;
        const ends = Math.pow(Math.abs(f), 2);
        const lift = (bob ? 0.082 : back === 'shoulder' ? 0.028 : 0.104) * ends;
        const fringe = 0.011 * Math.sin(f * 6 * Math.PI) + 0.015 * Math.cos(f * 4 * Math.PI);
        const y = THREE.MathUtils.lerp(y0, origin.y + height * (bottom + lift + fringe), t);
        const d = (y0 - y) / height;
        const billow = Math.sin(Math.PI * t);
        const flare = bob ? 0.052 * billow - 0.094 * t * t : 0.098 * billow + 0.075 * t;
        const width = 1 + 0.036 * (1 - Math.exp(-d * 9)) + flare;
        const side = Math.sin(phi),
          rear = Math.cos(phi);
        const ripple = THREE.MathUtils.smoothstep(d, 0.03, 0.36);
        const wave = (0.013 + 0.093 * curl - 0.055 * twist) * scale.x * ripple * Math.sin((4.1 + curl * 11) * d + f * 5 * Math.PI);
        const phase = (11 + twist * 6) * d + 0.66 * Math.cos(4 * phi);
        const spiral = phi * (twist > 0.8 ? 12 : 9) + 1.28 * Math.sin(phase) + 0.44 * Math.cos(3 * phi) + 0.3 * d;
        const flow =
          0.0028 * ripple * Math.sin(15 * phi + 0.95 * d) + wave + twist * ripple * (0.0063 * Math.sin(spiral) + 0.0038 * Math.cos(phase + 6 * phi));
        const taper = 0.0063 * twist * ripple * Math.sin((12 + twist * 6) * d);
        const drop = -y / fall;
        const bend = bob ? 0 : THREE.MathUtils.smoothstep(drop, -0.137, 0.665);
        const segment = clamp(drop * 4 - 0.5, 0, 10.999999),
          k = Math.floor(segment);
        const distance = THREE.MathUtils.lerp(spine[k]!, spine[k + 1]!, segment - k);
        const span = (scale.x * 1.21 + 0.015) * (0.95 + 0.11 * billow - 0.139 * t * t);
        // Allow for the inward half of the wave as the lower lengths
        // pass over the shoulder. Loose waves have amplitude without twist.
        const fullness = texture === 'straight' ? 0 : curl;
        const behind = -distance - 0.005 * (1 - ends) - 0.011 * fullness;
        const x = THREE.MathUtils.lerp(dx * width, -f * span, bend) + side * (flow * (1 - (0.5 + 0.5 * twist) * bend) + taper * (1 - 0.78 * bend));
        const z = THREE.MathUtils.lerp(skullCenterZ + dz * width, behind, bend) + THREE.MathUtils.lerp(rear, -1, bend) * flow;
        v.set(origin.x + x, y, z);
        positions.push(v.x, v.y, v.z);
        uvs.push(u, 1 - THREE.MathUtils.lerp(share, 1, t));
        if (!j || j === sectors - rim) continue;
        const next = positions.length / 3 - 1;
        const a = (r === 1 ? rows * cols + j : next - 2 * (rim + 1)) - 1,
          b = next - 1;
        indices.push(a, b, a + 1, a + 1, b, next);
      }
    }
  }
  const geo = hairGeometry(positions, uvs, indices);
  const normal = geo.getAttribute('normal') as THREE.BufferAttribute;
  for (let j = 0; j <= sectors; j++) normal.setXYZ(j, 0, 1, 0);
  const w = new THREE.Vector3();
  function join(i: number, j: number) {
    v.fromBufferAttribute(normal, i).add(w.fromBufferAttribute(normal, j)).normalize();
    normal.setXYZ(i, v.x, v.y, v.z);
    normal.setXYZ(j, v.x, v.y, v.z);
  }
  for (let r = 1; r <= rows; r++) join(r * cols, r * cols + sectors);
  for (let r = 0; r < lengthRows; r++) {
    const i = (rows + 1) * cols + r * 2 * (rim + 1);
    join(i, i + rim * 2 + 1);
  }
  return geo;
}
