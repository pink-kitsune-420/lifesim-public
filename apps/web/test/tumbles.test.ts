import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, knocked, physicsRulesOf, type RoomPiece } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import type { Blow, Tumbles } from '../src/lib/world/tumbles';
import { WorldController, type WorldActorState } from '../src/lib/world/world-controller';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
type Put = Partial<RoomPiece> & { of: string };
const life = (pieces: Put[] = [], options: Record<string, string> = {}) => {
  const game = Game.create(content, 'city.new-in-town', {
    seed: 7,
    player: { name: 'Alex', pronouns: 'they', age: 25 },
    options: { 'home.arrange-where': 'anywhere', 'core-life.physics': 'real', ...options },
  });
  const ctrl = new WorldController(game);
  const room = () => ctrl.getRoomNow()!;
  const all = pieces.map((p) => ({ key: p.of, x: 0, z: 0, turn: 0, w: 1, d: 0.5, ...p }));
  game.emit('home.arrange', { place: room().place, room: room().room, layout: { w: room().w, d: room().d, pieces: all } });
  ctrl.syncFromGame(true);
  const inside = ctrl as unknown as { player: WorldActorState; outside: { tumbles: Tumbles }; residents: { people: Map<string, unknown>; actor(id: string): WorldActorState | null } }; // prettier-ignore
  const me = inside.player;
  const { tumbles } = inside.outside;
  const steps = (seconds: number, go: { x: number; z: number } | null = null, sprint = false, each?: () => void) => {
    for (let i = 0; i < seconds * 60; i++) {
      ctrl.step(1 / 60, go ? { moveX: go.x, moveZ: go.z, sprint } : {});
      each?.();
    }
  };
  const put = (x: number, z: number, yawRad = 0) => Object.assign(me, { x: room().mid.x + x, z: room().mid.z + z, yawRad, vx: 0, vz: 0, posture: 'stand', motion: undefined }); // prettier-ignore
  /** Somebody who lives here stands at this spot of the room. */
  const visitor = (x: number, z: number) => {
    const c = Object.values(game.world.characters).find((q) => !q.isPlayer)!;
    game.emit('move', { who: c.id, to: game.player.location });
    ctrl.syncFromGame(true);
    const r = inside.residents.people.get(c.id) as { actor: WorldActorState; goal: { x: number; z: number }; way: unknown[] };
    const at = { x: room().mid.x + x, z: room().mid.z + z };
    Object.assign(r, { way: [], goal: { ...r.goal, ...at, yaw: 0, posture: 'stand' } });
    Object.assign(r.actor, { ...at, posture: 'stand' });
    // The game would have them stand somewhere else before long.
    Object.assign(inside.residents, { syncRoom: () => {}, syncStreet: () => {} });
    return { id: c.id, get now() { return inside.residents.actor(c.id)!; } }; // prettier-ignore
  };
  return { game, ctrl, room, me, tumbles, steps, put, visitor };
};
const blow = (o: Partial<Blow> = {}): Blow => ({ way: { x: 0, z: 1 }, jolt: 0.4, how: 'ran', ...o });

describe('running into things', () => {
  const run = (piece: Put, options = {}) => {
    const l = life([piece], options);
    l.put(0, 2.4, Math.PI);
    let [worst, fell] = [0, false];
    l.steps(1.6, { x: 0, z: -1 }, true, () => {
      worst = Math.max(worst, Math.hypot(l.me.sway?.ahead ?? 0, l.me.sway?.aside ?? 0));
      fell ||= l.tumbles.isDown(l.me.id);
    });
    return { ...l, worst, fell };
  };
  it('costs them their balance for a moment, and they stay up', () => {
    const l = run({ of: 'table', w: 1.4, d: 0.8 });
    expect(l.fell).toBe(false);
    expect(l.worst).toBeGreaterThan(0.12);
    l.steps(2);
    expect(l.me.sway).toBeUndefined();
    expect(l.tumbles.active).toBe(false);
    expect(l.me.posture).toBe('stand');
  });
  it('does nothing of the kind where the world or the player doesn’t want it', () => {
    expect(run({ of: 'table', w: 1.4, d: 0.8 }, { 'core-life.body': 'off' }).worst).toBe(0);
  });
  it('sends a chair less far than the runner was fast', () => {
    const l = life([{ of: 'chair', w: 0.48, d: 0.5 }]);
    l.put(0, 1.6, Math.PI);
    let fastest = 0;
    let was: number | null = null;
    l.steps(1.2, { x: 0, z: -1 }, true, () => {
      const at = l.ctrl.getPushing().moving()[0];
      if (at) fastest = Math.max(fastest, was === null ? 0 : Math.abs(at.z - was) * 60);
      was = at?.z ?? null;
    });
    expect(fastest).toBeLessThan(2);
  });
});

