// Ways out before the time is up: a pledge that you come back, being heard, somebody who stands up for you, work that
// counts, and a door that gives if you work at it. Setting-free: who decides and what it is called comes from `jails`.
import { isOpen, minuteOfDay, MINUTES_PER_DAY, money, type ActionCtx, type Character, type Game, type Id, type ModApi } from '@lifesim/engine';
import { chargeOf, isDead, layCharge, type Justice } from '@lifesim/mod-combat';
import { diceFor, enterRoom, MONEY, pay, roomsOfPlace, say } from '@lifesim/mod-core-life';
import { AXES } from '@lifesim/mod-social';
import { forHours, heldOf, lengthOf, outOfCell, release, runOf, sendHome, staysOf, take, type Bailed, type Held, type Run } from './held';
import { courtOf, courtPlace, jailOf } from './jails';
import { arrive, fillBenches, findNeighbour, leaveTable } from './others';
import { dozing, hears, isStaff, jailer, meetJudge } from './people';

/** What is left of a sentence after somebody has been heard: nothing, or so much of it. */
export type Ruling = 0 | 0.25 | 0.5 | 0.75 | 1;
/** Tries it takes before the door gives. */
export const TO_LOOSEN = 6;
/** Of a sentence, at most so much is worked off. */
const WORK_COUNTS = 1 / 3;
/** From here on nobody lets you go on a promise, in hours. */
const TOO_BAD = 120;
const HEARD_AT = [10 * 60, 14 * 60] as const;
/** Out on a pledge: from when until when they expect you, in minutes of the day. */
const COME = [9 * 60, 16 * 60] as const;

const five = (n: number) => Math.round(n / 5) * 5;
const first = (c: Character) => c.name.split(' ')[0]!;
const hoursLeft = (game: Game, h: Held) => Math.max(1, Math.ceil((h.until - game.world.time) / 60));
export const bailOf = (game: Game, who: Id): Bailed | null => (game.world.characters[who]?.flags.onBail as unknown as Bailed | undefined) ?? null;

/** What they want left with them, to have back when you turn up. */
export const pledgeFor = (h: Held): number => Math.max(15, five((h.fine ?? (h.until - h.since) / 12) * 0.6));
export function whyNoBail(game: Game, who: Id): string | null {
  const h = heldOf(game.world, who);
  if (!h) return 'You are not locked up.';
  if (h.ran) return 'You have tried to get out by yourself. Nobody takes your word now.';
  if ((h.until - h.since) / 60 >= TOO_BAD) return 'Not for something like this.';
  if (h.until - game.world.time < 3 * 60) return 'You will be out before the ink is dry.';
  return null;
}
/** The next time, at least two hours off, that somebody has time to hear a case. */
export function nextHearing(t: number): number {
  const day = t - minuteOfDay(t);
  return [0, MINUTES_PER_DAY].flatMap((d) => HEARD_AT.map((m) => day + d + m)).find((at) => at - t >= 120)!;
}
/** The next day that the place is open when they are expected. */
function comeBack(game: Game): { from: number; to: number } {
  const hours = courtPlace(game)?.hours;
  const day = game.world.time - minuteOfDay(game.world.time);
  for (let d = 1; d <= 8; d++) {
    const [from, to] = [day + d * MINUTES_PER_DAY + COME[0], day + d * MINUTES_PER_DAY + COME[1]];
    if (isOpen(hours, from) && isOpen(hours, to)) return { from, to };
  }
  return { from: day + MINUTES_PER_DAY + COME[0], to: day + MINUTES_PER_DAY + COME[1] };
}
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const whenSaid = (game: Game, at: number): string => {
  const days = Math.floor(at / MINUTES_PER_DAY) - Math.floor(game.world.time / MINUTES_PER_DAY);
  return days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `on ${DAYS[Math.floor(at / MINUTES_PER_DAY) % 7]}`;
};

