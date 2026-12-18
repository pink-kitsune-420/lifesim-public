/** The curated editor pages; each section's friendly controls live on one of them. */
export type CharacterEditorTabId = 'species' | 'proportions' | 'face' | 'outfit' | 'anatomy';

/**
 * The character editor's sections, in creation order. Every Studio property belongs to exactly one, so the rail, search
 * results and "Reset section" all agree on where a setting lives. Body regions (Chest, Torso, Arms, Legs) are subgroups.
 */
export const SECTIONS = [
  { id: 'species', label: 'Species & Body Plan', tab: 'species' },
  { id: 'body', label: 'Body', tab: 'proportions' },
  { id: 'skin', label: 'Skin & Marks', tab: 'proportions' },
  { id: 'face', label: 'Face', tab: 'face' },
  { id: 'hair', label: 'Hair', tab: 'face' },
  { id: 'mouth', label: 'Mouth, Teeth & Nails', tab: 'face' },
  { id: 'outfit', label: 'Outfit & Accessories', tab: 'outfit' },
  { id: 'health', label: 'Health & Physiology', tab: 'proportions' },
  { id: 'identity', label: 'Identity', tab: 'anatomy' },
  { id: 'anatomy', label: 'Anatomy & Add-ons', tab: 'anatomy' },
] as const satisfies readonly { id: string; label: string; tab: CharacterEditorTabId }[];

export type SectionLabel = (typeof SECTIONS)[number]['label'];
export const ANATOMY_SECTION: SectionLabel = 'Anatomy & Add-ons';

const rules: [RegExp, SectionLabel][] = [
  [
    /^(speciesModel|lowerBody|legStance|tailStyle|wing|armPairs|headMorph|horns|gills|dorsalNodes|surfaceMedium|coatColor|ghostTouch|spectralArm|motionStyle)/,
    'Species & Body Plan',
  ],
  // Limb care, prosthetics and the skeleton model's bones are body-plan choices too.
  [
    /^(mobilityAid|aidSide|left|right)(Arm|Leg|Forearm|LowerLeg)|^(mobilityAid|aidSide|handsSlot|feetSlot|torsoChassisSlot|spineExoskeletonSlot)$|^bone/,
    'Species & Body Plan',
  ],
  [/^(skin|freckles|beautyMark|scarStyle|tattooStyle|subdermalVeins)/, 'Skin & Marks'],
  [/^(hair|facialHair)/, 'Hair'],
  [/^(dental|enamel|orthodontics|gum|bubbleGum|fingernails|toenails)/, 'Mouth, Teeth & Nails'],
  [/^(face|brow|eye|leftIris|rightIris|nose|lip|expression|makeup|headPct|jawWidthPct|chinLengthPct)/, 'Face'],
  [/^(top|bottom|outfit|shoe|garment|jacket|leftCuff|rightCuff|leftOptic|rightOptic|glasses|earrings)/, 'Outfit & Accessories'],
  [
    /^(abdominalType|circulatoryFluidId|exchangeModel|internalOrganOverride|lungType|pumpType|repairAbility|thermoregulationMode)$/,
    'Health & Physiology',
  ],
  [/^(genderPresentation|backdrop)$/, 'Identity'],
];

/** The section of a built-in look key (without the `lifesim.look.` prefix). Proportions default to Body. */
export function sectionOf(key: string): SectionLabel {
  for (const [re, section] of rules) if (re.test(key)) return section;
  return 'Body';
}

/** A finer group inside a section, where one helps scanning (the skeleton model alone has 26 bone overrides). */
export function subsectionOf(key: string): string | undefined {
  if (/^bone/.test(key)) return 'Skeleton';
  if (/^(mobilityAid|aidSide|handsSlot|feetSlot|torsoChassisSlot|spineExoskeletonSlot)$|^(left|right)(Arm|Leg|Forearm|LowerLeg)/.test(key))
    return 'Limbs & mobility';
  if (/^(skinMark|tattoo|scar|beautyMark)/.test(key)) return 'Marks';
  if (/^(leftIris|rightIris|eye)/.test(key)) return 'Eyes';
  return undefined;
}

export const sectionOrder = (label: string) => {
  const i = SECTIONS.findIndex((s) => s.label === label);
  return i < 0 ? SECTIONS.length : i;
};
export const tabForSection = (label: string): CharacterEditorTabId | undefined => SECTIONS.find((s) => s.label === label)?.tab;
export const sectionId = (label: string) => SECTIONS.find((s) => s.label === label)?.id;
