// What a fight with someone who doesn't live by it leaves behind: who saw it, who will not forget it, and who comes
// to have a word about it. Setting-free: a setting lists who keeps the peace in the `keepers` registry.
import { money, type Game, type Id } from '@lifesim/engine';
import { enterRoom, MONEY } from '@lifesim/mod-core-life';
import { weaponOf, type Bout, type Ending, type Side } from './bout';
import { isDead } from './fallen';
import { sendOff, type Grudge } from './quarrels';
import { bloodOf, legsLeft } from './wounds';

/** Who comes when there has been a fight. */
export interface Keeper {
  id: Id;
  /** "the castle guard", "two officers": how they are spoken of. */
  called: string;
  /** Where people are held, if there is such a place. */
  cell?: Id;
  /** The room in there, if it has one for that. */
  cellRoom?: string;
  /** How a cell is spoken of: "a cell under the gatehouse". */
  holds?: string;
  /** How much dearer or cheaper it is to settle things here; 1 if left out. */
  fines?: number;
  /** Whether they come here. Everywhere, without this. */
  serves?(game: Game, place: Id): boolean;
}
/** Something that decides how hard people are dealt with at a place: 1 is usual, 2 is twice as hard. */
export interface Justice {
  id: Id;
  scale(game: Game, place: Id, it: { armed: boolean }): number;
}
/** Whoever sees to where people are held. Without anybody, the hours simply pass. Mods add theirs to `custody`. */
export interface Custody {
  id: Id;
  /** What going with them means here, for the button: "The stocks, 3 hours". Null: it isn't done here. Undefined: no say in it. */
  offer(game: Game, who: Id, charge: Charge): string | null | undefined;
  /** They go along. False: no say in it. */
  take(game: Game, who: Id, charge: Charge, keeper: Keeper): boolean;
  /** Who comes for somebody here, where nothing else says so: "two constables". */
  called?(game: Game): string | undefined;
}
const custodyOf = (game: Game) => game.content.customRegistry<Custody>('custody')?.all() ?? [];
/** What going with them comes to, or null where nobody is ever held. */
export function custodyOffer(game: Game, who: Id): string | null {
  const c = chargeOf(game, who);
  if (!c) return null;
  for (const k of custodyOf(game)) {
    const it = k.offer(game, who, c);
    if (it !== undefined) return it;
  }
  return `Go with them (${c.hours >= 48 ? `${Math.round(c.hours / 24)} days` : `${c.hours} hours`})`;
}
const ANYWHERE: Keeper = { id: 'keepers', called: 'two officers', holds: 'a small room with a drain in the floor' };
const anywhere = (game: Game): Keeper => {
  for (const k of custodyOf(game)) {
    const called = k.called?.(game);
    if (called) return { ...ANYWHERE, called };
  }
  return ANYWHERE;
};
export const keeperOf = (game: Game, place?: Id): Keeper => {
  const all = game.content.customRegistry<Keeper>('keepers')?.all() ?? [];
  return all.find((k) => k.serves && place && k.serves(game, place)) ?? all.find((k) => !k.serves) ?? anywhere(game);
};

/** What you have to answer for. */
export interface Charge {
  what: string;
  fine: number;
  hours: number;
  at: number;
  /** They have you, and are waiting for an answer. */
  caught: boolean;
}
export const chargeOf = (game: Game, who: Id): Charge | null => (game.world.characters[who]?.flags.charge as unknown as Charge | undefined) ?? null;
const setCharge = (game: Game, who: Id, c: Charge | null) => game.setFlag(who, 'charge', c as never);

