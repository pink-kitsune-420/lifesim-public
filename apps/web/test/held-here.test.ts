import { describe, expect, it } from 'vitest';
import {
  arrive,
  bailOf,
  cellsHere,
  floorplanOfPlace,
  jailOf,
  jailPlace,
  lockUp,
  roomsOfPlace,
  blueprintFor,
  BUNDLED_MODS,
  courtOf,
  DEFAULT_MODS,
  enterRoom,
  heldOf,
  jailer,
  judge,
  meetJudge,
  meetKeeper,
  modsForSetting,
  trafficOf,
  type Held,
} from '@lifesim/bundled';
import { Game, loadMods, type Content } from '@lifesim/engine';
import { within } from '../src/lib/world/cells';
import { benchIn, benchOf, cellsOf, heldNow, heldReach } from '../src/lib/world/held-here';
import { splitHouseCut } from '../src/lib/world/house-parts';
import { buildNearModularShell } from '../src/lib/world/modular-building';
import { buildInteriorZone, WorldController } from '../src/lib/world/world-controller';

const SETTINGS = BUNDLED_MODS.filter((m) => m.tags?.includes('setting')).map((m) => m.id);
const contents = new Map<string, Content>();
const start = (setting: string): Game => {
  if (!contents.has(setting))
    contents.set(setting, loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS)).content);
  const content = contents.get(setting)!;
  const sc = content.scenarios.all().find((x) => content.scenarios.ownerOf(x.id) === setting)!;
  return Game.create(content, sc.id, { seed: 5, player: { name: 'Robin', pronouns: 'they', age: 30 } });
};
/** Caught for something, and gone along. */
const caught = (g: Game, hours: number): Held | null => {
  g.setFlag(g.player.id, 'charge', { what: 'a beating', fine: 40, hours, at: g.world.time, caught: true });
  const o = g.options(g.player.id, { action: 'combat.cell' })[0]!;
  expect(g.perform(o.key).ok).toBe(true);
  return heldOf(g.world, g.player.id);
};
const walk = (c: WorldController, x: number, z: number, n = 40) => {
  for (let i = 0; i < n; i++) c.step(0.05, { moveX: x, moveZ: z });
};

