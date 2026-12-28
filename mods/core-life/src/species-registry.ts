// Canonical declarative species registry (Phase 8 / Phase S).
// Single source of truth for species body-plan defaults, recipes, stature profiles,
// pigments/coat types, head morphs, and capability flags. Anatomy-neutral.

import { currentSpeciesId } from './species-merges';

export type SpeciesLowerBodyId =
  'biped' | 'digitigrade' | 'quadruped' | 'serpentine' | 'arachnid' | 'aquatic-fin' | 'cecaelia-tentacles' | 'gelatinous';

export type SpeciesArmPairCount = 0 | 1 | 2 | 3;
export type SpeciesWingPairCount = 0 | 1 | 2;
export type SpeciesWingMountId = 'none' | 'wing-arm' | 'dorsal-wing';

export type SpeciesTailChainId =
  'none' | 'mammalian' | 'reptilian-thick' | 'draconic' | 'feathered-fan' | 'serpentine-trunk' | 'barbed' | 'aquatic-shark';

export type SpeciesSurfaceMediumId =
  | 'silicone'
  | 'satin-polymer'
  | 'ceramic'
  | 'carbon'
  | 'titanium'
  | 'steel'
  | 'bronze'
  | 'gold'
  | 'skin'
  | 'fur'
  | 'scales'
  | 'chitin'
  | 'feathers'
  | 'synth-metal'
  | 'translucent-gel'
  | 'bone';

export type SpeciesOriginId = 'natural' | 'heritage' | 'magical' | 'fae' | 'celestial' | 'infernal' | 'undead' | 'cursed' | 'eldritch' | 'synthetic';

export type SpeciesBlendId = 'human' | 'kemonomimi' | 'hybrid' | 'anthro';

export type SpeciesPigmentMotif = 'flecks' | 'leaf' | 'stripe' | 'patch' | 'countershade' | 'scale' | 'circuit' | 'plume' | 'marble' | 'none';

export interface SpeciesPigmentDef {
  base: string;
  accent: string;
  motif: SpeciesPigmentMotif;
}

export interface SpeciesCoatTypeDef {
  id: string;
  label: string;
  base: string;
  accent: string;
  pattern?: SpeciesPigmentMotif;
}

export interface SpeciesRecipe {
  bodyPlan: SpeciesLowerBodyId;
  lineage: string;
  blend: SpeciesBlendId;
  origin: SpeciesOriginId;
}

export interface SpeciesStatureProfile {
  height: number;
  build: number;
  shoulder: number;
  torso: number;
  leg: number;
  head: number;
  reach: number;
  neckLen?: number;
  neckGirth?: number;
  hand?: number;
  foot?: number;
  waist?: number;
  hip?: number;
  animal?: boolean;
}

export type SpeciesFootKind = 'standard' | 'paw' | 'hoof' | 'talon';
export type SpeciesWingStyle = 'feathered' | 'angel' | 'moth' | 'pixie' | 'sylph' | 'membrane' | 'bat';
export type SpeciesTentacleStyle = 'standard' | 'kraken' | 'abyssal';
export type SpeciesBiologyPresetId = 'biological-human' | 'synthetic-android' | 'slime-gelatinous';

export interface SpeciesCapabilities {
  skeletal: boolean;
  spectral: boolean;
  gel: boolean;
  gelOpacity: number;
  gelShaderAlpha: number;
  gelTint: 'none' | 'slime' | 'jelly';
  equineLower: boolean;
  humanUpperSkinSplit: boolean;
  synthetic: boolean;
  hairless: boolean;
  aquaticRespiration: boolean;
  plantTissue: boolean;
  noOrgans: boolean;
  defaultBiologyPreset: SpeciesBiologyPresetId;
  repairRateDefault?: number;
  defaultPelvicOutlet: 'separate' | 'cloaca';
  cloacaKind?: 'avian' | 'reptilian';
  footKind: SpeciesFootKind;
  clawSharpness?: number;
  wingStyle?: SpeciesWingStyle;
  tentacleStyle?: SpeciesTentacleStyle;
  dorsalFin: boolean;
  hasFinsSearchTag: boolean;
  heritageSignature?: readonly [number, number];
  keepsSkinByDefault: boolean;
  hidesHumanEars: boolean;
  cottonTail: boolean;
  allowPaintedAnimeSculpt: boolean;
}

export interface SpeciesBodyPlanDefaults {
  lowerBody: SpeciesLowerBodyId;
  armPairs: SpeciesArmPairCount;
  wingPairs: SpeciesWingPairCount;
  wingMount: SpeciesWingMountId;
  tailChain: SpeciesTailChainId;
  surfaceMedium: SpeciesSurfaceMediumId;
  headMorph: string;
}

export interface SpeciesSurfaceSpec {
  medium: SpeciesSurfaceMediumId;
  pigment: SpeciesPigmentDef;
  coatTypes?: readonly SpeciesCoatTypeDef[];
  keepsSkinByDefault: boolean;
  heritageSignature?: readonly [number, number];
}

export interface SpeciesRegistryEntry {
  id: string;
  label: string;
  isFantasy?: boolean;
  recipe: SpeciesRecipe;
  bodyPlan: SpeciesBodyPlanDefaults;
  stature?: SpeciesStatureProfile;
  /** Times as strong as a human, one of ordinary build against another. Left out, it follows from the stature. */
  strength?: number;
  surface: SpeciesSurfaceSpec;
  headMorph: string;
  defaults: {
    tailStyle: string;
    coatColor?: string;
  };
  capabilities: SpeciesCapabilities;
}

export interface SpeciesPlanDef {
  id: string;
  label: string;
  description?: string;
  lowerBody: SpeciesLowerBodyId;
  defaultArmPairs?: SpeciesArmPairCount;
  defaultWingPairs?: SpeciesWingPairCount;
  defaultWingMount?: SpeciesWingMountId;
}

export interface SpeciesLineageDef {
  id: string;
  label: string;
  description?: string;
  defaultSurface?: SpeciesSurfaceMediumId;
  defaultTailStyle?: string;
  defaultFootKind?: SpeciesFootKind;
  defaultPelvicOutlet?: 'separate' | 'cloaca';
  cloacaKind?: 'avian' | 'reptilian';
  hidesHumanEars?: boolean;
}

export interface SpeciesOriginDef {
  id: string;
  label: string;
  description?: string;
  defaultBiologyPreset?: SpeciesBiologyPresetId;
  skeletal?: boolean;
  spectral?: boolean;
  synthetic?: boolean;
  noOrgans?: boolean;
  heritageSignature?: readonly [number, number];
}

const DEFAULT_CAPABILITIES: SpeciesCapabilities = Object.freeze({
  skeletal: false,
  spectral: false,
  gel: false,
  gelOpacity: 1.0,
  gelShaderAlpha: 1.0,
  gelTint: 'none',
  equineLower: false,
  humanUpperSkinSplit: false,
  synthetic: false,
  hairless: false,
  aquaticRespiration: false,
  plantTissue: false,
  noOrgans: false,
  defaultBiologyPreset: 'biological-human',
  defaultPelvicOutlet: 'separate',
  footKind: 'standard',
  dorsalFin: false,
  hasFinsSearchTag: false,
  keepsSkinByDefault: false,
  hidesHumanEars: false,
  cottonTail: false,
  allowPaintedAnimeSculpt: false,
});

export const HIDES_HUMAN_EARS_HEADS: ReadonlySet<string> = new Set<string>([
  'kemonomimi',
  'muzzle-canine',
  'muzzle-feline',
  'muzzle-equine',
  'muzzle-lagomorph',
  'snout-reptilian',
  'snout-draconic',
  'werewolf',
  'fox',
  'wolf',
  'cat',
  'dog',
  'mouse',
  'rat',
  'raccoon',
  'bat',
]);

export function hidesHumanEarsForHead(headMorph: string | undefined | null): boolean {
  return !!headMorph && HIDES_HUMAN_EARS_HEADS.has(headMorph);
}

const pigment = (base: string, accent: string, motif: SpeciesPigmentMotif): SpeciesPigmentDef => ({ base, accent, motif });
const coat = (id: string, label: string, base: string, accent: string, pattern?: SpeciesPigmentMotif): SpeciesCoatTypeDef => ({
  id,
  label,
  base,
  accent,
  pattern,
});
const S = (p: Partial<SpeciesStatureProfile>): SpeciesStatureProfile => ({
  height: 1,
  build: 1,
  shoulder: 1,
  torso: 1,
  leg: 1,
  head: 1,
  reach: 1,
  ...p,
});

