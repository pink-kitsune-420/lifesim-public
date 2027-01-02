import { AFLOAT, isSwimming, isUnder } from './in-water';
import { spread } from './crowding';
import { crewHere } from './house-crew';
import { worldMultiplayer } from './multiplayer-client';
import { droneKind, droneOf, spaceOf, vehiclesOf, worldPositionOf } from '@lifesim/bundled';
import { session } from '../session.svelte';
import { onDeckToWorld } from './decks';
import { rideLookKey, rideLookSummary, rideSpecFromLook, rideSpecOf } from './street-things';
import { RIDES, type RideSpec } from './vehicles';
import { rideHeight, type OthersRide, type WorldActorState, type WorldController } from './world-controller';

/** The room other players know this spot by. Streets are shared by everyone whose town is the same. */
export function sharedRoomId(ctrl: WorldController): string {
  // Out in space, those near another world are a long way off.
  const { space } = ctrl;
  if (space) return `space:${ctrl.getOpenWorld().townId}:${space.near}${space.until === undefined ? '' : `:${space.to}:${space.until}`}`;
  if (ctrl.isOutside) return `street:${ctrl.getOpenWorld().townId}`;
  // Where everyone lives in the same world, a kitchen is somebody's kitchen.
  return worldMultiplayer.life ? ctrl.getZone().zoneId : ctrl.getZone().room.id;
}

/** Someone who went on in words alone tells nobody where they stand: go by where they are in the world. */
function isStillHere(ctrl: WorldController, who?: string): boolean {
  const world = session.game?.world;
  return !who || !world || ctrl.isOutside || world.characters[who]?.location === world.characters[world.playerId]?.location;
}

/**
 * How long a boat stays where it was once its owner falls silent. The street goes by another name as soon as its town plan is
 * first saved, and for a moment some have heard and others have not.
 */
const GRACE_MS = 3000;
interface Followed {
  x: number;
  z: number;
  yaw: number;
  /** How high, for what flies. */
  y?: number;
}
/** Word of where something is comes a dozen times a second; between those it glides on. */
const followed = new Map<string, Followed & { speed: number; heard: number }>();
let lookedAt = 0;
/** Seconds since the frame before. */
let frame = 0;
function follow(key: string, to: Followed, dt: number, now: number) {
  let at = followed.get(key);
  // Just come into view, or suddenly somewhere else.
  if (!at || now - at.heard > GRACE_MS || Math.hypot(to.x - at.x, to.z - at.z) > 12) followed.set(key, (at = { ...to, speed: 0, heard: now }));
  const k = 1 - Math.exp(-dt * 9);
  const [dx, dz] = [(to.x - at.x) * k, (to.z - at.z) * k];
  const turn = Math.atan2(Math.sin(to.yaw - at.yaw), Math.cos(to.yaw - at.yaw)) * k;
  at.y = to.y === undefined ? undefined : (at.y ?? to.y) + (to.y - (at.y ?? to.y)) * k;
  Object.assign(at, { x: at.x + dx, z: at.z + dz, yaw: at.yaw + turn, speed: dt > 0 ? Math.hypot(dx, dz) / dt : at.speed, heard: now });
  return at;
}
const lost = new Map<string, OthersRide>();

/** Which character flies what the player is a guest aboard of, where everyone lives in the same world. */
export function pilotOf(ctrl: WorldController): string | null {
  const host = ctrl.getRide()?.guestOf;
  if (!host || !worldMultiplayer.life) return null;
  // Gone on to another world a moment before us, they are out of earshot: go by who it was.
  const who = worldMultiplayer.peers.get(host)?.who;
  if (who) flownBy = { host, who };
  return flownBy.host === host ? flownBy.who : null;
}
let flownBy = { host: '', who: '' };

