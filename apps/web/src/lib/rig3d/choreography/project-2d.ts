import type { Rig2DActorFrame, Rig2DBoneSegment, Rig2DJointName, Rig2DPoint } from '../../rig2d/rig2d-skeleton';
import type { BodyAnimationId } from '../rig3d-types';
import { stanceToBodyLoop } from './solver';
import type { ActorSlotId, ChoreographySolveResult, HandGripSpec, LodTierAssignment, PostureStanceId } from './types';

export interface Choreography2DProjectionOptions {
  stageWidth: number;
  stageHeight: number;
  /** Camera azimuth in radians (`0` = looking down -Z toward origin). */
  cameraYawRad?: number;
  /** Horizontal/vertical scale in pixels per world metre (default derived from `stageHeight`). */
  pixelsPerMetre?: number;
  /** Baseline floor Y in canvas pixels (default `stageHeight * 0.88`). */
  groundY?: number;
  /** Horizontal screen origin in canvas pixels (default `stageWidth * 0.5`). */
  originX?: number;
  /** Nominal standing actor height in pixels at `depthZ = 0`. */
  baseFigureHeightPx?: number;
  /** Mild perspective multiplier per metre of depth (default `0.08`). */
  depthPerspective?: number;
  /** Optional mapping from slot ID (`'A'`, `'B'`, ...) to gameplay actor IDs. */
  actorIdBySlot?: Readonly<Record<ActorSlotId, string>>;
}

export interface ProjectedHandTarget2D {
  x: number;
  y: number;
  pose: HandGripSpec['pose'];
}

export interface ProjectedContactPair2D {
  fromSlot: ActorSlotId;
  toSlot: ActorSlotId;
  midX: number;
  midY: number;
  adultOnly: boolean;
}

export interface ProjectedChoreographyActor2D {
  slotId: ActorSlotId;
  roleId: string;
  actorId: string;
  worldPos: [number, number, number];
  /** Camera-space depth in metres (smaller = farther away, larger = closer to camera). */
  depthZ: number;
  screenX: number;
  groundY: number;
  figureHeightPx: number;
  scaleFactor: number;
  /** Camera-relative facing yaw in degrees (`[-180, 180]`). */
  yawDeg: number;
  facing: -1 | 1;
  stance: PostureStanceId;
  bodyLoop: BodyAnimationId;
  spinePitchRad: number;
  gazeTarget2D: [number, number] | null;
  leftHandTarget2D: ProjectedHandTarget2D | null;
  rightHandTarget2D: ProjectedHandTarget2D | null;
  contactSolverActive: boolean;
  lod: LodTierAssignment;
}