function tailChainForStyle(tailStyle: string, lowerBody: SpeciesLowerBodyId): SpeciesTailChainId {
  if (lowerBody === 'serpentine') return 'serpentine-trunk';
  if (tailStyle === 'none' || (lowerBody === 'aquatic-fin' && (!tailStyle || tailStyle === 'auto'))) return 'none';
  if (tailStyle === 'draconic-ridged') return 'draconic';
  if (tailStyle === 'avian-fan') return 'feathered-fan';
  if (tailStyle === 'shark-fin') return 'aquatic-shark';
  if (tailStyle === 'reptilian-thick') return 'reptilian-thick';
  if (tailStyle === 'barbed' || tailStyle === 'spade') return 'barbed';
  return 'mammalian';
}

interface RawSpeciesInput {
  id: string;
  label: string;
  isFantasy?: boolean;
  recipe: SpeciesRecipe;
  legs: SpeciesLowerBodyId;
  arms?: SpeciesArmPairCount;
  wings?: SpeciesWingPairCount;
  wingMount?: SpeciesWingMountId;
  tail: string;
  tailChain?: SpeciesTailChainId;
  surface: SpeciesSurfaceMediumId;
  head: string;
  pigment: SpeciesPigmentDef;
  coatTypes?: readonly SpeciesCoatTypeDef[];
  stature?: SpeciesStatureProfile;
  strength?: number;
  caps?: Partial<SpeciesCapabilities>;
}

function makeEntry(r: RawSpeciesInput): SpeciesRegistryEntry {
  const wings: SpeciesWingPairCount = r.wings ?? 0;
  const wingMount: SpeciesWingMountId = wings > 0 ? (r.wingMount ?? 'dorsal-wing') : 'none';
  const tailChain = r.tailChain ?? tailChainForStyle(r.tail, r.legs);
  const footKind: SpeciesFootKind = r.caps?.footKind ?? (r.legs === 'digitigrade' ? 'paw' : 'standard');
  const keepsSkinByDefault = r.caps?.keepsSkinByDefault ?? false;
  const heritageSignature = r.caps?.heritageSignature;
  const hidesHumanEars = r.caps?.hidesHumanEars ?? hidesHumanEarsForHead(r.head);
  const wingStyle = r.caps?.wingStyle ?? (wings > 0 ? (r.surface === 'feathers' ? 'feathered' : 'membrane') : undefined);

  const capabilities: SpeciesCapabilities = {
    ...DEFAULT_CAPABILITIES,
    ...r.caps,
    footKind,
    keepsSkinByDefault,
    hidesHumanEars,
    ...(wingStyle ? { wingStyle } : {}),
    ...(heritageSignature ? { heritageSignature } : {}),
  };

  return {
    id: r.id,
    label: r.label,
    ...(r.isFantasy ? { isFantasy: true } : {}),
    recipe: r.recipe,
    bodyPlan: {
      lowerBody: r.legs,
      armPairs: r.arms ?? 1,
      wingPairs: wings,
      wingMount,
      tailChain,
      surfaceMedium: r.surface,
      headMorph: r.head,
    },
    ...(r.stature ? { stature: r.stature } : {}),
    strength: r.strength ?? 1,
    surface: {
      medium: r.surface,
      pigment: r.pigment,
      ...(r.coatTypes ? { coatTypes: r.coatTypes } : {}),
      keepsSkinByDefault,
      ...(heritageSignature ? { heritageSignature } : {}),
    },
    headMorph: r.head,
    defaults: {
      tailStyle: r.tail,
    },
    capabilities,
  };
}

