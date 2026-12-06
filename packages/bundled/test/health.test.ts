import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, type Character, type SaveFile } from '@lifesim/engine';
import { ailmentOf, infect, isIll } from '@lifesim/mod-health';
import { getJob } from '@lifesim/mod-work';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-501: injuries and illnesses with severity, progression and recovery; where to get treated; sick days.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const start = (seed = 1) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const opt = (g: Game, action: string, variant?: string) =>
  g.options().find((o) => o.actionId === action && (variant === undefined || o.variant === variant));
const onsets = (g: Game) =>
  g.log
    .filter((e) => e.type === 'health.onset')
    .map((e) => ({
      who: e.data.who as string,
      id: e.data.id as string,
      from: e.data.ailment.from as string | undefined,
      at: e.data.ailment.at as string | undefined,
      t: e.t,
    }));
/** Where someone works (their busy routine place) and who else works there. */
function workmates(g: Game): [Character, Character[]] {
  const workplace = (c: Character) => c.routine?.find((b) => b.busy)?.at;
  const npcs = Object.values(g.world.characters).filter((c) => !c.isPlayer);
  for (const c of npcs) {
    const mates = npcs.filter((o) => o.id !== c.id && workplace(o) === workplace(c) && workplace(c) !== undefined);
    if (mates.length >= 1) return [c, mates];
  }
  throw new Error('no shared workplace');
}
const fresh = { 'need.food': 90, 'need.energy': 90, 'need.hygiene': 90, 'need.fun': 90, 'need.social': 90 };

