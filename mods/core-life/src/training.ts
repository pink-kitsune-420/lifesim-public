// Modular Fitness, Martial Arts Styles, Gyms, Dojos, Group Classes, Self-Training & Belt Exams.
// 100% deterministic, event-sourced, replay-safe, and setting-free.
// Any mod can register new fitness tracks or martial arts styles via `registerTrainingDiscipline(api, def)`.

import { hm, minuteOfDay, MINUTES_PER_DAY, money, type Game, type Id, type Json, type ModApi, type Place, owns } from '@lifesim/engine';
import { applyBodyZoneTraining } from './body-conditioning';
import { ATTRIBUTES } from './character-state';
import { absorbNutrients, vitalsOf, vitalsReport } from './food-health';
import { chronicHealthOf } from './health-conditions';
import { MONEY, pay } from './ledger';

export type DisciplineKind = 'fitness' | 'martial-art';
export type TrainingVenue = 'gym' | 'dojo' | 'home' | 'park';

export interface RankTier {
  label: string;
  /** Hex/CSS accent for belt/rank badge UI. */
  color: string;
  /** Minimum XP (0..1000) to hold or test for this rank. */
  xpRequired: number;
  /** Signature technique unlocked upon reaching this rank. */
  technique: string;
}

export interface TrainingDisciplineDef {
  id: Id;
  label: string;
  kind: DisciplineKind;
  summary: string;
  /** Whether reaching higher tiers uses a formal Belt/Rank Exam at a Dojo (true for belt arts, auto-advance optional). */
  usesBeltExam?: boolean;
  /** Venues where solo training is allowed. */
  venues: TrainingVenue[];
  /** Home furniture IDs that boost solo training at home (+30% XP). */
  homeGearIds?: Id[];
  /** Base session duration in minutes. */
  minutes: number;
  /** Energy, hygiene, hydration & protein costs per full session. */
  energyCost: number;
  hygieneCost: number;
  hydrationCost: number;
  proteinCost: number;
  /** Blood glucose lowering effect (mg/dL) for diabetic/metabolic realism. */
  glucoseDrop: number;
  /** Whether this discipline gently soothes stress, anxiety, and chronic pain (e.g. Yoga/Mobility). */
  soothesStress?: boolean;
  /** Ordered rank / belt ladder (index 0 = starting rank at 0 XP). */
  ranks: RankTier[];
  /** Short evocative training narration lines. */
  soloLines: string[];
}

export interface ScheduledClassDef {
  id: Id;
  disciplineId: Id;
  label: string;
  venue: 'gym' | 'dojo';
  startMin: number;
  endMin: number;
  minutes: number;
  instructorNote: string;
  dropInFee: number;
}

export interface DisciplineProgress {
  xp: number;
  rankIndex: number;
  sessions: number;
  sparringCount: number;
  lastTrainedAt?: number;
}

export type MembershipTier = 'gym' | 'dojo' | 'all-access';

export interface MembershipPlan {
  id: MembershipTier;
  label: string;
  price: number;
  days: number;
  desc: string;
}

export const MEMBERSHIP_PLANS: readonly MembershipPlan[] = [
  { id: 'gym', label: 'Gym Pass (30 days)', price: 38, days: 30, desc: 'Unlimited entry & group fitness classes at any gym.' },
  { id: 'dojo', label: 'Dojo Membership (30 days)', price: 48, days: 30, desc: 'Unlimited martial arts classes, mat access, sparring & belt exams.' },
  {
    id: 'all-access',
    label: 'All-Access Fitness & Dojo (30 days)',
    price: 72,
    days: 30,
    desc: 'Full unlimited access to every gym, dojo, class, and open mat.',
  },
];

export interface TrainingState {
  disciplines: Record<Id, DisciplineProgress>;
  memberships: Partial<Record<MembershipTier, number>>;
  totalSessions: number;
}

export const DEFAULT_TRAINING_STATE: TrainingState = {
  disciplines: {},
  memberships: {},
  totalSessions: 0,
};

const REGISTRY_ID = 'training-disciplines';
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(v * 10) / 10));

// ---- Built-in 4 Core Fitness Tracks & 6 Martial Arts Styles ------------------------------------

