import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ANATOMY_DETAIL_LEVELS,
  ANATOMY_DETAIL_PRESETS,
  buildProceduralAnimeRig,
  createAnatomyDetailGovernor,
  createTorsoSurfaceRegions,
  detailFocusPoint,
  refineTorsoRegion,
  registerRig3DAttachmentHook,
  resetAnatomyDetailForTests,
  rimFade,
  setAnatomyDetailSetting,
  unregisterRig3DAttachmentHook,
  type AnatomyDetailLevel,
  type Rig3DAttachmentContext,
  type Rig3DSkinAppendageHandle,
  type Rig3DSurfaceRegionHandle,
  type Rig3DSurfaceRegionSpec,
} from '../src/lib/rig3d';
import { adultPalette, EXAMPLE_REGION, examplePortSpec, render, useAdultEdition } from './port-test-utils';

useAdultEdition('test.detail-budgets.adult');

beforeEach(() => resetAnatomyDetailForTests({ hardwareConcurrency: 16 }));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetAnatomyDetailForTests();
});

let hookSequence = 0;

function sizedTube(ctx: Rig3DAttachmentContext, origin: THREE.Vector3, normal: THREE.Vector3, segments: { rings: number; radial: number }) {
  const geo = new THREE.CylinderGeometry(0.0025, 0.003, 0.012, segments.radial, segments.rings, true);
  geo.translate(0, 0.005, 0);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal.clone().normalize()));
  geo.translate(origin.x, origin.y, origin.z);
  const row = (r: number) => Array.from({ length: segments.radial + 1 }, (_, j) => r * (segments.radial + 1) + j);
  return { geo, rootRows: [row(segments.rings), row(segments.rings - 1)], segments };
}

