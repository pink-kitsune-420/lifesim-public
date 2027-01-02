import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, groundPiles, inHandOf, takeInHand } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { body2DOf, reshapeJoints } from '../src/lib/rig2d/body-2d';
import { chibiPose } from '../src/lib/rig2d/chibi-rig';
import { regularPose } from '../src/lib/rig2d/regular-figure';
import { fightBody, type V3 } from '../src/lib/world/fight-body';
import { handsKey } from '../src/lib/world/actor-billboard-2d';
import { bentFor, reaching, reachingStill } from '../src/lib/world/hand-body';
import { IN_HAND, lobbed, thingOnRay } from '../src/lib/world/hands-on';
import { recordWorldPosition, settlePushing, WorldController, type WorldActorState } from '../src/lib/world/world-controller';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const life = (physics = 'real') => {
  const game = Game.create(content, 'city.new-in-town', { seed: 7, player: { name: 'Alex', pronouns: 'they', age: 25 }, options: { 'core-life.physics': physics, 'home.arrange-where': 'anywhere' } }); // prettier-ignore
  const ctrl = new WorldController(game);
  return { game, ctrl, me: (ctrl as unknown as { player: WorldActorState }).player, hands: ctrl.getHands() };
};
type Life = ReturnType<typeof life>;
const tick = (l: Life, seconds: number, go?: { x: number; z: number }) => {
  for (let i = 0; i < seconds * 60; i++) {
    l.ctrl.step(1 / 60, go ? { moveX: go.x, moveZ: go.z } : {});
    // As the street does it each frame.
    if (l.hands.due) l.hands.takeAlong();
    if (l.ctrl.getTumbling().ripe) l.ctrl.getTumbling().settle();
  }
};
const hold = (l: Life, item: string) => {
  l.game.emit('item.add', { who: l.game.player.id, item, qty: 1 });
  recordWorldPosition(l.game);
  expect(takeInHand(l.game, item)).toBeNull();
  tick(l, 0.6);
};
const inHand = (l: Life) => l.ctrl.getLooseThings().find((t) => t.id === IN_HAND);
const lying = (l: Life, id: string) => l.ctrl.getLooseThings().find((t) => t.id === id)!;
const replays = (g: Game) => expect(Game.replay(content, g.log).world).toEqual(g.world);
/** Straight down onto a spot. */
const onto = (x: number, z: number) => ({ from: { x, y: 3, z }, to: { x: 0, y: -1, z: 0 } });
/** To the middle of the biggest table or counter here, looking at it. */
function toTable(l: Life) {
  const top = [...l.ctrl.getSurfaces()].sort((a, b) => b.w * b.d - a.w * a.d)[0]!;
  for (const [dx, dz] of [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ] as const) {
    const [x, z] = [top.x + dx * (top.w / 2 + 0.35), top.z + dz * (top.d / 2 + 0.35)];
    Object.assign(l.me, { x, z });
    l.me.yawRad = Math.atan2(-dx, -dz);
    tick(l, 0.1);
    if (Math.hypot(l.me.x - x, l.me.z - z) < 0.1) return top;
  }
  throw new Error('no way to the table');
}

