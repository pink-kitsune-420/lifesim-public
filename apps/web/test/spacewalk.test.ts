import { describe, expect, it } from 'vitest';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  characterRigPaletteOf,
  hullOf,
  modsForSetting,
  suitOf,
  TANK,
  TETHER_M,
  voyageOf,
  worldPositionOf,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { interactablesNear } from '../src/lib/world/interactables';
import { handsFrom, REACH_M } from '../src/lib/world/open-space';
import { CHUNK_METRES, OpenWorld } from '../src/lib/world/open-world';
import { recordWorldPosition, WorldController } from '../src/lib/world/world-controller';

const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'farlight', DEFAULT_MODS, DEFAULT_MODS));
const SHIP = 'marigold';
const DT = 1 / 30;
type Input = Parameters<WorldController['step']>[1];
const run = (c: WorldController, seconds: number, input: Input, until: () => boolean = () => false) => {
  for (let i = 0; i < seconds * 30 && !until(); i++) c.step(DT, input);
};
/** Under way, in a suit, and out through the lock. */
function outside(marks: { fault: string; spot: number }[] = []) {
  const g = Game.create(content, 'farlight.marigold', { seed: 3, player: { name: 'Alex', pronouns: 'they', age: 25 } });
  expect(g.perform(g.options().find((o) => o.key.startsWith('spacecraft.course') && o.label.includes('Nacre'))!.key).ok).toBe(true);
  expect(voyageOf(g.world, SHIP)).not.toBeNull();
  g.give(g.player.id, 'vac-suit', 1);
  g.emit('spacecraft.hull', { ship: SHIP, marks: marks.map((m, i) => ({ id: `m${i}`, ...m })) });
  const ctrl = new WorldController(g);
  ctrl.stepOutside();
  run(ctrl, 0.1, {});
  return { g, ctrl };
}
const home = (c: WorldController) => c.getDoorHome()!;

