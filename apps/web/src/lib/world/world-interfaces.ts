/**
 * Modular world interfaces enabling future streamed outdoor neighborhoods (`ExteriorMap`),
 * road networks, and drivable vehicles to plug directly into `WorldController` without rewrites.
 */

export interface WorldVec3 {
  x: number;
  y: number;
  z: number;
}

export interface WorldAABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  heightM?: number;
  /** The height it stands at, where that isn't the floor. */
  baseM?: number;
  /** Something on wheels: it gives way to other vehicles instead of standing like a wall. */
  wheels?: true;
  /** Which vehicle of the player's it is. */
  ref?: string;
  /** A pitched roof: where it starts, how much it rises to the ridge, and whether that runs along z. */
  roof?: { from: number; rise: number; across: boolean };
  /** A stair flight or single sloped roof square: rises linearly from `low` to `high` above `baseM` along `to`. */
  ramp?: { to: 'n' | 'e' | 's' | 'w'; low: number; high: number };
}

export interface WorldPortal {
  id: string;
  label: string;
  /** `stairs` are walked, and lead to `targetRoomId` part of the way along. */
  kind: 'door' | 'exit' | 'travel' | 'stairs';
  x: number;
  z: number;
  radiusM: number;
  targetRoomId?: string;
  targetPlaceId?: string;
  /** stairs: a spot well along them, to walk to. */
  away?: { x: number; z: number };
  up?: boolean;
}

export interface ZoneProvider {
  readonly kind: 'interior' | 'exterior' | 'vehicle';
  readonly zoneId: string;
  readonly label: string;
  readonly bounds: WorldAABB;
  readonly colliders: readonly WorldAABB[];
  readonly portals: readonly WorldPortal[];
  clampPosition(x: number, z: number, radiusM?: number): { x: number; z: number };
}

export interface ChunkCoord {
  cx: number;
  cz: number;
}

export interface ChunkStreamer {
  readonly chunkSizeM: number;
  loadedChunks(): readonly ChunkCoord[];
  ensureAround(pos: WorldVec3, radiusChunks: number): Promise<void>;
  unloadFar(pos: WorldVec3, keepRadiusChunks: number): void;
  dispose(): void;
}

export interface VehicleMount {
  readonly vehicleId: string;
  readonly kind: 'car' | 'bike' | 'scooter' | 'transit';
  readonly seatCount: number;
  readonly driverSeatIndex: number;
  getTransform(): { x: number; y: number; z: number; yawRad: number; speedMps: number };
  stepControl(throttle: number, steer: number, dtSeconds: number): void;
  mountActor(actorId: string, seatIndex?: number): boolean;
  dismountActor(actorId: string): WorldVec3 | null;
}
