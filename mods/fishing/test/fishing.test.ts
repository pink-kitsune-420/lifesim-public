import { Game, loadMods, type Id } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { describe, expect, it } from 'vitest';
import {
  BAIT,
  biteChance,
  bookOf,
  FILLET,
  FISH,
  fishHere,
  fishItem,
  hookFish,
  isRunning,
  landFish,
  lineOf,
  loseFish,
  pullOn,
  ROD,
  waterHere,
  waterId,
  type Line,
} from '../src';

const contentOf = (setting: string) => loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS)).content;
const c = contentOf('aldermere');
const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const start = (seed = 11) => {
  const g = Game.create(c, 'aldermere.cottage', { seed, player });
  g.give(g.player.id, ROD, 1);
  g.emit('move', { who: g.player.id, to: 'withybrook.green' });
  return g;
};
const at = (g: Game, hour: number) =>
  g.emit('time.advance', { to: (Math.floor(g.world.time / 1440) + (g.world.time % 1440 > hour * 60 ? 1 : 0)) * 1440 + hour * 60 });
/** Cast until something takes it. */
function bite(g: Game): Line {
  for (let i = 0; i < 40; i++) {
    g.addStats(g.player.id, { 'need.energy': 100 });
    expect(g.perform('fishing.cast||').ok).toBe(true);
    const line = lineOf(g, g.player.id);
    if (line) return line;
  }
  throw new Error('nothing ever bites');
}
const names = (g: Game, depth: number, kind: 'sea' | 'lake' | 'river') => fishHere(g, { kind, depth }).map((f) => f.fish.id);

