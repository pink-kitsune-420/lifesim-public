import { describe, expect, it } from 'vitest';
import { Game, loadMods, type Content, type Id } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { layCharge } from '@lifesim/mod-combat';
import { moveResidents, stayingPut } from '@lifesim/mod-core-life';
import {
  arrive,
  bailOf,
  cellsHere,
  findNeighbour,
  heldOf,
  inmatesAt,
  isKeeper,
  isStaff,
  jailer,
  jailOf,
  jailPlace,
  letOutOnBail,
  lockUp,
  makeRoom,
  neighbourOf,
  nightKeeperId,
  keeperId,
  offDuty,
  priceOf,
  temperOf,
  visitorOf,
  YARD_FOR,
  type Held,
} from '../src';

const SETTINGS = BUNDLED_MODS.filter((m) => m.tags?.includes('setting')).map((m) => m.id);
const contents = new Map<string, Content>();
const contentOf = (setting: string): Content => {
  if (!contents.has(setting))
    contents.set(setting, loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS)).content);
  return contents.get(setting)!;
};
const start = (setting: string, seed = 5, options: Record<string, boolean> = {}) => {
  const content = contentOf(setting);
  const sc = content.scenarios.all().find((x) => content.scenarios.ownerOf(x.id) === setting)!;
  return Game.create(content, sc.id, { seed, player: { name: 'Robin', pronouns: 'they', age: 30 }, options });
};
const goIn = (g: Game, hours = 72): Game => {
  layCharge(g, g.player.id, { what: 'a beating', fine: 60, hours }, 'Somebody has shouted.');
  g.perform(g.options(g.player.id, { action: 'combat.cell' })[0]!.key);
  return g;
};
const now = (g: Game) => heldOf(g.world, g.player.id);
const act = (g: Game, id: string, variant = '') => g.perform(`${id}||${variant}`);
const set = (g: Game, by: Partial<Held>) => g.setFlag(g.player.id, 'held', { ...now(g)!, ...by } as never);
const townsfolk = (g: Game) =>
  Object.values(g.world.characters).filter((c) => !c.isPlayer && (c.age ?? 0) >= 18 && !!c.routine && !isStaff(c.id) && !c.flags.patrolGuard && !heldOf(g.world, c.id)); // prettier-ignore
const until = (g: Game, minute: number) => {
  while (g.world.time % 1440 !== minute) g.advance(1);
};
const DEED = { what: 'a bet that got out of hand', hours: 30, fine: 50 };
const barred = SETTINGS.filter((s) => cellsHere(jailOf(start(s))).length);

