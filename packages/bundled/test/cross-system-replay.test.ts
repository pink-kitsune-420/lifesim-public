import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, type Json } from '@lifesim/engine';
import { ledgerProblems } from '@lifesim/mod-core-life';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  SIGNATURE_MASTERY_TARGET,
  attendTrainingClass,
  brainstormFridgeIdeas,
  buyTrainingMembership,
  chronicHealthOf,
  completeGuidedSet,
  executeCookRecipe,
  exerciseSafetyNotices,
  expiringSoonItems,
  homeContainerId,
  takeHrtDose,
  modsForSetting,
  performGpBloodwork,
  performGpCheckup,
  placeFurnitureInRoom,
  recipeMasteryCount,
  recipesOf,
  runSparringSession,
  toggleChronicCondition,
  setCycleMode,
  setDiabetesMode,
  startGuidedSession,
  takeChronicDailyMed,
  trainDiscipline,
  trainingStateOf,
  unpackGroceriesBag,
  vitalsOf,
  washKitchenDishes,
} from '../src';

function createCity(seed = 21) {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  const g = Game.create(content, 'city.new-in-town', {
    seed,
    player: { name: 'Alex', pronouns: 'they', age: 24 },
  });
  return { content, g };
}

function createTown(seed = 22) {
  const content = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'town', DEFAULT_MODS)).content;
  const g = Game.create(content, 'town.cottage', {
    seed,
    player: { name: 'Alex', pronouns: 'they', age: 24 },
  });
  return { content, g };
}

