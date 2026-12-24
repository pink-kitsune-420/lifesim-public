import { Game, loadMods, TICK, type Id } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { describe, expect, it } from 'vitest';
import { animalsHere, animalsOf, bondOf, cartOf, leaveMount, mountFor, needsOf, riddenBy, takeMount, tend, type Animal } from '../src';

const { content: c } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS));
const start = () => Game.create(c, 'aldermere.cottage', { seed: 11, player: { name: 'Wren', pronouns: 'she', age: 27 } });
const get = (g: Game, id: Id): Animal => animalsOf(g.world)[id]!;
const go = (g: Game, to: Id) => g.emit('move', { who: g.player.id, to });
const does = (g: Game, action: string, key: string) => g.perform(`${action}||${key}`);

describe('animals', () => {
  it('lives where the setting says, and goes about with its owner', () => {
    const g = start();
    expect(Object.values(animalsOf(g.world)).filter((a) => a.kind === 'sheep')).toHaveLength(5);
    go(g, 'withybrook.farm');
    const here = animalsHere(g, g.player.id).map((a) => a.id);
    expect(here).toContain('aldermere.damson');
    expect(here).not.toContain('aldermere.gull');
    g.emit('move', { who: 'maud', to: 'market.goose' });
    expect(animalsHere(g, g.player.id).map((a) => a.id)).not.toContain('aldermere.burr');
  });

  it('gets hungry without writing anything down, and grass keeps grazers going', () => {
    const g = start();
    const [dog, cow] = [get(g, 'aldermere.tansy'), get(g, 'aldermere.damson')];
    const before = g.log.length;
    g.world.time += 40 * 60;
    expect(needsOf(g, dog).food).toBe(0);
    expect(needsOf(g, cow).food).toBeGreaterThan(40);
    expect(g.log.length).toBe(before);
  });

  it('gives eggs once a day, from the whole flock in one round, and a share of them to whoever helps', () => {
    const g = start();
    go(g, 'withybrook.farm');
    const eggs = () => g.options().filter((o) => o.actionId === 'animals.gather' && /eggs/.test(o.label));
    expect(eggs()).toHaveLength(1);
    // Maud's hens: she wants to know who is at them.
    expect(eggs()[0]!.enabled).toBe(false);
    g.setRelFlag(g.player.id, 'maud', 'knowsName', true);
    expect(g.perform(eggs()[0]!.key).ok).toBe(true);
    expect(g.player.inventory['ing.eggs']).toBe(2);
    expect(eggs()[0]!.enabled).toBe(false);
    g.advance(23 * 60);
    go(g, 'withybrook.farm');
    expect(eggs()[0]!.enabled).toBe(true);
    expect(Game.replay(c, g.log).world).toEqual(g.world);
  });

  it('comes to trust you over days, not in one afternoon', () => {
    const g = start();
    go(g, 'withybrook.green');
    const me = g.player.id;
    expect(does(g, 'animals.adopt', 'aldermere.tansy').ok).toBe(false);
    for (let i = 0; i < 8; i++) does(g, 'animals.pet', 'aldermere.tansy');
    expect(bondOf(get(g, 'aldermere.tansy'), me)).toBeLessThanOrEqual(14);
    for (let day = 0; day < 2; day++) {
      g.advance(1440);
      go(g, 'withybrook.green');
      for (let i = 0; i < 6; i++) does(g, 'animals.pet', 'aldermere.tansy');
    }
    expect(does(g, 'animals.adopt', 'aldermere.tansy').ok).toBe(true);
    expect(get(g, 'aldermere.tansy')).toMatchObject({ owner: me, follows: me });
    go(g, 'market.goose');
    expect(animalsHere(g, me).map((a) => a.id)).toContain('aldermere.tansy');
    expect(does(g, 'animals.stay', 'aldermere.tansy').ok).toBe(true);
    go(g, 'withybrook.green');
    expect(animalsHere(g, me).map((a) => a.id)).not.toContain('aldermere.tansy');
  });

  it('eats what it likes from your bag, and says so when you have nothing', () => {
    const g = start();
    go(g, 'withybrook.farm');
    const me = g.player.id;
    const no = does(g, 'animals.feed', 'aldermere.nettle');
    expect(no.ok).toBe(false);
    expect(no.reason).toMatch(/hay/);
    g.give(me, 'hay', 2);
    tend(g, get(g, 'aldermere.nettle'), me, { needs: { food: -60 } });
    const was = needsOf(g, get(g, 'aldermere.nettle')).food;
    expect(does(g, 'animals.feed', 'aldermere.nettle').ok).toBe(true);
    expect(g.player.inventory.hay).toBe(1);
    expect(needsOf(g, get(g, 'aldermere.nettle')).food).toBeGreaterThan(was + 40);
  });

  it('gives milk once a day to someone it knows', () => {
    const g = start();
    go(g, 'withybrook.farm');
    const me = g.player.id;
    g.setRelFlag(me, 'maud', 'knowsName', true);
    expect(does(g, 'animals.gather', 'aldermere.damson').reason).toMatch(/stranger/);
    tend(g, get(g, 'aldermere.damson'), me, { bond: 14 });
    expect(does(g, 'animals.gather', 'aldermere.damson').ok).toBe(true);
    expect(g.player.inventory['fresh-milk']).toBe(1);
    expect(does(g, 'animals.gather', 'aldermere.damson').reason).toMatch(/Not for another/);
  });

  it('sells a horse that must trust you before you ride, and stays where you leave it', () => {
    const g = start();
    const me = g.player.id;
    g.addStats(me, { money: 900 });
    g.emit('time.advance', { to: Math.ceil((g.world.time + 120) / TICK) * TICK });
    go(g, 'castle.stables');
    expect(does(g, 'animals.buy', 'horse').ok).toBe(true);
    expect(does(g, 'animals.buy', 'cart').ok).toBe(true);
    const id = 'horse-1';
    expect(mountFor(g, me)).toMatchObject({ animal: { id } });
    takeMount(g, me, id);
    expect(riddenBy(g, me)?.id).toBe(id);
    expect(does(g, 'animals.pet', id).reason).toMatch(/Get down/);
    leaveMount(g, me, { x: 4, z: 5, yaw: 0 }, 'withybrook.farm');
    expect(get(g, id)).toMatchObject({ at: 'withybrook.farm', spot: { x: 4, z: 5 } });
    expect(mountFor(g, me)).toMatch(/is at/);

    // The menu trip brings it along; the cart waits until it is hitched.
    tend(g, get(g, id), me, { set: { at: 'castle.stables', spot: undefined } });
    expect(does(g, 'animals.hitch', id).ok).toBe(true);
    expect(cartOf(g, me)!.at).toBeNull();
    const trip = g
      .options(me, { action: 'core-life.travel' })
      .find((o) => (o.data as { mode: string; to: string }).mode === 'cart' && (o.data as { to: string }).to === 'withybrook.green');
    expect(trip?.enabled).toBe(true);
    const rested = needsOf(g, get(g, id)).rest;
    expect(g.perform(trip!.key).ok).toBe(true);
    expect(get(g, id)).toMatchObject({ at: 'withybrook.green', cart: true });
    expect(needsOf(g, get(g, id)).rest).toBeLessThan(rested);

    // Everything about it is in the save, and playing the log again gives the same.
    expect(Game.load(c, g.save()).game.world.flags.animals).toEqual(g.world.flags.animals);
    expect(Game.replay(c, g.log).world.flags.animals).toEqual(g.world.flags.animals);
  });

  it('reaches from the street only what the view saw beside you', () => {
    const g = start();
    go(g, 'withybrook.farm');
    g.emit('world.position', { place: 'withybrook.farm', room: null, x: 0, z: 0, yaw: 0, beside: ['aldermere.damson'] });
    expect(animalsHere(g, g.player.id).map((a) => a.id)).toEqual(['aldermere.damson']);
  });
});