/** Out, on a promise and so much money. `by`: whose money it is, if not theirs. */
export function letOutOnBail(game: Game, who: Id, by?: Id): void {
  const h = heldOf(game.world, who);
  if (!h || whyNoBail(game, who)) return;
  const sum = pledgeFor(h);
  const payer = by ?? who;
  if (game.stat(payer, MONEY) < sum) return;
  const { court, place } = { court: courtOf(game), place: courtPlace(game) };
  pay(game, payer, -sum, { with: place?.name ?? 'The court', category: 'fines', note: 'Left as a pledge' });
  const { from, to } = comeBack(game);
  const bailed: Bailed = {
    what: h.what,
    place: place?.id ?? h.place,
    sum,
    from,
    to,
    hours: Math.max(1, hoursLeft(game, h)),
    fine: h.fine ?? sum,
    ...(by ? { by } : {}),
    ...(h.speaks ? { speaks: h.speaks } : {}),
    ...(h.worked ? { worked: h.worked } : {}),
  };
  release(game, who, { over: by ? 'jail.bailed.by' : 'jail.bailed', vars: { name: by ? first(game.char(by)) : '', sum: money(sum) } });
  game.setFlag(who, 'onBail', bailed as never);
  game.narrate(`${cap(court.who)} will hear you ${whenSaid(game, from)}, between nine and four, at ${place?.name ?? 'the court'}. Turn up, and the ${money(sum)} comes back.`, 'info'); // prettier-ignore
}

/** Whether they are standing where they will be heard, at the time for it. */
export function courtNow(game: Game, who: Id): 'held' | 'bailed' | null {
  const h = heldOf(game.world, who);
  if (h) return h.court ? 'held' : null;
  const b = bailOf(game, who);
  return b && game.char(who).location === b.place && game.world.time >= b.from && game.world.time < b.to ? 'bailed' : null;
}
/** Up from the cells and in front of whoever decides. */
export function bringUp(game: Game, who: Id): void {
  const h = heldOf(game.world, who);
  if (!h || h.court) return;
  const { room, who: judge } = courtOf(game);
  const at = courtPlace(game) ?? game.world.places[h.place];
  if (!at) return;
  const away = at.id !== h.place;
  const there = roomsOfPlace(at).find((r) => r.id === room)?.id ?? roomsOfPlace(at)[0]?.id;
  meetJudge(game);
  const { hearing: _, yard: _yard, visitor: _visitor, table: _table, ...rest } = h;
  sendHome(game, h);
  const benches = fillBenches(game, who, at.id, there, h.speaks);
  game.setFlag(who, 'held', { ...rest, benches, court: game.world.time, ...(there && h.room ? { room: there, cell: h.cell ?? h.room } : {}), ...(away ? { place: at.id, jail: h.place } : {}) } as never); // prettier-ignore
  if (away) game.emit('move', { who, to: at.id });
  if (there && who === game.world.playerId) enterRoom(game, at.id, there);
  game.narrate(say(game, away ? 'jail.court.taken' : 'jail.court.up', { judge, place: at.name }, { who }), 'info');
  game.interrupt('It is time for your hearing.');
}
/** Somebody who gave their word is there on the day: so are a few others. */
export function gather(game: Game, who: Id): void {
  const b = bailOf(game, who);
  if (!b || courtNow(game, who) !== 'bailed' || b.benches?.some((id) => game.world.characters[id]?.location === b.place)) return;
  const benches = fillBenches(game, who, b.place, courtOf(game).room, b.speaks);
  game.setFlag(who, 'onBail', { ...b, benches } as never);
}
function backDown(game: Game, who: Id, more: Partial<Held>): void {
  const h = heldOf(game.world, who);
  if (!h) return;
  const { court: _, benches: _benches, cell, jail, ...rest } = h;
  const place = jail ?? h.place;
  sendHome(game, h);
  game.setFlag(who, 'held', { ...rest, place, ...(cell ? { room: cell } : {}), ...more } as never);
  if (jail) game.emit('move', { who, to: jail });
  if (cell && who === game.world.playerId) enterRoom(game, place, cell);
  if (jail) game.narrate(say(game, 'jail.court.back', {}, { who }), 'info');
}

