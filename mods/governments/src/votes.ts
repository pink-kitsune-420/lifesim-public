// Choosing who runs an area: who stands, what they promise, and what everybody who lives there makes of them.
import { type Game, type Id } from '@lifesim/engine';
import { AXES } from '@lifesim/mod-social';
import { groupsWith, leaderOf, putInCharge, rankOf, setRank, standingOf } from '@lifesim/mod-factions';
import {
  areaState,
  contentIn,
  governmentOf,
  headOf,
  keptBy,
  lawIn,
  lawsOf,
  livingIn,
  TERM,
  type AreaDef,
  type Candidate,
  type LawChoice,
  type LawDef,
} from './areas';

const liking = (game: Game, by: Id, of: Id) => (game.axis(by, of, AXES.affection) + game.axis(by, of, AXES.trust)) / 2;
/** The laws an area could change, each with the choices it hasn't made. */
export const changeable = (game: Game, a: AreaDef): { law: LawDef; choice: LawChoice }[] =>
  lawsOf(game)
    .filter((l) => !keptBy(game, a, l.id))
    .flatMap((law) => law.choices.filter((c) => c.id !== lawIn(game, a, law).id).map((choice) => ({ law, choice })));

/** What somebody makes of a law: what most people do, and what those they are with would say. */
const minds = (game: Game, who: Id, c: LawChoice) => c.liked + groupsWith(game, who).reduce((n, f) => n + (c.minds?.[f.kind] ?? 0), 0);

/** Those who put their names down without you: whoever holds it, and whoever is best thought of among the rest. */
export function namesFor(game: Game, a: AreaDef): Candidate[] {
  const held = headOf(game, a);
  const voters = livingIn(game, a);
  const others = voters.filter((id) => id !== held && !game.world.characters[id]!.isPlayer);
  const f = governmentOf(game, a);
  const weight = (id: Id) => voters.reduce((n, by) => n + (by === id ? 0 : liking(game, by, id)), 0) + (f && rankOf(game, f, id) ? 60 : 0);
  const rival = [...others].sort((x, y) => weight(y) - weight(x) || (x < y ? -1 : 1))[0];
  const best = (who: Id): Candidate['promise'] => {
    const options = changeable(game, a)
      .map((o) => ({ ...o, worth: minds(game, who, o.choice) - minds(game, who, lawIn(game, a, o.law)) }))
      .sort((x, y) => y.worth - x.worth);
    return options[0] && options[0].worth > 0 ? { law: options[0].law.id, choice: options[0].choice.id } : undefined;
  };
  const list: Candidate[] = [];
  // Whoever holds it promises nothing: they have been doing it.
  if (held && !game.world.characters[held]!.isPlayer) list.push({ who: held, support: 0 });
  if (rival) {
    const promise = best(rival);
    list.push({ who: rival, support: 0, ...(promise ? { promise } : {}) });
  }
  return list;
}

/** What one voter makes of one candidate, before they change their mind on the way there. */
export function leaning(game: Game, a: AreaDef, voter: Id, c: Candidate): number {
  if (voter === c.who) return 1000;
  const f = governmentOf(game, a);
  const law = c.promise && lawsOf(game).find((l) => l.id === c.promise!.law);
  const choice = law?.choices.find((x) => x.id === c.promise!.choice);
  const shared = groupsWith(game, voter).some((g) => rankOf(game, g, c.who));
  // A group that can't stand somebody says so to everyone in it.
  const word = groupsWith(game, voter).reduce((n, g) => n + standingOf(game, g, c.who) * 0.2, 0);
  return (
    liking(game, voter, c.who) +
    c.support +
    word +
    (shared ? 8 : 0) +
    (choice ? (minds(game, voter, choice) - minds(game, voter, lawIn(game, a, law!))) * 2 : 0) +
    (f && leaderOf(game, f) === c.who ? 6 + (contentIn(game, a) - 50) * 0.4 : 0)
  );
}

export interface Count {
  votes: Record<Id, number>;
  won: Id;
}
/** Everybody who lives there votes, players for themselves if they stand. A tie goes to whoever holds it, then to the first name. */
export function count(game: Game, a: AreaDef, names: readonly Candidate[]): Count | null {
  const standing = names.filter((c) => livingIn(game, a).includes(c.who));
  if (!standing.length) return null;
  const votes: Record<Id, number> = Object.fromEntries(standing.map((c) => [c.who, 0]));
  for (const voter of livingIn(game, a)) {
    const player = game.world.characters[voter]!.isPlayer;
    if (player && !standing.some((c) => c.who === voter)) continue;
    const best = standing.map((c) => ({ who: c.who, n: leaning(game, a, voter, c) + game.rng.next() * 16 })).sort((x, y) => y.n - x.n)[0]!;
    votes[best.who]!++;
  }
  const held = headOf(game, a);
  const most = Math.max(...Object.values(votes));
  const first = standing.filter((c) => votes[c.who] === most);
  return { votes, won: (first.find((c) => c.who === held) ?? first[0]!).who };
}

/** The winner runs the area's government from now on, whether or not they were in it. */
export function takeOffice(game: Game, a: AreaDef, who: Id): void {
  const f = governmentOf(game, a);
  if (!f || leaderOf(game, f) === who) return;
  if (!rankOf(game, f, who)) setRank(game, f, who, (f.ranks ?? [{ id: 'member' }])[0]!.id);
  putInCharge(game, f, who);
}
export const standingFor = (game: Game, a: AreaDef): readonly Candidate[] => areaState(game, a.id).standing ?? [];
export const nextAfter = (day: number): number => day + TERM;
