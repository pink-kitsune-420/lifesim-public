// Universal, Modular Exercise Registry, Portable Fitness Gear, Configurable Routines,
// Guided Set-by-Set Workout Runner & Personal Records (PR) Tracker.
// 100% deterministic, event-sourced, replay-safe, and setting-free.
// Any mod can register new exercises via `registerExercise(api, def)`.

import { money, weekdayOf, type Game, type Id, type Json, type ModApi } from '@lifesim/engine';
import {
  applyBodyZoneTraining,
  bodyConditioningOf,
  bodyConditioningPerks,
  bodyZoneDef,
  zoneRecoveryOf,
  zonesForMuscleGroups,
  type BodyZoneId,
} from './body-conditioning';
import { containerContents, homeContainerId } from './carry';
import { ATTRIBUTES } from './character-state';
import { absorbNutrients, vitalsOf } from './food-health';
import { chronicHealthOf } from './health-conditions';
import {
  SCHEDULED_CLASSES,
  applyExercisePhysiologyGuards,
  attendTrainingClass,
  homeTrainingGearOf,
  placeVenueKind,
  trainingDisciplineDef,
  trainingReport,
  trainingStateOf,
  type TrainingState,
  type TrainingVenue,
} from './training';

export type ExerciseMode = 'reps' | 'timed';
export type MuscleGroup = 'legs' | 'chest' | 'back' | 'shoulders' | 'arms' | 'core' | 'cardio' | 'mobility' | 'striking' | 'grappling';

export const MUSCLE_GROUP_LABELS: Record<MuscleGroup, string> = {
  legs: 'Legs',
  chest: 'Chest',
  back: 'Back',
  shoulders: 'Shoulders',
  arms: 'Arms',
  core: 'Core',
  cardio: 'Cardio',
  mobility: 'Mobility',
  striking: 'Striking',
  grappling: 'Grappling',
};

export interface ExerciseDef {
  id: Id;
  label: string;
  disciplineId: Id;
  mode: ExerciseMode;
  muscleGroups: MuscleGroup[];
  /** Optional explicit anatomical primary movers (auto-inferred from muscleGroups if omitted). */
  primaryZones?: BodyZoneId[];
  /** Optional explicit anatomical synergistic stabilizers. */
  secondaryZones?: BodyZoneId[];
  summary: string;
  venues: TrainingVenue[];
  /** Equipment IDs that unlock this exercise at home/park (empty = bodyweight). */
  requiredGearAnyOf?: Id[];
  /** Optional gear IDs that grant +25% XP bonus when available. */
  bonusGearAnyOf?: Id[];
  /** Venues whose built-in equipment automatically satisfies `requiredGearAnyOf`. */
  venueProvides?: ('gym' | 'dojo')[];
  defaultSets: number;
  defaultReps?: number;
  defaultSeconds?: number;
  defaultRestSec: number;
  supportsWeightKg?: boolean;
  defaultWeightKg?: number;
  energyPerSet: number;
  hygienePerSet: number;
  hydrationPerSet: number;
  proteinPerSet: number;
  glucoseDropPerSet: number;
  xpPerSet: number;
  soothesSoreness?: boolean;
}

export interface PortableGearMeta {
  id: Id;
  label: string;
  price: number;
  size: 'tiny' | 'small' | 'medium';
  weightKg: number;
  description: string;
  /** The age it was first made in. */
  from: string;
}

export const PORTABLE_FITNESS_GEAR: readonly PortableGearMeta[] = [
  {
    id: 'eq.jump-rope',
    from: 'electric',
    label: 'Speed Jump Rope',
    price: 14,
    size: 'tiny',
    weightKg: 0.2,
    description: 'Ball-bearing speed rope for cardio conditioning, boxer skips, and double-unders anywhere.',
  },
  {
    id: 'eq.resistance-bands',
    from: 'digital',
    label: 'Resistance Band Set',
    price: 16,
    size: 'tiny',
    weightKg: 0.35,
    description: 'Light-to-heavy fabric & loop bands for pull-aparts, glute bridges, and home strength.',
  },
  {
    id: 'eq.kettlebell',
    from: 'steam',
    label: '12kg Cast-Iron Kettlebell',
    price: 38,
    size: 'medium',
    weightKg: 4.0,
    description: 'Powder-coated iron kettlebell for explosive swings, goblet squats, and overhead presses.',
  },
  {
    id: 'eq.ab-roller',
    from: 'digital',
    label: 'Core Ab Roller Wheel',
    price: 18,
    size: 'small',
    weightKg: 0.6,
    description: 'Dual-wheel core roller with knee pad for deep abdominal rollouts at home.',
  },
  {
    id: 'eq.foam-roller',
    from: 'digital',
    label: 'Deep-Tissue Foam Roller',
    price: 22,
    size: 'small',
    weightKg: 0.5,
    description: 'High-density recovery roller that melts away muscle soreness and tight hips.',
  },
  {
    id: 'eq.boxing-gloves',
    from: 'steam',
    label: 'Boxing Gloves & Hand Wraps',
    price: 42,
    size: 'small',
    weightKg: 0.85,
    description: '14oz padded leather gloves & cotton wraps — boosts heavy bag & striking workouts (+25% XP).',
  },
];

export const HOME_FITNESS_EQUIPMENT_IDS: readonly Id[] = [
  'home-yoga-mat',
  'home-dumbbells',
  'home-pullup-bar',
  'home-heavy-bag',
  'home-bench',
  'home-rower',
  'home-rings',
];

export const ALL_FITNESS_GEAR_LABELS: Record<string, string> = {
  'eq.jump-rope': 'Speed Jump Rope',
  'eq.resistance-bands': 'Resistance Band Set',
  'eq.kettlebell': '12kg Kettlebell',
  'eq.ab-roller': 'Ab Roller Wheel',
  'eq.foam-roller': 'Foam Roller',
  'eq.boxing-gloves': 'Boxing Gloves & Wraps',
  'home-yoga-mat': 'Cork Yoga Mat',
  'home-dumbbells': 'Adjustable Dumbbells',
  'home-pullup-bar': 'Doorway Pull-Up Bar',
  'home-heavy-bag': 'Standing Heavy Bag',
  'home-bench': 'Foldable Weight Bench',
  'home-rower': 'Compact Rowing Machine',
  'home-rings': 'Wooden Gymnastic Rings',
};

// ---- 28 Built-In Modular Exercises -------------------------------------------------------------

