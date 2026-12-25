import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { clothesOn, conditionOf, dirtOf, EVERYDAY, garmentPieces, isDamp, shabbinessOf, upkeepOf } from '../src';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const start = () => {
  const g = Game.create(content, 'city.new-in-town', { seed: 12, player: { name: 'Alex', pronouns: 'they', age: 24 } });
  g.setFlag(g.player.id, 'hasActed', true);
  return g;
};
const me = (g: Game) => g.player.id;
const home = (g: Game) => g.emit('move', { who: me(g), to: g.player.homeId! } as never);
/** Everyday clothes after so much use. */
const use = (g: Game, dirt: number, wear = 0) => g.emit('style.upkeep', { who: me(g), items: [{ id: EVERYDAY, dirt, wear }] });
const everyday = (g: Game) => upkeepOf(g, me(g), { id: EVERYDAY });
const options = (g: Game, action: string) => g.options(me(g), { action });

describe('looking after clothes', () => {
  it('dirties and wears whatever is on, and nothing that is covered or put away', () => {
    const g = start();
    g.give(me(g), 'vintage-tee', 1);
    g.give(me(g), 'indigo-jeans', 1);
    g.give(me(g), 'silk-shirt', 1);
    g.emit('style.equip', { who: me(g), slot: 'top', garment: 'vintage-tee' });
    g.emit('style.equip', { who: me(g), slot: 'bottom', garment: 'indigo-jeans' });
    g.advance(24 * 60);
    const [tee, jeans] = clothesOn(g, me(g)).map((c) => upkeepOf(g, me(g), c));
    expect(tee!.dirt).toBeGreaterThan(10);
    // Denim stands up to more than an old T-shirt.
    expect(jeans!.wear).toBeLessThan(tee!.wear);
    expect(everyday(g)).toEqual({ dirt: 0, wear: 0, damp: 0 });
    const silk = garmentPieces(g).find((p) => p.item === 'silk-shirt')!;
    expect(silk.wear).toBeUndefined();
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('gets them clean by hand at home, a little more worn, and damp until they have dried', () => {
    const g = start();
    home(g);
    g.give(me(g), 'vintage-tee', 1);
    const tee = garmentPieces(g).find((p) => p.item === 'vintage-tee')!;
    g.emit('style.upkeep', { who: me(g), items: [{ id: tee.item, serial: tee.serial, dirt: 70 }] });
    use(g, 70);
    expect(dirtOf(everyday(g))).toBe('dirty');
    expect(g.perform('style.handwash||').ok).toBe(true);
    const now = upkeepOf(g, me(g), { id: tee.item, serial: tee.serial });
    expect(now.dirt).toBe(0);
    expect(now.wear).toBeGreaterThan(0);
    expect(isDamp(g, now)).toBe(true);
    // What you had on was dried by the heater.
    expect(isDamp(g, everyday(g))).toBe(false);
    // Putting the damp one on is as bad as it sounds.
    expect(g.hasCondition(me(g), 'rain-soaked')).toBe(false);
    expect(g.perform('style.equip-garment||equip:vintage-tee').ok).toBe(true);
    expect(g.hasCondition(me(g), 'rain-soaked')).toBe(true);
  });

  it('leaves wet clothes wet when you change out of them', () => {
    const g = start();
    home(g);
    g.give(me(g), 'smart-shirt', 1);
    g.addCondition(me(g), 'rain-soaked', 2);
    expect(g.perform('style.change||smart-shirt').ok).toBe(true);
    expect(g.hasCondition(me(g), 'rain-soaked')).toBe(false);
    expect(isDamp(g, everyday(g))).toBe(true);
  });

  it('is mended with a needle, or for money', () => {
    const g = start();
    home(g);
    use(g, 0, 80);
    expect(conditionOf(everyday(g))).toBe('threadbare');
    expect(options(g, 'style.mend')[0]!.reason).toMatch(/sewing kit/);
    g.give(me(g), 'sewing-kit', 1);
    expect(g.perform(options(g, 'style.mend')[0]!.key).ok).toBe(true);
    expect(everyday(g).wear).toBeLessThan(65);
  });

  it('shows on them once it is bad enough', () => {
    const g = start();
    expect(shabbinessOf(g, me(g))).toEqual({ grime: 0, faded: 0 });
    use(g, 120, 100);
    expect(shabbinessOf(g, me(g))).toEqual({ grime: 1, faded: 1 });
  });

  it('keeps no rain out once it is falling apart', () => {
    const g = start();
    g.give(me(g), 'waterproof-parka', 1);
    g.emit('style.equip', { who: me(g), slot: 'outerwear', garment: 'waterproof-parka' });
    const coat = clothesOn(g, me(g)).at(-1)!;
    const walk = () => {
      g.setFlag(undefined, 'weather', { id: 'rain', label: 'Rain', line: '' });
      g.removeCondition(me(g), 'rain-soaked');
      g.emit('world.position', { place: g.player.location, room: null, x: 0, z: 0, yaw: 0 });
      g.advance(15);
      return g.hasCondition(me(g), 'rain-soaked');
    };
    expect(walk()).toBe(false);
    g.emit('style.upkeep', { who: me(g), items: [{ ...coat, wear: 100 }] });
    expect(walk()).toBe(true);
  });
});
