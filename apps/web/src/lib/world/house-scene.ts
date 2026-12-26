import { HOUSE_PARTS, housesOf, lieOf, piecesOf, spansOf, CHUNK_METRES, type BuildingPart, type House, type HousePlan } from '@lifesim/bundled';
import type { Game, World } from '@lifesim/engine';
import { heapsOf, houseParts, houseSeed, houseSize, plinthOf, riseOf, scaffold, trestles, type HouseLook } from './house-parts';
import { isTree, type OutdoorChunk, type OutdoorObject } from './open-world';
import { box, type PropPart } from './prop-parts';
import type { WorldAABB } from './world-interfaces';

// Houses people build, where they stand in the open world: the house itself as far as it has got, and the site around it.

/** How many heaps of material lie one behind the other, and how far apart the rows are. */
const heapRow = (d: number) => Math.floor(d / 1.8) + 1;
const ROWS_APART = 2.9;
/** What a tile looks different for as its houses go up. */
export const houseLook = (world: World, cx: number, cy: number): string =>
  Object.values(housesOf(world))
    .filter((h) => onTile(h, cx, cy))
    .map((h) => [h.id, h.todo.length, !!h.crew, h.place, JSON.stringify(h.stock), JSON.stringify(h.plan), lived(world, h)].join('/'))
    .join('|');
const onTile = (h: House, cx: number, cy: number) => Math.floor(h.at.x / CHUNK_METRES) === cx && Math.floor(h.at.z / CHUNK_METRES) === cy;
const lived = (world: World, h: House): boolean => !!h.place && Object.values(world.characters).some((c) => c.homeId === h.place);

/** What a house can be made of, and what lies beside it, as the game has them. */
export interface Book {
  part(id: string | undefined): BuildingPart | undefined;
  tags(item: string): readonly string[];
}
const usual = new Map(HOUSE_PARTS.map((p) => [p.id, p]));
export const usualBook: Book = { part: (id) => usual.get(id ?? ''), tags: () => [] };
export const bookOf = (game: Game): Book => ({
  part: (id) => game.content.customRegistry<BuildingPart>('building-parts')?.get(id ?? ''),
  tags: (item) => game.content.items.get(item)?.tags ?? [],
});

const windowsIn = (world: World): HouseLook['windows'] =>
  world.flags.worldKit === 'medieval' ? 'shutters' : world.flags.worldKit === 'ruined' ? 'boards' : 'glass';
function lookOfHouse(world: World, h: House, book: Book): HouseLook {
  const pieces = piecesOf(h.plan, spansOf(h.plan, book.part));
  const todo = new Set(h.todo);
  const wired = !!h.plan.parts.wiring && !pieces.some((p) => p.kind === 'wiring' && todo.has(p.id));
  const { low, high } = lieOf(world, h.at.x, h.at.z, h.plan.w, h.plan.d);
  return {
    pieces,
    up: new Set(pieces.map((p) => p.id).filter((id) => !todo.has(id))),
    part: (p) => book.part(h.plan.parts[p.kind]),
    fall: high - low,
    windows: windowsIn(world),
    light: !lived(world, h) ? null : wired ? 'lamp' : 'candle',
    seed: houseSeed(h.id),
  };
}

