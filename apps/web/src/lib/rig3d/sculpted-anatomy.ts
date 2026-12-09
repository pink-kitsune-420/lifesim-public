import * as THREE from 'three';
import type { RigPalette } from '@lifesim/bundled';
import anatomy from './studio-anatomy.json';
import { eyeLandmarks } from './face-landmarks';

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

export function sculptedHead(
  pal: RigPalette,
  headH: number,
  headR: number,
  neckLen: number,
  neckR: number,
  softness: number,
  eyeScale: number,
  buzz = false,
) {
  const geometry = (buzz ? reference.buzz : reference.head).clone();
  const positions = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const eye = eyeLandmarks(pal, eyeScale);
  const jawWidth: Record<string, number> = { oval: 1, round: 1.065, square: 1.13, heart: 0.89, diamond: 0.92, long: 0.94 };
  const jaw = (jawWidth[pal.faceShape ?? 'oval'] ?? 1) * (pal.jawWidthScale ?? 1);
  const cheeks = (pal.faceShape === 'diamond' ? 0.065 : pal.faceShape === 'round' ? 0.045 : 0) + softness * 0.035;
  const chinOffset = pal.faceShape === 'long' ? -0.036 : pal.faceShape === 'round' ? 0.032 : 0;
  const jawDrop = pal.faceShape === 'square' ? 0.049 : 0.025;
  const lip = pal.lipFullness === 'full' ? 0.045 : pal.lipFullness === 'thin' ? -0.025 : 0;
  for (let i = 0; i < positions.count; i++) {
    let x = positions.getX(i),
      y = positions.getY(i),
      z = positions.getZ(i);
    const front = THREE.MathUtils.smoothstep(z, 0.3, 0.84);
    const jawWeight = Math.exp(-(((y - 0.12) / 0.16) ** 2));
    const cheekWeight = Math.exp(-(((y - 0.34) / 0.14) ** 2));
    const noseWeight = front * Math.exp(-((x / 0.18) ** 2) - ((y - 0.27) / 0.097) ** 2);
    if (!buzz && front > 0) {
      const u = Math.abs(uv.getX(i) - 0.5),
        v = uv.getY(i);
      const dx = (u - eye.spread) / eye.width;
      const dy = (v - eye.centerV) / eye.height;
      // The convex eye is seated inside a broader socket. The brow and
      // malar pad carry the gesture out toward the temple in three-quarter view.
      const socket = Math.exp(-0.53 * dx * dx - 0.37 * dy * dy);
      const globe = Math.exp(-1.15 * dx * dx - 1.45 * dy * dy);
      const taper = Math.exp(-1.3 * dx ** 4);
      const upperLid = taper * Math.exp(-(((dy - 0.97 + 0.65 * dx * dx) / 0.46) ** 2));
      const lowerLid = taper * Math.exp(-(((dy + 0.82 - 0.43 * dx * dx) / 0.47) ** 2));
      const brow = Math.exp(-((dx / 1.36) ** 2) - ((dy - 1.84) / 0.92) ** 2);
      const cheek = Math.exp(-(((u - 0.084) / 0.046) ** 2) - ((v - 0.422) / 0.064) ** 2);
      const hollow = Math.exp(-(((u - 0.088) / 0.046) ** 2) - ((v - 0.32) / 0.08) ** 2);
      z +=
        front *
        (0.098 * globe - 0.094 * socket + 0.04 * upperLid + 0.028 * lowerLid + 0.07 * brow + 0.066 * cheek - (0.044 - softness * 0.018) * hollow);
      x *= 1 + 0.027 * cheek + 0.033 * jawWeight;
    }
    // Support the jaw at the mandibular angle and blend toward the point of the chin.
    const jawCorner = Math.exp(-(((Math.abs(x) - 0.66) / 0.28) ** 2) - ((y - 0.15) / 0.13) ** 2 - ((z - 0.36) / 0.5) ** 2);
    x *= 1 + 0.085 * jawCorner;
    y -= jawDrop * jawCorner;
    // Scale below the mouth, fading to the sides of the jaw and into the throat.
    const chin = front * (1 - THREE.MathUtils.smoothstep(y, 0.005, 0.155)) * Math.exp(-((x / 0.66) ** 4));
    y += (0.018 + chinOffset - 0.23 * ((pal.chinLengthScale ?? 1) - 1)) * chin;
    z += 0.025 * chin;
    const mandible = 0.64 * (1 - THREE.MathUtils.smoothstep(y, 0.025, 0.4)) * THREE.MathUtils.smoothstep(Math.abs(x), 0.26, 0.7);
    x *= 1 + (jaw - 1) * mandible + cheeks * cheekWeight + (pal.noseStyle === 'broad' ? 0.2 : 0) * noseWeight;
    const bridge = front * Math.exp(-((x / 0.13) ** 2) - ((y - 0.365) / 0.085) ** 2);
    z += bridge * (pal.noseStyle === 'aquiline' ? 0.135 : pal.noseStyle === 'straight' ? 0.065 : -0.015);
    z += noseWeight * (pal.noseStyle === 'aquiline' ? 0.095 : pal.noseStyle === 'button' ? -0.095 : 0);
    if (pal.noseStyle === 'button') y += 0.017 * noseWeight;
    z += lip * front * Math.exp(-((x / 0.23) ** 2) - ((y - 0.15) / 0.052) ** 2);
    // The lower neck loop meets the collarbone under the neckline. Restrict
    // this fit to the nape and throat so it never lengthens the chin.
    const join = (1 - THREE.MathUtils.smoothstep(y, -0.095, 0.12)) * (1 - THREE.MathUtils.smoothstep(z, 0.35, 0.83));
    const a = Math.atan2(x / 0.61, (z + 0.28) / 0.48);
    const ny = (y + 0.12) * headH - neckLen - 0.024;
    positions.setXYZ(
      i,
      THREE.MathUtils.lerp(x * headR, Math.sin(a) * neckR * 1.18, join),
      THREE.MathUtils.lerp(y * headH, ny, join),
      THREE.MathUtils.lerp(z * headR, Math.cos(a) * neckR * 1.11, join),
    );
  }
  geometry.computeVertexNormals();
  if (buzz) {
    const n = geometry.getAttribute('normal');
    const point = new THREE.Vector3(),
      direction = new THREE.Vector3();
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).addScaledVector(direction.fromBufferAttribute(n, i), headH * 0.012);
      positions.setXYZ(i, point.x, point.y, point.z);
    }
  }
  return geometry;
}

export function sculptedHand(buildScale: number) {
  const g = reference.hand.clone();
  // Centre the proximal wrist loop on the forearm, then taper it inside the cuff.
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const join = THREE.MathUtils.smoothstep(y, -0.028, -0.004);
    const x = pos.getX(i) + 0.009,
      z = pos.getZ(i) + 0.0015;
    const angle = Math.atan2(x / 0.021, z / 0.0185);
    const radius = 0.0217 - 0.0024 * THREE.MathUtils.smoothstep(y, 0.002, 0.01);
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
