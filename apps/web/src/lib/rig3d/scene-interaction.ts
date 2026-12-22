import { computeTopologyMetrics } from './body-plan';
import * as THREE from 'three';
import { actorCapsules, type BodyCapsule } from './body-clearance';
import type { MakeupConfig, PoseId } from '@lifesim/bundled';
import { BUILTIN_POSES } from '@lifesim/bundled';
import type { Rig3DAnatomicalAnchors } from './mod-hooks';
import type {
  BodyAnimationId,
  FullAnimationInput,
  HandPoseId,
  InteractionSocketId,
  Rig3DInstance,
  Rig3DCameraPreset,
  SocketTransform,
} from './rig3d-types';

function makeSocket(pos: THREE.Vector3, quat: THREE.Quaternion, localForward = new THREE.Vector3(0, 0, 1)): SocketTransform {
  return {
    position: pos.clone(),
    quaternion: quat.clone(),
    forward: localForward.clone().applyQuaternion(quat).normalize(),
  };
}

export function computeInteractionSockets(
  bonesByName: Record<string, THREE.Bone>,
  anchors: Rig3DAnatomicalAnchors,
  root: THREE.Group,
  headRest?: THREE.Vector3,
): Record<InteractionSocketId, SocketTransform> {
  root.updateMatrixWorld(true);
  const wPos = (name: string, fb = new THREE.Vector3()): THREE.Vector3 =>
    bonesByName[name] ? bonesByName[name]!.getWorldPosition(new THREE.Vector3()) : fb.clone();
  const wQuat = (name: string): THREE.Quaternion =>
    bonesByName[name] ? bonesByName[name]!.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion();
  const localAnchorToWorld = (parentBoneName: string, restWorldOffset: THREE.Vector3, parentRestWorld: THREE.Vector3): THREE.Vector3 => {
    const b = bonesByName[parentBoneName];
    if (!b) return restWorldOffset.clone();
    return restWorldOffset.clone().sub(parentRestWorld).applyMatrix4(b.matrixWorld);
  };

  const rootQ = root.getWorldQuaternion(new THREE.Quaternion());
  const headQ = wQuat('head');
  const chestQ = wQuat('chest');
  const hipsQ = wQuat('hips');
  const lHandQ = wQuat('lHand');
  const rHandQ = wQuat('rHand');

  const hipsW = wPos('hips');
  const headW = wPos('head');
  const chestW = wPos('chest');
  const lHandW = wPos('lHand');
  const rHandW = wPos('rHand');
  const lIdxTip = wPos('lIndex2', lHandW);
  const rIdxTip = wPos('rIndex2', rHandW);
  const lFootW = wPos('lFoot');
  const rFootW = wPos('rFoot');

  const eyesPos = headW.clone().add(new THREE.Vector3(0, 0.068, 0.088).applyQuaternion(headQ));
  const mouthPos =
    headRest && bonesByName.head
      ? localAnchorToWorld('head', anchors.mouthCenter, headRest)
      : headW.clone().add(new THREE.Vector3(0, 0.014, 0.095).applyQuaternion(headQ));
  const foreheadPos = headW.clone().add(new THREE.Vector3(0, 0.115, 0.085).applyQuaternion(headQ));
  const cheekLPos = headW.clone().add(new THREE.Vector3(0.042, 0.032, 0.082).applyQuaternion(headQ));
  const cheekRPos = headW.clone().add(new THREE.Vector3(-0.042, 0.032, 0.082).applyQuaternion(headQ));
  const sternumPos = chestW.clone().add(new THREE.Vector3(0, 0.035, 0.105).applyQuaternion(chestQ));
  const backPos = chestW.clone().add(new THREE.Vector3(0, 0.04, -0.105).applyQuaternion(chestQ));
  const pelvisPos = hipsW.clone().add(new THREE.Vector3(0, -0.055, 0.092).applyQuaternion(hipsQ));
  const seatPos = hipsW.clone().add(new THREE.Vector3(0, -0.095, -0.01).applyQuaternion(hipsQ));
  const groundPos = new THREE.Vector3((lFootW.x + rFootW.x) * 0.5, Math.min(lFootW.y, rFootW.y) - 0.045, (lFootW.z + rFootW.z) * 0.5);
  void localAnchorToWorld;

  return {
    lHandGrip: makeSocket(lHandW, lHandQ),
    rHandGrip: makeSocket(rHandW, rHandQ),
    lFingerTipIndex: makeSocket(lIdxTip, lHandQ),
    rFingerTipIndex: makeSocket(rIdxTip, rHandQ),
    headCenter: makeSocket(headW, headQ),
    eyesCenter: makeSocket(eyesPos, headQ),
    mouthContact: makeSocket(mouthPos, headQ),
    forehead: makeSocket(foreheadPos, headQ),
    cheekL: makeSocket(cheekLPos, headQ),
    cheekR: makeSocket(cheekRPos, headQ),
    neck: makeSocket(wPos('neck'), wQuat('neck')),
    chestCenter: makeSocket(chestW, chestQ),
    sternum: makeSocket(sternumPos, chestQ),
    shoulderL: makeSocket(wPos('lUpperArm'), wQuat('lShoulder')),
    shoulderR: makeSocket(wPos('rUpperArm'), wQuat('rShoulder')),
    backCenter: makeSocket(backPos, chestQ, new THREE.Vector3(0, 0, -1)),
    hipsRoot: makeSocket(hipsW, hipsQ),
    seatContact: makeSocket(seatPos, hipsQ, new THREE.Vector3(0, -1, 0)),
    pelvisAnterior: makeSocket(pelvisPos, hipsQ),
    lFootSole: makeSocket(lFootW.clone().add(new THREE.Vector3(0, -0.04, 0.03)), wQuat('lFoot'), new THREE.Vector3(0, -1, 0)),
    rFootSole: makeSocket(rFootW.clone().add(new THREE.Vector3(0, -0.04, 0.03)), wQuat('rFoot'), new THREE.Vector3(0, -1, 0)),
    groundCenter: makeSocket(groundPos, rootQ),
  };
}