/** How a quarrel came out, for anyone who wants to know: word gets round. */
export interface Fought {
  who: Id;
  foe: Id;
  by: Side;
  winner: Side | null;
  how: 'parted' | 'beaten' | 'killed' | 'broke off';
  armed: boolean;
  /** With something the whole street would hear. */
  gun?: boolean;
  seenBy: Id[];
  place: Id;
}

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** After a fight between you and someone who doesn't live by it. `saw`: who was there when it ended. */
export function afterQuarrel(game: Game, bout: Bout, winner: Side | null, ending: Ending | undefined, saw: readonly Id[]): void {
  const { who, foe, place } = bout;
  const by = bout.quarrel!;
  const them = game.char(foe);
  const me = game.char(who);
  const dead = isDead(them);
  const armed = (weaponOf(game, bout.you.weapon)?.look ?? 'none') !== 'none';
  const seen = saw.map((id) => game.char(id));
  const how: Fought['how'] = dead ? 'killed' : ending === 'parted' ? 'parted' : winner ? 'beaten' : 'broke off';
  // Before anyone's feelings change: those who were fond of them take it hardest.
  const fond = Object.values(game.world.characters).filter((c) => !c.isPlayer && c.id !== foe && game.axis(c.id, foe, 'rel.affection') >= 40);

  game.emit('combat.fought', {
    who,
    foe,
    by,
    winner,
    how,
    armed,
    ...(weaponOf(game, bout.you.weapon)?.shoots?.loud ? { gun: true } : {}),
    seenBy: seen.map((c) => c.id),
    place,
  } satisfies Fought);
  if (!dead) {
    const lost = winner === 'you';
    game.relate(
      foe,
      who,
      by === 'you' ? { 'rel.affection': -30, 'rel.trust': -40, 'rel.tension': 35 } : { 'rel.tension': lost ? -10 : -30, 'rel.trust': -5 },
    );
    if (by === 'you' || lost)
      game.setRelFlag(foe, who, 'grudge', { at: game.world.time, weight: how === 'beaten' ? (armed ? 3 : 2) : 1 } satisfies Grudge as never);
    if (lost) game.setRelFlag(foe, who, 'afraidUntil', game.world.time + (armed ? 30 : 12) * 1440);
    game.remember(
      foe,
      [who],
      by === 'you'
        ? `${me.name} attacked me${armed ? ' with a weapon' : ''}. I had done nothing to deserve it.`
        : `Went for ${me.name}, and ${lost ? 'came off worse' : winner ? 'won' : 'it was broken up'}.`,
      { kind: 'life', salience: by === 'you' ? 9 : 7 },
    );
  }
  for (const c of fond) {
    // Hearing of it is one thing and seeing it another, but someone they love is someone they love.
    if (by !== 'you' || (!dead && !seen.includes(c))) continue;
    game.relate(
      c.id,
      who,
      dead ? { 'rel.affection': -60, 'rel.trust': -60, 'rel.tension': 60 } : { 'rel.affection': -15, 'rel.trust': -20, 'rel.tension': 20 },
    );
    if (dead) game.setRelFlag(c.id, who, 'grudge', { at: game.world.time, weight: 3 } satisfies Grudge as never);
  }
  for (const c of seen) {
    if (by === 'you') game.relate(c.id, who, { 'rel.trust': armed ? -25 : -14, 'rel.affection': -8, 'rel.tension': 8 });
    const did = { killed: 'kill', beaten: winner === 'you' ? 'beat' : 'lose to', parted: 'fight', 'broke off': 'fight' }[how];
    const text = `Saw ${me.name} ${did} ${them.name}${by === 'you' ? `, and ${me.name} started it` : ''}.`;
    game.remember(c.id, [who, foe], text, { kind: 'life', salience: dead ? 10 : 6 });
  }
  if (!dead && winner === 'you') {
    // Nobody who has been beaten down goes back to work: to be looked after if they need it, or home.
    const bad = ending === 'out' || bloodOf(game, foe) < 80;
    const care = bad ? Object.values(game.world.places).find((p) => p.tags.includes('clinic') && !p.hidden)?.id : undefined;
    sendOff(game, foe, bad ? 1440 : 300, care ?? them.homeId);
  }
  if (by !== 'you') return;
  if (dead && !seen.length && !bout.heard) return game.narrate('Nobody saw. It doesn’t feel the way you would have thought.', 'bad');
  charge(game, who, bout, {
    dead,
    armed,
    out: ending === 'out' && winner === 'you',
    seen: seen.length > 0 || !!bout.heard,
    shots: !!bout.heard && !!bout.shots,
  });
}

/** Something else to answer for than a fight: `caught` when they have you already. */
export function layCharge(game: Game, who: Id, it: { what: string; fine: number; hours: number }, how?: string): void {
  const before = chargeOf(game, who);
  if (before?.caught) return;
  setCharge(game, who, {
    what: it.what,
    fine: it.fine + (before?.fine ?? 0),
    hours: it.hours + (before?.hours ?? 0),
    at: game.world.time,
    caught: false,
  });
  if (how) caught(game, who, how);
}

function charge(game: Game, who: Id, bout: Bout, it: { dead: boolean; armed: boolean; out: boolean; seen: boolean; shots: boolean }): void {
  const keeper = keeperOf(game, bout.place);
  const hurt = Math.max(0, 100 - bloodOf(game, bout.foe));
  const hard = (game.content.customRegistry<Justice>('justice')?.all() ?? []).reduce((n, j) => n * j.scale(game, bout.place, it), 1);
  const before = chargeOf(game, who);
  const fine =
    (it.dead ? 1500 : (it.shots ? 600 : it.armed ? 140 : 40) + (it.out ? 60 : 0) + hurt * 4) * (keeper.fines ?? 1) * hard + (before?.fine ?? 0);
  const next: Charge = {
    what: it.dead ? 'a killing' : it.shots ? 'shooting at someone' : it.armed ? 'drawing a weapon on someone' : 'a beating',
    fine: Math.round(fine / 5) * 5,
    hours: Math.min(240, Math.round((it.dead ? 168 : it.shots ? 96 : it.armed ? 24 : 8) * hard) + (before?.hours ?? 0)),
    at: game.world.time,
    caught: false,
  };
  setCharge(game, who, next);
  // Beaten yourself, you are carried off to be looked after: they will find you later.
  if (it.seen && !isDead(game.char(who)) && game.char(who).location === bout.place) caught(game, who, 'Somebody has already gone for help.');
  else game.narrate(`${cap(keeper.called)} will hear about this, sooner or later.`, 'warn');
}

