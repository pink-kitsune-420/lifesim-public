import { Game, loadMods, type Id } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { MONEY, STREET } from '@lifesim/mod-core-life';
import { describe, expect, it } from 'vitest';
import {
  begin,
  bloodOf,
  boutOf,
  brawlOf,
  chargeOf,
  comeToBlows,
  finishBout,
  grudgeOf,
  isDead,
  nerveOf,
  setStandoff,
  sore,
  squareUp,
  standoffOf,
  stepBrawls,
  stepGrudges,
  strike,
  tenseHere,
  type Blow,
  type Standoff,
} from '../src';

type Setting = string | boolean;
const world = (id: string, without = '') =>
  loadMods(
    BUNDLED_MODS,
    modsForSetting(BUNDLED_MODS, id, DEFAULT_MODS, DEFAULT_MODS).filter((m) => m !== without),
  ).content;
const content = world('aldermere');
/** Where nobody has added real jails: time inside just goes by. */
const jailless = world('aldermere', 'jail');

function start(options: Record<string, Setting> = {}, seed = 5, from = content): Game {
  const g = Game.create(from, 'aldermere.cottage', { seed, player: { name: 'Wren', pronouns: 'she', age: 27 }, options } as never);
  while (g.world.time % 1440 < 600) g.advance(15);
  return g;
}
const go = (g: Game, who: Id, to: Id) => g.emit('move', { who, to });
/** Just you and Tibalt, and whoever else is asked for. */
function together(g: Game, ...ids: Id[]): Id {
  const place = Object.values(g.world.places).find((p) => p.tags.includes('smithy'))!.id;
  for (const c of g.presentAt(place)) if (!c.isPlayer && !ids.includes(c.id)) go(g, c.id, c.homeId!);
  for (const id of [g.player.id, ...ids]) if (g.char(id).location !== place) go(g, id, place);
  return place;
}
const keys = (g: Game, action: string) => g.options(g.player.id, { action }).filter((o) => o.enabled);
const face = (g: Game, foe: Id) => keys(g, 'combat.face').find((o) => o.target === foe);
function beat(g: Game, by: 'you' | 'them' = 'you'): Blow {
  for (let i = 0; i < 80; i++) {
    const b = strike(g, by, 'side', 'none', 0, 8);
    if (b?.winner || b?.ending) return b;
  }
  throw new Error('nobody won');
}
const standing = (g: Game, foe: Id, more: Partial<Standoff> = {}) =>
  setStandoff(g, { who: g.player.id, foe, place: g.player.location, by: 'you', mood: 'steady', since: g.world.time, ...more });

