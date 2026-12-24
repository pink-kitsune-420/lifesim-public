// Residents who come to blows with each other. It takes a real falling-out and a chance meeting, nobody dies of it, and
// when it happens in front of you there is time to get in between.
import { flagsOf } from '@lifesim/engine';
import type { Character, Game, Id, World } from '@lifesim/engine';
import { STREET } from '@lifesim/mod-core-life';
import { boutOf, foeOf, keepHere, nerveOf, onlookers, skillOf } from './bout';
import { sendOff, standoffOf } from './quarrels';
import { anyoneCanFight } from './violence';
import { armsLeft, legsLeft, wound } from './wounds';

/** Two people fighting in front of you. */
export interface Brawl {
  a: Id;
  b: Id;
  place: Id;
  since: number;
  /** You have decided to stay out of it. */
  let?: boolean;
}
export const brawlOf = (world: World): Brawl | null => (world.flags.brawl as unknown as Brawl | null | undefined) ?? null;
const setBrawl = (game: Game, brawl: Brawl | null) => game.emit('combat.brawl', { brawl });

const attached = (game: Game, a: Id, b: Id) => {
  const f = game.rel(a, b).flags;
  return !!(f.partner || f.dating);
};
const upFor = (c: Character) => !c.isPlayer && !c.activity && !c.flags.fallen && c.age >= 18;
const both = (game: Game, a: Id, b: Id, d: Record<string, number>) => {
  game.relate(a, b, d);
  game.relate(b, a, d);
};
const temper = (game: Game, a: Id, b: Id) => Math.max(game.axis(a, b, 'rel.tension'), game.axis(b, a, 'rel.tension'));

/** How bad it has to be between two people: about where they'd say they had fallen out. Late and with a drink, less will do. */
const ENOUGH = 44;
const AT_THE_BAR = 15;

/** Once an hour: whoever has fallen out badly enough, and is in the same room. Never at someone's home, and never a couple. */
export function stepBrawls(game: Game): void {
  if (!anyoneCanFight(game) || brawlOf(game.world)) return;
  const late = game.world.time % 1440 >= 20 * 60;
  const at = new Map<Id, Character[]>();
  for (const c of Object.values(game.world.characters)) {
    const p = game.world.places[c.location];
    if (!upFor(c) || foeOf(game, c.id) || c.location === STREET || !p || p.hidden || p.owner || p.tags.includes('home')) continue;
    const here = at.get(p.id);
    if (here) here.push(c);
    else at.set(p.id, [c]);
  }
  for (const [place, here] of at)
    for (let i = 0; i < here.length; i++)
      for (let j = i + 1; j < here.length; j++) {
        const [a, b] = [here[i]!, here[j]!];
        const heat = temper(game, a.id, b.id);
        const enough = late && game.world.places[place]!.tags.includes('bar') ? AT_THE_BAR : ENOUGH;
        if (heat < enough || attached(game, a.id, b.id) || Math.max(nerveOf(game, a.id), nerveOf(game, b.id)) < 34) continue;
        if (game.rng.next() > 0.025 + (heat - enough) / 500) continue;
        return begin(game, a.id, b.id, place);
      }
}

/** They go for each other. In front of you it takes a moment, and elsewhere it is over before anyone hears of it. */
export function begin(game: Game, a: Id, b: Id, place: Id): void {
  const there = watching(game, place);
  const free = there.filter((id) => !flagsOf(game.world, id).bout && !flagsOf(game.world, id).standoff);
  if (!free.length) return settleBrawl(game, a, b, place, there);
  setBrawl(game, { a, b, place, since: game.world.time });
  for (const id of [a, b]) keepHere(game, id, place);
  for (const id of there)
    game.as(id, () => {
      const [va, vb] = [game.vars(a), game.vars(b)];
      game.narrate(`Voices go up, a chair goes over, and ${va.name} and ${vb.name} are at each other with their fists.`, 'warn', place, {
        who: [a, b],
      });
      game.interrupt('A fight has broken out.');
    });
}
/** The players who are there and awake. */
const watching = (game: Game, place: Id): Id[] =>
  game.players().filter((id) => {
    const me = game.char(id);
    return me.location === place && !me.flags.fallen && me.activity?.action !== 'core-life.sleep';
  });

