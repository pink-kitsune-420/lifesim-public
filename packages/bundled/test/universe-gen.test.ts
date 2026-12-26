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
  packToMod,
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
});
