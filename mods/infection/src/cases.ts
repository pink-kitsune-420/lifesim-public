// Who has what, how far along it is, and what becomes of them. Everything is on the game's clock and saved on the
// person, so it goes on in every view and on a server alike.
import type { Character, Game, Id } from '@lifesim/engine';
import { die, fallenOf, isDead, isLost, knockOut, sendOff } from '@lifesim/mod-combat';
import { conditionOf, strainOf, strains, type Strain, type Way } from './strains';

export interface Case {
  /** Index into the strain's stages. */
  stage: number;
  since: number;
  until: number;
  how: Way;
  /** Where on the body, for a bite or a scratch. */
  zone?: string;
  from?: Id;
  /** Whether it will come to anything. Nobody knows until the first stage is over, or a test says so. */
  takes: boolean;
  cleaned?: boolean;
  /** Tested, so they know. */
  known?: boolean;
  /** Doses of what puts it off: each is worth less than the last. */
  doses?: number;
}
export interface Lost {
  strain: Id;
  at: number;
  /** A sample has been taken since they last got up. */
  sampled?: boolean;
}

const HOUR = 60;
const DAY = 1440;
/** Up to this long after they turned there is somebody to bring back. */
export const BACK_WITHIN = 14 * DAY;

export type Outbreak = 'world' | 'on' | 'off';
/** Whether any of this goes on here. */
export const outbreak = (game: Game): boolean => {
  // The views ask in every world, with or without this mod in it.
  if (!game.content.worldOptions.has('infection.outbreak')) return false;
  const o = game.option<Outbreak>('infection.outbreak');
  return o === 'on' || (o === 'world' && !!game.world.flags.outbreak);
};
const PACE: Record<string, number> = { slow: 3, usual: 1, fast: 0.4 };
const pace = (game: Game) => PACE[game.option<string>('infection.pace')] ?? 1;
/** Whether it can take this person for good. */
export function canTurn(game: Game, who: Id): boolean {
  const o = game.option<string>('infection.turning');
  return o === 'anyone' || (o === 'others' && !game.char(who).isPlayer);
}

type Cases = Record<Id, Case>;
export const casesOf = (game: Game, who: Id): Cases => (game.world.characters[who]?.flags.strains as unknown as Cases | undefined) ?? {};
export const caseOf = (game: Game, who: Id, strain: Id): Case | null => casesOf(game, who)[strain] ?? null;
export const lostOf = (c: Character | undefined): Lost | null => (c?.flags.lost as unknown as Lost | undefined) ?? null;
export const stageOf = (s: Strain, c: Case) => s.stages[Math.min(c.stage, s.stages.length - 1)]!;
/** Past the point where they could be fooling themselves. */
export const isIllWith = (c: Case | null): boolean => !!c && c.stage > 0;
const immune = (game: Game, who: Id, strain: Id) =>
  Number((game.world.characters[who]?.flags.immuneTo as Record<Id, number> | undefined)?.[strain] ?? 0) > game.world.time;

export type Blood = 'usual' | 'resistant' | 'immune' | 'unknown';
/** What the fever finds in them. For `unknown` it is decided by the world, one life in three, and nobody is told. */
export function bloodKind(game: Game, who: Id): Exclude<Blood, 'unknown'> {
  if (!game.world.characters[who]?.isPlayer) return 'usual';
  const o = game.option<Blood>('infection.blood');
  return o === 'unknown' ? ((Math.imul(game.world.seed + who.length, 2654435761) >>> 0) % 3 === 0 ? 'immune' : 'usual') : o;
}
/** Immune, and has reason to know it. */
export const knownImmune = (game: Game, who: Id): boolean =>
  bloodKind(game, who) === 'immune' && (game.option<Blood>('infection.blood') === 'immune' || !!game.char(who).flags.knowsImmune);

const setCase = (game: Game, who: Id, strain: Id, c: Case | null) => game.emit('infection.case', { who, strain, case: c as never });
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** How grey somebody goes who has turned. */
const TURNED_PALLOR = 0.62;
/** The flags of someone who turned before the story begins, for a setting that starts with them. */
export const turnedFlags = (strain: Id, at: number) => ({ lost: { strain, at }, pallor: TURNED_PALLOR });

function showPallor(game: Game, who: Id): void {
  const worst = lostOf(game.char(who))
    ? TURNED_PALLOR
    : Math.max(0, ...strains(game).map((s) => (caseOf(game, who, s.id) ? (stageOf(s, caseOf(game, who, s.id)!).pallor ?? 0) : 0)));
  if (Number(game.char(who).flags.pallor ?? 0) !== worst) game.setFlag(who, 'pallor', worst || null);
}

