import {
  currentRoomOf,
  currentSpotOf,
  enterRoom,
  enterSpot,
  floorplanOfPlace,
  npcLocationOf,
  roomsOfPlace,
  spotsOfRoom,
  type FloorplanRoom,
} from '@lifesim/bundled';
import type { Game, Place, RoomDef, RoomSpotDef } from '@lifesim/engine';
import { garmentSpace, roomDimensions, type GarmentSpace } from '../garment-space';
import { planCarryPath, roomObstacles } from '../garment-route';
import type { WorldAABB, WorldPortal, ZoneProvider } from './world-interfaces';

export type WorldPosture = 'stand' | 'sit' | 'lie' | 'kneel';
export type WorldLocomotion = 'idle' | 'walk' | 'run';

export interface WorldActorState {
  id: string;
  name: string;
  kind: 'player' | 'npc' | 'companion' | 'peer';
  roomId: string;
  spotId?: string;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  posture: WorldPosture;
  locomotion: WorldLocomotion;
  wearMode: string;
  pronouns?: string;
  vx?: number;
  vz?: number;
  speedMps?: number;
  forwardSpeedMps?: number;
  strafeSpeedMps?: number;
  angularVelRadPerSec?: number;
  distanceDeltaM?: number;
}

export interface WorldMoveInput {
  moveX?: number;
  moveZ?: number;
  sprint?: boolean;
  /** Optional camera look yaw (world rad) used when `strafeMode` is enabled (first-person POV). */
  facingYawRad?: number;
  /** Keep body aligned to `facingYawRad` and strafe/backpedal instead of turning into travel vector. */
  strafeMode?: boolean;
}

export function stepShortestAngleYaw(currentYaw: number, targetYaw: number, maxDeltaRad: number): { yawRad: number; deltaRad: number } {
  const twoPi = Math.PI * 2;
  let diff = (targetYaw - currentYaw) % twoPi;
  if (diff > Math.PI) diff -= twoPi;
  else if (diff < -Math.PI) diff += twoPi;
  const step = Math.max(-maxDeltaRad, Math.min(maxDeltaRad, diff));
  return { yawRad: currentYaw + step, deltaRad: step };
}

export interface InteriorZone extends ZoneProvider {
  readonly room: RoomDef;
  readonly space: GarmentSpace;
  readonly spots: readonly { spot: RoomSpotDef; x: number; z: number }[];
}

function clamp(n: number, lo: number, hi: number): number {
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo;
}

export function postureFromSpot(spot: RoomSpotDef | undefined): WorldPosture {
  if (!spot) return 'stand';
  if (spot.posture === 'sit') return 'sit';
  if (spot.posture === 'lie') return 'lie';
  return 'stand';
}

