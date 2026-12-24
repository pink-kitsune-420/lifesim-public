import { describe, expect, it } from 'vitest';
import { animalsOf, BUNDLED_MODS, DEFAULT_MODS, modsForSetting, riddenBy, takeMount, worldPositionOf, type Animal } from '@lifesim/bundled';
import { Game, loadMods, type SaveFile } from '@lifesim/engine';
import { animalShape, coatNear, splitAtNeck, STILL, strideOf, tack } from '../src/lib/world/animal-body';
import { interactablesNear } from '../src/lib/world/interactables';
import { smallShape } from '../src/lib/world/small-creatures';
import { mountSpec } from '../src/lib/world/street-things';
import { recordWorldPosition, WorldController } from '../src/lib/world/world-controller';

const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS));
const newGame = () => {
  const g = Game.create(content, 'aldermere.cottage', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } });
  while (g.world.time % 1440 < 12 * 60) g.advance(15);
  return g;
};
const reload = (g: Game) => Game.load(content, JSON.parse(JSON.stringify(g.save())) as SaveFile).game;
const all = (g: Game) => Object.values(animalsOf(g.world));
const own = (g: Game, a: Animal, more: Partial<Animal> = {}) =>
  g.emit('animals.set', { animal: { ...a, owner: g.player.id, bonds: { [g.player.id]: { v: 60, day: 0, today: 0 } }, ...more } });
const run = (ctrl: WorldController, seconds: number, input = {}) => {
  for (let t = 0; t < seconds; t += 0.05) ctrl.step(0.05, input);
};
/** Out of doors, a little way from a place. */
const outBy = (g: Game, placeId: string, dx = 0, dz = 8) => {
  const ctrl = new WorldController(g);
  ctrl.stepOutside();
  const d = ctrl.getOpenWorld().doorOf(placeId)!;
  ctrl.goTo(d.x + dx, d.z + dz);
  run(ctrl, 0.2);
  return ctrl;
};

