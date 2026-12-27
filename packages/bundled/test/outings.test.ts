import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods } from '@lifesim/engine';
import { AXES } from '@lifesim/mod-social';
import { ledgerOf } from '@lifesim/mod-core-life';
import { activeStory } from '@lifesim/mod-story';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-1103: a date and a hang-out are scenes with two choice points, and what you choose changes how it goes.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const fresh = { 'need.food': 80, 'need.energy': 80, 'need.hygiene': 80, 'need.fun': 50, 'need.social': 50, money: 200 };

/** Monday 20:00 in Riverside Park with Mara (off work): dating, or friends. */
function withMara(kind: 'date' | 'hang-out', seed = 1, maraLow = false, affection = 45, venue = 'riverside.park'): Game {
  const g = Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
  g.advance(hm(20) - g.world.time);
  for (const [a, b] of [
    ['player', 'mara'],
    ['mara', 'player'],
  ] as const) {
    g.setRelFlag(a, b, 'knowsName', true);
    g.relate(a, b, { [AXES.familiarity]: 50, [AXES.affection]: affection, [AXES.trust]: 10 });
    g.setRelFlag(a, b, 'friends', true);
    if (kind === 'date') g.setRelFlag(a, b, 'dating', { since: 0, dates: 1 });
  }
  g.emit('stats.set', { who: 'player', values: fresh });
  g.emit('stats.set', {
    who: 'mara',
    values: maraLow ? { 'need.fun': 2, 'need.social': 2, 'need.food': 15, 'need.energy': 15 } : { 'need.fun': 70, 'need.social': 70 },
  });
  g.emit('move', { who: 'player', to: venue });
  g.emit('move', { who: 'mara', to: venue });
  const o = g.options().find((x) => x.actionId === `social.${kind}` && x.target === 'mara')!;
  expect(o?.enabled, `${kind}: ${o?.reason}`).toBe(true);
  expect(o).toMatchObject({ minutes: 0, totalMinutes: kind === 'date' ? 90 : 60 });
  g.perform(o.key);
  return g;
}
const choices = (g: Game) => g.options().filter((o) => o.actionId === 'story.choose');
const pick = (g: Game, label: string) => g.perform(choices(g).find((o) => o.label === label)!.key);
const outcome = (g: Game) => g.log.filter((e) => e.type === 'story.choose').at(-1)!.data.vars.outcome as string;

describe('dates and hang-outs as scenes', () => {
  it('lists a paid date once in the ledger and leaves a park date free', () => {
    for (const venue of ['oldtown.cafe', 'riverside.park']) {
      const g = withMara('date', 1, false, 45, venue);
      const charges = ledgerOf(g).lines.filter((line) => line.note === 'Date');
      expect(charges.map((line) => [line.category, line.amount])).toEqual(venue === 'oldtown.cafe' ? [['going out', -15]] : []);
    }
  });
  for (const kind of ['date', 'hang-out'] as const)
    it(`${kind}: two choice points; every path ends differently, and replays`, () => {
      const g0 = withMara(kind);
      expect(activeStory(g0)).toMatchObject({ id: `social.${kind}`, with: 'mara', step: 'start' });
      const first = choices(g0).map((o) => o.label);
      expect(first.length).toBeGreaterThanOrEqual(2);
      pick(g0, first[0]!);
      expect(activeStory(g0)?.step).toBe('middle');
      const second = choices(g0).map((o) => o.label);
      expect(second.length).toBeGreaterThanOrEqual(2);
      const results = new Set<string>();
      for (const a of first)
        for (const b of second) {
          const g = withMara(kind);
          pick(g, a);
          pick(g, b);
          expect(activeStory(g)).toBeUndefined();
          const p = g.player.stats;
          const ax = (k: string) => Math.round(g.axis('mara', 'player', k) * 10) / 10;
          results.add(
            JSON.stringify([
              Math.round(p['need.fun']! * 10),
              Math.round(p['need.social']! * 10),
              Math.round(p.money! * 10),
              ax(AXES.affection),
              ax(AXES.trust),
              ax(AXES.tension),
              ax(AXES.familiarity),
            ]),
          );
          expect(Game.replay(content, g.log).world).toEqual(g.world);
          expect(g.runtimeProblems).toEqual([]);
        }
      expect(results.size).toBe(first.length * second.length);
    });

  it('a date takes its time, and she stays for it (past when she would go home)', () => {
    const g = withMara('date');
    const t0 = g.world.time;
    pick(g, 'Go for a walk instead');
    g.advance(15);
    expect(g.char('mara').location).toBe('riverside.park');
    pick(g, 'Ask more about it');
    expect(g.world.time - t0).toBeGreaterThanOrEqual(90);
  });

  it('asking about her day helps most when she is having a bad one', () => {
    const good = (first: string, low: boolean) => {
      let n = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const g = withMara('date', seed, low, -20);
        pick(g, first);
        pick(g, 'Tell them something about you');
        if (['great', 'good'].includes(outcome(g))) n++;
      }
      return n;
    };
    const askLow = good('Ask about her day', true);
    const walkLow = good('Go for a walk instead', true);
    expect(askLow).toBeGreaterThan(walkLow);
  }, 90_000);

  it('a tease is all or nothing', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      // Someone who isn’t sure of you yet, so that it can go either way.
      const g = withMara('hang-out', seed, false, -60);
      pick(g, 'Just sit and talk');
      pick(g, 'Tease her about it');
      seen.add(outcome(g));
    }
    expect([...seen].every((o) => o === 'great' || o === 'bad')).toBe(true);
    expect(seen.size).toBe(2);
  }, 60_000);

  it('no text uses a verb placeholder the engine does not fill', () => {
    const known = new Set(['s', 'es', 'is', 'has', 'was']);
    const bad: string[] = [];
    for (const def of content.texts.all())
      for (const v of def.variants) for (const m of v.matchAll(/\{(are|have|were|do|does|am)\}/g)) if (!known.has(m[1]!)) bad.push(`${def.id}: ${v}`);
    expect(bad).toEqual([]);
  });
});
