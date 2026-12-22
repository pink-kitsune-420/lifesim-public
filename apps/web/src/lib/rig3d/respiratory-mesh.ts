import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ExchangeType } from './respiration';

const sq = (x: number) => x * x;
const round = (v: number, exponent: number) => Math.sign(v) * Math.pow(Math.abs(v), exponent);

// Build both sides in the same chest frame. Relative to the actor, positive
// X is left. Grooves are continuous folds of the surface, with no loose lobes.
export function lungGeometry(kind: ExchangeType, side: number, xz: number, sy: number) {
  const machine = kind === 'radiator' || kind === 'bionic';
  const leaf = kind === 'foliar';
  const g = new THREE.SphereGeometry(1, 32, 48);
  const p = g.attributes.position!;
  const colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const t = Math.acos(Math.min(1, Math.max(-1, y))) / Math.PI;
    // Curve a full row along the oblique fissure. A narrow groove
    // sampled across a straight latitude produces stair steps in profile.
    const latitude = Math.PI * t;
    if (!machine && !leaf && kind !== 'branchial' && Math.abs(y) < 1) {
      const angle = latitude + 0.55 * z;
      const expand = Math.sin(angle) / Math.sin(latitude);
      x *= expand;
      z *= expand;
      y = Math.cos(angle);
    }
    const lateral = side * x;
    const notch = side > 0 ? Math.max(0, -lateral) * Math.exp(-sq((y + 0.31) / 0.44)) : 0;
    const oblique = machine || leaf || kind === 'branchial' ? 0 : Math.exp(-sq((t - 26 / 48) / 0.026));
    const horizontal =
      side < 0 && !machine && !leaf && kind !== 'branchial' ? Math.exp(-sq((y - 0.08) / 0.082)) * THREE.MathUtils.smoothstep(z, -0.22, 0.16) : 0;
    const grooves = Math.max(oblique, horizontal);
    const fins = 0.5 - 0.5 * Math.cos(12 * Math.PI * (1 - round(y, 0.6)));
    const rib = Math.pow(fins, 3);
    const pleat = kind === 'branchial' ? Math.pow(0.5 + 0.5 * Math.cos(t * 16 * Math.PI), 2) : 0;
    const band = machine ? rib : leaf ? Math.exp(-sq(x / 0.08)) : Math.max(grooves, pleat);
    const width = machine ? 1 - rib * 0.14 : (1 - 0.23 * y) * (1 - 0.065 * grooves - 0.16 * pleat);
    const rx = machine ? 0.036 : kind === 'augmented' ? 0.053 : leaf ? 0.042 : 0.048;
    const px = rx * round(x, machine ? 0.51 : 0.88) * width + side * (0.018 * notch - 0.007 * y);
    const py = 0.078 * round(y, machine ? 0.6 : 1) + (machine ? 0 : 0.006 * Math.max(-y, 0) * (1 - lateral));
    const pz = (machine ? 0.034 : 0.045) * round(z, machine ? 0.55 : 0.9) * width - 0.007 * notch;
    p.setXYZ(i, px * xz, py * sy, pz * xz);
    const tone = 1 - band * (machine ? 0.75 : 0.48);
    colors.set([tone, tone, tone], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  // Smooth the duplicated longitude and pole vertices across their UV seams.
  const n = g.attributes.normal!;
  for (let row = 0; row <= 48; row++) {
    const v = row * 33;
    const normal = new THREE.Vector3()
      .fromBufferAttribute(n, v)
      .add(new THREE.Vector3().fromBufferAttribute(n, v + 32))
      .normalize();
    if (row === 0 || row === 48) normal.set(0, row === 0 ? 1 : -1, 0);
    for (let i = 0; i <= 32; i++) if (i === 0 || i === 32 || row === 0 || row === 48) n.setXYZ(v + i, normal.x, normal.y, normal.z);
  }
  return g;
}

export function airwayGeometry(xz: number, sy: number) {
  const branches: THREE.BufferGeometry[] = [];
  function tube(points: number[][], r: number, rings = 0) {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const g = new THREE.TubeGeometry(curve, rings ? rings * 4 : 10, r, 12, false);
    const p = g.attributes.position!;
    if (rings)
      for (let i = 0; i < p.count; i++) {
        const t = Math.floor(i / 13) / (rings * 4);
        const center = curve.getPointAt(t);
        const delta = new THREE.Vector3()
          .fromBufferAttribute(p, i)
          .sub(center)
          .multiplyScalar(1 + 0.065 * Math.cos(2 * Math.PI * rings * t))
          .add(center);
        p.setXYZ(i, delta.x, delta.y, delta.z);
      }
    g.scale(xz, sy, xz);
    g.computeVertexNormals();
    branches.push(g);
  }
  tube(
    [
      [0, 0.165, 0.038],
      [0, 0.13, 0.051],
      [0, 0.096, 0.058],
    ],
    0.009,
    10,
  );
  for (const side of [-1, 1]) {
    tube(
      [
        [0, 0.1, 0.058],
        [side * 0.015, 0.085, 0.058],
        [side * 0.058, side < 0 ? 0.051 : 0.061, 0.053],
      ],
      0.0067,
      6,
    );
    tube(
      [
        [side * 0.023, 0.08, 0.057],
        [side * 0.035, 0.093, 0.055],
        [side * 0.052, 0.105, 0.054],
      ],
      0.004,
    );
  }
  const g = mergeGeometries(branches)!;
  for (const b of branches) b.dispose();
  return g;
}
