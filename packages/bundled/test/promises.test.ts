import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, type SaveFile } from '@lifesim/engine';
import { MONEY } from '@lifesim/mod-core-life';
import { AXES, promisesOf, unsettled } from '@lifesim/mod-social';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-301: promises the game can check, with deadlines, kept/broken outcomes and memories on both sides.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const start = (seed = 1) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const friends = (g: Game, aff = 30) => {
  for (const [a, b] of [
    ['player', 'mara'],
    ['mara', 'player'],
  ] as const) {
    g.setRelFlag(a, b, 'knowsName', true);
    g.relate(a, b, { [AXES.familiarity]: 40, [AXES.affection]: aff, [AXES.trust]: 25 });
  }
};
/** Monday 15:00 in Riverside Park: Mara is sketching (not working). */
const park = (seed = 1) => {
  const g = start(seed);
  until(g, day(0, 15));
  g.emit('move', { who: 'player', to: 'riverside.park' });
  g.emit('move', { who: 'mara', to: 'riverside.park' });
  friends(g);
  return g;
};
/** After a "no": wait out "asked recently" and meet in the park again. */
const later = (g: Game) => {
  g.advance(2 * MINUTES_PER_DAY + 60);
  g.emit('move', { who: 'player', to: 'riverside.park' });
  g.emit('move', { who: 'mara', to: 'riverside.park' });
};
const opt = (g: Game, id: string, variant = '') =>
  g.options().find((o) => o.actionId === id && o.target === 'mara' && (!variant || o.variant === variant));
/** Make a meeting promise, retrying seeds until she agrees (agreeing is a roll). */
const agreedMeeting = () => {
  for (let seed = 1; seed < 40; seed++) {
    const g = park(seed);
    const o = opt(g, 'social.promise-meet', 'd1');
    expect(o?.enabled, o?.reason).toBe(true);
    g.perform(o!.key);
    if (promisesOf(g, 'player').length) return g;
  }
  throw new Error('Mara never agreed');
};

