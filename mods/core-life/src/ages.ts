// What people in a world know how to make. A world's age says nothing about what it looks like (that is its kit) or whether
// there is magic in it: a town can look medieval and have steam engines. Mods ask `ageOf`, `knows`, or `trackAgeOf`/`knowsTrack`,
// and never name a setting.
import type { Game, Id, ItemDef, ModApi, World } from '@lifesim/engine';
import { registerTimelines } from './timelines';

export interface TechAge {
  id: Id;
  label: string;
  /** Where it comes in the line: anything known at one age is known at every later one. */
  order: number;
  /** Roughly when that was on our Earth. */
  years: string;
  about: string;
}

export const TECH_AGES: readonly TechAge[] = [
  { id: 'primitive', label: 'Primitive', order: 0, years: 'before metal', about: 'Stone, bone, wood, hide and fire.' },
  { id: 'ancient', label: 'Ancient', order: 10, years: 'about 3000 BC to 500', about: 'Bronze, then iron. Brick, arches, roads and cranes that people walk in.' },
  { id: 'medieval', label: 'Medieval', order: 20, years: 'about 500 to 1500', about: 'Guilds, water mills, timber frames and stone vaults.' },
  { id: 'renaissance', label: 'Renaissance', order: 25, years: 'about 1500 to 1760', about: 'Brickworks, slate roofs, ashlar vaults, timber framing, printing and clockwork.' },
  { id: 'steam', label: 'First industrial', order: 30, years: 'about 1760 to 1840', about: 'Coal, steam, cast iron and the first factories.' },
  { id: 'electric', label: 'Second industrial', order: 40, years: 'about 1870 to 1914', about: 'Steel, electricity, cement, assembly lines and the telephone.' },
  { id: 'digital', label: 'Third industrial', order: 50, years: 'about 1950 to 2010', about: 'Electronics, computers, plastics and power tools.' },
  { id: 'connected', label: 'Fourth industrial', order: 60, years: 'about 2010 on', about: 'Everything talks to everything. Robots, printers and cordless tools.' },
  { id: 'automated', label: 'Automated', order: 70, years: 'not yet', about: 'Machines that build machines. Androids do the lifting.' },
  { id: 'starfaring', label: 'Starfaring', order: 80, years: 'not yet', about: 'Ships between worlds, and matter put together to order.' },
]; // prettier-ignore

/** The age of a world that doesn't say, by what it is built from. */
const BY_KIT: Record<string, Id> = {
  medieval: 'medieval',
  fey: 'medieval',
  'sci-fi': 'automated',
  station: 'starfaring',
  otherworld: 'starfaring',
  lunar: 'digital',
  martian: 'digital',
};
/** Which age a world is in: its flag `techAge`, or what its kit suggests, or the present day. */
export const ageIdOf = (world: World): Id => String(world.flags.techAge ?? BY_KIT[String(world.flags.worldKit)] ?? 'connected');
export const agesOf = (game?: Game): readonly TechAge[] => game?.content.customRegistry<TechAge>('tech-ages')?.all() ?? TECH_AGES;
export const ageNamed = (game: Game, id: Id): TechAge | undefined => agesOf(game).find((a) => a.id === id);
export const ageOrderOf = (id: Id, game?: Game): number => agesOf(game).find((a) => a.id === id)?.order ?? Infinity;
export const ageOf = (game: Game): TechAge => ageNamed(game, ageIdOf(game.world)) ?? TECH_AGES.find((a) => a.id === 'connected')!;
/** Whether people here have got as far as an age. An age nobody has heard of is never reached. */
export const knows = (game: Game, age: Id): boolean => ageOf(game).order >= (ageNamed(game, age)?.order ?? Infinity);

/** Whether a thing tagged `from:<age>` or `until:<age>` is to be had in the age a world is in. Most things say nothing. */
export function ofThisAge(game: Game, item: Pick<ItemDef, 'tags'>): boolean {
  const marked = item.tags.filter((t) => t.startsWith('from:') || t.startsWith('until:'));
  if (!marked.length) return true;
  const now = ageOf(game).order;
  return marked.every((t) => {
    const at = ageOrderOf(t.slice(t.indexOf(':') + 1), game);
    return t.startsWith('from:') ? now >= at : now <= at;
  });
}

export function registerAges(api: ModApi): void {
  const ages = api.defineRegistry<TechAge>('tech-ages');
  for (const a of TECH_AGES) ages.add(a);
  registerTimelines(api);
}

export * from './era-progression';
export * from './timelines';
