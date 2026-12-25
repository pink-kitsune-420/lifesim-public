// Beds of soil: what grows in each, and how a day of weather and care changes it. A bed is one saved record that
// changes once a day and when somebody works on it.
import type { Game, Id, World } from '@lifesim/engine';
import { worldPositionOf } from '@lifesim/mod-core-life';
import type { CropKind } from './crops';

export interface Bed {
  /** The place it belongs to and its number there. */
  id: string;
  crop?: Id;
  /** 0 when sown, 1 when ripe. */
  growth: number;
  /** Each 0 to 100. */
  water: number;
  weeds: number;
  health: number;
  /** Who sowed it. */
  by?: Id;
  /** Days it has stood ripe. */
  ripe?: number;
  dead?: true;
}

/** A place with beds anyone may work. Cottages and farms have some without being listed. */
export interface GrowingPlace {
  /** The place. */
  id: Id;
  beds: number;
  /** The part of a harvest that goes to whoever's land it is. */
  share?: number;
  /** Crops whose seed is to be had in this world; everything when left out. */
  crops?: readonly Id[];
}

/** What part of a harvest a farm keeps for the use of its land. */
const FARM_SHARE = 1 / 3;
const BY_TAG: readonly [string, number][] = [
  ['farm', 8],
  ['cottage', 4],
];

export const PACES: Record<string, number> = { story: 1, slow: 3, real: 8 };
/** How many times longer than the shortest everything takes to grow in this world. */
export const paceOf = (game: Game): number => PACES[String(game.option('farming.pace'))] ?? 1;

export const crops = (game: Game) => game.content.customRegistry<CropKind>('crops');
export const cropOf = (game: Game, bed: Pick<Bed, 'crop'>): CropKind | undefined => (bed.crop ? crops(game)?.get(bed.crop) : undefined);
export const savedBeds = (world: World) => (world.flags.beds as unknown as Record<string, Bed> | undefined) ?? {};
const fresh = (id: string): Bed => ({ id, growth: 0, water: 40, weeds: 0, health: 100 });
export const placeOfBed = (id: string): Id => id.slice(0, id.lastIndexOf('#'));

export function growingPlace(game: Game, place: Id): GrowingPlace | null {
  const p = game.world.places[place];
  if (!p) return null;
  const listed = game.content.customRegistry<GrowingPlace>('growing-places')?.get(place);
  if (listed) return listed;
  const n = BY_TAG.find(([tag]) => p.tags.includes(tag))?.[1];
  return n ? { id: place, beds: n, ...(p.tags.includes('farm') ? { share: FARM_SHARE } : {}) } : null;
}

export function bedsAt(game: Game, place: Id): Bed[] {
  const saved = savedBeds(game.world);
  return Array.from({ length: growingPlace(game, place)?.beds ?? 0 }, (_, n) => saved[`${place}#${n}`] ?? fresh(`${place}#${n}`));
}

/** Whether someone may work here: at somebody else's home they may not. */
const welcome = (game: Game, who: Id, place: Id): boolean => {
  const p = game.world.places[place]!;
  return !p.tags.includes('home') || game.char(who).homeId === place;
};

/** The beds someone can reach: beside them in a view that knows where everyone stands, or all of the place's. */
export function bedsHere(game: Game, who: Id): Bed[] {
  const pos = who === game.world.playerId ? worldPositionOf(game.world) : null;
  const here = game.char(who).location;
  if (pos?.room === null) {
    const near = (pos.beside ?? []).filter((id) => id.includes('#') && welcome(game, who, placeOfBed(id)));
    return near.flatMap((id) => bedsAt(game, placeOfBed(id)).find((b) => b.id === id) ?? []);
  }
  return welcome(game, who, here) ? bedsAt(game, here) : [];
}

const raining = (game: Game) => (game.world.flags.weather as { id?: string } | undefined)?.id === 'rain';
/** How wet the soil is now: rain sees to it. */
export const waterIn = (game: Game, bed: Bed): number => (raining(game) ? 100 : bed.water);

export type BedState = 'empty' | 'dead' | 'ripe' | 'dry' | 'weedy' | 'growing';
/** What a bed most wants, for prompts and colours. */
export function bedState(game: Game, bed: Bed): BedState {
  if (!bed.crop) return 'empty';
  if (bed.dead) return 'dead';
  if (bed.growth >= 1) return 'ripe';
  if (waterIn(game, bed) < 35) return 'dry';
  return bed.weeds > 45 ? 'weedy' : 'growing';
}

/** Days until it can be picked, if it is looked after. */
export function daysLeft(game: Game, bed: Bed): number {
  const crop = cropOf(game, bed);
  return crop ? Math.max(0, Math.ceil((1 - bed.growth) * crop.days * paceOf(game) - 1e-6)) : 0;
}

const clamp = (n: number) => Math.max(0, Math.min(100, n));
const tidy = (n: number, k = 10) => Math.round(n * k) / k;
const DRIES: Record<string, number> = { hot: 1.6, sunny: 1.25, cloudy: 0.85, cold: 0.6, snow: 0.4, rain: 0.35 };

/** A bed after one more day of this weather. */
export function dayOn(bed: Bed, crop: CropKind, weather: string | undefined, pace: number): Bed {
  if (bed.dead) return bed;
  const wet = weather === 'rain' ? 100 : bed.water;
  const drink = Math.min(1, wet / 25);
  const crowded = 1 - bed.weeds * 0.006;
  const step = (drink * crowded * (weather === 'cold' ? 0.6 : weather === 'snow' ? 0.35 : 1)) / (crop.days * pace);
  const ripe = bed.growth >= 1 ? (bed.ripe ?? 0) + 1 : 0;
  const over = ripe > crop.keeps * Math.sqrt(pace);
  // A crop that takes longer is not more work: it dries out and weeds over more slowly too.
  const ease = Math.sqrt(pace);
  const hurt = (wet < 6 ? 17 : 0) + (bed.weeds > 75 ? 5 : 0) + (over ? 12 : 0);
  const health = clamp(bed.health + (hurt ? -hurt / ease : wet > 25 ? 5 : 0));
  return {
    ...bed,
    growth: tidy(Math.min(1, bed.growth + step), 1000),
    water: tidy(clamp(wet - (crop.thirst * (DRIES[weather ?? 'cloudy'] ?? 1)) / ease)),
    weeds: tidy(clamp(bed.weeds + (6 + bed.growth * 3) / ease)),
    health: tidy(health),
    ...(ripe ? { ripe } : {}),
    ...(health <= 0 ? { dead: true as const } : {}),
  };
}

/** What a bed gives if it is picked now, before anybody takes a share. */
export function yieldOf(game: Game, bed: Bed, who: Id): { item: Id; qty: number }[] {
  const crop = cropOf(game, bed);
  if (!crop) return [];
  const skill = game.stat(who, 'skill.growing');
  const care = (0.35 + 0.65 * (bed.health / 100)) * (1 - bed.weeds * 0.003) * (1 + skill * 0.005);
  return crop.yields.filter((y) => game.content.items.has(y.item)).map((y) => ({ item: y.item, qty: Math.max(1, Math.round(y.qty * care)) }));
}

export const saveBeds = (game: Game, beds: Bed[]): void => {
  if (beds.length) game.emit('farming.beds', { beds });
};
export const emptied = (bed: Bed): Bed => ({ ...fresh(bed.id), water: bed.water, weeds: 0 });