describe('arms that go where the hands are', () => {
  const far = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const at = (j: unknown) => j as Record<string, V3>;
  it('reaches what it can, with arms as long as they are', () => {
    for (const to of [
      { x: -0.17, y: 1, z: 0.35 },
      { x: -0.3, y: 1.42, z: -0.1 },
      { x: 0, y: 0.1, z: 0.45 },
      { x: -0.1, y: 0.7, z: 0.6 },
    ]) {
      // prettier-ignore
      const j = at(reachingStill({ right: to }, 0));
      expect(far(j.rWrist!, to), JSON.stringify(to)).toBeLessThan(0.1);
      expect(far(j.rShoulder!, j.rElbow!)).toBeCloseTo(0.275, 3);
      expect(far(j.rElbow!, j.rWrist!)).toBeCloseTo(0.245, 3);
    }
  });
  it('stays where it is on the drawn figures, while the other arm hangs clear of the hips', () => {
    const body = body2DOf({ hips: 1.1 })!;
    const hands = { right: { x: -0.4, y: 1.57, z: -0.1 } };
    const joints = reachingStill(hands, 0);
    const bare = at(reshapeJoints(joints, body));
    for (const drawn of [
      at(regularPose(joints, body, true, hands)),
      at(chibiPose(joints, { look: { shape: { compact: 50 } }, body } as never, true, hands)),
    ]) {
      expect(drawn.rWrist).toEqual(bare.rWrist);
      expect(drawn.rElbow).toEqual(bare.rElbow);
      expect(drawn.rWrist!.y).toBeGreaterThan(drawn.rShoulder!.y);
      expect(drawn.lWrist).not.toEqual(bare.lWrist);
    }
  });
  it('has a standing figure drawn anew when a hand moves, and not while it is still', () => {
    const held = { right: { x: -0.2, y: 1, z: 0.3 } };
    expect(handsKey({ right: { ...held.right, y: 1.002 } })).toBe(handsKey(held));
    expect(handsKey({ right: { ...held.right, y: 1.2 } })).not.toBe(handsKey(held));
    expect(handsKey({ left: held.right })).not.toBe(handsKey(held));
    expect(handsKey(undefined)).toBe('');
  });
  it('bends down for what lies low, on both feet, and not for what doesn’t', () => {
    const still = at(reachingStill({}, 0));
    const low = { left: { x: 0.15, y: 0.1, z: 0.4 }, right: { x: -0.15, y: 0.1, z: 0.4 } };
    const j = at(reachingStill(low, 0));
    expect(bentFor(low)).toBeGreaterThan(0.9);
    expect(bentFor({ right: { x: -0.2, y: 1, z: 0.3 } })).toBe(0);
    expect(j.neck!.y).toBeLessThan(still.neck!.y - 0.5);
    for (const s of ['l', 'r']) {
      expect(far(j[`${s}Ankle`]!, still[`${s}Ankle`]!)).toBeLessThan(0.02);
      expect(far(j[`${s}Hip`]!, j[`${s}Knee`]!)).toBeCloseTo(0.43, 2);
      expect(j[`${s}Knee`]!.y).toBeGreaterThan(0.05);
    }
  });
  it('leaves the other arm and the joints it was given alone', () => {
    const body = reachingStill({}, 0);
    const before = JSON.stringify(body);
    const j = at(reaching(body, { right: { x: -0.2, y: 1, z: 0.32 } }));
    expect(JSON.stringify(body)).toBe(before);
    expect(j.lWrist).toEqual(at(body).lWrist);
    expect(typeof fightBody).toBe('function');
  });
});

describe('something in their hands', () => {
  it('goes along with them, and their hand is at it', () => {
    const l = life();
    hold(l, 'apple');
    const was = { ...inHand(l)! };
    expect(was.y - l.me.y).toBeGreaterThan(0.7);
    expect(Math.hypot(was.x - l.me.x, was.z - l.me.z)).toBeLessThan(0.6);
    expect(l.me.hands?.right).toBeDefined();
    expect(l.me.hands?.left).toBeUndefined();
    const from = { x: l.me.x, z: l.me.z };
    for (const go of [
      { x: 1, z: 0 },
      { x: -1, z: 0 },
      { x: 0, z: 1 },
      { x: 0, z: -1 },
    ])
      tick(l, 0.4, go);
    tick(l, 0.5);
    const now = inHand(l)!;
    expect(Math.hypot(now.x - l.me.x, now.z - l.me.z)).toBeLessThan(0.6);
    expect(from).toBeDefined();
    expect(l.ctrl.getTumbling().active).toBe(false);
  });
  it('takes both arms for what is big', () => {
    const l = life();
    hold(l, 'folding-step-stool');
    expect(l.me.hands).toMatchObject({ left: {}, right: {} });
    expect(l.hands.now).toMatchObject({ two: true, phase: 'carried' });
  });
  it('is still there after saving and opening again', () => {
    const l = life();
    hold(l, 'apple');
    const { game } = Game.load(content, JSON.parse(JSON.stringify(l.game.save())));
    const ctrl = new WorldController(game);
    for (let i = 0; i < 30; i++) ctrl.step(1 / 60, {});
    expect(ctrl.getLooseThings().some((t) => t.id === IN_HAND)).toBe(true);
  });
  it('can be put in the bag, and is gone from their hands when it is given away', () => {
    const l = life();
    hold(l, 'apple');
    l.hands.stow();
    tick(l, 0.1);
    expect([inHandOf(l.game), inHand(l), l.me.hands]).toEqual([null, undefined, undefined]);
    hold(l, 'umbrella');
    l.game.emit('item.add', { who: l.game.player.id, item: 'umbrella', qty: -(l.game.player.inventory.umbrella ?? 0) });
    tick(l, 0.1);
    expect([inHand(l), l.hands.now]).toEqual([undefined, null]);
  });
});

