import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, patchId, plantAt, WILD_PLANTS, type Habitat } from '@lifesim/bundled';
import { coverIn, type Tuft } from '../src/lib/world/ground-cover';
import { GroundCover3D } from '../src/lib/world/ground-cover-3d';
import { CHUNK_METRES, isTree, OpenWorld } from '../src/lib/world/open-world';
import { gustAt, isSoft, plantPatch } from '../src/lib/world/plants';
import { buildPartsMesh, createWorldMaterials, disposeParts } from '../src/lib/world/prop-mesh';
import { buildProp, DEFAULT_PROP_COLORS } from '../src/lib/world/prop-parts';
import { breezeOver, seasonalParts } from '../src/lib/world/seasonal';

const old = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS)).content;
const life = (season = 'spring') => {
  const options = { 'world.season-days': '0', 'world.first-season': season };
  return Game.create(old, 'aldermere.cottage', { seed: 11, player: { name: 'Alex', pronouns: 'they', age: 25 }, options });
};
const TREES = ['tree', 'oak', 'birch', 'pine'] as const;

describe('trees', () => {
  it('are boughs with leaves at their ends, clear of heads, and the same for the same seed', () => {
    for (const kind of TREES)
      for (let seed = 1; seed < 40; seed++) {
        const parts = buildProp(kind, 0.7, 0.7, DEFAULT_PROP_COLORS, seed * 97);
        const crown = parts.filter((p) => p.s === 'leaves');
        expect(crown.length, kind).toBeGreaterThan(3);
        expect(parts.some((p) => !isSoft(p))).toBe(true);
        for (const p of crown) expect(p.y, `${kind} ${seed}`).toBeGreaterThan(1.1);
        for (const p of parts) for (const v of [p.x, p.y, p.z, p.w, p.h, p.d]) expect(Number.isFinite(v)).toBe(true);
        expect(buildProp(kind, 0.7, 0.7, DEFAULT_PROP_COLORS, seed * 97)).toEqual(parts);
      }
  });

  it('lose their leaves in winter and turn in autumn, all but the evergreens', () => {
    for (const kind of TREES) {
      const parts = buildProp(kind, 0.7, 0.7, DEFAULT_PROP_COLORS, 5);
      const winter = seasonalParts(kind, 'a', parts, { season: 'winter', snow: false });
      const leafy = (l: typeof parts) => l.filter((p) => p.s === 'leaves').length;
      if (kind === 'pine') expect(leafy(winter)).toBe(leafy(parts));
      else {
        expect(leafy(winter)).toBe(0);
        // The wood is still there, with twigs where the leaves were.
        expect(winter.filter((p) => p.s === 'limb').length).toBeGreaterThan(parts.filter((p) => p.s === 'limb').length);
        const autumn = seasonalParts(kind, 'a', parts, { season: 'autumn', snow: false });
        expect(autumn.find((p) => p.s === 'leaves')!.c).not.toBe(parts.find((p) => p.s === 'leaves')!.c);
      }
    }
  });
});

describe('wild plants', () => {
  it('grow by place and season', () => {
    const seen = (habitat: Habitat, season: 'spring' | 'summer' | 'autumn' | 'winter', bush = false) =>
      new Set(Array.from({ length: 200 }, (_, i) => plantAt(WILD_PLANTS, habitat, season, i / 200, bush)?.id));
    expect(seen('moor', 'summer')).toEqual(new Set(['heather', 'st-johns-wort']));
    expect(seen('wood', 'spring').has('bluebell')).toBe(true);
    expect(seen('meadow', 'spring').has('bluebell')).toBe(false);
    expect(seen('meadow', 'winter')).toEqual(new Set([undefined]));
    expect(seen('wood', 'autumn').has('blackberry')).toBe(false);
    expect(seen('wood', 'autumn', true).has('blackberry')).toBe(true);
  });

  it('look different from each other, all but those that are easily mixed up', () => {
    const twins = new Set(WILD_PLANTS.flatMap((p) => (p.twin ? [p.twin] : [])));
    const looks = WILD_PLANTS.filter((p) => !twins.has(p.id)).map(({ look }) => {
      const b = plantPatch(look, 0.8, 0.7, 3).find((p) => p.s === 'bloom')!;
      return `${b.form}${b.c}`;
    });
    expect(new Set(looks).size).toBe(looks.length);
  });

  it('show in the world, and show what has been taken', () => {
    const g = life('autumn');
    const open = new OpenWorld(g.world);
    open.refresh();
    const plants = () => open.near(0, 0, 500).flatMap((c) => c.objects.filter((o) => o.plant));
    const blooms = (o: { parts: { s: string }[] }) => o.parts.filter((p) => p.s === 'bloom').length;
    for (const bush of [false, true]) {
      const o = plants().find((q) => !!q.plant!.bush === bush && blooms(q) > 3)!;
      expect(o, bush ? 'a bush' : 'a flower').toBeDefined();
      const again = () => plants().find((q) => q.x === o.x && q.z === o.z)!;
      const pick = (all?: true) =>
        g.emit('foraging.patch', { patch: { id: patchId(o.x, o.z), kind: o.plant!.id, at: g.world.time, ...(all ? { all } : {}) } });
      pick();
      open.refresh();
      expect(blooms(again())).toBeLessThan(blooms(o));
      expect(blooms(again())).toBeGreaterThan(0);
      g.advance(15);
      pick(true);
      open.refresh();
      expect(blooms(again())).toBe(0);
      expect(again().parts.length).toBeGreaterThan(1);
      g.emit('foraging.patch', { gone: [patchId(o.x, o.z)] });
      open.refresh();
      expect(again().parts).toEqual(o.parts);
    }
  });
});

