import { describe, expect, it } from 'vitest';
import { Game, loadMods, type ModDefinition } from '@lifesim/engine';
import {
  addCustomMedicalDef,
  attendTherapySession,
  BUILTIN_CHRONIC_CONDITIONS,
  BUNDLED_MODS,
  chronicHealthOf,
  chronicHealthReport,
  CHRONIC_CATEGORY_PROFILES,
  DEFAULT_MODS,
  describeConditionEffects,
  environmentOf,
  exportMedicalRulesPack,
  flareMicroNeedMultipliers,
  flareTimeMultipliers,
  importMedicalRulesPack,
  medicalConfigOf,
  packToMod,
  mentalAndNeuroConditionIds,
  MICRO_NEED_IDS,
  microNeedsHour,
  microNeedsOf,
  mindWellbeingReport,
  tendMicroNeeds,
  toggleChronicCondition,
} from '../src';

const OFFLINE_MODS = DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue');
const { content } = loadMods(BUNDLED_MODS, OFFLINE_MODS);
const start = (seed = 91) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Kai', pronouns: 'they', age: 29 } });
const hours = (g: Game, id: string) => ((g.player.conditions[id] ?? 0) - g.world.time) / 60;

describe('SimModifierDef engine modifiers', () => {
  const probe: ModDefinition = {
    id: 'test.modifier-probe',
    name: 'Modifier probe',
    version: '1.0.0',
    requires: { 'core-life': '*' },
    setup(api) {
      api.modifier({
        id: 'test.heavy-legs',
        resolve: (game, who) =>
          game.world.characters[who]?.flags.heavyLegs
            ? [{ label: 'Heavy legs', mood: -10, drains: { 'need.energy': 2 }, minutes: { Fitness: 1.5 } }]
            : undefined,
      });
    },
  };
  const loaded = loadMods([...BUNDLED_MODS, probe], [...OFFLINE_MODS, probe.id]).content;

  it('scales drains, mood and option time from live state, and replays without storing anything', () => {
    const g = Game.create(loaded, 'city.new-in-town', { seed: 5, player: { name: 'Kai', pronouns: 'they', age: 29 } });
    const fitness = () => g.options().find((o) => o.category === 'Fitness' && o.minutes > 0);
    const before = fitness();
    const energy0 = g.stat('player', 'need.energy');
    const mood0 = g.derived('player', 'mood');
    g.setFlag('player', 'heavyLegs', true);
    expect(g.modifiersOf('player')).toEqual([expect.objectContaining({ label: 'Heavy legs', source: 'test.heavy-legs' })]);
    g.addStats('player', { 'need.energy': -5 });
    expect(g.stat('player', 'need.energy')).toBeCloseTo(energy0 - 10, 5);
    expect(g.derived('player', 'mood')).toBeLessThan(mood0);
    if (before) expect(g.options().find((o) => o.key === before.key)!.minutes).toBe(Math.round(before.minutes * 1.5));
    expect(g.timeFactor('player', 'Work')).toBe(1);
    expect(Game.replay(loaded, g.log).world).toEqual(g.world);
  });
});