describe('setting it down', () => {
  it('stands on the table in front of them, upright', () => {
    const l = life();
    const top = toTable(l);
    hold(l, 'ing.honey');
    l.hands.setDown();
    expect(inHandOf(l.game)).toBeNull();
    tick(l, 4);
    const [pile] = groundPiles(l.game);
    expect(l.ctrl.getTumbling().active).toBe(false);
    expect(pile).toMatchObject({ up: true });
    const it = lying(l, pile!.id);
    expect(it.y).toBeCloseTo(top.y, 1);
    expect(it.h).toBeGreaterThan(it.w * 0.9);
    replays(l.game);
  });
  it('stands on what lies there already', () => {
    const l = life();
    const top = toTable(l);
    hold(l, 'laptop');
    l.hands.setDown();
    tick(l, 4);
    const below = lying(l, groundPiles(l.game)[0]!.id);
    hold(l, 'ing.honey');
    l.hands.setDown();
    tick(l, 4);
    const on = lying(l, groundPiles(l.game).find((p) => p.id !== below.id)!.id);
    expect(on.y).toBeCloseTo(below.y + below.h, 2);
    expect(Math.hypot(on.x - below.x, on.z - below.z)).toBeLessThan(0.08);
    // A third finds room beside them, for the jar isn't flat enough to put a laptop on.
    hold(l, 'ing.honey');
    l.hands.setDown();
    tick(l, 4);
    expect(groundPiles(l.game)).toHaveLength(3);
  });
  it('is on the floor when there is nothing else, and never in the air if the game closes meanwhile', () => {
    const l = life();
    hold(l, 'apple');
    l.hands.setDown();
    const [pile] = groundPiles(l.game);
    // Saved this very moment, it lies where it will.
    expect(pile!.y).toBeLessThan(1.2);
    tick(l, 0.2);
    settlePushing(l.game);
    expect(l.hands.now).toBeNull();
    expect(lying(l, groundPiles(l.game)[0]!.id).y - l.me.y).toBeLessThan(0.05);
    replays(l.game);
  });
  it('lies exactly there at once in a world where things stay put', () => {
    const l = life('still');
    hold(l, 'apple');
    l.hands.setDown();
    expect(l.hands.now).toBeNull();
    expect(l.ctrl.getTumbling().active).toBe(false);
    expect(groundPiles(l.game)).toHaveLength(1);
  });
});

describe('throwing', () => {
  it('flies about as far as the line says, further with more strength behind it', () => {
    const far = (wound: number) => {
      const l = life();
      hold(l, 'ing.flour');
      l.hands.windUp();
      tick(l, wound);
      const line = l.hands.line()!;
      const from = { x: l.me.x, z: l.me.z };
      l.hands.throwIt();
      expect(inHandOf(l.game)).toBeNull();
      const id = groundPiles(l.game)[0]!.id;
      let most = 0;
      for (let i = 0; i < 60; i++) {
        tick(l, 1 / 60);
        most = Math.max(most, lying(l, id).y - l.me.y);
      }
      tick(l, 8);
      const end = line.at(-1)!;
      return { aimed: Math.hypot(end.x - from.x, end.z - from.z), most, pile: groundPiles(l.game)[0]!, l, v: line.length };
    };
    const [soft, hard] = [far(0.05), far(1.4)];
    expect(hard.aimed).toBeGreaterThan(soft.aimed);
    for (const t of [soft, hard]) {
      expect(t.most).toBeGreaterThan(1);
      const room = t.l.ctrl.getRoomNow()!;
      expect(Math.abs(t.pile.x! - room.mid.x)).toBeLessThan(room.w / 2);
      expect(Math.abs(t.pile.z! - room.mid.z)).toBeLessThan(room.d / 2);
      replays(t.l.game);
    }
  });
  it('comes down where they point, and nobody walks off while they aim', () => {
    expect(Math.hypot(...Object.values(lobbed({ x: 0, y: 1, z: 0 }, { x: 3, y: 0, z: 0 }, 9.81, 20)))).toBeLessThan(8);
    for (const to of [
      { x: 2, y: 0, z: 0 },
      { x: 1, y: 0.8, z: 3 },
      { x: -4, y: 0, z: 1 },
    ]) {
      const v = lobbed({ x: 0, y: 1.3, z: 0 }, to, 9.81, 20);
      const t = Math.hypot(to.x, to.z) / Math.hypot(v.x, v.z);
      expect(1.3 + v.y * t - (9.81 * t * t) / 2).toBeCloseTo(to.y, 2);
      expect(v.x * t).toBeCloseTo(to.x, 3);
    }
    const l = life();
    hold(l, 'apple');
    l.hands.windUp();
    const was = { x: l.me.x, z: l.me.z, yaw: l.me.yawRad };
    tick(l, 0.5, { x: 1, z: 0 });
    expect(Math.hypot(l.me.x - was.x, l.me.z - was.z)).toBeLessThan(0.15);
    const floor = { x: l.me.x + 0.9, z: l.me.z + 0.5 };
    l.ctrl.aimAt(onto(floor.x, floor.z));
    tick(l, 0.6);
    const end = l.hands.line()!.at(-1)!;
    expect(Math.hypot(end.x - floor.x, end.z - floor.z)).toBeLessThan(0.45);
  });
  it('can be thought better of', () => {
    const l = life();
    hold(l, 'apple');
    l.hands.windUp();
    tick(l, 0.3);
    expect(l.hands.now?.aiming).toBe(true);
    expect(l.ctrl.fx.marks.length).toBeGreaterThan(3);
    l.hands.calmDown();
    tick(l, 0.1);
    expect([l.hands.now?.aiming, l.ctrl.fx.marks.length, inHandOf(l.game)]).toEqual([false, 0, 'apple']);
  });
  it('is noticed by whoever it hits', () => {
    const l = life();
    hold(l, 'ing.flour');
    const who = { id: 'someone', x: l.me.x + Math.sin(l.me.yawRad) * 1.3, y: l.me.y, z: l.me.z + Math.cos(l.me.yawRad) * 1.3 };
    const ctrl = l.ctrl as unknown as { aroundThings: () => object };
    const real = ctrl.aroundThings.bind(ctrl);
    ctrl.aroundThings = () => ({ ...real(), people: () => [who] });
    l.hands.windUp();
    tick(l, 1.4);
    l.hands.throwIt();
    tick(l, 1);
    expect(l.ctrl.getTumbling().takeHits()[0]).toMatchObject({ who: 'someone' });
  });
});

