import { describe, expect, it } from 'vitest';
import { Game, loadMods, type Content, type Id } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, justiceOf, modsForSetting } from '@lifesim/bundled';
import { chargeOf, layCharge } from '@lifesim/mod-combat';
import { roomsOfPlace } from '@lifesim/mod-core-life';
import { bailOf, courtOf, heldOf, courtPlace, jailOf, jailPlace, judge, pledgeFor, runOf, TO_LOOSEN, type Held } from '../src';

const SETTINGS = BUNDLED_MODS.filter((m) => m.tags?.includes('setting')).map((m) => m.id);
const contents = new Map<string, Content>();
const contentOf = (setting: string): Content => {
  if (!contents.has(setting))
    contents.set(setting, loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS)).content);
  return contents.get(setting)!;
};
const start = (setting: string, seed = 5) => {
  const content = contentOf(setting);
  const sc = content.scenarios.all().find((x) => content.scenarios.ownerOf(x.id) === setting)!;
  return Game.create(content, sc.id, { seed, player: { name: 'Robin', pronouns: 'they', age: 30 } });
};
/** Locked up for so many hours, with the usual fine for it. */
const lockUp = (setting: string, hours = 72, seed = 5): Game => {
  const g = start(setting, seed);
  layCharge(g, g.player.id, { what: 'a beating', fine: 60, hours }, 'Somebody has shouted.');
  g.perform(g.options(g.player.id, { action: 'combat.cell' })[0]!.key);
  return g;
};
const now = (g: Game) => heldOf(g.world, g.player.id);
const act = (g: Game, id: string, variant = '') => g.perform(`${id}||${variant}`);
const set = (g: Game, by: Partial<Held>) => g.setFlag(g.player.id, 'held', { ...now(g)!, ...by } as never);
const cells = SETTINGS.filter((s) => jailOf(start(s)).long.as === 'cell');
const someone = (g: Game): Id =>
  Object.values(g.world.characters).find((c) => !c.isPlayer && (c.age ?? 0) >= 18 && !c.id.includes('jail') && !c.id.startsWith('keeper'))!.id;

describe('a hearing', () => {
  it('is held in the room for it, in every world with cells, and ends back in the cell or outside', () => {
    expect(cells.length).toBeGreaterThan(6);
    for (const s of cells) {
      const g = lockUp(s);
      const court = courtOf(g);
      const room = now(g)!.room;
      expect(roomsOfPlace(courtPlace(g)).map((r) => r.id), s).toContain(court.room); // prettier-ignore
      expect(act(g, 'jail.hearing').ok, s).toBe(true);
      expect(act(g, 'jail.hearing').ok, s).toBe(false);
      expect(act(g, 'jail.wait', 'hearing').ok, s).toBe(true);
      expect(now(g), s).toMatchObject({ room: court.room, cell: room });
      expect(!!judge(g), s).toBe(!!court.judge);
      // Nothing else to do in there than answer.
      expect(g.options(g.player.id, { action: 'jail.wait' }), s).toHaveLength(0);
      const left = now(g)!.until - g.world.time;
      expect(act(g, 'jail.plead', 'sorry').ok, s).toBe(true);
      expect(now(g), s).toMatchObject({ room, heard: true });
      expect(now(g)!.court, s).toBeUndefined();
      expect(now(g)!.until - g.world.time, s).toBeLessThan(left * 0.8);
      expect(act(g, 'jail.hearing').ok, s).toBe(false);
    }
  });

  it('goes one way or the other when you say it wasn’t like that', () => {
    const ends = new Set<string>();
    for (let seed = 1; seed <= 14; seed++) {
      const g = lockUp('city', 72, seed);
      act(g, 'jail.hearing');
      act(g, 'jail.wait', 'hearing');
      const left = now(g)!.until - g.world.time;
      act(g, 'jail.plead', 'explain');
      ends.add(!now(g) ? 'free' : now(g)!.until - g.world.time < left * 0.7 ? 'less' : 'same');
    }
    expect([...ends].sort()).toEqual(['free', 'less', 'same']);
  });

  it('is written down with the town’s other cases, and doesn’t wait for ever', () => {
    const g = lockUp('city');
    act(g, 'jail.hearing');
    act(g, 'jail.wait', 'hearing');
    const until = now(g)!.until;
    g.advance(90);
    expect(now(g)).toMatchObject({ until, heard: true });
    expect(Object.values(justiceOf(g.world).cases).some((c) => c.defendantId === g.player.id && c.status === 'contested-lost')).toBe(true);
  });
});