describe('animals around you', () => {
  it('keeps the herd in its pasture, clear of buildings, in the same spots in every view', () => {
    const g = newGame();
    const herd = outBy(g, 'withybrook.farm');
    const seen = herd.getAnimals();
    expect(seen.length).toBeGreaterThanOrEqual(7);
    for (const a of seen) expect(herd.getOpenWorld().blocked(a.x, a.z, 0.2), a.name).toBe(false);
    const again = outBy(reload(g), 'withybrook.farm').getAnimals();
    for (const a of seen.filter((s) => s.d > 1)) {
      const b = again.find((q) => q.id === a.id)!;
      expect(Math.hypot(a.x - b.x, a.z - b.z), a.name).toBeLessThan(0.5);
    }
  });

  it('lets an animal of yours follow you and wait outside or in', () => {
    const g = newGame();
    const dog = all(g).find((a) => a.kind === 'dog' && !a.owner)!;
    own(g, dog, { follows: g.player.id });
    const ctrl = outBy(g, 'withybrook.farm');
    run(ctrl, 6, { moveX: 1, moveZ: 0 });
    run(ctrl, 3);
    const me = ctrl.getPlayer();
    const at = ctrl.animalSpot(dog.id)!;
    expect(Math.hypot(at.x - me.x, at.z - me.z)).toBeLessThan(2.6);
    ctrl.goInside();
    run(ctrl, 1);
    expect(ctrl.getAnimals().map((a) => a.id)).toContain(dog.id);
  });

  it('offers what is beside you, and only that, to the game', () => {
    const g = newGame();
    const ctrl = outBy(g, 'withybrook.farm');
    const cow = ctrl.getAnimals().find((a) => a.name === 'Buttercup')!;
    ctrl.goTo(cow.x + 1, cow.z + 1);
    run(ctrl, 0.1);
    const near = interactablesNear(g, ctrl).filter((i) => i.kind === 'animal');
    expect(near.map((i) => i.target)).toContain(cow.id);
    ctrl.noteBeside(near.map((i) => i.target!));
    recordWorldPosition(g);
    const options = g.options(g.player.id, { action: 'animals.pet' }).map((o) => o.variant);
    expect(options.sort()).toEqual(near.map((i) => i.target).sort());
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('keeps the rider in the saddle through a save, and the horse where they got off', () => {
    const g = newGame();
    const horse = all(g).find((a) => a.kind === 'horse')!;
    own(g, horse, { follows: g.player.id });
    const ctrl = outBy(g, 'withybrook.farm', 0, 6);
    const start = ctrl.animalSpot(horse.id)!;
    expect(ctrl.mount(mountSpec(g, animalsOf(g.world)[horse.id]!)!, start)).toBe(true);
    takeMount(g, g.player.id, horse.id);
    recordWorldPosition(g);
    run(ctrl, 3, { moveX: 1, moveZ: 0 });
    recordWorldPosition(g);
    const back = reload(g);
    const there = new WorldController(back);
    run(there, 0.2);
    expect(there.getRide()?.spec.animal).toBe(horse.id);
    expect(there.getAnimals().find((a) => a.id === horse.id)?.ridden).toBe(true);
    const { x, z } = there.getRide()!.state;
    there.dismount();
    recordWorldPosition(back);
    expect(riddenBy(back, back.player.id)).toBeNull();
    const left = animalsOf(back.world)[horse.id]!;
    expect(Math.hypot(left.spot!.x - x, left.spot!.z - z)).toBeLessThan(0.1);
    expect(worldPositionOf(back.world)?.ride).toBeUndefined();
    expect(Game.replay(content, back.log).world).toEqual(back.world);
  });

  it('walks you round a horse rather than through it', () => {
    const g = newGame();
    const ctrl = outBy(g, 'withybrook.farm');
    const cow = ctrl.getAnimals().find((a) => a.name === 'Damson')!;
    ctrl.goTo(cow.x, cow.z + 0.05);
    run(ctrl, 1, { moveX: 0.2, moveZ: 0.1 });
    const now = ctrl.animalSpot(cow.id)!;
    expect(Math.hypot(ctrl.getPlayer().x - now.x, ctrl.getPlayer().z - now.z)).toBeGreaterThan(0.4);
  });
});

describe('animal bodies', () => {
  it('stand on the ground in every gait and pose', () => {
    for (const [body, coat] of [
      ['dog', 'brown'],
      ['horse', 'grey'],
      ['cow', 'red'],
      ['sheep', 'white'],
      ['hen', 'speckled'],
    ] as const)
      for (const pace of [0, 1, 2])
        for (let stride = 0; stride < 1; stride += 0.125) {
          const { tubes } = animalShape(body, coat, { ...STILL, pace, stride });
          const low = Math.min(...tubes.flatMap((t) => t.pts.map(([, y, , r]) => y - r)));
          expect(low, `${body} ${pace} ${stride}`).toBeGreaterThan(-0.06);
          for (const t of tubes) for (const p of t.pts) expect(p.every(Number.isFinite)).toBe(true);
          expect(strideOf(body, pace || 1)).toBeGreaterThan(0);
        }
    for (const kind of ['pigeon', 'sparrow', 'crow', 'squirrel'] as const)
      for (const up of [0, 1])
        for (const p of smallShape(kind, { up, t: 0.3, peck: 0.5 }).tubes.flatMap((t) => t.pts)) expect(p.every(Number.isFinite)).toBe(true);
  });

  it('parts at the neck for a rider without losing anything, and has a coat to touch', () => {
    const horse = tack(animalShape('horse', 'grey', { ...STILL }));
    const { body, neck } = splitAtNeck(horse);
    expect(neck.tubes.length).toBeGreaterThan(1);
    expect(body.tubes.length + neck.tubes.length).toBe(horse.tubes.length);
    const at = coatNear({ x: 5, y: 1, z: 5, yawRad: 0.7, shape: horse }, 6.5, 2.3, 5);
    expect(Math.hypot(at.x - 5, at.z - 5)).toBeLessThan(1.3);
    expect(at.y).toBeGreaterThan(1.8);
  });
});