describe('going down', () => {
  it('happens when it is a bad hit, and they get up again by themselves', () => {
    const l = life();
    l.put(0, 0);
    expect(l.tumbles.knock(l.me, blow({ jolt: 1.6, pace: 4 }))).toBe('falls');
    l.steps(0.5, { x: 1, z: 0 });
    expect(l.me).toMatchObject({ posture: 'lie', motion: 'fallen' });
    expect(l.me.limp!.neck!.y).toBeLessThan(1.1);
    l.steps(6);
    expect(l.me).toMatchObject({ posture: 'stand' });
    expect(l.me.motion).toBeUndefined();
    expect(l.me.limp).toBeUndefined();
    expect(l.me.z - l.room().mid.z).toBeGreaterThan(0.2);
    expect(l.ctrl.getTumbling().active && !l.ctrl.getTumbling().ripe).toBe(false);
    l.ctrl.getTumbling().settle();
    // Nothing of the body is left in the game.
    expect(JSON.stringify(l.game.world)).not.toContain('body:');
    expect(Game.replay(content, l.game.log).world).toEqual(l.game.world);
  });
  it('draws no jump between falling, lying and getting up', () => {
    const l = life();
    l.put(0, 0, 0.6);
    l.tumbles.knock(l.me, blow({ jolt: 2, pace: 4, way: { x: -1, z: 0.3 } }));
    const neck = () => {
      const p = l.me.limp?.neck;
      const [s, c] = [Math.sin(l.me.yawRad), Math.cos(l.me.yawRad)];
      return p ? { x: l.me.x + p.x * c + p.z * s, y: l.me.y + p.y, z: l.me.z + p.z * c - p.x * s } : null;
    };
    let was: ReturnType<typeof neck> = null;
    let most = 0;
    l.steps(6, null, false, () => {
      const now = neck();
      if (was && now) most = Math.max(most, Math.hypot(now.x - was.x, now.y - was.y, now.z - was.z));
      was = now;
    });
    expect(most).toBeLessThan(0.13);
  });
  it('only makes them stumble in a world for that, and never lasts when nothing may move', () => {
    const l = life([], { 'core-life.body': 'stumbles' });
    expect(l.tumbles.knock(l.me, blow({ jolt: 5 }))).toBe('stumbles');
    const still = life([], { 'core-life.physics': 'still' });
    expect(still.tumbles.knock(still.me, blow({ jolt: 5 }))).toBeNull();
  });
  it('stays inside the room, whatever hit them', () => {
    for (const way of [
      { x: 1, z: 0 },
      { x: -1, z: 0.2 },
      { x: 0, z: -1 },
    ]) {
      const l = life();
      const { w, d } = l.room();
      l.put((way.x * w) / 2.4, (way.z * d) / 2.4);
      l.tumbles.knock(l.me, blow({ jolt: 9, pace: 9, way }));
      l.steps(6);
      expect(l.me.posture).toBe('stand');
      expect(Math.abs(l.me.x - l.room().mid.x)).toBeLessThan(w / 2);
      expect(Math.abs(l.me.z - l.room().mid.z)).toBeLessThan(d / 2);
    }
  });
});

describe('running into a bed', () => {
  it('trips them however many pictures a second there are', () => {
    for (const fps of [60, 30, 15, 10, 7])
      for (const z of [1.2, 1.6, 2]) {
        const l = life([{ of: 'bed', x: 0, z: -1.2, turn: 90, w: 1.5, d: 2 }]);
        l.put(0, z);
        let fell = false;
        for (let i = 0; i < 1.5 * fps && !fell; i++) {
          l.ctrl.step(1 / fps, { moveZ: -1, sprint: true });
          fell = l.ctrl.takeKnocks().some((k) => k.fell);
        }
        expect(fell, `${fps} pictures a second, from ${z} m`).toBe(true);
      }
  });
  it('trips them onto it, and they get up on the side they came from', () => {
    const l = life([{ of: 'bed', w: 1.5, d: 2, turn: 90, z: -1 }]);
    l.put(0, 2, Math.PI);
    let fell = false;
    l.steps(1.5, { x: 0, z: -1 }, true, () => (fell ||= l.tumbles.isDown(l.me.id)));
    expect(fell).toBe(true);
    l.steps(6);
    expect(l.me.posture).toBe('stand');
    expect(l.me.z - l.room().mid.z).toBeGreaterThan(-0.4);
  });
});

