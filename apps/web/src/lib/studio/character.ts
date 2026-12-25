import { resolveBodyPlanDescriptor } from '../rig3d/body-plan';
import { mouthTreatmentForHead } from '../rig3d/muzzle-fit';
import { characterOptions, irisTints, markSlots, decodeMark } from '@lifesim/bundled';
import { DEFAULT_GUM_COLOR } from '../rig3d/gum-motion';
import { wardrobeFor } from './wardrobe';
import {
  garmentLayers,
  garmentHandles,
  CHARACTER_VISUAL_OPTIONS,
  CHARACTER_BODY_OPTIONS,
  CHARACTER_FACE_OPTIONS,
  CHARACTER_HAIR_MODULAR_OPTIONS,
  CHARACTER_SPECIES_OPTIONS,
  BONE_MATERIALS,
  BONE_REGIONS,
  BONE_OVERRIDES,
  CHARACTER_ADAPTIVE_RIG_OPTIONS,
  CHARACTER_DENTAL_OPTIONS,
  NAIL_FINISHES,
  rigDimensions,
  speciesCapabilitiesFor,
  type AnatomyModExtension,
  type RigPalette,
} from '@lifesim/bundled';
import { trackLabels, limits, captureShape, type Fields, type Look } from '../body-shape';
import { Registry, type ControlContext, type Definition, type Reader, type Values, type Patch } from './registry';
import { ANATOMY_SECTION, groupForSection, sectionOf, subsectionOf } from './sections';
import { rendererSupportForLookKey } from './control-catalog';

export const prefix = 'lifesim.look.';
export const axes = Object.keys(limits) as (keyof typeof limits)[];
const basic = [
  'frameBlendPct',
  'heightPct',
  'chestPct',
  'chestContourPct',
  'pectoralPct',
  'ribWidthPct',
  'ribDepthPct',
  'abdominalPct',
  'bellySoftnessPct',
  'bodyFatPct',
  'muscleTonePct',
  'hipPct',
];
const regionOf = (key: string) =>
  /chest|pectoral/i.test(key)
    ? 'Chest'
    : /rib|torso|abdominal|backTone|belly|waist/i.test(key)
      ? 'Torso'
      : /eye|jaw|head|chin/i.test(key)
        ? 'Face'
        : /leg|thigh|foot|calf/i.test(key)
          ? 'Legs'
          : /^garment/i.test(key)
            ? 'Outfit'
            : /arm|deltoid|hand|shoulder/i.test(key)
              ? 'Arms'
              : 'Body';
