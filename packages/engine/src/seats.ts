// Several players in one world. Most of the game speaks of "the player" and keeps that player's own things (their
// phone, diary, bills, the talk they are in) in the world's flags. A seat keeps that true for everyone: whoever is
// being played sits in it, with their own flags out on the table, and everyone else's are put away until their turn.
// A life played alone has one seat and never needs any of this.
import type { Character, Id, Json, Memory, Place, Relation, World } from './types';

/** What someone new brings into a world that is already going. */
export interface Newcomer {
  character: Character;
  /** Their own flags. */
  flags: Record<string, Json>;
  relations: Record<Id, Record<Id, Relation>>;
  memories: Memory[];
}

/** The flags that are `who`'s own, wherever they are kept just now. For a life played alone: all of them. */
export function flagsOf(world: World, who: Id): Record<string, Json> {
  return who === world.playerId ? world.flags : (world.seats?.[who] ?? {});
}

/** Everyone who is played by somebody, here or away. */
export const playerIds = (world: World): Id[] =>
  world.seats ? [world.playerId, ...Object.keys(world.seats)].filter((id) => world.characters[id]).sort() : world.playerId ? [world.playerId] : [];
/** Whether `who` lives at a place that is theirs, alone or with others. */
export const owns = (place: Pick<Place, 'owner' | 'sharers'> | null | undefined, who: Id): boolean =>
  !!place && (place.owner === who || !!place.sharers?.includes(who));
export const isAway = (world: World, who: Id): boolean => !!world.away?.includes(who);

/** Put `who` in the player's seat. `personal` says which flags go with the person. The same way back undoes it. */
export function takeSeat(world: World, who: Id, personal: ReadonlySet<string>): void {
  const from = world.playerId;
  if (from === who || !world.characters[who]) return;
  const seats = (world.seats ??= {});
  const kept: Record<string, Json> = {};
  for (const key of Object.keys(world.flags))
    if (personal.has(key)) {
      kept[key] = world.flags[key]!;
      delete world.flags[key];
    }
  seats[from] = kept;
  Object.assign(world.flags, seats[who]);
  delete seats[who];
  world.playerId = who;
}
