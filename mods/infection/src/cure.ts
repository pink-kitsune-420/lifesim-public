// The way out of it: samples, long nights at a bench, and at last something that works. Shared by everyone in the world.
import type { Game, Id } from '@lifesim/engine';

export const MEDICINE = 'skill.medicine';
export interface CureWork {
  /** 0 to 100. */
  done: number;
  /** When it was found. */
  found?: number;
}
export const cureOf = (game: Game): CureWork => (game.world.flags.cureWork as unknown as CureWork | undefined) ?? { done: 0 };
export const cureFound = (game: Game): boolean => cureOf(game).found !== undefined;

/** What a session and one sample add. */
export const stepWorth = (game: Game, who: Id): number => 5 + Math.round(game.stat(who, MEDICINE) * 0.09);

const HEARD: readonly (readonly [at: number, text: string])[] = [
  [20, 'You can see it now, under the glass: small, patient, and the same in every sample.'],
  [45, 'Something in the third dish slows it down. You write the number on the back of your hand so as not to lose it.'],
  [70, 'It stops. Then it starts again. But it stopped.'],
  [100, 'You check it four times, because you want it too much. It works. It works.'],
];

/** One session. Returns what there was to say about it. */
export function workOnCure(game: Game, who: Id): string {
  const was = cureOf(game).done;
  const done = Math.min(100, was + stepWorth(game, who));
  game.emit('infection.cure', { work: { done, ...(done >= 100 ? { found: game.world.time } : {}) } });
  if (done >= 100) game.remember(who, [], 'Found the cure.', { kind: 'life', salience: 10 });
  return HEARD.find(([at]) => was < at && done >= at)?.[1] ?? 'Hours of small dishes and smaller differences. You know a little more than you did.';
}
