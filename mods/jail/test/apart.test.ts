import { describe, expect, it } from 'vitest';
import { Game, loadMods, type Content } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { layCharge } from '@lifesim/mod-combat';
import { roomsOfPlace, stayPut } from '@lifesim/mod-core-life';
import {
  arrive,
  bailOf,
  cellsHere,
  courtPlace,
  heldOf,
  inmatesAt,
  isStaff,
  jailer,
  jailOf,
  jailPlace,
  judge,
  lockUp,
  neighbourOf,
  type Held,
} from '../src';

const APART = ['city', 'brassworks', 'new-foundry'];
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
const goIn = (g: Game, hours = 72): Game => {
  layCharge(g, g.player.id, { what: 'a beating', fine: 60, hours }, 'Somebody has shouted.');
  g.perform(g.options(g.player.id, { action: 'combat.cell' })[0]!.key);
  return g;
};
const now = (g: Game) => heldOf(g.world, g.player.id);
const act = (g: Game, id: string, variant = '') => g.perform(`${id}||${variant}`);
const townsfolk = (g: Game) =>
  Object.values(g.world.characters).filter((c) => !c.isPlayer && (c.age ?? 0) >= 18 && !!c.routine && !isStaff(c.id) && !c.flags.patrolGuard && !heldOf(g.world, c.id)); // prettier-ignore
const DEED = { what: 'a bet that got out of hand', hours: 60, fine: 50 };
/** A life from before there was a jail apart from the courthouse. */
const older = (setting: string, change: (world: Game['world'], court: string) => void = () => {}): Game => {
  const g = start(setting);
  const save = g.save();
  const { world } = save;
  const [jail, court] = [jailPlace(g)!.id, courtPlace(g)!.id];
  delete world.places[jail];
  change(world, court);
  return Game.load(contentOf(setting), save).game;
};

describe('a jail apart from the courthouse', () => {
  it('stands in the larger cities, with rows of cells, a room for visits and a courthouse elsewhere', () => {
    for (const s of APART) {
      const g = start(s);
      const [jail, court] = [jailPlace(g)!, courtPlace(g)!];
      expect(jail.id, s).not.toBe(court.id);
      expect(jail.kind, s).toBe('prison');
      expect(jail.district, s).not.toBe(court.district);
      expect(cellsHere(jailOf(g)).reduce((n, r) => n + r.n, 0), s).toBe(12); // prettier-ignore
      expect(roomsOfPlace(jail).map((r) => r.id), s).toContain(jailOf(g).visits); // prettier-ignore
    }
    // Smaller places have them under one roof, as before.
    for (const s of ['ironbridge', 'aldermere', 'glimmerfell']) expect(courtPlace(start(s)), s).toEqual(jailPlace(start(s)));
  });

  it('takes you to the courthouse to be heard, and back to your own cell', () => {
    for (const s of APART) {
      const g = goIn(start(s));
      const [jail, court] = [jailPlace(g)!.id, courtPlace(g)!.id];
      const { room, nr } = now(g)!;
      expect(g.player.location, s).toBe(jail);
      expect(jailer(g)?.location, s).toBe(jail);
      act(g, 'jail.hearing');
      act(g, 'jail.wait', 'hearing');
      expect(now(g), s).toMatchObject({ place: court, jail, cell: room, nr });
      expect(g.player.location, s).toBe(court);
      expect(judge(g)?.location, s).toBe(court);
      for (const id of now(g)!.benches ?? []) expect(g.char(id).location, s).toBe(court);
      // Their cell is kept for them meanwhile.
      for (const c of townsfolk(g).slice(0, 3)) lockUp(g, c.id, DEED);
      expect(inmatesAt(g, jail).filter((c) => heldOf(g.world, c.id)!.room === room && heldOf(g.world, c.id)!.nr === nr), s).toEqual([]); // prettier-ignore
      expect(act(g, 'jail.plead', 'sorry').ok, s).toBe(true);
      expect(now(g), s).toMatchObject({ place: jail, room, nr, heard: true });
      expect(now(g)!.jail, s).toBeUndefined();
      expect(g.player.location, s).toBe(jail);
      // And that isn't taken for having left.
      g.advance(60);
      expect(now(g)?.room, s).toBe(room);
    }
  });

  it('lets somebody go from the courthouse with everything they had', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const g = start('city', seed);
      const had = { ...g.player.inventory };
      goIn(g);
      act(g, 'jail.hearing');
      act(g, 'jail.wait', 'hearing');
      act(g, 'jail.plead', 'explain');
      if (now(g)) continue;
      expect(g.player.location).toBe(courtPlace(g)!.id);
      expect(g.player.inventory).toEqual(had);
      return;
    }
    expect.unreachable();
  });

  it('expects whoever is out on a pledge at the courthouse, not at the jail', () => {
    const g = goIn(start('city'));
    g.addStats(g.player.id, { money: 500 });
    expect(act(g, 'jail.bail').ok).toBe(true);
    expect(bailOf(g, g.player.id)!.place).toBe(courtPlace(g)!.id);
    const { from, to } = bailOf(g, g.player.id)!;
    g.advance(from + 30 - g.world.time);
    g.emit('move', { who: g.player.id, to: jailPlace(g)!.id });
    expect(g.options(g.player.id, { action: 'jail.plead' })).toEqual([]);
    g.emit('move', { who: g.player.id, to: courtPlace(g)!.id });
    expect(g.world.time).toBeLessThan(to);
    expect(g.options(g.player.id, { action: 'jail.plead' }).length).toBeGreaterThan(1);
  });

  it('sits a visitor across a table from you, and takes you back to your cell afterwards', () => {
    const g = goIn(start('city'));
    const { room } = now(g)!;
    const guest = townsfolk(g)[0]!;
    lockUp(g, townsfolk(g)[1]!.id, DEED);
    arrive(g, g.player.id, guest.id);
    expect(now(g)).toMatchObject({ room: 'gate', cell: room });
    expect(neighbourOf(g, g.player.id)).toBeUndefined();
    expect(act(g, 'jail.visitor').ok).toBe(true);
    for (const id of ['jail.sleep', 'jail.yard', 'jail.loosen', 'jail.hearing', 'jail.bail'])
      expect(g.options(g.player.id, { action: id }), id).toEqual([]);
    while (now(g)!.visitor) g.advance(15);
    expect(now(g)).toMatchObject({ room });
    expect(now(g)!.table).toBeUndefined();
    expect(now(g)!.cell).toBeUndefined();
  });

  it('stops a wait when somebody comes, so that nobody is missed', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const g = goIn(start('city', seed));
      for (const c of townsfolk(g).slice(0, 3)) g.relate(c.id, g.player.id, { 'rel.affection': 90 });
      while (g.world.time % 1440 !== 13 * 60 + 30) g.advance(15);
      if (g.world.time - now(g)!.since < 6 * 60) while (g.world.time % 1440 !== 13 * 60 + 15) g.advance(15);
      act(g, 'jail.wait', 'hour');
      if (!now(g)!.seen?.length) continue;
      expect(now(g)!.visitor).toBeDefined();
      expect(g.world.time % 1440).toBeLessThan(14 * 60 + 30);
      expect(g.options(g.player.id, { action: 'jail.visitor' })).toHaveLength(1);
      return;
    }
    expect.unreachable();
  });

  it('takes you straight from the table to a hearing, and then to the cell', () => {
    const g = goIn(start('city'));
    const { room } = now(g)!;
    act(g, 'jail.hearing');
    while (now(g)!.hearing! - g.world.time > 15) g.advance(15);
    arrive(g, g.player.id, townsfolk(g)[0]!.id);
    while (!now(g)!.court) g.advance(15);
    expect(now(g)!.table).toBeUndefined();
    act(g, 'jail.plead', 'sorry');
    expect(now(g)).toMatchObject({ room, place: jailPlace(g)!.id });
  });
});

