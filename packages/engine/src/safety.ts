// The engine's hard content guard. No romantic action or romantic relationship change, may involve
// anyone under 18. It lives here, not in a mod, so no mod can turn it off: actions and stats marked `romantic`
// (or in the 'Romance' category) are filtered by the engine, and the mark survives overrides and patches.

import type { ActionDef, StatDef } from './defs';
import type { Id, World } from './types';

export const ADULT_AGE = 18;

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
