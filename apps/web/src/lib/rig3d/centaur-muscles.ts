import { legLoad, type QuadrupedLoad } from './hindquarter-profile';
import * as THREE from 'three';

const { smoothstep } = THREE.MathUtils;
const bell = (x: number, width: number) => Math.exp(-((x / width) ** 2));

// Sculpt the resting coat and bake each change of contour and lighting normal
// once. The renderer and Mesh.getVertexPosition then use the same deformation.
function sculpt(geo: THREE.BufferGeometry, shapes: Record<string, (i: number) => number>) {
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  const n = geo.getAttribute('normal') as THREE.BufferAttribute;
  const targets = Object.entries(shapes).map(([name, weight]) => {
    const delta = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
    delta.name = name;
    for (let i = 0; i < p.count; ++i) {
      const d = weight(i);
      delta.setXYZ(i, n.getX(i) * d, n.getY(i) * d, n.getZ(i) * d);
    }
    return delta;
  });
  for (const target of targets) {
    for (let i = 0; i < p.array.length; ++i) p.array[i] = p.array[i]! + target.array[i]!;
  }
  geo.computeVertexNormals();
  geo.morphTargetsRelative = true;
  geo.morphAttributes.position = targets;
  geo.morphAttributes.normal = targets.map((target) => {
    const displaced = p.clone();
    for (let i = 0; i < p.array.length; ++i) displaced.array[i] = displaced.array[i]! + target.array[i]!;
    const surface = new THREE.BufferGeometry().setIndex(geo.index).setAttribute('position', displaced);
    surface.computeVertexNormals();
    const normals = surface.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < n.array.length; ++i) normals.array[i] = normals.array[i]! - n.array[i]!;
    return normals;
  });
}

// Profiles follow the middle gluteal over the top of the hip and the
// superficial gluteal down its outer face. Keep the tail seat stationary.
export function sculptCroup(geo: THREE.BufferGeometry) {
  const p = geo.getAttribute('position');
  const shapes: Record<string, (i: number) => number> = {};
  for (const side of [1, -1]) {
    const tag = side > 0 ? 'L' : 'R';
    const outside = (i: number) => smoothstep(side * p.getX(i), 0.041, 0.115) * smoothstep(-p.getZ(i), 0.34, 0.49);
    shapes['gluteusMedius' + tag] = (i) => {
      const x = side * p.getX(i);
      return 0.013 * outside(i) * bell(x - 0.11, 0.091) * bell(p.getZ(i) + 0.562, 0.151) * smoothstep(p.getY(i), -0.073, 0.107);
    };
    shapes['gluteusSuperficialis' + tag] = (i) =>
      0.011 *
      outside(i) *
      smoothstep(side * p.getX(i), 0.114, 0.185) *
      bell(p.getZ(i) + 0.557 + 0.38 * p.getY(i), 0.124) *
      bell(p.getY(i) + 0.049, 0.138);
  }
  sculpt(geo, shapes);
}

export function sculptHindThigh(geo: THREE.BufferGeometry, side: number) {
  const uv = geo.getAttribute('uv');
  // Measure around the original loft so left/right mirror exactly and
  // the contours scale with the femur. Fade out before the distal joint.
  const t = (i: number) => uv.getY(i) * 1.5 - 0.5;
  const lateral = (i: number) => side * Math.cos(uv.getX(i) * 2 * Math.PI);
  const back = (i: number) => -Math.sin(uv.getX(i) * 2 * Math.PI);
  const belly = (i: number) => smoothstep(t(i), -0.48, 0.12) * (1 - smoothstep(t(i), 0.52, 0.91));
  sculpt(geo, {
    // Broad lateral fan sweeps forward towards the stifle.
    bicepsFemoris: (i) =>
      0.011 * belly(i) * smoothstep(t(i), -0.18, 0.24) * smoothstep(lateral(i), 0.05, 0.84) * bell(back(i) - 0.58 + 0.96 * t(i), 0.61),
    // Separate the long caudal cord from the broader medial muscle.
    semitendinosus: (i) => 0.012 * belly(i) * smoothstep(back(i), 0.44, 0.95) * bell(lateral(i) - 0.38 + 0.52 * t(i), 0.38),
    semimembranosus: (i) => 0.01 * belly(i) * smoothstep(back(i), 0.24, 0.88) * bell(lateral(i) + 0.46, 0.39) * bell(t(i) - 0.27, 0.44),
  });
}

// Read the solved leg, including IK and folded poses. No animation clock or
// previous-frame state, so a paused preview matches the same frame in motion.
export function hindquarterDriver(barrel: THREE.Mesh, thigh: THREE.Mesh, upper: THREE.Bone, lower: THREE.Bone) {
  const tag = upper.position.x > 0 ? 'L' : 'R';
  const hip = barrel.morphTargetInfluences!;
  const leg = thigh.morphTargetInfluences!;
  const middle = barrel.morphTargetDictionary!['gluteusMedius' + tag]!;
  const superficial = barrel.morphTargetDictionary!['gluteusSuperficialis' + tag]!;
  const { bicepsFemoris, semitendinosus, semimembranosus } = thigh.morphTargetDictionary!;
  return () => {
    const load = readLegLoad(upper, lower);
    hip[middle] = load.middle;
    hip[superficial] = load.superficial;
    leg[bicepsFemoris!] = load.lateral;
    leg[semitendinosus!] = load.caudal;
    leg[semimembranosus!] = load.medial;
  };
}

// Z component of the rotated local -Y axis without allocating a vector.
function legAxis(b: THREE.Bone) {
  const { x, y, z, w } = b.quaternion;
  return -2 * (y * z + w * x);
}
function readLegLoad(upper: THREE.Bone, lower: THREE.Bone) {
  return legLoad(-legAxis(upper), legAxis(lower));
}
export function readQuadrupedLoad(bones: Record<string, THREE.Bone>): QuadrupedLoad {
  const loads: QuadrupedLoad = {};
  for (const tag of ['FL', 'FR', 'BL', 'BR'] as const) {
    const upper = bones['taur' + tag + '_upper'],
      lower = bones['taur' + tag + '_lower'];
    if (upper && lower) loads[tag] = readLegLoad(upper, lower);
  }
  return loads;
}
