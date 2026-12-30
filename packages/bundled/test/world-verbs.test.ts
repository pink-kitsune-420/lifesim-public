import { describe, expect, it } from 'vitest';
import { ADULT_AGE, Game, loadMods, type ModDefinition } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  CANONICAL_ACTION_CATEGORIES,
  DEFAULT_MODS,
  deriveCategoryVerbs,
  deriveInteractableVerbs,
  deriveLivingActVerbs,
  modsForSetting,
  settingScenarios,
  WORLD_INTERACTABLE_KINDS,
  WORLD_VERBS_REGISTRY,
  worldVerbsFor,
  type LivingActDef,
  type WorldVerbDef,
} from '../src/index';

function bootSetting(settingId: string, extraMods: ModDefinition[] = []) {
  const allMods = [...BUNDLED_MODS, ...extraMods];
  const baseIds = modsForSetting(BUNDLED_MODS, settingId, DEFAULT_MODS);
  const { content } = loadMods(allMods, [...baseIds, ...extraMods.map((m) => m.id)]);
  const sc = settingScenarios(content, settingId)[0]!;
  const game = Game.create(content, sc.id, {
    seed: 11,
    player: { name: 'Alex', pronouns: 'they', age: ADULT_AGE },
  });
  return { game, content };
}

describe('WorldVerb unified action contract & legacy shims', () => {
  it('derives baseline shims across CANONICAL_ACTION_CATEGORIES, all [E] interactable kinds, and living-acts', () => {
    const testMod: ModDefinition = {
      id: 'test-living-shim',
      name: 'Test Living Shim',
      version: '0.1.0',
      requires: { 'core-life': '^0.3.0' },
      setup(api) {
        api.registry<LivingActDef>('living-acts').add({
          id: 'test-sketch',
          label: 'sketching in a notebook',
          tags: ['study', 'desk'],
          motion: 'reading',
          weight: () => 1,
        });
      },
    };
    const { game } = bootSetting('city', [testMod]);
    expect(game.content.customRegistry(WORLD_VERBS_REGISTRY)).toBeTruthy();

    const catVerbs = deriveCategoryVerbs();
    expect(catVerbs.length).toBe(CANONICAL_ACTION_CATEGORIES.length);
    for (const c of CANONICAL_ACTION_CATEGORIES) {
      expect(catVerbs.some((v) => v.category === c.id && v.source === 'category')).toBe(true);
    }

    const intVerbs = deriveInteractableVerbs();
    expect(intVerbs.length).toBe(WORLD_INTERACTABLE_KINDS.length);
    for (const k of WORLD_INTERACTABLE_KINDS) {
      expect(intVerbs.some((v) => v.id === `interact.${k}` && v.targetKinds.includes(k) && v.source === 'interactable')).toBe(true);
    }

    const livingVerbs = deriveLivingActVerbs(game);
    expect(livingVerbs.some((v) => v.livingActId === 'cook')).toBe(true);
    expect(livingVerbs.some((v) => v.livingActId === 'test-sketch' && v.targetKinds.includes('desk'))).toBe(true);

    // Ensure legacy contracts remain untouched and populated.
    expect(CANONICAL_ACTION_CATEGORIES.length).toBeGreaterThanOrEqual(19);
    expect(game.content.customRegistry<LivingActDef>('living-acts')?.get('test-sketch')).toBeDefined();
    expect(game.options().length).toBeGreaterThan(0);
  });

  it('filters by targetKind, playMode (hands-on / queued / managed), category, and era tags', () => {
    const { game: city } = bootSetting('city');
    const { game: aldermere } = bootSetting('aldermere');
    const { game: farlight } = bootSetting('farlight');
    const { game: stone } = bootSetting('stone-hearth');

    // targetKind filtering
    const workshopVerbs = worldVerbsFor(city, 'workshop');
    expect(workshopVerbs.length).toBeGreaterThan(0);
    expect(workshopVerbs.every((v) => v.targetKinds.includes('workshop') || v.targetKinds.includes('*'))).toBe(true);

    // playMode filtering (both shorthand string and options object)
    const managed = worldVerbsFor(city, null, 'managed');
    const managedOpts = worldVerbsFor(city, null, { playMode: 'managed' });
    expect(managed).toEqual(managedOpts);
    expect(managed.length).toBeGreaterThan(0);
    expect(managed.every((v) => v.modes.includes('managed'))).toBe(true);

    // door is strictly hands-on
    expect(worldVerbsFor(city, 'door', 'hands-on').some((v) => v.id === 'interact.door')).toBe(true);
    expect(worldVerbsFor(city, 'door', 'managed').some((v) => v.id === 'interact.door')).toBe(false);

    // Category filtering
    const shopVerbs = worldVerbsFor(city, null, { category: 'shop' });
    expect(shopVerbs.length).toBeGreaterThan(0);
    expect(shopVerbs.every((v) => v.category.toLowerCase() === 'shop')).toBe(true);

    // Era filtering across modern, medieval, scifi, primitive
    expect(worldVerbsFor(city, 'isru')).toEqual([]);
    expect(worldVerbsFor(farlight, 'isru').some((v) => v.id === 'interact.isru')).toBe(true);
    expect(worldVerbsFor(city, 'isru', { era: 'all' }).some((v) => v.id === 'interact.isru')).toBe(true);

    expect(worldVerbsFor(aldermere, 'well').some((v) => v.id === 'interact.well')).toBe(true);
    expect(worldVerbsFor(city, 'well').some((v) => v.id === 'interact.well')).toBe(false);

    expect(worldVerbsFor(stone, 'phone')).toEqual([]);
    expect(worldVerbsFor(aldermere, null).some((v) => v.id === 'cat.phone')).toBe(false);
    expect(worldVerbsFor(city, null).some((v) => v.id === 'cat.phone')).toBe(true);
    expect(worldVerbsFor(farlight, null).some((v) => v.id === 'cat.phone')).toBe(true);
  });

  it('gives explicit world-verbs registry entries precedence over derived shims and never mutates game.rng', () => {
    const overrideMod: ModDefinition = {
      id: 'test-verb-override',
      name: 'Test Verb Override',
      version: '0.1.0',
      requires: { 'core-life': '^0.3.0' },
      setup(api) {
        api.registry<WorldVerbDef>(WORLD_VERBS_REGISTRY).add({
          id: 'interact.workshop',
          label: 'Operate precision bench',
          category: 'Skills',
          modes: ['hands-on', 'queued', 'managed'],
          targetKinds: ['workshop'],
          requiredTools: ['wrench'],
          minutes: 30,
          interruptible: true,
        });
      },
    };
    const { game } = bootSetting('city', [overrideMod]);
    const rngBefore = JSON.stringify(game.rng.state);
    const verbs = worldVerbsFor(game, 'workshop', { includeShims: false });
    const override = verbs.find((v) => v.id === 'interact.workshop');
    expect(override).toBeDefined();
    expect(override!.label).toBe('Operate precision bench');
    expect(override!.source).toBe('registry');
    const merged = worldVerbsFor(game, 'workshop');
    const mergedOverride = merged.find((v) => v.id === 'interact.workshop');
    expect(mergedOverride?.label).toBe('Operate precision bench');
    expect(mergedOverride?.source).toBe('registry');
    expect(JSON.stringify(game.rng.state)).toBe(rngBefore);
  });
});