export const BUILTIN_EXERCISES: readonly ExerciseDef[] = [
  // Cardio & Jump Rope (6)
  {
    id: 'ex.jump-rope',
    label: 'Speed Jump Rope',
    disciplineId: 'cardio',
    mode: 'timed',
    muscleGroups: ['cardio', 'legs', 'shoulders'],
    summary: 'Light, springy jump-rope rounds building footwork rhythm and cardiovascular stamina.',
    venues: ['home', 'park', 'gym', 'dojo'],
    requiredGearAnyOf: ['eq.jump-rope'],
    venueProvides: ['gym', 'dojo'],
    defaultSets: 4,
    defaultSeconds: 120,
    defaultRestSec: 45,
    energyPerSet: 3.4,
    hygienePerSet: 6,
    hydrationPerSet: 4.5,
    proteinPerSet: 1.5,
    glucoseDropPerSet: 6,
    xpPerSet: 8.5,
  },
  {
    id: 'ex.double-unders',
    label: 'Boxer Skip & Double-Unders',
    disciplineId: 'cardio',
    mode: 'timed',
    muscleGroups: ['cardio', 'legs', 'core'],
    summary: 'High-tempo boxer skips and explosive double-unders for crisp athletic conditioning.',
    venues: ['home', 'park', 'gym', 'dojo'],
    requiredGearAnyOf: ['eq.jump-rope'],
    venueProvides: ['gym', 'dojo'],
    defaultSets: 4,
    defaultSeconds: 90,
    defaultRestSec: 60,
    energyPerSet: 4.2,
    hygienePerSet: 7,
    hydrationPerSet: 5,
    proteinPerSet: 1.8,
    glucoseDropPerSet: 7.5,
    xpPerSet: 10,
  },
  {
    id: 'ex.jumping-jacks',
    label: 'High Knees & Jumping Jacks',
    disciplineId: 'cardio',
    mode: 'timed',
    muscleGroups: ['cardio', 'legs'],
    summary: 'Zero-gear cardio warm-up bursts that get blood flowing anywhere in your flat.',
    venues: ['home', 'park', 'gym', 'dojo'],
    defaultSets: 3,
    defaultSeconds: 90,
    defaultRestSec: 45,
    energyPerSet: 2.8,
    hygienePerSet: 5,
    hydrationPerSet: 3.5,
    proteinPerSet: 1,
    glucoseDropPerSet: 4.5,
    xpPerSet: 6.5,
  },
  {
    id: 'ex.burpees',
    label: 'Burpee Conditioning Sets',
    disciplineId: 'cardio',
    mode: 'reps',
    muscleGroups: ['cardio', 'chest', 'legs', 'core'],
    summary: 'Full-body conditioning reps — brisk, intense, and surprisingly effective.',
    venues: ['home', 'park', 'gym', 'dojo'],
    defaultSets: 3,
    defaultReps: 12,
    defaultRestSec: 60,
    energyPerSet: 4.4,
    hygienePerSet: 7,
    hydrationPerSet: 4.5,
    proteinPerSet: 2,
    glucoseDropPerSet: 6.5,
    xpPerSet: 9,
  },
  {
    id: 'ex.rowing-intervals',
    label: 'Rowing Machine Intervals',
    disciplineId: 'cardio',
    mode: 'timed',
    muscleGroups: ['cardio', 'back', 'legs'],
    summary: 'Smooth, low-impact ergometer pulls combining leg drive, posture, and aerobic output.',
    venues: ['home', 'gym'],
    requiredGearAnyOf: ['home-rower'],
    venueProvides: ['gym'],
    defaultSets: 4,
    defaultSeconds: 180,
    defaultRestSec: 60,
    energyPerSet: 3.8,
    hygienePerSet: 6.5,
    hydrationPerSet: 4.8,
    proteinPerSet: 2,
    glucoseDropPerSet: 6.5,
    xpPerSet: 9.5,
  },
  {
    id: 'ex.tempo-run',
    label: 'Tempo Run / Sprints',
    disciplineId: 'cardio',
    mode: 'timed',
    muscleGroups: ['cardio', 'legs'],
    summary: 'Rhythmic outdoor strides or treadmill intervals building deep endurance.',
    venues: ['park', 'gym'],
    defaultSets: 3,
    defaultSeconds: 300,
    defaultRestSec: 60,
    energyPerSet: 4.5,
    hygienePerSet: 7.5,
    hydrationPerSet: 5.5,
    proteinPerSet: 2,
    glucoseDropPerSet: 8,
    xpPerSet: 10.5,
  },

  // Strength & Weights (7)
  {
    id: 'ex.db-squat',
    label: 'Dumbbell Goblet Squats',
    disciplineId: 'strength',
    mode: 'reps',
    muscleGroups: ['legs', 'core'],
    summary: 'Deep, balanced weighted squats building lower-body power and core stability.',
    venues: ['home', 'gym'],
    requiredGearAnyOf: ['home-dumbbells', 'eq.kettlebell'],
    venueProvides: ['gym'],
    defaultSets: 4,
    defaultReps: 10,
    defaultRestSec: 75,
    supportsWeightKg: true,
    defaultWeightKg: 12,
    energyPerSet: 3.8,
    hygienePerSet: 5.5,
    hydrationPerSet: 3.2,
    proteinPerSet: 2.8,
    glucoseDropPerSet: 4.5,
    xpPerSet: 9,
  },
  {
    id: 'ex.db-press',
    label: 'Dumbbell Bench / Floor Press',
    disciplineId: 'strength',
    mode: 'reps',
    muscleGroups: ['chest', 'shoulders', 'arms'],
    summary: 'Controlled horizontal presses for strong chest, triceps, and shoulder stability.',
    venues: ['home', 'gym'],
    requiredGearAnyOf: ['home-dumbbells'],
    bonusGearAnyOf: ['home-bench'],
    venueProvides: ['gym'],
    defaultSets: 4,
    defaultReps: 10,
    defaultRestSec: 75,
    supportsWeightKg: true,
    defaultWeightKg: 10,
    energyPerSet: 3.5,
    hygienePerSet: 5,
    hydrationPerSet: 2.8,
    proteinPerSet: 2.6,
    glucoseDropPerSet: 4,
    xpPerSet: 8.8,
  },
  {
    id: 'ex.db-row',
    label: 'Dumbbell Bent-Over Rows',
    disciplineId: 'strength',
    mode: 'reps',
    muscleGroups: ['back', 'arms'],
    summary: 'Crisp pulling rows strengthening upper back, lats, and everyday posture.',
    venues: ['home', 'gym'],
    requiredGearAnyOf: ['home-dumbbells', 'eq.kettlebell'],
    bonusGearAnyOf: ['home-bench'],
    venueProvides: ['gym'],
    defaultSets: 4,
    defaultReps: 10,
    defaultRestSec: 60,
    supportsWeightKg: true,
    defaultWeightKg: 10,
    energyPerSet: 3.4,
    hygienePerSet: 4.8,
    hydrationPerSet: 2.8,
    proteinPerSet: 2.6,
    glucoseDropPerSet: 4,
    xpPerSet: 8.6,
  },
  {
    id: 'ex.kb-swings',
    label: 'Kettlebell Swings',
    disciplineId: 'strength',
    mode: 'reps',
    muscleGroups: ['legs', 'back', 'core', 'cardio'],
    summary: 'Explosive hip-hinge kettlebell swings — posterior chain power and heart rate together.',
    venues: ['home', 'park', 'gym'],
    requiredGearAnyOf: ['eq.kettlebell'],
    venueProvides: ['gym'],
    defaultSets: 4,
    defaultReps: 15,
    defaultRestSec: 60,
    supportsWeightKg: true,
    defaultWeightKg: 12,
    energyPerSet: 4,
    hygienePerSet: 6,
    hydrationPerSet: 3.8,
    proteinPerSet: 2.5,
    glucoseDropPerSet: 5.5,
    xpPerSet: 9.5,
  },
  {
    id: 'ex.kb-press',
    label: 'Kettlebell Overhead Press',
    disciplineId: 'strength',
    mode: 'reps',
    muscleGroups: ['shoulders', 'arms', 'core'],
    summary: 'Strict single-arm overhead presses building rock-solid shoulders and bracing.',
    venues: ['home', 'park', 'gym'],
    requiredGearAnyOf: ['eq.kettlebell', 'home-dumbbells'],
    venueProvides: ['gym'],
    defaultSets: 3,
    defaultReps: 8,
    defaultRestSec: 75,
    supportsWeightKg: true,
    defaultWeightKg: 10,
    energyPerSet: 3.4,
    hygienePerSet: 4.5,
    hydrationPerSet: 2.5,
    proteinPerSet: 2.4,
    glucoseDropPerSet: 3.5,
    xpPerSet: 8.5,
  },
  {
    id: 'ex.band-strength',
    label: 'Resistance Band Pulls & Bridges',
    disciplineId: 'strength',
    mode: 'reps',
    muscleGroups: ['back', 'shoulders', 'legs'],
    summary: 'Joint-friendly banded pull-aparts, rows, and glute bridges — portable strength anywhere.',
    venues: ['home', 'park', 'gym', 'dojo'],
    requiredGearAnyOf: ['eq.resistance-bands'],
    venueProvides: ['gym'],
    defaultSets: 3,
    defaultReps: 15,
    defaultRestSec: 45,
    energyPerSet: 2.4,
    hygienePerSet: 3.5,
    hydrationPerSet: 2.2,
    proteinPerSet: 1.8,
    glucoseDropPerSet: 3,
    xpPerSet: 7.5,
  },
  {
    id: 'ex.barbell-compound',
    label: 'Barbell Squat & Deadlift Sets',
    disciplineId: 'strength',
    mode: 'reps',
    muscleGroups: ['legs', 'back', 'core'],
    summary: 'Heavy gym rack compound barbell lifts for maximum strength progression.',
    venues: ['gym'],
    venueProvides: ['gym'],
    defaultSets: 4,
    defaultReps: 6,
    defaultRestSec: 120,
    supportsWeightKg: true,
    defaultWeightKg: 40,
    energyPerSet: 4.6,
    hygienePerSet: 6,
    hydrationPerSet: 3.5,
    proteinPerSet: 3.4,
    glucoseDropPerSet: 5.5,
    xpPerSet: 11,
  },

  // Calisthenics & Core (6)
  {
    id: 'ex.pushups',
    label: 'Push-Ups',
    disciplineId: 'calisthenics',
    mode: 'reps',
    muscleGroups: ['chest', 'shoulders', 'arms', 'core'],
    summary: 'Classic crisp bodyweight push-ups — zero equipment, scalable anywhere.',
    venues: ['home', 'park', 'gym', 'dojo'],
    bonusGearAnyOf: ['home-yoga-mat'],
    defaultSets: 3,
    defaultReps: 12,
    defaultRestSec: 60,
    energyPerSet: 2.8,
    hygienePerSet: 4.5,
    hydrationPerSet: 2.5,
    proteinPerSet: 2,
    glucoseDropPerSet: 3.5,
    xpPerSet: 7.5,
  },
  {
    id: 'ex.pullups',
    label: 'Pull-Ups & Chin-Ups',
    disciplineId: 'calisthenics',
    mode: 'reps',
    muscleGroups: ['back', 'arms', 'core'],
    summary: 'Strict bar pull-ups building strong lats, grip, and effortless upper-body control.',
    venues: ['home', 'park', 'gym'],
    requiredGearAnyOf: ['home-pullup-bar', 'home-rings'],
    venueProvides: ['gym'],
    defaultSets: 3,
    defaultReps: 8,
    defaultRestSec: 75,
    energyPerSet: 3.6,
    hygienePerSet: 5,
    hydrationPerSet: 2.8,
    proteinPerSet: 2.5,
    glucoseDropPerSet: 4,
    xpPerSet: 9.5,
  },
  {
    id: 'ex.bw-squats',
    label: 'Bodyweight Squats & Lunges',
    disciplineId: 'calisthenics',
    mode: 'reps',
    muscleGroups: ['legs', 'core'],
    summary: 'Smooth, deep bodyweight squats and alternating lunges for agile leg endurance.',
    venues: ['home', 'park', 'gym', 'dojo'],
    defaultSets: 3,
    defaultReps: 16,
    defaultRestSec: 45,
    energyPerSet: 2.8,
    hygienePerSet: 4.5,
    hydrationPerSet: 2.6,
    proteinPerSet: 1.8,
    glucoseDropPerSet: 4,
    xpPerSet: 7.2,
  },
  {
    id: 'ex.plank',
    label: 'Plank & Hollow Hold',
    disciplineId: 'calisthenics',
    mode: 'timed',
    muscleGroups: ['core', 'shoulders'],
    summary: 'Isometric core bracing holds for spine stability, posture, and martial arts balance.',
    venues: ['home', 'park', 'gym', 'dojo'],
    bonusGearAnyOf: ['home-yoga-mat'],
    defaultSets: 3,
    defaultSeconds: 60,
    defaultRestSec: 45,
    energyPerSet: 2.2,
    hygienePerSet: 3.5,
    hydrationPerSet: 2,
    proteinPerSet: 1.5,
    glucoseDropPerSet: 2.5,
    xpPerSet: 7,
  },
  {
    id: 'ex.ab-rollout',
    label: 'Ab Roller Rollouts',
    disciplineId: 'calisthenics',
    mode: 'reps',
    muscleGroups: ['core', 'shoulders', 'back'],
    summary: 'Controlled wheel rollouts targeting deep anti-extension core strength.',
    venues: ['home', 'gym'],
    requiredGearAnyOf: ['eq.ab-roller'],
    bonusGearAnyOf: ['home-yoga-mat'],
    venueProvides: ['gym'],
    defaultSets: 3,
    defaultReps: 10,
    defaultRestSec: 60,
    energyPerSet: 3,
    hygienePerSet: 4,
    hydrationPerSet: 2.2,
    proteinPerSet: 2,
    glucoseDropPerSet: 3,
    xpPerSet: 8.8,
  },
  {
    id: 'ex.ring-rows',
    label: 'Gymnastic Ring Rows & Dips',
    disciplineId: 'calisthenics',
    mode: 'reps',
    muscleGroups: ['back', 'chest', 'arms', 'core'],
    summary: 'Suspended ring strength sets demanding crisp stabilizer control on every rep.',
    venues: ['home', 'park', 'gym'],
    requiredGearAnyOf: ['home-rings', 'home-pullup-bar'],
    venueProvides: ['gym'],
    defaultSets: 3,
    defaultReps: 10,
    defaultRestSec: 75,
    energyPerSet: 3.6,
    hygienePerSet: 5,
    hydrationPerSet: 2.8,
    proteinPerSet: 2.4,
    glucoseDropPerSet: 4,
    xpPerSet: 9.5,
  },

  // Mobility, Yoga & Recovery (4)
  {
    id: 'ex.sun-salutation',
    label: 'Sun Salutation Yoga Flow',
    disciplineId: 'mobility',
    mode: 'timed',
    muscleGroups: ['mobility', 'core', 'back'],
    summary: 'Breath-synced flowing yoga sequences opening shoulders, hamstrings, and spine.',
    venues: ['home', 'park', 'gym', 'dojo'],
    bonusGearAnyOf: ['home-yoga-mat'],
    defaultSets: 2,
    defaultSeconds: 240,
    defaultRestSec: 30,
    energyPerSet: 1.6,
    hygienePerSet: 2.5,
    hydrationPerSet: 2,
    proteinPerSet: 0.8,
    glucoseDropPerSet: 3,
    xpPerSet: 9,
    soothesSoreness: true,
  },
  {
    id: 'ex.hip-stretch',
    label: 'Deep Hip & Hamstring Stretch',
    disciplineId: 'mobility',
    mode: 'timed',
    muscleGroups: ['mobility', 'legs'],
    summary: 'Unrushed floor stretches releasing tight hip flexors, hamstrings, and lower back.',
    venues: ['home', 'park', 'gym', 'dojo'],
    bonusGearAnyOf: ['home-yoga-mat'],
    defaultSets: 2,
    defaultSeconds: 180,
    defaultRestSec: 20,
    energyPerSet: 1.2,
    hygienePerSet: 1.5,
    hydrationPerSet: 1.5,
    proteinPerSet: 0.5,
    glucoseDropPerSet: 2,
    xpPerSet: 8,
    soothesSoreness: true,
  },
  {
    id: 'ex.shoulder-mobility',
    label: 'Thoracic & Shoulder Mobility',
    disciplineId: 'mobility',
    mode: 'timed',
    muscleGroups: ['mobility', 'shoulders', 'back'],
    summary: 'Desk-posture reset opening tight chest, neck, and upper-back joints.',
    venues: ['home', 'park', 'gym', 'dojo'],
    bonusGearAnyOf: ['eq.resistance-bands', 'home-yoga-mat'],
    defaultSets: 2,
    defaultSeconds: 150,
    defaultRestSec: 20,
    energyPerSet: 1,
    hygienePerSet: 1.5,
    hydrationPerSet: 1.5,
    proteinPerSet: 0.5,
    glucoseDropPerSet: 1.5,
    xpPerSet: 7.5,
    soothesSoreness: true,
  },
  {
    id: 'ex.foam-rolling',
    label: 'Foam Rolling Recovery',
    disciplineId: 'mobility',
    mode: 'timed',
    muscleGroups: ['mobility', 'legs', 'back'],
    summary: 'Slow myofascial release across quads, calves, and upper back — clears muscle soreness fast.',
    venues: ['home', 'gym', 'dojo'],
    requiredGearAnyOf: ['eq.foam-roller'],
    venueProvides: ['gym', 'dojo'],
    defaultSets: 2,
    defaultSeconds: 180,
    defaultRestSec: 20,
    energyPerSet: 1,
    hygienePerSet: 1.5,
    hydrationPerSet: 1.5,
    proteinPerSet: 0.5,
    glucoseDropPerSet: 1.5,
    xpPerSet: 8.5,
    soothesSoreness: true,
  },

  // Martial Arts Solo & Bag Drills (5)
  {
    id: 'ex.shadowboxing',
    label: 'Shadowboxing Rounds',
    disciplineId: 'boxing',
    mode: 'timed',
    muscleGroups: ['striking', 'cardio', 'shoulders'],
    summary: 'Three-minute mirror or open-floor rounds sharpening jabs, slips, and clean footwork.',
    venues: ['home', 'park', 'gym', 'dojo'],
    defaultSets: 3,
    defaultSeconds: 180,
    defaultRestSec: 60,
    energyPerSet: 3.6,
    hygienePerSet: 6,
    hydrationPerSet: 4,
    proteinPerSet: 1.8,
    glucoseDropPerSet: 5.5,
    xpPerSet: 9,
  },
  {
    id: 'ex.heavy-bag',
    label: 'Heavy Bag Power Combos',
    disciplineId: 'boxing',
    mode: 'timed',
    muscleGroups: ['striking', 'cardio', 'arms', 'core'],
    summary: 'Crisp boxing and kickboxing combinations on the heavy bag — huge stress release.',
    venues: ['home', 'dojo', 'gym'],
    requiredGearAnyOf: ['home-heavy-bag'],
    bonusGearAnyOf: ['eq.boxing-gloves'],
    venueProvides: ['dojo'],
    defaultSets: 4,
    defaultSeconds: 180,
    defaultRestSec: 60,
    energyPerSet: 4.4,
    hygienePerSet: 7.5,
    hydrationPerSet: 4.8,
    proteinPerSet: 2.5,
    glucoseDropPerSet: 6.5,
    xpPerSet: 10.5,
  },
  {
    id: 'ex.thai-kicks',
    label: 'Muay Thai Kicks & Teep Drills',
    disciplineId: 'muay-thai',
    mode: 'timed',
    muscleGroups: ['striking', 'legs', 'core', 'cardio'],
    summary: 'Rhythmic push kicks, hip-turned roundhouses, and balance checks.',
    venues: ['home', 'park', 'dojo', 'gym'],
    bonusGearAnyOf: ['home-heavy-bag', 'eq.boxing-gloves'],
    defaultSets: 3,
    defaultSeconds: 180,
    defaultRestSec: 60,
    energyPerSet: 4.2,
    hygienePerSet: 7,
    hydrationPerSet: 4.5,
    proteinPerSet: 2.2,
    glucoseDropPerSet: 6,
    xpPerSet: 9.8,
  },
  {
    id: 'ex.kata-forms',
    label: 'Kata & Poomsae Form Practice',
    disciplineId: 'karate',
    mode: 'timed',
    muscleGroups: ['striking', 'mobility', 'legs'],
    summary: 'Focused traditional martial arts forms refining stance, snap, and calm breathing.',
    venues: ['home', 'park', 'dojo'],
    defaultSets: 3,
    defaultSeconds: 180,
    defaultRestSec: 45,
    energyPerSet: 3,
    hygienePerSet: 4.5,
    hydrationPerSet: 3,
    proteinPerSet: 1.5,
    glucoseDropPerSet: 4.5,
    xpPerSet: 9,
    soothesSoreness: true,
  },
  {
    id: 'ex.grappling-solo',
    label: 'BJJ Shrimps & Judo Ukemi Drills',
    disciplineId: 'bjj',
    mode: 'timed',
    muscleGroups: ['grappling', 'core', 'mobility'],
    summary: 'Mat mobility: hip escapes, bridges, technical stand-ups, and clean breakfalls.',
    venues: ['home', 'dojo'],
    bonusGearAnyOf: ['home-yoga-mat'],
    defaultSets: 3,
    defaultSeconds: 180,
    defaultRestSec: 45,
    energyPerSet: 3.4,
    hygienePerSet: 5.5,
    hydrationPerSet: 3.5,
    proteinPerSet: 2,
    glucoseDropPerSet: 5,
    xpPerSet: 9.5,
  },

  // Targeted Isolation & Posterior Chain (10) — ensures every anatomical muscle group can be deliberately trained!
  {
    id: 'ex.bicep-curls',
    label: 'Bicep Curls (Dumbbell / Band)',
    disciplineId: 'strength',
    mode: 'reps',
    muscleGroups: ['arms'],
    primaryZones: ['biceps'],
    secondaryZones: ['forearms'],
    summary: 'Controlled elbow flexion curls isolating the biceps and forearm flexors.',
    venues: ['home', 'gym', 'park'],
    requiredGearAnyOf: ['home-dumbbells', 'eq.resistance-bands', 'eq.kettlebell'],
    venueProvides: ['gym'],
    defaultSets: 3,
    defaultReps: 12,
    defaultRestSec: 45,
    supportsWeightKg: true,
    defaultWeightKg: 8,
    energyPerSet: 2.2,
    hygienePerSet: 2.5,
    hydrationPerSet: 2,
    proteinPerSet: 2.5,
    glucoseDropPerSet: 3,
    xpPerSet: 7.5,
  },
  {
    id: 'ex.tricep-dips',
    label: 'Bench / Chair Tricep Dips',
    disciplineId: 'calisthenics',
    mode: 'reps',
    muscleGroups: ['arms', 'chest', 'shoulders'],
    primaryZones: ['triceps'],
    secondaryZones: ['chest', 'shoulders'],
    summary: 'Strict bodyweight dips targeting the back of the arms and pressing lockout strength.',
    venues: ['home', 'park', 'gym', 'dojo'],
    bonusGearAnyOf: ['home-bench', 'home-rings'],
    defaultSets: 3,
    defaultReps: 12,
    defaultRestSec: 45,
    energyPerSet: 2.5,
    hygienePerSet: 3,
    hydrationPerSet: 2.2,
    proteinPerSet: 2.5,
    glucoseDropPerSet: 3.2,
    xpPerSet: 7.5,
  },
  {
    id: 'ex.overhead-tricep',
    label: 'Overhead Tricep Extensions',
    disciplineId: 'strength',
    mode: 'reps',
    muscleGroups: ['arms', 'shoulders'],
    primaryZones: ['triceps'],
    secondaryZones: ['shoulders', 'abs'],
    summary: 'Deep long-head tricep stretch and crisp overhead lockout with dumbbell, kettlebell, or band.',
    venues: ['home', 'gym', 'park'],
    requiredGearAnyOf: ['home-dumbbells', 'eq.kettlebell', 'eq.resistance-bands'],
    venueProvides: ['gym'],
    defaultSets: 3,
    defaultReps: 12,
    defaultRestSec: 45,
    supportsWeightKg: true,
    defaultWeightKg: 8,
    energyPerSet: 2.1,
    hygienePerSet: 2.4,
    hydrationPerSet: 2,
    proteinPerSet: 2.4,
    glucoseDropPerSet: 3,
    xpPerSet: 7.5,
  },
  {
    id: 'ex.lateral-raises',
    label: 'Shoulder Lateral & Band Raises',
    disciplineId: 'strength',
    mode: 'reps',
    muscleGroups: ['shoulders'],
    primaryZones: ['shoulders'],
    secondaryZones: ['upper-back', 'forearms'],
    summary: 'Strict side raises sculpting lateral delts and overhead shoulder endurance.',
    venues: ['home', 'gym', 'park'],
    requiredGearAnyOf: ['home-dumbbells', 'eq.resistance-bands'],
    venueProvides: ['gym'],
    defaultSets: 3,
    defaultReps: 14,
    defaultRestSec: 40,
    supportsWeightKg: true,
    defaultWeightKg: 5,
    energyPerSet: 2.0,
    hygienePerSet: 2.2,
    hydrationPerSet: 2,
    proteinPerSet: 2.2,
    glucoseDropPerSet: 2.8,
    xpPerSet: 7.5,
  },
  {
    id: 'ex.dead-hang',
    label: 'Dead Hang & Grip Hold',
    disciplineId: 'calisthenics',
    mode: 'timed',
    muscleGroups: ['arms', 'back', 'mobility'],
    primaryZones: ['forearms'],
    secondaryZones: ['upper-back', 'mobility'],
    summary: 'Bar hangs or heavy towel grip holds building iron forearms and decompressing the spine.',
    venues: ['home', 'park', 'gym', 'dojo'],
    requiredGearAnyOf: ['home-pullup-bar', 'home-rings', 'eq.kettlebell'],
    venueProvides: ['gym', 'dojo'],
    defaultSets: 3,
    defaultSeconds: 45,
    defaultRestSec: 45,
    energyPerSet: 2.0,
    hygienePerSet: 2.0,
    hydrationPerSet: 1.8,
    proteinPerSet: 2,
    glucoseDropPerSet: 2.5,
    xpPerSet: 7.5,
  },
  {
    id: 'ex.glute-bridges',
    label: 'Glute Bridges & Hip Thrusts',
    disciplineId: 'calisthenics',
    mode: 'reps',
    muscleGroups: ['legs', 'core'],
    primaryZones: ['glutes'],
    secondaryZones: ['hamstrings', 'lower-back'],
    summary: 'Strong hip-extension bridges firing up the glutes and stabilizing the pelvis anywhere.',
    venues: ['home', 'park', 'gym', 'dojo'],
    bonusGearAnyOf: ['eq.resistance-bands', 'home-dumbbells', 'home-bench'],
    defaultSets: 3,
    defaultReps: 16,
    defaultRestSec: 45,
    supportsWeightKg: true,
    defaultWeightKg: 10,
    energyPerSet: 2.5,
    hygienePerSet: 2.8,
    hydrationPerSet: 2.4,
    proteinPerSet: 2.8,
    glucoseDropPerSet: 3.8,
    xpPerSet: 8,
  },
  {
    id: 'ex.rdl-hinge',
    label: 'Romanian Deadlift / Single-Leg Hinge',
    disciplineId: 'strength',
    mode: 'reps',
    muscleGroups: ['legs', 'back'],
    primaryZones: ['hamstrings', 'glutes'],
    secondaryZones: ['lower-back', 'forearms'],
    summary: 'Slow hip-hinge stretch targeting hamstrings, glutes, and posterior-chain balance.',
    venues: ['home', 'park', 'gym', 'dojo'],
    bonusGearAnyOf: ['home-dumbbells', 'eq.kettlebell', 'eq.resistance-bands'],
    defaultSets: 3,
    defaultReps: 12,
    defaultRestSec: 55,
    supportsWeightKg: true,
    defaultWeightKg: 14,
    energyPerSet: 3.1,
    hygienePerSet: 3.5,
    hydrationPerSet: 3,
    proteinPerSet: 3.5,
    glucoseDropPerSet: 4.5,
    xpPerSet: 9,
  },
  {
    id: 'ex.calf-raises',
    label: 'Standing Calf Raises',
    disciplineId: 'calisthenics',
    mode: 'reps',
    muscleGroups: ['legs'],
    primaryZones: ['calves'],
    secondaryZones: ['mobility'],
    summary: 'Full-range heel raises building springy ankles, walking endurance, and boxing footwork.',
    venues: ['home', 'park', 'gym', 'dojo'],
    bonusGearAnyOf: ['home-dumbbells', 'eq.kettlebell'],
    defaultSets: 3,
    defaultReps: 20,
    defaultRestSec: 35,
    supportsWeightKg: true,
    defaultWeightKg: 8,
    energyPerSet: 1.8,
    hygienePerSet: 2.0,
    hydrationPerSet: 1.8,
    proteinPerSet: 2,
    glucoseDropPerSet: 2.5,
    xpPerSet: 7,
  },
  {
    id: 'ex.superman-back',
    label: 'Bird-Dog & Back Extensions',
    disciplineId: 'calisthenics',
    mode: 'reps',
    muscleGroups: ['back', 'core'],
    primaryZones: ['lower-back'],
    secondaryZones: ['glutes', 'abs', 'mobility'],
    summary: 'Spine-friendly posterior extensions strengthening the lower back for all-day posture.',
    venues: ['home', 'park', 'gym', 'dojo'],
    bonusGearAnyOf: ['home-yoga-mat'],
    defaultSets: 3,
    defaultReps: 14,
    defaultRestSec: 35,
    energyPerSet: 1.9,
    hygienePerSet: 2.0,
    hydrationPerSet: 1.8,
    proteinPerSet: 2,
    glucoseDropPerSet: 2.5,
    xpPerSet: 7.5,
  },
  {
    id: 'ex.russian-twists',
    label: 'Oblique Twists & Leg Raises',
    disciplineId: 'calisthenics',
    mode: 'reps',
    muscleGroups: ['core'],
    primaryZones: ['abs'],
    secondaryZones: ['lower-back'],
    summary: 'Rotational core control and lower-ab raises sharpening posture and striking torque.',
    venues: ['home', 'park', 'gym', 'dojo'],
    bonusGearAnyOf: ['home-yoga-mat', 'eq.kettlebell'],
    defaultSets: 3,
    defaultReps: 16,
    defaultRestSec: 40,
    energyPerSet: 2.4,
    hygienePerSet: 3.0,
    hydrationPerSet: 2.2,
    proteinPerSet: 2.2,
    glucoseDropPerSet: 3.2,
    xpPerSet: 8,
  },
];