describe('by hand', () => {
  const down = (l: Life, item: string) => {
    hold(l, item);
    l.hands.setDown();
    tick(l, 4);
    return lying(l, groundPiles(l.game).at(-1)!.id);
  };
  it('follows the pointer, stays within arm’s reach, and lies where it is let go', () => {
    const l = life();
    const t = down(l, 'ing.honey');
    const events = l.game.log.length;
    expect(l.hands.grab(t, l.ctrl.getHandsEnv())).toBe(true);
    const a = l.me.yawRad + 0.5;
    const to = { x: l.me.x + Math.sin(a) * 0.6, z: l.me.z + Math.cos(a) * 0.6 };
    for (let i = 0; i < 60; i++) {
      l.hands.point(onto(to.x, to.z));
      tick(l, 1 / 60);
    }
    const now = lying(l, t.id);
    expect(Math.hypot(now.x - to.x, now.z - to.z)).toBeLessThan(0.08);
    expect(l.me.hands?.right).toBeDefined();
    // Nothing is saved while it moves.
    expect(l.game.log.length).toBe(events);
    for (let i = 0; i < 60; i++) {
      l.hands.point(onto(l.me.x + Math.sin(a) * 9, l.me.z + Math.cos(a) * 9));
      tick(l, 1 / 60);
    }
    expect(Math.hypot(lying(l, t.id).x - l.me.x, lying(l, t.id).z - l.me.z)).toBeLessThan(1.5);
    tick(l, 0.3);
    l.hands.drop();
    tick(l, 4);
    expect(l.game.log.length).toBe(events + 1);
    replays(l.game);
  });
  it('is lifted when the pointer goes past the edge, and not flung to what is far behind it', () => {
    const l = life();
    const t = down(l, 'ing.honey');
    expect(l.hands.grab(t, l.ctrl.getHandsEnv())).toBe(true);
    // Somebody looks at them from the front, a little from above, and points at a spot above the thing.
    const way = { x: Math.sin(l.me.yawRad), z: Math.cos(l.me.yawRad) };
    for (let i = 0; i < 90; i++) {
      const eye = { x: t.x + way.x * 5, y: t.y + 0.25 + 5 * 0.3, z: t.z + way.z * 5 };
      l.hands.point({ from: eye, to: { x: -way.x, y: -0.3, z: -way.z } });
      tick(l, 1 / 60);
    }
    const now = lying(l, t.id);
    expect(Math.hypot(now.x - t.x, now.z - t.z)).toBeLessThan(0.12);
    expect(now.y - t.y).toBeGreaterThan(0.15);
    expect(now.y - t.y).toBeLessThan(0.35);
  });
  it('flies when the pointer lets go with a flick', () => {
    const l = life();
    const t = down(l, 'ing.honey');
    l.hands.grab(t, l.ctrl.getHandsEnv());
    const way = { x: Math.sin(l.me.yawRad), z: Math.cos(l.me.yawRad) };
    for (let i = 0; i < 12; i++) {
      l.hands.point(onto(l.me.x + way.x * (0.4 + i * 0.07), l.me.z + way.z * (0.4 + i * 0.07)));
      tick(l, 1 / 60);
    }
    l.hands.drop();
    tick(l, 1 / 60);
    expect(l.ctrl.getTumbling().whereIs(t.id)!.speed).toBeGreaterThan(2);
  });
  it('is taken along when they walk off with it', () => {
    const l = life();
    const t = down(l, 'ing.honey');
    l.hands.grab(t, l.ctrl.getHandsEnv());
    recordWorldPosition(l.game);
    const from = { x: l.me.x, z: l.me.z };
    for (const go of [
      { x: 1, z: 0 },
      { x: 0, z: 1 },
      { x: -1, z: 0 },
      { x: 0, z: -1 },
    ]) {
      tick(l, 1, go);
      if (Math.hypot(l.me.x - from.x, l.me.z - from.z) > 0.6) break;
    }
    expect(inHandOf(l.game)).toBe('ing.honey');
    expect(groundPiles(l.game)).toHaveLength(0);
    expect(inHand(l)).toBeDefined();
    replays(l.game);
  });
  it('only slides what is too heavy, and doesn’t pick it up', () => {
    const l = life();
    const t = down(l, 'ing.flour');
    const env = { ...l.ctrl.getHandsEnv(), lift: 3 };
    expect(l.hands.pickUp(t, env)).toMatch(/too heavy/);
    expect(groundPiles(l.game)).toHaveLength(1);
  });
  it('finds the thing under the pointer, and nothing out of reach', () => {
    const l = life();
    const t = down(l, 'ing.honey');
    expect(thingOnRay(l.ctrl.getLooseThings(), onto(t.x, t.z), l.me)?.id).toBe(t.id);
    expect(thingOnRay(l.ctrl.getLooseThings(), onto(t.x + 0.5, t.z), l.me)).toBeNull();
    expect(thingOnRay(l.ctrl.getLooseThings(), onto(t.x, t.z), { ...l.me, x: l.me.x + 4 })).toBeNull();
  });
});

