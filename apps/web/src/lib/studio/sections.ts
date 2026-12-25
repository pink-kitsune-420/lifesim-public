/**
 * The character editor's sections, in creation order. Every Studio property belongs to exactly one, so the rail, search
 * results and "Reset section" all agree on where a setting lives. Each section has its own editor page; body regions
 * (Chest, Torso, Arms, Legs) are subgroups.
 */
export const SECTIONS = [
  { id: 'species', label: 'Species & Body Plan' },
  { id: 'body', label: 'Body' },
  { id: 'skin', label: 'Skin & Marks' },
  { id: 'face', label: 'Face' },
  { id: 'hair', label: 'Hair' },
  { id: 'mouth', label: 'Mouth, Teeth & Nails' },
  { id: 'outfit', label: 'Outfit & Accessories' },
  { id: 'health', label: 'Health & Physiology' },
  { id: 'identity', label: 'Identity' },
  { id: 'anatomy', label: 'Anatomy & Add-ons' },
] as const satisfies readonly { id: string; label: string }[];

/** A character editor page: one per section. */
export type CharacterEditorTabId = (typeof SECTIONS)[number]['id'];
export type SectionLabel = (typeof SECTIONS)[number]['label'];
export const ANATOMY_SECTION: SectionLabel = 'Anatomy & Add-ons';

/** High-level declarative control groups (Phase 9). Maps cleanly onto SECTIONS without changing rail labels. */
export const CONTROL_GROUPS = ['View', 'Body', 'Look', 'Anatomy', 'Animation', 'Scene'] as const;
export type ControlGroup = (typeof CONTROL_GROUPS)[number];

const SECTION_TO_GROUP: Record<string, ControlGroup> = {
  'Species & Body Plan': 'Body',
  Body: 'Body',
  'Health & Physiology': 'Body',
  'Skin & Marks': 'Look',
  Face: 'Look',
  Hair: 'Look',
  'Mouth, Teeth & Nails': 'Look',
  'Outfit & Accessories': 'Look',
  Identity: 'Look',
  'Anatomy & Add-ons': 'Anatomy',
  View: 'View',
  Animation: 'Animation',
  Scene: 'Scene',
};

export function groupForSection(category: string): ControlGroup {
  return SECTION_TO_GROUP[category] ?? 'Look';
}

const rules: [RegExp, SectionLabel][] = [
  [
    /^(speciesModel|lowerBody|legStance|tailStyle|wing|armPairs|headMorph|snoutPct|horns|gills|dorsalNodes|coatColor|coatHex|marking|ghostTouch|spectralArm|motionStyle|boneWardrobe)/,
    'Species & Body Plan',
  ],
  // Limb care and prosthetics are body-plan choices too.
  [
    /^(mobilityAid|aidSide|left|right)(Arm|Leg|Forearm|LowerLeg)|^(mobilityAid|aidSide|handsSlot|feetSlot|torsoChassisSlot|spineExoskeletonSlot)$/,
    'Species & Body Plan',
  ],
  // Skin surface and bone finishes are materials, edited beside skin tone.
  [/^(skin|freckles|beautyMark|scarStyle|tattooStyle|subdermalVeins|surfaceMedium|bone|repairAbility$)/, 'Skin & Marks'],
  [/^(hair|facialHair)/, 'Hair'],
  [/^(dental|enamel|orthodontics|gum|bubbleGum|fingernails|toenails)/, 'Mouth, Teeth & Nails'],
  [/^(face|brow|eye|leftIris|rightIris|leftOptic|rightOptic|nose|lip|expression|makeup|headPct|jawWidthPct|chinLengthPct)/, 'Face'],
  [/^(top|bottom|outfit|shoe|garment|jacket|leftCuff|rightCuff|glasses|earrings)/, 'Outfit & Accessories'],
  [/^(abdominalType|circulatoryFluidId|exchangeModel|internalOrganOverride|lungType|pumpType|thermoregulationMode)$/, 'Health & Physiology'],
  [/^(genderPresentation|backdrop)$/, 'Identity'],
];

/** The section of a built-in look key (without the `lifesim.look.` prefix). Proportions default to Body. */
export function sectionOf(key: string): SectionLabel {
  for (const [re, section] of rules) if (re.test(key)) return section;
  return 'Body';
}

/** A finer group inside a section, where one helps scanning (the skeleton model alone has 26 bone overrides). */
export function subsectionOf(key: string): string | undefined {
  if (/^bone/.test(key) && key !== 'boneWardrobe') return 'Skeleton';
  if (/^(mobilityAid|aidSide|handsSlot|feetSlot|torsoChassisSlot|spineExoskeletonSlot)$|^(left|right)(Arm|Leg|Forearm|LowerLeg)/.test(key))
    return 'Limbs & mobility';
  if (/^(skinMark|tattoo|scar|beautyMark|repairAbility)/.test(key)) return 'Marks';
  if (/^(leftIris|rightIris|leftOptic|rightOptic|eye)/.test(key)) return 'Eyes';
  if (key === 'surfaceMedium') return 'Materials';
  return undefined;
}

export const sectionOrder = (label: string) => {
  const i = SECTIONS.findIndex((s) => s.label === label);
  return i < 0 ? SECTIONS.length : i;
};
/** The editor page that holds a section's controls. */
export const tabForSection = (label: string): CharacterEditorTabId | undefined => SECTIONS.find((s) => s.label === label)?.id;
export const sectionId = tabForSection;
export const sectionLabel = (id: CharacterEditorTabId): SectionLabel => SECTIONS.find((s) => s.id === id)!.label;