/** Someone may have caught it. True if there is now something to worry about. */
export function expose(game: Game, who: Id, strain: Id, how: Way, opts: { from?: Id; zone?: string; takes?: boolean } = {}): boolean {
  const s = strainOf(game, strain);
  const c = game.world.characters[who];
  if (!s || !c || !outbreak(game) || isDead(c) || isLost(c) || c.age < 18 || immune(game, who, strain)) return false;
  const now = game.world.time;
  const blood = s.ends === 'turns' ? bloodKind(game, who) : 'usual';
  const chance = (s.catches[how] ?? 0) * (blood === 'resistant' ? 0.5 : 1);
  const takes = (opts.takes ?? game.rng.next() < chance) && blood !== 'immune';
  const had = caseOf(game, who, strain);
  // Bitten again: it can only make things worse.
  if (had) {
    if (takes && !had.takes) setCase(game, who, strain, { ...had, takes: true, cleaned: false, known: false });
    return false;
  }
  if (how === 'air' && !takes) return false;
  const fresh: Case = {
    stage: 0,
    since: now,
    until: now + Math.round(s.stages[0]!.hours * HOUR * pace(game) * (blood === 'resistant' ? 1.6 : 1)),
    how,
    takes,
    ...(opts.zone ? { zone: opts.zone } : {}),
    ...(opts.from ? { from: opts.from } : {}),
  };
  setCase(game, who, strain, fresh);
  if (c.isPlayer) game.narrate(s.stages[0]!.feels, how === 'air' ? 'info' : 'warn');
  if (how !== 'air')
    game.remember(who, opts.from ? [opts.from] : [], how === 'bite' ? 'Was bitten.' : 'Was scratched, and it broke the skin.', {
      kind: 'health',
      salience: 9,
    });
  return true;
}

/** It is over, one way or another. */
export function clear(game: Game, who: Id, strain: Id, immuneDays = 0): void {
  const s = strainOf(game, strain);
  if (!s) return;
  setCase(game, who, strain, null);
  for (const st of s.stages) if (game.hasCondition(who, conditionOf(s.id, st.id))) game.addCondition(who, conditionOf(s.id, st.id), 0);
  if (immuneDays)
    game.setFlag(who, 'immuneTo', {
      ...(game.char(who).flags.immuneTo as object | undefined),
      [strain]: game.world.time + immuneDays * DAY,
    } as never);
  showPallor(game, who);
}

/** They stop being who they were. */
export function turn(game: Game, who: Id, strain: Id): void {
  const s = strainOf(game, strain)!;
  const c = game.char(who);
  if (isLost(c) || isDead(c)) return;
  if (c.isPlayer) {
    game.narrate('You forget what you were about to say, and then what saying is.', 'bad');
    clear(game, who, strain);
    return die(game, who, s.label.toLowerCase(), true);
  }
  clear(game, who, strain);
  game.setFlag(who, 'appointment', null);
  game.setFlag(who, 'lost', { strain, at: game.world.time } satisfies Lost as never);
  showPallor(game, who);
  const me = game.player;
  const near = c.location === me.location;
  if (!near && !game.rel(me.id, who).flags.knowsName) return;
  const name = cap(game.displayName(me.id, who));
  game.narrate(
    near
      ? `${name} stops talking in the middle of a word. When ${game.vars(who).they} look${game.vars(who).s} up, there is nobody there.`
      : `Word reaches you: ${name} has turned.`,
    'bad',
  );
  if (near) game.interrupt(`${name} has turned.`);
  game.remember(me.id, [who], `${name} turned.`, { kind: 'life', salience: 9 });
}

/** Themselves again, if it isn't too late. */
export function bringBack(game: Game, who: Id): void {
  const l = lostOf(game.char(who));
  if (!l) return;
  game.setFlag(who, 'lost', null);
  clear(game, who, l.strain, 365);
  knockOut(game, who, 3 * HOUR, 'the cure');
}

