import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, CHUNK_METRES, DEFAULT_MODS, distanceTo, METRES_PER_UNIT, samplePath, worldMapChunkDb } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { isTree, OpenWorld } from '../src/lib/world/open-world';
import { rock, rockFaces, seededRandom, turnParts } from '../src/lib/world/prop-parts';
import { skylineAt } from '../src/lib/world/skyline';
import { TREE_LINE, upMountain } from '../src/lib/world/wild-things';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const world = Game.create(content, content.scenarios.all()[0]!.id, { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } }).world;
const span = Array.from({ length: 17 }, (_, i) => i - 8);
const tiles = span.flatMap((cy) => span.map((cx) => worldMapChunkDb.getChunk(world, cx, cy)));
const mountains = tiles.filter((t) => t.nature === 'mountains');

describe('the wild', () => {
  it('has every kind of country, and mountains only out of town', () => {
    expect(new Set(tiles.map((t) => t.nature).filter(Boolean))).toEqual(
      new Set(['forest', 'lake', 'farm', 'hills', 'mountains', 'moor', 'marsh', 'meadow']),
    );
    for (const t of tiles) expect(worldMapChunkDb.mountainsAt(world, t.cx, t.cy) && !t.curated).toBe(t.nature === 'mountains');
    for (const m of mountains) expect(tiles.some((t) => t.curated && Math.max(Math.abs(t.cx - m.cx), Math.abs(t.cy - m.cy)) < 2)).toBe(false);
  });

  it('keeps paths and roads clear of crags, and trees below the tree line', () => {
    const open = new OpenWorld(world);
    let crags = 0;
    for (const m of mountains.slice(0, 8)) {
      const c = open.chunk(m.cx, m.cy);
      crags += c.objects.filter((o) => o.kind === 'crag').length;
      for (const p of m.landmarks.filter((l) => l.kind === 'path'))
        for (const [a, b] of samplePath(p.path!, 16)) {
          const [x, z] = [m.cx * CHUNK_METRES + a * METRES_PER_UNIT, m.cy * CHUNK_METRES + b * METRES_PER_UNIT];
          if (Math.floor(x / CHUNK_METRES) === m.cx && Math.floor(z / CHUNK_METRES) === m.cy)
            expect(open.blocked(x, z, 0.4), `${m.key} ${a} ${b}`).toBe(false);
        }
      for (const o of c.objects.filter(isTree)) expect(upMountain(c.land!.patch.peaks, o.x, o.z)).toBeGreaterThanOrEqual(TREE_LINE);
    }
    expect(crags).toBeGreaterThan(80);
  });

  it('brings a path right up to every cave', () => {
    const caves = tiles.flatMap((t) => t.landmarks.filter((l) => l.kind === 'cave').map((l) => [t, l] as const));
    expect(caves.length).toBeGreaterThan(15);
    for (const [t, l] of caves) {
      const near = Math.min(...t.landmarks.filter((p) => p.kind === 'path').map((p) => distanceTo(samplePath(p.path!), l.x, l.y + 14)));
      expect(near).toBeLessThan(1);
    }
  });

  it('makes rocks the same every time, closed and inside their box', () => {
    for (let seed = 1; seed < 30; seed++) {
      const make = () => rock(0, 0, 0, 4, 1 + (seed % 9), 3, '#888888', seededRandom(seed));
      const faces = rockFaces(make());
      expect(faces).toEqual(rockFaces(make()));
      const edges = new Map<string, number>();
      for (const f of faces)
        f.pts.forEach((p, i) => {
          expect(Math.abs(p[0])).toBeLessThan(2.2);
          expect(Math.abs(p[2])).toBeLessThan(1.65);
          const key = [p, f.pts[(i + 1) % 3]!]
            .map((q) => q.join())
            .sort()
            .join('|');
          edges.set(key, (edges.get(key) ?? 0) + 1);
        });
      // Only the foot is open: every other edge is shared by two faces.
      const open = [...edges].filter(([, n]) => n !== 2).map(([k]) => k);
      for (const k of open) expect(k.split('|').every((p) => p.split(',')[1] === '0')).toBe(true);
    }
    const [turned] = turnParts([rock(1, 0, 0, 4, 2, 3, '#888888', seededRandom(3), { lean: [1, 0] })], 1);
    expect(turned).toMatchObject({ w: 3, d: 4 });
    expect(turned!.lean![1]).toBe(-1);
  });

  it('shows far mountains in the direction they really stand', () => {
    const m = mountains[0]!;
    const [mx, mz] = [(m.cx + 0.5) * CHUNK_METRES, (m.cy + 0.5) * CHUNK_METRES];
    // From three tiles west of it, east is `atan2(1, 0)`.
    const seen = skylineAt(world, mx - 3 * CHUNK_METRES, mz);
    expect(Math.max(...[-0.12, -0.06, 0, 0.06, 0.12].map((d) => seen(Math.PI / 2 + d)))).toBeGreaterThan(0.05);
  });
});