/** What the other players here ride, moved on by one frame. */
function ridesHere(ctrl: WorldController, dt: number, now: number): OthersRide[] {
  if (!ctrl.isOutside) return [];
  const here = sharedRoomId(ctrl);
  const out: OthersRide[] = [];
  const add = (id: string, name: string, mode: string, to: Followed, open: boolean, specOverride?: RideSpec, lookKey?: string) => {
    const spec = specOverride ?? RIDES[mode];
    if (!spec) return;
    const { x, z, y, yaw, speed } = follow(`ride:${id}`, to, dt, now);
    // Its engine runs while somebody is aboard it.
    const flies = spec.air ? { ...(y === undefined ? {} : { y }), spin: open || y !== undefined ? 1 : 0 } : {};
    const ride = { id, name, spec, state: { x, z, yawRad: yaw, speed, ...flies }, open, ...(lookKey ? { lookKey } : {}) };
    out.push(ride);
    if (open) lost.set(id, ride);
  };
  // Whoever has taken us along is still with us, though they were told first where that is.
  const host = pilotOf(ctrl) && ctrl.getRide()!.guestOf;
  const heard = new Set<string>();
  const game = session.game;
  for (const p of worldMultiplayer.peers.values()) {
    if ((p.roomId !== here && p.id !== host) || !isStillHere(ctrl, p.who)) continue;
    heard.add(p.id);
    if (p.hidden || !p.ride) lost.delete(p.id);
    else {
      // Resolve custom look from the shared life's ridden vehicle if present, else from the synced ride.look packet.
      const ownedRidden = worldMultiplayer.life && game && p.who ? vehiclesOf(game, p.who).find((v) => v.riding) : undefined;
      const specOverride =
        (ownedRidden && game ? rideSpecOf(game, ownedRidden) : null) ??
        (p.ride.look ? rideSpecFromLook(p.ride.mode, p.ride.look) : null) ??
        undefined;
      const lk =
        ownedRidden && game
          ? rideLookKey(p.ride.mode, rideLookSummary(game, ownedRidden))
          : p.ride.look
            ? rideLookKey(p.ride.mode, p.ride.look)
            : undefined;
      add(p.id, p.name, p.ride.mode, p.ride, true, specOverride, lk);
    }
  }
  for (const [id, ride] of lost) {
    if (heard.has(id)) continue;
    if (now - (followed.get(`ride:${id}`)?.heard ?? 0) > GRACE_MS) lost.delete(id);
    else out.push({ ...ride, state: { ...ride.state, speed: 0 } });
  }
  for (const { id, name, pos } of stillHere(ctrl)) {
    if (!pos.ride) continue;
    const ownedRidden = game ? vehiclesOf(game, id).find((v) => v.riding) : undefined;
    const specOverride = (ownedRidden && game ? rideSpecOf(game, ownedRidden) : null) ?? undefined;
    const lk = ownedRidden && game ? rideLookKey(pos.ride, rideLookSummary(game, ownedRidden)) : undefined;
    add(id, name, pos.ride, { ...pos, ...(pos.up ? { y: ctrl.groundAt(pos.x, pos.z) + pos.up } : {}) }, false, specOverride, lk);
  }
  for (const [key, at] of followed) if (now - at.heard > 2 * GRACE_MS) followed.delete(key);
  return out;
}

/** And what they have sent out. */
function dronesHere(ctrl: WorldController, dt: number, now: number) {
  const game = session.game;
  if (!game || !ctrl.isOutside) return [];
  const here = sharedRoomId(ctrl);
  return [...worldMultiplayer.peers.values()].flatMap((p) => {
    const kind = p.drone && droneKind(game, p.drone.kind);
    if (!p.drone || !kind || p.hidden || p.roomId !== here || !isStillHere(ctrl, p.who)) return [];
    const { x, z, y = p.drone.y, yaw } = follow(`drone:${p.id}`, p.drone, dt, now);
    return [{ id: p.id, look: kind.look, x, y, z, yaw, loaded: p.drone.loaded }];
  });
}