function withDetailRig<T>(
  level: AnatomyDetailLevel,
  opts: { appendages?: number; correctives?: number; largeRegions?: boolean },
  fn: (
    ctx: Rig3DAttachmentContext,
    rig: ReturnType<typeof buildProceduralAnimeRig>,
    appendages: Rig3DSkinAppendageHandle[],
    expectedSegments: { rings: number; radial: number },
  ) => T,
): T {
  setAnatomyDetailSetting(level);
  const id = `test.detail-budget.${hookSequence++}`;
  let captured: Rig3DAttachmentContext | null = null;
  const handles: Rig3DSkinAppendageHandle[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  let expectedSegments = { rings: 0, radial: 0 };
  registerRig3DAttachmentHook({
    id,
    adultOnly: true,
    mount: (ctx) => {
      captured = ctx;
      const regionId = 'test.budget.posterior';
      if (opts.largeRegions !== false) {
        const count = opts.correctives ?? 0;
        const normal = ctx.anchors.pelvisPosteriorNormal.clone().normalize();
        const correctives = Array.from({ length: count }, (_, i) => ({
          id: `c${i}`,
          priority: i === count - 1 ? 1000 : 0,
          delta: (_p: THREE.Vector3, u: number, v: number) => normal.clone().multiplyScalar(0.5 * Math.exp(-(u * u + v * v) / 500)),
          driver: () => 0,
        }));
        const regions: Rig3DSurfaceRegionSpec[] = [
          {
            id: regionId,
            adultOnly: true,
            anchor: 'pelvisPosterior',
            radiusMm: { u: 90, v: 90, depth: 60 },
            refineLevels: 3,
            height: (u, v) => 2 * Math.sin(u * 0.17) * Math.cos(v * 0.19),
            correctives,
          },
          {
            id: 'test.budget.anterior',
            adultOnly: true,
            anchor: 'pelvisAnterior',
            radiusMm: { u: 70, v: 75, depth: 50 },
            refineLevels: 3,
            height: (u, v) => 1.5 * Math.sin(u * 0.21 + v * 0.13),
          },
          ...(['chestL', 'chestR'] as const).map((anchor): Rig3DSurfaceRegionSpec => ({
            id: `test.budget.${anchor}`,
            adultOnly: true,
            anchor,
            radiusMm: { u: 48, v: 48, depth: 35 },
            refineLevels: 3,
            height: (u, v) => 1.2 * Math.cos(u * 0.24) * Math.sin(v * 0.22),
          })),
        ];
        for (const spec of regions) ctx.registerSurfaceRegion?.(spec);
      } else {
        ctx.registerSurfaceRegion?.({
          id: regionId,
          adultOnly: true,
          anchor: 'chestL',
          radiusMm: { u: 30, v: 30, depth: 24 },
          refineLevels: 1,
          height: () => 0,
        });
      }
      const segments = ctx.style?.detail?.appendageSegments;
      if (!segments) return;
      expectedSegments = { ...segments };
      for (let i = 0; i < (opts.appendages ?? 0); i++) {
        const { geo, rootRows } = sizedTube(ctx, ctx.anchors.chestL, ctx.anchors.chestNormalL, segments);
        geometries.push(geo);
        const handle = ctx.registerSkinAppendage?.({
          id: `test.budget.tube.${i}`,
          adultOnly: true,
          geometry: geo,
          rootRows,
          regionId,
          outline: false,
        });
        if (handle) handles.push(handle);
      }
      return { dispose: () => geometries.forEach((geo) => geo.dispose()) };
    },
  });
  const rig = buildProceduralAnimeRig(adultPalette(), render);
  try {
    expect(captured).not.toBeNull();
    return fn(captured!, rig, handles, expectedSegments);
  } finally {
    rig.dispose();
    unregisterRig3DAttachmentHook(id);
  }
}

describe('Anatomy Detail budgets (T-2531)', () => {
  it('enforces every preset with late appendage registration and capped correctives', { timeout: 120_000 }, () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const measured: Partial<Record<AnatomyDetailLevel, { triangles: number; targets: number; bytes: number }>> = {};
    for (const level of ANATOMY_DETAIL_LEVELS) {
      warn.mockClear();
      const preset = ANATOMY_DETAIL_PRESETS[level];
      withDetailRig(level, { appendages: 12, correctives: preset.maxMorphCorrectives * 2 }, (_ctx, rig, appendages, segments) => {
        expect(segments).toEqual(preset.appendageSegments);
        expect(appendages).toHaveLength(12);
        let appendageTriangles = 0;
        for (const handle of appendages) {
          expect(handle.status).toBe('ready');
          const geo = handle.mesh!.geometry;
          expect(geo.getAttribute('position').count).toBe((segments.rings + 1) * (segments.radial + 1));
          appendageTriangles += geo.index!.count / 3;
        }
        expect(appendageTriangles).toBe(12 * segments.rings * segments.radial * 2);
        const stats = rig.getAnatomyFrameStats!();
        expect(stats.anatomyTriangles).toBeLessThanOrEqual(preset.anatomyTriangleBudget);
        expect(stats.morphTargets).toBeLessThanOrEqual(preset.maxMorphCorrectives);
        expect(stats.morphBytes).toBeLessThanOrEqual(preset.morphMemoryBytes);
        expect(rig.getDetailState!().droppedCorrectives.length).toBeGreaterThan(0);
        expect(rig.getSurfaceCorrectives!().some((c) => c.id === `test.budget.posterior:c${preset.maxMorphCorrectives * 2 - 1}`)).toBe(true);
        expect(warn.mock.calls.filter(([message]) => String(message).includes('morph corrective(s) over budget'))).toHaveLength(1);
        measured[level] = { triangles: stats.anatomyTriangles, targets: stats.morphTargets, bytes: stats.morphBytes };
      });
    }
    expect(Object.keys(measured)).toEqual([...ANATOMY_DETAIL_LEVELS]);
  });

  it('warns once when appendages alone exceed the whole-body budget', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    withDetailRig('low', { appendages: 22, largeRegions: false }, (_ctx, rig) => {
      for (let i = 0; i < 3; i++) rig.update(1 / 60, i / 60);
      expect(warn.mock.calls.filter(([message]) => String(message).includes('skin appendages alone exceed'))).toHaveLength(1);
    });
  });

  it('removes hidden appendage costs across the throttled reserve rebuild', () => {
    vi.useFakeTimers();
    withDetailRig('high', { appendages: 12, largeRegions: false }, (_ctx, rig, appendages) => {
      const before = rig.getAnatomyFrameStats!();
      const triangles = appendages.reduce((sum, handle) => sum + handle.mesh!.geometry.index!.count / 3, 0);
      for (const handle of appendages) handle.mesh!.visible = false;
      vi.advanceTimersByTime(450);
      rig.update(1 / 60, 1 / 60);
      const after = rig.getAnatomyFrameStats!();
      expect(after.anatomyTriangles).toBeLessThan(before.anatomyTriangles - triangles);
      expect(after.morphBytes).toBeLessThan(before.morphBytes);
      expect(appendages.every((handle) => !handle.mesh!.visible)).toBe(true);
    });
  });
});

