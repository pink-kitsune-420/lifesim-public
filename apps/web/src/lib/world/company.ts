import { worldMultiplayer } from './multiplayer-client';
import type { WorldActorState, WorldController } from './world-controller';

/** The room other players know this spot by. Streets are shared by everyone whose town is the same. */
export function sharedRoomId(ctrl: WorldController): string {
  return ctrl.isOutside ? `street:${ctrl.getOpenWorld().townId}` : ctrl.getZone().room.id;
}

/** Tell the others where we are. Call every frame; the client decides how often to send. */
export function shareWhereabouts(ctrl: WorldController): void {
  if (!worldMultiplayer.connected) return;
  const { x, z, yawRad, posture, locomotion, wearMode, motion } = ctrl.getPlayer();
  worldMultiplayer.sendTransform({ roomId: sharedRoomId(ctrl), outdoors: ctrl.isOutside, x, z, yawRad, posture, locomotion, wearMode, motion });
}

/** Other players and the host's companions in the same room or on the same street. */
export function companyHere(ctrl: WorldController): WorldActorState[] {
  if (!worldMultiplayer.connected) return [];
  const here = sharedRoomId(ctrl);
  const roomId = ctrl.getZone().room.id;
  const actor = (
    kind: 'companion' | 'peer',
    { id, name, x, z, yawRad, posture }: Pick<WorldActorState, 'id' | 'name' | 'x' | 'z' | 'yawRad' | 'posture'>,
    rest: Pick<WorldActorState, 'locomotion' | 'wearMode' | 'motion'>,
  ): WorldActorState => ({ id, name, kind, roomId, x, y: ctrl.groundAt(x, z), z, yawRad, posture, ...rest });
  return [
    ...worldMultiplayer.companions.filter((c) => c.roomId === here).map((c) => actor('companion', c, { locomotion: 'walk', wearMode: 'clothed' })),
    ...[...worldMultiplayer.peers.values()]
      .filter((p) => !p.hidden && p.roomId === here)
      .map((p) => actor('peer', p, { locomotion: p.locomotion, wearMode: p.wearMode, motion: p.motion })),
  ];
}
