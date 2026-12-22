import * as THREE from 'three';
import { buildLoft } from './loft';

/** One fingernail on the bind-pose body: where it sits and which way it points. */
export interface NailFrame {
  /** Skeleton index of the finger bone that carries the nail. */
  bone: number;
  center: THREE.Vector3;
  /** Cuticle to free edge. */
  axis: THREE.Vector3;
  /** Out of the back of the finger. */
  normal: THREE.Vector3;
  lengthM: number;
  widthM: number;
}

/**
 * Reads the finger nails from the torso mesh's `nailBed` map (lateral, along,
 * coverage, toe flag), one frame per nail. Toes are left out.
 */
export function fingerNailFrames(geo: THREE.BufferGeometry): NailFrame[] {
  const bed = geo.getAttribute('nailBed');
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const si = geo.getAttribute('skinIndex');
  const sw = geo.getAttribute('skinWeight');
  if (!bed || !pos || !si || !sw) return [];
  const groups = new Map<number, number[]>();
  for (let i = 0; i < bed.count; i++) {
    if (bed.getZ(i) < 0.5 || bed.getW(i) > 0.5) continue;
    let bone = si.getX(i);
    let best = sw.getX(i);
    for (const k of [1, 2, 3] as const) {
      const w = k === 1 ? sw.getY(i) : k === 2 ? sw.getZ(i) : sw.getW(i);
      if (w > best) {
        best = w;
        bone = k === 1 ? si.getY(i) : k === 2 ? si.getZ(i) : si.getW(i);
      }
    }
    const list = groups.get(bone) ?? [];
    list.push(i);
    groups.set(bone, list);
  }
  const frames: NailFrame[] = [];
  const p = new THREE.Vector3();
  for (const [bone, verts] of groups) {
    if (verts.length < 4) continue;
    const center = new THREE.Vector3();
    let meanAlong = 0;
    let meanSide = 0;
    for (const i of verts) {
      center.add(p.fromBufferAttribute(pos, i));
      meanAlong += bed.getY(i);
      meanSide += bed.getX(i);
    }
    center.divideScalar(verts.length);
    meanAlong /= verts.length;
    meanSide /= verts.length;
    // Least squares: how far the surface moves per unit of the map's along
    // and lateral coordinates gives the nail's direction and size.
    const along = new THREE.Vector3();
    const side = new THREE.Vector3();
    const normal = new THREE.Vector3();
    let aa = 0;
    let ss = 0;
    for (const i of verts) {
      p.fromBufferAttribute(pos, i).sub(center);
      const a = bed.getY(i) - meanAlong;
      const s = bed.getX(i) - meanSide;
      along.addScaledVector(p, a);
      side.addScaledVector(p, s);
      aa += a * a;
      ss += s * s;
      if (nrm) normal.add(p.fromBufferAttribute(nrm, i));
    }
    if (aa < 1e-6 || ss < 1e-6) continue;
    along.divideScalar(aa);
    side.divideScalar(ss);
    const lengthM = along.length();
    const widthM = side.length();
    if (lengthM < 1e-4 || widthM < 1e-4) continue;
    const axis = along.normalize();
    if (normal.lengthSq() < 1e-8) normal.crossVectors(side, axis);
    normal.addScaledVector(axis, -normal.dot(axis)).normalize();
    frames.push({ bone, center, axis, normal, lengthM, widthM });
  }
  return frames;
}

/**
 * A claw rooted on a nail: a tapered keratin hook that runs past the
 * fingertip and curls toward the palm. Built in a frame where +z runs along
 * the nail and +y out of it.
 */
export function clawGeometry(frame: NailFrame, sharpness = 1): THREE.BufferGeometry {
  const len = frame.lengthM * (1.5 + 0.6 * sharpness);
  const base = frame.widthM * 0.42;
  return buildLoft(10, 12, (t, u) => {
    const a = u * Math.PI * 2;
    const r = base * Math.pow(1 - t, 0.85);
    // Flattened sideways like a real claw, deeper than it is wide.
    const x = Math.cos(a) * r * 0.75;
    const y = Math.sin(a) * r;
    const curl = -len * 0.55 * t * t;
    return [x, y + curl + base * 0.35, t * len];
  });
}

/** Places a claw mesh made in the nail frame onto the nail's finger bone. */
export function mountClaw(mesh: THREE.Mesh, frame: NailFrame, skeleton: THREE.Skeleton) {
  const bone = skeleton.bones[frame.bone];
  const inverse = skeleton.boneInverses[frame.bone];
  if (!bone || !inverse) return false;
  // Bind space to bone space, so the claw follows the finger in every pose.
  const side = new THREE.Vector3().crossVectors(frame.normal, frame.axis).normalize();
  const basis = new THREE.Matrix4().makeBasis(side, frame.normal, frame.axis);
  basis.setPosition(frame.center.clone().addScaledVector(frame.axis, frame.lengthM * 0.15));
  const local = inverse.clone().multiply(basis);
  local.decompose(mesh.position, mesh.quaternion, mesh.scale);
  bone.add(mesh);
  return true;
}
