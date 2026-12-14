import { describe, expect, it } from 'vitest';
import { makeNormalFilter } from '../src/lib/rig3d/surface-regions';
import { studioPixelRatio, parseReview, parseStudioView, reviewMesh } from '../src/lib/rig3d/studio-review';
import type { MeshQualityReport, Rig3DDetailState } from '../src/lib/rig3d';
describe('studio review', () => {
  it('keeps the full-resolution editor sharp and limits temporary drag resolution', () => {
    expect(studioPixelRatio(1)).toBe(1.5);
    expect(studioPixelRatio(3)).toBe(2);
    expect(studioPixelRatio(2, 16)).toBe(2);
    expect(studioPixelRatio(1, 125)).toBe(1);
    expect(studioPixelRatio(2, 45)).toBeLessThan(1.5);
  });
  it('softens a local shading step across UV twins without blending across a crease', () => {
    const n = new Float32Array([0, 0, 1, 0.2, 0, Math.sqrt(0.96), 1, 0, 0, 0, 0, 1]);
    const filter = makeNormalFilter([0, 1, 2], [0, 1, 2, 0], new Float32Array([0.6, 0, 0, 0]));
    const fixed = n.slice(3, 9);
    filter(n);
    expect(n[0]).toBeGreaterThan(0.1);
    expect(n[0]).toBeLessThan(0.2);
    expect(Math.hypot(...n.slice(0, 3))).toBeCloseTo(1, 6);
    expect(n.slice(9)).toEqual(n.slice(0, 3));
    expect(n.slice(3, 9)).toEqual(fixed);
  });

  it('bounds camera inputs and rejects invalid coordinates and render passes', () => {
    const view = { yaw: -12, pitch: 6, panX: 0.2, panY: 0.1, focus: [0, 1, 0], zoom: 2, pass: 'normal' };
    expect(parseStudioView(view)).toEqual(view);
    expect(parseStudioView({ ...view, zoom: 1e8, pitch: -100 })).toMatchObject({ zoom: 14, pitch: -85 });
    for (const bad of [{ pass: 'other' }, { panY: Infinity }, { focus: [0, NaN, 0] }, { yaw: '0' }, { focus: [1, 2] }])
      expect(parseStudioView({ ...view, ...bad })).toBeNull();
  });
  it('distinguishes missing, draft, unmeasured and over-budget results', () => {
    const detail: Rig3DDetailState = {
      level: 'low',
      override: false,
      far: false,
      rebuilds: 1,
      focusedRegion: null,
      appendageSegments: { rings: 1, radial: 2 },
      droppedCorrectives: [],
    };
    const stats = { anatomyTriangles: 3000, morphBytes: 1024 };
    const patch: MeshQualityReport = {
      triangles: 20,
      folded: 0,
      slivers: 0,
      shortEdges: 0,
      normalMismatch: 0,
      creases: 0,
      maxDihedralDeg: 0,
      worstQuality: 1,
      covered: 0,
    };
    const skin = { ...patch, regions: { patch } };
    const counts = reviewMesh(stats, detail, skin)!;
    expect(parseReview({ ...counts, note: 'front' })).toEqual({ metrics: counts, note: 'front' });
    for (const bad of [{ level: 'invalid' }, { folded: -1 }, { regions: [null] }, { triangles: '5' }])
      expect(parseReview({ ...counts, ...bad })).toBeNull();
    expect(reviewMesh(stats, detail, null)).toBeNull();
    expect(reviewMesh(stats, { ...detail, override: true }, skin)).toBeNull();
    expect(reviewMesh(stats, detail, skin)).toMatchObject({ issues: [], contactsEnabled: false, regions: [{ rise: null }] });
    expect(reviewMesh({ anatomyTriangles: 3001, morphBytes: 10e6 }, detail, { ...skin, folded: 2 })?.issues).toHaveLength(3);
  });
});
