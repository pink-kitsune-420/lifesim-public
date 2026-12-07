import { expect, it } from 'vitest';
import { Game, hm, loadMods, nextOpening, SLOTS } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, needRemedies } from '../src';

const life = (world: string, scenario: string) =>
  Game.create(loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, world, DEFAULT_MODS)).content, scenario, {
    seed: 1,
    player: { name: 'Alex', age: 24, pronouns: 'they' },
  });

it('the harbour explains unsupported goals and an imported life can release its slots', () => {
  const g = life('town', 'town.cottage');
  for (const id of ['promotion', 'licence', 'certificate']) {
    const opt = g.options().find((o) => o.actionId === 'aspirations.pick' && o.variant === id)!;
    expect(opt.enabled).toBe(false);
    expect(opt.reason).toMatch(/world/);
  }
  g.setFlag(g.player.id, 'aspirations', { active: { promotion: 0, licence: 0, certificate: 0 }, done: {} });
  const loaded = Game.load(g.content, g.save()).game;
  expect(JSON.stringify(loaded.panels(SLOTS.goals, { viewer: loaded.player.id }))).toContain('drop this goal');
  for (const id of ['promotion', 'licence', 'certificate']) expect(loaded.perform('aspirations.drop||' + id).ok).toBe(true);
  expect(loaded.perform('aspirations.pick||savings').ok).toBe(true);
  expect(Game.replay(loaded.content, loaded.log).world).toEqual(loaded.world);
});

it('food advice uses available positive effects, and a broke café visitor can walk to their stocked kitchen', () => {
  const g = life('city', 'city.cafe-visit');
  const fixes = () => needRemedies(g, 'need.food');
  expect(fixes().map((f) => f.leaf.option.variant)).toEqual(expect.arrayContaining(['pastry']));
  expect(fixes().every((f) => (f.leaf.option.benefits?.['need.food'] ?? 0) > 0)).toBe(true);
  g.setStats(g.player.id, { money: 0 });
  expect(fixes()[0]?.leaf.note).toMatch(/Travel to prepare food/);
  expect(fixes()[0]?.leaf.option.variant).toBe('walk:' + g.player.homeId);
  const t = life('town', 'town.cottage');
  t.emit('move', { who: t.player.id, to: 'harbour.driftwood' });
  expect(t.isOpen(t.player.location)).toBe(false);
  expect(needRemedies(t, 'need.food').every((f) => f.leaf.option.actionId !== 'core-life.buy')).toBe(true);
});

it('a city career or education goal has a playable next step and its venue exists', () => {
  const g = life('city', 'city.new-in-town');
  for (const [id, place] of [
    ['promotion', 'Bean & Bloom'],
    ['licence', 'Driving School'],
    ['certificate', 'College'],
  ]) {
    expect(g.perform('aspirations.pick||' + id).ok).toBe(true);
    expect(JSON.stringify(g.panels(SLOTS.goals, { viewer: 'player' })).toLowerCase()).toContain(place!.toLowerCase());
  }
});

it('at an open grocery shop Food can lead to buying an affordable snack and eating it there', () => {
  const g = life('city', 'city.cafe-visit');
  g.emit('move', { who: 'player', to: 'riverside.market' });
  g.advance(120);
  g.setStats('player', { money: 0.5, 'need.food': 28 });
  const buy = needRemedies(g, 'need.food')[0]!.leaf;
  expect(buy.note).toMatch(/then eat/);
  expect(buy.option.variant).toBe('apple');
  expect(g.perform(buy.option.key).ok).toBe(true);
  const eat = needRemedies(g, 'need.food')[0]!.leaf.option;
  expect(eat.actionId).toBe('core-life.eat');
  expect(g.perform(eat.key).ok).toBe(true);
  expect(g.stat('player', 'need.food')).toBeGreaterThan(28);
});

it('a return visit quotes the next unpaid bill, unfinished shift and open promise from the saved world', () => {
  const game = life('city', 'city.cafe-visit');
  game.setFlag('player', 'job', { id: 'city.barista', since: 0, performance: 40, missed: 0, owed: 0, done: ['0:0'] });
  game.emit('promise.make', { promise: { id: 'owed', kind: 'repay', by: 'player', to: 'mara', made: 450, amount: 20, due: 760, status: 'open' } });
  const g = Game.load(game.content, game.save()).game;
  const commitments = () => g.panels(SLOTS.commitments, { viewer: 'player' }).sort((a, b) => a.dueAt! - b.dueAt!);
  expect(commitments().map((p) => p.id)).toEqual(['social.next-pledge', 'work.next-shift', 'bank.next-payment']);
  expect(commitments()[1]?.dueAt).toBe(1440 + hm(7));
  g.emit('promise.settle', { id: 'owed', status: 'kept' });
  expect(commitments()[0]?.id).toBe('work.next-shift');
});

it('a closed travel arrival quotes the following opening, including overnight and weekly venues', () => {
  const fridayNight = { days: [4], open: hm(22), close: hm(2) };
  expect(nextOpening(fridayNight, 4 * 1440 + hm(21))).toBe(4 * 1440 + hm(22));
  expect(nextOpening(fridayNight, 5 * 1440 + hm(1))).toBeUndefined();
  expect(nextOpening(fridayNight, 5 * 1440 + hm(2))).toBe(11 * 1440 + hm(22));
});
