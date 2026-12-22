import { describe, expect, it } from 'vitest';
import { Game, loadMods, MINUTES_PER_DAY, Rng } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { CHUNK, MemoryKV, SaveStore } from '../src/lib/saves';

const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const newGame = (seed = 1) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });

/** A KV that counts writes, to check autosave only touches what changed. */
class CountingKV extends MemoryKV {
  writes: string[] = [];
  override async setMany(entries: [string, unknown][]) {
    this.writes.push(...entries.map(([k]) => k));
    return super.setMany(entries);
  }
}

describe('SaveStore', () => {
  it('round-trips a game: what comes back equals game.save()', async () => {
    const store = new SaveStore(new MemoryKV());
    const g = newGame();
    g.perform('core-life.travel||walk:oldtown.cafe');
    await store.writeGame('a', g, 'Alex');
    const save = await store.read('a');
    const direct = g.save();
    expect({ ...save, savedAt: '' }).toEqual({ ...direct, savedAt: '' });
    const { game } = Game.load(content, save);
    expect(game.world).toEqual(g.world);
    expect(Game.replay(content, game.log).world).toEqual(g.world);
  });

  it('lists slots newest first with a summary, and removes and copies them', async () => {
    const store = new SaveStore(new MemoryKV());
    const g = newGame();
    await store.writeGame('a', g, 'First');
    g.advance(MINUTES_PER_DAY);
    await store.writeGame('b', g, 'Second');
    const list = await store.list();
    expect(list.map((s) => s.id)).toEqual(['b', 'a']);
    expect(list[0]).toMatchObject({ name: 'Second', player: 'Alex', day: 2, scenario: 'city.new-in-town' });
    await store.copy('b', 'c', 'Copy');
    expect((await store.read('c')).world).toEqual((await store.read('b')).world);
    await store.remove('b');
    expect((await store.list()).map((s) => s.id).sort()).toEqual(['a', 'c']);
    expect(await store.kv.keys('log:b:')).toEqual([]);
  });

  it('autosave writes only the chunks that changed', async () => {
    const kv = new CountingKV();
    const store = new SaveStore(kv);
    const g = newGame();
    g.advance(25 * MINUTES_PER_DAY);
    expect(g.log.length).toBeGreaterThan(3 * CHUNK);
    await store.writeGame('a', g, 'A');
    const chunks = Math.ceil(g.log.length / CHUNK);
    expect(kv.writes.filter((k) => k.startsWith('log:'))).toHaveLength(chunks);
    kv.writes = [];
    g.perform('core-life.wait||15');
    await store.writeGame('a', g, 'A');
    const logWrites = kv.writes.filter((k) => k.startsWith('log:'));
    expect(logWrites.length).toBeLessThanOrEqual(2);
    expect(logWrites.at(-1)).toBe(`log:a:${Math.ceil(g.log.length / CHUNK) - 1}`);
    expect((await store.read('a')).log).toEqual(g.log);
  });

  it('a rewritten log (compaction) rewrites every chunk and drops stale ones', async () => {
    const store = new SaveStore(new MemoryKV());
    const g = newGame();
    g.advance(10 * MINUTES_PER_DAY);
    expect(g.log.length).toBeGreaterThan(CHUNK);
    await store.writeGame('a', g, 'A');
    // Simulate compaction: the log gets much shorter and starts at a different seq.
    g.log.splice(0, g.log.length - 10);
    await store.writeGame('a', g, 'A');
    expect((await store.read('a')).log).toEqual(g.log);
    expect(await store.kv.keys('log:a:')).toEqual(['log:a:0']);
  });

  it('a fresh store instance (a reload) reads what an earlier one wrote and appends to it correctly', async () => {
    const kv = new MemoryKV();
    const g = newGame();
    g.advance(2 * MINUTES_PER_DAY);
    await new SaveStore(kv).writeGame('a', g, 'A');
    g.perform('core-life.wait||60');
    await new SaveStore(kv).writeGame('a', g, 'A');
    expect((await new SaveStore(kv).read('a')).log).toEqual(g.log);
  });

  it('imports the old single localStorage save once', async () => {
    const store = new SaveStore(new MemoryKV());
    const g = newGame();
    const id = await store.importLegacy(JSON.stringify(g.save()));
    expect(id).toBeTruthy();
    expect((await store.read(id!)).world).toEqual(g.world);
    expect(await store.importLegacy('not json')).toBeNull();
  });

  it('a 60-day game writes, reads and loads in under 300 ms', { timeout: 60_000 }, async () => {
    const store = new SaveStore(new MemoryKV());
    // Sixty days of random play, like a real player: hundreds of events a day.
    const g = newGame(9);
    const bot = new Rng([9, 9, 9, 9]);
    while (g.world.time < 60 * MINUTES_PER_DAY) {
      const opts = g.options().filter((o) => o.enabled && o.minutes <= 8 * 60);
      const low = ['need.food', 'need.energy', 'need.hygiene'].some((n) => g.stat('player', n) < 30);
      const pool = low ? opts.filter((o) => ['Needs', 'Travel', 'Shop'].includes(o.category)) : opts;
      g.perform(bot.pick(pool.length ? pool : opts).key);
    }
    expect(g.log.length).toBeGreaterThan(15000);
    // Best of three (B-005): one sample under the parallel test suite measures the other test files, not this code.
    let write = Infinity;
    let load = Infinity;
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      await store.writeGame(`long${i}`, g, 'Long');
      const t1 = performance.now();
      const { game } = Game.load(content, await store.read(`long${i}`));
      const t2 = performance.now();
      expect(game.world).toEqual(g.world);
      write = Math.min(write, t1 - t0);
      load = Math.min(load, t2 - t1);
    }
    console.log(`60 days: ${g.log.length} events; write ${write.toFixed(0)} ms, read+load ${load.toFixed(0)} ms (best of 3)`);
    const budgetMs = process.env.CI ? 600 : 300;
    expect(write).toBeLessThan(budgetMs);
    expect(load).toBeLessThan(budgetMs);
  });
});
it('describes active boards for imported and older slot records, using only the name the player knows', async () => {
  const kv = new MemoryKV(),
    store = new SaveStore(kv),
    g = newGame();
  const match = { definition: 'american-checkers', resident: 'mara', player: 'player', outcome: null };
  g.setFlag(undefined, 'activities.match', match);
  const old = await store.writeGame('old', g, 'Morning');
  expect(old.resume).toBe('Resume checkers with ' + g.char('mara').descriptor);
  delete old.resume;
  await kv.setMany([['slot:old', old]]);
  expect((await store.list())[0]?.resume).toBe('Resume checkers with ' + g.char('mara').descriptor);
  g.setRelFlag('player', 'mara', 'knowsName', true);
  await store.writeFile('import', g.save(), 'Imported');
  expect((await store.meta('import'))?.resume).toBe('Resume checkers with ' + g.char('mara').name);
  g.setFlag(undefined, 'activities.match', { ...match, outcome: 'draw' });
  expect((await store.writeGame('import', g, 'Imported')).resume).toBeNull();
});
