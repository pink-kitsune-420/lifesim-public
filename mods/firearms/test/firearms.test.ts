import { Game, loadMods, type Id, type ModDefinition } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import {
  arrive,
  beginBout,
  boutOf,
  chargeOf,
  chosenStyle,
  comeToBlows,
  endBout,
  exchange,
  finishBout,
  loose,
  makeReady,
  moveTrouble,
  partnersHere,
  resolveShot,
  settled,
  setGap,
  shotTrouble,
  squareUp,
  STRAW,
  stylesFor,
  styleTrouble,
  type Foe,
  type ShotIn,
} from '@lifesim/mod-combat';
import { describe, expect, it } from 'vitest';
import { CERTIFICATE, GUNS, MARKSMANSHIP, VEST } from '../src';

const RANGE = 'eastfield.range';
/** Someone in Linden City who carries a gun and means it, for these tests only. */
const trouble: ModDefinition = {
  id: 'trouble',
  name: 'Trouble',
  version: '1.0.0',
  requires: { combat: '^0.2.0', firearms: '^0.1.0' },
  setup(api) {
    api.registry<Foe>('foes').add({ id: 'viktor', skill: 40, nerve: 90, purse: 20, style: 'pistol', sidearm: 'bare-hands' });
  },
};
const load = (mods: string[]) => loadMods([...BUNDLED_MODS, trouble], mods).content;
const city = load(DEFAULT_MODS);
const rough = load([...DEFAULT_MODS, 'trouble']);
const start = (content = city, seed = 5) => {
  const g = Game.create(content, 'city.new-in-town', { seed, player: { name: 'Wren', pronouns: 'she', age: 27 } });
  while (g.world.time % 1440 < 660) g.advance(15);
  return g;
};
const go = (g: Game, who: Id, to: Id) => g.emit('move', { who, to });
const options = (g: Game, action: string) => g.options(g.player.id, { action });
const act = (g: Game, action: string, variant?: string) => {
  const o = options(g, action).find((x) => x.variant === variant);
  expect(g.perform(o?.key ?? action), `${o?.key}: ${o?.reason}`).toMatchObject({ ok: true });
};
const armed = (g: Game, gun = 'pistol', box = 'box-of-pistol-rounds') => {
  g.give(g.player.id, gun, 1);
  g.give(g.player.id, box, 1);
  g.setFlag(g.player.id, 'fightingStyle', gun);
};
const gun = (id: string) => GUNS.find((w) => w.id === id)!.shoots!;
const shot = (over: Partial<ShotIn> = {}): ShotIn => ({
  launcher: gun('pistol'),
  aim: 'thrust',
  gap: 6,
  skill: 50,
  draw: 1,
  steady: 1,
  light: 1,
  moving: 0,
  cover: 0,
  guard: 'none',
  timing: 0.5,
  legs: 1,
  shield: null,
  worn: [],
  rolls: [0.05, 0.5, 0.3, 0.6],
  ...over,
});
const armour = (id: string) => city.customRegistry<typeof VEST>('armour')!.get(id)!;

describe('a bullet', () => {
  it('goes through a wooden shield and mail that would stop an arrow, and a vest stops most of it', () => {
    const bare = resolveShot(shot()).through;
    expect(resolveShot(shot({ worn: [armour('mail-shirt')] })).through).toBeGreaterThan(bare * 0.8);
    expect(resolveShot(shot({ shield: armour('round-shield'), guard: 'shield-high' })).outcome).not.toBe('blocked');
    const vest = resolveShot(shot({ worn: [VEST] }));
    expect(vest.through).toBeLessThan(bare * 0.4);
    expect(vest.severity).toBeLessThan(resolveShot(shot()).severity);
    // It covers what it covers.
    expect(resolveShot(shot({ aim: 'low', worn: [VEST] })).through).toBe(resolveShot(shot({ aim: 'low' })).through);
  });

  it('is hard to jump out of the way of, and shot scatters with distance', () => {
    const step = { guard: 'step' as const, timing: 1, rolls: [0.05, 0.4, 0.3, 0.6] as const };
    expect(resolveShot(shot({ ...step, gap: 20, skill: 95 })).outcome).toBe('landed');
    const at = (gap: number) => resolveShot(shot({ launcher: gun('shotgun'), gap, rolls: [0, 0.5, 0.3, 0.6] })).through;
    expect(at(4)).toBeGreaterThan(at(17) * 1.7);
  });

  it('is followed by a worse one if you don’t let the gun settle', () => {
    expect(settled(gun('rifle'), 0)).toBeLessThan(0.4);
    expect(settled(gun('pistol'), 0.4)).toBeLessThan(0.85);
    expect(settled(gun('pistol'), 1)).toBe(1);
  });
});

