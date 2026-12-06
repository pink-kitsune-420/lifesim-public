// Shared history (T-302): one thread per pair of people, with counts ("talked 12 times, one argument") and the beats
// that matter (when they met, the first argument, promises kept or broken). Built from what happened, through one
// event, so it is in the save and replays. The scene card shows the top three beats.

import { dayOf, type Game, type Id, type Json, type ModApi, type World } from '@lifesim/engine';
import { describePledge, type Pledge } from './promises';

export type BeatKind = 'met' | 'number' | 'argument' | 'promise-kept' | 'promise-broken' | 'helped' | 'lie';

export interface Beat {
  kind: BeatKind;
  t: number;
  place?: Id;
  /** Who did it (for promises: the promiser). */
  by?: Id;
  /** The promise, for promise beats. */
  pledge?: Pledge;
  /** How much it matters for "the top three". */
  weight: number;
  first?: boolean;
}

export interface Thread {
  pair: [Id, Id];
  met?: number;
  metAt?: Id;
  talks: number;
  arguments: number;
  kept: number;
  broken: number;
  lastArgument?: number;
  beats: Beat[];
}

type Note = { a: Id; b: Id; kind: BeatKind | 'talk'; place?: Id; by?: Id; pledge?: Pledge };

const WEIGHT: Record<BeatKind, number> = { met: 5, number: 3, argument: 2, 'promise-kept': 3, 'promise-broken': 5, helped: 4, lie: 6 };
const FIRST_ARGUMENT = 5;
/** Arguments closer together than this are the same argument. */
const SAME_ARGUMENT = 120;
const MAX_BEATS = 20;

const keyOf = (a: Id, b: Id) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const threads = (world: World) => (world.flags.threads as unknown as Record<string, Thread> | undefined) ?? {};

export function threadOf(game: Game, a: Id, b: Id): Thread | undefined {
  return threads(game.world)[keyOf(a, b)];
}

/** Record something between two people (a talk, or a beat). */
export function noteBeat(game: Game, a: Id, b: Id, kind: Note['kind'], extra: Omit<Note, 'a' | 'b' | 'kind'> = {}): void {
  game.emit('thread.note', { a, b, kind, ...extra } as unknown as Json);
}

function reduce(world: World, n: Note): void {
  const all = { ...threads(world) };
  const key = keyOf(n.a, n.b);
  const th: Thread = structuredClone(all[key]) ?? { pair: [n.a, n.b].sort() as [Id, Id], talks: 0, arguments: 0, kept: 0, broken: 0, beats: [] };
  const t = world.time;
  const beat = (kind: BeatKind, weight = WEIGHT[kind], first = false) =>
    th.beats.push({
      kind,
      t,
      weight,
      ...(n.place ? { place: n.place } : {}),
      ...(n.by ? { by: n.by } : {}),
      ...(n.pledge ? { pledge: n.pledge } : {}),
      ...(first ? { first } : {}),
    });
  switch (n.kind) {
    case 'talk':
      th.talks++;
      break;
    case 'met':
      if (th.met !== undefined) return;
      th.met = t;
      if (n.place) th.metAt = n.place;
      beat('met');
      break;
    case 'number':
      if (th.beats.some((x) => x.kind === 'number')) return;
      beat('number');
      break;
    case 'argument':
      if (th.lastArgument !== undefined && t - th.lastArgument < SAME_ARGUMENT) {
        th.lastArgument = t;
        break;
      }
      th.lastArgument = t;
      th.arguments++;
      beat('argument', th.arguments === 1 ? FIRST_ARGUMENT : WEIGHT.argument, th.arguments === 1);
      break;
    case 'promise-kept':
    case 'helped':
      th.kept++;
      beat(n.kind);
      break;
    case 'promise-broken':
      th.broken++;
      beat('promise-broken');
      break;
    case 'lie':
      beat('lie');
      break;
  }
  // Keep the beats that matter most (ties: the newer).
  if (th.beats.length > MAX_BEATS) {
    const drop = [...th.beats].sort((x, y) => x.weight - y.weight || x.t - y.t)[0]!;
    th.beats = th.beats.filter((x) => x !== drop);
  }
  all[key] = th;
  world.flags.threads = all as unknown as Json;
}

