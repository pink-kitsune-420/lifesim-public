import { Game, loadMods } from '@lifesim/engine';
import {
  depthBetween,
  fitArrangement,
  fromPiece,
  furnitureBook,
  homeContainerId,
  pieceReach,
  readArrangement,
  roomFurniture,
  roomLayout,
  toPiece,
  type FurnitureDesign,
  type RoomArrangement,
  type RoomPiece,
} from '@lifesim/mod-core-life';
import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { arrangeBill, arrangeRoom, buildDesign, designsLeft, furnitureAt, homeSkillBonus, moveHome, packUpFurniture, placeFurnitureInRoom, settlePushed, whyNotArrange } from '../src'; // prettier-ignore

const life = (options: Record<string, string> = {}) => {
  const game = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
    seed: 7,
    player: { name: 'Test', pronouns: 'they', age: 24 },
    options,
  });
  const me = game.player.id;
  const home = game.player.homeId!;
  const room = (kind: string) => game.world.places[home]!.rooms?.find((r) => r.kind === kind)?.id ?? kind;
  return { game, me, home, room };
};
const replays = (game: Game) => expect(Game.replay(game.content, game.log).world).toEqual(game.world);
const piece = (key: string, x: number, z: number, more: Partial<RoomPiece> = {}): RoomPiece => ({ key, of: key, x, z, turn: 0, w: 1, d: 1, ...more });
const roomOf = (...pieces: RoomPiece[]): RoomArrangement => ({ w: 6, d: 5, pieces });
const chair = (): FurnitureDesign => ({ ...furnitureBook().starters().find((s) => s.id === 'chair')!.design, id: 'my-chair', name: 'My chair' }); // prettier-ignore

describe('where things are in a room', () => {
  it('turns the same way as everything else, and back', () => {
    const p = piece('a', 1, 2, { turn: 90 });
    const front = fromPiece(p, 0, 1);
    expect(front.x).toBeCloseTo(2);
    expect(front.z).toBeCloseTo(2);
    for (const turn of [0, 37, 215]) {
      const at = fromPiece({ ...p, turn }, 0.3, -0.7);
      const back = toPiece({ ...p, turn }, at.x, at.z);
      expect(back.x).toBeCloseTo(0.3);
      expect(back.z).toBeCloseTo(-0.7);
    }
    expect(pieceReach({ w: 2, d: 1, turn: 90 }).x).toBeCloseTo(0.5);
    expect(pieceReach({ w: 2, d: 1, turn: 45 }).x).toBeCloseTo(1.5 * Math.SQRT1_2);
  });

  it('knows at any angle whether two pieces are in each other', () => {
    expect(depthBetween(piece('a', 0, 0), piece('b', 0.9, 0))).toBeCloseTo(0.1);
    expect(depthBetween(piece('a', 0, 0), piece('b', 1.3, 0))).toBeCloseTo(-0.3);
    // Corner to corner: their boxes overlap, they don't.
    expect(depthBetween(piece('a', 0, 0, { turn: 45 }), piece('b', 1.1, 1.1, { turn: 45 }))).toBeLessThan(0);
    expect(depthBetween(piece('a', 0, 0, { w: 3, d: 0.2, turn: 30 }), piece('b', 1.1, -0.65, { w: 0.2, d: 0.2 }))).toBeGreaterThan(0);
  });
});

