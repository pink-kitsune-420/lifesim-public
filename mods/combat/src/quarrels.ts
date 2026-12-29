// Coming to blows with ordinary people. Nobody is hit out of nowhere: first someone squares up, and the other shows what
// they think of that. Only then can it go further, or be let go. The same goes for people who come at you.
import { fill, type Character, type Game, type Id, type World } from '@lifesim/engine';
import { joined, livingDays, residentRoute, stayingPut, STREET } from '@lifesim/mod-core-life';
import { afterQuarrel, chargeOf } from './aftermath';
import { beginBout, boutOf, foeOf, keepHere, nerveOf, onlookers, partnerOf, skillOf, weaponOf, type Bout, type Side } from './bout';
import { BARE_HANDS } from './styles';
import { anyoneCanFight } from './violence';
import { legsLeft } from './wounds';

export type Mood = 'scared' | 'steady' | 'angry';
/** Two people squared up to each other, with nobody hit yet. */
export interface Standoff {
  who: Id;
  foe: Id;
  place: Id;
  /** Who squared up to whom. */
  by: Side;
  mood: Mood;
  since: number;
}
export const standoffOf = (world: World): Standoff | null => (world.flags.standoff as unknown as Standoff | null | undefined) ?? null;
export function setStandoff(game: Game, standoff: Standoff | null): void {
  game.emit('combat.standoff', { standoff });
  if (standoff) keepHere(game, standoff.foe, standoff.place);
}

const say = (game: Game, who: Id, lines: readonly string[]): string =>
  fill(lines[Math.min(lines.length - 1, Math.floor(game.rng.next() * lines.length))]!, {
    ...game.vars(who),
    doesnt: game.vars(who).s ? 'doesn’t' : 'don’t',
  });

/** Something they wrote down about you, or you about them, that has not been settled. */
export interface Grudge {
  at: number;
  /** 1 a shove, 2 a beating, 3 worse. */
  weight: number;
}
export const grudgeOf = (game: Game, who: Id, against: Id): Grudge | null =>
  (game.rel(who, against).flags.grudge as unknown as Grudge | undefined) ?? null;
export const afraidOf = (game: Game, who: Id, of: Id): boolean => Number(game.rel(who, of).flags.afraidUntil ?? 0) > game.world.time;

/** Everyone here who could be squared up to: any adult on their feet who isn't already out for trouble. */
export function couldFace(game: Game, who: Id, other: Character): boolean {
  return (
    anyoneCanFight(game) &&
    !other.isPlayer &&
    // Not through bars, nor in front of a judge.
    !stayingPut(other, game.world.time) &&
    other.age >= 18 &&
    game.char(who).age >= 18 &&
    !foeOf(game, other.id) &&
    !boutOf(game.world) &&
    !standoffOf(game.world) &&
    !chargeOf(game, who)?.caught
  );
}

/** How ready they are to have it out with you, about 0 to 100. */
function boldness(game: Game, who: Id, foe: Id): number {
  return (
    nerveOf(game, foe) +
    skillOf(game, foe) * 0.35 +
    game.axis(foe, who, 'rel.tension') * 0.25 -
    skillOf(game, who) * 0.25 -
    (afraidOf(game, foe, who) ? 34 : 0)
  );
}

const REACTS: Record<Mood, readonly string[]> = {
  scared: [
    '{They} take{s} a step back, both hands where you can see them. “Whatever this is, I don’t want it.”',
    'The colour goes out of {their} face. {They} look{s} past you for someone, anyone.',
  ],
  steady: [
    '{They} {doesnt} move. “Think about this,” {they} say{s}, quite calmly. “Go on. Take your time.”',
    '{They} look{s} at your hands, and then at your face, and wait{s}.',
  ],
  angry: [
    '{They} come{s} up to meet you. “Go on, then. Go on.”',
    '{They} let{s} out a breath and put{s} {their} fists up as if {they} had been waiting all week for it.',
  ],
};

