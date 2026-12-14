import * as THREE from 'three';
import type { JointWorldMap } from './rig3d-types';
import type { SurfaceTarget } from '../studio/sculpt';
import { prefix, bodyDefinitions } from '../studio/character';

const regions = new Map(bodyDefinitions.map((d) => [d.id, d.region!]));

/** Classify a triangle by summed skin weights. Rigid accessories inherit their parent bone. */
function boneAt(hit: THREE.Intersection) {
  const mesh = hit.object;
  if (mesh instanceof THREE.SkinnedMesh && hit.face) {
    const { skinIndex, skinWeight } = mesh.geometry.attributes;
    if (skinIndex && skinWeight) {
      const weights = new Map<THREE.Bone, number>();
      for (const vertex of [hit.face.a, hit.face.b, hit.face.c]) {
        for (let i = 0; i < 4; i++) {
          const bone = mesh.skeleton.bones[skinIndex.getComponent(vertex, i)];
          if (bone) weights.set(bone, (weights.get(bone) ?? 0) + skinWeight.getComponent(vertex, i));
        }
      }
      return [...weights].sort((a, b) => b[1] - a[1])[0]?.[0];
    }
  }
  for (let node: THREE.Object3D | null = mesh; node; node = node.parent) if (node instanceof THREE.Bone) return node;
}

/** Project along the posed trunk, independent of camera azimuth, height and world orientation. */
export function bodyField(bone: string, point: THREE.Vector3, joints: JointWorldMap) {
  if (/^(head|neck)$/.test(bone)) return 'headPct';
  if (/^[lr](Hand|Thumb|Index|Middle|Ring|Pinky)/.test(bone)) return 'handPct';
  if (/^[lr]Shoulder$/.test(bone)) return 'shoulderPct';
  if (/^[lr]UpperArm$/.test(bone)) return 'armPct';
  if (/^[lr]Forearm$/.test(bone)) return 'forearmLenPct';
  if (/^[lr]Thigh$/.test(bone)) return 'thighPct';
  if (/^[lr]Shin$/.test(bone)) return 'calfPct';
  if (/^[lr](Foot|Toe)/.test(bone)) return 'footPct';
  const { lHip, rHip, neck } = joints;
  if (!lHip || !rHip || !neck) return;
  const base = lHip.clone().lerp(rHip, 0.5);
  const axis = neck.clone().sub(base);
  if (axis.lengthSq() < 1e-8) return;
  const t = point.clone().sub(base).dot(axis) / axis.lengthSq();
  if (t > 1) return 'headPct';
  if (t > 0.56) return 'chestPct';
  if (t > 0.22) return 'waistPct';
  return 'hipPct';
}

export function surfaceAt(hit: THREE.Intersection, joints: JointWorldMap) {
  for (let obj: THREE.Object3D | null = hit.object; obj; obj = obj.parent) {
    const target = obj.userData.studioPick as SurfaceTarget | undefined;
    if (target) return { target, anchor: obj };
  }
  const bone = boneAt(hit);
  const field = bodyField(bone?.name ?? '', hit.point, joints);
  if (!field) return;
  const property = prefix + field;
  const region = regions.get(property);
  if (!region) return;
  return { target: { owner: 'lifesim', region, property }, anchor: bone ?? hit.object };
}

/** Marker follows a named bone or attachment across pose changes and rig replacements.
 * Keep only the local offset and name, never a reference to a retired rig. */
export function surfaceMarker(anchor: THREE.Object3D, point: THREE.Vector3) {
  const local = anchor.worldToLocal(point.clone());
  const name = anchor.name;
  const scratch = new THREE.Vector3();
  let lastRoot: number | undefined;
  let cached: WeakRef<THREE.Object3D> | undefined = new WeakRef(anchor);
  return (root: THREE.Object3D, camera: THREE.Camera) => {
    if (lastRoot !== undefined && lastRoot !== root.id) {
      const replacement = name ? root.getObjectByName(name) : undefined;
      cached = replacement ? new WeakRef(replacement) : undefined;
    }
    lastRoot = root.id;
    const node = cached?.deref();
    return node?.visible ? scratch.copy(local).applyMatrix4(node.matrixWorld).project(camera) : undefined;
  };
}