it('prices and executes trait-scoped JSON actions with the same clamped multipliers', () => {
  const mod: ModDefinition = {
    id: 'test.effects',
    name: 'Effects',
    version: '1.0.0',
    requires: { 'core-life': '*' },
    setup(api) {
      api.trait({ id: 'test.practice', label: 'Practice', description: 'Practice routine.' });
      api.modifier({
        id: 'test.reserve',
        trait: 'test.practice',
        actionMinutes: { Practice: 0.1 },
        actionCosts: { Practice: 4 },
        actionOutcomes: { Practice: 1.5 },
        gains: { 'skill.*': 1.1 },
      });
      api.action({
        id: 'test.practice',
        label: 'Practice',
        category: 'Practice',
        minutes: 4,
        costs: { money: 3 },
        outcomes: { 'skill.computing': 2 },
        perform() {},
      });
    },
  };
  const defs = loadMods([...BUNDLED_MODS, mod], [...OFFLINE_MODS, mod.id]).content;
  const g = Game.create(defs, 'city.new-in-town', { seed: 2, player: { name: 'Kai', age: 30, pronouns: 'they' } });
  const action = () => g.options().find((o) => o.actionId === 'test.practice')!;
  expect(action().costs).toEqual({ money: 3 });
  g.addTrait('player', 'test.practice');
  expect(action()).toMatchObject({ minutes: 2, costs: { money: 6 }, outcomes: { 'skill.computing': 3 } });
  g.setStats('player', { money: 5, 'skill.computing': 10 });
  expect(g.perform(action().key).ok).toBe(false);
  expect(g.stat('player', 'money')).toBe(5);
  g.setStats('player', { money: 10 });
  expect(g.perform(action().key).ok).toBe(true);
  expect(g.stat('player', 'money')).toBe(4);
  expect(g.stat('player', 'skill.computing')).toBeCloseTo(13.3);
  expect(Game.replay(defs, g.log).world).toEqual(g.world);
});

it('installs JSON pack needs, triggers and modifiers, preserving them through a save round trip', () => {
  const data = {
    format: 'lifesim-pack',
    id: 'care-kit',
    name: 'Care Kit',
    version: '1.0.0',
    microNeeds: [{ id: 'care-kit.focus', label: 'Focus', care: { label: 'Reset focus' }, high: { mood: 2 }, low: { minutes: { Learning: 1.4 } } }],
    chronicConditions: [
      {
        id: 'care-kit.rhythm',
        label: 'Rhythm',
        category: 'mental',
        linkedNeeds: ['care-kit.focus'],
        baseline: { actionMinutes: { Learning: 1.1 } },
        triggers: [{ metric: 'noise', min: 60, pressure: 7 }],
      },
    ],
  };
  const pack = packToMod(JSON.parse(JSON.stringify(data)));
  expect(pack.ok).toBe(true);
  if (!pack.ok) return;
  expect(() => structuredClone(pack.pack.catalog.chronicConditions)).not.toThrow();
  const defs = loadMods([...BUNDLED_MODS, pack.mod], [...OFFLINE_MODS, pack.mod.id]).content;
  const g = Game.create(defs, 'city.new-in-town', { seed: 2, player: { name: 'Kai', age: 30, pronouns: 'they' } });
  expect(microNeedsOf(g, 'player')).toEqual({});
  expect(toggleChronicCondition(g, 'player', 'care-kit.rhythm', true).ok).toBe(true);
  tendMicroNeeds(g, 'player', { 'care-kit.focus': 96 }, 'set');
  expect(g.modifiersOf('player')).toContainEqual(expect.objectContaining({ label: 'Focus · comfortable', mood: 2 }));
  tendMicroNeeds(g, 'player', { 'care-kit.focus': 23 }, 'set');
  expect(g.timeFactor('player', 'Learning')).toBeCloseTo(1.54);
  expect(microNeedsOf(Game.load(defs, g.save()).game, 'player')).toEqual({ 'care-kit.focus': 23 });
});