/** In a world of their own, everyone is somewhere: whoever plays on in words is where they last stood. */
function stillHere(ctrl: WorldController) {
  const world = worldMultiplayer.life && session.game?.world;
  if (!world) return [];
  const here = sharedRoomId(ctrl);
  const onStreet = (room: string) => ctrl.isOutside && /^(street|space):/.test(room);
  const walking = new Set([...worldMultiplayer.peers.values()].filter((p) => p.roomId === here || onStreet(p.roomId)).map((p) => p.who));
  return session.game!.players().flatMap((id) => {
    const pos = id !== world.playerId && !walking.has(id) && worldPositionOf(world, id);
    if (pos && spaceOf(world, id)?.near !== spaceOf(world, world.playerId)?.near) return [];
    if (!pos || (pos.room === null) !== ctrl.isOutside || (pos.room !== null && `${pos.place}:${pos.room}` !== here)) return [];
    return [{ id, name: world.characters[id]!.name, pos }];
  });
}

/** Tell the others where we are, and hear where they and their boats have got to. Call every frame; the client decides how often to send. */
export function shareWhereabouts(ctrl: WorldController): void {
  const now = performance.now();
  const dt = Math.min(0.1, Math.max(0, (now - lookedAt) / 1000));
  lookedAt = now;
  frame = dt;
  if (!worldMultiplayer.connected) {
    if (ctrl.getOthersRides().length) ctrl.setOthersRides([]);
    ctrl.setOthersDrones([]);
    return;
  }
  ctrl.setOthersRides(ridesHere(ctrl, dt, now));
  ctrl.setOthersDrones(dronesHere(ctrl, dt, now));
  const drone = ctrl.getDrone();
  const sent =
    drone && session.game
      ? {
          drone: {
            kind: drone.kind.id,
            x: drone.x,
            y: drone.y,
            z: drone.z,
            yaw: drone.yaw % (Math.PI * 2),
            loaded: !!droneOf(session.game.world)?.load,
          },
        }
      : {};
  const { x, y, z, yawRad, posture, locomotion, wearMode, motion, physicalHeightM, ducking } = ctrl.getPlayer();
  const held = ctrl.getHeldSummary();
  // In open space, below the ship is as good a place to be as above it.
  const up = ctrl.weightless ? y : Math.max(0, y - ctrl.groundAt(x, z));
  const heightMm = physicalHeightM !== undefined && Math.abs(physicalHeightM - 1.7) >= 0.01 ? Math.round(physicalHeightM * 1000) : undefined;
  worldMultiplayer.sendTransform({
    roomId: sharedRoomId(ctrl),
    outdoors: ctrl.isOutside,
    x,
    z,
    up,
    ...(heightMm !== undefined ? { heightMm } : {}),
    ...(ducking ? { duck: true } : {}),
    yawRad,
    posture,
    locomotion,
    wearMode,
    motion,
    ...(held ? { held } : {}),
    ...riding(ctrl),
    ...sent,
  });
}
function riding(ctrl: WorldController) {
  const ride = ctrl.getRide();
  if (!ride) return {};
  const { x, y, z, yawRad } = ride.state;
  const at = ctrl.getPlayer().rides?.at;
  const game = session.game;
  const own = !ride.guestOf && game ? vehiclesOf(game, game.player.id).find((v) => v.riding) : undefined;
  const look = own && game ? rideLookSummary(game, own) : undefined;
  return {
    ...(ride.guestOf
      ? {}
      : { ride: { mode: ride.spec.mode, x, z, yaw: yawRad % (Math.PI * 2), ...(y === undefined ? {} : { y }), ...(look ? { look } : {}) } }),
    ...(at ? { aboard: { of: ride.guestOf ?? '', x: at.x, z: at.z, yaw: at.yaw % (Math.PI * 2) } } : {}),
  };
}

function apart(ctrl: WorldController, others: WorldActorState[]): WorldActorState[] {
  const { id, x, z, y } = ctrl.getPlayer();
  // Someone on the roof above is in nobody's way.
  spread(
    { id, x, z },
    others.filter((o) => Math.abs(o.y - y) < 1),
  );
  return others;
}

