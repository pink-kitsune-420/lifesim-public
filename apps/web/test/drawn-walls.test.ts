import { describe, expect, it, vi } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, packStrokes, unpackStrokes, WIDTHS, worldMapChunkDb, type PenStroke } from '@lifesim/bundled';
import { houseOf, partOf, patchesUnder, SIDES, wallBeside, type ShownDrawing, type WallSpot } from '../src/lib/world/drawn-walls';
import { DrawnWalls } from '../src/lib/world/drawn-walls-3d';
import type { OutdoorObject } from '../src/lib/world/open-world';
import { SeenDrawings } from '../src/lib/world/seen-drawings';
import { TownWalls } from '../src/lib/world/town-walls';
import * as THREE from 'three';
import { createWorldMaterials } from '../src/lib/world/prop-mesh';
import { StreetScene } from '../src/lib/world/street-scene';
import { WorldController } from '../src/lib/world/world-controller';
import type { PropPart } from '../src/lib/world/prop-parts';

const make = (setting: string) => {
  const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS));
  const sc = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === setting)!;
  const game = Game.create(content, sc.id, { seed: 3, player: { name: 'Wren', pronouns: 'she', age: 27 } });
  const open = new WorldController(game).getOpenWorld();
  const objects = worldMapChunkDb.curatedChunks(game.world).flatMap((c) => open.chunk(c.cx, c.cy).objects);
  return { game, open, houses: objects.filter((o) => o.kind === 'building' && !o.afloat) };
};
const LINE: PenStroke = { color: 5, width: 2, points: [[0.1, 0.5], [0.5, 0.2], [0.9, 0.5]] }; // prettier-ignore
const shown = (spot: WallSpot, over: Partial<ShownDrawing> = {}): ShownDrawing => {
  const { o: _, ...at } = spot;
  return { ...at, n: 1, tool: 'spray', look: 'spray', strokes: packStrokes([LINE]), ...over };
};
/** Steps back from a side of a house until the wall there is in reach. */
const reach = (o: OutdoorObject, face: 'z' | '-z' | 'x' | '-x', along = 0) => {
  const { out, right } = SIDES[face];
  const half = out[0] ? o.w / 2 : o.d / 2;
  for (let off = 1.4; off > -4; off -= 0.4) {
    const spot = wallBeside([o], { x: o.x + out[0] * (half + off) + right[0] * along, y: o.y, z: o.z + out[1] * (half + off) + right[1] * along });
    if (spot) return spot;
  }
  return null;
};
/** A page with canvases that count what is drawn on them. */
function page() {
  const calls = { stroke: 0 };
  const pen = new Proxy({} as Record<string, unknown>, {
    get: (own, k) => own[k as string] ?? (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === 'measureText' ? () => ({ width: 10 }) : k === 'stroke' ? () => calls.stroke++ : () => ({ addColorStop() {} })), // prettier-ignore
    set: (own, k, v) => ((own[k as string] = v), true),
  });
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => pen }) });
  return calls;
}

const CITY = make('city');
const HOME = CITY.houses.find((o) => o.placeId === CITY.game.player.homeId)!;

/** A tower or a dome: no flat wall anywhere. */
const round = (o: OutdoorObject) => [...o.parts].sort((a, b) => b.w * b.h * b.d - a.w * a.h * a.d)[0]!.s !== 'box';

