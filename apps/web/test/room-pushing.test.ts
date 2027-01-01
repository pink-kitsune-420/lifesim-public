import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, gripOn, groundPiles, putOnSurface, roomLayout, toPiece } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { draftIn, type StandingPiece } from '../src/lib/world/arranged-room';
import { heftOf } from '../src/lib/world/piece-weight';
import { recordWorldPosition, settlePushing, WorldController, type WorldActorState } from '../src/lib/world/world-controller';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const life = (pushing = 'real', where = 'anywhere') => {
  const game = Game.create(content, 'city.new-in-town', {
    seed: 7,
    player: { name: 'Alex', pronouns: 'they', age: 25 },
    options: { 'home.arrange-where': where, 'home.pushing': pushing },
  });
  const ctrl = new WorldController(game);
  return { game, ctrl, room: () => ctrl.getRoomNow()! };
};
type Life = ReturnType<typeof life>;
const standing = (l: Life, key: string): StandingPiece => l.room().standing.find((p) => p.key === key)!;
/** Where a piece is just now, on the move or not. */
const at = (l: Life, key: string) => draftIn(l.game.world)?.lifted.get(key) ?? standing(l, key);
/** Stand right behind a piece, on the side where there is the most room ahead of it, or on a given one. */
function behind(l: Life, p: StandingPiece, way?: { x: number; z: number }): { x: number; z: number } {
  const { mid, w, d } = l.room();
  const s = Math.abs(Math.round(p.turn / 90) % 2);
  const [hx, hz] = s ? [p.d / 2, p.w / 2] : [p.w / 2, p.d / 2];
  const ways = [{ x: 1, z: 0 }, { x: -1, z: 0 }, { x: 0, z: 1 }, { x: 0, z: -1 }]; // prettier-ignore
  const spot = (g: { x: number; z: number }) => ({ x: mid.x + p.x - g.x * (hx + 0.37), z: mid.z + p.z - g.z * (hz + 0.37) });
  const fits = ways.filter((g) => {
    const to = spot(g);
    const free = l.ctrl.getZone().clampPosition(to.x, to.z, 0.34);
    return Math.hypot(free.x - to.x, free.z - to.z) < 0.03;
  });
  const ahead = (g: { x: number; z: number }) => (g.x ? w / 2 - g.x * p.x - hx : d / 2 - g.z * p.z - hz);
  const go = way ?? fits.sort((a, b) => ahead(b) - ahead(a))[0]!;
  expect(go, `no side of ${p.key} is free`).toBeDefined();
  Object.assign((l.ctrl as unknown as { player: WorldActorState }).player, { ...spot(go), vx: 0, vz: 0, posture: 'stand' });
  return go;
}
const walk = (l: Life, go: { x: number; z: number } | null, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) l.ctrl.step(1 / 60, go ? { moveX: go.x, moveZ: go.z } : {});
};
const rest = (l: Life) => {
  walk(l, null, 1.5);
  const p = l.ctrl.getPushing();
  if (p.ripe) p.settle();
  l.ctrl.syncFromGame(false);
};
const far = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

describe('how furniture holds to the floor', () => {
  const l = life();
  it('goes by what it stands on and what is under that', () => {
    const on = (feet: string, floor: string, dry = 1) => gripOn(l.game, feet, floor, dry);
    expect(on('wood', 'boards').starts).toBeGreaterThan(on('wood', 'boards').slides);
    expect(on('rubber', 'tiles').starts).toBeGreaterThan(on('felt', 'tiles').starts);
    expect(on('wood', 'carpet').starts).toBeGreaterThan(on('wood', 'boards').starts);
    expect(on('wood', 'tiles', 0.1).starts).toBeLessThan(0.1);
    expect(on('castors', 'boards').starts).toBeLessThan(0.1);
    // Wheels sink into a carpet.
    expect(on('castors', 'carpet').slides).toBeGreaterThan(on('castors', 'boards').slides * 2);
    expect(on('no-such-feet', 'no-such-floor')).toEqual(on('wood', 'boards'));
  });
  it('knows what each room has underfoot', () => {
    expect(['boards', 'tiles', 'mats', 'rubber', 'earth', 'flags']).toContain(l.room().floor);
  });
});

describe('what furniture weighs', () => {
  const l = life();
  const kg = (of: string, w = 1, d = 0.5, more = {}) =>
    heftOf(l.game, l.room().place, { key: of, of, x: 0, z: 0, turn: 0, w, d, h: 0.8, label: of, ...more }).kg;
  it('goes by what it is and how big it is', () => {
    expect(kg('chair', 0.48, 0.5)).toBeLessThan(8);
    expect(kg('sofa', 1.9, 0.9)).toBeGreaterThan(35);
    expect(kg('sofa', 2.4, 0.9)).toBeGreaterThan(kg('sofa', 1.9, 0.9));
    expect(kg('sink')).toBe(Infinity);
    expect(kg('chair', 0.5, 0.5, { fixed: true })).toBe(Infinity);
    expect(kg('something-new')).toBeGreaterThan(3);
  });
});

