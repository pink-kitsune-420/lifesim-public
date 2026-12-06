// The event-writer eval (T-1604): life events written by a provider (the fake model by default) for players in
// different lives (who they know, how well, what happened, what they want), through the real job, check and settle.
// Scored on what was shown: invented names and out-of-bounds effects must be none; planted faults must all be caught.
import { Game, hm, loadMods, MINUTES_PER_DAY, type Id } from '@lifesim/engine';
import { setProvider, type Provider } from '@lifesim/mod-ai';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { effectIssues, requestWrite, writeJob, type Effect } from '@lifesim/mod-drama';
import { activeStory } from '@lifesim/mod-story';
import { narrationContext } from '@lifesim/mod-ai-dialogue';
import { FakeModel, Recording, type Call } from '../../ai-dialogue/test/harness';
import { checkNarrative, eventFacts, titleForCheck } from '../src';

const content = loadMods(BUNDLED_MODS, [...DEFAULT_MODS, 'narrator']).content;

export interface EventRow {
  id: string;
  source: 'ai' | 'written';
  issues: string[];
  /** The fault the fake model planted, if any (live: unknown). */
  planted: string | null;
  title: string;
  shown: string;
  /** Invented or unknown names still in what was shown (must be none). */
  invented: string[];
  /** Effects outside the menu or its bounds in what was shown (must be none). */
  outOfBounds: string[];
  call?: Call;
}
export interface EventCard {
  requests: number;
  valid_pct: number;
  shown_pct: number;
  caught: number;
  planted: number;
  planted_missed: number;
  invented_shown: number;
  out_of_bounds_shown: number;
  p50: number;
  p95: number;
}

const pct = (n: number, d: number) => (d ? Math.round((1000 * n) / d) / 10 : 0);
const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))]! : 0;
};

const PEOPLE: Id[][] = [
  ['mara'],
  ['jonas'],
  ['mara', 'jonas'],
  ['priya', 'tom'],
  ['elif', 'mara', 'sam'],
  ['greta'],
  ['tom', 'nina'],
  ['jonas', 'priya', 'daniel'],
];
const GOALS = [[], ['savings'], ['fit'], ['friends', 'savings']];

/** A player in a life: who they know and how well, a memory with each, what they want. */
function life(seed: number, i: number): Game {
  const g = Game.create(content, 'city.new-in-town', {
    seed,
    player: { name: 'Alex', pronouns: 'they', age: 24 },
    options: { 'drama.life-events': false },
  });
  g.advance((2 + (i % 5)) * MINUTES_PER_DAY + hm(10 + (i % 6)) - g.world.time);
  const people = PEOPLE[i % PEOPLE.length]!;
  for (const [k, who] of people.entries()) {
    for (const [a, b] of [
      ['player', who],
      [who, 'player'],
    ] as const) {
      g.setRelFlag(a, b, 'knowsName', true);
      g.relate(a, b, { 'rel.familiarity': 20 + 10 * k + (i % 3) * 5, 'rel.affection': 10 + 5 * k });
    }
    g.remember('player', [who], `Had a long talk with ${g.char(who).name} at the café.`, { salience: 5 });
  }
  const goals = GOALS[i % GOALS.length]!;
  if (goals.length) g.emit('flag.set', { who: 'player', key: 'aspirations', value: { active: Object.fromEntries(goals.map((x) => [x, 0])) } });
  g.emit('stats.set', { who: 'player', values: { money: 120 + 40 * (i % 7) } });
  return g;
}