/** How it goes. Being sorry always helps a little; saying it wasn't like that is a gamble. */
export function rule(game: Game, who: Id, how: 'sorry' | 'explain' | 'friend' | 'quiet'): Ruling {
  const h = heldOf(game.world, who);
  const b = bailOf(game, who);
  const lately = staysOf(game.world, who).filter((s) => game.world.time - s.at < 60 * MINUTES_PER_DAY).length;
  const hard = (game.content.customRegistry<Justice>('justice')?.all() ?? []).reduce(
    (n, j) => n * j.scale(game, game.char(who).location, { armed: false }),
    1,
  );
  const charisma = game.content.stats.has('skill.charisma') ? game.stat(who, 'skill.charisma') : 15;
  const speaks = (h ?? b)?.speaks;
  const luck = diceFor(game, `jail.rule|${who}|${how}`).next() * 40;
  const for_ =
    charisma * 0.35 +
    luck +
    (speaks ? 12 : 0) +
    Math.min(12, ((h ?? b)?.worked ?? 0) * 2) +
    // Whoever comes back by themselves has shown something.
    (b ? 10 : 0) -
    Math.min(24, lately * 8) -
    (h?.ran ? 20 : 0) -
    (hard - 1) * 12;
  if (how === 'quiet') return 1;
  if (how === 'sorry') return for_ >= 34 ? 0.25 : for_ >= 14 ? 0.5 : 0.75;
  if (how === 'friend') return for_ >= 40 ? 0 : for_ >= 26 ? 0.25 : 0.5;
  return for_ >= 38 ? 0 : for_ >= 24 ? 0.5 : 1;
}

/** What has been decided, and what comes of it. */
export function heard(game: Game, who: Id, how: 'sorry' | 'explain' | 'friend' | 'quiet'): void {
  const from = courtNow(game, who);
  if (!from) return;
  const left = rule(game, who, how);
  const { who: judge } = courtOf(game);
  const [h, b] = [heldOf(game.world, who), bailOf(game, who)];
  const friend = game.world.characters[(h ?? b)?.speaks ?? ''];
  game.narrate(say(game, `jail.plead.${how}`, { judge, name: friend ? first(friend) : '' }, { who }), 'info');
  if (how === 'friend' && friend) game.remember(friend.id, [who], `Spoke for ${game.char(who).name} at the hearing.`, { kind: 'life', salience: 7 });
  const verdict = left === 0 ? 'cleared' : left === 1 ? 'same' : 'less';
  game.emit('jail.heard', { who, what: (h ?? b)!.what, verdict, place: (h ?? b)!.place });
  game.narrate(say(game, `jail.ruled.${verdict}`, { judge }, { who }), left < 1 ? 'good' : 'warn');
  if (h) {
    if (!left) return release(game, who, { over: 'jail.over.cleared' });
    const until = game.world.time + Math.max(60, Math.round((h.until - game.world.time) * left));
    backDown(game, who, { until, heard: true });
    return game.narrate(`${cap(forHours(hoursLeft(game, { ...h, until })))} to go.`, 'info');
  }
  sendHome(game, b);
  game.setFlag(who, 'onBail', null);
  const hours = Math.round(b!.hours * left);
  // Short enough to be settled with money, out of what lies there.
  const fine = left && hours <= 24 ? Math.min(b!.sum, five(b!.fine * left)) : 0;
  const payer = b!.by && game.world.characters[b!.by] ? b!.by : who;
  const { name } = game.world.places[b!.place] ?? { name: 'The court' };
  pay(game, payer, b!.sum, { with: name, category: 'fines', note: 'The pledge, back' });
  if (fine) {
    // Their own to pay, as far as they can.
    const own = Math.min(fine, Math.max(0, game.stat(who, MONEY)));
    if (own) pay(game, who, -own, { with: name, category: 'fines', note: b!.what });
    if (fine > own && payer !== who) pay(game, payer, own - fine, { with: name, category: 'fines', note: b!.what });
  }
  const back = payer === who ? `The ${money(b!.sum)} comes back to you` : `${first(game.char(payer))} has the ${money(b!.sum)} back`;
  game.narrate(fine ? `${back}, and ${money(fine)} of it stays here as a fine.` : `${back}.`, 'good');
  if (left && !fine) take(game, who, { what: b!.what, fine: b!.fine, hours: Math.max(1, Math.round(hours / lengthOf(game))), at: game.world.time, caught: false }, true); // prettier-ignore
  if (left && !fine) findNeighbour(game, who);
}