describe('furniture that comes down near somebody', () => {
  const drop = (l: ReturnType<typeof life>) => l.ctrl.getTumbling().fall({ key: 'bookcase', how: 'hit', at: { x: 0, z: -0.2 }, way: { x: 0, z: 1 }, j: 300, high: 1.6 }); // prettier-ignore
  it('knocks over whoever doesn’t get away, and they get out from under it', () => {
    const l = life([{ of: 'bookcase', w: 1, d: 0.35 }]);
    l.put(0, 0.9, Math.PI);
    drop(l);
    let fell = false;
    l.steps(8, null, false, () => (fell ||= l.tumbles.isDown(l.me.id)));
    expect(fell).toBe(true);
    expect(l.ctrl.takeKnocks()).toMatchObject([{ how: 'hit', fell: true, who: l.me.id }]);
    expect(l.me.posture).toBe('stand');
  });
  it('sees residents step aside in time, or go down and up again, and then back to what they did', () => {
    const l = life([{ of: 'bookcase', w: 1, d: 0.35 }]);
    const v = l.visitor(0, 1.3);
    l.put(-3, 3);
    drop(l);
    let [far, down] = [0, false];
    l.steps(2, null, false, () => {
      far = Math.max(far, Math.abs(v.now.x - l.room().mid.x));
      down ||= l.tumbles.isDown(v.id);
    });
    expect(far > 0.5 || down).toBe(true);
    l.steps(8);
    expect(v.now.posture).toBe('stand');
    expect(l.tumbles.active).toBe(false);
  });
});

describe('what lies there afterwards', () => {
  it('keeps everybody out of what has fallen, also later on', () => {
    const l = life([{ of: 'bookcase', w: 1, d: 0.35 }]);
    const v = l.visitor(0, 1.3);
    l.put(-2, 2);
    l.ctrl.getTumbling().fall({ key: 'bookcase', how: 'hit', at: { x: 0, z: -0.2 }, way: { x: 0, z: 1 }, j: 300, high: 1.6 });
    l.steps(0.8);
    l.steps(8);
    l.ctrl.getTumbling().settle();
    l.ctrl.syncFromGame(true);
    // The game would have them stand right where it lies.
    const p = l.room().standing.find((q) => q.key === 'bookcase')!;
    expect(p.fallen).toBeTruthy();
    const on = { x: l.room().mid.x + p.x, z: l.room().mid.z + p.z };
    Object.assign((l.ctrl as unknown as { residents: { people: Map<string, { goal: object }> } }).residents.people.get(v.id)!.goal, { ...on, posture: 'stand' }); // prettier-ignore
    l.steps(4);
    const boxes = (l.ctrl as unknown as { fallenHere(): { minX: number; maxX: number; minZ: number; maxZ: number }[] }).fallenHere();
    expect(boxes.length).toBeGreaterThan(0);
    for (const b of boxes) expect(v.now.x > b.minX && v.now.x < b.maxX && v.now.z > b.minZ && v.now.z < b.maxZ).toBe(false);
    expect(Math.hypot(v.now.x - on.x, v.now.z - on.z)).toBeLessThan(2.5);
  });
});

describe('what the game hears of it', () => {
  it('can leave a bruise in a realistic world, and never in the others', () => {
    const tries = (options: Record<string, string>) => {
      const l = life([], options);
      const marks = Array.from({ length: 12 }, (_, i) => knocked(l.game, l.game.player.id, { how: 'hit', by: 'Bookcase', fell: true, jolt: 1 + i * 0.1, where: 'high' })); // prettier-ignore
      expect(Game.replay(content, l.game.log).world).toEqual(l.game.world);
      return marks.filter(Boolean).length;
    };
    expect(tries({})).toBeGreaterThan(0);
    expect(tries({ 'core-life.physics': 'storybook' })).toBe(0);
    expect(tries({ 'core-life.body': 'soft' })).toBe(0);
  });
  it('takes nothing for granted about what it is told', () => {
    const l = life();
    expect(() => knocked(l.game, 'nobody', { how: 'ran', fell: true, jolt: 2, where: 'low' })).not.toThrow();
    knocked(l.game, l.game.player.id, { how: 'x' as never, fell: 1 as never, jolt: NaN, where: 'constructor' as never });
    expect(physicsRulesOf(l.game)).toMatchObject({ body: 'falls', hurts: true });
  });
});

describe('a body that touches what is around it', () => {
  it('rests its hands on a table after a while, and takes them off to walk', () => {
    const l = life([{ of: 'table', w: 1.4, d: 0.8 }]);
    l.put(0, 0.4 + 0.36, Math.PI);
    l.steps(1);
    expect(l.me.hands).toBeUndefined();
    l.steps(2.5);
    expect(l.me.hands?.left?.y).toBeGreaterThan(0.6);
    l.steps(0.3, { x: 0, z: 1 });
    expect(l.me.hands).toBeUndefined();
  });
});
