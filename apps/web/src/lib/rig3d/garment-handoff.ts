import { createGarmentStage } from './garment-stage';
import { garmentColor } from '../garment-room';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { bagMesh } from './shoulder-bag';
import { knitMesh } from './headwear';
import { handlingProfile, sampleHandoff, handoffTiming, outerwearPath, type PieceLook, type RigPalette } from '@lifesim/bundled';
import { solveCharacterPairInteraction } from './scene-interaction';
import { buildProceduralAnimeRig } from './procedural-anime-rig';
import type { Rig3DInstance } from './rig3d-types';

export type HandoffPiece = { item: string; look?: PieceLook };
/** Dedicated, clothed actors. The preview has no reference to game actions. */
export function positionHandoff(a: Rig3DInstance, b: Rig3DInstance) {
  solveCharacterPairInteraction(a, b, { kind: 'pass-item', distanceM: 0.91, axisYawRad: Math.PI / 2 });
  a.root.rotation.y -= 0.25;
  b.root.rotation.y += 0.25;
  b.setHandIkTarget?.('right', null);
  const aj = a.getJointWorldPositions(),
    bj = b.getJointWorldPositions();
  const shoulderA = aj.rShoulder!,
    shoulderB = bj.lShoulder!;
  // Share the vertical reach. Keep the grip close to the shorter shoulder.
  const y = (shoulderA.y + shoulderB.y) / 2 - 0.145;
  const targetA = new T.Vector3(-0.127, y, 0.205);
  const targetB = new T.Vector3(0.127, y, 0.205);
  const restA = new T.Vector3(-0.32, shoulderA.y - 0.37, 0.29);
  const restB = new T.Vector3(0.32, shoulderB.y - 0.37, 0.29);
  const freeA = new T.Vector3(-0.445, shoulderA.y - 0.5, 0.245);
  const freeB = new T.Vector3(0.445, shoulderB.y - 0.5, 0.245);
  return (seconds: number, dt: number) => {
    const motion = sampleHandoff(seconds);
    const left = restA.clone().lerp(targetA, motion.offer).lerp(freeA, motion.withdraw);
    const right = freeB.clone().lerp(targetB, motion.receive).lerp(restB, motion.withdraw);
    left.y += 0.045 * Math.sin(Math.PI * motion.offer);
    right.y += 0.045 * Math.sin(Math.PI * motion.receive);
    a.setHandIkTarget?.('right', left, motion.withdraw > 0.2 ? 'relaxed' : 'pinch');
    b.setHandIkTarget?.('left', right, motion.receive < 0.85 ? 'open' : 'pinch');
    a.setLookAtTarget?.(left.clone().lerp(bj.head!, motion.withdraw));
    b.setLookAtTarget?.(left.clone().lerp(right, motion.share));
    a.update(dt, seconds);
    b.update(dt, seconds);
    const giver = a.getInteractionSockets!().rHandGrip.position;
    const receiver = b.getInteractionSockets!().lHandGrip.position;
    const center = giver
      .clone()
      .add(new T.Vector3(0.127, -0.04, 0))
      .lerp(receiver.clone().add(new T.Vector3(-0.127, -0.04, 0)), motion.share);
    const gap = giver.distanceTo(receiver);
    return { center, giver, receiver, gap, motion };
  };
}