/** Exact primary/secondary anatomical biomechanics for all built-in compound & martial exercises. */
const BUILTIN_EXERCISE_BIOMECHANICS: Record<string, { primary: BodyZoneId[]; secondary: BodyZoneId[] }> = {
  'ex.jump-rope': { primary: ['calves', 'cardio'], secondary: ['shoulders', 'forearms'] },
  'ex.double-unders': { primary: ['calves', 'cardio'], secondary: ['quads', 'shoulders', 'abs'] },
  'ex.jumping-jacks': { primary: ['cardio', 'calves'], secondary: ['shoulders', 'quads'] },
  'ex.burpees': { primary: ['cardio', 'quads', 'chest'], secondary: ['shoulders', 'triceps', 'abs'] },
  'ex.rowing-intervals': { primary: ['cardio', 'upper-back', 'quads'], secondary: ['hamstrings', 'biceps', 'forearms', 'lower-back'] },
  'ex.tempo-run': { primary: ['cardio', 'quads', 'calves'], secondary: ['glutes', 'hamstrings'] },
  'ex.db-squat': { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'abs', 'lower-back'] },
  'ex.db-press': { primary: ['chest', 'triceps'], secondary: ['shoulders'] },
  'ex.db-row': { primary: ['upper-back'], secondary: ['biceps', 'forearms', 'lower-back'] },
  'ex.kb-swings': { primary: ['glutes', 'hamstrings'], secondary: ['lower-back', 'forearms', 'cardio'] },
  'ex.kb-press': { primary: ['shoulders', 'triceps'], secondary: ['abs', 'upper-back'] },
  'ex.band-strength': { primary: ['upper-back', 'shoulders'], secondary: ['glutes', 'biceps'] },
  'ex.barbell-compound': { primary: ['quads', 'glutes', 'hamstrings', 'lower-back'], secondary: ['upper-back', 'forearms', 'abs'] },
  'ex.pushups': { primary: ['chest'], secondary: ['triceps', 'shoulders', 'abs'] },
  'ex.pullups': { primary: ['upper-back'], secondary: ['biceps', 'forearms', 'abs'] },
  'ex.bw-squats': { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'calves', 'abs'] },
  'ex.plank': { primary: ['abs'], secondary: ['lower-back', 'shoulders'] },
  'ex.ab-rollout': { primary: ['abs'], secondary: ['shoulders', 'lower-back', 'upper-back'] },
  'ex.ring-rows': { primary: ['upper-back'], secondary: ['biceps', 'forearms', 'abs'] },
  'ex.sun-salutation': { primary: ['mobility'], secondary: ['hamstrings', 'shoulders', 'lower-back'] },
  'ex.hip-stretch': { primary: ['mobility'], secondary: ['glutes', 'hamstrings', 'lower-back'] },
  'ex.shoulder-mobility': { primary: ['mobility'], secondary: ['shoulders', 'upper-back'] },
  'ex.foam-rolling': { primary: ['mobility'], secondary: ['quads', 'hamstrings', 'upper-back', 'calves'] },
  'ex.shadowboxing': { primary: ['cardio', 'shoulders'], secondary: ['triceps', 'abs', 'calves'] },
  'ex.heavy-bag': { primary: ['shoulders', 'triceps', 'cardio'], secondary: ['chest', 'abs', 'forearms', 'calves'] },
  'ex.thai-kicks': { primary: ['glutes', 'quads', 'calves'], secondary: ['hamstrings', 'abs', 'cardio', 'mobility'] },
  'ex.kata-forms': { primary: ['mobility', 'quads'], secondary: ['abs', 'shoulders'] },
  'ex.grappling-solo': { primary: ['abs', 'glutes', 'mobility'], secondary: ['upper-back', 'forearms', 'lower-back'] },
};

