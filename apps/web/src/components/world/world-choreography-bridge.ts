import { isAdultHooksAllowed } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import type { Rig3DInstance } from '../../lib/rig3d';
import {
  applyChoreographyToRigs,
  listActivityGraphs,
  stanceToBodyLoop,
  worldChoreographySession,
  type ChoreographyParticipant,
  type ChoreographySolveResult,
  type ProjectedChoreographyActor2D,
} from '../../lib/rig3d/choreography';
import type { BodyAnimationId } from '../../lib/rig3d/rig3d-types';
import type { WorldActorState, WorldController } from '../../lib/world/world-controller';
import type { WorldStageActor } from './world-stage-state';

export interface StartWorldChoreographyOptions {
  includeAdult?: boolean;
  allowContact?: boolean;
  maxParticipants?: number;
}

/**
 * Start a declarative `ActivityGraph` between the player and the nearest NPCs
 * in the current room via the shared `worldChoreographySession` singleton.
 */
export function startWorldActivityWithNearby(game: Game, worldCtrl: WorldController, graphId: string, opts?: StartWorldChoreographyOptions): boolean {
  const player = worldCtrl.getPlayer();
  const roomNpcs = worldCtrl
    .getNpcsInRoom()
    .slice()
    .sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z));

  const participants: Omit<ChoreographyParticipant, 'slotId'>[] = [
    {
      actorId: game.player.id,
      age: game.player.age ?? 24,
      bodyPlan: 'plantigrade',
      allowContact: opts?.allowContact === true,
      position: [player.x, player.y, player.z],
      yawRad: player.yawRad,
    },
  ];

  const maxN = Math.max(2, opts?.maxParticipants ?? 6);
  for (const npc of roomNpcs) {
    if (participants.length >= maxN) break;
    const ch = game.world.characters[npc.id];
    participants.push({
      actorId: npc.id,
      age: ch?.age ?? 24,
      bodyPlan: 'plantigrade',
      allowContact: opts?.allowContact === true,
      position: [npc.x, npc.y, npc.z],
      yawRad: npc.yawRad,
    });
  }

  // Fallback synthetic staging partner only when no NPC is in the room? No — require >= 2 real actors unless caller asks for a single-actor graph.
  if (participants.length < 2) {
    // Allow developer/probe preview in an empty room by pairing player with the first known adult character if present.
    for (const [id, ch] of Object.entries(game.world.characters)) {
      if (id === game.player.id || !ch) continue;
      if (participants.length >= maxN) break;
      participants.push({
        actorId: id,
        age: ch.age ?? 24,
        bodyPlan: 'plantigrade',
        allowContact: opts?.allowContact === true,
        position: [player.x + 0.72, player.y, player.z],
        yawRad: -Math.PI / 2,
      });
      if (participants.length >= 2) break;
    }
  }
  if (participants.length < 2) return false;

  const adultAllowed = opts?.includeAdult === true && isAdultHooksAllowed(game.player.age ?? 0);
  return worldChoreographySession.startGraph(graphId, participants, {
    includeAdult: adultAllowed,
    // On a hill the ground is not at zero.
    origin: [player.x, worldCtrl.groundAt(player.x, player.z), player.z],
    roomId: player.roomId,
  });
}

/**
 * People as the activity needs them: whoever takes part stops what they were doing and gets up first. The activity's own
 * stance, sitting or kneeling included, comes on top of that.
 */
export function readyForWorldActivity<T extends WorldActorState>(people: readonly T[], roomId: string): T[] {
  if (!worldChoreographySession.active || worldChoreographySession.roomId !== roomId) return [...people];
  const taking = new Set(worldChoreographySession.participants.map((p) => p.actorId));
  return people.map((a) => (taking.has(a.id) ? { ...a, posture: 'stand' as const, locomotion: 'idle' as const, motion: undefined } : a));
}

/** Rigs an activity has hold of, with the last pose it gave them. */
let held: { rigs: Map<string, Rig3DInstance>; solved: ChoreographySolveResult } | null = null;

/** Let go of hands, gaze and seats once an activity is over; the stage puts everyone back where they stand. */
function releaseWorldStage3DChoreography(): void {
  if (!held) return;
  const { rigs, solved } = held;
  held = null;
  const places = [...rigs.values()].map((r) => ({ r, at: r.root.position.clone(), yaw: r.root.rotation.y }));
  applyChoreographyToRigs(rigs, {
    ...solved,
    actors: solved.actors.map((a) => ({
      ...a,
      stance: 'stand' as const,
      seatHeightM: undefined,
      gazeTarget: null,
      leftHandTarget: null,
      rightHandTarget: null,
    })),
  });
  for (const { r, at, yaw } of places) {
    r.root.position.copy(at);
    r.root.rotation.y = yaw;
    r.root.updateMatrixWorld(true);
  }
}

