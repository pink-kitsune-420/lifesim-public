import { Vector3, type Object3D } from 'three';
import type { ArtStylePreset, RigPalette, SkeletonPose } from '@lifesim/bundled';
import type { Rig3DInstance } from '../rig3d/rig3d-types';
import { canPairFigure } from '../rig3d/pair-preview';
import { drawnPitchRad, evaluateRig2DFrame } from './rig2d-skeleton';
import { paintRigActor, paintRig2DStudioBackdrop } from './rig2d-puppet';
import type { Illustration } from './illustration';
import { readRims } from './port-section';

export type CastMember = { rig: Rig3DInstance; palette: RigPalette };
export function visibleCast(group: Object3D, actors: WeakMap<Object3D, CastMember>) {
  group.updateMatrixWorld(true);
  return group.children.flatMap((child) => (child.visible ? (actors.get(child) ?? []) : []));
}

// The scene already advanced the actors, their links and their contacts.
// Project each actor in its own facing direction at the same metres-to-pixel
// ratio. A stage-space projection preserves reach and avoids recentering hips.
export function drawCast(
  ctx: CanvasRenderingContext2D,
  cast: CastMember[],
  opts: {
    width: number;
    height: number;
    worldHeight: number;
    target: Vector3;
    yaw: number;
    pitchDeg: number;
    pose: SkeletonPose;
    style: ArtStylePreset;
    elapsedSeconds: number;
    illustration: Illustration;
  },
) {
  const { width, height, target, yaw, pitchDeg, pose, style, illustration, elapsedSeconds } = opts;
  paintRig2DStudioBackdrop(ctx, width, height, style);
  if (!cast.length || !cast.every(({ palette: p }) => (p.dressState === 'clothed' ? Number.isFinite(p.age) && p.age! >= 18 : canPairFigure(p))))
    return;
  const ppm = height / Math.max(0.01, opts.worldHeight);
  // Project each root and its local joints in the same orthographic basis.
  const pitch = drawnPitchRad((pitchDeg * Math.PI) / 180);
  const normal = new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  const right = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const up = normal.clone().cross(right);
  const members = cast.map(({ rig, palette }) => {
    const pos = rig.root.getWorldPosition(new Vector3()).sub(target);
    return { rig, palette, pos, z: pos.dot(normal) };
  });
  for (const { rig, palette, pos } of members.sort((a, b) => a.z - b.z)) {
    const inverse = rig.root.matrixWorld.clone().invert();
    const joints = rig.getJointWorldPositions();
    const local = Object.fromEntries(Object.entries(joints).map(([key, v]) => [key, v.clone().applyMatrix4(inverse)]));
    const forward = new Vector3(0, 0, 1).transformDirection(rig.root.matrixWorld);
    const frame = evaluateRig2DFrame({
      palette,
      pose,
      actorId: palette.actorId,
      stageMetres: true,
      stageWidth: width,
      stageHeight: height,
      centerX: width * 0.5 + pos.dot(right) * ppm,
      groundY: height * 0.5 - pos.dot(up) * ppm,
      pitchDeg,
      figureHeightPx: ppm * 1.68 * rig.root.getWorldScale(new Vector3()).y,
      yawDeg: ((Math.atan2(forward.x, forward.z) - yaw) * 180) / Math.PI,
      elapsedSeconds,
      liveJoints3D: local,
      body: style.render.body?.shape,
    });
    paintRigActor(ctx, frame, { pose, palette, actorAge: palette.age, actorId: palette.actorId, illustration, readRim: readRims(rig) }, style);
  }
}
