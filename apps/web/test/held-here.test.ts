import { describe, expect, it } from 'vitest';
import {
  bailOf,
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
import { benchIn, benchOf, heldNow, heldReach } from '../src/lib/world/held-here';
import { splitHouseCut } from '../src/lib/world/house-parts';
import { buildNearModularShell } from '../src/lib/world/modular-building';
import { WorldController } from '../src/lib/world/world-controller';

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

  it('leaves the driving to people who are free to go about', () => {
    const g = start('city');
    meetKeeper(g);
    meetJudge(g);
    const staff = Object.keys(g.world.characters).filter((id) => /^(keeper|judge)\./.test(id));
    expect(staff).toHaveLength(2);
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
