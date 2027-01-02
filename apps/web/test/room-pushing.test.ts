import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, gripOn, groundPiles, lendsAHand, putOnSurface, residentDoing, roomLayout, toPiece } from '@lifesim/bundled';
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
  Object.assign((l.ctrl as unknown as { player: WorldActorState }).player, {
    ...spot(go),
    vx: 0,
    vz: 0,
    posture: 'stand',
    yawRad: Math.atan2(go.x, go.z),
  });
  return go;
}
const walk = (l: Life, go: { x: number; z: number } | null, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) l.ctrl.step(1 / 60, go ? { moveX: go.x, moveZ: go.z } : {});
};
/** Take hold of what they stand at, and walk. */
const shove = (l: Life, go: { x: number; z: number } | null, seconds: number) => {
  if (!l.ctrl.getPushing().hold) expect(l.ctrl.grabPiece()).toBe(true);
  walk(l, go, seconds);
};
const rest = (l: Life) => {
  l.ctrl.getPushing().letGo();
  walk(l, null, 1.5);
  const p = l.ctrl.getPushing();
  if (p.ripe) p.settle();
  // What went over falls first, and then it is saved.
  if (l.ctrl.getTumbling().active) {
    walk(l, null, 3);
    settlePushing(l.game);
  }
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
    shove(l, go, 1.2);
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
  it('only stands in the way of somebody who walks into it', () => {
    const l = life();
    for (const p of [light(l), l.room().standing.find((q) => q.of === 'sofa')!]) {
      const go = behind(l, p);
      const events = l.game.log.length;
      walk(l, go, 2);
      expect(at(l, p.key)).toMatchObject({ x: p.x, z: p.z, turn: p.turn });
      expect(l.ctrl.getPushing().active).toBe(false);
      const me = l.ctrl.getPlayer();
      const on = toPiece(p, me.x - l.room().mid.x, me.z - l.room().mid.z);
      expect(Math.abs(on.x) < p.w / 2 && Math.abs(on.z) < p.d / 2).toBe(false);
      expect(l.game.log.slice(events).filter((e) => e.type.startsWith('home.'))).toEqual([]);
    }
  });
  it('is knocked over or aside by somebody who runs into it, and what is heavy only moves a little', () => {
    const after = (key: string, way: { x: number; z: number }) => {
      const l = life();
      const p = standing(l, key);
      const go = behind(l, p, way);
      const { player } = l.ctrl as unknown as { player: WorldActorState };
      Object.assign(player, { x: player.x - go.x * 0.02, z: player.z - go.z * 0.02, vx: go.x * 3.2, vz: go.z * 3.2 });
      for (let i = 0; i < 90; i++) l.ctrl.step(1 / 60, { moveX: go.x, moveZ: go.z, sprint: true });
      rest(l);
      const now = standing(l, p.key);
      return { far: far(now, p), over: !!now.fallen };
    };
    const chair = after('chair', { x: 1, z: 0 });
    const sofa = after('sofa', { x: -1, z: 0 });
    expect(chair.over).toBe(true);
    expect(chair.far).toBeLessThan(1);
    expect(sofa.over).toBe(false);
    expect(sofa.far).toBeGreaterThan(0.02);
    expect(sofa.far).toBeLessThan(0.5);
  });
  it('shakes off what stands on it when somebody runs into it, and takes it along when it is dragged', () => {
    const laden = () => {
      const l = life();
      const at = { place: l.game.player.location, room: l.room().room };
      const pieces = [{ key: 'little', of: 'side-table', x: 0, z: 0, turn: 0, w: 0.45, d: 0.45, h: 0.5 }];
      l.game.emit('home.arrange', { ...at, layout: { w: l.room().w, d: l.room().d, pieces } });
      l.ctrl.syncFromGame(true);
      const top = l.ctrl.getSurfaces()[0]!;
      l.game.emit('item.add', { who: l.game.player.id, item: 'ing.olive-oil', qty: 1 });
      expect(putOnSurface(l.game, top, 'ing.olive-oil', top)).toBeNull();
      l.ctrl.syncFromGame(false);
      const bottle = () => l.ctrl.getLooseThings().find((t) => t.kind === 'item')!;
      expect(bottle().y).toBeCloseTo(top.y, 3);
      return { l, top, bottle, p: standing(l, 'little') };
    };
    const a = laden();
    const go = behind(a.l, a.p, { x: 1, z: 0 });
    const { player } = a.l.ctrl as unknown as { player: WorldActorState };
    Object.assign(player, { x: player.x - 0.02, vx: 5, vz: 0 });
    for (let i = 0; i < 40; i++) a.l.ctrl.step(1 / 60, { moveX: go.x, moveZ: go.z, sprint: true });
    walk(a.l, null, 4);
    settlePushing(a.l.game);
    a.l.ctrl.syncFromGame(false);
    expect(far(standing(a.l, 'little'), a.p)).toBeGreaterThan(0.1);
    // It fell over at least, and is saved like that.
    expect(groundPiles(a.l.game)[0]!.tilt).toBeDefined();
    expect(a.bottle().h).toBeLessThan(0.2);

    const b = laden();
    shove(b.l, behind(b.l, b.p, { x: 1, z: 0 }), 1.2);
    walk(b.l, null, 0.5);
    settlePushing(b.l.game);
    b.l.ctrl.syncFromGame(false);
    const now = standing(b.l, 'little');
    const [m, t] = [b.l.room().mid, b.bottle()];
    expect(far(now, b.p)).toBeGreaterThan(0.2);
    expect(t.y).toBeCloseTo(b.top.y, 1);
    expect(t.h).toBeGreaterThan(0.2);
    expect(Math.hypot(t.x - m.x - now.x, t.z - m.z - now.z)).toBeLessThan(0.3);
  });
  it('wakes a loose item resting at table height without up when the table is dragged away', () => {
    const l = life();
    const { mid, place, room, w, d } = l.room();
    l.game.emit('home.arrange', {
      place,
      room,
      layout: { w, d, pieces: [{ key: 'little', of: 'side-table', x: 0, z: 0, turn: 0, w: 0.5, d: 0.5 }] },
    });
    l.ctrl.syncFromGame(true);
    const top = l.ctrl.getSurfaces()[0]!;
    l.game.emit('world.ground.add', { id: 'loose1', place, room, x: mid.x, z: mid.z });
    l.game.emit('item.add', { who: l.game.player.id, item: 'ing.butter', qty: 1 });
    l.game.emit('storage.transfer', { who: l.game.player.id, from: 'person', to: 'ground:loose1', item: 'ing.butter', qty: 1 });
    l.game.emit('world.ground.rest', { things: [{ id: 'loose1', x: mid.x, z: mid.z, y: top.y, room }] });
    l.ctrl.syncFromGame(false);
    shove(l, behind(l, standing(l, 'little'), { x: 1, z: 0 }), 1.2);
    l.ctrl.getPushing().letGo();
    walk(l, null, 3.5);
    settlePushing(l.game);
    l.ctrl.syncFromGame(false);
    expect(far(standing(l, 'little'), { x: 0, z: 0 })).toBeGreaterThan(0.5);
    expect(groundPiles(l.game).find((p) => p.id === 'loose1')!.y!).toBeLessThan(0.15);
  });
  it('stops when they stop, instead of gliding on', () => {
    const l = life();
    const p = light(l);
    const go = behind(l, p);
    for (let i = 0; i < 180 && far(at(l, p.key), p) < 0.3; i++) shove(l, go, 1 / 60);
    const there = { ...at(l, p.key) };
    expect(far(there, p)).toBeGreaterThan(0.25);
    rest(l);
    expect(far(at(l, p.key), there)).toBeLessThan(0.08);
  });
  it('ends the same way for the same steps', () => {
    const run = () => {
      const l = life();
      const p = light(l);
      const go = behind(l, p);
      shove(l, go, 1.5);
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
      shove(l, go, 2.5);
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
    shove(l, go, 4);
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
    shove(l, go, 1.5);
    expect(l.ctrl.takeNotice()).toBe('Somebody is on it.');
    expect(far(at(l, p.key), p)).toBe(0);
  });
  it('is taken hold of where there is room for two hands, pulled back and turned', () => {
    const l = life();
    const p = light(l);
    const go = behind(l, p);
    expect(l.ctrl.pieceInReach()).toMatchObject({ key: p.key });
    shove(l, go, 1);
    const pushed = { ...at(l, p.key) };
    walk(l, { x: -go.x, z: -go.z }, 0.8);
    const back = { x: at(l, p.key).x - pushed.x, z: at(l, p.key).z - pushed.z };
    expect(back.x * go.x + back.z * go.z).toBeLessThan(-0.1);
    const { hold } = l.ctrl.getPushing();
    expect(Math.max(Math.abs(hold!.x) / (p.w / 2), Math.abs(hold!.z) / (p.d / 2))).toBeCloseTo(1, 2);
    const turn = at(l, p.key).turn;
    l.ctrl.getPushing().turning = 1;
    walk(l, null, 0.5);
    l.ctrl.getPushing().turning = 0;
    const round = ((at(l, p.key).turn - turn + 540) % 360) - 180;
    expect(round).toBeGreaterThan(15);
    // They went round with it: it is still in their hands.
    expect(l.ctrl.getPushing().hold).not.toBeNull();
    rest(l);
    expect(l.ctrl.getPushing().active).toBe(false);
  });
  it('is carried when it is light and short enough, and comes down where they put it', () => {
    const l = life();
    const p = light(l);
    const go = behind(l, p);
    expect(l.ctrl.grabPiece()).toBe(true);
    expect(l.ctrl.getHolding()).toMatchObject({ can: 'all', lift: null });
    expect(l.ctrl.liftPiece()).toBeNull();
    walk(l, go, 0.8);
    expect(draftIn(l.game.world)!.lifted.get(p.key)!.up).toBeGreaterThan(0.1);
    expect(far(at(l, p.key), p)).toBeGreaterThan(0.2);
    expect(l.ctrl.liftPiece()).toBeNull();
    walk(l, null, 0.5);
    expect(draftIn(l.game.world)!.lifted.get(p.key)!.up).toBe(0);
    rest(l);
    expect(far(standing(l, p.key), p)).toBeGreaterThan(0.2);
    expect(Game.replay(content, l.game.log).world).toEqual(l.game.world);
  });
  it('comes up high when it is light, with their back in it while it is dragged', () => {
    const l = life();
    const p = light(l);
    const go = behind(l, p);
    shove(l, go, 0.5);
    expect(Math.abs(l.ctrl.getPlayer().hands!.strain!)).toBeGreaterThan(0.05);
    expect(l.ctrl.liftPiece()).toBeNull();
    walk(l, null, 1.2);
    expect(draftIn(l.game.world)!.lifted.get(p.key)!.up).toBeGreaterThan(0.18);
  });
  it('is carried by two when it is too much for one', () => {
    const l = life();
    const me = l.game.player.id;
    const friends = Object.keys(l.game.world.characters).filter((id) => id !== me);
    for (const who of friends.slice(0, 5)) {
      l.game.emit('move', { who, to: l.game.player.location });
      l.game.emit('relation.add', { from: who, to: me, deltas: { affection: 60 } });
    }
    l.ctrl.syncFromGame(false);
    const sofa = l.room().standing.find((q) => q.of === 'sofa')!;
    const go = behind(l, sofa, { x: -1, z: 0 });
    expect(l.ctrl.grabPiece()).toBe(true);
    const alone = l.ctrl.getHolding()!;
    expect(alone.can).not.toBe('all');
    expect(alone.why).toMatch(/Too (long|heavy)/);
    expect(alone.ask.length).toBeGreaterThan(0);
    const { id } = alone.ask[0]!;
    expect(l.ctrl.askToHelp(id)).toBe(true);
    expect(l.ctrl.askToHelp(id)).toBe(false);
    // They count once they have got there, and not before. They walk round it, not through it.
    expect(l.ctrl.getHolding()).toMatchObject({ helpers: 0, coming: 1, ask: [] });
    const { residents } = l.ctrl as unknown as { residents: { list: () => WorldActorState[] } };
    const friend = () => residents.list().find((a) => a.id === id)!;
    const { mid } = l.room();
    for (let i = 0; i < 900 && !l.ctrl.getHolding()!.helpers; i++) {
      l.ctrl.step(1 / 60, {});
      const f = toPiece(sofa, friend().x - mid.x, friend().z - mid.z);
      expect(Math.abs(f.x) < sofa.w / 2 && Math.abs(f.z) < sofa.d / 2).toBe(false);
    }
    expect(l.ctrl.getHolding()).toMatchObject({ can: 'all', helpers: 1, coming: 0 });
    expect(far(friend(), l.ctrl.getPlayer())).toBeGreaterThan(0.8);
    expect(l.ctrl.liftPiece()).toBeNull();
    const there = { ...friend() };
    walk(l, go, 0.8);
    const gone = far(at(l, 'sofa'), sofa);
    expect(gone).toBeGreaterThan(0.1);
    expect(far(friend(), there)).toBeGreaterThan(gone * 0.5);
    // Called away, and it comes down.
    l.game.emit('move', { who: id, to: 'street' });
    (l.ctrl as unknown as { residents: { people: Map<string, unknown> } }).residents.people.delete(id);
    walk(l, null, 0.1);
    expect(l.ctrl.getPushing().hold!.with).toEqual([]);
    expect(l.ctrl.getPushing().hold!.lift).not.toBe('all');
  });
  it('gets help from friends only, and not from someone asleep or at work', () => {
    const l = life();
    const me = l.game.player.id;
    const who = Object.keys(l.game.world.characters).find((id) => id !== me)!;
    l.game.emit('move', { who, to: l.game.player.location });
    expect(lendsAHand(l.game, who)).toBe(false);
    l.game.emit('relation.add', { from: who, to: me, deltas: { affection: 60 } });
    const doing = residentDoing(l.game, who)!;
    expect(lendsAHand(l.game, who)).toBe(!doing.busy && !['work', 'sleep', 'shower', 'groom'].includes(doing.act));
  });
  it('isn’t written down at every save in between, only when they stop or do something else', () => {
    const l = life();
    const p = light(l);
    const go = behind(l, p);
    shove(l, go, 1.2);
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
