import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { ANIMAL_SIZE, animalShape, STILL, type AnimalPose } from '../src/lib/world/animal-body';
import { alienCreature, type AlienCreature } from '../src/lib/world/alien-creatures';
import { OpenWorld } from '../src/lib/world/open-world';
import { Wildlife } from '../src/lib/world/wildlife';

const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'farlight', DEFAULT_MODS, DEFAULT_MODS));
const game = Game.create(content, 'farlight.marigold', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } });
const open = new OpenWorld(game.world);
const dice = () => {
  let n = 7;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
};
const poses: Partial<AnimalPose>[] = [
  {},
  ...[0.1, 0.35, 0.6, 0.85].flatMap((stride) => [
    { stride, pace: 1 },
    { stride, pace: 2 },
  ]),
  { graze: 1 },
  { lie: 1 },
  { sit: 1 },
];

describe('animals of other planets', () => {
  it('stand, walk, run, graze and lie down with their feet on the ground', () => {
    for (const body of ['lope', 'tuft', 'nib'] as const)
      for (const p of poses) {
        const shape = animalShape(body, 'any', { ...STILL, ...p });
        const pts = shape.tubes.flatMap((t) => t.pts);
        const at = `${body} ${JSON.stringify(p)}`;
        for (const v of [...pts.flat(), ...shape.marks.flatMap((m) => [...m.at, ...m.n])]) expect(Number.isFinite(v), at).toBe(true);
        expect(Math.min(...pts.map((q) => q[1])), at).toBeGreaterThan(-0.02);
        expect(Math.max(...pts.map((q) => q[1])), at).toBeLessThan(ANIMAL_SIZE[body].h * 1.15);
        // Three pairs of legs, each in three pieces, before the body.
        expect(shape.barrel).toBe(18);
      }
  });

  it('draws every small wild one, moving and still', () => {
    for (const kind of ['flitter', 'skitter', 'drift', 'dustwing', 'shellback'] as AlienCreature[])
      for (const pose of [
        { up: 0, t: 1, peck: 0 },
        { up: 1, t: 2.3, peck: 0 },
        { up: 0, t: 0.4, peck: 1 },
      ]) {
        const { tubes } = alienCreature(kind, pose);
        for (const v of tubes.flatMap((t) => t.pts.flat())) expect(Number.isFinite(v), kind).toBe(true);
      }
  });

  const live = (place: string, hour: number, seconds = 0.1) => {
    const d = open.doorOf(place)!;
    const wild = new Wildlife(dice());
    const me = { x: d.x, z: d.z, speed: 0 };
    for (let t = 0; t < seconds; t += 0.1) wild.step(0.1, open, me, [], hour);
    return { wild, me };
  };

  it('has its own creatures on each planet, and no pigeons', () => {
    expect(open.chunk(Math.floor(open.doorOf('tessel.pool')!.x / 192), 0).wild).toContain('flitter');
    expect(live('tessel.pool', 12).wild.list().length).toBeGreaterThan(3);
    const [oriel, nacre] = [live('tessel.pool', 23), live('lull.field', 23)];
    // Birds sleep; what floats doesn't. Where it is always evening, neither does anything else.
    expect(oriel.wild.list().every((c) => c.id.startsWith('d:'))).toBe(true);
    expect(nacre.wild.list().some((c) => c.id.startsWith('b:'))).toBe(true);
  });

  it('keeps what floats in the air, and moves it out of your way', () => {
    const { wild } = live('tessel.pool', 23, 4);
    const [one] = wild.list();
    expect(one!.up).toBeGreaterThan(0.6);
    for (let i = 0; i < 40; i++) wild.step(0.1, open, { x: one!.x, z: one!.z, speed: 0 }, [], 23);
    const now = wild.list().find((c) => c.id === one!.id)!;
    expect(Math.hypot(now.x - one!.x, now.z - one!.z)).toBeGreaterThan(0.8);
  });
});
