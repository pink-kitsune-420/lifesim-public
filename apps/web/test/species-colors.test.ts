import { describe, expect, it } from 'vitest';
import {
  CHARACTER_SPECIES_OPTIONS,
  SPECIES_COAT_TYPES,
  SPECIES_PIGMENTS,
  rigPaletteFromVisualSpec,
  speciesColorsByDefault,
  speciesPigmentFor,
  type CharacterVisualSpec,
} from '@lifesim/bundled';

const HEX = /^#[0-9a-f]{6}$/;
const palette = (look: Partial<CharacterVisualSpec>) => rigPaletteFromVisualSpec(look, { actorId: 'fixture', age: 25 });

describe('species colours', () => {
  it('lets a character change the coat, marking colour and pattern over the species palette', () => {
    const custom = speciesPigmentFor({
      speciesModel: 'orc',
      coatColor: 'species-palette',
      coatHex: '#8a8c88',
      markingHex: '#4a4c4a',
      markingPattern: 'none',
    });
    expect(custom).toEqual({ base: '#8a8c88', accent: '#4a4c4a', motif: 'none' });
    // The base colour is the skin the 3D rig and the 2D drawing paint.
    expect(palette({ speciesModel: 'orc', coatColor: 'species-palette', coatHex: '#8a8c88' }).skin).toBe('#8a8c88');
  });

  it('keeps the species palette for missing, empty or malformed custom colours (old saves load unchanged)', () => {
    const orc = SPECIES_PIGMENTS.orc;
    expect(speciesPigmentFor({ speciesModel: 'orc', coatColor: 'species-palette' })).toEqual(orc);
    expect(speciesPigmentFor({ speciesModel: 'orc', coatColor: 'species-palette', coatHex: '', markingHex: '', markingPattern: 'auto' })).toEqual(
      orc,
    );
    expect(speciesPigmentFor({ speciesModel: 'orc', coatColor: 'species-palette', coatHex: 'green' })?.base).toBe(orc.base);
    // A look saved before these fields existed resolves exactly as it did.
    const before = palette({ speciesModel: 'anthro-canine', coatColor: 'species-palette' });
    expect(before.skin).toBe(SPECIES_PIGMENTS['anthro-canine'].base);
    expect(before.speciesPigment).toEqual(SPECIES_PIGMENTS['anthro-canine']);
  });

  it('uses the character skin with markings on it when asked, and no pigment for a plain skin match', () => {
    expect(speciesPigmentFor({ speciesModel: 'orc', coatColor: 'match-skin', coatHex: '#123456' })).toBeUndefined();
    const marked = palette({ speciesModel: 'orc', coatColor: 'species-markings', skin: 'warm', markingHex: '#112233' });
    expect(marked.speciesPigment?.accent).toBe('#112233');
    expect(marked.skin).not.toBe(SPECIES_PIGMENTS.orc.base);
  });

  it('shows their own colours for coloured species and keeps the skin tone for human-toned ones', () => {
    for (const id of ['orc', 'goblin', 'anthro-canine', 'dragonkin', 'slime-gelatinous', 'merfolk', 'demon', 'lizardfolk-reptilian'])
      expect(speciesColorsByDefault(id), id).toBe(true);
    for (const id of ['human', 'kemonomimi', 'elf', 'dwarf', 'centaur', 'zombie', 'vampire', 'skeleton', undefined])
      expect(speciesColorsByDefault(id), String(id)).toBe(false);
  });

  it('offers only valid coat types, each with a pattern the menu knows', () => {
    const patterns = new Set(CHARACTER_SPECIES_OPTIONS.markingPattern.map((o) => o.id));
    for (const [species, types] of Object.entries(SPECIES_COAT_TYPES)) {
      expect(Object.hasOwn(SPECIES_PIGMENTS, species), species).toBe(true);
      expect(new Set(types!.map((t) => t.id)).size, species).toBe(types!.length);
      for (const t of types!) {
        expect(t.base, `${species} ${t.id}`).toMatch(HEX);
        expect(t.accent, `${species} ${t.id}`).toMatch(HEX);
        if (t.pattern) expect(patterns.has(t.pattern), `${species} ${t.id}`).toBe(true);
      }
    }
  });
});
