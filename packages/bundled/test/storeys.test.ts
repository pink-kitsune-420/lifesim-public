import { describe, expect, it } from 'vitest';
import { Game, loadMods, type Place, type RoomDef } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  enterRoom,
  currentRoomOf,
  floorplanDoorPath,
  floorplanOfPlace,
  floorplanPath,
  levelOf,
  modsForSetting,
  packToMod,
  renderInteriorFloorplanSvg,
  roomsOfPlace,
} from '../src';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const medieval = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS)).content;
const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const games = [
  ...content.scenarios.all().map((s) => Game.create(content, s.id, { seed: 3, player })),
  Game.create(medieval, 'aldermere.cottage', { seed: 3, player }),
];
const places = games.flatMap((g) => Object.values(g.world.places));

const room = (id: string, level = 0, stairs?: string): RoomDef => ({ id, name: id, kind: 'living', description: '', level, stairs });
const house = (...rooms: RoomDef[]): Place =>
  ({ id: 'x', name: 'Tower', district: 'd', kind: 'home', tags: [], description: '', public: true, viewpoint: 'interior', rooms }) as Place;

describe('storeys', () => {
  it('joins every room of every building, with a flight between storeys and a doorway between rooms', () => {
    let tall = 0;
    for (const place of places) {
      const plan = floorplanOfPlace(place);
      if (!plan) continue;
      if (plan.levels) tall++;
      const byId = new Map(plan.rooms.map((r) => [r.room.id, r]));
      expect(plan.rooms.map((r) => r.room.id).sort(), place.id).toEqual(
        roomsOfPlace(place)
          .map((r) => r.id)
          .sort(),
      );
      for (const r of plan.rooms) {
        expect(floorplanDoorPath(plan, plan.entrance.roomId, r.room.id), `${place.id}/${r.room.id}`).toBeDefined();
        const sides: string[] = [];
        for (const d of plan.rooms.flatMap((q) => q.doors)) {
          const [a, b] = [byId.get(d.a)!, byId.get(d.b)!];
          expect(!!d.stairs).toBe(levelOf(a.room) !== levelOf(b.room));
          if (d.stairs) expect(levelOf(b.room)).toBeGreaterThan(levelOf(a.room));
          if (d.stairs && a === r) sides.push(d.stairs.lower);
          if (d.stairs && b === r) sides.push(d.stairs.upper);
        }
        expect(new Set(sides).size, `${place.id}/${r.room.id} has two flights on one wall`).toBe(sides.length);
      }
      expect(levelOf(byId.get(plan.entrance.roomId)!.room)).toBe(0);
    }
    expect(tall).toBeGreaterThan(6);
  });

  it('keeps buildings of one storey exactly as they were', () => {
    const plan = floorplanOfPlace(house(room('a'), room('b'), room('c')))!;
    expect(plan.height).toBe(184);
    expect(plan.levels).toBeUndefined();
    expect(plan.rooms.map((r) => r.h)).toEqual([164, 164, 164]);
  });

  it('stacks storeys with the highest on top, and finds the way up and down', () => {
    const place = house(room('hall'), room('kitchen'), room('loft', 1), room('top', 2), room('cellar', -1, 'kitchen'));
    const plan = floorplanOfPlace(place)!;
    expect(plan.levels!.map((l) => l.level)).toEqual([2, 1, 0, -1]);
    const y = (id: string) => plan.rooms.find((r) => r.room.id === id)!.y;
    expect(y('top')).toBeLessThan(y('loft'));
    expect(y('loft')).toBeLessThan(y('hall'));
    expect(y('hall')).toBeLessThan(y('cellar'));
    const way = (from: string, to: string) => floorplanDoorPath(plan, from, to)!.map((d) => `${d.a}>${d.b}`);
    expect(way('cellar', 'top')).toEqual(['cellar>kitchen', 'hall>kitchen', 'hall>loft', 'loft>top']);
    // Drawn from one end of each flight to the other, whichever way it is walked.
    const [up, back] = [floorplanPath(plan, 'hall', undefined, 'loft', undefined), floorplanPath(plan, 'loft', undefined, 'hall', undefined)];
    expect(up).toHaveLength(4);
    expect([...back].reverse()).toEqual(up);
    expect(renderInteriorFloorplanSvg(place, plan)).toContain(`viewBox="0 0 520 ${plan.height}"`);
  });

  it('has houses with bedrooms upstairs, and flats on one floor', () => {
    const home = (name: string) => roomsOfPlace({ ...house(), rooms: undefined, name } as Place).map((r) => `${r.id}${levelOf(r)}`);
    expect(home('Two-bed flat')).toEqual(['living0', 'kitchen0', 'bedroom0', 'bathroom0', 'study0']);
    expect(home('Harbour house')).toEqual(['living0', 'kitchen0', 'bedroom1', 'bathroom1', 'study1']);
  });

  it('reads storeys from a pack', () => {
    const { mod } = packToMod({
      format: 'lifesim-pack',
      id: 'keep-pack',
      name: 'Keep',
      version: '0.1.0',
      places: [
        {
          id: 'keep-pack.keep',
          name: 'Old Keep',
          district: 'oldtown',
          kind: 'home',
          viewpoint: 'interior',
          public: true,
          tags: [],
          description: 'A keep.',
          rooms: [
            { id: 'hall', name: 'Hall', kind: 'hall', description: 'Big.' },
            { id: 'vault', name: 'Vault', kind: 'cellar', description: 'Deep.', level: -1, stairs: 'hall' },
          ],
        },
      ],
    } as never) as { mod: (typeof BUNDLED_MODS)[number] };
    const loaded = loadMods([...BUNDLED_MODS, mod], [...DEFAULT_MODS, mod.id]).content;
    const g = Game.create(loaded, 'city.new-in-town', { seed: 1, player });
    expect(roomsOfPlace(g.world.places['keep-pack.keep']).map(levelOf)).toEqual([0, -1]);
  });

  it('remembers which storey you are on, and replays', () => {
    const g = Game.create(medieval, 'aldermere.cottage', { seed: 3, player });
    g.emit('move', { who: g.player.id, to: 'castle.hall' });
    expect(enterRoom(g, 'castle.hall', 'cells')).toBe(true);
    expect(levelOf(currentRoomOf(g))).toBe(-2);
    expect(Game.replay(medieval, g.log).world).toEqual(g.world);
  });
});