describe('a life from before', () => {
  it('gets the jail put up, and the courthouse stays where it is', () => {
    for (const s of APART) {
      const g = older(s);
      const court = courtPlace(g)!;
      g.advance(60);
      expect(jailPlace(g)?.kind, s).toBe('prison');
      expect(courtPlace(g), s).toEqual(court);
    }
  });

  it('finishes what somebody was serving behind the courthouse, there', () => {
    const held = (place: string, t: number): Held => ({ as: 'cell', place, room: 'cell-b', nr: 0, what: 'a beating', since: t, until: t + 48 * 60, kept: {}, marks: 3 }); // prettier-ignore
    let other = '';
    const g = older('city', (world, court) => {
      const me = world.characters[world.playerId]!;
      me.location = court;
      me.flags.held = held(court, world.time) as never;
      const c = Object.values(world.characters).find((q) => !q.isPlayer && (q.age ?? 0) >= 18 && q.routine && !q.flags.patrolGuard)!;
      other = c.id;
      c.flags.held = { ...held(court, world.time), room: 'cell-a', until: world.time + 20 * 60 } as never;
    });
    const court = courtPlace(g)!.id;
    stayPut(g, other, court, g.world.time + 20 * 60);
    g.advance(120);
    expect(jailPlace(g)!.id).not.toBe(court);
    expect(now(g)).toMatchObject({ place: court, room: 'cell-b' });
    // Heard in the next room, without a drive.
    act(g, 'jail.hearing');
    act(g, 'jail.wait', 'hearing');
    expect(now(g)).toMatchObject({ place: court, room: 'courtroom', cell: 'cell-b' });
    expect(now(g)!.jail).toBeUndefined();
    act(g, 'jail.plead', 'quiet');
    if (now(g)?.court) act(g, 'jail.plead', 'sorry');
    expect(now(g)).toMatchObject({ place: court, room: 'cell-b' });
    // And the other one gets out in time.
    g.advance(24 * 60);
    expect(heldOf(g.world, other)).toBeNull();
    g.advance(48 * 60);
    expect(now(g)).toBeNull();
    expect(g.player.location).toBe(court);
  });
});