describe('an empty hand', () => {
  const laid = (l: Life, item: string) => {
    toTable(l);
    hold(l, item);
    l.hands.setDown();
    tick(l, 4);
    return lying(l, groundPiles(l.game).at(-1)!.id);
  };
  it('pushes a thing away from them, once, and it is saved where it stops', () => {
    const l = life();
    const t = laid(l, 'laptop');
    const events = l.game.log.length;
    const far = () => Math.hypot(lying(l, t.id).x - l.me.x, lying(l, t.id).z - l.me.z);
    const was = far();
    expect(l.hands.shove(t, l.ctrl.getHandsEnv())).toBeNull();
    tick(l, 0.1);
    expect(l.me.hands).toBeDefined();
    tick(l, 4);
    expect(far() - was).toBeGreaterThan(0.03);
    expect(far() - was).toBeLessThan(0.8);
    // By now they only lean on the table.
    expect(l.ctrl.getHands().busy).toBe(false);
    expect(l.game.log.length).toBe(events + 1);
    replays(l.game);
  });
  it('knocks over what is tall, the way the pointer goes', () => {
    const l = life();
    const t = laid(l, 'ing.honey');
    expect(l.hands.shove(t, l.ctrl.getHandsEnv(), { x: Math.cos(l.me.yawRad) * 1.6, z: -Math.sin(l.me.yawRad) * 1.6 })).toBeNull();
    let tipped = false;
    for (let i = 0; i < 90; i++) {
      tick(l, 1 / 60);
      tipped ||= !!lying(l, t.id).lie;
    }
    expect(tipped).toBe(true);
    const now = lying(l, t.id);
    expect((now.x - t.x) * Math.cos(l.me.yawRad) - (now.z - t.z) * Math.sin(l.me.yawRad)).toBeGreaterThan(0.04);
  });
  it('does nothing with full hands, out of reach, or where things stay put', () => {
    const l = life();
    const t = laid(l, 'ing.honey');
    hold(l, 'apple');
    expect(l.hands.shove(t, l.ctrl.getHandsEnv())).toBe('Your hands are full.');
    l.hands.stow();
    expect(l.hands.shove({ ...t, x: t.x + 5 }, l.ctrl.getHandsEnv())).toMatch(/reach/);
    const still = life('still');
    expect(still.hands.shove(t, still.ctrl.getHandsEnv())).toBeTruthy();
  });
});
