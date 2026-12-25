// What a group is, who is in it, and what it thinks of people and of other groups. Setting-free: worlds list theirs in
// the `factions` registry, and everything that changes in play is kept beside that, in the world's `factions` flag.
import type { Game, Id, World } from '@lifesim/engine';
import { isDead, isLost } from '@lifesim/mod-combat';
import { MONEY } from '@lifesim/mod-core-life';
import { AXES } from '@lifesim/mod-social';

export interface RankDef {
  id: Id;
  label: string;
  /** The standing it takes. */
  at?: number;
  /** Speaks for everyone. One person at a time holds a rank that leads. */
  leads?: true;
  /** May let people in and put them out. Whoever leads always may. */
  admits?: true;
  /** What the purse pays them each week, if there is anything in it. */
  pay?: number;
}

/** Something that needs doing. */
export interface FactionTask {
  id: Id;
  label: string;
  minutes: number;
  /** Place tag or place id. At the group's own place, or beside one of them, without this. */
  at?: string;
  /** Handed over: anything with this tag, or this item. */
  needs?: { tag?: string; item?: Id; n?: number; label: string };
  /** Learned a little by doing it. */
  skill?: Id;
  standing?: number;
  pay?: number;
  /** Someone else won't like it. */
  against?: Id;
  says: string;
}

/** What a sort of group is usually like: a guild, a watch, a council. */
export interface FactionKind {
  id: Id;
  label: string;
  ranks: readonly RankDef[];
  tasks?: readonly FactionTask[];
  /** People can start one of these themselves. */
  startable?: true;
}

export interface FactionDef {
  id: Id;
  name: string;
  /** In the middle of a sentence: "the castle guard". The name, without this. */
  called?: string;
  /** `called` takes a plural verb: "the castle guard think". */
  many?: boolean;
  kind: Id;
  about: string;
  colors?: { main: string; trim: string };
  /** Where they are found. */
  seat?: Id;
  /** Who is in it when a life begins, and as what. */
  members?: Readonly<Record<Id, Id>>;
  /** Lowest first. The kind's, without this. */
  ranks?: readonly RankDef[];
  /** What they think of other groups to begin with, -100 to 100. It counts both ways unless the other says otherwise. */
  toward?: Readonly<Record<Id, number>>;
  purse?: number;
  /** What members put in each week. */
  dues?: number;
  /** `asked`: those they think well enough of (`wants`). A string says why nobody can. */
  joins?: 'open' | 'asked' | { never: string };
  wants?: number;
  /** Its members don’t choose who leads it: who does. */
  vote?: { never: string };
  tasks?: readonly FactionTask[];
  /** Nobody hears of it until they are told or meet it. */
  secret?: boolean;
  /** Keeps out of worlds where it makes no sense. */
  heard?(game: Game): boolean;
}

/** What has changed since the beginning. */
export interface FactionState {
  /** What they think of people. */
  people?: Record<Id, number>;
  /** Ranks given since; null for someone who has left. */
  ranks?: Record<Id, { rank: Id; at: number } | null>;
  toward?: Record<Id, number>;
  purse?: number;
  /** The last day each person did something for them. */
  helped?: Record<Id, number>;
  /** When they last chose who leads. */
  voted?: number;
  known?: Id[];
  /** Started in play. */
  def?: FactionDef;
  ended?: boolean;
}
export type FactionStates = Record<Id, FactionState>;

export const statesOf = (world: World): FactionStates => (world.flags.factions as unknown as FactionStates | undefined) ?? {};
export const stateOf = (game: Game, id: Id): FactionState => statesOf(game.world)[id] ?? {};

export const kindsOf = (game: Game): readonly FactionKind[] => game.content.customRegistry<FactionKind>('faction-kinds')?.all() ?? [];
export const kindOfFaction = (game: Game, f: FactionDef): FactionKind | undefined => kindsOf(game).find((k) => k.id === f.kind);

/** Every group there is in this world just now. */
export function factionsOf(game: Game): FactionDef[] {
  const states = statesOf(game.world);
  const begun = (game.content.customRegistry<FactionDef>('factions')?.all() ?? []).filter((f) => f.heard?.(game) ?? true);
  return [...begun, ...Object.values(states).flatMap((s) => s.def ?? [])].filter((f) => !states[f.id]?.ended);
}
export const factionOf = (game: Game, id: Id): FactionDef | undefined => factionsOf(game).find((f) => f.id === id);

