import { CHARACTER_ADAPTIVE_RIG_OPTIONS, CHARACTER_SPECIES_OPTIONS } from '@lifesim/bundled';
import { describe, expect, it } from 'vitest';
import { resolveBodyPlanDescriptor } from '../src/lib/rig3d/body-plan';
import { characterRegistry, project } from '../src/lib/studio/character';
import {
  ANIMAL_LEVELS,
  ANIMAL_LINEAGES,
  animalLevelOf,
  animalLevelPatch,
  chooseAnimal,
  levelUnavailable,
  lineageOfSpecies,
} from '../src/lib/species/animal-features';

const ids = (list: readonly { id: string }[]) => new Set(list.map((o) => o.id));

describe('human / animal features / anthro', () => {
  it('only names species, heads, tails and surfaces that exist, and each species belongs to one animal', () => {
    const species = ids(CHARACTER_SPECIES_OPTIONS.speciesModel),
      heads = ids(CHARACTER_ADAPTIVE_RIG_OPTIONS.headMorph),
      tails = ids(CHARACTER_SPECIES_OPTIONS.tailStyle),
      surfaces = ids(CHARACTER_ADAPTIVE_RIG_OPTIONS.surfaceMedium);
    const seen = new Set<string>();
    for (const lineage of ANIMAL_LINEAGES) {
      expect(lineage.features ?? lineage.anthro, lineage.id).toBeTruthy();
      for (const m of lineage.members) {
        expect(species.has(m), m).toBe(true);
        expect(seen.has(m), m).toBe(false);
        seen.add(m);
      }
      for (const level of [lineage.features, lineage.anthro]) {
        if (!level) continue;
        expect(lineage.members).toContain(level.species);
        expect(heads.has(level.head), level.head).toBe(true);
      }
      expect(tails.has(lineage.tail), lineage.tail).toBe(true);
      expect(surfaces.has(lineage.anthroSurface), lineage.anthroSurface).toBe(true);
    }
  });

  it('every drawn level round-trips: the patch reads back as the same level, with a distinct head', () => {
    for (const lineage of ANIMAL_LINEAGES) {
      const heads = new Set<string>();
      for (const { id } of ANIMAL_LEVELS) {
        if (levelUnavailable(lineage, id)) {
          expect(() => animalLevelPatch(lineage, id)).toThrow();
          continue;
        }
        const look = animalLevelPatch(lineage, id);
        expect(lineageOfSpecies(look.speciesModel)?.id, `${lineage.id} ${id}`).toBe(lineage.id);
        expect(animalLevelOf(look, lineage), `${lineage.id} ${id}`).toBe(id);
        heads.add(resolveBodyPlanDescriptor(look as never).headMorph);
      }
      expect(heads.size, lineage.id).toBe(ANIMAL_LEVELS.filter((l) => !levelUnavailable(lineage, l.id)).length);
    }
  });

  it('anthro stands digitigrade with a coat; features and human keep skin and a plantigrade stance', () => {
    const fox = ANIMAL_LINEAGES.find((l) => l.id === 'fox')!;
    expect(animalLevelPatch(fox, 'anthro')).toMatchObject({
      headMorph: 'muzzle-canine',
      legStance: 'digitigrade',
      surfaceMedium: 'fur',
      tailStyle: 'fox-brush',
    });
    expect(animalLevelPatch(fox, 'features')).toMatchObject({
      speciesModel: 'fox',
      legStance: 'plantigrade',
      surfaceMedium: 'skin',
      tailStyle: 'fox-brush',
    });
    expect(animalLevelPatch(fox, 'human')).toMatchObject({ speciesModel: 'fox', headMorph: 'human', tailStyle: 'none' });
  });

  it('an anthro wears its species coat; human and features show the skin; a chosen coat always stays', () => {
    const fox = ANIMAL_LINEAGES.find((l) => l.id === 'fox')!;
    expect(animalLevelPatch(fox, 'anthro', {}).coatColor).toBe('species-palette');
    expect(animalLevelPatch(fox, 'anthro', { coatColor: 'match-skin' }).coatColor).toBe('species-palette');
    expect(animalLevelPatch(fox, 'anthro', { coatColor: 'russet-fox' })).not.toHaveProperty('coatColor');
    expect(animalLevelPatch(fox, 'anthro', { coatColor: 'species-markings' })).not.toHaveProperty('coatColor');
    for (const level of ['features', 'human'] as const) {
      expect(animalLevelPatch(fox, level, { coatColor: 'species-palette' }).coatColor).toBe('match-skin');
      expect(animalLevelPatch(fox, level, { coatColor: 'russet-fox' })).not.toHaveProperty('coatColor');
      expect(animalLevelPatch(fox, level, {})).not.toHaveProperty('coatColor');
    }
    expect(chooseAnimal(fox, 'anthro', { coatColor: 'match-skin' }).coatColor).toBe('species-palette');
  });

  it('a level that is not drawn yet gives a reason, and choosing that animal falls back to one that is', () => {
    const horse = ANIMAL_LINEAGES.find((l) => l.id === 'horse')!;
    expect(levelUnavailable(horse, 'features')).toMatch(/aren't drawn yet/);
    expect(animalLevelOf(chooseAnimal(horse, 'features'), horse)).toBe('anthro');
    const deer = ANIMAL_LINEAGES.find((l) => l.id === 'deer')!;
    expect(animalLevelOf(chooseAnimal(deer, 'anthro'), deer)).toBe('features');
    expect(animalLevelOf(chooseAnimal(deer, 'human'), deer)).toBe('human');
  });

  it('finds the animal of a species from any member and none for non-animal species', () => {
    expect(lineageOfSpecies('werewolf')?.id).toBe('wolf');
    expect(lineageOfSpecies('kobold')?.id).toBe('lizard');
    expect(lineageOfSpecies('human')).toBeUndefined();
    expect(lineageOfSpecies('elf')).toBeUndefined();
  });

  it('the Studio keeps a chosen snout, and only offers one on heads that have it', () => {
    const r = characterRegistry([]);
    const kept = (look: Record<string, unknown>) => project(r, { look, traits: {}, fields: {} } as never);
    expect(kept({ speciesModel: 'anthro-canine', snoutPct: '40' })['lifesim.look.snoutPct']).toBe(40);
    const field = r.get('lifesim.look.snoutPct')!;
    const shown = (look: Record<string, string>) => field.visibleWhen!((id) => look[id.replace('lifesim.look.', '')] as never);
    expect(shown({ speciesModel: 'anthro-canine' })).toBe(true);
    expect(shown({ speciesModel: 'human' })).toBe(false);
  });
});