// A small folded prop with a collar, overlapping flaps and tucked sleeves.
// Each preview owns all geometry and materials, including its shadow.
export function createHandoffScene(
  canvas: HTMLCanvasElement,
  palettes: [RigPalette, RigPalette],
  piece: HandoffPiece,
  render: Parameters<typeof buildProceduralAnimeRig>[1],
) {
  const { scene, camera, head, own, rigs, paint, dispose } = createGarmentStage(canvas, palettes, render);
  try {
    const pose = positionHandoff(rigs[0]!, rigs[1]!);
    camera.position.set(0, head * 0.7, 4);
    camera.lookAt(0, head * 0.62, 0);
    const folded = new T.Group();
    scene.add(folded);
    const profile = handlingProfile(piece.item);
    if (profile?.family === 'shoulder-bag') {
      const { mesh, shape } = bagMesh(profile);
      own(mesh.geometry);
      own(mesh.material);
      shape(0.075, 0);
      mesh.position.y = -profile.height - 0.075;
      folded.add(mesh);
    } else if (profile) {
      const hat = knitMesh(profile);
      own(hat.geometry);
      own(hat.material);
      hat.scale.set(0.112, 0.088 * profile.crown, 0.096);
      hat.position.y = -0.046;
      folded.add(hat);
    } else {
      const path = outerwearPath(piece.look?.topStyle);
      const tone = new T.Color(garmentColor(piece));
      const cloth = own(new T.MeshStandardMaterial({ color: tone, roughness: 0.91 }));
      const trim = own(new T.MeshStandardMaterial({ color: tone.clone().multiplyScalar(0.55), roughness: 0.86 }));
      const edge = own(new T.MeshStandardMaterial({ color: tone.clone().multiplyScalar(1.36), roughness: 0.88 }));
      const length = 0.27 * (path?.fold ?? 1);
      function panel(w: number, h: number, z: number, x: number, y: number, depth: number, mat: T.Material, angle = 0) {
        const geo = own(new RoundedBoxGeometry(w, h, z, 3, Math.min(0.024, z * 0.45)));
        const mesh = new T.Mesh(geo, mat);
        mesh.position.set(x, y, depth);
        mesh.rotation.z = angle;
        folded.add(mesh);
      }
      panel(0.295, length, 0.085, 0, -length * 0.46, 0, trim);
      for (const sign of [-1, 1]) {
        panel(0.147, length * 0.95, 0.04, sign * 0.074, -length * 0.46, 0.045, cloth);
        panel(0.071, length * 0.73, 0.045, sign * 0.112, -length * 0.48, 0.079, edge, -sign * 0.23);
        panel(0.124, 0.05, 0.035, sign * 0.047, -0.016, 0.075, edge, sign * 0.42);
      }
      panel(0.266, 0.019, 0.02, 0, -length * 0.9, 0.066, trim);
    }
    const stage = own(new T.CylinderGeometry(0.95, 0.95, 0.034, 64));
    const base = new T.Mesh(stage, own(new T.MeshStandardMaterial({ color: '#35475b' })));
    base.position.y = -0.02;
    scene.add(base);
    return {
      redraw: () => paint(),
      step(time: number, dt: number) {
        const { center, motion, gap } = pose(time, dt);
        folded.position.copy(center);
        folded.rotation.z = 0.13 * (Math.sin(Math.PI * motion.offer) - Math.sin(Math.PI * motion.withdraw));
        folded.rotation.x = -0.12;

        return { gap, phase: motion.phase };
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

/** Gate the ownership change on both legs finishing. This clock only advances
 * with rendered frames and cannot resume after cancellation or completion. */
export function handoffClock() {
  let time = 0;
  let phase: 'offer' | 'waiting' | 'receive' | 'done' | 'cancelled' = 'offer';
  return {
    get time() {
      return time;
    },
    get phase() {
      return phase;
    },
    confirm() {
      if (phase === 'waiting') phase = 'receive';
    },
    cancel() {
      if (phase !== 'done') phase = 'cancelled';
    },
    advance(seconds: number) {
      if (!Number.isFinite(seconds) || seconds < 0) throw Error('Invalid interval');
      const step = Math.min(0.08, seconds);
      if (phase === 'offer') {
        time = Math.min(handoffTiming.meet, time + step);
        if (time >= handoffTiming.meet) phase = 'waiting';
      } else if (phase === 'receive') {
        time = Math.min(handoffTiming.end, time + step);
        if (time >= handoffTiming.end) phase = 'done';
      }
      return time;
    },
  };
}
