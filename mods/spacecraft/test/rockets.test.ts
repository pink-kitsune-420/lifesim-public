import { describe, expect, it } from 'vitest';
import { Game, loadMods, type LoreEntry } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  BUILDING_BLUEPRINTS,
  compileUniversePack,
  DEFAULT_MODS,
  housesOf,
  modsForSetting,
  newHouse,
  packToMod,
  settleHouse,
  sitesOf,
  UNIVERSE_TEMPLATES,
  wontDo,
} from '@lifesim/bundled';
import { airAround, groundsOf } from '@lifesim/mod-core-life';
import {
  builtSpaceSitesOf,
  completedMissionsOf,
  ensureLaunchSystem,
  hasLocalLaunchpad,
  missionControlAvailable,
  missionOf,
  missionTargetsOf,
  portsOf,
  ROCKET_VEHICLES,
  surveysOf,
  totalDvOf,
  vehiclesFor,
} from '../src';

const player = { name: 'Ada Vance', pronouns: 'she' as const, age: 30 };

const makeSettingGame = (setting: string | undefined, scenario: string, seed = 21) => {
  const mods = setting ? modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS) : DEFAULT_MODS;
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, scenario, {
    seed,
    player,
    options: { 'building.pace': 'quick', 'building.cost': 'free', 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never' },
  });
  game.emit('stats.set', { who: game.player.id, values: { money: 4000 } });
  return { content, game };
};

