import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, SLOTS, type SaveFile } from '@lifesim/engine';
import { impression } from '@lifesim/mod-core-life';
import { furnitureAt } from '@lifesim/mod-home';
import { FLATMATES } from '@lifesim/mod-city';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-503: furniture, moving flats, flatmates and real eviction.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const start = (seed = 1) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const opt = (g: Game, action: string, variant?: string) =>
  g.options().find((o) => o.actionId === action && (variant === undefined || o.variant === variant));
const fresh = { 'need.food': 90, 'need.energy': 90, 'need.hygiene': 90, 'need.fun': 90, 'need.social': 90 };
const rent = (g: Game) => g.world.flags.rent as { amount: number; debt: number; missed: number; hostel?: boolean };
const destinations = (g: Game) =>
  new Set(
    g
      .options()
      .filter((o) => o.actionId === 'core-life.travel')
      .map((o) => (o.variant ?? '').split(':')[1]),
  );

/** Broke from the start: four rent days in a row go unpaid (days 7, 14, 21, 28). */
function evicted(seed = 1): Game {
  const g = start(seed);
  for (const d of [7, 14, 21, 28]) {
    until(g, day(d, 8));
    g.emit('stats.set', { who: 'player', values: { ...fresh, money: 0 } });
    g.emit('move', { who: 'player', to: 'riverside.flat' });
    until(g, day(d, 10));
  }
  return g;
}