export const BUILTIN_TRAINING_DISCIPLINES: readonly TrainingDisciplineDef[] = [
  // 4 Core Fitness Tracks
  {
    id: 'strength',
    label: 'Strength & Lifting',
    kind: 'fitness',
    summary: 'Barbells, dumbbells, and progressive compound lifts building raw strength and bone density.',
    venues: ['gym', 'home'],
    homeGearIds: ['home-dumbbells', 'home-pullup-bar'],
    minutes: 50,
    energyCost: 16,
    hygieneCost: 26,
    hydrationCost: 14,
    proteinCost: 11,
    glucoseDrop: 18,
    ranks: [
      { label: 'Novice Lifter', color: '#9ca3af', xpRequired: 0, technique: 'Clean Hinge & Bracing' },
      { label: 'Foundation', color: '#60a5fa', xpRequired: 100, technique: 'Balanced Squat Mechanics' },
      { label: 'Intermediate', color: '#34d399', xpRequired: 240, technique: 'Progressive Overload' },
      { label: 'Strong', color: '#f59e0b', xpRequired: 440, technique: 'Tempo Pause Sets' },
      { label: 'Iron Veteran', color: '#f97316', xpRequired: 700, technique: 'Explosive Clean & Press' },
      { label: 'Powerhouse', color: '#a855f7', xpRequired: 1000, technique: 'Full-Body Iron Mastery' },
    ],
    soloLines: [
      'Clean sets, steady breathing, and the satisfying clink of iron. Your posture feels taller walking away.',
      'You work through squats, presses, and rows with controlled tempo — muscles warm and pleasantly taxed.',
    ],
  },
  {
    id: 'cardio',
    label: 'Cardio & Conditioning',
    kind: 'fitness',
    summary: 'Running, rowing, and interval conditioning for stamina, heart health, and blood sugar stability.',
    venues: ['gym', 'park', 'home'],
    minutes: 40,
    energyCost: 15,
    hygieneCost: 28,
    hydrationCost: 18,
    proteinCost: 7,
    glucoseDrop: 24,
    ranks: [
      { label: 'Starter', color: '#9ca3af', xpRequired: 0, technique: 'Easy Zone-2 Pacing' },
      { label: 'Steady Pacer', color: '#38bdf8', xpRequired: 100, technique: 'Rhythmic Breathing' },
      { label: 'Tempo Runner', color: '#34d399', xpRequired: 240, technique: 'Threshold Intervals' },
      { label: 'Endurance', color: '#f59e0b', xpRequired: 440, technique: 'Negative Split Finish' },
      { label: 'Marathon Engine', color: '#f97316', xpRequired: 700, technique: 'High-Output Recovery' },
      { label: 'Peak Cardio', color: '#a855f7', xpRequired: 1000, technique: 'Effortless Aerobic Flow' },
    ],
    soloLines: [
      'A steady rhythm kicks in around minute ten — lungs open, mind quiet, endorphins rolling.',
      'Intervals and steady strides leave your heart strong and your head remarkably clear.',
    ],
  },
  {
    id: 'mobility',
    label: 'Flexibility & Yoga',
    kind: 'fitness',
    summary: 'Breath-led yoga, joint mobility, and deep stretching that eases stiffness, stress, and soreness.',
    venues: ['gym', 'dojo', 'home', 'park'],
    homeGearIds: ['home-yoga-mat'],
    minutes: 35,
    energyCost: 7,
    hygieneCost: 10,
    hydrationCost: 8,
    proteinCost: 3,
    glucoseDrop: 10,
    soothesStress: true,
    ranks: [
      { label: 'Unwinding', color: '#9ca3af', xpRequired: 0, technique: 'Sun Salutation Flow' },
      { label: 'Supple', color: '#60a5fa', xpRequired: 100, technique: 'Thoracic & Hip Openers' },
      { label: 'Balanced', color: '#34d399', xpRequired: 240, technique: 'Breath-Led Balance' },
      { label: 'Flowing', color: '#f59e0b', xpRequired: 440, technique: 'Deep Yin Release' },
      { label: 'Centered', color: '#f97316', xpRequired: 700, technique: 'Seamless Vinyasa' },
      { label: 'Master Flow', color: '#a855f7', xpRequired: 1000, technique: 'Effortless Mobility' },
    ],
    soloLines: [
      'Slow exhales melt the tightness out of your shoulders and hips. Everything moves easier afterward.',
      'You flow through stretches and balance holds until your breath and posture settle into calm alignment.',
    ],
  },
  {
    id: 'calisthenics',
    label: 'Calisthenics & Bodyweight',
    kind: 'fitness',
    summary: 'Push-ups, pull-ups, dips, and core control anywhere — gym, park bars, or your living room floor.',
    venues: ['gym', 'park', 'home'],
    homeGearIds: ['home-pullup-bar', 'home-yoga-mat'],
    minutes: 40,
    energyCost: 14,
    hygieneCost: 22,
    hydrationCost: 13,
    proteinCost: 9,
    glucoseDrop: 16,
    ranks: [
      { label: 'Beginner', color: '#9ca3af', xpRequired: 0, technique: 'Strict Push-Ups & Plank' },
      { label: 'Bodyweight Solid', color: '#60a5fa', xpRequired: 100, technique: 'Pull-Up Progression' },
      { label: 'Athletic', color: '#34d399', xpRequired: 240, technique: 'L-Sit Core Hold' },
      { label: 'Lever Prep', color: '#f59e0b', xpRequired: 440, technique: 'Pistol Squat Balance' },
      { label: 'Gymnastic', color: '#f97316', xpRequired: 700, technique: 'Clean Muscle-Up Flow' },
      { label: 'Gravity Defier', color: '#a855f7', xpRequired: 1000, technique: 'Full-Body Lever Control' },
    ],
    soloLines: [
      'Crisp bodyweight sets — push-ups, core holds, and controlled reps that build wiry, functional strength.',
      'You drill clean bodyweight progressions until your core feels solid as cable.',
    ],
  },

  // 6 Distinct Martial Arts Styles
  {
    id: 'boxing',
    label: 'Boxing',
    kind: 'martial-art',
    summary: 'Crisp footwork, head movement, and sharp combinations on the heavy bag, mitts, and in the ring.',
    usesBeltExam: true,
    venues: ['dojo', 'gym', 'home', 'park'],
    homeGearIds: ['home-heavy-bag'],
    minutes: 50,
    energyCost: 18,
    hygieneCost: 30,
    hydrationCost: 18,
    proteinCost: 10,
    glucoseDrop: 22,
    ranks: [
      { label: 'Amateur', color: '#e5e7eb', xpRequired: 0, technique: 'Stance & High Guard' },
      { label: 'Novice Boxer', color: '#facc15', xpRequired: 100, technique: 'Snap Jab-Cross (1-2)' },
      { label: 'Club Boxer', color: '#22c55e', xpRequired: 240, technique: 'Slip, Roll & Pivot' },
      { label: 'Contender', color: '#3b82f6', xpRequired: 440, technique: 'Liver Hook & Angle Off' },
      { label: 'Regional Champ', color: '#92400e', xpRequired: 700, technique: 'Pull-Counter Timing' },
      { label: 'Ring Tactician', color: '#111827', xpRequired: 1000, technique: 'Sweet Science Mastery' },
    ],
    soloLines: [
      'Three-minute rounds of sharp jabs, crisp footwork, and head movement — sweat flying and rhythm locked in.',
      'Snap, pivot, breathe, reset. Your hands stay high and every combo lands cleaner than last week.',
    ],
  },
  {
    id: 'muay-thai',
    label: 'Muay Thai',
    kind: 'martial-art',
    summary: 'The Art of Eight Limbs — punches, roundhouse kicks, teeps, elbows, knees, and Thai clinch control.',
    usesBeltExam: true,
    venues: ['dojo', 'gym', 'home', 'park'],
    homeGearIds: ['home-heavy-bag'],
    minutes: 55,
    energyCost: 19,
    hygieneCost: 32,
    hydrationCost: 20,
    proteinCost: 11,
    glucoseDrop: 24,
    ranks: [
      { label: 'White Pra Jiad', color: '#e5e7eb', xpRequired: 0, technique: 'Rhythm & Teep Push Kick' },
      { label: 'Yellow Pra Jiad', color: '#facc15', xpRequired: 100, technique: 'Switch Roundhouse Kick' },
      { label: 'Green Pra Jiad', color: '#22c55e', xpRequired: 240, technique: 'Shin Check & Return' },
      { label: 'Blue Pra Jiad', color: '#3b82f6', xpRequired: 440, technique: 'Plum Clinch & Knees' },
      { label: 'Brown Pra Jiad', color: '#92400e', xpRequired: 700, technique: 'Close-Range Elbow Guard' },
      { label: 'Black Pra Jiad', color: '#111827', xpRequired: 1000, technique: 'Eight-Limbs Flow' },
    ],
    soloLines: [
      'Heavy kicks thud into rhythm with sharp teeps and clinch knees — exhilarating and fiercely grounding.',
      'You drill hip turn-over on roundhouse kicks and crisp teeps until your balance feels unshakeable.',
    ],
  },
  {
    id: 'bjj',
    label: 'Brazilian Jiu-Jitsu',
    kind: 'martial-art',
    summary: 'Leverage-based grappling, guard sweeps, escapes, and calm problem-solving on the tatami mats.',
    usesBeltExam: true,
    venues: ['dojo', 'home'],
    homeGearIds: ['home-yoga-mat'],
    minutes: 55,
    energyCost: 17,
    hygieneCost: 30,
    hydrationCost: 16,
    proteinCost: 10,
    glucoseDrop: 20,
    ranks: [
      { label: 'White Belt', color: '#f3f4f6', xpRequired: 0, technique: 'Hip Escape (Shrimp) & Bridge' },
      { label: 'Blue Belt', color: '#2563eb', xpRequired: 160, technique: 'Closed Guard Scissor Sweep' },
      { label: 'Purple Belt', color: '#7c3aed', xpRequired: 380, technique: 'Mount Armbar & Back Take' },
      { label: 'Brown Belt', color: '#78350f', xpRequired: 680, technique: 'Pressure Guard Passing' },
      { label: 'Black Belt', color: '#111827', xpRequired: 1000, technique: 'Effortless Leverage Flow' },
    ],
    soloLines: [
      'Hip escapes, inversions, and guard retention drills — physical chess that quiets every noisy thought.',
      'You work clean grappling transitions on the mat, staying relaxed and breathing through every frame.',
    ],
  },
  {
    id: 'karate',
    label: 'Karate',
    kind: 'martial-art',
    summary: 'Traditional striking, sharp stances, disciplined kata forms, and focused timing & composure.',
    usesBeltExam: true,
    venues: ['dojo', 'home', 'park'],
    homeGearIds: ['home-heavy-bag', 'home-yoga-mat'],
    minutes: 50,
    energyCost: 15,
    hygieneCost: 24,
    hydrationCost: 14,
    proteinCost: 9,
    glucoseDrop: 18,
    soothesStress: true,
    ranks: [
      { label: 'White Belt', color: '#f3f4f6', xpRequired: 0, technique: 'Zenkutsu-dachi & Reverse Punch' },
      { label: 'Yellow Belt', color: '#facc15', xpRequired: 100, technique: 'Age-uke Block & Mae-geri' },
      { label: 'Green Belt', color: '#22c55e', xpRequired: 240, technique: 'Heian Kata Sequence' },
      { label: 'Blue Belt', color: '#2563eb', xpRequired: 440, technique: 'Yoko-geri Side Thrust' },
      { label: 'Brown Belt', color: '#78350f', xpRequired: 700, technique: 'Ippon Kumite Timing' },
      { label: 'Black Belt (Shodan)', color: '#111827', xpRequired: 1000, technique: 'Zanshin & Complete Form' },
    ],
    soloLines: [
      'Crisp kihon drills and focused kata — every turn and breath sharpens your composure.',
      'You step through stances, blocks, and snaps of timing until the whole hall feels quiet and centered.',
    ],
  },
  {
    id: 'judo',
    label: 'Judo',
    kind: 'martial-art',
    summary: 'The Gentle Way — safe breakfalls (ukemi), off-balancing (kuzushi), and clean throws & pins.',
    usesBeltExam: true,
    venues: ['dojo', 'home'],
    homeGearIds: ['home-yoga-mat'],
    minutes: 55,
    energyCost: 17,
    hygieneCost: 28,
    hydrationCost: 16,
    proteinCost: 10,
    glucoseDrop: 20,
    ranks: [
      { label: 'White Belt', color: '#f3f4f6', xpRequired: 0, technique: 'Ukemi Safe Breakfalls' },
      { label: 'Yellow Belt', color: '#facc15', xpRequired: 100, technique: 'O-soto-gari Outer Reap' },
      { label: 'Green Belt', color: '#22c55e', xpRequired: 240, technique: 'Seoi-nage Shoulder Entry' },
      { label: 'Blue Belt', color: '#2563eb', xpRequired: 440, technique: 'Kuzushi Footwork Sweeps' },
      { label: 'Brown Belt', color: '#78350f', xpRequired: 700, technique: 'Combination Throw Chains' },
      { label: 'Black Belt (Shodan)', color: '#111827', xpRequired: 1000, technique: 'Fluid Randori Mastery' },
    ],
    soloLines: [
      'Crisp uchikomi entries and clean breakfalls — balance and timing click together effortlessly.',
      'You practice foot sweeps and kuzushi off-balancing drills until every pivot feels weightless.',
    ],
  },
  {
    id: 'taekwondo',
    label: 'Taekwondo',
    kind: 'martial-art',
    summary: 'Dynamic high kicks, agility, crisp poomsae forms, and explosive footwork.',
    usesBeltExam: true,
    venues: ['dojo', 'home', 'park'],
    homeGearIds: ['home-heavy-bag', 'home-yoga-mat'],
    minutes: 50,
    energyCost: 16,
    hygieneCost: 26,
    hydrationCost: 16,
    proteinCost: 9,
    glucoseDrop: 20,
    ranks: [
      { label: 'White Belt', color: '#f3f4f6', xpRequired: 0, technique: 'Front Snap Kick Chamber' },
      { label: 'Yellow Belt', color: '#facc15', xpRequired: 100, technique: 'Dollyo-chagi Roundhouse' },
      { label: 'Green Belt', color: '#22c55e', xpRequired: 240, technique: 'Taegeuk Poomsae Form' },
      { label: 'Blue Belt', color: '#2563eb', xpRequired: 440, technique: 'Side Kick Extension' },
      { label: 'Red Belt', color: '#dc2626', xpRequired: 700, technique: 'Spinning Back Kick' },
      { label: 'Black Belt (1st Dan)', color: '#111827', xpRequired: 1000, technique: 'Dynamic Aerial Combos' },
    ],
    soloLines: [
      'Snappy chambered kicks and bouncy footwork — agility and balance feel electric.',
      'You work through poomsae forms and crisp kicking combinations with clean hip extension.',
    ],
  },
];