/** Project a RoomDef + FloorplanRoom into a bounded walkable meter-space InteriorZone. */
export function buildInteriorZone(place: Place, room: RoomDef, fpRoom?: FloorplanRoom): InteriorZone {
  const spots = spotsOfRoom(room);
  const aspect = fpRoom ? clamp(fpRoom.w / Math.max(40, fpRoom.h), 0.85, 1.65) : 1.25;
  const dims = roomDimensions(aspect);
  const space = garmentSpace(room.name, room.kind, aspect, [], undefined, { width: Math.max(4.4, dims.width), depth: Math.max(3.8, dims.depth) }) ?? {
    name: room.name,
    kind: room.kind,
    width: Math.max(4.4, dims.width),
    depth: Math.max(3.8, dims.depth),
    anchors: [],
    furniture: [],
  };

  const bounds: WorldAABB = {
    minX: -space.width / 2,
    maxX: space.width / 2,
    minZ: -space.depth / 2,
    maxZ: space.depth / 2,
    heightM: 2.9,
  };

  const colliders: WorldAABB[] = roomObstacles(space).map((obs) => ({
    minX: obs.x - obs.w / 2,
    maxX: obs.x + obs.w / 2,
    minZ: obs.z - obs.d / 2,
    maxZ: obs.z + obs.d / 2,
    heightM: obs.height,
  }));

  const fp = floorplanOfPlace(place);
  const portals: WorldPortal[] = [];
  if (fp) {
    for (const r of fp.rooms) {
      for (const door of r.doors) {
        if (door.a !== room.id && door.b !== room.id) continue;
        const targetRoomId = door.a === room.id ? door.b : door.a;
        const targetRoom = roomsOfPlace(place).find((rm) => rm.id === targetRoomId);
        const sourceFp = fp.rooms.find((fr) => fr.room.id === room.id);
        const rx = sourceFp ? clamp((door.x - sourceFp.x) / Math.max(1, sourceFp.w), 0.06, 0.94) : 0.92;
        const rz = sourceFp ? clamp((door.y - sourceFp.y) / Math.max(1, sourceFp.h), 0.06, 0.94) : 0.5;
        portals.push({
          id: `door:${room.id}->${targetRoomId}`,
          label: `To ${targetRoom?.name ?? targetRoomId}`,
          kind: 'door',
          x: (rx - 0.5) * (space.width - 0.55),
          z: (rz - 0.5) * (space.depth - 0.55),
          radiusM: 0.68,
          targetRoomId,
        });
      }
    }
    if (fp.entrance.roomId === room.id) {
      const sourceFp = fp.rooms.find((fr) => fr.room.id === room.id);
      const rx = sourceFp ? clamp((fp.entrance.x - sourceFp.x) / Math.max(1, sourceFp.w), 0.1, 0.9) : 0.25;
      const rz = sourceFp ? clamp((fp.entrance.y - sourceFp.y) / Math.max(1, sourceFp.h), 0.1, 0.96) : 0.92;
      portals.push({
        id: `exit:${place.id}`,
        label: 'Step Outside',
        kind: 'exit',
        x: (rx - 0.5) * (space.width - 0.6),
        z: (rz - 0.5) * (space.depth - 0.5),
        radiusM: 0.72,
      });
    }
  }

  const projectedSpots = spots.map((spot) => ({
    spot,
    x: clamp((spot.rx - 0.5) * (space.width - 0.9), bounds.minX + 0.48, bounds.maxX - 0.48),
    z: clamp((spot.ry - 0.5) * (space.depth - 0.9), bounds.minZ + 0.48, bounds.maxZ - 0.48),
  }));

  const clampPosition = (x: number, z: number, radiusM = 0.34): { x: number; z: number } => {
    let cx = clamp(x, bounds.minX + radiusM, bounds.maxX - radiusM);
    let cz = clamp(z, bounds.minZ + radiusM, bounds.maxZ - radiusM);
    for (const box of colliders) {
      const left = box.minX - radiusM;
      const right = box.maxX + radiusM;
      const near = box.minZ - radiusM;
      const far = box.maxZ + radiusM;
      if (cx > left && cx < right && cz > near && cz < far) {
        const dLeft = Math.abs(cx - left);
        const dRight = Math.abs(right - cx);
        const dNear = Math.abs(cz - near);
        const dFar = Math.abs(far - cz);
        const minD = Math.min(dLeft, dRight, dNear, dFar);
        if (minD === dLeft) cx = left;
        else if (minD === dRight) cx = right;
        else if (minD === dNear) cz = near;
        else cz = far;
      }
    }
    return {
      x: clamp(cx, bounds.minX + radiusM, bounds.maxX - radiusM),
      z: clamp(cz, bounds.minZ + radiusM, bounds.maxZ - radiusM),
    };
  };

  return {
    kind: 'interior',
    zoneId: `${place.id}:${room.id}`,
    label: `${place.name} · ${room.name}`,
    room,
    space,
    bounds,
    colliders,
    portals,
    spots: projectedSpots,
    clampPosition,
  };
}

export class WorldController {
  readonly game: Game;
  private zone!: InteriorZone;
  private player: WorldActorState;
  private npcs = new Map<string, WorldActorState>();
  private companions = new Map<string, WorldActorState>();
  private peers = new Map<string, WorldActorState>();
  private walkWaypoints: { x: number; z: number }[] = [];
  private portalCooldownSec = 0;

  constructor(game: Game, initialWearMode = 'clothed') {
    this.game = game;
    this.player = {
      id: game.player.id,
      name: game.player.name,
      kind: 'player',
      roomId: 'living',
      x: 0,
      y: 0,
      z: 0,
      yawRad: 0,
      posture: 'stand',
      locomotion: 'idle',
      wearMode: initialWearMode,
      pronouns: game.player.pronouns,
    };
    this.syncFromGame(true);
  }

  getZone(): InteriorZone {
    return this.zone;
  }

  getPlayer(): WorldActorState {
    return { ...this.player };
  }

  getNpcsInRoom(): WorldActorState[] {
    return [...this.npcs.values()].map((a) => ({ ...a }));
  }

  getCompanionsInRoom(): WorldActorState[] {
    return [...this.companions.values()].filter((c) => c.roomId === this.zone.room.id).map((a) => ({ ...a }));
  }

  getPeersInRoom(): WorldActorState[] {
    return [...this.peers.values()].filter((p) => p.roomId === this.zone.room.id).map((a) => ({ ...a }));
  }

  setCompanions(list: readonly WorldActorState[]): void {
    this.companions.clear();
    for (const item of list) this.companions.set(item.id, { ...item });
  }

