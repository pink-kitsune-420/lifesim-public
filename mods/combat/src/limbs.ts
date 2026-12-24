// Losing a hand or a foot. It is a change to the body like any other the character has, so every view that can draw a
// residual limb already does, and it stays that way until something in the world can give it back.
import type { Game, Id } from '@lifesim/engine';

export type Limb = 'leftForearm' | 'rightForearm' | 'leftLowerLeg' | 'rightLowerLeg';
const LIMBS: readonly Limb[] = ['leftForearm', 'rightForearm', 'leftLowerLeg', 'rightLowerLeg'];
export const LIMB_NAMES: Record<Limb, string> = {
  leftForearm: 'left hand',
  rightForearm: 'right hand',
  leftLowerLeg: 'left foot',
  rightLowerLeg: 'right foot',
};

type Look = Partial<Record<Limb, string>>;
const lookOf = (game: Game, who: Id) => game.world.characters[who]?.flags.visualLook as Look | undefined;
export const missing = (game: Game, who: Id): Limb[] => {
  const look = lookOf(game, who);
  return look ? LIMBS.filter((l) => look[l] === 'residual') : [];
};
export const handsOf = (game: Game, who: Id): number => 2 - missing(game, who).filter((l) => l.endsWith('Forearm')).length;
export const feetOf = (game: Game, who: Id): number => 2 - missing(game, who).filter((l) => l.endsWith('Leg')).length;

const set = (game: Game, who: Id, limb: Limb, value: string) =>
  game.setFlag(who, 'visualLook', { ...(game.char(who).flags.visualLook as object | undefined), [limb]: value } as never);

/** The limb a blow to this part of the body could take, or null. `roll` picks the side. */
export function limbAt(game: Game, who: Id, zone: string, roll: number): Limb | null {
  const pair: readonly Limb[] = ['forearms', 'biceps'].includes(zone)
    ? ['leftForearm', 'rightForearm']
    : ['calves', 'quads'].includes(zone)
      ? ['leftLowerLeg', 'rightLowerLeg']
      : [];
  const gone = missing(game, who);
  const left = pair.filter((l) => !gone.includes(l));
  return left[Math.floor(roll * left.length)] ?? null;
}
export const takeLimb = (game: Game, who: Id, limb: Limb): void => set(game, who, limb, 'residual');
/** Whole again: a healer's art, where a world has one. */
export const giveLimb = (game: Game, who: Id, limb: Limb): void => set(game, who, limb, 'none');