export const ranksOf = (game: Game, f: FactionDef): readonly RankDef[] => f.ranks ?? kindOfFaction(game, f)?.ranks ?? ONE_RANK;
const ONE_RANK: readonly RankDef[] = [{ id: 'member', label: 'Member' }];

/** Someone's rank in a group, or null when they aren't in it. */
export function rankOf(game: Game, f: FactionDef, who: Id): RankDef | null {
  const given = stateOf(game, f.id).ranks?.[who];
  const id = given === undefined ? f.members?.[who] : given?.rank;
  if (!id) return null;
  const ranks = ranksOf(game, f);
  return ranks.find((r) => r.id === id) ?? ranks[0]!;
}
export const memberSince = (game: Game, f: FactionDef, who: Id): number => stateOf(game, f.id).ranks?.[who]?.at ?? 0;

/** Those in it who are alive and themselves, highest first. */
export function membersOf(game: Game, f: FactionDef): { id: Id; rank: RankDef }[] {
  const ranks = ranksOf(game, f);
  const ids = new Set([...Object.keys(f.members ?? {}), ...Object.keys(stateOf(game, f.id).ranks ?? {})]);
  return [...ids]
    .flatMap((id) => {
      const c = game.world.characters[id];
      const rank = c && !isDead(c) && !isLost(c) ? rankOf(game, f, id) : null;
      return rank ? [{ id, rank }] : [];
    })
    .sort((a, b) => ranks.indexOf(b.rank) - ranks.indexOf(a.rank) || (a.id < b.id ? -1 : 1));
}
/** Who speaks for them, if anybody does. */
export const leaderOf = (game: Game, f: FactionDef): Id | undefined => membersOf(game, f).find((m) => m.rank.leads)?.id;
export const mayAdmit = (rank: RankDef | null): boolean => !!rank && (!!rank.leads || !!rank.admits);
export const groupsWith = (game: Game, who: Id): FactionDef[] => factionsOf(game).filter((f) => rankOf(game, f, who));

const clamp = (n: number) => Math.max(-100, Math.min(100, Math.round(n)));

/** What a group thinks of someone, -100 to 100. Whoever began in it began well thought of. */
export const standingOf = (game: Game, f: FactionDef, who: Id): number => stateOf(game, f.id).people?.[who] ?? (f.members?.[who] ? 50 : 0);

/** What one group thinks of another. */
export function towardOf(game: Game, a: FactionDef, b: FactionDef): number {
  if (a.id === b.id) return 100;
  return stateOf(game, a.id).toward?.[b.id] ?? a.toward?.[b.id] ?? b.toward?.[a.id] ?? 0;
}
export const FRIENDS = 40;
export const RIVALS = -40;

export const purseOf = (game: Game, f: FactionDef): number => stateOf(game, f.id).purse ?? f.purse ?? 0;
export const fillPurse = (game: Game, f: FactionDef, by: number): void => {
  if (by) game.emit('faction.purse', { faction: f.id, to: Math.max(0, Math.round((purseOf(game, f) + by) * 100) / 100) });
};

/** How a group is spoken of in the middle of a sentence, and at the start of one. */
export const called = (f: FactionDef): string => f.called ?? f.name;
export const Called = (f: FactionDef): string => called(f).replace(/^./, (c) => c.toUpperCase());
export const verb = (f: FactionDef, one: string, many: string): string => (f.many ? many : one);

const WORDS: readonly (readonly [number, string])[] = [
  [75, 'one of their own'],
  [40, 'trusted'],
  [15, 'well thought of'],
  [-15, 'nobody in particular'],
  [-40, 'not much liked'],
  [-70, 'not welcome'],
  [-101, 'an enemy'],
];
/** A number in words. */
export const standingWord = (n: number): string => WORDS.find(([from]) => n >= from)![1];
const TOWARD: readonly (readonly [number, string])[] = [
  [75, 'as good as family'],
  [FRIENDS, 'friends'],
  [15, 'on good terms'],
  [-15, 'neither here nor there'],
  [RIVALS + 1, 'wary of each other'],
  [-75, 'rivals'],
  [-101, 'at each other’s throats'],
];
export const towardWord = (n: number): string => TOWARD.find(([from]) => n >= from)![1];

/** Whether someone would have heard of them: it is no secret, or they have met it. */
export const knowsOf = (game: Game, f: FactionDef, who: Id): boolean =>
  !f.secret || !!rankOf(game, f, who) || !!stateOf(game, f.id).known?.includes(who) || stateOf(game, f.id).people?.[who] !== undefined;