  setPeers(list: readonly WorldActorState[]): void {
    this.peers.clear();
    for (const item of list) this.peers.set(item.id, { ...item });
  }

  setPosture(posture: WorldPosture): void {
    this.player.posture = posture;
    if (posture !== 'stand') {
      this.player.locomotion = 'idle';
      this.walkWaypoints = [];
    }
  }

  setWearMode(mode: string): void {
    this.player.wearMode = mode;
  }

  /** Synchronize the active Place, RoomDef, Spot, and live NPC positions from `session.game`. */
  syncFromGame(snapPlayerToSpot = false): void {
    const place = this.game.world.places[this.game.player.location];
    if (!place) return;
    const room = currentRoomOf(this.game, place.id) ?? roomsOfPlace(place)[0];
    if (!room) return;
    const fp = floorplanOfPlace(place);
    const fpRoom = fp?.rooms.find((r) => r.room.id === room.id);
    const roomChanged = !this.zone || this.zone.zoneId !== `${place.id}:${room.id}`;
    this.zone = buildInteriorZone(place, room, fpRoom);
    this.player.roomId = room.id;

    const curSpot = currentSpotOf(this.game, place.id);
    if (roomChanged || snapPlayerToSpot) {
      this.walkWaypoints = [];
      const spotEntry = this.zone.spots.find((s) => s.spot.id === curSpot?.id) ?? this.zone.spots[0];
      const safe = this.zone.clampPosition(spotEntry?.x ?? 0, spotEntry?.z ?? 0);
      this.player.x = safe.x;
      this.player.z = safe.z;
      this.player.spotId = spotEntry?.spot.id;
      this.player.posture = postureFromSpot(spotEntry?.spot);
      this.player.locomotion = 'idle';
    }

    this.npcs.clear();
    for (const char of Object.values(this.game.world.characters)) {
      if (char.isPlayer || char.location !== place.id) continue;
      const loc = npcLocationOf(this.game, place, char.id);
      if (!loc || loc.roomId !== room.id) continue;
      const spotEntry = this.zone.spots.find((s) => s.spot.id === loc.spotId) ?? this.zone.spots[0];
      const safe = this.zone.clampPosition((spotEntry?.x ?? 0) + 0.42, spotEntry?.z ?? 0);
      this.npcs.set(char.id, {
        id: char.id,
        name: this.game.displayName(this.game.player.id, char.id),
        kind: 'npc',
        roomId: room.id,
        spotId: loc.spotId,
        x: safe.x,
        y: 0,
        z: safe.z,
        yawRad: Math.PI,
        posture: postureFromSpot(loc.spot),
        locomotion: 'idle',
        wearMode: 'clothed',
        pronouns: char.pronouns,
      });
    }
  }

  /** Set a click/tap-to-walk destination in room meters using visibility-graph A* when available. */
  setWalkTarget(targetX: number, targetZ: number): void {
    const end = this.zone.clampPosition(targetX, targetZ);
    const plan = planCarryPath(
      this.zone.space,
      { x: this.player.x, z: this.player.z, yaw: this.player.yawRad },
      { x: end.x, z: end.z, yaw: this.player.yawRad },
    );
    this.player.posture = 'stand';
    if (plan && plan.points.length > 1) {
      this.walkWaypoints = plan.points.slice(1);
    } else {
      this.walkWaypoints = [end];
    }
  }

  /** Switch to a connected room and sync `Game` state via `enterRoom`. */
  enterRoomById(roomId: string, spotId?: string): boolean {
    const placeId = this.game.player.location;
    const ok = spotId ? enterSpot(this.game, placeId, roomId, spotId) : enterRoom(this.game, placeId, roomId);
    if (ok) {
      this.portalCooldownSec = 1.0;
      this.syncFromGame(true);
    }
    return ok;
  }

