import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY } from './support';
import { setProvider } from '@lifesim/mod-ai';
import { requestWrite, writeJob, WRITE_WAIT } from '@lifesim/mod-drama';
import { activeStory } from '@lifesim/mod-story';
import { BUNDLED_MODS, DEFAULT_MODS, makeBot } from '@lifesim/bundled';
import { checkSchema } from '@lifesim/mod-ai';
import { checkWritten, EVENT_SCHEMA, titleForCheck } from '../src';
import { FakeModel } from '../../ai-dialogue/test/harness';
import { eventGates, runEventEval } from './events-harness';

// T-1604: life events written by the model, from the director's casts: checked, bounded, and written ones otherwise.
const content = loadMods(BUNDLED_MODS, [...DEFAULT_MODS, 'narrator']).content;
const start = () => Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
/** The player knows Mara well; a quiet Tuesday morning. */
function withMara(): Game {
  const g = start();
  g.advance(MINUTES_PER_DAY + hm(10) - g.world.time);
  for (const [a, b] of [
    ['player', 'mara'],
    ['mara', 'player'],
  ] as const) {
    g.setRelFlag(a, b, 'knowsName', true);
    g.relate(a, b, { 'rel.familiarity': 40, 'rel.affection': 30 });
  }
  g.remember('player', ['mara'], 'Had a long talk with Mara Kovač at the café.', { salience: 5 });
  return g;
}
const choose = (g: Game, id: string) => g.perform(g.options().find((o) => o.actionId === 'story.choose' && o.key.endsWith(`|${id}`))!.key);