describe('bail', () => {
  const out = (g: Game) => {
    g.addStats(g.player.id, { money: 500 });
    const sum = pledgeFor(now(g)!);
    const before = g.stat(g.player.id, 'money');
    expect(act(g, 'jail.bail').ok).toBe(true);
    expect(now(g)).toBeNull();
    expect(before - g.stat(g.player.id, 'money')).toBe(sum);
    return { sum, before };
  };

  it('lets you go with your things, and comes back to you if you do', () => {
    for (const s of cells) {
      const g = start(s);
      g.give(g.player.id, 'chalk', 1);
      layCharge(g, g.player.id, { what: 'a beating', fine: 60, hours: 48 }, 'Seen.');
      g.perform(g.options(g.player.id, { action: 'combat.cell' })[0]!.key);
      const { before } = out(g);
      expect(g.has(g.player.id, 'chalk')).toBe(1);
      const b = bailOf(g, g.player.id)!;
      expect(g.options(g.player.id, { action: 'jail.plead' })).toHaveLength(0);
      g.emit('move', { who: g.player.id, to: g.player.homeId ?? b.place });
      g.advance(b.from + 60 - g.world.time);
      g.emit('move', { who: g.player.id, to: b.place });
      const had = g.stat(g.player.id, 'money');
      expect(act(g, 'jail.plead', 'sorry').ok, s).toBe(true);
      expect(bailOf(g, g.player.id)).toBeNull();
      // All of it or all but the fine, unless it is back to the cells.
      const back = g.stat(g.player.id, 'money') - had;
      expect(back, s).toBeGreaterThanOrEqual(0);
      expect(back, s).toBeLessThanOrEqual(before);
      expect(chargeOf(g, g.player.id)).toBeNull();
    }
  });

  it('is lost if you don’t turn up, and you are looked for again', () => {
    const g = lockUp('city');
    out(g);
    const { to } = bailOf(g, g.player.id)!;
    g.emit('move', { who: g.player.id, to: g.player.homeId! });
    const had = g.stat(g.player.id, 'money');
    while (g.world.time < to + 15) g.advance(60);
    expect(bailOf(g, g.player.id)).toBeNull();
    expect(g.stat(g.player.id, 'money')).toBeLessThanOrEqual(had);
    expect(chargeOf(g, g.player.id)?.what).toContain('not turning up');
  });

  it('isn’t for the worst things, or for somebody who has tried the door', () => {
    const worst = lockUp('city', 200);
    worst.addStats(worst.player.id, { money: 5000 });
    expect(act(worst, 'jail.bail').ok).toBe(false);
    const g = lockUp('city');
    g.addStats(g.player.id, { money: 5000 });
    set(g, { ran: true });
    expect(act(g, 'jail.bail').ok).toBe(false);
  });
});

describe('somebody who stands up for you', () => {
  const friend = (g: Game, affection: number, purse: number) => {
    const id = someone(g);
    g.relate(id, g.player.id, { 'rel.affection': affection - g.axis(id, g.player.id, 'rel.affection') });
    g.addStats(id, { money: purse - g.stat(id, 'money') });
    return id;
  };

  it('pays if they are fond enough of you and have it, and gets it back or loses it', () => {
    for (const turnsUp of [true, false]) {
      const g = lockUp('city');
      const id = friend(g, 80, 900);
      expect(act(g, 'jail.send', id).ok).toBe(true);
      for (let i = 0; i < 40 && now(g); i++) g.advance(30);
      expect(now(g)).toBeNull();
      const b = bailOf(g, g.player.id)!;
      expect(b.by).toBe(id);
      const lent = g.stat(id, 'money');
      const trust = g.axis(id, g.player.id, 'rel.trust');
      g.emit('move', { who: g.player.id, to: turnsUp ? b.place : g.player.homeId! });
      while (g.world.time < (turnsUp ? b.from + 30 : b.to + 15)) g.advance(30);
      if (!turnsUp) {
        expect(g.axis(id, g.player.id, 'rel.trust')).toBeLessThan(trust - 20);
        continue;
      }
      act(g, 'jail.plead', 'sorry');
      expect(g.stat(id, 'money')).toBeGreaterThan(lent);
    }
  });

  it('or says something at the hearing, which helps', () => {
    const g = lockUp('city');
    const id = friend(g, 60, 0);
    act(g, 'jail.send', id);
    for (let i = 0; i < 40 && !now(g)!.speaks; i++) g.advance(30);
    expect(now(g)!.speaks).toBe(id);
    expect(now(g)!.hearing).toBeGreaterThan(g.world.time);
    act(g, 'jail.wait', 'hearing');
    const left = now(g)!.until - g.world.time;
    expect(act(g, 'jail.plead', 'friend').ok).toBe(true);
    expect((now(g)?.until ?? g.world.time) - g.world.time).toBeLessThan(left * 0.6);
  });

  it('is never the one with the keys, or a child', () => {
    const g = lockUp('city');
    for (const c of Object.values(g.world.characters)) if (!c.isPlayer) g.relate(c.id, g.player.id, { 'rel.affection': 90 });
    const child = someone(g);
    g.char(child).age = 12;
    const asked = g.options(g.player.id, { action: 'jail.send' }).map((o) => o.key);
    expect(asked.length).toBeGreaterThan(1);
    expect(asked.some((k) => k.includes('keeper.') || k.includes(child))).toBe(false);
  });
});

