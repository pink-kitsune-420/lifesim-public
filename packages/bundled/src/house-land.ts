// Where a house could stand: open country beside a town, level and dry, clear of roads, wires, works and other houses. One rule
// for everybody, whether they walk about looking for a spot or ask for one.
import { spotId } from '@lifesim/mod-core-life';
import { CELL, DEEPEST, houseBox, housesOf, LEAST, setLandFinder, WIDEST, type House, type LandSpot } from '@lifesim/mod-building';
import type { Id, World } from '@lifesim/engine';
import { CHUNK_METRES, landPatch, METRES_PER_UNIT, type LandPatch } from './land';
import { standsClear } from './power-lines';
import { groundOfTile, worldMapChunkDb, type WorldMapChunk } from './world-map-chunks';

/** Room kept free round a house. */
const APART = 5;
/** How much the ground may fall from one side of it to the other. */
const SLOPE = 0.9;
const NOT_THERE = new Set(['field', 'lake', 'water-body', 'mooring', 'pier', 'town-wall', 'gatehouse', 'tower']);

const patches = new WeakMap<WorldMapChunk, LandPatch | null>();
function heightAt(world: World, x: number, z: number): number {
  const [cx, cy] = [Math.floor(x / CHUNK_METRES), Math.floor(z / CHUNK_METRES)];
  const chunk = worldMapChunkDb.getChunk(world, cx, cy);
  let patch = patches.get(chunk);
  if (patch === undefined) patches.set(chunk, (patch = landPatch(cx, cy, (a, b) => worldMapChunkDb.getChunk(world, a, b))));
  return patch?.at(x, z) ?? 0;
}
/** How high the ground under a world rectangle lies: at its lowest and at its highest. */
export function lieOfBox(world: World, minX: number, maxX: number, minZ: number, maxZ: number): { low: number; high: number } {
  const xs = [minX, (minX + maxX) / 2, maxX];
  const zs = [minZ, (minZ + maxZ) / 2, maxZ];
  const hs = xs.flatMap((x) => zs.map((z) => heightAt(world, x, z)));
  return { low: Math.min(...hs), high: Math.max(...hs) };
}
/** How high the ground under a house lies: at its lowest and at its highest. */
export function lieOfHouse(world: World, h: Pick<House, 'at' | 'frame' | 'draft'>): { low: number; high: number } {
  const b = houseBox(h);
  return lieOfBox(world, b.minX, b.maxX, b.minZ, b.maxZ);
}
/** How high the ground under a house of `w × d` 3 m squares centred at `(x, z)` lies. */
export function lieOf(world: World, x: number, z: number, w: number, d: number): { low: number; high: number } {
  const [hw, hd] = [(w * CELL) / 2, (d * CELL) / 2];
  return lieOfBox(world, x - hw, x + hw, z - hd, z + hd);
}

/** Whether a house of so many 3 m squares could stand around a point. `but` is one that may be in the way: itself. */
export function houseFits(world: World, x: number, z: number, w: number, d: number, but?: string): boolean {
  const [hw, hd] = [(w * CELL) / 2, (d * CELL) / 2];
  const [cx, cy] = [Math.floor(x / CHUNK_METRES), Math.floor(z / CHUNK_METRES)];
  const chunk = worldMapChunkDb.getChunk(world, cx, cy);
  if (chunk.curated || chunk.works || chunk.field || chunk.kind === 'water' || chunk.kind === 'space' || groundOfTile(world, cx)?.adrift)
    return false;
  // All of it on one tile, with its front step.
  const [ox, oz] = [cx * CHUNK_METRES, cy * CHUNK_METRES];
  if (x - hw < ox + 3 || x + hw > ox + CHUNK_METRES - 3 || z - hd < oz + 3 || z + hd > oz + CHUNK_METRES - 4) return false;
  for (let a = -hw - 1; a <= hw + 1.01; a += (2 * hw + 2) / 4)
    for (let b = -hd - 1; b <= hd + 1.01; b += (2 * hd + 2) / 4) if (standsClear(chunk, { x: x + a, z: z + b }) !== 'clear') return false;
  for (const l of chunk.landmarks) {
    if (!NOT_THERE.has(l.kind) || l.path) continue;
    const [lx, lz] = [ox + l.x * METRES_PER_UNIT, oz + l.y * METRES_PER_UNIT];
    const [lw, ld] = [((l.w ?? 20) * METRES_PER_UNIT) / 2, ((l.h ?? 20) * METRES_PER_UNIT) / 2];
    if (Math.abs(lx - x) < lw + hw + 2 && Math.abs(lz - z) < ld + hd + 2) return false;
  }
  const { pylons, spans, substations } = worldMapChunkDb.power(world);
  const within = (p: { x: number; z: number }, m: number) => Math.abs(p.x - x) < hw + m && Math.abs(p.z - z) < hd + m;
  if (pylons.some((p) => within(p, 6)) || substations.some((p) => within(p, 14)) || worldMapChunkDb.water(world).things.some((p) => within(p, 14)))
    return false;
  // Nobody builds under the high lines.
  if (
    spans.some(({ a, b }) => {
      const long = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / long ** 2));
      return Math.hypot(a.x + (b.x - a.x) * t - x, a.z + (b.z - a.z) * t - z) < Math.hypot(hw, hd) + 5;
    })
  )
    return false;
  for (const h of Object.values(housesOf(world))) {
    if (h.id === but) continue;
    const b = houseBox(h);
    if (Math.abs(b.cx - x) < hw + b.w / 2 + APART && Math.abs(b.cz - z) < hd + b.d / 2 + APART) return false;
  }
  const { low, high } = lieOf(world, x, z, w, d);
  return high - low <= SLOPE;
}