describe('being held, where you stand', () => {
  it('puts you behind the bars in every world that has them, and no way of walking gets you out', () => {
    let barred = 0;
    for (const s of SETTINGS) {
      const g = start(s);
      const c = new WorldController(g);
      walk(c, 0, 0, 2);
      const h = caught(g, 72);
      if (h?.as !== 'cell') continue;
      c.syncFromGame();
      walk(c, 0, 0, 3);
      const cell = c.getCell();
      if (!cell) continue;
      barred++;
      for (const [x, z] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        walk(c, x, z);
        expect(within(cell, c.getPlayer()), `${s} ${x},${z}`).toBe(true);
      }
      // On the Row nobody has the keys for a living.
      const keys = jailer(g);
      const at = c.getNpcsInRoom().find((n) => n.id === keys?.id);
      expect(!!at, s).toBe(!!keys);
      if (at) {
        expect(within(cell, at), s).toBe(false);
        expect(at.y, s).toBeCloseTo(c.getPlayer().y, 1);
        expect(Math.hypot(at.x - cell.gate.x, at.z - cell.gate.z), s).toBeLessThan(2);
      }
      expect(
        c.getStreetMovers().filter((m) => m.parts.some((p) => p.smoke)),
        s,
      ).toEqual([]);
      // Seen through the bars, not from behind.
      expect(cell.out.z, s).toBe(1);
      expect(
        heldReach(g, cell, c.getPlayer(), Infinity).map((t) => t.target.split('|')[0]),
        s,
      ).toContain('jail.sleep');
      expect(heldNow(g)!.waits.length, s).toBeGreaterThan(1);
    }
    expect(barred).toBeGreaterThan(5);
  }, 60000);

  it('has somebody waiting for whoever left a pledge, and hears them once they step up', () => {
    for (const s of ['city', 'aldermere', 'wrenfield']) {
      const g = start(s);
      const c = new WorldController(g);
      walk(c, 0, 0, 2);
      expect(caught(g, 72)?.as, s).toBe('cell');
      g.addStats(g.player.id, { money: 500 });
      expect(g.perform(g.options(g.player.id, { action: 'jail.bail' })[0]!.key).ok, s).toBe(true);
      const b = bailOf(g, g.player.id)!;
      g.advance(b.from + 30 - g.world.time);
      g.emit('move', { who: g.player.id, to: b.place });
      c.syncFromGame();
      c.stepOutside();
      walk(c, 0, 0, 3);
      // Nor does one read from out there who is behind the walls.
      if (c.isOutside) for (const n of c.getNpcsInRoom().filter((q) => q.id === judge(g)!.id)) expect(c.behindWalls(n.x, n.z, n.y), s).toBe(true);
      // At the door nobody asks anything yet, but it says where to go.
      expect(c.atTheBench(), s).toBe(false);
      expect(heldNow(g, false)!.says, s).toEqual([]);
      expect(heldNow(g, false)!.title, s).toContain('waiting inside');
      const room = courtOf(g).room;
      enterRoom(g, b.place, room);
      if (c.isOutside) expect(c.walkIntoBuildingRoom(b.place, room), s).toBe(true);
      else c.syncFromGame();
      const bench = c.isOutside ? benchOf(c.getOpenWorld(), b.place, room)! : benchIn(c.getZone().plan!);
      for (let i = 0; i < 200 && !c.atTheBench(); i++) {
        const [x, z] = [bench.dock.x - c.getPlayer().x, bench.dock.z - c.getPlayer().z];
        walk(c, x / Math.hypot(x, z), z / Math.hypot(x, z), 1);
      }
      expect(c.atTheBench(), s).toBe(true);
      expect(heldNow(g)!.says.length, s).toBeGreaterThan(2);
      const there = c.getNpcsInRoom().find((n) => n.id === judge(g)!.id);
      expect(there, s).toBeDefined();
      expect(c.behindWalls(there!.x, there!.z, there!.y), s).toBe(false);
      expect(Math.hypot(there!.x - c.getPlayer().x, there!.z - c.getPlayer().z), s).toBeLessThan(5);
    }
  }, 60000);

  /** Everybody who is drawn at the place where people are held, apart from passers-by. */
  const inThere = (c: WorldController, g: Game) => {
    const place = heldOf(g.world, g.player.id)?.place ?? jailPlace(g)!.id;
    return c.getNpcsInRoom().filter((n) => g.world.characters[n.id]?.location === place);
  };
  const apart = (list: { id: string; x: number; z: number }[], s: string) => {
    for (const [i, a] of list.entries()) for (const b of list.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z), `${s}: ${a.id} and ${b.id}`).toBeGreaterThan(0.45); // prettier-ignore
  };

  it('has as many cells as the rules count on, and a yard wherever one is spoken of', () => {
    for (const s of SETTINGS) {
      const g = start(s);
      const j = jailOf(g);
      const place = jailPlace(g);
      if (!place || j.long.as !== 'cell') continue;
      const c = new WorldController(g);
      walk(c, 0, 0, 2);
      const open = c.getOpenWorld();
      for (const { room, n } of cellsHere(j)) {
        const out = cellsOf(open, place.id, room).length;
        if (out) expect(out, `${s} ${room}`).toBeGreaterThanOrEqual(n);
        // Worlds that draw rooms by themselves have them there too.
        const [def, fp] = [roomsOfPlace(place).find((r) => r.id === room)!, floorplanOfPlace(place)?.rooms.find((r) => r.room.id === room)];
        if (def.kind === 'dungeon')
          expect(buildInteriorZone(place, def, fp).plan!.cells?.length ?? 0, `${s} ${room} inside`).toBeGreaterThanOrEqual(out ? 1 : n);
      }
      if (j.yard) expect(open.buildingOf(place.id)!.lod!.interiorBuilder!().yard, s).toBeTruthy();
    }
  });

  it('shows the neighbour behind bars, your visitor and the keeper before them, and nobody inside anybody', () => {
    let [next, guests] = [0, 0];
    for (const s of SETTINGS) {
      const g = start(s);
      const c = new WorldController(g);
      walk(c, 0, 0, 2);
      const spare = Object.values(g.world.characters).filter((q) => !q.isPlayer && (q.age ?? 0) >= 18 && q.routine && !q.flags.patrolGuard);
      lockUp(g, spare[0]!.id, { what: 'a brawl', hours: 60, fine: 60 });
      if (caught(g, 72)?.as !== 'cell') continue;
      arrive(g, g.player.id, spare[1]!.id);
      c.syncFromGame();
      walk(c, 0, 0, 3);
      const cell = c.getCell();
      if (!cell) continue;
      const there = inThere(c, g);
      apart([...there, { ...c.getPlayer(), id: 'you' }], s);
      const guest = there.find((n) => n.id === spare[1]!.id);
      expect(guest, s).toBeDefined();
      expect(Math.hypot(guest!.x - cell.gate.x, guest!.z - cell.gate.z), s).toBeLessThan(1.6);
      guests++;
      const other = there.find((n) => n.id === spare[0]!.id);
      if (!other) continue;
      next++;
      expect(within(cell, other), s).toBe(false);
      expect(other.posture, s).toBe('sit');
    }
    expect(guests).toBeGreaterThan(6);
    expect(next).toBeGreaterThan(4);
  }, 60000);

  it('opens a wing of the prison altogether or not at all, so that no roof hangs in the air', () => {
    const bp = blueprintFor({ id: 'p', category: 'courthouse', placeKind: 'prison', kit: 'modern', w: 33, d: 18.75, seed: 4 });
    expect(bp.archetype).toBe('prison');
    expect(bp.storeys).toBe(1);
    const parts = buildNearModularShell(bp);
    const wings = bp.massing.volumes.filter((v) => !v.isVoid);
    const of = (list: typeof parts, id: string, role: string) =>
      list.filter((p) => p.houseLayer?.volumeId === id && p.houseLayer.role === role).length;
    let shut = 0;
    for (const at of wings)
      for (const dx of [-3, 0, 3]) {
        const cut = splitHouseCut({ x: 0, y: 0, z: 0, w: 33, d: 18.75, h: 6, parts, blueprint: bp }, { x: at.x + dx, y: 0.3, z: at.z }, { x: 0, z: 1 })!; // prettier-ignore
        const left = [...cut.behind, ...cut.front];
        for (const v of wings) {
          if (v === at) expect(of(left, v.id, 'roof')).toBe(0);
          else if (of(left, v.id, 'roof')) {
            shut++;
            expect(of(left, v.id, 'wall'), `${v.id} from ${at.id}`).toBe(of(parts, v.id, 'wall'));
          }
        }
      }
    expect(shut).toBeGreaterThan(4);
  });

  it('sits you across a table from your visitor where there is a room for it, and back behind bars after', () => {
    for (const s of ['city', 'brassworks', 'new-foundry']) {
      const g = start(s);
      const c = new WorldController(g);
      walk(c, 0, 0, 2);
      caught(g, 72);
      c.syncFromGame();
      walk(c, 0, 0, 3);
      const cell = c.getCell()!;
      const guest = Object.values(g.world.characters).find((q) => !q.isPlayer && (q.age ?? 0) >= 18 && q.routine && !q.flags.patrolGuard && !heldOf(g.world, q.id) && !/^(judge|keeper)/.test(q.id))!; // prettier-ignore
      arrive(g, g.player.id, guest.id);
      c.syncFromGame();
      walk(c, 1, 0, 6);
      const me = c.getPlayer();
      expect(me.posture, s).toBe('sit');
      const room = c.getOpenWorld().buildingOf(jailPlace(g)!.id)!.lod!.interiorBuilder!().rooms.find((r) => r.roomId === jailOf(g).visits)!;
      expect(within(room, me), s).toBe(true);
      const there = inThere(c, g);
      const him = there.find((n) => n.id === guest.id)!;
      expect(him.posture, s).toBe('sit');
      expect(within(room, him), s).toBe(true);
      expect(Math.hypot(him.x - me.x, him.z - me.z), s).toBeLessThan(1.8);
      const keys = there.find((n) => n.id === jailer(g)!.id)!;
      expect(Math.hypot(keys.x - me.x, keys.z - me.z), s).toBeLessThan(4);
      expect(within(room, keys), s).toBe(true);
      apart([...there, { ...me, id: 'you' }], s);
      while (heldOf(g.world, g.player.id)!.visitor) g.advance(15);
      c.syncFromGame();
      walk(c, 0, 0, 3);
      expect(within(cell, c.getPlayer()), s).toBe(true);
      expect(c.getPlayer().posture, s).toBe('stand');
    }
  }, 60000);

  it('seats those who look on behind you at the hearing, and never in a car as well', () => {
    for (const s of ['city', 'brassworks', 'glimmerfell', 'aldermere', 'wrenfield']) {
      const g = start(s);
      const c = new WorldController(g);
      walk(c, 0, 0, 2);
      caught(g, 72);
      c.syncFromGame();
      walk(c, 0, 0, 2);
      expect(g.perform('jail.hearing||').ok).toBe(true);
      g.perform('jail.wait||hearing');
      c.syncFromGame();
      walk(c, 0, 0, 3);
      const benches = heldOf(g.world, g.player.id)!.benches!;
      const there = inThere(c, g);
      const seen = benches.map((id) => there.find((n) => n.id === id)).filter((n) => !!n);
      expect(seen.length, s).toBeGreaterThan(0);
      const [me, him] = [c.getPlayer(), there.find((n) => n.id === judge(g)!.id)!];
      for (const n of seen) {
        expect(n!.doing, s).toBe('here for the hearing');
        expect(Math.hypot(n!.x - him.x, n!.z - him.z), s).toBeGreaterThan(Math.hypot(me.x - him.x, me.z - him.z));
      }
      apart([...there.filter((n) => benches.includes(n.id) || /^(judge|keeper)/.test(n.id)), { ...me, id: 'you' }], s);
      if (c.isOutside) expect(seen.length, s).toBe(benches.length);
    }
  }, 60000);

  it('lets you walk about the yard for an hour, and not over the fence', () => {
    let yards = 0;
    for (const s of SETTINGS) {
      const g = start(s);
      if (!jailOf(g).yard) continue;
      const c = new WorldController(g);
      walk(c, 0, 0, 2);
      if (caught(g, 72)?.as !== 'cell') continue;
      c.syncFromGame();
      walk(c, 0, 0, 3);
      while (g.world.time % 1440 < 9 * 60 || g.world.time % 1440 > 16 * 60) g.advance(30);
      expect(g.perform('jail.yard||').ok, s).toBe(true);
      const yard = c.getOpenWorld().buildingOf(jailPlace(g)!.id)!.lod!.interiorBuilder!().yard!;
      c.syncFromGame();
      walk(c, 0, 0, 3);
      const from = { ...c.getPlayer() };
      let far = 0;
      for (const [x, z] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        walk(c, x, z, 80);
        expect(within(yard, c.getPlayer(), -0.05), `${s} ${x},${z}`).toBe(true);
        far = Math.max(far, Math.hypot(c.getPlayer().x - from.x, c.getPlayer().z - from.z));
      }
      expect(far, s).toBeGreaterThan(1.5);
      expect(heldNow(g)!.title, s).toContain('yard');
      g.advance(75);
      c.syncFromGame();
      walk(c, 0, 0, 3);
      expect(within(c.getCell()!, c.getPlayer()), s).toBe(true);
      yards++;
    }
    expect(yards).toBeGreaterThan(5);
  }, 60000);

  it('leaves the driving to people who are free to go about', () => {
    const g = start('city');
    meetKeeper(g);
    meetJudge(g);
    const staff = Object.keys(g.world.characters).filter((id) => /^(keeper|judge)\./.test(id));
    expect(staff).toHaveLength(3);
    // Nobody else could be at the wheel.
    for (const c of Object.values(g.world.characters)) if (!c.isPlayer && !staff.includes(c.id)) c.age = 12;
    const c = new WorldController(g);
    walk(c, 0, 0, 30);
    expect(trafficOf(g.world).cars.length).toBeGreaterThan(0);
    expect(trafficOf(g.world).activeDriverIds().size).toBe(0);
  });

  it('puts you before whoever decides when you are heard, and back behind the bars after it', () => {
    let faced = 0;
    for (const s of SETTINGS) {
      const g = start(s);
      const c = new WorldController(g);
      walk(c, 0, 0, 2);
      if (caught(g, 72)?.as !== 'cell') continue;
      c.syncFromGame();
      walk(c, 0, 0, 3);
      expect(
        heldNow(g)!
          .ways.map((w) => w.label)
          .join('|'),
        s,
      ).toMatch(/pledge.*hear you.*Work at/);
      expect(g.perform('jail.hearing||').ok, s).toBe(true);
      expect(g.perform('jail.wait||hearing').ok, s).toBe(true);
      c.syncFromGame();
      walk(c, 0, 0, 3);
      const now = heldNow(g)!;
      expect(now.says.length, s).toBeGreaterThan(2);
      expect(now.waits, s).toEqual([]);
      expect(c.getCell(), s).toBeNull();
      const me = c.getPlayer();
      const decides = judge(g);
      const there = c.getNpcsInRoom().find((n) => n.id === decides?.id);
      expect(!!there, s).toBe(!!decides);
      if (there) {
        faced++;
        const gap = Math.hypot(there.x - me.x, there.z - me.z);
        expect(gap, s).toBeGreaterThan(1.2);
        expect(gap, s).toBeLessThan(4);
        // On the floor of the room, or up on the step behind the bench, and not down in the street.
        expect(there.y, s).toBeGreaterThanOrEqual(me.y);
        // Eye to eye.
        for (const [a, b] of [
          [me, there],
          [there, me],
        ] as const)
          expect(Math.sin(a.yawRad) * (b.x - a.x) + Math.cos(a.yawRad) * (b.z - a.z), s).toBeGreaterThan(gap * 0.8);
      }
      expect(g.perform(now.says[0]!.key).ok, s).toBe(true);
      c.syncFromGame();
      walk(c, 0, 0, 3);
      const cell = c.getCell();
      if (heldOf(g.world, g.player.id) && cell) expect(within(cell, c.getPlayer()), s).toBe(true);
    }
    expect(faced).toBeGreaterThan(7);
  }, 60000);
});

describe('looking into a building of several wings', () => {
  it('takes the roof off the wing you are in, whichever way the building faces', () => {
    for (const front of ['south', 'north']) {
      const bp = blueprintFor({
        id: 'c',
        placeId: 'p',
        placeKind: 'courthouse',
        category: 'courthouse',
        kit: 'medieval',
        w: 18,
        d: 13,
        storeys: 1,
        front,
      } as never);
      const room = bp.rooms.find((r) => r.id === 'cell-b')!;
      const turn = front === 'north' ? -1 : 1;
      const who = { x: turn * room.rect.x, y: 0.3, z: turn * room.rect.z };
      const parts = buildNearModularShell(bp);
      const cut = splitHouseCut({ x: 0, y: 0, z: 0, w: 18, d: 13, h: 7, parts, blueprint: bp }, who, { x: 0, z: 1 })!;
      const over = [...cut.behind, ...cut.front].filter(
        (p) => p.houseLayer?.role === 'roof' && Math.abs(p.x - who.x) < p.w / 2 && Math.abs(p.z - who.z) < p.d / 2,
      );
      expect(over, front).toEqual([]);
    }
  });
});
