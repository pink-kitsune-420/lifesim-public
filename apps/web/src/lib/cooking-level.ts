import { skillLevel, type StatDef } from '@lifesim/engine';

export interface CookingLevelInfo {
  /** Level on the standard 0-10 skill scale derived from raw 0-100 points. */
  level: number;
  max: number;
  next: number | undefined;
  fraction: number;
  rank: string;
  /** Rounded raw skill points (0-100), used for minigame sweet-spot math. */
  points: number;
  tierLabel: 'Skilled Chef' | 'Home Cook' | 'Beginner';
}

export function cookingLevelInfo(statDef: StatDef | undefined, rawPoints: number): CookingLevelInfo {
  const points = Math.round(rawPoints);
  const info = skillLevel(statDef, rawPoints);
  return {
    level: info.level,
    max: info.max,
    next: info.next,
    fraction: info.fraction,
    rank: info.rank,
    points,
    tierLabel: points >= 40 ? 'Skilled Chef' : points >= 15 ? 'Home Cook' : 'Beginner',
  };
}