const BUILTIN_SPECIES_LIST: readonly SpeciesRegistryEntry[] = [
  // ── 17 Core Species ──
  makeEntry({
    id: 'human',
    label: 'Human (Standard)',
    recipe: { bodyPlan: 'biped', lineage: 'human', blend: 'human', origin: 'natural' },
    legs: 'biped',
    tail: 'none',
    surface: 'skin',
    head: 'human',
    pigment: pigment('#c98d6c', '#713d2c', 'flecks'),
    caps: { keepsSkinByDefault: true, allowPaintedAnimeSculpt: true },
  }),
  makeEntry({
    id: 'kemonomimi',
    label: 'Kemonomimi (Ears & Tail)',
    strength: 1.05,
    recipe: { bodyPlan: 'biped', lineage: 'canine', blend: 'kemonomimi', origin: 'natural' },
    legs: 'biped',
    tail: 'canine-bushy',
    surface: 'skin',
    head: 'kemonomimi',
    pigment: pigment('#da9564', '#753e32', 'stripe'),
    caps: { keepsSkinByDefault: true },
  }),
  makeEntry({
    id: 'anthro-canine',
    label: 'Anthro Canine (Wolf / Fox)',
    strength: 1.1,
    recipe: { bodyPlan: 'digitigrade', lineage: 'canine', blend: 'anthro', origin: 'natural' },
    legs: 'digitigrade',
    tail: 'canine-bushy',
    surface: 'fur',
    head: 'muzzle-canine',
    pigment: pigment('#8e8690', '#e9d4bc', 'countershade'),
    stature: S({ build: 1.04, shoulder: 1.06, leg: 1.03, neckGirth: 1.08, hand: 1.04, waist: 0.96, animal: true }),
    coatTypes: [
      coat('timber', 'Timber wolf', '#8e8690', '#e9d4bc', 'countershade'),
      coat('arctic', 'Arctic wolf', '#e8e4dc', '#c9c4bd', 'countershade'),
      coat('black', 'Black wolf', '#2f2c33', '#57525a', 'countershade'),
      coat('red-fox', 'Red fox', '#c4622f', '#f3e3cc', 'countershade'),
      coat('husky', 'Husky', '#6f7684', '#f2efe9', 'patch'),
      coat('golden', 'Golden retriever', '#d29a55', '#f0d3a2', 'countershade'),
    ],
    caps: { clawSharpness: 0.5 },
  }),
  makeEntry({
    id: 'anthro-feline',
    label: 'Anthro Feline (Cat / Big Cat)',
    strength: 1.1,
    recipe: { bodyPlan: 'digitigrade', lineage: 'feline', blend: 'anthro', origin: 'natural' },
    legs: 'digitigrade',
    tail: 'feline-slender',
    surface: 'fur',
    head: 'muzzle-feline',
    pigment: pigment('#ce8951', '#5c3334', 'stripe'),
    stature: S({ build: 0.94, shoulder: 0.96, leg: 1.05, reach: 1.03, neckLen: 1.06, neckGirth: 0.94, waist: 0.94, hip: 1.02, animal: true }),
    coatTypes: [
      coat('ginger', 'Ginger tabby', '#ce8951', '#5c3334', 'stripe'),
      coat('grey-tabby', 'Grey tabby', '#8a8790', '#3c3a42', 'stripe'),
      coat('black', 'Black cat', '#2a2830', '#4a4652', 'none'),
      coat('siamese', 'Siamese', '#eadbc6', '#5a4034', 'patch'),
      coat('calico', 'Calico', '#f1e7da', '#c7743a', 'patch'),
      coat('snow-leopard', 'Snow leopard', '#dcd8d0', '#5b5862', 'flecks'),
      coat('tuxedo', 'Tuxedo', '#2a2830', '#f2eee8', 'patch'),
    ],
    caps: { clawSharpness: 0.9 },
  }),
  makeEntry({
    id: 'anthro-equine',
    label: 'Anthro Equine (Horse)',
    strength: 1.6,
    recipe: { bodyPlan: 'digitigrade', lineage: 'equine', blend: 'anthro', origin: 'natural' },
    legs: 'digitigrade',
    tail: 'equine-flowing',
    surface: 'fur',
    head: 'muzzle-equine',
    pigment: pigment('#a06448', '#402633', 'patch'),
    stature: S({ height: 1.06, build: 1.06, torso: 1.03, leg: 1.06, neckLen: 1.12, neckGirth: 1.12, animal: true }),
    coatTypes: [
      coat('chestnut', 'Chestnut', '#a06448', '#402633', 'patch'),
      coat('bay', 'Bay', '#6e3f28', '#1f1a1d', 'patch'),
      coat('palomino', 'Palomino', '#d9b06b', '#f4ead2', 'patch'),
      coat('dapple-grey', 'Dapple grey', '#a8a7ab', '#dedde0', 'flecks'),
      coat('black', 'Black', '#26232a', '#3d3842', 'none'),
      coat('pinto', 'Pinto', '#f0e9df', '#7a4a33', 'patch'),
    ],
    caps: { footKind: 'hoof' },
  }),
  makeEntry({
    id: 'anthro-lagomorph',
    label: 'Anthro Lagomorph (Rabbit)',
    strength: 0.8,
    recipe: { bodyPlan: 'digitigrade', lineage: 'lagomorph', blend: 'anthro', origin: 'natural' },
    legs: 'digitigrade',
    tail: 'lagomorph-fluffy',
    surface: 'fur',
    head: 'muzzle-lagomorph',
    pigment: pigment('#e8d6c7', '#996857', 'patch'),
    stature: S({ height: 0.95, build: 0.94, shoulder: 0.94, leg: 1.03, reach: 0.96, neckLen: 0.94, hand: 0.94, foot: 1.12, hip: 1.04, animal: true }),
    coatTypes: [
      coat('white', 'White', '#e8d6c7', '#996857', 'patch'),
      coat('agouti', 'Wild brown', '#9b7a5c', '#eadac4', 'countershade'),
      coat('grey', 'Grey', '#8d8a8e', '#e2dfe3', 'countershade'),
      coat('dutch', 'Dutch', '#f0ebe4', '#3a3238', 'patch'),
    ],
    caps: { clawSharpness: 0.2, cottonTail: true },
  }),
  makeEntry({
    id: 'anthro-avian',
    label: 'Anthro Avian (Bird)',
    strength: 0.6,
    recipe: { bodyPlan: 'digitigrade', lineage: 'avian', blend: 'anthro', origin: 'natural' },
    legs: 'digitigrade',
    wings: 1,
    wingMount: 'dorsal-wing',
    tail: 'avian-fan',
    surface: 'feathers',
    head: 'beak-avian',
    pigment: pigment('#7999b2', '#fff0c6', 'plume'),
    stature: S({ build: 0.9, shoulder: 0.94, leg: 1.04, head: 0.98, neckLen: 1.14, neckGirth: 0.9, animal: true }),
    coatTypes: [
      coat('blue-jay', 'Blue jay', '#7999b2', '#fff0c6', 'plume'),
      coat('cardinal', 'Cardinal', '#b8323a', '#3a2228', 'plume'),
      coat('owl', 'Owl', '#8a6a4e', '#e9d9bd', 'flecks'),
      coat('raven', 'Raven', '#24232b', '#4c4a5c', 'plume'),
    ],
    caps: { footKind: 'talon', clawSharpness: 0.8, defaultPelvicOutlet: 'cloaca', cloacaKind: 'avian', wingStyle: 'feathered' },
  }),
  makeEntry({
    id: 'synthetic-android',
    label: 'Synthetic Android (Cybernetic)',
    strength: 3,
    recipe: { bodyPlan: 'biped', lineage: 'human', blend: 'human', origin: 'synthetic' },
    legs: 'biped',
    tail: 'none',
    surface: 'synth-metal',
    head: 'human',
    pigment: pigment('#8b98b5', '#54efff', 'circuit'),
    coatTypes: [
      coat('steel', 'Steel', '#8b98b5', '#54efff', 'circuit'),
      coat('white', 'White shell', '#e6e8ee', '#5ab8ff', 'circuit'),
      coat('graphite', 'Graphite', '#3a3d46', '#ff6a5a', 'circuit'),
    ],
    caps: { synthetic: true, hairless: true, defaultBiologyPreset: 'synthetic-android' },
  }),
  makeEntry({
    id: 'harpy-avian',
    label: 'Harpy / Avian (Wings & Talons)',
    strength: 0.5,
    recipe: { bodyPlan: 'digitigrade', lineage: 'avian', blend: 'hybrid', origin: 'natural' },
    legs: 'digitigrade',
    wings: 1,
    wingMount: 'wing-arm',
    tail: 'avian-fan',
    surface: 'feathers',
    head: 'avian-face',
    pigment: pigment('#b47963', '#653856', 'plume'),
    stature: S({ build: 0.9, neckLen: 1.1, neckGirth: 0.92, waist: 0.94 }),
    coatTypes: [
      coat('hawk', 'Hawk', '#b47963', '#653856', 'plume'),
      coat('snowy', 'Snowy', '#ece9e2', '#8b8a90', 'flecks'),
      coat('raven', 'Raven', '#2a2830', '#55516a', 'plume'),
    ],
    caps: { footKind: 'talon', defaultPelvicOutlet: 'cloaca', cloacaKind: 'avian', wingStyle: 'feathered' },
  }),
  makeEntry({
    id: 'slime-gelatinous',
    label: 'Slime / Gelatinous (Translucent)',
    strength: 0.7,
    recipe: { bodyPlan: 'gelatinous', lineage: 'slime', blend: 'anthro', origin: 'magical' },
    legs: 'gelatinous',
    tail: 'none',
    surface: 'translucent-gel',
    head: 'slime-smooth',
    pigment: pigment('#68c6c0', '#c7faff', 'marble'),
    coatTypes: [
      coat('aqua', 'Aqua', '#68c6c0', '#c7faff', 'marble'),
      coat('lime', 'Lime', '#8fd16a', '#e6ffc7', 'marble'),
      coat('rose', 'Rose', '#e88ab3', '#ffe0ef', 'marble'),
      coat('violet', 'Violet', '#9a7ad6', '#ead9ff', 'marble'),
    ],
    caps: { gel: true, gelOpacity: 0.72, gelShaderAlpha: 0.52, gelTint: 'slime', hairless: true, defaultBiologyPreset: 'slime-gelatinous' },
  }),
  makeEntry({
    id: 'centaur',
    label: 'Centaur (Quadruped Equine)',
    strength: 2.4,
    recipe: { bodyPlan: 'quadruped', lineage: 'equine', blend: 'hybrid', origin: 'natural' },
    legs: 'quadruped',
    tail: 'equine-flowing',
    surface: 'fur',
    head: 'human',
    pigment: pigment('#c58c65', '#78452e', 'flecks'),
    caps: { equineLower: true, humanUpperSkinSplit: true, hairless: true, keepsSkinByDefault: true },
  }),
  makeEntry({
    id: 'lamia-naga',
    label: 'Lamia / Naga (Serpentine)',
    strength: 1.5,
    recipe: { bodyPlan: 'serpentine', lineage: 'reptile', blend: 'hybrid', origin: 'natural' },
    legs: 'serpentine',
    tail: 'serpentine-trunk',
    surface: 'scales',
    head: 'human',
    pigment: pigment('#588b75', '#edc36c', 'scale'),
    coatTypes: [
      coat('jade', 'Jade', '#588b75', '#edc36c', 'scale'),
      coat('coral', 'Coral snake', '#b8423a', '#f2d35e', 'stripe'),
      coat('python', 'Python', '#8a7a52', '#3d3326', 'patch'),
      coat('albino', 'Albino', '#efe6d4', '#e9c46a', 'scale'),
    ],
    caps: { hairless: true },
  }),
  makeEntry({
    id: 'arachne-insectoid',
    label: 'Arachne / Insectoid (Multi-Limb)',
    strength: 1.5,
    recipe: { bodyPlan: 'arachnid', lineage: 'arachnid', blend: 'hybrid', origin: 'natural' },
    legs: 'arachnid',
    arms: 2,
    tail: 'none',
    surface: 'chitin',
    head: 'insectoid-mandible',
    pigment: pigment('#63536e', '#ff906c', 'stripe'),
    coatTypes: [
      coat('plum', 'Plum', '#63536e', '#ff906c', 'stripe'),
      coat('widow', 'Widow', '#1f1d24', '#c4303a', 'patch'),
      coat('tarantula', 'Tarantula', '#6a4a36', '#e0a060', 'stripe'),
    ],
    caps: { hairless: true },
  }),
  makeEntry({
    id: 'lizardfolk-reptilian',
    label: 'Lizardfolk / Reptilian (Scaled)',
    strength: 1.3,
    recipe: { bodyPlan: 'digitigrade', lineage: 'reptile', blend: 'anthro', origin: 'natural' },
    legs: 'digitigrade',
    tail: 'reptilian-thick',
    surface: 'scales',
    head: 'snout-reptilian',
    pigment: pigment('#7f9b57', '#354c43', 'scale'),
    stature: S({ build: 1.06, shoulder: 1.04, torso: 1.04, neckLen: 1.06, neckGirth: 1.14, waist: 1.04 }),
    coatTypes: [
      coat('moss', 'Moss', '#7f9b57', '#354c43', 'scale'),
      coat('desert', 'Desert', '#c4a36e', '#7a5a3a', 'scale'),
      coat('teal', 'Teal', '#3f8a86', '#e2d27a', 'scale'),
      coat('ember', 'Ember', '#a4472f', '#f2c35b', 'scale'),
    ],
    caps: { footKind: 'talon', clawSharpness: 0.8, defaultPelvicOutlet: 'cloaca', cloacaKind: 'reptilian' },
  }),
  makeEntry({
    id: 'dragonkin',
    label: 'Dragonkin (Dragon: Wings, Horns & Tail)',
    strength: 3.5,
    recipe: { bodyPlan: 'digitigrade', lineage: 'draconic', blend: 'anthro', origin: 'natural' },
    legs: 'digitigrade',
    wings: 1,
    wingMount: 'dorsal-wing',
    tail: 'draconic-ridged',
    surface: 'scales',
    head: 'snout-draconic',
    pigment: pigment('#984969', '#efb467', 'scale'),
    stature: S({ height: 1.07, build: 1.1, shoulder: 1.1, reach: 1.04, neckLen: 1.08, neckGirth: 1.12 }),
    coatTypes: [
      coat('rose', 'Rose', '#984969', '#efb467', 'scale'),
      coat('emerald', 'Emerald', '#3b7a5e', '#d7c46a', 'scale'),
      coat('crimson', 'Crimson', '#9c3842', '#f0b25e', 'scale'),
      coat('cobalt', 'Cobalt', '#3a6196', '#b9d6f0', 'scale'),
      coat('gold', 'Gold', '#c89a3c', '#7a4f22', 'scale'),
      coat('obsidian', 'Obsidian', '#2b2d36', '#c4433b', 'scale'),
    ],
    caps: { footKind: 'talon', clawSharpness: 1, wingStyle: 'membrane' },
  }),
  makeEntry({
    id: 'merfolk',
    label: 'Merfolk (Aquatic Fin)',
    strength: 0.9,
    recipe: { bodyPlan: 'aquatic-fin', lineage: 'aquatic', blend: 'hybrid', origin: 'natural' },
    legs: 'aquatic-fin',
    tail: 'none',
    surface: 'scales',
    head: 'human',
    pigment: pigment('#5aadb4', '#c6fbd1', 'scale'),
    coatTypes: [
      coat('teal', 'Teal', '#5aadb4', '#c6fbd1', 'scale'),
      coat('coral', 'Coral', '#e07a6a', '#ffe0c4', 'scale'),
      coat('abyss', 'Deep sea', '#2d4c7a', '#7fe0e6', 'scale'),
      coat('gold', 'Goldfish', '#e39a3b', '#fff0c2', 'scale'),
    ],
    caps: { hairless: true, aquaticRespiration: true, hasFinsSearchTag: true },
  }),
  makeEntry({
    id: 'cecaelia',
    label: 'Cecaelia (Aquatic Tentacles)',
    strength: 1.4,
    recipe: { bodyPlan: 'cecaelia-tentacles', lineage: 'cephalopod', blend: 'hybrid', origin: 'natural' },
    legs: 'cecaelia-tentacles',
    tail: 'none',
    surface: 'skin',
    head: 'human',
    pigment: pigment('#9559a0', '#fbc291', 'flecks'),
    caps: { hairless: true, aquaticRespiration: true },
  }),

  // ── 40 Fantasy Species ──
  makeEntry({
    id: 'ghost',
    label: 'Ghost',
    strength: 0.3,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'human', blend: 'human', origin: 'undead' },
    legs: 'biped',
    tail: 'none',
    surface: 'skin',
    head: 'ghost',
    pigment: pigment('#acbdde', '#ebfbff', 'marble'),
    coatTypes: [
      coat('pale', 'Pale', '#acbdde', '#ebfbff', 'marble'),
      coat('ember', 'Will-o-wisp', '#e6b07a', '#fff0c8', 'marble'),
      coat('verdant', 'Verdant', '#9ad6b6', '#eafff3', 'marble'),
    ],
    caps: { spectral: true, noOrgans: true },
  }),
  makeEntry({
    id: 'angel',
    label: 'Angel',
    strength: 2.5,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'avian', blend: 'kemonomimi', origin: 'celestial' },
    legs: 'biped',
    wings: 1,
    wingMount: 'dorsal-wing',
    tail: 'none',
    surface: 'skin',
    head: 'angel',
    pigment: pigment('#ecc3a0', '#fff3ac', 'plume'),
    caps: { keepsSkinByDefault: true, wingStyle: 'angel' },
  }),
  makeEntry({
    id: 'giant',
    label: 'Giant',
    strength: 6,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'human', blend: 'human', origin: 'heritage' },
    legs: 'biped',
    tail: 'none',
    surface: 'skin',
    head: 'giant',
    pigment: pigment('#988b88', '#543e4c', 'marble'),
    stature: { height: 1.11, build: 1.15, shoulder: 1.1, torso: 1.13, leg: 1.13, head: 0.99, reach: 1.1 },
    caps: { keepsSkinByDefault: true },
  }),
  makeEntry({
    id: 'dwarf',
    label: 'Dwarf',
    strength: 1.4,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'human', blend: 'human', origin: 'heritage' },
    legs: 'biped',
    tail: 'none',
    surface: 'skin',
    head: 'dwarf',
    pigment: pigment('#b46d52', '#713b29', 'flecks'),
    stature: { height: 0.92, build: 1.07, shoulder: 1.1, torso: 0.94, leg: 0.76, head: 1, reach: 0.87 },
    caps: { keepsSkinByDefault: true },
  }),
  makeEntry({
    id: 'gnome',
    label: 'Gnome',
    strength: 0.6,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'human', blend: 'human', origin: 'heritage' },
    legs: 'biped',
    tail: 'none',
    surface: 'skin',
    head: 'gnome',
    pigment: pigment('#efa888', '#a04735', 'flecks'),
    stature: { height: 0.91, build: 0.94, shoulder: 0.96, torso: 0.82, leg: 0.72, head: 1.025, reach: 0.8 },
    caps: { keepsSkinByDefault: true },
  }),
  makeEntry({
    id: 'goblin',
    label: 'Goblin',
    strength: 0.75,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'human', blend: 'human', origin: 'heritage' },
    legs: 'biped',
    tail: 'none',
    surface: 'skin',
    head: 'goblin',
    pigment: pigment('#97ad5c', '#475438', 'flecks'),
    stature: { height: 0.95, build: 0.94, shoulder: 0.98, torso: 0.92, leg: 0.89, head: 1.035, reach: 0.94, hand: 1.1 },
    coatTypes: [
      coat('green', 'Green', '#97ad5c', '#475438', 'flecks'),
      coat('yellow', 'Yellow-green', '#b9b45a', '#5a5430', 'flecks'),
      coat('grey', 'Grey', '#8f9796', '#4a5150', 'flecks'),
    ],
  }),
  makeEntry({
    id: 'orc',
    label: 'Orc',
    strength: 1.7,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'human', blend: 'human', origin: 'heritage' },
    legs: 'biped',
    tail: 'none',
    surface: 'skin',
    head: 'orc',
    pigment: pigment('#749267', '#365746', 'stripe'),
    stature: S({ height: 1.05, build: 1.12, shoulder: 1.12, reach: 1.04, neckLen: 0.9, neckGirth: 1.16, hand: 1.08 }),
    coatTypes: [
      coat('green', 'Green', '#749267', '#365746', 'stripe'),
      coat('grey', 'Grey', '#8a8c88', '#4a4c4a', 'stripe'),
      coat('brown', 'Brown', '#8a6a4e', '#4a3526', 'stripe'),
      coat('red', 'Red', '#9a5a4a', '#4a2a2a', 'stripe'),
    ],
  }),
  makeEntry({
    id: 'elf',
    label: 'Elf',
    strength: 0.95,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'human', blend: 'human', origin: 'heritage' },
    legs: 'biped',
    tail: 'none',
    surface: 'skin',
    head: 'elf',
    pigment: pigment('#e2b18c', '#9b5c40', 'leaf'),
    stature: S({ height: 1.04, build: 0.92, shoulder: 0.96, leg: 1.05, neckLen: 1.06, neckGirth: 0.94 }),
    caps: { keepsSkinByDefault: true },
  }),
  makeEntry({
    id: 'pixie',
    label: 'Pixie',
    strength: 0.35,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'insect', blend: 'kemonomimi', origin: 'fae' },
    legs: 'biped',
    wings: 2,
    wingMount: 'dorsal-wing',
    tail: 'none',
    surface: 'skin',
    head: 'pixie',
    pigment: pigment('#b286cb', '#fff3b0', 'plume'),
    caps: { wingStyle: 'pixie' },
  }),
  makeEntry({
    id: 'bubblegum',
    label: 'Bubblegum',
    strength: 0.7,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'slime', blend: 'human', origin: 'magical' },
    legs: 'biped',
    tail: 'none',
    surface: 'skin',
    head: 'bubblegum',
    pigment: pigment('#ed77ac', '#fff1c0', 'marble'),
    caps: { hairless: true },
  }),
  makeEntry({
    id: 'jelly',
    label: 'Jelly',
    strength: 0.5,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'slime', blend: 'human', origin: 'magical' },
    legs: 'biped',
    tail: 'none',
    surface: 'translucent-gel',
    head: 'jelly',
    pigment: pigment('#9e4caf', '#ffafdb', 'flecks'),
    caps: { gel: true, gelOpacity: 0.86, gelShaderAlpha: 0.77, gelTint: 'jelly', hairless: true, defaultBiologyPreset: 'slime-gelatinous' },
  }),
  makeEntry({
    id: 'mushroom',
    label: 'Mushroom Folk',
    strength: 0.75,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'fungus', blend: 'kemonomimi', origin: 'magical' },
    legs: 'biped',
    tail: 'none',
    surface: 'skin',
    head: 'mushroom',
    pigment: pigment('#eab791', '#a32e3f', 'flecks'),
    caps: { plantTissue: true, keepsSkinByDefault: true, heritageSignature: [3, 1] },
  }),
  makeEntry({
    id: 'plantfolk',
    label: 'Plantfolk',
    strength: 0.95,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'plant', blend: 'kemonomimi', origin: 'magical' },
    legs: 'biped',
    tail: 'none',
    surface: 'skin',
    head: 'plantfolk',
    pigment: pigment('#70a572', '#204f42', 'leaf'),
    caps: { plantTissue: true, heritageSignature: [2, 0.8] },
  }),
  makeEntry({
    id: 'dryad',
    label: 'Dryad',
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'plant', blend: 'kemonomimi', origin: 'magical' },
    legs: 'biped',
    tail: 'none',
    surface: 'skin',
    head: 'dryad',
    pigment: pigment('#ab7850', '#583b2c', 'leaf'),
    caps: { plantTissue: true, keepsSkinByDefault: true, heritageSignature: [2, 1] },
  }),
  makeEntry({
    id: 'moth-fae',
    label: 'Moth Fae',
    strength: 0.5,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'insect', blend: 'kemonomimi', origin: 'fae' },
    legs: 'biped',
    wings: 2,
    wingMount: 'dorsal-wing',
    tail: 'none',
    surface: 'skin',
    head: 'moth-fae',
    pigment: pigment('#b490a9', '#fff4c3', 'plume'),
    caps: { wingStyle: 'moth' },
  }),
  makeEntry({
    id: 'sylph',
    label: 'Sylph',
    strength: 0.45,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'elemental-air', blend: 'kemonomimi', origin: 'magical' },
    legs: 'biped',
    wings: 1,
    wingMount: 'dorsal-wing',
    tail: 'none',
    surface: 'skin',
    head: 'sylph',
    pigment: pigment('#99cdd0', '#f3fbff', 'marble'),
    caps: { wingStyle: 'sylph' },
  }),
  makeEntry({
    id: 'satyr',
    label: 'Satyr',
    strength: 1.2,
    isFantasy: true,
    recipe: { bodyPlan: 'digitigrade', lineage: 'caprine', blend: 'hybrid', origin: 'magical' },
    legs: 'digitigrade',
    tail: 'deer-flag',
    surface: 'fur',
    head: 'satyr',
    pigment: pigment('#ba7955', '#5e3a32', 'countershade'),
    caps: { footKind: 'hoof', keepsSkinByDefault: true },
  }),
  makeEntry({
    id: 'deer',
    label: 'Deerkin',
    strength: 0.95,
    isFantasy: true,
    recipe: { bodyPlan: 'digitigrade', lineage: 'cervine', blend: 'kemonomimi', origin: 'natural' },
    legs: 'digitigrade',
    tail: 'deer-flag',
    surface: 'fur',
    head: 'deer',
    pigment: pigment('#b7734b', '#ffebc3', 'flecks'),
    caps: { footKind: 'hoof' },
  }),
  makeEntry({
    id: 'fox',
    label: 'Foxkin',
    strength: 0.9,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'canine', blend: 'kemonomimi', origin: 'natural' },
    legs: 'biped',
    tail: 'fox-brush',
    surface: 'fur',
    head: 'fox',
    pigment: pigment('#c76634', '#ffe2ba', 'countershade'),
  }),
  makeEntry({
    id: 'wolf',
    label: 'Wolfkin',
    strength: 1.25,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'canine', blend: 'kemonomimi', origin: 'natural' },
    legs: 'biped',
    tail: 'wolf-plume',
    surface: 'fur',
    head: 'wolf',
    pigment: pigment('#6d7987', '#ebe3cf', 'countershade'),
  }),
  makeEntry({
    id: 'cat',
    label: 'Catkin',
    strength: 0.95,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'feline', blend: 'kemonomimi', origin: 'natural' },
    legs: 'biped',
    tail: 'cat-tabby',
    surface: 'fur',
    head: 'cat',
    pigment: pigment('#c08047', '#352137', 'stripe'),
  }),
  makeEntry({
    id: 'dog',
    label: 'Dogkin',
    strength: 1.05,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'canine', blend: 'kemonomimi', origin: 'natural' },
    legs: 'biped',
    tail: 'dog-feather',
    surface: 'fur',
    head: 'dog',
    pigment: pigment('#ce9866', '#553b35', 'patch'),
  }),
  makeEntry({
    id: 'kraken',
    label: 'Kraken (Tentacle Monster)',
    strength: 2.6,
    isFantasy: true,
    recipe: { bodyPlan: 'cecaelia-tentacles', lineage: 'cephalopod', blend: 'hybrid', origin: 'eldritch' },
    legs: 'cecaelia-tentacles',
    tail: 'none',
    surface: 'skin',
    head: 'kraken',
    pigment: pigment('#417585', '#c9d875', 'flecks'),
    caps: { hairless: true, aquaticRespiration: true, tentacleStyle: 'kraken' },
  }),
  makeEntry({
    id: 'abyssal',
    label: 'Abyssal (Tentacle Monster)',
    strength: 2.2,
    isFantasy: true,
    recipe: { bodyPlan: 'cecaelia-tentacles', lineage: 'cephalopod', blend: 'hybrid', origin: 'eldritch' },
    legs: 'cecaelia-tentacles',
    tail: 'none',
    surface: 'skin',
    head: 'abyssal',
    pigment: pigment('#414c77', '#55ece0', 'marble'),
    caps: { hairless: true, aquaticRespiration: true, tentacleStyle: 'abyssal' },
  }),
  makeEntry({
    id: 'demon',
    label: 'Demon',
    strength: 3,
    isFantasy: true,
    recipe: { bodyPlan: 'digitigrade', lineage: 'human', blend: 'hybrid', origin: 'infernal' },
    legs: 'digitigrade',
    wings: 1,
    wingMount: 'dorsal-wing',
    tail: 'barbed',
    surface: 'skin',
    head: 'demon',
    pigment: pigment('#af3d48', '#491e32', 'marble'),
    coatTypes: [
      coat('red', 'Red', '#af3d48', '#491e32', 'marble'),
      coat('violet', 'Violet', '#7a4a9a', '#2e1a3e', 'marble'),
      coat('ash', 'Ash', '#6f6a72', '#2a262e', 'marble'),
      coat('blue', 'Blue', '#3f5f9a', '#1c2440', 'marble'),
    ],
    caps: { wingStyle: 'membrane' },
  }),
  makeEntry({
    id: 'succubus',
    label: 'Succubus',
    strength: 1.4,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'human', blend: 'hybrid', origin: 'infernal' },
    legs: 'biped',
    wings: 1,
    wingMount: 'dorsal-wing',
    tail: 'spade',
    surface: 'skin',
    head: 'succubus',
    pigment: pigment('#af5b86', '#591e50', 'plume'),
    coatTypes: [
      coat('rose', 'Rose', '#af5b86', '#591e50', 'plume'),
      coat('crimson', 'Crimson', '#a63a4a', '#4a1a2a', 'plume'),
      coat('lilac', 'Lilac', '#9a7ab8', '#3e2a52', 'plume'),
    ],
    caps: { wingStyle: 'membrane' },
  }),
  makeEntry({
    id: 'incubus',
    label: 'Incubus',
    strength: 1.5,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'human', blend: 'hybrid', origin: 'infernal' },
    legs: 'biped',
    wings: 1,
    wingMount: 'dorsal-wing',
    tail: 'spade',
    surface: 'skin',
    head: 'incubus',
    pigment: pigment('#8a567f', '#e78480', 'marble'),
    coatTypes: [
      coat('plum', 'Plum', '#8a567f', '#e78480', 'marble'),
      coat('crimson', 'Crimson', '#a63a4a', '#4a1a2a', 'marble'),
      coat('ash', 'Ash', '#6f6a72', '#2a262e', 'marble'),
    ],
    caps: { wingStyle: 'membrane' },
  }),
  makeEntry({
    id: 'kobold',
    label: 'Kobold',
    strength: 0.6,
    isFantasy: true,
    recipe: { bodyPlan: 'digitigrade', lineage: 'reptile', blend: 'anthro', origin: 'natural' },
    legs: 'digitigrade',
    tail: 'reptilian-thick',
    surface: 'scales',
    head: 'kobold',
    pigment: pigment('#b45641', '#f7b970', 'scale'),
    stature: S({ height: 0.84, build: 0.94, leg: 0.88, head: 1.05, reach: 0.92, neckLen: 0.94, hand: 0.96 }),
    coatTypes: [
      coat('red', 'Red', '#b45641', '#f7b970', 'scale'),
      coat('blue', 'Blue', '#4f6fa8', '#cfe1f7', 'scale'),
      coat('green', 'Green', '#5f8a4c', '#e6d78a', 'scale'),
      coat('copper', 'Copper', '#b0703c', '#f3d6a0', 'scale'),
    ],
    caps: { footKind: 'talon', clawSharpness: 0.7 },
  }),
  makeEntry({
    id: 'anthro-bovine',
    label: 'Cowkin (Cow / Bull)',
    strength: 1.9,
    isFantasy: true,
    recipe: { bodyPlan: 'digitigrade', lineage: 'bovine', blend: 'kemonomimi', origin: 'natural' },
    legs: 'digitigrade',
    tail: 'bovine-tuft',
    surface: 'fur',
    head: 'bovine',
    pigment: pigment('#f0dfcc', '#3b2b36', 'patch'),
    stature: S({ height: 1.04, build: 1.14, shoulder: 1.1, torso: 1.04, neckLen: 0.9, neckGirth: 1.18, hand: 1.06, waist: 1.08, animal: true }),
    coatTypes: [
      coat('holstein', 'Holstein piebald', '#f0dfcc', '#3b2b36', 'patch'),
      coat('belted', 'Belted tuxedo', '#2c2830', '#f1ece4', 'patch'),
      coat('roan', 'Strawberry roan', '#b8897e', '#623b36', 'flecks'),
      coat('highland', 'Highland', '#b36d3a', '#f0d8b8', 'countershade'),
    ],
    caps: { footKind: 'hoof' },
  }),
  makeEntry({
    id: 'anthro-shark',
    label: 'Sharkkin',
    strength: 1.6,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'aquatic', blend: 'hybrid', origin: 'natural' },
    legs: 'biped',
    tail: 'shark-fin',
    tailChain: 'aquatic-shark',
    surface: 'scales',
    head: 'shark',
    pigment: pigment('#5c8299', '#e2efe9', 'countershade'),
    stature: S({ height: 1.05, build: 1.08, shoulder: 1.1, torso: 1.06, neckLen: 0.86, neckGirth: 1.18, waist: 1.02, animal: true }),
    coatTypes: [
      coat('blue', 'Blue shark', '#5c8299', '#e2efe9', 'countershade'),
      coat('tiger', 'Tiger shark', '#7a7f78', '#3f443e', 'stripe'),
      coat('great-white', 'Great white', '#8b939b', '#f2f1ec', 'countershade'),
    ],
    caps: { aquaticRespiration: true, dorsalFin: true, hasFinsSearchTag: true },
  }),
  makeEntry({
    id: 'anthro-frog',
    label: 'Frogkin',
    strength: 0.95,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'amphibian', blend: 'hybrid', origin: 'natural' },
    legs: 'biped',
    tail: 'none',
    surface: 'skin',
    head: 'frog',
    pigment: pigment('#82ad56', '#375638', 'flecks'),
    stature: S({ height: 0.92, shoulder: 0.94, torso: 0.94, leg: 1.06, neckLen: 0.82, neckGirth: 1.12, hand: 1.08, foot: 1.12, animal: true }),
    coatTypes: [
      coat('tree', 'Tree frog', '#82ad56', '#375638', 'flecks'),
      coat('poison-blue', 'Blue poison dart', '#3a64b8', '#1a1a24', 'flecks'),
      coat('poison-gold', 'Golden poison dart', '#e2b93a', '#2a2420', 'flecks'),
    ],
  }),
  makeEntry({
    id: 'anthro-mouse',
    label: 'Mousekin',
    strength: 0.6,
    isFantasy: true,
    recipe: { bodyPlan: 'digitigrade', lineage: 'rodent', blend: 'kemonomimi', origin: 'natural' },
    legs: 'digitigrade',
    tail: 'mouse-thin',
    surface: 'fur',
    head: 'mouse',
    pigment: pigment('#a59994', '#f8d0af', 'countershade'),
    stature: S({ height: 0.88, build: 0.92, shoulder: 0.92, head: 1.04, reach: 0.94, neckLen: 0.9, hand: 0.92, animal: true }),
    coatTypes: [
      coat('field', 'Field mouse', '#a59994', '#f8d0af', 'countershade'),
      coat('white', 'White', '#ece7e2', '#f2c6c6', 'none'),
      coat('brown', 'Brown', '#7a5a44', '#e8cfb0', 'countershade'),
    ],
    caps: { clawSharpness: 0.3 },
  }),
  makeEntry({
    id: 'anthro-rat',
    label: 'Ratkin',
    strength: 0.75,
    isFantasy: true,
    recipe: { bodyPlan: 'digitigrade', lineage: 'rodent', blend: 'kemonomimi', origin: 'natural' },
    legs: 'digitigrade',
    tail: 'rat-taper',
    surface: 'fur',
    head: 'rat',
    pigment: pigment('#766865', '#d4ab8e', 'countershade'),
    stature: S({ height: 0.94, build: 0.94, shoulder: 0.94, head: 1.02, neckLen: 0.94, animal: true }),
    coatTypes: [
      coat('brown', 'Brown', '#766865', '#d4ab8e', 'countershade'),
      coat('hooded', 'Hooded', '#efe9e2', '#4a4248', 'patch'),
      coat('black', 'Black', '#2e2b30', '#57525a', 'none'),
    ],
    caps: { clawSharpness: 0.4 },
  }),
  makeEntry({
    id: 'anthro-raccoon',
    label: 'Raccoonkin',
    strength: 0.8,
    isFantasy: true,
    recipe: { bodyPlan: 'digitigrade', lineage: 'procyonid', blend: 'kemonomimi', origin: 'natural' },
    legs: 'digitigrade',
    tail: 'raccoon-ringed',
    surface: 'fur',
    head: 'raccoon',
    pigment: pigment('#908d89', '#373440', 'stripe'),
    // Compact through the legs; the jaw fits the smallest face only down to 0.96 overall.
    stature: S({ height: 0.96, build: 1.04, shoulder: 0.98, leg: 0.94, hand: 1.06, waist: 1.04, animal: true }),
    caps: { clawSharpness: 0.5 },
  }),
  makeEntry({
    id: 'anthro-bat',
    label: 'Batkin',
    strength: 0.6,
    isFantasy: true,
    recipe: { bodyPlan: 'digitigrade', lineage: 'chiropteran', blend: 'kemonomimi', origin: 'natural' },
    legs: 'digitigrade',
    wings: 1,
    wingMount: 'dorsal-wing',
    tail: 'none',
    surface: 'fur',
    head: 'bat',
    pigment: pigment('#775c79', '#3f3250', 'countershade'),
    stature: S({ build: 0.92, leg: 0.96, reach: 1.08, hand: 1.06, animal: true }),
    coatTypes: [
      coat('dusk', 'Dusk', '#775c79', '#3f3250', 'countershade'),
      coat('fruit', 'Fruit bat', '#8a5a3a', '#d9a066', 'countershade'),
      coat('black', 'Black', '#2a2830', '#4a4652', 'none'),
    ],
    caps: { clawSharpness: 0.7, wingStyle: 'bat' },
  }),
  makeEntry({
    id: 'zombie',
    label: 'Zombie',
    strength: 1.15,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'human', blend: 'human', origin: 'undead' },
    legs: 'biped',
    tail: 'none',
    surface: 'skin',
    head: 'zombie',
    pigment: pigment('#91a785', '#61445d', 'marble'),
    caps: { keepsSkinByDefault: true, repairRateDefault: 0.35, heritageSignature: [1, 1] },
  }),
  makeEntry({
    id: 'ghoul',
    label: 'Ghoul',
    strength: 1.4,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'human', blend: 'human', origin: 'undead' },
    legs: 'biped',
    tail: 'none',
    surface: 'skin',
    head: 'ghoul',
    pigment: pigment('#726c97', '#372743', 'stripe'),
    caps: { keepsSkinByDefault: true, heritageSignature: [1, 0.65] },
  }),
  makeEntry({
    id: 'skeleton',
    label: 'Skeleton',
    strength: 0.65,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'human', blend: 'human', origin: 'undead' },
    legs: 'biped',
    tail: 'none',
    surface: 'bone',
    head: 'skeleton',
    pigment: pigment('#ead6b4', '#613d2e', 'marble'),
    caps: { skeletal: true, noOrgans: true, keepsSkinByDefault: true },
  }),
  makeEntry({
    id: 'vampire',
    label: 'Vampire',
    strength: 3,
    isFantasy: true,
    recipe: { bodyPlan: 'biped', lineage: 'human', blend: 'human', origin: 'undead' },
    legs: 'biped',
    tail: 'none',
    surface: 'skin',
    head: 'vampire',
    pigment: pigment('#d5c4cc', '#702b4b', 'marble'),
    caps: { keepsSkinByDefault: true, repairRateDefault: 2, heritageSignature: [4, 1] },
  }),
  makeEntry({
    id: 'werewolf',
    label: 'Werewolf',
    strength: 4,
    isFantasy: true,
    recipe: { bodyPlan: 'digitigrade', lineage: 'canine', blend: 'anthro', origin: 'cursed' },
    legs: 'digitigrade',
    tail: 'canine-bushy',
    surface: 'fur',
    head: 'werewolf',
    pigment: pigment('#615660', '#332635', 'stripe'),
    stature: S({ height: 1.08, build: 1.14, shoulder: 1.14, torso: 1.04, reach: 1.06, neckGirth: 1.15, hand: 1.12, animal: true }),
    coatTypes: [
      coat('grey', 'Grey', '#615660', '#332635', 'stripe'),
      coat('brown', 'Brown', '#6e5040', '#2e2220', 'stripe'),
      coat('black', 'Black', '#26232a', '#3d3842', 'none'),
    ],
    caps: { clawSharpness: 1, repairRateDefault: 2 },
  }),
];