export interface ProjectedChoreographyFrame2D {
  /** Back-to-front sorted (`depthZ` ascending, deterministic `slotId` tie-breaker). */
  actors: ProjectedChoreographyActor2D[];
  actorMap: Record<ActorSlotId, ProjectedChoreographyActor2D>;
  contacts: ProjectedContactPair2D[];
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function normalizeDeg(deg: number): number {
  let out = ((((deg + 180) % 360) + 360) % 360) - 180;
  if (out === -180 && deg > 0) out = 180;
  return out;
}

function projectWorldPoint(
  pos: readonly [number, number, number],
  opts: {
    cosYaw: number;
    sinYaw: number;
    originX: number;
    baseGroundY: number;
    ppm: number;
    depthPerspective: number;
  },
): { x: number; y: number; depthZ: number; depthScale: number } {
  const camX = pos[0] * opts.cosYaw - pos[2] * opts.sinYaw;
  const depthZ = pos[0] * opts.sinYaw + pos[2] * opts.cosYaw;
  const depthScale = clamp(1 + depthZ * opts.depthPerspective, 0.72, 1.28);
  const x = opts.originX + camX * opts.ppm * depthScale;
  const y = opts.baseGroundY + depthZ * opts.ppm * 0.14 - pos[1] * opts.ppm * depthScale;
  return { x, y, depthZ, depthScale };
}

/**
 * Project a solved 3D `ChoreographySolveResult` deterministically into `Rig2D`
 * screen-space coordinates, depth-sorted back-to-front for consistent parity
 * across Scene Studio, Cutscenes, World 2D Side, and World VN modes.
 */
export function projectChoreographyTo2D(solved: ChoreographySolveResult, options: Choreography2DProjectionOptions): ProjectedChoreographyFrame2D {
  const cameraYawRad = options.cameraYawRad ?? 0;
  const baseFigureHeightPx = options.baseFigureHeightPx ?? Math.max(120, options.stageHeight * 0.58);
  const ppm = options.pixelsPerMetre ?? baseFigureHeightPx / 1.72;
  const originX = options.originX ?? options.stageWidth * 0.5;
  const baseGroundY = options.groundY ?? options.stageHeight * 0.88;
  const depthPerspective = options.depthPerspective ?? 0.08;
  const projCtx = {
    cosYaw: Math.cos(cameraYawRad),
    sinYaw: Math.sin(cameraYawRad),
    originX,
    baseGroundY,
    ppm,
    depthPerspective,
  };

  const actors: ProjectedChoreographyActor2D[] = solved.actors.map((actor) => {
    const worldPos: [number, number, number] = [
      actor.position[0] + actor.rhythmOffsets.swayX,
      actor.position[1] + actor.rhythmOffsets.pelvisY,
      actor.position[2],
    ];
    const root2D = projectWorldPoint(worldPos, projCtx);
    const relYawRad = actor.yawRad - cameraYawRad;
    const yawDeg = normalizeDeg((relYawRad * 180) / Math.PI);
    const facing: -1 | 1 = Math.sin(relYawRad) >= 0 ? 1 : -1;

    let gazeTarget2D: [number, number] | null = null;
    if (actor.gazeTarget) {
      const g = projectWorldPoint(actor.gazeTarget, projCtx);
      gazeTarget2D = [g.x, g.y];
    }

    let leftHandTarget2D: ProjectedHandTarget2D | null = null;
    if (actor.leftHandTarget) {
      const h = projectWorldPoint(actor.leftHandTarget.position, projCtx);
      leftHandTarget2D = { x: h.x, y: h.y, pose: actor.leftHandTarget.pose };
    }

    let rightHandTarget2D: ProjectedHandTarget2D | null = null;
    if (actor.rightHandTarget) {
      const h = projectWorldPoint(actor.rightHandTarget.position, projCtx);
      rightHandTarget2D = { x: h.x, y: h.y, pose: actor.rightHandTarget.pose };
    }

    return {
      slotId: actor.slotId,
      roleId: actor.roleId,
      actorId: options.actorIdBySlot?.[actor.slotId] ?? actor.slotId,
      worldPos,
      depthZ: root2D.depthZ,
      screenX: root2D.x,
      groundY: root2D.y,
      figureHeightPx: baseFigureHeightPx * root2D.depthScale,
      scaleFactor: root2D.depthScale,
      yawDeg,
      facing,
      stance: actor.stance,
      bodyLoop: stanceToBodyLoop(actor.stance) as BodyAnimationId,
      spinePitchRad: actor.spinePitchRad,
      gazeTarget2D,
      leftHandTarget2D,
      rightHandTarget2D,
      contactSolverActive: actor.contactSolverActive,
      lod: actor.lod,
    };
  });

  // Sort strictly back-to-front by camera-space depthZ ascending.
  actors.sort((a, b) => {
    if (Math.abs(a.depthZ - b.depthZ) > 1e-4) return a.depthZ - b.depthZ;
    return a.slotId < b.slotId ? -1 : a.slotId > b.slotId ? 1 : 0;
  });

  const actorMap: Record<ActorSlotId, ProjectedChoreographyActor2D> = {};
  for (const a of actors) actorMap[a.slotId] = a;

  // Build midpoint records for consented contact-active actor pairs (for 2D contact sheen/layering).
  const contacts: ProjectedContactPair2D[] = [];
  for (let i = 0; i < actors.length; i++) {
    const a = actors[i]!;
    if (!a.contactSolverActive) continue;
    for (let j = i + 1; j < actors.length; j++) {
      const b = actors[j]!;
      if (!b.contactSolverActive) continue;
      const dist = Math.hypot(a.worldPos[0] - b.worldPos[0], a.worldPos[2] - b.worldPos[2]);
      if (dist > 1.25) continue;
      contacts.push({
        fromSlot: a.slotId,
        toSlot: b.slotId,
        midX: (a.screenX + b.screenX) * 0.5,
        midY: (a.groundY + b.groundY) * 0.5 - Math.min(a.figureHeightPx, b.figureHeightPx) * 0.45,
        adultOnly: false,
      });
    }
  }

  return { actors, actorMap, contacts };
}

/**
 * Analytical 2D 2-bone IK solver preserving exact upper/lower segment lengths
 * with safe reach clamping (`[0.05*(l1+l2), 0.98*(l1+l2)]`) and zero NaN risk.
 */
function solve2DTwoBone(
  shoulder: Rig2DPoint,
  elbow: Rig2DPoint,
  wrist: Rig2DPoint,
  targetX: number,
  targetY: number,
  bendSign: 1 | -1,
): { elbow: Rig2DPoint; wrist: Rig2DPoint } {
  const l1 = Math.max(1e-3, Math.hypot(elbow.x - shoulder.x, elbow.y - shoulder.y));
  const l2 = Math.max(1e-3, Math.hypot(wrist.x - elbow.x, wrist.y - elbow.y));
  const dx = targetX - shoulder.x;
  const dy = targetY - shoulder.y;
  const rawDist = Math.hypot(dx, dy);
  const maxReach = (l1 + l2) * 0.96;
  const minReach = Math.max(Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.05);
  const dist = clamp(rawDist, minReach, maxReach);
  const baseAngle = rawDist > 1e-5 ? Math.atan2(dy, dx) : Math.atan2(elbow.y - shoulder.y, elbow.x - shoulder.x);

  const cosAlpha = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  const alpha = Math.acos(cosAlpha);
  const elbowAngle = baseAngle + bendSign * alpha;

  const newElbow: Rig2DPoint = {
    x: shoulder.x + Math.cos(elbowAngle) * l1,
    y: shoulder.y + Math.sin(elbowAngle) * l1,
    z: elbow.z,
  };
  const newWrist: Rig2DPoint = {
    x: shoulder.x + Math.cos(baseAngle) * dist,
    y: shoulder.y + Math.sin(baseAngle) * dist,
    z: wrist.z,
  };
  return { elbow: newElbow, wrist: newWrist };
}

function updateBoneSegment(
  bones: Record<string, Rig2DBoneSegment>,
  key: string,
  from: Rig2DJointName,
  to: Rig2DJointName,
  joints: Record<Rig2DJointName, Rig2DPoint>,
): void {
  const prev = bones[key];
  if (!prev) return;
  const start = joints[from];
  const end = joints[to];
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  bones[key] = {
    ...prev,
    start,
    end,
    angleRad: Math.atan2(dy, dx),
    lengthPx: Math.hypot(dx, dy),
    depthZ: (start.z + end.z) * 0.5,
  };
}

/**
 * Shallow-clone a `Rig2DActorFrame` and apply projected 2D hand IK targets to
 * the left/right arms while preserving exact segment lengths.
 */
export function applyProjectedHandTargetsToRig2DFrame(frame: Rig2DActorFrame, projected: ProjectedChoreographyActor2D): Rig2DActorFrame {
  if (!projected.leftHandTarget2D && !projected.rightHandTarget2D) return frame;

  const joints: Record<Rig2DJointName, Rig2DPoint> = { ...frame.joints };
  const bones: Record<string, Rig2DBoneSegment> = { ...frame.bones };
  let anchors = frame.anchors;
  let changed = false;

  if (projected.leftHandTarget2D && Number.isFinite(projected.leftHandTarget2D.x) && Number.isFinite(projected.leftHandTarget2D.y)) {
    // In 2D canvas space (+Y down), gravity-downward elbow bend is +1 when reaching right and -1 when reaching left.
    const bendSign: 1 | -1 = projected.leftHandTarget2D.x >= joints.lShoulder.x ? 1 : -1;
    const solved = solve2DTwoBone(
      joints.lShoulder,
      joints.lElbow,
      joints.lWrist,
      projected.leftHandTarget2D.x,
      projected.leftHandTarget2D.y,
      bendSign,
    );
    joints.lElbow = solved.elbow;
    joints.lWrist = solved.wrist;
    updateBoneSegment(bones, 'lUpperArm', 'lShoulder', 'lElbow', joints);
    updateBoneSegment(bones, 'lForearm', 'lElbow', 'lWrist', joints);
    updateBoneSegment(bones, 'lElbow-lShoulder', 'lElbow', 'lShoulder', joints);
    updateBoneSegment(bones, 'lWrist-lElbow', 'lWrist', 'lElbow', joints);
    anchors = {
      ...anchors,
      lHand: { ...anchors.lHand, x: solved.wrist.x, y: solved.wrist.y, z: solved.wrist.z },
    };
    changed = true;
  }

  if (projected.rightHandTarget2D && Number.isFinite(projected.rightHandTarget2D.x) && Number.isFinite(projected.rightHandTarget2D.y)) {
    // Same anatomical gravity-downward bend convention for the right arm (fixes inverted upward elbow).
    const bendSign: 1 | -1 = projected.rightHandTarget2D.x >= joints.rShoulder.x ? 1 : -1;
    const solved = solve2DTwoBone(
      joints.rShoulder,
      joints.rElbow,
      joints.rWrist,
      projected.rightHandTarget2D.x,
      projected.rightHandTarget2D.y,
      bendSign,
    );
    joints.rElbow = solved.elbow;
    joints.rWrist = solved.wrist;
    updateBoneSegment(bones, 'rUpperArm', 'rShoulder', 'rElbow', joints);
    updateBoneSegment(bones, 'rForearm', 'rElbow', 'rWrist', joints);
    updateBoneSegment(bones, 'rElbow-rShoulder', 'rElbow', 'rShoulder', joints);
    updateBoneSegment(bones, 'rWrist-rElbow', 'rWrist', 'rElbow', joints);
    anchors = {
      ...anchors,
      rHand: { ...anchors.rHand, x: solved.wrist.x, y: solved.wrist.y, z: solved.wrist.z },
    };
    changed = true;
  }

  if (!changed) return frame;
  return { ...frame, joints, bones, anchors };
}