describe('others who are locked up', () => {
  it('are of age, stay where they are however long the day is, and go home when their time is up', () => {
    const g = start('city');
    const c = townsfolk(g)[0]!;
    expect(lockUp(g, c.id, DEED)).toBe(true);
    const place = jailPlace(g)!.id;
    expect(c.location).toBe('' + place);
    for (let i = 0; i < 29; i++) {
      g.advance(60);
      expect(g.char(c.id).location).toBe(place);
    }
    g.advance(180);
    expect(heldOf(g.world, c.id)).toBeNull();
    expect(stayingPut(g.char(c.id), g.world.time)).toBeNull();
    let left = false;
    for (let i = 0; i < 24 && !left; i++) {
      g.advance(60);
      left = g.char(c.id).location !== place;
    }
    expect(left).toBe(true);
  });

  it('never share a cell, never are children, and always leave one for you', () => {
    expect(barred.length).toBeGreaterThan(6);
    for (const s of barred) {
      const g = start(s);
      const place = jailPlace(g)!.id;
      const rooms = cellsHere(jailOf(g));
      for (const c of Object.values(g.world.characters)) if (!c.isPlayer && c.age < 18) expect(lockUp(g, c.id, DEED), s).toBe(false);
      for (const c of townsfolk(g)) lockUp(g, c.id, DEED);
      const inside = inmatesAt(g, place);
      expect(inside.length, s).toBeLessThan(rooms.reduce((n, r) => n + r.n, 0));
      goIn(g);
      const all = [now(g)!, ...inmatesAt(g, place).map((c) => heldOf(g.world, c.id)!)];
      expect(new Set(all.map((h) => `${h.room}:${h.nr}`)).size, s).toBe(all.length);
      for (const h of all) expect(h.nr, s).toBeLessThan(rooms.find((r) => r.room === h.room)!.n);
    }
  });

  it('are moved over or let go early when somebody else needs the cell', () => {
    const g = start('ironbridge');
    const [a, b] = townsfolk(g);
    const { room, n } = cellsHere(jailOf(g))[1]!;
    expect(n).toBe(1);
    lockUp(g, a!.id, DEED);
    lockUp(g, b!.id, DEED);
    expect(heldOf(g.world, b!.id)!.room).toBe(room);
    makeRoom(g, jailPlace(g)!.id, room);
    expect(heldOf(g.world, b!.id)?.room).not.toBe(room);
  });

  it('are often in the next cell, and somebody to talk to and share with', () => {
    let [some, none] = [0, 0];
    for (let seed = 1; seed <= 12; seed++) neighbourOf(goIn(start('city', seed)), 'player') ? some++ : none++;
    expect(some).toBeGreaterThan(3);
    expect(none).toBeGreaterThan(0);
    const g = goIn(
      start(
        'city',
        Array.from({ length: 12 }, (_, i) => i + 1).find((seed) => neighbourOf(goIn(start('city', seed)), 'player')),
      ),
    );
    const next = neighbourOf(g, g.player.id)!;
    until(g, 10 * 60);
    const before = g.axis(next.id, g.player.id, 'rel.affection');
    expect(act(g, 'jail.neighbour').ok).toBe(true);
    set(g, { plate: 'Porridge' });
    expect(act(g, 'jail.share').ok).toBe(true);
    expect(now(g)!.plate).toBeUndefined();
    expect(g.axis(next.id, g.player.id, 'rel.affection')).toBeGreaterThan(before + 4);
  });

  it('can be visited, fed and paid for from outside', () => {
    const g = start('city');
    const c = townsfolk(g)[0]!;
    lockUp(g, c.id, { ...DEED, hours: 60 });
    expect(act(g, 'jail.see', c.id).ok).toBe(false);
    until(g, 10 * 60);
    g.emit('move', { who: g.player.id, to: jailPlace(g)!.id });
    expect(act(g, 'jail.see', c.id).ok).toBe(true);
    const had = g.stat(g.player.id, 'money');
    g.addStats(g.player.id, { money: 500 });
    const price = priceOf(heldOf(g.world, c.id)!);
    expect(act(g, 'jail.redeem', c.id).ok).toBe(true);
    expect(g.stat(g.player.id, 'money')).toBe(had + 500 - price);
    expect(heldOf(g.world, c.id)).toBeNull();
    expect(g.axis(c.id, g.player.id, 'rel.trust')).toBeGreaterThan(10);
  });

  it('are let go, and nobody new comes in, when that is switched off', () => {
    const g = start('city', 5, { 'jail.others': false });
    const c = townsfolk(g)[0]!;
    lockUp(g, c.id, { ...DEED, hours: 200 });
    g.advance(120);
    expect(heldOf(g.world, c.id)).toBeNull();
    findNeighbour(goIn(g), g.player.id);
    expect(neighbourOf(g, g.player.id)).toBeUndefined();
  });

  it('come about by themselves, a few in a month and never more than there is room for', () => {
    const g = start('city', 3);
    const place = jailPlace(g)!.id;
    const seen = new Set<Id>();
    for (let d = 0; d < 40; d++) {
      g.world.time += 1440 - (g.world.time % 1440) - 90;
      for (let i = 0; i < 2; i++) g.advance(60);
      const inside = inmatesAt(g, place);
      expect(inside.length).toBeLessThanOrEqual(2);
      for (const c of inside) seen.add(c.id);
    }
    expect(seen.size).toBeGreaterThan(0);
    expect(seen.size).toBeLessThan(14);
  });
});

