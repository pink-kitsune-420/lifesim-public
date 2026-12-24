import * as THREE from 'three';
import { getSpeciesPostureAdapter, resolveValidStance, type PostureStanceId, type SpeciesPostureSpec } from '../species-posture-adapter';
import { solveSpineChainIK } from '../limb-ik';
import {
  collectRigTorsoObstacleCapsules,
  makeShortenedArmCapsule,
  sampleLiveRigSocketWorld,
  solveCollisionFreeArmTargetAndElbow,
  type ArmObstacleCapsule,
} from './arm-avoidance';
import type { ContactLayout } from '../body-clearance';
import type { FurnitureSupport } from '../furniture-support';
import type { FullAnimationInput, HandPoseId, InteractionSocketId, JointWorldMap, SocketTransform } from '../rig3d-types';
import {
  FURNITURE_ANCHORS,
  resolveFurnitureSocketWorld,
  type ActorSlotId,
  type AnchorConstraint,
  type AnchorSocketId,
  type ChoreographyActorInput,
  type ChoreographySolvedActor,
  type ChoreographySolveInput,
  type ChoreographySolveResult,
  type FurniturePlacement,
  type GazeSpec,
  type HandGripSpec,
  type LodBudgetPolicy,
  type LodTier,
  type LodTierAssignment,
  type RhythmDriver,
} from './types';

export const DEFAULT_LOD_BUDGET_POLICY: Readonly<LodBudgetPolicy> = Object.freeze({
  maxHigh: 3,
  maxMedium: 6,
  maxLow: 12,
  stepDownMs: 22,
  stepUpMs: 14,
  hysteresisFrames: 20,
});

/**
 * Dynamic frame-time EMA hysteresis controller preventing rapid LOD tier oscillation
 * on both SwiftShader software rendering and desktop GPUs.
 */
export class LodHysteresisController {
  private emaMs = 0;
  private stepDown = 0;
  private aboveCount = 0;
  private belowCount = 0;

  constructor(private readonly policy: LodBudgetPolicy = { ...DEFAULT_LOD_BUDGET_POLICY }) {}

  update(frameMs: number): number {
    if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs >= 1000) return this.stepDown;
    this.emaMs = this.emaMs === 0 ? frameMs : this.emaMs * 0.85 + frameMs * 0.15;
    if (this.emaMs > this.policy.stepDownMs) {
      this.aboveCount++;
      this.belowCount = 0;
      if (this.aboveCount >= this.policy.hysteresisFrames && this.stepDown < 2) {
        this.stepDown++;
        this.aboveCount = 0;
      }
    } else if (this.emaMs < this.policy.stepUpMs) {
      this.belowCount++;
      this.aboveCount = 0;
      if (this.belowCount >= this.policy.hysteresisFrames && this.stepDown > 0) {
        this.stepDown--;
        this.belowCount = 0;
      }
    } else {
      this.aboveCount = Math.max(0, this.aboveCount - 1);
      this.belowCount = Math.max(0, this.belowCount - 1);
    }
    return this.stepDown;
  }

  get currentStepDown(): number {
    return this.stepDown;
  }

  reset(): void {
    this.emaMs = 0;
    this.stepDown = 0;
    this.aboveCount = 0;
    this.belowCount = 0;
  }
}

function tierConfig(slotId: ActorSlotId, tier: LodTier): LodTierAssignment {
  switch (tier) {
    case 'high':
      return { slotId, tier, anatomyDetail: 'high', softTissueHz: 60, enableContactSolver: true, enableDqs: true, updateStride: 1 };
    case 'medium':
      return { slotId, tier, anatomyDetail: 'medium', softTissueHz: 30, enableContactSolver: false, enableDqs: true, updateStride: 1 };
    case 'low':
      return { slotId, tier, anatomyDetail: 'low', softTissueHz: 15, enableContactSolver: false, enableDqs: true, updateStride: 2 };
    case 'crowd-proxy':
    default:
      return { slotId, tier, anatomyDetail: 'low', softTissueHz: 0, enableContactSolver: false, enableDqs: false, updateStride: 4 };
  }
}

/**
 * Rank all `N` actors deterministically by `(isCameraFocus desc, activeLinkCount desc, distanceToCamera asc, index asc)`
 * and assign `high -> medium -> low -> crowd-proxy` tiers under the active budget policy.
 */
export function assignChoreographyLod(
  actors: readonly ChoreographyActorInput[],
  activeLinkCounts: ReadonlyMap<ActorSlotId, number>,
  policyOverride?: Partial<LodBudgetPolicy>,
  stepDown = 0,
): LodTierAssignment[] {
  const policy: LodBudgetPolicy = { ...DEFAULT_LOD_BUDGET_POLICY, ...(policyOverride ?? {}) };
  const sDown = Math.max(0, Math.min(2, Math.floor(stepDown)));
  const highCap = Math.max(1, policy.maxHigh - sDown);
  const medCap = Math.max(highCap, policy.maxMedium - sDown * 2);
  const lowCap = Math.max(medCap, policy.maxLow - sDown * 3);

  const ranked = actors.map((actor, index) => ({
    slotId: actor.slotId,
    focus: actor.isCameraFocus ? 1 : 0,
    links: activeLinkCounts.get(actor.slotId) ?? 0,
    dist: Number.isFinite(actor.distanceToCamera) ? actor.distanceToCamera! : Math.hypot(actor.position[0], actor.position[2]),
    index,
  }));

  ranked.sort((a, b) => {
    if (a.focus !== b.focus) return b.focus - a.focus;
    if (a.links !== b.links) return b.links - a.links;
    if (Math.abs(a.dist - b.dist) > 1e-4) return a.dist - b.dist;
    return a.index - b.index;
  });

  const bySlot = new Map<ActorSlotId, LodTierAssignment>();
  for (let i = 0; i < ranked.length; i++) {
    const r = ranked[i]!;
    const tier: LodTier = i < highCap ? 'high' : i < medCap ? 'medium' : i < lowCap ? 'low' : 'crowd-proxy';
    bySlot.set(r.slotId, tierConfig(r.slotId, tier));
  }
  return actors.map((a) => bySlot.get(a.slotId)!);
}

