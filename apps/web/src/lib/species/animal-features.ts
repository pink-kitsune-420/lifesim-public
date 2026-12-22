// How animal a character looks (Phase S): human, human with animal features (ears, tail), or anthro. A lineage is
// the animal; the level is how much of it shows. The level writes the existing look fields (head, tail, leg stance,
// surface), so it needs no saved data of its own and every change goes through the Studio's normal edit history.
import type { CharacterVisualSpec } from '@lifesim/bundled';
import { resolveBodyPlanDescriptor } from '../rig3d/body-plan';

export type AnimalFeatureLevel = 'human' | 'features' | 'anthro';
type Species = NonNullable<CharacterVisualSpec['speciesModel']>;
type Head = NonNullable<CharacterVisualSpec['headMorph']>;
type Tail = NonNullable<CharacterVisualSpec['tailStyle']>;
type Surface = NonNullable<CharacterVisualSpec['surfaceMedium']>;

/** One way an animal can show: a species and a head ('auto' = that species' own head). */
export interface AnimalLevelLook {
  species: Species;
  head: Head;
}

export interface AnimalLineage {
  id: string;
  label: string;
  /** Every species that belongs to this animal, so the control can find it from any of them. */
  members: readonly Species[];
  /** Ears and tail on a human face. Missing: not drawn yet. */
  features?: AnimalLevelLook;
  /** An animal head. Missing: not drawn yet. */
  anthro?: AnimalLevelLook;
  tail: Tail;
  anthroSurface: Surface;
}

const own = (species: Species): AnimalLevelLook => ({ species, head: 'auto' });

export const ANIMAL_LINEAGES: readonly AnimalLineage[] = [
  {
    id: 'fox',
    label: 'Fox',
    members: ['fox'],
    features: own('fox'),
    anthro: { species: 'fox', head: 'muzzle-canine' },
    tail: 'fox-brush',
    anthroSurface: 'fur',
  },
  {
    id: 'wolf',
    label: 'Wolf',
    members: ['wolf', 'anthro-canine', 'werewolf'],
    features: own('wolf'),
    anthro: own('anthro-canine'),
    tail: 'wolf-plume',
    anthroSurface: 'fur',
  },
  {
    id: 'dog',
    label: 'Dog',
    members: ['dog'],
    features: own('dog'),
    anthro: { species: 'dog', head: 'muzzle-canine' },
    tail: 'dog-feather',
    anthroSurface: 'fur',
  },
  {
    id: 'cat',
    label: 'Cat',
    members: ['cat', 'anthro-feline'],
    features: own('cat'),
    anthro: own('anthro-feline'),
    tail: 'cat-tabby',
    anthroSurface: 'fur',
  },
  { id: 'horse', label: 'Horse', members: ['anthro-equine'], anthro: own('anthro-equine'), tail: 'equine-flowing', anthroSurface: 'fur' },
  {
    id: 'rabbit',
    label: 'Rabbit',
    members: ['anthro-lagomorph'],
    features: { species: 'anthro-lagomorph', head: 'kemonomimi' },
    anthro: own('anthro-lagomorph'),
    tail: 'lagomorph-fluffy',
    anthroSurface: 'fur',
  },
  { id: 'deer', label: 'Deer', members: ['deer'], features: own('deer'), tail: 'deer-flag', anthroSurface: 'fur' },
  { id: 'cow', label: 'Cow', members: ['anthro-bovine'], features: own('anthro-bovine'), tail: 'bovine-tuft', anthroSurface: 'fur' },
  { id: 'mouse', label: 'Mouse', members: ['anthro-mouse'], features: own('anthro-mouse'), tail: 'mouse-thin', anthroSurface: 'fur' },
  { id: 'rat', label: 'Rat', members: ['anthro-rat'], features: own('anthro-rat'), tail: 'rat-taper', anthroSurface: 'fur' },
  { id: 'raccoon', label: 'Raccoon', members: ['anthro-raccoon'], features: own('anthro-raccoon'), tail: 'raccoon-ringed', anthroSurface: 'fur' },
  { id: 'bat', label: 'Bat', members: ['anthro-bat'], features: own('anthro-bat'), tail: 'none', anthroSurface: 'fur' },
  {
    id: 'dragon',
    label: 'Dragon',
    members: ['dragonkin'],
    anthro: own('dragonkin'),
    tail: 'draconic-ridged',
    anthroSurface: 'scales',
  },
  {
    id: 'lizard',
    label: 'Lizard',
    members: ['lizardfolk-reptilian', 'kobold'],
    features: own('kobold'),
    anthro: own('lizardfolk-reptilian'),
    tail: 'reptilian-thick',
    anthroSurface: 'scales',
  },
  { id: 'bird', label: 'Bird', members: ['anthro-avian'], anthro: own('anthro-avian'), tail: 'avian-fan', anthroSurface: 'feathers' },
  { id: 'shark', label: 'Shark', members: ['anthro-shark'], features: own('anthro-shark'), tail: 'shark-fin', anthroSurface: 'scales' },
  { id: 'frog', label: 'Frog', members: ['anthro-frog'], features: own('anthro-frog'), tail: 'none', anthroSurface: 'skin' },
];