/** Resolve exact primary & secondary anatomical zones for any built-in or modded exercise. */
export function exerciseTargetZones(def: ExerciseDef): { primary: BodyZoneId[]; secondary: BodyZoneId[] } {
  if (def.primaryZones && def.primaryZones.length > 0) {
    return { primary: [...def.primaryZones], secondary: [...(def.secondaryZones ?? [])] };
  }
  const bio = BUILTIN_EXERCISE_BIOMECHANICS[def.id];
  if (bio) return { primary: [...bio.primary], secondary: [...bio.secondary] };
  return zonesForMuscleGroups(def.muscleGroups);
}

/** Epley estimated 1-Rep Max (kg) for weighted strength exercises. */
export function estimatedOneRepMax(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return Math.round(weightKg * 10) / 10;
  return Math.round(weightKg * (1 + Math.min(30, reps) / 30) * 10) / 10;
}

export interface ProgressiveOverloadHint {
  est1RmKg?: number;
  suggestion: string;
  soreWarning?: string;
  nextWeightKg?: number;
  nextReps?: number;
  nextSeconds?: number;
}

/** Compute an encouraging next-session progressive overload & recovery hint for an exercise. */
export function progressiveOverloadHint(game: Game, who: Id, def: ExerciseDef): ProgressiveOverloadHint {
  const rst = fitnessRoutineStateOf(game, who);
  const pr = rst.records[def.id];
  const zones = exerciseTargetZones(def);
  const cond = bodyConditioningOf(game, who);
  const rawInjuries = (
    game.world.characters[who]?.flags.medicalState as { injuries?: Record<string, { defId: Id; healProgress: number }> } | undefined
  )?.injuries;
  const injuredPrimary = zones.primary.find((z) => !!rawInjuries?.[z]);
  const sorePrimary = zones.primary.find((z) => zoneRecoveryOf(cond[z]?.fatigue ?? 0) === 'sore');
  const soreLabel = sorePrimary ? (bodyZoneDef(game, sorePrimary)?.shortLabel ?? sorePrimary) : undefined;
  const injuredLabel = injuredPrimary ? (bodyZoneDef(game, injuredPrimary)?.shortLabel ?? injuredPrimary) : undefined;
  const soreWarning =
    injuredLabel && !def.soothesSoreness
      ? `${injuredLabel} is injured (${Math.round(rawInjuries![injuredPrimary!]!.healProgress)}% healed) — rest/rehab or train another area`
      : soreLabel && !def.soothesSoreness
        ? `${soreLabel} is sore — light recovery set or pick a Fresh muscle`
        : undefined;

  if (!pr) {
    const firstTarget =
      def.mode === 'timed'
        ? `${def.defaultSets}×${def.defaultSeconds ?? 60}s baseline`
        : `${def.defaultSets}×${def.defaultReps ?? 10}${def.supportsWeightKg && def.defaultWeightKg ? ` @ ${def.defaultWeightKg}kg` : ''} baseline`;
    return { suggestion: `Start with ${firstTarget}`, soreWarning };
  }

  if (def.supportsWeightKg && pr.bestWeightKg && pr.bestReps) {
    const est1RmKg = estimatedOneRepMax(pr.bestWeightKg, pr.bestReps);
    if (pr.bestReps >= (def.defaultReps ?? 10) + 2) {
      const nextWeightKg = Math.min(200, pr.bestWeightKg + 2);
      return {
        est1RmKg,
        nextWeightKg,
        suggestion: `Est. 1RM ${est1RmKg}kg · Try ${nextWeightKg}kg today!`,
        soreWarning,
      };
    }
    const nextReps = Math.min(50, pr.bestReps + 1);
    return {
      est1RmKg,
      nextReps,
      suggestion: `Est. 1RM ${est1RmKg}kg · Aim for ${nextReps} reps @ ${pr.bestWeightKg}kg`,
      soreWarning,
    };
  }

  if (def.mode === 'reps' && pr.bestReps) {
    const nextReps = Math.min(100, pr.bestReps + 2);
    return { nextReps, suggestion: `PR ${pr.bestReps} reps · Try ${nextReps} reps today!`, soreWarning };
  }

  if (def.mode === 'timed' && pr.bestSeconds) {
    const nextSeconds = Math.min(900, pr.bestSeconds + 15);
    return { nextSeconds, suggestion: `PR ${pr.bestSeconds}s · Push for ${nextSeconds}s today!`, soreWarning };
  }

  return { suggestion: `${pr.totalSets} sets logged · keep steady form`, soreWarning };
}

// ---- Configurable Routines, Guided Session & PR State ------------------------------------------

export interface RoutineStep {
  exerciseId: Id;
  sets: number;
  reps?: number;
  seconds?: number;
  restSec: number;
  weightKg?: number;
}

export interface FitnessRoutine {
  id: Id;
  name: string;
  notes?: string;
  /** Weekdays 0=Mon..6=Sun when this routine is scheduled. */
  days: number[];
  steps: RoutineStep[];
}

export interface PersonalRecord {
  exerciseId: Id;
  bestWeightKg?: number;
  bestReps?: number;
  bestSeconds?: number;
  totalSets: number;
  achievedAt: number;
}

export interface WorkoutLogEntry {
  at: number;
  title: string;
  minutes: number;
  setsCompleted: number;
  xpTotal: number;
  venue: TrainingVenue;
}

export interface GuidedWorkoutSession {
  id: string;
  title: string;
  routineId?: Id;
  startedAt: number;
  steps: RoutineStep[];
  stepIndex: number;
  /** 0-based count of sets completed in the current step. */
  setsDoneInStep: number;
  totalSetsCompleted: number;
  totalMinutes: number;
  totalXp: number;
  /** Count of sets completed with Clean Form (>= 75 formQuality) for Flow State bonus. */
  cleanFormSets?: number;
  formTotal?: number;
}

export interface FitnessRoutineState {
  routines: FitnessRoutine[];
  records: Record<Id, PersonalRecord>;
  log: WorkoutLogEntry[];
  activeSession?: GuidedWorkoutSession | null;
}

export const STARTER_ROUTINES: readonly FitnessRoutine[] = [
  {
    id: 'routine.morning-bw',
    name: 'Morning Quick Bodyweight',
    notes: 'Fast zero-gear home wake-up circuit — push-ups, squats, plank, and posture.',
    days: [0, 2, 4], // Mon, Wed, Fri
    steps: [
      { exerciseId: 'ex.jumping-jacks', sets: 2, seconds: 60, restSec: 30 },
      { exerciseId: 'ex.pushups', sets: 3, reps: 12, restSec: 45 },
      { exerciseId: 'ex.bw-squats', sets: 3, reps: 15, restSec: 45 },
      { exerciseId: 'ex.plank', sets: 2, seconds: 60, restSec: 30 },
    ],
  },
  {
    id: 'routine.fighter-jump',
    name: 'Jump Rope & Fighter Conditioning',
    notes: 'Speed rope warm-up, sharp shadowboxing rounds, and core work.',
    days: [1, 3], // Tue, Thu
    steps: [
      { exerciseId: 'ex.jump-rope', sets: 3, seconds: 120, restSec: 45 },
      { exerciseId: 'ex.shadowboxing', sets: 3, seconds: 180, restSec: 60 },
      { exerciseId: 'ex.burpees', sets: 2, reps: 10, restSec: 60 },
      { exerciseId: 'ex.plank', sets: 2, seconds: 60, restSec: 30 },
    ],
  },
  {
    id: 'routine.home-strength',
    name: 'Home Strength Circuit',
    notes: 'Balanced compound dumbbell & pull-up strength workout.',
    days: [5], // Sat
    steps: [
      { exerciseId: 'ex.db-squat', sets: 3, reps: 10, restSec: 60, weightKg: 12 },
      { exerciseId: 'ex.db-press', sets: 3, reps: 10, restSec: 60, weightKg: 10 },
      { exerciseId: 'ex.db-row', sets: 3, reps: 10, restSec: 60, weightKg: 10 },
      { exerciseId: 'ex.pullups', sets: 3, reps: 8, restSec: 75 },
    ],
  },
  {
    id: 'routine.evening-stretch',
    name: 'Evening Mobility & De-Stress',
    notes: 'Gentle yoga & hip/shoulder release that clears soreness and lowers cortisol.',
    days: [6], // Sun
    steps: [
      { exerciseId: 'ex.sun-salutation', sets: 2, seconds: 210, restSec: 20 },
      { exerciseId: 'ex.hip-stretch', sets: 2, seconds: 150, restSec: 20 },
      { exerciseId: 'ex.shoulder-mobility', sets: 2, seconds: 120, restSec: 20 },
    ],
  },
];

const REGISTRY_ID = 'exercises';
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(v * 10) / 10));

export function exerciseRegistry(game: Game): ExerciseDef[] {
  return game.content.customRegistry<ExerciseDef>(REGISTRY_ID)?.all() ?? [];
}

export function exerciseDef(game: Game, id: Id): ExerciseDef | undefined {
  return game.content.customRegistry<ExerciseDef>(REGISTRY_ID)?.get(id);
}

export function fitnessRoutineStateOf(game: Game, who: Id): FitnessRoutineState {
  const raw = game.world.characters[who]?.flags.fitnessRoutines as unknown as Partial<FitnessRoutineState> | undefined;
  return {
    routines: Array.isArray(raw?.routines) ? structuredClone(raw.routines) : structuredClone([...STARTER_ROUTINES]),
    records: raw?.records ? structuredClone(raw.records) : {},
    log: Array.isArray(raw?.log) ? structuredClone(raw.log) : [],
    activeSession: raw?.activeSession ? structuredClone(raw.activeSession) : null,
  };
}

function saveRoutineState(game: Game, who: Id, next: FitnessRoutineState): void {
  const trimmed: FitnessRoutineState = { ...next, log: next.log.slice(-16) };
  game.emit('routines.update', { who, state: trimmed as unknown as Json });
}

/**
 * Equipment currently accessible to `who` at their current location:
 * - Bag / pockets items (portable gear works anywhere!)
 * - At Home: also includes Home Stash (`home:general:...`) + placed Home Fitness Furniture
 * - At Gym / Dojo: also includes venue-provided equipment!
 */
export function availableEquipmentOf(
  game: Game,
  who: Id,
): {
  ownedIds: Set<Id>;
  portableIds: Id[];
  homeFurnitureIds: Id[];
  venue: TrainingVenue | null;
} {
  const me = game.char(who);
  const place = game.world.places[me.location];
  const venue = placeVenueKind(place, who);
  const ownedIds = new Set<Id>();
  const portableIds: Id[] = [];

  for (const g of PORTABLE_FITNESS_GEAR) {
    if ((me.inventory[g.id] ?? 0) > 0) {
      ownedIds.add(g.id);
      portableIds.push(g.id);
    }
  }

  let homeFurnitureIds: Id[] = [];
  if (me.homeId) {
    homeFurnitureIds = homeTrainingGearOf(game, who);
    if (venue === 'home') {
      for (const hid of homeFurnitureIds) ownedIds.add(hid);
      const stash = containerContents(game, homeContainerId(me.homeId, 'general'));
      for (const g of PORTABLE_FITNESS_GEAR) {
        if ((stash[g.id] ?? 0) > 0 && !ownedIds.has(g.id)) {
          ownedIds.add(g.id);
          portableIds.push(g.id);
        }
      }
    }
  }

  return { ownedIds, portableIds, homeFurnitureIds, venue };
}

export interface ExerciseAvailability {
  canDo: boolean;
  reason?: string;
  hasBonusGear: boolean;
  missingGear: Id[];
}

export function checkExerciseAvailability(game: Game, who: Id, def: ExerciseDef): ExerciseAvailability {
  const eq = availableEquipmentOf(game, who);
  if (!eq.venue) {
    return { canDo: false, reason: 'Head Home, to a Park, Gym, or Dojo.', hasBonusGear: false, missingGear: [] };
  }
  const place = game.world.places[game.char(who).location];
  if ((eq.venue === 'gym' || eq.venue === 'dojo') && (!place || !game.isOpen(place))) {
    return { canDo: false, reason: `${place?.name ?? 'Venue'} is closed.`, hasBonusGear: false, missingGear: [] };
  }
  if (!def.venues.includes(eq.venue)) {
    return { canDo: false, reason: `Requires ${def.venues.join(' or ')}.`, hasBonusGear: false, missingGear: [] };
  }
  const venueHasGear = (eq.venue === 'gym' || eq.venue === 'dojo') && !!def.venueProvides?.includes(eq.venue);
  const req = def.requiredGearAnyOf ?? [];
  const hasRequired = req.length === 0 || venueHasGear || req.some((id) => eq.ownedIds.has(id));
  const bonus = def.bonusGearAnyOf ?? [];
  const hasBonusGear = venueHasGear || bonus.some((id) => eq.ownedIds.has(id));
  if (!hasRequired) {
    return {
      canDo: false,
      reason: `Needs ${req.map((id) => ALL_FITNESS_GEAR_LABELS[id] ?? id).join(' or ')}`,
      hasBonusGear,
      missingGear: req,
    };
  }
  return { canDo: true, hasBonusGear, missingGear: [] };
}

