import { describe, expect, it } from 'vitest';
import { Game, MINUTES_PER_DAY, loadMods, type Json } from '@lifesim/engine';
import { ledgerProblems } from '@lifesim/mod-core-life';
import {
  BODY_ZONE_LIST,
  BUNDLED_MODS,
  DEFAULT_MODS,
  HOUSE_SPICES,
  applyBodyZoneTraining,
  bodyConditioningOf,
  bodyConditioningPerks,
  bodyConditioningReport,
  bodyZonesRegistry,
  buildSingleItemRecipe,
  carrySummary,
  checkRecipe,
  containerItemCount,
  dirtyDishesAt,
  estimatedOneRepMax,
  executeCookRecipe,
  exerciseDef,
  exerciseRegistry,
  exerciseTargetZones,
  exerciseTreeReport,
  exerciseTreesRegistry,
  homeContainerId,
  ownedAppliances,
  ownedSeasoningsOf,
  performExerciseSets,
  physiqueDescriptorsOf,
  progressiveOverloadHint,
} from '../src';

function createCity(seed = 33) {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  const g = Game.create(content, 'city.new-in-town', {
    seed,
    player: { name: 'Alex', pronouns: 'they', age: 24 },
  });
  return { content, g };
}

describe('Simple single-ingredient cooking, seasonings & instant noodles', () => {
  it('cooks instant noodles directly from Home Pantry and even in a Hostel/Dorm without a stovetop', () => {
    const { content, g } = createCity();
    const homeId = g.player.homeId!;
    const pantryId = homeContainerId(homeId, 'pantry');
    g.emit('move', { who: g.player.id, to: homeId });
    g.emit('stats.set', { who: g.player.id, values: { 'need.food': 40 } });

    const held = g.has(g.player.id, 'instant-noodles');
    if (held > 0) g.give(g.player.id, 'instant-noodles', -held);
    g.emit('storage.adjust', { container: pantryId, item: 'instant-noodles', delta: 2 });

    const rec = buildSingleItemRecipe(g, 'instant-noodles')!;
    expect(rec.appliance).toBe('appliance:kettle');
    expect(checkRecipe(g, g.player.id, rec).ok).toBe(true);

    const out = executeCookRecipe(g, g.player.id, rec, 88, 'minigame');
    expect(out.ok).toBe(true);
    expect(containerItemCount(g, pantryId, 'instant-noodles')).toBe(1);
    expect(g.stat(g.player.id, 'need.food')).toBeGreaterThan(60);

    // Hostel/dorm without a full kitchen still gets Electric Kettle and zero unwashable dishes!
    g.emit('move', { who: g.player.id, to: 'riverside.hostel' });
    g.give(g.player.id, 'instant-noodles', 1);
    expect(ownedAppliances(g, g.player.id, 'riverside.hostel').has('appliance:kettle')).toBe(true);
    const dormRec = buildSingleItemRecipe(g, 'instant-noodles')!;
    expect(checkRecipe(g, g.player.id, dormRec).ok).toBe(true);
    const dormOut = executeCookRecipe(g, g.player.id, dormRec, undefined, 'auto');
    expect(dormOut.ok).toBe(true);
    expect(dirtyDishesAt(g, 'riverside.hostel')).toBe(0);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('upgrades single-ingredient meals with optional owned pantry seasonings and exposes savory/sweet house spices', () => {
    const { g } = createCity();
    const homeId = g.player.homeId!;
    g.emit('move', { who: g.player.id, to: homeId });
    g.give(g.player.id, 'instant-noodles', 2);
    g.give(g.player.id, 'ing.soy-sauce', 1);
    g.give(g.player.id, 'ing.eggs', 1);

    const availSeasonings = ownedSeasoningsOf(g, g.player.id, 'instant-noodles');
    expect(availSeasonings.map((s) => s.id)).toEqual(expect.arrayContaining(['ing.soy-sauce', 'ing.eggs']));

    const plain = buildSingleItemRecipe(g, 'instant-noodles')!;
    const upgraded = buildSingleItemRecipe(g, 'instant-noodles', undefined, ['ing.soy-sauce', 'ing.eggs'])!;
    expect(upgraded.label).toBe('Soy-Glazed & Egg-Topped Hot Instant Noodles');
    expect(upgraded.food).toBeGreaterThan(plain.food);
    expect(upgraded.fun).toBeGreaterThan(plain.fun ?? 0);

    const out = executeCookRecipe(g, g.player.id, upgraded, 90, 'minigame');
    expect(out.ok).toBe(true);
    expect(g.has(g.player.id, 'ing.soy-sauce')).toBe(0);
    expect(g.has(g.player.id, 'ing.eggs')).toBe(0);

    expect(HOUSE_SPICES.some((s) => !s.sweet)).toBe(true);
    expect(HOUSE_SPICES.some((s) => !!s.sweet)).toBe(true);
  });
});

describe('14-Zone Modular Body Conditioning, Biomechanics, Weekly Volume & Progressive Overload', () => {
  it('registers all 14 anatomical/systemic body zones and covers every zone as a primary exercise mover', () => {
    const { g } = createCity(43);
    const zones = bodyZonesRegistry(g);
    expect(zones.length).toBe(14);
    const allEx = exerciseRegistry(g);
    expect(allEx.length).toBeGreaterThanOrEqual(38);

    const coveredPrimary = new Set<string>();
    for (const ex of allEx) {
      for (const z of exerciseTargetZones(ex).primary) coveredPrimary.add(z);
    }
    for (const z of BODY_ZONE_LIST) {
      expect(coveredPrimary.has(z.id), `Missing primary exercise for ${z.id}`).toBe(true);
    }
  });

  it('tracks primary vs secondary conditioning, weekly sets, gentle sore nudge, mobility relief, sleep reset & 7-day volume rollover', () => {
    const { content, g } = createCity(44);
    const homeId = g.player.homeId!;
    g.emit('move', { who: g.player.id, to: homeId });
    g.emit('stats.set', { who: g.player.id, values: { 'need.energy': 95 } });

    const before = bodyConditioningOf(g, g.player.id);
    expect(before.chest!.fatigue).toBe(0);

    // Push-ups hit Chest primary + Triceps/Shoulders/Abs secondary, leaving Quads & Calves untouched
    performExerciseSets(g, g.player.id, { exerciseId: 'ex.pushups', sets: 3, reps: 12, restSec: 45 });
    const afterPush = bodyConditioningOf(g, g.player.id);
    expect(afterPush.chest!.level).toBeGreaterThan(before.chest!.level);
    expect(afterPush.chest!.weeklySets).toBe(3);
    expect(afterPush.triceps!.weeklySets).toBe(1.5);
    expect(afterPush.quads!.fatigue).toBe(0);
    expect(afterPush.calves!.fatigue).toBe(0);

    // Progressive overload hint suggests next rep target after logging a PR!
    const pushDef = exerciseDef(g, 'ex.pushups')!;
    const hint = progressiveOverloadHint(g, g.player.id, pushDef);
    expect(hint.nextReps).toBe(14);
    expect(hint.suggestion).toMatch(/Try 14 reps/);
    expect(estimatedOneRepMax(20, 10)).toBeCloseTo(26.7, 1);

    // Two heavy quad sessions push Quads into Sore (>=70), triggering gentle -25% XP penalty & fresh-muscle recommendation
    applyBodyZoneTraining(g, g.player.id, ['quads'], { intensity: 1.8 });
    applyBodyZoneTraining(g, g.player.id, ['quads'], { intensity: 1.8 });
    expect(bodyConditioningOf(g, g.player.id).quads!.fatigue).toBeGreaterThanOrEqual(70);
    const repeatSore = applyBodyZoneTraining(g, g.player.id, ['quads'], { intensity: 1 });
    expect(repeatSore.xpMult).toBe(0.75);
    expect(repeatSore.freshSuggestion).toBeDefined();

    // Mobility / foam rolling actively soothes localized soreness across all zones
    const fatBeforeMob = bodyConditioningOf(g, g.player.id).quads!.fatigue;
    applyBodyZoneTraining(g, g.player.id, ['mobility'], { intensity: 1, soothesSoreness: true });
    expect(bodyConditioningOf(g, g.player.id).quads!.fatigue).toBeLessThan(fatBeforeMob);

    // Overnight sleep clears localized fatigue back toward Fresh
    g.emit('stats.set', { who: g.player.id, values: { 'need.energy': 25 } });
    const sleepOpt = g.options().find((o) => o.actionId === 'core-life.sleep' && o.variant === 'full')!;
    g.perform(sleepOpt.key);
    expect(bodyConditioningOf(g, g.player.id).quads!.fatigue).toBeLessThan(20);

    // Advancing into the next 7-day week rolls weeklySets cleanly back to 0 while preserving conditioning levels
    const chestLvl = bodyConditioningOf(g, g.player.id).chest!.level;
    g.advance(7 * MINUTES_PER_DAY);
    expect(bodyConditioningOf(g, g.player.id).chest!.weeklySets).toBe(0);
    expect(bodyConditioningOf(g, g.player.id).chest!.level).toBe(chestLvl);

    expect(ledgerProblems(g)).toEqual([]);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('migrates legacy 6-zone saves seamlessly and unlocks real everyday perks & physique descriptors across all 14 zones', () => {
    const { g } = createCity(45);

    // Legacy 6-zone save structure migrates cleanly into all 14 anatomical zones
    g.emit('body.conditioning.update', {
      who: g.player.id,
      map: {
        'upper-push': { level: 72, fatigue: 0, sessions: 12 },
        'upper-pull': { level: 88, fatigue: 0, sessions: 18 },
        core: { level: 84, fatigue: 0, sessions: 15 },
        legs: { level: 86, fatigue: 0, sessions: 20 },
        cardio: { level: 78, fatigue: 0, sessions: 14 },
        mobility: { level: 82, fatigue: 0, sessions: 16 },
      } as unknown as Json,
    });

    const migrated = bodyConditioningOf(g, g.player.id);
    expect(migrated.chest!.level).toBe(72);
    expect(migrated.triceps!.level).toBe(72);
    expect(migrated['upper-back']!.level).toBe(88);
    expect(migrated.forearms!.level).toBe(88);
    expect(migrated.quads!.level).toBe(86);
    expect(migrated.hamstrings!.level).toBe(86);
    expect(migrated.calves!.level).toBe(86);

    const perks = bodyConditioningPerks(g, g.player.id);
    expect(perks.travelSpeedMult).toBeLessThan(0.9);
    expect(perks.travelEnergyMult).toBeLessThan(0.9);
    expect(perks.carryBonusKg).toBeGreaterThanOrEqual(3);
    expect(perks.sprainRiskMult).toBeLessThan(0.75);
    expect(perks.upperOutputMult).toBeGreaterThan(1.08);
    expect(perks.recoverySpeedMult).toBeGreaterThan(1.3);
    expect(perks.highlights.length).toBeGreaterThanOrEqual(4);

    // Carry capacity perk lets a ~9 kg load stay Moderate instead of Heavy
    g.give(g.player.id, 'eq.kettlebell', 2);
    const carry = carrySummary(g, g.player.id);
    expect(carry.loadLevel).not.toBe('heavy');

    const descriptors = physiqueDescriptorsOf(g, g.player.id, 3);
    expect(descriptors.length).toBe(3);
    const rep = bodyConditioningReport(g, g.player.id);
    expect(rep.length).toBe(14);
    expect(rep.every((z) => z.tier === 'Athletic' || z.tier === 'Peak')).toBe(true);
  });

  it('registers all 5 modular exercise progression trees covering all 38 exercises and tracks ready -> practiced -> mastered', () => {
    const { g } = createCity(46);
    const homeId = g.player.homeId!;
    g.emit('move', { who: g.player.id, to: homeId });
    g.emit('stats.set', { who: g.player.id, values: { 'need.energy': 95 } });

    const trees = exerciseTreesRegistry(g);
    expect(trees.length).toBe(5);

    // Every single built-in exercise appears in at least one progression tree
    const inTrees = new Set(trees.flatMap((t) => t.tiers.flatMap((ti) => ti.exerciseIds)));
    for (const ex of exerciseRegistry(g)) {
      expect(inTrees.has(ex.id), `Exercise ${ex.id} missing from exercise trees`).toBe(true);
    }

    const beforeRep = exerciseTreeReport(g, g.player.id).find((r) => r.tree.id === 'tree.calisthenics')!;
    const pushNodeBefore = beforeRep.tiers[0]!.nodes.find((n) => n.def.id === 'ex.pushups')!;
    expect(pushNodeBefore.status).toBe('ready');

    // Perform 3 sets -> practiced; perform 6 more sets (9 total) -> mastered!
    performExerciseSets(g, g.player.id, { exerciseId: 'ex.pushups', sets: 3, reps: 12, restSec: 30 });
    const midRep = exerciseTreeReport(g, g.player.id).find((r) => r.tree.id === 'tree.calisthenics')!;
    expect(midRep.tiers[0]!.nodes.find((n) => n.def.id === 'ex.pushups')!.status).toBe('practiced');
    expect(midRep.practicedNodes).toBeGreaterThanOrEqual(1);

    g.emit('stats.set', { who: g.player.id, values: { 'need.energy': 95 } });
    performExerciseSets(g, g.player.id, { exerciseId: 'ex.pushups', sets: 6, reps: 14, restSec: 30 });
    const afterRep = exerciseTreeReport(g, g.player.id).find((r) => r.tree.id === 'tree.calisthenics')!;
    expect(afterRep.tiers[0]!.nodes.find((n) => n.def.id === 'ex.pushups')!.status).toBe('mastered');
    expect(afterRep.masteredNodes).toBeGreaterThanOrEqual(1);
  });
});