describe('home', () => {
  it('four missed rents: evicted to the hostel, and life there is different', () => {
    const g = evicted();
    const me = g.char('player');
    expect(me.homeId).toBe('riverside.hostel');
    expect(me.location).toBe('riverside.hostel');
    expect(rent(g)).toMatchObject({ hostel: true, debt: 0, missed: 0 });
    expect(g.world.flags.evictionNotice).toBeUndefined();
    expect(g.memoriesOf('player').some((m) => /evicted/i.test(m.text))).toBe(true);
    // The flat is gone.
    expect(g.world.places['riverside.flat']!.owner).toBeUndefined();
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    expect(destinations(g).has('riverside.flat')).toBe(false);
    expect(destinations(g).has('riverside.hostel')).toBe(true);
    // At the hostel: a bunk and a shower, no kitchen, no TV, nowhere for furniture.
    g.emit('move', { who: 'player', to: 'riverside.hostel' });
    g.emit('stats.set', { who: 'player', values: { ...fresh, 'need.energy': 40, 'need.hygiene': 40 } });
    g.give('player', 'groceries', 1);
    g.give('player', 'houseplant', 1);
    expect(opt(g, 'core-life.sleep', 'full')?.enabled).toBe(true);
    expect(opt(g, 'core-life.shower')?.enabled).toBe(true);
    expect(opt(g, 'core-life.cook')).toBeUndefined();
    expect(opt(g, 'core-life.tv')).toBeUndefined();
    expect(opt(g, 'home.set-up', 'houseplant')?.reason).toBe("There's nowhere to put it in a dorm.");
    // No fixed address: interviews are harder.
    expect(impression(g, 'player', 'interview')).toBeLessThan(0);
    expect(JSON.stringify(g.panels(SLOTS.you, { viewer: 'player' }))).toContain('Riverside Hostel');
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
    expect(g.runtimeProblems).toEqual([]);
  });

  it('paying the arrears in time takes the notice down and keeps the flat', () => {
    const g = start();
    for (const d of [7, 14, 21]) {
      until(g, day(d, 8));
      g.emit('stats.set', { who: 'player', values: { ...fresh, money: 0 } });
      until(g, day(d, 10));
    }
    expect(g.world.flags.evictionNotice).toBe(true);
    g.emit('stats.set', { who: 'player', values: { money: 1000 } });
    const pay = opt(g, 'city.pay-rent');
    expect(pay?.label).toBe('Pay your rent arrears (€585.00)');
    g.perform(pay!.key);
    expect(rent(g)).toMatchObject({ debt: 0, missed: 0 });
    expect(g.world.flags.evictionNotice).toBeUndefined();
    until(g, day(28, 10));
    expect(g.char('player').homeId).toBe('riverside.flat');
  });

  it('a good mattress means better sleep; a dorm bunk means worse', () => {
    const sleep = (setup: (g: Game) => void) => {
      const g = start();
      until(g, day(1, 22));
      setup(g);
      g.emit('stats.set', { who: 'player', values: { ...fresh, 'need.energy': 20 } });
      g.perform(opt(g, 'core-life.sleep', 'nap')!.key);
      return g.stat('player', 'need.energy');
    };
    const plain = sleep((g) => g.emit('move', { who: 'player', to: 'riverside.flat' }));
    const good = sleep((g) => {
      g.emit('move', { who: 'player', to: 'riverside.flat' });
      g.give('player', 'good-mattress', 1);
      g.perform(opt(g, 'home.set-up', 'good-mattress')!.key);
      expect(furnitureAt(g, 'riverside.flat')).toContain('good-mattress');
    });
    expect(good).toBeGreaterThan(plain + 3);
    const dorm = evicted();
    until(dorm, day(29, 22));
    dorm.emit('move', { who: 'player', to: 'riverside.hostel' });
    dorm.emit('stats.set', { who: 'player', values: { ...fresh, 'need.energy': 20 } });
    dorm.perform(opt(dorm, 'core-life.sleep', 'nap')!.key);
    expect(dorm.stat('player', 'need.energy')).toBeLessThan(plain);
  });

  it('a decorated home feels cosy', () => {
    const g = start();
    until(g, day(1, 18));
    g.emit('move', { who: 'player', to: 'riverside.flat' });
    for (const item of ['houseplant', 'poster', 'rug']) {
      g.give('player', item, 1);
      g.perform(opt(g, 'home.set-up', item)!.key);
    }
    g.advance(60);
    expect(g.hasCondition('player', 'cosy')).toBe(true);
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    g.advance(4 * 60);
    expect(g.hasCondition('player', 'cosy')).toBe(false);
    // The shop sells it all.
    g.emit('move', { who: 'player', to: 'eastfield.furniture' });
    expect(opt(g, 'core-life.buy', 'good-mattress')?.label).toMatch(/^Buy a good mattress \(€/);
  });

  it('moving flats: pay the deposit, take your furniture, the old flat is gone', () => {
    const g = start();
    until(g, day(1, 10));
    g.emit('move', { who: 'player', to: 'riverside.flat' });
    g.give('player', 'sofa', 1);
    g.perform(opt(g, 'home.set-up', 'sofa')!.key);
    g.emit('stats.set', { who: 'player', values: { money: 100 } });
    const move = () => opt(g, 'city.move', 'oldtown.attic');
    expect(move()?.label).toBe('Move to the attic flat on Market Lane (€230.00 a week, €460.00 deposit)');
    expect(move()?.reason).toBe('You need €690.00 for the deposit and the first week.');
    g.emit('stats.set', { who: 'player', values: { money: 1000 } });
    g.perform(move()!.key);
    expect(g.char('player').homeId).toBe('oldtown.attic');
    expect(g.stat('player', 'money')).toBeCloseTo(1000 - 690, 2);
    expect(rent(g).amount).toBe(230);
    expect(furnitureAt(g, 'oldtown.attic')).toContain('sofa');
    expect(furnitureAt(g, 'riverside.flat')).toEqual([]);
    expect(g.world.places['riverside.flat']!.hidden).toBe(true);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('a flatmate moves into the spare room and pays half the rent', () => {
    const g = start();
    until(g, day(1, 10));
    g.emit('stats.set', { who: 'player', values: { money: 2000 } });
    g.perform(opt(g, 'city.move', 'eastfield.twobed')!.key);
    const ad = opt(g, 'city.advertise');
    expect(ad?.enabled, ad?.reason).toBe(true);
    g.perform(ad!.key);
    until(g, day(5, 10));
    const mate = Object.values(g.world.characters).find((c) => FLATMATES.some((f) => f.id === c.id));
    expect(mate?.homeId).toBe('eastfield.twobed');
    expect(g.rel('player', mate!.id).flags.knowsName).toBe(true);
    until(g, day(7, 10));
    // (Read the rent line, not the balance: a life event can move money too.)
    expect(g.log.some((e) => e.type === 'narrate' && e.t === day(7, 9) && /^Rent day: €120\.00 /.test(e.data.text))).toBe(true);
    expect(g.runtimeProblems).toEqual([]);
  });

  it('older saves get the flats and the hostel', () => {
    const g = start(4);
    until(g, day(0, 10));
    const save = JSON.parse(JSON.stringify(g.save())) as SaveFile;
    for (const list of [save.mods, save.world.mods]) list.find((m) => m.id === 'city')!.version = '0.4.0';
    for (const id of ['riverside.hostel', 'oldtown.attic', 'eastfield.twobed', 'eastfield.furniture']) delete save.world.places[id];
    const { game, migrated } = Game.load(content, save);
    expect(migrated.some((m) => m.startsWith('Linden City 0.4.0 → 0.5.0'))).toBe(true);
    expect(game.world.places['riverside.hostel']?.tags).toContain('dorm');
    expect(game.world.places['oldtown.attic']?.hidden).toBe(true);
    game.advance(MINUTES_PER_DAY);
    expect(game.runtimeProblems).toEqual([]);
  });
});