export const bodyDefinitions: Definition[] = axes.map((key) => {
  const [min, max] = limits[key],
    region = regionOf(key);
  const neutral =
    key in rigDimensions
      ? rigDimensions[key as keyof typeof rigDimensions][3]
      : key === 'bodyFatPct'
        ? 24
        : key === 'muscleTonePct'
          ? 42
          : min > 0
            ? 100
            : 0;
  const partial = ['Chest', 'Torso'].includes(region) && !['waistPct', 'torsoLenPct'].includes(key);
  const category = sectionOf(key);
  return {
    id: prefix + key,
    owner: 'lifesim',
    label: trackLabels[key],
    category,
    group: groupForSection(category),
    rendererSupport: rendererSupportForLookKey(key),
    subcategory: region,
    region,
    level: basic.includes(key) ? 'basic' : 'advanced',
    type: 'number',
    min,
    max,
    step: 1,
    unit: '%',
    control: 'slider',
    default: neutral,
    animatable: true,
    interpolation: 'linear',
    camera: region === 'Face' ? 'face' : region === 'Legs' ? 'lower' : region === 'Body' ? 'full' : 'upper',
    preview: partial ? 'deform' : region === 'Outfit' ? 'live' : 'deferred',
    affects: partial ? ['morph', 'regional'] : region === 'Outfit' ? ['regional'] : ['skeleton', 'structural'],
    keywords: [
      region === 'Chest' ? 'bust volume' : region === 'Torso' ? 'stomach abdomen' : region === 'Outfit' ? 'clothing fit' : '',
      key === 'hipPct' ? 'pelvis hip width' : '',
    ],
  };
});
const finishes = NAIL_FINISHES.map(({ id, label }) => ({ id, label }));
const options = {
  fingernails: finishes,
  toenails: finishes,
  ...CHARACTER_VISUAL_OPTIONS,
  ...CHARACTER_BODY_OPTIONS,
  ...CHARACTER_FACE_OPTIONS,
  ...CHARACTER_HAIR_MODULAR_OPTIONS,
  ...CHARACTER_SPECIES_OPTIONS,
  boneMaterial: BONE_MATERIALS,
  ...Object.fromEntries(Object.keys(BONE_REGIONS).map((key) => [key, BONE_OVERRIDES])),
  lowerBody: CHARACTER_ADAPTIVE_RIG_OPTIONS.lowerBody,
  armPairs: CHARACTER_ADAPTIVE_RIG_OPTIONS.armPairs,
  wingPairs: CHARACTER_ADAPTIVE_RIG_OPTIONS.wingPairs,
  wingMount: CHARACTER_ADAPTIVE_RIG_OPTIONS.wingMount,
  surfaceMedium: CHARACTER_ADAPTIVE_RIG_OPTIONS.surfaceMedium,
  headMorph: CHARACTER_ADAPTIVE_RIG_OPTIONS.headMorph,
  genderPresentation: CHARACTER_ADAPTIVE_RIG_OPTIONS.genderPresentation,
  subdermalVeins: CHARACTER_ADAPTIVE_RIG_OPTIONS.subdermalVeins,
  horns: CHARACTER_ADAPTIVE_RIG_OPTIONS.horns,
  eyePattern: CHARACTER_ADAPTIVE_RIG_OPTIONS.eyePattern,
  gills: CHARACTER_ADAPTIVE_RIG_OPTIONS.gills,
  dorsalNodes: CHARACTER_ADAPTIVE_RIG_OPTIONS.dorsalNodes,
  leftArmSlot: CHARACTER_ADAPTIVE_RIG_OPTIONS.bionicSlotMaterial,
  rightArmSlot: CHARACTER_ADAPTIVE_RIG_OPTIONS.bionicSlotMaterial,
  leftLegSlot: CHARACTER_ADAPTIVE_RIG_OPTIONS.bionicSlotMaterial,
  rightLegSlot: CHARACTER_ADAPTIVE_RIG_OPTIONS.bionicSlotMaterial,
  handsSlot: CHARACTER_ADAPTIVE_RIG_OPTIONS.bionicSlotMaterial,
  feetSlot: CHARACTER_ADAPTIVE_RIG_OPTIONS.bionicSlotMaterial,
  torsoChassisSlot: CHARACTER_ADAPTIVE_RIG_OPTIONS.bionicSlotMaterial,
  spineExoskeletonSlot: CHARACTER_ADAPTIVE_RIG_OPTIONS.bionicSlotMaterial,
  circulatoryFluidId: CHARACTER_ADAPTIVE_RIG_OPTIONS.circulatoryFluidId,
  thermoregulationMode: CHARACTER_ADAPTIVE_RIG_OPTIONS.thermoregulationMode,
  internalOrganOverride: CHARACTER_ADAPTIVE_RIG_OPTIONS.internalOrganOverride,
  ...characterOptions,
  repairAbility: CHARACTER_ADAPTIVE_RIG_OPTIONS.repairAbility,
  lungType: CHARACTER_ADAPTIVE_RIG_OPTIONS.lungType,
  pumpType: CHARACTER_ADAPTIVE_RIG_OPTIONS.pumpType,
  abdominalType: CHARACTER_ADAPTIVE_RIG_OPTIONS.abdominalType,
  exchangeModel: CHARACTER_ADAPTIVE_RIG_OPTIONS.exchangeModel,
  dentalAlignment: CHARACTER_DENTAL_OPTIONS.alignment,
  enamelCare: CHARACTER_DENTAL_OPTIONS.enamelCare,
  orthodontics: CHARACTER_DENTAL_OPTIONS.orthodontics,
  chestStyle: [...CHARACTER_BODY_OPTIONS.chestStyle, { id: 'balanced', label: 'Balanced' }],
};
const isSkeletalRead = (read: Reader) =>
  !!speciesCapabilitiesFor({ speciesModel: String(read(prefix + 'speciesModel') ?? 'human') as never }).skeletal;
const isSpectralRead = (read: Reader) =>
  !!speciesCapabilitiesFor({ speciesModel: String(read(prefix + 'speciesModel') ?? 'human') as never }).spectral;
