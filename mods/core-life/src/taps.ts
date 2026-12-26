// Whether there is water somewhere, whether it is fit to drink, and whether the drains take it away again. Whoever runs
// the pipes writes it down here; homes, shops and every view ask here and nowhere else. In a world nobody has said
// anything about, taps run and drains drain.

import { playerIds, type Game, type Id, type ModApi, type World } from '@lifesim/engine';
import { gasEraOf, hasGas } from './gas';
import { isStormy } from './grounds';
import { hasPower } from './mains';
import { waterOnGround } from './slippery';

export interface PipeTrouble {
  since: number;
  /** Why, as it reads after "There is no water: ". */
  why: string;
  until?: number;
  /** The sewers under it are full to the top, not just stuck somewhere. */
  full?: true;
}
export interface HotWaterInfo {
  hot: boolean;
  source: 'gas-boiler' | 'electric-heater' | 'wood-range' | 'none';
  why?: string;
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
  /** Individual buildings whose supply pipe/riser is burst or cut off. */
  placeDry?: Record<Id, PipeTrouble>;
  /** Individual buildings whose sewer lateral is blocked (backs up only that building). */
  placeBacked?: Record<Id, PipeTrouble>;
  /** Individual buildings with a hot water / boiler outage. */
  hotOff?: Record<Id, PipeTrouble>;
  /** Individual buildings whose water stopcock has been shut off by hand. */
  stopcockOff?: Record<Id, true>;
}
/** The most a home has room for. */
export const KEPT_MOST = 120;

const NONE: Taps = { dry: {}, foul: {}, backed: {}, frozen: {}, kept: {}, carried: {} };
export const tapsOf = (world: World): Taps => (world.flags.taps as unknown as Taps | undefined) ?? NONE;
const districtOf = (world: World, place: Id): Id => world.places[place]?.district ?? '';

/** Whether a place gets its water by the bucket. */
export const carriedTo = (world: World, place: Id): string | null =>
  tapsOf(world).carried[districtOf(world, place)] ?? (world.places[place]?.tags.includes('no-pipes') ? 'stream' : null);
/** Whether a building's own water stopcock is turned off. */
export const isStopcockOff = (world: World, place: Id): boolean => !!tapsOf(world).stopcockOff?.[place];
/** Why nothing comes out of the tap, or null when it does. */
export function dryAt(world: World, place: Id): string | null {
  const t = tapsOf(world);
  if (t.stopcockOff?.[place]) return 'The building stopcock is turned off.';
  if (place in t.frozen) return 'The pipes have frozen.';
  const local = t.placeDry?.[place];
  if (local) return `The taps are dry: ${local.why}.`;
  const cut = t.dry[districtOf(world, place)];
  return cut ? `The taps are dry: ${cut.why}.` : null;
}
export const foulAt = (world: World, place: Id): PipeTrouble | null => tapsOf(world).foul[districtOf(world, place)] ?? null;
export const lateralBackedAt = (world: World, place: Id): PipeTrouble | null => tapsOf(world).placeBacked?.[place] ?? null;
export const backedAt = (world: World, place: Id): PipeTrouble | null =>
  tapsOf(world).placeBacked?.[place] ?? tapsOf(world).backed[districtOf(world, place)] ?? null;
/** Hot water status for a building: gas boiler (if served by a gas net), electric heater, or wood range. */
export function hotWaterAt(world: World, place: Id): HotWaterInfo {
  const p = world.places[place];
  if (p?.tags.includes('no-pipes')) return { hot: false, source: 'none', why: 'No plumbing installed.' };
  if (carriedTo(world, place)) return { hot: false, source: 'wood-range', why: 'Water must be heated over the hearth.' };
  const dry = dryAt(world, place);
  if (dry) return { hot: false, source: 'none', why: dry };
  const localHotOff = tapsOf(world).hotOff?.[place];
  if (localHotOff) return { hot: false, source: 'gas-boiler', why: localHotOff.why };
  const district = districtOf(world, place);
  const gasNet = world.flags.gasNet as { nets?: Record<Id, { districts?: Id[]; inside?: true }> } | undefined;
  const hasGasNet = !!district && Object.values(gasNet?.nets ?? {}).some((n) => !!n.districts?.includes(district));
  if (hasGasNet) {
    if (!hasGas(world, place)) return { hot: false, source: 'gas-boiler', why: 'The gas boiler has no gas.' };
    if (gasEraOf(world) !== 'coal-gas' && !hasPower(world, place))
      return { hot: false, source: 'gas-boiler', why: 'The boiler has no power for ignition.' };
    return { hot: true, source: 'gas-boiler' };
  }
  if (!hasPower(world, place)) return { hot: false, source: 'electric-heater', why: 'The water heater has no power.' };
  return { hot: true, source: 'electric-heater' };
}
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
  api.event<
    Partial<Omit<Taps, 'frozen' | 'placeDry' | 'placeBacked' | 'hotOff' | 'stopcockOff'>> & {
      frozen?: Record<Id, number | null>;
      placeDry?: Record<Id, PipeTrouble | null>;
      placeBacked?: Record<Id, PipeTrouble | null>;
      hotOff?: Record<Id, PipeTrouble | null>;
      stopcockOff?: Record<Id, true | null>;
    }
  >({
    id: 'world.taps',
    noise: true,
    reduce(world, d) {
      const was = tapsOf(world);
      const mergeNullable = <T>(base: Record<Id, T> | undefined, patch: Record<Id, T | null> | undefined): Record<Id, T> => {
        const next = { ...(base ?? {}) };
        for (const [id, val] of Object.entries(patch ?? {})) {
          if (val === null) delete next[id];
          else next[id] = val;
        }
        return next;
      };
      const frozen = mergeNullable(was.frozen, d.frozen);
      const placeDry = d.placeDry ? mergeNullable(was.placeDry, d.placeDry) : was.placeDry;
      const placeBacked = d.placeBacked ? mergeNullable(was.placeBacked, d.placeBacked) : was.placeBacked;
      const hotOff = d.hotOff ? mergeNullable(was.hotOff, d.hotOff) : was.hotOff;
      const stopcockOff = d.stopcockOff ? mergeNullable(was.stopcockOff, d.stopcockOff) : was.stopcockOff;
      world.flags.taps = {
        dry: d.dry ?? was.dry,
        foul: d.foul ?? was.foul,
        backed: d.backed ?? was.backed,
        carried: d.carried ?? was.carried,
        kept: { ...was.kept, ...d.kept },
        frozen,
        ...(placeDry && Object.keys(placeDry).length ? { placeDry } : {}),
        ...(placeBacked && Object.keys(placeBacked).length ? { placeBacked } : {}),
        ...(hotOff && Object.keys(hotOff).length ? { hotOff } : {}),
        ...(stopcockOff && Object.keys(stopcockOff).length ? { stopcockOff } : {}),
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
