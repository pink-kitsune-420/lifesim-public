// Data-Driven Body Schema Registry (Human, Winged/Fantasy, Anthro/Tailed, Cybernetic/Android & Modded).
// Every schema defines its own anatomical regions, zones, normalized SVG hotspots (0..140 x 0..220),
// recovery vocabulary, and perk weights — 100% deterministic, event-sourced, and replay-safe.

import type { Game, Id, ModApi } from '@lifesim/engine';
import { BODY_ZONE_LIST, type BodyZoneDef, type ZoneRecoveryState } from './body-zones-data';

export type HotspotShape =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; rx?: number }
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { kind: 'path'; d: string };

export interface BodyRegionDef {
  id: string;
  label: string;
  order: number;
}

export interface SchemaZoneDef extends BodyZoneDef {
  /** Normalized SVG shapes rendered on the Front silhouette (0..140 x 0..220). */
  frontShapes?: readonly HotspotShape[];
  /** Normalized SVG shapes rendered on the Back silhouette (0..140 x 0..220). */
  backShapes?: readonly HotspotShape[];
}

export interface BodySchemaDef {
  id: Id;
  label: string;
  shortLabel: string;
  speciesTag: string;
  summary: string;
  /** Decorative silhouette base shapes (head, neck, optional ears/wings/antennae outline). */
  silhouetteBase: {
    front: readonly HotspotShape[];
    back: readonly HotspotShape[];
  };
  /** Custom recovery state labels (e.g., Fresh/Worked/Sore vs Nominal/Warm/Overheated). */
  recoveryLabels: Record<ZoneRecoveryState, string>;
  /** Plain-English hint for how this body recovers. */
  recoveryMethodHint: string;
  regions: readonly BodyRegionDef[];
  zones: readonly SchemaZoneDef[];
  /** Optional innate multipliers for species/chassis perks. */
  innatePerks?: {
    travelSpeedBonus?: number; // extra speed reduction (e.g., 0.08 = 8% faster)
    carryBonusKg?: number; // innate extra comfortable carry kg
    sprainRiskMult?: number; // innate sprain multiplier (e.g., 0.65)
    recoveryBonus?: number; // innate recovery speed bonus
  };
}

const SCHEMA_REGISTRY_ID = 'body-schemas';

// Normalized anatomical hotspot shapes for the 14 standard human zones
const HUMAN_ZONE_SHAPES: Record<string, { front?: HotspotShape[]; back?: HotspotShape[] }> = {
  shoulders: {
    front: [
      { kind: 'ellipse', cx: 39, cy: 47, rx: 11, ry: 8 },
      { kind: 'ellipse', cx: 101, cy: 47, rx: 11, ry: 8 },
    ],
    back: [
      { kind: 'ellipse', cx: 39, cy: 47, rx: 11, ry: 8 },
      { kind: 'ellipse', cx: 101, cy: 47, rx: 11, ry: 8 },
    ],
  },
  chest: { front: [{ kind: 'path', d: 'M47,42 Q70,38 93,42 L91,71 Q70,75 49,71 Z' }] },
  'upper-back': { back: [{ kind: 'path', d: 'M46,40 L94,40 L89,84 L51,84 Z' }] },
  biceps: {
    front: [
      { kind: 'rect', x: 26, y: 55, w: 14, h: 28, rx: 6 },
      { kind: 'rect', x: 100, y: 55, w: 14, h: 28, rx: 6 },
    ],
  },
  triceps: {
    back: [
      { kind: 'rect', x: 26, y: 55, w: 14, h: 28, rx: 6 },
      { kind: 'rect', x: 100, y: 55, w: 14, h: 28, rx: 6 },
    ],
  },
  forearms: {
    front: [
      { kind: 'rect', x: 22, y: 85, w: 13, h: 30, rx: 6 },
      { kind: 'rect', x: 105, y: 85, w: 13, h: 30, rx: 6 },
    ],
    back: [
      { kind: 'rect', x: 22, y: 85, w: 13, h: 30, rx: 6 },
      { kind: 'rect', x: 105, y: 85, w: 13, h: 30, rx: 6 },
    ],
  },
  abs: { front: [{ kind: 'rect', x: 49, y: 74, w: 42, h: 42, rx: 8 }] },
  'lower-back': { back: [{ kind: 'rect', x: 51, y: 86, w: 38, h: 24, rx: 6 }] },
  glutes: {
    back: [
      { kind: 'ellipse', cx: 58, cy: 123, rx: 13, ry: 12 },
      { kind: 'ellipse', cx: 82, cy: 123, rx: 13, ry: 12 },
    ],
  },
  quads: {
    front: [
      { kind: 'rect', x: 46, y: 120, w: 21, h: 48, rx: 9 },
      { kind: 'rect', x: 73, y: 120, w: 21, h: 48, rx: 9 },
    ],
  },
  hamstrings: {
    back: [
      { kind: 'rect', x: 47, y: 137, w: 20, h: 32, rx: 8 },
      { kind: 'rect', x: 73, y: 137, w: 20, h: 32, rx: 8 },
    ],
  },
  calves: {
    front: [
      { kind: 'rect', x: 48, y: 171, w: 17, h: 40, rx: 7 },
      { kind: 'rect', x: 75, y: 171, w: 17, h: 40, rx: 7 },
    ],
    back: [
      { kind: 'rect', x: 48, y: 172, w: 17, h: 39, rx: 7 },
      { kind: 'rect', x: 75, y: 172, w: 17, h: 39, rx: 7 },
    ],
  },
};

