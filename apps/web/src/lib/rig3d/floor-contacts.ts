import { createLapSurface } from './lap-support';
import { createContactReader } from './contact-reader';
import { forelegGap } from './centaur-contact';
import * as THREE from 'three';
import { stageSupport } from './stage-shadow';

// Limit the floor query to actually drawn triangles near the supporting
// joints. The trouser seam straddles two meshes. Uncovered legs share the
// skin buffer with both hands.
export function createFloorContacts(
  skin: THREE.SkinnedMesh,
  trousers: (THREE.SkinnedMesh | undefined)[],
  kneeY: number,
  ankleY: number,
  syncBends?: () => void,
) {
  const finger = /^[lr](Hand|Thumb|Index|Middle|Ring|Pinky)/;
  const names = skin.skeleton.bones.map((b) => b.name);
  const joint = (i: number) => names[skin.geometry.getAttribute('skinIndex').getX(i)] ?? '';
  const point = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  let drawn = skin.geometry.index;
  const digits: Partial<Record<'l' | 'r', number[]>> = {};
  const sample = createContactReader();
  const lap = createLapSurface();
  const hand = (side: 'l' | 'r') => stageSupport([skin], (i) => joint(i)[0] === side && finger.test(joint(i))).lowestY;
  const knees = [skin, ...trousers].flatMap((mesh) => {
    if (!mesh) return [];
    const pos = mesh.geometry.getAttribute('position');
    const band = stageSupport(
      [mesh],
      (i) => Math.abs(pos.getY(i) - kneeY) < (kneeY - ankleY) * 0.36 && (mesh !== skin || /^[lr](Thigh|Shin)/.test(joint(i))),
    );
    return [{ mesh, band }];
  });
  function handIds(side: 'l' | 'r', inverse: THREE.Matrix4) {
    if (skin.geometry.index !== drawn) {
      drawn = skin.geometry.index;
      delete digits.l;
      delete digits.r;
    }
    const ids = (digits[side] ??= [...new Set(skin.geometry.index!.array)].filter((i) => joint(i)[0] === side && finger.test(joint(i))));
    matrix.multiplyMatrices(inverse, skin.matrixWorld);
    return ids;
  }
  return {
    prepareLap: lap.prepare,
    seatHeight: (root: THREE.Object3D, inverse: THREE.Matrix4) => lap.prepare(root, inverse, true),
    lapGap(side: 'l' | 'r', inverse: THREE.Matrix4) {
      const ids = handIds(side, inverse);
      const read = sample(skin);
      let gap = Infinity;
      for (const i of ids) gap = Math.min(gap, lap.gap(read(i, point).applyMatrix4(matrix)));
      return gap;
    },
    l: hand('l'),
    r: hand('r'),
    // Smallest forward elbow flexion which clears the drawn palm
    // and digits. Work in the character's sagittal plane.
    deskAngle(side: 'l' | 'r', inverse: THREE.Matrix4, elbow: THREE.Vector3, top: number) {
      const ids = handIds(side, inverse);
      const read = sample(skin);
      let angle = 0;
      for (const i of ids) {
        read(i, point).applyMatrix4(matrix);
        if (point.y >= top) continue;
        const y = point.y - elbow.y,
          z = point.z - elbow.z;
        const radius = Math.hypot(y, z);
        if (radius < 0.08) continue;
        const need = Math.asin(THREE.MathUtils.clamp((top - elbow.y) / radius, -1, 1)) - Math.atan2(y, z);
        angle = Math.max(angle, need);
      }
      return Math.min(angle, 1.2);
    },
    toLeg(side: 'l' | 'r', inverse: THREE.Matrix4, delta: THREE.Vector3) {
      const ids = handIds(side, inverse);
      let low = Infinity;
      const read = sample(skin);
      for (const i of ids) low = Math.min(low, forelegGap(read(i, point).applyMatrix4(matrix), delta));
      return low;
    },
    knees(toFloor: THREE.Matrix4) {
      syncBends?.();
      let low = Infinity;
      for (const { mesh, band } of knees) if (mesh.visible) low = Math.min(low, band.lowestY(toFloor));
      return low;
    },
  };
}

// Work in actor space. Body ratios and the contact patches can both change
// across outfits. Keep this correction out of the next frame's pose filter.
export function fitKneeSupport(
  contacts: ReturnType<typeof createFloorContacts>,
  bones: THREE.Bone[],
  toe: THREE.Bone,
  toFloor: THREE.Matrix4,
  floorWeight: number,
  feet: (toFloor: THREE.Matrix4) => number | undefined,
  pads?: (toFloor: THREE.Matrix4) => number,
) {
  const soles = () => Math.min(feet(toFloor) ?? Infinity, pads?.(toFloor) ?? Infinity);
  const load = THREE.MathUtils.smoothstep(floorWeight, 0.52, 0.93);
  let kneeY = contacts.knees(toFloor);
  let footY = soles();
  if (load && Number.isFinite(kneeY) && Number.isFinite(footY)) {
    // Match the height of the foot to the planted knee. The contact
    // travels along the toe as the foot rotates. Recheck the residual.
    const length = bones[15]!.position.length() + 0.83 * toe.position.length();
    for (let pass = 0; pass < 3 && Math.abs(kneeY - footY) > 0.0003; pass++) {
      const pitch = THREE.MathUtils.clamp((kneeY - footY) / length, -0.23, 0.36) * load;
      for (const i of [14, 17]) {
        bones[i]!.rotateX(pitch);
        bones[i]!.updateMatrixWorld(true);
      }
      kneeY = contacts.knees(toFloor);
      footY = soles();
    }
  }
  const low = Math.min(footY, kneeY);
  if (Number.isFinite(low)) {
    bones[0]!.position.y -= low;
  }
  return load;
}

export function fitKneelingPose(
  contacts: ReturnType<typeof createFloorContacts>,
  bones: THREE.Bone[],
  toe: THREE.Bone,
  toFloor: THREE.Matrix4,
  floorWeight: number,
  feet: (toFloor: THREE.Matrix4) => number | undefined,
  pads?: (toFloor: THREE.Matrix4) => number,
) {
  const load = fitKneeSupport(contacts, bones, toe, toFloor, floorWeight, feet, pads);
  if (load) {
    bones[0]!.updateMatrixWorld(true);
    // Pivot the trunk to leave enough arm reach for a small bend.
    const spine = bones[1]!;
    const pivot = spine.getWorldPosition(new THREE.Vector3()).applyMatrix4(toFloor);
    let tilt = 0;
    for (const i of [6, 10]) {
      const origin = bones[i]!.getWorldPosition(new THREE.Vector3()).applyMatrix4(toFloor);
      const reach = bones[i + 1]!.position.length() + bones[i + 2]!.position.length();
      const drop = origin.y - (reach * 0.92 + 0.018);
      tilt = Math.max(tilt, Math.atan2(drop, origin.z - pivot.z));
    }
    spine.rotateX(load * Math.min(0.52, tilt));
  }
}