describe('the ground', () => {
  const open = new OpenWorld(life().world);
  const all = (o: OpenWorld, cx: number, cz: number) => {
    const out: Tuft[] = [];
    const [x, z] = [cx * CHUNK_METRES, cz * CHUNK_METRES];
    coverIn(o, x + 0.1, x + CHUNK_METRES - 0.1, z + 0.1, z + CHUNK_METRES - 0.1, (t) => out.push(t));
    return out;
  };

  it('has grass, but not in the road, the water, a field or a house', () => {
    for (const [cx, cz] of [
      [0, 0],
      [1, 0],
      [-2, 0],
      [0, 1],
    ] as const) {
      // prettier-ignore
      const c = open.chunk(cx, cz);
      const tufts = all(open, cx, cz);
      expect(tufts.length).toBeGreaterThan(3000);
      for (const t of tufts) {
        // It is looked up by the metre, so it may reach over an edge by less than that.
        // A cart track has grass down its middle.
        if (c.town) expect(c.onWay(t.x, t.z, -1.1), `${c.title} ${t.x} ${t.z}`).toBe(false);
        expect(c.fields.some((f) => Math.abs(f.x - t.x) < f.w / 2 && Math.abs(f.z - t.z) < f.d / 2)).toBe(false);
        expect(c.objects.some((o) => o.kind === 'building' && Math.abs(o.x - t.x) < o.w / 2 - 0.01 && Math.abs(o.z - t.z) < o.d / 2 - 0.01)).toBe(
          false,
        );
      }
      expect(tufts.filter((t) => open.depthAt(t.x, t.z) > 0.3).length / tufts.length).toBeLessThan(0.01);
    }
  });

  it('is the same for everyone', () => {
    expect(all(new OpenWorld(life().world), 1, 0)).toEqual(all(open, 1, 0));
  });

  it('is strewn with leaves in autumn only, under trees that drop them', () => {
    expect(all(open, 1, 0).some((t) => t.kind === 'litter')).toBe(false);
    const fall = new OpenWorld(life('autumn').world);
    fall.refresh();
    const lying = all(fall, 1, 0).filter((t) => t.kind === 'litter');
    expect(lying.length).toBeGreaterThan(100);
    const trees = fall.chunk(1, 0).objects.filter((o) => isTree(o) && o.kind !== 'pine');
    for (const t of lying.slice(0, 200)) expect(Math.min(...trees.map((o) => Math.hypot(o.x - t.x, o.z - t.z)))).toBeLessThan(5.5);
  });
});

describe('plants in 3D', () => {
  const mats = createWorldMaterials({ cel: true, ink: null });

  it('draws a whole wood in a few meshes and an affordable number of triangles', () => {
    const open = new OpenWorld(life().world);
    const wood = open.chunk(2, 0).objects.filter((o) => o.kind !== 'building');
    expect(wood.filter(isTree).length).toBeGreaterThan(60);
    const group = buildPartsMesh(wood, mats);
    const count = (o: THREE.Object3D): number => {
      const m = o as THREE.InstancedMesh;
      return m.isMesh ? (m.geometry.getAttribute('position').count / 3) * (m.isInstancedMesh ? m.count : 1) : 0;
    };
    expect(group.children.length).toBeLessThanOrEqual(7);
    expect(group.children.reduce((n, o) => n + count(o), 0)).toBeLessThan(420_000);
  });

  it('keeps the shapes other trees share when one of them goes', () => {
    const at = { x: 0, y: 0, z: 0, parts: buildProp('oak', 0.7, 0.7) };
    const [a, b] = [buildPartsMesh([at], mats), buildPartsMesh([at], mats)];
    const shape = (g: THREE.Group) => (g.children.find((o) => (o as THREE.InstancedMesh).isInstancedMesh) as THREE.InstancedMesh).geometry;
    expect(shape(a)).toBe(shape(b));
    let gone = false;
    shape(a).addEventListener('dispose', () => (gone = true));
    disposeParts(a);
    expect(gone).toBe(false);
  });

  it('lays grass out round the player and again only once they have moved on', () => {
    const open = new OpenWorld(life().world);
    const cover = new GroundCover3D(mats);
    const grass = cover.group.children[0] as THREE.InstancedMesh;
    cover.update(open, 230, 60);
    expect(grass.count).toBeGreaterThan(400);
    const was = grass.instanceMatrix.version;
    cover.update(open, 232, 60);
    expect(grass.instanceMatrix.version).toBe(was);
    cover.update(open, 238, 60);
    expect(grass.instanceMatrix.version).toBeGreaterThan(was);
    cover.dispose();
  });
});

it('blows harder in worse weather, and not at all without wind', () => {
  expect(gustAt(undefined, 3, 4)).toBe(0);
  expect(gustAt({ t: 5, force: 0 }, 3, 4)).toBe(0);
  for (let t = 0; t < 30; t += 0.7) expect(Math.abs(gustAt({ t, force: 1 }, 3, 4))).toBeLessThanOrEqual(1);
  expect(breezeOver(life().world)).toBeGreaterThan(0);
});
