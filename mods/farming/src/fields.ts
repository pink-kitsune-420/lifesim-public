// The great fields round a village. Nobody saves them: what stands in one follows from the day and which field it is,
// so every view and every player sees the same.
import type { Game, Id } from '@lifesim/engine';
import { paceOf } from './beds';

export type FieldStage = 'ploughed' | 'sprouting' | 'green' | 'ripe' | 'stubble';
export interface FieldNow {
  crop: Id;
  stage: FieldStage;
  /** 0 bare to 1 full-grown. */
  growth: number;
}

/** Days from one ploughing to the next. */
const ROUND = 28;
/** A new life begins with the corn knee-high and turning. */
const START = 13;
const CORN: readonly Id[] = ['barley', 'wheat', 'oats', 'barley'];

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
};

/** What stands in a field today. Fields of one place ripen within a few days of each other. */
export function fieldNow(game: Game, field: string): FieldNow {
  const pace = paceOf(game);
  const day = Math.floor(game.world.time / 1440) / pace + START - (hash(field) % 4);
  const at = ((day % ROUND) + ROUND) % ROUND;
  const crop = CORN[hash(`${field}|${Math.floor(day / ROUND)}`) % CORN.length]!;
  if (at < 3) return { crop, stage: 'ploughed', growth: 0 };
  if (at < 18) {
    const growth = Math.round(((at - 2) / 16) * 20) / 20;
    return { crop, stage: growth < 0.25 ? 'sprouting' : 'green', growth };
  }
  return at < 25 ? { crop, stage: 'ripe', growth: 1 } : { crop, stage: 'stubble', growth: 0 };
}

export type FieldWork = 'sowing' | 'weeding' | 'harvest' | 'gleaning';
/** What a farm needs hands for today. */
export function fieldWork(game: Game, place: Id): FieldWork {
  const { stage } = fieldNow(game, place);
  return stage === 'ploughed' ? 'sowing' : stage === 'ripe' ? 'harvest' : stage === 'stubble' ? 'gleaning' : 'weeding';
}
