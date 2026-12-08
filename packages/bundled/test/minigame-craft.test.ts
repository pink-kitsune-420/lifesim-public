import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  SIGNATURE_MASTERY_TARGET,
  carrySummary,
  completeGuidedSet,
  executeCookRecipe,
  recipeMasteryCount,
  recipesOf,
  resolveAutoCookScore,
  startGuidedSession,
  vitalsOf,
  washKitchenDishes,
} from '../src';

function createGame() {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  const g = Game.create(content, 'city.new-in-town', {
    seed: 11,
    player: { name: 'Alex', pronouns: 'they', age: 24 },
  });
  g.emit('move', { who: g.player.id, to: g.player.homeId! });
  return g;
}

describe('hands-on craft rewards, signature dish mastery, mindful dishwashing & workout form', () => {
  it('rewards hands-on cooking with 2x XP, Chefs Pride, bonus leftover, and Signature Dish Mastery after 3 high-craft cooks', () => {
    const gAuto = createGame();
    const gCraft = createGame();
    const recipe = recipesOf(gCraft).find((r) => r.id === 'recipe.honey-oats')!;
    expect(recipe).toBeDefined();

    const stockIngredients = (g: Game, mult: number) => {
      for (const [id, qty] of Object.entries(recipe.ingredients)) g.give(g.player.id, id, qty * mult);
    };
    stockIngredients(gAuto, 1);
    stockIngredients(gCraft, 4);

    const beforeAutoSkill = gAuto.stat(gAuto.player.id, 'skill.cooking');
    const autoOut = executeCookRecipe(gAuto, gAuto.player.id, recipe, undefined, 'auto');
    const autoXp = gAuto.stat(gAuto.player.id, 'skill.cooking') - beforeAutoSkill;

    const beforeCraftSkill = gCraft.stat(gCraft.player.id, 'skill.cooking');
    const craftOut = executeCookRecipe(gCraft, gCraft.player.id, recipe, 92, 'minigame');
    const craftXp = gCraft.stat(gCraft.player.id, 'skill.cooking') - beforeCraftSkill;

    expect(autoOut.ok).toBe(true);
    expect(craftOut.ok).toBe(true);
    expect(craftOut.craftBonus).toBe(true);
    expect(craftXp).toBeGreaterThan(autoXp * 1.7);
    expect(craftOut.leftoversStored).toBeGreaterThanOrEqual(1);
    expect(gCraft.hasCondition(gCraft.player.id, 'chefs-pride')).toBe(true);
    expect(recipeMasteryCount(gCraft, gCraft.player.id, recipe.id)).toBe(1);

    // Master 2 more times -> reaches Signature Dish (3/3) and lifts Auto-Cook floor
    const unmasteredAuto = resolveAutoCookScore(gCraft, gCraft.player.id, recipe);
    executeCookRecipe(gCraft, gCraft.player.id, recipe, 90, 'minigame');
    const third = executeCookRecipe(gCraft, gCraft.player.id, recipe, 91, 'minigame');
    expect(third.justMastered).toBe(true);
    expect(recipeMasteryCount(gCraft, gCraft.player.id, recipe.id)).toBe(SIGNATURE_MASTERY_TARGET);
    expect(resolveAutoCookScore(gCraft, gCraft.player.id, recipe)).toBeGreaterThan(unmasteredAuto);
  });

  it('rewards mindful hands-on dishwashing with 5m speed, cortisol relief, and Sparkling Kitchen +10% next meal bonus', () => {
    const g = createGame();
    g.emit('kitchen.dishes', { place: g.player.homeId!, set: 2 });
    const startV = vitalsOf(g, g.player.id);
    g.emit('vitals.update', {
      who: g.player.id,
      vitals: { ...startV, hormones: { ...startV.hormones, cortisol: 60 } },
    });

    const res = washKitchenDishes(g, g.player.id, g.player.homeId!, { scrubbed: true });
    expect(res.ok).toBe(true);
    expect(res.minutes).toBe(5);
    expect(vitalsOf(g, g.player.id).hormones.cortisol).toBeLessThan(60);
    expect(g.hasCondition(g.player.id, 'sparkling-kitchen')).toBe(true);

    // Cooking consumes Sparkling Kitchen and adds +10 quality score
    const recipe = recipesOf(g).find((r) => r.id === 'recipe.honey-oats')!;
    for (const [id, qty] of Object.entries(recipe.ingredients)) g.give(g.player.id, id, qty);
    const out = executeCookRecipe(g, g.player.id, recipe, 80, 'minigame');
    expect(out.score).toBe(90);
    expect(g.hasCondition(g.player.id, 'sparkling-kitchen')).toBe(false);
  });

  it('rewards Clean Form guided workout sets with +30% XP, lower energy drain, and Flow State', () => {
    const gQuick = createGame();
    const gForm = createGame();

    startGuidedSession(gQuick, gQuick.player.id, {
      title: 'Push-Ups',
      steps: [{ exerciseId: 'ex.pushups', sets: 1, reps: 12, restSec: 30 }],
    });
    startGuidedSession(gForm, gForm.player.id, {
      title: 'Push-Ups',
      steps: [{ exerciseId: 'ex.pushups', sets: 1, reps: 12, restSec: 30 }],
    });

    const eQuick0 = gQuick.stat(gQuick.player.id, 'need.energy');
    const fQuick0 = gQuick.stat(gQuick.player.id, 'skill.fitness');
    completeGuidedSet(gQuick, gQuick.player.id);
    const quickDrain = eQuick0 - gQuick.stat(gQuick.player.id, 'need.energy');
    const quickFit = gQuick.stat(gQuick.player.id, 'skill.fitness') - fQuick0;

    const eForm0 = gForm.stat(gForm.player.id, 'need.energy');
    const fForm0 = gForm.stat(gForm.player.id, 'skill.fitness');
    const rForm = completeGuidedSet(gForm, gForm.player.id, { formQuality: 94 });
    const formDrain = eForm0 - gForm.stat(gForm.player.id, 'need.energy');
    const formFit = gForm.stat(gForm.player.id, 'skill.fitness') - fForm0;

    expect(rForm.ok).toBe(true);
    expect(rForm.cleanForm).toBe(true);
    expect(formFit).toBeGreaterThan(quickFit);
    expect(formDrain).toBeLessThan(quickDrain);
    expect(gForm.hasCondition(gForm.player.id, 'flow-state')).toBe(true);
  });

  it('does not flag Day-1 starter pockets as heavy', () => {
    const g = createGame();
    const carry = carrySummary(g, g.player.id);
    expect(carry.loadLevel).not.toBe('heavy');
    expect(carry.loadLevel).not.toBe('overloaded');
  });
});