describe('the range', () => {
  it('lends guns for a target and nothing else, and teaches shooting', () => {
    const g = start();
    go(g, g.player.id, RANGE);
    go(g, 'viktor', RANGE);
    expect(partnersHere(g, g.player.id)).toEqual([{ id: STRAW, label: 'Practise on the target', reason: null }]);
    expect(stylesFor(g, g.player.id, 'target').map((s) => s.id)).toEqual(['pistol', 'shotgun', 'rifle']);
    act(g, 'combat.spar', STRAW);
    const before = boutOf(g.world)!;
    expect(before.you).toMatchObject({ weapon: 'pistol', loaded: true, mag: 12 });
    expect(before.you.ammo).toBeUndefined();
    for (let i = 0; i < 6; i++) act(g, 'combat.move', 'thrust');
    expect(boutOf(g.world)!.you.mag).toBe(0);
    expect(moveTrouble(g, 'thrust')).toMatch(/Empty/);
    act(g, 'combat.move', 'load');
    expect(boutOf(g.world)!.you.mag).toBe(12);
    const [skill, archery] = [g.stat(g.player.id, MARKSMANSHIP), g.stat(g.player.id, 'skill.archery')];
    finishBout(g, null);
    expect(g.stat(g.player.id, MARKSMANSHIP)).toBeGreaterThan(skill);
    expect(g.stat(g.player.id, 'skill.archery')).toBe(archery);
    expect(chargeOf(g, g.player.id)).toBeNull();
  });

  it('sells to those with a certificate, which the course gives', () => {
    const g = start();
    g.addStats(g.player.id, { money: 3000 });
    go(g, g.player.id, RANGE);
    const pistol = () => options(g, 'firearms.buy').find((o) => o.key.includes('buy') && o.label.startsWith('Buy pistol'))!;
    expect(pistol()).toMatchObject({ enabled: false, reason: 'You need a firearms certificate first.' });
    act(g, 'firearms.course');
    expect(g.player.flags[CERTIFICATE]).toBe(true);
    expect(g.stat(g.player.id, MARKSMANSHIP)).toBeGreaterThan(5);
    expect(pistol().enabled).toBe(true);
    const had = g.stat(g.player.id, 'money');
    act(g, 'firearms.buy', 'pistol');
    expect(g.has(g.player.id, 'pistol')).toBe(1);
    expect(g.stat(g.player.id, 'money')).toBe(had - 640);
    expect(pistol().reason).toBe('You already have one.');
  });
});

describe('where guns are', () => {
  it('is nowhere in Aldermere, and nowhere once they are switched off', () => {
    const old = load(modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS));
    expect(old.mods.map((m) => m.id)).not.toContain('firearms');
    expect(old.items.has('pistol')).toBe(false);

    const g = start(rough);
    armed(g);
    g.emit('option.set', { id: 'firearms.allowed', value: false });
    expect(styleTrouble(g, g.player.id, chosenStyle(g, g.player.id), true)).toMatch(/no guns/);
    go(g, g.player.id, RANGE);
    expect(partnersHere(g, g.player.id)[0]!.reason).toMatch(/no guns/);
    expect(options(g, 'firearms.course')[0]).toMatchObject({ enabled: false });
    // Whoever carried one makes do without.
    go(g, 'viktor', RANGE);
    const bout = beginBout(g, g.player.id, 'viktor', 0, true);
    expect([bout.you.weapon, bout.them.weapon]).toEqual(['fists', 'fists']);
    expect(bout.gap).toBeUndefined();
  });

  it('is not spoken of by people who have none', () => {
    const g = start();
    go(g, g.player.id, 'riverside.park');
    expect(stylesFor(g, g.player.id).map((s) => s.id)).not.toContain('pistol');
    armed(g);
    expect(stylesFor(g, g.player.id).map((s) => s.id)).toContain('pistol');
    expect(stylesFor(g, g.player.id, 'spar').map((s) => s.id)).not.toContain('pistol');
  });
});