/** The `n` beats that matter most (weight, then recency), in the order they happened. */
export function topBeats(th: Thread, n = 3): Beat[] {
  return [...th.beats]
    .sort((x, y) => y.weight - x.weight || y.t - x.t)
    .slice(0, n)
    .sort((x, y) => x.t - y.t);
}

const count = (n: number, one: string, many: string) => (n === 1 ? `one ${one}` : `${n} ${many}`);
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const ago = (now: number, t: number) => {
  const d = dayOf(now) - dayOf(t);
  return d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};
const ANNIVERSARIES: Record<number, string> = { 7: 'a week', 30: 'a month', 60: 'two months', 90: 'three months', 180: 'half a year', 365: 'a year' };

/** One beat in words, from `viewer`'s side ("you" is the viewer, "they" the other person). */
function beatWords(game: Game, viewer: Id, b: Beat): string {
  const place = b.place ? game.world.places[b.place]?.name : undefined;
  const mine = b.by === viewer;
  switch (b.kind) {
    case 'met':
      return `You met${place ? ` at ${place}` : ''}.`;
    case 'number':
      return 'You swapped numbers.';
    case 'lie':
      return mine ? 'You lied to them, and they found out.' : 'They lied to you, and you found out.';
    case 'argument':
      return `${b.first ? 'Your first argument' : 'An argument'}${place ? `, at ${place}` : ''}.`;
    case 'promise-kept':
    case 'helped':
    case 'promise-broken': {
      const what = b.pledge ? (mine ? describePledge(game, b.pledge, 'you', 'them') : describePledge(game, b.pledge)) : 'something';
      if (b.kind === 'helped') return mine ? 'You helped them out, as you promised.' : 'They helped you out, as they promised.';
      if (b.kind === 'promise-kept') return mine ? `You kept your promise to ${what}.` : `They kept their promise to ${what}.`;
      return mine ? `You broke your promise to ${what}.` : `They broke their promise to ${what}.`;
    }
  }
}

/** "## Between you" for `viewer` about `other`: counts, the top three beats, and an anniversary. Empty if nothing yet. */
export function historyLines(game: Game, viewer: Id, other: Id): string[] {
  const th = threadOf(game, viewer, other);
  if (!th || (!th.beats.length && th.talks === 0)) return [];
  const now = game.world.time;
  const days = th.met !== undefined ? dayOf(now) - dayOf(th.met) : undefined;
  const metAt = th.metAt ? game.world.places[th.metAt]?.name : undefined;
  const parts: string[] = [];
  if (days !== undefined) parts.push(`Known each other ${days === 1 ? '1 day' : `${days} days`}${metAt ? ` (met at ${metAt})` : ''}.`);
  let talk = `Talked ${times(th.talks)}`;
  if (th.arguments) talk += `, ${count(th.arguments, 'argument', 'arguments')}`;
  const promises = [
    th.kept ? `${count(th.kept, 'promise', 'promises')} kept` : '',
    th.broken ? `${count(th.broken, 'promise', 'promises')} broken` : '',
  ]
    .filter(Boolean)
    .join(', ');
  parts.push(`${talk}${promises ? `; ${promises}` : ''}.`);
  const out = [`- ${parts.join(' ')}`, ...topBeats(th, 3).map((b) => `- (${ago(now, b.t)}) ${beatWords(game, viewer, b)}`)];
  if (days !== undefined && ANNIVERSARIES[days]) out.push(`- It's ${ANNIVERSARIES[days]} today since you met.`);
  return out;
}

export function registerHistory(api: ModApi): void {
  api.event<Note>({ id: 'thread.note', reduce });
}
