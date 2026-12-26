import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUILDING_BLUEPRINTS,
  BUNDLED_MODS,
  DEFAULT_MODS,
  HOUSE_PARTS,
  modsForSetting,
  newHouse,
  settleHouse,
  sitesOf,
  type House,
} from '@lifesim/bundled';
import { furnishHouse } from '../src/lib/world/house-furnish';
import { frameParts } from '../src/lib/world/house-parts';
import { siteMachineParts } from '../src/lib/world/machine-parts';

const CITY = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };

const makeGame = () => {
  const g = Game.create(CITY, 'city.new-in-town', {
    seed: 11,
    player,
    options: { 'power.cuts': 'never', 'water.trouble': 'never', 'gas.cuts': 'never', 'building.cost': 'free' },
  });
  g.advance(30);
  return g;
};

describe('all building classes & tower crane rendering', () => {
  it('renders curtain-wall skyscrapers, battlement castles, sawtooth factories, and a tall lattice tower crane', () => {
    const g = makeGame();
    const partsById = new Map(HOUSE_PARTS.map((p) => [p.id, p]));
    const look = { part: (id?: string) => partsById.get(id ?? ''), fall: 0, windows: 'glass' as const, light: null, seed: 1 };

    const towerDraft = BUILDING_BLUEPRINTS.find((b) => b.id === 'bp.skyscraper')!.build(g);
    const towerParts = frameParts(towerDraft.frame, {}, { ...look, fittings: {} });
    expect(Math.max(...towerParts.map((p) => p.y + p.h))).toBeGreaterThan(17);
    expect(towerParts.some((p) => p.c === '#2e3842')).toBe(true); // anodized curtain-wall mullions

    const castleDraft = BUILDING_BLUEPRINTS.find((b) => b.id === 'bp.castle')!.build(g);
    const castleParts = frameParts(castleDraft.frame, {}, { ...look, fittings: { chimney: { part: 'chimney.stone', done: true } } });
    expect(castleParts.some((p) => p.c === '#9e988d' && p.h === 0.54)).toBe(true); // crenellated merlons

    const factoryDraft = BUILDING_BLUEPRINTS.find((b) => b.id === 'bp.factory')!.build(g);
    const factoryParts = frameParts(factoryDraft.frame, {}, { ...look, fittings: { chimney: { part: 'chimney.flue', done: true } } });
    expect(factoryParts.some((p) => p.s === 'gable' && p.c === '#5c666e')).toBe(true); // sawtooth truss roof
    expect(factoryParts.some((p) => p.c === '#a5cde0')).toBe(true); // clerestory glazing ribbon

    const craneParts = siteMachineParts('tower-crane');
    expect(Math.max(...craneParts.map((p) => p.y + p.h))).toBeGreaterThan(22);
    expect(craneParts.some((p) => p.c === '#9d9fa2')).toBe(true); // concrete counterweight blocks
  });

  it('keeps wilderness sitesOf() unchanged when a player-built power station comes online', () => {
    const g = makeGame();
    const before = sitesOf(g.world).map((s) => s.id);
    const bp = BUILDING_BLUEPRINTS.find((b) => b.id === 'bp.power-plant')!;
    const h: House = newHouse(g, g.player.id, { x: 100, z: 100, district: 'oldtown' }, bp.build(g));
    h.frame = { ...h.draft };
    h.draft = {};
    h.fittings = Object.fromEntries(Object.entries(h.fittings ?? {}).map(([k, v]) => [k, { ...v!, done: true }]));
    g.emit('building.house', { house: h });
    settleHouse(g, h.id);
    expect(sitesOf(g.world).map((s) => s.id)).toEqual(before);
  });

  it('furnishes castle and factory workshop rooms without roomTheme crashing', () => {
    const partsById = new Map(HOUSE_PARTS.map((p) => [p.id, p]));
    const look = { part: (id?: string) => partsById.get(id ?? ''), fall: 0, windows: 'glass' as const, light: null, seed: 1 };

    const gCity = makeGame();
    const factory = newHouse(
      gCity,
      gCity.player.id,
      { x: 80, z: 80, district: 'oldtown' },
      BUILDING_BLUEPRINTS.find((b) => b.id === 'bp.factory')!.build(gCity),
    );
    factory.frame = { ...factory.draft };
    factory.draft = {};
    const fFurn = furnishHouse(gCity.world, factory, { ...look, fittings: {} }, 0);
    expect(fFurn.rooms.some((r) => r.kind === 'workshop')).toBe(true);

    const medContent = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS)).content;
    const gMed = Game.create(medContent, 'aldermere.cottage', { seed: 11, player });
    const castle = newHouse(
      gMed,
      gMed.player.id,
      { x: 80, z: 80, district: 'withybrook' },
      BUILDING_BLUEPRINTS.find((b) => b.id === 'bp.castle')!.build(gMed),
    );
    castle.frame = { ...castle.draft };
    castle.draft = {};
    const cFurn = furnishHouse(gMed.world, castle, { ...look, fittings: {} }, 0);
    expect(cFurn.rooms.some((r) => r.kind === 'workshop')).toBe(true);
  });
});
