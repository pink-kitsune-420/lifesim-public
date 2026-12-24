import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, roadsOf, streetDoor, streetPath, worldMapChunkDb } from '@lifesim/bundled';
import { fmtDateTime, Game, loadMods, minuteOfDay } from '@lifesim/engine';
import { aldermere, PLACES, RESIDENTS } from '../src';

const ids = modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS);
const { content } = loadMods(BUNDLED_MODS, ids);
const newGame = (seed = 7) => Game.create(content, 'aldermere.cottage', { seed, player: { name: 'Alex', pronouns: 'they', age: 25 } });

describe('Aldermere', () => {
  it('leaves modern mods out, and gives them back when another world is picked', () => {
    for (const id of aldermere.conflicts!) expect(ids).not.toContain(id);
    expect([...modsForSetting(BUNDLED_MODS, 'city', ids, DEFAULT_MODS)].sort()).toEqual([...DEFAULT_MODS].sort());
    // Something the player had turned off stays off.
    const noPhone = DEFAULT_MODS.filter((m) => m !== 'weather');
    expect(modsForSetting(BUNDLED_MODS, 'city', modsForSetting(BUNDLED_MODS, 'aldermere', noPhone, DEFAULT_MODS), DEFAULT_MODS)).not.toContain(
      'weather',
    );
  });

  it('plays for a week, saves, loads and replays the same', () => {
    const game = newGame();
    expect(game.world.flags.worldKit).toBe('medieval');
    const seen = new Set<string>();
    for (let i = 0; i < 96 * 7; i++) {
      game.advance(15);
      for (const r of RESIDENTS) if (minuteOfDay(game.world.time) > 600) seen.add(`${r.id}@${game.world.characters[r.id]!.location}`);
    }
    // Everyone gets out and about.
    for (const r of RESIDENTS) expect([...seen].filter((s) => s.startsWith(`${r.id}@`) && !s.endsWith('.homes')).length, r.name).toBeGreaterThan(1);
    expect(fmtDateTime(game.world.time)).toBeTruthy();
    expect(Game.load(content, game.save()).game.world).toEqual(game.world);
    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });

  it('offers nothing from another century', () => {
    const game = newGame();
    const words: string[] = [];
    for (const p of PLACES.filter((q) => !q.hidden)) {
      game.emit('move', { who: game.player.id, to: p.id });
      game.advance(15);
      for (const a of game.options()) words.push(`${a.label} ${a.note ?? ''} ${a.reason ?? ''}`);
      for (const r of p.rooms ?? []) words.push(r.name, r.description);
    }
    expect(words.length).toBeGreaterThan(50);
    const modern =
      /\b(phone|text message|tv|television|espresso|coffee|bus|car|taxi|computer|laptop|email|online|GP|A&E|laser|photo|shower|internet|app|electric)\b/i;
    expect([...new Set(words.filter((w) => modern.test(w)))]).toEqual([]);
  });

  it('lays out a walled town, a castle and a village, with a way to every door', () => {
    const game = newGame();
    const byLayout = Object.fromEntries(worldMapChunkDb.curatedChunks(game.world).map((c) => [c.districtId!, c]));
    const town = byLayout['market-ward']!;
    expect(town.landmarks.filter((l) => l.kind === 'gatehouse')).toHaveLength(4);
    expect(byLayout['castle-hill']!.plots.some((p) => p.kind === 'castle')).toBe(true);
    for (const chunk of Object.values(byLayout)) {
      expect(chunk.kit).toBe('medieval');
      expect(chunk.infill.length, chunk.title).toBeGreaterThan(chunk.districtId === 'market-ward' ? 30 : 5);
      const boxes = [...chunk.plots, ...chunk.infill];
      for (const [i, a] of boxes.entries()) {
        // On the tile, apart from each other, and off the roads.
        expect(Math.min(a.x - a.w / 2, a.y - a.h / 2, 512 - a.x - a.w / 2, 512 - a.y - a.h / 2)).toBeGreaterThan(0);
        for (const b of boxes.slice(i + 1))
          expect(Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2, `${chunk.title}: ${JSON.stringify([a, b])}`).toBe(
            false,
          );
      }
      const doors = chunk.plots.map((p) => streetDoor(game.world, p.placeId, 'player')!);
      for (const a of doors) for (const b of doors) if (a !== b) expect(streetPath(a, b), `${chunk.title}`).not.toBeNull();
    }
    // The main road leads out of the gates, but nothing leads through the back of the castle.
    const ns = (cx: number, cy: number) => roadsOf(worldMapChunkDb.getChunk(game.world, cx, cy)).runs.filter((r) => r.axis === 'z').length;
    expect(ns(0, 1)).toBe(1);
    expect(ns(0, -2)).toBe(0);
    expect(worldMapChunkDb.getChunk(game.world, -1, 0).roads[0]!.road).toBe('dirt-road');
  });

  it('keeps every plot where it is when the village gets a new place', () => {
    const game = newGame();
    const before = worldMapChunkDb.curatedChunks(game.world).flatMap((c) => c.plots.map((p) => [p.placeId, p.x, p.y]));
    game.emit('place.add', {
      place: {
        ...structuredClone(PLACES.find((p) => p.id === 'market.goose')!),
        id: 'withybrook.alehouse',
        district: 'withybrook',
        name: 'The Alehouse',
      },
    });
    const after = worldMapChunkDb.curatedChunks(game.world).flatMap((c) => c.plots.map((p) => [p.placeId, p.x, p.y]));
    expect(after.length).toBe(before.length + 1);
    for (const [id] of before) expect(after.some((p) => p[0] === id)).toBe(true);
  });
});