// ---- Daily Group Class Timetable (Setting-Free for any Gym or Dojo) ----------------------------

export const SCHEDULED_CLASSES: readonly ScheduledClassDef[] = [
  // Gym Classes
  {
    id: 'class.morning-yoga',
    disciplineId: 'mobility',
    label: 'Morning Yoga Flow',
    venue: 'gym',
    startMin: hm(7),
    endMin: hm(10, 30),
    minutes: 45,
    instructorNote: 'Gentle sun salutations and hip mobility to wake up your joints.',
    dropInFee: 8,
  },
  {
    id: 'class.strength-foundations',
    disciplineId: 'strength',
    label: 'Strength & Barbell Clinic',
    venue: 'gym',
    startMin: hm(10, 30),
    endMin: hm(14, 30),
    minutes: 50,
    instructorNote: 'Coached compound lifts with crisp form cues and steady progression.',
    dropInFee: 9,
  },
  {
    id: 'class.hiit-cardio',
    disciplineId: 'cardio',
    label: 'HIIT & Conditioning Circuit',
    venue: 'gym',
    startMin: hm(15),
    endMin: hm(19, 30),
    minutes: 45,
    instructorNote: 'High-energy intervals on rowers, sleds, and floor stations.',
    dropInFee: 9,
  },
  {
    id: 'class.evening-stretch',
    disciplineId: 'calisthenics',
    label: 'Calisthenics & Core Lab',
    venue: 'gym',
    startMin: hm(19, 30),
    endMin: hm(22, 30),
    minutes: 45,
    instructorNote: 'Pull-ups, rings, handstands, and controlled bodyweight strength.',
    dropInFee: 8,
  },

  // Dojo Martial Arts Classes
  {
    id: 'class.boxing-fund',
    disciplineId: 'boxing',
    label: 'Boxing Padwork & Footwork',
    venue: 'dojo',
    startMin: hm(7),
    endMin: hm(11),
    minutes: 50,
    instructorNote: 'Focus mitts, heavy bag rounds, and crisp defensive slips.',
    dropInFee: 10,
  },
  {
    id: 'class.karate-kihon',
    disciplineId: 'karate',
    label: 'Karate Kihon & Kata',
    venue: 'dojo',
    startMin: hm(10),
    endMin: hm(14),
    minutes: 50,
    instructorNote: 'Traditional forms, sharp stances, and partner timing drills.',
    dropInFee: 10,
  },
  {
    id: 'class.muay-thai-pads',
    disciplineId: 'muay-thai',
    label: 'Muay Thai Pads & Clinch',
    venue: 'dojo',
    startMin: hm(13),
    endMin: hm(17, 30),
    minutes: 55,
    instructorNote: 'Thai pads, teeps, knees, and rhythmic eight-limb combinations.',
    dropInFee: 11,
  },
  {
    id: 'class.taekwondo-kicks',
    disciplineId: 'taekwondo',
    label: 'Taekwondo Kicks & Poomsae',
    venue: 'dojo',
    startMin: hm(15, 30),
    endMin: hm(19, 30),
    minutes: 50,
    instructorNote: 'Target paddles, flexible kicking mechanics, and forms.',
    dropInFee: 10,
  },
  {
    id: 'class.judo-throws',
    disciplineId: 'judo',
    label: 'Judo Throws & Randori',
    venue: 'dojo',
    startMin: hm(17),
    endMin: hm(20, 30),
    minutes: 55,
    instructorNote: 'Safe breakfalls, clean throws, and cooperative tatami randori.',
    dropInFee: 11,
  },
  {
    id: 'class.bjj-rolling',
    disciplineId: 'bjj',
    label: 'BJJ Technique & Open Mat',
    venue: 'dojo',
    startMin: hm(18),
    endMin: hm(22),
    minutes: 60,
    instructorNote: 'Guard sweeps, escapes, and friendly technical rolling.',
    dropInFee: 11,
  },
];

