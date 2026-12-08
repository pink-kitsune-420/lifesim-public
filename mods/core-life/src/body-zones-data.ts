// Pure leaf definitions for the built-in 14 anatomical & systemic body zones.
// Kept in a dependency-free module so `body-schemas.ts` and `body-conditioning.ts`
// share them cleanly without circular imports.

export type BuiltinBodyZoneId =
  | 'chest'
  | 'shoulders'
  | 'upper-back'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'abs'
  | 'lower-back'
  | 'glutes'
  | 'quads'
  | 'hamstrings'
  | 'calves'
  | 'cardio'
  | 'mobility';

export type BodyZoneId = BuiltinBodyZoneId | (string & {});
export type BodyRegion = 'upper' | 'core' | 'lower' | 'systemic';
export type BodyViewSide = 'front' | 'back' | 'both' | 'systemic';
export type ZoneRecoveryState = 'fresh' | 'worked' | 'sore';
export type ZoneTierLabel = 'Untrained' | 'Active' | 'Toned' | 'Athletic' | 'Peak';
export type WeeklyVolumeStatus = 'low' | 'optimal' | 'high';

export interface BodyZoneDef {
  id: BodyZoneId;
  label: string;
  shortLabel: string;
  region: BodyRegion;
  side: BodyViewSide;
  perkTitle: string;
  perkSummary: string;
  /** Target weekly working-set window for optimal adaptation [min, max]. */
  optimalWeeklySets: readonly [number, number];
  muscleTags: readonly string[];
  /** Natural descriptors unlocked at levels 30+, 60+, and 85+. */
  descriptors: readonly [string, string, string];
}

export type BodyZoneMeta = BodyZoneDef;