/** Square up to someone. Nobody has been hit, and you can still think better of it. */
export function squareUp(game: Game, who: Id, foe: Id): Standoff {
  const place = game.char(who).location;
  const bold = boldness(game, who, foe) + game.rng.next() * 24 - 12;
  const mood: Mood = bold < 28 ? 'scared' : bold > 56 ? 'angry' : 'steady';
  const standoff: Standoff = { who, foe, place, by: 'you', mood, since: game.world.time };
  const name = game.displayName(who, foe);
  const seen = onlookers(game, place, who, foe);
  setStandoff(game, standoff);
  game.relate(foe, who, { 'rel.trust': -8, 'rel.tension': 10, 'rel.affection': -4 });
  for (const w of seen) game.relate(w.id, who, { 'rel.trust': -2 });
  game.narrate(
    `You step in close to ${name}, near enough to make it plain. ${say(game, foe, REACTS[mood])}${seen.length ? ' Around you it goes quiet.' : ''}`,
    'warn',
  );
  return standoff;
}

/** Let it go. When it was you who started, that always works. */
export function backDown(game: Game): void {
  const s = standoffOf(game.world);
  if (!s) return;
  const v = game.vars(s.foe);
  setStandoff(game, null);
  if (s.by === 'you') {
    game.relate(s.foe, s.who, { 'rel.tension': -4 });
    const after = {
      scared: `${v.They} breathe${v.s} out, and keep${v.s} watching you.`,
      steady: `“Good,” ${v.they} say${v.s}, and mean${v.s} it.`,
      angry: `“Thought so,” ${v.they} say${v.s}.`,
    };
    return game.narrate(`You step back and let your hands drop. ${after[s.mood]}`, 'info');
  }
  // Walking away from someone who wants a fight: they have their moment, and it costs them the wish for more.
  game.relate(s.foe, s.who, { 'rel.tension': -8 });
  game.setRelFlag(s.foe, s.who, 'grudge', null);
  game.narrate(`You hold up your hands and walk away from it. ${v.Name} calls something after you. Nobody follows.`, 'info');
  restUntil(game, s.foe, s.who, 3);
}
/** They have said their piece, and leave it for a few days. */
const restUntil = (game: Game, who: Id, about: Id, days: number) => game.setRelFlag(who, about, 'saidPieceUntil', game.world.time + days * 1440);

/** The chance that talking works on someone who came looking for you. */
export const calmChance = (game: Game, s: Standoff): number =>
  Math.max(0.15, Math.min(0.9, 0.5 + (game.axis(s.foe, s.who, 'rel.trust') + game.axis(s.foe, s.who, 'rel.affection')) / 250));

/** Say sorry, or something like it. */
export function talkDown(game: Game): void {
  const s = standoffOf(game.world);
  if (!s) return;
  const v = game.vars(s.foe);
  if (game.rng.next() < calmChance(game, s)) {
    setStandoff(game, null);
    game.relate(s.foe, s.who, { 'rel.tension': -18, 'rel.trust': 4 });
    game.setRelFlag(s.foe, s.who, 'grudge', null);
    game.narrate(`It takes a while, and some of it is hard to say. ${v.Name} lets go of it a little at a time. “All right. All right.”`, 'good');
    game.remember(s.foe, [s.who], `${game.char(s.who).name} talked me out of a fight, and was right to.`, { kind: 'life', salience: 5 });
    return;
  }
  game.narrate(`You get as far as “listen”. ${v.Name} doesn’t.`, 'warn');
  comeToBlows(game, 'them');
}

/** Someone throws the first punch. `style`: what you fight with, if not with your fists. */
export function comeToBlows(game: Game, by: Side, style: Id = BARE_HANDS): Bout | null {
  const s = standoffOf(game.world);
  if (!s) return null;
  setStandoff(game, null);
  const { who, foe } = s;
  const bout = beginBout(game, who, foe, 0, true, { quarrel: by, style });
  const [mine, theirs] = [weaponOf(game, bout.you.weapon), weaponOf(game, bout.them.weapon)];
  const v = game.vars(foe);
  const drawn = mine && mine.look !== 'none' ? `You have the ${mine.label.toLowerCase()} in your hand.` : 'It is fists.';
  const starts = by === 'you' ? 'You go for it.' : `${v.Name} swings first.`;
  // Faced with that and nothing of their own to answer it, most people don't go through with it.
  if (by === 'you' && mine?.shoots?.loud && !theirs?.shoots && nerveOf(game, foe) + game.rng.next() * 40 < 88) {
    const saw = onlookers(game, bout.place, who, foe).map((c) => c.id);
    game.emit('combat.bout', { bout: null });
    game.narrate(`${drawn} ${v.Name} stops dead, and both hands go up. “Please,” ${v.they} say${v.s}. “Please.”`, 'warn');
    afterQuarrel(game, bout, 'you', 'yields', saw);
    return null;
  }
  const back = theirs && theirs.look !== 'none' ? ` ${v.They} ${v.has} a ${theirs.label.toLowerCase()}.` : '';
  game.narrate(`${starts} ${drawn}${back}`, 'warn');
  return bout;
}