const SKELETAL_ORGAN_REASON = 'This bone body has no lungs or circulatory pump. Saved organ choices stay available for other bodies.';
const COAT_MARKINGS_REASON = 'Markings on selected skin: the skin tone sets the base color. Choose Species colors & markings to change it here.';

const LOOK_VISIBLE_WHEN: Record<string, (read: Reader, context?: ControlContext) => boolean> = {
  aidSide: (read) => {
    const aid = read(prefix + 'mobilityAid');
    return aid === 'white-cane' || aid === 'walking-stick';
  },
  boneWardrobe: isSkeletalRead,
  spectralArm: isSkeletalRead,
  ghostTouch: isSpectralRead,
  gumChew: (read) => {
    const g = read(prefix + 'bubbleGum');
    return !!g && g !== 'off';
  },
  gumColor: (read) => {
    const g = read(prefix + 'bubbleGum');
    return !!g && g !== 'off';
  },
};

const LOOK_AVAILABLE: Record<string, (read: Reader, context?: ControlContext) => string | undefined> = {
  coatHex: (read) => (read(prefix + 'coatColor') === 'species-markings' ? COAT_MARKINGS_REASON : undefined),
  lungType: (read) => (isSkeletalRead(read) ? SKELETAL_ORGAN_REASON : undefined),
  pumpType: (read) => (isSkeletalRead(read) ? SKELETAL_ORGAN_REASON : undefined),
  abdominalType: (read) => (isSkeletalRead(read) ? SKELETAL_ORGAN_REASON : undefined),
  exchangeModel: (read) => (isSkeletalRead(read) ? SKELETAL_ORGAN_REASON : undefined),
};

