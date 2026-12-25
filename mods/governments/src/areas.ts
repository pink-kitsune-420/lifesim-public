// Areas and who runs them. An area is some districts, or other areas, or both: a ward in a town in a county in a state
// in a country, or a manor in a shire in a realm. Its government is a group from the factions mod. Setting-free.
import type { Game, Id, World } from '@lifesim/engine';
import { isDead, isLost } from '@lifesim/mod-combat';
import { called, factionOf, leaderOf, purseOf, type FactionDef } from '@lifesim/mod-factions';

export interface AreaDef {
  id: Id;
  name: string;
  /** What sort of area it is, in the world’s own words: “city”, “county”, “state”, “realm”. */
  level: string;
  about: string;
  /** The area this one is part of. */
  within?: Id;
  /** The districts of the world that belong straight to it. */
  districts?: readonly Id[];
  /** The group that runs it. */
  government?: Id;
  /** Who runs it when nobody you could meet does. */
  ruler?: string;
  /** Nobody runs it any more: what there is instead. */
  silent?: string;
  /** How whoever leads the government got there: everybody who lives there votes, or someone further up names them. */
  chosen?: 'vote' | 'named';
  /** The day of the first vote, counted from the beginning. */
  votes?: number;
  /** The laws it begins with, by law and choice. */
  laws?: Readonly<Record<Id, Id>>;
  /** Laws that nobody further in may change. */
  keeps?: readonly Id[];
  heard?(game: Game): boolean;
}

export interface LawChoice {
  id: Id;
  label: string;
  /** What people hear when it becomes so. */
  says: string;
  /** What people make of it, -10 to 10. */
  liked: number;
  /** What sorts of group make of it, by the group's kind. */
  minds?: Readonly<Record<Id, number>>;
  /** What it comes to: a share, a multiple. Each law says. */
  value?: number;
  /** What it takes from the purse each week. */
  costs?: number;
}
export interface LawDef {
  id: Id;
  label: string;
  about: string;
  choices: readonly LawChoice[];
  /** What it is where nobody has said anything. */
  usual: Id;
  heard?(game: Game): boolean;
}

export interface Candidate {
  who: Id;
  /** What they said they would do. */
  promise?: { law: Id; choice: Id };
  /** Hands shaken. */
  support: number;
}
export interface AreaState {
  laws?: Record<Id, Id>;
  /** When a law was last changed. */
  changed?: number;
  /** The day of the next vote. */
  next?: number;
  standing?: Candidate[];
  /** The day someone was last asked for something, by who asked. */
  asked?: Record<Id, number>;
  /** The day somebody last went round shaking hands. */
  campaigned?: Record<Id, number>;
  /** There was no money for what was promised last week. */
  broke?: boolean;
}
export type AreaStates = Record<Id, AreaState>;

/** Days from one vote to the next, and how long before it people put their names down. */
export const TERM = 28;
export const CAMPAIGN = 7;

export const areaStates = (world: World): AreaStates => (world.flags.governments as unknown as AreaStates | undefined) ?? {};
export const areaState = (game: Game, id: Id): AreaState => areaStates(game.world)[id] ?? {};

export const areasOf = (game: Game): readonly AreaDef[] =>
  (game.content.customRegistry<AreaDef>('areas')?.all() ?? []).filter((a) => a.heard?.(game) ?? true);
export const areaOf = (game: Game, id: Id): AreaDef | undefined => areasOf(game).find((a) => a.id === id);

/** The areas a place is in, from the nearest out. */
export function areasAt(game: Game, place: Id): AreaDef[] {
  const all = areasOf(game);
  const district = game.world.places[place]?.district;
  const out: AreaDef[] = [];
  for (let a = all.find((x) => !!district && x.districts?.includes(district)); a && !out.includes(a); a = all.find((x) => x.id === a!.within))
    out.push(a);
  return out;
}
/** Whether something is inside an area, however many others lie between. */
export const within = (game: Game, place: Id, area: Id): boolean => areasAt(game, place).some((a) => a.id === area);

