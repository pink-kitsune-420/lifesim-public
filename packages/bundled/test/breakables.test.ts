import { describe, expect, it } from 'vitest';
import {
  shatterThing,
  BUNDLED_MODS,
  DEFAULT_MODS,
  evaluateImpact,
  fragilityOf,
  groundPiles,
  inHandOf,
  liquidOfItem,
  packToMod,
  markSpilled,
  materialOfItem,
  modsForSetting,
  physicsRulesOf,
  shardsHere,
  shardsOf,
  stainsOf,
  sweepShards,
  takeInHand,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const player = { name: 'Alex', pronouns: 'they' as const, age: 25 };
const life = (options = {}) => Game.create(content, 'city.new-in-town', { seed: 7, player, options });
const lifeIn = (setting: string, options = {}) => {
  const loaded = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS));
  const scenario = loaded.content.scenarios.all().find((x) => x.id.startsWith(`${setting}.`))!;
  return Game.create(loaded.content, scenario.id, { seed: 7, player, options });
};
const replays = (g: Game, c = content) => expect(Game.replay(c, g.log).world).toEqual(g.world);

describe('breaking and spilling settings', () => {
  it('respects core-life.breaks overrides in real and storybook worlds, and stays off when physics is still', () => {
    expect(physicsRulesOf(life()).breaks).toBe('all');
    expect(physicsRulesOf(life({ 'core-life.breaks': 'spills' })).breaks).toBe('spills');
    expect(physicsRulesOf(life({ 'core-life.breaks': 'none' })).breaks).toBe('none');
    expect(physicsRulesOf(lifeIn('glimmerfell')).breaks).toBe('none');
    expect(physicsRulesOf(lifeIn('glimmerfell', { 'core-life.breaks': 'all' })).breaks).toBe('all');
    expect(physicsRulesOf(life({ 'core-life.physics': 'still', 'core-life.breaks': 'all' })).breaks).toBe('none');
  });
});

