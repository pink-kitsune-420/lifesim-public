import { beforeAll, describe, expect, it } from 'vitest';
import { Game, loadMods, Replica, WorldHost, type GameEvent, type Id } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '../src';
import { makeBot } from '../src/sim';

const PEOPLE = [
  { name: 'Wren Hale', pronouns: 'she', age: 27 },
  { name: 'Ada Lund', pronouns: 'they', age: 31 },
  { name: 'Tomas Reed', pronouns: 'he', age: 44 },
] as const;
const DAY = 1440;

/** Three people live in one world for `days`, each doing as they please. One of them is away for a day of it. */
function live(setting: string, scenario: string, days: number) {
  const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS));
  const host = WorldHost.begin(content, scenario, PEOPLE[0], { seed: 11 });
  const { game } = host;
  const ids: Id[] = ['player', ...PEOPLE.slice(1).map((p) => host.join(p))];
  ids.forEach((id) => host.enter(id));
  host.take();
  const start = game.save();
  const copy = new Replica(content, structuredClone(start), ids[1]!);
  const bots = new Map(ids.map((id, i) => [id, makeBot(game, 5 + i)]));
  const from = game.world.time;
  const did = new Map<Id, Set<string>>(ids.map((id) => [id, new Set()]));
  let awayFrom: { t: number; at: unknown } | null = null;
  while (game.world.time < from + days * DAY) {
    const day = Math.floor((game.world.time - from) / DAY);
    const gone = ids[2]!;
    if (day === 1 && host.isHere(gone)) {
      host.leave(gone);
      awayFrom = { t: game.world.time, at: structuredClone(game.char(gone).stats) };
    } else if (day === 2 && !host.isHere(gone)) {
      expect(game.char(gone).stats).toEqual(awayFrom!.at);
      host.enter(gone);
    }
    for (const id of ids)
      // A few quick things, or one that takes a while.
      for (let n = 0; n < 3 && host.isHere(id) && !game.char(id).activity; n++) {
        game.sit(id);
        const choice = bots.get(id)!(game.options());
        const r = host.act(id, { key: choice.key });
        if (r.ok) did.get(id)!.add(choice.actionId);
      }
    host.advance(15);
    for (const batch of host.take()) copy.receive(batch);
  }
  return { content, game, ids, copy, did };
}

describe.each([
  ['city', 'city.new-in-town', 6],
  ['town', 'town.cottage', 3],
  ['aldermere', 'aldermere.cottage', 3],
  ['wrenfield', 'wrenfield.the-row', 3],
  ['farlight', 'farlight.marigold', 3],
])('three players in %s', (setting, scenario, days) => {
  let ran: ReturnType<typeof live>;
  beforeAll(() => void (ran = live(setting, scenario, days)), 60_000);

  it('runs without anything going wrong', () => {
    const { game, ids, copy, did } = ran;
    expect(game.runtimeProblems).toEqual([]);
    expect(copy.game.runtimeProblems).toEqual([]);
    for (const id of ids) expect(did.get(id)!.size).toBeGreaterThan(4);
  });

  it('is the same world replayed, saved, loaded and copied', () => {
    const { content, game, ids, copy } = ran;
    expect(Game.replay(content, game.log).world).toEqual(game.world);
    expect(Game.load(content, game.save()).game.world).toEqual(game.world);
    const mine = Game.load(content, game.save()).game;
    mine.sit(ids[1]!);
    expect(copy.game.world).toEqual(mine.world);
  });

  it('gives each of them their own life', () => {
    const { game, ids } = ran;
    const own = ids.map((id) => {
      game.sit(id);
      return structuredClone(game.world.flags);
    });
    expect(new Set(own.map((f) => JSON.stringify(f.diary))).size).toBe(ids.length);
    for (const f of own) expect(f.weather).toEqual(own[0]!.weather);
    // Every line is somebody's, and all of them have some.
    const lines = game.log.filter((e: GameEvent) => e.type === 'narrate');
    for (const id of ids) expect(lines.some((e) => e.seat === id)).toBe(true);
    // They live together, and it is all of theirs.
    const homes = new Set(ids.map((id) => game.char(id).homeId));
    for (const home of homes) {
      const living = ids.filter((id) => game.char(id).homeId === home);
      const p = game.world.places[home!]!;
      if (p.owner) expect([p.owner, ...(p.sharers ?? [])].sort()).toEqual(living.sort());
    }
  });
});
