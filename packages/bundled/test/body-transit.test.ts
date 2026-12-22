import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  activeSubstancesOf,
  takeSubstance,
  DEFAULT_MODS,
  configureDigestion,
  digestionOf,
  ingestPortion,
  storedMass,
  portionMass,
  useBathroom,
  chargeOrgans,
  drinkWater,
  characterRigPaletteOf,
  type DigestiveState,
} from '../src';
const { content } = loadMods(
  BUNDLED_MODS,
  DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
);
const start = () => Game.create(content, 'city.new-in-town', { seed: 77, player: { name: 'Avery', pronouns: 'they', age: 25 } });
const meal = { water: 250, solids: 180, fiber: 15 };
function balance(s: DigestiveState) {
  expect(storedMass(s) + s.recovered + s.absorbed + s.discharged).toBeCloseTo(s.ingested, 6);
  const sources = [s.bus, ...Object.values(s.cells)];
  expect(sources.reduce((n, p) => n + p.wh, 0) + s.spentWh).toBeCloseTo(
    sources.reduce((n, p) => n + p.capacity, 0) + s.externalWh + s.recoveredWh,
    6,
  );
  for (const cell of sources) expect(cell.wh >= 0 && cell.wh <= cell.capacity).toBe(true);
}
describe('optional digestive transit', () => {
  it('leaves unconfigured characters and game events alone', () => {
    const g = start(),
      id = g.player.id;
    const n = g.log.length;
    ingestPortion(g, id, meal);
    expect(g.log.length).toBe(n);
    expect(digestionOf(g, id)).toBeUndefined();
    expect(characterRigPaletteOf(g, id).digestiveFill).toBeUndefined();
  });
  it('moves a real drink through the live character and restores its state on replay', () => {
    const g = start(),
      id = g.player.id;
    configureDigestion(g, id, { enabled: true });
    drinkWater(g, id);
    expect(digestionOf(g, id)!.mouth.water).toBe(250);
    g.advance(1);
    expect(digestionOf(g, id)!.esophagus.water).toBe(250);
    g.advance(1);
    expect(characterRigPaletteOf(g, id).digestiveFill!.stomachFill01).toBeCloseTo(250 / 850);
    g.advance(120);
    expect(digestionOf(g, id)!.bladder).toBeGreaterThan(0);
    useBathroom(g, id);
    const s = digestionOf(g, id)!;
    expect(s.bladder).toBe(0);
    balance(s);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
    expect(digestionOf(Game.load(content, g.save()).game, id)).toEqual(s);
  });
  it('uses character defaults only on activation, pauses, and does not recharge when rerouted', () => {
    const g = start(),
      id = g.player.id;
    g.setFlag(id, 'visualLook', { speciesModel: 'synthetic-android' });
    configureDigestion(g, id, { enabled: true, gas: true });
    expect(digestionOf(g, id)!.synthetic).toBe(true);
    expect(digestionOf(g, id)!.gas).toBe(false);
    configureDigestion(g, id, { wiring: { stomach: 'cell' } });
    ingestPortion(g, id, meal);
    g.advance(30);
    const s = digestionOf(g, id)!;
    expect(s.bus.wh).toBeLessThan(480);
    expect(s.cells.stomach.wh).toBeLessThan(12);
    configureDigestion(g, id, { enabled: false, wiring: { stomach: 'bus' } });
    g.advance(75);
    configureDigestion(g, id, { enabled: true, wiring: { stomach: 'cell' } });
    expect(digestionOf(g, id)!.cells).toEqual(s.cells);
    expect(digestionOf(g, id)!.bus).toEqual(s.bus);
    chargeOrgans(g, id);
    balance(digestionOf(g, id)!);
  });
  it('accelerates powered transit, recovers material and runs the recycler independently', () => {
    const a = start(),
      b = start(),
      id = a.player.id;
    configureDigestion(a, id, { enabled: true });
    configureDigestion(b, id, { enabled: true, wiring: { stomach: 'bus', intestine: 'bus', recycler: 'cell' } });
    for (const g of [a, b]) {
      ingestPortion(g, id, meal);
      g.advance(60);
    }
    const x = digestionOf(a, id)!,
      y = digestionOf(b, id)!;
    expect(portionMass(y.stomach)).toBeLessThan(portionMass(x.stomach));
    expect(y.recovered).toBeGreaterThan(x.recovered);
    expect(y.bladder + y.bowel).toBeLessThan(1e-6);
    expect(x.bladder).toBeGreaterThan(1);
    expect(y.cells.recycler.wh).toBeLessThan(24);
    balance(x);
    balance(y);
  });
  it('advances consistently across clock jumps and requires separate gas opt-in', () => {
    const a = start(),
      b = start(),
      id = a.player.id;
    for (const g of [a, b]) {
      configureDigestion(g, id, { enabled: true, gas: true });
      ingestPortion(g, id, meal);
    }
    for (let i = 0; i < 24; i++) {
      a.advance(30);
      digestionOf(a, id);
    }
    b.advance(720);
    const s = digestionOf(b, id)!;
    expect(s).toEqual(digestionOf(a, id));
    expect(s.vents).toBeGreaterThan(0);
    balance(s);
    configureDigestion(a, id, { gas: false });
    expect(digestionOf(a, id)!.gasMass).toBe(0);
    balance(digestionOf(a, id)!);
  });
  it('preserves legacy kinetics and keeps delayed doses until they can peak', () => {
    const legacy = start(),
      g = start(),
      id = g.player.id;
    configureDigestion(g, id, { enabled: true });
    ingestPortion(g, id, meal);
    for (const game of [legacy, g]) {
      takeSubstance(game, id, 'sub.caffeine');
      game.advance(12);
    }
    expect(activeSubstancesOf(legacy, id).length).toBe(1);
    expect(activeSubstancesOf(g, id).length).toBe(0);
    g.advance(49);
    expect(activeSubstancesOf(g, id)[0]?.stage).toBe('peaking');
    g.advance(300);
    expect(activeSubstancesOf(g, id)[0]?.level).toBeCloseTo(0.5, 2);
  });
});

it('suspends transit on direct appearance events even in the same minute, without retroactive digestion', () => {
  const g = start(),
    id = g.player.id;
  configureDigestion(g, id, { enabled: true });
  ingestPortion(g, id, meal);
  g.setFlag(id, 'visualLook', { speciesModel: 'skeleton' });
  expect.soft(digestionOf(g, id)?.enabled).toBe(false);
  ingestPortion(g, id, meal);
  g.advance(75);
  g.setFlag(id, 'visualLook', { speciesModel: 'human' });
  const state = digestionOf(g, id)!;
  expect.soft(state.enabled).toBe(false);
  expect.soft(state.mouth).toEqual(meal);
  configureDigestion(g, id, { enabled: true });
  g.advance(1);
  expect.soft(digestionOf(g, id)?.esophagus).toEqual(meal);
  expect(Game.replay(content, g.log).world).toEqual(g.world);
});
it('rejects malformed transit quantities and flags before they reach simulation arithmetic', () => {
  const g = start(),
    id = g.player.id;
  configureDigestion(g, id, { enabled: true });
  const good = digestionOf(g, id)!;
  for (const bad of [
    { enabled: 'false' },
    { bowel: -1 },
    { absorbed: null },
    { synthetic: 1 },
    { spentWh: '0' },
    { gasMass: -2 },
    { mouth: { water: -5, fiber: 0, solids: 5 } },
  ]) {
    g.setFlag(id, 'bodyTransitV1', { ...good, ...bad } as never);
    expect.soft(digestionOf(g, id) === undefined).toBe(true);
  }
});
