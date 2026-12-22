import * as THREE from 'three';
import type { AnatomyTelemetry } from './anatomy-physiology';
import { clamp } from './rig-surface-math';

export interface RigDebugOverlayDeps {
  root: THREE.Group;
  bones: THREE.Bone[];
  parents: readonly number[];
  eyeCenterLY: number;
  headJointY: number;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
}

export interface RigDebugOverlay {
  group: THREE.Group;
  bonesGroup: THREE.Group;
  musclesGroup: THREE.Group;
  setVisible: (showBones?: boolean, showMuscles?: boolean) => boolean;
  update: (telemetry: AnatomyTelemetry) => void;
}

const _tmpW = new THREE.Vector3();
const _tmpQ = new THREE.Quaternion();
const _tmpOff = new THREE.Vector3();
const _coolCol = new THREE.Color('#38bdf8');
const _warmCol = new THREE.Color('#f59e0b');
const _hotCol = new THREE.Color('#ef4444');

/** Toggleable Anatomy Debug Overlay (41 bones + 13 muscle group indicators). */
export function createRigDebugOverlay(deps: RigDebugOverlayDeps): RigDebugOverlay {
  const { root, bones, parents, eyeCenterLY, headJointY, trackGeo, trackMat } = deps;

  const group = new THREE.Group();
  group.name = 'anatomy_debug_overlay';
  group.userData.isDebugOverlay = true;
  group.visible = false;
  root.add(group);

  const bonesGroup = new THREE.Group();
  bonesGroup.name = 'bones_overlay';
  bonesGroup.visible = false;
  group.add(bonesGroup);

  const jointDotGeo = trackGeo(new THREE.SphereGeometry(0.0075, 10, 8));
  const jointDotMat = trackMat(new THREE.MeshBasicMaterial({ color: '#38bdf8', depthTest: false, transparent: true, opacity: 0.9 }));
  const jointDots: THREE.Mesh[] = [];
  for (let i = 0; i < bones.length; i++) {
    const dot = new THREE.Mesh(jointDotGeo, jointDotMat);
    dot.renderOrder = 999;
    bonesGroup.add(dot);
    jointDots.push(dot);
  }

  const boneLinkPairs: [number, number][] = [];
  for (let i = 0; i < parents.length; i++) {
    if (parents[i]! >= 0) boneLinkPairs.push([parents[i]!, i]);
  }
  const boneLinePos = new Float32Array(boneLinkPairs.length * 6);
  const boneLineGeo = trackGeo(new THREE.BufferGeometry());
  boneLineGeo.setAttribute('position', new THREE.BufferAttribute(boneLinePos, 3));
  const boneLineMat = trackMat(new THREE.LineBasicMaterial({ color: '#7dd3fc', depthTest: false, transparent: true, opacity: 0.9 }));
  const boneLines = new THREE.LineSegments(boneLineGeo, boneLineMat);
  boneLines.renderOrder = 998;
  bonesGroup.add(boneLines);

  const musclesGroup = new THREE.Group();
  musclesGroup.name = 'muscles_overlay';
  musclesGroup.visible = false;
  group.add(musclesGroup);

  const muscleSphereGeo = trackGeo(new THREE.SphereGeometry(0.022, 12, 10));
  const eyeRelY = eyeCenterLY - headJointY;
  const muscleSpecs: {
    key: keyof AnatomyTelemetry['muscles'];
    boneIdx: number;
    offset: [number, number, number];
    scale: [number, number, number];
  }[] = [
    { key: 'orbicularisOris', boneIdx: 4, offset: [0, eyeRelY - 0.056, 0.11], scale: [1.1, 0.65, 0.65] },
    { key: 'buccinator', boneIdx: 4, offset: [0.036, eyeRelY - 0.048, 0.088], scale: [0.65, 0.75, 0.75] },
    { key: 'masseter', boneIdx: 4, offset: [-0.042, eyeRelY - 0.055, 0.06], scale: [0.65, 0.95, 0.75] },
    { key: 'sternocleidomastoid', boneIdx: 3, offset: [0.024, 0.04, 0.022], scale: [0.5, 1.8, 0.55] },
    { key: 'diaphragm', boneIdx: 2, offset: [0, -0.02, 0.095], scale: [3.2, 1.35, 1.2] },
    { key: 'deltoidL', boneIdx: 6, offset: [0.02, 0.01, 0], scale: [1.4, 1.5, 1.4] },
    { key: 'deltoidR', boneIdx: 10, offset: [-0.02, 0.01, 0], scale: [1.4, 1.5, 1.4] },
    { key: 'bicepsL', boneIdx: 6, offset: [0.075, -0.075, 0.015], scale: [1.1, 1.9, 1.1] },
    { key: 'bicepsR', boneIdx: 10, offset: [-0.075, -0.075, 0.015], scale: [1.1, 1.9, 1.1] },
    { key: 'forearmFlexorsL', boneIdx: 7, offset: [0.065, -0.06, 0.05], scale: [0.95, 1.8, 0.95] },
    { key: 'forearmFlexorsR', boneIdx: 11, offset: [-0.065, -0.06, 0.05], scale: [0.95, 1.8, 0.95] },
    { key: 'quadricepsL', boneIdx: 13, offset: [0, -0.18, 0.03], scale: [1.6, 3.6, 1.5] },
    { key: 'quadricepsR', boneIdx: 16, offset: [0, -0.18, 0.03], scale: [1.6, 3.6, 1.5] },
  ];
  const muscleIndicators = muscleSpecs.map((ms) => {
    const mat = trackMat(new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.45, depthTest: false }));
    const mesh = new THREE.Mesh(muscleSphereGeo, mat);
    mesh.scale.set(...ms.scale);
    mesh.renderOrder = 997;
    musclesGroup.add(mesh);
    return { ...ms, mesh, mat };
  });

  return {
    group,
    bonesGroup,
    musclesGroup,
    setVisible(showBones, showMuscles) {
      if (showBones !== undefined) bonesGroup.visible = showBones;
      if (showMuscles !== undefined) musclesGroup.visible = showMuscles;
      group.visible = bonesGroup.visible || musclesGroup.visible;
      return group.visible;
    },
    update(telemetry) {
      if (bonesGroup.visible) {
        for (let i = 0; i < bones.length; i++) {
          bones[i]!.getWorldPosition(jointDots[i]!.position);
        }
        for (let k = 0; k < boneLinkPairs.length; k++) {
          const [pa, ch] = boneLinkPairs[k]!;
          const pA = jointDots[pa]!.position;
          const pB = jointDots[ch]!.position;
          boneLinePos[k * 6] = pA.x;
          boneLinePos[k * 6 + 1] = pA.y;
          boneLinePos[k * 6 + 2] = pA.z;
          boneLinePos[k * 6 + 3] = pB.x;
          boneLinePos[k * 6 + 4] = pB.y;
          boneLinePos[k * 6 + 5] = pB.z;
        }
        (boneLineGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      }
      if (musclesGroup.visible) {
        for (const mi of muscleIndicators) {
          bones[mi.boneIdx]!.getWorldPosition(_tmpW);
          bones[mi.boneIdx]!.getWorldQuaternion(_tmpQ);
          mi.mesh.position.copy(_tmpW).add(_tmpOff.set(mi.offset[0], mi.offset[1], mi.offset[2]).applyQuaternion(_tmpQ));
          mi.mesh.quaternion.copy(_tmpQ);
          const load = clamp(telemetry.muscles[mi.key], 0, 1);
          if (load < 0.5) mi.mat.color.copy(_coolCol).lerp(_warmCol, load * 2);
          else mi.mat.color.copy(_warmCol).lerp(_hotCol, (load - 0.5) * 2);
          mi.mat.opacity = 0.25 + load * 0.6;
        }
      }
    },
  };
}