describe('picking a fight', () => {
  it('is offered with any adult here, and never with those who are out for one anyway', () => {
    const g = start();
    together(g, 'tibalt', 'hazel');
    expect(face(g, 'tibalt')).toBeDefined();
    expect(face(g, 'hazel')).toBeDefined();
    go(g, 'corbin', g.player.location);
    expect(face(g, 'corbin')).toBeUndefined();
  });

  it('goes away with one setting, or with training only, or when the story says so', () => {
    for (const options of [{ 'combat.anyone': false }, { 'combat.violence': 'training' }] as Record<string, Setting>[]) {
      const g = start(options);
      together(g, 'tibalt');
      expect(g.options(g.player.id, { action: 'combat.face' })).toEqual([]);
    }
    const g = start();
    together(g, 'tibalt');
    expect(g.setOption('combat.anyone', false)).toBeNull();
    expect(g.options(g.player.id, { action: 'combat.face' })).toEqual([]);
  });

  it('takes two steps, and nobody is hurt by the first', () => {
    const g = start();
    together(g, 'edda');
    expect(keys(g, 'combat.attack')).toEqual([]);
    expect(g.perform(face(g, 'edda')!.key).ok).toBe(true);
    expect(standoffOf(g.world)).toMatchObject({ foe: 'edda', by: 'you' });
    expect(boutOf(g.world)).toBeNull();
    const t = tenseHere(g)!;
    expect(t.kind).toBe('standoff');
    // Letting it go comes first, and hitting someone is marked for what it is.
    expect(t.choices[0]).toMatchObject({ label: 'Step back', grave: false });
    expect(t.choices.filter((c) => c.grave).map((c) => c.label)).toEqual(['Hit her']);
    expect(g.perform(t.choices[0]!.key).ok).toBe(true);
    expect(tenseHere(g)).toBeNull();
    expect(chargeOf(g, g.player.id)).toBeNull();
    expect(bloodOf(g, 'edda')).toBe(100);
  });

  it('is fists unless a weapon is chosen, whatever you carry', () => {
    const g = start();
    together(g, 'tibalt');
    g.give(g.player.id, 'arming-sword');
    g.setFlag(g.player.id, 'fightingStyle', 'sword-and-shield');
    standing(g, 'tibalt');
    expect(tenseHere(g)!.choices.filter((c) => c.grave)).toHaveLength(2);
    expect(comeToBlows(g, 'you')).toMatchObject({ quarrel: 'you', you: { weapon: 'fists' }, them: { weapon: 'fists' } });
    g.emit('combat.bout', { bout: null });
    standing(g, 'tibalt');
    const steel = keys(g, 'combat.attack').find((o) => /arming sword/.test(o.label))!;
    expect(g.perform(steel.key).ok).toBe(true);
    expect(boutOf(g.world)!.you.weapon).toBe('arming-sword');
  });

  it('ends when either walks off, or when nothing comes of it', () => {
    const g = start();
    const place = together(g, 'edda');
    standing(g, 'edda');
    go(g, 'edda', g.char('edda').homeId!);
    expect(standoffOf(g.world)).toBeNull();
    go(g, 'edda', place);
    standing(g, 'edda');
    g.advance(30);
    expect(standoffOf(g.world)).toBeNull();
    expect(boutOf(g.world)).toBeNull();
  });

  it('meets people as they are: the timid back off, and captains do not', () => {
    const moods = (id: Id) =>
      Array.from({ length: 12 }, (_, i) => {
        const g = start({}, i + 1);
        together(g, id);
        return squareUp(g, g.player.id, id).mood;
      });
    expect(moods('edda')).not.toContain('scared');
    const g = start();
    const timid = Object.values(g.world.characters)
      .sort((a, b) => nerveOf(g, a.id) - nerveOf(g, b.id))
      .find((c) => !c.isPlayer)!;
    expect(moods(timid.id)).toContain('scared');
  });
});