/** Realistic duration (in minutes) of one RoutineStep including work + rest intervals. */
export function stepMinutes(def: ExerciseDef, step: RoutineStep): number {
  const sets = Math.max(1, step.sets);
  const workSec =
    def.mode === 'timed' ? Math.max(15, step.seconds ?? def.defaultSeconds ?? 60) : Math.max(20, (step.reps ?? def.defaultReps ?? 10) * 3.5);
  const restSec = Math.max(0, step.restSec ?? def.defaultRestSec) * Math.max(0, sets - 1);
  return Math.max(1, Math.round((workSec * sets + restSec) / 60));
}

export interface RoutineEstimate {
  totalMinutes: number;
  totalSets: number;
  energyCost: number;
  hydrationCost: number;
  glucoseDrop: number;
  xpEstimate: number;
  muscleGroups: MuscleGroup[];
  readySteps: number;
  blockedSteps: { exerciseId: Id; label: string; reason: string }[];
}

export function estimateRoutine(game: Game, who: Id, routine: Pick<FitnessRoutine, 'steps'>): RoutineEstimate {
  let totalMinutes = 0;
  let totalSets = 0;
  let energyCost = 0;
  let hydrationCost = 0;
  let glucoseDrop = 0;
  let xpEstimate = 0;
  const muscles = new Set<MuscleGroup>();
  let readySteps = 0;
  const blockedSteps: RoutineEstimate['blockedSteps'] = [];

  for (const step of routine.steps) {
    const def = exerciseDef(game, step.exerciseId);
    if (!def) continue;
    const avail = checkExerciseAvailability(game, who, def);
    const sets = Math.max(1, step.sets);
    totalMinutes += stepMinutes(def, step);
    totalSets += sets;
    const volMult = stepVolumeMultiplier(def, step);
    energyCost += def.energyPerSet * sets * volMult;
    hydrationCost += def.hydrationPerSet * sets;
    glucoseDrop += def.glucoseDropPerSet * sets;
    xpEstimate += def.xpPerSet * sets * volMult * (avail.hasBonusGear ? 1.25 : 1);
    for (const m of def.muscleGroups) muscles.add(m);
    if (avail.canDo) readySteps += 1;
    else blockedSteps.push({ exerciseId: def.id, label: def.label, reason: avail.reason ?? 'Unavailable' });
  }

  return {
    totalMinutes: Math.max(1, Math.round(totalMinutes)),
    totalSets,
    energyCost: Math.round(energyCost),
    hydrationCost: Math.round(hydrationCost),
    glucoseDrop: Math.round(glucoseDrop),
    xpEstimate: Math.round(xpEstimate),
    muscleGroups: [...muscles],
    readySteps,
    blockedSteps,
  };
}

function stepVolumeMultiplier(def: ExerciseDef, step: RoutineStep): number {
  let mult = 1;
  if (def.mode === 'reps' && def.defaultReps) {
    mult *= Math.max(0.6, Math.min(1.6, (step.reps ?? def.defaultReps) / def.defaultReps));
  } else if (def.mode === 'timed' && def.defaultSeconds) {
    mult *= Math.max(0.6, Math.min(1.6, (step.seconds ?? def.defaultSeconds) / def.defaultSeconds));
  }
  if (def.supportsWeightKg && def.defaultWeightKg && step.weightKg) {
    mult *= Math.max(0.8, Math.min(1.5, 0.8 + (step.weightKg / def.defaultWeightKg) * 0.25));
  }
  return mult;
}

/** Apply physiological, nutrition, discipline XP, and PR updates for `setCount` sets of a configured step. */
function applyExerciseSets(
  game: Game,
  who: Id,
  def: ExerciseDef,
  step: RoutineStep,
  setCount: number,
  hasBonusGear: boolean,
  formQuality?: number,
): { xpGained: number; minutes: number; newPr: boolean; promoted?: string; cleanForm: boolean; soreNudge?: string } {
  const sets = Math.max(1, setCount);
  const cleanForm = typeof formQuality === 'number' && formQuality >= 75;
  const workSec =
    def.mode === 'timed' ? Math.max(15, step.seconds ?? def.defaultSeconds ?? 60) : Math.max(20, (step.reps ?? def.defaultReps ?? 10) * 3.5);
  const restSec = Math.max(0, step.restSec ?? def.defaultRestSec) * Math.max(0, sets - 1);
  const minutes = Math.max(1, Math.round((workSec * sets + restSec) / 60));

  const volMult = stepVolumeMultiplier(def, step);
  const v = vitalsOf(game, who);
  const proteinBonus = v.nutrients.protein >= 65;
  const formXpMult = cleanForm ? 1.3 : 1;
  const formEnergyMult = cleanForm ? 0.8 : 1;
  const bodyPerks = bodyConditioningPerks(game, who);
  const targets = exerciseTargetZones(def);
  const upperBonus = targets.primary.some((z) => z === 'chest' || z === 'shoulders' || z === 'triceps') ? bodyPerks.upperOutputMult : 1;
  const zoneRes = applyBodyZoneTraining(game, who, targets.primary, {
    secondaryZones: targets.secondary,
    setsWorked: sets,
    intensity: Math.max(0.45, sets * 0.35 * volMult),
    soothesSoreness: def.soothesSoreness,
    proteinBonus,
    cleanForm,
  });
  const xpGained = Math.max(
    2,
    Math.round(def.xpPerSet * sets * volMult * (hasBonusGear ? 1.25 : 1) * (proteinBonus ? 1.2 : 1) * formXpMult * upperBonus * zoneRes.xpMult),
  );
  const soreNudge =
    zoneRes.soreZonesHit.length > 0 && zoneRes.freshSuggestion
      ? ` (${bodyZoneDef(game, zoneRes.soreZonesHit[0]!)?.shortLabel ?? zoneRes.soreZonesHit[0]} is sore — try ${bodyZoneDef(game, zoneRes.freshSuggestion)?.shortLabel ?? zoneRes.freshSuggestion} or Mobility next!)`
      : undefined;

  game.advance(minutes);

  // Core stats
  const stats: Record<string, number> = {
    'need.energy': -Math.round(def.energyPerSet * sets * volMult * formEnergyMult * 10) / 10,
    'need.hygiene': -Math.round(def.hygienePerSet * sets * 10) / 10,
    'need.fun': Math.round(((def.soothesSoreness ? 2.5 : 2) + (cleanForm ? 2 : 0)) * sets * 10) / 10,
    'skill.fitness': Math.round(Math.max(0.2, 0.55 * sets * volMult * formXpMult) * 10) / 10,
  };
  if (game.content.stats.has(ATTRIBUTES.vitality)) stats[ATTRIBUTES.vitality] = Math.round(0.08 * sets * 100) / 100;
  if (
    (def.soothesSoreness || def.muscleGroups.includes('striking') || def.muscleGroups.includes('grappling')) &&
    game.content.stats.has(ATTRIBUTES.composure)
  ) {
    stats[ATTRIBUTES.composure] = Math.round(0.08 * sets * 100) / 100;
  }
  game.addStats(who, stats);

  // Nutrition, Glucose & Hormones
  absorbNutrients(
    game,
    who,
    {
      hydration: -Math.round(def.hydrationPerSet * sets),
      protein: -Math.round(def.proteinPerSet * sets),
    },
    { carbsGrams: 0 },
  );
  const afterV = vitalsOf(game, who);
  const nextMg = Math.max(66, Math.round(afterV.diabetes.glucoseMgDl - def.glucoseDropPerSet * sets));
  game.emit('vitals.update', {
    who,
    vitals: {
      ...afterV,
      hormones: {
        ...afterV.hormones,
        serotonin: clamp(afterV.hormones.serotonin + Math.min(10, sets * (cleanForm ? 3 : 2))),
        cortisol: clamp(afterV.hormones.cortisol - Math.min(14, ((def.soothesSoreness ? 4 : 1.5) + (cleanForm ? 2.5 : 0)) * sets)),
      },
      diabetes: { ...afterV.diabetes, prevGlucoseMgDl: afterV.diabetes.glucoseMgDl, glucoseMgDl: nextMg },
    } as unknown as Json,
  });

  if (game.content.conditions.has('endorphins') && sets >= 2) {
    game.addCondition(who, 'endorphins', 2);
  }
  if (def.soothesSoreness) {
    game.removeCondition(who, 'muscle-soreness');
    const chronic = { ...chronicHealthOf(game, who) };
    let cChanged = false;
    for (const cid of ['chronic-pain', 'anxiety', 'insomnia']) {
      if (chronic[cid]) {
        chronic[cid] = { ...chronic[cid]!, flare: Math.max(0, Math.round(chronic[cid]!.flare - 12 * sets)) };
        cChanged = true;
      }
    }
    if (cChanged) game.emit('chronic.update', { who, map: chronic as unknown as Json });
  } else {
    applyExercisePhysiologyGuards(game, who, def.energyPerSet * sets >= 7 ? 'high' : 'moderate');
  }

  // Update matching training discipline XP & rank
  const disc = trainingDisciplineDef(game, def.disciplineId);
  let promoted: string | undefined;
  if (disc) {
    const tst = trainingStateOf(game, who);
    const cur = tst.disciplines[disc.id] ?? { xp: 0, rankIndex: 0, sessions: 0, sparringCount: 0 };
    const nextXp = Math.min(1200, cur.xp + xpGained);
    let nextRankIdx = cur.rankIndex;
    if (!disc.usesBeltExam) {
      while (nextRankIdx + 1 < disc.ranks.length && nextXp >= disc.ranks[nextRankIdx + 1]!.xpRequired) {
        nextRankIdx += 1;
        promoted = disc.ranks[nextRankIdx]!.label;
      }
    }
    const nextTrain: TrainingState = {
      ...tst,
      disciplines: {
        ...tst.disciplines,
        [disc.id]: { ...cur, xp: nextXp, rankIndex: nextRankIdx, lastTrainedAt: game.world.time },
      },
    };
    game.emit('training.update', { who, state: nextTrain as unknown as Json });
  }

  // Update Personal Records (PR)
  const rst = fitnessRoutineStateOf(game, who);
  const prevPr = rst.records[def.id];
  let newPr = false;
  const nextPr: PersonalRecord = {
    exerciseId: def.id,
    bestWeightKg: prevPr?.bestWeightKg,
    bestReps: prevPr?.bestReps,
    bestSeconds: prevPr?.bestSeconds,
    totalSets: (prevPr?.totalSets ?? 0) + sets,
    achievedAt: prevPr?.achievedAt ?? game.world.time,
  };
  if (def.supportsWeightKg && step.weightKg && step.weightKg > (prevPr?.bestWeightKg ?? 0)) {
    nextPr.bestWeightKg = step.weightKg;
    nextPr.achievedAt = game.world.time;
    if (prevPr) newPr = true;
  }
  if (def.mode === 'reps' && (step.reps ?? def.defaultReps ?? 0) > (prevPr?.bestReps ?? 0)) {
    nextPr.bestReps = step.reps ?? def.defaultReps;
    nextPr.achievedAt = game.world.time;
    if (prevPr) newPr = true;
  }
  if (def.mode === 'timed' && (step.seconds ?? def.defaultSeconds ?? 0) > (prevPr?.bestSeconds ?? 0)) {
    nextPr.bestSeconds = step.seconds ?? def.defaultSeconds;
    nextPr.achievedAt = game.world.time;
    if (prevPr) newPr = true;
  }
  saveRoutineState(game, who, { ...rst, records: { ...rst.records, [def.id]: nextPr } });

  return { xpGained, minutes, newPr, promoted, cleanForm, soreNudge };
}

/** Perform a single configured exercise (sets × reps/seconds × weightKg) right now in 1 click. */
export function performExerciseSets(game: Game, who: Id, step: RoutineStep): { ok: boolean; xpGained: number; minutes: number; message: string } {
  const def = exerciseDef(game, step.exerciseId);
  if (!def) return { ok: false, xpGained: 0, minutes: 0, message: 'Unknown exercise.' };
  const avail = checkExerciseAvailability(game, who, def);
  if (!avail.canDo) return { ok: false, xpGained: 0, minutes: 0, message: avail.reason ?? 'Cannot perform this exercise here.' };
  const sets = Math.max(1, Math.min(10, Math.round(step.sets)));
  if (game.stat(who, 'need.energy') < Math.max(8, def.energyPerSet * sets * 0.7)) {
    return { ok: false, xpGained: 0, minutes: 0, message: 'Too tired for that many sets — lower sets or rest first.' };
  }

  const res = applyExerciseSets(game, who, def, { ...step, sets }, sets, avail.hasBonusGear);
  const rst = fitnessRoutineStateOf(game, who);
  const venue = placeVenueKind(game.world.places[game.char(who).location], who) ?? 'home';
  saveRoutineState(game, who, {
    ...rst,
    log: [
      ...rst.log,
      { at: game.world.time, title: `${def.label} (${sets} sets)`, minutes: res.minutes, setsCompleted: sets, xpTotal: res.xpGained, venue },
    ],
  });
  const detail =
    def.mode === 'timed'
      ? `${sets}×${Math.round(step.seconds ?? def.defaultSeconds ?? 60)}s`
      : `${sets}×${step.reps ?? def.defaultReps ?? 10}${step.weightKg ? ` @ ${step.weightKg}kg` : ''}`;
  const msg = `Completed ${def.label} (${detail}, ${res.minutes}m, +${res.xpGained} XP)${res.newPr ? ' · New PR!' : ''}${res.promoted ? ` · Reached ${res.promoted}!` : ''}${res.soreNudge ?? ''}.`;
  game.narrate(msg, res.newPr || res.promoted ? 'good' : 'info');
  return { ok: true, xpGained: res.xpGained, minutes: res.minutes, message: msg };
}

