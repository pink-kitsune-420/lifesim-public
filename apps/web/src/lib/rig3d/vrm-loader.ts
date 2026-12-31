import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { exportSceneToGlb } from '../export/scene-exporter';
import { VRM, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import type { SkeletonPose } from '@lifesim/bundled';
import type { JointWorldMap, Rig3DInstance } from './rig3d-types';

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/**
 * Load a user-supplied .vrm or .glb binary buffer locally (100% offline, works inside file:// single-HTML)
 * and adapt it to the unified Rig3DInstance contract.
 */
export async function loadVrmOrGlbFromBuffer(buffer: ArrayBuffer): Promise<Rig3DInstance> {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));

  const gltf = await loader.parseAsync(buffer, '');
  const vrm = gltf.userData.vrm as VRM | undefined;

  const root = new THREE.Group();
  root.name = 'lifesim_imported_vrm_rig';

  if (vrm) {
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    VRMUtils.rotateVRM0(vrm);
    root.add(vrm.scene);
  } else {
    root.add(gltf.scene);
  }

  // Normalize bottom at y=0 and scale comfortably to ~1.68m if extreme
  root.updateWorldMatrix(true, true);
  const initialBox = new THREE.Box3().setFromObject(root);
  const rawHeight = Math.max(0.05, initialBox.max.y - initialBox.min.y);
  const scale = rawHeight < 0.4 || rawHeight > 3.2 ? 1.68 / rawHeight : 1;
  root.scale.setScalar(scale);
  root.updateWorldMatrix(true, true);
  const scaledBox = new THREE.Box3().setFromObject(root);
  const offset = new THREE.Vector3(-(scaledBox.min.x + scaledBox.max.x) * 0.5, -scaledBox.min.y, -(scaledBox.min.z + scaledBox.max.z) * 0.5);
  offset.divideScalar(scale);
  if (vrm) vrm.scene.position.add(offset);
  else gltf.scene.position.add(offset);

  const getBone = (name: Parameters<NonNullable<VRM['humanoid']>['getNormalizedBoneNode']>[0]): THREE.Object3D | null => {
    return vrm?.humanoid?.getNormalizedBoneNode(name) ?? null;
  };

  const applyPose = (pose: SkeletonPose) => {
    if (!vrm?.humanoid) return;
    const avgHipY = (pose.rHip.y + pose.lHip.y) * 0.5;
    const isSquat = avgHipY > 0.58;
    const pitchFlex = clamp((avgHipY - 0.5) * 1.6, 0, 0.7);

    const setRot = (name: Parameters<NonNullable<VRM['humanoid']>['getNormalizedBoneNode']>[0], x: number, y: number, z: number) => {
      const b = getBone(name);
      if (b) b.rotation.set(x, y, z);
    };

    setRot('hips', 0, isSquat ? 0 : -0.05, isSquat ? 0 : 0.03);
    setRot('spine', isSquat ? pitchFlex * 0.25 : 0.02, 0, 0);
    setRot('chest', 0, 0, isSquat ? 0 : -0.03);

    const arm = (side: -1 | 1, sh: { x: number; y: number }, el: { x: number; y: number }, wr: { x: number; y: number }) => {
      const upperName = side < 0 ? 'rightUpperArm' : 'leftUpperArm';
      const lowerName = side < 0 ? 'rightLowerArm' : 'leftLowerArm';
      const dy = el.y - sh.y;
      const dx = (el.x - sh.x) * side;
      const outAng = clamp(Math.atan2(dx, Math.max(0.05, dy)), -0.3, 1.5);
      // Standard VRM T-pose arms stick straight out horizontally; lowering down = rotate around Z
      setRot(upperName, dy < 0 ? -0.6 : 0.06, side * 0.06, side * -(Math.PI * 0.42 - outAng * 0.6));
      const bDy = wr.y - el.y;
      const bDx = (wr.x - el.x) * side;
      const bend = clamp(Math.abs(Math.atan2(bDx, Math.max(0.05, bDy)) - outAng) + 0.18, 0.12, 1.45);
      setRot(lowerName, 0, side * -bend * 0.65, 0);
    };

    arm(-1, pose.rShoulder, pose.rElbow, pose.rWrist);
    arm(1, pose.lShoulder, pose.lElbow, pose.lWrist);

    if (isSquat) {
      setRot('rightUpperLeg', -pitchFlex * 1.2, 0, -0.06);
      setRot('leftUpperLeg', -pitchFlex * 1.2, 0, 0.06);
      setRot('rightLowerLeg', pitchFlex * 1.35, 0, 0);
      setRot('leftLowerLeg', pitchFlex * 1.35, 0, 0);
    } else {
      setRot('rightUpperLeg', -0.03, 0, -0.04);
      setRot('leftUpperLeg', 0.02, 0, 0.04);
      setRot('rightLowerLeg', 0.04, 0, 0);
      setRot('leftLowerLeg', 0.02, 0, 0);
    }
  };

  const update = (dtSeconds: number, elapsedSeconds: number) => {
    if (vrm) {
      const blinkCycle = elapsedSeconds % 4.1;
      const blinkVal = blinkCycle > 3.94 ? Math.sin(((blinkCycle - 3.94) / 0.16) * Math.PI) : 0;
      vrm.expressionManager?.setValue('blink', blinkVal);
      vrm.update(dtSeconds);
    }
  };

  const getJointWorldPositions = (): JointWorldMap => {
    root.updateWorldMatrix(true, true);
    const out: JointWorldMap = {};
    if (vrm?.humanoid) {
      const map: [keyof JointWorldMap, Parameters<NonNullable<VRM['humanoid']>['getNormalizedBoneNode']>[0]][] = [
        ['head', 'head'],
        ['neck', 'neck'],
        ['rShoulder', 'rightUpperArm'],
        ['rElbow', 'rightLowerArm'],
        ['rWrist', 'rightHand'],
        ['lShoulder', 'leftUpperArm'],
        ['lElbow', 'leftLowerArm'],
        ['lWrist', 'leftHand'],
        ['rHip', 'rightUpperLeg'],
        ['rKnee', 'rightLowerLeg'],
        ['rAnkle', 'rightFoot'],
        ['lHip', 'leftUpperLeg'],
        ['lKnee', 'leftLowerLeg'],
        ['lAnkle', 'leftFoot'],
        ['rEye', 'rightEye'],
        ['lEye', 'leftEye'],
      ];
      for (const [k, boneName] of map) {
        const node = vrm.humanoid.getRawBoneNode(boneName) ?? vrm.humanoid.getNormalizedBoneNode(boneName);
        if (node) {
          const v = new THREE.Vector3();
          node.getWorldPosition(v);
          out[k] = v;
        }
      }
      if (out.head) out.nose = out.head.clone().add(new THREE.Vector3(0, 0.02, 0.08));
    }
    return out;
  };

  const getBoundingMetrics = () => {
    root.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(root);
    return {
      minY: box.min.y,
      maxY: box.max.y,
      centerY: (box.min.y + box.max.y) * 0.5,
      height: Math.max(0.5, box.max.y - box.min.y),
    };
  };

  const dispose = () => {
    VRMUtils.deepDispose(root);
  };

  return {
    kind: 'vrm',
    root,
    applyPose,
    update,
    getJointWorldPositions,
    getBoundingMetrics,
    dispose,
  };
}

/** Export a 3D rig (excluding inverted-hull outline helper shells) as a portable binary .glb Blob. */
export async function exportRigToGlbBlob(root: THREE.Object3D): Promise<Blob> {
  const name = root.name || 'character';
  return (await exportSceneToGlb({ characters: [{ name, root }] }, { name, includeInternalAnatomy: false })).blob;
}