describe('kerbal-lite rocket vehicles, delta-v & era/magic gating', () => {
  it('filters vehicles accurately by transport era and magic availability', () => {
    const oakridge = makeSettingGame('oakridge', 'oakridge.ranch').game;
    const oakIds = vehiclesFor(oakridge).map((v) => v.id);
    expect(oakIds).toContain('orbital-capsule');
    expect(oakIds).toContain('lunar-lander');
    expect(oakIds).not.toContain('reusable-shuttle');
    expect(oakIds).not.toContain('deep-cruiser');
    expect(oakIds).not.toContain('aether-vessel');

    const city = makeSettingGame(undefined, 'city.new-in-town').game;
    const cityIds = vehiclesFor(city).map((v) => v.id);
    expect(cityIds).toContain('reusable-shuttle');
    expect(cityIds).not.toContain('deep-cruiser');

    const farlight = makeSettingGame('farlight', 'farlight.marigold').game;
    expect(vehiclesFor(farlight).map((v) => v.id)).toContain('deep-cruiser');

    const orbitalDv = totalDvOf(ROCKET_VEHICLES.find((v) => v.id === 'orbital-capsule')!);
    const lunarDv = totalDvOf(ROCKET_VEHICLES.find((v) => v.id === 'lunar-lander')!);
    const cruiserDv = totalDvOf(ROCKET_VEHICLES.find((v) => v.id === 'deep-cruiser')!);
    expect(orbitalDv).toBeCloseTo(10.2, 1);
    expect(lunarDv).toBeCloseTo(16.0, 1);
    expect(cruiserDv).toBeCloseTo(33.0, 1);
  });

  it('bootstraps Sol system lazily in oakridge & city while preserving sitesOf order', () => {
    const { game } = makeSettingGame('oakridge', 'oakridge.ranch');
    expect(missionControlAvailable(game)).toBe(true);
    expect(Object.keys(groundsOf(game.world)).length).toBe(0);

    expect(game.perform('spacecraft.bootstrap-program||').ok).toBe(true);
    expect(Object.keys(groundsOf(game.world)).sort()).toEqual(['ares', 'earth', 'leo-station', 'luna']);
    // Second call is a clean no-op.
    expect(ensureLaunchSystem(game)).toBe(false);

    const targets = missionTargetsOf(game);
    const leo = targets.find((t) => t.ground.id === 'leo-station')!;
    const luna = targets.find((t) => t.ground.id === 'luna')!;
    const ares = targets.find((t) => t.ground.id === 'ares')!;
    expect(leo.dv).toBeLessThan(10.2);
    expect(luna.dv).toBeGreaterThan(10.2);
    expect(luna.dv).toBeLessThanOrEqual(16.0);
    expect(ares.dv).toBeLessThanOrEqual(33.0);

    // The menu does shorter sums than the chart, and says the same.
    const offered = game.options('player', { action: 'spacecraft.launch-prep' });
    expect(offered.length).toBeGreaterThan(0);
    for (const o of offered) {
      const to = targets.find((t) => t.ground.id === o.variant!.split('~')[1])!;
      expect(o.description).toContain(`/ ${to.dv.toFixed(1)} km/s`);
    }

    // Check sitesOf ordering remains strictly power -> water -> gas without built: entries.
    const sites = sitesOf(game.world);
    let phase = 0;
    for (const s of sites) {
      expect(s.id.startsWith('built:')).toBe(false);
      const kindPhase = s.station ? 0 : s.water ? 1 : s.gas ? 2 : 0;
      expect(kindPhase).toBeGreaterThanOrEqual(phase);
      phase = kindPhase;
    }

    // Confirm Linden City also supports lazy bootstrap cleanly.
    const city = makeSettingGame(undefined, 'city.new-in-town').game;
    expect(ensureLaunchSystem(city)).toBe(true);
    expect(Object.keys(groundsOf(city.world))).toContain('luna');
  });

  it('runs a full replay-safe Lunar mission lifecycle with vacuum suit, survey Lore Codex entry & return', () => {
    const { content, game } = makeSettingGame('oakridge', 'oakridge.ranch');
    expect(game.perform('spacecraft.bootstrap-program||').ok).toBe(true);
    expect(game.perform('spacecraft.launch-prep||orbital-capsule~luna').ok).toBe(false);
    expect(game.perform('spacecraft.launch-prep||lunar-lander~luna').ok).toBe(true);
    expect(missionOf(game.world)?.phase).toBe('prep');

    expect(game.perform('spacecraft.fuel-stage||').ok).toBe(true);
    expect(missionOf(game.world)?.phase).toBe('fueled');
    expect(game.player.inventory['vac-suit'] ?? 0).toBeGreaterThan(0);

    expect(game.perform('spacecraft.launch-mission||').ok).toBe(true);
    expect(missionOf(game.world)?.phase).toBe('ascent');

    expect(game.perform('spacecraft.advance-stage||').ok).toBe(true);
    expect(missionOf(game.world)?.phase).toBe('orbit');

    expect(game.perform('spacecraft.advance-stage||').ok).toBe(true);
    expect(missionOf(game.world)?.phase).toBe('transfer');

    expect(game.perform('spacecraft.advance-stage||').ok).toBe(true);
    expect(missionOf(game.world)?.phase).toBe('landed');
    expect(game.player.location).toBe('luna.landing');

    // Suit prevents short-of-breath in lunar vacuum.
    game.advance(60);
    expect(game.hasCondition(game.player.id, 'short-of-breath')).toBe(false);

    // Survey logs Lore Codex entry + survey record.
    expect(game.perform('spacecraft.survey-body||').ok).toBe(true);
    expect(surveysOf(game.world).luna).toBeDefined();
    const lore = (game.world.flags.lore as unknown as LoreEntry[] | undefined) ?? [];
    expect(lore.some((l) => l.id === 'survey:luna')).toBe(true);

    // Return home clears active mission and logs completed mission.
    expect(game.perform('spacecraft.return-home||').ok).toBe(true);
    expect(missionOf(game.world)).toBeNull();
    expect(game.player.location).toBe('maple.ranch');
    expect(completedMissionsOf(game.world).length).toBe(1);

    const replayed = Game.replay(content, game.log);
    expect(replayed.unknown).toEqual([]);
    expect(replayed.world).toEqual(game.world);
  });

  it('unlocks Arcane Aether-Barque with air-ward envelope in Aetherium Realms and replays identically', () => {
    const bp = UNIVERSE_TEMPLATES.find((t) => t.id === 'aetherium')!;
    const compiled = compileUniversePack({ ...bp, dropInYear: bp.calendarStartYear + bp.historySpanYears });
    const built = packToMod(
      compiled.packJson,
      BUNDLED_MODS.map((m) => m.id),
    );
    expect(built.ok, built.ok ? '' : built.errors.join('; ')).toBe(true);
    if (!built.ok) return;
    const mods = [...BUNDLED_MODS, built.mod];
    const enabled = modsForSetting(mods, compiled.packId, DEFAULT_MODS, DEFAULT_MODS);
    const { content } = loadMods(mods, enabled);
    const scenario = content.scenarios.all().find((s) => s.id.startsWith(compiled.packId))!.id;
    const game = Game.create(content, scenario, { seed: 7, player });
    game.emit('stats.set', { who: game.player.id, values: { money: 2000 } });

    const veh = vehiclesFor(game);
    expect(veh.some((v) => v.id === 'aether-vessel')).toBe(true);

    const target = missionTargetsOf(game).find((t) => t.dv <= 19.5)!;
    expect(target).toBeDefined();
    expect(game.perform(`spacecraft.launch-prep||aether-vessel~${target.ground.id}`).ok).toBe(true);
    expect(game.perform('spacecraft.fuel-stage||').ok).toBe(true);
    expect(game.perform('spacecraft.launch-mission||').ok).toBe(true);
    for (let i = 0; i < 4 && missionOf(game.world)?.phase !== 'landed'; i++) {
      expect(game.perform('spacecraft.advance-stage||').ok).toBe(true);
    }
    expect(missionOf(game.world)?.phase).toBe('landed');
    expect(missionOf(game.world)?.grantsAirWard).toBe(true);

    const replayed = Game.replay(content, game.log);
    expect(replayed.unknown).toEqual([]);
    expect(replayed.world).toEqual(game.world);
  });

  it('registers player-built launch pads and pressurized habitat domes on Luna with breathable indoor air', () => {
    const { content, game } = makeSettingGame('oakridge', 'oakridge.ranch');
    expect(ensureLaunchSystem(game)).toBe(true);
    game.emit('move', { who: game.player.id, to: 'luna.landing' });

    const finishOnLuna = (bpId: string, x: number, z: number) => {
      const bp = BUILDING_BLUEPRINTS.find((b) => b.id === bpId)!;
      const draft = bp.build(game);
      expect(wontDo(game, draft), bpId).toBeNull();
      const h = newHouse(game, game.player.id, { x, z, district: 'luna-tranquility' }, draft);
      h.frame = { ...h.draft };
      h.draft = {};
      h.fittings = Object.fromEntries(Object.entries(h.fittings ?? {}).map(([k, v]) => [k, { ...v!, done: true }]));
      game.emit('building.house', { house: h });
      settleHouse(game, h.id);
      return housesOf(game.world)[h.id]!;
    };

    const pad = finishOnLuna('bp.launch-pad', 40, 40);
    const dome = finishOnLuna('bp.habitat-dome', 80, 40);
    expect(builtSpaceSitesOf(game.world)[`site:${pad.id}`]?.kind).toBe('launch-pad');
    expect(builtSpaceSitesOf(game.world)[`site:${dome.id}`]?.kind).toBe('habitat-dome');
    expect(hasLocalLaunchpad(game, 'luna-tranquility')).toBe(true);
    expect(portsOf(game).some((p) => p.id === `site:${pad.id}`)).toBe(true);

    // Stepping inside the pressurized habitat dome provides breathable air without a suit.
    game.emit('move', { who: game.player.id, to: dome.place! });
    expect(game.world.places[dome.place!]?.tags).toContain('pressurized');
    expect(airAround(game, game.player.id)).toBeNull();

    const replayed = Game.replay(content, game.log);
    expect(replayed.unknown).toEqual([]);
    expect(replayed.world).toEqual(game.world);
  });
});
