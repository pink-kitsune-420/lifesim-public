// Residents with each other (T-402): when two of them are in the same place they talk, and it goes well or badly
// depending on their moods, their history and their personalities. Over weeks that adds up to friendships, falling
// out, new couples and breakups. Each of those is a story event with the reason, built from the pair's record.

import { computeMood, doing, isResident } from '@lifesim/mod-core-life';
import {
  clampStat,
  dayOf,
  initialStat,
  MINUTES_PER_DAY,
  Rng,
  romanceAllowed,
  WEEKDAYS,
  type Game,
  type Id,
  type Json,
  type ModApi,
  type World,
} from '@lifesim/engine';
import { addFact } from './gossip';
import { AXES } from './index';
import { watchingFrom, witness, witnessBond } from './moments';

export type BondKind = 'met' | 'friends' | 'fell-out' | 'couple' | 'breakup';

export interface Bond {
  a: Id;
  b: Id;
  kind: BondKind;
  reason: string;
}

/** What two residents' time together has been like. */
export interface Drift {
  good: number;
  bad: number;
  /** Hours together per place. */
  places: Record<Id, number>;
  /** When the last few arguments were, and where the last one was. */
  bads: number[];
  badPlace?: Id;
  since: number;
  lastTogether?: number;
}

const pairKey = (a: Id, b: Id) => [a, b].sort().join('|');
const store = (world: World) => (world.flags.drift as unknown as Record<string, Drift> | undefined) ?? {};
export const driftOf = (game: Game, a: Id, b: Id): Drift | undefined => store(game.world)[pairKey(a, b)];

/** Their partner, if they have one. */
export function partnerOf(game: Game, who: Id): Id | undefined {
  const rels = game.world.relations[who] ?? {};
  return Object.keys(rels).find((other) => rels[other]?.flags.partner === true);
}

/** Whoever `who` is with: a partner, or someone they're dating (T-603). */
export function attachedTo(game: Game, who: Id): Id | undefined {
  const rels = game.world.relations[who] ?? {};
  return Object.keys(rels).find((other) => rels[other]?.flags.partner === true || !!rels[other]?.flags.dating);
}

const FRIENDLY: Record<string, number> = { friendly: 0.05, outgoing: 0.03, grumpy: -0.06, shy: -0.01 };
/** How easily two people get on: friendly traits help, grumpy ones don't, shared interests do. */
function compat(game: Game, a: Id, b: Id): number {
  const ta = game.char(a).traits;
  const tb = game.char(b).traits;
  let x = 0;
  for (const t of [...ta, ...tb]) x += FRIENDLY[t] ?? 0;
  x += ta.filter((t) => tb.includes(t) && !(t in FRIENDLY)).length * 0.03;
  return x;
}

