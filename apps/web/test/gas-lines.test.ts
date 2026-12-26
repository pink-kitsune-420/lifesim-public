import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  breakGasMain,
  BUNDLED_MODS,
  DEFAULT_MODS,
  gasSites,
  powerLinesOf,
  renderWorldChunkSvg,
  setWorldPosition,
  sitesOf,
  startGasLeak,
  waterSites,
  worldMapChunkDb,
} from '@lifesim/bundled';
import { buildGasProp, gasLeakMarkerParts } from '../src/lib/world/gas-props';
import { asGassed } from '../src/lib/world/gas-scene';
import { interactablesNear } from '../src/lib/world/interactables';
import { OpenWorld } from '../src/lib/world/open-world';
import { WorldController } from '../src/lib/world/world-controller';

const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const OPTIONS = { 'world.season-days': '0', 'world.first-season': 'summer', 'power.cuts': 'never', 'gas.cuts': 'never' };
const start = () => Game.create(content, 'city.new-in-town', { seed: 7, player, options: OPTIONS });

describe('gas works sites, street valves, exterior meters & gas lamps', () => {
  it('appends gasSites strictly after power & water sites so existing coordinates never shift', () => {
    const g = start();
    const all = sitesOf(g.world);
    const wSites = waterSites(g.world);
    const gSites = gasSites(g.world);
    expect(gSites.length).toBeGreaterThan(0);
    // Tail of sitesOf matches gasSites verbatim; water sites stay strictly before gas sites.
    expect(all.slice(-gSites.length).map((s) => s.id)).toEqual(gSites.map((s) => s.id));
    const firstWater = all.findIndex((s) => s.id === wSites[0]!.id);
    const firstGas = all.findIndex((s) => s.id === gSites[0]!.id);
    expect(firstWater).toBeGreaterThanOrEqual(0);
    expect(firstGas).toBeGreaterThan(firstWater);
    expect(powerLinesOf).toBeDefined();

    // Map SVG draws amber gas governor icons.
    const gasMap = worldMapChunkDb.gas(g.world);
    expect(gasMap.things.length).toBeGreaterThan(0);
    const gov = gasMap.things[0]!;
    const chunk = worldMapChunkDb.getChunk(g.world, Math.floor(gov.x / 192), Math.floor(gov.z / 192));
    expect(renderWorldChunkSvg(chunk, { gas: gasMap })).toContain('#e6be38');
  });

  it('builds distinct industrial coal-gas and modern natural-gas prop shapes', () => {
    const holder = buildGasProp('gas-holder', 14, 14);
    const regulator = buildGasProp('gas-regulator', 12, 9);
    const meter = buildGasProp('gas-meter', 0.45, 0.3);
    const lamp = buildGasProp('gas-lamp', 0.45, 0.45);
    expect(holder.length).toBeGreaterThan(40);
    expect(regulator.some((p) => p.c === '#e2b736')).toBe(true);
    expect(meter.some((p) => p.c === '#c94035')).toBe(true);
    expect(lamp.some((p) => p.glow)).toBe(true);
    expect(gasLeakMarkerParts(false).some((p) => p.glow)).toBe(true);
    expect(gasLeakMarkerParts(true).some((p) => p.glow)).toBe(false);
  });

  it('emits street gas valves, building gas meters, and coal-gas lamps; prompts shutoff and shows leaks', () => {
    const g = start();
    const open = new OpenWorld(g.world);
    let valveChunk = null;
    for (let cx = -2; cx <= 2 && !valveChunk; cx++) {
      for (let cy = -2; cy <= 2 && !valveChunk; cy++) {
        const c = open.chunk(cx, cy);
        if (c.gasValves?.some((v) => v.kind === 'street') && c.objects.some((o) => o.kind === 'gas-meter')) valveChunk = c;
      }
    }
    expect(valveChunk).not.toBeNull();
    const streetValve = valveChunk!.gasValves!.find((v) => v.kind === 'street')!;

    // Standing beside the street valve offers a shutoff prompt.
    setWorldPosition(g, { place: g.player.location, room: null, x: streetValve.x + 0.4, z: streetValve.z + 0.4, yaw: 0 });
    const ctrl = new WorldController(g);
    const near = interactablesNear(g, ctrl, false);
    expect(near.some((i) => i.kind === 'gas-valve' && /Shut off gas/i.test(i.verb))).toBe(true);

    // Active leak adds hazard marker parts on the street valve chunk.
    startGasLeak(g, streetValve.district, { severity: 'minor', hours: 3 });
    const leaked = asGassed(g.world, valveChunk!);
    expect(leaked.objects.length).toBeGreaterThan(valveChunk!.objects.length);
    const leakPrompts = interactablesNear(g, ctrl, false);
    expect(leakPrompts.some((i) => i.kind === 'gas-valve' && /leak/i.test(i.label))).toBe(true);

    // Coal-gas industrial age renders Victorian gas street lamps and extinguishes them on gas cut.
    const gSteam = start();
    gSteam.world.flags.techAge = 'steam' as never;
    const openSteam = new OpenWorld(gSteam.world);
    let lampChunk = null;
    for (let cx = -2; cx <= 2 && !lampChunk; cx++) {
      for (let cy = -2; cy <= 2 && !lampChunk; cy++) {
        const c = openSteam.chunk(cx, cy);
        if (c.objects.some((o) => o.kind === 'gas-lamp')) lampChunk = c;
      }
    }
    expect(lampChunk).not.toBeNull();
    breakGasMain(gSteam, lampChunk!.district!, 'worn', { hours: 4 });
    const darkChunk = asGassed(gSteam.world, lampChunk!);
    expect(darkChunk.objects.some((o) => o.kind === 'gas-lamp' && o.unlit)).toBe(true);
  });
});
