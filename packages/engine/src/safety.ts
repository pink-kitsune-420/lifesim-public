// The engine's hard content guard. No romantic action or romantic relationship change, may involve
// anyone under 18. It lives here, not in a mod, so no mod can turn it off: actions and stats marked `romantic`
// (or in the 'Romance' category) are filtered by the engine, and the mark survives overrides and patches.

import type { ActionDef, StatDef } from './defs';
import type { Id, World } from './types';

export const ADULT_AGE = 18;

/**
 * LifeSim is an adults-only sim: every character in the world, in every edition, is 18 or older.
 * Throws when a character's age is missing, not a number, or under 18. Nothing is half-added.
 */
export function assertAdultCharacter(c: { name?: string; id?: string; age?: unknown } | undefined): void {
  const age = c?.age;
  if (typeof age === 'number' && Number.isFinite(age) && age >= ADULT_AGE) return;
  const who = c?.name || c?.id || 'A character';
  throw new Error(`LifeSim only allows adult characters (18+). "${who}" has age ${String(age)}.`);
}

/** Throws if any character in the world is not a confirmed adult. */
export function assertAdultWorld(world: Pick<World, 'characters'>): void {
  for (const c of Object.values(world.characters ?? {})) assertAdultCharacter(c);
}

export const isRomanticAction = (def: Pick<ActionDef, 'romantic' | 'category'>): boolean => !!def.romantic || def.category === 'Romance';

export function isMinor(world: World, id: Id): boolean {
  const c = world.characters[id];
  // Unknown age counts as a minor: the guard fails closed.
  return !c || !(c.age >= ADULT_AGE);
}

/** Romance between two characters is possible only if both are adults. */
export const romanceAllowed = (world: World, a: Id, b: Id): boolean => !isMinor(world, a) && !isMinor(world, b);

/** Keep the romantic mark when a definition is replaced or patched. */
export function keepRomantic<T extends ActionDef | StatDef>(prev: T | undefined, next: T): T {
  const wasRomantic = prev ? ('perform' in prev ? isRomanticAction(prev as ActionDef) : !!prev.romantic) : false;
  return wasRomantic && !next.romantic ? { ...next, romantic: true } : next;
}