/** Change what a group thinks of someone. Its friends hear, and so do its rivals. */
export function changeStanding(game: Game, f: FactionDef, who: Id, by: number, opts: { alone?: boolean } = {}): void {
  if (!by) return;
  const was = standingOf(game, f, who);
  const now = clamp(was + by);
  if (now !== was) game.emit('faction.standing', { faction: f.id, who, to: now });
  const c = game.world.characters[who];
  if (c?.isPlayer && knowsOf(game, f, who) && standingWord(was) !== standingWord(now)) {
    const up = now > was;
    game.as(who, () =>
      game.narrate(
        `${Called(f)} ${verb(f, 'thinks', 'think')} ${up ? 'better' : 'worse'} of you: ${standingWord(now)}.`,
        up ? 'good' : now <= RIVALS ? 'bad' : 'warn',
      ),
    );
  }
  // Nobody keeps someone they can’t stand.
  if (now <= RIVALS && rankOf(game, f, who) && !rankOf(game, f, who)!.leads) {
    setRank(game, f, who, null);
    if (c?.isPlayer) game.as(who, () => game.narrate(`You are not one of ${called(f)} any more. Somebody has already crossed your name out.`, 'bad'));
  }
  if (opts.alone) return;
  for (const other of factionsOf(game)) {
    if (other.id === f.id) continue;
    const t = towardOf(game, other, f);
    const share = t >= FRIENDS ? 0.35 : t <= RIVALS ? -0.25 : 0;
    const spread = Math.trunc(by * share);
    if (spread) changeStanding(game, other, who, spread, { alone: true });
  }
}

export function setRank(game: Game, f: FactionDef, who: Id, rank: Id | null): void {
  game.emit('faction.rank', { faction: f.id, who, rank, at: game.world.time });
}
export function changeToward(game: Game, a: FactionDef, b: FactionDef, by: number): void {
  const to = clamp(towardOf(game, a, b) + by);
  if (to !== towardOf(game, a, b) || to !== towardOf(game, b, a)) game.emit('faction.toward', { a: a.id, b: b.id, to });
}

/** Why someone can't join, or null when they can. */
export function whyNotJoin(game: Game, f: FactionDef, who: Id): string | null {
  if (rankOf(game, f, who)) return 'You are one of them.';
  if (typeof f.joins === 'object') return f.joins.never;
  const rival = groupsWith(game, who).find((g) => towardOf(game, f, g) <= RIVALS);
  if (rival) return `Not while you are with ${called(rival)}.`;
  const needs = f.joins === 'open' ? -14 : (f.wants ?? 15);
  if (standingOf(game, f, who) >= needs) return null;
  return f.joins === 'open' ? 'They haven’t forgotten.' : 'They don’t know you well enough yet. Lend them a hand first.';
}

/** The next rank up, if there is one that isn't a matter of choosing who leads. */
export function nextRank(game: Game, f: FactionDef, who: Id): RankDef | null {
  const ranks = ranksOf(game, f);
  const at = ranks.findIndex((r) => r.id === rankOf(game, f, who)?.id);
  const next = at >= 0 ? ranks[at + 1] : undefined;
  return next && !next.leads ? next : null;
}

/** Everybody says who they want: `who`, or the one who leads now. */
export function vote(game: Game, f: FactionDef, who: Id): { yes: number; no: number; won: boolean } {
  const leader = leaderOf(game, f);
  const liking = (by: Id, of: Id) => (game.axis(by, of, AXES.affection) + game.axis(by, of, AXES.trust)) / 2;
  let [yes, no] = [0, 0];
  for (const { id } of membersOf(game, f)) {
    if (id === who || id === leader || game.world.characters[id]!.isPlayer) continue;
    const mine = liking(id, who) + standingOf(game, f, who) * 0.6;
    // Whoever is there already has something going for them, and an empty chair doesn’t.
    const theirs = leader ? liking(id, leader) + standingOf(game, f, leader) * 0.6 + 12 : 25;
    if (mine > theirs) yes++;
    else no++;
  }
  // Those two are for themselves.
  if (leader) no++;
  yes++;
  return { yes, no, won: yes > no };
}
/** Put someone at the head of it. Whoever was steps down one. */
export function putInCharge(game: Game, f: FactionDef, who: Id): void {
  const ranks = ranksOf(game, f);
  const top = ranks.find((r) => r.leads);
  if (!top) return;
  const old = leaderOf(game, f);
  if (old && old !== who) setRank(game, f, old, ranks[Math.max(0, ranks.indexOf(top) - 1)]!.id);
  setRank(game, f, who, top.id);
}

export { MONEY };
