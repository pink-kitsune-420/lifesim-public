import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  areasOf,
  BUNDLED_MODS,
  DEFAULT_MODS,
  diplomaticPartnersOf,
  modsForSetting,
  setLaw,
  settingScenarios,
  setTreaty,
  syncCivicStreets,
  worldMapChunkDb,
} from '@lifesim/bundled';
import { OpenWorld, type OutdoorChunk } from '../src/lib/world/open-world';
import { asPowered, powerLook } from '../src/lib/world/power-scene';
import { buildProp, DEFAULT_PROP_COLORS } from '../src/lib/world/prop-parts';

const makeCity = () => {
  const mods = modsForSetting(BUNDLED_MODS, 'city', DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  return Game.create(content, settingScenarios(content, 'city')[0]!.id, {
    seed: 17,
    player: { name: 'Sam', pronouns: 'they', age: 28 },
    options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never' },
  });
};

describe('living towns civic street props & neglect lamp dimming', () => {
  it('builds notice-board, law-post, and trade-stall geometry with faction tinting', () => {
    const flag = { main: '#1d4ed8', trim: '#facc15' };
    const nb = buildProp('notice-board', 1.6, 0.5, { ...DEFAULT_PROP_COLORS, flag }, 1);
    const lp = buildProp('law-post', 0.5, 0.5, { ...DEFAULT_PROP_COLORS, flag }, 1);
    const ts = buildProp('trade-stall', 2.6, 1.4, { ...DEFAULT_PROP_COLORS, flag }, 1);

    expect(nb.length).toBeGreaterThanOrEqual(8);
    expect(lp.some((p) => p.glow)).toBe(true);
    expect(ts.some((p) => p.c === flag.main)).toBe(true);
    expect(ts.some((p) => p.c === flag.trim)).toBe(true);
  });

  it('dims ~60% of street lamps deterministically when works law is none', () => {
    const game = makeCity();
    const area = areasOf(game).find((a) => !a.silent && a.districts?.length)!;
    const district = area.districts![0]!;
    setLaw(game, area, 'works', 'well');
    syncCivicStreets(game);

    const ow = new OpenWorld(game.world);
    const lamps = Array.from({ length: 20 }, (_, i) => ({
      id: `lamp:${i}`,
      kind: 'street-lamp' as const,
      x: i * 4.5,
      y: 0,
      z: (i % 3) * 3.1,
      w: 0.4,
      d: 0.4,
      h: 4.5,
      parts: buildProp('street-lamp', 0.4, 0.4, DEFAULT_PROP_COLORS, 1),
      solid: true,
    }));
    const chunk = {
      key: '0:0',
      cx: 0,
      cy: 0,
      district,
      ground: [],
      objects: lamps,
      solids: [],
      doors: [],
    } as unknown as OutdoorChunk;
    const wellPowered = asPowered(game.world, chunk);
    expect(wellPowered.objects.filter((o) => o.unlit).length).toBe(0);

    setLaw(game, area, 'works', 'none');
    syncCivicStreets(game);
    expect(powerLook(game.world, chunk)).toContain('neglect');
    const neglected = asPowered(game.world, chunk);
    const dimCount = neglected.objects.filter((o) => o.unlit).length;
    expect(dimCount).toBeGreaterThan(6);
    expect(dimCount).toBeLessThan(18);
    expect(ow).toBeTruthy();
  });

  it('spawns notice-board, banner-pole, law-post, trade-stall, and neglect slabs on civic chunks', () => {
    const game = makeCity();
    const area = areasOf(game).find((a) => !a.silent && a.government && a.districts?.length)!;
    const partner = diplomaticPartnersOf(game, area)[0]!;
    setLaw(game, area, 'curfew', 'night');
    setLaw(game, area, 'works', 'none');
    setTreaty(game, area, partner.id, partner.name, 'trade-pact');
    syncCivicStreets(game);

    const ow = new OpenWorld(game.world);
    const curated = worldMapChunkDb.curatedChunks(game.world);
    const target = curated.find((ch) => ch.districtId && area.districts!.includes(ch.districtId) && ow.chunk(ch.cx, ch.cy).doors.length > 0);
    expect(target).toBeTruthy();
    const c = ow.chunk(target!.cx, target!.cy);
    const kinds = new Set((c.civicProps ?? []).map((p) => p.kind));
    expect(kinds.has('notice-board')).toBe(true);
    expect(kinds.has('banner-pole')).toBe(true);
    expect(kinds.has('law-post')).toBe(true);
    expect(kinds.has('trade-stall')).toBe(true);

    const nb = c.civicProps!.find((p) => p.kind === 'notice-board')!;
    expect(ow.civicPropsNear(nb.x, nb.z, 3).some((p) => p.kind === 'notice-board')).toBe(true);
  });
});
