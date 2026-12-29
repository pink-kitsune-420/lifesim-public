// The town's own drawings: the rules name a place, and the view finds the wall.
import { beforeAll, describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, drawingsOf, keeperOfPlace, modsForSetting, packStrokes, placesWithWalls } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { OpenWorld } from '../src/lib/world/open-world';
import { Residents } from '../src/lib/world/residents';
import { SeenDrawings } from '../src/lib/world/seen-drawings';
import { houseOf, patchesUnder, SIDES } from '../src/lib/world/drawn-walls';
import { TownWalls } from '../src/lib/world/town-walls';

const SETTINGS = ['city', 'aldermere', 'sunreach', 'wrenfield', 'farlight'];
function make(setting: string) {
  const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS));
  const sc = content.scenarios.all().find((x) => content.scenarios.ownerOf(x.id) === setting)!;
  const game = Game.create(content, sc.id, { seed: 5, player: { name: 'Alex', pronouns: 'they', age: 25 }, options: { 'drawing.town': false } });
  return { game, open: new OpenWorld(game.world), walls: new TownWalls(() => game.world) };
}
const strokes = packStrokes([{ color: 5, width: 1, points: Array.from({ length: 20 }, (_, i) => [i / 19, 0.5] as const) }]);
const put = (game: Game, place: string, more: object = {}) =>
  game.emit('drawing.town', {
    by: 'somebody',
    tool: 'chalk',
    place,
    w: 1,
    h: 0.9,
    strokes,
    what: 'a cat',
    at: game.world.time,
    until: game.world.time,
    ...more,
  });

describe.each(SETTINGS)('walls in %s', (setting) => {
  let it_: ReturnType<typeof make>;
  beforeAll(() => {
    it_ = make(setting);
  });
  it('has room at every place anybody draws at, each in a spot of its own', () => {
    const { game, open, walls } = it_;
    const places = placesWithWalls(game.world);
    for (const p of places) for (const beside of [false, true]) put(game, p.id, beside ? { beside } : {});
    const all = drawingsOf(game.world);
    expect(all).toHaveLength(places.length * 2);
    const spots = all.map((d) => ({ d, spot: walls.of(open, d) }));
    expect(spots.filter((s) => !s.spot).map((s) => `${s.d.place}${s.d.beside ? '+' : ''}`)).toEqual([]);
    for (const [i, a] of spots.entries())
      for (const b of spots.slice(0, i))
        if (a.spot!.face === b.spot!.face)
          expect(
            Math.hypot(a.spot!.x - b.spot!.x, a.spot!.z - b.spot!.z) > (a.spot!.w + b.spot!.w) / 2 ||
              Math.abs(a.spot!.y - b.spot!.y) >= Math.min(a.spot!.h, b.spot!.h),
          ).toBe(true);
    // Everyone who looks finds them where the others do.
    const other = { open: new OpenWorld(game.world), walls: new TownWalls(() => game.world) };
    for (const { d, spot } of [...spots].reverse()) expect(other.walls.of(other.open, d)).toEqual(spot);
  });
  it('has room for the longest words too', () => {
    const { game, open } = it_;
    const walls = new TownWalls(() => game.world);
    game.emit('drawing.gone', { ids: drawingsOf(game.world).map((d) => d.n) });
    for (const p of placesWithWalls(game.world)) put(game, p.id, { w: 2.4, h: 0.88 });
    expect(
      drawingsOf(game.world)
        .filter((d) => !walls.of(open, d))
        .map((d) => d.place),
    ).toEqual([]);
  });
  it('leaves room to stand before them', () => {
    const { game, open, walls } = it_;
    const tight = drawingsOf(game.world).filter((d) => {
      const at = walls.standAt(walls.of(open, d)!);
      return open.blocked(at.x, at.z, 0.2);
    });
    expect(tight.map((d) => `${d.place}${d.beside ? '+' : ''}`)).toEqual([]);
  });
});

describe('somebody at a wall', () => {
  it('stands there and draws, and it grows', () => {
    const { game, open, walls } = make('city');
    const c = game.char('tom');
    const place = c.location;
    put(game, placesWithWalls(game.world)[1]!.id, { by: 'tom', until: game.world.time + 40 });
    expect(place).toBeTruthy();
    const d = drawingsOf(game.world)[0]!;
    const spot = walls.of(open, d)!;
    const seen = new SeenDrawings(walls);
    const people = new Residents(game);
    const look = () => seen.of(game, open, spot, null)[0]?.strokes.length ?? 0;
    expect(look()).toBe(0);
    game.world.time += 20;
    const half = look();
    expect(half).toBeGreaterThan(0);
    people.syncStreet(d.place!, 'out', spot, open, null, undefined, walls);
    const tom = people.list().find((a) => a.id === 'tom')!;
    // Nobody drives while they draw, whatever the traffic made of it.
    people.syncStreet(d.place!, 'out', spot, open, null, new Set(['tom']), walls);
    expect(people.list().some((a) => a.id === 'tom')).toBe(true);
    expect(tom).toMatchObject({ motion: 'chalking', doing: 'drawing a cat on the wall' });
    const { out } = SIDES[spot.face];
    expect((tom.x - spot.x) * out[0] + (tom.z - spot.z) * out[1]).toBeCloseTo(0.62, 1);
    game.world.time += 20;
    expect(look()).toBe(d.strokes.length);
    expect(look()).toBeGreaterThan(half);
    expect(seen.of(game, open, spot, null)).toBe(seen.of(game, open, spot, null));
  });
  it('hangs on the house it is on, also next door', () => {
    const { game, open, walls } = make('city');
    for (const p of placesWithWalls(game.world)) put(game, p.id, { beside: true });
    const seen = new SeenDrawings(walls);
    for (const d of drawingsOf(game.world)) {
      const spot = walls.of(open, d)!;
      const shown = seen.of(game, open, spot, null).find((k) => k.n === d.n)!;
      const houses = open.near(spot.x, spot.z, 40).flatMap((c) => c.objects);
      const o = houseOf(houses, shown)!;
      expect(patchesUnder(o, o.parts, shown).length, d.place).toBeGreaterThan(0);
    }
  });
  it('knows who keeps a place', () => {
    const { game } = make('aldermere');
    expect(keeperOfPlace(game.world, 'market.goose')?.id).toBe('wenna');
  });
});
