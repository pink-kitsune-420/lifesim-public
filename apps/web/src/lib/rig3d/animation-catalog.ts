import type { OralActionId, OralAnimationMode } from './oral-anatomy';
import type { Rig3DAnimationHook } from './mod-hooks';
import type { BodyAnimationId, Rig3DCameraPreset } from './rig3d-types';

export type AnimationCategory = 'body' | 'oral' | 'prop' | 'contact';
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
  body('idle', 'Idle', 'Neutral stance with breathing and subtle weight shifts.', ['neutral', 'relaxed']),
  body('walk', 'Walk', 'Continuous locomotion with coordinated arm and leg motion.', ['locomotion', 'loop']),
  body('dance', 'Dance', 'Rhythmic full-body movement for timing and joint inspection.', ['rhythm', 'loop']),
  body('seated', 'Seated', 'Seated base layer suitable for chairs and conversation.', ['furniture', 'relaxed']),
  body('leaning', 'Leaning', 'Weighted lean with balanced upper-body compensation.', ['pose', 'balance']),
  body('lying', 'Lying', 'Flat lying base layer for full-body and contact work.', ['pose', 'floor']),
  body('kneeling', 'Kneeling', 'Grounded kneel with neutral spacing.', ['pose', 'floor']),
  body('standing-wide', 'Wide Stance', 'Standing pose with separated feet and stable balance.', ['pose', 'stance'], 'lower'),
  body('kneeling-spread', 'Kneel Spread', 'Grounded kneel with a wider leg position.', ['pose', 'floor'], 'lower'),
  body('lying-reclined', 'Reclined', 'Relaxed recline for lower-body and scene inspection.', ['pose', 'furniture'], 'lower'),
  body('all-fours', 'All Fours', 'Hands-and-knees support pose with full-body coordination.', ['pose', 'floor'], 'lower'),
  body('talking', 'Talking', 'Conversational body language with natural hand motion.', ['conversation', 'gesture'], 'bust'),
  body('eating-drinking', 'Eat/Drink', 'Upper-body activity layer for food and drinking props.', ['prop', 'gesture'], 'bust'),
  body('reaching', 'Reach', 'Directed arm reach with shoulder and torso follow-through.', ['gesture', 'ik'], 'upper'),
  body('stretching', 'Stretch', 'Extended joint range for spotting clipping and limits.', ['range', 'loop']),
  body('exercise', 'Exercise', 'Repeated athletic motion with elevated exertion.', ['athletic', 'loop']),
  body('pose-static', 'Static Pose', 'Freeze the body loop on the selected static base pose.', ['manual', 'pose']),
];

const oralModeIds = ['auto', 'rest', 'speaking', 'yawn', 'wide-open'] as const;
const oralActionIds = ['lick', 'suck', 'sip', 'chew', 'kiss', 'blow', 'insert-cylinder'] as const;

type CatalogOralId = (typeof oralModeIds)[number] | (typeof oralActionIds)[number];

const oralMetadata: Record<CatalogOralId, { label: string; description: string; tags: readonly string[] }> = {
  auto: { label: 'Auto', description: 'Let the active expression and rig choose oral motion.', tags: ['automatic'] },
  rest: { label: 'Rest', description: 'Neutral oral layer with manual overrides available.', tags: ['neutral'] },
  speaking: { label: 'Speaking', description: 'Viseme-driven lip, tongue, and jaw animation.', tags: ['speech', 'visemes'] },
  yawn: { label: 'Yawn', description: 'Coordinated jaw opening, breath, and facial motion.', tags: ['breath', 'jaw'] },
  'wide-open': { label: 'Wide Open', description: 'Open oral pose for cavity and clearance inspection.', tags: ['jaw', 'debug'] },
  lick: { label: 'Lick', description: 'Configurable tongue-led contact animation.', tags: ['tongue', 'contact'] },
  suck: { label: 'Suck', description: 'Lip seal, cheek suction, and rhythmic oral motion.', tags: ['lips', 'cheeks'] },
  sip: { label: 'Sip', description: 'Small drinking motion coordinated with a prop.', tags: ['drinking', 'prop'] },
  chew: { label: 'Chew', description: 'Repeated jaw and cheek motion for eating.', tags: ['jaw', 'eating'] },
  kiss: { label: 'Kiss', description: 'Lip contact pose with facial follow-through.', tags: ['lips', 'contact'] },
  blow: { label: 'Blow', description: 'Pursed lips and directed exhalation.', tags: ['breath', 'lips'] },
  'insert-cylinder': { label: 'Cylinder', description: 'Parametric cylinder insertion with oral contact.', tags: ['prop', 'contact'] },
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