  /** Advance player physics, click-to-walk pathing, smooth turning, wall collisions, and doorway portal triggers. */
  step(dtSeconds: number, input: WorldMoveInput, onPortal?: (portal: WorldPortal) => void): { moved: boolean; portalTriggered: WorldPortal | null } {
    const dt = clamp(dtSeconds, 0, 0.1);
    if (this.portalCooldownSec > 0) this.portalCooldownSec = Math.max(0, this.portalCooldownSec - dt);

    const mx = input.moveX ?? 0;
    const mz = input.moveZ ?? 0;
    const manualMag = Math.hypot(mx, mz);

    let desiredVx = 0;
    let desiredVz = 0;
    let desiredSprint = false;
    let desiredTravelYaw: number | null = null;
    let maxTurnRate = 9.5;

    if (manualMag > 0.05) {
      this.walkWaypoints = [];
      this.player.posture = 'stand';
      desiredSprint = !!input.sprint;
      const targetSpeed = desiredSprint ? 3.4 : 1.75;
      const nx = mx / manualMag;
      const nz = mz / manualMag;
      desiredVx = nx * targetSpeed;
      desiredVz = nz * targetSpeed;
      desiredTravelYaw = Math.atan2(nx, nz);
    } else if (this.walkWaypoints.length > 0) {
      const wp = this.walkWaypoints[0]!;
      const dx = wp.x - this.player.x;
      const dz = wp.z - this.player.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.12) {
        this.walkWaypoints.shift();
      } else {
        this.player.posture = 'stand';
        desiredSprint = !!input.sprint;
        const maxSpeed = desiredSprint ? 3.2 : 1.75;
        const speed = Math.min(maxSpeed, dist / Math.max(0.016, dt));
        const nx = dx / dist;
        const nz = dz / dist;
        desiredVx = nx * speed;
        desiredVz = nz * speed;
        desiredTravelYaw = Math.atan2(nx, nz);
      }
    }

    const curVx = this.player.vx ?? 0;
    const curVz = this.player.vz ?? 0;
    const accelAlpha = dt > 0 ? clamp(dt * 14, 0.45, 1) : 1;
    const decelAlpha = dt > 0 ? clamp(dt * 16, 0.35, 1) : 1;
    const alpha = Math.hypot(desiredVx, desiredVz) > 0.05 ? accelAlpha : decelAlpha;
    const nextVx = curVx + (desiredVx - curVx) * alpha;
    const nextVz = curVz + (desiredVz - curVz) * alpha;

    const prevX = this.player.x;
    const prevZ = this.player.z;
    let moved = false;
    let distMoved = 0;

    if (Math.hypot(nextVx, nextVz) > 0.02) {
      const next = this.zone.clampPosition(prevX + nextVx * dt, prevZ + nextVz * dt);
      distMoved = Math.hypot(next.x - prevX, next.z - prevZ);
      moved = distMoved > 1e-4;
      this.player.x = next.x;
      this.player.z = next.z;
    }

    const actualVx = dt > 1e-4 ? (this.player.x - prevX) / dt : 0;
    const actualVz = dt > 1e-4 ? (this.player.z - prevZ) / dt : 0;
    const actualSpeed = moved ? Math.hypot(actualVx, actualVz) : 0;

    this.player.vx = actualSpeed > 0.02 ? actualVx : 0;
    this.player.vz = actualSpeed > 0.02 ? actualVz : 0;
    this.player.speedMps = actualSpeed;
    this.player.distanceDeltaM = distMoved;

    // Facing / turn smoothing (POV tracks camera yaw for strafing; 3rd-person/2.5D turns smoothly into velocity)
    let yawDelta = 0;
    if (input.strafeMode && input.facingYawRad !== undefined && Number.isFinite(input.facingYawRad)) {
      maxTurnRate = 18;
      const turned = stepShortestAngleYaw(this.player.yawRad, input.facingYawRad, maxTurnRate * dt);
      this.player.yawRad = turned.yawRad;
      yawDelta = turned.deltaRad;
    } else if (desiredTravelYaw !== null && (moved || manualMag > 0.05)) {
      const turned = stepShortestAngleYaw(this.player.yawRad, desiredTravelYaw, maxTurnRate * dt);
      this.player.yawRad = turned.yawRad;
      yawDelta = turned.deltaRad;
    }
    this.player.angularVelRadPerSec = dt > 1e-4 ? yawDelta / dt : 0;

    // Decompose world velocity into character-local forward & lateral strafe speeds
    const sinY = Math.sin(this.player.yawRad);
    const cosY = Math.cos(this.player.yawRad);
    this.player.forwardSpeedMps = actualVx * sinY + actualVz * cosY;
    this.player.strafeSpeedMps = -(actualVx * cosY - actualVz * sinY);

    if (!moved && manualMag <= 0.05 && this.walkWaypoints.length === 0) {
      this.player.locomotion = 'idle';
    } else if (!moved) {
      this.player.locomotion = 'idle';
    } else {
      this.player.locomotion = desiredSprint || actualSpeed > 2.25 ? 'run' : 'walk';
    }

    let portalTriggered: WorldPortal | null = null;
    if (this.portalCooldownSec <= 0 && moved) {
      for (const portal of this.zone.portals) {
        if (Math.hypot(this.player.x - portal.x, this.player.z - portal.z) <= portal.radiusM) {
          portalTriggered = portal;
          this.portalCooldownSec = 1.25;
          if (portal.kind === 'door' && portal.targetRoomId) {
            this.enterRoomById(portal.targetRoomId);
          }
          onPortal?.(portal);
          break;
        }
      }
    }

    return { moved, portalTriggered };
  }
}
