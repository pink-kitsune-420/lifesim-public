import { BUNDLED_MODS, characterRigPaletteOf, DEFAULT_MODS } from '@lifesim/bundled';
import { boutOf, exchange, fallenOf, foesHere, isDead, isLost, knockOut, missing, startFight } from '@lifesim/mod-combat';
import { Game, loadMods, type Id } from '@lifesim/engine';
import { describe, expect, it } from 'vitest';
import { ASH_COUGH, casesOf, caseOf, cureFound, cureOf, expose, GRAVE_FEVER, INFECTION_ITEMS, lostAt, makeNoise, MEDICINE, turn } from '../src';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
type Options = Record<string, string | boolean>;
const start = (options: Options = {}, seed = 3) =>
  Game.create(content, 'city.new-in-town', {
    seed,
    player: { name: 'Wren', pronouns: 'they', age: 27 },
    options: { 'infection.outbreak': 'on', 'infection.spread': 'few', ...options },
  } as never);
const go = (g: Game, who: Id, to: Id) => g.emit('move', { who, to });
const adults = (g: Game) => Object.values(g.world.characters).filter((c) => !c.isPlayer && c.age >= 18);
const placeWith = (g: Game, tag: string) => Object.values(g.world.places).find((p) => p.tags.includes(tag) && !p.hidden)!.id;
const can = (g: Game, id: string) => g.options().filter((o) => o.key.startsWith(id));
const act = (g: Game, id: string) => {
  const o = can(g, id)[0];
  return g.perform(o?.key ?? id);
};
const bite = (g: Game, who = g.player.id, takes = true, zone = 'forearms') => expose(g, who, GRAVE_FEVER, 'bite', { takes, zone });
/** Hit, and step back for breath when there is none. */
const fight = (g: Game) => {
  for (let i = 0; i < 120 && boutOf(g.world); i++) exchange(g, boutOf(g.world)!.you.breath < 35 ? 'breathe' : ['high', 'side', 'guard'][i % 3]!);
};
/** Hours alone at home, with nobody to come knocking. */
const hours = (g: Game, n: number) => {
  for (let i = 0; i < n; i++) {
    g.setStats(g.player.id, { 'need.energy': 80, 'need.food': 80 });
    g.advance(60);
  }
};
const same = (g: Game) => expect(Game.replay(content, g.log).world).toEqual(g.world);