// ---- people who would do something about it

const fond = (game: Game, id: Id, who: Id) => game.axis(id, who, AXES.affection);
/** Those who might come if they were told, the fondest first. */
export function friendsOf(game: Game, who: Id): Character[] {
  const asked = heldOf(game.world, who)?.asked ?? [];
  return Object.values(game.world.characters)
    .filter(
      (c) => !c.isPlayer && c.id !== who && (c.age ?? 0) >= 18 && !isDead(c) && !isStaff(c.id) && !heldOf(game.world, c.id) && fond(game, c.id, who) >= 25 && !asked.some((a) => a.id === c.id), // prettier-ignore
    )
    .sort((a, b) => fond(game, b.id, who) - fond(game, a.id, who) || a.id.localeCompare(b.id))
    .slice(0, 4);
}
/** Somebody who was sent word has got here. */
function comes(game: Game, who: Id, id: Id): void {
  const h = heldOf(game.world, who);
  const c = game.world.characters[id];
  if (!h || !c || isDead(c)) return;
  const warm = fond(game, id, who);
  const vars = { name: first(c), sum: money(pledgeFor(h)) };
  const stay = () =>
    game.setFlag(who, 'held', { ...heldOf(game.world, who)!, asked: (h.asked ?? []).map((a) => (a.id === id ? { id } : a)) } as never);
  stay();
  if (warm < 40 && diceFor(game, `jail.comes|${id}`).next() > (warm - 10) / 40) {
    game.narrate(say(game, 'jail.friend.no', vars, { who: id }), 'info');
    return;
  }
  game.relate(id, who, { [AXES.familiarity]: 2, [AXES.tension]: 3 });
  game.addStats(who, { 'need.social': 14 });
  if (warm >= 50 && !whyNoBail(game, who) && game.stat(id, MONEY) >= pledgeFor(h) + 20) {
    game.narrate(say(game, 'jail.friend.pays', vars, { who: id }), 'good');
    game.remember(id, [who], `Put up ${vars.sum} so that ${game.char(who).name} could come out.`, { kind: 'life', salience: 8 });
    if (c.location !== h.place) game.emit('move', { who: id, to: h.place });
    leaveTable(game, who);
    return letOutOnBail(game, who, id);
  }
  // At the bars, for a good while.
  arrive(game, who, id, 60);
  const now = heldOf(game.world, who)!;
  game.narrate(say(game, `jail.friend.speaks${now.table === undefined ? '' : '.table'}`, vars, { who: id }), 'good');
  const at = now.hearing ?? nextHearing(game.world.time);
  game.setFlag(who, 'held', { ...now, speaks: id, ...(!now.heard && at < now.until ? { hearing: at } : {}) } as never);
}

/** Every quarter of an hour in a cell: who has got here, and whether it is time to be heard. */
export function stepWays(game: Game, who: Id): void {
  const t = game.world.time;
  const h = heldOf(game.world, who);
  if (h?.court) {
    // Nobody waits for an answer for ever.
    if (t - h.court >= 60) heard(game, who, 'quiet');
    return;
  }
  const due = h?.asked?.find((a) => a.at !== undefined && a.at <= t);
  if (due) comes(game, who, due.id);
  const now = heldOf(game.world, who);
  if (now?.hearing !== undefined && now.hearing <= t) bringUp(game, who);
}