const BUILTIN_SPECIES_MAP = new Map<string, SpeciesRegistryEntry>(BUILTIN_SPECIES_LIST.map((e) => [e.id, e]));
const customSpecies = new Map<string, SpeciesRegistryEntry>();

const BUILTIN_PLANS: readonly SpeciesPlanDef[] = [
  { id: 'biped', label: 'Biped', lowerBody: 'biped', defaultArmPairs: 1, defaultWingPairs: 0, defaultWingMount: 'none' },
  { id: 'digitigrade', label: 'Digitigrade', lowerBody: 'digitigrade', defaultArmPairs: 1, defaultWingPairs: 0, defaultWingMount: 'none' },
  { id: 'quadruped', label: 'Quadruped (Taur)', lowerBody: 'quadruped', defaultArmPairs: 1, defaultWingPairs: 0, defaultWingMount: 'none' },
  { id: 'serpentine', label: 'Serpentine', lowerBody: 'serpentine', defaultArmPairs: 1, defaultWingPairs: 0, defaultWingMount: 'none' },
  { id: 'arachnid', label: 'Multi-Limb (Arachnid)', lowerBody: 'arachnid', defaultArmPairs: 2, defaultWingPairs: 0, defaultWingMount: 'none' },
  { id: 'aquatic-fin', label: 'Aquatic Fin', lowerBody: 'aquatic-fin', defaultArmPairs: 1, defaultWingPairs: 0, defaultWingMount: 'none' },
  { id: 'cecaelia-tentacles', label: 'Tentacle', lowerBody: 'cecaelia-tentacles', defaultArmPairs: 1, defaultWingPairs: 0, defaultWingMount: 'none' },
  { id: 'gelatinous', label: 'Gelatinous', lowerBody: 'gelatinous', defaultArmPairs: 1, defaultWingPairs: 0, defaultWingMount: 'none' },
];
const BUILTIN_PLAN_IDS = new Set(BUILTIN_PLANS.map((p) => p.id));
const customPlans = new Map<string, SpeciesPlanDef>();

