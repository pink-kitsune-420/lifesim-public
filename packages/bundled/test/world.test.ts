import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, type ModDefinition } from '@lifesim/engine';
import { NEEDS } from '@lifesim/mod-core-life';
import { infect } from '@lifesim/mod-health';
import {
  oneSetting,
  packToMod,
  draftWorldPackOffline,
  activeSetting,
  BUNDLED_MODS,
  DEFAULT_MODS,
  modsForSetting,
  settingScenarios,
  settingsIn,
  settingsByGenre,
} from '../src';

// T-701: "What world would you like to live in?" Settings are mods; picking one loads it and its scenarios only.
const village: ModDefinition = {
  id: 'zz-village',
  name: 'Test Village',
  version: '0.1.0',
  requires: { 'core-life': '^0.3.0' },
  tags: ['setting', 'rural', 'quiet'],
  setup(api) {
    api.scenario({
      id: 'zz-village.start',
      label: 'A cottage',
      description: 'A test village.',
      setup({ game, player }) {
        game.emit('district.add', { district: { id: 'v', name: 'Village', description: '' } });
        game.emit('place.add', {
          place: { id: 'v.cottage', name: 'Cottage', district: 'v', kind: 'home', tags: ['home', 'bed'], public: false, description: '' },
        });
        game.emit('character.add', {
          character: {
            id: 'player',
            name: player.name,
            descriptor: 'you',
            pronouns: player.pronouns,
            age: player.age,
            isPlayer: true,
            lod: 'full',
            location: 'v.cottage',
            homeId: 'v.cottage',
            stats: { money: 100 },
            inventory: {},
            conditions: {},
            traits: [],
            flags: {},
          },
        });
        game.emit('player.set', { id: 'player' });
      },
    });
  },
};
const ALL = [...BUNDLED_MODS, village];
const player = { name: 'Alex', pronouns: 'they' as const, age: 24 };
const day = (n: number, h: number) => n * MINUTES_PER_DAY + hm(h);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const cityWith = (options: Record<string, string | boolean>, seed = 1) =>
  Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', { seed, player, options });