describe('out in open space', () => {
  it('has nothing under foot there, and decks but no meadow on the station', () => {
    const { g, ctrl } = outside();
    const p = ctrl.getPlayer();
    const here = ctrl.getOpenWorld().chunkAt(p.x, p.z);
    expect(here.deck).toEqual([]);
    expect(here.ground).toEqual([]);
    const docked = Game.create(content, 'farlight.marigold', { seed: 3, player: { name: 'Alex', pronouns: 'they', age: 25 } });
    const station = new OpenWorld(docked.world).chunk(0, 0);
    expect(station.deck!.length).toBeGreaterThan(0);
    expect(station.ground.filter((s) => s.w >= CHUNK_METRES && s.d >= CHUNK_METRES)).toEqual([]);
    expect(g.player.location).toBe(SHIP);
  });

  it('keeps you going the way you pushed until you brake', () => {
    const { ctrl } = outside();
    expect(ctrl.weightless).toBe(true);
    run(ctrl, 2, { moveX: 0, moveZ: -1 });
    const [a, v] = [ctrl.getPlayer().z, ctrl.loose.speed];
    expect(v).toBeGreaterThan(0.3);
    run(ctrl, 2, {});
    expect(ctrl.getPlayer().z).toBeLessThan(a - v);
    expect(ctrl.loose.speed).toBeCloseTo(v, 2);
    run(ctrl, 6, { steady: true });
    expect(ctrl.loose.speed).toBeLessThan(0.01);
    const y = ctrl.getPlayer().y;
    run(ctrl, 2, { rise: 1 });
    expect(ctrl.getPlayer().y).toBeGreaterThan(y + 0.4);
  });

  it('never goes through the hull, from any side', () => {
    for (const push of [
      { moveX: 0, moveZ: 1 },
      { moveX: 0.3, moveZ: 1, rise: 1 },
      { moveX: 0.6, moveZ: 0.6, rise: -1 },
    ]) {
      const { ctrl } = outside();
      const open = ctrl.getOpenWorld();
      for (let i = 0; i < 40; i++) {
        run(ctrl, 0.5, push);
        const p = ctrl.getPlayer();
        expect(open.blocked(p.x, p.z, 0.1, p.y, 'float'), JSON.stringify(push)).toBe(false);
      }
    }
  });

  it('is held by the line, goes further off it, and reels in from behind the ship', () => {
    const { ctrl } = outside();
    run(ctrl, 60, { moveX: 0.1, moveZ: -1 }, () => {
      expect(home(ctrl)).toBeLessThan(TETHER_M + 0.6);
      return false;
    });
    expect(home(ctrl)).toBeGreaterThan(TETHER_M - 2);
    ctrl.setLine(false);
    run(ctrl, 15, { moveX: 0, moveZ: -1 });
    expect(home(ctrl)).toBeGreaterThan(TETHER_M + 3);

    const { ctrl: c } = outside([{ fault: 'pitted-plate', spot: 3 }]);
    c.goBeside('m0');
    expect(c.getOutThere()[0]!.far).toBeLessThan(REACH_M);
    run(c, 0.1, {});
    expect(c.reelIn()).toBe(true);
    run(c, 90, {}, () => home(c) < 2);
    expect(home(c)).toBeLessThan(2);
  });

  it('can be reached and mended wherever on the hull it is', () => {
    for (let spot = 0; spot < 6; spot++) {
      const { g, ctrl } = outside([{ fault: 'sprung-panel', spot }]);
      expect(interactablesNear(g, ctrl, true).filter((i) => i.kind === 'adrift' && i.verb === 'Mend')).toHaveLength(1);
      ctrl.goBeside('m0');
      expect(handsFrom(ctrl.getPlayer(), ctrl.getOutThere()[0]!), `${spot}`).toBeLessThanOrEqual(REACH_M);
      run(ctrl, 0.1, {});
      const i = interactablesNear(g, ctrl).find((q) => q.kind === 'adrift' && q.verb === 'Mend')!;
      expect(i, `${spot}`).toMatchObject({ label: 'A sprung panel', blocked: null });
      ctrl.noteBeside(i.beside!);
      recordWorldPosition(g);
      expect(g.perform(i.target!)).toMatchObject({ ok: true });
      expect(hullOf(g.world, SHIP)).toHaveLength(0);
      expect(Game.replay(content, g.log).world).toEqual(g.world);
    }
  });

  it('saves where you hang, what is left of the air, and whether you are on the line', () => {
    const { g, ctrl } = outside();
    run(ctrl, 20, { moveX: 0.4, moveZ: -0.6, rise: 0.4 });
    ctrl.setLine(false);
    recordWorldPosition(g);
    expect(worldPositionOf(g.world)).toMatchObject({ room: null, loose: true });
    const was = ctrl.getPlayer();
    const left = suitOf(g, g.player.id)!.minutes!;
    expect(left).toBeLessThan(TANK);
    const back = new WorldController(Game.load(content, g.save()).game);
    run(back, DT, {});
    const now = back.getPlayer();
    expect(back.weightless).toBe(true);
    expect(back.loose.line).toBe(false);
    expect(Math.hypot(now.x - was.x, now.y - was.y, now.z - was.z)).toBeLessThan(0.1);
    expect(back.airLeft).toBeCloseTo(left, 0);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('goes back in at the lock', () => {
    const { g, ctrl } = outside();
    const lock = interactablesNear(g, ctrl).find((i) => i.kind === 'door');
    expect(lock).toMatchObject({ label: 'The lock', blocked: null });
  });

  it('puts the suit on out there, over whatever they wear, and takes it off again', () => {
    const { g, ctrl } = outside();
    recordWorldPosition(g);
    const look = () => characterRigPaletteOf(g, g.player.id);
    expect(look().garb).toMatchObject({ head: { kind: 'bubble' }, gloves: expect.any(String), pack: expect.any(Object) });
    ctrl.goInside();
    recordWorldPosition(g);
    expect(look().garb?.head?.kind).not.toBe('bubble');
  });
});