describe('reading an arrangement', () => {
  it('keeps what is proper and says what it left out', () => {
    const { arrangement, notes } = readArrangement({
      w: 1e9,
      d: 4,
      pieces: [
        { of: 'sofa', x: 1, z: 1e9, w: 2, d: 0.9, turn: -90, own: true, wall: 'roof', evil: 1 },
        { of: 'sofa', x: 0, z: 0, w: 2, d: 0.9, turn: Infinity },
        { of: '__proto__', x: 0, z: 0, w: 1, d: 1 },
        { of: 'constructor', x: 0, z: 0, w: 1, d: 1 },
        { of: 'bed', x: NaN, z: 0, w: 1, d: 1 },
        null,
      ],
    });
    expect(arrangement).toEqual({
      w: 60,
      d: 4,
      pieces: [
        { key: 'sofa', of: 'sofa', own: true, x: 1, z: 30, turn: 270, w: 2, d: 0.9 },
        { key: 'sofa-2', of: 'sofa', x: 0, z: 0, turn: 0, w: 2, d: 0.9 },
      ],
    });
    expect(notes).toHaveLength(1);
    for (const bad of [null, 3, [], {}, { w: 3, d: 3 }, { w: 'x', d: 3, pieces: [] }]) expect(readArrangement(bad).arrangement).toBeNull();
    expect(readArrangement({ w: 3, d: 3, pieces: Array(500).fill({ of: 'a', x: 0, z: 0, w: 1, d: 1 }) }).arrangement!.pieces).toHaveLength(120);
  });
});

describe('the same arrangement in another room', () => {
  const made = roomOf(
    piece('bookcase', -2.45, 1, { w: 1, d: 0.35, turn: 90, x: -2.8 }),
    piece('table', 0, 0.2, { w: 1.4, d: 0.8 }),
    piece('chair', 0, 0.85, { w: 0.44, d: 0.44, turn: 180 }),
    piece('bed', 2.2, -1.45, { w: 1.5, d: 2 }),
  );
  it('keeps what stands at a wall at that wall, and a chair at its table', () => {
    const { arrangement, left } = fitArrangement(made, 9, 7);
    expect(left).toEqual([]);
    const at = Object.fromEntries(arrangement.pieces.map((p) => [p.key, p]));
    expect(at.bookcase!.x).toBeCloseTo(-4.3);
    expect(at.bed!.x).toBeCloseTo(3.7);
    expect(at.bed!.z).toBeCloseTo(-2.45);
    expect(at.table!.x).toBeCloseTo(0);
    expect(at.chair!.z - at.table!.z).toBeCloseTo(0.65);
    expect(fitArrangement(made, 6, 5).arrangement).toBe(made);
  });
  it('names what does not fit, and never makes anything smaller', () => {
    const { arrangement, left } = fitArrangement(made, 2.4, 2.4);
    expect(left.length).toBeGreaterThan(0);
    expect(arrangement.pieces.length + left.length).toBe(4);
    for (const p of arrangement.pieces) expect(p.w).toBe(made.pieces.find((q) => q.key === p.key)!.w);
    for (const p of arrangement.pieces) {
      const r = pieceReach(p);
      expect(Math.abs(p.x) + r.x).toBeLessThanOrEqual(1.26);
      expect(Math.abs(p.z) + r.z).toBeLessThanOrEqual(1.26);
    }
  });
});

