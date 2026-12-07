import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, SLOTS } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, settingScenarios } from '../src';

// T-704: a second setting, Harrow Bay, built only from mods: the city is off and the engine is unchanged.
const mods = modsForSetting(BUNDLED_MODS, 'town', DEFAULT_MODS);
const loaded = loadMods(BUNDLED_MODS, mods);
const content = loaded.content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const start = (seed = 1, background?: string) =>
  Game.create(content, 'town.cottage', { seed, player: { name: 'Alex', pronouns: 'they', age: 24, background } });
const fresh = { 'need.food': 90, 'need.energy': 90, 'need.hygiene': 90, 'need.fun': 90, 'need.social': 90 };
const opt = (g: Game, action: string, variant?: string) =>
  g.options().find((o) => o.actionId === action && (variant === undefined || o.variant === variant));

describe('Harrow Bay', () => {
  it('opens the harbour quay in an existing cottage save', () => {
    const save = structuredClone(start().save());
    for (const mods of [save.mods, save.world.mods]) mods.find((m) => m.id === 'town')!.version = '0.1.1';
    delete save.world.places['harbour.quay'];
    save.world.places['harbour.fishmarket']!.tags = [];
    save.world.places['harbour.boatyard']!.tags = [];
    const { game, warnings } = Game.load(content, save);
    expect(warnings).toEqual([]);
    expect(game.place('harbour.quay').viewpoint).toBe('exterior');
    expect(game.player.location).toBe('harbour.cottage');
    expect(game.place('harbour.fishmarket').tags).toContain('fish-market');
    expect(game.place('harbour.boatyard').tags).toContain('boatyard');
  });

  it('pays for the catch once and remembers a two-morning referral across a reload with AI off', () => {
    let g = Game.create(content, 'town.cottage', {
      seed: 1,
      player: { name: 'Alex', age: 24, pronouns: 'they' },
      options: { 'ai.enabled': false, 'drama.life-events': false },
    });
    const act = (action: string, variant?: string) => {
      const o = opt(g, action, variant);
      expect(o?.enabled, o?.reason ?? action).toBe(true);
      expect(g.perform(o!.key).ok).toBe(true);
    };
    const walk = (to: string) => act('core-life.travel', 'walk:harbour.' + to);
    walk('quay');
    act('town.landing');
    walk('fishmarket');
    const cash = g.stat('player', 'money');
    act('town.landing');
    expect(g.stat('player', 'money')).toBe(cash + 18);
    expect(opt(g, 'town.landing')?.reason).toMatch(/later market morning/);
    expect(g.memoriesOf('bryn').some((m) => m.about.includes('player') && m.text.includes('chalk each crate'))).toBe(true);
    walk('cottage');
    g = Game.load(g.content, JSON.parse(JSON.stringify(g.save()))).game;
    expect(JSON.stringify(g.panels(SLOTS.goals, { viewer: 'player' }))).toContain('later morning');
    while (g.world.time < day(0, 21)) act('core-life.wait', '60');
    act('core-life.sleep', 'full');
    while (g.world.time < day(1, 8)) act('core-life.wait', '60');
    walk('fishmarket');
    act('town.landing');
    walk('boatyard');
    act('town.landing');
    expect(g.memoriesOf('gwen').some((m) => m.about.includes('player') && m.text.includes('yard book'))).toBe(true);
    expect(opt(g, 'town.landing')).toBeUndefined();
    expect(g.player.flags['town.landing']).toBe(4);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
    expect(g.runtimeProblems).toEqual([]);
  });

  it('loads with every default mod but the city, and offers its own scenario', () => {
    expect(mods).not.toContain('city');
    expect(content.problems.filter((p) => p.severity === 'error')).toEqual([]);
    expect(content.mods.map((m) => m.id)).not.toContain('city');
    for (const id of ['town', 'social', 'work', 'bank', 'health', 'drama', 'phone', 'ai-dialogue'])
      expect(content.mods.map((m) => m.id)).toContain(id);
    expect(settingScenarios(content, 'town').map((s) => s.id)).toEqual(['town.cottage']);
    // Both settings at once is a conflict, not a crash.
    const both = loadMods(BUNDLED_MODS, [...DEFAULT_MODS, 'town']);
    expect(both.content.problems.some((p) => /conflict/i.test(p.message) || p.kind === 'conflict')).toBe(true);
  });

  it('the shared actions work here through place tags: shop, cook, a café, the cliff path, a job and payday', () => {
    // A scripted worker who never answers a life event: those are tested elsewhere (situations.test.ts).
    const g = Game.create(content, 'town.cottage', {
      seed: 1,
      player: { name: 'Alex', pronouns: 'they', age: 24 },
      options: { 'drama.life-events': false },
    });
    until(g, day(0, 9));
    g.emit('stats.set', { who: 'player', values: fresh });
    // Groceries at Pryce's Stores, cooking at home.
    g.emit('move', { who: 'player', to: 'hightown.stores' });
    expect(opt(g, 'core-life.buy', 'groceries')?.enabled).toBe(true);
    g.emit('move', { who: 'player', to: 'harbour.cottage' });
    g.emit('stats.set', { who: 'player', values: { 'need.food': 30 } });
    const cook = g.options().find((o) => o.actionId === 'core-life.cook');
    expect(cook?.enabled, cook?.reason).toBe(true);
    g.perform(cook!.key);
    expect(g.stat('player', 'need.food')).toBeGreaterThan(30);
    // Tea at The Driftwood (Tuesday), a walk on the cliffs.
    until(g, day(1, 10));
    g.emit('move', { who: 'player', to: 'harbour.driftwood' });
    const tea = g.options().find((o) => o.label.startsWith('Order pot of tea'));
    expect(tea?.enabled, tea?.reason).toBe(true);
    expect(g.presentAt('harbour.driftwood').some((c) => c.id === 'kai')).toBe(true);
    g.emit('move', { who: 'player', to: 'cliffs.path' });
    expect(g.options().some((o) => o.category === 'Leisure' && o.enabled)).toBe(true);
    // A job at the café, a shift, Friday's pay.
    g.emit('move', { who: 'player', to: 'harbour.driftwood' });
    let hired = false;
    for (let d = 1; d <= 20 && !hired; d++) {
      until(g, Math.max(g.world.time, day(d, 15)));
      g.emit('move', { who: 'player', to: 'harbour.driftwood' });
      // Hiring is a roll that mood helps: turn up rested and fed, as a player would.
      g.emit('stats.set', { who: 'player', values: fresh });
      const apply = opt(g, 'work.apply', 'town.cafe-hand');
      if (apply?.enabled) g.perform(apply.key);
      hired = (g.char('player').flags.job as { id?: string } | undefined)?.id === 'town.cafe-hand';
    }
    expect(hired).toBe(true);
    const before = g.stat('player', 'money');
    // A working week, up to the next Friday's pay (hiring is a roll, so the week starts whenever it worked).
    const first = Math.floor(g.world.time / MINUTES_PER_DAY) + 1;
    const friday = first + ((4 - (first % 7) + 7) % 7) + 7;
    for (let d = first; d <= friday; d++) {
      if (![1, 2, 3, 4, 5].includes(d % 7)) continue;
      until(g, day(d, 7, 30));
      g.emit('stats.set', { who: 'player', values: fresh });
      g.emit('move', { who: 'player', to: 'harbour.driftwood' });
      until(g, day(d, 8));
      const shift = opt(g, 'work.shift');
      expect(shift?.enabled, `day ${d}: ${shift?.reason}`).toBe(true);
      g.perform(shift!.key);
    }
    until(g, day(friday, 20));
    expect(g.log.some((e) => e.type === 'narrate' && /Payday/.test(e.data.text))).toBe(true);
    expect(g.stat('player', 'money')).toBeGreaterThan(before - 120);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
    expect(g.runtimeProblems).toEqual([]);
  });

  it('a month of residents living their lives: routines, the rent bill to Ffion, no problems', () => {
    const g = start(2);
    until(g, day(0, 9));
    g.emit('stats.set', { who: 'player', values: { ...fresh, money: 2000 } });
    const seen = new Set<string>();
    for (let d = 0; d < 30; d++) {
      until(g, day(d, 9, 30));
      g.emit('stats.set', { who: 'player', values: fresh });
      seen.add(g.char('bryn').location);
      seen.add(g.char('rosa').location);
    }
    expect(seen.has('harbour.fishmarket')).toBe(true);
    expect(seen.has('hightown.surgery')).toBe(true);
    expect(g.log.some((e) => e.type === 'narrate' && /Cottage rent/.test(e.data.text))).toBe(true);
    expect(g.runtimeProblems).toEqual([]);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('its own backgrounds; the city’s are not here', () => {
    const local = start(1, 'town.harbour-born');
    expect(local.stat('player', 'money')).toBe(300);
    expect(local.rel('player', 'bryn').flags.knowsName).toBe(true);
    expect(start(1, 'city.bookkeeper').stat('player', 'money')).toBe(520);
    expect(JSON.stringify(local.panels(SLOTS.you, { viewer: 'player' }))).not.toMatch(/Linden|Bean & Bloom/);
  });
});