const HUMAN_ZONES: SchemaZoneDef[] = BODY_ZONE_LIST.map((z) => ({
  ...z,
  frontShapes: HUMAN_ZONE_SHAPES[z.id]?.front,
  backShapes: HUMAN_ZONE_SHAPES[z.id]?.back,
}));

const BASE_HUMAN_SILHOUETTE: { front: HotspotShape[]; back: HotspotShape[] } = {
  front: [
    { kind: 'ellipse', cx: 70, cy: 18, rx: 12, ry: 12 },
    { kind: 'rect', x: 64, y: 30, w: 12, h: 8, rx: 3 },
  ],
  back: [
    { kind: 'ellipse', cx: 70, cy: 18, rx: 12, ry: 12 },
    { kind: 'rect', x: 64, y: 30, w: 12, h: 8, rx: 3 },
  ],
};

const STANDARD_REGIONS: readonly BodyRegionDef[] = [
  { id: 'upper', label: 'Upper Body', order: 0 },
  { id: 'core', label: 'Core & Spine', order: 1 },
  { id: 'lower', label: 'Lower Body', order: 2 },
  { id: 'systemic', label: 'Cardio & Mobility', order: 3 },
];

export const BUILTIN_BODY_SCHEMAS: readonly BodySchemaDef[] = [
  // 1. Human (Default 14-zone anatomical & systemic schema)
  {
    id: 'human',
    label: 'Human Anatomy',
    shortLabel: 'Human',
    speciesTag: 'human',
    summary: 'Realistic 14-zone human physiology with localized muscle fatigue, weekly volume, and sleep recovery.',
    silhouetteBase: BASE_HUMAN_SILHOUETTE,
    recoveryLabels: { fresh: 'Fresh', worked: 'Worked', sore: 'Sore' },
    recoveryMethodHint: 'Train a Fresh muscle, do Mobility/Foam Rolling, or Sleep overnight.',
    regions: STANDARD_REGIONS,
    zones: HUMAN_ZONES,
  },

  // 2. Winged / Fantasy (16 zones: adds Wings & Flight Lift + Tail Balance + Aether Core)
  {
    id: 'winged-fantasy',
    label: 'Winged / Fantasy',
    shortLabel: 'Winged',
    speciesTag: 'winged',
    summary: 'Fantasy humanoid anatomy with flight wings, balancing tail, and an Aether/Stamina core.',
    silhouetteBase: BASE_HUMAN_SILHOUETTE,
    recoveryLabels: { fresh: 'Fresh', worked: 'Winded', sore: 'Strained' },
    recoveryMethodHint: 'Rest your wings, do Mobility stretches, or sleep to restore full lift.',
    regions: [
      { id: 'upper', label: 'Upper & Wings', order: 0 },
      { id: 'core', label: 'Core & Tail', order: 1 },
      { id: 'lower', label: 'Lower Body', order: 2 },
      { id: 'systemic', label: 'Aether & Mobility', order: 3 },
    ],
    innatePerks: { travelSpeedBonus: 0.08, sprainRiskMult: 0.85 },
    zones: [
      ...HUMAN_ZONES.map((z) =>
        z.id === 'cardio'
          ? {
              ...z,
              label: 'Aether & Breath Core',
              shortLabel: 'Aether',
              perkTitle: 'Sustained Flight & Stamina',
              perkSummary: 'Fuels long glides, intense training, and steady all-day vitality.',
              descriptors: ['bright aether', 'radiant stamina', 'boundless aerial endurance'] as const,
            }
          : z,
      ),
      {
        id: 'wings',
        label: 'Wings (Flight & Lift)',
        shortLabel: 'Wings',
        region: 'upper',
        side: 'back',
        perkTitle: 'Glide & Travel Lift',
        perkSummary: 'Stronger wingbeats cut cross-town travel time and soften hard landings.',
        optimalWeeklySets: [6, 16],
        muscleTags: ['back', 'shoulders', 'cardio', 'wings'],
        descriptors: ['graceful wingspan', 'strong pinions', 'commanding, effortless wingspan'],
        frontShapes: [
          { kind: 'path', d: 'M36,44 Q12,20 4,56 Q10,66 20,62 Q28,60 36,64 Z' },
          { kind: 'path', d: 'M104,44 Q128,20 136,56 Q130,66 120,62 Q112,60 104,64 Z' },
        ],
        backShapes: [
          { kind: 'path', d: 'M46,44 Q14,12 4,58 Q8,76 22,74 Q32,76 48,66 Z' },
          { kind: 'path', d: 'M94,44 Q126,12 136,58 Q132,76 118,74 Q108,76 92,66 Z' },
        ],
      },
      {
        id: 'tail',
        label: 'Tail (Aerial Balance)',
        shortLabel: 'Tail',
        region: 'core',
        side: 'back',
        perkTitle: 'Aerial & Footwork Balance',
        perkSummary: 'Sharpens agility, martial kicks, and cuts fall/sprain risk dramatically.',
        optimalWeeklySets: [4, 12],
        muscleTags: ['core', 'lower-back', 'mobility', 'tail'],
        descriptors: ['poised tail', 'nimble tail balance', 'razor-sharp acrobatic balance'],
        backShapes: [{ kind: 'path', d: 'M68,116 Q102,126 114,154 Q118,166 106,166 Q94,162 90,144 Q82,130 66,124 Z' }],
      },
    ],
  },

  // 3. Anthro / Tailed (16 zones: Ears & Senses + Tail & Agility + Paws/Claws)
  {
    id: 'anthro-tailed',
    label: 'Anthro / Kemonomimi',
    shortLabel: 'Anthro',
    speciesTag: 'anthro',
    summary: 'Expressive humanoid with keen ears, balancing tail, and agile footwork.',
    silhouetteBase: {
      front: [...BASE_HUMAN_SILHOUETTE.front, { kind: 'path', d: 'M59,10 L53,0 L65,7 Z' }, { kind: 'path', d: 'M81,10 L87,0 L75,7 Z' }],
      back: [...BASE_HUMAN_SILHOUETTE.back, { kind: 'path', d: 'M59,10 L53,0 L65,7 Z' }, { kind: 'path', d: 'M81,10 L87,0 L75,7 Z' }],
    },
    recoveryLabels: { fresh: 'Fresh', worked: 'Worked', sore: 'Sore' },
    recoveryMethodHint: 'Stretch out with Mobility, rotate to a Fresh area, or curl up for Sleep.',
    regions: [
      { id: 'upper', label: 'Upper & Senses', order: 0 },
      { id: 'core', label: 'Core & Tail', order: 1 },
      { id: 'lower', label: 'Lower & Stride', order: 2 },
      { id: 'systemic', label: 'Cardio & Mobility', order: 3 },
    ],
    innatePerks: { travelSpeedBonus: 0.06, sprainRiskMult: 0.8 },
    zones: [
      ...HUMAN_ZONES,
      {
        id: 'ears-senses',
        label: 'Ears & Reflex Senses',
        shortLabel: 'Senses',
        region: 'upper',
        side: 'both',
        perkTitle: 'Keen Awareness & Reflex',
        perkSummary: 'Heightens sparring timing, form precision, and ambient social perception.',
        optimalWeeklySets: [3, 10],
        muscleTags: ['striking', 'mobility', 'cardio'],
        descriptors: ['alert ears', 'razor-sharp reflexes', 'uncanny sixth-sense poise'],
        frontShapes: [
          { kind: 'path', d: 'M58,10 L51,0 L65,7 Z' },
          { kind: 'path', d: 'M82,10 L89,0 L75,7 Z' },
        ],
        backShapes: [
          { kind: 'path', d: 'M58,10 L51,0 L65,7 Z' },
          { kind: 'path', d: 'M82,10 L89,0 L75,7 Z' },
        ],
      },
      {
        id: 'tail',
        label: 'Tail & Agility',
        shortLabel: 'Tail',
        region: 'core',
        side: 'back',
        perkTitle: 'Catlike Balance',
        perkSummary: 'Stabilizes turns, sprints, and kicks while shielding ankles from sprains.',
        optimalWeeklySets: [4, 12],
        muscleTags: ['core', 'glutes', 'mobility'],
        descriptors: ['expressive tail', 'fluid counter-balance', 'acrobatic feline poise'],
        backShapes: [{ kind: 'path', d: 'M68,118 Q106,126 116,154 Q108,166 96,156 Q88,136 68,128 Z' }],
      },
    ],
  },

  // 4. Cybernetic / Android (10 modular hardware subsystems with thermal wear!)
  {
    id: 'cybernetic-android',
    label: 'Cybernetic / Android',
    shortLabel: 'Android',
    speciesTag: 'android',
    summary: 'Synthetic chassis with servos, pistons, optics, and thermal cooling instead of organic soreness.',
    silhouetteBase: {
      front: [
        { kind: 'rect', x: 58, y: 6, w: 24, h: 22, rx: 6 },
        { kind: 'rect', x: 61, y: 13, w: 18, h: 5, rx: 2.5 },
        { kind: 'rect', x: 64, y: 28, w: 12, h: 9, rx: 2 },
      ],
      back: [
        { kind: 'rect', x: 58, y: 6, w: 24, h: 22, rx: 6 },
        { kind: 'rect', x: 64, y: 28, w: 12, h: 9, rx: 2 },
      ],
    },
    recoveryLabels: { fresh: 'Nominal', worked: 'Warm', sore: 'Overheated' },
    recoveryMethodHint: 'Run a Mobility calibration routine or enter overnight Recharge mode to cool actuators.',
    regions: [
      { id: 'upper', label: 'Chassis & Arms', order: 0 },
      { id: 'core', label: 'Power & Gyro', order: 1 },
      { id: 'lower', label: 'Leg Pistons', order: 2 },
      { id: 'systemic', label: 'Thermal & Calibration', order: 3 },
    ],
    innatePerks: { carryBonusKg: 2.5, sprainRiskMult: 0.65 },
    zones: [
      {
        id: 'chassis',
        label: 'Thoracic Chassis Frame',
        shortLabel: 'Chassis',
        region: 'upper',
        side: 'front',
        perkTitle: 'Reinforced Plating',
        perkSummary: 'Boosts pressing output and structural load tolerance.',
        optimalWeeklySets: [6, 16],
        muscleTags: ['chest', 'striking'],
        descriptors: ['brushed alloy chassis', 'reinforced torso frame', 'precision titanium build'],
        frontShapes: [{ kind: 'path', d: 'M46,41 L94,41 L90,73 L50,73 Z' }],
      },
      {
        id: 'shoulder-mounts',
        label: 'Shoulder Servos',
        shortLabel: 'Shld Servos',
        region: 'upper',
        side: 'both',
        perkTitle: 'High-Torque Delts',
        perkSummary: 'Sustains overhead torque and crisp strike alignment.',
        optimalWeeklySets: [6, 16],
        muscleTags: ['shoulders', 'striking'],
        descriptors: ['sleek shoulder mounts', 'high-torque servos', 'heavy-duty actuator mounts'],
        frontShapes: [
          { kind: 'rect', x: 29, y: 40, w: 16, h: 14, rx: 4 },
          { kind: 'rect', x: 95, y: 40, w: 16, h: 14, rx: 4 },
        ],
        backShapes: [
          { kind: 'rect', x: 29, y: 40, w: 16, h: 14, rx: 4 },
          { kind: 'rect', x: 95, y: 40, w: 16, h: 14, rx: 4 },
        ],
      },
      {
        id: 'back-struts',
        label: 'Dorsal Load Struts',
        shortLabel: 'Back Struts',
        region: 'upper',
        side: 'back',
        perkTitle: 'Heavy Load Suspension',
        perkSummary: 'Distributes heavy bag & cargo loads effortlessly across your frame.',
        optimalWeeklySets: [6, 16],
        muscleTags: ['back', 'upper-back', 'grappling'],
        descriptors: ['balanced dorsal struts', 'heavy-lift spine', 'industrial-grade dorsal rig'],
        backShapes: [{ kind: 'path', d: 'M46,40 L94,40 L88,88 L52,88 Z' }],
      },
      {
        id: 'arm-actuators',
        label: 'Arm Actuators',
        shortLabel: 'Arm Drives',
        region: 'upper',
        side: 'both',
        perkTitle: 'Precision Lift & Snap',
        perkSummary: 'Smooth hydraulic strength for pulling, pressing, and fine tool work.',
        optimalWeeklySets: [6, 14],
        muscleTags: ['arms', 'biceps', 'triceps'],
        descriptors: ['smooth arm actuators', 'calibrated linear drives', 'overclocked arm hydraulics'],
        frontShapes: [
          { kind: 'rect', x: 25, y: 56, w: 14, h: 28, rx: 4 },
          { kind: 'rect', x: 101, y: 56, w: 14, h: 28, rx: 4 },
        ],
        backShapes: [
          { kind: 'rect', x: 25, y: 56, w: 14, h: 28, rx: 4 },
          { kind: 'rect', x: 101, y: 56, w: 14, h: 28, rx: 4 },
        ],
      },
      {
        id: 'grip-servos',
        label: 'Forearm & Grip Servos',
        shortLabel: 'Grip Servos',
        region: 'upper',
        side: 'both',
        perkTitle: 'Magnetic-Steady Grip',
        perkSummary: 'Expands comfortable carry capacity and locks onto bars and tools.',
        optimalWeeklySets: [4, 12],
        muscleTags: ['forearms', 'grip', 'grappling'],
        descriptors: ['steady grip servos', 'precision wrist actuators', 'vice-lock cybernetic grip'],
        frontShapes: [
          { kind: 'rect', x: 22, y: 86, w: 13, h: 30, rx: 4 },
          { kind: 'rect', x: 105, y: 86, w: 13, h: 30, rx: 4 },
        ],
        backShapes: [
          { kind: 'rect', x: 22, y: 86, w: 13, h: 30, rx: 4 },
          { kind: 'rect', x: 105, y: 86, w: 13, h: 30, rx: 4 },
        ],
      },
      {
        id: 'gyro-core',
        label: 'Gyro Stabilizer Core',
        shortLabel: 'Gyro Core',
        region: 'core',
        side: 'both',
        perkTitle: 'Zero-Slip Gyro Balance',
        perkSummary: 'Keeps center-of-mass rock steady through falls, lifts, and sparring.',
        optimalWeeklySets: [6, 14],
        muscleTags: ['core', 'abs', 'lower-back'],
        descriptors: ['steady gyro core', 'precision balance rig', 'unshakable gyroscopic poise'],
        frontShapes: [{ kind: 'rect', x: 50, y: 76, w: 40, h: 38, rx: 6 }],
        backShapes: [{ kind: 'rect', x: 50, y: 90, w: 40, h: 24, rx: 5 }],
      },
      {
        id: 'leg-pistons',
        label: 'Leg Pistons & Thigh Drives',
        shortLabel: 'Leg Pistons',
        region: 'lower',
        side: 'both',
        perkTitle: 'High-Speed Stride',
        perkSummary: 'Accelerates walking & cycling speed across districts with minimal power draw.',
        optimalWeeklySets: [6, 16],
        muscleTags: ['legs', 'quads', 'glutes', 'hamstrings'],
        descriptors: ['brisk piston stride', 'tuned leg hydraulics', 'kinetic sprint pistons'],
        frontShapes: [
          { kind: 'rect', x: 46, y: 120, w: 21, h: 48, rx: 6 },
          { kind: 'rect', x: 73, y: 120, w: 21, h: 48, rx: 6 },
        ],
        backShapes: [
          { kind: 'rect', x: 46, y: 120, w: 21, h: 48, rx: 6 },
          { kind: 'rect', x: 73, y: 120, w: 21, h: 48, rx: 6 },
        ],
      },
      {
        id: 'ankle-springs',
        label: 'Ankle Springs & Shock Absorbers',
        shortLabel: 'Ankle Shocks',
        region: 'lower',
        side: 'both',
        perkTitle: 'Impact Absorption',
        perkSummary: 'Light, springy footwork and shock absorption on every step.',
        optimalWeeklySets: [4, 14],
        muscleTags: ['calves', 'legs'],
        descriptors: ['quiet shock absorbers', 'springy ankle struts', 'whisper-light kinetic stride'],
        frontShapes: [
          { kind: 'rect', x: 48, y: 171, w: 17, h: 40, rx: 5 },
          { kind: 'rect', x: 75, y: 171, w: 17, h: 40, rx: 5 },
        ],
        backShapes: [
          { kind: 'rect', x: 48, y: 171, w: 17, h: 40, rx: 5 },
          { kind: 'rect', x: 75, y: 171, w: 17, h: 40, rx: 5 },
        ],
      },
      {
        id: 'power-core',
        label: 'Power Core & Battery Efficiency',
        shortLabel: 'Power Core',
        region: 'systemic',
        side: 'systemic',
        perkTitle: 'Extended Battery Endurance',
        perkSummary: 'Reduces hourly energy drain during long active days.',
        optimalWeeklySets: [4, 14],
        muscleTags: ['cardio'],
        descriptors: ['efficient power cell', 'high-density core', 'marathon-grade power core'],
      },
      {
        id: 'thermal-cooling',
        label: 'Thermal Cooling & Joint Calibration',
        shortLabel: 'Cooling',
        region: 'systemic',
        side: 'systemic',
        perkTitle: 'Rapid Heat Dissipation',
        perkSummary: 'Cools warm/overheated actuators up to 45% faster during rest and recharge.',
        optimalWeeklySets: [3, 12],
        muscleTags: ['mobility'],
        descriptors: ['cool-running frame', 'precision-calibrated joints', 'whisper-quiet cryo cooling'],
      },
    ],
  },
];