describe('fishing', () => {
  it('needs a rod and water, and says so', () => {
    const g = Game.create(c, 'aldermere.cottage', { seed: 11, player });
    const cast = () => g.options().find((o) => o.actionId === 'fishing.cast');
    g.emit('move', { who: g.player.id, to: 'market.square' });
    expect(cast()).toBeUndefined();
    g.emit('move', { who: g.player.id, to: 'withybrook.green' });
    expect(cast()).toMatchObject({ enabled: false, reason: expect.stringContaining('rod') });
    g.give(g.player.id, ROD, 1);
    expect(cast()!.enabled).toBe(true);
  });

  it('has different fish in each water, at each depth and hour', () => {
    const g = start();
    at(g, 12);
    expect(names(g, 3, 'river')).toContain('salmon');
    expect(names(g, 3, 'lake')).not.toContain('salmon');
    expect(names(g, 4, 'sea')).not.toContain('cod');
    expect(names(g, 20, 'sea')).toEqual(expect.arrayContaining(['cod', 'tuna']));
    const eel = () => fishHere(g, { kind: 'lake', depth: 3 }).find((f) => f.fish.id === 'eel')!.weight;
    const noon = eel();
    const by = biteChance(g, g.player.id, { kind: 'lake', depth: 3 });
    at(g, 23);
    expect(eel()).toBeGreaterThan(noon * 5);
    at(g, 6);
    expect(biteChance(g, g.player.id, { kind: 'lake', depth: 3 })).toBeGreaterThan(by);
    g.give(g.player.id, BAIT, 1);
    expect(biteChance(g, g.player.id, { kind: 'lake', depth: 3 })).toBeGreaterThan(by + 0.2);
  });

  it('knows the water beside someone in a view, and nothing where there is none', () => {
    const g = start();
    expect(waterHere(g, g.player.id)).toMatchObject({ kind: 'lake' });
    const beside = (ids: Id[]) => g.emit('world.position', { place: g.player.location, room: null, x: 0, z: 0, yaw: 0, beside: ids });
    beside([]);
    expect(waterHere(g, g.player.id)).toBeNull();
    beside(['aldermere.tansy', waterId({ kind: 'sea', depth: 9.34 })]);
    expect(waterHere(g, g.player.id)).toEqual({ kind: 'sea', depth: 9.3 });
  });

  it('is played out in choices, and what is landed is yours, weighed and written down', () => {
    const g = start();
    let landed = 0;
    for (let i = 0; i < 12 && landed < 3; i++) {
      const line = bite(g);
      expect(g.options().some((o) => o.actionId === 'fishing.cast')).toBe(false);
      expect(g.perform('fishing.strike||').ok).toBe(true);
      const had = g.player.inventory[fishItem(line.fish)] ?? 0;
      for (let turn = 0; turn < 60 && lineOf(g, g.player.id); turn++) {
        const now = lineOf(g, g.player.id)!;
        // Careful: rest the line while it runs, bring it in while it tires.
        const how = isRunning(g, now) ? (now.strain > 0.45 ? 'give' : 'steady') : 'steady';
        expect(g.perform(`fishing.pull||${how}`).ok).toBe(true);
      }
      expect(lineOf(g, g.player.id)).toBeNull();
      if ((g.player.inventory[fishItem(line.fish)] ?? 0) > had) {
        landed++;
        expect(bookOf(g.world, g.player.id)[line.fish]!.best).toBeGreaterThanOrEqual(line.kg);
      }
    }
    expect(landed).toBe(3);
    expect(Game.replay(c, g.log).world).toEqual(g.world);
    expect(bookOf(Game.load(c, g.save()).game.world, g.player.id)).toEqual(bookOf(g.world, g.player.id));
  });

  it('parts the line of whoever only heaves, and lets go of a slack one', () => {
    const g = start();
    const line: Line = {
      who: g.player.id,
      place: g.player.location,
      phase: 'reel',
      fish: 'pike',
      kg: 6,
      at: g.world.time,
      out: 0.8,
      strain: 0.15,
      turn: 0,
    };
    const play = (how: 'heave' | 'give') => {
      let l = line;
      for (let i = 0; i < 60; i++) {
        const { line: next, end } = pullOn(g, l, how);
        if (end) return end;
        l = next;
      }
      return null;
    };
    const ends = Array.from({ length: 12 }, (_, i) => ((line.at = g.world.time + i), play('heave')));
    expect(ends.filter((e) => e === 'snapped').length).toBeGreaterThan(5);
    expect(play('give')).toBe('slipped');
  });

  it('can be played by a view: it hooks, and the game hears how it ended', () => {
    const g = start();
    const me = g.player.id;
    expect(landFish(g, me)).toBe(false);
    const line = bite(g);
    expect(landFish(g, me)).toBe(false);
    expect(hookFish(g, me)).toBe(true);
    expect(landFish(g, me)).toBe(true);
    expect(g.player.inventory[fishItem(line.fish)]).toBe(1);
    bite(g);
    loseFish(g, me, 'missed');
    expect(lineOf(g, me)).toBeNull();
    bite(g);
    g.emit('move', { who: me, to: 'market.square' });
    expect(lineOf(g, me)).toBeNull();
  });

  it('ends in the pan or at the market', () => {
    const g = start();
    const me = g.player.id;
    g.give(me, fishItem('perch'), 2);
    expect(g.perform('fishing.clean||perch').ok).toBe(true);
    expect(g.player.inventory[FILLET]).toBe(1);
    g.emit('move', { who: me, to: 'market.square' });
    at(g, 10);
    const money = g.stat(me, 'money');
    expect(g.perform(`core-life.sell-goods||${fishItem('perch')}`).ok).toBe(true);
    expect(g.stat(me, 'money')).toBeGreaterThan(money);
    const town = Game.create(contentOf('town'), 'town.cottage', { seed: 2, player });
    town.emit('move', { who: town.player.id, to: 'harbour.fishmarket' });
    expect(waterHere(town, town.player.id)).toMatchObject({ kind: 'sea' });
  });

  it('has a sensible size, price and place for every fish', () => {
    for (const f of FISH) {
      expect(f.kg[0], f.id).toBeLessThan(f.kg[1]);
      expect(
        Object.values(f.hours).some((h) => h >= 1),
        f.id,
      ).toBe(true);
      expect(c.items.get(fishItem(f.id))?.price, f.id).toBe(f.price);
    }
  });
});
