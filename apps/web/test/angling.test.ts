import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, FISH, lineOf, modsForSetting, ROD, waterHere } from '@lifesim/bundled';
import { Angler, castSpot, FishPlay, STRIKE_S } from '../src/lib/world/angling';
import { interactablesNear } from '../src/lib/world/interactables';
import { caughtFish } from '../src/lib/world/small-creatures';
import { WorldController } from '../src/lib/world/world-controller';

const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const content = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS)).content;
const start = () => Game.create(content, 'aldermere.cottage', { seed: 11, player });
// The town is the same in another life with the same seed.
const open = new WorldController(start()).getOpenWorld();
const door = open.doorOf('withybrook.green')!;
const water = open.waterNear(door.x, door.z, 'swim', 80)!;
function bank(): { x: number; z: number } {
  for (let a = 0; a < 16; a++)
    for (const d of [1.2, 2, 3]) {
      const p = { x: water.x + Math.sin((a * Math.PI) / 8) * d, z: water.z + Math.cos((a * Math.PI) / 8) * d };
      if (open.depthAt(p.x, p.z) <= 0 && !open.blocked(p.x, p.z, 0.3) && castSpot(open, { ...p, yawRad: 0 })) return p;
    }
  throw new Error('no bank');
}
const stand = (p: { x: number; z: number }, rod = true) => {
  const g = start();
  if (rod) g.give(g.player.id, ROD, 1);
  g.emit('world.position', { place: g.player.location, room: null, ...p, yaw: 0 });
  const ctrl = new WorldController(g);
  ctrl.step(1 / 30, {});
  return { g, ctrl };
};
const fishing = (g: Game, ctrl: WorldController, all = false) => interactablesNear(g, ctrl, all).filter((i) => i.kind === 'fish');