/** The next thing it does to them. */
function onward(game: Game, who: Id, s: Strain, c: Case): void {
  const me = !!game.char(who).isPlayer;
  const now = game.world.time;
  if (c.stage === 0 && !c.takes) {
    clear(game, who, s.id);
    if (!me) return;
    if (s.ends === 'turns' && c.how !== 'air' && bloodKind(game, who) === 'immune' && !game.char(who).flags.knowsImmune) {
      game.setFlag(who, 'knowsImmune', true);
      game.narrate('You wait for the shivering, and it doesn’t come. It should have. The skin round it is pink and warm. It can’t have you.', 'good');
      game.remember(who, [], 'Was bitten, and the fever never came. It can’t have me.', { kind: 'life', salience: 10 });
    } else game.narrate(`The ${c.how} is only a ${c.how}. It is going to heal, and so are you.`, 'good');
    return;
  }
  const next = s.stages[c.stage + 1];
  if (next) {
    const until = now + Math.round(next.hours * HOUR * pace(game) * (s.ends === 'turns' && bloodKind(game, who) === 'resistant' ? 1.6 : 1));
    for (const st of s.stages) if (game.hasCondition(who, conditionOf(s.id, st.id))) game.addCondition(who, conditionOf(s.id, st.id), 0);
    setCase(game, who, s.id, { ...c, stage: c.stage + 1, since: now, until, known: true });
    game.addCondition(who, conditionOf(s.id, next.id), Math.ceil((until - now) / HOUR) + 1);
    showPallor(game, who);
    if (me) {
      game.narrate(next.feels, 'bad');
      game.interrupt(`${s.label}: ${next.label.toLowerCase()}.`);
    } else if (next.shows) sendOff(game, who, until - now);
    return;
  }
  if (s.ends === 'turns' && canTurn(game, who)) return turn(game, who, s.id);
  clear(game, who, s.id, s.ends === 'turns' ? 365 : 30);
  if (s.ends === 'turns') game.addStats(who, { 'need.energy': -45, 'need.food': -30 });
  if (me)
    game.narrate(
      s.ends === 'turns'
        ? 'You wake in wet sheets, weak as a kitten, and you know your own name. The fever has broken.'
        : `The ${s.label.toLowerCase()} lets go of you at last.`,
      'good',
    );
}

/** An hour of it, for one person. */
export function stepCases(game: Game, who: Id): void {
  for (const [id, c] of Object.entries(casesOf(game, who))) {
    const s = strainOf(game, id);
    if (!s) {
      setCase(game, who, id, null);
      continue;
    }
    if (isDead(game.char(who))) return;
    // Weakened by something else, this goes quicker.
    const haste = Math.max(1, ...strains(game).map((o) => (o.id !== id && isIllWith(caseOf(game, who, o.id)) ? (o.hastens ?? 1) : 1)));
    const until = Math.round(c.until - (haste - 1) * HOUR);
    if (game.world.time >= until) {
      onward(game, who, s, c);
      continue;
    }
    if (until !== c.until) setCase(game, who, id, { ...c, until });
    const drains = Object.entries(stageOf(s, c).drains ?? {}).filter(([k]) => game.content.stats.has(k));
    if (drains.length) game.addStats(who, Object.fromEntries(drains.map(([k, v]) => [k, -v])));
  }
}

/** Switched off, nobody was ever ill. */
export function clearAll(game: Game): void {
  for (const c of Object.values(game.world.characters)) {
    for (const id of Object.keys(casesOf(game, c.id))) if (strainOf(game, id)) clear(game, c.id, id);
    if (isLost(c)) {
      game.setFlag(c.id, 'lost', null);
      showPallor(game, c.id);
    }
  }
}

// ---- What can be done about it

/** 0 to 1: the chance that cleaning it now gets it all out. */
export const cleanChance = (game: Game, c: Case): number => Math.max(0, 0.65 - ((game.world.time - c.since) / HOUR) * 0.25);

/** Washed out as well as it can be. Whether that was enough shows later. */
export function clean(game: Game, who: Id, strain: Id): void {
  const c = caseOf(game, who, strain);
  if (!c || c.cleaned) return;
  const out = game.rng.next() < cleanChance(game, c);
  setCase(game, who, strain, { ...c, cleaned: true, takes: c.takes && !out });
}

/** Hours the next dose is worth. */
export const holdsFor = (c: Case): number => [24, 18, 12, 8][c.doses ?? 0] ?? 5;

/** The medicine for it. Returns the hours it bought, or took off. */
export function medicate(game: Game, who: Id, strain: Id): number {
  const s = strainOf(game, strain)!;
  const c = caseOf(game, who, strain)!;
  if (s.medicine.does === 'holds') {
    const hours = holdsFor(c);
    setCase(game, who, strain, { ...c, until: c.until + hours * HOUR, doses: (c.doses ?? 0) + 1 });
    const cond = conditionOf(s.id, stageOf(s, c).id);
    if (c.stage > 0) game.addCondition(who, cond, Math.ceil((c.until - game.world.time) / HOUR) + hours + 1);
    return hours;
  }
  const left = Math.max(0, c.until - game.world.time);
  setCase(game, who, strain, { ...c, until: game.world.time + Math.round(left / 2), doses: (c.doses ?? 0) + 1 });
  return Math.round(left / 2 / HOUR);
}

/** Find out for certain. */
export function test(game: Game, who: Id): { strain: Strain; takes: boolean }[] {
  return Object.entries(casesOf(game, who)).flatMap(([id, c]) => {
    const strain = strainOf(game, id);
    if (!strain) return [];
    setCase(game, who, id, { ...c, known: true });
    return [{ strain, takes: c.takes }];
  });
}

/** Anyone here lying knocked out who isn't themselves. */
export const lostDown = (game: Game, place: Id): Character[] =>
  Object.values(game.world.characters).filter((c) => c.location === place && isLost(c) && fallenOf(c)?.how === 'out');