describe('those who come', () => {
  it('stand at the bars for a while, and then go about their day again', () => {
    const g = goIn(start('city'));
    const c = townsfolk(g)[0]!;
    arrive(g, g.player.id, c.id, 45);
    expect(visitorOf(g, g.player.id)?.id).toBe(c.id);
    expect(act(g, 'jail.visitor').ok).toBe(true);
    moveResidents(g, () => {});
    expect(g.char(c.id).location).toBe(now(g)!.place);
    g.advance(60);
    expect(visitorOf(g, g.player.id)).toBeUndefined();
    expect(now(g)!.visitor).toBeUndefined();
    expect(stayingPut(g.char(c.id), g.world.time)).toBeNull();
  });

  it('come by themselves in the afternoon when they are fond of you', () => {
    let came = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const g = goIn(start('city', seed), 96);
      for (const c of townsfolk(g).slice(0, 12)) g.relate(c.id, g.player.id, { 'rel.affection': 60 });
      for (let i = 0; i < 4 * 30 && !now(g)?.visitor; i++) g.advance(15);
      if (now(g)?.visitor) came++;
    }
    expect(came).toBeGreaterThan(2);
  });

  it('sit on the benches when you are heard, whoever speaks for you among them', () => {
    const g = goIn(start('city'));
    const c = townsfolk(g)[0]!;
    set(g, { speaks: c.id });
    act(g, 'jail.hearing');
    act(g, 'jail.wait', 'hearing');
    const there = now(g)!.benches!;
    expect(there[0]).toBe(c.id);
    expect(there.length).toBeGreaterThan(1);
    for (const id of there) expect(g.char(id).location).toBe(now(g)!.place);
    act(g, 'jail.plead', 'sorry');
    expect(now(g)?.benches).toBeUndefined();
    for (const id of there) expect(stayingPut(g.char(id), g.world.time)).toBeNull();
  });

  it('are there too when you come back by yourself', () => {
    const g = goIn(start('city'));
    g.addStats(g.player.id, { money: 500 });
    letOutOnBail(g, g.player.id);
    const b = bailOf(g, g.player.id)!;
    while (g.world.time < b.from + 30) g.advance(30);
    g.emit('move', { who: g.player.id, to: g.player.homeId! });
    g.emit('move', { who: g.player.id, to: b.place });
    expect(bailOf(g, g.player.id)!.benches!.length).toBeGreaterThan(0);
  });
});

describe('the yard', () => {
  it('is open for an hour a day while it is light, to everybody in there', () => {
    const g = goIn(start('city'));
    const c = townsfolk(g)[0]!;
    lockUp(g, c.id, { ...DEED, hours: 60 });
    until(g, 11 * 60);
    expect(act(g, 'jail.yard').ok).toBe(true);
    expect(heldOf(g.world, c.id)!.yard).toBeDefined();
    expect(act(g, 'jail.sleep', 'nap').ok).toBe(false);
    expect(act(g, 'jail.loosen').ok).toBe(false);
    expect(act(g, 'jail.yard.walk').ok).toBe(true);
    g.advance(YARD_FOR);
    expect(now(g)!.yard).toBeUndefined();
    expect(heldOf(g.world, c.id)!.yard).toBeUndefined();
    expect(act(g, 'jail.yard').ok).toBe(false);
    until(g, 22 * 60);
    until(g, 60);
    expect(act(g, 'jail.yard').ok).toBe(false);
    until(g, 9 * 60);
    expect(act(g, 'jail.yard').ok).toBe(true);
    expect(act(g, 'jail.yard.in').ok).toBe(true);
    expect(now(g)!.yard).toBeUndefined();
  });
});

describe('those who have the keys', () => {
  it('are two, one by day and one by night, and never alike', () => {
    for (const s of barred.filter((x) => jailOf(start(x)).keeper))
      for (let seed = 1; seed < 6; seed++) {
        const g = start(s, seed);
        g.emit('move', { who: g.player.id, to: jailPlace(g)!.id });
        const [day, late] = [keeperId(jailOf(g)), nightKeeperId(jailOf(g))];
        expect(isKeeper(late)).toBe(true);
        expect(temperOf(g, day), s).not.toBe(temperOf(g, late));
        until(g, 12 * 60);
        expect(jailer(g)!.id, s).toBe(day);
        expect(offDuty(g, late), s).toBe(true);
        until(g, 23 * 60);
        expect(jailer(g)!.id, s).toBe(late);
      }
  });

  it('do a favour or don’t, each in their own way, once a day', () => {
    const got = new Set<string>();
    for (let seed = 1; seed <= 24; seed++) {
      const g = goIn(start('city', seed));
      until(g, 12 * 60);
      const temper = temperOf(g, jailer(g)!.id);
      g.addStats(g.player.id, { money: 100, 'need.food': -30 });
      const money = g.stat(g.player.id, 'money');
      const r = act(g, 'jail.favour');
      expect(r.ok, temper).toBe(true);
      const paid = money - g.stat(g.player.id, 'money');
      expect(paid > 0, temper).toBe(temper === 'greedy');
      expect(!!now(g)!.unseen, temper).toBe(temper === 'greedy');
      expect(act(g, 'jail.favour').ok).toBe(false);
      got.add(temper);
    }
    expect(got.size).toBe(4);
  });
});
