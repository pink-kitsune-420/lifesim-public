import { describe, expect, it } from 'vitest';
import { Game, loadMods, MINUTES_PER_DAY } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, isRainedOn, medicalStateOf, outdoorTemp, seasonOf, snowOn, wetnessOf } from '@lifesim/bundled';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const life = (options: Record<string, string> = {}) => {
  const g = Game.create(content, 'city.new-in-town', { seed: 7, player: { name: 'Wren', pronouns: 'she', age: 27 }, options });
  g.setFlag(g.player.id, 'hasActed', true);
  return g;
};
const weather = (g: Game, id: string) => g.setFlag(undefined, 'weather', { id, label: id, line: '' });
/** Standing in the street outside. */
const outside = (g: Game) => g.emit('world.position', { place: g.player.location, room: null, x: 0, z: 0, yaw: 0 });
const cold = (g: Game) => ['chilled', 'freezing'].filter((c) => g.hasCondition(g.player.id, c));

describe('seasons', () => {
  it('turn one after another, and go round again', () => {
    const g = life({ 'world.season-days': '7' });
    const seen: string[] = [];
    for (let d = 0; d < 32; d++) {
      const s = seasonOf(g.world)!;
      if (seen.at(-1) !== s) seen.push(s);
      g.world.time += MINUTES_PER_DAY;
    }
    expect(seen).toEqual(['spring', 'summer', 'autumn', 'winter', 'spring']);
  });

  it('are warmest in summer, coldest in winter, and can stand still', () => {
    const at = (first: string) => outdoorTemp(life({ 'world.season-days': '0', 'world.first-season': first }).world);
    expect(at('summer')).toBeGreaterThan(at('spring'));
    expect(at('spring')).toBeGreaterThan(at('winter'));
    const g = life({ 'world.season-days': '0', 'world.first-season': 'winter' });
    g.world.time += 400 * MINUTES_PER_DAY;
    expect(seasonOf(g.world)).toBe('winter');
  });

  it('bring snow in winter only', () => {
    const days = (first: string) => {
      const g = life({ 'world.season-days': '0', 'world.first-season': first });
      const seen = new Set<string>();
      for (let d = 0; d < 40; d++) {
        g.advance(MINUTES_PER_DAY);
        seen.add((g.world.flags.weather as { id: string }).id);
        if (snowOn(g.world)) seen.add('lying');
      }
      return seen;
    };
    const [winter, summer] = [days('winter'), days('summer')];
    expect([...winter]).toEqual(expect.arrayContaining(['snow', 'lying']));
    expect(winter.has('hot')).toBe(false);
    expect(summer.has('hot')).toBe(true);
    expect(summer.has('snow') || summer.has('lying') || summer.has('cold')).toBe(false);
  });
});

describe('cold and wet', () => {
  it('chills you while your clothes are wet, and lets go once they are dry', () => {
    const g = life();
    weather(g, 'cloudy');
    g.addCondition(g.player.id, 'rain-soaked', 2);
    const mood = g.derived(g.player.id, 'mood');
    outside(g);
    g.advance(180);
    expect(medicalStateOf(g, g.player.id).coreTempC).toBeLessThan(36.5);
    expect(cold(g).length).toBe(1);
    expect(g.derived(g.player.id, 'mood')).toBeLessThan(mood);
    g.removeCondition(g.player.id, 'rain-soaked');
    g.emit('world.position', null);
    g.advance(240);
    expect(medicalStateOf(g, g.player.id).coreTempC).toBeGreaterThan(36.6);
    expect(cold(g)).toEqual([]);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('dries clothes slowly indoors and faster in the sun', () => {
    const left = (first: string, out: boolean) => {
      const g = life({ 'world.season-days': '0', 'world.first-season': first });
      weather(g, 'sunny');
      g.addCondition(g.player.id, 'rain-soaked', 2);
      if (out) outside(g);
      g.advance(240);
      return wetnessOf(g, g.player.id);
    };
    expect(left('summer', true)).toBeLessThan(left('summer', false));
    expect(left('winter', true)).toBeGreaterThan(left('winter', false));
  });

  it('is kept off by the coat you have on', () => {
    const g = life();
    weather(g, 'rain');
    outside(g);
    expect(isRainedOn(g, g.player.id)).toBe(true);
    g.give(g.player.id, 'waterproof-parka', 1);
    expect(isRainedOn(g, g.player.id)).toBe(true);
    g.emit('style.equip', { who: g.player.id, slot: 'outerwear', garment: 'waterproof-parka' });
    expect(isRainedOn(g, g.player.id)).toBe(false);
  });
});