describe('pushing furniture about', () => {
  // Something light enough, with a free side.
  const light = (l: Life): StandingPiece =>
    l
      .room()
      .standing.filter((p) => !p.hidden && !p.wall && !p.fixed && !(p.y ?? 0) && p.h > 0.3)
      .map((p) => ({ p, kg: heftOf(l.game, l.room().place, p).kg }))
      .sort((a, b) => a.kg - b.kg)[0]!.p;

  it('moves it while they keep walking, and saves it once when it stands', () => {
    const l = life();
    const p = light(l);
    const go = behind(l, p);
    const events = l.game.log.length;
    walk(l, go, 0.15);
    expect(l.ctrl.getPushing().active).toBe(false);
    walk(l, go, 1.2);
    expect(far(at(l, p.key), p), p.key).toBeGreaterThan(0.1);
    expect(l.game.log.length).toBe(events);
    rest(l);
    expect(l.ctrl.getPushing().active).toBe(false);
    expect(draftIn(l.game.world)).toBeUndefined();
    const said = l.game.log.slice(events).map((e) => e.type);
    expect(said.filter((t) => t.startsWith('home.'))).toEqual(['home.arrange', 'home.nudge']);
    expect(far(standing(l, p.key), p)).toBeGreaterThan(0.1);
    // Everything else is where it was.
    expect(l.room().standing.length).toBe(roomLayout(l.game.world, l.room().place, l.room().room)!.pieces.filter((q) => !q.hidden).length);
    expect(Game.replay(content, l.game.log).world).toEqual(l.game.world);
  });
  it('takes a bump for a bump: a heavy thing only moves when somebody keeps at it', () => {
    const l = life();
    const sofa = l.room().standing.find((p) => p.of === 'sofa')!;
    const go = behind(l, sofa);
    const events = l.game.log.length;
    walk(l, go, 0.5);
    rest(l);
    expect(standing(l, 'sofa')).toMatchObject({ x: sofa.x, z: sofa.z, turn: sofa.turn });
    expect(l.game.log.slice(events).filter((e) => e.type.startsWith('home.'))).toEqual([]);
    walk(l, go, 1.6);
    expect(far(at(l, 'sofa'), sofa)).toBeGreaterThan(0.1);
  });
  it('stops when they stop, instead of gliding on', () => {
    const l = life();
    const p = light(l);
    const go = behind(l, p);
    for (let i = 0; i < 180 && far(at(l, p.key), p) < 0.3; i++) walk(l, go, 1 / 60);
    const there = { ...at(l, p.key) };
    expect(far(there, p)).toBeGreaterThan(0.25);
    rest(l);
    expect(far(at(l, p.key), there)).toBeLessThan(0.08);
  });
  it('ends the same way for the same steps', () => {
    const run = () => {
      const l = life();
      const p = light(l);
      walk(l, behind(l, p), 1.5);
      rest(l);
      return l.room().standing.map(({ key, x, z, turn }) => ({ key, x, z, turn }));
    };
    expect(run()).toEqual(run());
  });
  it('never leaves them standing in it, and never goes through a wall', () => {
    const l = life('easy');
    const { w, d } = l.room();
    for (const p of l
      .room()
      .standing.filter((q) => !q.hidden && !q.wall && !q.fixed && !(q.y ?? 0) && q.h > 0.3)
      .slice(0, 5)) {
      const now = standing(l, p.key);
      const go = behind(l, now);
      walk(l, go, 2.5);
      const it = at(l, p.key);
      const me = l.ctrl.getPlayer();
      const on = toPiece({ ...now, ...it }, me.x - l.room().mid.x, me.z - l.room().mid.z);
      expect(Math.abs(on.x) < p.w / 2 - 0.02 && Math.abs(on.z) < p.d / 2 - 0.02, p.key).toBe(false);
      const a = (it.turn * Math.PI) / 180;
      const [rx, rz] = [
        (Math.abs(Math.cos(a)) * p.w + Math.abs(Math.sin(a)) * p.d) / 2,
        (Math.abs(Math.sin(a)) * p.w + Math.abs(Math.cos(a)) * p.d) / 2,
      ];
      expect(Math.abs(it.x) + rx, p.key).toBeLessThan(w / 2 + 0.03);
      expect(Math.abs(it.z) + rz, p.key).toBeLessThan(d / 2 + 0.03);
      rest(l);
    }
  });
  it('stops at the stairs', () => {
    const l = life('easy');
    const now = l.room();
    const stairs = now.built.find((b) => !b.way)!;
    const edge = stairs.x + stairs.w / 2;
    const chair = { key: 'seat', of: 'armchair', x: edge + 0.8, z: stairs.z, w: 0.8, d: 0.75, turn: 0 };
    l.game.emit('home.arrange', { place: now.place, room: now.room, layout: { w: now.w, d: now.d, pieces: [chair] } });
    l.ctrl.syncFromGame(false);
    const go = behind(l, standing(l, 'seat'), { x: -1, z: 0 });
    walk(l, go, 4);
    const it = at(l, 'seat');
    expect(it.x).toBeLessThan(chair.x - 0.2);
    expect(it.x - 0.4).toBeGreaterThan(edge - 0.03);
  });
  it('can be switched off, and stays off in places that aren’t theirs', () => {
    const l = life('off');
    const p = light(l);
    walk(l, behind(l, p), 2);
    expect(at(l, p.key)).toMatchObject({ x: p.x, z: p.z });
    expect(l.ctrl.getPushing().active).toBe(false);
  });
  it('says why when it won’t budge', () => {
    const l = life();
    const p = light(l);
    const go = behind(l, p);
    const who = {
      id: 'x',
      x: l.room().mid.x + p.x,
      z: l.room().mid.z + p.z,
      y: 0,
      posture: 'sit',
      locomotion: 'idle',
      roomId: 'living',
      kind: 'npc',
      name: 'X',
    };
    (l.ctrl as unknown as { residents: { list: () => unknown[] } }).residents.list = () => [who];
    walk(l, go, 1.5);
    expect(l.ctrl.takeNotice()).toBe('Somebody is on it.');
    expect(far(at(l, p.key), p)).toBe(0);
  });
  it('can be taken hold of and pulled back', () => {
    const l = life();
    const p = light(l);
    const go = behind(l, p);
    const me = () => l.ctrl.getPlayer();
    expect(l.ctrl.getPushing().inReach(me())).toBeNull();
    walk(l, go, 1);
    const pushed = { ...at(l, p.key) };
    expect(l.ctrl.getPushing().inReach(me())).toMatchObject({ key: p.key });
    expect(l.ctrl.getPushing().grab(me(), l.room())).toBe(true);
    walk(l, { x: -go.x, z: -go.z }, 0.8);
    expect(far(at(l, p.key), pushed)).toBeGreaterThan(0.1);
    const back = { x: at(l, p.key).x - pushed.x, z: at(l, p.key).z - pushed.z };
    expect(back.x * go.x + back.z * go.z).toBeLessThan(-0.1);
    l.ctrl.getPushing().letGo();
    rest(l);
    expect(l.ctrl.getPushing().active).toBe(false);
    // And again, now that it stands somewhere else: their hands are on it, not where it was.
    walk(l, go, 0.8);
    rest(l);
    expect(l.ctrl.getPushing().grab(me(), l.room())).toBe(true);
    const { hold } = l.ctrl.getPushing();
    const it = standing(l, p.key);
    expect(Math.abs(hold!.x)).toBeLessThanOrEqual(it.w / 2 + 0.01);
    const to = { x: me().x - l.room().mid.x - it.x, z: me().z - l.room().mid.z - it.z };
    const a = (it.turn * Math.PI) / 180;
    const hand = { x: hold!.x * Math.cos(a) + hold!.z * Math.sin(a), z: hold!.z * Math.cos(a) - hold!.x * Math.sin(a) };
    expect(far(hand, to)).toBeLessThan(0.7);
  });
  it('isn’t written down at every save in between, only when they stop or do something else', () => {
    const l = life();
    const p = light(l);
    walk(l, behind(l, p), 1.2);
    const events = l.game.log.length;
    recordWorldPosition(l.game);
    expect(l.game.log.slice(events).filter((e) => e.type.startsWith('home.'))).toEqual([]);
    settlePushing(l.game);
    l.ctrl.syncFromGame(false);
    const saved = roomLayout(l.game.world, l.room().place, l.room().room)!.pieces.find((q) => q.key === p.key)!;
    expect(far(saved, at(l, p.key))).toBeLessThan(0.005);
    const again = new WorldController(Game.load(content, l.game.save()).game);
    expect(
      far(
        again.getRoomNow()!.standing.find((q) => q.key === p.key)!,
        saved,
      ),
    ).toBeLessThan(0.005);
    rest(l);
    expect(Game.replay(content, l.game.log).world).toEqual(l.game.world);
  });
});
