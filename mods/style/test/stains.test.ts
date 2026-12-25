import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  bodyLiquid,
  BUNDLED_MODS,
  DEFAULT_MODS,
  liquidColor,
  liquidOf,
  LIQUIDS,
  spill,
  splashOn,
  stainsHere,
  stainsOf,
  type Mark,
} from '@lifesim/bundled';
import { alarmOf, EVERYDAY, stainsOn, upkeepOf, upkeepWords } from '../src';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const start = () => {
  const g = Game.create(content, 'city.new-in-town', { seed: 12, player: { name: 'Alex', pronouns: 'they', age: 24 } });
  g.setFlag(g.player.id, 'hasActed', true);
  return g;
};
const me = (g: Game) => g.player.id;
const home = (g: Game) => g.emit('move', { who: me(g), to: g.player.homeId! } as never);
const outside = (g: Game) => g.emit('world.position', { place: g.player.location, room: null, x: 0, z: 0, yaw: 0 });
const drops = (x = 0, z = 0): Mark => ({ x, z, r: 0.2, shape: 'drops' });
const street = (g: Game) => ({ place: g.player.location, room: null });
const weather = (g: Game, id: string) => g.setFlag(undefined, 'weather', { id, label: id, line: '' });
const on = (g: Game) => Object.fromEntries(stainsOn(g, me(g)).map((s) => [s.liquid.id, s.much]));
const replays = (g: Game) => expect(Game.replay(g.content, g.log).world).toEqual(g.world);

describe('marks', () => {
  it('stay where they fell, are saved, and never grow past their number', () => {
    const g = start();
    outside(g);
    for (let i = 0; i < 100; i++) spill(g, 'blood', street(g), [drops(i * 0.01)]);
    expect(stainsOf(g.world)).toHaveLength(80);
    // The newest are the ones that are left.
    expect(stainsOf(g.world).at(-1)!.x).toBe(0.99);
    expect(new Set(stainsOf(g.world).map((s) => s.n)).size).toBe(80);
    replays(g);
  });

  it('run together where pools meet', () => {
    const g = start();
    const pool = (x: number): Mark => ({ x, z: 0, r: 0.3, shape: 'pool' });
    spill(g, 'blood', street(g), [pool(0), pool(0.1), pool(4)]);
    spill(g, 'oil', street(g), [pool(0)]);
    expect(stainsOf(g.world).map((s) => s.liquid)).toEqual(['blood', 'blood', 'oil']);
    expect(stainsOf(g.world)[0]!.r).toBeGreaterThan(0.3);
  });

  it('go with the rain, but not oil, and not under a roof', () => {
    const g = start();
    const inside = { place: g.player.homeId!, room: 'living' };
    spill(g, 'blood', street(g), [drops()]);
    spill(g, 'oil', street(g), [drops()]);
    spill(g, 'blood', inside, [drops()]);
    for (let i = 0; i < 12; i++) {
      weather(g, 'rain');
      g.advance(15);
    }
    expect(stainsOf(g.world).map((s) => `${s.liquid} ${s.room}`)).toEqual(['oil null', 'blood living']);
    replays(g);
  });

  it('dry up if they are only water', () => {
    const g = start();
    const at = { place: g.player.homeId!, room: 'living' };
    spill(g, 'water', at, [drops()]);
    spill(g, 'coffee', at, [drops()]);
    g.advance(180);
    expect(stainsOf(g.world).map((s) => s.liquid)).toEqual(['coffee']);
  });

  it('can be cleaned up by whoever is there', () => {
    const g = start();
    outside(g);
    const mop = () => g.options(me(g), { action: 'core-life.mop' }).length;
    expect(mop()).toBe(0);
    spill(g, 'mud', street(g), [drops(1), drops(30)]);
    expect(stainsHere(g)).toHaveLength(1);
    expect(mop()).toBe(1);
    expect(g.perform('core-life.mop||').ok).toBe(true);
    expect(stainsOf(g.world).map((s) => s.x)).toEqual([30]);
    replays(g);
  });

  it('ignore a liquid nobody has made', () => {
    const g = start();
    spill(g, 'nonsense', street(g), [drops()]);
    splashOn(g, me(g), 'nonsense', 1);
    expect(stainsOf(g.world)).toHaveLength(0);
    expect(on(g)).toEqual({});
  });

  it('dry from one colour to the other', () => {
    for (const l of LIQUIDS) {
      expect(liquidColor(l, 0)).toBe(l.color);
      expect(liquidColor(l, l.dries * 3)).toBe(l.dried);
    }
  });
});