// ---- Registry & State Accessors ----------------------------------------------------------------

export function trainingDisciplines(game: Game): TrainingDisciplineDef[] {
  return game.content.customRegistry<TrainingDisciplineDef>(REGISTRY_ID)?.all() ?? [];
}

export function trainingDisciplineDef(game: Game, id: Id): TrainingDisciplineDef | undefined {
  return game.content.customRegistry<TrainingDisciplineDef>(REGISTRY_ID)?.get(id);
}

export function trainingStateOf(game: Game, who: Id): TrainingState {
  const raw = game.world.characters[who]?.flags.training as unknown as Partial<TrainingState> | undefined;
  return {
    disciplines: raw?.disciplines ? structuredClone(raw.disciplines) : {},
    memberships: raw?.memberships ? { ...raw.memberships } : {},
    totalSessions: raw?.totalSessions ?? 0,
  };
}

export function placeVenueKind(place: Place | undefined, who: Id): TrainingVenue | null {
  if (!place) return null;
  if (place.kind === 'dojo' || place.tags.includes('dojo') || place.tags.includes('martial-arts')) return 'dojo';
  if (place.kind === 'gym' || place.tags.includes('gym')) return 'gym';
  if (owns(place, who) && (place.kind === 'home' || place.tags.includes('home'))) return 'home';
  if (place.kind === 'park' || place.tags.includes('park')) return 'park';
  return null;
}

export function hasActiveMembership(game: Game, who: Id, venue: 'gym' | 'dojo'): boolean {
  const st = trainingStateOf(game, who);
  const now = game.world.time;
  return (st.memberships['all-access'] ?? -1) > now || (st.memberships[venue] ?? -1) > now;
}

export function homeTrainingGearOf(game: Game, who: Id): Id[] {
  const homeId = game.char(who).homeId;
  if (!homeId) return [];
  const placed = ((game.world.flags.furniture as Record<string, string[]> | undefined) ?? {})[homeId] ?? [];
  return placed.filter((id) => id.startsWith('home-'));
}

export interface DisciplineReport {
  def: TrainingDisciplineDef;
  xp: number;
  rankIndex: number;
  rank: RankTier;
  nextRank: RankTier | null;
  progressPct: number;
  readyForExam: boolean;
  unlockedTechniques: string[];
  sessions: number;
  sparringCount: number;
  homeGearBonus: boolean;
  canTrainHere: boolean;
}

export function trainingReport(
  game: Game,
  who: Id,
): {
  disciplines: DisciplineReport[];
  venue: TrainingVenue | null;
  memberships: { id: MembershipTier; label: string; active: boolean; daysLeft: number }[];
  classesNow: (ScheduledClassDef & { isLive: boolean; canJoinNow: boolean; fee: number })[];
  proteinBonusActive: boolean;
  homeGear: Id[];
  totalSessions: number;
} {
  const st = trainingStateOf(game, who);
  const place = game.world.places[game.char(who).location];
  const venue = placeVenueKind(place, who);
  const homeGear = homeTrainingGearOf(game, who);
  const now = game.world.time;
  const mod = minuteOfDay(now);
  const proteinBonusActive = vitalsOf(game, who).nutrients.protein >= 65;

  const disciplines: DisciplineReport[] = trainingDisciplines(game).map((def) => {
    const p = st.disciplines[def.id] ?? { xp: 0, rankIndex: 0, sessions: 0, sparringCount: 0 };
    const idx = Math.max(0, Math.min(def.ranks.length - 1, p.rankIndex));
    const rank = def.ranks[idx]!;
    const nextRank = def.ranks[idx + 1] ?? null;
    const prevReq = rank.xpRequired;
    const nextReq = nextRank ? nextRank.xpRequired : prevReq;
    const progressPct = nextRank ? Math.max(0, Math.min(100, Math.round(((p.xp - prevReq) / Math.max(1, nextReq - prevReq)) * 100))) : 100;
    const readyForExam = !!def.usesBeltExam && !!nextRank && p.xp >= nextRank.xpRequired;
    const unlockedTechniques = def.ranks.slice(0, idx + 1).map((r) => r.technique);
    const homeGearBonus = !!def.homeGearIds?.some((gid) => homeGear.includes(gid));
    const canTrainHere = venue !== null && (def.venues.includes(venue) || (venue === 'dojo' && def.kind === 'martial-art'));
    return {
      def,
      xp: Math.round(p.xp),
      rankIndex: idx,
      rank,
      nextRank,
      progressPct,
      readyForExam,
      unlockedTechniques,
      sessions: p.sessions,
      sparringCount: p.sparringCount,
      homeGearBonus,
      canTrainHere,
    };
  });

  const memberships = MEMBERSHIP_PLANS.map((m) => {
    const until = st.memberships[m.id] ?? -1;
    const active = until > now;
    const daysLeft = active ? Math.max(1, Math.ceil((until - now) / MINUTES_PER_DAY)) : 0;
    return { id: m.id, label: m.label, active, daysLeft };
  });

  const isPlaceOpen = !!place && game.isOpen(place);
  const classesNow = SCHEDULED_CLASSES.map((cl) => {
    const isLive = mod >= cl.startMin && mod < cl.endMin;
    const member = hasActiveMembership(game, who, cl.venue);
    const fee = member ? 0 : cl.dropInFee;
    const atRightVenue = (cl.venue === 'dojo' && venue === 'dojo') || (cl.venue === 'gym' && (venue === 'gym' || venue === 'dojo'));
    const canJoinNow = isLive && atRightVenue && isPlaceOpen && game.stat(who, MONEY) >= fee;
    return { ...cl, isLive, canJoinNow, fee };
  });

  return { disciplines, venue, memberships, classesNow, proteinBonusActive, homeGear, totalSessions: st.totalSessions };
}