describe('fishing in the world', () => {
  it('is offered at the water with a rod, and the game agrees which water it is', () => {
    const { g, ctrl } = stand(bank());
    const [spot] = fishing(g, ctrl);
    expect(spot).toMatchObject({ verb: 'Fish', target: 'fishing.cast||', cast: { kind: 'lake' } });
    ctrl.noteBeside(spot!.beside!);
    g.emit('world.position', { place: g.player.location, room: null, ...bank(), yaw: 0, beside: spot!.beside! });
    expect(waterHere(g, g.player.id)).toMatchObject({ kind: 'lake', depth: expect.closeTo(spot!.cast!.depth, 0) });
    expect(fishing(...(Object.values(stand(bank(), false)) as [Game, WorldController]))).toEqual([]);
    expect(fishing(...(Object.values(stand({ x: door.x, z: door.z - 60 })) as [Game, WorldController]))).toEqual([]);
  });

  it('is offered from a boat at rest, and not while it moves', () => {
    const { g, ctrl } = stand(bank());
    const boat = ctrl.getLooseThings().find((t) => t.spec?.by === 'boat')!;
    // From the jetty, the boat beside you comes before the water all round.
    const pier = stand({ x: boat.x - 1.4, z: boat.z });
    const near = interactablesNear(pier.g, pier.ctrl);
    expect(near.map((i) => i.kind)).toEqual(expect.arrayContaining(['vehicle', 'fish']));
    expect(near[0]!.kind).toBe('vehicle');
    expect(ctrl.mount(boat.spec!, boat)).toBe(true);
    ctrl.step(1 / 30, {});
    expect(fishing(g, ctrl)).toHaveLength(1);
    ctrl.castLine(fishing(g, ctrl)[0]!.cast!);
    ctrl.step(1 / 30, {});
    expect(ctrl.getTackle()!.tackle.float).toBeTruthy();
    expect(ctrl.getPlayer().motion).toBe('fishing-afloat');
    expect(ctrl.angling!.left).toBe(false);
    ctrl.step(1 / 30, { moveZ: 1 });
    expect(ctrl.angling!.left).toBe(true);
    ctrl.angling = null;
    ctrl.getRide()!.state.speed = 2;
    expect(fishing(g, ctrl)).toEqual([]);
  });

  it('is played in choices where nothing is walked', () => {
    const { g, ctrl } = stand(bank());
    expect(fishing(g, ctrl, true)).toHaveLength(1);
    g.emit('fishing.line', {
      line: { who: g.player.id, place: g.player.location, phase: 'reel', fish: 'perch', kg: 0.4, at: g.world.time, out: 0.5, strain: 0.2, turn: 0 },
    });
    expect(lineOf(g, g.player.id)).not.toBeNull();
    const verbs = fishing(g, ctrl, true).map((i) => i.verb);
    expect(verbs).toHaveLength(4);
    expect(fishing(g, ctrl)).toEqual([]);
    for (const i of fishing(g, ctrl, true)) expect(g.options().some((o) => o.key === i.target)).toBe(true);
  });

  it('holds still while the line is in, and turns side-on to show the catch', () => {
    const { ctrl, g } = stand(bank());
    const { cast } = fishing(g, ctrl)[0]!;
    ctrl.castLine(cast!);
    const yaw = ctrl.getPlayer().yawRad;
    expect(yaw).toBeCloseTo(Math.atan2(cast!.x - bank().x, cast!.z - bank().z));
    for (let i = 0; i < 30; i++) ctrl.step(1 / 30, {});
    expect(ctrl.getPlayer().motion).toBe('fishing');
    ctrl.angling!.show(FISH[0]!, 0.6);
    for (const fps of [30]) for (let i = 0; i < fps; i++) ctrl.step(1 / fps, {});
    expect(ctrl.getPlayer().yawRad - yaw).toBeGreaterThan(1.3);
    expect(ctrl.getPlayer().yawRad - yaw).toBeLessThan(2.1);
    expect(ctrl.getCreatures().some((c) => c.id === 'caught')).toBe(true);
    ctrl.angling = null;
    ctrl.step(1 / 30, {});
    expect(ctrl.getPlayer().motion).toBeUndefined();
  });

  it('can be won by care and lost by haste, whatever is on the line', () => {
    const play = (fight: number, seed: number, hold: (p: FishPlay) => boolean, skill = 5) => {
      const p = new FishPlay(fight, skill, seed);
      let t = 0;
      for (; !p.end && t < 120; t += 1 / 30) {
        p.holding = hold(p);
        p.step(1 / 30);
      }
      return { end: p.end, t };
    };
    const tries = (fight: number, skill: number) =>
      Array.from({ length: 40 }, (_, i) => play(fight, i * 31, (p) => p.strain < (p.running ? 0.3 : 0.8), skill));
    const landed = (all: { end: string | null }[]) => all.filter((r) => r.end === 'landed').length / all.length;
    for (const f of FISH) {
      // The hardest there is wants practice; anything else only wants care.
      const hardest = f.fight >= 1;
      const careful = tries(f.fight, hardest ? 80 : 5);
      expect(landed(careful), f.id).toBeGreaterThanOrEqual(0.85);
      if (hardest) expect(landed(tries(f.fight, 5)), f.id).toBeGreaterThan(0.2);
      expect(Math.max(...careful.map((r) => r.t)), f.id).toBeLessThan(hardest ? 120 : 60);
    }
    expect(Array.from({ length: 10 }, (_, i) => play(0.85, i * 17, () => true).end).filter((e) => e === 'snapped').length).toBeGreaterThan(7);
    expect(play(0.5, 3, () => false).end).toBe('slipped');
    const late = new Angler({ x: 0, z: 5, depth: 2, kind: 'lake' }, { x: 0, z: 0 });
    late.phase = 'bite';
    late.step(STRIKE_S + 0.1);
    expect(late.missed).toBe(true);
  });

  it('draws every fish at a size that grows with its weight', () => {
    for (const f of FISH) {
      const [small, big] = f.kg.map((kg) => caughtFish(f.look, kg));
      expect(small!.long, f.id).toBeLessThan(big!.long + 1e-9);
      expect(big!.long, f.id).toBeLessThanOrEqual(1.25);
      expect(big!.shape.tubes.length, f.id).toBeGreaterThan(0);
    }
  });
});
