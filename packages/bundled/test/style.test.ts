import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, SLOTS, type SaveFile } from '@lifesim/engine';
import { impression } from '@lifesim/mod-core-life';
import { hireChance, getJob } from '@lifesim/mod-work';
import { outfitState, wearing } from '@lifesim/mod-style';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-502: clothes and grooming change first impressions, interviews and (from T-603) dates.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const noStyle = loadMods(
  BUNDLED_MODS,
  DEFAULT_MODS.filter((m) => m !== 'style'),
).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const start = (seed = 1, c = content) => Game.create(c, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const opt = (g: Game, action: string, variant?: string) =>
  g.options().find((o) => o.actionId === action && (variant === undefined || o.variant === variant));
const fresh = { 'need.food': 90, 'need.energy': 90, 'need.hygiene': 90, 'need.fun': 90, 'need.social': 90 };
/** Put an outfit on at home (buying it first). */
function dress(g: Game, outfit: string): void {
  if (outfit !== 'casual-clothes') g.give('player', outfit, 1);
  g.emit('move', { who: 'player', to: 'riverside.flat' });
  const o = opt(g, 'style.change', outfit);
  expect(o?.enabled, o?.reason).toBe(true);
  g.perform(o!.key);
  expect(wearing(g, 'player')).toBe(outfit);
}

describe('clothes and appearance', () => {
  it('an interview in a clean shirt goes better than one in gym clothes', () => {
    const chance = (outfit: string) => {
      const g = start();
      until(g, day(0, 9));
      dress(g, outfit);
      g.emit('stats.set', { who: 'player', values: fresh });
      return hireChance(g, 'player', 'city.barista');
    };
    const shirt = chance('smart-shirt');
    const gym = chance('gym-clothes');
    expect(shirt - gym).toBeGreaterThanOrEqual(0.2);

    // And in actual applications, 300 seeds each.
    const hired = (outfit: string) => {
      let n = 0;
      for (let seed = 1; seed <= 300; seed++) {
        const g = start(seed);
        until(g, day(0, 9));
        dress(g, outfit);
        g.emit('stats.set', { who: 'player', values: fresh });
        g.emit('move', { who: 'player', to: 'oldtown.cafe' });
        const o = opt(g, 'work.apply', 'city.barista');
        expect(o?.enabled, o?.reason).toBe(true);
        g.perform(o!.key);
        if (getJob(g, 'player')) n++;
      }
      return n / 300;
    };
    expect(hired('smart-shirt') - hired('gym-clothes')).toBeGreaterThanOrEqual(0.15);
  });

  it('everyday clothes change nothing: without the mod the chances are what they were', () => {
    for (const hygiene of [90, 30]) {
      const a = start();
      const b = start(1, noStyle);
      for (const g of [a, b]) {
        until(g, day(0, 9));
        g.emit('stats.set', { who: 'player', values: { ...fresh, 'need.hygiene': hygiene } });
      }
      expect(wearing(a, 'player')).toBe('casual-clothes');
      expect(hireChance(a, 'player', 'city.barista')).toBe(hireChance(b, 'player', 'city.barista'));
      for (const ctx of ['interview', 'social', 'date'] as const) expect(impression(a, 'player', ctx)).toBe(impression(b, 'player', ctx));
    }
    // The baseline is today's hygiene rule.
    const g = start(1, noStyle);
    g.emit('stats.set', { who: 'player', values: { ...fresh, 'need.hygiene': 30 } });
    expect(impression(g, 'player', 'interview')).toBe(-0.25);
    expect(impression(g, 'player', 'social')).toBe(0);
  });

  it('clothes get dirty after a few days; dirty clothes put people off; the laundrette fixes it', () => {
    const g = start();
    until(g, day(0, 9));
    const clean = impression(g, 'player', 'social');
    expect(outfitState(g, 'player', 'casual-clothes')).toBe('clean');
    for (let d = 1; d <= 6; d++) {
      until(g, day(d, 9));
      g.emit('stats.set', { who: 'player', values: fresh });
    }
    expect(outfitState(g, 'player', 'casual-clothes')).toBe('dirty');
    expect(impression(g, 'player', 'social')).toBeLessThan(clean);
    expect(impression(g, 'player', 'interview')).toBeLessThanOrEqual(-0.15);
    g.emit('move', { who: 'player', to: 'riverside.laundrette' });
    const money = g.stat('player', 'money');
    const o = opt(g, 'style.laundry');
    expect(o?.enabled, o?.reason).toBe(true);
    g.perform(o!.key);
    expect(g.stat('player', 'money')).toBeCloseTo(money - 4.5, 2);
    expect(outfitState(g, 'player', 'casual-clothes')).toBe('clean');
    expect(impression(g, 'player', 'social')).toBe(clean);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('gym clothes at the gym wear out three times as fast', () => {
    const wear = (place: string) => {
      const g = start();
      until(g, day(0, 9));
      dress(g, 'gym-clothes');
      g.emit('move', { who: 'player', to: place });
      g.advance(6 * 60);
      return g.world.characters.player!.flags.wear as Record<string, number>;
    };
    const home = wear('riverside.park')['gym-clothes']!;
    const gym = wear('northgate.gym')['gym-clothes']!;
    expect(gym).toBe(3 * home);
  });

  it('changing clothes: only into what you own, only where you can', () => {
    const g = start();
    until(g, day(0, 9));
    g.emit('move', { who: 'player', to: 'riverside.flat' });
    expect(opt(g, 'style.change', 'going-out')).toBeUndefined();
    g.give('player', 'going-out', 1);
    expect(opt(g, 'style.change', 'going-out')?.label).toBe('Change into a going-out outfit');
    expect(opt(g, 'style.change', 'casual-clothes')).toBeUndefined(); // already wearing them
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    expect(opt(g, 'style.change', 'going-out')).toBeUndefined();
    g.emit('move', { who: 'player', to: 'northgate.gym' });
    expect(opt(g, 'style.change', 'going-out')?.enabled).toBe(true);
    // Shops sell them.
    g.emit('move', { who: 'player', to: 'oldtown.clothes' });
    expect(opt(g, 'core-life.buy', 'smart-shirt')?.label).toMatch(/^Buy a smart shirt and chinos \(€/);
  });

  it('grooming helps for the rest of the day', () => {
    const g = start();
    until(g, day(0, 9));
    g.emit('move', { who: 'player', to: 'riverside.flat' });
    g.emit('stats.set', { who: 'player', values: fresh });
    const before = impression(g, 'player', 'date');
    g.perform(opt(g, 'style.groom')!.key);
    expect(impression(g, 'player', 'date')).toBeGreaterThan(before);
    g.advance(11 * 60);
    // (Keep them clean: it's the grooming wearing off that is being tested, not the hygiene rule.)
    g.emit('stats.set', { who: 'player', values: fresh });
    expect(impression(g, 'player', 'date')).toBe(before);
  });

  it('the You column says what you are wearing', () => {
    const g = start();
    until(g, day(0, 9));
    const panel = g.panels(SLOTS.you, { viewer: 'player' }).find((p) => p.id === 'style.wearing');
    expect(JSON.stringify(panel)).toContain('Jeans and a T-shirt');
  });

  it('old city saves get the clothes shop and the laundrette', () => {
    const g = start(4);
    until(g, day(0, 10));
    const save = JSON.parse(JSON.stringify(g.save())) as SaveFile;
    for (const list of [save.mods, save.world.mods]) list.find((m) => m.id === 'city')!.version = '0.3.0';
    delete save.world.places['oldtown.clothes'];
    delete save.world.places['riverside.laundrette'];
    const { game, migrated } = Game.load(content, save);
    expect(migrated.some((m) => m.startsWith('Linden City 0.3.0 → 0.4.0'))).toBe(true);
    expect(game.world.places['oldtown.clothes']?.tags).toContain('shop:clothes');
    expect(game.world.places['riverside.laundrette']?.tags).toContain('laundry');
  });
});
