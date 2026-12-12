// Contact-object tryouts (T-2548): place a shaped solid on a skin site or squeeze a pair of sites from the sides, and
// show the solids as see-through meshes. Used by the Animation Lab; scenes can place their own solids the same way.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Rig3DColliderShape, Rig3DColliderShapeKind } from './collider-shapes';
import type { Rig3DSkinSite } from './rig3d-types';
import type { Rig3DSceneCollider } from './soft-tissue';

const MM = 0.001;
const UP = new THREE.Vector3(0, 1, 0);

/**
 * A skin site carried by one bone only (`chest`, `spine`, `hips`, ...): its bind-space point and normal through that
 * bone's skinning, so a solid placed from it rides the body but not the soft tissue it pushes. Null without a skinned
 * torso or the bone.
 */
export function siteOnBone(root: THREE.Object3D, site: Rig3DSkinSite, boneName: string): Rig3DSkinSite | null {
  const mesh = root.getObjectByName('torso_skin') as THREE.SkinnedMesh | undefined;
  if (!mesh?.isSkinnedMesh) return null;
  const bones = mesh.skeleton.bones;
  const bi = bones.findIndex((b) => b.name === boneName);
  if (bi < 0) return null;
  const m = new THREE.Matrix4().multiplyMatrices(bones[bi]!.matrixWorld, mesh.skeleton.boneInverses[bi]!).multiply(mesh.bindMatrix);
  return {
    modelPoint: site.modelPoint.clone(),
    modelNormal: site.modelNormal.clone(),
    worldPoint: site.modelPoint.clone().applyMatrix4(m),
    worldNormal: site.modelNormal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(m)).normalize(),
  };
}

/** The solid a contact-object tryout uses, `sizeMm` across. */
export function contactObjectShape(kind: Exclude<Rig3DColliderShapeKind, 'plane'>, sizeMm: number): Rig3DColliderShape {
  const r = sizeMm / 2;
  switch (kind) {
    case 'sphere':
      return { kind, radiusMm: r };
    case 'capsule':
    case 'cylinder':
      return { kind, radiusMm: r, halfLengthMm: Math.max(40, r * 2) };
    case 'box':
      // A rounded slab, broad across the skin and `sizeMm` thick along the normal.
      return { kind, radiusMm: Math.min(6, r * 0.5), halfExtentsMm: [Math.max(40, r * 2), r, Math.max(30, r * 1.5)] };
  }
}

/**
 * A solid laid on a skin site, `pushMm` into it. Long shapes lie across the body (horizontal, along the skin); a box
 * lies flat against it. World space, at the current pose.
 */
export function contactObjectAt(site: Rig3DSkinSite, shape: Rig3DColliderShape, pushMm: number): THREE.Matrix4 {
  const n = site.worldNormal.clone().normalize();
  let q: THREE.Quaternion;
  let reachMm: number;
  if (shape.kind === 'capsule' || shape.kind === 'cylinder') {
    // Axis across the body: horizontal and along the skin (n × up), or sideways when the skin faces straight up.
    const across = new THREE.Vector3().crossVectors(n, UP);
    if (across.lengthSq() < 1e-4) across.set(1, 0, 0);
    q = new THREE.Quaternion().setFromUnitVectors(UP, across.normalize());
    reachMm = shape.radiusMm;
  } else {
    // Local +Y (a box's thickness) along the skin normal, local +X across the body.
    const across = new THREE.Vector3().crossVectors(n, UP);
    if (across.lengthSq() < 1e-4) across.set(1, 0, 0);
    across.normalize();
    const z = new THREE.Vector3().crossVectors(across, n);
    q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, n, z));
    reachMm = shape.kind === 'box' ? shape.halfExtentsMm![1] : shape.radiusMm;
  }
  const centre = site.worldPoint.clone().addScaledVector(n, (reachMm - pushMm) * MM);
  return new THREE.Matrix4().compose(centre, q, new THREE.Vector3(1, 1, 1));
}

