import { Game, loadMods, type Id, type ModDefinition } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, draftWorldPackOffline, packToMod, tellBlow } from '@lifesim/bundled';
import {
  ammoLeft,
  arrive,
  beginBout,
  boutOf,
  exchange,
  heatAfter,
  loose,
  makeReady,
  moveTrouble,
  practiceStyle,
  resolveShot,
  shotTrouble,
  STRAW,
  stylesFor,
  type Foe,
  type ShotIn,
} from '@lifesim/mod-combat';
import { describe, expect, it } from 'vitest';
import { blastersAllowed, BLASTERS, CELL, CELL_SHOTS, CERTIFICATE, CHARGE, MIRROR_VEST, VEST } from '../src';

const RANGE = 'eastfield.range';
const trouble: ModDefinition = {
  id: 'trouble',
  name: 'Trouble',
  version: '1.0.0',
  requires: { combat: '^0.2.0', firearms: '^0.1.0' },
  setup(api) {
    api.registry<Foe>('foes').add({ id: 'viktor', skill: 40, nerve: 90, purse: 20, style: 'blaster', sidearm: 'bare-hands' });
  },
};
const { content } = loadMods([...BUNDLED_MODS, trouble], [...DEFAULT_MODS, 'trouble']);
const start = (blasters: 'world' | 'on' | 'off' = 'on') => {
  const g = Game.create(content, 'city.new-in-town', { seed: 5, player: { name: 'Wren', pronouns: 'she', age: 27 } });
  while (g.world.time % 1440 < 660) g.advance(15);
  g.emit('option.set', { id: 'firearms.blasters', value: blasters });
  return g;
};
const go = (g: Game, who: Id, to: Id) => g.emit('move', { who, to });
const options = (g: Game, action: string) => g.options(g.player.id, { action });
const act = (g: Game, action: string, variant?: string) => {
  const o = options(g, action).find((x) => x.variant === variant);
  expect(g.perform(o?.key ?? action), `${o?.key}: ${o?.reason}`).toMatchObject({ ok: true });
};
const field = () => {
  const g = start();
  g.emit('option.set', { id: 'combat.violence', value: 'real' });
  for (const who of [g.player.id, 'viktor']) go(g, who, 'riverside.park');
  g.give(g.player.id, 'blaster', 1);
  g.give(g.player.id, CELL, 1);
  g.setFlag(g.player.id, 'fightingStyle', 'blaster');
  return g;
};
const blaster = BLASTERS[0]!.shoots!;
const shot = (over: Partial<ShotIn> = {}): ShotIn => ({
  launcher: blaster,
  aim: 'thrust',
  gap: 6,
  skill: 50,
  draw: 1,
  steady: 1,
  light: 1,
  moving: 0,
  cover: 0,
  guard: 'none',
  timing: 0.5,
  legs: 1,
  shield: null,
  worn: [],
  rolls: [0.05, 0.5, 0.3, 0.6],
  ...over,
});

describe('where there are blasters', () => {
  it('is in worlds set in the future, and in others only when asked for', () => {
    const at = (blasters: 'world' | 'on' | 'off') => {
      const g = start(blasters);
      go(g, g.player.id, RANGE);
      return { g, styles: stylesFor(g, g.player.id, 'target').map((s) => s.id), sold: options(g, 'firearms.buy').map((o) => o.variant) };
    };
    // A modern city says nothing about them at all.
    const plain = at('world');
    expect(blastersAllowed(plain.g)).toBe(false);
    expect(plain.styles).toEqual(['pistol', 'shotgun', 'rifle']);
    expect(plain.sold).not.toContain('blaster');
    const asked = at('on');
    expect(asked.styles).toEqual(['pistol', 'shotgun', 'rifle', 'blaster', 'blast-rifle']);
    expect(asked.sold).toEqual(expect.arrayContaining(['blaster', 'blast-rifle', CELL, MIRROR_VEST.id]));
  });

  it('stays when guns are switched off, and the range lends only what there is', () => {
    const g = start();
    g.emit('option.set', { id: 'firearms.allowed', value: false });
    go(g, g.player.id, RANGE);
    expect(practiceStyle(g, g.player.id, 'target').id).toBe('blaster');
    act(g, 'combat.spar', STRAW);
    expect(boutOf(g.world)!.you.weapon).toBe('blaster');
  });

  it('is a range of its own in a forged world of the future, and nothing of the kind in a modern one', () => {
    const world = (prompt: string) => {
      const res = packToMod(draftWorldPackOffline(prompt).pack);
      if (!res.ok) throw new Error('The draft does not check out.');
      const made = loadMods([...BUNDLED_MODS, res.mod], [...DEFAULT_MODS.filter((id) => id !== 'city'), res.mod.id]);
      expect(made.content.problems.filter((p) => p.severity === 'error')).toEqual([]);
      const scenario = made.content.scenarios.all().find((s) => s.id.startsWith(res.mod.id))!;
      return Game.create(made.content, scenario.id, { seed: 3, player: { name: 'Wren', pronouns: 'she', age: 27 } });
    };
    const future = world('Rainy cyberpunk neon port with credits');
    expect(blastersAllowed(future)).toBe(true);
    const range = Object.values(future.world.places).find((p) => p.tags.includes('shooting-range'))!;
    while (future.world.time % 1440 < 660) future.advance(15);
    go(future, future.player.id, range.id);
    act(future, 'combat.spar', STRAW);
    expect(boutOf(future.world)).toBeTruthy();
    const plain = world('A quiet modern town with a bakery');
    expect(blastersAllowed(plain)).toBe(false);
    expect(Object.values(plain.world.places).some((p) => p.tags.includes('shooting-range'))).toBe(false);
  });
});