const tall = (parts: readonly PropPart[]) => parts.reduce((m, p) => Math.max(m, p.y + p.h), 0);
/** A finished house as it would look, standing by itself. */
export function drawnHouse(game: Game, plan: HousePlan, seed: number): OutdoorObject {
  const book = bookOf(game);
  const pieces = piecesOf(plan, spansOf(plan, book.part));
  const parts = houseParts(plan, {
    pieces,
    up: new Set(pieces.map((p) => p.id)),
    part: (p) => book.part(plan.parts[p.kind]),
    fall: 0,
    windows: windowsIn(game.world),
    light: null,
    seed,
  });
  const { w, d } = houseSize(plan);
  return { id: 'drawn', kind: 'building', x: 0, y: 0, z: 0, w, d, h: tall(parts), parts, solid: true };
}
/** A house and what stands about it, as things in the world. */
export function houseObjects(
  world: World,
  h: House,
  book: Book,
  groundAt: (x: number, z: number) => number,
): { things: OutdoorObject[]; solid: WorldAABB | null } {
  const look = lookOfHouse(world, h, book);
  const { w, d } = houseSize(h.plan);
  const y = lieOf(world, h.at.x, h.at.z, h.plan.w, h.plan.d).low;
  const parts = houseParts(h.plan, look);
  const key = `house:${h.id}`;
  const stamp = `${h.todo.length}.${look.light ?? ''}`;
  const things: OutdoorObject[] = [
    {
      id: `${key}!${stamp}`,
      kind: 'building',
      x: h.at.x,
      y,
      z: h.at.z,
      w,
      d,
      h: tall(parts),
      parts,
      solid: false,
      ...(h.place ? { placeId: h.place } : {}),
    },
  ];
  const beside = (id: string, x: number, z: number, wide: number, deep: number, made: PropPart[], solid = true) =>
    things.push({ id: `${key}:${id}!${stamp}`, kind: 'site', x, y: groundAt(x, z), z, w: wide, d: deep, h: tall(made), parts: made, solid });
  const kinds = (kind: string) => look.pieces.filter((p) => p.kind === kind);
  const up = (list: typeof look.pieces) => list.length > 0 && list.every((p) => look.up.has(p.id));
  const row = heapRow(d);
  heapsOf(h.stock, book.tags, look.seed).forEach((made, i) => {
    beside(`heap${i}`, h.at.x + w / 2 + 1.7 + Math.floor(i / row) * ROWS_APART, h.at.z - d / 2 + 0.8 + (i % row) * 1.8, 1.8, 1.1, made);
  });
  if (h.todo.length && look.up.size) {
    if (kinds('wall').some((p) => look.up.has(p.id)) && !up(kinds('roof')))
      beside('scaffold', h.at.x - w / 2 - 0.85, h.at.z, 1, d, scaffold(h.plan, look.fall));
    beside('trestles', h.at.x - w / 2 + 1, h.at.z + d / 2 + 2.6, 2.3, 0.8, trestles());
  }
  if (!look.pieces.some((p) => p.kind === 'footing' && look.up.has(p.id))) return { things, solid: null };
  const closed = up(kinds('wall')) && up(kinds('roof'));
  const eaves = plinthOf(look.fall) + h.plan.floors.length * 2.9;
  const rise = riseOf(h.plan.d, book.part(h.plan.parts.roof)?.look.style ?? '');
  const solid: WorldAABB = {
    minX: h.at.x - w / 2,
    maxX: h.at.x + w / 2,
    minZ: h.at.z - d / 2,
    maxZ: h.at.z + d / 2,
    baseM: y,
    // Until there is a door to go in by, it is somebody's building site.
    heightM: closed ? eaves + rise : Math.max(1.4, Math.min(eaves, tall(parts))),
    ...(closed ? { roof: { from: eaves, rise, across: false } } : {}),
  };
  return { things, solid };
}
const EARTH = '#a58a62';
/** A tile with the houses that stand on it: what grew there is gone, and the ground round a site is trodden bare. */
export function withHouses(world: World, c: OutdoorChunk, book: Book, season: (o: OutdoorObject) => PropPart[]): OutdoorChunk {
  const here = Object.values(housesOf(world)).filter((h) => onTile(h, c.cx, c.cy));
  if (!here.length) return c;
  const groundAt = (x: number, z: number) => c.land?.patch.at(x, z) ?? 0;
  const ground = [...c.ground];
  const objects: OutdoorObject[] = [];
  const solids: WorldAABB[] = [];
  const doors = [...c.doors];
  const cleared = (x: number, z: number, more: number) =>
    here.some((h) => {
      const { w, d } = houseSize(h.plan);
      const heaps = Object.keys(h.stock).length;
      const yard = heaps ? 0.5 + ROWS_APART * Math.ceil(heaps / heapRow(d)) : 0.6;
      return x > h.at.x - w / 2 - 1.6 - more && x < h.at.x + w / 2 + yard + more && z > h.at.z - d / 2 - 1 - more && z < h.at.z + d / 2 + 2.6 + more;
    });
  for (const h of here) {
    const { w, d } = houseSize(h.plan);
    const front = h.at.z + d / 2;
    if (h.todo.length) ground.push({ ...box(h.at.x + 0.6, 0.012, h.at.z + 0.7, w + 3.4, 0.01, d + 3.2, EARTH) });
    const made = houseObjects(world, h, book, groundAt);
    for (const o of made.things) objects.push({ ...o, parts: season(o) });
    if (made.solid) solids.push(made.solid);
    for (const o of made.things)
      if (o.solid) solids.push({ minX: o.x - o.w / 2, maxX: o.x + o.w / 2, minZ: o.z - o.d / 2, maxZ: o.z + o.d / 2, baseM: o.y, heightM: o.h });
    const at = Object.entries(h.plan.open).find(([k, o]) => o === 'door' && k.startsWith('0:s:'))?.[0];
    const x = h.at.x + (Number(at?.split(':')[2] ?? 0) + 0.5 - h.plan.w / 2) * 3;
    if (!h.todo.length) ground.push(box(x, 0.012, front + 1.5, 1.5, 0.01, 3, '#b7ab95'));
    if (h.place) doors.push({ placeId: h.place, label: h.name, x, z: front + 0.9, openAir: false });
  }
  const gone = c.objects.filter(
    (o) => (isTree(o) || !o.solid || o.kind === 'rock' || o.kind === 'bush') && !o.strung && cleared(o.x, o.z, isTree(o) ? 1.2 : 0.3),
  );
  const was = new Set(gone.map((o) => `${o.x.toFixed(2)}:${o.z.toFixed(2)}`));
  return {
    ...c,
    ground,
    land: c.land && { ...c.land, ground },
    objects: [...c.objects.filter((o) => !gone.includes(o)), ...objects],
    solids: [...c.solids.filter((b) => !was.has(`${((b.minX + b.maxX) / 2).toFixed(2)}:${((b.minZ + b.maxZ) / 2).toFixed(2)}`)), ...solids],
    doors,
    puddles: c.puddles.filter((p) => !cleared(p.x, p.z, 0)),
  };
}