/** Other players and the host's companions in the same room or on the same street, and whoever is at work on a house there. */
export function companyHere(ctrl: WorldController): WorldActorState[] {
  const crew = crewHere(session.game, ctrl);
  if (!worldMultiplayer.connected) return crew;
  const here = sharedRoomId(ctrl);
  const roomId = ctrl.getZone().room.id;
  const actor = (
    kind: 'companion' | 'peer',
    { id, name, x, z, yawRad, posture }: Pick<WorldActorState, 'id' | 'name' | 'x' | 'z' | 'yawRad' | 'posture'>,
    { up = 0, ...rest }: Pick<WorldActorState, 'locomotion' | 'wearMode' | 'motion'> & { up?: number },
  ): WorldActorState => {
    const wet = isSwimming(rest) && ctrl.isOutside;
    return {
      id,
      name,
      kind,
      roomId,
      x,
      y: ctrl.groundAt(x, z) + (isUnder(rest) ? Math.min(-AFLOAT, up) : wet ? -AFLOAT : up),
      ...(wet ? { water: ctrl.groundAt(x, z) } : {}),
      z,
      yawRad,
      posture,
      ...rest,
      ...(up > 0.05 && rest.motion !== 'drifting' ? { floorY: ctrl.groundAt(x, z) } : {}),
    };
  };
  const now = performance.now();
  const rides = new Map(ctrl.getOthersRides().map((r) => [r.id, r]));
  const mine = ctrl.getRide();
  /** On what they ride, wherever that has got to; null for whoever is out of sight in a car. */
  const seatedOn = (who: WorldActorState, id: string, aboard: (Followed & { of: string }) | undefined): WorldActorState | null => {
    const own = !!aboard && aboard.of === worldMultiplayer.selfId;
    const ride = own ? mine : rides.get(aboard?.of || id);
    if (!ride) return who;
    const { spec, state } = ride;
    if (spec.seatY === null) return null;
    const floorY = rideHeight(state, (x, z) => ctrl.groundAt(x, z)) + (spec.deck?.y ?? 0);
    if (!spec.deck || !aboard) {
      const { x, z, yawRad } = state;
      return { ...who, x, z, y: floorY + spec.seatY, floorY, yawRad, water: undefined, distanceDeltaM: 0, speedMps: 0, rides: { spec } };
    }
    const was = followed.get(`aboard:${id}`);
    const from = was && { x: was.x, z: was.z };
    const { x, z, yaw, speed } = follow(`aboard:${id}`, aboard, frame, now);
    const at = { x, z, yaw };
    return {
      ...who,
      ...onDeckToWorld(state, at),
      y: floorY,
      floorY,
      yawRad: state.yawRad + yaw,
      water: undefined,
      distanceDeltaM: from ? Math.hypot(x - from.x, z - from.z) : 0,
      speedMps: speed,
      rides: { spec, at },
    };
  };
  const still = stillHere(ctrl).flatMap(({ id, name, pos }) => {
    const { x, z, yaw: yawRad, up, loose, aboard } = pos;
    const who = actor(
      'peer',
      { id, name, x, z, yawRad, posture: 'stand' },
      { locomotion: 'idle', wearMode: 'clothed', up, ...(loose ? { motion: 'drifting' } : {}) },
    );
    return (pos.ride && seatedOn(who, id, aboard && { of: '', ...aboard })) || (pos.ride ? [] : who);
  });
  return apart(ctrl, [
    ...crew,
    ...still,
    ...worldMultiplayer.companions.filter((c) => c.roomId === here).map((c) => actor('companion', c, { locomotion: 'walk', wearMode: 'clothed' })),
    ...[...worldMultiplayer.peers.values()]
      .filter((p) => !p.hidden && p.roomId === here && isStillHere(ctrl, p.who))
      .flatMap((p) => {
        const who = actor(
          'peer',
          { ...p, id: p.who ?? p.id },
          {
            locomotion: p.locomotion,
            wearMode: p.wearMode,
            motion: p.motion,
            up: p.up,
            ...(typeof p.heightMm === 'number' ? { physicalHeightM: p.heightMm / 1000 } : {}),
            ...(p.duck ? { ducking: true } : {}),
          },
        );
        if (p.held) who.heldItem = p.held;
        return (p.ride || p.aboard ? seatedOn(who, p.id, p.aboard) : who) ?? [];
      }),
  ]);
}