export const governmentOf = (game: Game, a: AreaDef): FactionDef | undefined => (a.government ? factionOf(game, a.government) : undefined);
/** Whoever leads the government, if it is somebody you could meet. */
export const headOf = (game: Game, a: AreaDef): Id | undefined => {
  const f = governmentOf(game, a);
  return f && leaderOf(game, f);
};
/** Who runs it, in words. */
export const runBy = (game: Game, a: AreaDef): string => {
  const f = governmentOf(game, a);
  return f ? called(f) : (a.ruler ?? 'nobody');
};

export const lawsOf = (game: Game): readonly LawDef[] =>
  (game.content.customRegistry<LawDef>('laws')?.all() ?? []).filter((l) => l.heard?.(game) ?? true);
const chosenIn = (game: Game, a: AreaDef, law: Id): Id | undefined => areaState(game, a.id).laws?.[law] ?? a.laws?.[law];

/** Which area decides a law at a place: the furthest out that keeps it to itself, or else the nearest that says anything. */
function decider(game: Game, chain: readonly AreaDef[], law: Id): AreaDef | undefined {
  return [...chain].reverse().find((a) => a.keeps?.includes(law)) ?? chain.find((a) => !a.silent && chosenIn(game, a, law));
}
function choiceIn(game: Game, chain: readonly AreaDef[], law: LawDef): LawChoice {
  const by = decider(game, chain, law.id);
  const id = (by && !by.silent && chosenIn(game, by, law.id)) || law.usual;
  return law.choices.find((c) => c.id === id) ?? law.choices.find((c) => c.id === law.usual)!;
}
/** What a law comes to at a place, or null where there is no such law or nobody to make one. */
export function lawAt(game: Game, place: Id, law: Id): LawChoice | null {
  const def = lawsOf(game).find((l) => l.id === law);
  const chain = areasAt(game, place);
  return def && chain.some((a) => !a.silent) ? choiceIn(game, chain, def) : null;
}
const chainFrom = (game: Game, a: AreaDef): AreaDef[] => {
  const all = areasOf(game);
  const out = [a];
  for (let up = all.find((x) => x.id === a.within); up && !out.includes(up); up = all.find((x) => x.id === up!.within)) out.push(up);
  return out;
};
export const lawIn = (game: Game, a: AreaDef, law: LawDef): LawChoice => choiceIn(game, chainFrom(game, a), law);
/** Who else has the say over a law here, or null when this area does. */
export const keptBy = (game: Game, a: AreaDef, law: Id): AreaDef | null =>
  chainFrom(game, a)
    .slice(1)
    .find((up) => up.keeps?.includes(law)) ?? null;

/** Everyone grown who lives in an area. */
export const livingIn = (game: Game, a: AreaDef): Id[] =>
  Object.values(game.world.characters)
    .filter((c) => (c.age ?? 0) >= 18 && !isDead(c) && !isLost(c) && !!c.homeId && within(game, c.homeId, a.id))
    .map((c) => c.id)
    .sort();

/** How content people are with how an area is run, 0 to 100. */
export function contentIn(game: Game, a: AreaDef): number {
  const laws = lawsOf(game)
    .filter((l) => !keptBy(game, a, l.id))
    .reduce((n, l) => n + lawIn(game, a, l).liked * 2, 0);
  return Math.max(0, Math.min(100, Math.round(50 + laws - (areaState(game, a.id).broke ? 15 : 0))));
}
export const contentWord = (n: number): string =>
  n >= 75 ? 'very content' : n >= 58 ? 'content' : n >= 42 ? 'neither one thing nor the other' : n >= 25 ? 'grumbling' : 'fed up';

/** What the laws of an area cost its government each week. */
export const costsOf = (game: Game, a: AreaDef): number =>
  lawsOf(game)
    .filter((l) => !keptBy(game, a, l.id))
    .reduce((n, l) => n + (lawIn(game, a, l).costs ?? 0), 0);

export const nextVote = (game: Game, a: AreaDef): number | null =>
  a.chosen === 'vote' && a.government ? (areaState(game, a.id).next ?? a.votes ?? TERM) : null;
export { purseOf };