describe('Milestone 1 & 2: cross-system parity, physiology, safety & replay integrity', () => {
  it('populates both City and Town Dojos with resident schedules and gives Harrow Bay furniture & gym parity', () => {
    const { g: city } = createCity();
    // Monday 10:00 -> Sam coaching and Daniel training at eastfield.dojo
    city.advance(hm(10) - (city.world.time % 1440));
    const atCityDojo = city.presentAt('eastfield.dojo', city.player.id);
    expect(atCityDojo.length).toBeGreaterThanOrEqual(2);

    const { g: town } = createTown();
    const stores = town.place('hightown.stores');
    expect(stores.tags).toContain('shop:furniture');
    const townDojo = town.place('harbour.dojo');
    expect(townDojo.tags).toContain('dojo');
    expect(townDojo.tags).toContain('gym');

    // Monday 11:30 -> Bryn at harbour.dojo
    const mod = town.world.time % 1440;
    const delta = hm(11, 30) - mod;
    if (delta > 0) town.advance(delta);
    const atTownDojo = town.presentAt('harbour.dojo', town.player.id);
    expect(atTownDojo.length).toBeGreaterThanOrEqual(1);
  });

  it('wires overnight Sleep with muscle soreness clearing, cortisol reset, melatonin boost, and insomnia disruption', () => {
    const { g } = createCity();
    const homeId = g.player.homeId!;
    g.emit('move', { who: g.player.id, to: homeId });
    g.emit('stats.set', { who: g.player.id, values: { 'need.energy': 25 } });
    g.addCondition(g.player.id, 'muscle-soreness', 12);
    const v0 = vitalsOf(g, g.player.id);
    g.emit('vitals.update', {
      who: g.player.id,
      vitals: { ...v0, hormones: { ...v0.hormones, cortisol: 68, melatonin: 72 } } as unknown as Json,
    });

    const sleepFull = g.options().find((o) => o.actionId === 'core-life.sleep' && o.variant === 'full')!;
    expect(sleepFull?.enabled).toBe(true);
    g.perform(sleepFull.key);

    expect(g.hasCondition(g.player.id, 'muscle-soreness')).toBe(false);
    expect(g.hasCondition(g.player.id, 'well-rested')).toBe(true);
    expect(vitalsOf(g, g.player.id).hormones.cortisol).toBeLessThan(50);

    // Insomnia flare disrupts sleep
    toggleChronicCondition(g, g.player.id, 'insomnia', true);
    const cmap = { ...chronicHealthOf(g, g.player.id) };
    cmap.insomnia = { ...cmap.insomnia!, flare: 70 };
    g.emit('chronic.update', { who: g.player.id, map: cmap as unknown as Json });
    g.removeCondition(g.player.id, 'well-rested');
    g.emit('stats.set', { who: g.player.id, values: { 'need.energy': 25 } });

    const sleepAgain = g.options().find((o) => o.actionId === 'core-life.sleep' && o.variant === 'full')!;
    g.perform(sleepAgain.key);
    expect(g.hasCondition(g.player.id, 'well-rested')).toBe(false);
  });

  it('unifies core-life.workout with Gym memberships (free for members) and discipline XP, and enables chronic-flare sick leave', () => {
    const { g } = createCity();
    g.emit('move', { who: g.player.id, to: 'northgate.gym' });
    // Ensure gym is open (10:00)
    g.advance(hm(10) - (g.world.time % 1440));
    buyTrainingMembership(g, g.player.id, 'gym');
    const moneyBefore = g.stat(g.player.id, 'money');
    const xpBefore = trainingStateOf(g, g.player.id).disciplines.strength?.xp ?? 0;

    const workoutOpt = g.options().find((o) => o.actionId === 'core-life.workout' && o.enabled)!;
    expect(workoutOpt).toBeDefined();
    g.perform(workoutOpt.key);

    // Member pays €0 and earns strength discipline XP
    expect(g.stat(g.player.id, 'money')).toBe(moneyBefore);
    expect(trainingStateOf(g, g.player.id).disciplines.strength?.xp ?? 0).toBeGreaterThan(xpBefore);

    // Chronic flare sick leave works even without flu/sprain
    g.setFlag(g.player.id, 'job', {
      id: 'city.barista',
      since: 0,
      performance: 60,
      missed: 0,
      owed: 0,
      done: [],
    });
    toggleChronicCondition(g, g.player.id, 'migraine', true);
    const cmap = { ...chronicHealthOf(g, g.player.id) };
    cmap.migraine = { ...cmap.migraine!, flare: 75 };
    g.emit('chronic.update', { who: g.player.id, map: cmap as unknown as Json });

    const callSick = g.options().find((o) => o.actionId === 'health.call-in-sick' && o.enabled);
    expect(callSick).toBeDefined();
    g.perform(callSick!.key);
    expect(Number(g.player.flags.excusedUntil ?? 0)).toBeGreaterThan(g.world.time);
  });

  it('triggers Asthma/POTS/Hypoglycemia exercise safety notices and guards, and prioritizes expiring fridge ingredients', () => {
    const { g } = createCity();
    const homeId = g.player.homeId!;
    g.emit('move', { who: g.player.id, to: homeId });

    setDiabetesMode(g, g.player.id, 'type1');
    toggleChronicCondition(g, g.player.id, 'asthma', true);
    toggleChronicCondition(g, g.player.id, 'pots', true);
    const v0 = vitalsOf(g, g.player.id);
    g.emit('vitals.update', {
      who: g.player.id,
      vitals: {
        ...v0,
        nutrients: { ...v0.nutrients, hydration: 35 },
        diabetes: { ...v0.diabetes, glucoseMgDl: 78 },
      } as unknown as Json,
    });
    const cmap = { ...chronicHealthOf(g, g.player.id) };
    cmap.asthma = { ...cmap.asthma!, flare: 35 };
    g.emit('chronic.update', { who: g.player.id, map: cmap as unknown as Json });

    const notices = exerciseSafetyNotices(g, g.player.id);
    expect(notices.map((n) => n.id)).toEqual(expect.arrayContaining(['low-glucose', 'asthma', 'pots-hydration']));

    // High-intensity training without preventer increases unprotected asthma flare & dehydrated POTS flare
    const asthmaBefore = chronicHealthOf(g, g.player.id).asthma!.flare;
    const potsBefore = chronicHealthOf(g, g.player.id).pots!.flare;
    trainDiscipline(g, g.player.id, 'cardio');
    expect(chronicHealthOf(g, g.player.id).asthma!.flare).toBeGreaterThan(asthmaBefore);
    expect(chronicHealthOf(g, g.player.id).pots!.flare).toBeGreaterThan(potsBefore);

    // Taking daily asthma preventer protects against exercise-induced flare buildup
    takeChronicDailyMed(g, g.player.id, 'asthma');
    const protectedFlare = chronicHealthOf(g, g.player.id).asthma!.flare;
    trainDiscipline(g, g.player.id, 'cardio');
    expect(chronicHealthOf(g, g.player.id).asthma!.flare).toBe(protectedFlare);

    // Expiring-soon fridge ingredients are detected and prioritized as "Use soon" ideas
    unpackGroceriesBag(g, g.player.id);
    const fridgeId = homeContainerId(homeId, 'fridge');
    g.emit('food.freshness.set', { container: fridgeId, item: 'ing.milk', freshness: 22 });
    const expiring = expiringSoonItems(g, g.player.id);
    expect(expiring.some((e) => e.id === 'ing.milk')).toBe(true);

    const ideas = brainstormFridgeIdeas(g, g.player.id, 3);
    expect(ideas[0]?.badge).toBe('Use soon');
    expect(ideas[0]?.usesExpiring?.length).toBeGreaterThan(0);
  });

  it('replays a full cross-system playthrough deterministically with zero ledger errors', () => {
    const { content, g } = createCity(42);
    const homeId = g.player.homeId!;
    g.emit('move', { who: g.player.id, to: homeId });
    g.advance(hm(9) - (g.world.time % 1440));

    // 1. Health setup: HRT + Diabetes + Asthma + GP checkup & bloodwork
    setCycleMode(g, g.player.id, 'estrogen-hrt', { route: 'patches' });
    takeHrtDose(g, g.player.id);
    setDiabetesMode(g, g.player.id, 'type2');
    toggleChronicCondition(g, g.player.id, 'asthma', true);
    takeChronicDailyMed(g, g.player.id, 'asthma');
    performGpCheckup(g, g.player.id);
    performGpBloodwork(g, g.player.id);

    // 2. Cooking hands-on 3x to Signature Dish + Mindful Dishwashing
    const oats = recipesOf(g).find((r) => r.id === 'recipe.honey-oats')!;
    for (const [id, qty] of Object.entries(oats.ingredients)) g.give(g.player.id, id, qty * 3);
    executeCookRecipe(g, g.player.id, oats, 90, 'minigame');
    executeCookRecipe(g, g.player.id, oats, 92, 'minigame');
    const third = executeCookRecipe(g, g.player.id, oats, 94, 'minigame');
    expect(third.justMastered).toBe(true);
    expect(recipeMasteryCount(g, g.player.id, oats.id)).toBe(SIGNATURE_MASTERY_TARGET);
    washKitchenDishes(g, g.player.id, homeId, { scrubbed: true });

    // 3. Home Gym furniture placement + Guided Workout with Clean Form
    g.give(g.player.id, 'home-dumbbells', 1);
    placeFurnitureInRoom(g, g.player.id, homeId, 'home-dumbbells', 'living');
    startGuidedSession(g, g.player.id, {
      title: 'Quick Form Check',
      steps: [{ exerciseId: 'ex.pushups', sets: 1, reps: 12, restSec: 30 }],
    });
    completeGuidedSet(g, g.player.id, { formQuality: 92 });

    // 4. Dojo membership + class + sparring
    g.emit('move', { who: g.player.id, to: 'eastfield.dojo' });
    buyTrainingMembership(g, g.player.id, 'dojo');
    attendTrainingClass(g, g.player.id, 'class.morning-boxing');
    runSparringSession(g, g.player.id, 'boxing');

    // 5. Overnight sleep recovery
    g.emit('move', { who: g.player.id, to: homeId });
    g.emit('stats.set', { who: g.player.id, values: { 'need.energy': 25 } });
    const sleepOpt = g.options().find((o) => o.actionId === 'core-life.sleep' && o.variant === 'full')!;
    g.perform(sleepOpt.key);

    // Full replay determinism + ledger integrity!
    expect(ledgerProblems(g)).toEqual([]);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });
});
