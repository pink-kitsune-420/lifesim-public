import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, routineAt, TICK, type SaveFile } from '@lifesim/engine';
import { npcLocationOf, residentDoing, residentRoute, roomsOfPlace, stayingPut, stopResident, STREET, tripOf } from '@lifesim/mod-core-life';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '../src';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const town = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'town', DEFAULT_MODS)).content;
const start = (scenario = 'city.new-in-town', options = {}) =>
  Game.create(scenario.startsWith('town') ? town : content, scenario, { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 }, options });
const residents = (g: Game) => Object.values(g.world.characters).filter((c) => !c.isPlayer && c.routine);
const until = (g: Game, day: number, h: number, m = 0) => g.advance(day * MINUTES_PER_DAY + hm(h, m) - g.world.time);
const appointment = (c: { flags: Record<string, unknown> }) => c.flags.appointment as { until: number } | undefined;

describe('residents living their day', () => {
  it.each(['city.new-in-town', 'town.cottage'])('everyone gets to work on time and is on the street in between (%s)', (scenario) => {
    const g = start(scenario);
    let onTheWay = 0;
    let shifts = 0;
    while (g.world.time < 7 * MINUTES_PER_DAY) {
      g.advance(TICK);
      const t = g.world.time;
      for (const c of residents(g)) {
        if (tripOf(c)) onTheWay++;
        const now = routineAt(c, t);
        const before = routineAt(c, t - TICK);
        // A shift just started, after free time long enough to get there from anywhere.
        const free = [1, 2, 3, 4, 5, 6, 7, 8].every((n) => !routineAt(c, t - n * TICK));
        // Nor is anybody at work who is locked up, or sits in court for somebody.
        if (!now?.busy || before === now || !free || appointment(c) || stayingPut(c, t) || stayingPut(c, t - TICK)) continue;
        shifts++;
        expect(c.location, `${c.id} at ${(t % MINUTES_PER_DAY) / 60}`).toBe(now.at);
      }
    }
    expect(shifts).toBeGreaterThan(10);
    expect(onTheWay).toBeGreaterThan(50);
    expect(g.runtimeProblems).toEqual([]);
  });

  it('survives saving mid-journey, and replays to the same world', () => {
    const g = start();
    while (!residents(g).some((c) => tripOf(c))) g.advance(TICK);
    const who = residents(g).find((c) => tripOf(c))!;
    const trip = tripOf(who)!;
    const back = Game.load(content, JSON.parse(JSON.stringify(g.save())) as SaveFile).game;
    expect(tripOf(back.char(who.id))).toEqual(trip);
    back.advance(trip.until - back.world.time);
    expect(back.char(who.id).location).toBe(trip.to);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('nobody in the street counts as being in a venue', () => {
    const g = start();
    while (!residents(g).some((c) => tripOf(c))) g.advance(TICK);
    const who = residents(g).find((c) => tripOf(c))!;
    for (const p of Object.values(g.world.places)) if (p.id !== STREET) expect(g.presentAt(p.id)).not.toContain(who);
    expect(g.options().some((o) => o.variant === STREET)).toBe(false);
  });

  it('someone passing stops for a word, then carries on', () => {
    const g = start();
    const walking = () => residents(g).find((c) => tripOf(c)?.mode === 'walk');
    while (!walking()) g.advance(TICK);
    const who = walking()!;
    const to = tripOf(who)!.to;
    expect(stopResident(g, who.id, { x: 4, z: 5 })).toBe(true);
    expect(who.location).toBe(g.player.location);
    g.advance(TICK);
    expect(who.location).toBe(g.player.location);
    g.advance(2 * TICK);
    expect([STREET, to]).toContain(g.char(who.id).location);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('does things that suit the place and the hour, one to a seat', () => {
    const g = start();
    const seen = new Set<string>();
    while (g.world.time < 7 * MINUTES_PER_DAY) {
      g.advance(TICK);
      const seats = new Map<string, number>();
      for (const c of residents(g)) {
        const doing = residentDoing(g, c.id);
        const place = g.place(c.location);
        if (!doing) {
          expect(roomsOfPlace(place).length === 0 || c.location === STREET).toBe(true);
          continue;
        }
        seen.add(doing.act);
        expect(npcLocationOf(g, place, c.id)).toMatchObject({ roomId: doing.room.id, spotId: doing.spot.id });
        if (doing.act === 'exercise') expect(doing.spot.tags).toContain('workout');
        if (c.homeId !== c.location && !doing.busy) expect(['bathroom', 'bedroom', 'locker']).not.toContain(doing.room.id);
        const key = `${place.id}:${doing.room.id}:${doing.spot.id}`;
        seats.set(key, (seats.get(key) ?? 0) + 1);
        if (doing.act !== 'work') expect(seats.get(key), key).toBeLessThanOrEqual(doing.spot.capacity ?? 1);
      }
    }
    for (const act of ['work', 'exercise', 'read', 'drink']) expect([...seen]).toContain(act);
  });

  it('asking what someone is doing changes nothing', () => {
    const g = start();
    until(g, 0, 11);
    const before = JSON.stringify([g.world, g.log.length, g.rng.snapshot()]);
    for (const c of residents(g)) residentDoing(g, c.id);
    expect(JSON.stringify([g.world, g.log.length, g.rng.snapshot()])).toBe(before);
  });

  it('the simple setting has them turn up without travelling', () => {
    const g = start('city.new-in-town', { 'core-life.daily-life': 'simple' });
    while (g.world.time < 2 * MINUTES_PER_DAY) {
      g.advance(TICK);
      expect(residents(g).some((c) => c.location === STREET)).toBe(false);
    }
  });

  it('far trips go by bus and never take over an hour', () => {
    const g = start();
    const places = Object.values(g.world.places);
    for (const a of places)
      for (const b of places) {
        const r = residentRoute(g, a.id, b.id);
        expect(r.minutes % TICK).toBe(0);
        expect(r.minutes).toBeLessThanOrEqual(60);
      }
    expect(places.some((b) => residentRoute(g, g.player.location, b.id).mode === 'bus')).toBe(true);
  });
});
