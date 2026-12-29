import { describe, expect, it } from 'vitest';
import { blueprintFor, BUNDLED_MODS, DEFAULT_MODS, heldOf, jailer, modsForSetting, type Held } from '@lifesim/bundled';
import { Game, loadMods, type Content } from '@lifesim/engine';
import { within } from '../src/lib/world/cells';
import { heldNow, heldReach } from '../src/lib/world/held-here';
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
        expect(Math.hypot(at.x - cell.gate.x, at.z - cell.gate.z), s).toBeLessThan(2);
      }
      expect(
        c.getStreetMovers().filter((m) => m.model === 'puff:smoke'),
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