/** A limb segment (world space) a tryout solid must stay clear of. */
export interface ColliderAvoidSegment {
  a: THREE.Vector3;
  b: THREE.Vector3;
  radiusMm: number;
}

/** Shortest distance (m) between segments p0–p1 and q0–q1 (Ericson, Real-Time Collision Detection 5.1.9). */
export function segmentDistance(p0: THREE.Vector3, p1: THREE.Vector3, q0: THREE.Vector3, q1: THREE.Vector3): number {
  const d1 = p1.clone().sub(p0);
  const d2 = q1.clone().sub(q0);
  const r = p0.clone().sub(q0);
  const a = d1.dot(d1);
  const e = d2.dot(d2);
  const f = d2.dot(r);
  let s = 0;
  let t = 0;
  if (a <= 1e-12 && e <= 1e-12) return r.length();
  if (a <= 1e-12) t = THREE.MathUtils.clamp(f / e, 0, 1);
  else {
    const c = d1.dot(r);
    if (e <= 1e-12) s = THREE.MathUtils.clamp(-c / a, 0, 1);
    else {
      const b = d1.dot(d2);
      const den = a * e - b * b;
      s = den > 1e-12 ? THREE.MathUtils.clamp((b * f - c * e) / den, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = THREE.MathUtils.clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = THREE.MathUtils.clamp((b - c) / a, 0, 1);
      }
    }
  }
  return p0.clone().addScaledVector(d1, s).sub(q0.clone().addScaledVector(d2, t)).length();
}

/**
 * Limb segments to keep tryout solids clear of: each pair names a bone and the bone at its far end (world positions at
 * the current pose). Pairs whose bones are missing are skipped.
 */
export function boneAvoidSegments(root: THREE.Object3D, pairs: ReadonlyArray<readonly [string, string]>, radiusMm: number): ColliderAvoidSegment[] {
  root.updateWorldMatrix(true, true);
  const out: ColliderAvoidSegment[] = [];
  for (const [from, to] of pairs) {
    const a = root.getObjectByName(from);
    const b = root.getObjectByName(to);
    if (!a || !b) continue;
    out.push({ a: a.getWorldPosition(new THREE.Vector3()), b: b.getWorldPosition(new THREE.Vector3()), radiusMm });
  }
  return out;
}

/**
 * Two upright capsules beside a pair of sites (left and right), each `squeezeMm` in from where it would just touch
 * the outer side, so the soft tissue between them presses together. `outwardMm` is how far out the sites' tissue
 * reaches sideways. Each capsule steps forward (along the site's normal) until it clears every `avoid` segment (the
 * upper arms), so it never runs through a limb (T-2549).
 */
export function sidePressColliders(
  left: Rig3DSkinSite,
  right: Rig3DSkinSite,
  squeezeMm: number,
  outwardMm = 70,
  radiusMm = 22,
  avoid: readonly ColliderAvoidSegment[] = [],
): Rig3DSceneCollider[] {
  const shape: Rig3DColliderShape = { kind: 'capsule', radiusMm, halfLengthMm: 45 };
  const mid = left.worldPoint.clone().add(right.worldPoint).multiplyScalar(0.5);
  return [left, right].map((site, i) => {
    const out = site.worldPoint.clone().sub(mid);
    // Sideways only: drop the part along the skin normal.
    const n = site.worldNormal.clone().normalize();
    out.addScaledVector(n, -out.dot(n));
    if (out.lengthSq() < 1e-8) out.set(i === 0 ? 1 : -1, 0, 0);
    out.normalize();
    // Up along the body: perpendicular to the sideways direction and the skin normal.
    const up = new THREE.Vector3().crossVectors(n, out).normalize();
    if (up.dot(UP) < 0) up.negate();
    const centre = site.worldPoint
      .clone()
      .addScaledVector(out, (outwardMm + radiusMm - squeezeMm) * MM)
      // Set back from the front of the skin to the middle of the tissue.
      .addScaledVector(n, -0.3 * outwardMm * MM);
    const halfM = (shape.halfLengthMm ?? 0) * MM;
    for (let step = 0; step < 40; step++) {
      const p0 = centre.clone().addScaledVector(up, -halfM);
      const p1 = centre.clone().addScaledVector(up, halfM);
      const clear = avoid.every((s) => segmentDistance(p0, p1, s.a, s.b) >= (radiusMm + s.radiusMm + 3) * MM);
      if (clear) break;
      centre.addScaledVector(n, 3 * MM);
    }
    const q = new THREE.Quaternion().setFromUnitVectors(UP, up);
    return {
      id: i === 0 ? 'side-press-left' : 'side-press-right',
      shape,
      matrixWorld: new THREE.Matrix4().compose(centre, q, new THREE.Vector3(1, 1, 1)),
    };
  });
}