/** A roll that depends only on the world seed, the time and the pair: it leaves the game's shared dice alone. */
function roll(game: Game, a: Id, b: Id, salt: string): number {
  const s = `${game.world.seed}|${game.world.time}|${pairKey(a, b)}|${salt}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return Rng.fromSeed(h >>> 0).next();
}

const min2 = (game: Game, a: Id, b: Id, axis: string) => Math.min(game.axis(a, b, axis), game.axis(b, a, axis));
const max2 = (game: Game, a: Id, b: Id, axis: string) => Math.max(game.axis(a, b, axis), game.axis(b, a, axis));
const both = (game: Game, a: Id, b: Id, d: Record<string, number>) => {
  game.relate(a, b, d);
  game.relate(b, a, d);
};
const placeName = (game: Game, id?: Id) => (id && game.world.places[id]?.name) || 'somewhere';
const topPlace = (game: Game, r: Drift) => placeName(game, Object.entries(r.places).sort((x, y) => y[1] - x[1])[0]?.[0]);

/** Why the bond changed, from the record. */
function reasonFor(game: Game, kind: BondKind, r: Drift): string {
  const now = game.world.time;
  switch (kind) {
    case 'met':
      return `they kept running into each other at ${topPlace(game, r)}`;
    case 'friends':
    case 'couple':
      return `after ${r.good} good conversations, mostly at ${topPlace(game, r)}`;
    case 'fell-out':
    case 'breakup': {
      const last = r.lastTogether ?? r.since;
      const apart = Math.floor((now - last) / MINUTES_PER_DAY);
      if (kind === 'breakup' && apart >= 3)
        return `they barely saw each other: ${r.lastTogether === undefined ? `not once in ${apart} days` : `last together ${apart} days ago`}`;
      const n = r.bads.filter((t) => now - t < 14 * MINUTES_PER_DAY).length || r.bad;
      return `after ${n} argument${n === 1 ? '' : 's'}, the last at ${placeName(game, r.badPlace)} on ${WEEKDAYS[dayOf(r.bads.at(-1) ?? now) % 7]}`;
    }
  }
}

const FACT: Partial<Record<BondKind, [string, number]>> = {
  friends: ['{A} and {B} have become good friends.', 1],
  'fell-out': ['{A} and {B} fell out.', 3],
  couple: ['{A} and {B} are seeing each other.', 4],
  breakup: ['{A} and {B} broke up.', 4],
};
const MEMORY: Record<BondKind, [string, number]> = {
  met: ['Got talking to {B}: {reason}.', 2],
  friends: ['{B} and I have become good friends.', 4],
  'fell-out': ['I fell out with {B}, {reason}.', 5],
  couple: ["{B} and I are together now. It's new.", 7],
  breakup: ['{B} and I broke up: {reason}.', 7],
};

function bond(game: Game, a: Id, b: Id, kind: BondKind): void {
  // No record: they have never been in the same place since the game began.
  const r = driftOf(game, a, b) ?? { good: 0, bad: 0, places: {}, bads: [], since: 0 };
  const reason = reasonFor(game, kind, r);
  game.emit('social.bond', { a, b, kind, reason } satisfies Bond);
  witnessBond(game, a, b, kind);
  const [A, B] = [game.char(a), game.char(b)];
  for (const [me, other] of [
    [A, B],
    [B, A],
  ] as const) {
    const [text, salience] = MEMORY[kind];
    game.remember(me.id, [other.id], text.replace('{B}', other.name).replace('{reason}', reason), { kind: `bond:${kind}`, salience });
  }
  const fact = FACT[kind];
  if (fact)
    addFact(
      game,
      {
        id: `bond:${kind}:${pairKey(a, b)}:${game.world.time}`,
        about: [a, b],
        text: fact[0].replace('{A}', A.name).replace('{B}', B.name),
        kind: 'event',
        juicy: fact[1],
      },
      [a, b],
    );
}

/** Thresholds, checked after the pair's hour together and daily for couples. */
function checkBonds(game: Game, a: Id, b: Id): void {
  const rel = game.rel(a, b).flags;
  const fam = min2(game, a, b, AXES.familiarity);
  const aff = min2(game, a, b, AXES.affection);
  const ten = max2(game, a, b, AXES.tension);
  if (rel.partner) {
    if (aff <= 20 || ten >= 50) bond(game, a, b, 'breakup');
    return;
  }
  if (ten >= 50 && !rel.fellOut) return bond(game, a, b, 'fell-out');
  if (rel.fellOut) return;
  if (romanceAllowed(game.world, a, b) && !attachedTo(game, a) && !attachedTo(game, b) && min2(game, a, b, AXES.attraction) >= 50 && aff >= 55)
    return bond(game, a, b, 'couple');
  if (!rel.friends && aff >= 50 && fam >= 50) bond(game, a, b, 'friends');
}

interface Row {
  pair: string;
  place: Id;
  how: 'seen' | 'good' | 'bad';
  /** Relationship changes, the same both ways (applied here rather than as two relation.add events per pair). */
  d?: Record<string, number>;
}

export function registerDrift(api: ModApi): void {
  api.event<{ rows: Row[] }>({
    id: 'social.together',
    noise: true,
    reduce(world, d, content) {
      const all = { ...store(world) };
      for (const row of d.rows) {
        if (row.d) {
          const [a, b] = row.pair.split('|') as [Id, Id];
          for (const [x, y] of [
            [a, b],
            [b, a],
          ] as const) {
            const rel = ((world.relations[x] ??= {})[y] ??= { axes: {}, flags: {} });
            for (const [axis, delta] of Object.entries(row.d)) {
              // The engine's age guard, as in relation.add: romantic axes never move when a minor is involved.
              if (content.stats.get(axis)?.romantic && !romanceAllowed(world, a, b)) continue;
              rel.axes[axis] = clampStat(content, axis, (rel.axes[axis] ?? initialStat(content, axis)) + delta);
            }
          }
        }
        const r: Drift = structuredClone(all[row.pair]) ?? { good: 0, bad: 0, places: {}, bads: [], since: world.time };
        r.places[row.place] = (r.places[row.place] ?? 0) + 1;
        r.lastTogether = world.time;
        if (row.how === 'good') r.good++;
        if (row.how === 'bad') {
          r.bad++;
          r.bads = [...r.bads, world.time].slice(-5);
          r.badPlace = row.place;
        }
        all[row.pair] = r;
      }
      world.flags.drift = all as unknown as Json;
    },
  });
  api.event<Bond>({
    id: 'social.bond',
    reduce(world, d) {
      for (const [x, y] of [
        [d.a, d.b],
        [d.b, d.a],
      ]) {
        const rel = ((world.relations[x!] ??= {})[y!] ??= { axes: {}, flags: {} });
        if (d.kind === 'met') rel.flags.knowsName = true;
        if (d.kind === 'friends') rel.flags.friends = true;
        if (d.kind === 'fell-out') {
          delete rel.flags.friends;
          rel.flags.fellOut = true;
        }
        if (d.kind === 'couple') rel.flags.partner = true;
        if (d.kind === 'breakup') {
          delete rel.flags.partner;
          delete rel.flags.friends;
        }
      }
    },
  });

  api.system({
    id: 'social.together',
    every: 60,
    run(game) {
      const here = new Map<Id, Id[]>();
      for (const c of Object.values(game.world.characters)) {
        if (!isResident(c) || game.world.places[c.location]?.hidden) continue;
        here.set(c.location, [...(here.get(c.location) ?? []), c.id]);
      }
      const rows: Row[] = [];
      const touched: [Id, Id][] = [];
      for (const [place, ids] of here) {
        for (let i = 0; i < ids.length; i++)
          for (let j = i + 1; j < ids.length; j++) {
            const [a, b] = [ids[i]!, ids[j]!];
            const pair = pairKey(a, b);
            if (!game.rel(a, b).flags.knowsName || !game.rel(b, a).flags.knowsName) {
              rows.push({ pair, place, how: 'seen', d: { [AXES.familiarity]: 1 } });
              if (min2(game, a, b, AXES.familiarity) + 1 >= 20) touched.push([a, b]);
              continue;
            }
            const working = [a, b].some((x) => doing(game, game.char(x)) === 'working');
            if (roll(game, a, b, 'talk') >= (working ? 0.3 : 0.7)) {
              rows.push({ pair, place, how: 'seen' });
              continue;
            }
            const mood = (computeMood(game, a) + computeMood(game, b)) / 2;
            const tension = (game.axis(a, b, AXES.tension) + game.axis(b, a, AXES.tension)) / 2;
            const c = compat(game, a, b);
            const pBad = Math.max(0.02, Math.min(0.6, 0.06 + (55 - mood) / 120 + tension / 150 - c));
            if (roll(game, a, b, 'how') < pBad) {
              rows.push({ pair, place, how: 'bad', d: { [AXES.tension]: 5, [AXES.affection]: -2 } });
            } else {
              const partners = game.rel(a, b).flags.partner === true;
              const aff = min2(game, a, b, AXES.affection);
              const d: Record<string, number> = { [AXES.familiarity]: 2, [AXES.tension]: -1 };
              if (partners) d[AXES.affection] = aff < 90 ? 2 : 0;
              else d[AXES.affection] = (aff < 60 ? 1 : 0) + (c > 0 && aff < 75 ? 1 : 0);
              // Between single adults who like each other, sometimes more than that.
              const single = !attachedTo(game, a) && !attachedTo(game, b);
              if (single && romanceAllowed(game.world, a, b) && aff >= 40 && min2(game, a, b, AXES.familiarity) >= 40) {
                const p = min2(game, a, b, AXES.attraction) >= 30 ? 0.5 : 0.25;
                if (roll(game, a, b, 'spark') < p) d[AXES.attraction] = 1;
              }
              rows.push({ pair, place, how: 'good', d });
            }
            touched.push([a, b]);
          }
      }
      if (rows.length) game.emit('social.together', { rows });
      // Each player sees what happened in the room they're in (T-901).
      for (const me of game.players()) {
        const watching = watchingFrom(game, me);
        if (!watching) continue;
        const there = rows
          .filter((r) => r.place === watching)
          .map((r) => {
            const [a, b] = r.pair.split('|') as [Id, Id];
            return { a, b, how: r.how };
          });
        game.as(me, () => witness(game, there));
      }
      for (const [a, b] of touched) {
        if (!game.rel(a, b).flags.knowsName) bond(game, a, b, 'met');
        else checkBonds(game, a, b);
      }
    },
  });

  // Daily at 04:00 (tempers cool in social's own daily drift): couples who don't see each other drift apart.
  api.system({
    id: 'social.couples',
    every: MINUTES_PER_DAY,
    offset: 240,
    run(game) {
      const now = game.world.time;
      const residents = Object.values(game.world.characters).filter(isResident);
      for (const x of residents)
        for (const y of residents) {
          if (x.id >= y.id) continue;
          const rel = game.world.relations[x.id]?.[y.id];
          if (!rel?.flags.partner) continue;
          {
            const r = driftOf(game, x.id, y.id);
            const last = r?.lastTogether ?? r?.since ?? 0;
            if (now - last >= 3 * MINUTES_PER_DAY) both(game, x.id, y.id, { [AXES.affection]: -1 });
            checkBonds(game, x.id, y.id);
          }
        }
    },
  });
}
