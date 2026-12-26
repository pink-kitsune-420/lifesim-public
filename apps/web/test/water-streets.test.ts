import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  breakPipe, BUNDLED_MODS, CHUNK_METRES, DEFAULT_MODS, discoverPlace, mendPipes, modsForSetting, waterNetsOf, renderWorldChunkSvg, setWorldPosition, sewerId, waterToken, worldMapChunkDb,
} from '@lifesim/bundled'; // prettier-ignore
import { footingAt } from '../src/lib/world/grip';
import { interactablesNear } from '../src/lib/world/interactables';
import { OpenWorld } from '../src/lib/world/open-world';
import { buildInteriorZone, WorldController } from '../src/lib/world/world-controller';
import { spoutsOn } from '../src/lib/world/water-scene';

const setting = (name?: string) => loadMods(BUNDLED_MODS, name ? modsForSetting(BUNDLED_MODS, name, DEFAULT_MODS, DEFAULT_MODS) : DEFAULT_MODS).content; // prettier-ignore
const CITY = setting();
const player = { name: 'Alex', pronouns: 'they' as const, age: 25 };
const OPTIONS = {
  'power.cuts': 'never',
  'water.trouble': 'never',
  'world.season-days': '0',
  'world.first-season': 'summer',
  'world.weather': 'clear',
};
const start = (content = CITY, scenario = 'city.new-in-town', seed = 11) => {
  const g = Game.create(content, scenario, { seed, player, options: OPTIONS });
  g.advance(30);
  const open = new OpenWorld(g.world);
  open.refresh();
  return { g, open };
};
const tile = (g: Game, open: OpenWorld, district: string) => {
  const { cx, cy } = worldMapChunkDb.layout(g.world).cities.get(district)!;
  return open.chunk(cx, cy);
};

describe('the water on the land', () => {
  for (const [name, scenario, seed] of [
    [undefined, 'city.new-in-town', 11],
    [undefined, 'city.new-in-town', 5],
    ['town', 'town.cottage', 11],
  ] as const)
    it(`${scenario} (${seed}) has a works, a sewage works and a tower, clear of the road and the water`, () => {
      const { g, open } = start(setting(name), scenario, seed);
      const [net] = waterNetsOf(g.world);
      const { works } = worldMapChunkDb.layout(g.world);
      const [clean, used] = [works.get(`water:${net!.id}`)!, works.get(`sewage:${net!.id}`)!];
      expect(clean).toBeTruthy();
      expect(used).toBeTruthy();
      for (const t of [clean, used]) {
        const c = open.chunk(t.cx, t.cy);
        const built = c.objects.filter((o) => ['pump-house', 'filter-bed', 'settling-tank', 'digester', 'water-tank-round'].includes(o.kind));
        expect(built.length).toBeGreaterThan(4);
        for (const [i, o] of built.entries()) {
          for (const [dx, dz] of [[0, 0], [-1, -1], [1, 1], [-1, 1], [1, -1]] as const) {
            const [x, z] = [o.x + (dx * o.w) / 2, o.z + (dz * o.d) / 2];
            expect(c.wayAt(x, z), `${o.kind} at ${x} ${z}`).not.toBe('road');
            expect(open.overWater(x, z), `${o.kind} at ${x} ${z}`).toBe(false);
          } // prettier-ignore
          for (const q of built.slice(i + 1)) expect(Math.abs(o.x - q.x) < (o.w + q.w) / 2 && Math.abs(o.z - q.z) < (o.d + q.d) / 2, `${o.id} in ${q.id}`).toBe(false); // prettier-ignore
        }
      }
      const { things } = worldMapChunkDb.water(g.world);
      expect(things.map((p) => p.what)).toEqual(['water-tower']);
      const { x, z } = things[0]!;
      const c = open.chunkAt(x, z);
      expect(c.objects.some((o) => o.kind === 'water-tower' && o.x === x)).toBe(true);
      expect(c.wayAt(x, z)).toBeNull();
      expect(renderWorldChunkSvg(worldMapChunkDb.getChunk(g.world, c.cx, c.cy), { water: worldMapChunkDb.water(g.world) })).toContain('#7fc3de');
      if (scenario.startsWith('city')) expect(clean.cx).toBeLessThan(used.cx);
    });

  it('lets covers and hydrants into every street with a sewer, and one way down a district', () => {
    const { g, open } = start();
    for (const d of waterNetsOf(g.world)[0]!.districts) {
      const c = tile(g, open, d);
      expect(c.under!.covers.length, d).toBeGreaterThan(6);
      for (const m of c.under!.covers) expect(c.wayAt(m.x, m.z)).toBe('road');
      const hydrants = c.objects.filter((o) => o.kind === 'hydrant');
      expect(hydrants.length, d).toBeGreaterThan(2);
      for (const h of hydrants) expect(c.wayAt(h.x, h.z)).toBe('pavement');
      expect(c.doors.filter((q) => q.placeId === sewerId(d)).length, d).toBe(1);
      expect(open.doorOf(sewerId(d))).toBeTruthy();
      expect(c.under!.bay, d).toBeTruthy();
    }
  });

  it('gives old towns a cistern and wells instead, and nothing in the road', () => {
    const { g, open } = start(setting('aldermere'), 'aldermere.cottage');
    expect(worldMapChunkDb.water(g.world).things.map((p) => p.what)).toEqual(['cistern', 'conduit-house']);
    for (const d of ['market-ward', 'withybrook', 'castle-hill']) {
      const c = tile(g, open, d);
      expect(c.under).toBeUndefined();
      expect(
        c.objects.some((o) => o.kind === 'well'),
        d,
      ).toBe(true);
    }
    const w = start(setting('wrenfield'), 'wrenfield.the-row');
    expect(tile(w.g, w.open, 'the-row').objects.some((o) => o.kind === 'hand-pump')).toBe(true);
  });
});