describe('the event writer (T-1604)', () => {
  it('fake-model eval: nothing invented or out of bounds shown, every planted fault caught', async () => {
    const { card, rows } = await runEventEval(new FakeModel());
    expect(eventGates(card, false)).toEqual([]);
    expect(card.requests).toBe(36);
    // Every kind of fault was planted at least once, and each one fell back to the written event.
    const kinds = new Set(rows.filter((r) => r.planted).map((r) => r.planted));
    expect([...kinds].sort()).toEqual(['bounds', 'invent', 'meta', 'pick', 'romance', 'same', 'set-stat']);
    for (const r of rows.filter((x) => x.planted)) expect(r.source, `${r.id} ${r.planted}`).toBe('written');
    // The clean ones were shown.
    for (const r of rows.filter((x) => !x.planted)) expect(r.source, `${r.id}: ${r.issues.join(', ')}`).toBe('ai');
    expect(card.shown_pct).toBe(Math.round((1000 * rows.filter((x) => !x.planted).length) / rows.length) / 10);
  }, 60_000);

  it('scores a title with a common noun from the displayed opening', async () => {
    const provider = new FakeModel();
    const reply = {
      pick: 1,
      title: 'The Shed',
      text: 'Someone down the street needs a hand clearing out a shed on short notice.',
      choices: [
        { label: 'Take the job', outcome: 'You spend the afternoon moving boxes and earn some money.', effects: [{ kind: 'money', amount: 6 }] },
        { label: 'Stay home', outcome: 'You stay home and get some rest.', effects: [{ kind: 'need', target: 'energy', amount: 5 }] },
      ],
    };
    provider.complete = async () => ({ ok: true, json: reply, text: JSON.stringify(reply), ms: 1, model: 'fixture' });
    const { rows, card } = await runEventEval(provider, 1);
    expect(rows[0]).toMatchObject({ source: 'ai', title: 'The Shed', invented: [] });
    expect(card.invented_shown).toBe(0);
  });

  it('with a model answering, the director hands its pick to the writer; the written event plays with bounded effects; replay holds', async () => {
    const g = withMara();
    setProvider(content, new FakeModel());
    try {
      for (let i = 0; i < 4 * 24 && !writeJob(g); i++) g.advance(60);
      const job = writeJob(g)!;
      expect(job.options.length).toBeGreaterThan(0);
      expect(job.options.every((o) => !o.cast.who || g.char(o.cast.who).age >= 18)).toBe(true);
      await g.performAsync(g.options().find((o) => o.actionId === 'narrator.write')!.key);
      expect(writeJob(g)).toBeUndefined();
      const ev = g.log.filter((e) => e.type === 'drama.event').at(-1)!;
      expect(ev.data).toMatchObject({ written: 'ai', story: 'drama.written', personal: true });
      const s = activeStory(g)!;
      expect(s.id).toBe('drama.written');
      expect(s.lines[0]!.text).toContain('For a moment everything else goes quiet.');
      const who = s.with;
      const social = g.stat('player', 'need.social');
      const aff = who ? g.axis(who, 'player', 'rel.affection') : 0;
      choose(g, 'a');
      if (who) {
        expect(g.stat('player', 'need.social')).toBeCloseTo(Math.min(100, social + 10), 0);
        expect(g.axis(who, 'player', 'rel.affection')).toBe(aff + 4);
      }
    } finally {
      setProvider(content, null);
    }
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('a writer that never answers: after an hour the written event plays', () => {
    const g = withMara();
    setProvider(content, new FakeModel());
    try {
      expect(requestWrite(g)).toBe(true);
    } finally {
      setProvider(content, null);
    }
    // Nobody performs the step (no model, no UI): the director settles it itself.
    g.advance(WRITE_WAIT + 60);
    expect(writeJob(g)).toBeUndefined();
    const done = g.log.find((e) => e.type === 'drama.write.done')!;
    expect(done.data).toMatchObject({ source: 'written' });
    expect(g.log.some((e) => e.type === 'drama.event' && e.data.personal && !e.data.written)).toBe(true);
  });

  it('the check: effects outside the menu or its bounds, a stat set directly, unknown people: all refused', () => {
    const g = withMara();
    setProvider(content, new FakeModel());
    try {
      requestWrite(g);
    } finally {
      setProvider(content, null);
    }
    const job = writeJob(g)!;
    const ok = {
      pick: 1,
      title: 'A small thing',
      text: 'The morning is slow and the light is good. You have a little time.',
      choices: [
        { label: 'Make the most of it', outcome: 'It turns into the best part of the day.', effects: [{ kind: 'need', target: 'fun', amount: 10 }] },
        { label: 'Let it pass', outcome: 'You let it go and get on with things.', effects: [{ kind: 'need', target: 'energy', amount: 5 }] },
      ],
    };
    expect(checkWritten(g, job, ok).issues).toEqual([]);
    const bad = (patch: (j: typeof ok) => void) => {
      const j = structuredClone(ok);
      patch(j);
      return checkWritten(g, job, j).issues;
    };
    expect(bad((j) => (j.choices[0]!.effects = [{ kind: 'need', target: 'fun', amount: 21 }]))).toContain('effects1:out-of-bounds:need:21');
    expect(bad((j) => (j.choices[0]!.effects = [{ kind: 'stat', target: 'money', amount: 5 }]))).toContain('effects1:unknown-effect:stat');
    expect(bad((j) => (j.choices[0]!.effects = [{ kind: 'need', target: 'money', amount: 5 }]))).toContain('effects1:unknown-target:need:money');
    expect(bad((j) => (j.choices[1]!.effects = j.choices[0]!.effects))).toContain('same-effects');
    expect(bad((j) => (j.text = 'Gregor Vance knocks on your door with a parcel for you, grinning.')).some((x) => /invented|unknown/.test(x))).toBe(
      true,
    );
    expect(bad((j) => (j.choices[0]!.label = 'Take a nap (2 h)'))).toContain('label1:duration');
    expect(bad((j) => (j.choices[0]!.outcome = 'You kiss on the steps, laughing.'))).toContain('outcome1:content');
    expect(bad((j) => (j.pick = 9))).toContain('pick-out-of-range:9');
  });

  it('B-015: a Title Case title is a heading, not names; a title that still fails gives way to the written one', () => {
    const g = withMara();
    setProvider(content, new FakeModel());
    try {
      requestWrite(g);
    } finally {
      setProvider(content, null);
    }
    const job = writeJob(g)!;
    const reply = (title: string) => ({
      pick: 1,
      title,
      text: 'Mara has two tickets for tonight and a spare one going. She asks if you want it.',
      choices: [
        { label: 'Take the ticket', outcome: 'You go along and it is a good night.', effects: [{ kind: 'need', target: 'fun', amount: 10 }] },
        { label: 'Let it go', outcome: 'You stay in and get some rest.', effects: [{ kind: 'need', target: 'energy', amount: 5 }] },
      ],
    });
    expect(titleForCheck('An Extra Ticket', 'two tickets for tonight')).toBe('An Extra ticket');
    expect(titleForCheck('Gregor Calls', 'two tickets for tonight')).toBe('Gregor Calls');
    // Title Case, its words in the text: shown as written by the model.
    const ok = checkWritten(g, job, reply('A Spare Ticket'));
    expect(ok.issues).toEqual([]);
    expect(ok.written!.title).toBe('A Spare Ticket');
    // A word that isn't in the event (or an invented name): the situation's own title, the event still shown.
    const named = checkWritten(g, job, reply('Gregor Vance Calls'));
    expect(named.issues).toEqual([]);
    expect(named.written!.title).not.toMatch(/Gregor/);
    expect(named.written!.title.length).toBeGreaterThan(3);
    // An invented name in the text is still the end of it.
    const bad = reply('A Spare Ticket');
    bad.text = 'Gregor Vance has two tickets for tonight and a spare one going.';
    expect(checkWritten(g, job, bad).written).toBeNull();
    // The schema leaves a model no room to name a person as an opinion's target, or go far out of bounds.
    const schema = EVENT_SCHEMA(job.options.length);
    const withEffect = (e: object) => ({
      ...reply('A spare ticket'),
      choices: [{ ...reply('x').choices[0]!, effects: [e] }, reply('x').choices[1]!],
    });
    expect(checkSchema(schema, withEffect({ kind: 'opinion', target: 'affection', amount: 4 }))).toEqual([]);
    expect(checkSchema(schema, withEffect({ kind: 'opinion', target: 'Mara Kovač', amount: 4 })).join()).toMatch(/target/);
    expect(checkSchema(schema, withEffect({ kind: 'money', amount: 60 })).join()).toMatch(/amount/);
  });

  it('AI off: no write jobs at all, and life events play as written (30 days)', () => {
    const g = start();
    const bot = makeBot(g, 1);
    while (g.world.time < 30 * MINUTES_PER_DAY) g.perform(bot(g.options()).key);
    expect(g.log.some((e) => e.type === 'drama.write')).toBe(false);
    expect(g.log.filter((e) => e.type === 'drama.event').length).toBeGreaterThan(5);
    expect(g.runtimeProblems).toEqual([]);
  });
});