describe('work in there', () => {
  it('takes an hour off for every hour, up to a third', () => {
    const g = lockUp('city', 24);
    const { since, until } = now(g)!;
    let done = 0;
    for (let i = 0; i < 40 && now(g); i++) {
      g.addStats(g.player.id, { 'need.energy': 60 });
      if (act(g, 'jail.chore').ok) done++;
      else g.advance(60);
    }
    expect(done).toBe(Math.floor((until - since) / 60 / 3));
  });
});

describe('getting out by yourself', () => {
  const work = (g: Game) => {
    for (let i = 0; i < 200 && now(g) && (now(g)!.loose ?? 0) < TO_LOOSEN; i++) {
      g.addStats(g.player.id, { 'need.energy': 60 });
      const at = g.world.time % 1440;
      if (at >= 22 * 60 || at < 5 * 60) act(g, 'jail.loosen');
      else g.advance(60);
    }
  };

  it('takes nights of work, and leaves your things and a worse charge behind', () => {
    let [got, not] = [0, 0];
    for (let seed = 1; seed <= 10; seed++) {
      const g = start('city', seed);
      const me = g.player.id;
      g.give(me, 'chalk', 2);
      layCharge(g, me, { what: 'a beating', fine: 60, hours: 96 }, 'Seen.');
      g.perform(g.options(me, { action: 'combat.cell' })[0]!.key);
      const { since } = now(g)!;
      expect(act(g, 'jail.escape').ok).toBe(false);
      work(g);
      if (!now(g)) continue;
      expect(g.world.time - since).toBeGreaterThan(5 * 60);
      act(g, 'jail.escape');
      if (now(g)) {
        not++;
        expect(now(g)).toMatchObject({ ran: true, loose: 0 });
        continue;
      }
      got++;
      expect(g.has(me, 'chalk')).toBe(0);
      expect(runOf(g.world, me)?.kept.chalk).toBe(2);
      expect(chargeOf(g, me)?.what).toContain('getting out of');
      // They come for you, and with that your things are where you are again.
      g.emit('move', { who: me, to: g.player.homeId! });
      for (let i = 0; i < 24 * 20 && !chargeOf(g, me)?.caught; i++) g.advance(60);
      expect(chargeOf(g, me)?.caught).toBe(true);
      g.addStats(me, { money: 5000 });
      expect(act(g, 'combat.fine').ok).toBe(true);
      g.advance(30);
      expect(runOf(g.world, me)).toBeNull();
      expect(g.has(me, 'chalk')).toBe(2);
    }
    expect(got).toBeGreaterThan(1);
    expect(not).toBeGreaterThan(0);
  });

  it('doesn’t lose what was left behind when you are locked up again', () => {
    const g = lockUp('city');
    const me = g.player.id;
    g.setFlag(me, 'run', { place: jailPlace(g)!.id, at: g.world.time, kept: { chalk: 3 } } as never);
    g.setFlag(me, 'held', null);
    layCharge(g, me, { what: 'getting out', fine: 60, hours: 30 }, 'Seen.');
    g.perform(g.options(me, { action: 'combat.cell' })[0]!.key);
    expect(now(g)!.kept.chalk).toBe(3);
    expect(act(g, 'jail.bail').ok).toBe(false);
    act(g, 'jail.wait', 'out');
    expect(g.has(me, 'chalk')).toBe(3);
  });
});