describe('a wall to draw on', () => {
  it.each(['city', 'aldermere', 'sunreach', 'wrenfield', 'farlight'])('is there on the houses of %s', (setting) => {
    const { houses } = make(setting);
    const big = houses.filter((o) => o.w > 4 && o.d > 4 && !round(o)).slice(0, 80);
    expect(big.length).toBeGreaterThan(4);
    const without = big.filter((o) => !(['z', '-z', 'x', '-x'] as const).some((f) => [-o.w / 4, 0, o.w / 4].some((a) => reach(o, f, a))));
    expect(without.map((o) => o.label ?? o.id)).toEqual([]);
  });
  it('is only within arm’s reach, faces whoever stands there, and keeps clear of the windows where it can', () => {
    const spot = reach(HOME, 'z', 2)!;
    expect(spot).toMatchObject({ face: 'z', place: HOME.placeId });
    expect(wallBeside([HOME], { x: spot.x, y: HOME.y, z: spot.z + 1.8 })).not.toBeNull();
    expect(wallBeside([HOME], { x: spot.x, y: HOME.y, z: spot.z + 2.6 })).toBeNull();
    expect(wallBeside([HOME], { x: spot.x, y: HOME.y + 3, z: spot.z + 1 })).toBeNull();
    expect(wallBeside([], { x: spot.x, y: HOME.y, z: spot.z + 1 })).toBeNull();
    expect(houseOf(CITY.houses, spot)).toBe(HOME);
  });
  it('is found quickly enough to look for while walking', () => {
    const near = CITY.houses.filter((o) => Math.hypot(o.x - HOME.x, o.z - HOME.z) < 40);
    const me = { x: HOME.x + 2, y: HOME.y, z: HOME.z + HOME.d / 2 + 0.6 };
    for (let i = 0; i < 200; i++) wallBeside(near, me);
    const from = performance.now();
    for (let i = 0; i < 200; i++) wallBeside(near, me);
    expect((performance.now() - from) / 200).toBeLessThan(1);
  });
});

describe('paint', () => {
  it('lies on the wall and whatever stands out of it, and never on the glass', () => {
    const box = (over: Partial<PropPart>): PropPart => ({ s: 'box', x: 0, y: 0, z: 0, w: 6, h: 4, d: 6, c: '#aa6644', finish: 'brick', ...over }) as PropPart; // prettier-ignore
    const parts = [box({}), box({ x: -1, y: 1, z: 3, w: 0.2, h: 1, d: 0.1, finish: undefined }), box({ x: 1, y: 1, z: 3.02, w: 1, h: 1, d: 0.02, pane: 0 } as never), box({ z: 5, d: 0.2 })]; // prettier-ignore
    const got = patchesUnder({ x: 10, z: 10 }, parts, { x: 10, y: 0.5, z: 13, face: 'z', w: 4, h: 2 });
    expect(got).toHaveLength(2);
    expect(got[0]).toEqual({ u0: 0, u1: 1, v0: 0, v1: 1, out: 0 });
    expect(got[1]!.out).toBeCloseTo(0.05);
    expect([got[1]!.u0, got[1]!.u1, got[1]!.v0, got[1]!.v1].map((v) => +v.toFixed(3))).toEqual([0.225, 0.275, 0.25, 0.75]);
    // The same on the other three sides.
    for (const [face, x, z] of [['-z', 10, 7], ['x', 13, 10], ['-x', 7, 10]] as const) expect(patchesUnder({ x: 10, z: 10 }, parts.slice(0, 1), { x, y: 0.5, z, face, w: 4, h: 2 })).toHaveLength(1); // prettier-ignore
  });
  it('goes up line by line', () => {
    const two = unpackStrokes(packStrokes([LINE, LINE]));
    const count = (k: number) => partOf(two, k).map((s) => s.points.length);
    expect([count(0), count(0.5), count(0.67), count(1), count(9)]).toEqual([[], [3], [3, 1], [3, 3], [3, 3]]);
    expect(WIDTHS[2]).toBeGreaterThan(0);
  });
});

