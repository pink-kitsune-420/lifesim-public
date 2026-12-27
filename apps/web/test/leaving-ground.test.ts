import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, flightOf, jumpOf, worldPositionOf, type FlightSource } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { recordWorldPosition, WorldController } from '../src/lib/world/world-controller';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const newGame = (look?: Record<string, string>, from = content) => {
  const game = Game.create(from, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } });
  if (look) game.setFlag(game.player.id, 'visualLook', look);
  return game;
};
const WINGS = { wingPairs: '1' };
const outside = (game: Game) => {
  const ctrl = new WorldController(game);
  expect(ctrl.stepOutside()).toBe(true);
  return ctrl;
};
type Input = Parameters<WorldController['step']>[1];
const run = (ctrl: WorldController, seconds: number, input: Input = {}, each?: () => void) => {
  for (let t = 0; t < seconds; t += 1 / 30) {
    ctrl.step(1 / 30, input);
    each?.();
  }
};
const up = (ctrl: WorldController) => ctrl.getPlayer().y - ctrl.groundAt(ctrl.getPlayer().x, ctrl.getPlayer().z);
const takeOff = (ctrl: WorldController, height: number) => {
  ctrl.step(1 / 30, { fly: true });
  expect(ctrl.flying).toBe(true);
  for (let i = 0; i < 600 && up(ctrl) < height; i++) ctrl.step(1 / 30, { rise: 1 });
};
/** Put a flyer straight above a spot, high enough to be clear of everything. */
const flyTo = (ctrl: WorldController, x: number, z: number) => {
  for (let i = 0; i < 4000; i++) {
    const me = ctrl.getPlayer();
    const [dx, dz] = [x - me.x, z - me.z];
    const far = Math.hypot(dx, dz);
    if (far < 0.4) break;
    ctrl.step(1 / 30, { moveX: dx / far, moveZ: dz / far, sprint: far > 25, rise: up(ctrl) < 38 ? 1 : 0 });
  }
  run(ctrl, 3);
};

describe('who can jump and fly', () => {
  it('jumping depends on the body, energy and injuries', () => {
    const game = newGame();
    const who = game.player.id;
    expect(jumpOf(game, who).metres).toBeGreaterThan(0.4);
    expect(jumpOf(newGame({ lowerBody: 'aquatic-fin' }), who).reason).toMatch(/jump/);
    const hurt = newGame();
    hurt.addCondition(who, 'scraped', 1);
    hurt.setFlag(who, 'health', { sprain: { sev: 2, until: hurt.world.time + 1000 } });
    expect(jumpOf(hurt, who).reason).toMatch(/sprained/);
    game.addStats(who, { 'need.energy': -100 });
    expect(jumpOf(game, who).reason).toMatch(/tired/i);
  });

  it('flying takes wings, or something else that lifts you', () => {
    expect(flightOf(newGame(), 'player')).toBeNull();
    const game = newGame(WINGS);
    expect(flightOf(game, game.player.id)).toMatchObject({ source: { id: 'wings' }, reason: null });
    game.addStats(game.player.id, { 'need.energy': -100 });
    expect(flightOf(game, game.player.id)?.reason).toMatch(/tired/);

    const broom = {
      id: 'broom-test',
      name: 'Broom',
      version: '1.0.0',
      requires: { 'core-life': '*' },
      setup: (api) => void api.registry<FlightSource>('flight-sources').add({ id: 'broom', label: 'Broom', motion: 'gliding', lifts: () => true }),
    } satisfies (typeof BUNDLED_MODS)[number];
    const magic = loadMods([...BUNDLED_MODS, broom], [...DEFAULT_MODS, 'broom-test']).content;
    const rider = newGame(undefined, magic);
    expect(flightOf(rider, rider.player.id)).toMatchObject({ source: { label: 'Broom' }, reason: null });
  });

  it('offers flying as a way to travel only to those who can', () => {
    const ways = (game: Game) => game.options(game.player.id, { action: 'core-life.travel' }).filter((o) => /fly/i.test(o.key));
    expect(ways(newGame())).toEqual([]);
    expect(ways(newGame(WINGS)).length).toBeGreaterThan(0);
  });
});

