import {
  BUILTIN_FURNITURE,
  BUNDLED_MODS,
  DEFAULT_MODS,
  findLand,
  housesOf,
  newHouse,
  readyPlans,
  type FurnitureDesign,
  type House,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { designsIn, layoutOf, layoutOfItem, readLayout } from '../src/lib/export/building-layout';
import { BUILDING_BLUEPRINT_FORMAT } from '../src/lib/export/asset-catalog-exporter';
import { parseCreatorImportFile } from '../src/lib/export/asset-importer';
import { ExportMaterials, laySurface } from '../src/lib/export/export-materials';
import { buildExportSceneRoot, exportSceneToStl } from '../src/lib/export/scene-exporter';
import { piecesOf, splitParts } from '../src/lib/export/split-parts';
import { bakeTile, tileSize } from '../src/lib/export/surface-tiles';
import { bookOf, houseObjects } from '../src/lib/world/house-scene';
import { buildPartsMesh, createWorldMaterials, standInFor, type PlacedParts } from '../src/lib/world/prop-mesh';
import { buildProp, DEFAULT_PROP_COLORS, turnParts, type WallFinish } from '../src/lib/world/prop-parts';
import { RIDES, rideLook } from '../src/lib/world/vehicles';

const SURFACES: WallFinish[] = [
  'brick', 'ashlar', 'rubble', 'plaster', 'boards', 'tiles', 'slate', 'thatch', 'setts', 'flags', 'asphalt', 'seamed', 'earth',
  'grain', 'weave', 'leather', 'metal', 'iron', 'glaze', 'marble',
]; // prettier-ignore

const mats = createWorldMaterials({ cel: false, ink: null });
const mesh = (...items: PlacedParts[]) => buildPartsMesh(items, mats, { ink: false, shadows: false });
const prop = (kind: 'sofa' | 'bed' | 'table' | 'fridge', x: number, z: number): PlacedParts => ({
  kind,
  x,
  y: 0,
  z,
  parts: buildProp(kind, 1.4, 0.8, DEFAULT_PROP_COLORS, 1),
});
const take = (group: THREE.Object3D, near?: { at: { x: number; z: number }; radius: number }) =>
  splitParts(group, { materials: new ExportMaterials(false), shapes: [], ...(near ? { near } : {}) })!;
const triangles = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position')!.count) / 3;
const namesIn = (root: THREE.Object3D) => {
  const out: string[] = [];
  root.traverse((o) => o instanceof THREE.Mesh && out.push(o.name));
  return out;
};

describe('the pictures of surfaces', () => {
  it('join on every side', () => {
    for (const finish of SURFACES) {
      const tile = bakeTile(finish);
      if (!tile) continue;
      const { width: w, height: h } = tile;
      const at = (x: number, y: number) => tile.colour[((y + h) % h) * w * 4 + ((x + w) % w) * 4]!;
      // The step over the edge is no larger than the steps inside.
      const step = (dx: number, dy: number, lines: number[]) => {
        const all = lines.map((i) => {
          let sum = 0;
          const n = dx ? h : w;
          for (let k = 0; k < n; k++) sum += Math.abs(dx ? at(i, k) - at(i - 1, k) : at(k, i) - at(k, i - 1));
          return sum / n;
        });
        return { edge: all[0]!, inside: Math.max(...all.slice(1)) };
      };
      for (const [dx, dy, n] of [
        [1, 0, w],
        [0, 1, h],
      ] as const) {
        const { edge, inside } = step(
          dx,
          dy,
          Array.from({ length: n }, (_, i) => i),
        );
        expect(edge, `${finish} ${dx ? 'sideways' : 'upwards'}`).toBeLessThanOrEqual(inside * 1.15 + 1);
      }
    }
  });

  it('are as large as they are in the world', () => {
    const size = tileSize('brick')!;
    const wall = new THREE.BoxGeometry(3, 2, 0.2).toNonIndexed();
    laySurface(wall, 'brick');
    const [pos, uv, nor] = ['position', 'uv', 'normal'].map((k) => wall.getAttribute(k)!) as [
      THREE.BufferAttribute,
      THREE.BufferAttribute,
      THREE.BufferAttribute,
    ];
    const u: number[] = [];
    const v: number[] = [];
    for (let i = 0; i < pos.count; i++) if (nor.getZ(i) > 0.9) (u.push(uv.getX(i)), v.push(uv.getY(i)));
    expect(Math.max(...u) - Math.min(...u)).toBeCloseTo(3 / size.w, 4);
    expect(Math.max(...v) - Math.min(...v)).toBeCloseTo(2 / size.h, 4);
  });
});

describe('taking a mesh apart', () => {
  it('gives every piece its name and its place, with nothing lost', () => {
    const pieces = take(mesh(prop('sofa', 2, 1), prop('bed', -2, 0), prop('fridge', 0, -3)));
    expect(pieces.map((p) => p.name).sort()).toEqual(['Bed', 'Fridge', 'Sofa']);
    const sofa = pieces.find((p) => p.name === 'Sofa')!;
    expect(sofa.sort).toBe('furniture');
    expect(sofa.mesh.position.x).toBeCloseTo(2, 1);
    expect(sofa.mesh.position.y).toBeCloseTo(0, 2);
    sofa.mesh.geometry.computeBoundingBox();
    const box = sofa.mesh.geometry.boundingBox!;
    expect(box.min.y).toBeCloseTo(0, 2);
    expect(box.max.x - box.min.x).toBeGreaterThan(1.3);
    expect(box.max.x - box.min.x).toBeLessThan(1.6);
  });

  it('lets no two boxes fight over the same side, and keeps the thing its size', () => {
    const box = (x: number, w: number, c: string) => ({ s: 'box' as const, x, y: 0, z: 0, w, h: 0.5, d: 0.8, c });
    const [piece] = piecesOf({ kind: 'sofa', x: 0, y: 0, z: 0, parts: [box(0, 2, '#446688'), box(0.9, 0.2, '#224466'), box(0.9, 0.2, '#001122')] });
    const fronts = piece!.parts.map((p) => p.z + p.d / 2);
    expect(fronts[0]).toBeCloseTo(0.4, 6);
    expect(fronts[0]! - fronts[1]!).toBeCloseTo(0.0005, 6);
    expect(fronts[1]! - fronts[2]!).toBeCloseTo(0.0005, 6);
    expect(Math.max(...piece!.parts.map((p) => p.x + p.w / 2))).toBeCloseTo(1, 6);
  });

  it('takes along all of it, however little of it is being drawn', () => {
    const group = mesh(prop('sofa', 0, 0));
    const whole = triangles(take(group)[0]!.mesh.geometry);
    group.traverse((o) => o instanceof THREE.Mesh && o.geometry.setDrawRange(0, 3));
    expect(triangles(take(group)[0]!.mesh.geometry)).toBe(whole);
  });

  it('keeps to what is near when asked to', () => {
    const group = mesh(prop('sofa', 2, 0), prop('bed', 60, 0));
    expect(take(group, { at: { x: 0, z: 0 }, radius: 20 }).map((p) => p.name)).toEqual(['Sofa']);
  });

  it('finds the wheels of a car whichever way it is parked', () => {
    const wheels = ['Wheel back left', 'Wheel back right', 'Wheel front left', 'Wheel front right'];
    for (const turns of [0, 1, 2, 3] as const) {
      const car = mesh({ kind: 'ride', label: 'car', x: 5, y: 0, z: 5, parts: turnParts(rideLook(RIDES.car!), turns) });
      const pieces = take(car);
      expect(pieces.every((p) => p.sort === 'vehicle')).toBe(true);
      expect(
        pieces
          .map((p) => p.name)
          .filter((n) => n.startsWith('Wheel'))
          .sort(),
        `${turns} quarter turns`,
      ).toEqual(wheels);
      expect(pieces.map((p) => p.name)).toContain('Body');
    }
  });
});

describe('a scene for export', () => {
  const room = () => {
    const root = new THREE.Group();
    const front = mesh({
      kind: 'building',
      x: 0,
      y: 0,
      z: 2,
      parts: [{ s: 'box', x: 0, y: 0, z: 0, w: 4, h: 2.6, d: 0.1, c: '#aa8866', finish: 'brick' }],
    });
    front.visible = false;
    front.userData.cutAway = true;
    const hidden = mesh(prop('table', 1, 1));
    hidden.visible = false;
    root.add(mesh(prop('sofa', 0, 0), prop('sofa', 2, 0)), front, hidden);
    return root;
  };
  const build = (whole: boolean) => buildExportSceneRoot({ architecture: [room()] }, { name: 'room', whole, recenterToOrigin: false });

  it('has the wall the camera hides only when asked for, and never what is hidden for another reason', () => {
    const [some, all] = [build(false), build(true)];
    const [a, b] = [namesIn(some.exportScene), namesIn(all.exportScene)];
    expect(a).toHaveLength(2);
    expect(b).toHaveLength(3);
    expect([...a, ...b].some((n) => n.startsWith('Table'))).toBe(false);
  });

  it('stands upright in millimetres for 3D printing', async () => {
    const post = mesh({ kind: 'post', x: 0, y: 0, z: 0, parts: [{ s: 'box', x: 0, y: 0, z: 0, w: 0.2, h: 1.5, d: 0.3, c: '#888888' }] });
    const res = await exportSceneToStl({ furnitureAndProps: [post] }, { name: 'post' });
    const data = new DataView(await res.blob.arrayBuffer());
    const size = [0, 1, 2].map((axis) => {
      const all: number[] = [];
      for (let t = 0; t < data.getUint32(80, true); t++)
        for (let c = 0; c < 3; c++) all.push(data.getFloat32(84 + t * 50 + 12 + c * 12 + axis * 4, true));
      return Math.max(...all) - Math.min(...all);
    });
    expect(size.map(Math.round)).toEqual([200, 300, 1500]);
  });

  it('gives no two pieces the same name', () => {
    const names = namesIn(build(true).exportScene);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('a building file', () => {
  const CITY = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  const player = { name: 'Wren Hale', pronouns: 'she' as const, age: 27 };
  function put(g: Game, district: string, left = 0, plan = 'cottage'): House {
    const ready = readyPlans(g).find((p) => p.ready.id === plan)!;
    const spot = findLand(g.world, district, ready.plan.w, ready.plan.d)!;
    const h = newHouse(g, g.player.id, spot, ready.draft);
    const entries = Object.entries(h.draft);
    const keep = left ? entries.slice(-left) : [];
    const built = left ? entries.slice(0, -left) : entries;
    const fittings = h.fittings ? Object.fromEntries(Object.entries(h.fittings).map(([k, v]) => [k, v && { ...v, done: left === 0 }])) : undefined;
    g.emit('building.house', {
      house: {
        ...h,
        frame: Object.fromEntries(built),
        draft: Object.fromEntries(keep),
        ...(fittings ? { fittings } : {}),
      },
    });
    return housesOf(g.world)[h.id]!;
  }

  it('says where everything in a house stands, as its model does', () => {
    const g = Game.create(CITY, 'city.new-in-town', { seed: 11, player });
    const h = put(g, Object.keys(g.world.districts)[0]!);
    const thing = houseObjects(g.world, h, bookOf(g), () => 0).things[0]!;
    const layout = layoutOfItem(thing);
    expect(layout.length).toBeGreaterThan(3);
    for (const p of layout) {
      expect(p.roomId, p.name).toBeTruthy();
      expect(Math.abs(p.x), p.name).toBeLessThanOrEqual(thing.w / 2 + 0.5);
      expect(Math.abs(p.z), p.name).toBeLessThanOrEqual(thing.d / 2 + 0.5);
      expect(Math.min(p.w, p.h, p.d), p.name).toBeGreaterThan(0);
      expect([0, 1, 2, 3]).toContain(p.turns);
    }
    // The model is cut from the same pieces, so the two agree.
    const made = take(mesh({ ...thing, kind: 'building', x: 0, y: 0, z: 0 })).filter((p) => p.sort === 'furniture');
    expect(made.map((p) => p.name).sort()).toEqual(layout.map((p) => p.name).sort());
    for (const [i, p] of layout.entries()) expect(made[i]!.mesh.position.y, p.name).toBeCloseTo(p.y, 1);
  });

  it('reads a house that is cut open from the whole one beside it', () => {
    const whole = mesh(prop('sofa', 1, 2));
    const cut = mesh(prop('sofa', 1, 2));
    cut.userData.cutOpen = true;
    const beside = standInFor(whole);
    beside.visible = false;
    beside.userData.cutAway = true;
    expect(layoutOf([cut, beside], 'living')).toMatchObject([{ name: 'Sofa', kind: 'sofa', x: 1, z: 2, roomId: 'living' }]);
  });

  it('comes back with its layout and designs, without what makes no sense', async () => {
    const design = structuredClone(BUILTIN_FURNITURE.starters()[0]!.design) as unknown as FurnitureDesign;
    const good = { name: 'Bench', kind: 'design', x: 1, y: 0, z: -2, w: 1, h: 0.45, d: 0.4, turns: 5, roomId: 'hall', floor: 1, design: design.id };
    const file = {
      format: BUILDING_BLUEPRINT_FORMAT,
      version: 1,
      id: 'home',
      name: 'Home',
      rooms: [{ id: 'hall', name: 'Hall' }],
      furniture: [{ id: 'bench', kind: 'decor' }],
      exportedAt: '',
    };
    const open = async (more: object) => {
      const res = await parseCreatorImportFile(
        'home.lifesim-building.json',
        new TextEncoder().encode(JSON.stringify({ ...file, ...more })).buffer as ArrayBuffer,
      );
      if (res.kind !== 'building-blueprint') throw new Error(JSON.stringify(res));
      return res.blueprint;
    };
    const back = await open({ layout: [good, { ...good, x: 1e9 }, { ...good, w: -1 }, null, 'x'], designs: [design, { nonsense: true }] });
    expect(back.layout).toEqual([{ ...good, turns: 1 }]);
    expect(back.designs?.map((d) => d.id)).toEqual([design.id]);
    expect(designsIn(back.layout!, back.designs!)).toHaveLength(1);
    // From before there was a layout.
    const old = await open({});
    expect(old).toMatchObject(file);
    expect(old.layout).toBeUndefined();
    expect(readLayout('nothing')).toEqual([]);
  });
});