function saveTraining(game: Game, who: Id, next: TrainingState): void {
  game.emit('training.update', { who, state: next as unknown as Json });
}

/** Purchase or extend a 30-day Gym, Dojo, or All-Access membership pass. */
export function buyTrainingMembership(game: Game, who: Id, tier: MembershipTier): { ok: boolean; message: string } {
  const plan = MEMBERSHIP_PLANS.find((m) => m.id === tier);
  if (!plan) return { ok: false, message: 'Unknown membership plan.' };
  if (game.stat(who, MONEY) < plan.price) return { ok: false, message: `Need ${money(plan.price)} for ${plan.label}.` };
  const st = trainingStateOf(game, who);
  const base = Math.max(game.world.time, st.memberships[tier] ?? 0);
  const until = base + plan.days * MINUTES_PER_DAY;
  pay(game, who, -plan.price, { with: plan.label, category: 'going out', note: 'Fitness/Dojo membership' });
  saveTraining(game, who, { ...st, memberships: { ...st.memberships, [tier]: until } });
  const msg = `Activated ${plan.label} — drop-in fees waived for ${plan.days} days!`;
  game.narrate(msg, 'good');
  return { ok: true, message: msg };
}

export interface ExerciseSafetyNotice {
  id: string;
  tone: 'warn' | 'good';
  text: string;
}

/** Live pre-workout physiological safety & recovery notices (Diabetes, Asthma, POTS, HRT). */
export function exerciseSafetyNotices(game: Game, who: Id): ExerciseSafetyNotice[] {
  const rep = vitalsReport(game, who);
  const v = rep.vitals;
  const chronic = chronicHealthOf(game, who);
  const notices: ExerciseSafetyNotice[] = [];

  if (v.diabetes.mode !== 'none' && v.diabetes.glucoseMgDl < 85) {
    notices.push({
      id: 'low-glucose',
      tone: 'warn',
      text: `Low glucose (${rep.diabetes.formatted}) — take glucose tabs or a snack before heavy cardio.`,
    });
  }
  const asthma = chronic.asthma;
  if (asthma) {
    const protectedDaily = asthma.lastDailyAt !== undefined && game.world.time - asthma.lastDailyAt < MINUTES_PER_DAY;
    if (!protectedDaily && asthma.flare >= 25) {
      notices.push({
        id: 'asthma',
        tone: 'warn',
        text: 'Asthma unprotected — take your preventer/reliever inhaler before intense cardio.',
      });
    }
  }
  if (chronic.pots && v.nutrients.hydration < 48) {
    notices.push({
      id: 'pots-hydration',
      tone: 'warn',
      text: 'POTS alert: low hydration — sip water before standing or heavy sets.',
    });
  }
  if ((rep.cycle.mode === 'estrogen-hrt' || rep.cycle.mode === 'testosterone-hrt') && !rep.cycle.doseDue && (rep.cycle.dosesLogged ?? 0) > 0) {
    notices.push({
      id: 'hrt-steady',
      tone: 'good',
      text: 'Steady HRT levels supporting smooth recovery.',
    });
  }
  return notices;
}

/** Shared exercise-induced Asthma, POTS hydration, and diabetic hypoglycemia checks. */
export function applyExercisePhysiologyGuards(game: Game, who: Id, intensity: 'high' | 'moderate' | 'gentle'): void {
  if (intensity === 'gentle') return;
  const v = vitalsOf(game, who);
  const chronic = { ...chronicHealthOf(game, who) };
  let cChanged = false;

  if (chronic.asthma) {
    const protectedDaily = chronic.asthma.lastDailyAt !== undefined && game.world.time - chronic.asthma.lastDailyAt < MINUTES_PER_DAY;
    if (!protectedDaily) {
      const add = intensity === 'high' ? 14 : 7;
      const nextFlare = Math.min(100, Math.round(chronic.asthma.flare + add));
      chronic.asthma = { ...chronic.asthma, flare: nextFlare };
      cChanged = true;
      if (nextFlare >= 55) {
        game.narrate('Your chest feels tight during intense effort — a puff of your reliever inhaler would clear your airways.', 'warn');
      }
    }
  }

  if (chronic.pots && v.nutrients.hydration < 45) {
    const add = intensity === 'high' ? 16 : 8;
    const nextFlare = Math.min(100, Math.round(chronic.pots.flare + add));
    chronic.pots = { ...chronic.pots, flare: nextFlare };
    cChanged = true;
    if (nextFlare >= 55) {
      game.narrate('Standing hard while dehydrated makes your pulse race — sip water and pause for a breath.', 'warn');
    }
  }

  if (cChanged) game.emit('chronic.update', { who, map: chronic as unknown as Json });

  if (v.diabetes.mode !== 'none' && v.diabetes.glucoseMgDl <= 72) {
    game.narrate('Your blood sugar dipped low during training — grab glucose tabs or a quick snack!', 'warn');
  }
}