export const ANIMAL_LEVELS: readonly { id: AnimalFeatureLevel; label: string }[] = [
  { id: 'human', label: 'Human' },
  { id: 'features', label: 'Animal features' },
  { id: 'anthro', label: 'Anthro' },
];

export const lineageOfSpecies = (species: string | undefined): AnimalLineage | undefined =>
  ANIMAL_LINEAGES.find((l) => l.members.includes((species ?? 'human') as Species));

/** Why a level can't be chosen for this animal yet, or null when it can. */
export function levelUnavailable(lineage: AnimalLineage, level: AnimalFeatureLevel): string | null {
  if (level === 'features' && !lineage.features) return `${lineage.label} ears on a human face aren't drawn yet.`;
  if (level === 'anthro' && !lineage.anthro) return `A ${lineage.label.toLowerCase()} head isn't drawn yet.`;
  return null;
}

const headOf = (look: Partial<CharacterVisualSpec>) => resolveBodyPlanDescriptor(look as Parameters<typeof resolveBodyPlanDescriptor>[0]).headMorph;
const headOfLevel = (l: AnimalLevelLook) => headOf({ speciesModel: l.species, headMorph: l.head });

/** The level a look shows for its animal, read from the head it resolves to; null for a custom mix. */
export function animalLevelOf(look: Partial<CharacterVisualSpec>, lineage: AnimalLineage): AnimalFeatureLevel | null {
  const head = headOf(look);
  if (head === 'human') return 'human';
  if (lineage.anthro && head === headOfLevel(lineage.anthro)) return 'anthro';
  if (lineage.features && head === headOfLevel(lineage.features)) return 'features';
  return null;
}

/** The look fields for an animal at a level. Throws for a level that isn't drawn yet. */
// An anthro wears its species' coat; a human or animal-features look shows
// the character's own skin. Only a coat this control would have set changes:
// a chosen fur, scale or swatch colour always stays.
function coatFor(level: AnimalFeatureLevel, current?: Partial<CharacterVisualSpec>): Partial<CharacterVisualSpec> {
  const coat = current?.coatColor;
  if (level === 'anthro') return !coat || coat === 'match-skin' ? { coatColor: 'species-palette' } : {};
  return coat === 'species-palette' ? { coatColor: 'match-skin' } : {};
}

export function animalLevelPatch(
  lineage: AnimalLineage,
  level: AnimalFeatureLevel,
  current?: Partial<CharacterVisualSpec>,
): Partial<CharacterVisualSpec> {
  const reason = levelUnavailable(lineage, level);
  if (reason) throw new Error(reason);
  const coat = coatFor(level, current);
  if (level === 'human') {
    // Keeps the animal so the control can bring it back; only the human head, no tail and skin show.
    const species = (lineage.features ?? lineage.anthro)!.species;
    return { speciesModel: species, headMorph: 'human', tailStyle: 'none', legStance: 'plantigrade', surfaceMedium: 'skin', ...coat };
  }
  if (level === 'features') {
    const { species, head } = lineage.features!;
    return { speciesModel: species, headMorph: head, tailStyle: lineage.tail, legStance: 'plantigrade', surfaceMedium: 'skin', ...coat };
  }
  const { species, head } = lineage.anthro!;
  return { speciesModel: species, headMorph: head, tailStyle: lineage.tail, legStance: 'digitigrade', surfaceMedium: lineage.anthroSurface, ...coat };
}

/** Choosing an animal keeps the current level when it is drawn, otherwise the closest one that is. */
export function chooseAnimal(
  lineage: AnimalLineage,
  level: AnimalFeatureLevel = 'features',
  current?: Partial<CharacterVisualSpec>,
): Partial<CharacterVisualSpec> {
  const order: AnimalFeatureLevel[] =
    level === 'anthro' ? ['anthro', 'features', 'human'] : level === 'human' ? ['human'] : ['features', 'anthro', 'human'];
  return animalLevelPatch(
    lineage,
    order.find((l) => !levelUnavailable(lineage, l))!,
    current,
  );
}