/**
 * Sync live Three.js rigs in `WorldStage3D` when `worldChoreographySession` is active
 * in the current room. Returns `true` when choreography took ownership of participating roots.
 */
export function syncWorldStage3DChoreography(
  playerActorId: string,
  playerRig: Rig3DInstance | null,
  actorRigs: ReadonlyMap<string, { rig: Rig3DInstance }>,
  dtSeconds: number,
  roomId: string,
): boolean {
  if (!worldChoreographySession.active || worldChoreographySession.roomId !== roomId) {
    releaseWorldStage3DChoreography();
    return false;
  }
  const solved = worldChoreographySession.tick(dtSeconds);
  if (!solved) return false;
  const rigMap = new Map<string, Rig3DInstance>();
  for (const p of worldChoreographySession.participants) {
    if (p.actorId === playerActorId && playerRig) rigMap.set(p.slotId, playerRig);
    else {
      const entry = actorRigs.get(p.actorId);
      if (entry) rigMap.set(p.slotId, entry.rig);
    }
  }
  if (rigMap.size === 0) return false;
  if (held && [...held.rigs.values()].some((r) => ![...rigMap.values()].includes(r))) releaseWorldStage3DChoreography();
  held = { rigs: rigMap, solved };
  for (const actor of solved.actors) {
    const rig = rigMap.get(actor.slotId);
    if (rig && (actor.stance === 'sit' || actor.stance === 'kneel' || actor.stance === 'recline')) {
      rig.setAnimationState?.({ bodyLoop: stanceToBodyLoop(actor.stance) as BodyAnimationId });
    }
  }
  applyChoreographyToRigs(rigMap, solved);
  for (const rig of rigMap.values()) {
    rig.update?.(0, worldChoreographySession.timeSeconds);
  }
  return true;
}

/** How the drawn stage looks at the world right now, whatever its tilt, turn and zoom. */
export interface WorldStage2DView {
  stageWidth: number;
  stageHeight: number;
  /** Standing figure height in pixels, and what it stands for in metres. */
  figureH: number;
  figureM: number;
  /** World metres to the quarter-turned metres the stage places actors in. */
  turned: (x: number, z: number) => { x: number; z: number };
  /** The quarter turn alone, in radians, added to where people face. */
  turnRad: number;
  /** Quarter-turned metres to canvas pixels. */
  toScreen: (x: number, y: number, z: number) => { x: number; y: number };
}

export interface WorldSideActorRenderItem {
  /** Placed where the activity has them, if they take part in one. */
  actor: WorldStageActor;
  bodyLoop: BodyAnimationId;
  projected: ProjectedChoreographyActor2D | null;
}

/**
 * Everyone the drawn stage (Side, Angled and Top-Down) shows, with whoever takes part in the active
 * `worldChoreographySession` moved to where it has them. Poses and hands come from `projectChoreographyTo2D`; where
 * things land on the canvas is up to the stage's own camera, so activities follow its tilt, turn and horizon.
 */
export function resolveWorldStage2DSideActors(
  snapActors: readonly WorldStageActor[],
  view: WorldStage2DView,
  dtSeconds: number,
  roomId: string,
): WorldSideActorRenderItem[] {
  const plain = (actor: WorldStageActor): WorldSideActorRenderItem => ({ actor, bodyLoop: actor.bodyLoop, projected: null });
  if (!worldChoreographySession.active || worldChoreographySession.roomId !== roomId) return snapActors.map(plain);
  const solved = worldChoreographySession.tick(dtSeconds);
  const proj =
    solved && worldChoreographySession.project2D({ stageWidth: view.stageWidth, stageHeight: view.stageHeight, baseFigureHeightPx: view.figureH });
  if (!solved || !proj) return snapActors.map(plain);
  const projectedOf = new Map(proj.actors.map((a) => [a.actorId, a]));
  const solvedOf = new Map(solved.actors.map((a) => [a.slotId, a]));

  return snapActors.map((actor) => {
    const p = projectedOf.get(actor.id);
    const own = p && solvedOf.get(p.slotId);
    if (!p || !own) return plain(actor);
    const [x, y, z] = p.worldPos;
    const at = view.turned(x, z);
    const feet = view.toScreen(at.x, y, at.z);
    // Figures stand upright and full height at any tilt, so hands rise with the figure rather than with the ground.
    const hand = (grip: (typeof own)['leftHandTarget']) => {
      if (!grip) return null;
      const [hx, hy, hz] = grip.position;
      const to = view.turned(hx, hz);
      const under = view.toScreen(to.x, y, to.z);
      return { x: under.x, y: under.y - ((hy - y) * view.figureH) / view.figureM, pose: grip.pose };
    };
    return {
      actor: { ...actor, x: at.x, y, z: at.z, yawRad: own.yawRad + view.turnRad },
      bodyLoop: p.bodyLoop,
      projected: {
        ...p,
        screenX: feet.x,
        groundY: feet.y,
        figureHeightPx: view.figureH,
        leftHandTarget2D: hand(own.leftHandTarget),
        rightHandTarget2D: hand(own.rightHandTarget),
      },
    };
  });
}