describe('arranging a room', () => {
  it('saves the whole room in one go, puts it back and survives a replay', () => {
    const { game, me, home, room } = life();
    const living = room('living');
    const next = roomOf(piece('sofa', 1, 1, { turn: 30 }), piece('tv', -2, 0), piece('plant', 2, 2, { hidden: true }));
    expect(arrangeRoom(game, me, home, living, next)).toMatchObject({ ok: true });
    expect(roomLayout(game.world, home, living)).toEqual(next);
    replays(game);
    arrangeRoom(game, me, home, living, null);
    expect(game.world.flags.roomLayouts).toBeUndefined();
    replays(game);
  });

  it('only where it is yours, unless the world says anywhere', () => {
    const elsewhere = (g: Game) => Object.values(g.world.places).find((p) => p.kind === 'cafe')!.id;
    const a = life();
    expect(whyNotArrange(a.game, a.me, a.home)).toBeNull();
    expect(whyNotArrange(a.game, a.me, elsewhere(a.game))).toContain('isn’t yours');
    expect(arrangeRoom(a.game, a.me, elsewhere(a.game), 'x', roomOf()).ok).toBe(false);
    const b = life({ 'home.arrange-where': 'anywhere' });
    expect(whyNotArrange(b.game, b.me, elsewhere(b.game))).toBeNull();
  });

  it('fetches what is at hand, buys the rest and packs up what is gone', () => {
    const { game, me, home, room } = life();
    const living = room('living');
    game.give(me, 'sofa', 1);
    game.setStats(me, { money: 400 });
    const lamp = game.content.items.get('floor-lamp')!.price!;
    const next = roomOf(
      piece('a', 0, 0, { of: 'sofa', own: true }),
      piece('b', 2, 0, { of: 'floor-lamp', own: true }),
      piece('c', -2, 0, { of: 'floor-lamp', own: true }),
    );
    const bill = arrangeBill(game, me, home, living, next);
    expect(bill.total).toBe(lamp * 2);
    expect(bill.lines.find((l) => l.id === 'sofa')).toMatchObject({ more: 1, fetched: 1 });
    expect(arrangeRoom(game, me, home, living, next).ok).toBe(true);
    expect(game.stat(me, 'money')).toBe(400 - lamp * 2);
    expect(game.has(me, 'sofa')).toBe(0);
    expect([...furnitureAt(game, home)].sort()).toEqual(['floor-lamp', 'floor-lamp', 'sofa']);
    expect(roomFurniture(game, home).map((f) => [f.key, f.roomId])).toEqual(expect.arrayContaining([['a', living], ['b', living], ['c', living]])); // prettier-ignore

    // The one that is taken away is the one that goes, and the other stays put.
    expect(arrangeRoom(game, me, home, living, { ...next, pieces: next.pieces.filter((p) => p.key !== 'b') }).ok).toBe(true);
    expect(roomLayout(game.world, home, living)!.pieces.map((p) => p.key)).toEqual(['a', 'c']);
    expect(furnitureAt(game, home).filter((id) => id === 'floor-lamp')).toHaveLength(1);
    expect(arrangeBill(game, me, home, living, next).total).toBe(0);
    // Packed up from the furniture screen, it leaves the room as well.
    packUpFurniture(game, home, 'sofa');
    expect(roomLayout(game.world, home, living)!.pieces.map((p) => p.key)).toEqual(['c']);
    replays(game);
  });

  it('asks for the money first and changes nothing without it', () => {
    const { game, me, home, room } = life();
    game.setStats(me, { money: 3 });
    const before = structuredClone(game.world);
    const res = arrangeRoom(game, me, home, room('living'), roomOf(piece('a', 0, 0, { of: 'bookshelf', own: true })));
    expect(res).toMatchObject({ ok: false });
    expect(res.message).toContain('costs');
    expect(arrangeRoom(game, me, home, room('living'), roomOf(piece('a', 0, 0, { of: 'no-such-thing', own: true }))).ok).toBe(false);
    expect(game.world).toEqual(before);
  });

  it('makes more of a design, which are paid for once where designs cost money', () => {
    const { game, me, home, room } = life({ 'home.designs': 'paid' });
    game.setStats(me, { money: 5000 });
    buildDesign(game, me, home, chair(), room('living'));
    const four = roomOf(...[0, 1, 2, 3].map((i) => piece(`c${i}`, i - 1.5, 0, { of: 'my-chair', own: true, w: 0.45, d: 0.5 })));
    const cost = arrangeBill(game, me, home, room('living'), four).total;
    expect(cost).toBeGreaterThan(0);
    arrangeRoom(game, me, home, room('living'), four);
    const left = game.stat(me, 'money');
    arrangeRoom(game, me, home, room('living'), roomOf(four.pieces[0]!));
    expect(designsLeft(game, 'my-chair')).toBe(3);
    expect(arrangeBill(game, me, home, room('kitchen'), four).total).toBe(cost / 3);
    arrangeRoom(game, me, home, room('living'), four);
    expect(game.stat(me, 'money')).toBe(left);
    replays(game);
  });

  it('counts a skill bonus once for each kind', () => {
    const { game, me, home, room } = life();
    game.give(me, 'study-desk', 2);
    const two = roomOf(piece('a', -1, 0, { of: 'study-desk', own: true }), piece('b', 1, 0, { of: 'study-desk', own: true }));
    arrangeRoom(game, me, home, room('living'), two);
    expect(furnitureAt(game, home)).toHaveLength(2);
    expect(homeSkillBonus(game, home, 'skill.computing')).toBeCloseTo(1.2);
  });

  it('lets things find their own spot when they were only set up, or carried to another room', () => {
    const { game, me, home, room } = life();
    game.give(me, 'houseplant', 2);
    arrangeRoom(game, me, home, room('living'), roomOf(piece('a', 0, 0, { of: 'houseplant', own: true })));
    placeFurnitureInRoom(game, me, home, 'houseplant', room('bedroom'));
    expect(roomFurniture(game, home).map((f) => [f.roomId, f.key])).toEqual([
      [room('living'), 'a'],
      [room('bedroom'), undefined],
    ]);
    packUpFurniture(game, home, 'houseplant');
    game.emit('home.placeInRoom', { place: home, item: 'houseplant', room: room('bedroom') });
    expect(roomFurniture(game, home).map((f) => [f.roomId, f.key])).toEqual([[room('bedroom'), undefined]]);
    expect(roomLayout(game.world, home, room('living'))!.pieces).toEqual([]);
    replays(game);
  });

  it('takes the things along to a new home, but not the old room', () => {
    const { game, me, home, room } = life();
    game.give(me, 'sofa', 1);
    arrangeRoom(game, me, home, room('living'), roomOf(piece('a', 0, 0, { of: 'sofa', own: true })));
    const to = Object.values(game.world.places).find((p) => p.id !== home && p.tags.includes('home') && !p.tags.includes('dorm') && !p.owner)?.id;
    if (!to) return;
    moveHome(game, me, to);
    expect(furnitureAt(game, to)).toContain('sofa');
    expect(game.world.flags.roomLayouts).toBeUndefined();
    replays(game);
  });
});