describe('what it leaves behind', () => {
  /** Attack Tibalt with Hazel looking on. */
  function attacked(options: Record<string, Setting> = {}, seed = 5, style?: Id, from = content) {
    const g = start(options, seed, from);
    const place = together(g, 'tibalt', 'hazel');
    g.give(g.player.id, 'longsword');
    standing(g, 'tibalt');
    comeToBlows(g, 'you', style);
    return { g, place };
  }

  it('hurts them, is remembered by them and by whoever saw, and brings the guard', () => {
    const { g } = attacked();
    const before = { tibalt: g.axis('tibalt', g.player.id, 'rel.trust'), hazel: g.axis('hazel', g.player.id, 'rel.trust') };
    finishBout(g, 'you', 'yields');
    expect(boutOf(g.world)).toBeNull();
    expect(g.axis('tibalt', g.player.id, 'rel.trust')).toBeLessThan(before.tibalt - 20);
    expect(g.axis('hazel', g.player.id, 'rel.trust')).toBeLessThan(before.hazel);
    expect(grudgeOf(g, 'tibalt', g.player.id)).toMatchObject({ weight: 2 });
    expect(chargeOf(g, g.player.id)).toMatchObject({ what: 'a beating', caught: true });
    expect(tenseHere(g)).toMatchObject({ kind: 'law', title: 'Two of the castle guard.' });
    // It is news.
    const facts = g.world.flags.facts as unknown as { text: string; known: { who: Id }[] }[];
    const news = facts.find((f) => /in a fight/.test(f.text))!;
    expect(news.known.map((k) => k.who)).toEqual(expect.arrayContaining(['tibalt', 'hazel', g.player.id]));
    expect(['street', g.char('tibalt').homeId]).toContain(g.char('tibalt').location);
  });

  it('can be paid for, or sat out, and running makes it dearer', () => {
    const a = attacked().g;
    finishBout(a, 'you', 'yields');
    a.addStats(a.player.id, { [MONEY]: 1000 });
    const had = a.stat(a.player.id, MONEY);
    const { fine } = chargeOf(a, a.player.id)!;
    expect(a.perform(keys(a, 'combat.fine')[0]!.key).ok).toBe(true);
    expect(a.stat(a.player.id, MONEY)).toBe(had - fine);
    expect(chargeOf(a, a.player.id)).toBeNull();

    const b = attacked({}, 5, undefined, jailless).g;
    finishBout(b, 'you', 'yields');
    const at = b.world.time;
    expect(b.perform(keys(b, 'combat.cell')[0]!.key).ok).toBe(true);
    expect(b.world.time - at).toBeGreaterThanOrEqual(480);
    expect(b.stat(b.player.id, 'need.food')).toBeGreaterThan(30);
    expect(b.player.location).toBe('castle.hall');
    expect(chargeOf(b, b.player.id)).toBeNull();

    const c = attacked().g;
    finishBout(c, 'you', 'yields');
    const first = chargeOf(c, c.player.id)!.fine;
    go(c, c.player.id, c.player.homeId!);
    expect(chargeOf(c, c.player.id)).toMatchObject({ caught: false });
    expect(chargeOf(c, c.player.id)!.fine).toBeGreaterThan(first);
  });

  it('is worse with a weapon', () => {
    const [fists, steel] = [attacked().g, attacked({}, 5, 'longsword').g];
    for (const g of [fists, steel]) finishBout(g, 'you', 'yields');
    expect(chargeOf(steel, steel.player.id)!.fine).toBeGreaterThan(chargeOf(fists, fists.player.id)!.fine);
    expect(chargeOf(steel, steel.player.id)!.what).toMatch(/weapon/);
  });

  it('is not your doing when they started it', () => {
    const g = start();
    together(g, 'tibalt', 'hazel');
    standing(g, 'tibalt', { by: 'them' });
    comeToBlows(g, 'them');
    finishBout(g, 'you', 'yields');
    expect(chargeOf(g, g.player.id)).toBeNull();
  });

  it('is broken up when people are about, and nobody robs you for losing', () => {
    let parted = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { g } = attacked({}, seed);
      const purse = g.stat(g.player.id, MONEY);
      const b = beat(g, seed % 2 ? 'you' : 'them');
      if (b.ending === 'parted') parted++;
      finishBout(g, b.winner ?? null, b.ending);
      expect(boutOf(g.world)).toBeNull();
      expect(g.stat(g.player.id, MONEY)).toBe(purse);
    }
    expect(parted).toBeGreaterThan(0);
  });

  it('can end in a killing only when fights are deadly, and that is not forgotten', () => {
    let dead = 0;
    for (let seed = 1; seed <= 14 && !dead; seed++) {
      const { g } = attacked({ 'combat.violence': 'deadly' }, seed, 'longsword');
      const b = beat(g);
      finishBout(g, b.winner ?? null, b.ending);
      if (b.ending !== 'dead') continue;
      dead++;
      expect(isDead(g.char('tibalt'))).toBe(true);
      expect(chargeOf(g, g.player.id)).toMatchObject({ what: 'a killing', hours: 168 });
      expect(Game.replay(content, g.log).world).toEqual(g.world);
    }
    expect(dead).toBe(1);
  });
});

