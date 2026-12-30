import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  FURNITURE_FIT_TAGS,
  UNIVERSE_TEMPLATES,
  WORLD_SCALE_OPTION_ID,
  architectureForTradition,
  compileUniversePack,
  doorClearanceFor,
  furnitureFitsOccupant,
  occupantProfileFromSpecies,
  packToMod,
  readScaleTradition,
  resolveBuildingTradition,
  resolveDistrictTradition,
  scaleTraditionById,
  scaleTraditionsOf,
  setBuildingTradition,
  setDistrictTradition,
  worldScaleModeOf,
} from '../src';

const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const start = (options?: Record<string, string>) =>
  Game.create(content, 'city.new-in-town', { seed: 42, player: { name: 'Jules', age: 26, pronouns: 'they' }, ...(options ? { options } : {}) });

describe('OccupantProfile and moddable scale traditions', () => {
  it('derives distinct physical profiles across species body plans and appendages', () => {
    const human = occupantProfileFromSpecies('human');
    expect(human.bodyPlan).toBe('biped');
    expect(human.heightM).toBeCloseTo(1.7, 1);
    expect(human.needs).toContain('biped');

    const chibi = occupantProfileFromSpecies('human', { heightScale: 0.78, buildScale: 0.84 });
    expect(chibi.heightM).toBeLessThan(1.4);
    expect(chibi.strideScale).toBeLessThan(human.strideScale);
    expect(chibi.reachM).toBeLessThan(human.reachM);

    const tailedWinged = occupantProfileFromSpecies('human', { hasTail: true, hasWings: true });
    expect(tailedWinged.needs).toContain('tailed');
    expect(tailedWinged.needs).toContain('winged');

    const centaur = occupantProfileFromSpecies('centaur');
    expect(centaur.bodyPlan).toBe('quadruped');
    expect(centaur.needs).toContain('quadruped');
    expect(centaur.depthM).toBeGreaterThan(human.depthM * 2);

    const lamia = occupantProfileFromSpecies('lamia-naga');
    expect(lamia.bodyPlan).toBe('serpentine');
    expect(lamia.needs).toContain('serpentine');

    const arachne = occupantProfileFromSpecies('arachne-insectoid');
    expect(arachne.bodyPlan).toBe('arachnid');
    expect(arachne.needs).toContain('arachnid');
    expect(arachne.widthM).toBeGreaterThan(human.widthM * 1.5);

    const mermaid = occupantProfileFromSpecies('merfolk');
    expect(mermaid.needs).toContain('aquatic');
  });

  it('computes architectural metrics, furniture fit, and doorway clearance accurately', () => {
    const std = scaleTraditionById(content, 'standard');
    const chibi = scaleTraditionById(content, 'chibi');
    const giant = scaleTraditionById(content, 'tall-giant');
    const cosmo = scaleTraditionById(content, 'cosmopolitan');

    const aStd = architectureForTradition(std);
    const aChibi = architectureForTradition(chibi);
    const aGiant = architectureForTradition(giant);
    const aCosmo = architectureForTradition(cosmo);

    expect(aStd.doorHeightM).toBe(2.1);
    expect(aStd.storeyHeightM).toBe(2.8);
    expect(aChibi.counterHeightM).toBeLessThan(aStd.counterHeightM);
    expect(aChibi.seatHeightM).toBeLessThan(aStd.seatHeightM);
    expect(aGiant.doorHeightM).toBeGreaterThan(aStd.doorHeightM);
    expect(aCosmo.needsRamp).toBe(true);
    expect(cosmo.acceptedFits).toEqual([...FURNITURE_FIT_TAGS]);

    const human = std.occupant;
    const centaur = occupantProfileFromSpecies('centaur');
    const tailed = occupantProfileFromSpecies('human', { hasTail: true });

    expect(furnitureFitsOccupant(['biped'], human)).toBe(true);
    expect(furnitureFitsOccupant(['biped'], centaur)).toBe(false);
    expect(furnitureFitsOccupant(['quadruped', 'tailed'], centaur)).toBe(true);
    expect(furnitureFitsOccupant(['universal'], centaur)).toBe(true);
    expect(furnitureFitsOccupant(['biped'], tailed)).toBe(false);
    expect(furnitureFitsOccupant(['biped', 'tailed'], tailed)).toBe(true);

    expect(doorClearanceFor({ w: 0.9, h: 2.1 }, human)).toBe('clear');
    expect(doorClearanceFor({ w: 0.9, h: 2.1 }, giant.occupant)).toBe('duck');
    expect(doorClearanceFor({ w: 0.65, h: 1.6 }, giant.occupant)).toBe('blocked');
    expect(doorClearanceFor({ w: 0.9, h: 2.1 }, chibi.occupant)).toBe('clear');
    expect(doorClearanceFor({ w: 0.6, h: 1.65 }, centaur)).toBe('blocked');
  });

  it('migrates core-life 0.3.4 to 0.3.5 cleanly and leaves legacy worlds standard', () => {
    const initial = start();
    const save = structuredClone(initial.save());
    for (const list of [save.mods, save.world.mods]) list.find((m) => m.id === 'core-life')!.version = '0.3.4';
    const { game, migrated, warnings } = Game.load(content, save);
    expect(warnings).toEqual([]);
    expect(migrated).toHaveLength(1);
    expect(migrated[0]).toContain('0.3.5');
    expect(game.world).toEqual(initial.world);
    expect(worldScaleModeOf(game)).toBe('standard');
    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });

  it('resolves building > district > worldScale > standard precedence with zero RNG draws', () => {
    const game = start({ [WORLD_SCALE_OPTION_ID]: 'chibi' });
    const placeId = game.player.location;
    const districtId = game.world.places[placeId]!.district;
    const rngBefore = game.rng.snapshot();

    expect(resolveDistrictTradition(game, districtId).id).toBe('chibi');
    expect(resolveBuildingTradition(game, placeId).id).toBe('chibi');

    setDistrictTradition(game, districtId, 'tall-giant');
    expect(resolveDistrictTradition(game, districtId).id).toBe('tall-giant');
    expect(resolveBuildingTradition(game, placeId).id).toBe('tall-giant');

    setBuildingTradition(game, placeId, 'centaur-open');
    expect(resolveBuildingTradition(game, placeId).id).toBe('centaur-open');
    expect(resolveDistrictTradition(game, districtId).id).toBe('tall-giant');

    expect(game.rng.snapshot()).toEqual(rngBefore);
    expect(Game.replay(content, game.log).world).toEqual(game.world);

    setBuildingTradition(game, placeId, null);
    expect(resolveBuildingTradition(game, placeId).id).toBe('tall-giant');
    setDistrictTradition(game, districtId, null);
    expect(resolveBuildingTradition(game, placeId).id).toBe('chibi');

    // Species-driven derives deterministically from resident species.
    const speciesGame = start({ [WORLD_SCALE_OPTION_ID]: 'species-driven' });
    const p = speciesGame.player;
    const dId = speciesGame.world.places[p.location]!.district;
    speciesGame.emit('flag.set', { who: p.id, key: 'speciesModel', value: 'centaur' });
    expect(['centaur-open', 'cosmopolitan']).toContain(resolveDistrictTradition(speciesGame, dId).id);
  });

  it('validates custom scaleTraditions in JSON packs and rejects bad bounds', () => {
    const good = {
      id: 'pocket.pixie',
      label: 'Pixie (~0.90 m)',
      occupant: {
        heightM: 0.9,
        widthM: 0.3,
        depthM: 0.24,
        seatHeightM: 0.22,
        elbowHeightM: 0.5,
        reachM: 0.4,
        strideScale: 0.55,
        bodyPlan: 'biped',
        needs: ['biped', 'winged'],
      },
      acceptedFits: ['biped', 'winged', 'universal'],
      visualDefault: 'chibi',
    };
    const pack = packToMod({ format: 'lifesim-pack', id: 'pocket', name: 'Pocket', version: '1.0.0', scaleTraditions: [good] });
    if (!pack.ok) throw Error(pack.errors.join(', '));
    const withPack = loadMods([...BUNDLED_MODS, pack.mod], [...DEFAULT_MODS, pack.mod.id]).content;
    expect(scaleTraditionsOf(withPack).some((t) => t.id === 'pocket.pixie')).toBe(true);

    expect(() => readScaleTradition({ ...good, occupant: { ...good.occupant, heightM: 99 } })).toThrow();
    expect(() => readScaleTradition({ ...good, acceptedFits: ['unknown-fit'] })).toThrow();
    expect(() => readScaleTradition({ ...good, visualDefault: 'voxel' })).toThrow();
    expect(
      packToMod({
        format: 'lifesim-pack',
        id: 'pocket',
        name: 'Pocket',
        version: '1.0.0',
        scaleTraditions: [{ ...good, id: 'wrong.prefix' }],
      }).ok,
    ).toBe(false);
  });

  it('compiles Universe Builder blueprints with chibi and species-driven scale traditions', () => {
    const base = UNIVERSE_TEMPLATES[0]!;
    const chibiCompiled = compileUniversePack({ ...base, name: 'Chibi Realm', scaleTradition: 'chibi' });
    const parsedChibi = packToMod(chibiCompiled.packJson);
    expect(parsedChibi.ok).toBe(true);
    const sc = (chibiCompiled.packJson.scenarios as { options?: Record<string, string> }[])[0]!;
    expect(sc.options?.[WORLD_SCALE_OPTION_ID]).toBe('chibi');

    const speciesCompiled = compileUniversePack({
      ...base,
      name: 'Mixed Frontier',
      worldKit: 'sci-fi',
      starSystem: { ...base.starSystem, enabled: true, planetCount: 4 },
      scaleTradition: 'species-driven',
    });
    expect(packToMod(speciesCompiled.packJson).ok).toBe(true);
    expect(speciesCompiled.starSystem.bodies.every((b) => typeof b.scaleTradition === 'string')).toBe(true);
  });
});