describe('health bug fixes', () => {
  it('therapy and flow conditions last hours, not days', () => {
    const g = start();
    g.emit('stats.set', { who: 'player', values: { money: 500 } });
    expect(attendTherapySession(g, 'player', { style: 'affirming' }).ok).toBe(true);
    expect(hours(g, 'grounded-mind')).toBeLessThanOrEqual(6);
    expect(hours(g, 'gender-euphoria')).toBeLessThanOrEqual(4);
    expect(hours(g, 'grounded-mind')).toBeGreaterThan(5);
  });

  it('custom mental conditions count everywhere the built-in ones do', () => {
    const g = start();
    addCustomMedicalDef(g, {
      kind: 'condition',
      def: {
        id: 'misophonia',
        label: 'Misophonia',
        category: 'neurodivergent',
        summary: 'Certain sounds are unbearable.',
        careTips: 'Earplugs and quiet.',
        triggerKind: 'crowds',
        flareMoodPenalty: 8,
      },
    });
    expect(mentalAndNeuroConditionIds(g)).toEqual(expect.arrayContaining(['autism', 'adhd', 'ptsd', 'misophonia']));
    expect(toggleChronicCondition(g, 'player', 'misophonia', true).ok).toBe(true);
    expect(mindWellbeingReport(g, 'player').activeMentalIds).toContain('misophonia');
    g.emit('stats.set', { who: 'player', values: { money: 500 } });
    g.emit('chronic.update', {
      who: 'player',
      map: { ...chronicHealthOf(g, 'player'), misophonia: { ...chronicHealthOf(g, 'player').misophonia!, flare: 90 } },
    });
    attendTherapySession(g, 'player', { style: 'cbt' });
    expect(chronicHealthOf(g, 'player').misophonia!.flare).toBeLessThan(90);
  });

  it("a custom condition's flare applies its mood, drains and time effects", () => {
    const g = start();
    addCustomMedicalDef(g, {
      kind: 'condition',
      def: {
        id: 'migraine-x',
        label: 'Cluster headaches',
        category: 'neurological',
        summary: 'Sudden severe headaches.',
        careTips: 'Dark room, oxygen.',
        triggerKind: 'sleep-debt',
        flareMoodPenalty: 12,
        flareDrains: { 'need.energy': 1.5 },
        flareMinutes: { Learning: 9 },
      },
    });
    toggleChronicCondition(g, 'player', 'migraine-x', true);
    const mood0 = g.derived('player', 'mood');
    g.emit('chronic.update', {
      who: 'player',
      map: { ...chronicHealthOf(g, 'player'), 'migraine-x': { ...chronicHealthOf(g, 'player')['migraine-x']!, flare: 95 } },
    });
    g.emit('stats.set', { who: 'player', values: { 'need.energy': 10 } });
    g.advance(60);
    expect(chronicHealthOf(g, 'player')['migraine-x']!.flaring).toBe(true);
    const fx = g.modifiersOf('player').find((m) => m.label === 'Cluster headaches flare');
    expect(fx).toMatchObject({ mood: -12, drains: { 'need.energy': 1.5 }, minutes: { Learning: 2 } });
    expect(g.derived('player', 'mood')).toBeLessThan(mood0);
    expect(chronicHealthReport(g, 'player').find((r) => r.def.id === 'migraine-x')!.status).toBe('flaring');
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });
});

describe('all 42 built-in conditions shape an ordinary day', () => {
  it('every condition has time and micro-need effects during a flare, shown in its summary', () => {
    expect(BUILTIN_CHRONIC_CONDITIONS).toHaveLength(42);
    for (const def of BUILTIN_CHRONIC_CONDITIONS) {
      expect(Object.keys(flareTimeMultipliers(def)).length, def.id).toBeGreaterThan(0);
      expect(Object.keys(flareMicroNeedMultipliers(def)).length, def.id).toBeGreaterThan(0);
      expect(flareTimeMultipliers(def).Work, def.id).toBeUndefined();
      const fx = describeConditionEffects(def);
      expect(fx.dayNote, def.id).toBe(CHRONIC_CATEGORY_PROFILES[def.category].note);
      expect(
        fx.flareChips.some((c) => /time$/.test(c.label)),
        def.id,
      ).toBe(true);
      expect(content.conditions.get(def.flareCondition.id)?.minutes, def.id).toEqual(flareTimeMultipliers(def));
    }
  });
});