export interface WorldVNCastItem {
  actor: WorldStageActor;
  cx: number;
  groundY: number;
  portraitH: number;
  yawDeg: number;
  dim: boolean;
  bodyLoop: BodyAnimationId;
  projected: ProjectedChoreographyActor2D | null;
}

/**
 * Resolve VN portrait cast ordering & coordinates, projecting active
 * `worldChoreographySession` participants consistently into VN portrait space.
 */
export function resolveWorldStageVNCast(
  snapActors: readonly WorldStageActor[],
  speaker: WorldStageActor | null,
  cw: number,
  ch: number,
  dtSeconds: number,
  roomId: string,
): WorldVNCastItem[] {
  const isPortrait = ch > cw * 1.1;
  const portraitH = isPortrait ? Math.min(ch * 0.86, Math.max(360, cw * 1.25)) : Math.min(ch * 1.32, Math.max(280, cw * 0.56));
  const baseGroundY = isPortrait ? ch * 1.04 : ch * 1.34;

  if (worldChoreographySession.active && worldChoreographySession.roomId === roomId) {
    const solved = worldChoreographySession.tick(dtSeconds);
    if (solved) {
      const proj = worldChoreographySession.project2D({
        stageWidth: cw,
        stageHeight: ch,
        originX: cw * 0.5,
        groundY: baseGroundY,
        baseFigureHeightPx: portraitH,
        pixelsPerMetre: Math.min(cw * 0.36, 280),
        depthPerspective: 0.05,
      });
      if (proj && proj.actors.length > 0) {
        const actorById = new Map(snapActors.map((a) => [a.id, a]));
        const cast: WorldVNCastItem[] = [];
        for (const pa of proj.actors) {
          const actor = actorById.get(pa.actorId);
          if (!actor) continue;
          cast.push({
            actor,
            cx: Math.max(cw * 0.14, Math.min(cw * 0.86, pa.screenX)),
            groundY: baseGroundY,
            portraitH: pa.figureHeightPx,
            yawDeg: pa.yawDeg,
            dim: false,
            bodyLoop: pa.bodyLoop,
            projected: pa,
          });
        }
        if (cast.length > 0) return cast;
      }
    }
  }

  const player = snapActors.find((a) => a.isPlayer);
  const cast: WorldVNCastItem[] = [];
  if (player)
    cast.push({
      actor: player,
      cx: speaker ? cw * 0.28 : cw * 0.5,
      groundY: baseGroundY,
      portraitH,
      yawDeg: 20,
      dim: !!speaker,
      bodyLoop: 'idle',
      projected: null,
    });
  if (speaker)
    cast.push({ actor: speaker, cx: cw * 0.72, groundY: baseGroundY, portraitH, yawDeg: -22, dim: false, bodyLoop: 'idle', projected: null });
  return cast;
}

export interface WorldChoreoProbe {
  start: (graphId: string, opts?: StartWorldChoreographyOptions) => boolean;
  stop: () => void;
  status: () => {
    active: boolean;
    graphId: string | null;
    label: string | null;
    roomId: string | null;
    participants: number;
    actorIds: string[];
  };
  list: () => string[];
}

/**
 * Attach `window.__lifesimWorldChoreo` for live Playwright cross-mode parity verification
 * and developer debugging. Returns a cleanup function for `onDestroy`.
 */
export function registerWorldChoreographyProbe(getGame: () => Game | null, getCtrl: () => WorldController | null): () => void {
  if (typeof window === 'undefined') return () => {};
  const host = window as unknown as { __lifesimWorldChoreo?: WorldChoreoProbe };
  const probe: WorldChoreoProbe = {
    start: (graphId, opts) => {
      const g = getGame();
      const ctrl = getCtrl();
      if (!g || !ctrl) return false;
      return startWorldActivityWithNearby(g, ctrl, graphId, opts);
    },
    stop: () => worldChoreographySession.stop(),
    status: () => ({
      active: worldChoreographySession.active,
      graphId: worldChoreographySession.graph?.id ?? null,
      label: worldChoreographySession.graph?.label ?? null,
      roomId: worldChoreographySession.roomId,
      participants: worldChoreographySession.participants.length,
      actorIds: worldChoreographySession.participants.map((p) => p.actorId),
    }),
    list: () => listActivityGraphs({ actorAge: getGame()?.player.age ?? 24, includeAdult: false }).map((g) => g.id),
  };
  host.__lifesimWorldChoreo = probe;
  return () => {
    if (host.__lifesimWorldChoreo === probe) delete host.__lifesimWorldChoreo;
  };
}
