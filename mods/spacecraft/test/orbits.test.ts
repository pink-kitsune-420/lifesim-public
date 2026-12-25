import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { groundsOf, weatherOver } from '@lifesim/mod-core-life';
import { outbreak } from '@lifesim/mod-infection';
import {
  berthOf,
  chartOf,
  chartRoutes,
  choicesBetween,
  departureOf,
  driveOf,
  flight,
  pathOf,
  planetAt,
  sightsAboard,
  voyageOf,
  yearOf,
} from '../src';

const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'farlight', DEFAULT_MODS, DEFAULT_MODS));
const SHIP = 'marigold';
const DAY = 1440;
const newGame = (travel = 'orbits') =>
  Game.create(content, 'farlight.marigold', {
    seed: 3,
    options: { 'spacecraft.travel': travel },
    player: { name: 'Alex', pronouns: 'they', age: 25 },
  });
const world = newGame().world;
const { farlight, oriel, nacre } = groundsOf(world) as Record<string, NonNullable<ReturnType<typeof groundsOf>[string]>>;
const [station, home, far] = [farlight, oriel, nacre].map((g) => berthOf(world, g)!);
const option = (g: Game, id: string, label = '') => g.options().find((o) => o.key.startsWith(id) && o.label.includes(label));
const rich = (g: Game) => g.emit('stats.set', { who: g.player.id, values: { money: 5000 } });

describe('orbits', () => {
  it('bring a planet back to where it was after one year, and the near one round sooner', () => {
    const year = yearOf(oriel!, home!.star);
    const [a, b, half] = [0, year, year / 2].map((t) => planetAt(oriel!, home!.star, t));
    expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeLessThan(1);
    expect(Math.hypot(a!.x + half!.x, a!.y + half!.y)).toBeLessThan(1);
    expect(yearOf(nacre!, far!.star)).toBeLessThan(year);
  });

  it('draw a flight that really ends where the other planet will be', () => {
    for (const [depart, days] of [
      [0, 3],
      [4 * DAY, 2],
      [7 * DAY, 5],
    ] as const) {
      const path = pathOf(world, oriel!, nacre!, depart, days * DAY);
      const there = planetAt(nacre!, far!.star, depart + days * DAY);
      const end = path.at(-1)!;
      expect(Math.hypot(end.x - there.x, end.y - there.y), `${days} days from ${depart}`).toBeLessThan(20_000);
    }
  });

  it('are cheapest close to the textbook half ellipse, and never cheaper', () => {
    const mu = far!.star.mass * 1.32712e11;
    const [r1, r2] = [oriel!.orbit!.far, nacre!.orbit!.far];
    const mid = (r1 + r2) / 2;
    const excess = Math.sqrt(mu / r1) - Math.sqrt(mu * (2 / r1 - 1 / mid));
    const pull = 0.82 * 9.80665e-3 * 5600 ** 2;
    const least = Math.sqrt(excess ** 2 + (2 * pull) / 21_560) - Math.sqrt(pull / 21_560) + 0.3;
    const { best } = choicesBetween(world, farlight!, nacre!, 0, 30)!;
    expect(best!.dv).toBeGreaterThan(least - 0.01);
    expect(best!.dv).toBeLessThan(least * 1.15);
    const ideal = (Math.PI * Math.sqrt(mid ** 3 / mu)) / 60;
    expect(best!.minutes / ideal).toBeGreaterThan(0.8);
    expect(best!.minutes / ideal).toBeLessThan(1.2);
  });

  it('cost more in a hurry, and more on a bad day than on a good one', () => {
    let worse = 0;
    for (let day = 0; day < 9; day++) {
      const { now, fast, best } = choicesBetween(world, farlight!, nacre!, day * DAY, 30)!;
      expect(best).not.toBeNull();
      if (!now) continue;
      expect(best!.dv).toBeLessThanOrEqual(now.dv);
      if (now.dv > best!.dv * 1.5) worse++;
      if (fast) {
        expect(fast.minutes).toBeLessThan(now.minutes);
        expect(fast.dv).toBeGreaterThan(now.dv);
      }
    }
    expect(worse).toBeGreaterThan(1);
  });

  it('take hours between a station and the planet under it, and more fuel up than down', () => {
    const down = flight(station!, home!, 0, 0)!;
    const up = flight(home!, station!, 0, 0)!;
    expect(down.minutes).toBeGreaterThan(120);
    expect(down.minutes).toBeLessThan(240);
    expect(up.minutes).toBe(down.minutes);
    expect(up.dv).toBeGreaterThan(down.dv * 3);
  });
});