describe('micro-needs', () => {
  it('activates only linked needs and preserves a legacy mind state and replay', () => {
    const g = start();
    expect(MICRO_NEED_IDS).toHaveLength(7);
    expect(microNeedsOf(g, 'player')).toEqual({});
    g.advance(60);
    expect(g.player.flags.microNeeds).toBeUndefined();
    toggleChronicCondition(g, 'player', 'adhd', true);
    g.setFlag('player', 'mindWellbeing', { executiveSpoons: 24, sensoryLoad: 18, socialBattery: 78 });
    expect(microNeedsOf(g, 'player')).toEqual({ 'dopamine-drive': 88, 'executive-spoons': 24 });
    tendMicroNeeds(g, 'player', { 'executive-spoons': 10 }, 'set');
    expect(mindWellbeingReport(g, 'player').state.executiveSpoons).toBe(10);
    expect(g.modifiersOf('player').some((m) => m.label === 'Low on spoons')).toBe(true);
    const option = g.options().find((o) => o.actionId === 'core-life.micro-care' && o.variant === 'executive-spoons')!;
    expect(g.perform(option.key).ok).toBe(true);
    expect(microNeedsOf(g, 'player')['executive-spoons']).toBeGreaterThan(10);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
    expect(microNeedsOf(Game.load(content, g.save()).game, 'player')).toEqual(microNeedsOf(g, 'player'));
  });

  it('uses the surroundings and flares when updating an active airway need', () => {
    const g = start();
    toggleChronicCondition(g, 'player', 'asthma', true);
    g.emit('move', { who: 'player', to: Object.values(g.world.places).find((p) => p.tags.includes('park'))!.id });
    g.setFlag(undefined, 'weather', { id: 'smog', label: 'Smog' });
    expect(environmentOf(g, 'player').levels.airQuality).toBeLessThan(55);
    const before = microNeedsHour(g, 'player')['airway-comfort']!;
    g.emit('chronic.update', { who: 'player', map: { asthma: { ...chronicHealthOf(g, 'player').asthma!, flare: 80 } } });
    expect(microNeedsHour(g, 'player')['airway-comfort']).toBeLessThan(before);
  });
  it('can be turned off in the medical rules', () => {
    const g = start();
    importMedicalRulesPack(g, { format: 'lifesim-medical-pack-v2', microNeeds: { enabled: false } });
    expect(medicalConfigOf(g).microNeeds).toBe(false);
    toggleChronicCondition(g, 'player', 'adhd', true);
    tendMicroNeeds(g, 'player', { 'executive-spoons': 5 }, 'set');
    expect(microNeedsOf(g, 'player')).toEqual({});
    expect(g.modifiersOf('player').some((m) => m.label === 'Thirsty')).toBe(false);
    expect(g.options().some((o) => o.actionId === 'core-life.micro-care')).toBe(false);
  });
});

describe('medical rules pack v2', () => {
  it('exports v2 with micro-needs and chronic conditions, and still reads v1', () => {
    const g = start();
    addCustomMedicalDef(g, {
      kind: 'condition',
      def: {
        id: 'pots',
        label: 'POTS',
        category: 'cardio',
        summary: 'Dizzy on standing.',
        careTips: 'Salt and fluids.',
        triggerKind: 'weather',
        flareMoodPenalty: 7,
        flareMinutes: { Travel: 1.4, Fitness: 50 },
        flareMicroNeeds: { hydration: 1.8, nonsense: 3 },
      },
    });
    const pack = exportMedicalRulesPack(g);
    expect(pack.format).toBe('lifesim-medical-pack-v2');
    expect(pack.microNeeds).toEqual({ enabled: true });
    expect(pack.chronicConditions![0]).toMatchObject({ id: 'pots', flareMinutes: { Travel: 1.4, Fitness: 2 }, flareMicroNeeds: { hydration: 1.8 } });

    const other = start(92);
    expect(importMedicalRulesPack(other, JSON.parse(JSON.stringify(pack))).ok).toBe(true);
    expect(chronicHealthReport(other, 'player').some((r) => r.def.id === 'pots')).toBe(true);

    const v1 = start(93);
    const legacy = { ...pack, format: 'lifesim-medical-pack-v1', chronicConditions: undefined, microNeeds: undefined };
    expect(importMedicalRulesPack(v1, legacy).ok).toBe(true);
    expect(chronicHealthReport(v1, 'player').some((r) => r.def.id === 'pots')).toBe(true);

    expect(importMedicalRulesPack(start(94), { format: 'something-else' }).ok).toBe(false);
  });
});