function bumpyHeight(u: number, v: number): number {
  return 1.4 * Math.sin(u * 0.43) * Math.cos(v * 0.37);
}

function refinedPlane(height: (u: number, v: number) => number) {
  const geo = new THREE.PlaneGeometry(0.1, 0.1, 6, 6);
  const before = geo.index!.count / 3;
  const spec: Rig3DSurfaceRegionSpec = {
    id: 'test.adaptive.plane',
    anchor: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 0, 1),
    radiusMm: { u: 45, v: 45, depth: 20 },
    refineLevels: 3,
    height,
  };
  refineTorsoRegion(geo, spec, 4);
  return { geo, added: geo.index!.count / 3 - before };
}

function maxHeightErrorMm(geo: THREE.BufferGeometry): number {
  const pos = geo.getAttribute('position');
  const index = geo.index!.array;
  const field = (x: number, y: number) => {
    const u = x * 1000;
    const v = y * 1000;
    return bumpyHeight(u, v) * rimFade(Math.hypot(u / 45, v / 45));
  };
  let worst = 0;
  for (let t = 0; t < index.length; t += 3) {
    const cx = (pos.getX(index[t]!) + pos.getX(index[t + 1]!) + pos.getX(index[t + 2]!)) / 3;
    const cy = (pos.getY(index[t]!) + pos.getY(index[t + 1]!) + pos.getY(index[t + 2]!)) / 3;
    if (Math.hypot(cx / 0.045, cy / 0.045) > 1) continue;
    const corners = [0, 1, 2].map((k) => {
      const i = index[t + k]!;
      return { x: pos.getX(i), y: pos.getY(i), h: field(pos.getX(i), pos.getY(i)) };
    });
    const samples = [
      { x: (corners[0]!.x + corners[1]!.x) / 2, y: (corners[0]!.y + corners[1]!.y) / 2, weights: [0.5, 0.5, 0] },
      { x: (corners[1]!.x + corners[2]!.x) / 2, y: (corners[1]!.y + corners[2]!.y) / 2, weights: [0, 0.5, 0.5] },
      { x: (corners[2]!.x + corners[0]!.x) / 2, y: (corners[2]!.y + corners[0]!.y) / 2, weights: [0.5, 0, 0.5] },
      {
        x: (corners[0]!.x + corners[1]!.x + corners[2]!.x) / 3,
        y: (corners[0]!.y + corners[1]!.y + corners[2]!.y) / 3,
        weights: [1 / 3, 1 / 3, 1 / 3],
      },
    ];
    for (const sample of samples) {
      const linear = corners.reduce((sum, corner, i) => sum + corner.h * sample.weights[i]!, 0);
      worst = Math.max(worst, Math.abs(field(sample.x, sample.y) - linear));
    }
  }
  return worst;
}

