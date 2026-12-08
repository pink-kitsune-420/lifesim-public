import { describe, expect, it } from 'vitest';
import { Game, loadMods, type ModDefinition } from '@lifesim/engine';
import {
  BUILTIN_EXERCISES,
  BUNDLED_MODS,
  DEFAULT_MODS,
  PORTABLE_FITNESS_GEAR,
  availableEquipmentOf,
  checkExerciseAvailability,
  completeGuidedSet,
  deleteRoutine,
  duplicateRoutine,
  estimateRoutine,
  exerciseDef,
  exerciseRegistry,
  finishGuidedSession,
  fitnessRoutineStateOf,
  homeContainerId,
  performExerciseSets,
  placeFurnitureInRoom,
  registerExercise,
  runFullRoutine,
  saveRoutine,
  setDiabetesMode,
  skipGuidedStep,
  startGuidedSession,
  todaysScheduledRoutines,
  transferStorageItem,
  vitalsOf,
} from '../src';

const OFFLINE_MODS = DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue');
const { content } = loadMods(BUNDLED_MODS, OFFLINE_MODS);
const start = (seed = 501) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Kira', pronouns: 'she', age: 25 } });

describe('Modular Fitness Exercises, Portable Gear & Configurable Routines', () => {
  it('registers 28 built-in exercises, portable gear (jump rope, bands, kettlebell, foam roller) & detects Bag/Home Stash/Venue gear', () => {
    const g = start(501);
    const homeId = g.player.homeId!;
    g.emit('move', { who: 'player', to: homeId });

    expect(exerciseRegistry(g).length).toBe(BUILTIN_EXERCISES.length);
    for (const gear of PORTABLE_FITNESS_GEAR) {
      expect(g.content.items.has(gear.id)).toBe(true);
    }

    // Without a Jump Rope at home, Speed Jump Rope is locked -> once stored in Home Stash OR Bag, it unlocks automatically!
    const jumpDef = exerciseDef(g, 'ex.jump-rope')!;
    expect(checkExerciseAvailability(g, 'player', jumpDef).canDo).toBe(false);

    g.give('player', 'eq.jump-rope', 1);
    const stashId = homeContainerId(homeId, 'general');
    expect(transferStorageItem(g, 'player', 'person', stashId, 'eq.jump-rope', 1).ok).toBe(true);
    expect(availableEquipmentOf(g, 'player').ownedIds.has('eq.jump-rope')).toBe(true);
    expect(checkExerciseAvailability(g, 'player', jumpDef).canDo).toBe(true);

    // Perform configured Speed Jump Rope sets -> lowers blood glucose, logs workout & PR
    setDiabetesMode(g, 'player', 'type1');
    const v0 = vitalsOf(g, 'player');
    g.emit('vitals.update', { who: 'player', vitals: { ...v0, diabetes: { ...v0.diabetes, glucoseMgDl: 165 } } as any });

    const res = performExerciseSets(g, 'player', { exerciseId: 'ex.jump-rope', sets: 3, seconds: 120, restSec: 45 });
    expect(res.ok).toBe(true);
    expect(res.xpGained).toBeGreaterThan(15);
    expect(vitalsOf(g, 'player').diabetes.glucoseMgDl).toBeLessThan(165);
    expect(fitnessRoutineStateOf(g, 'player').records['ex.jump-rope']?.bestSeconds).toBe(120);

    // Foam roller clears muscle soreness & Rowing Machine unlocks rowing at home
    g.give('player', 'eq.foam-roller', 1);
    g.addCondition('player', 'muscle-soreness', 8);
    expect(performExerciseSets(g, 'player', { exerciseId: 'ex.foam-rolling', sets: 2, seconds: 150, restSec: 20 }).ok).toBe(true);
    expect(g.hasCondition('player', 'muscle-soreness')).toBe(false);

    g.give('player', 'home-rower', 1);
    placeFurnitureInRoom(g, 'player', homeId, 'home-rower', 'living');
    expect(checkExerciseAvailability(g, 'player', exerciseDef(g, 'ex.rowing-intervals')!).canDo).toBe(true);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('supports custom routine CRUD, weekly schedule, 1-click Run Full Routine, and Guided Set-by-Set sessions', () => {
    const g = start(502);
    const homeId = g.player.homeId!;
    g.emit('move', { who: 'player', to: homeId });

    // Day 0 is Monday -> starter routine scheduled for Mon/Wed/Fri shows up in todaysScheduledRoutines
    expect(todaysScheduledRoutines(g, 'player').some((r) => r.id === 'routine.morning-bw')).toBe(true);

    // Save custom routine, duplicate it, delete duplicate
    const saved = saveRoutine(g, 'player', {
      id: 'routine.custom-test',
      name: 'Living Room Core & Push',
      notes: 'Quick afternoon reset.',
      days: [0, 3],
      steps: [
        { exerciseId: 'ex.pushups', sets: 2, reps: 14, restSec: 45 },
        { exerciseId: 'ex.plank', sets: 2, seconds: 75, restSec: 30 },
      ],
    });
    expect(saved.ok).toBe(true);

    const dup = duplicateRoutine(g, 'player', 'routine.custom-test');
    expect(dup.ok).toBe(true);
    expect(deleteRoutine(g, 'player', dup.routine!.id).ok).toBe(true);

    const custom = fitnessRoutineStateOf(g, 'player').routines.find((r) => r.id === 'routine.custom-test')!;
    const est = estimateRoutine(g, 'player', custom);
    expect(est.totalSets).toBe(4);
    expect(est.blockedSteps.length).toBe(0);

    // Run Full Routine in 1 click
    const full = runFullRoutine(g, 'player', 'routine.custom-test');
    expect(full.ok).toBe(true);
    expect(full.setsCompleted).toBe(4);

    // Run Guided Set-by-Set session with live rep override + skip + auto-finish
    g.addStats('player', { 'need.energy': 50 });
    const started = startGuidedSession(g, 'player', { routineId: 'routine.custom-test' });
    expect(started.ok).toBe(true);
    expect(fitnessRoutineStateOf(g, 'player').activeSession?.stepIndex).toBe(0);

    const set1 = completeGuidedSet(g, 'player', { reps: 18 });
    expect(set1.ok).toBe(true);
    expect(set1.finished).toBe(false);
    expect(fitnessRoutineStateOf(g, 'player').records['ex.pushups']?.bestReps).toBe(18);

    const skipped = skipGuidedStep(g, 'player');
    expect(skipped.ok).toBe(true);
    expect(fitnessRoutineStateOf(g, 'player').activeSession?.stepIndex).toBe(1);

    const fin = finishGuidedSession(g, 'player');
    expect(fin.ok).toBe(true);
    expect(fitnessRoutineStateOf(g, 'player').activeSession).toBeNull();

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('allows third-party mods to register custom exercises through registerExercise', () => {
    const splitMod: ModDefinition = {
      id: 'test-split-squat',
      name: 'Split Squat Mod',
      version: '0.1.0',
      requires: { 'core-life': '^0.3.0' },
      setup(api) {
        registerExercise(api, {
          id: 'ex.bulgarian-split',
          label: 'Bulgarian Split Squats',
          disciplineId: 'strength',
          mode: 'reps',
          muscleGroups: ['legs', 'core'],
          summary: 'Single-leg rear-foot-elevated squats for balance and leg power.',
          venues: ['home', 'gym'],
          defaultSets: 3,
          defaultReps: 10,
          defaultRestSec: 60,
          supportsWeightKg: true,
          defaultWeightKg: 8,
          energyPerSet: 3.5,
          hygienePerSet: 5,
          hydrationPerSet: 3,
          proteinPerSet: 2.5,
          glucoseDropPerSet: 4.5,
          xpPerSet: 9,
        });
      },
    };
    const loaded = loadMods([...BUNDLED_MODS, splitMod], [...OFFLINE_MODS, 'test-split-squat']);
    const g = Game.create(loaded.content, 'city.new-in-town', { seed: 503, player: { name: 'Kira', pronouns: 'she', age: 25 } });
    g.emit('move', { who: 'player', to: g.player.homeId! });

    expect(exerciseRegistry(g).length).toBe(BUILTIN_EXERCISES.length + 1);
    const r = performExerciseSets(g, 'player', { exerciseId: 'ex.bulgarian-split', sets: 2, reps: 12, restSec: 60, weightKg: 10 });
    expect(r.ok).toBe(true);
    expect(Game.replay(loaded.content, g.log).world).toEqual(g.world);
  });
});