/** Shared physiological, metabolic, nutrition & chronic-health effect for any training session. */
function applyWorkoutPhysiology(
  game: Game,
  who: Id,
  def: TrainingDisciplineDef,
  opts: { intensityMult?: number; socialGain?: number; xpGain: number; isSparring?: boolean },
): { proteinBonus: boolean; sore: boolean } {
  const mult = opts.intensityMult ?? 1;
  const v = vitalsOf(game, who);
  const proteinBonus = v.nutrients.protein >= 65;

  // 1. Core stats: Fitness, Vitality, Composure (martial arts/yoga), Energy, Hygiene, Fun, Social
  const stats: Record<string, number> = {
    'need.energy': -Math.round(def.energyCost * mult),
    'need.hygiene': -Math.round(def.hygieneCost * mult),
    'need.fun': Math.round((def.soothesStress ? 10 : 8) * mult),
    'skill.fitness': Math.round(Math.max(0.6, 2.4 - game.stat(who, 'skill.fitness') / 55) * mult * 10) / 10,
  };
  if (opts.socialGain) stats['need.social'] = opts.socialGain;
  if (game.content.stats.has(ATTRIBUTES.vitality)) stats[ATTRIBUTES.vitality] = Math.round(0.35 * mult * 100) / 100;
  if ((def.kind === 'martial-art' || def.soothesStress) && game.content.stats.has(ATTRIBUTES.composure)) {
    stats[ATTRIBUTES.composure] = Math.round(0.35 * mult * 100) / 100;
  }
  game.addStats(who, stats);

  // 2. Nutrition & Glucose/Hormone response: drains hydration & protein, lowers blood glucose, lifts serotonin, lowers cortisol
  absorbNutrients(
    game,
    who,
    {
      hydration: -Math.round(def.hydrationCost * mult),
      protein: -Math.round(def.proteinCost * mult),
    },
    { carbsGrams: 0 },
  );
  const afterV = vitalsOf(game, who);
  const nextMg = Math.max(66, Math.round(afterV.diabetes.glucoseMgDl - def.glucoseDrop * mult));
  const nextH = {
    ...afterV.hormones,
    serotonin: clamp(afterV.hormones.serotonin + (def.soothesStress ? 10 : 8)),
    cortisol: clamp(afterV.hormones.cortisol - (def.soothesStress ? 12 : 6)),
  };
  game.emit('vitals.update', {
    who,
    vitals: {
      ...afterV,
      hormones: nextH,
      diabetes: { ...afterV.diabetes, prevGlucoseMgDl: afterV.diabetes.glucoseMgDl, glucoseMgDl: nextMg },
    } as unknown as Json,
  });

  // 3. Conditions: Endorphins + mild good soreness on heavy sessions (cleared by Mobility/Yoga!)
  if (game.content.conditions.has('endorphins')) {
    game.addCondition(who, 'endorphins', def.soothesStress ? 2 : 3);
  }
  let sore = false;
  if (def.soothesStress) {
    game.removeCondition(who, 'muscle-soreness');
    // Soothe chronic pain, anxiety, or insomnia flare buildup gently!
    const chronic = { ...chronicHealthOf(game, who) };
    let cChanged = false;
    for (const cid of ['chronic-pain', 'anxiety', 'insomnia']) {
      if (chronic[cid]) {
        chronic[cid] = { ...chronic[cid]!, flare: Math.max(0, Math.round(chronic[cid]!.flare - 20)) };
        cChanged = true;
      }
    }
    if (cChanged) game.emit('chronic.update', { who, map: chronic as unknown as Json });
  } else if (def.energyCost * mult >= 16 && !proteinBonus && game.content.conditions.has('muscle-soreness')) {
    game.addCondition(who, 'muscle-soreness', 10);
    sore = true;
  }

  applyExercisePhysiologyGuards(game, who, def.soothesStress ? 'gentle' : def.energyCost * mult >= 14 ? 'high' : 'moderate');

  const discZones: Record<string, { primary: string[]; secondary: string[] }> = {
    boxing: { primary: ['shoulders', 'triceps', 'cardio'], secondary: ['chest', 'abs', 'calves'] },
    'muay-thai': { primary: ['shoulders', 'glutes', 'quads', 'cardio'], secondary: ['calves', 'abs', 'triceps'] },
    bjj: { primary: ['upper-back', 'forearms', 'abs'], secondary: ['lower-back', 'glutes', 'biceps'] },
    judo: { primary: ['upper-back', 'forearms', 'glutes'], secondary: ['hamstrings', 'lower-back', 'abs'] },
    karate: { primary: ['quads', 'shoulders', 'abs'], secondary: ['calves', 'triceps', 'mobility'] },
    taekwondo: { primary: ['quads', 'hamstrings', 'glutes', 'mobility'], secondary: ['calves', 'abs', 'cardio'] },
    strength: { primary: ['chest', 'upper-back', 'quads', 'glutes'], secondary: ['shoulders', 'hamstrings', 'lower-back', 'biceps', 'triceps'] },
    cardio: { primary: ['cardio', 'quads', 'calves'], secondary: ['glutes', 'hamstrings'] },
    calisthenics: { primary: ['chest', 'upper-back', 'abs'], secondary: ['triceps', 'biceps', 'shoulders', 'quads'] },
    mobility: { primary: ['mobility'], secondary: ['hamstrings', 'lower-back', 'shoulders'] },
  };
  const dz = discZones[def.id] ?? { primary: ['cardio'], secondary: [] };
  applyBodyZoneTraining(game, who, dz.primary, {
    secondaryZones: dz.secondary,
    setsWorked: Math.max(2, Math.round(mult * 3)),
    intensity: Math.max(0.6, mult),
    soothesSoreness: def.soothesStress,
    proteinBonus,
  });

  return { proteinBonus, sore };
}