export function stepBrawl(game: Game): void {
  const w = brawlOf(game.world);
  if (w && game.world.time - w.since >= 15) endBrawl(game);
}
/** Nobody stopped it. */
export function endBrawl(game: Game): void {
  const w = brawlOf(game.world);
  if (!w) return;
  setBrawl(game, null);
  settleBrawl(game, w.a, w.b, w.place, watching(game, w.place));
}

/** Who comes off best, and what it does to them both. */
export function settleBrawl(game: Game, a: Id, b: Id, place: Id, watchers: Id[] = []): void {
  const might = (id: Id) => (skillOf(game, id) + nerveOf(game, id) * 0.4) * armsLeft(game, id) * legsLeft(game, id) + game.rng.next() * 34;
  const [won, lost] = might(a) >= might(b) ? [a, b] : [b, a];
  const zones = ['head', 'chest', 'abs', 'shoulders'];
  const zone = () => zones[Math.floor(game.rng.next() * zones.length)]!;
  wound(game, lost, 'blunt', zone(), game.rng.next() < 0.3 ? 2 : 1, 'a fight');
  if (game.rng.next() < 0.45) wound(game, won, 'blunt', zone(), 1, 'a fight');
  // It clears the air a little, and mends nothing.
  both(game, a, b, { 'rel.tension': -30, 'rel.affection': -10, 'rel.trust': -10 });
  const name = (id: Id) => game.char(id).name;
  const where = game.world.places[place]?.name ?? 'somewhere';
  game.remember(won, [lost], `Had a fight with ${name(lost)} at ${where}, and got the better of it.`, { kind: 'life', salience: 7 });
  game.remember(lost, [won], `Had a fight with ${name(won)} at ${where}, and got the worst of it.`, { kind: 'life', salience: 8 });
  game.emit('combat.fought', {
    who: won,
    foe: lost,
    by: 'you',
    winner: 'you',
    how: 'beaten',
    armed: false,
    seenBy: [...onlookers(game, place, a, b).map((c) => c.id), ...watchers],
    place,
  });
  for (const id of watchers)
    game.as(id, () => {
      const [w, l] = [game.vars(won), game.vars(lost)];
      game.narrate(
        `It ends with ${l.name} on one knee and ${w.name} standing over ${l.them}, not looking pleased about it. ${l.They} leave${l.s} without a word.`,
        'warn',
        place,
      );
    });
  sendOff(game, lost, 240);
}

/** The chance of parting them. */
export const partChance = (game: Game, who: Id, w: Brawl): number =>
  Math.max(0.2, Math.min(0.92, 0.45 + skillOf(game, who) / 220 + (game.axis(w.a, who, 'rel.trust') + game.axis(w.b, who, 'rel.trust')) / 400));

/** Get in between. */
export function partThem(game: Game, who: Id): void {
  const w = brawlOf(game.world);
  if (!w) return;
  setBrawl(game, null);
  const [a, b] = [game.vars(w.a), game.vars(w.b)];
  if (game.rng.next() < partChance(game, who, w)) {
    both(game, w.a, w.b, { 'rel.tension': -14 });
    for (const id of [w.a, w.b]) {
      game.relate(id, who, { 'rel.trust': 6, 'rel.familiarity': 3 });
      game.remember(id, [who], `${game.char(who).name} got between us before anyone was really hurt.`, { kind: 'life', salience: 5 });
    }
    game.narrate(
      `You get an arm across each of them and keep talking until they hear you. ${a.Name} looks at the floor. ${b.Name} looks at the door.`,
      'good',
    );
    game.remember(who, [w.a, w.b], `Got between ${a.name} and ${b.name} in a fight.`, { kind: 'life', salience: 5 });
    sendOff(game, game.rng.next() < 0.5 ? w.a : w.b, 120);
    return;
  }
  wound(game, who, 'blunt', game.rng.next() < 0.5 ? 'shoulders' : 'head', 1, 'getting between two people');
  game.narrate('You step in at exactly the wrong moment, and an elbow meant for someone else finds you.', 'bad');
  settleBrawl(game, w.a, w.b, w.place, watching(game, w.place));
}

export function stayOut(game: Game): void {
  const w = brawlOf(game.world);
  if (w) setBrawl(game, { ...w, let: true });
}