describe('the world picker', () => {
  it('settings are the mods tagged "setting", grouped by the sort of world they are', () => {
    expect(settingsIn(ALL).map((m) => m.id)).toEqual([
      'city',
      'town',
      'aldermere',
      'wrenfield',
      'farlight',
      'stone-hearth',
      'ironbridge',
      'new-foundry',
      'oakridge',
      'brassworks',
      'highspire',
      'sunreach',
      'glimmerfell',
      'zz-village',
    ]);
    expect(settingsByGenre(ALL).map((g) => [g.genre.id, g.settings.map((m) => m.id)])).toEqual([
      ['modern', ['city', 'town']],
      ['historical', ['stone-hearth', 'ironbridge', 'new-foundry', 'oakridge']],
      ['alternate', ['brassworks', 'highspire', 'sunreach']],
      ['fantasy', ['aldermere', 'glimmerfell']],
      ['ruined', ['wrenfield']],
      ['space', ['farlight']],
      ['other', ['zz-village']],
    ]);
    expect(activeSetting(ALL, DEFAULT_MODS)).toBe('city');
  });

  it('a pack is a world when it says so, or when a life in it needs no other', () => {
    const { world: _said, ...pack } = draftWorldPackOffline('A quiet harbour town').pack as Record<string, unknown>;
    const isWorld = (json: unknown) => {
      const r = packToMod(json, ['city', 'town']);
      if (!r.ok) throw new Error(r.errors.join(' '));
      return r.mod.tags!.includes('setting');
    };
    expect(isWorld(pack)).toBe(true);
    expect(isWorld({ ...pack, world: false })).toBe(false);
    // Built on the city, it can't be played without it.
    expect(isWorld({ ...pack, requires: { city: '^0.7.0' } })).toBe(false);
    expect(isWorld({ ...pack, scenarios: [] })).toBe(false);
    expect(packToMod({ ...pack, world: true, scenarios: [] }).ok).toBe(false);
    expect(packToMod({ ...pack, world: 'yes' }).ok).toBe(false);
  });

  it('only one setting is on at a time', () => {
    expect(oneSetting(ALL, [...DEFAULT_MODS, 'zz-village'])).toEqual(DEFAULT_MODS);
    const on = [...DEFAULT_MODS];
    expect(oneSetting(ALL, on)).toBe(on);
  });

  it('picking a setting loads that setting and its scenarios only, and keeps the other choices', () => {
    const toVillage = modsForSetting(ALL, 'zz-village', DEFAULT_MODS);
    expect(toVillage).not.toContain('city');
    expect(toVillage).toContain('zz-village');
    expect(toVillage).toContain('health');
    const v = loadMods(ALL, toVillage).content;
    expect(v.mods.map((m) => m.id)).not.toContain('city');
    expect(settingScenarios(v, 'zz-village').map((s) => s.id)).toEqual(['zz-village.start']);
    const g = Game.create(v, 'zz-village.start', { seed: 1, player });
    expect(g.world.places['oldtown.cafe']).toBeUndefined();
    expect(g.char('player').location).toBe('v.cottage');

    const back = modsForSetting(ALL, 'city', toVillage);
    expect(back).not.toContain('zz-village');
    const c = loadMods(ALL, back).content;
    expect(settingScenarios(c, 'city').map((s) => s.id)).toContain('city.new-in-town');
    expect(settingScenarios(c, 'city').some((s) => s.id.startsWith('zz-village'))).toBe(false);
    expect(activeSetting(ALL, back)).toBe('city');
  });

  it('difficulty: hard halves the starting money and wears your needs down faster; easy is gentler', () => {
    const normal = cityWith({});
    const hard = cityWith({ 'core-life.difficulty': 'hard' });
    const easy = cityWith({ 'core-life.difficulty': 'easy' });
    expect(normal.stat('player', 'money')).toBe(640);
    expect(hard.stat('player', 'money')).toBe(320);
    expect(easy.stat('player', 'money')).toBe(960);
    const drop = (g: Game) => {
      until(g, day(0, 9));
      const before = NEEDS.map((n) => g.stat('player', n.id));
      g.advance(120);
      return NEEDS.reduce((sum, n, i) => sum + before[i]! - g.stat('player', n.id), 0);
    };
    const [dn, dh, de] = [drop(normal), drop(hard), drop(easy)];
    // Stats are kept to two decimals each tick, so allow a little rounding.
    expect(dh).toBeCloseTo(dn * 1.25, 0);
    expect(de).toBeCloseTo(dn * 0.8, 0);
    expect(Game.replay(hard.content, hard.log).world).toEqual(hard.world);
  });

  it('life events off: a month with no life events (on: there are some)', () => {
    const count = (g: Game) => {
      for (let d = 1; d <= 30; d++) {
        until(g, day(d, 8));
        g.emit('stats.set', {
          who: 'player',
          values: { money: 600, 'need.food': 80, 'need.energy': 80, 'need.hygiene': 80, 'need.fun': 70, 'need.social': 60 },
        });
      }
      return g.log.filter((e) => e.type === 'drama.event').length;
    };
    expect(count(cityWith({}))).toBeGreaterThan(0);
    expect(count(cityWith({ 'drama.life-events': false }))).toBe(0);
  });

  it('catching the flu off: a sick barista gives it to nobody (on: it goes round)', () => {
    const caught = (g: Game) => {
      until(g, day(0, 9));
      // Mara is down with the flu and works through it at the café.
      infect(g, 'mara', 'flu', { sev: 1, stage: 'sick' });
      until(g, day(30, 8));
      return g.log.filter((e) => e.type === 'health.onset' && e.data.id === 'flu' && e.data.who !== 'mara').length;
    };
    expect(caught(cityWith({}))).toBeGreaterThan(0);
    const off = cityWith({ 'health.illness': false });
    expect(caught(off)).toBe(0);
    expect(off.runtimeProblems).toEqual([]);
  });

  it('romance off: romance options say why, friendship ones stay', () => {
    const g = cityWith({ 'social.romance': false });
    until(g, day(1, 10));
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    for (const [a, b] of [
      ['player', 'mara'],
      ['mara', 'player'],
    ] as const) {
      g.setRelFlag(a, b, 'knowsName', true);
      g.relate(a, b, { 'rel.familiarity': 45, 'rel.affection': 40, 'rel.attraction': 50 });
    }
    const ask = g.options().find((o) => o.actionId === 'social.ask-out' && o.target === 'mara');
    expect(ask).toMatchObject({ enabled: false, reason: 'Romance is off in this world.' });
    expect(g.options().some((o) => o.target === 'mara' && o.category !== 'Romance' && o.enabled)).toBe(true);
    expect(cityWith({}).option('social.romance')).toBe(true);
    // On (the default), the same situation offers it.
    const on = cityWith({});
    until(on, day(1, 10));
    on.emit('move', { who: 'player', to: 'oldtown.cafe' });
    for (const [a, b] of [
      ['player', 'mara'],
      ['mara', 'player'],
    ] as const) {
      on.setRelFlag(a, b, 'knowsName', true);
      on.relate(a, b, { 'rel.familiarity': 45, 'rel.affection': 40, 'rel.attraction': 50 });
    }
    expect(on.options().find((o) => o.actionId === 'social.ask-out' && o.target === 'mara')?.enabled).toBe(true);
  });
});
