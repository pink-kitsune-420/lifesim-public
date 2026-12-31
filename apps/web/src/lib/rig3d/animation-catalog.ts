import type { OralActionId, OralAnimationMode } from './oral-anatomy';
import type { Rig3DAnimationHook } from './mod-hooks';
import type { BodyAnimationId, Rig3DCameraPreset } from './rig3d-types';

export type AnimationCategory = 'body' | 'oral' | 'prop' | 'contact' | 'foreplay' | 'activity' | 'aftercare';
export type AnimationSourceKind = 'builtin' | 'addon';

export interface AnimationCatalogEntry {
  id: string;
  label: string;
  description: string;
  category: AnimationCategory;
  sourceKind: AnimationSourceKind;
  sourceLabel: string;
  tags: readonly string[];
  cameraPreset: Rig3DCameraPreset;
  bodyLoop?: BodyAnimationId;
  oralAction?: OralAnimationMode | OralActionId;
  propSpec?: Rig3DAnimationHook['propSpec'];
  modAnimationId?: string;
}

export interface AnimationCatalogFilter {
  query: string;
  category: 'all' | AnimationCategory;
  source: 'all' | AnimationSourceKind;
  activeOnly: boolean;
}

function body(
  id: BodyAnimationId,
  label: string,
  description: string,
  tags: readonly string[],
  cameraPreset: Rig3DCameraPreset = 'full',
): AnimationCatalogEntry {
  return { id: `body:${id}`, label, description, category: 'body', sourceKind: 'builtin', sourceLabel: 'LifeSim', tags, cameraPreset, bodyLoop: id };
}