describe('flying by real orbits', () => {
  it('is only for places that say how they move, and the cruise stays the default', () => {
    expect(driveOf(newGame())).toBe('orbits');
    expect(content.worldOptions.get('spacecraft.travel')!.default).toBe('cruise');
    expect(chartOf(newGame('cruise'))).toBeNull();
    const g = newGame();
    const plain = Object.fromEntries(Object.entries(groundsOf(g.world)).map(([id, { orbit: _, ...rest }]) => [id, rest]));
    g.emit('flag.set', { key: 'grounds', value: plain as never });
    expect(driveOf(g)).toBe('cruise');
    expect(option(g, 'spacecraft.course', 'Nacre')?.enabled).toBe(true);
  });

  it('takes days, sleeps through them without going hungry, and replays the same', () => {
    const g = newGame();
    rich(g);
    const course = option(g, 'spacecraft.course', 'Nacre')!;
    expect(course.description).toMatch(/day/);
    expect(g.perform(course.key).ok).toBe(true);
    const v = voyageOf(g.world, SHIP)!;
    expect(v.until - v.start).toBeGreaterThan(DAY);
    expect(chartOf(g)!.voyage!.path.length).toBeGreaterThan(10);
    const before = { ...g.player.stats };
    expect(g.perform(option(g, 'spacecraft.sleep')!.key).ok).toBe(true);
    expect(g.world.time).toBeGreaterThanOrEqual(v.until);
    expect(g.world.places[SHIP]!.district).toBe('shelf');
    expect(g.hasCondition(g.player.id, 'cold-sleep')).toBe(false);
    for (const need of ['need.food', 'need.energy', 'need.social']) expect(g.player.stats[need], need).toBeGreaterThan(before[need]! - 4);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('can wait for a better day, and says when it has come', () => {
    const g = newGame();
    rich(g);
    let plan = option(g, 'spacecraft.plan', 'Nacre');
    for (let day = 0; day < 9 && !plan; day++) {
      g.advance(DAY);
      plan = option(g, 'spacecraft.plan', 'Nacre');
    }
    expect(plan?.enabled).toBe(true);
    const price = Number(/([\d.]+) of fuel/.exec(option(g, 'spacecraft.course', 'Nacre')!.description!)?.[1] ?? 1e9);
    g.perform(plan!.key);
    const { at } = departureOf(g.world, SHIP)!;
    expect(option(g, 'spacecraft.plan', 'Nacre')?.enabled ?? false).toBe(false);
    g.advance(at - g.world.time);
    expect(departureOf(g.world, SHIP)).toBeNull();
    expect(g.log.some((e) => JSON.stringify(e).includes('nearly time'))).toBe(true);
    expect(Number(/([\d.]+) of fuel/.exec(option(g, 'spacecraft.course', 'Nacre')!.description!)![1])).toBeLessThan(price);
  });

  it('watches one planet shrink and the other grow', () => {
    const g = newGame();
    rich(g);
    expect(sightsAboard(g.world)).toBeNull();
    g.perform(option(g, 'spacecraft.course', 'Nacre')!.key);
    const color = nacre!.seen!.color;
    const size = () => sightsAboard(g.world)!.find((s) => s.color === color)!.size;
    const sizes = [size()];
    const v = voyageOf(g.world, SHIP)!;
    for (let i = 0; i < 3; i++) {
      g.advance(Math.floor((v.until - v.start) / 4));
      sizes.push(size());
    }
    expect([...sizes].sort((a, b) => a - b)).toEqual(sizes);
    expect(sizes.at(-1)).toBeGreaterThan(sizes[0]! * 2);
  });

  it('puts passengers of the shuttle to sleep on the long way', () => {
    const g = newGame();
    rich(g);
    g.emit('move', { who: g.player.id, to: 'docks.office' });
    const o = option(g, 'spacecraft.shuttle', 'Nacre')!;
    expect(o.enabled).toBe(true);
    const food = g.stat(g.player.id, 'need.food');
    expect(g.perform(o.key).ok).toBe(true);
    expect(g.player.location).toBe('shelf.breath');
    expect(g.stat(g.player.id, 'need.food')).toBeGreaterThan(food - 4);
    expect(g.hasCondition(g.player.id, 'cold-sleep')).toBe(false);
  });

  it('charts the star, the planets, the station and a way to each port', () => {
    const g = newGame();
    const chart = chartOf(g)!;
    expect(chart.star.name).toBe('Tallow');
    expect(chart.planets.map((p) => p.id).sort()).toEqual(['nacre', 'oriel']);
    expect(chart.stations).toMatchObject([{ id: 'farlight', around: 'oriel', port: 'farlight' }]);
    expect(chart.here).toBe('farlight');
    const routes = chartRoutes(g);
    expect(routes.map((r) => r.to.id).sort()).toEqual(['nacre', 'oriel']);
    expect(routes.find((r) => r.to.id === 'nacre')!.path.length).toBeGreaterThan(10);
  });
});

describe('a world of stations and planets', () => {
  it('has weather on a planet and none on a station or under way', () => {
    const g = newGame();
    g.emit('flag.set', { key: 'weather', value: { id: 'rain', label: 'Rain', line: 'Steady rain.' } });
    expect(weatherOver(g.world)).toBeUndefined();
    g.emit('move', { who: g.player.id, to: 'landing.hut' });
    expect(weatherOver(g.world)?.id).toBe('rain');
  });

  it('answers questions about an outbreak without the mod for one', () => {
    expect(outbreak(newGame())).toBe(false);
  });

  it('answers questions about the planets in a world without ships', () => {
    const city = loadMods(BUNDLED_MODS, ['core-life', 'social', 'work', 'city']).content;
    expect(city.worldOptions.has('spacecraft.travel')).toBe(false);
    const g = Game.create(city, city.scenarios.all()[0]!.id, { seed: 3, player: { name: 'Alex', pronouns: 'they', age: 25 } });
    expect(chartOf(g)).toBeNull();
    expect(chartRoutes(g)).toEqual([]);
    expect(sightsAboard(g.world)).toBeNull();
  });
});