/** Register a built-in or modded BodySchemaDef (species, fantasy, android, creature, etc.). */
export function registerBodySchema(api: ModApi, def: BodySchemaDef): void {
  api.registry<BodySchemaDef>(SCHEMA_REGISTRY_ID).add(def);
}

/** Return all registered body schemas (Human, Winged, Anthro, Android + any modded schemas). */
export function bodySchemasRegistry(game: Game): BodySchemaDef[] {
  const reg = game.content.customRegistry<BodySchemaDef>(SCHEMA_REGISTRY_ID)?.all() ?? [];
  return reg.length ? reg : [...BUILTIN_BODY_SCHEMAS];
}

export function bodySchemaDef(game: Game, id: Id): BodySchemaDef | undefined {
  return game.content.customRegistry<BodySchemaDef>(SCHEMA_REGISTRY_ID)?.get(id) ?? BUILTIN_BODY_SCHEMAS.find((s) => s.id === id);
}

/** Resolve the active BodySchemaDef for `who` (defaults cleanly to `'human'`). */
export function activeBodySchemaOf(game: Game, who: Id): BodySchemaDef {
  const raw = game.char(who)?.flags.bodySchema as string | undefined;
  if (raw) {
    const found = bodySchemaDef(game, raw);
    if (found) return found;
  }
  return bodySchemaDef(game, 'human') ?? BUILTIN_BODY_SCHEMAS[0]!;
}