export const BODY_ANIMATION_CATALOG: readonly AnimationCatalogEntry[] = [
  body('idle', 'Idle', 'Neutral stance with breathing and subtle weight shifts.', ['everyday', 'neutral', 'relaxed']),
  body('walk', 'Walk', 'Continuous locomotion with coordinated arm and leg motion.', ['everyday', 'locomotion', 'loop']),
  body('jog', 'Jog', 'Easy grounded aerobic jog with softer stride and arm swing.', ['everyday', 'locomotion', 'loop']),
  body('run', 'Run', 'Biomechanical running stride with flight phase and arm drive.', ['everyday', 'locomotion', 'athletic', 'loop']),
  body('turn', 'Pivot Turn', 'Coordinated weight transfer and torso counter-twist.', ['everyday', 'locomotion', 'loop']),
  body('dance', 'Dance', 'Rhythmic full-body movement for timing and joint inspection.', ['everyday', 'rhythm', 'loop']),
  body('seated', 'Seated', 'Sit on a seat or settle onto the ground according to the fitted lower body.', ['everyday', 'furniture', 'relaxed']),
  body('seated-lean', 'Seated Lean', 'Lean forward casually with elbows resting toward knees.', ['everyday', 'furniture', 'relaxed']),
  body('cross-legged', 'Cross-Legged', 'Sit cross-legged comfortably on a cushion or floor.', ['everyday', 'furniture', 'relaxed']),
  body('lounging', 'Lounging', 'Casual relaxed recline with soft shoulder ease and gaze shift.', ['everyday', 'furniture', 'relaxed']),
  body('leaning', 'Leaning', 'Weighted lean with balanced upper-body compensation.', ['everyday', 'pose', 'balance']),
  body('lying', 'Lying', 'Flat lying base layer for full-body and contact work.', ['everyday', 'pose', 'floor']),
  body('couch-side', 'Couch Side', 'Cozy curled side-lying rest along sofa cushions.', ['everyday', 'furniture', 'rest']),
  body('couch-sprawl', 'Couch Sprawl', 'Relaxed supine sprawl along sofa cushions with crossed ankles.', ['everyday', 'furniture', 'rest']),
  body('sleeping', 'Sleeping', 'Serene supine rest with deep rhythmic sleep breathing.', ['everyday', 'rest', 'floor']),
  body('kneeling', 'Kneeling', 'Grounded kneel with neutral spacing.', ['everyday', 'pose', 'floor']),
  body('kneel-back', 'Kneel Back', 'Kneel facing the backrest with forearms resting comfortably.', ['everyday', 'furniture', 'pose']),
  body('talking', 'Talking', 'Conversational body language with natural hand motion.', ['everyday', 'conversation', 'gesture'], 'bust'),
  body('cooking', 'Cooking', 'Standing counter stir and prep gestures.', ['everyday', 'home', 'gesture'], 'upper'),
  body('eating-drinking', 'Eat/Drink', 'Upper-body activity layer for food and drinking props.', ['everyday', 'prop', 'gesture'], 'bust'),
  body('flirting', 'Flirting', 'Warm tilted hip stance with playful glance and hand gesture.', ['everyday', 'social', 'gesture']),
  body('hugging', 'Hugging', 'Warm forward lean with open welcoming arm embrace.', ['everyday', 'social', 'gesture']),
  body('reaching', 'Reach', 'Directed arm reach with shoulder and torso follow-through.', ['everyday', 'gesture', 'ik'], 'upper'),
  body('stretching', 'Stretch', 'Extended joint range for spotting clipping and limits.', ['everyday', 'range', 'loop']),
  body('exercise', 'Exercise', 'Repeated athletic motion with elevated exertion.', ['everyday', 'athletic', 'loop']),
  body('quadruped-trot', 'Quadruped Trot', 'Four-legged trotting stride and spinal balance for centaur forms.', [
    'species',
    'quadruped',
    'locomotion',
  ]),
  body('serpentine-slither', 'Serpentine Slither', 'Sinusoidal serpentine undulation and upright balance.', ['species', 'serpentine', 'locomotion']),
  body('serpentine-coil', 'Serpentine Coil', 'Relaxed coiled resting loops with slow gentle breathing.', ['species', 'serpentine', 'pose']),
  body('arachnid-skitter', 'Arachnid Skitter', 'Coordinated multi-leg insectoid/arachnid stepping gait.', ['species', 'arachnid', 'locomotion']),
  body('avian-wing-flap', 'Avian Wing Flap', 'Power downstroke and recovery wingbeat cycle with avian perch balance.', ['species', 'avian', 'wing']),
  body('slime-bounce', 'Slime Bounce', 'Buoyant gelatinous bounce and reform settle.', ['species', 'slime', 'loop']),
  body('aquatic-swim', 'Aquatic Swim', 'Undulating finned tail propulsion and suspended swim posture.', ['species', 'aquatic', 'locomotion']),
  body('cast-ward', 'Cast Ward', 'Raise a hand and trace a rotating protective seal.', ['magic', 'spell', 'loop']),
  body('grimoire', 'Read Grimoire', 'Turn the leaves of a floating spellbook.', ['magic', 'book', 'loop']),
  body('mimic-surprise', 'Mimic Surprise', 'Reach towards an enchanted book and recoil as it wakes.', ['magic', 'book', 'creature']),
  body('tentacle-wave', 'Tentacle Wave', 'Lift a front arm, curl the tip in greeting and settle.', ['species', 'cecaelia', 'loop']),
  body('tentacle-fan', 'Tentacle Fan', 'Spread the six arms in sequence and draw them back in.', ['species', 'cecaelia', 'loop']),
  body('tentacle-sway', 'Tentacle Sway', 'Rhythmic multi-tentacle radial balance and drifting sway.', ['species', 'cecaelia', 'loop']),
  body('multi-arm-gesture', 'Multi-Arm Gesture', 'Synchronized layered gestures across primary and extra arm pairs.', [
    'species',
    'multi-arm',
    'gesture',
  ]),
  body('pose-static', 'Static Pose', 'Freeze the body loop on the selected static base pose.', ['manual', 'pose']),
];

const oralModeIds = ['auto', 'rest', 'speaking', 'yawn', 'wide-open'] as const;
const oralActionIds = ['sip', 'chew', 'kiss', 'blow'] as const;

type CatalogOralId = (typeof oralModeIds)[number] | (typeof oralActionIds)[number];