describe('when something under the street gives way', () => {
  it('stands a fountain in the road and leaves it wet, and clears away when it is mended', () => {
    const { g, open } = start();
    const [district, other] = waterNetsOf(g.world)[0]!.districts;
    const dry = tile(g, open, district!);
    const beside = tile(g, open, other!);
    const lay = dry.puddles.length;
    const [v, w] = [open.version, open.wetness];
    breakPipe(g, `main:${district}`, 'worn', { hours: 5 });
    open.refresh();
    const burst = tile(g, open, district!);
    expect(burst.puddles.length).toBeGreaterThan(lay);
    expect(burst.objects.filter((o) => o.kind === 'street-barrier').length).toBe(2);
    const [spout] = spoutsOn(g.world, burst);
    expect(burst.wayAt(spout!.x, spout!.z)).toBe('road');
    // In dry weather it is the only puddle there is.
    expect(footingAt(g, open, spout!.x, spout!.z)).toMatchObject({ puddle: true, on: 'water' });
    expect(tile(g, open, other!)).toBe(beside);
    expect(open.wetness).toBeGreaterThan(w);
    expect(open.version).toBe(v);
    // Two hours later there is a tanker.
    expect(burst.objects.some((o) => o.kind === 'water-tanker')).toBe(false);
    g.advance(150);
    open.refresh();
    expect(tile(g, open, district!).objects.some((o) => o.kind === 'water-tanker')).toBe(true);
    mendPipes(g, [`main:${district}`]);
    open.refresh();
    expect(tile(g, open, district!).puddles.length).toBe(lay);
    expect(spoutsOn(g.world, tile(g, open, district!))).toEqual([]);
  });

  it('brings the drains up through the covers', () => {
    const { g, open } = start();
    const [district] = waterNetsOf(g.world)[0]!.districts;
    breakPipe(g, `sewer:${district}`, 'blocked', { hours: 5 });
    open.refresh();
    expect(tile(g, open, district!).puddles.some((p) => p.foul)).toBe(true);
  });
});

describe('down below', () => {
  it('is a real place once somebody goes in, with room to walk and the blockage in it', () => {
    const { g } = start();
    const [district] = waterNetsOf(g.world)[0]!.districts;
    const id = sewerId(district!);
    expect(g.world.places[id]).toBeUndefined();
    const place = discoverPlace(g, worldMapChunkDb.wildPlace(g.world, id))!;
    expect(g.world.places[id]).toEqual(place);
    expect(worldMapChunkDb.placeWorldCoords(g.world, id)).toBeTruthy();
    for (const room of place.rooms!) {
      const kinds = (owned: { id: string; slot: string; name: string }[]) => buildInteriorZone(place, room, undefined, owned).plan!.props.map((p) => p.kind); // prettier-ignore
      expect(kinds([])).toContain('sewer-channel');
      expect(kinds([])).not.toContain('sewer-blockage');
      expect(kinds([{ id: 'sewer-blockage', slot: 'sewer-blockage', name: 'a blockage' }])).toContain('sewer-blockage');
    }
    const loaded = Game.load(CITY, g.save()).game;
    expect(loaded.world.places[id]).toEqual(place);
    expect(CHUNK_METRES).toBeGreaterThan(0);
  });

  it('offers to clear the blockage from the walkway beside it, and then it is gone', () => {
    const { g } = start();
    breakPipe(g, 'sewer:riverside', 'blocked');
    g.emit('move', { who: g.player.id, to: 'riverside.park' });
    g.perform(g.options(g.player.id, { action: 'water.climb-down' })[0]!.key);
    const ctrl = new WorldController(g);
    ctrl.enterRoomById('tunnel');
    const offered = () => interactablesNear(g, ctrl).some((i) => i.target === 'water.unblock');
    expect(offered()).toBe(true);
    const z = ctrl.getPlayer().z;
    while (ctrl.getPlayer().z < z + 0.5) ctrl.step(0.05, { moveZ: 1 });
    expect(offered()).toBe(true);
    g.perform(g.options(g.player.id, { action: 'water.unblock' })[0]!.key);
    g.advance(75);
    ctrl.syncFromGame();
    expect(offered()).toBe(false);
  });

  it('lets somebody out in the street fetch water from what they stand at', () => {
    const { g } = start(setting('aldermere'), 'aldermere.cottage');
    const home = g.world.places[g.player.homeId!]!;
    setWorldPosition(g, { place: home.id, room: null, x: 0, z: 0, yaw: 0, beside: [waterToken('well', home.district)] });
    const o = g.options(g.player.id, { action: 'water.fetch' })[0]!;
    expect(o.label).toMatch(/well/);
    setWorldPosition(g, { place: home.id, room: null, x: 0, z: 0, yaw: 0, beside: [waterToken('well', 'castle-hill')] });
    expect(g.options(g.player.id, { action: 'water.sip' })[0]!.enabled).toBe(true);
    if (home.district !== 'castle-hill') expect(g.options(g.player.id, { action: 'water.fetch' })[0]!.reason).toMatch(/too far/);
  });
});
