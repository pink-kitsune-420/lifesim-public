import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, type GameEvent } from '@lifesim/engine';
import { poolFor } from '@lifesim/mod-core-life';
import { addFact, allFacts, AXES, MOMENT, watchingFrom } from '@lifesim/mod-social';
import { BUNDLED_MODS, DEFAULT_MODS, emptyMetrics, makeBot, metricsMod, momentRate } from '../src';

// T-901: residents' time together is narrated when the player is in the room.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const start = (seed = 1) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const moments = (g: Game, from = 0): GameEvent[] => g.log.slice(from).filter((e) => e.type === 'narrate' && e.data.tag === MOMENT);
const texts = (key: string) => content.texts.require(key).variants;
const filled = (line: string, template: string) =>
  new RegExp(`^${template.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{[^}]+\}/g, '.+')}$`).test(line);

describe('witnessed moments', () => {
  it('an hour at the café with residents there gets a moment about people in the room', () => {
    const g = start();
    until(g, day(0, 8, 30));
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    const from = g.log.length;
    until(g, day(0, 11, 30));
    const got = moments(g, from);
    expect(got.length).toBeGreaterThanOrEqual(3);
    for (const e of got) {
      expect(e.data.at).toBe('oldtown.cafe');
      expect(e.data.who.length).toBeGreaterThan(0);
      // Everyone in a moment was there at the time (they are still, in the morning shift).
      for (const who of e.data.who) expect(['mara', 'jonas', 'priya', 'greta', 'sam', 'nina', 'tom', 'elif', 'daniel', 'oskar']).toContain(who);
    }
    // At most one hourly moment per hour (bonds made in front of you may add one).
    const perHour = new Map<number, number>();
    for (const e of got) perHour.set(Math.floor(e.t / 60), (perHour.get(Math.floor(e.t / 60)) ?? 0) + 1);
    for (const n of perHour.values()) expect(n).toBeLessThanOrEqual(2);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('nothing is narrated from somewhere the player is not', () => {
    const g = start();
    until(g, day(0, 8));
    g.emit('move', { who: 'player', to: g.player.homeId! });
    const from = g.log.length;
    until(g, day(0, 14));
    expect(moments(g, from)).toEqual([]);
  });

  it('asleep or on the way somewhere, the player sees nothing', () => {
    const g = start();
    until(g, day(0, 9));
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    expect(watchingFrom(g)).toBe('oldtown.cafe');
    g.emit('activity.set', { who: 'player', activity: { action: 'core-life.travel', label: 'Walk', from: g.world.time, until: g.world.time + 120 } });
    expect(watchingFrom(g)).toBeNull();
    const from = g.log.length;
    until(g, day(0, 11));
    expect(moments(g, from)).toEqual([]);
  });

  it('a breakup in front of the player is narrated', () => {
    const g = start();
    until(g, day(1, 9, 45));
    expect(g.rel('sam', 'nina').flags.partner).toBe(true);
    for (const who of ['sam', 'nina']) {
      g.setFlag(who, 'appointment', { place: 'riverside.park', from: g.world.time, until: g.world.time + 180 });
      g.emit('move', { who, to: 'riverside.park' });
    }
    g.emit('move', { who: 'player', to: 'riverside.park' });
    g.relate('sam', 'nina', { [AXES.tension]: 60 });
    g.relate('nina', 'sam', { [AXES.tension]: 60 });
    const from = g.log.length;
    until(g, day(1, 12, 30));
    expect(g.rel('sam', 'nina').flags.partner).toBeUndefined();
    const lines = moments(g, from).map((e) => e.data.text as string);
    expect(lines.some((l) => texts('moment.bond.breakup').some((t) => filled(l, t)))).toBe(true);
  });

  it('a week of play (sims, seeds 1-6): a moment per public hour with people; residents start 3 talks a week on average (T-902)', () => {
    const talks: number[] = [];
    // Six seeds: one quiet week in several is normal, so the average is what counts.
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const m = emptyMetrics();
      const observer = metricsMod(
        m,
        BUNDLED_MODS.map((x) => x.id),
      );
      const c = loadMods([...BUNDLED_MODS, observer], [...DEFAULT_MODS, observer.id]).content;
      // Residents' approaches only: life events (M16) pull the bot into scenes that reshuffle who it meets, so on three
      // seeds they swing this count either way (4.5 a week on average over seeds 4-11 with them and without).
      const g = Game.create(c, 'city.new-in-town', {
        seed,
        player: { name: 'Alex', pronouns: 'they', age: 24 },
        options: { 'drama.life-events': false },
      });
      const choose = makeBot(g, seed);
      while (g.world.time < 7 * MINUTES_PER_DAY) g.perform(choose(g.options()).key);
      expect(m.publicHours).toBeGreaterThan(0);
      expect(momentRate(m), `seed ${seed}`).toBeGreaterThanOrEqual(1);
      expect(g.runtimeProblems).toEqual([]);
      talks.push(m.npcTalks);
    }
    // About one week in eight passes without any, by chance.
    expect(talks.filter((n) => !n).length).toBeLessThanOrEqual(1);
    expect(talks.reduce((a, b) => a + b, 0) / talks.length).toBeGreaterThanOrEqual(3);
  });
});

// T-903: comings and goings in the weather and the hour; news passed on beside the player is overheard.
describe('arrivals, departures and overheard gossip', () => {
  it('arrival lines fit the weather (indoors or out) and the time of day', () => {
    const g = start();
    until(g, day(0, 19));
    g.setFlag(undefined, 'weather', { id: 'rain', label: 'Rain', line: 'Steady rain.' });
    const cafe = poolFor(g, 'core-life.arrives', { at: 'oldtown.cafe' });
    const park = poolFor(g, 'core-life.arrives', { at: 'riverside.park' });
    expect(cafe).toEqual(expect.arrayContaining(texts('core-life.arrives.rain')));
    expect(cafe).toEqual(expect.arrayContaining(texts('core-life.arrives.evening')));
    expect(cafe).not.toEqual(expect.arrayContaining(texts('core-life.arrives.rain-out')));
    expect(park).toEqual(expect.arrayContaining(texts('core-life.arrives.rain-out')));
    expect(park).not.toEqual(expect.arrayContaining(texts('core-life.arrives.rain')));
    // Context lines count twice: in the rain, a rainy line is the likelier pick.
    expect(cafe.filter((l) => texts('core-life.arrives.rain').includes(l)).length).toBe(2 * texts('core-life.arrives.rain').length);
  });

  it('someone arriving where the player is gets a tagged line about them', () => {
    const g = start();
    until(g, day(1, 6, 15));
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    const from = g.log.length;
    until(g, day(1, 7, 15));
    const arrivals = g.log.slice(from).filter((e) => e.type === 'narrate' && e.data.tag === 'arrival');
    expect(arrivals.map((e) => e.data.who[0])).toEqual(expect.arrayContaining(['jonas', 'mara']));
    expect(arrivals.every((e) => e.data.at === 'oldtown.cafe')).toBe(true);
  });

  it('news passed on beside the player is overheard, and the player knows it', () => {
    let hit: { g: Game; line: string } | undefined;
    for (let seed = 1; seed <= 8 && !hit; seed++) {
      const g = start(seed);
      until(g, day(0, 7));
      g.emit('move', { who: 'player', to: 'oldtown.cafe' });
      addFact(g, { id: 'test:news', about: ['priya'], text: 'Priya Nair is leaving Halden & Co.', kind: 'event', juicy: 5 }, ['jonas']);
      const from = g.log.length;
      until(g, day(0, 13));
      const e = g.log.slice(from).find((x) => x.type === 'narrate' && x.data.tag === 'overheard');
      if (e) hit = { g, line: e.data.text };
    }
    expect(hit, 'overheard in at least one of eight mornings').toBeDefined();
    const { g, line } = hit!;
    expect(line).toContain('Priya Nair is leaving Halden & Co');
    const k = allFacts(g)
      .find((f) => f.id === 'test:news')!
      .known.find((x) => x.who === 'player')!;
    expect(k.how).toBe('overheard');
    expect(g.memoriesOf('player').some((m) => m.text.startsWith('Overheard'))).toBe(true);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });
});
