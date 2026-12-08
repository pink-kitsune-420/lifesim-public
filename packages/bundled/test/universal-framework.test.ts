import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { ledgerProblems } from '@lifesim/mod-core-life';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  MINIGAME_STATIONS,
  activeBodySchemaOf,
  assetStore,
  autoFinishGuidedSession,
  bodyConditioningOf,
  bodyConditioningPerks,
  bodyConditioningReport,
  bodySchemasRegistry,
  bodySubjectKey,
  buildAssetCatalog,
  completeGuidedExercise,
  exerciseRegistry,
  fitnessRoutineStateOf,
  performExerciseSets,
  practiceSkillNode,
  recipeSubjectKey,
  recipesOf,
  resolveBodyAsset,
  resolveRecipeAsset,
  resolveSkillAsset,
  resolveStationAsset,
  setBodySchema,
  skillSubjectKey,
  skillTreeReport,
  skillTreesRegistry,
  startGuidedSession,
  stationSubjectKey,
  workoutMechanicOf,
} from '../src';

function createCity(seed = 51) {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  const g = Game.create(content, 'city.new-in-town', {
    seed,
    player: { name: 'Alex', pronouns: 'they', age: 24 },
  });
  return { content, g };
}

describe('Universal Modular Framework: Body Schemas, Skill Trees & Expanded AI Assets', () => {
  it('supports switching between Human, Winged/Fantasy, Anthro, and Cybernetic/Android body schemas with deterministic training & replay', () => {
    const { content, g } = createCity();
    const homeId = g.player.homeId!;
    g.emit('move', { who: g.player.id, to: homeId });
    g.emit('stats.set', { who: g.player.id, values: { 'need.energy': 95 } });

    const schemas = bodySchemasRegistry(g);
    expect(schemas.map((s) => s.id)).toEqual(expect.arrayContaining(['human', 'winged-fantasy', 'anthro-tailed', 'cybernetic-android']));
    expect(activeBodySchemaOf(g, g.player.id).id).toBe('human');

    // Switch to Cybernetic / Android: 10 modular subsystems, thermal wear labels, innate carry & sprain shield
    const sw = setBodySchema(g, g.player.id, 'cybernetic-android');
    expect(sw.ok).toBe(true);
    const android = activeBodySchemaOf(g, g.player.id);
    expect(android.id).toBe('cybernetic-android');
    expect(android.recoveryLabels).toEqual({ fresh: 'Nominal', worked: 'Warm', sore: 'Overheated' });
    expect(bodyConditioningReport(g, g.player.id).length).toBe(10);
    expect(bodyConditioningPerks(g, g.player.id).carryBonusKg).toBeGreaterThanOrEqual(2.5);
    expect(bodyConditioningPerks(g, g.player.id).sprainRiskMult).toBeLessThanOrEqual(0.65);

    // Exercises map cleanly onto non-human Android subsystems!
    const beforeAndroid = bodyConditioningOf(g, g.player.id);
    performExerciseSets(g, g.player.id, { exerciseId: 'ex.bw-squats', sets: 3, reps: 15, restSec: 30 });
    const afterAndroid = bodyConditioningOf(g, g.player.id);
    expect(afterAndroid['leg-pistons']!.level).toBeGreaterThan(beforeAndroid['leg-pistons']!.level);
    expect(afterAndroid['leg-pistons']!.fatigue).toBeGreaterThan(0);

    // Switch to Winged/Fantasy: adds Wings & Tail with innate travel speed bonus
    setBodySchema(g, g.player.id, 'winged-fantasy');
    const wingedRep = bodyConditioningReport(g, g.player.id);
    expect(wingedRep.some((z) => z.meta.id === 'wings')).toBe(true);
    expect(wingedRep.some((z) => z.meta.id === 'tail')).toBe(true);
    expect(bodyConditioningPerks(g, g.player.id).travelSpeedMult).toBeLessThan(1);

    // Switch to Anthro/Kemonomimi: adds Ears & Senses + Tail
    setBodySchema(g, g.player.id, 'anthro-tailed');
    const anthroRep = bodyConditioningReport(g, g.player.id);
    expect(anthroRep.some((z) => z.meta.id === 'ears-senses')).toBe(true);
    expect(anthroRep.some((z) => z.meta.id === 'tail')).toBe(true);

    expect(ledgerProblems(g)).toEqual([]);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('registers universal skill trees (Culinary, Computing, Charisma, Creative) with prerequisites, mastery & deterministic replay', () => {
    const { content, g } = createCity(52);
    g.emit('stats.set', { who: g.player.id, values: { 'need.energy': 95 } });

    const trees = skillTreesRegistry(g);
    expect(trees.map((t) => t.domain)).toEqual(expect.arrayContaining(['culinary', 'computing', 'charisma', 'creative']));

    const before = skillTreeReport(g, g.player.id, 'culinary')[0]!;
    const saucesBefore = before.tiers[1]!.nodes.find((n) => n.def.id === 'node.culinary.sauces')!;
    expect(saucesBefore.status).toBe('locked');
    expect(saucesBefore.canPractice).toBe(false);

    // Practice prerequisite Foundation node -> unlocks Intermediate node and grows skill.cooking!
    const cookBefore = g.stat(g.player.id, 'skill.cooking');
    const r1 = practiceSkillNode(g, g.player.id, 'tree.culinary', 'node.culinary.heat');
    expect(r1.ok).toBe(true);
    expect(g.stat(g.player.id, 'skill.cooking')).toBeGreaterThan(cookBefore);

    const mid = skillTreeReport(g, g.player.id, 'culinary')[0]!;
    expect(mid.tiers[1]!.nodes.find((n) => n.def.id === 'node.culinary.sauces')!.canPractice).toBe(true);

    // Practice 2 more times (3/3) -> Mastery!
    practiceSkillNode(g, g.player.id, 'tree.culinary', 'node.culinary.heat');
    const r3 = practiceSkillNode(g, g.player.id, 'tree.culinary', 'node.culinary.heat');
    expect(r3.mastered).toBe(true);
    const after = skillTreeReport(g, g.player.id, 'culinary')[0]!;
    expect(after.masteredNodes).toBeGreaterThanOrEqual(1);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('expands buildAssetCatalog & resolvers for Recipes/Dishes, Minigame Stations, Body Diagrams & Skill Emblems with seamless AI upgrades', async () => {
    const { g } = createCity(53);
    assetStore.reset();
    const catalog = buildAssetCatalog(g);

    expect(catalog.filter((e) => e.kind === 'recipe').length).toBe(recipesOf(g).length);
    expect(catalog.filter((e) => e.kind === 'station').length).toBe(MINIGAME_STATIONS.length);
    expect(catalog.filter((e) => e.kind === 'body').length).toBe(bodySchemasRegistry(g).length * 2);
    expect(catalog.filter((e) => e.kind === 'skill').length).toBeGreaterThanOrEqual(9);

    // Offline SVG fallbacks work immediately
    const firstRecipe = recipesOf(g)[0]!;
    const dishOffline = resolveRecipeAsset(firstRecipe);
    expect(dishOffline.generated).toBe(false);
    expect(dishOffline.url.startsWith('data:image/svg+xml')).toBe(true);

    const stOffline = resolveStationAsset('kitchen-skillet');
    expect(stOffline.generated).toBe(false);
    expect(stOffline.url.startsWith('data:image/svg+xml')).toBe(true);

    const bodyOffline = resolveBodyAsset('cybernetic-android', 'front');
    expect(bodyOffline.generated).toBe(false);
    expect(bodyOffline.url.startsWith('data:image/svg+xml')).toBe(true);

    const skillOffline = resolveSkillAsset('tree.culinary', 'Culinary Arts');
    expect(skillOffline.generated).toBe(false);
    expect(skillOffline.url.startsWith('data:image/svg+xml')).toBe(true);

    // Storing AI raster upgrades all 4 resolvers seamlessly!
    const fakePng = 'data:image/png;base64,iVBORw0KGgo=';
    await assetStore.put(recipeSubjectKey(firstRecipe.id), fakePng);
    await assetStore.put(stationSubjectKey('kitchen-skillet'), fakePng);
    await assetStore.put(bodySubjectKey('cybernetic-android', 'front'), fakePng);
    await assetStore.put(skillSubjectKey('tree.culinary'), fakePng);

    expect(resolveRecipeAsset(firstRecipe)).toMatchObject({ generated: true, url: fakePng });
    expect(resolveStationAsset('kitchen-skillet')).toMatchObject({ generated: true, url: fakePng });
    expect(resolveBodyAsset('cybernetic-android', 'front')).toMatchObject({ generated: true, url: fakePng });
    expect(resolveSkillAsset('tree.culinary', 'Culinary Arts')).toMatchObject({ generated: true, url: fakePng });
    assetStore.reset();
  });

  it('maps exercises across all 5 distinct interactive mechanics and chains whole-routine sessions with quick-finish & replay parity', () => {
    const { content, g } = createCity(54);
    const homeId = g.player.homeId!;
    g.emit('move', { who: g.player.id, to: homeId });
    g.emit('stats.set', { who: g.player.id, values: { 'need.energy': 98 } });

    // All 5 distinct workout mechanics are represented across the built-in exercise catalog
    const allEx = exerciseRegistry(g);
    const kinds = new Set(allEx.map((ex) => workoutMechanicOf(ex)));
    expect([...kinds].sort()).toEqual(['bodyweight', 'cadence', 'combat', 'flow', 'lift']);

    // Chain a 3-station whole-routine session interactively via completeGuidedExercise
    const started = startGuidedSession(g, g.player.id, {
      title: 'Full Circuit',
      steps: [
        { exerciseId: 'ex.pushups', sets: 2, reps: 12, restSec: 30 },
        { exerciseId: 'ex.jumping-jacks', sets: 2, seconds: 45, restSec: 30 },
        { exerciseId: 'ex.plank', sets: 2, seconds: 40, restSec: 30 },
      ],
    });
    expect(started.ok).toBe(true);

    const s1 = completeGuidedExercise(g, g.player.id, { formQuality: 96 });
    expect(s1.ok).toBe(true);
    expect(s1.finished).toBe(false);
    expect(s1.setsLogged).toBe(2);
    expect(s1.cleanForm).toBe(true);
    expect(fitnessRoutineStateOf(g, g.player.id).activeSession?.stepIndex).toBe(1);

    // Mid-workout escape hatch: Quick-Finish remaining stations in 1 click!
    const rest = autoFinishGuidedSession(g, g.player.id);
    expect(rest.ok).toBe(true);
    expect(rest.finished).toBe(true);
    expect(rest.setsCompleted).toBe(6);
    expect(rest.xpGained).toBeGreaterThan(0);
    expect(fitnessRoutineStateOf(g, g.player.id).activeSession).toBeNull();

    expect(ledgerProblems(g)).toEqual([]);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });
});