const BUILTIN_LINEAGES: readonly SpeciesLineageDef[] = [
  { id: 'human', label: 'Human', defaultSurface: 'skin', defaultTailStyle: 'none' },
  { id: 'canine', label: 'Canine', defaultSurface: 'fur', defaultTailStyle: 'canine-bushy', hidesHumanEars: true },
  { id: 'feline', label: 'Feline', defaultSurface: 'fur', defaultTailStyle: 'feline-slender', hidesHumanEars: true },
  { id: 'equine', label: 'Equine', defaultSurface: 'fur', defaultTailStyle: 'equine-flowing', defaultFootKind: 'hoof', hidesHumanEars: true },
  { id: 'lagomorph', label: 'Lagomorph', defaultSurface: 'fur', defaultTailStyle: 'lagomorph-fluffy', hidesHumanEars: true },
  {
    id: 'avian',
    label: 'Avian',
    defaultSurface: 'feathers',
    defaultTailStyle: 'avian-fan',
    defaultFootKind: 'talon',
    defaultPelvicOutlet: 'cloaca',
    cloacaKind: 'avian',
  },
  {
    id: 'reptile',
    label: 'Reptile',
    defaultSurface: 'scales',
    defaultTailStyle: 'reptilian-thick',
    defaultFootKind: 'talon',
    defaultPelvicOutlet: 'cloaca',
    cloacaKind: 'reptilian',
  },
  { id: 'draconic', label: 'Draconic', defaultSurface: 'scales', defaultTailStyle: 'draconic-ridged', defaultFootKind: 'talon' },
  { id: 'bovine', label: 'Bovine', defaultSurface: 'fur', defaultTailStyle: 'bovine-tuft', defaultFootKind: 'hoof' },
  { id: 'caprine', label: 'Caprine', defaultSurface: 'fur', defaultTailStyle: 'deer-flag', defaultFootKind: 'hoof' },
  { id: 'cervine', label: 'Cervine', defaultSurface: 'fur', defaultTailStyle: 'deer-flag', defaultFootKind: 'hoof' },
  { id: 'rodent', label: 'Rodent', defaultSurface: 'fur', defaultTailStyle: 'mouse-thin', hidesHumanEars: true },
  { id: 'procyonid', label: 'Procyonid', defaultSurface: 'fur', defaultTailStyle: 'raccoon-ringed', hidesHumanEars: true },
  { id: 'chiropteran', label: 'Chiropteran', defaultSurface: 'fur', defaultTailStyle: 'none', hidesHumanEars: true },
  { id: 'aquatic', label: 'Aquatic', defaultSurface: 'scales', defaultTailStyle: 'shark-fin' },
  { id: 'cephalopod', label: 'Cephalopod', defaultSurface: 'skin', defaultTailStyle: 'none' },
  { id: 'amphibian', label: 'Amphibian', defaultSurface: 'skin', defaultTailStyle: 'none' },
  { id: 'arachnid', label: 'Arachnid', defaultSurface: 'chitin', defaultTailStyle: 'none' },
  { id: 'insect', label: 'Insect', defaultSurface: 'skin', defaultTailStyle: 'none' },
  { id: 'plant', label: 'Plant', defaultSurface: 'skin', defaultTailStyle: 'none' },
  { id: 'fungus', label: 'Fungus', defaultSurface: 'skin', defaultTailStyle: 'none' },
  { id: 'slime', label: 'Slime', defaultSurface: 'translucent-gel', defaultTailStyle: 'none' },
  { id: 'elemental-air', label: 'Air Elemental', defaultSurface: 'skin', defaultTailStyle: 'none' },
];
const BUILTIN_LINEAGE_IDS = new Set(BUILTIN_LINEAGES.map((l) => l.id));
const customLineages = new Map<string, SpeciesLineageDef>();

