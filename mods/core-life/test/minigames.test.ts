import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, BUILTIN_POSES, DEFAULT_MODS } from '@lifesim/bundled';
import {
  BUILTIN_MINIGAMES,
  applyMinigameOutcome,
  applyMinigameOverride,
  exportFullWorldBundle,
  importFullWorldBundle,
  listMinigames,
  mindStateOf,
  registerCustomMinigame,
  removeCustomMinigame,
  resolveMinigameForOption,
} from '../src/index';

function makeGame() {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  return Game.create(content, 'city.new-in-town', {
    seed: 101,
    player: { name: 'Alex', pronouns: 'they', age: 25 },
  });
}

describe('modular minigame registry, 8 mechanics & customizer engine', () => {
  it('ships built-in specs covering all 8 mechanics and explicit valid everyday poses', () => {
    const g = makeGame();
    const all = listMinigames(g);
    expect(all.length).toBe(BUILTIN_MINIGAMES.length);
    const mechanics = new Set(all.map((m) => m.mechanic));
    for (const req of ['sequence', 'precision', 'focus', 'breath', 'memory', 'sort', 'rhythm', 'observe'] as const) {
      expect(mechanics.has(req)).toBe(true);
    }
    for (const spec of all) {
      expect(spec.posePair.length).toBe(2);
      expect(spec.posePair[0] in BUILTIN_POSES).toBe(true);
      expect(spec.posePair[1] in BUILTIN_POSES).toBe(true);
    }
  });

  it('dispatches everyday actions with fitting poses/mechanics and job-aware work shifts without intercepting talk, games, or travel', () => {
    const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
    const cafeGame = Game.create(content, 'city.cafe-visit', {
      seed: 101,
      player: { name: 'Alex', pronouns: 'they', age: 25 },
    });
    // At café starting location: work.shift resolves to Barista Rush
    expect(resolveMinigameForOption(cafeGame, { actionId: 'work.shift', label: 'Work your shift', category: 'Work' })?.id).toBe('work.barista-rush');

    const g = makeGame();
    // At a flat/office: work.shift resolves to Desk Sprint
    expect(resolveMinigameForOption(g, { actionId: 'work.shift', label: 'Work your shift', category: 'Work' })?.id).toBe('work.desk-sprint');
    // People-watch resolves to cozy seated café-table observe (NOT yoga squat)
    const pw = resolveMinigameForOption(g, { actionId: 'core-life.people-watch', label: 'People-watch & soak it in', category: 'Leisure' });
    expect(pw?.id).toBe('selfcare.cozy-observe');
    expect(pw?.mechanic).toBe('observe');
    expect(pw?.sceneProp).toBe('cafe-table');
    expect(pw?.posePair).toEqual(['sit-cafe-idle', 'sit-cafe-sip']);

    // Unwind on couch resolves to couch-lounge pose
    const uw = resolveMinigameForOption(g, { actionId: 'core-life.unwind', label: 'Unwind on the couch', category: 'Leisure' });
    expect(uw?.sceneProp).toBe('couch-lounge');
    expect(uw?.posePair).toEqual(['sit-couch-relax', 'sit-couch-lean']);

    // Shower resolves to shower-booth rhythm (NOT yoga squat)
    const sh = resolveMinigameForOption(g, { actionId: 'core-life.shower', label: 'Take a shower', category: 'Needs' });
    expect(sh?.sceneProp).toBe('shower-booth');
    expect(sh?.posePair).toEqual(['stand-shower-wash', 'stand-shower-rinse']);

    // Study & Exam use seated desk poses and memory / focus mechanics
    expect(resolveMinigameForOption(g, { actionId: 'learning.exam', label: 'Sit exam', category: 'Learning' })?.mechanic).toBe('memory');
    expect(resolveMinigameForOption(g, { actionId: 'core-life.study', label: 'Study coding', category: 'Learning' })?.posePair[0]).toBe(
      'sit-desk-type',
    );
    expect(resolveMinigameForOption(g, { actionId: 'style.laundry', label: 'Do laundry', category: 'Home' })?.mechanic).toBe('sort');

    // Strictly untouched dedicated flows
    expect(resolveMinigameForOption(g, { actionId: 'core-life.cook', label: 'Cook meal', category: 'Needs' })).toBeNull();
    expect(resolveMinigameForOption(g, { actionId: 'core-life.workout', label: 'Work out', category: 'Fitness' })).toBeNull();
    expect(resolveMinigameForOption(g, { actionId: 'core-life.walk', label: 'Walk to Riverside', category: 'Travel' })).toBeNull();
    expect(resolveMinigameForOption(g, { actionId: 'jobs.apply', label: 'Apply: Barista (€12.50/h)', category: 'Work' })).toBeNull();
    expect(
      resolveMinigameForOption(g, { actionId: 'social.talk', label: 'Talk to a barista with paint on her fingers', category: 'People' }),
    ).toBeNull();
    expect(resolveMinigameForOption(g, { actionId: 'activities.poker.draw', label: 'Five-card draw', category: 'Games' })).toBeNull();
  });

  it('supports per-activity customization overrides, custom registration, and World Bundle export/import', () => {
    const g = makeGame();
    const base = BUILTIN_MINIGAMES.find((m) => m.id === 'chores.tidy-sweep')!;
    const customized = applyMinigameOverride(base, {
      mechanic: 'rhythm',
      sceneProp: 'laundry-station',
      posePair: ['stand-fold-laundry', 'cook-prep'],
      rounds: 5,
    });
    expect(customized.mechanic).toBe('rhythm');
    expect(customized.sceneProp).toBe('laundry-station');
    expect(customized.rounds).toBe(5);

    registerCustomMinigame(g, {
      id: 'mod.pottery-wheel',
      category: 'social',
      title: 'Pottery Wheel Studio',
      subtitle: 'Shape clay smoothly.',
      mechanic: 'rhythm',
      sceneProp: 'creative-easel',
      posePair: ['stand-paint-stroke', 'cook-prep'],
      outfitContext: 'social',
      accent: '#f97316',
      rounds: 3,
      cues: ['Center the clay.'],
      matchActionIds: ['mod.pottery'],
      bonus: { funMax: 10, flowThreshold: 80 },
    });
    expect(resolveMinigameForOption(g, { actionId: 'mod.pottery.throw', label: 'Throw a vase', category: 'Leisure' })?.id).toBe('mod.pottery-wheel');

    const bundle = exportFullWorldBundle(g);
    expect(bundle.customMinigames?.some((m) => m.id === 'mod.pottery-wheel')).toBe(true);

    removeCustomMinigame(g, 'mod.pottery-wheel');
    expect(listMinigames(g).some((m) => m.id === 'mod.pottery-wheel')).toBe(false);

    const imp = importFullWorldBundle(g, bundle);
    expect(imp.ok).toBe(true);
    expect(listMinigames(g).some((m) => m.id === 'mod.pottery-wheel')).toBe(true);
  });

  it('awards full interactive bonuses, proportional partial-progress skip rewards, and clean 1.0x Auto-Complete at start', () => {
    const g = makeGame();
    const spec = BUILTIN_MINIGAMES.find((m) => m.id === 'selfcare.grounding')!;
    const initNeuro = mindStateOf(g, g.player.id);
    g.setFlag(g.player.id, 'mindWellbeing', { ...initNeuro, sensoryLoad: 70 });

    // 1. Immediate skip at 0% progress: 0 bonus, keeps base-skill execution clean
    const autoRes = applyMinigameOutcome(g, g.player.id, spec, 70, true, 0);
    expect(autoRes.autoCompleted).toBe(true);
    expect(autoRes.grade).toBe('Auto (Base Skill)');
    expect(autoRes.bonusFun).toBe(0);
    expect(autoRes.sensoryRelief).toBe(0);
    expect(mindStateOf(g, g.player.id).sensoryLoad).toBe(70);

    // 2. Mid-game skip at 50% progress: awards proportional partial credit!
    const partialRes = applyMinigameOutcome(g, g.player.id, spec, 95, true, 0.5);
    expect(partialRes.autoCompleted).toBe(true);
    expect(partialRes.grade).toBe('Auto-Finished (Partial Bonus)');
    expect(partialRes.partialProgress).toBe(0.5);
    expect(partialRes.sensoryRelief).toBeGreaterThan(0);
    expect(partialRes.earnedFlow).toBe(false);

    // 3. Full interactive completion: full bonus + Flow State!
    const playRes = applyMinigameOutcome(g, g.player.id, spec, 95, false, 1);
    expect(playRes.autoCompleted).toBe(false);
    expect(playRes.grade).toBe('Masterful');
    expect(playRes.earnedFlow).toBe(true);
    expect(playRes.sensoryRelief).toBeGreaterThan(partialRes.sensoryRelief);
  });
});