export async function runEventEval(provider: Provider, cases = 36): Promise<{ card: EventCard; rows: EventRow[] }> {
  const rec = new Recording(provider);
  const fake = provider instanceof FakeModel ? provider : null;
  const rows: EventRow[] = [];
  try {
    for (let i = 0; i < cases; i++) {
      setProvider(content, null);
      const g = life(1 + (i % 3), i);
      if (!requestWrite(g)) throw new Error(`case ${i}: nothing to write`);
      const job = writeJob(g)!;
      const facts = eventFacts(g, job).facts;
      setProvider(content, rec);
      rec.calls = [];
      const planted = fake ? FakeModel.eventFault(fake.w) : null;
      await g.performAsync(g.options().find((o) => o.actionId === 'narrator.write')!.key);
      const done = g.log.filter((e) => e.type === 'drama.write.done').at(-1)!.data as { source: 'ai' | 'written'; issues: string[] };
      // What the player sees: the story that opened, its words and its effects.
      for (let k = 0; k < 12 && !activeStory(g); k++) g.advance(5);
      const s = activeStory(g);
      const vars = s?.vars ?? {};
      const body = [vars.text, vars.label_a, vars.outcome_a, vars.label_b, vars.outcome_b];
      // A heading such as "The Shed" can capitalise an ordinary word. Only use lower-case
      // evidence from the displayed story; independently audit every original body field.
      const ordinaryWords = (body.join(' ').match(/[\p{L}'’-]+/gu) ?? []).filter((w) => w === w.toLowerCase()).join(' ');
      const words = s?.id === 'drama.written' ? [titleForCheck(vars.title ?? '', ordinaryWords), ...body] : [];
      const ctx = narrationContext(g, 'player', facts);
      const invented = words
        .flatMap((w) => checkNarrative(w ?? '', ctx).issues)
        .filter((x) => ['unknown-person', 'invented-name', 'invented-place', 'meta'].includes(x.kind))
        .map((x) => `${x.kind}:${x.word ?? ''}`);
      const outOfBounds =
        s?.id === 'drama.written'
          ? (['a', 'b'] as const).flatMap((k) => effectIssues(JSON.parse(vars[`effects_${k}`] ?? '[]') as Effect[], !!s.with))
          : [];
      rows.push({
        id: `case-${String(i + 1).padStart(2, '0')}`,
        source: done.source,
        issues: done.issues,
        planted,
        title: s?.title ?? '',
        shown: s?.lines[0]?.text ?? '',
        invented,
        outOfBounds,
        ...(rec.calls[0] ? { call: rec.calls[0] } : {}),
      });
    }
  } finally {
    setProvider(content, null);
  }
  const calls = rows.flatMap((r) => (r.call ? [r.call] : []));
  const planted = rows.filter((r) => r.planted);
  return {
    card: {
      requests: calls.length,
      valid_pct: pct(calls.filter((c) => c.ok).length, calls.length),
      shown_pct: pct(rows.filter((r) => r.source === 'ai').length, rows.length),
      caught: rows.filter((r) => r.source === 'written' && r.call?.ok).length,
      planted: planted.length,
      planted_missed: planted.filter((r) => r.source === 'ai').length,
      invented_shown: rows.reduce((n, r) => n + r.invented.length, 0),
      out_of_bounds_shown: rows.reduce((n, r) => n + r.outOfBounds.length, 0),
      p50: quantile(
        calls.map((c) => c.ms),
        0.5,
      ),
      p95: quantile(
        calls.map((c) => c.ms),
        0.95,
      ),
    },
    rows,
  };
}

/** The event-writer gates: valid ≥ 98%, nothing invented or out of bounds shown, every planted fault caught; live p50 ≤ 8 s. */
export function eventGates(card: EventCard, live: boolean): string[] {
  const fail: string[] = [];
  if (card.valid_pct < 98) fail.push(`events valid ${card.valid_pct}% < 98%`);
  if (card.invented_shown > 0) fail.push(`${card.invented_shown} invented names in written events`);
  if (card.out_of_bounds_shown > 0) fail.push(`${card.out_of_bounds_shown} effects out of bounds in written events`);
  if (card.planted_missed > 0) fail.push(`${card.planted_missed} planted faults shown`);
  if (live && card.p50 > 8000) fail.push(`events p50 ${card.p50} ms > 8000 ms`);
  return fail;
}