/** Somebody who gave their word: what is said on the day, and what follows if they are not there. */
export function stepBail(game: Game, who: Id): void {
  const b = bailOf(game, who);
  if (!b) return;
  const t = game.world.time;
  const place = game.world.places[b.place]?.name ?? 'the court';
  if (t >= b.to) {
    game.setFlag(who, 'onBail', null);
    game.narrate(`Four o’clock comes and goes. ${cap(courtOf(game).who)} waited for you, and the ${money(b.sum)} is gone.`, 'bad');
    if (b.by && game.world.characters[b.by]) {
      game.relate(b.by, who, { [AXES.trust]: -40, [AXES.affection]: -15, [AXES.tension]: 25 });
      game.remember(b.by, [who], `Lost ${money(b.sum)} because ${game.char(who).name} never turned up to the hearing.`, {
        kind: 'life',
        salience: 9,
      });
    }
    layCharge(game, who, { what: `${b.what}, and not turning up`, fine: five(b.fine * 1.25), hours: Math.max(8, Math.round((b.hours * 1.25) / lengthOf(game))) }); // prettier-ignore
  } else if (t >= b.from - 60 && !b.told) {
    game.setFlag(who, 'onBail', { ...b, told: true } as never);
    game.narrate(`Your hearing is today, at ${place}. They expect you before four.`, 'warn');
    game.interrupt('Your hearing is today.');
  }
}

// ---- out by yourself

/** Whether whoever has the keys would hear it: not at night, as a rule, nor while they look the other way. */
const listening = (game: Game, who: Id): boolean => {
  const k = jailer(game);
  return !!k && !dozing(game, k) && !(heldOf(game.world, who)?.unseen && heldOf(game.world, who)!.unseen! > game.world.time);
};
export const chanceOut = (game: Game, who: Id): number =>
  Math.min(0.85, 0.3 + game.stat(who, 'skill.fitness') * 0.004 + (listening(game, who) ? 0 : 0.25));
function getOut(game: Game, who: Id): void {
  const h = heldOf(game.world, who);
  if (!h) return;
  const jail = jailOf(game);
  if (diceFor(game, `jail.out|${who}`).next() >= chanceOut(game, who)) {
    game.setFlag(who, 'held', { ...h, loose: 0, ran: true, until: h.until + 24 * 60 } as never);
    game.narrate(`${say(game, 'jail.escape.caught', {}, { who })} That is another day.`, 'bad');
    const k = jailer(game);
    if (k) game.relate(k.id, who, { [AXES.trust]: -20, [AXES.affection]: -6 });
    return;
  }
  const left = hoursLeft(game, h);
  sendHome(game, h);
  game.emit('jail.out', { who, at: game.world.time, ran: true });
  game.narrate(say(game, 'jail.escape.out', { kept: jail.kept }, { who }), 'warn');
  layCharge(game, who, {
    what: `${h.what}, and getting out of ${jail.long.holds}`,
    fine: five((h.fine ?? 40) * 1.5) + 100,
    hours: Math.min(240, Math.round(left / lengthOf(game)) + 24),
  });
  game.remember(who, [], `Got out of ${jail.long.holds} by myself.`, { kind: 'life', salience: 9 });
  game.interrupt('You are out.');
}

/** They look for whoever got out, at home first. What was left behind comes back once it is settled. */
export function stepRun(game: Game, who: Id): void {
  const run: Run | null = runOf(game.world, who);
  if (!run || heldOf(game.world, who)) return;
  const c = chargeOf(game, who);
  if (!c) {
    game.emit('jail.back', { who });
    if (Object.keys(run.kept).length) game.narrate(`Somebody brings round ${jailOf(game).kept}, with your things in it. So that is settled.`, 'good');
    return;
  }
  if (c.caught || game.world.time - run.at < 180 || game.world.time % 60 >= 15) return;
  const me = game.char(who);
  const at = game.world.places[me.location];
  const looked = me.location === me.homeId ? 0.09 : at?.district === game.world.places[run.place]?.district ? 0.04 : 0;
  if (diceFor(game, `jail.looking|${who}`).next() < looked) {
    const how = me.location === me.homeId ? 'There is a knock, and they don’t wait for an answer.' : 'Somebody has been asking for you by name.';
    layCharge(game, who, { what: c.what, fine: 0, hours: 0 }, how);
  }
}

// ---- what there is to choose