export type FurnitureId = 'floor' | 'chair' | 'couch' | 'desk-chair' | 'bed' | 'counter' | 'wall-lean';

export interface FurnitureAnchor {
  id: FurnitureId;
  label: string;
  bodyLoop: BodyAnimationId;
  seatHeightM: number;
  surfaceHeightM?: number;
  positionOffset: [number, number, number];
  facingYawRad: number;
  handRestTargetOffset?: [number, number, number];
}

export const FURNITURE_PRESETS: Record<FurnitureId, FurnitureAnchor> = {
  floor: {
    id: 'floor',
    label: 'Standing Floor',
    bodyLoop: 'idle',
    seatHeightM: 0,
    positionOffset: [0, 0, 0],
    facingYawRad: 0,
  },
  chair: {
    id: 'chair',
    label: 'Chair Seated',
    bodyLoop: 'seated',
    seatHeightM: 0.45,
    positionOffset: [0, -0.06, -0.04],
    facingYawRad: 0,
  },
  couch: {
    id: 'couch',
    label: 'Couch Lounge',
    bodyLoop: 'seated',
    seatHeightM: 0.42,
    positionOffset: [0, -0.09, -0.06],
    facingYawRad: 0.14,
  },
  'desk-chair': {
    id: 'desk-chair',
    label: 'Desk & Chair',
    bodyLoop: 'seated',
    seatHeightM: 0.46,
    surfaceHeightM: 0.74,
    positionOffset: [0, -0.05, 0],
    facingYawRad: 0,
    handRestTargetOffset: [-0.22, 0.76, 0.36],
  },
  bed: {
    id: 'bed',
    label: 'Bed / Lounger',
    bodyLoop: 'lying',
    seatHeightM: 0.52,
    positionOffset: [0, 0.36, 0],
    facingYawRad: 0,
  },
  counter: {
    id: 'counter',
    label: 'Bar / Counter',
    bodyLoop: 'leaning',
    seatHeightM: 0,
    surfaceHeightM: 0.96,
    positionOffset: [0, 0, 0],
    facingYawRad: 0,
    handRestTargetOffset: [-0.2, 0.98, 0.32],
  },
  'wall-lean': {
    id: 'wall-lean',
    label: 'Wall Lean',
    bodyLoop: 'leaning',
    seatHeightM: 0,
    positionOffset: [0, 0, -0.08],
    facingYawRad: -0.25,
  },
};

