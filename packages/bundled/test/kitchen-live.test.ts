import { describe, expect, it } from 'vitest';
import { ADULT_AGE, Game, loadMods, type SaveFile } from '@lifesim/engine';
import {
  activeCookSlotsAt,
  advanceKitchenGatherStep,
  availableCookMethodsForWorld,
  buildImprovisedRecipe,
  BUNDLED_MODS,
  cancelKitchenLive,
  carriedPlateOf,
  carryPlateToTable,
  carryWalkedPlateToTable,
  closeAjarFridge,
  cookMethodsForWorld,
  cookSensoryStageOf,
  DEFAULT_MODS,
  dirtyDishesAt,
  dishwareStateOf,
  eatPlatedMeal,
  ECONOMY_REALISM_OPTION,
  finishCarriedPlate,
  focusFoodStorageLive,
  foodSourcesGroupedOf,
  foodStorageUnitsOf,
  fridgeShelvesOf,
  grabCleanPlate,
  hasDishwasherInEra,
  isRawIllnessRiskItem,
  isSparklingKitchen,
  KITCHEN_LIVE_FLAG,
  kitchenEraLabelsOf,
  kitchenLiveOf,
  LIVE_INTERACTIONS_FLAG,
  modsForSetting,
  npcCookKitchenStep,
  openFridgeLive,
  openKitchenPickerLive,
  pickUpPlatedMealToWalk,
  plateKitchenMeal,
  prepMethodsForWorld,
  quickFinishKitchenCook,
  recommendedPrepMethodsFor,
  registerFoodStorageUnit,
  resolveMidCookDash,
  resumeKitchenCookSlot,
  selectKitchenRecipeGuide,
  setAutoGrabPlate,
  setDownCarriedPlate,
  setKitchenBurnerLevel,
  setKitchenCookingStyle,
  setKitchenCookMethod,
  setKitchenPortions,
  setKitchenPrepMethod,
  settingScenarios,
  sharePlatedMeal,
  startKitchenGatherAndCook,
  startKitchenPrep,
  startKitchenStove,
  startSinkDishwashLive,
  stepKitchenPrep,
  stepKitchenStove,
  stepSinkDishwashLive,
  suggestCookingStyleFor,
  suggestKitchenActionsFor,
  takeCarriedPlateBite,
  takePlatedBite,
  tickAllKitchenCookSlots,
  tickDishwareDrying,
  tickKitchenLiveHeat,
  toggleFridgePick,
  walkAwayFromKitchen,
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
    expect(kitchenEraLabelsOf(city.world).table).toBe('Dining Table');
    expect(kitchenEraLabelsOf(alder.world).coldStorage).toBe('Larder & Root Bin');
    expect(kitchenEraLabelsOf(stone.world).stove).toBe('Hearth & Cauldron');
    expect(kitchenEraLabelsOf(far.world).coldStorage).toBe('Cold-Locker & Ration Bay');
  });

  it('lists Day-1 groceries on shelves and runs guided + improvised full loop with table eating', () => {
    const { content, game } = bootSetting('city');
    const actor = game.player.id;
    const startFood = game.stat(actor, 'need.food');
    const startFun = game.stat(actor, 'need.fun');
    const startSkill = game.stat(actor, 'skill.cooking');
    const dishesBefore = dirtyDishesAt(game, game.player.location);

    const shelves = fridgeShelvesOf(game, actor);
    expect(shelves.some((s) => s.itemId === 'groceries')).toBe(true);
    expect(buildImprovisedRecipe(game, ['groceries'], ['salt'])?.label).toBeTruthy();

    openFridgeLive(game, actor);
    selectKitchenRecipeGuide(game, actor, 'recipe.pasta-marinara');
    toggleFridgePick(game, actor, 'groceries');
    startKitchenPrep(game, actor);
    stepKitchenPrep(game, actor, 'chop');
    stepKitchenPrep(game, actor, 'season', 'salt');
    stepKitchenPrep(game, actor, 'season', 'garlic');
    startKitchenStove(game, actor);
    stepKitchenStove(game, actor, 'heat');
    stepKitchenStove(game, actor, 'stir');
    stepKitchenStove(game, actor, 'flip');

    expect(Game.replay(content, game.log).world.flags[KITCHEN_LIVE_FLAG]).toEqual(game.world.flags[KITCHEN_LIVE_FLAG]);
    game.compact({ keepMinutes: 0, minFold: 1 });
    expect(kitchenLiveOf(Game.load(content, game.save()).game.world, actor)?.stage).toBe('stove');

    const plated = plateKitchenMeal(game, actor);
    expect(plated.ok).toBe(true);
    expect(plated.summary?.qualityKind).toBe('spiced-feast');
    expect(game.stat(actor, 'skill.cooking')).toBeGreaterThan(startSkill);
    expect(dirtyDishesAt(game, game.player.location)).toBeGreaterThan(dishesBefore);

    // Carry plate to table & take 3 animated bites
    carryPlateToTable(game, actor);
    expect(kitchenLiveOf(game.world, actor)?.stage).toBe('eat');
    expect(takePlatedBite(game, actor).bitesLeft).toBe(2);
    expect(takePlatedBite(game, actor).bitesLeft).toBe(1);
    expect(takePlatedBite(game, actor).done).toBe(true);

    expect(game.stat(actor, 'need.food')).toBeGreaterThan(startFood);
    expect(game.stat(actor, 'need.fun')).toBeGreaterThan(startFun);
    expect(game.world.flags[KITCHEN_LIVE_FLAG]).toBeUndefined();
    expect(game.world.flags[LIVE_INTERACTIONS_FLAG]).toBeUndefined();
  });

  it('gives spiced well-cooked meals far more joy than unseasoned, burnt, or raw meals, and flags raw illness risk', () => {
    const cook = (mode: 'spiced' | 'bland' | 'raw' | 'burnt') => {
      const { game } = bootSetting('city', 7);
      const a = game.player.id;
      openFridgeLive(game, a);
      toggleFridgePick(game, a, 'groceries');
      if (mode === 'spiced') {
        startKitchenPrep(game, a);
        stepKitchenPrep(game, a, 'chop');
        stepKitchenPrep(game, a, 'season', 'salt');
        stepKitchenPrep(game, a, 'season', 'herbs');
        startKitchenStove(game, a);
        stepKitchenStove(game, a, 'heat');
        stepKitchenStove(game, a, 'stir');
        stepKitchenStove(game, a, 'flip');
      } else if (mode === 'bland') {
        startKitchenStove(game, a);
        stepKitchenStove(game, a, 'stir');
        stepKitchenStove(game, a, 'flip');
      } else if (mode === 'raw') {
        startKitchenStove(game, a);
      } else {
        startKitchenStove(game, a);
        stepKitchenStove(game, a, 'heat');
        stepKitchenStove(game, a, 'heat');
        stepKitchenStove(game, a, 'heat');
      }
      const p = plateKitchenMeal(game, a);
      return { game, summary: p.summary! };
    };

    const spiced = cook('spiced').summary;
    const bland = cook('bland').summary;
    const raw = cook('raw');
    const burnt = cook('burnt').summary;

    expect(spiced.funGain).toBeGreaterThan(bland.funGain);
    expect(bland.funGain).toBeGreaterThan(raw.summary.funGain);
    expect(raw.summary.rawRisk).toBe(true);
    expect(burnt.qualityKind).toBe('burnt');
    expect(burnt.funGain).toBeLessThan(0);

    // Eating raw meal checks deterministic illness risk with zero RNG mutation
    const rngBefore = JSON.stringify(raw.game.rng);
    eatPlatedMeal(raw.game, raw.game.player.id);
    expect(JSON.stringify(raw.game.rng)).toBe(rngBefore);
  });

  it('supports bigger shareable meals (x2/x4) feeding nearby NPCs or storing leftovers', () => {
    const { game } = bootSetting('city');
    const actor = game.player.id;
    const guest = Object.values(game.world.characters).find((c) => !c.isPlayer && (c.age ?? ADULT_AGE) >= ADULT_AGE)!;
    game.emit('move', { who: guest.id, to: game.player.location });
    const affBefore = game.rel(actor, guest.id).axes.affection ?? 0;
    const socialBefore = game.stat(actor, 'need.social');

    game.give(actor, 'groceries', 3);
    openFridgeLive(game, actor);
    setKitchenPortions(game, actor, 4);
    toggleFridgePick(game, actor, 'groceries');
    startKitchenPrep(game, actor);
    stepKitchenPrep(game, actor, 'season', 'salt');
    stepKitchenPrep(game, actor, 'season', 'garlic');
    startKitchenStove(game, actor);
    stepKitchenStove(game, actor, 'heat');
    stepKitchenStove(game, actor, 'stir');
    stepKitchenStove(game, actor, 'flip');
    const plated = plateKitchenMeal(game, actor);
    expect(plated.summary?.portions).toBe(4);
    expect(plated.summary?.servingsLeft).toBe(4);

    const shared = sharePlatedMeal(game, actor);
    expect(shared.ok).toBe(true);
    expect(shared.sharedWith).toContain(guest.name);
    expect(shared.leftoversStored).toBeGreaterThanOrEqual(2);
    expect(game.rel(actor, guest.id).axes.affection ?? 0).toBeGreaterThan(affBefore);
    expect(game.stat(actor, 'need.social')).toBeGreaterThan(socialBefore);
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
    expect(kitchenLiveOf(game.world, actor)!.heatPct).toBeLessThanOrEqual(95);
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
    expect(npcCookKitchenStep(game, npc.id)).toBe('eat');
    expect(npcCookKitchenStep(game, npc.id)).toBeNull();
    expect(JSON.stringify(game.rng)).toBe(rngBefore);
    expect(game.world.flags[KITCHEN_LIVE_FLAG]).toBeUndefined();

    const save: SaveFile = game.save();
    const loaded = Game.load(content, save).game;
    expect(kitchenLiveOf(loaded.world, loaded.player.id)).toBeNull();
  });

  it('Slice 12c: gates 7 cooking methods by era, supports optional prep & cold-plate safety, and applies Cozy/Living/Hardcore real-time heat', () => {
    const city = bootSetting('city');
    const alder = bootSetting('aldermere');
    const stone = bootSetting('stone-hearth');
    const far = bootSetting('farlight');

    expect(cookMethodsForWorld(city.game.world)).toHaveLength(7);
    expect(availableCookMethodsForWorld(city.game.world).some((m) => m.id === 'microwave')).toBe(true);
    expect(availableCookMethodsForWorld(far.game.world).some((m) => m.id === 'microwave')).toBe(true);
    expect(availableCookMethodsForWorld(alder.game.world).some((m) => m.id === 'microwave')).toBe(false);
    expect(availableCookMethodsForWorld(stone.game.world).some((m) => m.id === 'microwave')).toBe(false);
    expect(prepMethodsForWorld(city.game.world)).toHaveLength(4);

    // Falling back gracefully when requesting an era-unavailable method
    const aPid = alder.game.player.id;
    openFridgeLive(alder.game, aPid);
    expect(setKitchenCookMethod(alder.game, aPid, 'microwave')?.cookMethod).toBe('skillet');
    cancelKitchenLive(alder.game, aPid);

    // Strict raw-illness check: produce/cheese/bread are SAFE cold; raw chicken/eggs/groceries carry risk
    const g = city.game;
    const pid = g.player.id;
    const rngBefore = JSON.stringify(g.rng);
    expect(isRawIllnessRiskItem(g, 'ing.tomatoes')).toBe(false);
    expect(isRawIllnessRiskItem(g, 'ing.cheddar')).toBe(false);
    expect(isRawIllnessRiskItem(g, 'ing.sourdough')).toBe(false);
    expect(isRawIllnessRiskItem(g, 'ing.chicken')).toBe(true);
    expect(isRawIllnessRiskItem(g, 'ing.eggs')).toBe(true);
    expect(isRawIllnessRiskItem(g, 'groceries')).toBe(true);

    // Cold Plate with rinsed + seasoned produce is safe, zero rawRisk, tasty/spiced!
    g.give(pid, 'ing.tomatoes', 1);
    g.give(pid, 'ing.cheddar', 1);
    openFridgeLive(g, pid);
    toggleFridgePick(g, pid, 'ing.tomatoes');
    toggleFridgePick(g, pid, 'ing.cheddar');
    setKitchenPrepMethod(g, pid, 'sink-rinse');
    setKitchenCookMethod(g, pid, 'cold-plate');
    startKitchenPrep(g, pid);
    stepKitchenPrep(g, pid, 'rinse');
    stepKitchenPrep(g, pid, 'season', 'salt');
    stepKitchenPrep(g, pid, 'season', 'herbs');
    const coldPlated = plateKitchenMeal(g, pid);
    expect(coldPlated.ok).toBe(true);
    expect(coldPlated.summary?.rawRisk).toBe(false);
    expect(coldPlated.summary?.qualityKind).toBe('spiced-feast');
    expect(coldPlated.summary?.funGain).toBeGreaterThanOrEqual(15);
    cancelKitchenLive(g, pid);

    // Mixing bowl + raw chicken served cold MUST flag rawRisk
    g.give(pid, 'ing.chicken', 1);
    openFridgeLive(g, pid);
    toggleFridgePick(g, pid, 'ing.chicken');
    startKitchenPrep(g, pid, 'mixing-bowl');
    stepKitchenPrep(g, pid, 'mix');
    expect(kitchenLiveOf(g.world, pid)?.mixed).toBe(true);
    startKitchenStove(g, pid, 'cold-plate');
    // Force undercooked check on raw meat
    const rawState = { ...kitchenLiveOf(g.world, pid)!, donenessPct: 0 };
    g.emit('world.kitchen.state', { state: rawState });
    expect(plateKitchenMeal(g, pid).summary?.rawRisk).toBe(true);
    cancelKitchenLive(g, pid);

    // Real-time gentle heat tick: Cozy caps <= 92 and never scorches; Living & Hardcore scorch unattended
    g.setOption(ECONOMY_REALISM_OPTION, 'cozy');
    openFridgeLive(g, pid);
    startKitchenStove(g, pid, 'skillet');
    for (let i = 0; i < 12; i++) tickKitchenLiveHeat(g, pid, 2.0);
    const cozyEnd = kitchenLiveOf(g.world, pid)!;
    expect(cozyEnd.heatPct).toBeLessThanOrEqual(92);
    expect(cozyEnd.panScorched).toBeFalsy();
    cancelKitchenLive(g, pid);

    g.setOption(ECONOMY_REALISM_OPTION, 'hardcore');
    openFridgeLive(g, pid);
    startKitchenStove(g, pid, 'oven');
    expect(kitchenLiveOf(g.world, pid)?.ovenDoorOpen).toBe(true);
    stepKitchenStove(g, pid, 'toggle-oven-door');
    expect(kitchenLiveOf(g.world, pid)?.ovenDoorOpen).toBe(false);
    for (let i = 0; i < 10; i++) tickKitchenLiveHeat(g, pid, 2.0);
    const hcEnd = kitchenLiveOf(g.world, pid)!;
    expect(hcEnd.panScorched).toBe(true);
    expect(JSON.stringify(g.rng)).toBe(rngBefore);

    const replayed = Game.replay(city.content, g.log);
    expect(kitchenLiveOf(replayed.world, pid)?.panScorched).toBe(true);
    expect(kitchenLiveOf(replayed.world, pid)?.cookMethod).toBe('oven');
  });

  it('Slice 12c-polish: suggests smart ingredient-aware stations, caps finite prep at 100%, and obeys burner dial', () => {
    const city = bootSetting('city');
    const g = city.game;
    const pid = g.player.id;
    const rngBefore = JSON.stringify(g.rng);

    // Eggs alone -> NEVER suggests Cutting Board!
    const eggSuggestions = suggestKitchenActionsFor(g, ['ing.eggs']);
    expect(eggSuggestions.some((s) => s.prepMethod === 'mixing-bowl')).toBe(true);
    expect(eggSuggestions.some((s) => s.cookMethod === 'skillet')).toBe(true);
    expect(eggSuggestions.some((s) => s.prepMethod === 'cutting-board')).toBe(false);
    expect(recommendedPrepMethodsFor(g, ['ing.eggs'])).not.toContain('cutting-board');

    // Eggs + Tomatoes -> offers Chop Tomatoes on Board + Whisk in Bowl
    const eggTom = suggestKitchenActionsFor(g, ['ing.eggs', 'ing.tomatoes']);
    expect(eggTom.some((s) => s.prepMethod === 'cutting-board')).toBe(true);
    expect(eggTom.some((s) => s.prepMethod === 'mixing-bowl')).toBe(true);

    // Bread + Cheddar -> cold sandwich & grill
    const breadCheese = suggestKitchenActionsFor(g, ['ing.sourdough', 'ing.cheddar']);
    expect(breadCheese.some((s) => s.kind === 'plate-cold')).toBe(true);
    expect(breadCheese.some((s) => s.cookMethod === 'skillet')).toBe(true);

    // Finite prep caps cleanly at 100% / prepDone (no '20 prep' spam!)
    openFridgeLive(g, pid);
    startKitchenPrep(g, pid, 'mixing-bowl');
    stepKitchenPrep(g, pid, 'mix');
    expect(kitchenLiveOf(g.world, pid)?.prepProgressPct).toBe(50);
    expect(kitchenLiveOf(g.world, pid)?.prepDone).toBe(false);
    for (let i = 0; i < 10; i++) stepKitchenPrep(g, pid, 'mix');
    expect(kitchenLiveOf(g.world, pid)?.prepProgressPct).toBe(100);
    expect(kitchenLiveOf(g.world, pid)?.prepDone).toBe(true);
    expect(kitchenLiveOf(g.world, pid)?.chopsDone).toBe(2);

    // Switching to Oven updates LiveInteraction label cleanly
    startKitchenStove(g, pid, 'skillet');
    setKitchenCookMethod(g, pid, 'oven');
    expect(kitchenLiveOf(g.world, pid)?.cookMethod).toBe('oven');

    // Burner Dial: Off cools & never burns; Low simmers safely; Quick Finish completes cleanly
    g.setOption(ECONOMY_REALISM_OPTION, 'living');
    setKitchenBurnerLevel(g, pid, 'off');
    for (let i = 0; i < 5; i++) tickKitchenLiveHeat(g, pid, 2.0);
    expect(kitchenLiveOf(g.world, pid)!.heatPct).toBeLessThanOrEqual(40);
    expect(kitchenLiveOf(g.world, pid)!.panScorched).toBeFalsy();
    expect(cookSensoryStageOf(kitchenLiveOf(g.world, pid)!).stage).toBe('cold');

    setKitchenBurnerLevel(g, pid, 'low');
    for (let i = 0; i < 12; i++) tickKitchenLiveHeat(g, pid, 2.0);
    expect(kitchenLiveOf(g.world, pid)!.panScorched).toBeFalsy();
    expect(kitchenLiveOf(g.world, pid)!.donenessPct).toBeGreaterThanOrEqual(82);
    expect(cookSensoryStageOf(kitchenLiveOf(g.world, pid)!).stage).toBe('ready');

    // Quick Finish brings dish cleanly to Golden & Ready and switches dial off
    startKitchenStove(g, pid, 'skillet');
    const qf = quickFinishKitchenCook(g, pid)!;
    expect(qf.donenessPct).toBe(92);
    expect(qf.burnerLevel).toBe('off');
    expect(qf.panScorched).toBe(false);
    expect(JSON.stringify(g.rng)).toBe(rngBefore);
    cancelKitchenLive(g, pid);
  });

  it('Slice 12d-1: modular storage units, picker without fridge walk, persistent multi-slot walk-away cooking & carried plates', () => {
    const city = bootSetting('city');
    const g = city.game;
    const pid = g.player.id;
    const loc = g.player.location;
    const rngBefore = JSON.stringify(g.rng);

    // Universal modular storage: Pockets + Fridge + Pantry + Freezer + custom extra unit
    const baseUnits = foodStorageUnitsOf(g, pid, loc);
    expect(baseUnits.some((u) => u.kind === 'pockets')).toBe(true);
    expect(baseUnits.some((u) => u.kind === 'fridge')).toBe(true);
    expect(baseUnits.some((u) => u.kind === 'pantry')).toBe(true);
    registerFoodStorageUnit(g, {
      id: 'extra:basement-freezer',
      placeId: loc,
      kind: 'freezer',
      label: 'Basement Freezer',
      containerId: 'custom:basement-freezer',
      isCold: true,
    });
    expect(foodSourcesGroupedOf(g, pid, loc).some((grp) => grp.unit.id === 'extra:basement-freezer')).toBe(true);

    // Picker opens WITHOUT forcing fridge walk; focusing pantry stays in picker; focusing fridge enters fridge
    expect(openKitchenPickerLive(g, pid, loc).stage).toBe('picker');
    const pantryUnit = baseUnits.find((u) => u.kind === 'pantry')!;
    expect(focusFoodStorageLive(g, pid, pantryUnit.id)?.stage).toBe('picker');
    const fridgeUnit = baseUnits.find((u) => u.kind === 'fridge')!;
    expect(focusFoodStorageLive(g, pid, fridgeUnit.id)?.stage).toBe('fridge');

    // Persistent multi-slot walk-away cooking: park skillet AND oven simultaneously
    g.give(pid, 'groceries', 3);
    toggleFridgePick(g, pid, 'groceries');
    startKitchenStove(g, pid, 'skillet');
    expect(walkAwayFromKitchen(g, pid).parked).toBe(true);
    expect(kitchenLiveOf(g.world, pid)).toBeNull();

    openKitchenPickerLive(g, pid, loc);
    toggleFridgePick(g, pid, 'groceries');
    startKitchenStove(g, pid, 'oven');
    expect(walkAwayFromKitchen(g, pid).parked).toBe(true);

    expect(activeCookSlotsAt(g.world, loc)).toHaveLength(2);
    g.setOption(ECONOMY_REALISM_OPTION, 'cozy');
    for (let i = 0; i < 8; i++) tickAllKitchenCookSlots(g, loc, 2.0);
    const saved = g.save();
    const loaded = Game.load(city.content, saved).game;
    expect(activeCookSlotsAt(loaded.world, loc)).toHaveLength(2);
    expect(activeCookSlotsAt(loaded.world, loc).every((s) => !s.panScorched)).toBe(true);

    // Resume oven slot & test clean plate supply + manual grab toggle + eatFromPan fallback
    expect(resumeKitchenCookSlot(g, pid, loc, 'oven')?.cookMethod).toBe('oven');
    expect(dishwareStateOf(g.world, loc).cleanPlates).toBe(6);
    setAutoGrabPlate(g, loc, false);
    expect(plateKitchenMeal(g, pid).needsPlate).toBe(true);
    expect(grabCleanPlate(g, pid, loc).ok).toBe(true);
    expect(dishwareStateOf(g.world, loc).cleanPlates).toBe(5);
    expect(plateKitchenMeal(g, pid).ok).toBe(true);

    // Pick up plate & walk freely carrying physical plate; finishing adds dirty dish
    const carried = pickUpPlatedMealToWalk(g, pid);
    expect(carried).not.toBeNull();
    expect(kitchenLiveOf(g.world, pid)).toBeNull();
    expect(carriedPlateOf(g.world, pid)?.meal.bitesLeft).toBe(3);
    expect(setDownCarriedPlate(g, pid, 'Dining Table')?.setDownAt?.surfaceLabel).toBe('Dining Table');
    expect(setDownCarriedPlate(g, pid)?.setDownAt).toBeUndefined();
    const dirtyBefore = dishwareStateOf(g.world, loc).dirtyPlates;
    expect(takeCarriedPlateBite(g, pid).done).toBe(false);
    expect(takeCarriedPlateBite(g, pid).done).toBe(false);
    expect(takeCarriedPlateBite(g, pid).done).toBe(true);
    expect(carriedPlateOf(g.world, pid)).toBeNull();
    expect(dishwareStateOf(g.world, loc).dirtyPlates).toBe(dirtyBefore + 1);

    // Zero RNG drift & exact replay parity
    expect(JSON.stringify(g.rng)).toBe(rngBefore);
    const replayed = Game.replay(city.content, g.log);
    expect(dishwareStateOf(replayed.world, loc).dirtyPlates).toBe(dirtyBefore + 1);
    expect(activeCookSlotsAt(replayed.world, loc)).toHaveLength(1);
    void finishCarriedPlate;
  });

  it('Slice 12d-1b: menu-first roleplay styles (Mise en Place gather vs Sloppy dashes/mess/extra dishes), zero RNG drift & carry-to-table', () => {
    const city = bootSetting('city', 412);
    const g = city.game;
    const pid = g.player.id;
    const loc = g.player.location;
    g.give(pid, 'groceries', 2);
    const rngBefore = JSON.stringify(g.rng);

    // 1. Style suggestion + override on picker (no fridge walk)
    const picker = openKitchenPickerLive(g, pid, loc);
    expect(picker.stage).toBe('picker');
    const sug = suggestCookingStyleFor(g, pid);
    expect(['mise-en-place', 'everyday', 'sloppy']).toContain(sug.style);
    expect(setKitchenCookingStyle(g, pid, 'mise-en-place')?.cookingStyle).toBe('mise-en-place');

    // 2. Mise en Place gather -> skip -> bonus ready state
    const afterGather = startKitchenGatherAndCook(g, pid, { skipGather: true, cookMethod: 'skillet' });
    expect(afterGather).not.toBeNull();
    expect(kitchenLiveOf(g.world, pid)?.miseEnPlaceReady).toBe(true);
    cancelKitchenLive(g, pid);

    // 3. Sloppy & Unfocused -> skips tidy prep, triggers mid-cook dashes, fridgeLeftAjar, mess & extra dirty dishes
    openKitchenPickerLive(g, pid, loc);
    setKitchenCookingStyle(g, pid, 'sloppy');
    const sloppyStart = startKitchenGatherAndCook(g, pid, { cookMethod: 'skillet' });
    expect(sloppyStart?.stage).toBe('stove');
    expect(sloppyStart?.counterMessLevel).toBeGreaterThanOrEqual(1);
    expect(sloppyStart?.extraDirtyDishes).toBeGreaterThanOrEqual(1);

    // Advance heat until first mid-cook dash fires (~25% doneness)
    let dashed = false;
    for (let i = 0; i < 6; i++) {
      const st = tickKitchenLiveHeat(g, pid, 2.0);
      if (st?.midCookDash?.active) {
        dashed = true;
        break;
      }
    }
    expect(dashed).toBe(true);
    expect(kitchenLiveOf(g.world, pid)?.fridgeLeftAjar).toBe(true);
    expect(resolveMidCookDash(g, pid)?.midCookDash?.active).toBe(false);
    expect(closeAjarFridge(g, pid)?.fridgeLeftAjar).toBe(false);

    // Plate sloppy meal -> extra dirty dishes recorded; carry -> Sit at Table restores eat stage cleanly
    const dirtyBefore = dirtyDishesAt(g, loc);
    expect(plateKitchenMeal(g, pid).ok).toBe(true);
    expect(dirtyDishesAt(g, loc)).toBeGreaterThanOrEqual(dirtyBefore + 2);
    expect(pickUpPlatedMealToWalk(g, pid)).not.toBeNull();
    expect(carriedPlateOf(g.world, pid)).not.toBeNull();
    const seated = carryWalkedPlateToTable(g, pid);
    expect(seated?.stage).toBe('eat');
    expect(carriedPlateOf(g.world, pid)).toBeNull();

    // Zero RNG drift & exact replay parity
    expect(JSON.stringify(g.rng)).toBe(rngBefore);
    const replayed = Game.replay(city.content, g.log);
    expect(kitchenLiveOf(replayed.world, pid)?.stage).toBe('eat');
    expect(dirtyDishesAt(Game.load(city.content, g.save()).game, loc)).toBe(dirtyDishesAt(g, loc));
    void advanceKitchenGatherStep;
  });

  it('Slice 12d-2: multi-step dishwashing grime states, soak/scrub/rinse, drying rack, era dishwasher & sparkling bonus', () => {
    const city = bootSetting('city', 512);
    const g = city.game;
    const pid = g.player.id;
    const loc = g.player.location;
    expect(hasDishwasherInEra(g, pid, loc)).toBe(true);

    // Medieval era uses Washbasin & Bucket with no dishwasher
    const alder = bootSetting('aldermere', 513).game;
    expect(hasDishwasherInEra(alder, alder.player.id, alder.player.location)).toBe(false);

    // Scorched sloppy meal produces burnt/greasy dishes in dirtyQueue
    g.give(pid, 'groceries', 3);
    openKitchenPickerLive(g, pid, loc);
    setKitchenCookingStyle(g, pid, 'sloppy');
    startKitchenGatherAndCook(g, pid, { cookMethod: 'skillet' });
    g.setOption(ECONOMY_REALISM_OPTION, 'hardcore');
    for (let i = 0; i < 8; i++) tickKitchenLiveHeat(g, pid, 2.0);
    expect(plateKitchenMeal(g, pid).ok).toBe(true);
    const dwAfter = dishwareStateOf(g.world, loc);
    expect(dwAfter.dirtyQueue?.length ?? 0).toBeGreaterThanOrEqual(2);
    const hasBurntOrGreasy = dwAfter.dirtyQueue!.some((d) => d.grime === 'burnt' || d.grime === 'greasy');
    expect(hasBurntOrGreasy).toBe(true);

    // Walk through full multi-step sink wash cycle (zero game.rng drift)
    const rngBefore = JSON.stringify(g.rng);
    const sink = startSinkDishwashLive(g, pid, loc);
    expect(sink.stage).toBe('sink');
    expect(sink.sinkState?.step).toBe('stack');
    stepSinkDishwashLive(g, pid, 'stack');
    expect(kitchenLiveOf(g.world, pid)?.sinkState?.step).toBe('water-soap');
    stepSinkDishwashLive(g, pid, 'water-soap');
    if (kitchenLiveOf(g.world, pid)?.sinkState?.step === 'soak') {
      stepSinkDishwashLive(g, pid, 'soak');
    }
    // Scrub & rinse every dish onto the drying rack
    let guard = 0;
    while ((dishwareStateOf(g.world, loc).dirtyQueue?.length ?? 0) > 0 && guard < 20) {
      const s = kitchenLiveOf(g.world, pid)?.sinkState?.step;
      if (s === 'soak') stepSinkDishwashLive(g, pid, 'soak');
      else if (s === 'scrub') stepSinkDishwashLive(g, pid, 'scrub');
      else if (s === 'rinse') stepSinkDishwashLive(g, pid, 'rinse');
      else break;
      guard++;
    }
    expect(dishwareStateOf(g.world, loc).dirtyQueue?.length ?? 0).toBe(0);
    expect(dishwareStateOf(g.world, loc).dryingPlates).toBeGreaterThanOrEqual(2);
    expect(isSparklingKitchen(g.world, loc)).toBe(true);

    // Air-drying advances clean plates back into cupboard cleanly
    g.advance(20);
    const dried = tickDishwareDrying(g, loc);
    expect(dried.dryingPlates).toBe(0);
    expect(dried.cleanPlates).toBeGreaterThanOrEqual(6);

    // Zero RNG drift & exact replay parity
    expect(JSON.stringify(g.rng)).toBe(rngBefore);
    const replayed = Game.replay(city.content, g.log);
    expect(isSparklingKitchen(replayed.world, loc)).toBe(true);
    expect(dishwareStateOf(replayed.world, loc).cleanPlates).toBe(dried.cleanPlates);
  });
});