/** Run an entire configured fitness routine in 1 click (skips steps missing gear with a clear note). */
export function runFullRoutine(
  game: Game,
  who: Id,
  routineId: Id,
): { ok: boolean; xpGained: number; minutes: number; setsCompleted: number; message: string } {
  const rst = fitnessRoutineStateOf(game, who);
  const routine = rst.routines.find((r) => r.id === routineId);
  if (!routine || !routine.steps.length) return { ok: false, xpGained: 0, minutes: 0, setsCompleted: 0, message: 'Routine has no exercises.' };

  let totalXp = 0;
  let totalMin = 0;
  let totalSets = 0;
  let skipped = 0;
  for (const step of routine.steps) {
    const def = exerciseDef(game, step.exerciseId);
    if (!def) continue;
    const avail = checkExerciseAvailability(game, who, def);
    if (!avail.canDo) {
      skipped += 1;
      continue;
    }
    if (game.stat(who, 'need.energy') < 8) break;
    const sets = Math.max(1, Math.min(10, Math.round(step.sets)));
    const r = applyExerciseSets(game, who, def, { ...step, sets }, sets, avail.hasBonusGear);
    totalXp += r.xpGained;
    totalMin += r.minutes;
    totalSets += sets;
  }

  if (totalSets === 0) {
    return {
      ok: false,
      xpGained: 0,
      minutes: 0,
      setsCompleted: 0,
      message: 'None of the exercises in this routine can be done with your current location/gear — check missing equipment or edit the routine.',
    };
  }

  const latest = fitnessRoutineStateOf(game, who);
  const venue = placeVenueKind(game.world.places[game.char(who).location], who) ?? 'home';
  saveRoutineState(game, who, {
    ...latest,
    log: [...latest.log, { at: game.world.time, title: routine.name, minutes: totalMin, setsCompleted: totalSets, xpTotal: totalXp, venue }],
  });
  const tst = trainingStateOf(game, who);
  game.emit('training.update', { who, state: { ...tst, totalSessions: tst.totalSessions + 1 } as unknown as Json });

  const msg = `Finished "${routine.name}" — ${totalSets} sets in ${totalMin}m (+${totalXp} XP)${skipped ? ` (${skipped} step${skipped === 1 ? '' : 's'} skipped for missing gear)` : ''}.`;
  game.narrate(msg, 'good');
  return { ok: true, xpGained: totalXp, minutes: totalMin, setsCompleted: totalSets, message: msg };
}

// ---- Interactive Set-by-Set Guided Workout Session ---------------------------------------------

export function startGuidedSession(
  game: Game,
  who: Id,
  input: { routineId?: Id; title?: string; steps?: RoutineStep[] },
): { ok: boolean; session?: GuidedWorkoutSession; message: string } {
  const rst = fitnessRoutineStateOf(game, who);
  let title = input.title ?? 'Custom Workout';
  let steps = input.steps ? structuredClone(input.steps) : [];
  if (input.routineId) {
    const r = rst.routines.find((x) => x.id === input.routineId);
    if (!r) return { ok: false, message: 'Routine not found.' };
    title = r.name;
    steps = structuredClone(r.steps);
  }
  const runnable = steps.filter((s) => {
    const def = exerciseDef(game, s.exerciseId);
    return !!def && checkExerciseAvailability(game, who, def).canDo;
  });
  if (!runnable.length) {
    return { ok: false, message: 'No runnable exercises for your current venue/gear — check gear requirements or move Home/Gym/Dojo.' };
  }
  const session: GuidedWorkoutSession = {
    id: `sess-${game.world.time}-${runnable.length}`,
    title,
    routineId: input.routineId,
    startedAt: game.world.time,
    steps: runnable,
    stepIndex: 0,
    setsDoneInStep: 0,
    totalSetsCompleted: 0,
    totalMinutes: 0,
    totalXp: 0,
  };
  saveRoutineState(game, who, { ...rst, activeSession: session });
  return { ok: true, session, message: `Started guided workout: ${title} (${runnable.length} exercise${runnable.length === 1 ? '' : 's'}).` };
}

export function completeGuidedSet(
  game: Game,
  who: Id,
  override?: { reps?: number; seconds?: number; weightKg?: number; formQuality?: number },
): { ok: boolean; finished: boolean; cleanForm?: boolean; message: string } {
  const rst = fitnessRoutineStateOf(game, who);
  const sess = rst.activeSession;
  if (!sess) return { ok: false, finished: false, message: 'No active guided workout.' };
  const step = sess.steps[sess.stepIndex];
  if (!step) return finishGuidedSession(game, who);
  const def = exerciseDef(game, step.exerciseId);
  if (!def) return skipGuidedStep(game, who);
  const avail = checkExerciseAvailability(game, who, def);
  if (game.stat(who, 'need.energy') < 6) {
    return { ok: false, finished: false, message: 'Running on empty — finish early or grab a snack/water!' };
  }

  const effectiveStep: RoutineStep = {
    ...step,
    reps: override?.reps ?? step.reps,
    seconds: override?.seconds ?? step.seconds,
    weightKg: override?.weightKg ?? step.weightKg,
  };
  const res = applyExerciseSets(game, who, def, effectiveStep, 1, avail.hasBonusGear, override?.formQuality);

  const latest = fitnessRoutineStateOf(game, who);
  const curSess = { ...(latest.activeSession ?? sess) };
  curSess.steps = curSess.steps.map((s, idx) => (idx === curSess.stepIndex ? effectiveStep : s));
  curSess.setsDoneInStep += 1;
  curSess.totalSetsCompleted += 1;
  curSess.totalMinutes += res.minutes;
  curSess.totalXp += res.xpGained;
  if (res.cleanForm) curSess.cleanFormSets = (curSess.cleanFormSets ?? 0) + 1;
  if (typeof override?.formQuality === 'number') curSess.formTotal = (curSess.formTotal ?? 0) + override.formQuality;

  let finished = false;
  if (curSess.setsDoneInStep >= Math.max(1, effectiveStep.sets)) {
    curSess.stepIndex += 1;
    curSess.setsDoneInStep = 0;
  }

  if (curSess.stepIndex >= curSess.steps.length) {
    finished = true;
    const venue = placeVenueKind(game.world.places[game.char(who).location], who) ?? 'home';
    const earnedFlow = (curSess.cleanFormSets ?? 0) >= Math.max(1, Math.ceil(curSess.totalSetsCompleted * 0.5));
    if (earnedFlow) {
      game.addStats(who, { 'need.fun': 8 });
      const fv = vitalsOf(game, who);
      game.emit('vitals.update', {
        who,
        vitals: {
          ...fv,
          hormones: {
            ...fv.hormones,
            cortisol: clamp(fv.hormones.cortisol - 10),
            serotonin: clamp(fv.hormones.serotonin + 8),
          },
        } as unknown as Json,
      });
      if (game.content.conditions.has('flow-state')) game.addCondition(who, 'flow-state', 4);
    }
    saveRoutineState(game, who, {
      ...latest,
      activeSession: null,
      log: [
        ...latest.log,
        {
          at: game.world.time,
          title: curSess.title,
          minutes: curSess.totalMinutes,
          setsCompleted: curSess.totalSetsCompleted,
          xpTotal: curSess.totalXp,
          venue,
        },
      ],
    });
    const tst = trainingStateOf(game, who);
    game.emit('training.update', { who, state: { ...tst, totalSessions: tst.totalSessions + 1 } as unknown as Json });
    const msg = `Workout complete! "${curSess.title}" — ${curSess.totalSetsCompleted} sets in ${curSess.totalMinutes}m (+${curSess.totalXp} XP${earnedFlow ? ' · Flow State!' : ''}).`;
    game.narrate(msg, 'good');
    return { ok: true, finished: true, cleanForm: res.cleanForm, message: msg };
  }

  saveRoutineState(game, who, { ...latest, activeSession: curSess });
  return {
    ok: true,
    finished,
    cleanForm: res.cleanForm,
    message: `Logged set ${curSess.setsDoneInStep === 0 ? effectiveStep.sets : curSess.setsDoneInStep}/${effectiveStep.sets} of ${def.label} (+${res.xpGained} XP${res.cleanForm ? ' · Clean Form +30%' : ''})${res.newPr ? ' · New PR!' : ''}.`,
  };
}

export type WorkoutMechanicKind = 'lift' | 'bodyweight' | 'cadence' | 'combat' | 'flow';

/** Start a short interactive guided WorkoutStage session for any Class, Martial Arts Discipline, Routine, or Gym Workout. */
export function startInteractiveActivityWorkout(
  game: Game,
  who: Id,
  opts: { kind: 'class' | 'discipline' | 'routine' | 'workout'; id?: Id; title?: string },
): { ok: boolean; session?: GuidedWorkoutSession; message: string } {
  const allDefs = exerciseRegistry(game);
  const avail = (id: Id) => {
    const d = allDefs.find((x) => x.id === id);
    return d && checkExerciseAvailability(game, who, d).canDo ? d : null;
  };
  const pickSteps = (preferredIds: Id[], fallbackFilter?: (d: ExerciseDef) => boolean): RoutineStep[] => {
    const picked: ExerciseDef[] = [];
    for (const pid of preferredIds) {
      const d = avail(pid);
      if (d && !picked.some((x) => x.id === d.id)) picked.push(d);
    }
    if (picked.length < 2 && fallbackFilter) {
      for (const d of allDefs) {
        if (picked.length >= 3) break;
        if (fallbackFilter(d) && checkExerciseAvailability(game, who, d).canDo && !picked.some((x) => x.id === d.id)) {
          picked.push(d);
        }
      }
    }
    if (!picked.length) {
      for (const d of allDefs) {
        if (picked.length >= 2) break;
        if (checkExerciseAvailability(game, who, d).canDo) picked.push(d);
      }
    }
    return picked.slice(0, 3).map((d) => ({
      exerciseId: d.id,
      sets: Math.min(2, d.defaultSets),
      ...(d.defaultReps ? { reps: d.defaultReps } : {}),
      ...(d.defaultSeconds ? { seconds: Math.min(90, d.defaultSeconds) } : {}),
      ...(d.defaultWeightKg ? { weightKg: d.defaultWeightKg } : {}),
      restSec: 20,
    }));
  };

  if (opts.kind === 'routine') {
    const today = todaysScheduledRoutines(game, who);
    const routine = (opts.id ? fitnessRoutineStateOf(game, who).routines.find((r) => r.id === opts.id) : today[0]) ?? today[0];
    if (routine) return startGuidedSession(game, who, { routineId: routine.id });
  }

  if (opts.kind === 'class') {
    const cl = opts.id ? SCHEDULED_CLASSES.find((c) => c.id === opts.id) : trainingReport(game, who).classesNow.find((c) => c.canJoinNow);
    const disc = cl?.disciplineId ?? 'mobility';
    const title = opts.title ?? (cl ? `Class: ${cl.label}` : 'Group Fitness Class');
    const hay = `${cl?.id ?? ''} ${disc} ${cl?.label ?? ''}`.toLowerCase();
    const pref = /yoga|mobility|stretch|pilates/.test(hay)
      ? ['ex.sun-salutation', 'ex.plank', 'ex.mobility-flow']
      : /muay|kick|taekwondo/.test(hay)
        ? ['ex.thai-kicks', 'ex.shadowboxing', 'ex.heavy-bag']
        : /box|strike/.test(hay)
          ? ['ex.shadowboxing', 'ex.heavy-bag', 'ex.jump-rope']
          : /karate|kata|judo|bjj|grappling/.test(hay)
            ? ['ex.kata-forms', 'ex.shadowboxing', 'ex.pushups']
            : /hiit|cardio|spin|run|circuit/.test(hay)
              ? ['ex.jump-rope', 'ex.burpees', 'ex.squats']
              : ['ex.barbell-squat', 'ex.bench-press', 'ex.pushups'];
    const steps = pickSteps(pref, (d) => d.disciplineId === disc);
    return startGuidedSession(game, who, { title, steps });
  }

  if (opts.kind === 'discipline') {
    const discId = opts.id ?? 'boxing';
    const title = opts.title ?? `Training: ${discId.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}`;
    const pref = /muay|taekwondo/.test(discId)
      ? ['ex.thai-kicks', 'ex.shadowboxing', 'ex.heavy-bag']
      : /box/.test(discId)
        ? ['ex.shadowboxing', 'ex.heavy-bag', 'ex.jump-rope']
        : /karate|judo|bjj|wrestl/.test(discId)
          ? ['ex.kata-forms', 'ex.shadowboxing', 'ex.pushups']
          : /yoga|mobility/.test(discId)
            ? ['ex.sun-salutation', 'ex.plank']
            : ['ex.barbell-squat', 'ex.bench-press', 'ex.pushups'];
    const steps = pickSteps(pref, (d) => d.disciplineId === discId);
    return startGuidedSession(game, who, { title, steps });
  }

  // Generic Gym / Home / Park workout
  const venue = placeVenueKind(game.world.places[game.char(who).location], who);
  const pref =
    venue === 'gym'
      ? ['ex.barbell-squat', 'ex.bench-press', 'ex.rowing']
      : venue === 'dojo'
        ? ['ex.shadowboxing', 'ex.heavy-bag', 'ex.thai-kicks']
        : ['ex.pushups', 'ex.squats', 'ex.plank'];
  const steps = pickSteps(pref);
  return startGuidedSession(game, who, { title: opts.title ?? (venue === 'gym' ? 'Gym Workout' : 'Quick Workout'), steps });
}