/** The town that land belongs to: the nearest on the same ground. */
function townBy(world: World, cx: number, cy: number): Id | null {
  const ground = groundOfTile(world, cx)?.id;
  let best: { id: Id; far: number } | null = null;
  for (const [id, c] of worldMapChunkDb.layout(world).cities) {
    if (world.districts[id]?.ground !== ground) continue;
    const far = Math.hypot(c.cx - cx, c.cy - cy);
    if (!best || far < best.far) best = { id, far };
  }
  return best && best.far <= 4.5 ? best.id : null;
}

const houseKeyCache = new WeakMap<object, string>();
const houseKey = (world: World): string => {
  const raw = world.flags.houses as unknown as object | undefined;
  if (!raw || typeof raw !== 'object') return '';
  let cached = houseKeyCache.get(raw);
  if (cached === undefined) {
    cached = Object.values(housesOf(world))
      .map((h) => {
        const b = houseBox(h);
        return `${h.id}/${b.w}/${b.d}`;
      })
      .join('|');
    houseKeyCache.set(raw, cached);
  }
  return cached;
};

const tidy = (n: number) => Math.round(n * 2) / 2;
let last: { key: string; world: World; spot: LandSpot | null } | null = null;
/** The largest house there is room for around a point, or null. `own` is one that stands there and is to be made larger. */
export function landAround(world: World, x: number, z: number, own?: string): LandSpot | null {
  const at = { x: tidy(x), z: tidy(z) };
  const key = `${spotId(at.x, at.z)}|${own ?? ''}|${houseKey(world)}|${world.flags.townPlan ? 1 : 0}`;
  if (last?.key === key && last.world === world) return last.spot;
  const district = townBy(world, Math.floor(at.x / CHUNK_METRES), Math.floor(at.z / CHUNK_METRES));
  let spot: LandSpot | null = null;
  if (district && houseFits(world, at.x, at.z, LEAST, LEAST, own)) {
    let [w, d] = [LEAST, LEAST];
    while (w < Math.max(WIDEST, 8) && houseFits(world, at.x, at.z, w + 1, d, own)) w++;
    while (d < Math.max(DEEPEST, 8) && houseFits(world, at.x, at.z, w, d + 1, own)) d++;
    spot = { ...at, w, d, district };
  }
  last = { key, world, spot };
  return spot;
}

/** What was found for a town as it is laid out now. Asked for every time somebody looks at what they could do. */
const found = new WeakMap<object, Map<string, LandSpot | null>>();
/** Somewhere outside a district for a house of so many squares, as near to it and to a road as there is. */
export function landOutside(world: World, district: Id, w: number, d: number): LandSpot | null {
  const layout = worldMapChunkDb.layout(world);
  let known = found.get(layout);
  if (!known) found.set(layout, (known = new Map()));
  const key = [district, w, d, houseKey(world)].join('|');
  let spot = known.get(key);
  if (spot === undefined) known.set(key, (spot = searchOutside(world, district, w, d)));
  return spot && { ...spot };
}
function searchOutside(world: World, district: Id, w: number, d: number): LandSpot | null {
  const home = worldMapChunkDb.layout(world).cities.get(district);
  if (!home) return null;
  const tiles: { cx: number; cy: number; far: number }[] = [];
  for (let dy = -3; dy <= 3; dy++)
    for (let dx = -3; dx <= 3; dx++) if (dx || dy) tiles.push({ cx: home.cx + dx, cy: home.cy + dy, far: Math.hypot(dx, dy) });
  for (const t of tiles.sort((a, b) => a.far - b.far || a.cx - b.cx || a.cy - b.cy)) {
    if (townBy(world, t.cx, t.cy) !== district && t.far > 1.5) continue;
    const roads = worldMapChunkDb.getChunk(world, t.cx, t.cy).roads;
    const spots: { x: number; z: number; far: number }[] = [];
    for (let i = 14; i < CHUNK_METRES - 10; i += 8)
      for (let j = 14; j < CHUNK_METRES - 10; j += 8) {
        const toRoad = Math.min(...roads.map((r) => METRES_PER_UNIT * (r.y1 === r.y2 ? Math.abs(r.y1 - j / METRES_PER_UNIT) : Math.abs(r.x1 - i / METRES_PER_UNIT))), 96); // prettier-ignore
        spots.push({ x: t.cx * CHUNK_METRES + i, z: t.cy * CHUNK_METRES + j, far: Math.abs(toRoad - 22) });
      }
    const at = spots.sort((a, b) => a.far - b.far || a.x - b.x || a.z - b.z).find((p) => houseFits(world, p.x, p.z, w, d));
    if (at) return { x: at.x, z: at.z, w, d, district };
  }
  return null;
}
setLandFinder(landOutside);
