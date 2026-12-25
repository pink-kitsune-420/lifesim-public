import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { Game, loadMods, type ModDefinition } from '@lifesim/engine';
import { describe, expect, it } from 'vitest';
import { belongs, knowsHow, MAKING, RECIPES, recipeOf, repertoire, spoilChance, wouldUse, type CraftingRecipe, type RecipeSource } from '../src';

/** Someone else's mod: a secret recipe, a notebook that teaches it, and one for another age. */
const extra: ModDefinition = {
  id: 'extra',
  name: 'Extra',
  version: '0.1.0',
  requires: { crafting: '^0.1.0' },
  setup(api) {
    api.item({ id: 'glow-jar', label: 'Glow jar', tags: [] });
    api.item({ id: 'notebook', label: 'Notebook', tags: [] });
    api.item({ id: 'silk', label: 'Silk', price: 90, tags: ['material:cloth'] });
    const recipes = api.registry<CraftingRecipe>('crafting-recipes');
    recipes.add({
      id: 'glow-jar',
      label: 'A glow jar',
      secret: true,
      needs: [{ item: 'spirits' }],
      at: ['kitchen'],
      able: [{ stat: MAKING, min: 5, reason: 'You would only break it.' }],
      makes: { item: 'glow-jar' },
      minutes: 20,
    });
    recipes.add({ id: 'old', label: 'Old', kits: ['medieval'], needs: [{ item: 'cord' }], makes: { item: 'glow-jar' }, minutes: 5 });
    recipes.add({ id: 'ghost', label: 'Ghost', needs: [{ item: 'no-such-thing' }], makes: { item: 'glow-jar' }, minutes: 5 });
    api.registry<RecipeSource>('recipe-sources').add({ id: 'notes', item: 'notebook', recipes: ['glow-jar'] });
  },
};
const { content } = loadMods([...BUNDLED_MODS, extra], [...DEFAULT_MODS, 'extra']);
const start = (options: Record<string, string | boolean> = {}, seed = 3) =>
  Game.create(content, 'city.new-in-town', { seed, player: { name: 'Wren', pronouns: 'they', age: 27 }, options } as never);
const can = (g: Game, key: string) => g.options().filter((o) => o.key.startsWith(key));
const me = (g: Game) => g.player.id;
const same = (g: Game) => expect(Game.replay(content, g.log).world).toEqual(g.world);

describe('crafting', () => {
  it('loads cleanly, and everything it makes and asks for exists', () => {
    expect(content.problems.filter((p) => p.severity === 'error')).toEqual([]);
    const g = start();
    for (const r of RECIPES) expect(belongs(g, me(g), r), r.id).toBe(true);
    expect(belongs(g, me(g), recipeOf(g, 'old')!)).toBe(false);
    expect(belongs(g, me(g), recipeOf(g, 'ghost')!)).toBe(false);
  });

  it('makes a thing out of what you carry, and says what is missing', () => {
    const g = start();
    expect(can(g, 'crafting.make')).toEqual([]);
    g.give(me(g), 'scrap-cloth', 1);
    expect(g.perform(can(g, 'crafting.make').find((o) => o.key.includes('bandages'))!.key).ok).toBe(true);
    expect(g.has(me(g), 'bandage')).toBe(2);
    expect(g.has(me(g), 'scrap-cloth')).toBe(0);
    g.give(me(g), 'planks', 2);
    expect(can(g, 'crafting.make').find((o) => o.key.includes('staff'))!.reason).toBe('You need something to cut with.');
    g.give(me(g), 'toolbox', 1);
    expect(can(g, 'crafting.make').find((o) => o.key.includes('staff'))!.reason).toBe('You need cord.');
    same(g);
  });

  it('takes the least valuable thing that will do, and never counts one twice', () => {
    const g = start();
    g.give(me(g), 'silk', 1);
    g.give(me(g), 'scrap-cloth', 1);
    expect(wouldUse(g, me(g), [{ tag: 'material:cloth' }])).toEqual({ 'scrap-cloth': 1 });
    expect(wouldUse(g, me(g), [{ tag: 'material:cloth' }, { item: 'scrap-cloth' }])).toEqual({ 'scrap-cloth': 1, silk: 1 });
    expect(wouldUse(g, me(g), [{ tag: 'material:cloth', n: 2 }, { item: 'silk' }])).toBeNull();
  });

  it('spoils less the better you are, and never when it is set to easy', () => {
    const g = start();
    const coat = recipeOf(g, 'padded-coat')!;
    const green = spoilChance(g, me(g), coat);
    expect(green).toBeGreaterThan(0.2);
    g.setStats(me(g), { [MAKING]: 20 });
    expect(spoilChance(g, me(g), coat)).toBeLessThan(green);
    g.setStats(me(g), { [MAKING]: 40 });
    expect(spoilChance(g, me(g), coat)).toBe(0);
    const easy = start({ 'crafting.rules': 'easy' });
    expect(spoilChance(easy, me(easy), coat)).toBe(0);
    // Half of it survives when it goes wrong.
    let spoiled = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const t = start({ 'crafting.rules': 'exacting' }, seed);
      t.give(me(t), 'scrap-cloth', 6);
      t.give(me(t), 'cord', 2);
      t.give(me(t), 'sewing-kit', 1);
      t.perform(can(t, 'crafting.make').find((o) => o.key.includes('padded-coat'))!.key);
      if (t.has(me(t), 'padded-coat')) continue;
      spoiled++;
      expect(t.has(me(t), 'scrap-cloth')).toBe(3);
    }
    expect(spoiled).toBeGreaterThan(4);
    expect(spoiled).toBeLessThan(23);
  });

  it('keeps a secret until somebody shows you, or you read it', () => {
    const g = start();
    const jar = recipeOf(g, 'glow-jar')!;
    g.give(me(g), 'spirits', 1);
    expect(repertoire(g, me(g))).not.toContain(jar);
    expect(can(g, 'crafting.learn')).toEqual([]);
    g.give(me(g), 'notebook', 1);
    expect(g.perform(can(g, 'crafting.learn')[0]!.key).ok).toBe(true);
    expect(knowsHow(g, me(g), jar)).toBe(true);
    expect(can(g, 'crafting.learn')).toEqual([]);
    const option = () => can(g, 'crafting.make').find((o) => o.key.includes('glow-jar'))!;
    expect(option().reason).toBe('You would only break it.');
    g.setStats(me(g), { [MAKING]: 8 });
    expect(option().reason).toBeFalsy();
    same(g);
  });

  it('takes things apart, and is gone when it is switched off', () => {
    const g = start();
    g.give(me(g), 'padded-coat', 1);
    expect(g.perform(can(g, 'crafting.salvage')[0]!.key).ok).toBe(true);
    expect(g.has(me(g), 'scrap-cloth')).toBe(4);
    g.emit('option.set', { id: 'crafting.on', value: false });
    expect(can(g, 'crafting.')).toEqual([]);
  });
});