/** Approximate nominal socket world height & local offset for an actor in a given stance. */
function socketLocalOffset(socket: AnchorSocketId, adapter: SpeciesPostureSpec, stance: PostureStanceId, scale: number): [number, number, number] {
  const baseHipY = adapter.restHipHeightRatio * 1.72 * scale;
  const stanceFactor =
    stance === 'recline'
      ? 0.22
      : stance === 'all-fours'
        ? 0.56
        : stance === 'kneel'
          ? 0.64
          : stance === 'sit'
            ? 0.58
            : stance === 'crouch'
              ? 0.78
              : stance === 'carry'
                ? 1.05
                : stance === 'coil-elevate'
                  ? 0.85
                  : 1.0;
  const hipY = baseHipY * stanceFactor;
  const s = scale;
  switch (socket) {
    case 'pelvis_front':
      return [0, hipY, 0.14 * s];
    case 'pelvis_rear':
      return [0, hipY, -0.14 * s];
    case 'hips_l':
      return [0.16 * s, hipY, 0];
    case 'hips_r':
      return [-0.16 * s, hipY, 0];
    case 'waist_l':
      return [0.14 * s, hipY + 0.18 * s, 0];
    case 'waist_r':
      return [-0.14 * s, hipY + 0.18 * s, 0];
    case 'chest_front':
      return [0, hipY + 0.34 * s, 0.13 * s];
    case 'back_mid':
      return [0, hipY + 0.28 * s, -0.13 * s];
    case 'back_upper_l':
      return [0.14 * s, hipY + 0.39 * s, -0.14 * s];
    case 'back_upper_r':
      return [-0.14 * s, hipY + 0.39 * s, -0.14 * s];
    case 'back_lower_l':
      return [0.13 * s, hipY + 0.16 * s, -0.14 * s];
    case 'back_lower_r':
      return [-0.13 * s, hipY + 0.16 * s, -0.14 * s];
    case 'shoulder_l':
      return [0.2 * s, hipY + 0.44 * s, 0];
    case 'shoulder_r':
      return [-0.2 * s, hipY + 0.44 * s, 0];
    case 'neck_base':
      return [0, hipY + 0.5 * s, 0.02 * s];
    case 'mouth':
      return [0, hipY + 0.64 * s, 0.11 * s];
    case 'cheek_l':
      return [0.09 * s, hipY + 0.66 * s, 0.08 * s];
    case 'cheek_r':
      return [-0.09 * s, hipY + 0.66 * s, 0.08 * s];
    case 'head_top':
      return [0, hipY + 0.78 * s, 0];
    case 'hand_l':
      return [0.32 * s, hipY + 0.24 * s, 0.26 * s];
    case 'hand_r':
      return [-0.32 * s, hipY + 0.24 * s, 0.26 * s];
    case 'knee_l':
      return [0.11 * s, hipY * 0.52, 0.18 * s];
    case 'knee_r':
      return [-0.11 * s, hipY * 0.52, 0.18 * s];
    default:
      // Generic mod:* sockets default to pelvis/center height until overridden by an addon.
      if (socket.includes('rear') || socket.includes('back')) return [0, hipY - 0.02 * s, -0.14 * s];
      if (socket.includes('mouth') || socket.includes('oral')) return [0, hipY + 0.64 * s, 0.11 * s];
      return [0, hipY, 0.14 * s];
  }
}

function localToWorld(pos: readonly [number, number, number], yawRad: number, local: readonly [number, number, number]): [number, number, number] {
  const c = Math.cos(yawRad);
  const s = Math.sin(yawRad);
  return [pos[0] + local[0] * c + local[2] * s, pos[1] + local[1], pos[2] - local[0] * s + local[2] * c];
}

