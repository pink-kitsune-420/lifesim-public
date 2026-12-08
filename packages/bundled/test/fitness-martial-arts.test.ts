import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, type ModDefinition } from '@lifesim/engine';
import {
  BUILTIN_TRAINING_DISCIPLINES,
  BUNDLED_MODS,
  DEFAULT_MODS,
  attendTrainingClass,
  buyTrainingMembership,
  chronicHealthReport,
  hasActiveMembership,
  placeFurnitureInRoom,
  registerTrainingDiscipline,
  roomsOfPlace,
  runSparringSession,
  setDiabetesMode,
  takeBeltExam,
  toggleChronicCondition,
  trainDiscipline,
  trainingDisciplines,
  trainingReport,
  vitalsOf,
} from '../src';

const OFFLINE_MODS = DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue');
const { content } = loadMods(BUNDLED_MODS, OFFLINE_MODS);
const start = (seed = 401) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Kira', pronouns: 'she', age: 25 } });

describe('Fitness, Martial Arts Styles, Gyms, Dojos, Classes & Self-Training', () => {
  it('provides Iron & Lotus Dojo, upgraded Northgate Fitness rooms, and Harrow Bay Dojo with 2D spots', () => {
    const g = start(401);
    const dojo = g.place('eastfield.dojo');
    const gym = g.place('northgate.gym');
    expect(dojo.name).toBe('Iron & Lotus Dojo');
    expect(roomsOfPlace(dojo).map((r) => r.id)).toEqual(['tatami', 'bags', 'studio', 'locker']);
    expect(roomsOfPlace(gym).map((r) => r.id)).toEqual(['weights', 'cardio', 'studio', 'locker']);

    const townMod = loadMods(
      BUNDLED_MODS,
      OFFLINE_MODS.map((m) => (m === 'city' ? 'town' : m)),
    );
    const tg = Game.create(townMod.content, 'town.cottage', { seed: 402, player: { name: 'Kira', pronouns: 'she', age: 25 } });
    expect(tg.place('harbour.dojo').name).toBe('Harbourside Gym & Dojo');
  });

  it('supports Dojo memberships, live classes, light sparring, and formal Belt Grading Exams', () => {
    const g = start(403);
    g.emit('move', { who: 'player', to: 'eastfield.dojo' });
    // Advance to 08:30 so Iron & Lotus Dojo and morning Boxing class are open
    g.advance(60);
    expect(g.world.time % 1440).toBeGreaterThanOrEqual(hm(8));

    // Buy Dojo Membership -> waives drop-in fees
    expect(hasActiveMembership(g, 'player', 'dojo')).toBe(false);
    expect(buyTrainingMembership(g, 'player', 'dojo').ok).toBe(true);
    expect(hasActiveMembership(g, 'player', 'dojo')).toBe(true);

    // Join live Boxing class (+35% XP, free for member) + Light Sparring to reach Novice Boxer exam threshold (100 XP)
    const clRes = attendTrainingClass(g, 'player', 'class.boxing-fund');
    expect(clRes.ok).toBe(true);
    expect(clRes.xpGained).toBeGreaterThanOrEqual(44);

    // Rest/refill energy for sparring & belt exam
    g.addStats('player', { 'need.energy': 60 });
    const spar = runSparringSession(g, 'player', 'boxing');
    expect(spar.ok).toBe(true);
    expect(spar.xpGained).toBeGreaterThanOrEqual(52);

    const beforeExam = trainingReport(g, 'player').disciplines.find((d) => d.def.id === 'boxing')!;
    expect(beforeExam.readyForExam).toBe(true);

    g.addStats('player', { 'need.energy': 50 });
    const exam = takeBeltExam(g, 'player', 'boxing');
    expect(exam.ok).toBe(true);
    expect(exam.newRank?.label).toBe('Novice Boxer');
    expect(g.hasCondition('player', 'belt-promoted')).toBe(true);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('supports home self-training with buyable workout gear, blood glucose lowering, soreness, and yoga stress relief', () => {
    const g = start(404);
    const homeId = g.player.homeId!;
    g.emit('move', { who: 'player', to: homeId });

    // Enable Type 1 Diabetes & Chronic Pain to verify physiological tie-in
    setDiabetesMode(g, 'player', 'type1');
    toggleChronicCondition(g, 'player', 'chronic-pain', true);
    const v0 = vitalsOf(g, 'player');
    g.emit('vitals.update', { who: 'player', vitals: { ...v0, diabetes: { ...v0.diabetes, glucoseMgDl: 170 } } as any });

    // Place Standing Heavy Bag & Yoga Mat at home -> +30% XP home gear bonus
    g.give('player', 'home-heavy-bag', 1);
    g.give('player', 'home-yoga-mat', 1);
    placeFurnitureInRoom(g, 'player', homeId, 'home-heavy-bag', 'living');
    placeFurnitureInRoom(g, 'player', homeId, 'home-yoga-mat', 'living');
    expect(trainingReport(g, 'player').disciplines.find((d) => d.def.id === 'muay-thai')!.homeGearBonus).toBe(true);

    // Self-train Muay Thai at home -> lowers blood glucose & earns boosted XP
    const mt = trainDiscipline(g, 'player', 'muay-thai');
    expect(mt.ok).toBe(true);
    expect(mt.xpGained).toBeGreaterThanOrEqual(30);
    expect(vitalsOf(g, 'player').diabetes.glucoseMgDl).toBeLessThan(170);

    // Add muscle soreness + pain flare -> Flexibility & Yoga clears soreness and eases chronic pain
    g.addCondition('player', 'muscle-soreness', 8);
    g.addStats('player', { 'need.energy': 40 });
    const yoga = trainDiscipline(g, 'player', 'mobility');
    expect(yoga.ok).toBe(true);
    expect(g.hasCondition('player', 'muscle-soreness')).toBe(false);
    expect(chronicHealthReport(g, 'player').find((c) => c.def.id === 'chronic-pain')!.flare).toBe(0);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('allows third-party mods to register custom martial arts & fitness styles through the modular registry', () => {
    const wingChunMod: ModDefinition = {
      id: 'test-wing-chun',
      name: 'Wing Chun Mod',
      version: '0.1.0',
      requires: { 'core-life': '^0.3.0' },
      setup(api) {
        registerTrainingDiscipline(api, {
          id: 'wing-chun',
          label: 'Wing Chun',
          kind: 'martial-art',
          summary: 'Close-range centerline trapping, chi sao sensitivity, and rapid chain punches.',
          usesBeltExam: true,
          venues: ['dojo', 'home', 'park'],
          minutes: 45,
          energyCost: 14,
          hygieneCost: 20,
          hydrationCost: 12,
          proteinCost: 8,
          glucoseDrop: 16,
          ranks: [
            { label: 'Student', color: '#e5e7eb', xpRequired: 0, technique: 'Siu Nim Tao Form' },
            { label: 'Technician', color: '#2563eb', xpRequired: 100, technique: 'Chi Sao Sticky Hands' },
          ],
          soloLines: ['Centerline drills and fluid wooden-dummy angles sharpen your reflexes.'],
        });
      },
    };

    const loaded = loadMods([...BUNDLED_MODS, wingChunMod], [...OFFLINE_MODS, 'test-wing-chun']);
    const g = Game.create(loaded.content, 'city.new-in-town', { seed: 405, player: { name: 'Kira', pronouns: 'she', age: 25 } });
    expect(trainingDisciplines(g).length).toBe(BUILTIN_TRAINING_DISCIPLINES.length + 1);
    g.emit('move', { who: 'player', to: g.player.homeId! });
    expect(trainDiscipline(g, 'player', 'wing-chun').ok).toBe(true);
    expect(Game.replay(loaded.content, g.log).world).toEqual(g.world);
  });
});
