import { ageIdOf, crewWorks, houseBox, housesOf, stageOf, toCome, tradeIn, type House } from '@lifesim/bundled';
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
  const b = houseBox(h);
  const digs = next.kind === 'piece' && next.piece.kind === 'footing';
  const work = digs ? 'gardening' : 'hammering';
  const turn = Math.floor(game.world.time / 60);
  const age = ageIdOf(game.world);
  if (age === 'automated' || age === 'starfaring') {
    return [{ x: b.cx - 1.2, z: b.maxZ + 2.4, yaw: Math.PI, motion: 'hammering' }];
  }
  // A step along the wall every hour, never past its ends.
  const along = (n: number, long: number) => ((((turn + n) % 3) - 1) * Math.max(0.5, long - 2)) / 3;
  return [
    digs ? { x: b.cx - b.w / 4, z: b.maxZ + 0.9, yaw: Math.PI, motion: work } : { x: b.minX + 1, z: b.maxZ + 3.3, yaw: Math.PI, motion: 'sawing' },
    { x: b.cx + b.w / 4 + along(0, b.w / 2), z: b.maxZ + 0.8, yaw: Math.PI, motion: work },
    { x: b.maxX + 0.8, z: b.cz + along(1, b.d), yaw: -Math.PI / 2, motion: work },
  ];
}
export function crewHere(game: Game | null | undefined, ctrl: WorldController): WorldActorState[] {
  if (!game || !ctrl.isOutside || !game.content.isLoaded('building') || !crewWorks(game)) return [];
  const me = ctrl.getPlayer();
  const roomId = ctrl.getZone().room.id;
  return Object.values(housesOf(game.world))
    .filter((h) => {
      if (!h.crew) return false;
      const b = houseBox(h);
      return Math.hypot(b.cx - me.x, b.cz - me.z) < SIGHT;
    })
    .flatMap((h) => {
      const next = toCome(game, h)[0];
      if (!next) return [];
      const doing = `working on ${stageOf(next)}`;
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