// Only carry a pose between stage presets. Pair placement and custom
// anchors own their transforms and must remain immediate.
const stageFrames = new WeakMap<Rig3DInstance, THREE.Matrix4>();

export function alignRigToFurniture(rig: Rig3DInstance, furnitureOrId: FurnitureId | FurnitureAnchor): FurnitureAnchor {
  const f = typeof furnitureOrId === 'string' ? (FURNITURE_PRESETS[furnitureOrId] ?? FURNITURE_PRESETS.floor) : furnitureOrId;
  const preset = f === FURNITURE_PRESETS[f.id];
  const stage = preset && rig.setFurnitureSupport;
  const fit = stage && f.id !== 'floor';
  // A replacement trunk already solves its support in actor space. The
  // built-in chair's pelvis offset would bury it below the floor.
  const plan = rig.getBodyPlan?.();
  const floorSeat = preset && f.bodyLoop === 'seated' && plan && computeTopologyMetrics(plan).hideBipedalLegs;
  const root = rig.root;
  const previous = stageFrames.get(rig);
  if (stage) root.updateMatrix();
  // A first selection can also follow a period of standing at the origin.
  const continuing = stage && (previous ? previous.equals(root.matrix) : root.position.lengthSq() === 0 && root.quaternion.w === 1);
  const old = continuing ? root.matrix.clone() : undefined;
  root.position.set(f.positionOffset[0], fit || floorSeat ? 0 : f.positionOffset[1], f.positionOffset[2]);
  root.rotation.y = f.facingYawRad;
  let changeOfFrame: THREE.Matrix4 | undefined;
  if (stage) {
    root.updateMatrix();
    if (old && !old.equals(root.matrix)) changeOfFrame = root.matrix.clone().invert().multiply(old);
    stageFrames.set(rig, root.matrix.clone());
  } else stageFrames.delete(rig);
  rig.setAnimationState?.({ bodyLoop: f.bodyLoop });
  let tgt: THREE.Vector3 | undefined;
  if (f.handRestTargetOffset) {
    tgt = new THREE.Vector3(...f.handRestTargetOffset).applyEuler(rig.root.rotation).add(rig.root.position);
    rig.setHandIkTarget?.('right', tgt, 'relaxed');
  } else {
    rig.setHandIkTarget?.('right', null);
    rig.setHandIkTarget?.('left', null);
  }
  rig.setFurnitureSupport?.(
    fit ? { bodyLoop: f.bodyLoop, seatHeightM: f.seatHeightM, surfaceHeightM: f.surfaceHeightM, handTarget: tgt } : undefined,
    !preset,
    changeOfFrame,
  );
  return f;
}

export type CharacterInteractionKind =
  'conversation' | 'handshake' | 'high-five' | 'hug' | 'pass-item' | 'seated-chat' | 'side-by-side' | 'dance' | 'custom';

export interface CharacterPairInteractionSpec {
  kind: CharacterInteractionKind;
  distanceM?: number;
  centerWorld?: [number, number, number];
  axisYawRad?: number;
  /** Keep opposing wrists on their own side of the shared hand target. */
  wristInsetM?: number;
  expressionA?: string;
  expressionB?: string;
}

export interface CharacterPairResult {
  distanceM: number;
  handContactWorld: THREE.Vector3 | null;
  lookTargetForA: THREE.Vector3;
  lookTargetForB: THREE.Vector3;
}

