// Written lines for things the player sees (T-901): picked with their own seeded dice, so narrating a moment never
// changes anyone's luck (the game's shared dice stay as they were).

import { say, type LineAbout } from '@lifesim/mod-core-life';
import type { Game, Id } from '@lifesim/engine';

export { diceFor, firstKey, variantsOf } from '@lifesim/mod-core-life';

/** One line of `key`, filled in, picked with dice of its own; context variants (`<key>.<tag>`) join the pool. */
export function line(game: Game, key: string, vars: Record<string, string>, salt = '', about: LineAbout = {}): string {
  return say(game, key, vars, about, salt);
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Placeholders for two people as the player knows them: {A} {a} (capitalised or not) and {a.they} {a.their} ...
 * for the first, the same with b for the second.
 */
export function pairVars(game: Game, a: Id, b: Id, viewer = game.world.playerId): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, id] of [
    ['a', a],
    ['b', b],
  ] as const) {
    const v = game.vars(id, viewer);
    const name = game.displayName(viewer, id);
    out[k] = name;
    out[k.toUpperCase()] = cap(name);
    for (const [pk, pv] of Object.entries(v)) if (pk !== 'name' && pk !== 'Name') out[`${k}.${pk}`] = pv;
  }
  return out;
}