/** Map any built-in or modded exercise to its dedicated interactive workout mechanic. */
export function workoutMechanicOf(def: ExerciseDef): WorkoutMechanicKind {
  const hay = `${def.id} ${def.disciplineId} ${def.label} ${def.muscleGroups.join(' ')}`.toLowerCase();
  if (/boxing|muay-thai|karate|taekwondo|bjj|judo|striking|grappling|heavy-bag|shadowbox|thai-kick|kata/.test(hay)) {
    return 'combat';
  }
  if (def.soothesSoreness || def.disciplineId === 'mobility' || /plank|yoga|stretch|foam|salutation|dead-hang|mobility/.test(hay)) {
    return 'flow';
  }
  if (def.disciplineId === 'cardio' && !/burpee/.test(hay)) {
    return 'cadence';
  }
  if (/jump-rope|double-under|jumping-jack|rowing|tempo-run|sprint|cycling|treadmill/.test(hay)) {
    return 'cadence';
  }
  if (def.disciplineId === 'strength' || (def.supportsWeightKg && /barbell|db-|kb-|dumbbell|kettlebell|rdl|curl|press|row|raise|band/.test(hay))) {
    return 'lift';
  }
  return 'bodyweight';
}

function finalizeGuidedSession(game: Game, who: Id, curSess: GuidedWorkoutSession): { earnedFlow: boolean; message: string } {
  const latest = fitnessRoutineStateOf(game, who);
  const venue = placeVenueKind(game.world.places[game.char(who).location], who) ?? 'home';
  const earnedFlow = (curSess.cleanFormSets ?? 0) >= Math.max(1, Math.ceil(curSess.totalSetsCompleted * 0.5));
  if (earnedFlow) {
    game.addStats(who, { 'need.fun': 8 });
    const fv = vitalsOf(game, who);
    game.emit('vitals.update', {
      who,
      vitals: {
        ...fv,
        hormones: {
          ...fv.hormones,
          cortisol: clamp(fv.hormones.cortisol - 10),
          serotonin: clamp(fv.hormones.serotonin + 8),
        },
      } as unknown as Json,
    });
    if (game.content.conditions.has('flow-state')) game.addCondition(who, 'flow-state', 4);
  }
  saveRoutineState(game, who, {
    ...latest,
    activeSession: null,
    log: [
      ...latest.log,
      {
        at: game.world.time,
        title: curSess.title,
        minutes: curSess.totalMinutes,
        setsCompleted: curSess.totalSetsCompleted,
        xpTotal: curSess.totalXp,
        venue,
      },
    ],
  });
  const tst = trainingStateOf(game, who);
  game.emit('training.update', { who, state: { ...tst, totalSessions: tst.totalSessions + 1 } as unknown as Json });
  const msg = `Workout complete! "${curSess.title}" — ${curSess.totalSetsCompleted} sets in ${curSess.totalMinutes}m (+${curSess.totalXp} XP${earnedFlow ? ' · Flow State!' : ''}).`;
  game.narrate(msg, 'good');
  return { earnedFlow, message: msg };
}

/**
 * Complete ALL remaining sets of the current exercise in an active guided workout session
 * (used when playing a single continuous interactive workout session across a whole routine).
 */
export function completeGuidedExercise(
  game: Game,
  who: Id,
  override?: { reps?: number; seconds?: number; weightKg?: number; formQuality?: number },
): {
  ok: boolean;
  finished: boolean;
  cleanForm?: boolean;
  earnedFlow?: boolean;
  newPr?: boolean;
  setsLogged: number;
  xpGained: number;
  minutes: number;
  totalSetsCompleted: number;
  totalXp: number;
  totalMinutes: number;
  message: string;
} {
  const rst = fitnessRoutineStateOf(game, who);
  const sess = rst.activeSession;
  if (!sess) {
    return {
      ok: false,
      finished: false,
      setsLogged: 0,
      xpGained: 0,
      minutes: 0,
      totalSetsCompleted: 0,
      totalXp: 0,
      totalMinutes: 0,
      message: 'No active guided workout.',
    };
  }
  const step = sess.steps[sess.stepIndex];
  if (!step) {
    const fin = finishGuidedSession(game, who);
    return {
      ok: fin.ok,
      finished: true,
      setsLogged: 0,
      xpGained: 0,
      minutes: 0,
      totalSetsCompleted: sess.totalSetsCompleted,
      totalXp: sess.totalXp,
      totalMinutes: sess.totalMinutes,
      message: fin.message,
    };
  }
  const def = exerciseDef(game, step.exerciseId);
  if (!def) {
    const sk = skipGuidedStep(game, who);
    return {
      ok: sk.ok,
      finished: sk.finished,
      setsLogged: 0,
      xpGained: 0,
      minutes: 0,
      totalSetsCompleted: sess.totalSetsCompleted,
      totalXp: sess.totalXp,
      totalMinutes: sess.totalMinutes,
      message: sk.message,
    };
  }
  const avail = checkExerciseAvailability(game, who, def);
  if (game.stat(who, 'need.energy') < 6) {
    return {
      ok: false,
      finished: false,
      setsLogged: 0,
      xpGained: 0,
      minutes: 0,
      totalSetsCompleted: sess.totalSetsCompleted,
      totalXp: sess.totalXp,
      totalMinutes: sess.totalMinutes,
      message: 'Running on empty — finish early or grab a snack/water!',
    };
  }

  const remainingSets = Math.max(1, Math.max(1, step.sets) - sess.setsDoneInStep);
  const effectiveStep: RoutineStep = {
    ...step,
    reps: override?.reps ?? step.reps,
    seconds: override?.seconds ?? step.seconds,
    weightKg: override?.weightKg ?? step.weightKg,
  };
  const res = applyExerciseSets(game, who, def, effectiveStep, remainingSets, avail.hasBonusGear, override?.formQuality);

  const latest = fitnessRoutineStateOf(game, who);
  const curSess = { ...(latest.activeSession ?? sess) };
  curSess.steps = curSess.steps.map((s, idx) => (idx === curSess.stepIndex ? effectiveStep : s));
  curSess.totalSetsCompleted += remainingSets;
  curSess.totalMinutes += res.minutes;
  curSess.totalXp += res.xpGained;
  if (res.cleanForm) curSess.cleanFormSets = (curSess.cleanFormSets ?? 0) + remainingSets;
  if (typeof override?.formQuality === 'number') curSess.formTotal = (curSess.formTotal ?? 0) + override.formQuality * remainingSets;
  curSess.stepIndex += 1;
  curSess.setsDoneInStep = 0;

  if (curSess.stepIndex >= curSess.steps.length) {
    const fin = finalizeGuidedSession(game, who, curSess);
    return {
      ok: true,
      finished: true,
      cleanForm: res.cleanForm,
      earnedFlow: fin.earnedFlow,
      newPr: res.newPr,
      setsLogged: remainingSets,
      xpGained: res.xpGained,
      minutes: res.minutes,
      totalSetsCompleted: curSess.totalSetsCompleted,
      totalXp: curSess.totalXp,
      totalMinutes: curSess.totalMinutes,
      message: fin.message,
    };
  }

  saveRoutineState(game, who, { ...latest, activeSession: curSess });
  return {
    ok: true,
    finished: false,
    cleanForm: res.cleanForm,
    newPr: res.newPr,
    setsLogged: remainingSets,
    xpGained: res.xpGained,
    minutes: res.minutes,
    totalSetsCompleted: curSess.totalSetsCompleted,
    totalXp: curSess.totalXp,
    totalMinutes: curSess.totalMinutes,
    message: `Completed ${def.label} (${remainingSets} set${remainingSets === 1 ? '' : 's'}, +${res.xpGained} XP${res.cleanForm ? ' · Clean Form +30%' : ''})${res.newPr ? ' · New PR!' : ''}.`,
  };
}

/** Auto-sim all remaining exercises/sets in an active guided workout session in 1 click. */
export function autoFinishGuidedSession(
  game: Game,
  who: Id,
): { ok: boolean; finished: boolean; setsCompleted: number; xpGained: number; minutes: number; message: string } {
  const startRst = fitnessRoutineStateOf(game, who);
  const startSess = startRst.activeSession;
  if (!startSess) return { ok: false, finished: true, setsCompleted: 0, xpGained: 0, minutes: 0, message: 'No active guided workout.' };

  let curSess = { ...startSess, steps: startSess.steps.map((s) => ({ ...s })) };
  let addedSets = 0;
  let addedXp = 0;
  let addedMin = 0;

  while (curSess.stepIndex < curSess.steps.length) {
    const step = curSess.steps[curSess.stepIndex]!;
    const def = exerciseDef(game, step.exerciseId);
    if (!def) {
      curSess.stepIndex += 1;
      curSess.setsDoneInStep = 0;
      continue;
    }
    const avail = checkExerciseAvailability(game, who, def);
    if (!avail.canDo || game.stat(who, 'need.energy') < 6) break;
    const rem = Math.max(1, Math.max(1, step.sets) - curSess.setsDoneInStep);
    const res = applyExerciseSets(game, who, def, step, rem, avail.hasBonusGear);
    curSess.totalSetsCompleted += rem;
    curSess.totalMinutes += res.minutes;
    curSess.totalXp += res.xpGained;
    addedSets += rem;
    addedXp += res.xpGained;
    addedMin += res.minutes;
    curSess.stepIndex += 1;
    curSess.setsDoneInStep = 0;
  }

  const fin = finalizeGuidedSession(game, who, curSess);
  return {
    ok: true,
    finished: true,
    setsCompleted: curSess.totalSetsCompleted,
    xpGained: curSess.totalXp,
    minutes: curSess.totalMinutes,
    message: addedSets > 0 ? fin.message : `Wrapped up "${curSess.title}" (${curSess.totalSetsCompleted} sets, +${curSess.totalXp} XP).`,
  };
}

export function skipGuidedStep(game: Game, who: Id): { ok: boolean; finished: boolean; message: string } {
  const rst = fitnessRoutineStateOf(game, who);
  const sess = rst.activeSession;
  if (!sess) return { ok: false, finished: false, message: 'No active guided workout.' };
  const nextIdx = sess.stepIndex + 1;
  if (nextIdx >= sess.steps.length) return finishGuidedSession(game, who);
  saveRoutineState(game, who, { ...rst, activeSession: { ...sess, stepIndex: nextIdx, setsDoneInStep: 0 } });
  const nextDef = exerciseDef(game, sess.steps[nextIdx]!.exerciseId);
  return { ok: true, finished: false, message: `Moved on to ${nextDef?.label ?? 'next exercise'}.` };
}

export function finishGuidedSession(game: Game, who: Id): { ok: boolean; finished: boolean; message: string } {
  const rst = fitnessRoutineStateOf(game, who);
  const sess = rst.activeSession;
  if (!sess) return { ok: false, finished: true, message: 'No active guided workout.' };
  const venue = placeVenueKind(game.world.places[game.char(who).location], who) ?? 'home';
  const nextLog =
    sess.totalSetsCompleted > 0
      ? [
          ...rst.log,
          {
            at: game.world.time,
            title: sess.title,
            minutes: sess.totalMinutes,
            setsCompleted: sess.totalSetsCompleted,
            xpTotal: sess.totalXp,
            venue,
          },
        ]
      : rst.log;
  saveRoutineState(game, who, { ...rst, activeSession: null, log: nextLog });
  if (sess.totalSetsCompleted > 0) {
    const tst = trainingStateOf(game, who);
    game.emit('training.update', { who, state: { ...tst, totalSessions: tst.totalSessions + 1 } as unknown as Json });
  }
  const msg =
    sess.totalSetsCompleted > 0
      ? `Wrapped up "${sess.title}" — ${sess.totalSetsCompleted} sets logged (+${sess.totalXp} XP).`
      : `Ended "${sess.title}" before logging sets.`;
  if (sess.totalSetsCompleted > 0) game.narrate(msg, 'good');
  return { ok: true, finished: true, message: msg };
}

// ---- Routine CRUD & Weekly Schedule ------------------------------------------------------------

export function saveRoutine(game: Game, who: Id, routine: FitnessRoutine): { ok: boolean; message: string } {
  const name = routine.name.trim();
  if (!name) return { ok: false, message: 'Give your routine a name.' };
  if (!routine.steps.length) return { ok: false, message: 'Add at least one exercise to the routine.' };
  const rst = fitnessRoutineStateOf(game, who);
  const clean: FitnessRoutine = {
    id: routine.id || `routine.custom-${game.world.time}-${rst.routines.length + 1}`,
    name,
    notes: routine.notes?.trim() || undefined,
    days: [...new Set(routine.days.filter((d) => d >= 0 && d <= 6))].sort((a, b) => a - b),
    steps: routine.steps.map((s) => ({
      exerciseId: s.exerciseId,
      sets: Math.max(1, Math.min(10, Math.round(s.sets))),
      ...(s.reps !== undefined ? { reps: Math.max(1, Math.min(100, Math.round(s.reps))) } : {}),
      ...(s.seconds !== undefined ? { seconds: Math.max(15, Math.min(1800, Math.round(s.seconds))) } : {}),
      restSec: Math.max(0, Math.min(300, Math.round(s.restSec))),
      ...(s.weightKg !== undefined ? { weightKg: Math.max(1, Math.min(300, Math.round(s.weightKg))) } : {}),
    })),
  };
  const exists = rst.routines.some((r) => r.id === clean.id);
  const nextRoutines = exists ? rst.routines.map((r) => (r.id === clean.id ? clean : r)) : [...rst.routines, clean];
  saveRoutineState(game, who, { ...rst, routines: nextRoutines });
  return { ok: true, message: exists ? `Updated routine "${clean.name}".` : `Saved new routine "${clean.name}".` };
}