describe('what was pushed', () => {
  it('writes the room down the first time, and then only what moved', () => {
    const { game, me, home, room } = life();
    const living = room('living');
    const whole = roomOf(piece('sofa', 0, 0), piece('hearth', 2, -2, { fixed: true }));
    game.emit('world.ground.add', { id: 'g1', place: home, room: living, x: 0.1, z: 0, up: true });
    expect(settlePushed(game, me, home, living, [{ key: 'sofa', x: 0.4, z: 0, turn: 3 }], whole, [{ id: 'g1', x: 0.5, z: 0 }])).toBe(true);
    expect(roomLayout(game.world, home, living)!.pieces[0]).toMatchObject({ key: 'sofa', x: 0.4, turn: 3 });
    expect((game.world.flags.groundItems as Record<string, { x: number }>).g1!.x).toBe(0.5);
    const n = game.log.length;
    settlePushed(game, me, home, living, [{ key: 'sofa', x: 0.6, z: 0, turn: 3 }, { key: 'hearth', x: 0, z: 0, turn: 0 }], whole); // prettier-ignore
    expect(game.log.length).toBe(n + 1);
    expect(roomLayout(game.world, home, living)!.pieces[1]).toMatchObject({ x: 2, z: -2 });
    replays(game);
  });
  it('not where it is switched off, and things in the stash are left alone', () => {
    const { game, me, home, room } = life({ 'home.pushing': 'off' });
    expect(settlePushed(game, me, home, room('living'), [{ key: 'a', x: 0, z: 0, turn: 0 }], roomOf(piece('a', 1, 1)))).toBe(false);
    expect(homeContainerId(home, 'general')).toBeTruthy();
  });
});
