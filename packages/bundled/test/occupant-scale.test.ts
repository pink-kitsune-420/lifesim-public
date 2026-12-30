import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  FURNITURE_FIT_TAGS,
  SCALE_TRADITIONS_FLAG,
  UNIVERSE_TEMPLATES,
  WORLD_SCALE_OPTION_ID,
  architectureForTradition,
  compileUniversePack,
  doorClearanceFor,
  furnitureFitsOccupant,
  occupantProfileForCharacter,
  occupantProfileFromSpecies,
  packToMod,
  readScaleTradition,
  resolveBuildingTradition,
  resolveDistrictTradition,
  scaleTraditionById,
  scaleTraditionsOf,
  setBuildingTradition,
  setDistrictTradition,
  traditionIdForSpecies,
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

  it('defines avian-roost, serpentine-den, and aquatic-basin built-in traditions and traditionIdForSpecies', () => {
    const avian = scaleTraditionById(content, 'avian-roost');
    const serp = scaleTraditionById(content, 'serpentine-den');
    const aqua = scaleTraditionById(content, 'aquatic-basin');

    expect(avian.id).toBe('avian-roost');
    expect(avian.acceptedFits).toEqual(['winged', 'tailed', 'biped', 'universal']);
    const aAvian = architectureForTradition(avian);
    expect(aAvian.doorHeightM).toBe(2.55);
    expect(aAvian.doorWidthM).toBe(1.35);
    expect(aAvian.needsRamp).toBe(false);

    expect(serp.id).toBe('serpentine-den');
    expect(serp.acceptedFits).toEqual(['serpentine', 'tailed', 'universal', 'biped']);
    const aSerp = architectureForTradition(serp);
    expect(aSerp.needsRamp).toBe(true);
    expect(aSerp.tableHeightM).toBeLessThan(0.75);
    expect(aSerp.seatHeightM).toBeLessThan(0.45);

    expect(aqua.id).toBe('aquatic-basin');
    expect(aqua.acceptedFits).toEqual(['aquatic', 'universal', 'biped']);
    const aAqua = architectureForTradition(aqua);
    expect(aAqua.needsRamp).toBe(true);
    expect(aAqua.doorWidthM).toBe(1.25);

    expect(furnitureFitsOccupant(avian.acceptedFits, occupantProfileFromSpecies('harpy-avian'))).toBe(true);
    expect(furnitureFitsOccupant(serp.acceptedFits, occupantProfileFromSpecies('lamia-naga'))).toBe(true);
    expect(furnitureFitsOccupant(aqua.acceptedFits, occupantProfileFromSpecies('merfolk'))).toBe(true);

    // Deterministic species-to-tradition mapping with zero RNG draws
    expect(traditionIdForSpecies('centaur')).toBe('centaur-open');
    expect(traditionIdForSpecies('arachne-insectoid')).toBe('centaur-open');
    expect(traditionIdForSpecies('harpy-avian')).toBe('avian-roost');
    expect(traditionIdForSpecies('anthro-avian')).toBe('avian-roost');
    expect(traditionIdForSpecies('angel')).toBe('avian-roost');
    expect(traditionIdForSpecies('lamia-naga')).toBe('serpentine-den');
    expect(traditionIdForSpecies('merfolk')).toBe('aquatic-basin');
    expect(traditionIdForSpecies('cecaelia')).toBe('aquatic-basin');
    expect(traditionIdForSpecies('anthro-shark')).toBe('aquatic-basin');
    expect(traditionIdForSpecies('kobold')).toBe('chibi');
    expect(traditionIdForSpecies('gnome')).toBe('chibi');
    expect(traditionIdForSpecies('dwarf')).toBe('chibi');
    expect(traditionIdForSpecies('giant')).toBe('tall-giant');
    expect(traditionIdForSpecies('human')).toBe('standard');
    expect(traditionIdForSpecies('elf')).toBe('standard');
    expect(traditionIdForSpecies('no-such-species')).toBe('standard');
    expect(traditionIdForSpecies(undefined)).toBe('standard');

    // Falls back to 'standard' when the matching tradition is absent from the supplied list
    expect(traditionIdForSpecies('harpy-avian', [scaleTraditionById(content, 'standard')])).toBe('standard');

    // species-driven reads both flags.speciesModel and flags.visualLook.speciesModel
    const g = start({ [WORLD_SCALE_OPTION_ID]: 'species-driven' });
    const rngBefore = g.rng.snapshot();
    const dId = g.world.places[g.player.location]!.district;
    g.emit('flag.set', { who: g.player.id, key: 'visualLook', value: { speciesModel: 'harpy-avian' } });
    expect(resolveDistrictTradition(g, dId).id).toBe('avian-roost');
    expect(occupantProfileForCharacter(g, g.player.id).needs).toContain('winged');
    expect(g.rng.snapshot()).toEqual(rngBefore);
  });

  it('validates and seeds per-district and per-place scaleTradition in lifesim-pack without drifting legacy packs', () => {
    const legacy = packToMod({
      format: 'lifesim-pack',
      id: 'legacy-check',
      name: 'Legacy Check',
      version: '1.0.0',
      world: true,
      districts: [{ id: 'hub', name: 'Hub', x: 0, y: 0, description: 'Plain hub.' }],
      places: [
        {
          id: 'legacy-check.home',
          name: 'Home',
          district: 'hub',
          kind: 'home',
          tags: ['home', 'bed'],
          description: 'Simple home.',
          public: false,
        },
      ],
      scenarios: [
        {
          id: 'legacy-check.start',
          label: 'Start',
          description: 'Legacy start.',
          startPlace: 'legacy-check.home',
          homePlace: 'legacy-check.home',
          startingMoney: 100,
          intro: 'Hello.',
        },
      ],
    });
    if (!legacy.ok) throw Error(legacy.errors.join(', '));
    expect(legacy.pack.scaleTraditionSeeds).toBeUndefined();
    const legacyContent = loadMods([...BUNDLED_MODS, legacy.mod], [...DEFAULT_MODS, legacy.mod.id]).content;
    const legacyGame = Game.create(legacyContent, 'legacy-check.start', {
      seed: 7,
      player: { name: 'Pat', age: 25, pronouns: 'they' },
    });
    expect(legacyGame.world.flags[SCALE_TRADITIONS_FLAG]).toBeUndefined();

    // Standalone world pack with built-in + custom pack tradition on districts, places, and people
    const seeded = packToMod({
      format: 'lifesim-pack',
      id: 'enclave-pack',
      name: 'Enclave Pack',
      version: '1.0.0',
      world: true,
      scaleTraditions: [
        {
          id: 'enclave-pack.tiny',
          label: 'Tiny (~1.10 m)',
          occupant: {
            heightM: 1.1,
            widthM: 0.36,
            depthM: 0.28,
            seatHeightM: 0.26,
            elbowHeightM: 0.62,
            reachM: 0.48,
            strideScale: 0.68,
            bodyPlan: 'biped',
            needs: ['biped'],
          },
          acceptedFits: ['biped', 'universal'],
        },
      ],
      districts: [
        { id: 'roost', name: 'Galeperch', x: 0, y: 0, scaleTradition: 'avian-roost', description: 'Roost.' },
        { id: 'den', name: 'Coilhollow', x: 1.5, y: 0, scaleTradition: 'serpentine-den', description: 'Den.' },
      ],
      places: [
        {
          id: 'enclave-pack.home',
          name: 'Roost Perch',
          district: 'roost',
          kind: 'home',
          tags: ['home', 'bed'],
          description: 'Home.',
          public: false,
        },
        {
          id: 'enclave-pack.tiny-inn',
          name: 'Tiny Inn',
          district: 'roost',
          kind: 'cafe',
          tags: ['cafe'],
          scaleTradition: 'enclave-pack.tiny',
          description: 'Compact inn.',
          public: true,
        },
        {
          id: 'enclave-pack.den-hall',
          name: 'Den Hall',
          district: 'den',
          kind: 'cafe',
          tags: ['cafe'],
          description: 'Warm hall.',
          public: true,
        },
      ],
      people: [
        {
          id: 'enclave-pack.kestrel',
          name: 'Kestrel',
          descriptor: 'a harpy',
          pronouns: 'she',
          age: 26,
          traits: [],
          home: 'enclave-pack.home',
          bio: 'Roost keeper.',
          facts: [],
          secrets: [],
          money: { income: 100, rent: 20, savings: 150 },
          speciesModel: 'harpy-avian',
          routine: [{ days: 'daily', from: '08:00', to: '20:00', at: 'enclave-pack.home', doing: 'resting' }],
        },
      ],
      scenarios: [
        {
          id: 'enclave-pack.start',
          label: 'Roost Start',
          description: 'Start in Galeperch.',
          startPlace: 'enclave-pack.home',
          homePlace: 'enclave-pack.home',
          startingMoney: 100,
          intro: 'Welcome.',
        },
      ],
    });
    if (!seeded.ok) throw Error(seeded.errors.join(', '));
    const seededContent = loadMods([...BUNDLED_MODS, seeded.mod], [...DEFAULT_MODS, seeded.mod.id]).content;
    const g = Game.create(seededContent, 'enclave-pack.start', {
      seed: 11,
      player: { name: 'Sam', age: 25, pronouns: 'they' },
    });
    expect(resolveDistrictTradition(g, 'roost').id).toBe('avian-roost');
    expect(resolveDistrictTradition(g, 'den').id).toBe('serpentine-den');
    expect(resolveBuildingTradition(g, 'enclave-pack.tiny-inn').id).toBe('enclave-pack.tiny');
    expect(resolveBuildingTradition(g, 'enclave-pack.den-hall').id).toBe('serpentine-den');
    expect(occupantProfileForCharacter(g, 'enclave-pack.kestrel').needs).toContain('winged');
    expect((g.world.characters['enclave-pack.kestrel']!.flags.visualLook as { speciesModel?: string })?.speciesModel).toBe('harpy-avian');
    expect(Game.replay(seededContent, g.log).world).toEqual(g.world);

    // Unknown traditions and unknown species fail validation
    expect(
      packToMod({
        format: 'lifesim-pack',
        id: 'bad-scale',
        name: 'Bad Scale',
        version: '1.0.0',
        districts: [{ id: 'd1', name: 'D1', x: 0, y: 0, scaleTradition: 'no-such-tradition', description: 'Nope.' }],
      }).ok,
    ).toBe(false);
    expect(
      packToMod({
        format: 'lifesim-pack',
        id: 'bad-place-scale',
        name: 'Bad Place Scale',
        version: '1.0.0',
        places: [
          {
            id: 'bad-place-scale.p1',
            name: 'P1',
            district: 'oldtown',
            kind: 'cafe',
            tags: ['cafe'],
            scaleTradition: 'bogus',
            description: 'Nope.',
          },
        ],
      }).ok,
    ).toBe(false);
    expect(
      packToMod({
        format: 'lifesim-pack',
        id: 'bad-species',
        name: 'Bad Species',
        version: '1.0.0',
        people: [
          {
            id: 'bad-species.p1',
            name: 'X',
            descriptor: 'x',
            pronouns: 'they',
            age: 25,
            traits: [],
            home: 'oldtown.homes',
            bio: '',
            facts: [],
            secrets: [],
            money: { income: 0, rent: 0, savings: 0 },
            speciesModel: 'not-a-species',
            routine: [],
          },
        ],
      }).ok,
    ).toBe(false);

    // Add-on pack also seeds district/building overrides into an existing city world
    const addon = packToMod({
      format: 'lifesim-pack',
      id: 'city-roost',
      name: 'City Roost',
      version: '1.0.0',
      districts: [{ id: 'skyway', name: 'Skyway', x: 2, y: 1, scaleTradition: 'avian-roost', description: 'High perches.' }],
      places: [
        {
          id: 'city-roost.den',
          name: 'Basin Lounge',
          district: 'skyway',
          kind: 'cafe',
          tags: ['cafe'],
          scaleTradition: 'aquatic-basin',
          description: 'Basin room.',
          public: true,
        },
      ],
    });
    if (!addon.ok) throw Error(addon.errors.join(', '));
    const addonContent = loadMods([...BUNDLED_MODS, addon.mod], [...DEFAULT_MODS, addon.mod.id]).content;
    const cityGame = Game.create(addonContent, 'city.new-in-town', { seed: 3, player: { name: 'Lee', age: 25, pronouns: 'they' } });
    expect(resolveDistrictTradition(cityGame, 'skyway').id).toBe('avian-roost');
    expect(resolveBuildingTradition(cityGame, 'city-roost.den').id).toBe('aquatic-basin');
    expect(Game.replay(addonContent, cityGame.log).world).toEqual(cityGame.world);
  });
});
