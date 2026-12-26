import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { breakLine, BUNDLED_MODS, DEFAULT_MODS, gridsOf, CHUNK_METRES, modsForSetting, worldMapChunkDb } from '@lifesim/bundled';
import { galeTrees, waysDown } from '../src/lib/world/cut-trees';
import { isTree, OpenWorld } from '../src/lib/world/open-world';

const setting = (name?: string) =>
  loadMods(BUNDLED_MODS, name ? modsForSetting(BUNDLED_MODS, name, DEFAULT_MODS, DEFAULT_MODS) : DEFAULT_MODS).content;
const CITY = setting();
const start = (content = CITY, scenario = 'city.new-in-town') => {
  const g = Game.create(content, scenario, { seed: 11, player: { name: 'Alex', pronouns: 'they', age: 25 }, options: { 'power.cuts': 'never' } });
  g.advance(30);
  const open = new OpenWorld(g.world);
  open.refresh();
  return { g, open };
};
const HOME = { x: 270, z: -141 };
const around = (open: OpenWorld) => open.near(HOME.x, HOME.z, 60).flatMap((c) => c.objects.map((o) => ({ o, c })));

describe('the grid on the land', () => {
  it('gives every station a tile of its own outside the towns, the same after loading', () => {
    const { g } = start();
    const works = (game: Game) => [...worldMapChunkDb.layout(game.world).works];
    const all = works(g);
    // And one each for the waterworks, sewage works, and gas regulator station.
    expect(all.length).toBe(gridsOf(g.world).flatMap((q) => q.stations).length + 3);
    expect(new Set(all.map(([, w]) => JSON.stringify(w))).size).toBe(all.length);
    expect(works(Game.load(CITY, g.save()).game)).toEqual(all);
  });

  it('keeps pylons and poles off the roads and out of the water', () => {
    const { g, open } = start();
    const { pylons } = worldMapChunkDb.power(g.world);
    expect(pylons.length).toBeGreaterThan(20);
    for (const p of pylons) {
      const c = open.chunkAt(p.x, p.z);
      expect(c.wayAt(p.x, p.z), `pylon at ${p.x} ${p.z}`).not.toBe('road');
      expect(open.overWater(p.x, p.z)).toBe(false);
    }
    const poles = around(open).filter(({ o }) => o.kind === 'power-pole');
    expect(poles.length).toBeGreaterThan(3);
    for (const { o, c } of poles) expect(c.wayAt(o.x, o.z)).not.toBe('road');
  });

  it('has a town with no electricity stand without a single wire', () => {
    const { open } = start(setting('aldermere'), 'aldermere.cottage');
    expect(open.near(0, 60, 200).some((c) => c.objects.some((o) => o.strung || o.kind === 'pylon'))).toBe(false);
  });
});

describe('a line that is down', () => {
  it('puts out the lamps and the windows of that district, and nothing else', () => {
    const { g, open } = start();
    const lamps = () => around(open).filter(({ o, c }) => o.kind === 'street-lamp' && c.district === 'eastfield');
    expect(lamps().length).toBeGreaterThan(2);
    expect(lamps().every(({ o }) => !o.unlit && o.parts.some((p) => p.glow))).toBe(true);
    const far = open.chunkAt(72, 219);
    breakLine(g, 'mains:eastfield', 'storm');
    open.refresh();
    expect(lamps().every(({ o }) => o.unlit && !o.parts.some((p) => p.glow))).toBe(true);
    expect(around(open).some(({ o }) => o.strung && o.id.endsWith('!down'))).toBe(true);
    expect(open.chunkAt(72, 219)).toBe(far);
  });

  it('has each station go by its own name', () => {
    const { g, open } = start();
    const { works } = worldMapChunkDb.layout(g.world);
    expect(works.size).toBe(8);
    for (const { cx, cy } of works.values())
      expect(open.areaAt(cx * CHUNK_METRES + 9, cy * CHUNK_METRES + 9)).toBe(worldMapChunkDb.getChunk(g.world, cx, cy).title);
  });

  it('is found by a tree that would fall across it', () => {
    const { open } = start();
    const wire = around(open).find(({ o }) => o.strung?.a.kind === 'pole')!.o.strung!;
    const alongX = Math.abs(wire.b.x - wire.a.x) > Math.abs(wire.b.z - wire.a.z);
    const mid = { x: (wire.a.x + wire.b.x) / 2, z: (wire.a.z + wire.b.z) / 2 };
    const t = { x: mid.x + (alongX ? 0 : 2.5), z: mid.z + (alongX ? 2.5 : 0) };
    const toward = open.wireAcross(t, { x: 2 * mid.x - t.x, z: 2 * mid.z - t.z });
    expect(toward).toMatchObject({ ref: wire.line });
    expect(toward!.far).toBeCloseTo(2.5, 1);
    // Whichever ways are open to it, the one onto the wire is never called clear.
    const ways = waysDown(open, { ...t, h: 6 });
    for (const h of ways.hits) if (h.what === 'line') expect(ways.clear & (1 << h.eighth)).toBe(0);
  });

  it('tells the wind about the same few trees from any step of the same spot', () => {
    const { g, open } = start();
    const spot = open.near(300, -420, 200).flatMap((c) => c.objects.filter(isTree))[0]!;
    const at = { x: Math.round(spot.x / 20) * 20, z: Math.round(spot.z / 20) * 20 };
    const some = galeTrees(g, open, at);
    expect(some.length).toBeGreaterThan(0);
    expect(some.length).toBeLessThanOrEqual(4);
    expect(galeTrees(g, open, { x: at.x + 6, z: at.z - 5 })).toEqual(some);
  });
});