describe('material and liquid inference', () => {
  it('classifies small things, built-in shapes, and explicit metadata', () => {
    const g = life();
    expect(materialOfItem(g, g.content.items.get('small.mug'))).toBe('china');
    expect(liquidOfItem(g, g.content.items.get('small.mug'))).toBe('coffee');
    expect(materialOfItem(g, g.content.items.get('small.glass'))).toBe('glass');
    expect(liquidOfItem(g, g.content.items.get('small.glass'))).toBe('water');
    expect(materialOfItem(g, g.content.items.get('small.bottle'))).toBe('glass');
    expect(liquidOfItem(g, g.content.items.get('small.bottle'))).toBe('wine');
    expect(materialOfItem(g, g.content.items.get('small.book'))).toBeNull();
    expect(liquidOfItem(g, g.content.items.get('small.book'))).toBeNull();
    expect(materialOfItem(g, { id: 'custom.goblet', label: 'Goblet', tags: [], material: 'crystal', liquid: 'tea' })).toBe('crystal');
    expect(liquidOfItem(g, { id: 'custom.goblet', label: 'Goblet', tags: [], material: 'crystal', liquid: 'tea' })).toBe('tea');
    expect(materialOfItem(g, { id: 'custom.tin', label: 'Soup tin', shape: 'tin', tags: ['food'] })).toBeNull();
    expect(materialOfItem(g, { id: 'custom.mug-metal', label: 'Tin mug', tags: ['unbreakable'] })).toBe('metal');
  });

  it('supports custom pack items with material, liquid, and fragility definitions', () => {
    const res = packToMod({
      format: 'lifesim-pack',
      id: 'test-fragile',
      name: 'Fragile Pack',
      version: '1.0.0',
      fragility: [{ id: 'obsidian', label: 'Obsidian', breaksAt: 4.5, shardColor: '#22242c', noun: 'obsidian' }],
      items: [{ id: 'test-fragile.vase', label: 'Obsidian vase', tags: ['decor'], material: 'obsidian', liquid: 'wine' }],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const loaded = loadMods([...BUNDLED_MODS, res.mod], [...DEFAULT_MODS, res.mod.id]);
    const g = Game.create(loaded.content, 'city.new-in-town', { seed: 3, player });
    const vase = g.content.items.get('test-fragile.vase')!;
    expect(fragilityOf(g, 'obsidian')?.breaksAt).toBe(4.5);
    expect(evaluateImpact(g, vase, 3.0)).toMatchObject({ shatters: false, spills: 'wine' });
    expect(evaluateImpact(g, vase, 4.8)).toMatchObject({ shatters: true, spills: 'wine', material: 'obsidian' });
    replays(g, loaded.content);
  });
});

describe('impact evaluation', () => {
  it('breaks hard impacts, spares gentle drops, softens on rugs, and honours settings', () => {
    const g = life();
    const mug = g.content.items.get('small.mug')!;
    expect(evaluateImpact(g, mug, 0.8)).toMatchObject({ shatters: false, spills: null });
    expect(evaluateImpact(g, mug, 2.2)).toMatchObject({ shatters: false, spills: 'coffee' });
    expect(evaluateImpact(g, mug, 3.5)).toMatchObject({ shatters: true, spills: 'coffee', material: 'china' });
    expect(evaluateImpact(g, mug, 3.5, { soft: true })).toMatchObject({ shatters: false, spills: 'coffee' });
    expect(evaluateImpact(g, mug, 3.5, { alreadySpilled: true })).toMatchObject({ shatters: true, spills: null });

    const spillsOnly = life({ 'core-life.breaks': 'spills' });
    expect(evaluateImpact(spillsOnly, mug, 6.0)).toMatchObject({ shatters: false, spills: 'coffee' });

    const none = life({ 'core-life.breaks': 'none' });
    expect(evaluateImpact(none, mug, 6.0)).toMatchObject({ shatters: false, spills: null });
  });
});

describe('shatterThing, markSpilled, shards and sweeping', () => {
  it('removes a single pile, leaves shards and a stain, and replays exactly', () => {
    const g = life();
    const home = g.player.homeId!;
    g.emit('move', { who: g.player.id, to: home });
    g.emit('world.position', { place: home, room: 'living', x: 0, z: 0, yaw: 0 });
    g.emit('world.ground.add', { id: '1', place: home, room: 'living', x: 1, z: 0 });
    g.emit('item.add', { who: g.player.id, item: 'small.mug', qty: 1 });
    g.emit('storage.transfer', { who: g.player.id, from: 'person', to: 'ground:1', item: 'small.mug', qty: 1 });

    shatterThing(g, {
      pileId: '1',
      itemId: 'small.mug',
      place: home,
      room: 'living',
      x: 1,
      z: 0,
      material: 'china',
      label: 'Mug',
      liquid: 'coffee',
      speed: 4.5,
    });
    expect(groundPiles(g)).toHaveLength(0);
    expect(shardsOf(g.world)).toHaveLength(1);
    expect(stainsOf(g.world).map((s) => s.liquid)).toContain('coffee');
    expect(g.options(g.player.id, { action: 'core-life.sweep-shards' })).toHaveLength(1);
    replays(g);

    expect(g.perform('core-life.sweep-shards||').ok).toBe(true);
    expect(shardsOf(g.world)).toHaveLength(0);
    replays(g);
  });

  it('decrements multi-quantity piles instead of deleting the whole pile', () => {
    const g = life();
    const home = g.player.homeId!;
    g.emit('world.ground.add', { id: '2', place: home, room: 'living', x: 0, z: 0 });
    g.emit('item.add', { who: g.player.id, item: 'small.glass', qty: 2 });
    g.emit('storage.transfer', { who: g.player.id, from: 'person', to: 'ground:2', item: 'small.glass', qty: 2 });
    shatterThing(g, { pileId: '2', itemId: 'small.glass', place: home, room: 'living', x: 0, z: 0, material: 'glass', label: 'Glass', speed: 4 });
    expect(groundPiles(g)[0]?.items[0]?.qty).toBe(1);
    expect(shardsOf(g.world)).toHaveLength(1);
    replays(g);
  });

  it('records smallHome in smallGone and marks spilled piles', () => {
    const g = life();
    const home = g.player.homeId!;
    g.emit('move', { who: g.player.id, to: home });
    shatterThing(g, {
      smallHome: { place: home, room: 'living', piece: 'table', bit: 'mug.1' },
      place: home,
      room: 'living',
      x: 0.5,
      z: 0.2,
      material: 'china',
      label: 'Mug',
      liquid: 'coffee',
    });
    expect((g.world.flags.smallGone as unknown as Record<string, Record<string, Record<string, string[]>>>)[home]!.living!.table).toEqual(['mug.1']);

    g.emit('world.ground.add', { id: '3', place: home, room: 'living', x: 0.2, z: 0.2 });
    markSpilled(g, { pileId: '3', place: home, room: 'living', x: 0.2, z: 0.2, liquid: 'tea', label: 'Cup' });
    expect(groundPiles(g).find((p) => p.id === '3')?.spilled).toBe(true);
    expect(stainsOf(g.world).some((s) => s.liquid === 'tea')).toBe(true);
    replays(g);
  });

  it('auto-cleans public places overnight while leaving home shards until swept', () => {
    const g = life();
    const home = g.player.homeId!;
    const cafe = g.world.places[g.player.location]!.public ? g.player.location : Object.values(g.world.places).find((p) => p.public)!.id;
    shatterThing(g, { place: home, room: 'living', x: 0, z: 0, material: 'glass', label: 'Glass', quiet: true });
    shatterThing(g, { place: cafe, room: 'main', x: 0, z: 0, material: 'glass', label: 'Glass', quiet: true });
    g.advance(24 * 60);
    expect(shardsOf(g.world).map((s) => s.place)).toEqual([home]);
    expect(shardsHere(g)).toHaveLength(1);
    g.emit('move', { who: g.player.id, to: cafe });
    expect(shardsHere(g)).toHaveLength(0);
    expect(
      sweepShards(
        g,
        shardsOf(g.world).map((s) => s.n),
      ),
    ).toBe(1);
    expect(shardsOf(g.world)).toHaveLength(0);
    replays(g);
  });
});

describe('core-life.throw breaking and spilling in text/VN views', () => {
  it('shatters and spills in real, only spills in spills, and stays intact in none', () => {
    for (const [mode, wantShards, wantStains] of [
      ['all', 1, 2],
      ['spills', 0, 2],
      ['none', 0, 0],
    ] as const) {
      const g = life({ 'core-life.breaks': mode });
      g.emit('item.add', { who: g.player.id, item: 'small.mug', qty: 1 });
      expect(takeInHand(g, 'small.mug')).toBeNull();
      expect(inHandOf(g)).toBe('small.mug');
      expect(g.perform('core-life.throw||').ok).toBe(true);
      expect(shardsOf(g.world)).toHaveLength(wantShards);
      expect(stainsOf(g.world)).toHaveLength(wantStains);
      replays(g);
    }
  });
});
