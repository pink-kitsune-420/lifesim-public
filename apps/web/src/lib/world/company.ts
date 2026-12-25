import { AFLOAT, isSwimming, isUnder } from './in-water';
import { spread } from './crowding';
import { worldMultiplayer } from './multiplayer-client';
import { worldPositionOf } from '@lifesim/bundled';
import { session } from '../session.svelte';
import type { WorldActorState, WorldController } from './world-controller';

/** The room other players know this spot by. Streets are shared by everyone whose town is the same. */
export function sharedRoomId(ctrl: WorldController): string {
  if (ctrl.isOutside) return `street:${ctrl.getOpenWorld().townId}`;
  // Where everyone lives in the same world, a kitchen is somebody's kitchen.
  return worldMultiplayer.life ? ctrl.getZone().zoneId : ctrl.getZone().room.id;
}

/** Someone who went on in words alone tells nobody where they stand: go by where they are in the world. */
function isStillHere(ctrl: WorldController, who?: string): boolean {
  const world = session.game?.world;
  return !who || !world || ctrl.isOutside || world.characters[who]?.location === world.characters[world.playerId]?.location;
}

/** Tell the others where we are. Call every frame; the client decides how often to send. */
export function shareWhereabouts(ctrl: WorldController): void {
  if (!worldMultiplayer.connected) return;
  const { x, y, z, yawRad, posture, locomotion, wearMode, motion } = ctrl.getPlayer();
  // In open space, below the ship is as good a place to be as above it.
  const up = ctrl.weightless ? y : Math.max(0, y - ctrl.groundAt(x, z));
  worldMultiplayer.sendTransform({ roomId: sharedRoomId(ctrl), outdoors: ctrl.isOutside, x, z, up, yawRad, posture, locomotion, wearMode, motion });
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

/** Other players and the host's companions in the same room or on the same street. */
export function companyHere(ctrl: WorldController): WorldActorState[] {
  if (!worldMultiplayer.connected) return [];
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
  // In a world of their own, everyone is somewhere: whoever plays on in words is where they last stood.
  const world = worldMultiplayer.life && session.game?.world;
  const walking = new Set([...worldMultiplayer.peers.values()].filter((p) => p.roomId === here).map((p) => p.who));
  const still = world
    ? session.game!.players().flatMap((who) => {
        const pos = who !== world.playerId && !walking.has(who) && worldPositionOf(world, who);
        if (!pos || (pos.room === null) !== ctrl.isOutside || (pos.room !== null && `${pos.place}:${pos.room}` !== here)) return [];
        const { name } = world.characters[who]!;
        return [
          actor(
            'peer',
            { id: who, name, x: pos.x, z: pos.z, yawRad: pos.yaw, posture: 'stand' },
            { locomotion: 'idle', wearMode: 'clothed', up: pos.up, ...(pos.loose ? { motion: 'drifting' } : {}) },
          ),
        ];
      })
    : [];
  return apart(ctrl, [
    ...still,
    ...worldMultiplayer.companions.filter((c) => c.roomId === here).map((c) => actor('companion', c, { locomotion: 'walk', wearMode: 'clothed' })),
    ...[...worldMultiplayer.peers.values()]
      .filter((p) => !p.hidden && p.roomId === here && isStillHere(ctrl, p.who))
      .map((p) => actor('peer', { ...p, id: p.who ?? p.id }, { locomotion: p.locomotion, wearMode: p.wearMode, motion: p.motion, up: p.up })),
  ]);
}
