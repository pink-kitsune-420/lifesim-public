import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Fields3D } from '../src/lib/world/fields-3d';
import { blockOf, rangeInView, Stretches } from '../src/lib/world/in-view';
import { LampLight } from '../src/lib/world/lamp-light';
import { OpenWorld } from '../src/lib/world/open-world';
import { buildPartsMesh, createWorldMaterials } from '../src/lib/world/prop-mesh';
import { box, type PropPart } from '../src/lib/world/prop-parts';

const mats = createWorldMaterials({ cel: true, ink: '#222222' });
/** Looks straight down at a spot, `half` metres each way. */
const above = (x: number, z: number, half: number) => {
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 100);
  cam.position.set(x, 50, z);
  cam.up.set(0, 0, -1);
  cam.lookAt(x, 0, z);
  cam.updateMatrixWorld();
  return cam;
};
type Drawn = THREE.Mesh & { geometry: THREE.BufferGeometry };
const look = (mesh: Drawn, cam: THREE.Camera) => {
  mesh.updateMatrixWorld();
  mesh.onBeforeRender(null as never, null as never, cam, mesh.geometry, null as never, null as never);
  const { start, count } = mesh.geometry.drawRange;
  const at = mesh.geometry.getAttribute('position');
  return Array.from({ length: count }, (_, i) => [at.getX(start + i), at.getZ(start + i)] as const);
};
const drawnOf = (group: THREE.Group) => group.children.filter((c) => (c as Drawn).geometry) as Drawn[];
/** A small box every four metres, 64 m each way, put down in no order. */
const street = Array.from({ length: 256 }, (_, i) => (i * 97) % 256).map((i) => ({
  x: (i % 16) * 4 + 1,
  y: 0,
  z: Math.floor(i / 16) * 4 + 1,
  parts: [box(0, 0, 0, 1, 1, 1, '#884422')],
}));

