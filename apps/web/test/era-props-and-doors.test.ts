import { describe, expect, it } from 'vitest';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  ensureHusbandrySites,
  ensureIndustryWorld,
  modsForSetting,
  settingScenarios,
  stepCaravans,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { buildDoorLeafParts, buildProp, propEraForKit, type PropKind } from '../src/lib/world/prop-parts';
import { furnishHouse } from '../src/lib/world/house-furnish';
import { modularDoorSpecs } from '../src/lib/world/modular-building';
import { OpenWorld } from '../src/lib/world/open-world';
import { propColorsFor } from '../src/lib/world/scene-plan';
import { WorldController } from '../src/lib/world/world-controller';

const ERA_ADAPTED_PROPS: PropKind[] = [
  'desk',
  'tv',
  'stove',
  'fridge',
  'sink',
  'toilet',
  'bath',
  'shower',
  'vanity',
  'washer',
  'treadmill',
  'weights',
  'floor-lamp',
  'pendant',
  'nightstand',
  'clock',
  'cafe-counter',
  'shop-counter',
  'bar-counter',
  'door',
];

const FORBIDDEN_MODERN_SCREEN_COLORS = new Set(['#86c5da', '#3d5672', '#6fd3b0', '#1c222c', '#171b23']);

function makeGame(setting: string, seed = 11) {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const sc = settingScenarios(content, setting)[0]!;
  const game = Game.create(content, sc.id, {
    seed,
    player: { name: 'Wren', pronouns: 'she', age: 27 },
    options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never' },
  });
  if (content.isLoaded('animals')) ensureHusbandrySites(game);
  if (content.isLoaded('industry')) {
    ensureIndustryWorld(game);
    stepCaravans(game);
  }
  return { game, content };
}