export function solveCharacterPairInteraction(actorA: Rig3DInstance, actorB: Rig3DInstance, spec: CharacterPairInteractionSpec): CharacterPairResult {
  const kind = spec.kind;
  const dist =
    spec.distanceM ??
    (kind === 'hug' ? 0.34 : kind === 'dance' ? 0.48 : kind === 'handshake' || kind === 'high-five' || kind === 'pass-item' ? 0.72 : 1.05);
  const cx = spec.centerWorld?.[0] ?? 0;
  const cy = spec.centerWorld?.[1] ?? 0;
  const cz = spec.centerWorld?.[2] ?? 0;
  const axis = spec.axisYawRad ?? 0;
  const dx = Math.sin(axis) * (dist * 0.5);
  const dz = Math.cos(axis) * (dist * 0.5);

  if (kind === 'side-by-side') {
    actorA.root.position.set(cx - dist * 0.5, cy, cz);
    actorB.root.position.set(cx + dist * 0.5, cy, cz);
    actorA.root.rotation.y = axis + 0.12;
    actorB.root.rotation.y = axis - 0.12;
  } else {
    actorA.root.position.set(cx - dx, cy, cz - dz);
    actorB.root.position.set(cx + dx, cy, cz + dz);
    actorA.root.rotation.y = axis;
    actorB.root.rotation.y = axis + Math.PI;
  }

  const loopA: BodyAnimationId = kind === 'seated-chat' ? 'seated' : kind === 'conversation' ? 'talking' : 'idle';
  const loopB: BodyAnimationId = kind === 'seated-chat' ? 'seated' : 'idle';
  actorA.setAnimationState?.({ bodyLoop: loopA });
  actorB.setAnimationState?.({ bodyLoop: loopB });
  if (spec.expressionA) actorA.setExpression?.(spec.expressionA);
  if (spec.expressionB) actorB.setExpression?.(spec.expressionB);

  const sA = actorA.getInteractionSockets?.();
  const sB = actorB.getInteractionSockets?.();
  const eyesA = sA?.eyesCenter.position ?? actorA.root.position.clone().add(new THREE.Vector3(0, 1.56, 0));
  const eyesB = sB?.eyesCenter.position ?? actorB.root.position.clone().add(new THREE.Vector3(0, 1.56, 0));

  actorA.setLookAtTarget?.(eyesB);
  actorB.setLookAtTarget?.(eyesA);

  let handContact: THREE.Vector3 | null = null;
  if (
    (kind === 'handshake' || kind === 'high-five' || kind === 'pass-item') &&
    sA?.rHandGrip?.available !== false &&
    sB?.rHandGrip?.available !== false
  ) {
    // A previous two-hand pose must not hold the other wrist in space.
    actorA.setHandIkTarget?.('left', null);
    actorB.setHandIkTarget?.('left', null);
    const midY = kind === 'high-five' ? Math.max(eyesA.y - cy - 0.12, 1.38) : 1.04;
    handContact = new THREE.Vector3(cx, cy + midY, cz);
    const handPose: HandPoseId = kind === 'high-five' ? 'open' : kind === 'pass-item' ? 'pinch' : 'cylinder-grip';
    const inset = THREE.MathUtils.clamp(spec.wristInsetM ?? 0, 0, dist / 2);
    const offset = new THREE.Vector3(Math.sin(axis) * inset, 0, Math.cos(axis) * inset);
    actorA.setHandIkTarget?.('right', handContact.clone().sub(offset), handPose);
    actorB.setHandIkTarget?.('right', handContact.clone().add(offset), handPose);
  } else if (kind === 'hug') {
    const torsoB = sB?.backCenter.position ?? new THREE.Vector3(cx + dx * 0.4, cy + 1.24, cz + dz * 0.4);
    const torsoA = sA?.backCenter.position ?? new THREE.Vector3(cx - dx * 0.4, cy + 1.24, cz - dz * 0.4);
    for (const [actor, sockets, target] of [
      [actorA, sA, torsoB],
      [actorB, sB, torsoA],
    ] as const) {
      for (const [side, key] of [
        ['left', 'lHandGrip'],
        ['right', 'rHandGrip'],
      ] as const) {
        if (sockets?.[key].available === false) actor.setHandIkTarget?.(side, null);
        else {
          actor.setHandIkTarget?.(side, target, 'open');
          handContact ??= torsoA.clone().lerp(torsoB, 0.5);
        }
      }
    }
  } else {
    actorA.setHandIkTarget?.('right', null);
    actorA.setHandIkTarget?.('left', null);
    actorB.setHandIkTarget?.('right', null);
    actorB.setHandIkTarget?.('left', null);
  }

  return {
    distanceM: dist,
    handContactWorld: handContact,
    lookTargetForA: eyesB,
    lookTargetForB: eyesA,
  };
}

export interface SceneKeyframe {
  id: string;
  label: string;
  durationSec: number;
  expression?: string;
  poseId?: PoseId;
  furnitureId?: FurnitureId;
  animation?: Partial<FullAnimationInput>;
  makeup?: MakeupConfig;
  speechLine?: string;
  cameraPreset?: Rig3DCameraPreset;
  cameraYawDeg?: number;
}