const COMES: readonly string[] = [
  '{Name} plants {themself} in front of you. “You and me. We’re not done.”',
  '{Name} comes straight across to you and doesn’t stop where people usually stop.',
  'Someone says your name the way you’d say it to a dog that had bitten you. It’s {name}, and {they} {has} {their} sleeves rolled up.',
];

/** How badly someone wants to have it out with you: 0 for not at all. */
export function sore(game: Game, who: Id, at: Id): number {
  if (afraidOf(game, who, at) || Number(game.rel(who, at).flags.saidPieceUntil ?? 0) > game.world.time) return 0;
  const g = grudgeOf(game, who, at);
  const heat = game.axis(who, at, 'rel.tension') + (g ? 12 * g.weight : 0);
  // The same day everyone is still nursing it.
  if (g && game.world.time - g.at < 720) return 0;
  return nerveOf(game, who) < 36 || heat < 50 ? 0 : heat;
}

/** Once an hour: someone here with a score to settle may come over to settle it. */
export function stepGrudges(game: Game): void {
  const me = game.player;
  const busy = me.activity && me.activity.action !== 'core-life.wait';
  if (busy || game.world.flags.talk || me.flags.fallen) return;
  for (const c of game.presentAt(me.location, me.id)) {
    if (!couldFace(game, me.id, c) || c.activity) continue;
    const heat = sore(game, c.id, me.id);
    if (!heat || game.rng.next() > 0.05 + (heat - 50) / 320) continue;
    setStandoff(game, { who: me.id, foe: c.id, place: me.location, by: 'them', mood: 'angry', since: game.world.time });
    game.narrate(say(game, c.id, COMES), 'warn');
    game.interrupt(`${game.vars(c.id).Name} wants a word, and not a kind one.`);
    return;
  }
}

/** Nobody stands like that for long. */
export function stepStandoff(game: Game): void {
  const s = standoffOf(game.world);
  if (!s || game.world.time - s.since < 15) return;
  const c = game.world.characters[s.foe];
  const v = c && game.vars(c.id);
  setStandoff(game, null);
  if (!v || c.flags.fallen || c.location !== s.place || game.char(s.who).location !== s.place) return;
  if (s.by === 'you') return game.narrate(`The moment passes. ${v.Name} moves off without turning ${v.their} back on you.`, 'info');
  restUntil(game, s.foe, s.who, 2);
  game.narrate(`${v.Name} jabs a finger at your chest. “Next time.” Then ${v.they} ${v.is} gone.`, 'warn');
  sendOff(game, s.foe, 60);
}

/** Off they go, home or wherever `to` is, and stay there for a while. */
export function sendOff(game: Game, who: Id, minutes: number, to = game.char(who).homeId): void {
  const c = game.char(who);
  if (!to || !game.world.places[to]) return;
  game.setFlag(who, 'appointment', { place: to, from: game.world.time, until: game.world.time + minutes });
  if (c.location === to || c.flags.fallen || c.location === STREET || !game.world.places[c.location]) return;
  // There is no walking off a ship that is under way.
  if (!joined(game.world, game.world.places[c.location]!, game.world.places[to]!)) return;
  if (!livingDays(game)) return void game.emit('move', { who, to });
  const { mode, minutes: walk } = residentRoute(game, c.location, to);
  game.emit('resident.depart', { who, to, until: game.world.time + walk, mode });
  game.emit('move', { who, to: STREET });
}

/** Some don't wait to see what you do. */
export function mayBolt(game: Game, s: Standoff): boolean {
  if (s.mood !== 'scared' || game.rng.next() > 0.4 * legsLeft(game, s.foe) || partnerOf(game, s.foe)) return false;
  const v = game.vars(s.foe);
  setStandoff(game, null);
  game.narrate(`Then ${v.they} turn${v.s} and go${v.es}, not quite running.`, 'info');
  sendOff(game, s.foe, 120);
  return true;
}
