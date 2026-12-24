import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { dressIn, MEDIEVAL_WARDROBE, rigPaletteFromVisualSpec, type RigPalette } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { hullOf } from '../src/lib/rig2d/garb-2d';
import { actorRigCacheKey } from '../src/components/world/world-stage-state';
import { Clay } from '../src/lib/world/chibi-clay';
import { buildChibiGarb, sleeveAt, sleeveCuts } from '../src/lib/world/chibi-garb';

const dressed = (id: string): RigPalette => ({
  ...rigPaletteFromVisualSpec({ topStyle: 'sweater', bottomStyle: 'joggers', shoeStyle: 'loafers' }, { actorId: id, age: 30, dressState: 'clothed' }),
  garb: dressIn(
    MEDIEVAL_WARDROBE,
    MEDIEVAL_WARDROBE.outfits.find((o) => o.id === id)!,
    id,
  ),
});
const mesh = (root: THREE.Object3D, name: string) => root.getObjectByName(name) as THREE.SkinnedMesh | undefined;
const lowest = (m: THREE.Mesh) => {
  const [pos, index] = [m.geometry.attributes.position!, m.geometry.index!];
  let y = Infinity;
  for (let i = 0; i < index.count; i++) y = Math.min(y, pos.getY(index.getX(i)));
  return y;
};

describe('layered clothes in 3D', () => {
  const tunic = buildProceduralAnimeRig(dressed('tunic'));
  const gown = buildProceduralAnimeRig(dressed('gown'));
  const cloaked = buildProceduralAnimeRig(dressed('wayfarer'));

  it('tells every point of the cloth where on the body it is', () => {
    for (const name of ['torso_clothing', 'skirt', 'shin']) {
      const at = mesh(tunic.root, name)!.geometry.getAttribute('aGarb');
      expect(at.count, name).toBe(mesh(tunic.root, name)!.geometry.attributes.position!.count);
      for (let i = 0; i < at.array.length; i++) expect(Number.isFinite(at.array[i]!)).toBe(true);
    }
    const top = mesh(tunic.root, 'torso_clothing')!.geometry;
    const at = top.getAttribute('aGarb');
    // Out along both arms to the wrists, and none of it on the trunk.
    let [left, right] = [0, 0];
    for (let i = 0; i < at.count; i++) {
      const x = top.attributes.position!.getX(i);
      if (x > 0) left = Math.max(left, at.getX(i));
      else right = Math.max(right, at.getX(i));
      if (Math.abs(x) < 0.08) expect(at.getX(i)).toBe(0);
    }
    expect(left).toBeGreaterThan(0.9);
    expect(right).toBeGreaterThan(0.9);
  });

  it('ends a tunic above the knee and a gown at the ankle, both level', () => {
    const knee = lowest(mesh(tunic.root, 'skirt')!);
    const ankle = lowest(mesh(gown.root, 'skirt')!);
    expect(knee).toBeGreaterThan(0.5);
    expect(knee).toBeLessThan(0.8);
    expect(ankle).toBeGreaterThan(0.05);
    expect(ankle).toBeLessThan(0.25);
    const { geometry } = mesh(tunic.root, 'skirt')!;
    const pos = geometry.attributes.position!;
    const hem = [...new Set(Array.from(geometry.index!.array))].filter((i) => pos.getY(i) < knee + 0.001);
    expect(hem.length).toBeGreaterThan(20);
  });

  it('puts nothing under a gown that could come through it', () => {
    expect(mesh(gown.root, 'thigh')).toBeUndefined();
    expect(mesh(gown.root, 'pelvis_bottoms')).toBeUndefined();
    const { geometry } = mesh(gown.root, 'torso_skin')!;
    const [pos, index] = [geometry.attributes.position!, geometry.index!];
    let thighs = 0;
    for (let i = 0; i < index.count; i++) {
      const [x, y] = [pos.getX(index.getX(i)), pos.getY(index.getX(i))];
      if (y > 0.55 && y < 0.75 && Math.abs(x) < 0.25) thighs++;
    }
    expect(thighs).toBe(0);
  });

  it('hangs a cloak behind the shoulders', () => {
    const cloak = mesh(cloaked.root, 'cloak')!;
    cloak.geometry.computeBoundingBox();
    const { min, max } = cloak.geometry.boundingBox!;
    expect(max.z).toBeLessThan(0.02);
    expect(min.y).toBeLessThan(0.5);
    expect(max.x).toBeCloseTo(-min.x, 2);
    expect(mesh(tunic.root, 'cloak')).toBeUndefined();
  });

  it('builds somebody again when they put something on', () => {
    const [who, pal] = [{ id: 'a', name: 'A' }, dressed('tunic')];
    const key = actorRigCacheKey(who, pal, 'x');
    expect(actorRigCacheKey(who, dressed('tunic'), 'x')).toBe(key);
    const mail = { id: 'mail-shirt', cloth: 'mail' as const, color: '#aaaaaa', sleeve: 0.5, hem: 1.4 };
    expect(actorRigCacheKey(who, { ...pal, garb: { ...pal.garb!, layers: [...pal.garb!.layers, mail] } }, 'x')).not.toBe(key);
  });
});

describe('layered clothes on a small figure', () => {
  it('changes the sleeve where one layer ends over another', () => {
    const garb = dressed('gown').garb!;
    const [shift, over] = [garb.layers[0]!, garb.layers[1]!];
    expect(sleeveAt(garb, 0.3)).toBe(over.color);
    expect(sleeveAt(garb, over.sleeve - 0.02)).toBe(over.trim);
    expect(sleeveAt(garb, 0.95)).toBe(shift.color);
    expect(sleeveCuts(garb)).toContain(over.sleeve);
  });

  it('makes sound shapes for every outfit', () => {
    for (const o of MEDIEVAL_WARDROBE.outfits) {
      const clay = new Clay();
      buildChibiGarb(clay, dressed(o.id).garb!, {
        waistY: 0.42,
        chestY: 0.5,
        neckY: 0.6,
        legs: [0.36, 0.2, 0.05],
        z: 0,
        hold: { hips: 0, spine: 1, chest: 2, l: 13, r: 16 },
        mix: (a) => a,
      });
      const g = clay.geometry(true);
      for (const v of g.attributes.position!.array) expect(Number.isFinite(v), o.id).toBe(true);
      expect(g.index!.count, o.id).toBeGreaterThan(300);
    }
  });
});

describe('the outline of a drawn skirt', () => {
  it('goes round everything under it', () => {
    const legs = [
      { x: 0, y: 0, r: 5 },
      { x: -10, y: 40, r: 3 },
      { x: 14, y: 42, r: 3 },
    ];
    const hull = hullOf(legs);
    const inside = (x: number, y: number) =>
      hull.every((a, i) => {
        const b = hull[(i + 1) % hull.length]!;
        return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= -1e-6;
      });
    for (const { x, y } of legs) expect(inside(x, y)).toBe(true);
    expect(inside(30, 10)).toBe(false);
  });
});