describe('leaving the ground', () => {
  it('jumps to its height and comes back down, indoors and out', () => {
    const game = newGame();
    for (const ctrl of [new WorldController(game), outside(game)]) {
      run(ctrl, 0.2);
      const base = up(ctrl);
      let top = base;
      ctrl.step(1 / 60, { jump: true });
      expect(ctrl.aloft).toBe(true);
      run(ctrl, 1.5, {}, () => (top = Math.max(top, up(ctrl))));
      expect(top - base).toBeGreaterThan(jumpOf(game, game.player.id).metres * 0.75);
      expect(top - base).toBeLessThan(jumpOf(game, game.player.id).metres * 1.1);
      expect(ctrl.aloft).toBe(false);
      expect(up(ctrl)).toBeCloseTo(base, 3);
      expect(ctrl.getPlayer().motion).toBeUndefined();
    }
  });

  it("doesn't let someone without the ability fly, or anyone take off indoors", () => {
    const ctrl = outside(newGame());
    ctrl.step(1 / 30, { jump: true });
    ctrl.step(1 / 30, { jump: true });
    ctrl.step(1 / 30, { fly: true });
    expect(ctrl.flying).toBe(false);
    const inside = new WorldController(newGame(WINGS));
    inside.step(1 / 30, { fly: true });
    expect(inside.flying).toBe(false);
    expect(inside.takeNotice()).toMatch(/room to fly/);
    expect(inside.takeNotice()).toBeNull();
  });

  it('flies over houses, lands on a roof, and drops off its edge to the street', () => {
    const ctrl = outside(newGame(WINGS));
    const open = ctrl.getOpenWorld();
    const me = ctrl.getPlayer();
    const house = open
      .near(me.x, me.z, 60)
      .flatMap((c) => c.objects)
      .filter((o) => o.kind === 'building' && o.h < 30)
      .sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0]!;
    expect(open.topOver(house.x, house.z, 0.3)).toBeGreaterThan(2);
    takeOff(ctrl, 38);
    flyTo(ctrl, house.x, house.z);
    ctrl.step(1 / 30, { fly: true });
    run(ctrl, 14);
    expect(ctrl.aloft).toBe(false);
    expect(up(ctrl)).toBeGreaterThan(2);
    const roof = up(ctrl);
    // Saved and looked at again, they are still up there.
    const spot = { ...ctrl.getPlayer() };
    ctrl.step(1 / 30, {});
    expect(Math.hypot(ctrl.getPlayer().x - spot.x, ctrl.getPlayer().z - spot.z)).toBeLessThan(0.01);
    expect(up(ctrl)).toBeCloseTo(roof, 2);
    run(ctrl, 12, { moveX: 1 });
    run(ctrl, 8);
    expect(ctrl.aloft).toBe(false);
    expect(Math.abs(ctrl.getPlayer().x - house.x)).toBeGreaterThan(house.w / 2);
    expect(open.blocked(ctrl.getPlayer().x, ctrl.getPlayer().z, 0.3, ctrl.getPlayer().y)).toBe(false);
  });

  it('is saved, replayed and paid for', () => {
    const game = newGame(WINGS);
    const ctrl = outside(game);
    ctrl.setClock(1, true);
    const energy = game.stat(game.player.id, 'need.energy');
    takeOff(ctrl, 12);
    run(ctrl, 20, { moveX: 1 });
    expect(ctrl.legSoFar('fly').min).toBeGreaterThan(15);
    recordWorldPosition(game);
    expect(worldPositionOf(game.world)).toMatchObject({ flying: true });
    expect(worldPositionOf(game.world)!.up).toBeGreaterThan(8);
    expect(game.stat(game.player.id, 'need.energy')).toBeLessThan(energy);
    expect(ctrl.legSoFar('fly').min).toBe(0);

    expect(Game.replay(content, game.log).world).toEqual(game.world);
    const later = Game.load(content, game.save()).game;
    const again = new WorldController(later);
    expect(again.flying).toBe(true);
    expect(up(again)).toBeCloseTo(worldPositionOf(game.world)!.up!, 1);
    again.step(1 / 30, {});
    expect(again.flying).toBe(true);
  });

  it('comes down when too tired to stay up', () => {
    const game = newGame(WINGS);
    const ctrl = outside(game);
    ctrl.setClock(30, true);
    takeOff(ctrl, 6);
    let said: string | null = null;
    run(ctrl, 60, {}, () => (said ??= ctrl.takeNotice()));
    expect(said).toMatch(/tired/);
    expect(ctrl.aloft).toBe(false);
  });
});