describe('a gun used on somebody', () => {
  const field = (seed = 5, content = rough) => {
    const g = start(content, seed);
    g.emit('option.set', { id: 'combat.violence', value: 'real' });
    go(g, g.player.id, 'riverside.park');
    go(g, 'viktor', 'riverside.park');
    return g;
  };

  it('uses up what you own, a magazine at a time, and leaves nothing to pick up', () => {
    const g = field();
    armed(g);
    beginBout(g, g.player.id, 'viktor', 0, true);
    expect(boutOf(g.world)!.you).toMatchObject({ mag: 12, ammo: 50 });
    for (let i = 0; i < 12; i++) expect(loose(g, 'you', 'low')).not.toBeNull();
    expect(boutOf(g.world)!.you).toMatchObject({ mag: 0, ammo: 38, loaded: false });
    expect(loose(g, 'you', 'low')).toBeNull();
    expect(shotTrouble(g, 'you')).toMatch(/Empty/);
    expect(makeReady(g, 'you')).toBe(true);
    expect(boutOf(g.world)!.you).toMatchObject({ mag: 12, ammo: 38 });
    expect(makeReady(g, 'you')).toBe(false);
    const s = loose(g, 'you', 'low')!;
    arrive(g, s, 'none', 0, { gap: 40 });
    expect(boutOf(g.world)!.spent).toBeUndefined();
    endBout(g, 'stopped');
    expect(g.has(g.player.id, 'pistol-round')).toBe(37);
  });

  it('is heard by everyone: they run, nobody steps in between, and it costs you the gun', () => {
    const g = field(5, city);
    armed(g);
    g.setFlag(g.player.id, CERTIFICATE, true);
    go(g, 'nina', 'riverside.park');
    squareUp(g, g.player.id, 'viktor');
    // Someone who doesn't put their hands up at the sight of it.
    let bout = null;
    for (let i = 0; i < 40 && !(bout = comeToBlows(g, 'you', 'pistol')); i++) {
      g.setFlag(g.player.id, 'charge', null);
      armed(g);
      g.emit('combat.standoff', {
        standoff: { who: g.player.id, foe: 'viktor', place: 'riverside.park', by: 'you', mood: 'steady', since: g.world.time },
      });
    }
    expect(bout).not.toBeNull();
    setGap(g, 5);
    loose(g, 'you', 'thrust');
    expect(boutOf(g.world)!.heard).toContain('nina');
    expect(g.char('nina').location).not.toBe('riverside.park');
    finishBout(g, 'you', 'yields');
    expect(chargeOf(g, g.player.id)).toMatchObject({ what: 'shooting at someone', caught: true });
    expect(g.has(g.player.id, 'pistol')).toBe(0);
    expect(g.player.flags[CERTIFICATE]).toBeFalsy();
  });

  it('shown to someone with nothing of their own is usually enough', () => {
    let [gaveUp, faced] = [0, 0];
    for (let seed = 1; seed <= 20; seed++) {
      const g = field(seed, city);
      armed(g);
      squareUp(g, g.player.id, 'priya');
      if (g.world.flags.standoff) faced++;
      if (g.world.flags.standoff && !comeToBlows(g, 'you', 'pistol')) {
        gaveUp++;
        expect(boutOf(g.world)).toBeNull();
        expect(chargeOf(g, g.player.id)?.what).toBe('drawing a weapon on someone');
      }
    }
    expect(faced).toBeGreaterThan(8);
    expect(gaveUp / faced, `${gaveUp} of ${faced}`).toBeGreaterThan(0.6);
    expect(gaveUp).toBeLessThan(faced);
  });

  it('is shot back, reloaded and played out the same way again from the same seed', () => {
    const play = () => {
      const g = field(9);
      armed(g);
      beginBout(g, g.player.id, 'viktor', 0, true);
      expect(boutOf(g.world)!.them).toMatchObject({ weapon: 'pistol', mag: 12, ammo: 24 });
      for (let i = 0; i < 40 && boutOf(g.world); i++) exchange(g, moveTrouble(g, 'thrust') ? 'load' : 'thrust');
      return g;
    };
    const g = play();
    expect(boutOf(g.world)).toBeNull();
    expect(play().world).toEqual(g.world);
    expect(Game.replay(rough, g.log).world).toEqual(g.world);
  });
});
