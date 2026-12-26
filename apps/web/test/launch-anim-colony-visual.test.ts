import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUILDING_BLUEPRINTS,
  BUNDLED_MODS,
  CHUNK_METRES,
  DEFAULT_MODS,
  ensureLaunchSystem,
  housesOf,
  modsForSetting,
  newHouse,
  settleHouse,
  wontDo,
} from '@lifesim/bundled';
import { evaluateLaunchCurve, launchAnim } from '../src/lib/world/launch-anim.svelte';
import { OpenWorld } from '../src/lib/world/open-world';
import { buildProp, DEFAULT_PROP_COLORS } from '../src/lib/world/prop-parts';
import { rocketFlightPlumeParts, rocketPadAssemblyParts } from '../src/lib/world/rocket-props';
import { launchMovers } from '../src/lib/world/station-movers';

const player = { name: 'Elena Vance', pronouns: 'she' as const, age: 29 };

const makeOakridge = () => {
  const mods = modsForSetting(BUNDLED_MODS, 'oakridge', DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, 'oakridge.ranch', {
    seed: 19,
    player,
    options: { 'building.pace': 'quick', 'building.cost': 'free', 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never' },
  });
  game.emit('stats.set', { who: game.player.id, values: { money: 8000 } });
  return game;
};

describe('animated launch curves, hydro-bay / ley-garden props & launchMovers', () => {
  it('evaluates monotonic liftoff and retro-touchdown curves with stage telemetry', () => {
    const t0 = evaluateLaunchCurve('liftoff', 0.05);
    const tMid = evaluateLaunchCurve('liftoff', 0.5);
    const tEnd = evaluateLaunchCurve('liftoff', 1.0);
    expect(t0.altitudeM).toBe(0);
    expect(t0.plumeScale).toBeGreaterThan(0.2);
    expect(tMid.altitudeM).toBeGreaterThan(t0.altitudeM);
    expect(tEnd.altitudeM).toBeCloseTo(55, 1);
    expect(tMid.stageText).toMatch(/LIFTOFF|MAX-Q/i);

    const aMid = evaluateLaunchCurve('liftoff', 0.45, true);
    expect(aMid.stageText).toMatch(/LEY-STREAM|SIGIL|ATMOSPHERE/i);

    const d0 = evaluateLaunchCurve('touchdown', 0.0);
    const dMid = evaluateLaunchCurve('touchdown', 0.5);
    const dEnd = evaluateLaunchCurve('touchdown', 1.0);
    expect(d0.altitudeM).toBeCloseTo(38, 1);
    expect(dMid.altitudeM).toBeLessThan(d0.altitudeM);
    expect(dEnd.altitudeM).toBe(0);
    expect(dEnd.plumeScale).toBe(0);
  });

  it('builds hydro-bay, ley-garden, and flight plume geometry cleanly', () => {
    expect(buildProp('hydro-bay', 2.0, 1.1, DEFAULT_PROP_COLORS, 7).length).toBeGreaterThan(12);
    expect(buildProp('ley-garden', 2.0, 1.2, DEFAULT_PROP_COLORS, 7).length).toBeGreaterThan(8);
    expect(rocketFlightPlumeParts('lunar-lander', 1).length).toBe(2);
    expect(rocketFlightPlumeParts('aether-vessel', 1).length).toBe(3);

    // Omitting vehicle removes static stack so launchMovers owns the rising vehicle with zero overlap.
    const full = rocketPadAssemblyParts({ vehicleId: 'lunar-lander', phase: 'fueled', role: 'origin', withGantry: true }, false);
    const baseOnly = rocketPadAssemblyParts({ vehicleId: 'lunar-lander', phase: 'fueled', role: 'origin', withGantry: true }, true);
    expect(full.length).toBeGreaterThan(baseOnly.length);
  });

  it('furnishes completed habitat domes with hydro-bays and emits live launchMovers on fueled & liftoff pads', () => {
    const game = makeOakridge();
    ensureLaunchSystem(game);
    const bp = BUILDING_BLUEPRINTS.find((b) => b.id === 'bp.habitat-dome')!;
    const domeDraft = bp.build(game);
    expect(wontDo(game, domeDraft)).toBeNull();
    const dome = newHouse(game, game.player.id, { x: 80, z: 40, district: 'luna-tranquility' }, domeDraft);
    dome.frame = { ...dome.draft };
    dome.draft = {};
    dome.fittings = Object.fromEntries(Object.entries(dome.fittings ?? {}).map(([k, v]) => [k, { ...v!, done: true }]));
    game.emit('building.house', { house: dome });
    settleHouse(game, dome.id);
    const builtDome = housesOf(game.world)[dome.id]!;

    const padBp = BUILDING_BLUEPRINTS.find((b) => b.id === 'bp.launch-pad')!;
    const padDraft = padBp.build(game);
    expect(wontDo(game, padDraft)).toBeNull();
    const pad = newHouse(game, game.player.id, { x: -120, z: 118, district: 'maple' }, padDraft);
    pad.frame = { ...pad.draft };
    pad.draft = {};
    pad.fittings = Object.fromEntries(Object.entries(pad.fittings ?? {}).map(([k, v]) => [k, { ...v!, done: true }]));
    game.emit('building.house', { house: pad });
    settleHouse(game, pad.id);

    expect(game.perform('spacecraft.launch-prep||lunar-lander~luna').ok).toBe(true);
    expect(game.perform('spacecraft.fuel-stage||').ok).toBe(true);

    const open = new OpenWorld(game.world);
    // Hydro-bay exists inside the completed Luna habitat dome.
    const dcx = Math.floor(builtDome.at.x / CHUNK_METRES);
    const dcz = Math.floor(builtDome.at.z / CHUNK_METRES);
    const domeChunk = open.chunk(dcx, dcz);
    expect(domeChunk.hydroBays?.some((hb) => !hb.arcane)).toBe(true);

    // Fueled pad emits ambient cryo venting puffs.
    launchAnim.skip();
    const pcx = Math.floor(pad.at.x / CHUNK_METRES);
    const pcz = Math.floor(pad.at.z / CHUNK_METRES);
    open.chunk(pcx, pcz);
    const fueledMovers = launchMovers(game.world, open, pad.at.x, pad.at.z, 2.5);
    expect(fueledMovers.some((m) => m.id.startsWith('vent:'))).toBe(true);

    // Active liftoff preview emits moving vehicle + exhaust plume + rolling smoke puffs.
    launchAnim.setPreviewProgress('liftoff', 'lunar-lander', 0.45, 'earth');
    const liftMovers = launchMovers(game.world, open, pad.at.x, pad.at.z, 2.5);
    const veh = liftMovers.find((m) => m.id.startsWith('launch-veh:'));
    expect(veh).toBeDefined();
    expect(veh!.y).toBeGreaterThan(2.0);
    expect(liftMovers.some((m) => m.id.startsWith('launch-smoke:'))).toBe(true);
    launchAnim.skip();
  });
});