export interface SceneAnimationTrack {
  id: string;
  title: string;
  loop: boolean;
  keyframes: SceneKeyframe[];
}

export interface SceneTrackState {
  playing: boolean;
  activeIndex: number;
  elapsedInStep: number;
  currentStep: SceneKeyframe | null;
}

export function createSceneTimelinePlayer(initialTrack: SceneAnimationTrack) {
  let track = initialTrack;
  let playing = false;
  let activeIndex = 0;
  let elapsedInStep = 0;
  let appliedIndex = -1;
  let lastRig: WeakRef<Rig3DInstance> | undefined;

  const applyStepToRig = (step: SceneKeyframe, rig: Rig3DInstance) => {
    if (step.poseId && BUILTIN_POSES[step.poseId]) rig.applyPose(BUILTIN_POSES[step.poseId]!);
    if (step.furnitureId) alignRigToFurniture(rig, step.furnitureId);
    if (step.expression) rig.setExpression?.(step.expression);
    if (step.makeup) rig.setMakeup?.(step.makeup);
    if (step.animation) {
      const anim = { ...step.animation };
      if (step.speechLine) {
        anim.oral = { ...anim.oral, mode: 'speaking', action: 'speaking', speechText: step.speechLine };
      }
      rig.setAnimationState?.(anim);
    } else if (step.speechLine) {
      rig.setOralState?.({ mode: 'speaking', action: 'speaking', speechText: step.speechLine });
    }
  };

  const duration = (step: SceneKeyframe) => Math.max(0.2, step.durationSec);
  let starts: number[] = [];
  let total = 0;
  function reset(next: SceneAnimationTrack) {
    track = next;
    total = 0;
    starts = track.keyframes.map((step) => {
      const start = total;
      total += duration(step);
      return start;
    });
    stop();
  }
  function stop() {
    playing = false;
    activeIndex = elapsedInStep = 0;
    appliedIndex = -1;
  }
  reset(initialTrack);
  const time = () => (starts[activeIndex] ?? 0) + elapsedInStep;
  function getState(): SceneTrackState {
    return { playing, activeIndex, elapsedInStep, currentStep: track.keyframes[activeIndex] ?? null };
  }
  function seek(seconds: number, rig: Rig3DInstance) {
    if (!total || !Number.isFinite(seconds)) return getState();
    const t = Math.max(0, Math.min(seconds, total));
    const next = starts.findIndex((start) => start > t);
    activeIndex = (next < 0 ? starts.length : next) - 1;
    elapsedInStep = t - starts[activeIndex]!;
    if (lastRig?.deref() !== rig || appliedIndex !== activeIndex) {
      lastRig = new WeakRef(rig);
      appliedIndex = activeIndex;
      applyStepToRig(track.keyframes[activeIndex]!, rig);
    }
    return getState();
  }
  return {
    setTrack: reset,
    stop,
    time,
    getState,
    seek,
    get total() {
      return total;
    },
    play(startIndex = 0) {
      stop();
      activeIndex = Math.max(0, Math.min(Math.max(0, track.keyframes.length - 1), Math.trunc(startIndex) || 0));
      playing = total > 0;
    },
    resume() {
      if (time() >= total) stop();
      playing = total > 0;
    },
    pause() {
      playing = false;
    },
    step(dtSeconds: number, rig: Rig3DInstance) {
      if (!playing) return getState();
      let next = time() + (Number.isFinite(dtSeconds) ? Math.max(0, dtSeconds) : 0);
      if (next >= total) {
        if (track.loop) next %= total;
        else playing = false;
      }
      return seek(next, rig);
    },
  };
}

/** Opt-in proximity contacts for posed characters. Update once after posing
 * all actors. Replace the list on a rig swap. Only this group's source clears. */