function sampleRhythmWave(waveform: RhythmDriver['waveform'], phase01: number): number {
  const p = ((phase01 % 1) + 1) % 1;
  switch (waveform) {
    case 'pulse':
      return Math.pow(0.5 - 0.5 * Math.cos(p * Math.PI * 2), 2) * 2 - 1;
    case 'breath':
      return Math.sin(p * Math.PI * 2) * 0.8 + Math.sin(p * Math.PI * 4) * 0.2;
    case 'sway':
      return Math.sin(p * Math.PI * 2);
    case 'organic':
      return Math.sin(p * Math.PI * 2) * 0.65 + Math.sin(p * Math.PI * 4 + 0.8) * 0.25 + Math.sin(p * Math.PI * 6 + 1.9) * 0.1;
    case 'sine':
    default:
      return Math.sin(p * Math.PI * 2);
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function normalizeAngleRad(a: number): number {
  let out = a % (Math.PI * 2);
  if (out > Math.PI) out -= Math.PI * 2;
  if (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function pushOutOfFurniture(
  pos: [number, number, number],
  radiusM: number,
  stance: PostureStanceId,
  furniture: FurniturePlacement | undefined,
): boolean {
  if (!furniture || furniture.kind === 'none') return false;
  if (stance === 'recline') return false; // Reclined actors intentionally lie across the surface.
  const spec = FURNITURE_ANCHORS[furniture.kind];
  const yaw = furniture.yawRad ?? 0;
  const c = Math.cos(-yaw);
  const s = Math.sin(-yaw);
  const fc = Math.cos(yaw);
  const fs = Math.sin(yaw);
  const dx = pos[0] - furniture.position[0];
  const dz = pos[2] - furniture.position[2];
  const lx = dx * c + dz * s;
  const lz = -dx * s + dz * c;
  const b = spec.bounds;

  if (stance === 'sit') {
    let nx = lx;
    let nz = lz;
    let moved = false;
    // Solid backrest clearance plane so seated spines/glutes never clip into backrest geometry.
    if (spec.backrestFrontZ !== undefined) {
      const minSeatZ = spec.backrestFrontZ + Math.max(0.2, radiusM * 0.9);
      if (nz < minSeatZ) {
        nz = minSeatZ;
        moved = true;
      }
    }
    // Cushion-front retention plane so lateral solves never drop seated actors off the front edge.
    const seatDepth = b.maxZ - (spec.backrestFrontZ ?? b.minZ);
    const maxSeatZ = b.maxZ - Math.min(0.16, seatDepth * 0.25);
    if (nz > maxSeatZ) {
      nz = maxSeatZ;
      moved = true;
    }
    // Solid side armrest clearance planes (couch, etc.).
    const insetX = spec.armrestInsetX ?? 0;
    const minSeatX = b.minX + insetX + Math.min(radiusM, 0.22);
    const maxSeatX = b.maxX - insetX - Math.min(radiusM, 0.22);
    if (minSeatX <= maxSeatX) {
      if (nx < minSeatX) {
        nx = minSeatX;
        moved = true;
      } else if (nx > maxSeatX) {
        nx = maxSeatX;
        moved = true;
      }
    }
    if (moved) {
      pos[0] = furniture.position[0] + nx * fc + nz * fs;
      pos[2] = furniture.position[2] - nx * fs + nz * fc;
    }
    return moved;
  }

  const pad = radiusM;
  if (pos[1] >= b.maxY + 0.05) return false;
  if (lx > b.minX - pad && lx < b.maxX + pad && lz > b.minZ - pad && lz < b.maxZ + pad) {
    const pushNegX = Math.abs(lx - (b.minX - pad));
    const pushPosX = Math.abs(b.maxX + pad - lx);
    const pushNegZ = Math.abs(lz - (b.minZ - pad));
    const pushPosZ = Math.abs(b.maxZ + pad - lz);
    const m = Math.min(pushNegX, pushPosX, pushNegZ, pushPosZ);
    let nx = lx;
    let nz = lz;
    if (m === pushPosZ) nz = b.maxZ + pad;
    else if (m === pushNegZ) nz = b.minZ - pad;
    else if (m === pushPosX) nx = b.maxX + pad;
    else nx = b.minX - pad;
    pos[0] = furniture.position[0] + nx * fc + nz * fs;
    pos[2] = furniture.position[2] - nx * fs + nz * fc;
    return true;
  }
  return false;
}

function chooseEscalatedStance(
  adapter: SpeciesPostureSpec,
  current: PostureStanceId,
  fromHeightY: number,
  targetY: number,
  fromScale: number,
  toScale: number,
): { stance: PostureStanceId; bolsterHeightM: number; carry: boolean; reason: string } {
  const diff = fromHeightY - targetY; // Positive => from-actor is too tall and should lower.
  const ratio = fromScale / Math.max(0.08, toScale);
  const ladder = adapter.escalationLadder;

  if (adapter.bodyPlan === 'serpentine-lamia') {
    return {
      stance: resolveValidStance(adapter, 'coil-elevate'),
      bolsterHeightM: clamp(targetY - fromHeightY, -0.35, 0.45),
      carry: false,
      reason: 'serpentine-coil-adjust',
    };
  }
  if (adapter.bodyPlan === 'merfolk-tail' || adapter.bodyPlan === 'cecaelia-tentacles') {
    const pick = Math.abs(diff) > 0.25 ? 'coil-elevate' : 'sit';
    return {
      stance: resolveValidStance(adapter, pick),
      bolsterHeightM: targetY > fromHeightY + 0.18 ? clamp(targetY - fromHeightY - 0.12, 0, 0.45) : 0,
      carry: false,
      reason: 'aquatic-perch-adjust',
    };
  }
  if (ratio <= 0.65 && targetY > fromHeightY + 0.15) {
    return {
      stance: resolveValidStance(adapter, 'carry'),
      bolsterHeightM: clamp(targetY - fromHeightY - 0.08, 0, 0.45),
      carry: true,
      reason: 'size-diff-carry-lift',
    };
  }
  if (diff > 0.085) {
    const curIdx = ladder.indexOf(current);
    const nextIdx = curIdx >= 0 ? Math.min(ladder.length - 1, curIdx + 1) : 0;
    const preferred =
      diff > 0.36 && ladder.includes('kneel') ? 'kneel' : diff > 0.2 && ladder.includes('crouch') ? 'crouch' : (ladder[nextIdx] ?? 'crouch');
    return {
      stance: resolveValidStance(adapter, preferred),
      bolsterHeightM: 0,
      carry: false,
      reason: `lower-to-${preferred}`,
    };
  }
  // Too short & cannot carry => bounded bolster as last resort.
  if (diff < -0.14) {
    return {
      stance: current,
      bolsterHeightM: clamp(-diff - 0.08, 0, 0.45),
      carry: false,
      reason: 'bolster-last-resort',
    };
  }
  return { stance: current, bolsterHeightM: 0, carry: false, reason: 'in-reach' };
}

/**
 * Deterministic hierarchical 4-tier multi-actor choreography solver:
 * - Tier 0: Consent & `ADULT_AGE = 18` filtering (drops incident links immediately).
 * - Tier 1: Scene roots, furniture anchors, priority-ordered link alignment & pairwise capsule separation.
 * - Tier 2: Pelvis/spine inclination & automatic species-aware posture escalation.
 * - Tier 3: Gaze look-at & dual-hand grip IK targets.
 * - Tier 4: Rhythm coupling & contact-solver activation gated by LOD tier + consent.
 */
export function solveChoreographyTick(input: ChoreographySolveInput): ChoreographySolveResult {
  const { actors } = input;
  const iterations = Math.max(1, Math.min(8, input.iterations ?? 4));
  const timeSeconds = input.timeSeconds ?? 0;

  interface WorkActor {
    input: ChoreographyActorInput;
    roleId: string;
    adapter: SpeciesPostureSpec;
    pos: [number, number, number];
    yawRad: number;
    scale: number;
    radiusM: number;
    stance: PostureStanceId;
    escalated: boolean;
    escalationReason?: string;
    bolsterHeightM: number;
    seatHeightM?: number;
    carriedBySlot?: ActorSlotId;
    spinePitchRad: number;
    spineYawRad: number;
    gazeTarget: [number, number, number] | null;
    leftHandTarget: {
      position: [number, number, number];
      pose: HandGripSpec['pose'];
      wrapPole?: boolean;
      targetRole?: string;
      targetSocket?: AnchorSocketId;
    } | null;
    rightHandTarget: {
      position: [number, number, number];
      pose: HandGripSpec['pose'];
      wrapPole?: boolean;
      targetRole?: string;
      targetSocket?: AnchorSocketId;
    } | null;
    rhythmOffsets: ChoreographySolvedActor['rhythmOffsets'];
  }

  const workList: WorkActor[] = actors.map((a) => {
    const adapter = getSpeciesPostureAdapter(a.bodyPlan);
    const scale = Math.max(0.08, Math.min(6, a.scale ?? 1));
    const requestedStance = a.stance ?? adapter.validRestStances[0] ?? 'stand';
    return {
      input: a,
      roleId: a.roleId ?? a.slotId,
      adapter,
      pos: [a.position[0], a.position[1], a.position[2]],
      yawRad: a.yawRad,
      scale,
      radiusM: a.capsuleRadiusM ?? 0.24 * scale,
      stance: resolveValidStance(adapter, requestedStance),
      escalated: false,
      bolsterHeightM: 0,
      spinePitchRad: 0,
      spineYawRad: 0,
      gazeTarget: null,
      leftHandTarget: null,
      rightHandTarget: null,
      rhythmOffsets: { pelvisZ: 0, pelvisY: 0, spinePitch: 0, headNod: 0, swayX: 0 },
    };
  });

  const byRoleOrSlot = new Map<string, WorkActor>();
  for (const w of workList) {
    byRoleOrSlot.set(w.input.slotId, w);
    byRoleOrSlot.set(w.roleId, w);
  }

  // Tier 0: Consent & ADULT_AGE = 18 gate
  const activeConstraints: AnchorConstraint[] = [];
  let droppedConstraintCount = 0;
  const activeLinkCounts = new Map<ActorSlotId, number>();
  const linkedPairKeys = new Set<string>();
  const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

  const actorCanAccept = (w: WorkActor | undefined, adultOnly?: boolean) => {
    if (!w || !w.input.allowContact) return false;
    if (adultOnly && (!Number.isFinite(w.input.age) || w.input.age! < 18)) return false;
    return true;
  };

  for (const c of input.constraints ?? []) {
    const isAdult = !!c.adultOnly || c.fromSocket.startsWith('mod:') || c.toSocket.startsWith('mod:');
    const fromA = byRoleOrSlot.get(c.fromRole);
    const toIsScene = c.toRole === 'scene';
    const toA = toIsScene ? undefined : byRoleOrSlot.get(c.toRole);
    if (!actorCanAccept(fromA, isAdult) || (!toIsScene && !actorCanAccept(toA, isAdult))) {
      droppedConstraintCount++;
      continue;
    }
    if (toIsScene && !input.furniture) {
      droppedConstraintCount++;
      continue;
    }
    activeConstraints.push(c);
    activeLinkCounts.set(fromA!.input.slotId, (activeLinkCounts.get(fromA!.input.slotId) ?? 0) + 1);
    if (toA) {
      activeLinkCounts.set(toA.input.slotId, (activeLinkCounts.get(toA.input.slotId) ?? 0) + 1);
      linkedPairKeys.add(pairKey(fromA!.input.slotId, toA.input.slotId));
    }
  }
  activeConstraints.sort((a, b) => b.priority - a.priority);

  // Automatic Tiered LOD
  const lodAssignments = assignChoreographyLod(actors, activeLinkCounts, input.lodPolicy, input.lodStepDown ?? 0);
  const lodBySlot = new Map<ActorSlotId, LodTierAssignment>(lodAssignments.map((l) => [l.slotId, l]));

  // Tier 1: Scene roots, furniture anchors & priority-ordered constraint relaxation
  let furnitureAdjustedCount = 0;
  const anchoredSlots = new Set<ActorSlotId>();

  for (const c of activeConstraints) {
    if (c.toRole !== 'scene' || !input.furniture) continue;
    const fromA = byRoleOrSlot.get(c.fromRole)!;
    const resolved = resolveFurnitureSocketWorld(input.furniture, c.toSocket);
    if (!resolved) continue;
    const furnSpec = input.furniture.kind !== 'none' ? FURNITURE_ANCHORS[input.furniture.kind] : undefined;
    if (resolved.stance === 'sit') {
      // Keep seated roots grounded on the floor (y = furniture origin Y) and drive real glute-on-seat fitting via seatHeightM.
      fromA.pos[0] = resolved.position.x;
      fromA.pos[1] = input.furniture.position[1];
      fromA.pos[2] = resolved.position.z;
      fromA.seatHeightM = furnSpec?.seatTopY ?? Math.max(0, resolved.position.y - input.furniture.position[1]);
    } else {
      const offset = socketLocalOffset(c.fromSocket, fromA.adapter, resolved.stance, fromA.scale);
      fromA.pos[0] = resolved.position.x - offset[0];
      fromA.pos[1] = Math.max(0, resolved.position.y - offset[1] * 0.65);
      fromA.pos[2] = resolved.position.z + 0.08 * fromA.scale;
    }
    if (Math.hypot(resolved.normal.x, resolved.normal.z) > 1e-4) {
      fromA.yawRad = Math.atan2(resolved.normal.x, resolved.normal.z);
    }
    fromA.stance = resolveValidStance(fromA.adapter, resolved.stance);
    anchoredSlots.add(fromA.input.slotId);
    furnitureAdjustedCount++;
  }

  // Ensure any unanchored seated actor paired with seating furniture still grounds at floor Y=0 with real seatHeightM.
  if (input.furniture && input.furniture.kind !== 'none') {
    const furnSpec = FURNITURE_ANCHORS[input.furniture.kind];
    if (furnSpec.seatTopY !== undefined) {
      for (const w of workList) {
        if (w.stance === 'sit' && w.seatHeightM === undefined) {
          w.pos[1] = input.furniture.position[1];
          w.seatHeightM = furnSpec.seatTopY;
        }
      }
    }
  }

  for (let iter = 0; iter < iterations; iter++) {
    for (const c of activeConstraints) {
      if (c.toRole === 'scene') continue;
      const fromA = byRoleOrSlot.get(c.fromRole)!;
      const toA = byRoleOrSlot.get(c.toRole)!;
      const stiffness = clamp(c.stiffness01 ?? 0.85, 0.05, 1);
      const fromLocal = socketLocalOffset(c.fromSocket, fromA.adapter, fromA.stance, fromA.scale);
      const toLocal = socketLocalOffset(c.toSocket, toA.adapter, toA.stance, toA.scale);
      const toWorld = localToWorld(toA.pos, toA.yawRad, toLocal);

      // Align fromActor facing toward target actor's socket unless preserveFacing is requested.
      if (c.preserveFacing !== true) {
        const dx = toWorld[0] - fromA.pos[0];
        const dz = toWorld[2] - fromA.pos[2];
        const horiz = Math.hypot(dx, dz);
        if (horiz > 1e-4) {
          const targetYaw = Math.atan2(dx, dz);
          const deltaYaw = normalizeAngleRad(targetYaw - fromA.yawRad);
          fromA.yawRad += deltaYaw * (c.kind === 'contact' ? Math.max(0.65, stiffness) : stiffness * 0.7);
        }
      }

      const fromWorld = localToWorld(fromA.pos, fromA.yawRad, fromLocal);
      const gapM = Math.max(0, (c.targetGapMm ?? 0) / 1000);
      const tailPad =
        c.kind === 'proximity' && toA.adapter.tailAvoidanceEnvelope.hasTail ? toA.adapter.tailAvoidanceEnvelope.rearRadiusM * toA.scale * 0.35 : 0;
      const desiredDist = gapM + tailPad;

      if (c.lateralOnly === true) {
        // Project correction strictly onto `fromA`'s local lateral X axis so seated actors never drift into backrests.
        const latX = Math.cos(fromA.yawRad);
        const latZ = -Math.sin(fromA.yawRad);
        const ex = toWorld[0] - fromWorld[0];
        const ez = toWorld[2] - fromWorld[2];
        const signedLat = ex * latX + ez * latZ;
        const absLat = Math.abs(signedLat);
        if (absLat > 1e-5) {
          const dirSign = signedLat >= 0 ? 1 : -1;
          const moveDist = (absLat - desiredDist) * stiffness * (anchoredSlots.has(fromA.input.slotId) ? 0.35 : 0.85);
          if (Math.abs(moveDist) > 1e-4) {
            fromA.pos[0] += latX * dirSign * moveDist;
            fromA.pos[2] += latZ * dirSign * moveDist;
          }
        }
      } else {
        const ex = toWorld[0] - fromWorld[0];
        const ez = toWorld[2] - fromWorld[2];
        const curDist = Math.hypot(ex, ez);
        if (curDist > 1e-5) {
          const moveDist = (curDist - desiredDist) * stiffness * (anchoredSlots.has(fromA.input.slotId) ? 0.25 : 0.85);
          if (Math.abs(moveDist) > 1e-4) {
            fromA.pos[0] += (ex / curDist) * moveDist;
            fromA.pos[2] += (ez / curDist) * moveDist;
          }
        }
      }
    }
  }

  // Bounded pairwise capsule separation (skip intentionally linked contact pairs)
  let separationPassMoved = false;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < workList.length; i++) {
      for (let j = i + 1; j < workList.length; j++) {
        const a = workList[i]!;
        const b = workList[j]!;
        if (linkedPairKeys.has(pairKey(a.input.slotId, b.input.slotId))) continue;
        const minSep = a.radiusM + b.radiusM;
        let dx = b.pos[0] - a.pos[0];
        let dz = b.pos[2] - a.pos[2];
        let dist = Math.hypot(dx, dz);
        if (dist < minSep) {
          if (dist < 1e-5) {
            dx = 1;
            dz = 0;
            dist = 1;
          }
          const push = (minSep - dist) * 0.5;
          const aFixed = anchoredSlots.has(a.input.slotId);
          const bFixed = anchoredSlots.has(b.input.slotId);
          if (aFixed && !bFixed) {
            b.pos[0] += (dx / dist) * push * 2;
            b.pos[2] += (dz / dist) * push * 2;
          } else if (bFixed && !aFixed) {
            a.pos[0] -= (dx / dist) * push * 2;
            a.pos[2] -= (dz / dist) * push * 2;
          } else {
            a.pos[0] -= (dx / dist) * push;
            a.pos[2] -= (dz / dist) * push;
            b.pos[0] += (dx / dist) * push;
            b.pos[2] += (dz / dist) * push;
          }
          separationPassMoved = true;
        }
      }
    }
    for (const w of workList) {
      if (pushOutOfFurniture(w.pos, w.radiusM, w.stance, input.furniture)) {
        furnitureAdjustedCount++;
        separationPassMoved = true;
      }
    }
  }

  // Tier 2: Automatic Posture Escalation & Spine Chain Distribution
  for (const c of activeConstraints) {
    if (c.toRole === 'scene') continue;
    const fromA = byRoleOrSlot.get(c.fromRole)!;
    const toA = byRoleOrSlot.get(c.toRole)!;
    const canEsc = fromA.input.canEscalatePosture !== false;
    const fromLocal = socketLocalOffset(c.fromSocket, fromA.adapter, fromA.stance, fromA.scale);
    const toLocal = socketLocalOffset(c.toSocket, toA.adapter, toA.stance, toA.scale);
    const fromY = fromA.pos[1] + fromLocal[1];
    const toY = toA.pos[1] + toLocal[1];
    const errMm = Math.abs(fromY - toY) * 1000;
    const maxTensionMm = c.maxTensionMm ?? 85;

    if (canEsc && errMm > maxTensionMm) {
      const esc = chooseEscalatedStance(fromA.adapter, fromA.stance, fromY, toY, fromA.scale, toA.scale);
      if (esc.stance !== fromA.stance || esc.bolsterHeightM > 0.005 || esc.carry) {
        fromA.stance = esc.stance;
        fromA.escalated = true;
        fromA.escalationReason = esc.reason;
        fromA.bolsterHeightM = Math.max(fromA.bolsterHeightM, esc.bolsterHeightM);
        if (esc.carry) {
          fromA.carriedBySlot = toA.input.slotId;
          fromA.pos[1] = Math.max(fromA.pos[1], toA.pos[1] + esc.bolsterHeightM);
        } else if (esc.bolsterHeightM > 0) {
          fromA.pos[1] = Math.max(fromA.pos[1], esc.bolsterHeightM);
        }
      }
    }

    // Distribute residual vertical tilt across pelvis-spine-chest via bounded solveSpineChainIK.
    const postFromLocal = socketLocalOffset(c.fromSocket, fromA.adapter, fromA.stance, fromA.scale);
    const postFromY = fromA.pos[1] + postFromLocal[1];
    const vertResidual = toY - postFromY;
    const desiredPitch = clamp(-vertResidual * 0.85, -0.45, 0.55);
    const spineRes = solveSpineChainIK({
      targetEuler: new THREE.Euler(desiredPitch, 0, 0, 'XYZ'),
      pelvisPos: new THREE.Vector3(fromA.pos[0], fromA.pos[1], fromA.pos[2]),
    });
    fromA.spinePitchRad = spineRes.spineEuler.x + spineRes.chestEuler.x;
    fromA.spineYawRad = spineRes.spineEuler.y + spineRes.chestEuler.y;
  }

  // Tier 3: Gaze & Dual-Hand Grip IK Targets
  for (const g of input.gaze ?? []) {
    const actor = byRoleOrSlot.get(g.roleId);
    if (!actor || g.weight01 <= 0) continue;
    if (g.targetRole === 'camera') {
      if (input.cameraPosition) actor.gazeTarget = [input.cameraPosition[0], input.cameraPosition[1], input.cameraPosition[2]];
      continue;
    }
    if (g.targetRole === 'forward') {
      const fwd = localToWorld(actor.pos, actor.yawRad, [0, 1.4 * actor.scale, 1.5]);
      actor.gazeTarget = fwd;
      continue;
    }
    const tgt = byRoleOrSlot.get(g.targetRole);
    if (!tgt) continue;
    const local = socketLocalOffset(g.targetSocket ?? 'mouth', tgt.adapter, tgt.stance, tgt.scale);
    actor.gazeTarget = localToWorld(tgt.pos, tgt.yawRad, local);
  }

  for (const grip of input.handGrips ?? []) {
    const actor = byRoleOrSlot.get(grip.roleId);
    if (!actor || !actor.input.allowContact) continue;
    const isAdultGrip = grip.targetSocket.startsWith('mod:');
    let worldPt: [number, number, number] | null = null;
    if (grip.targetRole === 'scene' && input.furniture) {
      const resolved = resolveFurnitureSocketWorld(input.furniture, grip.targetSocket);
      if (resolved) worldPt = [resolved.position.x, resolved.position.y, resolved.position.z];
    } else {
      const tgt = byRoleOrSlot.get(grip.targetRole);
      if (!actorCanAccept(tgt, isAdultGrip)) continue;
      const local = socketLocalOffset(grip.targetSocket, tgt!.adapter, tgt!.stance, tgt!.scale);
      worldPt = localToWorld(tgt!.pos, tgt!.yawRad, local);
    }
    if (!worldPt) continue;
    const wrapPole = grip.targetSocket.startsWith('back_') || grip.targetSocket.startsWith('waist_');
    const resolvedTargetSlot = grip.targetRole === 'scene' ? 'scene' : (byRoleOrSlot.get(grip.targetRole)?.input.slotId ?? grip.targetRole);
    const targetEntry = {
      position: worldPt,
      pose: grip.pose,
      ...(wrapPole ? { wrapPole: true } : {}),
      targetRole: resolvedTargetSlot,
      targetSocket: grip.targetSocket,
    };
    if (grip.side === 'left') actor.leftHandTarget = targetEntry;
    else actor.rightHandTarget = targetEntry;
  }

  // Tier 4: Rhythm Driver Coupling & Contact Compliance
  if (input.rhythm && input.rhythm.bpm > 0) {
    const phase = (timeSeconds * input.rhythm.bpm) / 60 + input.rhythm.phaseOffset01;
    const wave = sampleRhythmWave(input.rhythm.waveform, phase);
    for (const target of input.rhythm.targets) {
      const actor = byRoleOrSlot.get(target.roleId);
      if (!actor) continue;
      const val = wave * target.amplitude;
      if (target.channel === 'pelvis_z') actor.rhythmOffsets.pelvisZ += val;
      else if (target.channel === 'pelvis_y') actor.rhythmOffsets.pelvisY += val;
      else if (target.channel === 'spine_pitch') actor.rhythmOffsets.spinePitch += val;
      else if (target.channel === 'head_nod') actor.rhythmOffsets.headNod += val;
      else if (target.channel === 'sway_x') actor.rhythmOffsets.swayX += val;
    }
  }

  const solvedActors: ChoreographySolvedActor[] = workList.map((w) => {
    const lod = lodBySlot.get(w.input.slotId)!;
    return {
      slotId: w.input.slotId,
      roleId: w.roleId,
      position: w.pos,
      yawRad: w.yawRad,
      stance: w.stance,
      escalated: w.escalated,
      ...(w.escalationReason ? { escalationReason: w.escalationReason } : {}),
      bolsterHeightM: w.bolsterHeightM,
      ...(w.seatHeightM !== undefined ? { seatHeightM: w.seatHeightM } : {}),
      ...(w.carriedBySlot ? { carriedBySlot: w.carriedBySlot } : {}),
      spinePitchRad: w.spinePitchRad,
      spineYawRad: w.spineYawRad,
      gazeTarget: w.gazeTarget,
      leftHandTarget: w.leftHandTarget,
      rightHandTarget: w.rightHandTarget,
      rhythmOffsets: w.rhythmOffsets,
      contactSolverActive: w.input.allowContact && lod.enableContactSolver,
      lod,
    };
  });

  const actorMap: Record<ActorSlotId, ChoreographySolvedActor> = {};
  for (const s of solvedActors) actorMap[s.slotId] = s;

  return {
    actors: solvedActors,
    actorMap,
    activeConstraintCount: activeConstraints.length,
    droppedConstraintCount,
    separationPassMoved,
    furnitureAdjustedCount,
    lodAssignments,
  };
}

/** Map a solved posture stance to the closest built-in `bodyLoop` for live preview rendering. */
export function stanceToBodyLoop(stance: PostureStanceId): string {
  switch (stance) {
    case 'kneel':
      return 'kneeling';
    case 'all-fours':
      return 'all-fours';
    case 'sit':
      return 'seated';
    case 'recline':
      return 'lying-reclined';
    case 'crouch':
      return 'squat-deep';
    case 'carry':
    case 'coil-elevate':
    case 'stand':
    default:
      return 'idle';
  }
}

export interface LiveChoreographyRigLike {
  root: THREE.Object3D;
  setLookAtTarget?: (target: THREE.Vector3 | null) => void;
  setHandIkTarget?: (
    side: 'left' | 'right',
    target: THREE.Vector3 | null,
    handPose?: HandPoseId,
    opts?: { wrapPole?: boolean; elbowPoleWorld?: THREE.Vector3 | null },
  ) => void;
  setFurnitureSupport?: (support?: FurnitureSupport, immediate?: boolean, changeOfFrame?: THREE.Matrix4) => void;
  setAnimationState?: (state: Partial<FullAnimationInput>) => void;
  setDetailViewDistance?: (distM: number) => void;
  getJointWorldPositions?: () => JointWorldMap;
  getInteractionSockets?: () => Record<InteractionSocketId, SocketTransform>;
  readonly contactLayout?: ContactLayout;
  update?: (dtSeconds: number, elapsedSeconds: number) => void;
  fabric?: { enable: (enabled: boolean) => void };
}

function toHandPoseId(pose: HandGripSpec['pose'] | undefined): HandPoseId | undefined {
  if (!pose) return undefined;
  if (pose === 'palm-rest') return 'open';
  if (pose === 'interlace') return 'cylinder-grip';
  return pose;
}

const appliedChoreoSeatHeight = new WeakMap<object, number>();

function isUnderArmSocket(socketId: AnchorSocketId | undefined): boolean {
  if (!socketId) return false;
  return (
    socketId.startsWith('back_lower_') ||
    socketId.startsWith('waist_') ||
    socketId.startsWith('hips_') ||
    socketId.startsWith('pelvis_') ||
    socketId.startsWith('knee_') ||
    socketId.startsWith('furniture:')
  );
}

function isOverArmSocket(socketId: AnchorSocketId | undefined): boolean {
  if (!socketId) return false;
  return (
    socketId.startsWith('back_upper_') ||
    socketId === 'back_mid' ||
    socketId.startsWith('shoulder_') ||
    socketId === 'neck_base' ||
    socketId.startsWith('cheek_') ||
    socketId === 'mouth' ||
    socketId === 'head_top'
  );
}

function isHandSocket(socketId: AnchorSocketId | undefined): boolean {
  return socketId === 'hand_l' || socketId === 'hand_r';
}

interface PendingLiveArmGrip {
  actor: ChoreographySolvedActor;
  rig: LiveChoreographyRigLike;
  side: 'left' | 'right';
  target: NonNullable<ChoreographySolvedActor['leftHandTarget']>;
  priorityPass: 1 | 2;
  isOverArm: boolean;
  overrideTargetWorld?: THREE.Vector3;
  overrideNormalWorld?: THREE.Vector3;
}

/**
 * Apply solved Tier 1–4 transforms, grounded seated furniture fitting, gaze targets,
 * LOD budgets, and 2-pass collision-free arm IK (under-arms first, over-arms second
 * treating solved under-arm capsules as live obstacles) to live rigs.
 */
export function applyChoreographyToRigs(rigs: ReadonlyMap<ActorSlotId, LiveChoreographyRigLike>, solved: ChoreographySolveResult): void {
  // Pass 0: root transforms, real seated furniture grounding, gaze, and LOD budgets.
  for (const actor of solved.actors) {
    const rig = rigs.get(actor.slotId);
    if (!rig) continue;
    const isSeatedOnFurniture = actor.stance === 'sit' && actor.seatHeightM !== undefined && actor.seatHeightM > 0;
    const ry = isSeatedOnFurniture ? actor.position[1] : actor.position[1] + actor.rhythmOffsets.pelvisY;
    rig.root.position.set(actor.position[0] + actor.rhythmOffsets.swayX, ry, actor.position[2]);
    rig.root.rotation.y = actor.yawRad;
    rig.root.updateMatrixWorld(true);

    if (isSeatedOnFurniture && rig.setFurnitureSupport) {
      if (appliedChoreoSeatHeight.get(rig) !== actor.seatHeightM) {
        rig.setAnimationState?.({ bodyLoop: 'seated' });
        rig.setFurnitureSupport({ bodyLoop: 'seated', seatHeightM: actor.seatHeightM! }, true);
        appliedChoreoSeatHeight.set(rig, actor.seatHeightM!);
      }
    } else if (appliedChoreoSeatHeight.has(rig)) {
      rig.setFurnitureSupport?.(undefined, true);
      appliedChoreoSeatHeight.delete(rig);
    }

    if (rig.setLookAtTarget) {
      rig.setLookAtTarget(actor.gazeTarget ? new THREE.Vector3(...actor.gazeTarget) : null);
    }
    // Map LOD tier to existing rig detail distance & fabric simulation budget.
    if (rig.setDetailViewDistance) {
      const dist = actor.lod.tier === 'high' ? 0.5 : actor.lod.tier === 'medium' ? 2.8 : actor.lod.tier === 'low' ? 6.5 : 14;
      rig.setDetailViewDistance(dist);
    }
    if (rig.fabric) {
      rig.fabric.enable(actor.lod.tier === 'high');
    }
  }

  // Collect arm grips across live vs mock rigs.
  const liveGrips: PendingLiveArmGrip[] = [];
  const mockCalls: Array<() => void> = [];

  for (const actor of solved.actors) {
    const rig = rigs.get(actor.slotId);
    if (!rig?.setHandIkTarget) continue;
    for (const side of ['left', 'right'] as const) {
      const target = side === 'left' ? actor.leftHandTarget : actor.rightHandTarget;
      if (!target) {
        rig.setHandIkTarget(side, null);
        continue;
      }
      const targetRig = target.targetRole && target.targetRole !== 'scene' ? rigs.get(target.targetRole) : undefined;
      const canSolveLive = typeof rig.getJointWorldPositions === 'function' && (!targetRig || typeof targetRig.getJointWorldPositions === 'function');
      if (!canSolveLive) {
        mockCalls.push(() => {
          rig.setHandIkTarget!(
            side,
            new THREE.Vector3(...target.position),
            toHandPoseId(target.pose),
            target.wrapPole ? { wrapPole: true } : undefined,
          );
        });
        continue;
      }
      const under = isUnderArmSocket(target.targetSocket);
      const over = isOverArmSocket(target.targetSocket);
      liveGrips.push({
        actor,
        rig,
        side,
        target,
        priorityPass: under ? 1 : 2,
        isOverArm: over,
      });
    }
  }

  for (const call of mockCalls) call();
  if (liveGrips.length === 0) return;

  // Detect mutual clasped hands (e.g. slow-dance outer hand clasp, handshake) so palms meet at a shared
  // midpoint while wrist/forearm capsules stay cleanly separated (>= +6 mm).
  const gripKey = (g: PendingLiveArmGrip) => `${g.actor.slotId}:${g.side}`;
  const claspHandled = new Set<string>();
  for (let i = 0; i < liveGrips.length; i++) {
    const a = liveGrips[i]!;
    if (claspHandled.has(gripKey(a)) || !isHandSocket(a.target.targetSocket)) continue;
    const expectedPartnerSide: 'left' | 'right' = a.target.targetSocket === 'hand_l' ? 'left' : 'right';
    const b = liveGrips.find(
      (cand) =>
        cand !== a &&
        !claspHandled.has(gripKey(cand)) &&
        cand.actor.slotId === a.target.targetRole &&
        cand.side === expectedPartnerSide &&
        cand.target.targetRole === a.actor.slotId &&
        cand.target.targetSocket === (a.side === 'left' ? 'hand_l' : 'hand_r'),
    );
    if (!b) continue;
    claspHandled.add(gripKey(a));
    claspHandled.add(gripKey(b));

    const jointsA = a.rig.getJointWorldPositions!();
    const jointsB = b.rig.getJointWorldPositions!();
    const shA = a.side === 'left' ? jointsA.lShoulder : jointsA.rShoulder;
    const shB = b.side === 'left' ? jointsB.lShoulder : jointsB.rShoulder;
    if (!shA || !shB) continue;

    // Clasp midpoint at chest/shoulder height, offset laterally outward when joining opposite hands (dance frame).
    const mid = shA.clone().lerp(shB, 0.5);
    const toB = shB.clone().sub(shA);
    const flatDist = Math.hypot(toB.x, toB.z);
    const dirAB = flatDist > 1e-4 ? new THREE.Vector3(toB.x / flatDist, 0, toB.z / flatDist) : new THREE.Vector3(1, 0, 0);
    if (a.side !== b.side) {
      // Open side of dance frame perpendicular to the line between the two shoulders.
      const frameFwdA = new THREE.Vector3().setFromMatrixColumn(a.rig.root.matrixWorld, 2).setY(0).normalize();
      const sideSign = a.side === 'left' ? 1 : -1;
      const lateralOut = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), frameFwdA).multiplyScalar(sideSign);
      mid.addScaledVector(lateralOut, 0.24);
    }
    mid.y = Math.min(shA.y, shB.y) - 0.14;
    // Clamp clasp toward midpoint reach so both arms stay bent naturally.
    const rootMid = a.rig.root.position.clone().lerp(b.rig.root.position, 0.5);
    const claspHalfGap = 0.052;
    const backA = rootMid.clone().sub(a.rig.root.position).setY(0);
    const pushDir = backA.lengthSq() > 1e-5 ? backA.normalize() : dirAB;
    a.overrideTargetWorld = mid.clone().addScaledVector(pushDir, -claspHalfGap);
    b.overrideTargetWorld = mid.clone().addScaledVector(pushDir, claspHalfGap);
    a.overrideNormalWorld = pushDir.clone().negate();
    b.overrideNormalWorld = pushDir.clone();
  }

  // Pre-collect live torso obstacle capsules for every participating rig.
  const torsoCapsulesBySlot = new Map<ActorSlotId, ArmObstacleCapsule[]>();
  for (const actor of solved.actors) {
    const rig = rigs.get(actor.slotId);
    if (rig && typeof rig.getJointWorldPositions === 'function') {
      torsoCapsulesBySlot.set(actor.slotId, collectRigTorsoObstacleCapsules(rig, actor.slotId));
    }
  }

  // Cache solved arm capsules so Pass 2 treats Pass 1 under-arms as live obstacles.
  const solvedArmCapsulesBySlot = new Map<ActorSlotId, ArmObstacleCapsule[]>();
  const recordArmCapsules = (slotId: ActorSlotId, side: 'l' | 'r', sh: THREE.Vector3, el: THREE.Vector3, wr: THREE.Vector3) => {
    const list = solvedArmCapsulesBySlot.get(slotId) ?? [];
    list.push(
      makeShortenedArmCapsule(`${slotId}:${side}Elbow-${side}Shoulder`, el, sh, 0.17),
      makeShortenedArmCapsule(`${slotId}:${side}Wrist-${side}Elbow`, wr, el, 0.135),
    );
    solvedArmCapsulesBySlot.set(slotId, list);
  };

  // Pass 1 (under-arms) then Pass 2 (over-arms & clasped hands).
  liveGrips.sort((a, b) => a.priorityPass - b.priorityPass);
  for (const grip of liveGrips) {
    const sideChar: 'l' | 'r' = grip.side === 'left' ? 'l' : 'r';
    const joints = grip.rig.getJointWorldPositions!();
    const sh = sideChar === 'l' ? joints.lShoulder : joints.rShoulder;
    const el = sideChar === 'l' ? joints.lElbow : joints.rElbow;
    const wr = sideChar === 'l' ? joints.lWrist : joints.rWrist;
    const fallback = new THREE.Vector3(...grip.target.position);
    if (!sh || !el || !wr) {
      grip.rig.setHandIkTarget!(grip.side, fallback, toHandPoseId(grip.target.pose), grip.target.wrapPole ? { wrapPole: true } : undefined);
      continue;
    }

    const upperLen = Math.max(0.15, el.distanceTo(sh));
    const lowerLen = Math.max(0.14, wr.distanceTo(el));

    let desiredTarget = fallback;
    let surfaceNormal: THREE.Vector3 | undefined = undefined;
    if (grip.overrideTargetWorld) {
      desiredTarget = grip.overrideTargetWorld.clone();
      surfaceNormal = grip.overrideNormalWorld;
    } else if (grip.target.targetRole && grip.target.targetRole !== 'scene' && grip.target.targetSocket) {
      const targetRig = rigs.get(grip.target.targetRole);
      if (targetRig) {
        const sampled = sampleLiveRigSocketWorld(targetRig, grip.target.targetSocket, fallback);
        desiredTarget = sampled.position;
        surfaceNormal = sampled.normal;
      }
    }

    // Gather live obstacles: all OTHER actors' torso capsules + all OTHER already-solved arm capsules.
    const obstacles: ArmObstacleCapsule[] = [];
    for (const [otherSlot, caps] of torsoCapsulesBySlot) {
      if (otherSlot === grip.actor.slotId) continue;
      obstacles.push(...caps);
    }
    for (const [otherSlot, caps] of solvedArmCapsulesBySlot) {
      if (otherSlot === grip.actor.slotId) continue;
      obstacles.push(...caps);
    }

    const solvedArm = solveCollisionFreeArmTargetAndElbow({
      side: sideChar,
      shoulderWorld: sh,
      targetWorld: desiredTarget,
      surfaceNormalWorld: surfaceNormal,
      upperLen,
      lowerLen,
      actorMatrixWorld: grip.rig.root.matrixWorld,
      obstacles,
      isOverArm: grip.isOverArm,
      wrapPole: grip.target.wrapPole === true,
      minGapMm: 6,
    });

    recordArmCapsules(grip.actor.slotId, sideChar, sh, solvedArm.elbowWorld, solvedArm.targetWorld);
    grip.rig.setHandIkTarget!(grip.side, solvedArm.targetWorld, toHandPoseId(grip.target.pose), {
      ...(grip.target.wrapPole ? { wrapPole: true } : {}),
      elbowPoleWorld: solvedArm.elbowPoleWorld,
    });
  }
}