const BUILTIN_ORIGINS: readonly SpeciesOriginDef[] = [
  { id: 'natural', label: 'Natural' },
  { id: 'heritage', label: 'Heritage' },
  { id: 'magical', label: 'Magical' },
  { id: 'fae', label: 'Fae' },
  { id: 'celestial', label: 'Celestial' },
  { id: 'infernal', label: 'Infernal' },
  { id: 'undead', label: 'Undead' },
  { id: 'cursed', label: 'Cursed' },
  { id: 'eldritch', label: 'Eldritch' },
  { id: 'synthetic', label: 'Synthetic', defaultBiologyPreset: 'synthetic-android', synthetic: true },
];
const BUILTIN_ORIGIN_IDS = new Set(BUILTIN_ORIGINS.map((o) => o.id));
const customOrigins = new Map<string, SpeciesOriginDef>();

// ── Registration hooks for mods (built-ins cannot be replaced) ──

export function registerSpecies(entry: SpeciesRegistryEntry): () => void {
  if (!entry?.id || typeof entry.id !== 'string') throw new Error('Species entry requires a non-empty string id.');
  if (BUILTIN_SPECIES_MAP.has(entry.id)) throw new Error(`Cannot overwrite built-in species "${entry.id}".`);
  const normalized: SpeciesRegistryEntry = {
    ...entry,
    capabilities: { ...DEFAULT_CAPABILITIES, ...entry.capabilities },
  };
  customSpecies.set(entry.id, normalized);
  return () => unregisterSpecies(entry.id);
}