describe('adaptive refinement, focus and LOD (T-2531)', () => {
  it('spends at least 60% fewer triangles on a flat region and resolves bumpy height to 0.3 mm', () => {
    const flat = refinedPlane(() => 0);
    const bumpy = refinedPlane(bumpyHeight);
    try {
      expect(flat.added).toBeLessThanOrEqual(bumpy.added * 0.4);
      expect(bumpy.added).toBeGreaterThan(0);
      expect(maxHeightErrorMm(bumpy.geo)).toBeLessThanOrEqual(0.3);
    } finally {
      flat.geo.dispose();
      bumpy.geo.dispose();
    }
  });

  it('boosts a focused rig region by one level within budget, then reverts', () => {
    vi.useFakeTimers();
    setAnatomyDetailSetting('high');
    const id = 'test.detail-focus.region';
    let handle: Rig3DSurfaceRegionHandle | null = null;
    let anchor = new THREE.Vector3();
    registerRig3DAttachmentHook({
      id,
      mount: (ctx) => {
        anchor = ctx.anchors.chestL.clone();
        handle =
          ctx.registerSurfaceRegion?.({
            id: 'test.focus.small',
            anchor: 'chestL',
            radiusMm: { u: 24, v: 24, depth: 20 },
            refineLevels: 2,
            refine: 'uniform',
          }) ?? null;
      },
    });
    const rig = buildProceduralAnimeRig(adultPalette(), render);
    try {
      const region = handle as Rig3DSurfaceRegionHandle | null;
      expect(region?.refineLevel()).toBe(2);
      const torso = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
      torso.updateWorldMatrix(true, false);
      expect(rig.setDetailFocus!(anchor.applyMatrix4(torso.matrixWorld), 20)).toBe('test.focus.small');
      vi.advanceTimersByTime(450);
      rig.update(1 / 60, 1 / 60);
      expect(region?.refineLevel()).toBe(3);
      expect(rig.getAnatomyFrameStats!().anatomyTriangles).toBeLessThanOrEqual(ANATOMY_DETAIL_PRESETS.high.anatomyTriangleBudget);
      rig.setDetailFocus!(null);
      vi.advanceTimersByTime(450);
      rig.update(1 / 60, 2 / 60);
      expect(region?.refineLevel()).toBe(2);
    } finally {
      rig.dispose();
      unregisterRig3DAttachmentHook(id);
    }
  });

  // On Low a 40 mm chest region can't afford level 1 within its own budget (about 690 of 600 triangles); only the focus
  // multiplier lets one side refine.
  it('boosts only the focused side of a mirrored region pair', () => {
    vi.useFakeTimers();
    setAnatomyDetailSetting('low');
    const id = 'test.detail-focus.mirrored';
    const handles: Array<Rig3DSurfaceRegionHandle | null> = [];
    let anchor = new THREE.Vector3();
    registerRig3DAttachmentHook({
      id,
      mount: (ctx) => {
        anchor = ctx.anchors.chestL.clone();
        for (const side of ['chestL', 'chestR'] as const) {
          handles.push(
            ctx.registerSurfaceRegion?.({
              id: `test.focus.${side}`,
              anchor: side,
              radiusMm: { u: 40, v: 40, depth: 20 },
              refineLevels: 2,
              refine: 'uniform',
            }) ?? null,
          );
        }
      },
    });
    const rig = buildProceduralAnimeRig(adultPalette(), render);
    try {
      const [left, right] = handles;
      expect(left?.refineLevel()).toBe(0);
      expect(right?.refineLevel()).toBe(0);
      const torso = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
      torso.updateWorldMatrix(true, false);
      expect(rig.setDetailFocus!(anchor.applyMatrix4(torso.matrixWorld), 20)).toBe('test.focus.chestL');
      vi.advanceTimersByTime(450);
      rig.update(1 / 60, 1 / 60);
      // How deep the boost goes depends on what fits the budget; only the focused side is refined.
      expect(left?.refineLevel()).toBeGreaterThan(0);
      expect(right?.refineLevel()).toBe(0);
      expect(rig.getAnatomyFrameStats!().anatomyTriangles).toBeLessThanOrEqual(ANATOMY_DETAIL_PRESETS.low.anatomyTriangleBudget);
      rig.setDetailFocus!(null);
      vi.advanceTimersByTime(450);
      rig.update(1 / 60, 2 / 60);
      expect(left?.refineLevel()).toBe(0);
      expect(right?.refineLevel()).toBe(0);
    } finally {
      rig.dispose();
      unregisterRig3DAttachmentHook(id);
    }
  });

  it('keeps distance hysteresis stable between 2 and 2.5 m and throttles rig rebuilds', () => {
    vi.useFakeTimers();
    setAnatomyDetailSetting('high');
    const rig = buildProceduralAnimeRig(adultPalette(), render);
    try {
      const initial = rig.getDetailState!().rebuilds;
      for (const distance of [2.1, 2.4, 2.49, 2.01, 2.5]) {
        vi.advanceTimersByTime(30);
        rig.setDetailViewDistance!(distance);
        rig.update(1 / 60, distance);
      }
      expect(rig.getDetailState!().far).toBe(false);
      expect(rig.getDetailState!().rebuilds).toBe(initial);
      vi.advanceTimersByTime(450);
      rig.setDetailViewDistance!(2.6);
      rig.update(1 / 60, 3);
      expect(rig.getDetailState!().far).toBe(true);
      expect(rig.getDetailState!().rebuilds).toBe(initial + 1);
      for (const distance of [2.1, 2.6, 2.1]) {
        vi.advanceTimersByTime(50);
        rig.setDetailViewDistance!(distance);
        rig.update(1 / 60, 3 + distance);
      }
      expect(rig.getDetailState!().rebuilds).toBe(initial + 1);
      vi.advanceTimersByTime(450);
      rig.setDetailViewDistance!(1.9);
      rig.update(1 / 60, 6);
      expect(rig.getDetailState!().far).toBe(false);
      expect(rig.getDetailState!().rebuilds).toBe(initial + 2);
    } finally {
      rig.dispose();
    }
  });

  it('applies a region LOD change only after 400 ms', () => {
    let now = 0;
    const geo = new THREE.PlaneGeometry(0.1, 0.1, 6, 6);
    const regions = createTorsoSurfaceRegions({
      geometry: geo,
      resolveAnchor: () => null,
      maxSubdivision: 3,
      triangleBudget: 100_000,
      totalTriangleBudget: 100_000,
      now: () => now,
    });
    try {
      const region = regions.register({
        id: 'test.lod.plane',
        anchor: new THREE.Vector3(),
        normal: new THREE.Vector3(0, 0, 1),
        radiusMm: { u: 45, v: 45, depth: 20 },
        refineLevels: 3,
        refine: 'uniform',
      });
      regions.flush();
      expect(region.refineLevel()).toBe(3);
      regions.setLodBias(-1);
      expect(regions.dirty).toBe(false);
      now = 399;
      expect(regions.flush()).toBe(false);
      expect(region.refineLevel()).toBe(3);
      now = 400;
      expect(regions.flush()).toBe(true);
      expect(region.refineLevel()).toBe(2);
      expect(regions.stats().rebuilds).toBe(2);
    } finally {
      regions.dispose();
      geo.dispose();
    }
  });

  it('returns the explicit focus, or the orbit target only under 0.6 m', () => {
    const focus = new THREE.Vector3(1, 2, 3);
    const target = new THREE.Vector3(4, 5, 6);
    expect(detailFocusPoint(focus, target, 2)).toBe(focus);
    expect(detailFocusPoint(null, target, 0.61)).toBeNull();
    expect(detailFocusPoint(null, target, 0.59)).toBe(target);
  });
});