describe('drawings in the street', () => {
  it('are the same list until something changes', () => {
    const { game, open } = make('city');
    const seen = new SeenDrawings(new TownWalls(() => game.world));
    const at = { x: 0, z: 0 };
    const look = (draft: ShownDrawing | null = null) => seen.of(game, open, at, draft);
    expect(look()).toBe(look());
    const { o: _, ...spot } = reach(HOME, 'z', 2)!;
    const put = (x: number) => game.emit('drawing.made', { by: game.player.id, tool: 'spray', ...spot, x, z: 0, strokes: packStrokes([LINE]) });
    put(3);
    put(300);
    expect(look().map((d) => d.x)).toEqual([3]);
    expect(look()).toBe(look());
    const draft = shown(reach(HOME, 'z', 2)!, { n: 0 });
    expect(look(draft)).toHaveLength(2);
    expect(look()).toHaveLength(1);
    game.emit('flag.set', { who: game.player.id, key: 'hiddenDrawings', value: [1] });
    expect(look()).toHaveLength(0);
  });
  it('hang on their house, are repainted only when they change, and go with it', () => {
    const calls = page();
    const walls = new DrawnWalls();
    const spot = reach(HOME, 'z', 2)!;
    const d = shown(spot);
    let there: { o: OutdoorObject; parts: OutdoorObject['parts']; shown: boolean } | null = { o: HOME, parts: HOME.parts, shown: true };
    const show = (...list: ShownDrawing[]) => walls.update(list, () => there);
    show(d);
    const mesh = walls.group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    expect(mesh.geometry.getAttribute('position').count).toBeGreaterThanOrEqual(4);
    // Every corner of it lies on the front of the house, facing out.
    mesh.geometry.computeVertexNormals();
    expect(mesh.geometry.getAttribute('normal').getZ(0)).toBeCloseTo(1);
    const [painted, laid] = [calls.stroke, mesh.geometry];
    show({ ...d });
    expect([calls.stroke, mesh.geometry]).toEqual([painted, laid]);
    show({ ...d, strokes: packStrokes([LINE, LINE]) });
    expect(calls.stroke).toBeGreaterThan(painted);
    walls.setLight(0.4);
    expect(mesh.material.color.r).toBeCloseTo(0.4);
    there = { ...there, shown: false };
    show(d);
    expect(mesh.visible).toBe(false);
    there = null;
    show(d);
    expect(walls.count).toBe(0);
    vi.unstubAllGlobals();
  });
  it('look for their house once, not in every picture', () => {
    page();
    const mats = createWorldMaterials({ cel: true, ink: '#24242c' });
    const street = new StreetScene(mats);
    for (let i = 0; i < 12; i++) street.update(CITY.open, HOME.x, HOME.z + 8);
    const list = [shown(reach(HOME, 'z', 2)!)];
    street.setDrawings(list);
    const walls = street.group.getObjectByName('drawn_walls')!;
    expect(walls.children).toHaveLength(1);
    const { placeId } = HOME;
    let asked = 0;
    Object.defineProperty(HOME, 'placeId', { configurable: true, enumerable: true, get: () => (asked++, placeId) });
    street.setDrawings(list);
    Object.defineProperty(HOME, 'placeId', { configurable: true, enumerable: true, writable: true, value: placeId });
    expect(asked).toBe(0);
    expect(walls.children).toHaveLength(1);
    street.dispose();
    expect(walls.children).toHaveLength(0);
    mats.dispose();
    vi.unstubAllGlobals();
  });
  it('take the place of the sign somebody painted themselves, until it is taken down', () => {
    page();
    const mats = createWorldMaterials({ cel: true, ink: '#24242c' });
    const street = new StreetScene(mats);
    for (let i = 0; i < 12; i++) street.update(CITY.open, HOME.x, HOME.z + 8);
    const looks = () => street.group.getObjectByName('street_signs')!.children.map((m) => (m as THREE.Mesh).material);
    const before = looks();
    const sign = shown(reach(HOME, 'z', 2)!, { sign: true, place: HOME.placeId! });
    street.setDrawings([sign]);
    const own = looks();
    expect(own.filter((m, i) => m !== before[i])).toHaveLength(1);
    street.setDrawings([]);
    expect(looks()).toEqual(before);
    street.dispose();
    mats.dispose();
    vi.unstubAllGlobals();
  });
});