/** Switch a character's active Body Schema via a deterministic, replayable event. */
export function setBodySchema(game: Game, who: Id, schemaId: Id): { ok: boolean; message: string } {
  const def = bodySchemaDef(game, schemaId);
  if (!def) return { ok: false, message: `Unknown body schema: ${schemaId}` };
  game.emit('body.schema.set', { who, schemaId: def.id });
  return { ok: true, message: `Body physiology set to ${def.label}.` };
}

/** Map canonical muscle/training tags onto the active schema's zone IDs cleanly. */
export function mapTagsToSchemaZones(schema: BodySchemaDef, tags: readonly string[]): { primary: string[]; secondary: string[] } {
  const primary = new Set<string>();
  const secondary = new Set<string>();
  const byId = new Map(schema.zones.map((z) => [z.id, z]));

  for (const raw of tags) {
    const t = raw.toLowerCase();
    if (byId.has(t)) {
      primary.add(t);
      continue;
    }
    // Match against each zone's declared `muscleTags`
    let matchedAny = false;
    for (const z of schema.zones) {
      if (z.muscleTags.includes(t)) {
        primary.add(z.id);
        matchedAny = true;
      }
    }
    if (!matchedAny) {
      // Friendly fallbacks for composite tags across non-human schemas (e.g., android)
      if (t === 'legs' || t === 'quads' || t === 'glutes' || t === 'hamstrings') {
        for (const z of schema.zones) if (z.region === 'lower') primary.add(z.id);
      } else if (t === 'core' || t === 'abs' || t === 'lower-back') {
        for (const z of schema.zones) if (z.region === 'core') primary.add(z.id);
      } else if (t === 'cardio') {
        for (const z of schema.zones) if (z.region === 'systemic' && z.muscleTags.includes('cardio')) primary.add(z.id);
      } else if (t === 'mobility') {
        for (const z of schema.zones) if (z.region === 'systemic' && z.muscleTags.includes('mobility')) primary.add(z.id);
      } else if (t === 'chest' || t === 'shoulders' || t === 'back' || t === 'arms') {
        for (const z of schema.zones) if (z.region === 'upper') secondary.add(z.id);
      }
    }
  }
  for (const p of primary) secondary.delete(p);
  if (primary.size === 0 && schema.zones[0]) primary.add(schema.zones[0].id);
  return { primary: [...primary], secondary: [...secondary] };
}

export function registerBodySchemaSystem(api: ModApi): void {
  api.defineRegistry<BodySchemaDef>(SCHEMA_REGISTRY_ID);
  for (const def of BUILTIN_BODY_SCHEMAS) {
    registerBodySchema(api, def);
  }
  api.event<{ who: Id; schemaId: Id }>({
    id: 'body.schema.set',
    reduce(world, d) {
      const c = world.characters[d.who];
      if (c) c.flags.bodySchema = d.schemaId;
    },
    describe: () => null,
  });
}