describe('health', () => {
  it('a skateboard fall sometimes becomes a sprain', () => {
    let sprains = 0;
    for (let i = 0; i < 50; i++) {
      const g = start(100 + i);
      g.addCondition('player', 'scraped', 8);
      if (ailmentOf(g, 'player', 'sprain')) sprains++;
    }
    expect(sprains).toBeGreaterThanOrEqual(10);
    expect(sprains).toBeLessThanOrEqual(30);
  });

  it('a sprain blocks skating for days, with the reason, then heals', () => {
    const g = start();
    until(g, day(0, 9));
    g.emit('flag.set', { who: 'player', key: 'vehicles', value: [{ uid: 'b1', kind: 'skateboard', at: null }] });
    const skate = () => opt(g, 'core-life.travel', 'skate:oldtown.cafe');
    expect(skate()?.enabled).toBe(true);
    infect(g, 'player', 'sprain', { sev: 1, cause: 'Fell off the skateboard.' });
    expect(skate()?.enabled).toBe(false);
    expect(skate()?.reason).toBe('Not with a sprained ankle.');
    expect(g.hasCondition('player', 'sprained')).toBe(true);
    until(g, day(1, 21));
    expect(skate()?.enabled).toBe(false);
    until(g, day(2, 12));
    g.emit('stats.set', { who: 'player', values: fresh });
    expect(skate()?.enabled).toBe(true);
    expect(isIll(g, 'player')).toBe(false);
    expect(g.memoriesOf('player').some((m) => /sprain/i.test(m.text))).toBe(true);
  });

  it('flu spreads at work; a mild case works through two days, a bad one stays home from the second', () => {
    // Priya and Viktor share the office most of the day.
    let spread = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const g = start(seed);
      until(g, day(0, 5));
      const sick = g.char('priya');
      const mates = [g.char('viktor')];
      expect(workmates(g)[1].length).toBeGreaterThan(0);
      const workplace = sick.routine!.find((b) => b.busy)!.at;
      infect(g, sick.id, 'flu', { sev: 1, stage: 'sick' });
      until(g, day(10, 5));
      const caught = onsets(g).filter((o) => o.id === 'flu' && o.from === sick.id && o.at === workplace && mates.some((m) => m.id === o.who));
      if (caught.length) spread++;
      expect(g.runtimeProblems).toEqual([]);
    }
    expect(spread).toBeGreaterThanOrEqual(5);

    // Staying home: an appointment at home keeps them there in working hours.
    for (const [sev, home, away] of [
      [2, 1, 0],
      [1, 2, 1],
    ] as const) {
      const g = start(1);
      until(g, day(0, 5));
      const [sick] = workmates(g);
      const workplace = sick.routine!.find((b) => b.busy)!.at;
      infect(g, sick.id, 'flu', { sev, stage: 'sick' });
      until(g, day(away, 11));
      expect(g.char(sick.id).location, `severity ${sev}, day ${away}`).toBe(workplace);
      until(g, day(home, 11));
      expect(g.char(sick.id).location, `severity ${sev}, day ${home}`).toBe(sick.homeId);
    }
  });

  it('homes are separate flats: no catching it from the neighbours', () => {
    const g = start(1);
    until(g, day(0, 20));
    const home = g.char('mara').homeId!;
    const neighbours = Object.values(g.world.characters).filter((c) => c.id !== 'mara' && c.homeId === home);
    expect(neighbours.length).toBeGreaterThan(0);
    infect(g, 'mara', 'flu', { sev: 2, stage: 'sick' });
    until(g, day(4, 20));
    expect(onsets(g).filter((o) => o.at === home)).toEqual([]);
  });

  it('flu runs its course: incubating, sick, then immune for a while', () => {
    const g = start(2);
    until(g, day(0, 9));
    infect(g, 'player', 'flu', { sev: 1 });
    expect(ailmentOf(g, 'player', 'flu')?.stage).toBe('incubating');
    expect(g.hasCondition('player', 'flu')).toBe(false);
    until(g, day(1, 12));
    expect(ailmentOf(g, 'player', 'flu')?.stage).toBe('sick');
    expect(g.hasCondition('player', 'flu')).toBe(true);
    until(g, day(5, 12));
    expect(ailmentOf(g, 'player', 'flu')).toBeNull();
    expect(g.hasCondition('player', 'flu')).toBe(false);
    // Immune: can't catch it again for now.
    infect(g, 'player', 'flu', { sev: 1 });
    expect(ailmentOf(g, 'player', 'flu')).toBeNull();
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('calling in sick excuses the shifts: no missed shift, no lost performance', () => {
    const g = start();
    until(g, day(0, 7));
    g.emit('flag.set', { who: 'player', key: 'job', value: { id: 'city.barista', since: 0, performance: 60, missed: 0, owed: 0, done: [] } });
    const callIn = () => opt(g, 'health.call-in-sick');
    expect(callIn()?.enabled).toBe(false);
    expect(callIn()?.reason).toBe("You're not ill.");
    infect(g, 'player', 'flu', { sev: 1, stage: 'sick' });
    expect(callIn()?.enabled).toBe(true);
    g.perform(callIn()!.key);
    until(g, day(3, 21));
    expect(getJob(g, 'player')).toMatchObject({ missed: 0, performance: 60 });
  });

  it('the GP straps a sprain (2 days sooner) and A&E is for bad ones', () => {
    const g = start();
    until(g, day(1, 10));
    infect(g, 'player', 'sprain', { sev: 2 });
    const end = ailmentOf(g, 'player', 'sprain')!.until;
    g.emit('move', { who: 'player', to: 'northgate.hospital' });
    expect(opt(g, 'health.ae')?.enabled).toBe(false);
    expect(opt(g, 'health.ae')?.reason).toBe('The GP can see to that.');
    g.emit('move', { who: 'player', to: 'northgate.gp' });
    expect(opt(g, 'health.gp')?.enabled, opt(g, 'health.gp')?.reason).toBe(true);
    g.perform(opt(g, 'health.gp')!.key);
    expect(ailmentOf(g, 'player', 'sprain')!.until).toBe(end - 2 * MINUTES_PER_DAY);
    expect(opt(g, 'health.gp')?.enabled).toBe(false);

    const h = start();
    until(h, day(1, 10));
    infect(h, 'player', 'sprain', { sev: 3 });
    h.emit('move', { who: 'player', to: 'northgate.hospital' });
    expect(opt(h, 'health.ae')?.enabled, opt(h, 'health.ae')?.reason).toBe(true);
    h.perform(opt(h, 'health.ae')!.key);
    expect(ailmentOf(h, 'player', 'sprain')!.sev).toBe(2);
  });

  it('cold and flu tablets from the pharmacy halve the drain', () => {
    const drain = (medicine: boolean) => {
      const g = start(3);
      until(g, day(1, 9));
      infect(g, 'player', 'flu', { sev: 1, stage: 'sick' });
      g.emit('move', { who: 'player', to: 'oldtown.pharmacy' });
      if (medicine) {
        g.perform(opt(g, 'core-life.buy', 'flu-tablets')!.key);
        g.perform(opt(g, 'health.take', 'flu-tablets')!.key);
      }
      g.emit('stats.set', { who: 'player', values: { 'need.fun': 80 } });
      const fun = g.stat('player', 'need.fun');
      g.advance(4 * 60);
      return fun - g.stat('player', 'need.fun');
    };
    const without = drain(false);
    const withTablets = drain(true);
    expect(withTablets).toBeLessThan(without);
  });

  it('old city saves get the pharmacy, the GP and a visitable hospital', () => {
    const g = start(4);
    until(g, day(0, 10));
    const save = JSON.parse(JSON.stringify(g.save())) as SaveFile;
    for (const list of [save.mods, save.world.mods]) list.find((m) => m.id === 'city')!.version = '0.2.0';
    delete save.world.places['oldtown.pharmacy'];
    delete save.world.places['northgate.gp'];
    Object.assign(save.world.places['northgate.hospital']!, { public: false, hidden: true, tags: [] });
    const { game, migrated } = Game.load(content, save);
    expect(migrated.some((m) => m.startsWith('Linden City 0.2.0 → 0.3.0'))).toBe(true);
    expect(game.world.places['oldtown.pharmacy']?.tags).toContain('shop:pharmacy');
    expect(game.world.places['northgate.gp']?.tags).toContain('clinic');
    expect(game.world.places['northgate.hospital']).toMatchObject({ public: true, hidden: false });
    game.advance(MINUTES_PER_DAY);
    expect(game.runtimeProblems).toEqual([]);
  });

  it('60 days: flu comes and goes, never most of the town at once', () => {
    for (const seed of [1, 2]) {
      const g = start(seed);
      let most = 0;
      for (let d = 1; d <= 60; d++) {
        until(g, day(d, 12));
        if (d % 7 === 0) g.compact();
        most = Math.max(most, Object.values(g.world.characters).filter((c) => ailmentOf(g, c.id, 'flu')).length);
      }
      expect(most, `seed ${seed}`).toBeLessThanOrEqual(8);
      expect(g.runtimeProblems).toEqual([]);
      expect(Game.replay(g.content, g.log).world).toEqual(g.world);
    }
  });
});