/** Run a solo or venue-based training session (Gym, Dojo, Home self-training, or Outdoor Park). */
export function trainDiscipline(game: Game, who: Id, disciplineId: Id): { ok: boolean; xpGained: number; promoted?: string; message: string } {
  const def = trainingDisciplineDef(game, disciplineId);
  if (!def) return { ok: false, xpGained: 0, message: 'Unknown discipline.' };
  const place = game.world.places[game.char(who).location];
  const venue = placeVenueKind(place, who);
  if (!venue) return { ok: false, xpGained: 0, message: 'Head to a Gym, Dojo, Park, or your Home to train.' };
  if (venue === 'gym' || venue === 'dojo') {
    if (!place || !game.isOpen(place)) return { ok: false, xpGained: 0, message: `${place?.name ?? 'This venue'} is closed right now.` };
  }
  if (!def.venues.includes(venue) && !(venue === 'dojo' && def.kind === 'martial-art')) {
    return { ok: false, xpGained: 0, message: `${def.label} requires a ${def.venues.join(' or ')}.` };
  }
  if (game.stat(who, 'need.energy') < Math.max(12, def.energyCost)) {
    return { ok: false, xpGained: 0, message: 'Too tired to train safely — grab a meal or rest first.' };
  }

  // Entry fee at Gym/Dojo if not a member
  let fee = 0;
  if (venue === 'gym' || venue === 'dojo') {
    if (!hasActiveMembership(game, who, venue)) {
      fee = venue === 'dojo' ? 8 : 6;
      if (game.stat(who, MONEY) < fee)
        return { ok: false, xpGained: 0, message: `Drop-in costs ${money(fee, { compact: true })} (or get a monthly membership).` };
      pay(game, who, -fee, { with: place!.name, category: 'going out', note: `${def.label} drop-in` });
    }
  }

  const homeGear = venue === 'home' ? homeTrainingGearOf(game, who) : [];
  const gearBonus = venue === 'home' && !!def.homeGearIds?.some((gid) => homeGear.includes(gid));
  const proteinBonus = vitalsOf(game, who).nutrients.protein >= 65;

  const baseXp = venue === 'dojo' || venue === 'gym' ? 32 : gearBonus ? 30 : 22;
  const xpGained = Math.round(baseXp * (proteinBonus ? 1.2 : 1));

  game.advance(def.minutes);
  const phys = applyWorkoutPhysiology(game, who, def, { xpGain: xpGained });

  const st = trainingStateOf(game, who);
  const cur = st.disciplines[def.id] ?? { xp: 0, rankIndex: 0, sessions: 0, sparringCount: 0 };
  const nextXp = Math.min(1200, cur.xp + xpGained);
  let nextRankIdx = cur.rankIndex;
  let promoted: string | undefined;

  // Non-exam fitness disciplines advance automatically; martial arts unlock Belt Exam readiness!
  if (!def.usesBeltExam) {
    while (nextRankIdx + 1 < def.ranks.length && nextXp >= def.ranks[nextRankIdx + 1]!.xpRequired) {
      nextRankIdx += 1;
      promoted = def.ranks[nextRankIdx]!.label;
    }
  }

  const nextState: TrainingState = {
    ...st,
    totalSessions: st.totalSessions + 1,
    disciplines: {
      ...st.disciplines,
      [def.id]: { ...cur, xp: nextXp, rankIndex: nextRankIdx, sessions: cur.sessions + 1, lastTrainedAt: game.world.time },
    },
  };
  saveTraining(game, who, nextState);

  const line = def.soloLines[nextState.totalSessions % def.soloLines.length]!;
  const readyExam = !!def.usesBeltExam && nextRankIdx + 1 < def.ranks.length && nextXp >= def.ranks[nextRankIdx + 1]!.xpRequired;
  const extras = [
    gearBonus ? 'home gear bonus' : '',
    phys.proteinBonus ? 'high-protein +20% XP' : '',
    promoted ? `Reached ${promoted}!` : readyExam ? `Ready for ${def.ranks[nextRankIdx + 1]!.label} Exam at the Dojo!` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const msg = `${def.label} (+${xpGained} XP)${extras ? ` — ${extras}` : ''}.`;
  game.narrate(`${line} (${msg})`, promoted || readyExam ? 'good' : 'info');
  if (promoted && game.char(who).isPlayer) {
    game.remember(who, [], `Reached ${promoted} in ${def.label} — unlocked ${def.ranks[nextRankIdx]!.technique}.`, { kind: 'life', salience: 5 });
  }
  return { ok: true, xpGained, promoted, message: msg };
}

/** Attend a scheduled group fitness or martial arts class (+35% XP, instructor cues, social warmth). */
export function attendTrainingClass(game: Game, who: Id, classId: Id): { ok: boolean; xpGained: number; message: string } {
  const cl = SCHEDULED_CLASSES.find((c) => c.id === classId);
  if (!cl) return { ok: false, xpGained: 0, message: 'Class not found.' };
  const def = trainingDisciplineDef(game, cl.disciplineId);
  if (!def) return { ok: false, xpGained: 0, message: 'Discipline not found.' };

  const place = game.world.places[game.char(who).location];
  const venue = placeVenueKind(place, who);
  const atRightVenue = (cl.venue === 'dojo' && venue === 'dojo') || (cl.venue === 'gym' && (venue === 'gym' || venue === 'dojo'));
  if (!atRightVenue || !place || !game.isOpen(place)) {
    return { ok: false, xpGained: 0, message: `Head to an open ${cl.venue === 'dojo' ? 'Dojo' : 'Gym'} to join ${cl.label}.` };
  }
  const mod = minuteOfDay(game.world.time);
  if (mod < cl.startMin || mod >= cl.endMin) {
    return { ok: false, xpGained: 0, message: `${cl.label} isn't running right now.` };
  }
  if (game.stat(who, 'need.energy') < Math.max(12, def.energyCost)) {
    return { ok: false, xpGained: 0, message: 'Too tired for a full group class — rest or eat first.' };
  }

  const fee = hasActiveMembership(game, who, cl.venue) ? 0 : cl.dropInFee;
  if (fee > 0) {
    if (game.stat(who, MONEY) < fee)
      return { ok: false, xpGained: 0, message: `Class drop-in is ${money(fee, { compact: true })} (free with membership).` };
    pay(game, who, -fee, { with: place.name, category: 'going out', note: cl.label });
  }

  const proteinBonus = vitalsOf(game, who).nutrients.protein >= 65;
  const xpGained = Math.round(44 * (proteinBonus ? 1.2 : 1));
  game.advance(cl.minutes);
  applyWorkoutPhysiology(game, who, def, { intensityMult: 1.05, socialGain: 14, xpGain: xpGained });

  const st = trainingStateOf(game, who);
  const cur = st.disciplines[def.id] ?? { xp: 0, rankIndex: 0, sessions: 0, sparringCount: 0 };
  const nextXp = Math.min(1200, cur.xp + xpGained);
  let nextRankIdx = cur.rankIndex;
  let promoted: string | undefined;
  if (!def.usesBeltExam) {
    while (nextRankIdx + 1 < def.ranks.length && nextXp >= def.ranks[nextRankIdx + 1]!.xpRequired) {
      nextRankIdx += 1;
      promoted = def.ranks[nextRankIdx]!.label;
    }
  }
  saveTraining(game, who, {
    ...st,
    totalSessions: st.totalSessions + 1,
    disciplines: {
      ...st.disciplines,
      [def.id]: { ...cur, xp: nextXp, rankIndex: nextRankIdx, sessions: cur.sessions + 1, lastTrainedAt: game.world.time },
    },
  });

  const msg = `Completed ${cl.label} (+${xpGained} ${def.label} XP, +Social)${promoted ? ` · Reached ${promoted}!` : ''}.`;
  game.narrate(`${cl.instructorNote} The class energy carries you through every round. (${msg})`, 'good');
  return { ok: true, xpGained, message: msg };
}

/** Friendly technical light sparring at a Dojo (high martial arts XP, composure, & social camaraderie; zero harsh injury spam). */
export function runSparringSession(game: Game, who: Id, disciplineId: Id): { ok: boolean; xpGained: number; message: string } {
  const def = trainingDisciplineDef(game, disciplineId);
  if (!def || def.kind !== 'martial-art') return { ok: false, xpGained: 0, message: 'Pick a martial art for sparring.' };
  const place = game.world.places[game.char(who).location];
  if (placeVenueKind(place, who) !== 'dojo' || !place || !game.isOpen(place)) {
    return { ok: false, xpGained: 0, message: 'Light technical sparring is held on the open mats at an open Dojo.' };
  }
  if (game.stat(who, 'need.energy') < 20) return { ok: false, xpGained: 0, message: 'Too fatigued to spar cleanly — rest first.' };
  if (!hasActiveMembership(game, who, 'dojo')) {
    if (game.stat(who, MONEY) < 8)
      return { ok: false, xpGained: 0, message: `Open mat drop-in is ${money(8, { compact: true })} (free with Dojo membership).` };
    pay(game, who, -8, { with: place.name, category: 'going out', note: `${def.label} sparring` });
  }

  const proteinBonus = vitalsOf(game, who).nutrients.protein >= 65;
  const xpGained = Math.round(52 * (proteinBonus ? 1.2 : 1));
  game.advance(45);
  applyWorkoutPhysiology(game, who, def, { intensityMult: 1.15, socialGain: 16, xpGain: xpGained, isSparring: true });

  const st = trainingStateOf(game, who);
  const cur = st.disciplines[def.id] ?? { xp: 0, rankIndex: 0, sessions: 0, sparringCount: 0 };
  saveTraining(game, who, {
    ...st,
    totalSessions: st.totalSessions + 1,
    disciplines: {
      ...st.disciplines,
      [def.id]: {
        ...cur,
        xp: Math.min(1200, cur.xp + xpGained),
        sessions: cur.sessions + 1,
        sparringCount: cur.sparringCount + 1,
        lastTrainedAt: game.world.time,
      },
    },
  });

  const msg = `Friendly technical ${def.label} sparring (+${xpGained} XP, +Composure, +Social).`;
  game.narrate(
    `Five crisp, respectful rounds of light ${def.label} sparring — tapping gloves, trading timing, and smiling at the bell. (${msg})`,
    'good',
  );
  return { ok: true, xpGained, message: msg };
}

/** Formal Belt / Rank Grading Exam at a Dojo once XP meets the next tier threshold. */
export function takeBeltExam(game: Game, who: Id, disciplineId: Id): { ok: boolean; newRank?: RankTier; message: string } {
  const def = trainingDisciplineDef(game, disciplineId);
  if (!def || !def.usesBeltExam) return { ok: false, message: 'This discipline does not require a belt exam.' };
  const place = game.world.places[game.char(who).location];
  if (placeVenueKind(place, who) !== 'dojo' || !place || !game.isOpen(place)) {
    return { ok: false, message: 'Belt & rank grading exams are held at an open Dojo.' };
  }
  const st = trainingStateOf(game, who);
  const cur = st.disciplines[def.id] ?? { xp: 0, rankIndex: 0, sessions: 0, sparringCount: 0 };
  const next = def.ranks[cur.rankIndex + 1];
  if (!next) return { ok: false, message: `You've already reached the highest rank in ${def.label}!` };
  if (cur.xp < next.xpRequired) {
    return { ok: false, message: `Need ${next.xpRequired - Math.round(cur.xp)} more ${def.label} XP before testing for ${next.label}.` };
  }
  if (game.stat(who, 'need.energy') < 18) return { ok: false, message: 'Rest up before taking your belt exam.' };

  game.advance(50);
  applyWorkoutPhysiology(game, who, def, { intensityMult: 1.1, socialGain: 12, xpGain: 25 });

  const nextIdx = cur.rankIndex + 1;
  saveTraining(game, who, {
    ...st,
    totalSessions: st.totalSessions + 1,
    disciplines: {
      ...st.disciplines,
      [def.id]: { ...cur, rankIndex: nextIdx, sessions: cur.sessions + 1, lastTrainedAt: game.world.time },
    },
  });
  if (game.content.conditions.has('belt-promoted')) {
    game.addCondition(who, 'belt-promoted', 24);
  }
  const msg = `Passed your ${def.label} grading! Earned ${next.label} and unlocked "${next.technique}".`;
  if (game.char(who).isPlayer) {
    game.remember(who, [], `Earned my ${next.label} in ${def.label} at ${place.name} (unlocked ${next.technique}).`, { kind: 'life', salience: 6 });
  }
  game.narrate(`You bow onto the mat, demonstrate crisp technique under the instructor's gaze, and earn your ${next.label}!`, 'good');
  return { ok: true, newRank: next, message: msg };
}

/** Modular registration helper for built-in and third-party fitness or martial arts disciplines. */
export function registerTrainingDiscipline(api: ModApi, def: TrainingDisciplineDef): void {
  api.registry<TrainingDisciplineDef>(REGISTRY_ID).add(def);
}

export function registerTrainingSystem(api: ModApi): void {
  api.defineRegistry<TrainingDisciplineDef>(REGISTRY_ID);
  for (const def of BUILTIN_TRAINING_DISCIPLINES) {
    registerTrainingDiscipline(api, def);
  }

  api.condition({
    id: 'muscle-soreness',
    label: 'Good muscle soreness',
    description: 'Pleasantly tired muscles after a solid training session — protein, sleep, or yoga speeds recovery.',
    tone: 'neutral',
    category: 'physical',
    mood: -1,
    remedyHint: 'Do a quick Mobility & Yoga stretch, eat protein, or get a full night of sleep.',
  });
  api.condition({
    id: 'belt-promoted',
    label: 'Belt promoted!',
    description: 'Proud glow after passing a martial arts grading exam.',
    tone: 'good',
    category: 'physical',
    mood: 8,
    gains: { 'skill.fitness': 1.15, 'attribute.composure': 1.15 },
    remedyHint: 'Enjoy the momentum of your new rank!',
  });

  api.event<{ who: Id; state: Json }>({
    id: 'training.update',
    reduce(world, d) {
      const c = world.characters[d.who];
      if (c) c.flags.training = structuredClone(d.state);
    },
    describe: () => null,
  });

  // Quick solo park run / calisthenics & home self-training actions in All Actions menu
  api.action({
    id: 'core-life.self-train',
    label: 'Self-train (bodyweight / forms)',
    category: 'Fitness',
    priority: 52,
    note: 'Calisthenics / Yoga / Shadowboxing',
    visible: (ctx) => {
      const v = placeVenueKind(ctx.place, ctx.actor.id);
      return v === 'home' || v === 'park';
    },
    available: (ctx) => (ctx.game.stat(ctx.actor.id, 'need.energy') >= 15 ? true : 'Too tired to train right now.'),
    minutes: 35,
    perform(ctx) {
      const v = placeVenueKind(ctx.place, ctx.actor.id);
      const disc = v === 'park' ? 'cardio' : 'calisthenics';
      trainDiscipline(ctx.game, ctx.actor.id, disc);
    },
  });
}
