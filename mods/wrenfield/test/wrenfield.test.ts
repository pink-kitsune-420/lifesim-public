import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, METRES_PER_UNIT, modsForSetting, streetDoor, streetPath, worldMapChunkDb } from '@lifesim/bundled';
import { Game, loadMods, minuteOfDay } from '@lifesim/engine';
import { isLost, fallenOf } from '@lifesim/mod-combat';
import { bringBack, isSafe } from '@lifesim/mod-infection';
import { search } from '@lifesim/mod-scavenging';
import { agendaOf } from '@lifesim/mod-social';
import { HOME, mouths, PLACES, RESIDENTS, STORES, storesOf, TURNED, wrenfield } from '../src';

const ids = modsForSetting(BUNDLED_MODS, 'wrenfield', DEFAULT_MODS, DEFAULT_MODS);
const { content } = loadMods(BUNDLED_MODS, ids);
const newGame = (seed = 7) => Game.create(content, 'wrenfield.the-row', { seed, player: { name: 'Alex', pronouns: 'they', age: 25 } });
const go = (g: Game, to: string) => g.emit('move', { who: g.player.id, to });
const district = (g: Game, id: string) => g.world.places[g.char(id).location]?.district;

describe('Wrenfield', () => {
  it('leaves out what needs a network or a bank, and starts with the outbreak on', () => {
    for (const id of wrenfield.conflicts!) expect(ids).not.toContain(id);
    for (const id of ['infection', 'crafting', 'scavenging']) expect(ids).toContain(id);
    const g = newGame();
    expect(g.world.flags.worldKit).toBe('ruined');
    expect(TURNED.every((t) => isLost(g.char(t.id)) && Number(g.char(t.id).flags.pallor) > 0.5)).toBe(true);
    for (const c of Object.values(g.world.characters)) expect(c.age).toBeGreaterThanOrEqual(18);
  });

  it('keeps the lost outside for ten days, and everybody on the Row well', () => {
    const g = newGame();
    const seen = new Map<string, Set<string>>(RESIDENTS.map((r) => [r.id, new Set()]));
    for (let i = 0; i < 48 * 10; i++) {
      g.advance(30);
      for (const t of TURNED) expect(isLost(g.char(t.id)) && district(g, t.id)).not.toBe('the-row');
      if (minuteOfDay(g.world.time) > 480) for (const r of RESIDENTS) seen.get(r.id)!.add(g.char(r.id).location);
    }
    for (const r of RESIDENTS) {
      expect(isLost(g.char(r.id)), r.name).toBe(false);
      expect(seen.get(r.id)!.size, r.name).toBeGreaterThan(1);
    }
    expect(Game.load(content, g.save()).game.world).toEqual(g.world);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('runs down the stores, unless somebody brings food in', () => {
    const g = newGame();
    expect(mouths(g)).toBe(9);
    const start = storesOf(g);
    g.advance(1440 * 3);
    expect(storesOf(g)).toBeLessThan(start - 10);
    g.advance(1440 * 12);
    expect(storesOf(g)).toBe(0);
    g.give(g.player.id, 'dry-goods', 4);
    go(g, STORES);
    while (minuteOfDay(g.world.time) !== 600) g.advance(30);
    go(g, STORES);
    const hand = g.options().find((o) => o.key.startsWith('wrenfield.bring-in') && o.label.includes('dry goods'))!;
    const had = g.stat(g.player.id, 'money');
    expect(g.perform(hand.key).ok).toBe(true);
    expect(storesOf(g)).toBe(12);
    expect(g.stat(g.player.id, 'money')).toBeGreaterThan(had);
  });

  it('sells what people take every day, and leaves the rest to be found', () => {
    const sold = (id: string) => content.items.require(id).tags.some((t) => t.startsWith('sold:'));
    for (const id of ['med.insulin-pen', 'med.estradiol', 'med.testosterone', 'med.reliever-inhaler', 'antiseptic', 'groceries'])
      expect(sold(id), id).toBe(true);
    for (const id of ['suppressant', 'surgeons-roll', 'painkillers', 'activities.board-set', 'fishing-rod', 'pistol'])
      expect(sold(id), id).toBe(false);
  });

  it('has something worth going out for in every ruin, and a film for Wes', () => {
    const g = newGame();
    for (const p of PLACES.filter((q) => q.tags.some((t) => t.startsWith('scavenge:')))) {
      let n = 0;
      for (let i = 0; i < 6; i++) n += Object.keys(search(g, g.player.id, p.id, 'careful')).length;
      expect(n, p.name).toBeGreaterThan(2);
    }
    expect(g.has(g.player.id, 'film-reel')).toBe(1);
    expect(g.has(g.player.id, 'pistol')).toBeGreaterThanOrEqual(1);
    g.relate('wes', g.player.id, { 'rel.familiarity': 40 });
    expect(agendaOf(g, 'wes.pictures')!.status).toBe('open');
    // With guns switched off, none turn up.
    const quiet = newGame();
    quiet.emit('option.set', { id: 'firearms.allowed', value: false });
    for (let i = 0; i < 12; i++) search(quiet, quiet.player.id, 'town.police', 'careful');
    expect(
      Object.keys(quiet.player.inventory).filter((id) => content.items.require(id).tags.some((t) => t === 'firearm' || t === 'ammunition')),
    ).toEqual([]);
  });

  it('brings Callum home when he is himself again', () => {
    const g = newGame();
    bringBack(g, 'callum');
    expect(isLost(g.char('callum'))).toBe(false);
    for (let i = 0; i < 48 && !g.world.flags.callumHome; i++) g.advance(30);
    expect(g.world.flags.callumHome).toBe(true);
    expect(fallenOf(g.char('callum'))).toBeNull();
    expect(district(g, 'callum')).toBe('the-row');
    expect(mouths(g)).toBe(10);
  });

  it('is a street inside a wall with a way to every door', () => {
    const g = newGame();
    const chunks = Object.fromEntries(worldMapChunkDb.curatedChunks(g.world).map((c) => [c.districtId!, c]));
    expect(chunks['the-row']!.landmarks.filter((l) => l.kind === 'gatehouse')).toHaveLength(2);
    const inside = chunks['the-row']!.tended!;
    for (const [id, chunk] of Object.entries(chunks)) {
      expect(chunk.kit).toBe('ruined');
      const placed = chunk.plots.map((p) => p.placeId).sort();
      expect(placed, id).toEqual(
        PLACES.filter((p) => p.district === id && !p.hidden)
          .map((p) => p.id)
          .sort(),
      );
      const boxes = [...chunk.plots, ...chunk.infill];
      for (const [i, a] of boxes.entries()) {
        expect(Math.min(a.x - a.w / 2, a.y - a.h / 2, 512 - a.x - a.w / 2, 512 - a.y - a.h / 2)).toBeGreaterThan(0);
        for (const b of boxes.slice(i + 1))
          expect(Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2, `${id}: ${JSON.stringify([a, b])}`).toBe(false);
      }
      if (id === 'the-row')
        for (const p of chunk.plots) {
          expect(Math.abs(p.x - inside.x) + p.w / 2, p.placeId).toBeLessThan(inside.w / 2);
          expect(Math.abs(p.y - inside.y) + p.h / 2, p.placeId).toBeLessThan(inside.h / 2);
        }
      const doors = chunk.plots.map((p) => streetDoor(g.world, p.placeId, 'player')!);
      for (const a of doors) for (const b of doors) if (a !== b) expect(streetPath(a, b), id).not.toBeNull();
    }
    // They live behind the wall as well.
    for (const r of RESIDENTS) {
      const door = streetDoor(g.world, 'the-row.homes', r.id)!;
      const [x, y] = [door.x / METRES_PER_UNIT - door.chunk.cx * 512, door.z / METRES_PER_UNIT - door.chunk.cy * 512];
      expect(Math.abs(x - inside.x), r.name).toBeLessThan(inside.w / 2);
      expect(Math.abs(y - inside.y), r.name).toBeLessThan(inside.h / 2);
    }
    for (const p of PLACES.filter((q) => q.district === 'the-row')) expect(isSafe(g, p.id), p.id).toBe(true);
    expect(g.world.places[HOME]!.owner).toBe('player');
  });

  it('works as a quiet ruined town without the infection mod', () => {
    const bare = loadMods(
      BUNDLED_MODS,
      ids.filter((m) => m !== 'infection' && m !== 'scavenging' && m !== 'crafting'),
    ).content;
    const g = Game.create(bare, 'wrenfield.the-row', { seed: 3, player: { name: 'Alex', pronouns: 'they', age: 25 } });
    g.advance(1440 * 2);
    expect(Object.keys(g.world.characters)).toHaveLength(RESIDENTS.length + 1);
  });

  it('never mentions what nobody has any more', () => {
    const g = newGame();
    const words: string[] = [];
    for (const p of PLACES.filter((q) => q.district === 'the-row' && !q.hidden)) {
      go(g, p.id);
      g.advance(15);
      for (const a of g.options()) words.push(`${a.label} ${a.note ?? ''}`);
    }
    expect(words.length).toBeGreaterThan(50);
    expect([
      ...new Set(words.filter((w) => /\b(phone|text message|tv|television|espresso|taxi|laptop|email|online|laser|internet|app)\b/i.test(w))),
    ]).toEqual([]);
  });
});