export function unregisterSpecies(id: string): boolean {
  return customSpecies.delete(id);
}

export function registerSpeciesPlan(plan: SpeciesPlanDef): () => void {
  if (!plan?.id || BUILTIN_PLAN_IDS.has(plan.id)) throw new Error(`Cannot register built-in or empty species plan "${plan?.id}".`);
  customPlans.set(plan.id, plan);
  return () => unregisterSpeciesPlan(plan.id);
}

export function unregisterSpeciesPlan(id: string): boolean {
  return customPlans.delete(id);
}

export function listSpeciesPlans(): readonly SpeciesPlanDef[] {
  return [...BUILTIN_PLANS, ...customPlans.values()];
}

export function registerSpeciesLineage(lineage: SpeciesLineageDef): () => void {
  if (!lineage?.id || BUILTIN_LINEAGE_IDS.has(lineage.id)) {
    throw new Error(`Cannot register built-in or empty species lineage "${lineage?.id}".`);
  }
  customLineages.set(lineage.id, lineage);
  return () => unregisterSpeciesLineage(lineage.id);
}

export function unregisterSpeciesLineage(id: string): boolean {
  return customLineages.delete(id);
}

export function listSpeciesLineages(): readonly SpeciesLineageDef[] {
  return [...BUILTIN_LINEAGES, ...customLineages.values()];
}