/** Geometry (metres) for a collider shape, centred on its frame. */
export function colliderPreviewGeometry(shape: Rig3DColliderShape): THREE.BufferGeometry {
  const r = shape.radiusMm * MM;
  const h = (shape.halfLengthMm ?? shape.radiusMm) * MM;
  switch (shape.kind) {
    case 'sphere':
      return new THREE.SphereGeometry(r, 32, 16);
    case 'capsule':
      return new THREE.CapsuleGeometry(r, 2 * h, 8, 24);
    case 'cylinder':
      return new THREE.CylinderGeometry(r, r, 2 * h, 32);
    case 'box': {
      const [x, y, z] = shape.halfExtentsMm ?? [shape.radiusMm, shape.radiusMm, shape.radiusMm];
      return new RoundedBoxGeometry(2 * x * MM, 2 * y * MM, 2 * z * MM, 3, Math.min(r, x * MM, y * MM, z * MM));
    }
    case 'plane':
      return new THREE.PlaneGeometry(0.2, 0.2).rotateX(-Math.PI / 2);
  }
}

export interface ColliderPreview {
  /** Show these solids (world space) under `parent`; meshes not listed are removed. */
  update(parent: THREE.Object3D | null, colliders: readonly Rig3DSceneCollider[]): void;
  dispose(): void;
}

/** See-through meshes standing for scene colliders. */
export function createColliderPreview(): ColliderPreview {
  const material = new THREE.MeshStandardMaterial({ color: '#8fb3c9', roughness: 0.55, transparent: true, opacity: 0.45, depthWrite: false });
  const meshes = new Map<string, { mesh: THREE.Mesh; key: string }>();
  const inv = new THREE.Matrix4();
  const drop = (id: string) => {
    const m = meshes.get(id);
    if (!m) return;
    m.mesh.removeFromParent();
    m.mesh.geometry.dispose();
    meshes.delete(id);
  };
  return {
    update(parent, colliders) {
      const keep = new Set<string>();
      if (parent) {
        parent.updateWorldMatrix(true, false);
        inv.copy(parent.matrixWorld).invert();
        for (const c of colliders) {
          keep.add(c.id);
          const key = JSON.stringify(c.shape);
          let m = meshes.get(c.id);
          if (m && (m.key !== key || m.mesh.parent !== parent)) {
            drop(c.id);
            m = undefined;
          }
          if (!m) {
            const mesh = new THREE.Mesh(colliderPreviewGeometry(c.shape), material);
            mesh.name = `collider_preview_${c.id}`;
            mesh.matrixAutoUpdate = false;
            mesh.renderOrder = 10;
            parent.add(mesh);
            m = { mesh, key };
            meshes.set(c.id, m);
          }
          m.mesh.matrix.multiplyMatrices(inv, c.matrixWorld);
          m.mesh.matrixWorldNeedsUpdate = true;
        }
      }
      for (const id of [...meshes.keys()]) if (!keep.has(id)) drop(id);
    },
    dispose() {
      for (const id of [...meshes.keys()]) drop(id);
      material.dispose();
    },
  };
}