const oralMetadata: Record<CatalogOralId, { label: string; description: string; tags: readonly string[] }> = {
  auto: { label: 'Auto', description: 'Let the active expression and rig choose oral motion.', tags: ['automatic'] },
  rest: { label: 'Rest', description: 'Neutral oral layer with manual overrides available.', tags: ['neutral'] },
  speaking: { label: 'Speaking', description: 'Viseme-driven lip, tongue, and jaw animation.', tags: ['speech', 'visemes'] },
  yawn: { label: 'Yawn', description: 'Coordinated jaw opening, breath, and facial motion.', tags: ['breath', 'jaw'] },
  'wide-open': { label: 'Wide Open', description: 'Open oral pose for cavity and clearance inspection.', tags: ['jaw', 'debug'] },
  sip: { label: 'Sip', description: 'Small drinking motion coordinated with a prop.', tags: ['drinking', 'prop'] },
  chew: { label: 'Chew', description: 'Repeated jaw and cheek motion for eating.', tags: ['jaw', 'eating'] },
  kiss: { label: 'Kiss', description: 'Lip contact pose with facial follow-through.', tags: ['lips', 'contact'] },
  blow: { label: 'Blow', description: 'Pursed lips and directed exhalation.', tags: ['breath', 'lips'] },
};

function oral(id: CatalogOralId): AnimationCatalogEntry {
  const metadata = oralMetadata[id];
  return {
    id: `oral:${id}`,
    label: metadata.label,
    description: metadata.description,
    category: 'oral',
    sourceKind: 'builtin',
    sourceLabel: 'LifeSim',
    tags: metadata.tags,
    cameraPreset: 'mouth',
    oralAction: id,
  };
}

export const ORAL_ANIMATION_CATALOG: readonly AnimationCatalogEntry[] = [...oralModeIds.map(oral), ...oralActionIds.map(oral)];
export const ORAL_ANIMATION_MODES = oralModeIds.map((id) => ({ id, label: oralMetadata[id].label }));
export const ORAL_ANIMATION_ACTIONS = oralActionIds.map((id) => ({ id, label: oralMetadata[id].label }));

export function animationCatalogOf(modAnimations: readonly Rig3DAnimationHook[]): AnimationCatalogEntry[] {
  const modEntries = modAnimations.map((hook): AnimationCatalogEntry => {
    const category = hook.category ?? 'body';
    const sourceLabel = hook.source?.trim() || 'Registered add-on';
    return {
      id: `mod:${hook.id}`,
      label: hook.label,
      description: hook.description?.trim() || `Animation clip registered by ${sourceLabel}.`,
      category,
      sourceKind: 'addon',
      sourceLabel,
      tags: hook.tags?.length ? [...hook.tags] : [category, 'add-on'],
      cameraPreset: hook.cameraPreset ?? (category === 'oral' ? 'mouth' : category === 'prop' ? 'hands' : 'full'),
      ...(hook.bodyLoop ? { bodyLoop: hook.bodyLoop } : {}),
      ...(hook.oralAction ? { oralAction: hook.oralAction } : {}),
      ...(hook.propSpec ? { propSpec: hook.propSpec } : {}),
      modAnimationId: hook.id,
    };
  });
  return [...BODY_ANIMATION_CATALOG, ...ORAL_ANIMATION_CATALOG, ...modEntries];
}

export function filterAnimationCatalog(
  entries: readonly AnimationCatalogEntry[],
  activeIds: readonly string[],
  filter: AnimationCatalogFilter,
): AnimationCatalogEntry[] {
  const query = filter.query.trim().toLowerCase();
  return entries.filter((entry) => {
    if (filter.category !== 'all' && entry.category !== filter.category) return false;
    if (filter.source !== 'all' && entry.sourceKind !== filter.source) return false;
    if (filter.activeOnly && !activeIds.includes(entry.id)) return false;
    if (!query) return true;
    const searchable = [entry.id, entry.label, entry.description, entry.category, entry.sourceLabel, ...entry.tags].join(' ').toLowerCase();
    return searchable.includes(query);
  });
}