export function deleteRoutine(game: Game, who: Id, routineId: Id): { ok: boolean; message: string } {
  const rst = fitnessRoutineStateOf(game, who);
  const target = rst.routines.find((r) => r.id === routineId);
  if (!target) return { ok: false, message: 'Routine not found.' };
  saveRoutineState(game, who, { ...rst, routines: rst.routines.filter((r) => r.id !== routineId) });
  return { ok: true, message: `Deleted routine "${target.name}".` };
}

export function duplicateRoutine(game: Game, who: Id, routineId: Id): { ok: boolean; routine?: FitnessRoutine; message: string } {
  const rst = fitnessRoutineStateOf(game, who);
  const src = rst.routines.find((r) => r.id === routineId);
  if (!src) return { ok: false, message: 'Routine not found.' };
  const copy: FitnessRoutine = {
    ...structuredClone(src),
    id: `routine.copy-${game.world.time}-${rst.routines.length + 1}`,
    name: `${src.name} (Copy)`,
    days: [],
  };
  saveRoutineState(game, who, { ...rst, routines: [...rst.routines, copy] });
  return { ok: true, routine: copy, message: `Duplicated "${src.name}".` };
}

export function todaysScheduledRoutines(game: Game, who: Id): FitnessRoutine[] {
  const wd = weekdayOf(game.world.time);
  return fitnessRoutineStateOf(game, who).routines.filter((r) => r.days.includes(wd));
}

/** Modular registration helper: lets built-in & third-party mods add new exercises cleanly. */
export function registerExercise(api: ModApi, def: ExerciseDef): void {
  api.registry<ExerciseDef>(REGISTRY_ID).add(def);
}

// ---- Modular Exercise Progression Trees & Training Methods -------------------------------------

export type TreeTierKey = 'foundation' | 'intermediate' | 'advanced';

export interface ExerciseTreeTier {
  key: TreeTierKey;
  label: string;
  tagline: string;
  exerciseIds: Id[];
}

export interface ExerciseTreeDef {
  id: Id;
  label: string;
  shortLabel: string;
  subtitle: string;
  accent: string;
  tiers: ExerciseTreeTier[];
}

export type TreeNodeStatus = 'mastered' | 'practiced' | 'ready' | 'locked';

export interface ExerciseTreeNodeReport {
  def: ExerciseDef;
  avail: ExerciseAvailability;
  pr: PersonalRecord | null;
  targets: { primary: BodyZoneId[]; secondary: BodyZoneId[] };
  overload: ProgressiveOverloadHint;
  status: TreeNodeStatus;
}

export interface ExerciseTreeReport {
  tree: ExerciseTreeDef;
  tiers: {
    key: TreeTierKey;
    label: string;
    tagline: string;
    nodes: ExerciseTreeNodeReport[];
  }[];
  totalNodes: number;
  practicedNodes: number;
  masteredNodes: number;
  readyNodes: number;
}

const TREE_REGISTRY_ID = 'exercise-trees';

export const BUILTIN_EXERCISE_TREES: readonly ExerciseTreeDef[] = [
  {
    id: 'tree.calisthenics',
    label: 'Calisthenics & Bodyweight',
    shortLabel: 'Calisthenics',
    subtitle: 'Zero-gear strength, core control, and bodyweight progressions anywhere.',
    accent: '#4ade80',
    tiers: [
      {
        key: 'foundation',
        label: 'Foundation',
        tagline: 'Everyday bodyweight staples — zero equipment needed',
        exerciseIds: ['ex.pushups', 'ex.bw-squats', 'ex.plank', 'ex.glute-bridges', 'ex.calf-raises'],
      },
      {
        key: 'intermediate',
        label: 'Intermediate',
        tagline: 'Targeted bodyweight levers, core rotation & grip holds',
        exerciseIds: ['ex.tricep-dips', 'ex.superman-back', 'ex.russian-twists', 'ex.dead-hang'],
      },
      {
        key: 'advanced',
        label: 'Advanced',
        tagline: 'High-tension bar, roller & gymnastic ring mastery',
        exerciseIds: ['ex.pullups', 'ex.ab-rollout', 'ex.ring-rows'],
      },
    ],
  },
  {
    id: 'tree.strength',
    label: 'Strength & Free Weights',
    shortLabel: 'Strength',
    subtitle: 'Progressive overload with bands, dumbbells, kettlebells & barbells.',
    accent: '#f5b942',
    tiers: [
      {
        key: 'foundation',
        label: 'Foundation',
        tagline: 'Joint-friendly hinges, bands & goblet squats',
        exerciseIds: ['ex.rdl-hinge', 'ex.band-strength', 'ex.db-squat'],
      },
      {
        key: 'intermediate',
        label: 'Intermediate',
        tagline: 'Balanced push/pull hypertrophy & arm/shoulder sculpting',
        exerciseIds: ['ex.db-press', 'ex.db-row', 'ex.bicep-curls', 'ex.overhead-tricep', 'ex.lateral-raises'],
      },
      {
        key: 'advanced',
        label: 'Advanced',
        tagline: 'Explosive kettlebell power & heavy gym compound lifts',
        exerciseIds: ['ex.kb-swings', 'ex.kb-press', 'ex.barbell-compound'],
      },
    ],
  },
  {
    id: 'tree.cardio',
    label: 'Cardio & Conditioning',
    shortLabel: 'Cardio',
    subtitle: 'Heart health, footwork rhythm, jump rope & endurance intervals.',
    accent: '#38bdf8',
    tiers: [
      {
        key: 'foundation',
        label: 'Foundation',
        tagline: 'Warm-up pulse raisers & rhythmic jump-rope basics',
        exerciseIds: ['ex.jumping-jacks', 'ex.jump-rope'],
      },
      {
        key: 'intermediate',
        label: 'Intermediate',
        tagline: 'Sustained aerobic pace & full-body conditioning',
        exerciseIds: ['ex.burpees', 'ex.tempo-run'],
      },
      {
        key: 'advanced',
        label: 'Advanced',
        tagline: 'High-skill double-unders & anaerobic rowing splits',
        exerciseIds: ['ex.double-unders', 'ex.rowing-intervals'],
      },
    ],
  },
  {
    id: 'tree.mobility',
    label: 'Mobility & Recovery',
    shortLabel: 'Mobility',
    subtitle: 'Ease muscle soreness, open tight hips & deepen overnight recovery.',
    accent: '#a78bfa',
    tiers: [
      {
        key: 'foundation',
        label: 'Foundation',
        tagline: 'Gentle daily flows & hip/hamstring relief anywhere',
        exerciseIds: ['ex.sun-salutation', 'ex.hip-stretch'],
      },
      {
        key: 'intermediate',
        label: 'Intermediate',
        tagline: 'Posture reset for desk-tight shoulders & upper back',
        exerciseIds: ['ex.shoulder-mobility'],
      },
      {
        key: 'advanced',
        label: 'Advanced',
        tagline: 'Deep-tissue myofascial release for rapid muscle recovery',
        exerciseIds: ['ex.foam-rolling'],
      },
    ],
  },
  {
    id: 'tree.combat',
    label: 'Combat & Martial Drills',
    shortLabel: 'Combat',
    subtitle: 'Boxing footwork, heavy-bag power, kicks, forms & mat mechanics.',
    accent: '#f87171',
    tiers: [
      {
        key: 'foundation',
        label: 'Foundation',
        tagline: 'Shadowboxing rhythm & crisp traditional stance work',
        exerciseIds: ['ex.shadowboxing', 'ex.kata-forms'],
      },
      {
        key: 'intermediate',
        label: 'Intermediate',
        tagline: 'Heavy-bag striking rounds & solo grappling movement',
        exerciseIds: ['ex.heavy-bag', 'ex.grappling-solo'],
      },
      {
        key: 'advanced',
        label: 'Advanced',
        tagline: 'Full-power Muay Thai kicks, knees & combat conditioning',
        exerciseIds: ['ex.thai-kicks'],
      },
    ],
  },
];

/** Register a built-in or modded training method progression tree. */
export function registerExerciseTree(api: ModApi, def: ExerciseTreeDef): void {
  api.registry<ExerciseTreeDef>(TREE_REGISTRY_ID).add(def);
}

/** Return all registered exercise progression trees (built-in 5 + any modded trees). */
export function exerciseTreesRegistry(game: Game): ExerciseTreeDef[] {
  const reg = game.content.customRegistry<ExerciseTreeDef>(TREE_REGISTRY_ID)?.all() ?? [];
  return reg.length ? reg : [...BUILTIN_EXERCISE_TREES];
}

/** Build live progression status across every registered exercise tree for `who`. */
export function exerciseTreeReport(game: Game, who: Id): ExerciseTreeReport[] {
  const rst = fitnessRoutineStateOf(game, who);
  const trees = exerciseTreesRegistry(game);
  return trees.map((tree) => {
    let totalNodes = 0;
    let practicedNodes = 0;
    let masteredNodes = 0;
    let readyNodes = 0;

    const tiers = tree.tiers.map((tier) => {
      const nodes: ExerciseTreeNodeReport[] = [];
      for (const exId of tier.exerciseIds) {
        const def = exerciseDef(game, exId);
        if (!def) continue;
        const avail = checkExerciseAvailability(game, who, def);
        const pr = rst.records[def.id] ?? null;
        const targets = exerciseTargetZones(def);
        const overload = progressiveOverloadHint(game, who, def);
        const status: TreeNodeStatus = pr && pr.totalSets >= 9 ? 'mastered' : pr && pr.totalSets > 0 ? 'practiced' : avail.canDo ? 'ready' : 'locked';
        totalNodes += 1;
        if (status === 'mastered') {
          masteredNodes += 1;
          practicedNodes += 1;
        } else if (status === 'practiced') {
          practicedNodes += 1;
        }
        if (avail.canDo) readyNodes += 1;
        nodes.push({ def, avail, pr, targets, overload, status });
      }
      return { key: tier.key, label: tier.label, tagline: tier.tagline, nodes };
    });

    return { tree, tiers, totalNodes, practicedNodes, masteredNodes, readyNodes };
  });
}

export function registerExerciseSystem(api: ModApi): void {
  api.defineRegistry<ExerciseDef>(REGISTRY_ID);
  for (const ex of BUILTIN_EXERCISES) {
    registerExercise(api, ex);
  }
  api.defineRegistry<ExerciseTreeDef>(TREE_REGISTRY_ID);
  for (const tree of BUILTIN_EXERCISE_TREES) {
    registerExerciseTree(api, tree);
  }

  // Register 6 portable fitness gear items sold at any shop:gear
  for (const g of PORTABLE_FITNESS_GEAR) {
    api.item({
      id: g.id,
      label: g.label,
      price: g.price,
      size: g.size,
      weightKg: g.weightKg,
      tags: ['gear', 'fitness-gear', 'sold:gear', `from:${g.from}`],
      description: g.description,
    });
  }

  api.condition({
    id: 'flow-state',
    label: 'Flow State',
    description: 'Dialed-in breath, crisp technique, and clear head after a focused hands-on workout.',
    tone: 'good',
    category: 'mood',
    mood: 5,
    gains: { 'need.fun': 1.1 },
    remedyHint: 'Hit Clean Form sets during a Guided Workout to enter Flow State.',
  });

  api.event<{ who: Id; state: Json }>({
    id: 'routines.update',
    reduce(world, d) {
      const c = world.characters[d.who];
      if (c) c.flags.fitnessRoutines = structuredClone(d.state);
    },
    describe: () => null,
  });

  // 1-tap direct "Run Today's Routine" action in the Actions menu (Home, Park, Gym, Dojo)
  api.action({
    id: 'core-life.run-today-routine',
    label: "Run today's routine",
    category: 'Fitness',
    priority: 64,
    visible: (ctx) => placeVenueKind(ctx.place, ctx.actor.id) !== null,
    variants: (ctx) =>
      todaysScheduledRoutines(ctx.game, ctx.actor.id)
        .map((r) => ({ r, est: estimateRoutine(ctx.game, ctx.actor.id, r) }))
        .filter(({ est }) => est.readySteps > 0)
        .map(({ r, est }) => ({
          key: r.id,
          label: `Run "${r.name}"`,
          note: `~${est.totalMinutes}m · ${est.totalSets} sets · +${est.xpEstimate} XP`,
        })),
    available: (ctx) => (ctx.game.stat(ctx.actor.id, 'need.energy') >= 12 ? true : 'Too tired for a full routine — rest or eat first.'),
    minutes: 1,
    perform(ctx) {
      const rid = ctx.variant?.key;
      if (rid) runFullRoutine(ctx.game, ctx.actor.id, rid);
    },
  });

  // 1-tap direct "Join Live Class" action in the Actions menu at any open Gym or Dojo
  api.action({
    id: 'core-life.join-live-class',
    label: 'Join live class',
    category: 'Fitness',
    priority: 66,
    visible: (ctx) => {
      const v = placeVenueKind(ctx.place, ctx.actor.id);
      return (v === 'gym' || v === 'dojo') && ctx.game.isOpen(ctx.place);
    },
    variants: (ctx) =>
      trainingReport(ctx.game, ctx.actor.id)
        .classesNow.filter((c) => c.canJoinNow)
        .map((c) => ({
          key: c.id,
          label: `Join ${c.label}`,
          note: `${c.minutes}m · ${c.fee === 0 ? 'Free (Member)' : money(c.fee, { compact: true })} · +35% XP`,
        })),
    available: (ctx) => (ctx.game.stat(ctx.actor.id, 'need.energy') >= 14 ? true : 'Too tired for a group class right now.'),
    minutes: 1,
    perform(ctx) {
      const cid = ctx.variant?.key;
      if (cid) attendTrainingClass(ctx.game, ctx.actor.id, cid);
    },
  });
}