export const BODY_ZONE_LIST: readonly BodyZoneDef[] = [
  // ---- Upper Body (6) ----
  {
    id: 'chest',
    label: 'Chest (Pecs)',
    shortLabel: 'Chest',
    region: 'upper',
    side: 'front',
    perkTitle: 'Pressing Power',
    perkSummary: 'Stronger pushing movements, bench/push-up output, and punching force.',
    optimalWeeklySets: [6, 16],
    muscleTags: ['chest'],
    descriptors: ['toned chest', 'strong upper frame', 'powerful chest & press'],
  },
  {
    id: 'shoulders',
    label: 'Shoulders (Delts)',
    shortLabel: 'Shoulders',
    region: 'upper',
    side: 'both',
    perkTitle: 'Overhead & Guard Stability',
    perkSummary: 'Steadier overhead lifts, crisp boxing guard endurance, and broad posture.',
    optimalWeeklySets: [6, 16],
    muscleTags: ['shoulders', 'striking'],
    descriptors: ['squared shoulders', 'defined delts', 'broad-shouldered silhouette'],
  },
  {
    id: 'upper-back',
    label: 'Upper Back & Lats',
    shortLabel: 'Upper Back',
    region: 'upper',
    side: 'back',
    perkTitle: 'Posture & Carry Support',
    perkSummary: 'Supports heavier bags comfortably and keeps your shoulders tall all day.',
    optimalWeeklySets: [8, 18],
    muscleTags: ['back', 'upper-back', 'lats', 'grappling'],
    descriptors: ['upright back', 'strong lats & upper back', 'athletic V-taper posture'],
  },
  {
    id: 'biceps',
    label: 'Biceps',
    shortLabel: 'Biceps',
    region: 'upper',
    side: 'front',
    perkTitle: 'Lifting & Pulling Ease',
    perkSummary: 'Makes hauling groceries, boxes, and pulling workouts feel noticeably lighter.',
    optimalWeeklySets: [6, 14],
    muscleTags: ['biceps', 'arms'],
    descriptors: ['capable arms', 'defined biceps', 'strong, sculpted arms'],
  },
  {
    id: 'triceps',
    label: 'Triceps',
    shortLabel: 'Triceps',
    region: 'upper',
    side: 'back',
    perkTitle: 'Lockout & Strike Snap',
    perkSummary: 'Boosts press lockouts, dips, and crisp snap on straight punches.',
    optimalWeeklySets: [6, 14],
    muscleTags: ['triceps', 'arms'],
    descriptors: ['firm arms', 'crisp pressing strength', 'explosive lockout power'],
  },
  {
    id: 'forearms',
    label: 'Forearms & Grip',
    shortLabel: 'Forearms',
    region: 'upper',
    side: 'both',
    perkTitle: 'Iron Grip & Carry Bonus',
    perkSummary: 'Expands comfortable carry capacity and improves barbell, pull-up, and grappling control.',
    optimalWeeklySets: [4, 12],
    muscleTags: ['forearms', 'grip', 'grappling'],
    descriptors: ['firm grip', 'strong forearms', 'iron-grip endurance'],
  },

  // ---- Core & Spine (2) ----
  {
    id: 'abs',
    label: 'Abs & Obliques',
    shortLabel: 'Abs',
    region: 'core',
    side: 'front',
    perkTitle: 'Core Stability & Poise',
    perkSummary: 'Stabilizes every lift and strike while lowering slip/twist injury risk.',
    optimalWeeklySets: [6, 16],
    muscleTags: ['abs', 'obliques', 'core'],
    descriptors: ['steady core', 'toned midsection', 'rock-solid core poise'],
  },
  {
    id: 'lower-back',
    label: 'Lower Back & Spine',
    shortLabel: 'Lower Back',
    region: 'core',
    side: 'back',
    perkTitle: 'Spine & Hinge Resilience',
    perkSummary: 'Protects your back when lifting heavy loads and supports healthy all-day posture.',
    optimalWeeklySets: [4, 12],
    muscleTags: ['lower-back', 'core', 'back'],
    descriptors: ['resilient posture', 'strong posterior chain', 'unshakable spine support'],
  },

  // ---- Lower Body (4) ----
  {
    id: 'glutes',
    label: 'Glutes',
    shortLabel: 'Glutes',
    region: 'lower',
    side: 'back',
    perkTitle: 'Hip Drive & Stride Power',
    perkSummary: 'Powers sprints, stairs, cycling climbs, and heavy lower-body hinges.',
    optimalWeeklySets: [6, 16],
    muscleTags: ['glutes', 'legs'],
    descriptors: ['strong hip drive', 'athletic glute power', 'explosive lower-body stride'],
  },
  {
    id: 'quads',
    label: 'Quads',
    shortLabel: 'Quads',
    region: 'lower',
    side: 'front',
    perkTitle: 'Walking & Cycling Pace',
    perkSummary: 'Speeds up walking and cycling across town with less leg fatigue.',
    optimalWeeklySets: [6, 16],
    muscleTags: ['quads', 'legs'],
    descriptors: ['springy legs', "strong runner's quads", 'tireless cycling & climbing legs'],
  },
  {
    id: 'hamstrings',
    label: 'Hamstrings',
    shortLabel: 'Hamstrings',
    region: 'lower',
    side: 'back',
    perkTitle: 'Sprint & Knee Protection',
    perkSummary: 'Balances knee mechanics, powers kicks, and reduces lower-body sprain risk.',
    optimalWeeklySets: [6, 14],
    muscleTags: ['hamstrings', 'legs'],
    descriptors: ['balanced stride', 'springy hamstrings', 'fast, resilient legs'],
  },
  {
    id: 'calves',
    label: 'Calves',
    shortLabel: 'Calves',
    region: 'lower',
    side: 'both',
    perkTitle: 'Footwork & Ankle Spring',
    perkSummary: 'Lighter footwork on jump rope, boxing rounds, and long city walks.',
    optimalWeeklySets: [4, 14],
    muscleTags: ['calves', 'legs'],
    descriptors: ['light on your feet', 'defined calves', 'spring-loaded footwork'],
  },

  // ---- Systemic Conditioning (2) ----
  {
    id: 'cardio',
    label: 'Cardio (Heart & VO2)',
    shortLabel: 'Cardio',
    region: 'systemic',
    side: 'systemic',
    perkTitle: 'Everyday Endurance',
    perkSummary: 'Slower daytime energy drain and smoother recovery between active blocks.',
    optimalWeeklySets: [4, 14],
    muscleTags: ['cardio'],
    descriptors: ['easy breath', 'deep endurance', 'unshakable stamina'],
  },
  {
    id: 'mobility',
    label: 'Mobility & Joints',
    shortLabel: 'Mobility',
    region: 'systemic',
    side: 'systemic',
    perkTitle: 'Rapid Recovery',
    perkSummary: 'Clears muscle soreness up to 45% faster and deepens overnight rest.',
    optimalWeeklySets: [3, 12],
    muscleTags: ['mobility'],
    descriptors: ['relaxed joints', 'limber & fluid', 'supple, effortless movement'],
  },
];

export const BODY_ZONE_BY_ID: Record<string, BodyZoneDef> = Object.fromEntries(BODY_ZONE_LIST.map((z) => [z.id, z]));

export const BODY_REGION_LABELS: Record<BodyRegion, string> = {
  upper: 'Upper Body',
  core: 'Core & Spine',
  lower: 'Lower Body',
  systemic: 'Cardio & Mobility',
};