describe('drawing only what is in view', () => {
  it('keeps neighbours after each other', () => {
    const at = new Set<number>();
    for (let x = -5; x < 5; x++) for (let z = -5; z < 5; z++) at.add(blockOf(x * 12 + 1, z * 12 + 1));
    expect(at.size).toBe(100);
    expect(blockOf(1, 1)).toBe(blockOf(11, 11));
    expect(blockOf(1, 1)).not.toBe(blockOf(13, 1));
  });

  it('draws from the first block in view to the last, and nothing when none is', () => {
    const boxes = [0, 1, 2, 3].map((i) => ({
      end: (i + 1) * 30,
      box: new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(i, 0, 0), new THREE.Vector3(1, 1, 1)),
    }));
    const only = (...on: number[]) => rangeInView(boxes, (b) => on.includes(boxes.findIndex((q) => q.box === b)));
    expect(only(1, 2)).toEqual({ start: 30, count: 60 });
    expect(only(0, 3)).toEqual({ start: 0, count: 120 });
    expect(only()).toEqual({ start: 0, count: 0 });
  });

  it('leaves out most of a street, and nothing of what the camera sees', () => {
    for (const mesh of drawnOf(buildPartsMesh(street, mats))) {
      const all = mesh.geometry.getAttribute('position').count;
      for (const [x, z] of [
        [10, 10],
        [32, 32],
        [50, 14],
        [2, 60],
      ] as const) {
        const seen = look(mesh, above(x, z, 6));
        expect(seen.length).toBeLessThan(all * 0.8);
        for (const o of street)
          if (Math.abs(o.x - x) < 5 && Math.abs(o.z - z) < 5)
            expect(seen.some(([a, b]) => Math.abs(a - o.x) < 0.6 && Math.abs(b - o.z) < 0.6)).toBe(true);
      }
      expect(look(mesh, above(500, 500, 6))).toHaveLength(0);
      expect(look(mesh, above(32, 32, 60))).toHaveLength(all);
    }
  });

  it('works out the shadows from where the sun stands, not from where the player looks', () => {
    const mesh = drawnOf(buildPartsMesh(street, mats))[0]!;
    look(mesh, above(4, 4, 3));
    const few = mesh.geometry.drawRange.count;
    mesh.onBeforeShadow(null as never, mesh as never, above(4, 4, 3), above(32, 32, 60), mesh.geometry, null as never, null as never);
    expect(mesh.geometry.drawRange.count).toBeGreaterThan(few);
    expect(mesh.geometry.drawRange.count).toBe(mesh.geometry.getAttribute('position').count);
  });

  it('splits one large thing, like the ground, by its parts', () => {
    const parts: PropPart[] = street.map((o) => ({ ...o.parts[0]!, x: o.x, z: o.z }));
    const mesh = drawnOf(buildPartsMesh([{ parts, x: 0, y: 0, z: 0 }], mats, { ink: false, ground: true }))[0]!;
    expect(mesh.material).toBe(mats.ground);
    expect(look(mesh, above(8, 8, 4)).length).toBeLessThan(mesh.geometry.getAttribute('position').count * 0.5);
  });

  it('sorts the triangles of the land into blocks, with their colours, and loses none', () => {
    const pos: number[] = [];
    const col: number[] = [];
    for (let i = 0; i < 256; i++) {
      const [x, z] = [((i * 97) % 256) % 16, Math.floor(((i * 97) % 256) / 16)].map((v) => v * 6) as [number, number];
      pos.push(x, 0, z, x, 0, z + 2, x + 2, 0, z);
      for (let k = 0; k < 3; k++) col.push(x, z, 0);
    }
    const { spans, pos: out, by } = Stretches.sorted(pos, col);
    expect(out).toHaveLength(pos.length);
    const corners = (p: ArrayLike<number>) => Array.from({ length: p.length / 9 }, (_, t) => `${p[t * 9]},${p[t * 9 + 2]}`).sort();
    expect(corners(out)).toEqual(corners(pos));
    // Its colour, here the spot itself, went along with every triangle.
    for (let t = 0; t < out.length; t += 9) expect([by[0]![t], by[0]![t + 1]]).toEqual([out[t], out[t + 2]]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(out, 3));
    const mesh = new THREE.Mesh(g) as Drawn;
    spans.watch(mesh);
    const seen = look(mesh, above(10, 10, 6));
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.length).toBeLessThan((out.length / 3) * 0.3);
  });

  it('draws only the rows of a field that can be seen', () => {
    const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS));
    const sc = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === 'aldermere')!;
    const game = Game.create(content, sc.id, { seed: 3, player: { name: 'Wren', pronouns: 'she', age: 27 } });
    const open = new OpenWorld(game.world);
    const field = open.near(0, 0, 500).flatMap((c) => c.fields)[0]!;
    const fields = new Fields3D();
    for (let i = 0; i < 12; i++) fields.update(game, open, field.x, field.z, mats);
    const meshes = fields.group.children.flatMap((g) => g.children) as Drawn[];
    const mesh = meshes.find(
      (m) => (
        m.geometry.computeBoundingBox(),
        Math.abs(m.geometry.boundingBox!.getCenter(new THREE.Vector3()).z - field.z) < 1 &&
          Math.abs(m.geometry.boundingBox!.getCenter(new THREE.Vector3()).x - field.x) < 1
      ),
    )!;
    const all = mesh.geometry.index!.count;
    look(mesh, above(field.x, field.z, field.d * 0.1));
    const { start, count } = mesh.geometry.drawRange;
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThan(all * 0.5);
    // Nothing that stands in the picture is among what was left out.
    const at = mesh.geometry.getAttribute('position');
    for (let i = 0; i < all; i++) {
      if (i >= start && i < start + count) continue;
      expect(Math.abs(at.getZ(mesh.geometry.index!.getX(i)) - field.z)).toBeGreaterThan(field.d * 0.1);
    }
    look(mesh, above(field.x, field.z, 300));
    expect(mesh.geometry.drawRange.count).toBe(all);
    fields.clear();
  });

  it('leaves alone what moves, and what is too small to split', () => {
    const still = new THREE.Mesh().onBeforeRender;
    const [moving] = drawnOf(buildPartsMesh(street, mats, { localSpace: true }));
    const [small] = drawnOf(buildPartsMesh(street.slice(0, 1), mats));
    expect(moving!.onBeforeRender).toBe(still);
    expect(small!.onBeforeRender).toBe(still);
    expect(new Stretches()).toBeTruthy();
  });

  it('draws the light under street lamps a patch at a time', () => {
    const pools = new LampLight();
    const lamps = Array.from({ length: 24 }, (_, i) => ({ x: (i % 6) * 30, y: 0, z: Math.floor(i / 6) * 40 }));
    const meshes = pools.over(lamps);
    expect(meshes.length).toBeGreaterThan(8);
    expect(meshes.reduce((n, m) => n + m.count, 0)).toBe(lamps.length);
    for (const m of meshes) {
      m.computeBoundingSphere();
      expect(m.boundingSphere!.radius).toBeLessThan(30);
    }
    pools.dispose();
  });
});