describe('Anatomy Detail governor recovery (T-2531)', () => {
  it('steps down on the 2 s median over 20 ms and back up after 10 s under 12 ms', () => {
    const governor = createAnatomyDetailGovernor();
    let downAt: number | null = null;
    for (let i = 1; i <= 100; i++) {
      if (governor.sample(0.025) === 'down') {
        downAt = i * 0.025;
        break;
      }
    }
    expect(downAt).not.toBeNull();
    expect(downAt!).toBeGreaterThanOrEqual(2);
    expect(downAt!).toBeLessThan(2.3);
    let upAfter: number | null = null;
    for (let i = 1; i <= 1200; i++) {
      if (governor.sample(0.01) === 'up') {
        upAfter = i * 0.01;
        break;
      }
    }
    expect(upAfter).not.toBeNull();
    expect(upAfter!).toBeGreaterThanOrEqual(10);
    expect(upAfter!).toBeLessThan(10.3);
  });
});

describe('appendage welds after torso rebuilds (T-2531)', () => {
  // Detail changes now rebuild the torso after mount, so every appendage rebinds against a mesh whose port opening has
  // left fan-less vertices behind. A root ring inside the opening must still weld to real skin triangles.
  it('re-welds a root ring inside a port opening to skin with triangles', () => {
    setAnatomyDetailSetting('high');
    const id = 'test.detail-weld.port';
    let handle: Rig3DSkinAppendageHandle | null = null;
    let geo: THREE.BufferGeometry | null = null;
    registerRig3DAttachmentHook({
      id,
      mount: (ctx) => {
        const region = ctx.registerSurfaceRegion?.(EXAMPLE_REGION);
        if (!region || !ctx.registerPort?.(examplePortSpec())) return;
        const tube = sizedTube(ctx, region.frame.origin, region.frame.normal, { rings: 6, radial: 12 });
        geo = tube.geo;
        handle = ctx.registerSkinAppendage?.({ id: 'test.weld.tube', regionId: region.id, geometry: geo, rootRows: tube.rootRows }) ?? null;
      },
    });
    const rig = buildProceduralAnimeRig(adultPalette(), render);
    try {
      const torso = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
      const used = new Uint8Array(torso.geometry.getAttribute('position').count);
      for (const i of torso.geometry.index!.array) used[i] = 1;
      expect(used.includes(0)).toBe(true);
      const appendage = handle as Rig3DSkinAppendageHandle | null;
      expect(appendage?.status).toBe('ready');
      appendage!.rebind();
      expect(appendage!.status).toBe('ready');
    } finally {
      rig.dispose();
      unregisterRig3DAttachmentHook(id);
      (geo as THREE.BufferGeometry | null)?.dispose();
    }
  });
});

