import { describe, expect, it } from 'vitest';
import { Game, loadMods, MINUTES_PER_DAY, RECENT_LINE_MINUTES, Rng } from '@lifesim/engine';
import { poolFor, say, voiceOf } from '@lifesim/mod-core-life';
import { BUNDLED_MODS, DEFAULT_MODS, makeBot, modsForSetting, repetition } from '../src';

// T-1002: lines that vary. Enough variants, a character's own words win, mood and stage join the pool, and a line
// shown in the last two days is not used again while unused ones remain.
const city = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const town = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'town', DEFAULT_MODS)).content;
const start = (content = city, seed = 1) =>
  Game.create(content, content === city ? 'city.new-in-town' : 'town.cottage', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
/** A context variant ("talk.greet.known.mood-low") adds to a base key's pool; it needn't have five on its own. */
const isContext = (id: string) => /\.(mood|stage)-[a-z-]+$|\.(morning|afternoon|evening|night|coast)$/.test(id);

describe('lines that vary', () => {
  it('every talk, moment and social key has at least five variants (both settings)', () => {
    const short: string[] = [];
    for (const content of [city, town])
      for (const t of content.texts.all())
        if (/^(talk|moment|social|gossip)\./.test(t.id) && !isContext(t.id) && t.variants.length < 5) short.push(`${t.id} (${t.variants.length})`);
    expect(short).toEqual([]);
  });

  it("a character's own lines win over the shared ones", () => {
    const g = start();
    const tom = voiceOf(g, 'tom')!.lines!['talk.greet.known']!;
    expect(poolFor(g, 'talk.greet.known', { who: 'tom' }).slice(0, tom.length)).toEqual(tom);
    expect(poolFor(g, 'talk.greet.known', { who: 'tom' })).not.toContain(city.texts.require('talk.greet.known').variants[0]);
    const v = g.vars('tom');
    const said = say(g, 'talk.greet.known', v, { who: 'tom' });
    expect(tom.map((t: string) => t.replace('{Name}', v.Name!))).toContain(said);
    // Others keep the shared lines.
    expect(poolFor(g, 'talk.greet.known', { who: 'mara' })).toContain(city.texts.require('talk.greet.known').variants[0]);
  });

  it('mood and stage add their own variants to the pool', () => {
    const g = start();
    g.emit('stats.set', { who: 'mara', values: { 'need.food': 0, 'need.energy': 0, 'need.fun': 0, 'need.social': 0, 'need.hygiene': 0 } });
    expect(g.derived('mara', 'mood')).toBeLessThan(35);
    expect(poolFor(g, 'talk.greet.known', { who: 'mara' })).toEqual(expect.arrayContaining(city.texts.require('talk.greet.known.mood-low').variants));
    g.setRelFlag('mara', 'player', 'knowsName', true);
    g.setRelFlag('mara', 'player', 'friends', true);
    g.setRelFlag('mara', 'player', 'closeFriend', true);
    expect(poolFor(g, 'talk.greet.friend', { who: 'mara' })).toEqual(
      expect.arrayContaining(city.texts.require('talk.greet.friend.stage-close').variants),
    );
  });

  it('say: no line repeats while unused ones remain, and the oldest comes back first', () => {
    const g = start();
    const v = g.vars('mara');
    const seen: string[] = [];
    for (let i = 0; i < 12; i++) {
      // The pool can change as the hours pass (her mood, where she is): check against the pool of the moment.
      const pool = new Set(
        poolFor(g, 'talk.greet.known', { who: 'mara' }).map((t) =>
          t.replace(/\{Name\}/g, v.Name!).replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? ''),
        ),
      );
      const line = say(g, 'talk.greet.known', v, { who: 'mara' });
      const unused = [...pool].filter((t) => !seen.includes(t));
      if (unused.length) expect(seen, `step ${i}`).not.toContain(line);
      else expect(line, `step ${i}: the oldest`).toBe([...pool].sort((a, b) => seen.lastIndexOf(a) - seen.lastIndexOf(b))[0]);
      g.narrate(line);
      seen.push(line);
      g.advance(15);
    }
    expect(new Set(seen).size).toBeGreaterThanOrEqual(7);
  });

  it('game.text: no repeat while unused remain, one draw from the shared dice either way', () => {
    const g = start();
    const key = 'core-life.tv';
    const n = city.texts.require(key).variants.length;
    const seen: string[] = [];
    for (let i = 0; i < n; i++) {
      const before = new Rng([...g.rng.state] as typeof g.rng.state);
      const line = g.text(key);
      before.next();
      expect(g.rng.state).toEqual(before.state);
      g.narrate(line);
      seen.push(line);
    }
    expect(new Set(seen).size).toBe(n);
  });

  it('recent lines come from the log: the same after a save and load, and forgotten after two days', () => {
    const g = start();
    g.narrate('A line nobody else would write.');
    g.advance(60);
    const loaded = Game.load(city, JSON.parse(JSON.stringify(g.save()))).game;
    expect([...loaded.recentLines()]).toEqual([...g.recentLines()]);
    expect(loaded.recentLines().has('A line nobody else would write.')).toBe(true);
    g.advance(RECENT_LINE_MINUTES);
    expect(g.recentLines().has('A line nobody else would write.')).toBe(false);
  });

  it('a talk transcript line counts as shown', () => {
    const g = start();
    expect(city.events.get('talk.line')!.lines!({ line: { by: 'mara', text: 'Hello there.' } })).toEqual(['Hello there.']);
    expect(g.recentLines().has('Hello there.')).toBe(false);
  });

  it('the repetition measure: a line again within two days counts, info notices and older repeats do not (T-1004)', () => {
    const ev = (t: number, text: string, kind = 'scene') => ({ seq: t, t, type: 'narrate', data: { text, kind } });
    const talk = (t: number, text: string) => ({ seq: t + 0.5, t, type: 'talk.line', data: { line: { by: 'mara', text } } });
    const log = [
      ev(0, 'The kettle clicks off.'),
      ev(0, 'You arrive at the café.', 'info'),
      ev(60, 'The kettle clicks off.'),
      ev(60, 'You arrive at the café.', 'info'),
      talk(61, '"Hi."'),
      talk(62, '"Hi."'),
      ev(60 + RECENT_LINE_MINUTES + 1, 'The kettle clicks off.'),
    ];
    const r = repetition({ log, content: city } as unknown as Game);
    expect(r).toEqual({ lines: 5, repeated: 2, rate: 0.4 });
  });

  for (const [name, content, seeds] of [
    ['Linden City', city, [1, 2, 3]],
    ['Harrow Bay', town, [1]],
  ] as const)
    it(`${name}: a week of play with the AI off repeats fewer than 15% of its lines (T-1004)`, () => {
      for (const seed of seeds) {
        const g = start(content, seed);
        const choose = makeBot(g, seed);
        while (g.world.time < 7 * MINUTES_PER_DAY) g.perform(choose(g.options()).key);
        const r = repetition(g);
        expect(r.lines, `seed ${seed}`).toBeGreaterThan(100);
        expect(r.rate, `seed ${seed}: ${r.repeated} of ${r.lines}`).toBeLessThan(0.15);
      }
    });

  it('Harrow Bay: a week on seeds 1–3 repeats under 3% of its lines (T-1803)', () => {
    for (const seed of [1, 2, 3]) {
      const g = start(town, seed);
      const choose = makeBot(g, seed);
      while (g.world.time < 7 * MINUTES_PER_DAY) g.perform(choose(g.options()).key);
      const r = repetition(g);
      expect(r.lines, `seed ${seed}`).toBeGreaterThan(100);
      expect(r.rate, `seed ${seed}: ${r.repeated} of ${r.lines}`).toBeLessThan(0.03);
    }
  });

  it("Harrow Bay's own lines join the pools there, and only there (T-1803)", () => {
    const g = start(town);
    const c = start(city);
    const coast = town.texts.require('core-life.wait.nothing.coast').variants;
    expect(poolFor(g, 'core-life.wait.nothing', { who: 'player', at: g.player.location })).toEqual(expect.arrayContaining(coast));
    expect(poolFor(c, 'core-life.wait.nothing', { who: 'player', at: c.player.location }).some((l) => coast.includes(l))).toBe(false);
    for (const key of ['core-life.evening.end', 'core-life.tv', 'moment.beat.cafe.work'])
      expect(poolFor(g, key, { at: g.player.location }), key).toEqual(expect.arrayContaining(town.texts.require(`${key}.coast`).variants));
    // Each of the town's jobs has its own shift lines.
    for (const job of ['town.cafe-hand', 'town.porter', 'town.yard-hand'])
      expect(town.texts.get(`work.shift.${job}`)?.variants.length, job).toBeGreaterThanOrEqual(5);
  });
});
