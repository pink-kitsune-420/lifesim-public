import { crewWorks, housesOf, HOUSE_CELL, stageOf, toCome, tradeIn, type House } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import type { WorldActorState, WorldController } from './world-controller';

// Hired builders, seen at their work for as long as the game says they are at it. They are nobody in particular, so
// nothing about them is saved: anyone looking at the same house at the same hour sees the same.

const MARK = 'crew:';
export const isCrew = (id: string): boolean => id.startsWith(MARK);
/** How far off they are still drawn. */
const SIGHT = 60;

interface Post {
  x: number;
  z: number;
  yaw: number;
  motion: 'gardening' | 'hammering' | 'sawing';
}
/** Where each of them stands and what they do there. They change places through the day. */
export function postsOf(game: Game, h: House): Post[] {
  const next = toCome(game, h)[0];
  if (!next) return [];
  const [w, d] = [h.plan.w * HOUSE_CELL, h.plan.d * HOUSE_CELL];
  const digs = next.kind === 'footing';
  const work = digs ? 'gardening' : 'hammering';
  const turn = Math.floor(game.world.time / 60);
  // A step along the wall every hour, never past its ends.
  const along = (n: number, long: number) => ((((turn + n) % 3) - 1) * (long - 2)) / 3;
  return [
    digs
      ? { x: h.at.x - w / 4, z: h.at.z + d / 2 + 0.9, yaw: Math.PI, motion: work }
      : { x: h.at.x - w / 2 + 1, z: h.at.z + d / 2 + 3.3, yaw: Math.PI, motion: 'sawing' },
    { x: h.at.x + w / 4 + along(0, w / 2), z: h.at.z + d / 2 + 0.8, yaw: Math.PI, motion: work },
    { x: h.at.x + w / 2 + 0.8, z: h.at.z + along(1, d), yaw: -Math.PI / 2, motion: work },
  ];
}
export function crewHere(game: Game | null | undefined, ctrl: WorldController): WorldActorState[] {
  if (!game || !ctrl.isOutside || !game.content.isLoaded('building') || !crewWorks(game)) return [];
  const me = ctrl.getPlayer();
  const roomId = ctrl.getZone().room.id;
  return Object.values(housesOf(game.world))
    .filter((h) => h.crew && Math.hypot(h.at.x - me.x, h.at.z - me.z) < SIGHT)
    .flatMap((h) => {
      const doing = `working on ${stageOf(toCome(game, h)[0]!)}`;
      return postsOf(game, h).map(({ x, z, yaw, motion }, i) => ({
        id: `${MARK}${h.id}:${i}`,
        name: tradeIn(game.world)?.hand ?? 'Builder',
        kind: 'companion' as const,
        roomId,
        x,
        y: ctrl.groundAt(x, z),
        z,
        yawRad: yaw,
        posture: 'stand' as const,
        locomotion: 'idle' as const,
        wearMode: 'clothed',
        motion,
        doing,
      }));
    });
}