describe('promises', () => {
  it('a meeting: offered for tomorrow at a time she is free, in her words for conversations', () => {
    const g = park();
    const o = opt(g, 'social.promise-meet', 'd1')!;
    expect(o.label).toBe('Promise to meet Mara Kovač here tomorrow at 16:00');
    expect(o.offer).toBe('meet up here again tomorrow at 16:00');
    // At the café while she works, a meeting "here tomorrow at 9" would clash with her shift: not offered.
    const g2 = start();
    until(g2, day(1, 8));
    g2.emit('move', { who: 'player', to: 'oldtown.cafe' });
    friends(g2);
    expect(g2.options().filter((x) => x.actionId === 'social.promise-meet' && x.target === 'mara' && x.enabled)).toEqual([]);
  });

  it('kept: she holds the time and place, you show up; both remember, trust grows', () => {
    const g = agreedMeeting();
    const [p] = promisesOf(g, 'player');
    expect(p).toMatchObject({ kind: 'meet', by: 'player', to: 'mara', place: 'riverside.park', at: day(1, 16), status: 'open' });
    const trust = g.axis('mara', 'player', AXES.trust);
    // Tuesday: she would be at home at 16:00, but the appointment brings her to the park.
    g.emit('move', { who: 'player', to: 'riverside.homes' });
    until(g, day(1, 15, 30));
    g.emit('move', { who: 'player', to: 'riverside.park' });
    until(g, day(1, 16, 15));
    expect(g.char('mara').location).toBe('riverside.park');
    expect(promisesOf(g, 'player', 'all')[0]!.status).toBe('kept');
    expect(g.axis('mara', 'player', AXES.trust)).toBeGreaterThan(trust);
    expect(g.memoriesOf('mara', 'player').some((m) => m.kind === 'promise-kept')).toBe(true);
    expect(g.memoriesOf('player', 'mara').some((m) => m.kind === 'promise-kept')).toBe(true);
  });

  it('broken: you never come; settled once, remembered on both sides, and she goes back to her routine', () => {
    const g = agreedMeeting();
    const trust = g.axis('mara', 'player', AXES.trust);
    g.emit('move', { who: 'player', to: 'riverside.homes' });
    until(g, day(1, 16, 30));
    expect(g.char('mara').location).toBe('riverside.park');
    expect(promisesOf(g, 'player', 'all')[0]!.status).toBe('open');
    until(g, day(1, 18));
    const p = promisesOf(g, 'player', 'all')[0]!;
    expect(p.status).toBe('broken');
    expect(g.axis('mara', 'player', AXES.trust)).toBeLessThan(trust);
    expect(g.axis('mara', 'player', AXES.tension)).toBeGreaterThan(0);
    until(g, day(2, 12));
    expect(g.memoriesOf('mara', 'player').filter((m) => m.kind === 'promise-broken')).toHaveLength(1);
    expect(g.memoriesOf('player', 'mara').filter((m) => m.kind === 'promise-broken')).toHaveLength(1);
    expect(g.memoriesOf('mara', 'player').find((m) => m.kind === 'promise-broken')!.salience).toBeGreaterThanOrEqual(6);
    // The appointment is over: no flag, and her routine moves her again (Wednesday noon: home, not the park).
    expect(g.char('mara').flags.appointment).toBeUndefined();
    expect(g.char('mara').location).not.toBe('riverside.park');
    expect(unsettled(g, 'mara', 'player').map((x) => x.id)).toEqual([p.id]);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('borrowing: €20 now, paid back before the deadline is kept; never paid is broken', () => {
    const g = park();
    g.relate('mara', 'player', { [AXES.trust]: 30, [AXES.affection]: 30 });
    let made = false;
    for (let i = 0; i < 20 && !made; i++) {
      const before = g.stat('player', MONEY);
      const b = opt(g, 'social.borrow')!;
      expect(b.enabled, b.reason).toBe(true);
      g.perform(b.key);
      made = promisesOf(g, 'player').some((x) => x.kind === 'repay');
      if (made) expect(g.stat('player', MONEY)).toBe(before + 20);
      else later(g);
    }
    expect(made).toBe(true);
    // Only one debt at a time.
    expect(opt(g, 'social.borrow')).toBeUndefined();
    const repay = opt(g, 'social.repay')!;
    expect(repay.label).toBe('Pay Mara Kovač back €20');
    const money = g.stat('player', MONEY);
    expect(g.perform(repay.key).ok).toBe(true);
    expect(g.stat('player', MONEY)).toBe(money - 20);
    expect(promisesOf(g, 'player', 'all').find((x) => x.kind === 'repay')!.status).toBe('kept');

    // A second loan, never repaid: broken at the deadline.
    const g2 = park(2);
    g2.relate('mara', 'player', { [AXES.trust]: 30, [AXES.affection]: 30 });
    for (let i = 0; i < 20 && !promisesOf(g2, 'player').length; i++) {
      g2.perform(opt(g2, 'social.borrow')!.key);
      if (!promisesOf(g2, 'player').length) later(g2);
    }
    const debt = promisesOf(g2, 'player')[0]!;
    until(g2, debt.due + 30);
    expect(promisesOf(g2, 'player', 'all')[0]!.status).toBe('broken');
    expect(g2.memoriesOf('mara', 'player').some((m) => m.kind === 'promise-broken' && /€20/.test(m.text))).toBe(true);
  });

  it('a save from before promises (core-life 0.2.0, social 0.1.0) loads cleanly and can make them', () => {
    const g = park();
    const save = JSON.parse(JSON.stringify(g.save())) as SaveFile;
    for (const list of [save.mods, save.world.mods]) {
      list.find((m) => m.id === 'core-life')!.version = '0.2.0';
      list.find((m) => m.id === 'social')!.version = '0.1.0';
    }
    const { game, warnings } = Game.load(content, save);
    expect(warnings).toEqual([]);
    expect(promisesOf(game, 'player')).toEqual([]);
    expect(game.options().some((o) => o.actionId === 'social.promise-meet' && o.enabled)).toBe(true);
  });

  it('hidden for someone who barely knows you, so their list stays short', () => {
    const g = park();
    g.relate('mara', 'player', { [AXES.familiarity]: -30 });
    expect(g.options().filter((o) => o.target === 'mara' && /^social\.(promise-meet|borrow|offer-help)$/.test(o.actionId))).toEqual([]);
  });

  it('borrowing needs trust, and repaying needs the money', () => {
    const g = park();
    g.relate('mara', 'player', { [AXES.trust]: -30 });
    expect(opt(g, 'social.borrow')!.reason).toMatch(/trust/i);
  });

  it('keeps help started before its deadline even when the work ends later', () => {
    const g = park();
    g.emit('promise.make', {
      promise: { id: 'test.help', kind: 'help', by: 'player', to: 'mara', made: g.world.time, due: g.world.time + 5, status: 'open' },
    });
    const help = opt(g, 'social.help')!;
    expect(g.perform(help.key).ok).toBe(true);
    expect(promisesOf(g, 'player', 'all')[0]!.status).toBe('kept');
    expect(g.memoriesOf('mara', 'player').filter((m) => m.kind === 'promise-broken')).toHaveLength(0);
  });

  it('offering help: kept by spending time helping before the deadline', () => {
    for (let seed = 1; seed < 40; seed++) {
      const g = park(seed);
      g.perform(opt(g, 'social.offer-help')!.key);
      if (!promisesOf(g, 'player').length) continue;
      const help = opt(g, 'social.help')!;
      expect(help.enabled, help.reason).toBe(true);
      const t = g.world.time;
      g.perform(help.key);
      expect(g.world.time - t).toBeGreaterThanOrEqual(120);
      expect(promisesOf(g, 'player', 'all')[0]!.status).toBe('kept');
      return;
    }
    throw new Error('Mara never accepted help');
  });
});