describe('refinement follows pointwise static deformers (T-2546)', () => {
  // A 30 mm forward mound (σ 18 mm) that a deformer adds after the rebuild: refinement can only see it by sampling.
  const mound = (x: number, y: number) => 0.03 * Math.exp(-(x * x + y * y) / (2 * 0.018 ** 2));

  it('splits where the sampled displacement curves and leaves flat skin coarse', () => {
    const run = (displacement?: (x: number, y: number, z: number, out: Float64Array, o: number) => void) => {
      const geo = new THREE.PlaneGeometry(0.16, 0.16, 8, 8);
      const before = geo.index!.count / 3;
      const spec: Rig3DSurfaceRegionSpec = {
        id: 'test.deform.plane',
        anchor: new THREE.Vector3(),
        normal: new THREE.Vector3(0, 0, 1),
        radiusMm: { u: 75, v: 75, depth: 40 },
        refineLevels: 2,
        refine: 'adaptive',
      };
      refineTorsoRegion(geo, spec, 2, { displacement });
      const pos = geo.getAttribute('position');
      const index = geo.index!.array;
      let near = 0;
      let far = 0;
      for (let t = 0; t < index.length; t += 3) {
        let cx = 0;
        let cy = 0;
        for (let k = 0; k < 3; k++) {
          cx += pos.getX(index[t + k]!) / 3;
          cy += pos.getY(index[t + k]!) / 3;
        }
        const r = Math.hypot(cx, cy);
        if (r < 0.03) near++;
        else if (r > 0.06) far++;
      }
      geo.dispose();
      return { added: index.length / 3 - before, near, far };
    };
    const plain = run();
    expect(plain.added).toBe(0);
    const bent = run((x, y, _z, out, o) => {
      out[o] = 0;
      out[o + 1] = 0;
      out[o + 2] = mound(x, y);
    });
    expect(bent.added).toBeGreaterThan(0);
    // The mound is dense; the flat rim of the footprint keeps the coarse grid (about 1 cell per 20 mm).
    expect(bent.near).toBeGreaterThan(plain.near * 4);
    expect(bent.far).toBeLessThan(plain.far * 1.5);
    // A pure translation is linear: nothing to refine.
    const shifted = run((_x, _y, _z, out, o) => {
      out[o] = 0.01;
      out[o + 1] = -0.02;
      out[o + 2] = 0.005;
    });
    expect(shifted.added).toBe(0);
  });

  it('refines a rig region where a pointwise torso deformer bends the skin, and ignores other deformers', () => {
    const addedWith = (pointwise: boolean | null) => {
      setAnatomyDetailSetting('high');
      const id = `test.deform.rig.${hookSequence++}`;
      registerRig3DAttachmentHook({
        id,
        mount: (ctx) => {
          const a = ctx.anchors.chestL.clone();
          const n = ctx.anchors.chestNormalL.clone().normalize();
          ctx.registerSurfaceRegion?.({
            id: 'test.deform.chest',
            anchor: 'chestL',
            radiusMm: { u: 60, v: 60, depth: 50 },
            refineLevels: 2,
            refine: 'adaptive',
          });
          if (pointwise === null) return;
          ctx.deformTorsoVertices(
            'test.deform.mound',
            (pos, base, count) => {
              for (let i = 0; i < count; i++) {
                const k = mound(base[i * 3]! - a.x, base[i * 3 + 1]! - a.y);
                pos[i * 3] = pos[i * 3]! + n.x * k;
                pos[i * 3 + 1] = pos[i * 3 + 1]! + n.y * k;
                pos[i * 3 + 2] = pos[i * 3 + 2]! + n.z * k;
              }
            },
            { pointwise },
          );
        },
      });
      const rig = buildProceduralAnimeRig(adultPalette(), render);
      try {
        return rig.getAnatomyFrameStats!().anatomyTriangles;
      } finally {
        rig.dispose();
        unregisterRig3DAttachmentHook(id);
      }
    };
    const none = addedWith(null);
    const opaque = addedWith(false);
    const sampled = addedWith(true);
    expect(opaque).toBe(none);
    expect(sampled).toBeGreaterThan(none + 100);
  });
});

