import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  CHARACTER_SPECIES_OPTIONS,
  DEFAULT_MODS,
  SPECIES_PICKER_OPTIONS,
  SPECIES_VARIANTS,
  speciesPickerId,
  visualSpecFromCharacter,
} from '@lifesim/bundled';
import { describe, expect, it } from 'vitest';
import { initial, readProject } from '../src/lib/scene2d/project';

const { content } = loadMods(
  BUNDLED_MODS,
  DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
);
const create = () => Game.create(content, 'city.new-in-town', { seed: 4, player: { name: 'Sable', age: 31, pronouns: 'she' } });

describe('merged species', () => {
  it('a save from core-life 0.3.0 with an Anthro Draconic character loads as Dragonkin with green scales', () => {
    const g = create(),
      who = g.player.id;
    g.setFlag(who, 'visualLook', { speciesModel: 'human', hairStyle: 'bob' });
    const old = g.save();
    old.mods.find((m) => m.id === 'core-life')!.version = '0.3.0';
    old.world.characters[who]!.flags.visualLook = { speciesModel: 'anthro-draconic', hairStyle: 'bob' };
    const someoneElse = Object.keys(old.world.characters).find((id) => id !== who)!;
    old.world.characters[someoneElse]!.flags.visualLook = { speciesModel: 'anthro-draconic', coatColor: 'snow-white' };

    const { game, migrated } = Game.load(content, old);
    expect(migrated.some((m) => m.includes('Dragonkin'))).toBe(true);
    expect(game.world.characters[who]!.flags.visualLook).toEqual({ speciesModel: 'dragonkin', hairStyle: 'bob', coatColor: 'emerald-scale' });
    // A colour that was chosen stays.
    expect(game.world.characters[someoneElse]!.flags.visualLook).toEqual({ speciesModel: 'dragonkin', coatColor: 'snow-white' });
    expect(Game.load(content, game.save()).migrated).toEqual([]);
    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });

  it('looks and 2D scenes saved outside a game still open with the old id', () => {
    const look = visualSpecFromCharacter({ id: 'x', flags: { visualLook: { speciesModel: 'anthro-draconic' } } });
    expect(look.speciesModel).toBe('dragonkin');
    expect(CHARACTER_SPECIES_OPTIONS.speciesModel.some((o) => o.id === 'anthro-draconic')).toBe(false);
    const project = initial();
    const saved = { ...project, layers: project.layers.map((l, i) => (i === 0 ? { ...l, species: 'anthro-draconic' } : l)) };
    expect(readProject(JSON.stringify(saved)).layers[0]!.species).toBe('dragonkin');
  });

  it('Succubus and Incubus are one picker entry; the horn shape keeps both ids', () => {
    const ids = SPECIES_PICKER_OPTIONS.map((o) => o.id);
    expect(ids).toContain('succubus');
    expect(ids).not.toContain('incubus');
    expect(SPECIES_PICKER_OPTIONS.find((o) => o.id === 'succubus')!.label).toBe('Succubus / Incubus');
    expect(speciesPickerId('incubus')).toBe('succubus');
    expect(SPECIES_VARIANTS.succubus!.options.map((o) => o.id)).toEqual(['succubus', 'incubus']);
    expect(visualSpecFromCharacter({ id: 'x', flags: { visualLook: { speciesModel: 'incubus' } } }).speciesModel).toBe('incubus');
    // Every picker entry plus its variants covers every species exactly once.
    const covered = SPECIES_PICKER_OPTIONS.flatMap((o) => SPECIES_VARIANTS[o.id]?.options.map((v) => v.id) ?? [o.id]);
    expect(covered.sort()).toEqual(CHARACTER_SPECIES_OPTIONS.speciesModel.map((o) => o.id).sort());
  });
});
