import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, spill } from '@lifesim/bundled';
import { Balance, footingAt, SeenPuddles } from '../src/lib/world/grip';
import { puddleNow } from '../src/lib/world/puddles';
import { RIDES, stepRide, type RideState } from '../src/lib/world/vehicles';
import { WorldController } from '../src/lib/world/world-controller';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
function street(season: string, id: string, hours = 6) {
  const g = Game.create(content, 'city.new-in-town', {
    seed: 11,
    player: { name: 'Wren', pronouns: 'she', age: 27 },
    options: { 'world.season-days': '0', 'world.first-season': season },
  });
  g.setFlag(undefined, 'weather', { id, label: id, line: '', since: g.world.time - hours * 60, pool: id === 'cold' ? 1 : 0 });
  const c = new WorldController(g);
  c.stepOutside();
  const open = c.getOpenWorld();
  const me = c.getPlayer();
  return { g, c, open, me, chunk: open.chunkAt(me.x, me.z) };
}
const free = (x: number, z: number) => ({ x, z });
const drive = (hold: number, plan: (t: number) => [number, number], seconds: number, from: RideState = { x: 0, z: 0, yawRad: 0, speed: 0 }) => {
  let s = from;
  for (let t = 0; t < seconds; t += 0.02) s = stepRide(s, RIDES.car!, ...plan(t), 0.02, free, true, hold);
  return s;
};

describe('puddles', () => {
  it('lie in the same places for everybody, clear of what stands there', () => {
    const [a, b] = [street('spring', 'rain'), street('spring', 'rain')];
    expect(a.chunk.puddles.length).toBeGreaterThan(8);
    expect(a.chunk.puddles).toEqual(b.chunk.puddles);
    for (const p of a.chunk.puddles)
      for (const o of a.chunk.objects.filter((q) => q.kind === 'building'))
        expect(Math.abs(o.x - p.x) < o.w / 2 && Math.abs(o.z - p.z) < o.d / 2).toBe(false);
  });

  it('spread as it rains, and there are none on a dry day', () => {
    const { chunk, g, open, me } = street('spring', 'rain');
    const p = chunk.puddles[0]!;
    expect(puddleNow(p, 0)).toBe(0);
    expect(puddleNow(p, 1)).toBeCloseTo(p.r);
    expect(puddleNow(p, 0.9)).toBeLessThan(p.r);
    const seen = new SeenPuddles();
    const shown = seen.of(g, open, me);
    expect(shown.length).toBeGreaterThan(4);
    expect(seen.of(g, open, me)).toBe(shown);
    const dry = street('spring', 'sunny', 24);
    expect(new SeenPuddles().of(dry.g, dry.open, dry.me)).toEqual([]);
  });
});

describe('grip', () => {
  const spot = (s: ReturnType<typeof street>) => s.chunk.puddles.reduce((a, b) => (b.r > a.r ? b : a));
  it('goes from dry to wet to puddle to ice', () => {
    const [dry, wet, ice] = [street('spring', 'sunny', 24), street('spring', 'rain'), street('winter', 'cold', 1)];
    const p = spot(wet);
    const at = (s: ReturnType<typeof street>, dx = 0) => footingAt(s.g, s.open, p.x + dx, p.z);
    expect(at(dry)).toEqual({ grip: 1, on: null, puddle: false });
    expect(at(wet)).toMatchObject({ on: 'water', puddle: true });
    expect(at(ice)).toMatchObject({ on: 'ice', puddle: false });
    expect(at(ice).grip).toBeLessThan(at(wet).grip);
    expect(at(wet).grip).toBeLessThan(at(wet, p.r + 0.4).grip);
    ice.g.emit('option.set', { id: 'world.slippery', value: false });
    expect(at(ice).grip).toBe(1);
  });

  it('is lost on spilled oil, indoors or out, and less on a few drops', () => {
    const { g, open, me } = street('spring', 'sunny', 24);
    const where = { place: g.player.location, room: null };
    spill(g, 'oil', where, [{ x: me.x, z: me.z, r: 0.6, shape: 'pool' }]);
    spill(g, 'oil', where, [{ x: me.x + 5, z: me.z, r: 0.6, shape: 'drops' }]);
    expect(footingAt(g, open, me.x, me.z)).toMatchObject({ on: 'oil' });
    expect(footingAt(g, open, me.x, me.z).grip).toBeLessThan(0.2);
    expect(footingAt(g, open, me.x + 5, me.z).grip).toBeGreaterThan(0.6);
  });
});

