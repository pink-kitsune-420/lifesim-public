import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  ageIdOf,
  BUNDLED_MODS,
  compileUniversePack,
  DEFAULT_MODS,
  generateStarSystem,
  groundsOf,
  modsForSetting,
  occupantProfileForCharacter,
  packToMod,
  resolveDistrictTradition,
  SCALE_TRADITIONS_FLAG,
  settingsIn,
  simulateHistory,
  snapshotHistoryAt,
  timelineIdOf,
  UNIVERSE_TEMPLATES,
} from '../src';

const player = { name: 'Alex', pronouns: 'they' as const, age: 25 };

describe('Universe Builder, deterministic history & procedural star systems', () => {
  it('generates deterministic star systems and compiles every built-in template into a valid lifesim-pack', () => {
    const settingIds = settingsIn(BUNDLED_MODS).map((m) => m.id);
    for (const tpl of UNIVERSE_TEMPLATES) {
      const a = compileUniversePack(tpl);
      const b = compileUniversePack(tpl);
      expect(a.packJson, `${tpl.id} deterministic`).toEqual(b.packJson);
      expect(a.starSystem.bodies.length).toBe(tpl.starSystem.enabled ? tpl.starSystem.planetCount : 1);

      const built = packToMod(a.packJson, settingIds);
      expect(built.ok, `${tpl.id}: ${built.ok ? '' : built.errors.join(' | ')}`).toBe(true);
      if (!built.ok) continue;

      const all = [...BUNDLED_MODS, built.mod];
      const enabled = modsForSetting(all, built.mod.id, DEFAULT_MODS, DEFAULT_MODS);
      const { content } = loadMods(all, enabled);
      const g = Game.create(content, `${built.mod.id}.start`, { seed: tpl.seed, player });
      g.advance(120);
      expect(g.runtimeProblems, tpl.id).toEqual([]);
      expect(ageIdOf(g.world)).toBe(tpl.techAge);
      expect(timelineIdOf(g.world)).toBe(tpl.techTimeline);
      expect((g.world.flags.worldCalendar as { startYear?: number })?.startYear).toBe(tpl.calendarStartYear);
      expect(g.world.flags.worldHistory).toBeTruthy();

      if (tpl.starSystem.enabled && tpl.starSystem.planetCount > 1) {
        const grounds = groundsOf(g.world);
        expect(Object.keys(grounds).length).toBe(tpl.starSystem.planetCount);
        const ports = content.customRegistry<{ id: string }>('ports')?.all() ?? [];
        const ships = content.customRegistry<{ id: string }>('ships')?.all() ?? [];
        expect(ports.length).toBe(tpl.starSystem.planetCount);
        expect(ships.length).toBe(1);
      }

      if (tpl.magicThemeId === 'arcane-guild' || tpl.magicThemeId === 'astral') {
        expect(g.world.flags.magicTheme).toBe(tpl.magicThemeId);
      }

      const replayed = Game.replay(content, g.log);
      expect(replayed.unknown).toEqual([]);
      expect(replayed.world).toEqual(g.world);
    }
  });

  it('produces divergent factions, tech ages, ruins, and chronicle entries when scrubbing drop-in year', () => {
    const bp = UNIVERSE_TEMPLATES.find((t) => t.id === 'aetherium')!;
    const sys = generateStarSystem(bp);
    const chronicle = simulateHistory(bp, sys);
    const early = snapshotHistoryAt(chronicle, chronicle.startYear + 40);
    const late = snapshotHistoryAt(chronicle, chronicle.endYear);

    expect(early.visibleEvents.length).toBeLessThan(late.visibleEvents.length);
    expect(late.ruins.length).toBeGreaterThanOrEqual(1);
    expect(early.ruins.length).toBeLessThanOrEqual(late.ruins.length);
    expect(late.loreEntries.some((l) => l.category === 'Ruins')).toBe(true);
    expect(early.ageId).not.toBe(late.ageId);

    const earlyCompiled = compileUniversePack({ ...bp, dropInYear: chronicle.startYear + 40 });
    expect(earlyCompiled.snapshot.dropInYear).toBe(chronicle.startYear + 40);
    expect(
      packToMod(
        earlyCompiled.packJson,
        settingsIn(BUNDLED_MODS).map((m) => m.id),
      ).ok,
    ).toBe(true);
  });

  it('supports custom per-track overrides and custom magic theme inside compiled packs', () => {
    const compiled = compileUniversePack({
      name: 'Skyforge Test',
      seed: 4242,
      worldKit: 'medieval',
      calendarStartYear: 1412,
      calendarEraSuffix: 'AF',
      historySpanYears: 600,
      techAge: 'renaissance',
      techTimeline: 'arcane-industrial',
      techTracks: { power: 'electric', comms: 'steam', transport: 'steam' },
      magicLevel: 'common',
      magicThemeId: 'astral',
      starSystem: { enabled: true, starName: 'Cinder', planetCount: 3, preset: 'arcane-spheres', startBodyIndex: 0 },
      tone: 'mythic',
    });
    const built = packToMod(
      compiled.packJson,
      settingsIn(BUNDLED_MODS).map((m) => m.id),
    );
    expect(built.ok, built.ok ? '' : built.errors.join(' | ')).toBe(true);
    if (!built.ok) return;

    const all = [...BUNDLED_MODS, built.mod];
    const { content } = loadMods(all, modsForSetting(all, built.mod.id, DEFAULT_MODS, DEFAULT_MODS));
    const g = Game.create(content, `${built.mod.id}.start`, { seed: 4242, player });
    expect(g.world.flags.magicTheme).toBe('astral');
    expect((g.world.flags.techTracks as Record<string, string>)?.power).toBe('electric');
    expect(g.runtimeProblems).toEqual([]);
  });

  it('keeps legacy templates free of scaleTraditions overrides and generates deterministic multi-species enclaves', () => {
    const settingIds = settingsIn(BUNDLED_MODS).map((m) => m.id);
    for (const tpl of UNIVERSE_TEMPLATES) {
      const c = compileUniversePack(tpl);
      const districts = c.packJson.districts as { scaleTradition?: string }[];
      expect(
        districts.every((d) => d.scaleTradition === undefined),
        `${tpl.id} omits scaleTradition`,
      ).toBe(true);
      const built = packToMod(c.packJson, settingIds);
      expect(built.ok).toBe(true);
      if (!built.ok) continue;
      expect(built.pack.scaleTraditionSeeds).toBeUndefined();
      const all = [...BUNDLED_MODS, built.mod];
      const { content } = loadMods(all, modsForSetting(all, built.mod.id, DEFAULT_MODS, DEFAULT_MODS));
      const g = Game.create(content, `${built.mod.id}.start`, { seed: tpl.seed, player });
      expect(g.world.flags[SCALE_TRADITIONS_FLAG]).toBeUndefined();
    }

    const base = UNIVERSE_TEMPLATES.find((t) => t.id === 'aetherium')!;
    const autoA = compileUniversePack({ ...base, name: 'Mixed Realms', scaleTradition: 'species-driven' });
    const autoB = compileUniversePack({ ...base, name: 'Mixed Realms', scaleTradition: 'species-driven' });
    expect(autoA.packJson).toEqual(autoB.packJson);
    expect(autoA.summary.districtTraditions.filter((d) => d.enclaveId).length).toBeGreaterThanOrEqual(2);
    // Multi-body scaleTradition is wired directly onto off-world districts[]
    for (const body of autoA.starSystem.bodies.slice(1)) {
      const dist = (autoA.packJson.districts as { id: string; scaleTradition?: string }[]).find((d) => d.id === body.districtId);
      expect(dist?.scaleTradition).toBe(body.scaleTradition);
    }

    const custom = compileUniversePack({
      ...base,
      name: 'Five Peoples',
      scaleTradition: 'cosmopolitan',
      speciesSettlements: {
        mode: 'custom',
        enclaves: ['centaur-village', 'harpy-roost', 'serpentine-hollow', 'aquatic-cove', 'chibi-quarter'],
      },
    });
    const built = packToMod(custom.packJson, settingIds);
    expect(built.ok, built.ok ? '' : built.errors.join(' | ')).toBe(true);
    if (!built.ok) return;

    const all = [...BUNDLED_MODS, built.mod];
    const { content } = loadMods(all, modsForSetting(all, built.mod.id, DEFAULT_MODS, DEFAULT_MODS));
    const g = Game.create(content, `${built.mod.id}.start`, { seed: base.seed, player });
    g.advance(60);
    expect(g.runtimeProblems).toEqual([]);

    const startBodyId = custom.starSystem.bodies[0]!.districtId;
    expect(resolveDistrictTradition(g, startBodyId).id).toBe('cosmopolitan');
    expect(resolveDistrictTradition(g, `${startBodyId}-centaur-village`).id).toBe('centaur-open');
    expect(resolveDistrictTradition(g, `${startBodyId}-harpy-roost`).id).toBe('avian-roost');
    expect(resolveDistrictTradition(g, `${startBodyId}-serpentine-hollow`).id).toBe('serpentine-den');
    expect(resolveDistrictTradition(g, `${startBodyId}-aquatic-cove`).id).toBe('aquatic-basin');
    expect(resolveDistrictTradition(g, `${startBodyId}-chibi-quarter`).id).toBe('chibi');

    // Enclave residents match their founding species & physical profile; hub residents are mixed
    expect(g.world.characters[`${custom.packId}.p2`]!.flags.speciesModel).toBe('elf');
    expect(occupantProfileForCharacter(g, `${custom.packId}.centaur-village-r1`).bodyPlan).toBe('quadruped');
    expect(occupantProfileForCharacter(g, `${custom.packId}.harpy-roost-r1`).needs).toContain('winged');
    expect(occupantProfileForCharacter(g, `${custom.packId}.serpentine-hollow-r1`).bodyPlan).toBe('serpentine');
    expect(occupantProfileForCharacter(g, `${custom.packId}.aquatic-cove-r1`).needs).toContain('aquatic');
    expect(occupantProfileForCharacter(g, `${custom.packId}.chibi-quarter-r1`).heightM).toBeCloseTo(1.33, 2);

    // Every enclave has real walkable places (hall + market + hidden residences)
    expect(g.world.places[`${custom.packId}.centaur-village-hall`]?.rooms?.length).toBe(2);
    expect(g.world.places[`${custom.packId}.harpy-roost-market`]).toBeTruthy();

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });
});
