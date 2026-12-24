import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { castsShadow, DistantFigure, thin } from '../src/lib/world/distant-figure';
import { FigurePool } from '../src/lib/world/figure-pool';

describe('people far off', () => {
  const rig = buildProceduralAnimeRig(
    rigPaletteFromVisualSpec({ topStyle: 'hoodie', bottomStyle: 'jeans', shoeStyle: 'sneakers' }, { actorId: 'far', age: 30, dressState: 'clothed' }),
  );
  const meshes = () => {
    const out: THREE.Mesh[] = [];
    rig.root.traverseVisible((o) => {
      if (o instanceof THREE.Mesh && o.layers.isEnabled(0)) out.push(o);
    });
    return out;
  };
  const triangles = (list: THREE.Mesh[]) => list.reduce((n, m) => n + (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3, 0);
  /** What is drawn, exactly. */
  const drawn = () =>
    meshes().map((m) => [m.name, m.geometry.index, m.geometry.drawRange.start, m.geometry.drawRange.count, m.geometry.groups] as const);

  it('are drawn with a fraction of the triangles, and get every one back when they come near', () => {
    const before = drawn();
    const full = triangles(meshes());
    const body = new DistantFigure(rig.root);
    expect(body.look(400)).toBe(false);
    expect(body.look(80)).toBe(true);
    expect(triangles(meshes())).toBeLessThan(full * 0.4);
    // On the line it stays as it is.
    expect(body.look(160)).toBe(false);
    expect(body.look(200)).toBe(true);
    const after = drawn();
    expect(after.length).toBe(before.length);
    after.forEach((m, i) => m.forEach((v, k) => expect(v).toBe(before[i]![k])));
  });

  it('keep their shape: the same height and width, out of points the body already has', () => {
    const skin = rig.root.getObjectByName('torso_clothing') as THREE.Mesh;
    const g = skin.geometry as THREE.BufferGeometry;
    const box = (index: THREE.BufferAttribute) => {
      const b = new THREE.Box3();
      const p = new THREE.Vector3();
      for (let i = 0; i < index.count; i++) {
        expect(index.getX(i)).toBeLessThan(g.attributes.position.count);
        b.expandByPoint(p.fromBufferAttribute(g.attributes.position as THREE.BufferAttribute, index.getX(i)));
      }
      return b;
    };
    const few = thin(g, 0.022)!;
    const [a, b] = [box(g.index!), box(few.index)];
    expect(a.min.distanceTo(b.min)).toBeLessThan(0.04);
    expect(a.max.distanceTo(b.max)).toBeLessThan(0.04);
  });

  it('keep something they changed into while they were far off', () => {
    const skin = rig.root.getObjectByName('torso_clothing') as THREE.Mesh;
    const body = new DistantFigure(rig.root);
    body.look(50);
    const other = new THREE.BufferAttribute(new Uint16Array([0, 1, 2]), 1);
    skin.geometry.setIndex(other);
    body.look(500);
    expect(skin.geometry.index).toBe(other);
  });

  it('throw a shadow of themselves, not of their teeth or the ink around them', () => {
    const all = meshes();
    expect(all.some((m) => /teeth/.test(m.name) && castsShadow(m))).toBe(false);
    expect(all.filter((m) => /_outline$/.test(m.name)).some(castsShadow)).toBe(false);
    expect(all.some((m) => m.name === 'torso_clothing' && castsShadow(m))).toBe(true);
    rig.dispose();
  });
});

describe('a crowd arriving', () => {
  const body = (key: string) => ({ key, gone: false, rig: { dispose() {} } });
  it('is made one at a time, with time for the game in between', () => {
    let clock = 0;
    const pool = new FigurePool<ReturnType<typeof body>>(() => clock);
    const slow = () => {
      clock += 100;
      return body('a');
    };
    expect(pool.make(slow)).not.toBeNull();
    expect(pool.make(slow)).toBeNull();
    clock += 150;
    expect(pool.make(slow)).toBeNull();
    clock += 60;
    expect(pool.make(slow)).not.toBeNull();
  });
  it('that was here a moment ago comes straight back, and only the last few are kept', () => {
    const pool = new FigurePool<ReturnType<typeof body>>(() => 0);
    let thrown = 0;
    const all = Array.from({ length: 9 }, (_, i) => ({ ...body('k' + i), rig: { dispose: () => void thrown++ } }));
    all.forEach((b, i) => pool.leave('p' + i, b));
    expect(thrown).toBe(3);
    expect(pool.back('p8', 'k8')).toBe(all[8]);
    expect(pool.back('p8', 'k8')).toBeNull();
    // Dressed differently now.
    expect(pool.back('p7', 'new')).toBeNull();
    expect(thrown).toBe(4);
    pool.dispose();
    expect(thrown).toBe(8);
  });
});