describe('driving', () => {
  it('is as it was on dry ground', () => {
    const s = drive(1, (t) => [1, t > 2 ? 1 : 0], 4);
    expect(s.slide).toBeUndefined();
    expect(s.speed).toBeGreaterThan(12);
  });
  it('takes much longer to stop on ice', () => {
    const from = { x: 0, z: 0, yawRad: 0, speed: 14 };
    const stop = (hold: number) => {
      let s: RideState = from;
      for (let i = 0; i < 4000 && s.speed > 0.2; i++) s = stepRide(s, RIDES.car!, -1, 0, 0.02, free, true, hold);
      return s.z;
    };
    expect(stop(0.7)).toBeGreaterThan(stop(1) * 1.25);
    expect(stop(0.12)).toBeGreaterThan(stop(1) * 5);
  });
  it('slides wide in a bend, and gets hold again once back on the dry', () => {
    const from = { x: 0, z: 0, yawRad: 0, speed: 14 };
    const [dry, ice] = [1, 0.12].map((h) => drive(h, () => [0.4, 1], 1, from));
    expect(Math.abs(ice!.slide!)).toBeGreaterThan(2);
    expect(Math.abs(ice!.x)).toBeLessThan(Math.abs(dry!.x));
    expect(drive(1, () => [0, 0], 0.5, ice).slide).toBeUndefined();
  });
});

describe('on foot', () => {
  it('is safe at a walk, and not at a run', () => {
    const [walking, running] = [new Balance(), new Balance()];
    let falls = 0;
    for (let m = 0; m < 200; m++) expect(walking.step(0.1, 1.5, 0.1)).toBe(false);
    for (let m = 0; m < 200; m++) if (running.step(0.1, 5, 0.1)) falls++;
    expect(falls).toBeGreaterThan(2);
    const dry = new Balance();
    for (let m = 0; m < 200; m++) expect(dry.step(0.8, 5, 0.1)).toBe(false);
  });

  it('goes down, lies there a moment and gets up again', () => {
    const { g, c, me } = street('spring', 'sunny', 24);
    for (let i = 0; i < 12; i++)
      spill(g, 'oil', { place: g.player.location, room: null }, [{ x: me.x + (i - 6) * 0.7, z: me.z, r: 0.75, shape: 'pool' }]);
    let slip = null;
    for (let i = 0; i < 400 && !slip; i++) {
      c.step(0.02, { moveX: i % 120 < 60 ? 1 : -1, moveZ: 0, sprint: true });
      slip = c.takeSlip();
    }
    expect(slip).toEqual({ on: 'oil' });
    expect(c.getPlayer()).toMatchObject({ posture: 'lie', motion: 'fallen' });
    expect(c.takeSlip()).toBeNull();
    for (let i = 0; i < 100; i++) c.step(0.02, { moveX: 0, moveZ: 0 });
    expect(c.getPlayer().posture).toBe('stand');
    expect(c.getPlayer().motion).toBeUndefined();
  });

  it('comes off a bike that slides away, and not off one that keeps straight', () => {
    const ride = (turning: boolean) => {
      const { g, c, me } = street('spring', 'sunny', 24);
      const { x, z } = me;
      for (let i = 0; i < 14; i++) for (const k of [-1.2, 0, 1.2]) g.emit('world.stain', { liquid: 'oil', place: g.player.location, room: null, marks: [{ x: x + 6 + i * 1.2, z: z + k, r: 0.75, shape: 'pool' }] }); // prettier-ignore
      c.mount(RIDES.bike!, { x, z, yawRad: Math.PI / 2 });
      let slip = null;
      for (let i = 0; i < 300 && !slip; i++) {
        c.step(0.02, { throttle: 1, steer: turning && c.getPlayer().x > x + 7 ? 1 : 0, sprint: true });
        slip = c.takeSlip();
      }
      return { slip, riding: !!c.getRide() };
    };
    expect(ride(false)).toEqual({ slip: null, riding: true });
    expect(ride(true)).toEqual({ slip: { on: 'oil', riding: true }, riding: false });
  });
});
