// Whether there is water somewhere, whether it is fit to drink, and whether the drains take it away again. Whoever runs
// the pipes writes it down here; homes, shops and every view ask here and nowhere else. In a world nobody has said
// anything about, taps run and drains drain.

import { playerIds, type Game, type Id, type ModApi, type World } from '@lifesim/engine';
import { isStormy } from './grounds';
import { waterOnGround } from './slippery';

export interface PipeTrouble {
  since: number;
  /** Why, as it reads after "There is no water: ". */
  why: string;
  until?: number;
  /** The sewers under it are full to the top, not just stuck somewhere. */
  full?: true;
}
export interface Taps {
  /** Districts with nothing in the pipes. */
  dry: Record<Id, PipeTrouble>;
  /** Districts told to boil it first. */
  foul: Record<Id, PipeTrouble>;
  /** Districts whose drains come up instead of going down. */
  backed: Record<Id, PipeTrouble>;
  /** Places whose own pipes have frozen, and since when. */
  frozen: Record<Id, number>;
  /** Litres standing in jugs, tubs and barrels, by place. Kept water is always fit to drink. */
  kept: Record<Id, number>;
  /** Districts with no pipes at all, and where the water comes from there: `well`, `pump`, `stream`. */
  carried: Record<Id, string>;
}
/** The most a home has room for. */
export const KEPT_MOST = 120;

const NONE: Taps = { dry: {}, foul: {}, backed: {}, frozen: {}, kept: {}, carried: {} };
export const tapsOf = (world: World): Taps => (world.flags.taps as unknown as Taps | undefined) ?? NONE;
const districtOf = (world: World, place: Id): Id => world.places[place]?.district ?? '';

/** Whether a place gets its water by the bucket. */
export const carriedTo = (world: World, place: Id): string | null =>
  tapsOf(world).carried[districtOf(world, place)] ?? (world.places[place]?.tags.includes('no-pipes') ? 'stream' : null);
/** Why nothing comes out of the tap, or null when it does. */
export function dryAt(world: World, place: Id): string | null {
  const t = tapsOf(world);
  if (place in t.frozen) return 'The pipes have frozen.';
  const cut = t.dry[districtOf(world, place)];
  return cut ? `The taps are dry: ${cut.why}.` : null;
}
export const foulAt = (world: World, place: Id): PipeTrouble | null => tapsOf(world).foul[districtOf(world, place)] ?? null;
export const backedAt = (world: World, place: Id): PipeTrouble | null => tapsOf(world).backed[districtOf(world, place)] ?? null;
/** Why nobody should go down into the sewers under a district now, or null. */
export function sewersFull(world: World, district: Id): string | null {
  if (tapsOf(world).backed[district]?.full) return 'It is full to the top rung down there.';
  return isStormy(world) && waterOnGround(world) >= 0.4 ? 'With this rain, it is a river down there.' : null;
}
export const keptAt = (world: World, place: Id): number => tapsOf(world).kept[place] ?? 0;

/** Whether what is used there comes out of a jug: carried in, or put by while the taps are dry. */
export function fromJugs(world: World, place: Id): boolean {
  if (dryAt(world, place)) return true;
  // Bath-houses and inns see to their own.
  return !!carriedTo(world, place) && place in tapsOf(world).kept;
}
/** Why there isn't enough water for something, or null. */
export function noWater(world: World, place: Id, litres: number): string | null {
  if (!fromJugs(world, place) || keptAt(world, place) >= litres) return null;
  const dry = dryAt(world, place);
  if (dry) return keptAt(world, place) > 0 ? `${dry} What is left in the jugs isn’t enough.` : dry;
  return 'There isn’t enough water in the house. Fetch some first.';
}
export function keepWater(game: Game, place: Id, litres: number): void {
  const next = Math.round(Math.max(0, Math.min(KEPT_MOST, litres)) * 10) / 10;
  if (next !== tapsOf(game.world).kept[place]) game.emit('world.taps', { kept: { [place]: next } });
}
/** Take what something needs out of the jugs, where that is where it comes from. */
export function useWater(game: Game, place: Id, litres: number): void {
  if (fromJugs(game.world, place)) keepWater(game, place, keptAt(game.world, place) - litres);
}

/** An action that takes water, and how much when it has to come out of a jug. */
export interface UsesWater {
  id: Id;
  litres: number;
  /** It ends up in the drain. */
  drains?: true;
}
export const USES_WATER: readonly UsesWater[] = [
  { id: 'core-life.shower', litres: 12, drains: true },
  { id: 'core-life.freshen-up', litres: 3 },
  { id: 'core-life.shave', litres: 2 },
  { id: 'core-life.wash-dishes', litres: 6, drains: true },
  { id: 'core-life.cook', litres: 3 },
  { id: 'core-life.drink-water', litres: 1 },
  { id: 'core-life.brew-coffee', litres: 1 },
];
export const DRAINS_UP = 'The drain is coming up, not going down.';
/** Why somebody can't do something for want of water or a drain, or null. */
export function waterStops(game: Game, action: Id, place: Id): string | null {
  const use = game.content.customRegistry<UsesWater>('uses-water')?.get(action);
  if (!use) return null;
  return noWater(game.world, place, use.litres) ?? (use.drains && backedAt(game.world, place) ? DRAINS_UP : null);
}

export function registerTaps(api: ModApi): void {
  const uses = api.defineRegistry<UsesWater>('uses-water');
  for (const u of USES_WATER) uses.add(u);
  api.event<Partial<Omit<Taps, 'frozen'>> & { frozen?: Record<Id, number | null> }>({
    id: 'world.taps',
    noise: true,
    reduce(world, d) {
      const was = tapsOf(world);
      const frozen = { ...was.frozen };
      for (const [id, at] of Object.entries(d.frozen ?? {})) {
        if (at === null) delete frozen[id];
        else frozen[id] = at;
      }
      world.flags.taps = {
        dry: d.dry ?? was.dry,
        foul: d.foul ?? was.foul,
        backed: d.backed ?? was.backed,
        carried: d.carried ?? was.carried,
        kept: { ...was.kept, ...d.kept },
        frozen,
      } as never;
    },
  });
  api.gate({ id: 'core-life.water', check: (ctx, o) => waterStops(ctx.game, o.actionId, ctx.place.id) ?? true });
  api.on('activity.set', (ev, game) => {
    const { who, activity } = ev.data as { who: Id; activity: { action: Id } | null };
    if (!activity || !playerIds(game.world).includes(who)) return;
    const use = game.content.customRegistry<UsesWater>('uses-water')?.get(activity.action);
    if (use) useWater(game, game.char(who).location, use.litres);
  });
}
