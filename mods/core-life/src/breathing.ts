// What there is to breathe out of doors, and who needs help with it. Most ground has air like anybody's. On some it is
// thin, and in open space there is none. A mask, a suit, built lungs or a battery instead of lungs each only have to say
// what they are good for.

import type { Game, Id, ModApi, World } from '@lifesim/engine';
import { runsOnCharge } from './biology-profiles';
import { groundAt, type Ground } from './grounds';
import { worldPositionOf } from './street';

export type BadAir = 'thin' | 'none';
/** Something that lets a character do without good air. Register more with `api.registry<AirSupply>('air-supplies')`. */
export interface AirSupply {
  id: string;
  /** What does it: "A breather". */
  label: string;
  /** The worst it is any good for. */
  copes: BadAir;
  has(game: Game, who: Id): boolean;
}
/** Items somebody carries that do it: `air:thin`, or `air:none` for a whole suit. */
const TAG = 'air:';
export const SHORT_OF_BREATH = 'short-of-breath';

/** Whether somebody is out under the sky, rather than behind a door that keeps the air in. */
function outOfDoors(world: World, who: Id): boolean {
  const place = world.places[world.characters[who]?.location ?? ''];
  if (place?.tags.includes('depressurized')) return true;
  if (worldPositionOf(world, who)?.sealed) return false;
  if (who === world.playerId && worldPositionOf(world)?.room === null) return true;
  return !!place && !place.rooms?.length;
}

/** What is wrong with the air on a ground, or null when nothing is. */
export const badAirOf = (ground: Ground | null): BadAir | null => (ground?.air === 'thin' || ground?.air === 'none' ? ground.air : null);
/** What is wrong with the air where somebody stands, or null when they can breathe it. */
export const airAround = (game: Game, who: Id): BadAir | null =>
  outOfDoors(game.world, who) ? badAirOf(groundAt(game.world, game.world.characters[who]?.location)) : null;

/** What lets `who` manage in air like this, or null. */
export function airSupplyOf(game: Game, who: Id, air: BadAir): Pick<AirSupply, 'id' | 'label'> | null {
  const c = game.world.characters[who];
  const enough = (copes: string) => air === 'thin' || copes === 'none';
  const born = groundAt(game.world, c?.location)?.natives;
  const kind = (c?.flags.visualLook as { speciesModel?: string } | undefined)?.speciesModel;
  if (air === 'thin' && kind && born?.includes(kind)) return { id: 'native', label: 'Made for this air' };
  const own = game.content
    .customRegistry<AirSupply>('air-supplies')
    ?.all()
    .find((s) => enough(s.copes) && s.has(game, who));
  if (own) return own;
  for (const [id, n] of Object.entries(c?.inventory ?? {})) {
    const item = n > 0 ? game.content.items.get(id) : undefined;
    if (item?.tags?.some((t) => t.startsWith(TAG) && enough(t.slice(TAG.length)))) return { id, label: item.label };
  }
  return null;
}

/** Whether there is nothing at all outside a place: no air, and nothing to stand on. */
export function overNothing(world: World, place?: Id): boolean {
  const ground = groundAt(world, place);
  return !!ground?.adrift && ground.air === 'none';
}

/** Something else that can keep somebody where they are: a lock, a promise. Mods add theirs to `ways-out`. */
export interface WayOut {
  id: Id;
  /** Why this person can't leave this place just now, or null. */
  shut(game: Game, who: Id, place: Id): string | null;
  /** Whether nobody can just walk up to them, either. */
  alone?(game: Game, who: Id): boolean;
}
export const nobodyComesUpTo = (game: Game, who: Id): boolean =>
  !!game.content
    .customRegistry<WayOut>('ways-out')
    ?.all()
    .some((w) => w.alone?.(game, who));

/** Why somebody can't go out of the door of a place, or null. */
export const whyNoWayOut = (game: Game, who: Id, place = game.world.characters[who]?.location): string | null => {
  for (const w of (place && game.content.customRegistry<WayOut>('ways-out')?.all()) || []) {
    const no = w.shut(game, who, place!);
    if (no) return no;
  }
  return overNothing(game.world, place) && !airSupplyOf(game, who, 'none')
    ? 'There is nothing outside to step on to, and nothing to breathe. You need a suit.'
    : null;
};

export function registerBreathing(api: ModApi): void {
  api.defineRegistry<WayOut>('ways-out');
  api.defineRegistry<AirSupply>('air-supplies').add({
    id: 'charge',
    label: 'Nothing to breathe with, and no need to',
    copes: 'none',
    has: (game, who) => runsOnCharge(game, who),
  });
  api.condition({
    id: SHORT_OF_BREATH,
    label: 'Short of breath',
    description: 'There isn’t enough air here. Everything takes twice as long and feels like the top of the stairs.',
    tone: 'bad',
    category: 'physical',
    drains: { 'need.energy': 9, 'need.fun': 4 },
    remedyHint: 'Go indoors, or wear something that helps you breathe.',
  });
  api.system({
    id: 'core-life.air',
    run(game) {
      for (const who of game.players()) breathe(game, who);
    },
  });
}

function breathe(game: Game, who: Id): void {
  // Nobody has to ask on ordinary ground.
  const air = badAirOf(groundAt(game.world, game.char(who).location));
  if (!air) return;
  if (!airAround(game, who) || airSupplyOf(game, who, air)) return game.removeCondition(who, SHORT_OF_BREATH);
  const fresh = !game.hasCondition(who, SHORT_OF_BREATH);
  game.addCondition(who, SHORT_OF_BREATH, 1);
  if (fresh)
    game.as(who, () =>
      game.narrate('The air is thin. You breathe in, and it feels like half a breath. Get indoors, or find something to breathe with.', 'warn'),
    );
}