export function registerSpeciesOrigin(origin: SpeciesOriginDef): () => void {
  if (!origin?.id || BUILTIN_ORIGIN_IDS.has(origin.id)) {
    throw new Error(`Cannot register built-in or empty species origin "${origin?.id}".`);
  }
  customOrigins.set(origin.id, origin);
  return () => unregisterSpeciesOrigin(origin.id);
}

export function unregisterSpeciesOrigin(id: string): boolean {
  return customOrigins.delete(id);
}

export function listSpeciesOrigins(): readonly SpeciesOriginDef[] {
  return [...BUILTIN_ORIGINS, ...customOrigins.values()];
}

// ── Query helpers (resolve merged IDs automatically via currentSpeciesId) ──

export function getSpeciesEntry(id: string | undefined | null): SpeciesRegistryEntry | undefined {
  const key = typeof id === 'string' && id.trim() ? currentSpeciesId(id.trim()) : 'human';
  return BUILTIN_SPECIES_MAP.get(key) ?? customSpecies.get(key);
}

export function listSpeciesEntries(): readonly SpeciesRegistryEntry[] {
  return [...BUILTIN_SPECIES_LIST, ...customSpecies.values()];
}

export function isBuiltinSpeciesId(id: string | undefined | null): boolean {
  return typeof id === 'string' && BUILTIN_SPECIES_MAP.has(currentSpeciesId(id));
}

export function speciesCapabilitiesFor(
  idOrSpec:
    string | { speciesModel?: string; surfaceMedium?: string; lowerBody?: string; speciesCapabilities?: SpeciesCapabilities } | undefined | null,
): SpeciesCapabilities {
  if (typeof idOrSpec === 'object' && idOrSpec !== null) {
    const explicitId = typeof idOrSpec.speciesModel === 'string' ? idOrSpec.speciesModel.trim() : '';
    const entry = explicitId ? getSpeciesEntry(explicitId) : undefined;
    const base =
      entry?.capabilities ??
      idOrSpec.speciesCapabilities ??
      (explicitId ? DEFAULT_CAPABILITIES : (getSpeciesEntry('human')?.capabilities ?? DEFAULT_CAPABILITIES));
    const synthOverride = idOrSpec.surfaceMedium === 'synth-metal';
    const gelOverride = idOrSpec.surfaceMedium === 'translucent-gel' || idOrSpec.lowerBody === 'gelatinous';
    if (!synthOverride && !gelOverride) return base;
    return {
      ...base,
      ...(synthOverride ? { synthetic: true, hairless: true } : {}),
      ...(gelOverride
        ? {
            gel: true,
            gelOpacity: base.gel ? base.gelOpacity : 0.72,
            gelShaderAlpha: base.gel ? base.gelShaderAlpha : 0.52,
            gelTint: base.gelTint === 'none' ? 'slime' : base.gelTint,
          }
        : {}),
    };
  }
  return getSpeciesEntry(idOrSpec)?.capabilities ?? DEFAULT_CAPABILITIES;
}

export function resolveSpeciesRecipe(idOrSpec: string | { speciesModel?: string } | undefined | null): SpeciesRecipe {
  const id = typeof idOrSpec === 'string' ? idOrSpec : idOrSpec?.speciesModel;
  return getSpeciesEntry(id)?.recipe ?? BUILTIN_SPECIES_MAP.get('human')!.recipe;
}

export function statureProfileFor(spec: { speciesModel?: string; headMorph?: string }): Readonly<SpeciesStatureProfile> | undefined {
  const profile = getSpeciesEntry(spec.speciesModel)?.stature;
  return profile?.animal && spec.headMorph === 'human' ? undefined : profile;
}

/** Legacy convenience getter for species defaults. */
export function hasSpeciesEntry(id: string | undefined | null): boolean {
  if (typeof id !== 'string' || !id.trim()) return false;
  const key = currentSpeciesId(id.trim());
  return BUILTIN_SPECIES_MAP.has(key) || customSpecies.has(key);
}