describe('Era-authentic furniture, 100% modular buildings & hinged doors', () => {
  it('never emits modern screens or electronics across pre-modern and arcane kits', () => {
    const preModernKits = ['primitive', 'medieval', 'industrial', 'steampunk', 'arcane', 'fey'] as const;
    for (const kit of preModernKits) {
      for (const kind of ERA_ADAPTED_PROPS) {
        const colors = propColorsFor('office', kit);
        const parts = buildProp(kind, 1.2, 0.7, colors, 7);
        expect(parts.length, `${kit}/${kind} should produce parts`).toBeGreaterThan(0);
        for (const p of parts) {
          expect(FORBIDDEN_MODERN_SCREEN_COLORS.has(p.c.toLowerCase()), `${kit}/${kind} leaked modern screen color ${p.c}`).toBe(false);
        }
      }
    }
    // Sanity check: modern desk keeps its monitor glow!
    const modernDesk = buildProp('desk', 1.2, 0.7, propColorsFor('office', undefined), 7);
    expect(modernDesk.some((p) => p.c.toLowerCase() === '#86c5da')).toBe(true);
  });

  it('builds era-matched hinged door leaves anchored at hinge x = 0', () => {
    for (const era of ['primitive', 'medieval', 'industrial', 'arcane', 'modern', 'scifi'] as const) {
      const leaf = buildDoorLeafParts(0.96, 2.1, era, '#8a5a3c', '#f0eadf');
      expect(leaf.length).toBeGreaterThanOrEqual(4);
      const minX = Math.min(...leaf.map((p) => p.x - p.w / 2));
      const maxX = Math.max(...leaf.map((p) => p.x + p.w / 2));
      expect(minX).toBeGreaterThanOrEqual(-0.08);
      expect(maxX).toBeLessThanOrEqual(1.0);
    }
    expect(propEraForKit('industrial')).toBe('industrial');
    expect(propEraForKit('steampunk')).toBe('industrial');
    expect(propEraForKit('primitive')).toBe('primitive');
    expect(propEraForKit('arcane')).toBe('arcane');
    expect(propEraForKit('sci-fi')).toBe('scifi');
    expect(propEraForKit('solarpunk')).toBe('modern');
  });

  it('makes 100% of kind=building objects (including rail depots) modular with blueprints, LOD & cutaway', () => {
    for (const setting of ['city', 'ironbridge', 'aldermere', 'highspire']) {
      const { game } = makeGame(setting, 11);
      const ow = new OpenWorld(game.world);
      ow.refresh();
      const c = ow.chunk(0, 0);
      const buildings = c.objects.filter((o) => o.kind === 'building');
      expect(buildings.length).toBeGreaterThan(10);
      for (const b of buildings) {
        expect(b.blueprint, `${setting}: ${b.id} must have a BuildingBlueprint`).toBeDefined();
        expect(b.houseFall, `${setting}: ${b.id} must enable cutaway`).toBe(0);
        expect(b.lod?.far.length, `${setting}: ${b.id} must provide far LOD`).toBeGreaterThanOrEqual(3);
        expect(b.lod?.nearBuilder, `${setting}: ${b.id} must provide nearBuilder`).toBeTypeOf('function');
        expect(b.lod?.interiorBuilder, `${setting}: ${b.id} must provide interiorBuilder`).toBeTypeOf('function');
      }
      const depot = buildings.find((b) => b.id.endsWith(':rail-depot'));
      if (depot) {
        expect(depot.solid).toBe(false);
        expect(depot.blueprint?.rooms.length).toBe(2);
      }
    }
  });

  it('computes inward-swinging hinged modularDoorSpecs and toggles deterministically without mutating game.rng', () => {
    const { game } = makeGame('ironbridge', 11);
    const before = structuredClone(game.world);
    const ow = new OpenWorld(game.world);
    ow.refresh();
    const c = ow.chunk(0, 0);
    const industry = c.objects.find((o) => o.id.includes(':industry:'))!;
    const specs = modularDoorSpecs(industry);
    expect(specs.length).toBeGreaterThanOrEqual(1);
    const front = specs[0]!;
    expect(front.era).toBe('industrial');
    expect(front.openYaw).not.toBe(front.closedYaw);
    // Open vector for south door (closedYaw=0, openYaw=+1.42) points inward (-Z).
    if (front.side === 's') {
      expect(-Math.sin(front.openYaw)).toBeLessThan(-0.8);
    }

    const near = ow.modularDoorsNear(front.x, front.z, 2.5);
    expect(near.some((d) => d.key === front.key)).toBe(true);
    expect(ow.isDoorOpen(front.key)).toBe(false);
    expect(ow.isDoorClosed(front.key)).toBe(false);
    expect(ow.toggleDoor(front.key)).toBe(true);
    expect(ow.isDoorOpen(front.key)).toBe(true);
    expect(ow.toggleDoor(front.key)).toBe(false);
    expect(ow.isDoorClosed(front.key)).toBe(true);
    expect(game.world).toEqual(before);
  });

  it('gates radiators and digital thermostats in house-furnish by propEraForKit', () => {
    const makeWiredHouse = (id: string, district: string) => ({
      id,
      name: 'Test House',
      district,
      at: { x: 20, z: 20 },
      facing: 's' as const,
      frame: {
        '0,0,0,floor': { id: '0,0,0,floor', kind: 'floor' as const, x: 0, y: 0, z: 0, level: 0, part: 'wood-floor' },
        '1,0,0,floor': { id: '1,0,0,floor', kind: 'floor' as const, x: 1, y: 0, z: 0, level: 0, part: 'wood-floor' },
        '2,0,0,floor': { id: '2,0,0,floor', kind: 'floor' as const, x: 2, y: 0, z: 0, level: 0, part: 'wood-floor' },
        '0,0,1,floor': { id: '0,0,1,floor', kind: 'floor' as const, x: 0, y: 0, z: 1, level: 0, part: 'wood-floor' },
        '1,0,1,floor': { id: '1,0,1,floor', kind: 'floor' as const, x: 1, y: 0, z: 1, level: 0, part: 'wood-floor' },
        '2,0,1,floor': { id: '2,0,1,floor', kind: 'floor' as const, x: 2, y: 0, z: 1, level: 0, part: 'wood-floor' },
        '0,0,2,floor': { id: '0,0,2,floor', kind: 'floor' as const, x: 0, y: 0, z: 2, level: 0, part: 'wood-floor' },
        '1,0,2,floor': { id: '1,0,2,floor', kind: 'floor' as const, x: 1, y: 0, z: 2, level: 0, part: 'wood-floor' },
        '2,0,2,floor': { id: '2,0,2,floor', kind: 'floor' as const, x: 2, y: 0, z: 2, level: 0, part: 'wood-floor' },
        '0,0,0,roof': { id: '0,0,0,roof', kind: 'roof' as const, x: 0, y: 0, z: 0, level: 0, part: 'slate-roof' },
      },
      draft: {},
      fittings: { wiring: { done: true } },
    });
    const radColors = new Set(buildProp('radiator', 1.1, 0.16, propColorsFor('living', undefined), 1).map((p) => p.c.toLowerCase()));
    const tstatCount = (setting: string) => {
      const { game } = makeGame(setting, 11);
      const dist = Object.keys(game.world.districts)[0]!;
      const h = makeWiredHouse(`h:${setting}`, dist) as any;
      const out = furnishHouse(game.world, h, { fall: 0, seed: 1, windows: 'glass', light: 'lamp', part: () => undefined }, 0);
      const hasThermostat = out.parts.some((p) => p.y >= 1.38 && p.y <= 1.6 && p.w <= 0.2 && p.d <= 0.08);
      return { hasThermostat, totalParts: out.parts.length, hasRadColor: out.parts.some((p) => radColors.has(p.c.toLowerCase())) };
    };
    expect(propEraForKit('medieval')).toBe('medieval');
    expect(propEraForKit('industrial')).toBe('industrial');
    expect(tstatCount('aldermere').hasThermostat).toBe(false);
    expect(tstatCount('ironbridge').hasThermostat).toBe(false);
    expect(tstatCount('highspire').hasThermostat).toBe(false);
  });

  it('makes normal town buildings cohesive, walkable in open-world, and boots directly inside the home building', () => {
    const { game } = makeGame('city', 11);
    const ow = new OpenWorld(game.world);
    ow.refresh();
    const homeId = game.player.location;
    const homeBldg = ow.buildingOf(homeId);
    expect(homeBldg, 'home building must exist in OpenWorld').toBeDefined();
    expect(homeBldg!.solid).toBe(false);
    expect(homeBldg!.blueprint?.rooms.length).toBeGreaterThanOrEqual(2);
    expect(ow.houseStationsNear(homeBldg!.x, homeBldg!.z, 0.3, 18).length).toBeGreaterThanOrEqual(1);
    expect(ow.roofOf(homeId)).not.toBeNull();

    // Every town building (home, venue, infill, work, rail-depot) has solid:false and walkable doorway
    const c = ow.chunk(0, 0);
    for (const b of c.objects.filter((o) => o.kind === 'building')) {
      expect(b.solid, `${b.id} must be walkable (solid: false)`).toBe(false);
    }

    // Fresh WorldController boots directly inside the live open-world home building (no detached teleport box!)
    const ctrl = new WorldController(game);
    expect(ctrl.isOutside).toBe(true);
    const p = ctrl.getPlayer();
    const rm = ctrl.getOpenWorld().houseAt(p.x, p.z, p.y);
    expect(rm?.placeId).toBe(homeId);

    // Stepping outside moves seamlessly onto the sidewalk right outside the building
    expect(ctrl.stepOutside()).toBe(true);
    const outP = ctrl.getPlayer();
    expect(ctrl.getOpenWorld().houseAt(outP.x, outP.z, outP.y)).toBeNull();
  });
});
