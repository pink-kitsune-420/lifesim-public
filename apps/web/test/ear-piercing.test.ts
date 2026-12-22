import * as T from 'three';
import { it, expect } from 'vitest';
import { resolveArtStyle, rigPaletteFromVisualSpec, type SkinMark } from '@lifesim/bundled';
import { evaluateUniversalHuman, resolveStyleProfile } from '../src/lib/rig3d';
import { buildHeadGeometry, refreshHeadNormals } from '../src/lib/rig3d/universal-human-data';
import { fittedMark } from '../src/lib/rig3d/skin-pick';
import { fitPiercings } from '../src/lib/rig3d/ear-piercing';

const render = resolveArtStyle('soft-anime-cel').render;
function sample(heightPct: string) {
  const ev = evaluateUniversalHuman(rigPaletteFromVisualSpec({ heightPct }, { age: 24 }), render, resolveStyleProfile(render));
  const tri = ev.asset.headTris;
  // Recorded Studio tap on the lower lobe and the mirrored source face.
  const marks = [4346, 2149].map((corner, i) => {
    const j = tri.findIndex((v, k) => v === corner && tri[k + 1] === (i ? 2119 : 4307) && tri[k + 2] === (i ? 2110 : 4316));
    expect(j).toBeGreaterThanOrEqual(0);
    return fittedMark(
      {
        kind: 'piercing',
        anchor: { part: 'head', face: j / 3, b: (i ? 39 : 380) / 1023, c: (i ? 380 : 39) / 1023 },
        point: [0, 0, 0],
        normal: [1, 0, 0],
        size: 9,
        days: 180,
        angle: 0,
        color: '#231122',
      },
      ev,
    );
  });
  return { ev, marks };
}

function hits(g: T.BufferGeometry, m: SkinMark) {
  const axis = new T.Vector3(...m.normal).lerp(new T.Vector3(0, 0, 1), 0.62).normalize();
  const ray = new T.Ray(new T.Vector3(...m.point).addScaledVector(axis, 0.005), axis.negate());
  const p = g.getAttribute('position'),
    idx = g.index!.array;
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    hit = new T.Vector3();
  let count = 0;
  for (let j = 0; j < idx.length; j += 3) {
    a.fromBufferAttribute(p, idx[j]!);
    b.fromBufferAttribute(p, idx[j + 1]!);
    c.fromBufferAttribute(p, idx[j + 2]!);
    if (ray.intersectTriangle(a, b, c, false, hit) && hit.distanceTo(ray.origin) < 0.019) count++;
  }
  return count;
}

it.each(['82', '100', '118'])('opens both lobe walls at %s percent without new boundary edges', (height) => {
  const { ev, marks } = sample(height);
  for (const size of [3, 7, 9, 13]) {
    const g = buildHeadGeometry(ev);
    const before = g.getAttribute('position').count;
    const sync = fitPiercings(
      g,
      ev,
      marks.map((m) => ({ ...m, size })),
      'skin',
    );
    expect(sync).toBeDefined();
    refreshHeadNormals(ev, g);
    sync!();
    expect(g.groups.map((g) => g.materialIndex)).toEqual([0, 2, 1]);
    const idx = g.index!.array;
    const edges = new Map<string, number>();
    const normal = g.getAttribute('normal'),
      pos = g.getAttribute('position');
    const vertex = (a: number) => new T.Vector3().fromBufferAttribute(pos, a);
    const norm = (a: number) => new T.Vector3().fromBufferAttribute(normal, a);
    for (let j = 0; j < idx.length; j += 3) {
      const [a, b, c] = [idx[j]!, idx[j + 1]!, idx[j + 2]!] as const;
      if (Math.max(a, b, c) < before) continue;
      const cross = vertex(b)
        .sub(vertex(a))
        .cross(vertex(c).sub(vertex(a)));
      expect(cross.dot(norm(a).add(norm(b)).add(norm(c)))).toBeGreaterThan(0);
      for (const [u, v] of [
        [a, b],
        [b, c],
        [c, a],
      ] as const) {
        if (Math.max(u, v) < before) continue;
        const key = u + ':' + v;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    expect(edges.size).toBeGreaterThan(0);
    expect([...edges].every(([key, n]) => n === 1 && edges.get(key.split(':').reverse().join(':')) === 1)).toBe(true);
    for (const m of marks) expect(hits(g, m)).toBe(0);
    g.dispose();
  }
});

it('retains intact tissue after closure and ignores overlapping or unrelated cuts', () => {
  const { ev, marks } = sample('100');
  const m = marks[0]!;
  const g = buildHeadGeometry(ev);
  const original = g.index!.array.slice();
  expect(hits(g, m)).toBeGreaterThanOrEqual(2);
  expect(
    fitPiercings(
      g,
      ev,
      [
        { ...m, kind: 'puncture', days: 35 },
        { ...m, kind: 'tattoo' },
        { ...m, point: [0, 0, 0] },
      ],
      'skin',
    ),
  ).toBeUndefined();
  expect(g.index!.array).toEqual(original);
  fitPiercings(g, ev, [m, m], 'skin');
  const single = buildHeadGeometry(ev);
  fitPiercings(single, ev, [m], 'skin');
  expect(g.index!.array).toEqual(single.index!.array);
  single.dispose();
  g.dispose();
});

it('leaves an established channel open at the same site where a recent one closes', () => {
  const { ev, marks } = sample('100');
  for (const maintainedDays of [1, 180]) {
    const g = buildHeadGeometry(ev);
    const m: SkinMark = { ...marks[0]!, kind: 'puncture', maintainedDays, days: 360 };
    fitPiercings(g, ev, [m], 'skin');
    if (maintainedDays === 1) expect(hits(g, m)).toBeGreaterThanOrEqual(2);
    else expect(hits(g, m)).toBe(0);
    g.dispose();
  }
});

it('keeps the narrowing channel continuous until the modeled opening reaches the mesh cutoff', () => {
  for (const height of ['82', '100', '118']) {
    const { ev, marks } = sample(height);
    for (const days of [23, 24, 25, 26, 27, 28]) {
      const g = buildHeadGeometry(ev);
      const base = g.getAttribute('position').count;
      const channels = marks.map((m) => ({ ...m, kind: 'puncture' as const, size: 4, maintainedDays: 180, days }));
      const sync = fitPiercings(g, ev, channels, 'skin');
      if (days === 28) {
        expect(sync).toBeUndefined();
        for (const channel of channels) expect(hits(g, channel)).toBeGreaterThanOrEqual(2);
      } else {
        expect(sync).toBeDefined();
        refreshHeadNormals(ev, g);
        sync!();
        for (const channel of channels) expect(hits(g, channel)).toBe(0);
        const ix = g.index!.array;
        const pos = g.getAttribute('position');
        const points = Array.from({ length: pos.count }, (_, i) => new T.Vector3().fromBufferAttribute(pos, i));
        let peak = 0;
        for (let i = 0; i < ix.length; i += 3) {
          const a = ix[i]!,
            b = ix[i + 1]!,
            c = ix[i + 2]!;
          if (Math.max(a, b, c) < base) continue;
          const tri = new T.Triangle(points[a]!, points[b]!, points[c]!);
          const longest = Math.max(tri.a.distanceToSquared(tri.b), tri.b.distanceToSquared(tri.c), tri.c.distanceToSquared(tri.a));
          peak = Math.max(peak, longest / (2 * tri.getArea()));
        }
        expect(peak).toBeLessThan(75);
      }
      g.dispose();
    }
  }
});