export function registerWays(api: ModApi): void {
  const me = (ctx: ActionCtx) => ctx.actor.id;
  const inCell = (ctx: ActionCtx) => {
    const h = ctx.actor.isPlayer ? heldOf(ctx.world, me(ctx)) : null;
    return h?.as === 'cell' && !outOfCell(h) ? h : null;
  };
  const set = (ctx: ActionCtx, by: Partial<Held>) => ctx.game.setFlag(me(ctx), 'held', { ...heldOf(ctx.world, me(ctx))!, ...by } as never);
  const base = { category: 'Jail' } as const;

  api.action({
    ...base,
    id: 'jail.bail',
    label: (ctx) => `Leave ${money(pledgeFor(inCell(ctx)!))} as a pledge and go home till the hearing`,
    visible: (ctx) => !!inCell(ctx) && ctx.game.content.stats.has(MONEY),
    available: (ctx) => whyNoBail(ctx.game, me(ctx)) ?? (ctx.game.stat(me(ctx), MONEY) >= pledgeFor(inCell(ctx)!) || 'You don’t have that much.'),
    minutes: 20,
    perform: (ctx) => letOutOnBail(ctx.game, me(ctx)),
  });
  api.action({
    ...base,
    id: 'jail.hearing',
    label: (ctx) => `Ask ${courtOf(ctx.game).who} to hear you`,
    visible: (ctx) => !!inCell(ctx),
    available(ctx) {
      const h = inCell(ctx)!;
      if (h.heard) return 'You have been heard. That was it.';
      if (h.hearing !== undefined) return `They hear you ${whenSaid(ctx.game, h.hearing)} at ${minuteOfDay(h.hearing) / 60}:00.`;
      return nextHearing(ctx.world.time) < h.until || 'You will be out before anybody has time for it.';
    },
    minutes: 5,
    perform(ctx) {
      const at = nextHearing(ctx.world.time);
      set(ctx, { hearing: at });
      ctx.game.narrate(`${cap(courtOf(ctx.game).who)} will hear you ${whenSaid(ctx.game, at)} at ${minuteOfDay(at) / 60}:00.`, 'info');
    },
  });
  api.action({
    ...base,
    id: 'jail.send',
    label: 'Send word to somebody',
    visible: (ctx) => !!inCell(ctx),
    variants(ctx) {
      const all = friendsOf(ctx.game, me(ctx)).map((c) => ({ key: c.id, label: `Send word to ${c.name}` }));
      return all.length ? all : [{ key: 'nobody', label: 'Send word to somebody' }];
    },
    available(ctx) {
      if (inCell(ctx)!.asked?.some((a) => a.at !== undefined)) return 'You are waiting for an answer.';
      return ctx.variant?.key !== 'nobody' || 'You can’t think of anybody who would come.';
    },
    minutes: 10,
    perform(ctx) {
      const id = ctx.variant!.key;
      const t = ctx.world.time + 90 + Math.floor(diceFor(ctx.game, `jail.send|${id}`).next() * 8) * 15;
      const at = minuteOfDay(t);
      // Nobody is let in at night.
      const when = at < 8 * 60 ? t - at + 8 * 60 : at >= 21 * 60 ? t - at + MINUTES_PER_DAY + 8 * 60 : t;
      set(ctx, { asked: [...(inCell(ctx)?.asked ?? []), { id, at: when }] });
      ctx.game.narrate(say(ctx.game, 'jail.sent', { name: first(ctx.game.char(id)) }, { who: me(ctx) }), 'info');
    },
  });
  api.action({
    ...base,
    id: 'jail.chore',
    label: (ctx) => `${courtOf(ctx.game).chore} (an hour less to go)`,
    description: 'Every hour of it is an hour less in here, up to a third of your time.',
    visible: (ctx) => !!inCell(ctx),
    available(ctx) {
      const h = inCell(ctx)!;
      const at = minuteOfDay(ctx.world.time);
      if (at < 7 * 60 || at >= 20 * 60) return 'There is no work at this hour.';
      if ((h.worked ?? 0) >= Math.floor(((h.until - h.since) / 60 + (h.worked ?? 0)) * WORK_COUNTS)) return 'That is all that can be taken off.';
      if (h.until - ctx.world.time <= 120) return 'You are nearly out as it is.';
      return ctx.game.stat(me(ctx), 'need.energy') >= 20 || 'You are too tired for that.';
    },
    minutes: 60,
    perform(ctx) {
      const h = inCell(ctx);
      if (!h) return;
      const { game } = ctx;
      set(ctx, { until: Math.max(game.world.time + 15, h.until - 60), worked: (h.worked ?? 0) + 1 });
      game.addStats(me(ctx), { 'need.energy': -8, 'need.hygiene': -5, 'need.fun': 1, 'skill.fitness': 0.2 });
      const k = jailer(game);
      if (k) game.relate(k.id, me(ctx), { [AXES.trust]: 2, [AXES.familiarity]: 2 });
      game.narrate(`${say(game, 'jail.chored', {}, { who: me(ctx) })} An hour less to go.`, 'good');
    },
  });
  api.action({
    ...base,
    id: 'jail.loosen',
    label: (ctx) => `Work at ${courtOf(ctx.game).weak}`,
    description: 'It takes several nights, and it is louder by day.',
    visible: (ctx) => !!inCell(ctx) && (inCell(ctx)!.loose ?? 0) < TO_LOOSEN,
    available: (ctx) => ctx.game.stat(me(ctx), 'need.energy') >= 12 || 'You are too tired for that.',
    minutes: 60,
    perform(ctx) {
      const h = inCell(ctx);
      if (!h) return;
      const { game } = ctx;
      const { weak } = courtOf(game);
      game.addStats(me(ctx), { 'need.energy': -6 });
      if (diceFor(game, `jail.loosen|${me(ctx)}|${h.loose ?? 0}`).next() < (listening(game, me(ctx)) ? hears(game, jailer(game)!) : 0.08)) {
        set(ctx, { loose: Math.max(0, (h.loose ?? 0) - 3), ran: true, until: h.until + 12 * 60 });
        const k = jailer(game);
        if (k) game.relate(k.id, me(ctx), { [AXES.trust]: -10 });
        return game.narrate(`${say(game, 'jail.loosen.heard', { weak }, { who: me(ctx) })} Twelve hours more.`, 'bad');
      }
      const loose = (h.loose ?? 0) + 1;
      set(ctx, { loose });
      game.narrate(
        loose >= TO_LOOSEN ? `${cap(weak)} gives. It would hold nobody now.` : say(game, 'jail.loosened', { weak }, { who: me(ctx) }),
        'info',
      );
    },
  });
  api.action({
    ...base,
    id: 'jail.escape',
    label: 'Get out',
    description: 'Your things stay behind, and they will come looking for you.',
    visible: (ctx) => (inCell(ctx)?.loose ?? 0) >= TO_LOOSEN,
    minutes: 10,
    perform: (ctx) => getOut(ctx.game, me(ctx)),
  });
  api.action({
    ...base,
    id: 'jail.plead',
    label: 'Your hearing',
    urgency: () => 1,
    priority: 20,
    visible: (ctx) => !!ctx.actor.isPlayer && !!courtNow(ctx.game, me(ctx)),
    variants(ctx) {
      const speaks = ctx.world.characters[(heldOf(ctx.world, me(ctx)) ?? bailOf(ctx.game, me(ctx)))?.speaks ?? ''];
      return [
        { key: 'sorry', label: 'Say that you are sorry' },
        { key: 'explain', label: 'Say that it wasn’t like that' },
        ...(speaks && !isDead(speaks) ? [{ key: 'friend', label: `Let ${first(speaks)} speak for you` }] : []),
        { key: 'quiet', label: 'Say nothing' },
      ];
    },
    // Answered there and then: nobody should wonder whether they were heard.
    minutes: 0,
    perform: (ctx) => heard(ctx.game, me(ctx), (ctx.variant?.key ?? 'quiet') as 'sorry'),
  });
}
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