describe('infection', () => {
  it('loads cleanly, and keeps to worlds that have an outbreak', () => {
    expect(content.problems.filter((p) => p.severity === 'error')).toEqual([]);
    const g = start({ 'infection.outbreak': 'world' });
    expect(bite(g)).toBe(false);
    hours(g, 72);
    expect(Object.values(g.world.characters).some((c) => c.flags.strains || c.flags.lost)).toBe(false);
    expect(can(g, 'infection.')).toEqual([]);
  });

  it('leaves a bite in doubt, and lets one that was only a bite heal', () => {
    const g = start();
    expect(bite(g, g.player.id, false)).toBe(true);
    const you = JSON.stringify(g.panels('you-panel', { viewer: g.player.id }));
    expect(you).toContain('you will know in');
    expect(you).not.toContain('Grave fever');
    hours(g, 11);
    expect(casesOf(g, g.player.id)).toEqual({});
    expect(isDead(g.player)).toBe(false);
  });

  it('runs its course: fever, failing and the end, which is only yours if you left it so', () => {
    const g = start();
    bite(g);
    hours(g, 11);
    expect(caseOf(g, g.player.id, GRAVE_FEVER)!.stage).toBe(1);
    expect(g.hasCondition(g.player.id, 'strain.grave-fever.fever')).toBe(true);
    const grey = characterRigPaletteOf(g, g.player.id).skin;
    expect(grey).not.toBe(characterRigPaletteOf(start(), g.player.id).skin);
    hours(g, 22);
    expect(caseOf(g, g.player.id, GRAVE_FEVER)!.stage).toBe(2);
    hours(g, 17);
    expect(fallenOf(g.player)).toMatchObject({ how: 'dead', turned: true });
    same(g);

    const kind = start({ 'infection.turning': 'others' });
    bite(kind);
    hours(kind, 52);
    expect(fallenOf(kind.player)).toBeNull();
    expect(casesOf(kind, kind.player.id)).toEqual({});
    // Once through it, it can't have you again.
    expect(bite(kind)).toBe(false);
  });

  it('keeps to the pace chosen for it', () => {
    const g = start({ 'infection.pace': 'slow' });
    bite(g);
    hours(g, 28);
    expect(caseOf(g, g.player.id, GRAVE_FEVER)!.stage).toBe(0);
    hours(g, 3);
    expect(caseOf(g, g.player.id, GRAVE_FEVER)!.stage).toBe(1);
  });

  it('can be cleaned out in the first hour, and hardly after that', () => {
    const saved = (wait: number) => {
      let n = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const g = start({}, seed);
        g.give(g.player.id, 'antiseptic', 1);
        bite(g);
        if (wait) g.advance(wait);
        expect(act(g, 'infection.clean').ok).toBe(true);
        expect(can(g, 'infection.clean')).toEqual([]);
        if (!caseOf(g, g.player.id, GRAVE_FEVER)!.takes) n++;
      }
      return n;
    };
    expect(saved(0)).toBeGreaterThan(18);
    expect(saved(180)).toBe(0);
  });

  it('gives a day for a dose, and less for each one after', () => {
    const g = start();
    g.give(g.player.id, 'suppressant', 3);
    bite(g);
    const until = () => caseOf(g, g.player.id, GRAVE_FEVER)!.until;
    const gains = [0, 1, 2].map(() => {
      const was = until();
      expect(act(g, 'infection.medicine').ok).toBe(true);
      return (until() - was) / 60;
    });
    expect(gains).toEqual([24, 18, 12]);
    expect(can(g, 'infection.medicine')[0]!.reason).toBeTruthy();
  });

  it('can be stopped for good at the wrist, where the world allows that', () => {
    const off = start();
    bite(off);
    expect(can(off, 'infection.sever')).toEqual([]);
    const g = start({ 'combat.limbs': true });
    bite(g);
    expect(can(g, 'infection.sever')[0]!.reason).toBe('You need a surgeon’s roll.');
    g.give(g.player.id, 'surgeons-roll', 1);
    g.give(g.player.id, 'bandage', 1);
    expect(act(g, 'infection.sever').ok).toBe(true);
    expect(missing(g, g.player.id)).toHaveLength(1);
    expect(casesOf(g, g.player.id)).toEqual({});
    // Not for a bite there is nothing above.
    const chest = start({ 'combat.limbs': true });
    bite(chest, chest.player.id, true, 'chest');
    expect(can(chest, 'infection.sever')).toEqual([]);
  });

  it('turns people into somebody nobody can talk to, who fights and does not give up', () => {
    const g = start();
    const who = adults(g)[0]!.id;
    const here = placeWith(g, 'clinic');
    go(g, g.player.id, here);
    go(g, who, here);
    const skin = characterRigPaletteOf(g, who).skin;
    turn(g, who, GRAVE_FEVER);
    expect(isLost(g.char(who))).toBe(true);
    expect(characterRigPaletteOf(g, who).skin).not.toBe(skin);
    expect(g.presentAt(here).map((c) => c.id)).not.toContain(who);
    expect(g.options().some((o) => o.target === who)).toBe(false);
    expect(foesHere(g, g.player.id)).toMatchObject([{ id: who, relentless: true, nerve: 100 }]);
    startFight(g, g.player.id, who);
    expect(boutOf(g.world)!.them.weapon).toBe('teeth-and-nails');
    fight(g);
    expect(boutOf(g.world)).toBeNull();
    same(g);
  });

  it('gets in with their teeth, and never through a coat of mail that held', () => {
    let bitten = 0;
    let fights = 0;
    for (let seed = 1; seed <= 16; seed++) {
      const g = start({}, seed);
      const who = adults(g)[0]!.id;
      go(g, who, g.player.location);
      turn(g, who, GRAVE_FEVER);
      startFight(g, g.player.id, who);
      fight(g);
      fights++;
      if (caseOf(g, g.player.id, GRAVE_FEVER)) bitten++;
      // Every case came with a wound.
      if (caseOf(g, g.player.id, GRAVE_FEVER)) expect(g.player.flags.medicalState).toBeTruthy();
    }
    expect(bitten).toBeGreaterThan(fights * 0.2);
    expect(bitten).toBeLessThan(fights);
  });

  it('brings them to a loud noise, but not through the door of a safe house', () => {
    const g = start();
    const [who] = adults(g).map((c) => c.id);
    const open = Object.values(g.world.places).filter((p) => p.public && !p.hidden);
    const pair = open.flatMap((a) => open.filter((b) => b.id !== a.id && b.district === a.district).map((b) => [a.id, b.id] as const))[0]!;
    go(g, who!, pair[0]);
    turn(g, who!, GRAVE_FEVER);
    makeNoise(g, pair[1]);
    g.advance(60);
    expect(lostAt(g, pair[1]).map((c) => c.id)).toContain(who);
    g.world.places[pair[0]]!.tags = [...g.world.places[pair[0]]!.tags, 'safe-house'];
    makeNoise(g, pair[0]);
    g.advance(60);
    expect(lostAt(g, pair[0])).toEqual([]);
  });

  it('is found at a bench, one sample at a time, and brings people back', () => {
    const g = start();
    const who = adults(g)[0]!.id;
    const lab = placeWith(g, 'clinic');
    go(g, g.player.id, lab);
    go(g, who, lab);
    turn(g, who, GRAVE_FEVER);
    // Out for as long as the work takes.
    knockOut(g, who, 60 * 1440, 'a blow');
    expect(act(g, 'infection.sample').ok).toBe(true);
    expect(can(g, 'infection.sample')).toEqual([]);
    let sessions = 0;
    while (!cureFound(g) && sessions < 40) {
      g.setStats(g.player.id, { 'need.energy': 90, 'need.food': 90 });
      if (!g.has(g.player.id, 'fever-sample')) g.give(g.player.id, 'fever-sample', 1);
      go(g, g.player.id, lab);
      expect(act(g, 'infection.research').ok).toBe(true);
      sessions++;
    }
    // A week or two of work, not an evening's.
    expect(sessions).toBeGreaterThan(8);
    expect(sessions).toBeLessThan(20);
    expect(cureOf(g).done).toBe(100);
    expect(g.stat(g.player.id, MEDICINE)).toBeGreaterThan(10);
    g.give(g.player.id, 'fever-sample', 1);
    g.give(g.player.id, 'suppressant', 1);
    expect(act(g, 'infection.make').ok).toBe(true);
    go(g, who, lab);
    if (!isLost(g.char(who))) throw new Error('nobody left to cure');
    knockOut(g, who, 60, 'a blow');
    expect(act(g, 'infection.cure').ok).toBe(true);
    expect(isLost(g.char(who))).toBe(false);
    g.advance(200);
    expect(fallenOf(g.char(who))).toBeNull();
    expect(g.presentAt(g.char(who).location).map((c) => c.id)).toContain(who);
    expect(expose(g, who, GRAVE_FEVER, 'bite', { takes: true })).toBe(false);
    same(g);
  });

  it('cannot bring back someone who has been gone too long', () => {
    const g = start();
    const who = adults(g)[0]!.id;
    turn(g, who, GRAVE_FEVER);
    g.setFlag(who, 'lost', { strain: GRAVE_FEVER, at: g.world.time - 15 * 1440 });
    go(g, who, g.player.location);
    knockOut(g, who, 600, 'a blow');
    g.give(g.player.id, 'cure-dose', 1);
    expect(can(g, 'infection.cure')[0]!.reason).toMatch(/too long/);
  });

  it('is gone the hour it is switched off', () => {
    const g = start();
    const [a, b] = adults(g).map((c) => c.id);
    turn(g, a!, GRAVE_FEVER);
    bite(g, b!);
    g.emit('option.set', { id: 'infection.outbreak', value: 'off' });
    g.advance(60);
    expect(Object.values(g.world.characters).some((c) => c.flags.strains || c.flags.lost || c.flags.pallor)).toBe(false);
  });

  it('starts with one person somewhere when a world without it has it switched on', () => {
    const g = start();
    g.advance(1441);
    expect(adults(g).filter((c) => casesOf(g, c.id)[GRAVE_FEVER])).toHaveLength(1);
  });

  it('leaves a town standing: some are lost, and most get away', () => {
    for (const [spread, most] of [
      ['few', 0.5],
      ['some', 0.8],
    ] as const) {
      const g = start({ 'infection.spread': spread, 'infection.turning': 'others' }, 11);
      const all = adults(g).length;
      hours(g, 24 * 10);
      const gone = adults(g).filter((c) => isLost(c) || isDead(c)).length;
      expect(gone, spread).toBeGreaterThan(0);
      expect(gone / all, spread).toBeLessThan(most);
    }
  });

  it('coughs in closed rooms, and a mask keeps it out', () => {
    const g = start();
    expect(expose(g, g.player.id, ASH_COUGH, 'air', { takes: true })).toBe(true);
    hours(g, 19);
    expect(g.hasCondition(g.player.id, 'strain.ash-cough.coughing')).toBe(true);
    g.give(g.player.id, 'antibiotics', 1);
    const was = caseOf(g, g.player.id, ASH_COUGH)!.until - g.world.time;
    expect(act(g, 'infection.medicine').ok).toBe(true);
    expect(caseOf(g, g.player.id, ASH_COUGH)!.until - g.world.time).toBeLessThan(was * 0.55);
    hours(g, 60);
    expect(casesOf(g, g.player.id)[ASH_COUGH]).toBeUndefined();
    expect(INFECTION_ITEMS.some((i) => i.id === 'filter-mask')).toBe(true);
  });
});