describe('overlapping regions stay inside the body budget (T-2546)', () => {
  it('counts what a region actually adds after a smaller region inside it has split the same level', () => {
    for (const total of [150, 400, 900]) {
      const geo = new THREE.PlaneGeometry(0.16, 0.16, 8, 8);
      const regions = createTorsoSurfaceRegions({
        geometry: geo,
        resolveAnchor: () => null,
        maxSubdivision: 3,
        triangleBudget: 100_000,
        totalTriangleBudget: total,
      });
      try {
        // The small region (registered first) splits its triangles, which then cost the large one more.
        regions.register({
          id: 'test.overlap.small',
          anchor: new THREE.Vector3(),
          normal: new THREE.Vector3(0, 0, 1),
          radiusMm: { u: 30, v: 30, depth: 20 },
          refineLevels: 3,
          refine: 'uniform',
        });
        regions.register({
          id: 'test.overlap.large',
          anchor: new THREE.Vector3(),
          normal: new THREE.Vector3(0, 0, 1),
          radiusMm: { u: 75, v: 75, depth: 20 },
          refineLevels: 3,
          refine: 'uniform',
        });
        regions.flush();
        const added = regions.stats().addedTriangles;
        expect(added).toBeGreaterThan(0);
        expect(added).toBeLessThanOrEqual(total);
      } finally {
        regions.dispose();
        geo.dispose();
      }
    }
  });
});