describe('people with a score to settle', () => {
  it('come over sooner or later, and can be walked away from', () => {
    const g = start();
    const place = together(g, 'edda');
    g.relate('edda', g.player.id, { 'rel.tension': 90 });
    expect(sore(g, 'edda', g.player.id)).toBeGreaterThan(60);
    for (let i = 0; i < 80 && !standoffOf(g.world); i++) stepGrudges(g);
    expect(standoffOf(g.world)).toMatchObject({ foe: 'edda', by: 'them', place });
    expect(
      tenseHere(g)!
        .choices.slice(0, 2)
        .map((c) => c.label),
    ).toEqual(['Walk away', 'Talk it out']);
    expect(g.perform(tenseHere(g)!.choices[0]!.key).ok).toBe(true);
    // They have had their say, and leave it there for a while.
    expect(sore(g, 'edda', g.player.id)).toBe(0);
  });

  it('never do when it is turned off', () => {
    const g = start({ 'combat.anyone': false });
    together(g, 'edda');
    g.relate('edda', g.player.id, { 'rel.tension': 100 });
    for (let i = 0; i < 80; i++) stepGrudges(g);
    expect(standoffOf(g.world)).toBeNull();
  });
});

describe('residents fighting each other', () => {
  const sworn = (g: Game, a: Id, b: Id) => (g.relate(a, b, { 'rel.tension': 100 }), g.relate(b, a, { 'rel.tension': 100 }));

  it('takes a real falling-out, and never happens when it is turned off', () => {
    for (const on of [true, false]) {
      const g = start({ 'combat.anyone': on });
      together(g, 'tibalt', 'edda');
      for (let i = 0; i < 60; i++) stepBrawls(g);
      expect(brawlOf(g.world)).toBeNull();
      sworn(g, 'tibalt', 'edda');
      for (let i = 0; i < 200 && !brawlOf(g.world); i++) stepBrawls(g);
      expect(!!brawlOf(g.world)).toBe(on);
    }
  });

  it('can be stopped, or left to run its course', () => {
    const g = start();
    const place = together(g, 'tibalt', 'edda');
    sworn(g, 'tibalt', 'edda');
    begin(g, 'tibalt', 'edda', place);
    expect(tenseHere(g)).toMatchObject({ kind: 'brawl', with: ['tibalt', 'edda'] });
    expect(g.perform(keys(g, 'combat.part')[0]!.key).ok).toBe(true);
    expect(brawlOf(g.world)).toBeNull();

    const h = start();
    together(h, 'tibalt', 'edda');
    sworn(h, 'tibalt', 'edda');
    begin(h, 'tibalt', 'edda', place);
    expect(h.perform(keys(h, 'combat.stayout')[0]!.key).ok).toBe(true);
    expect(tenseHere(h)).toBeNull();
    h.advance(30);
    expect(brawlOf(h.world)).toBeNull();
    expect(h.axis('tibalt', 'edda', 'rel.tension')).toBeLessThan(80);
    expect([h.char('tibalt').location, h.char('edda').location].some((l) => l === STREET || l !== place)).toBe(true);
    expect(isDead(h.char('tibalt')) || isDead(h.char('edda'))).toBe(false);
    expect(Game.replay(content, h.log).world).toEqual(h.world);
  });
});

describe('someone in a fight', () => {
  it('does not walk off in the middle of it because it is time for work', () => {
    const g = start();
    const place = together(g, 'edda');
    // The yard is where her day says she should be by now.
    standing(g, 'edda');
    comeToBlows(g, 'you');
    g.advance(30);
    expect(g.char('edda').location).toBe(place);
    expect(boutOf(g.world)?.foe).toBe('edda');
  });
});

describe('any setting', () => {
  it('has someone to answer to, even where nobody is listed', () => {
    const city = world('city');
    const g = Game.create(city, city.scenarios.all()[0]!.id, { seed: 3, player: { name: 'Wren', pronouns: 'she', age: 27 } } as never);
    while (g.world.time % 1440 < 720) g.advance(15);
    const [a] = Object.values(g.world.characters).filter((c) => !c.isPlayer && c.age >= 18);
    go(g, a!.id, g.player.location);
    expect(face(g, a!.id)).toBeDefined();
    standing(g, a!.id);
    comeToBlows(g, 'you');
    finishBout(g, 'you', 'yields');
    expect(chargeOf(g, g.player.id)).not.toBeNull();
  });
});