describe('what lands on clothes', () => {
  it('shows, is said, and puts people off', () => {
    const g = start();
    splashOn(g, me(g), 'blood', 0.7);
    splashOn(g, me(g), 'coffee', 0.2);
    expect(on(g)).toEqual({ blood: 0.7, coffee: 0.2 });
    expect(alarmOf(g, me(g))).toBeCloseTo(0.7);
    expect(upkeepWords(g, upkeepOf(g, me(g), { id: EVERYDAY }))).toContain('blood');
    replays(g);
  });

  it('comes out while it is fresh, and only partly once it has dried', () => {
    const wash = (hours: number) => {
      const g = start();
      home(g);
      splashOn(g, me(g), 'blood', 0.8);
      splashOn(g, me(g), 'mud', 0.8);
      if (hours) g.advance(hours * 60);
      g.emit('move', { who: me(g), to: g.player.homeId! } as never);
      expect(g.perform('style.handwash||').ok).toBe(true);
      return on(g);
    };
    expect(wash(0)).toEqual({});
    const late = wash(8);
    expect(late.blood).toBeGreaterThan(0.08);
    expect(late.blood).toBeLessThan(0.5);
    expect(late.mud).toBeUndefined();
  });

  it('makes somebody stare, once in a while', () => {
    const g = start();
    const other = Object.values(g.world.characters).find((c) => c.id !== me(g))!;
    const said = () => g.log.filter((e) => e.type === 'flag.set' && (e.data as { key?: string }).key === 'staredAt').length;
    const meet = () => {
      g.emit('move', { who: other.id, to: g.player.homeId! } as never);
      home(g);
    };
    meet();
    expect(g.player.flags.staredAt).toBeUndefined();
    splashOn(g, me(g), 'blood', 0.8);
    meet();
    expect(g.player.flags.staredAt).toBe(g.world.time);
    const once = said();
    meet();
    expect(said()).toBe(once);
  });
});

describe('blood', () => {
  it('is whatever runs in that body', () => {
    const g = start();
    const look = (speciesModel: string) => g.setFlag(me(g), 'visualLook', { speciesModel } as never);
    expect(bodyLiquid(g, me(g))).toBe('blood');
    look('synthetic-android');
    expect(bodyLiquid(g, me(g))).toBe('coolant');
    look('slime-gelatinous');
    expect(bodyLiquid(g, me(g))).toBe('gel');
  });

  it('is nowhere to be seen for those who would rather not, and mud still is', () => {
    const g = start();
    outside(g);
    splashOn(g, me(g), 'blood', 0.8);
    splashOn(g, me(g), 'mud', 0.8);
    spill(g, 'blood', street(g), [drops()]);
    g.emit('option.set', { id: 'combat.blood', value: false } as never);
    expect(on(g)).toEqual({ mud: 0.8 });
    expect(stainsHere(g)).toEqual([]);
    expect(alarmOf(g, me(g))).toBeLessThan(0.3);
    // It is only not shown.
    g.emit('option.set', { id: 'combat.blood', value: true } as never);
    expect(on(g).blood).toBe(0.8);
  });

  it('can be a liquid a mod brings', () => {
    const mine = loadMods([...BUNDLED_MODS, { id: 'ink', version: '1.0.0', requires: { 'core-life': '*' }, setup: (api: never) => (api as { registry: (n: string) => { add: (d: unknown) => void } }).registry('liquids').add({ id: 'ink', label: 'ink', color: '#101840', dried: '#141a38', dries: 30, holds: 0.9 }) } as never], [...DEFAULT_MODS, 'ink']); // prettier-ignore
    const g = Game.create(mine.content, 'city.new-in-town', { seed: 3, player: { name: 'Alex', pronouns: 'they', age: 24 } });
    expect(liquidOf(g, 'ink')?.label).toBe('ink');
    splashOn(g, me(g), 'ink', 0.5);
    expect(on(g)).toEqual({ ink: 0.5 });
  });
});