export function createBodyCollisionGroup(source = 'actors') {
  const axis = new THREE.Vector3(0, 1, 0);
  const previous = new Set<Rig3DInstance>();
  function update(
    actors: readonly Rig3DInstance[],
    snapshots?: ReadonlyMap<Rig3DInstance, { joints: ReturnType<Rig3DInstance['getJointWorldPositions']>; capsules: BodyCapsule[] }>,
  ) {
    const members = [...new Set(actors)];
    for (const r of previous) if (!members.includes(r)) r.setSceneColliders?.(source, []);
    previous.clear();
    const data = members.map((actor, i) => {
      previous.add(actor);
      const snapshot = snapshots?.get(actor);
      const joints = snapshot?.joints ?? actor.getJointWorldPositions();
      const probes = Object.values(joints);
      const shapes: import('./soft-tissue').Rig3DSceneCollider[] = [];
      for (const { start, end, radiusMm, id } of snapshot?.capsules ?? actorCapsules(actor, joints)) {
        const v = end.clone().sub(start);
        const center = start.clone().lerp(end, 0.5);
        const halfLengthMm = v.length() * 500;
        if (!Number.isFinite(halfLengthMm + radiusMm) || halfLengthMm <= 0 || radiusMm <= 0) continue;
        // A distal coil or fan can be much farther from the torso than
        // the broad-phase radius. Include the loaded chain itself.
        if (actor.contactLayout) probes.push(start, center, end);
        const rotation = new THREE.Quaternion().setFromUnitVectors(axis, v.normalize());
        shapes.push({
          id: i + '-' + id,
          shape: { kind: 'capsule', radiusMm, halfLengthMm },
          matrixWorld: new THREE.Matrix4().compose(center, rotation, new THREE.Vector3(1, 1, 1)),
        });
      }
      // Include hand spheres, active soft-body spheres, and exported attachment/organ colliders for full inter-anatomy contact.
      for (const [handKey, handPos] of [
        ['lHand', joints.lWrist],
        ['rHand', joints.rWrist],
      ] as const) {
        if (!handPos || !Number.isFinite(handPos.lengthSq())) continue;
        shapes.push({
          id: `${i}-${handKey}`,
          shape: { kind: 'sphere', radiusMm: 36 },
          matrixWorld: new THREE.Matrix4().makeTranslation(handPos.x, handPos.y, handPos.z),
        });
      }
      const exported = actor.getExportedColliders?.() ?? [];
      for (const c of exported) {
        shapes.push({ ...c, id: `${i}-exp:${c.id}` });
      }
      return { actor, probes, shapes };
    });
    for (const { actor, probes } of data) {
      const contacts = data.flatMap((other) =>
        other.actor === actor
          ? []
          : other.shapes.filter((s) => {
              if (!s?.matrixWorld) return false;
              const center = new THREE.Vector3().setFromMatrixPosition(s.matrixWorld);
              return probes.some((p) => p.distanceToSquared(center) < 0.55 * 0.55);
            }),
      );
      actor.setSceneColliders?.(source, contacts);
    }
  }
  return { update, dispose: () => update([]) };
}

/** Position a scaled micro actor cleanly relative to a macro actor's anatomical socket or skin site. */
export function alignMicroToMacroSite(
  microRig: Rig3DInstance,
  macroRig: Rig3DInstance,
  siteName: InteractionSocketId | string = 'pelvisAnterior',
  offset: { x?: number; y?: number; z?: number; yawRad?: number } = {},
): THREE.Vector3 | null {
  macroRig.root.updateMatrixWorld(true);
  const sockets = macroRig.getInteractionSockets?.();
  if (sockets && siteName in sockets && !Object.prototype.hasOwnProperty.call(sockets, siteName)) return null;
  const sock = sockets?.[siteName as InteractionSocketId];
  if (sock?.available === false) return null;
  let anchorPos: THREE.Vector3 | null = sock ? sock.position.clone() : null;
  if (!anchorPos) {
    const resolved = macroRig.resolveSkinSite?.(siteName);
    if (resolved) anchorPos = resolved.worldPoint.clone();
  }
  if (!anchorPos) return null;
  anchorPos.x += offset.x ?? 0;
  anchorPos.y += offset.y ?? 0;
  anchorPos.z += offset.z ?? 0;
  if (!Number.isFinite(anchorPos.lengthSq()) || !Number.isFinite(offset.yawRad ?? 0)) return null;
  microRig.root.position.copy(anchorPos);
  if (offset.yawRad !== undefined) microRig.root.rotation.y = offset.yawRad;
  microRig.root.updateMatrixWorld(true);
  return microRig.root.position.clone();
}