function caught(game: Game, who: Id, how: string): void {
  const c = chargeOf(game, who);
  if (!c || c.caught) return;
  const keeper = keeperOf(game, game.char(who).location);
  setCharge(game, who, { ...c, caught: true, at: game.world.time });
  game.narrate(`${how} Before long you are looking at ${keeper.called}, who want to talk about ${c.what}.`, 'warn');
  game.interrupt(`${cap(keeper.called)} want a word with you.`);
}

/** Out in public with something to answer for, you may be recognised. */
export function mayBeCaught(game: Game, who: Id): void {
  const c = chargeOf(game, who);
  const place = game.world.places[game.char(who).location];
  if (!c || c.caught || !place?.public || game.world.time - c.at < 120 || !game.presentAt(place.id, who).length) return;
  if (game.rng.next() < 0.3) caught(game, who, 'Someone here knows your face, and slips out.');
}

export function payFine(game: Game, who: Id): void {
  const c = chargeOf(game, who);
  if (!c) return;
  const paid = Math.min(c.fine, Math.max(0, game.stat(who, MONEY)));
  game.addStats(who, { [MONEY]: -paid });
  setCharge(game, who, null);
  if (paid < c.fine) return game.narrate(`You turn out your pockets: ${money(paid)}. They look at it, and at you. “Go home,” they say.`, 'info');
  game.narrate(`You count out ${money(c.fine)}. It is written down, and so is your name. “Go home,” they tell you.`, 'info');
}

/** Sit it out. They feed you, more or less. */
export function serveTime(game: Game, who: Id): void {
  const c = chargeOf(game, who);
  if (!c) return;
  const keeper = keeperOf(game, game.char(who).location);
  setCharge(game, who, null);
  if (custodyOf(game).some((k) => k.take(game, who, c, keeper))) return;
  if (keeper.cell && game.world.places[keeper.cell] && game.char(who).location !== keeper.cell) game.emit('move', { who, to: keeper.cell });
  if (keeper.cell && keeper.cellRoom && who === game.player.id && game.player.location === keeper.cell) enterRoom(game, keeper.cell, keeper.cellRoom);
  for (let left = c.hours; left > 0; left -= 6) {
    game.advance(Math.min(6, left) * 60);
    for (const [need, least] of [
      ['need.food', 42],
      ['need.energy', 55],
      ['need.hygiene', 25],
    ] as const)
      // prettier-ignore
      if (game.stat(who, need) < least) game.addStats(who, { [need]: least - game.stat(who, need) });
  }
  const long = c.hours >= 48 ? `${Math.round(c.hours / 24)} days` : c.hours >= 20 ? 'A day and a night' : `${c.hours} hours`;
  game.narrate(`${long} in ${keeper.holds ?? ANYWHERE.holds}. Then the door opens and nobody says anything, so you go.`, 'info');
  game.remember(who, [], `Was locked up for ${c.what}.`, { kind: 'life', salience: 8 });
}

/** Simply walking off is no answer. */
export function walkedOut(game: Game, who: Id): void {
  const c = chargeOf(game, who);
  if (!c?.caught) return;
  setCharge(game, who, { ...c, caught: false, fine: Math.round((c.fine * 1.5) / 5) * 5, at: game.world.time });
  game.narrate('You walk out on them. That will not make it cheaper.', 'warn');
}

/** Make a run for it. It costs more if it doesn't come off, and it isn't forgotten if it does. */
export function slipAway(game: Game, who: Id): void {
  const c = chargeOf(game, who);
  if (!c?.caught) return;
  const more = { ...c, fine: Math.round((c.fine * 1.5) / 5) * 5, at: game.world.time };
  if (game.rng.next() < 0.25 + legsLeft(game, who) * 0.35) {
    setCharge(game, who, { ...more, caught: false });
    game.narrate('You are through the gap before anyone has decided to close it. They know your face, though.', 'info');
    const home = game.char(who).homeId;
    if (home && game.world.places[home] && game.char(who).location !== home) game.emit('move', { who, to: home });
  } else {
    setCharge(game, who, { ...more, hours: Math.min(240, c.hours + 12) });
    game.narrate('You get four steps. It is going to cost you more now.', 'bad');
  }
}
