import { isAdultHooksAllowed } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import type { Rig3DInstance } from '../../lib/rig3d';
import {
  applyChoreographyToRigs,
  listActivityGraphs,
  stanceToBodyLoop,
  worldChoreographySession,
  type ChoreographyParticipant,
  type ProjectedChoreographyActor2D,
} from '../../lib/rig3d/choreography';
import type { BodyAnimationId } from '../../lib/rig3d/rig3d-types';
import type { WorldController } from '../../lib/world/world-controller';
import type { WorldAABB } from '../../lib/world/world-interfaces';
import { roomMeterToSideScreen, type WorldStageActor } from './world-stage-state';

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
    origin: [player.x, 0, player.z],
    roomId: player.roomId,
  });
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
  if (!worldChoreographySession.active || worldChoreographySession.roomId !== roomId) return false;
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

export interface WorldSideActorRenderItem {
  actor: WorldStageActor;
  sx: number;
  sy: number;
  figureH: number;
  yawDeg: number;
  bodyLoop: BodyAnimationId;
  projected: ProjectedChoreographyActor2D | null;
}

/**
 * Resolve depth-sorted 2D Side-Scroller actor placement, blending any active
 * `worldChoreographySession` participants through `projectChoreographyTo2D`.
 */
export function resolveWorldStage2DSideActors(
  snapActors: readonly WorldStageActor[],
  bounds: WorldAABB,
  cw: number,
  ch: number,
  cameraX: number,
  dtSeconds: number,
  roomId: string,
): WorldSideActorRenderItem[] {
  let byActorId = new Map<string, ProjectedChoreographyActor2D>();
  if (worldChoreographySession.active && worldChoreographySession.roomId === roomId) {
    const solved = worldChoreographySession.tick(dtSeconds);
    if (solved) {
      const originPos = roomMeterToSideScreen(worldChoreographySession.origin[0], worldChoreographySession.origin[2], bounds, cw, ch, cameraX);
      const baseH = Math.min(ch * 0.56, Math.max(96, ch * 0.48)) * originPos.depthScale;
      const proj = worldChoreographySession.project2D({
        stageWidth: cw,
        stageHeight: ch,
        originX: originPos.sx,
        groundY: originPos.sy,
        baseFigureHeightPx: baseH,
        pixelsPerMetre: baseH / 1.72,
      });
      if (proj) {
        for (const pa of proj.actors) {
          byActorId.set(pa.actorId, pa);
        }
      }
    }
  }

  const items: WorldSideActorRenderItem[] = snapActors.map((actor) => {
    const p = byActorId.get(actor.id) ?? null;
    if (p) {
      return {
        actor,
        sx: p.screenX,
        sy: p.groundY,
        figureH: p.figureHeightPx,
        yawDeg: p.yawDeg,
        bodyLoop: p.bodyLoop,
        projected: p,
      };
    }
    const pos = roomMeterToSideScreen(actor.x, actor.z, bounds, cw, ch, cameraX);
    const figureH = Math.min(ch * 0.56, Math.max(96, ch * 0.48)) * pos.depthScale;
    const yawDeg = actor.locomotion === 'idle' && Math.abs(Math.sin(actor.yawRad)) < 0.2 ? 12 : actor.facing > 0 ? 74 : -74;
    return {
      actor,
      sx: pos.sx,
      sy: pos.sy,
      figureH,
      yawDeg,
      bodyLoop: actor.bodyLoop,
      projected: null,
    };
  });

  if (byActorId.size > 0) {
    items.sort((a, b) => {
      const za = a.projected?.depthZ ?? a.actor.z;
      const zb = b.projected?.depthZ ?? b.actor.z;
      return za - zb;
    });
  }
  return items;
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
