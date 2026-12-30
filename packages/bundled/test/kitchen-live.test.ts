import { describe, expect, it } from 'vitest';
import { ADULT_AGE, Game, loadMods, type SaveFile } from '@lifesim/engine';
import {
  buildImprovisedRecipe,
  BUNDLED_MODS,
  cancelKitchenLive,
  DEFAULT_MODS,
  dirtyDishesAt,
  eatPlatedMeal,
  ECONOMY_REALISM_OPTION,
  fridgeShelvesOf,
  KITCHEN_LIVE_FLAG,
  kitchenEraLabelsOf,
  kitchenLiveOf,
  LIVE_INTERACTIONS_FLAG,
  modsForSetting,
  npcCookKitchenStep,
  openFridgeLive,
  plateKitchenMeal,
  selectKitchenRecipeGuide,
  settingScenarios,
  startKitchenPrep,
  startKitchenStove,
  stepKitchenPrep,
  stepKitchenStove,
  toggleFridgePick,
} from '../src/index';

function bootSetting(settingId: string, seed = 42) {
  const mods = modsForSetting(BUNDLED_MODS, settingId, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const sc = settingScenarios(content, settingId)[0]!;
  const game = Game.create(content, sc.id, {
    seed,
    player: { name: 'Wren', pronouns: 'she', age: ADULT_AGE },
  });
  return { content, game };
}

describe('Hero live Kitchen & Food loop', () => {
  it('adapts kitchen station labels across modern, medieval, primitive, and sci-fi packs', () => {
    const city = bootSetting('city').game;
    const alder = bootSetting('aldermere').game;
    const stone = bootSetting('stone-hearth').game;
    const far = bootSetting('farlight').game;

    expect(kitchenEraLabelsOf(city.world).coldStorage).toBe('Fridge & Pantry');
    expect(kitchenEraLabelsOf(alder.world).coldStorage).toBe('Larder & Root Bin');
    expect(kitchenEraLabelsOf(stone.world).stove).toBe('Hearth & Cauldron');
    expect(kitchenEraLabelsOf(far.world).coldStorage).toBe('Cold-Locker & Ration Bay');
  });

  it('lists Day-1 groceries on shelves and runs guided + improvised full cooking loop', () => {
    const { content, game } = bootSetting('city');
    const actor = game.player.id;
    const startFood = game.stat(actor, 'need.food');
    const startSkill = game.stat(actor, 'skill.cooking');
    const dishesBefore = dirtyDishesAt(game, game.player.location);

    // Day-1 save carries generic groceries — shelves must expose it right away
    const shelves = fridgeShelvesOf(game, actor);
    expect(shelves.some((s) => s.itemId === 'groceries')).toBe(true);

    // Improvised recipe handles groceries cleanly
    const imp = buildImprovisedRecipe(game, ['groceries'], ['salt']);
    expect(imp?.label).toBeTruthy();

    // Open fridge -> pick groceries -> prep (chop + season) -> stove (heat + stir + flip) -> plate -> eat
    openFridgeLive(game, actor);
    expect(kitchenLiveOf(game.world, actor)?.stage).toBe('fridge');

    selectKitchenRecipeGuide(game, actor, 'recipe.pasta-marinara');
    toggleFridgePick(game, actor, 'groceries');
    expect(kitchenLiveOf(game.world, actor)?.pickedItems).toContain('groceries');

    startKitchenPrep(game, actor);
    stepKitchenPrep(game, actor, 'chop');
    stepKitchenPrep(game, actor, 'season', 'salt');
    expect(kitchenLiveOf(game.world, actor)?.chopsDone).toBe(1);

    startKitchenStove(game, actor);
    stepKitchenStove(game, actor, 'heat');
    stepKitchenStove(game, actor, 'stir');
    stepKitchenStove(game, actor, 'flip');
    expect(kitchenLiveOf(game.world, actor)?.donenessPct).toBeGreaterThanOrEqual(50);

    // Replay & compaction parity mid-loop
    expect(Game.replay(content, game.log).world.flags[KITCHEN_LIVE_FLAG]).toEqual(game.world.flags[KITCHEN_LIVE_FLAG]);
    game.compact({ keepMinutes: 0, minFold: 1 });
    expect(kitchenLiveOf(Game.load(content, game.save()).game.world, actor)?.stage).toBe('stove');

    const plated = plateKitchenMeal(game, actor);
    expect(plated.ok).toBe(true);
    expect(game.stat(actor, 'need.food')).toBeGreaterThan(startFood);
    expect(game.stat(actor, 'skill.cooking')).toBeGreaterThan(startSkill);
    expect(dirtyDishesAt(game, game.player.location)).toBeGreaterThan(dishesBefore);

    eatPlatedMeal(game, actor);
    expect(game.world.flags[KITCHEN_LIVE_FLAG]).toBeUndefined();
    expect(game.world.flags[LIVE_INTERACTIONS_FLAG]).toBeUndefined();
  });

  it('applies Cozy vs Living heat forgiveness on the stove', () => {
    const { game } = bootSetting('city');
    const actor = game.player.id;

    game.setOption(ECONOMY_REALISM_OPTION, 'cozy');
    openFridgeLive(game, actor);
    startKitchenStove(game, actor);
    stepKitchenStove(game, actor, 'heat');
    stepKitchenStove(game, actor, 'heat');
    stepKitchenStove(game, actor, 'heat');
    const cozyHeat = kitchenLiveOf(game.world, actor)!.heatPct;
    expect(cozyHeat).toBeLessThanOrEqual(95);
    cancelKitchenLive(game, actor);

    game.setOption(ECONOMY_REALISM_OPTION, 'living');
    openFridgeLive(game, actor);
    startKitchenStove(game, actor);
    stepKitchenStove(game, actor, 'heat');
    stepKitchenStove(game, actor, 'heat');
    stepKitchenStove(game, actor, 'heat');
    expect(kitchenLiveOf(game.world, actor)!.heatPct).toBeGreaterThan(95);
  });

  it('runs deterministic NPC kitchen loop with zero rng drift and keeps legacy saves compatible', () => {
    const { content, game } = bootSetting('city');
    const npc = Object.values(game.world.characters).find((c) => !c.isPlayer && (c.age ?? ADULT_AGE) >= ADULT_AGE)!;
    expect(npc).toBeTruthy();
    game.give(npc.id, 'groceries', 1);
    const rngBefore = JSON.stringify(game.rng);

    expect(npcCookKitchenStep(game, npc.id)).toBe('fridge');
    expect(npcCookKitchenStep(game, npc.id)).toBe('prep');
    expect(npcCookKitchenStep(game, npc.id)).toBe('stove');
    expect(npcCookKitchenStep(game, npc.id)).toBe('plate');
    expect(npcCookKitchenStep(game, npc.id)).toBeNull();
    expect(JSON.stringify(game.rng)).toBe(rngBefore);
    expect(game.world.flags[KITCHEN_LIVE_FLAG]).toBeUndefined();

    const save: SaveFile = game.save();
    const loaded = Game.load(content, save).game;
    expect(kitchenLiveOf(loaded.world, loaded.player.id)).toBeNull();
  });
});