describe('a bolt', () => {
  it('burns, and mirrorweave stops most of it where a ballistic vest does not', () => {
    const bare = resolveShot(shot());
    expect(bare).toMatchObject({ outcome: 'landed', kind: 'burn' });
    expect(resolveShot(shot({ worn: [MIRROR_VEST] })).through).toBeLessThan(bare.through * 0.4);
    expect(resolveShot(shot({ worn: [VEST] })).through).toBeGreaterThan(bare.through * 0.6);
  });

  it('leaves a burn that doesn’t bleed, and says so', () => {
    const g = field();
    beginBout(g, g.player.id, 'viktor', 0, true);
    let told = '';
    for (let i = 0; i < 30 && !told; i++) {
      const s = loose(g, 'you', 'low', 1, 9, 9)!;
      const b = arrive(g, s, 'none', 0, { gap: 2 })!;
      if (b.severity) told = tellBlow(g, b, 'viktor');
    }
    expect(told).toMatch(/^The bolt burns .* across the /);
    const { injuries } = g.char('viktor').flags.medicalState as { injuries: Record<string, { defId: string }> };
    expect(Object.values(injuries).every((i) => i.defId.startsWith('wound.burn.'))).toBe(true);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });
});

describe('heat', () => {
  it('builds with every quick shot until it stops, and has to be let out', () => {
    const g = field();
    beginBout(g, g.player.id, 'viktor', 0, true);
    let shots = 0;
    while (boutOf(g.world)!.you.loaded && shots < 30) {
      loose(g, 'you', 'low', 1, 0.3, 0.3);
      shots++;
    }
    expect(shots).toBeGreaterThan(5);
    expect(shots).toBeLessThan(12);
    expect(loose(g, 'you', 'low')).toBeNull();
    expect(shotTrouble(g, 'you')).toMatch(/Too hot/);
    expect(moveTrouble(g, 'load')).toBeNull();
    expect(makeReady(g, 'you')).toBe(true);
    expect(boutOf(g.world)!.you).toMatchObject({ heat: 0, loaded: true });
    expect(moveTrouble(g, 'load')).toBe('It is cool.');
    // Every shot came out of the cell.
    expect(ammoLeft(g, g.player.id, CHARGE)).toBe(CELL_SHOTS - shots);
  });

  it('goes by itself when nobody is shooting', () => {
    expect(heatAfter(blaster, 0.8, 2)).toBeCloseTo(0.48);
    expect(heatAfter(blaster, 0.2, 9)).toBe(0);
    const g = field();
    beginBout(g, g.player.id, 'viktor', 0, true);
    for (let i = 0; i < 3; i++) loose(g, 'you', 'low', 1, 0.3, 0.3);
    const hot = boutOf(g.world)!.you.heat!;
    exchange(g, 'cover');
    const after = boutOf(g.world)?.you.heat;
    if (after !== undefined) expect(after).toBeLessThan(hot);
  });
});

describe('a cell', () => {
  it('is charged at home', () => {
    const g = start();
    const home = g.player.homeId!;
    go(g, g.player.id, home);
    expect(options(g, 'firearms.charge')).toEqual([]);
    g.give(g.player.id, 'blaster', 1);
    act(g, 'firearms.charge');
    expect(ammoLeft(g, g.player.id, CHARGE)).toBe(CELL_SHOTS);
    expect(options(g, 'firearms.charge')[0]).toMatchObject({ enabled: false });
  });

  it('is only sold, like the rest, to someone with a certificate', () => {
    const g = start();
    go(g, g.player.id, RANGE);
    const buy = (id: string) => options(g, 'firearms.buy').find((o) => o.variant === id)!;
    g.addStats(g.player.id, { money: 5000 });
    expect(buy('blaster').reason).toMatch(/certificate/);
    expect(buy(MIRROR_VEST.id).enabled).toBe(true);
    g.setFlag(g.player.id, CERTIFICATE, true);
    act(g, 'firearms.buy', 'blaster');
    expect(g.has(g.player.id, 'blaster')).toBe(1);
  });
});
