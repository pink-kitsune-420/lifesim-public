import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, minuteOfDay } from '@lifesim/engine';
import { WAIT_UNTIL_MAX } from '@lifesim/mod-core-life';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '../src';

// T-1203: "Wait until something happens" stops for someone you know, a scene or a text; the usual evening in one go.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const fresh = { 'need.food': 80, 'need.energy': 80, 'need.hygiene': 80, 'need.fun': 60, 'need.social': 60 };
const start = (c = content, scenario = 'city.new-in-town') =>
  Game.create(c, scenario, { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const waitUntil = (g: Game) => g.perform(g.options().find((o) => o.key === 'core-life.wait||until')!.key);

/** Monday 13:30 in Riverside Park; Mara comes to sketch at 14:00. */
function inThePark(knowsMara: boolean): Game {
  const g = start();
  g.advance(hm(13, 30) - g.world.time);
  g.emit('stats.set', { who: 'player', values: fresh });
  g.emit('move', { who: 'player', to: 'riverside.park' });
  if (knowsMara) g.setRelFlag('player', 'mara', 'knowsName', true);
  return g;
}

describe('wait until something happens', () => {
  it('someone you know arriving ends it', () => {
    const g = inThePark(true);
    const r = waitUntil(g);
    expect(r.interrupted).toBe('Mara Kovač arrives.');
    expect(minuteOfDay(g.world.time)).toBe(hm(14));
    expect(g.char('mara').location).toBe('riverside.park');
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('a stranger walking in does not; with nothing at all, it runs three hours and says so', () => {
    const g = inThePark(false);
    const r = waitUntil(g);
    expect(r.interrupted ?? '').not.toContain('Mara');
    expect(g.world.time - hm(13, 30)).toBeGreaterThan(30);
    // Home alone at night: nothing happens.
    const h = start();
    h.advance(hm(23) - h.world.time);
    h.emit('stats.set', { who: 'player', values: fresh });
    const quiet = waitUntil(h);
    expect(quiet.interrupted).toBeUndefined();
    expect(h.world.time - hm(23)).toBe(WAIT_UNTIL_MAX);
    expect(h.log.filter((e) => e.type === 'narrate').at(-1)!.data.text).toMatch(/nothing|Nobody|without anything/i);
  });

  it('a scene starting ends it', () => {
    const g = start();
    g.advance(hm(19) - g.world.time);
    g.emit('stats.set', { who: 'player', values: fresh });
    // A scene queued while you wait at home starts at the next tick, and the wait stops for it.
    g.emit('story.queue', { story: { id: 'drama.burst-pipe', vars: {} } });
    const r = waitUntil(g);
    expect(r.interrupted).toBeTruthy();
    expect(g.world.time - hm(19)).toBeLessThanOrEqual(15);
    expect(g.options().some((o) => o.actionId === 'story.choose')).toBe(true);
  });

  it('the fixed waits run their full time, as before', () => {
    const g = inThePark(true);
    g.perform('core-life.wait||60');
    expect(minuteOfDay(g.world.time)).toBe(hm(14, 30));
  });
});

describe('the usual evening', () => {
  it('cooks, showers and unwinds until 22:30 in one go', () => {
    const g = start();
    g.advance(hm(18) - g.world.time);
    g.emit('stats.set', { who: 'player', values: { ...fresh, 'need.food': 30, 'need.hygiene': 40, 'need.fun': 30 } });
    const groceries = g.has('player', 'groceries');
    expect(groceries).toBeGreaterThan(0);
    const o = g.options().find((x) => x.actionId === 'core-life.evening')!;
    expect(o.enabled, o.reason).toBe(true);
    const r = g.perform(o.key);
    expect(r.ok).toBe(true);
    expect(g.has('player', 'groceries')).toBe(groceries - 1);
    expect(minuteOfDay(g.world.time) === hm(22, 30) || !!r.interrupted).toBe(true);
    expect(g.stat('player', 'need.food')).toBeGreaterThan(50);
    expect(g.stat('player', 'need.hygiene')).toBeGreaterThan(80);
    expect(g.stat('player', 'need.fun')).toBeGreaterThan(40);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
    expect(g.runtimeProblems).toEqual([]);
  });

  it('only in the evening, with a reason; Harrow Bay has it too', () => {
    const g = start();
    const o = g.options().find((x) => x.actionId === 'core-life.evening')!;
    expect(o.enabled).toBe(false);
    expect(o.reason).toMatch(/evening/);
    const town = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'town', DEFAULT_MODS)).content;
    const t = start(town, 'town.cottage');
    t.advance(hm(19) - t.world.time);
    expect(t.options().find((x) => x.actionId === 'core-life.evening')?.enabled).toBe(true);
  });
});
