// Which plants somebody stands beside, what they know about them, and what has been picked.
import type { Game, Id, World } from '@lifesim/engine';
import { seasonOf, worldPositionOf } from '@lifesim/mod-core-life';
import { GUIDE_HELPS, pairOf, WILD_PLANTS, type Habitat, type WildPlant } from './plants';

/** A patch or a bush somebody has picked. One nobody has touched has no entry. */
export interface Picked {
  id: string;
  /** What stood there: in another season it is another plant, and a fresh one. */
  kind: Id;
  at: number;
  /** Nothing was left. */
  all?: true;
}
export const picked = (world: World): Record<string, Picked> => (world.flags.foraged as unknown as Record<string, Picked> | undefined) ?? {};
export const patchId = (x: number, z: number): string => `${Math.round(x * 10)}:${Math.round(z * 10)}`;

/** Days until there is something to pick again. Leaving most of it is what makes the difference. */
const SOME_BACK = 3;
const ALL_BACK = 16;
export const backAfter = (p: Pick<WildPlant, 'back'> | undefined, all: boolean): number =>
  all ? (p?.back ?? ALL_BACK) : Math.min(SOME_BACK, p?.back ?? ALL_BACK);

export const plantsOf = (game: Game): readonly WildPlant[] => game.content.customRegistry<WildPlant>('wild-plants')?.all() ?? WILD_PLANTS;
export const plantOf = (game: Game, id: Id): WildPlant | undefined => plantsOf(game).find((p) => p.id === id);

/** Views say which plant someone stands beside by ids of this kind among the things in reach. */
export const plantToken = (kind: Id, x: number, z: number, habitat: Habitat): string =>
  ['plant', kind, Math.round(x * 10), Math.round(z * 10), habitat].join(':');

export interface PatchHere {
  id: string;
  plant: WildPlant;
  habitat: Habitat;
  picked?: Picked;
}
/** The wild plants within reach that are out now. */
export function patchesHere(game: Game, who: Id): PatchHere[] {
  const pos = worldPositionOf(game.world, who);
  if (pos?.room !== null) return [];
  const season = seasonOf(game.world) ?? 'summer';
  const seen = new Set<string>();
  return (pos.beside ?? []).flatMap((b) => {
    const [what, kind, x, z, habitat] = b.split(':');
    const plant = what === 'plant' ? plantOf(game, kind!) : undefined;
    const id = `${x}:${z}`;
    if (!plant?.grows[habitat as Habitat]?.includes(season) || seen.has(id)) return [];
    seen.add(id);
    const was = picked(game.world)[id];
    return [{ id, plant, habitat: habitat as Habitat, ...(was?.kind === plant.id ? { picked: was } : {}) }];
  });
}

type Book = Record<Id, number>;
/** What someone has learned to recognise, and how many times they have picked it. */
export const plantBook = (world: World, who: Id): Book => (world.characters[who]?.flags.plantBook as unknown as Book | undefined) ?? {};
const carries = (game: Game, who: Id, tag: string): boolean =>
  Object.entries(game.char(who).inventory).some(([id, n]) => n > 0 && !!game.content.items.get(id)?.tags.includes(tag));

/** How far someone's eye for plants goes, with a book in hand if they have one. */
export const eyeFor = (game: Game, who: Id): number => game.stat(who, 'skill.foraging') + (carries(game, who, 'field-guide') ? GUIDE_HELPS : 0);
export function knows(game: Game, who: Id, p: WildPlant): boolean {
  if (!p.hard || plantBook(game.world, who)[p.id]) return true;
  return eyeFor(game, who) >= p.hard;
}
/** Two that look alike, when someone can't tell them apart. */
export function unsureOf(game: Game, who: Id, p: WildPlant): { good: WildPlant; bad: WildPlant } | null {
  const pair = pairOf(plantsOf(game), p);
  if (!pair || !game.content.items.has(unsureItem(pair.good.id)) || game.option<boolean>('foraging.mistakes') === false) return null;
  return knows(game, who, pair.good) && knows(game, who, pair.bad) ? null : pair;
}
/** What someone would call it. */
export function calledBy(game: Game, who: Id, p: WildPlant): string {
  const pair = unsureOf(game, who, p);
  if (pair) return `what might be ${pair.good.label.toLowerCase()}`;
  return knows(game, who, p) ? p.label.replace(/^(?!St )./, (c) => c.toLowerCase()) : p.seen;
}
/** An armful of either, until somebody who knows has gone through it. */
export const unsureItem = (good: Id): Id => `unsure.${good}`;

/** How much of what someone carries is the real thing. */
export type Mixed = Record<Id, { good: number; bad: number }>;
export const mixedOf = (world: World, who: Id): Mixed => (world.characters[who]?.flags.unsurePlants as unknown as Mixed | undefined) ?? {};
