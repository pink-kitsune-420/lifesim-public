import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY } from '@lifesim/engine';
import { setProvider } from '@lifesim/mod-ai';
import { buildSceneCard } from '@lifesim/mod-ai-dialogue';
import { AXES, historyLines, promisesOf, threadOf, topBeats } from '@lifesim/mod-social';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-302: shared history between two people, built from what happened, on the scene card after 30 days.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const meet = (g: Game, place: string) => {
  g.emit('move', { who: 'player', to: place });
  g.emit('move', { who: 'mara', to: place });
};
const act = (g: Game, id: string, opts?: { input?: string; invited?: boolean }) => {
  const o = g.options().find((x) => x.actionId === id && (x.target === 'mara' || x.target === undefined) && x.enabled);
  expect(o, `${id} not available`).toBeDefined();
  const r = g.perform(o!.key, undefined, opts);
  expect(r.ok, r.reason).toBe(true);
};

/** Thirty days with Mara, from real actions. Returns how many talks were performed. */
function thirtyDays(seed: number): { g: Game; talks: number } {
  setProvider(content, null);
  const g = Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
  let talks = 0;
  // Day 0, Monday morning at the café: introductions.
  until(g, day(0, 8));
  meet(g, 'oldtown.cafe');
  act(g, 'social.introduce');
  talks++;
  // Small talk on days 1 and 2.
  for (const d of [1, 2]) {
    until(g, day(d, 8));
    meet(g, 'oldtown.cafe');
    act(g, 'social.chat');
    talks++;
  }
  // Swap numbers (a roll: try every few days until she says yes).
  g.relate('mara', 'player', { [AXES.familiarity]: 30, [AXES.affection]: 25 });
  for (let d = 3; !g.rel('player', 'mara').flags.hasNumber; d += 3) {
    expect(d).toBeLessThan(10);
    until(g, day(d, 8));
    meet(g, 'oldtown.cafe');
    act(g, 'social.ask-number', { invited: true });
  }
  // Day 10: a conversation that turns into an argument (two rude lines: one argument).
  until(g, day(10, 8));
  meet(g, 'oldtown.cafe');
  act(g, 'talk.start');
  talks++;
  act(g, 'talk.type', { input: 'Shut up, this coffee is stupid.' });
  act(g, 'talk.type', { input: 'Whatever, you idiot.' });
  act(g, 'talk.leave');
  // Make up and make plans: day 14 (Monday) in the park, meet again on Tuesday at 16:00, and keep it.
  g.relate('mara', 'player', { [AXES.tension]: -40, [AXES.affection]: 20, [AXES.trust]: 20 });
  until(g, day(14, 15));
  for (let i = 0; !promisesOf(g, 'player').length; i++) {
    expect(i).toBeLessThan(15);
    meet(g, 'riverside.park');
    const o = g.options().find((x) => x.actionId === 'social.promise-meet' && x.variant === 'd1')!;
    g.perform(o.key, undefined, { invited: true });
    talks++; // Asking is a talk, whatever she says (B-003).
  }
  until(g, day(15, 15, 45));
  g.emit('move', { who: 'player', to: 'riverside.park' });
  until(g, day(15, 16, 30));
  expect(promisesOf(g, 'player', 'all')[0]!.status).toBe('kept');
  // The rest of the month passes.
  until(g, day(30, 8));
  meet(g, 'oldtown.cafe');
  return { g, talks };
}

describe('shared history', () => {
  it('counts what happened: talks, one argument, a kept promise', () => {
    const { g, talks } = thirtyDays(1);
    const th = threadOf(g, 'mara', 'player')!;
    expect(th).toBe(threadOf(g, 'player', 'mara'));
    // Met during the five-minute introduction on Monday morning.
    expect(th.met).toBeGreaterThanOrEqual(day(0, 8));
    expect(th.met).toBeLessThanOrEqual(day(0, 8, 5));
    expect(th.talks).toBe(talks);
    expect(th.arguments).toBe(1);
    expect(th.kept).toBe(1);
    expect(th.broken).toBe(0);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('the scene card shows the right 3 beats after 30 days, from her side', () => {
    const { g, talks } = thirtyDays(1);
    expect(topBeats(threadOf(g, 'mara', 'player')!, 3).map((b) => b.kind)).toEqual(['met', 'argument', 'promise-kept']);
    const card = buildSceneCard(g, 'mara', 'player').text;
    const section = card.slice(card.indexOf('## Between you'));
    // T-305: how things stand comes first (she has cooled over the quiet fortnight since the plans were made on day
    // 14, which was a talk: B-003), then the shared history.
    expect(section.split('\n').slice(0, 6)).toEqual([
      '## Between you',
      // She has their number, so she texts now and then (T-404): the last text was on day 24.
      '- How things stand: You last talked 6 days ago.',
      `- Known each other 30 days (met at Bean & Bloom). Talked ${talks} times, one argument; one promise kept.`,
      '- (30 days ago) You met at Bean & Bloom.',
      '- (20 days ago) Your first argument, at Bean & Bloom.',
      '- (15 days ago) They kept their promise to meet you at Riverside Park on Tuesday at 16:00.',
    ]);
    // A month to the day: the anniversary is mentioned.
    expect(section).toContain("- It's a month today since you met.");
  });

  it("from the player's side the same beats read the other way round", () => {
    const { g } = thirtyDays(1);
    const lines = historyLines(g, 'player', 'mara');
    expect(lines).toContain('- (15 days ago) You kept your promise to meet them at Riverside Park on Tuesday at 16:00.');
  });

  it('pairs without history get no section (golden cards are unchanged)', () => {
    const g = Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
    expect(threadOf(g, 'mara', 'player')).toBeUndefined();
    expect(historyLines(g, 'mara', 'player')).toEqual([]);
  });
});