const choices: Definition[] = Object.entries(options).map(([key, items]) => {
  const category = sectionOf(key);
  return {
    id: prefix + key,
    owner: 'lifesim',
    type: 'string',
    garment: Object.hasOwn(garmentLayers, key) ? (key === 'shoeLayer' ? 'rigid' : 'fabric') : undefined,
    label: Object.hasOwn(garmentLayers, key)
      ? garmentLayers[key as keyof typeof garmentLayers] + ' layer'
      : (key[0]!.toUpperCase() + key.slice(1)).replace(/([a-z])([A-Z])/g, '$1 $2'),
    category,
    group: groupForSection(category),
    rendererSupport: rendererSupportForLookKey(key),
    visibleWhen: LOOK_VISIBLE_WHEN[key],
    available: LOOK_AVAILABLE[key],
    subcategory: subsectionOf(key),
    level: ['bodyPreset', 'chestStyle', 'facialHair'].includes(key) ? 'developer' : 'advanced',
    control: 'select',
    options: items,
    default: key === 'bodyPreset' ? 'average' : items[0]!.id,
    affects: [/color|skin|backdrop|nails/i.test(key) && key !== 'coatColor' ? 'material' : 'structural'],
    animatable: !['bodyPreset', 'chestStyle', 'facialHair', 'expression', 'backdrop'].includes(key),
    interpolation: 'step',
    preset: !['bodyPreset', 'chestStyle', 'facialHair'].includes(key),
  };
});
export function extensionDefinitions(ext: AnatomyModExtension): Definition[] {
  return ext.fields.map((f) => {
    const numeric = f.kind === 'slider',
      toggle = f.kind === 'toggle',
      text = f.kind === 'text';
    const meta = f.studio;
    return {
      version: meta?.version ?? 1,
      dependencies: meta?.dependencies,
      migrate: meta?.migrate,
      available: meta?.available,
      garment: meta?.garment,
      owner: ext.id,
      id: ext.id + ':' + f.key,
      category: ANATOMY_SECTION,
      group: meta?.group ?? 'Anatomy',
      rendererSupport: meta?.rendererSupport ?? 'both',
      region: meta?.region ?? f.section,
      subcategory: f.section ? ext.label + ' · ' + f.section : ext.label,
      keywords:
        meta?.wearable && meta.share && !ext.adultOnly
          ? [...(meta.keywords ?? []), ...(meta.wearable.slots ?? []), ...(meta.wearable.covers ?? [])]
          : meta?.keywords,
      label: f.label,
      description: f.hint,
      control: numeric ? 'slider' : toggle ? 'toggle' : text ? 'text' : f.kind === 'color' ? 'color' : f.kind === 'chips' ? 'radio' : 'select',
      type: numeric ? 'number' : toggle ? 'boolean' : 'string',
      default: f.defaultValue ?? (numeric ? (f.min ?? 0) : toggle ? false : (f.options?.[0]?.id ?? '')),
      options: f.options,
      min: numeric ? (f.min ?? 0) : undefined,
      max: numeric ? (f.max ?? 100) : undefined,
      step: numeric ? (f.step ?? 1) : undefined,
      unit: f.unit === 'pct' ? '%' : f.unit === 'deg' ? '°' : f.unit,
      private: !!ext.adultOnly || text || !meta?.share,
      serialize: !text,
      level: meta?.level ?? 'advanced',
      animatable: !text && !!(f.progression || ext.shapeSteps?.fields.includes(f.key)),
      interpolation: numeric ? 'linear' : 'step',
      camera: meta?.camera,
      affects: meta?.affects ?? [text || f.promptChannel === 'dialogue' ? 'ui' : f.bodyMorph ? 'morph' : 'attachment'],
      preview: numeric ? 'live' : 'deferred',
      validate: text ? (v) => (String(v).length > 180 ? 'Up to 180 characters' : undefined) : meta?.validate,
    };
  });
}
export function characterRegistry(extensions: AnatomyModExtension[]) {
  const wardrobe = wardrobeFor(extensions);
  const r = new Registry(wardrobe.check);
  r.register(
    ...bodyDefinitions,
    ...irisTints.map((key): Definition => ({
      id: prefix + key,
      owner: 'lifesim',
      label: (key.startsWith('left') ? 'Left' : 'Right') + ' iris tint',
      type: 'string',
      category: sectionOf(key),
      group: groupForSection(sectionOf(key)),
      rendererSupport: rendererSupportForLookKey(key),
      subcategory: subsectionOf(key),
      level: 'advanced',
      control: 'color',
      default: '',
      validate: (v) => (v === '' || (typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v)) ? undefined : 'Choose an iris color.'),
      affects: ['structural'],
      preset: true,
      animatable: false,
    })),
    ...markSlots.map((key, i): Definition => ({
      id: prefix + key,
      owner: 'lifesim',
      label: 'Skin mark ' + (i + 1),
      type: 'string',
      category: sectionOf(key),
      group: groupForSection(sectionOf(key)),
      rendererSupport: rendererSupportForLookKey(key),
      subcategory: subsectionOf(key),
      level: 'advanced',
      control: 'text',
      default: '',
      affects: ['structural'],
      preset: true,
      animatable: false,
      validate: (v) => (v === '' || decodeMark(v) ? undefined : 'Choose an exposed skin surface.'),
    })),
    // Custom species colours ('' keeps the species palette): see SpeciesBodyPlanTab.
    ...(['coatHex', 'markingHex'] as const).map((key): Definition => ({
      id: prefix + key,
      owner: 'lifesim',
      label: key === 'coatHex' ? 'Coat color' : 'Marking color',
      type: 'string',
      category: sectionOf(key),
      group: groupForSection(sectionOf(key)),
      rendererSupport: rendererSupportForLookKey(key),
      available: LOOK_AVAILABLE[key],
      level: 'advanced',
      control: 'color',
      default: '',
      validate: (v) => (v === '' || (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) ? undefined : 'Choose a color.'),
      affects: ['structural'],
      preset: true,
      animatable: false,
    })),
    // Edited beside the animal's level in SpeciesBodyPlanTab.
    {
      id: prefix + 'snoutPct',
      owner: 'lifesim',
      label: 'Snout',
      type: 'number',
      category: sectionOf('snoutPct'),
      group: groupForSection(sectionOf('snoutPct')),
      rendererSupport: rendererSupportForLookKey('snoutPct'),
      visibleWhen: (read) =>
        mouthTreatmentForHead(
          resolveBodyPlanDescriptor({ speciesModel: read(prefix + 'speciesModel'), headMorph: read(prefix + 'headMorph') } as never).headMorph,
        ) === 'snout',
      level: 'basic',
      control: 'slider',
      default: 100,
      min: 0,
      max: 120,
      step: 5,
      unit: '%',
      affects: ['structural'],
      preset: true,
      animatable: false,
    },
    {
      id: prefix + 'gumColor',
      owner: 'lifesim',
      label: 'Gum color',
      type: 'string',
      category: sectionOf('gumColor'),
      group: groupForSection(sectionOf('gumColor')),
      rendererSupport: rendererSupportForLookKey('gumColor'),
      visibleWhen: LOOK_VISIBLE_WHEN.gumColor,
      level: 'advanced',
      control: 'color',
      default: DEFAULT_GUM_COLOR,
      validate: (value) => (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? undefined : 'Enter a six-digit hex color.'),
      affects: ['structural'],
      preset: true,
      animatable: true,
      interpolation: 'step',
    },
    ...garmentHandles.map(({ key, label, styles, direction, increase, decrease }): Definition => ({
      id: prefix + key,
      label,
      owner: 'lifesim',
      type: 'number',
      category: sectionOf(key),
      group: groupForSection(sectionOf(key)),
      rendererSupport: rendererSupportForLookKey(key),
      level: 'advanced',
      control: 'slider',
      min: 0,
      max: 100,
      default: 0,
      step: 1,
      unit: '%',
      animatable: true,
      interpolation: 'linear',
      camera: 'upper',
      affects: ['morph'],
      preview: 'live',
      description: 'Drag ' + direction + ' to ' + increase.toLowerCase() + '. Applies to ' + styles.join(', ') + '.',
      keywords: ['clothing', 'sleeve', 'fastener', increase, decrease, ...styles],
    })),
    ...choices.map((d) => (d.id === prefix + 'topStyle' ? { ...d, options: CHARACTER_BODY_OPTIONS.topStyle } : d)),
    ...['bodyFrame', 'chestTrait', 'facialHair'].map((key): Definition => ({
      id: 'lifesim.trait.' + key,
      owner: 'lifesim',
      type: 'string',
      label: key,
      category: 'Identity',
      group: 'Look',
      rendererSupport: 'both',
      level: 'developer',
      private: true,
      default: '',
      control: 'text',
    })),
  );
  for (const ext of extensions)
    try {
      r.register(...extensionDefinitions(ext));
    } catch {
      /* An incompatible optional provider cannot block editing. */
    }
  return r;
}
export type Source = { look: Look; fields: Fields; traits: Record<string, string> };
export function project(r: Registry, s: Source) {
  const values: Values = {};
  function take(id: string, value: unknown) {
    const d = r.get(id);
    if (!d || value === undefined) return;
    const v = d.type === 'number' ? Number(value) : value;
    try {
      r.check(id, v as Values[string], () => undefined, true);
      values[id] = v as Values[string];
    } catch {
      /* Leave unrecognized legacy values in the owning record. */
    }
  }
  for (const [k, v] of Object.entries(s.look)) take(prefix + k, v);
  for (const [k, v] of Object.entries(s.traits)) take('lifesim.trait.' + k, v);
  for (const [k, v] of Object.entries(s.fields)) {
    if (k.includes(':')) take(k, v);
    else {
      const matches = r.list().filter((d) => d.id.endsWith(':' + k));
      if (matches.length === 1 && s.fields[matches[0]!.id] === undefined) take(matches[0]!.id, v);
    }
  }
  return values;
}
export function applyPatch(s: Source, patch: Patch) {
  const look: Look = { ...s.look },
    fields = { ...s.fields },
    traits = { ...s.traits };
  for (const [id, v] of Object.entries(patch)) {
    if (id.startsWith(prefix)) {
      const key = id.slice(prefix.length) as keyof Look;
      if (v === undefined) delete look[key];
      else Object.assign(look, { [key]: String(v) });
    } else if (id.startsWith('lifesim.trait.')) {
      if (v !== undefined) traits[id.slice('lifesim.trait.'.length)] = String(v);
    } else {
      const colon = id.indexOf(':');
      const bare = colon >= 0 ? id.slice(colon + 1) : '';
      if (v === undefined) {
        delete fields[id];
        if (bare) delete fields[bare];
      } else {
        fields[id] = v;
        if (bare) delete fields[bare];
      }
    }
  }
  return { look, fields, traits };
}
export function resolvedShape(s: Source, pal: RigPalette) {
  const shape = captureShape('', pal, [], {}, s.look).shape;
  return Object.fromEntries(axes.map((k) => [prefix + k, Number(s.look[k] ?? shape[k])]));
}
