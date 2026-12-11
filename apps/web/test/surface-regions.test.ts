import * as THREE from 'three';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  registerEditionAddon,
  resolveArtStyle,
  rigPaletteFromVisualSpec,
  setEditionAddonEnabled,
  unregisterEditionAddon,
  type RigPalette,
} from '@lifesim/bundled';
import {
  ANATOMY_DETAIL_PRESETS,
  CORE_GLUTEAL_CLEFT_REGION_ID,
  autoAnatomyDetailLevel,
  buildProceduralAnimeRig,
  computePoseSignals,
  createAnatomyDetailGovernor,
  createTorsoSurfaceRegions,
  getActiveAnatomyDetail,
  isAnatomyDetailSetting,
  refineTorsoRegion,
  registerRig3DAttachmentHook,
  reportAnatomyFrameTime,
  resetAnatomyDetailForTests,
  resolveAnatomyDetailPreset,
  setAnatomyDetailSetting,
  subscribeAnatomyDetail,
  surfaceFrame,
  fitQuadraticSurface,
  unregisterRig3DAttachmentHook,
  type Rig3DAttachmentContext,
  type Rig3DSurfaceRegionSpec,
} from '../src/lib/rig3d';

const render = resolveArtStyle('semi-realistic-anime').render;

function adultPalette(age = 28): RigPalette {
  return { ...rigPaletteFromVisualSpec({}, { actorId: `surface-region-${age}`, age }), dressState: 'uncensored' };
}

/** Edge topology on welded positions, so UV-seam duplicates count as one vertex. */
function edgeStats(geo: THREE.BufferGeometry) {
  const pos = geo.getAttribute('position');
  const keyOf = new Map<string, number>();
  const weld: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const k = `${Math.round(pos.getX(i) * 1e5)},${Math.round(pos.getY(i) * 1e5)},${Math.round(pos.getZ(i) * 1e5)}`;
    if (!keyOf.has(k)) keyOf.set(k, i);
    weld.push(keyOf.get(k)!);
  }
  const idx = geo.index!.array;
  const edges = new Map<string, number>();
  for (let t = 0; t < idx.length; t += 3) {
    const v = [weld[idx[t]!]!, weld[idx[t + 1]!]!, weld[idx[t + 2]!]!];
    if (v[0] === v[1] || v[1] === v[2] || v[2] === v[0]) continue; // degenerate (welded pole)
    for (let e = 0; e < 3; e++) {
      const a = v[e]!;
      const b = v[(e + 1) % 3]!;
      const k = a < b ? `${a}:${b}` : `${b}:${a}`;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  }
  let boundary = 0;
  let nonManifold = 0;
  for (const n of edges.values()) {
    if (n === 1) boundary++;
    else if (n > 2) nonManifold++;
  }
  return { boundary, nonManifold, edges: edges.size };
}

function meanEdgeMm(geo: THREE.BufferGeometry, verts: ArrayLike<number>): number {
  const inRegion = new Set(Array.from(verts));
  const pos = geo.getAttribute('position');
  const idx = geo.index!.array;
  let sum = 0;
  let n = 0;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let t = 0; t < idx.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const i = idx[t + e]!;
      const j = idx[t + ((e + 1) % 3)]!;
      if (!inRegion.has(i) || !inRegion.has(j)) continue;
      sum += a.fromBufferAttribute(pos, i).distanceTo(b.fromBufferAttribute(pos, j)) * 1000;
      n++;
    }
  }
  return n ? sum / n : 0;
}

function withRegionHook<T>(
  pal: RigPalette,
  specs: Rig3DSurfaceRegionSpec[],
  fn: (ctx: Rig3DAttachmentContext, rig: ReturnType<typeof buildProceduralAnimeRig>) => T,
): T {
  const id = `test.surface-regions.${Math.random().toString(36).slice(2)}`;
  let captured: Rig3DAttachmentContext | null = null;
  registerRig3DAttachmentHook({
    id,
    mount: (ctx) => {
      captured = ctx;
      for (const spec of specs) ctx.registerSurfaceRegion?.(spec);
    },
  });
  const rig = buildProceduralAnimeRig(pal, render);
  try {
    expect(captured).not.toBeNull();
    return fn(captured!, rig);
  } finally {
    rig.dispose();
    unregisterRig3DAttachmentHook(id);
  }
}

// Adult-only regions and uncensored torsos need an enabled 18+ edition, exactly as in the game.
const ADULT_EDITION = 'test.surface-regions.adult';
beforeAll(() => {
  registerEditionAddon({
    id: ADULT_EDITION,
    label: 'Test Adult',
    description: 'Test',
    ageGate: 18,
    anatomyFieldLabel: 'Profile',
    anatomyOptions: [{ id: 'none', label: 'None' }],
    extraWearModes: [{ id: 'uncensored', label: 'Figure', dressState: 'uncensored' }],
  });
  setEditionAddonEnabled(ADULT_EDITION, true);
});
afterAll(() => {
  setEditionAddonEnabled(ADULT_EDITION, false);
  unregisterEditionAddon(ADULT_EDITION);
});
afterEach(() => resetAnatomyDetailForTests({}));

describe('Surface regions: local refinement (T-2518)', () => {
  it('refines across a UV seam without cracks, T-junctions or moved original vertices', () => {
    const geo = new THREE.SphereGeometry(0.1, 32, 16);
    const before = edgeStats(geo);
    const origCount = geo.getAttribute('position').count;
    const origPos = Array.from(geo.getAttribute('position').array);
    // The sphere's UV seam runs through (-r, y, 0): centre the footprint on it.
    const res = refineTorsoRegion(
      geo,
      { id: 'seam', anchor: new THREE.Vector3(-0.1, 0, 0), normal: new THREE.Vector3(-1, 0, 0), radiusMm: { u: 45, v: 45, depth: 60 } },
      2,
    );
    const after = edgeStats(geo);
    expect(geo.getAttribute('position').count).toBeGreaterThan(origCount);
    expect(after.boundary).toBe(before.boundary);
    expect(after.nonManifold).toBe(0);
    expect(after.edges).toBeGreaterThan(before.edges * 1.2);
    expect(res.remap.length).toBe(origCount);
    expect(Array.from(res.remap.slice(0, 5))).toEqual([0, 1, 2, 3, 4]);
    expect(Array.from(geo.getAttribute('position').array).slice(0, origPos.length)).toEqual(origPos);
    // New vertices sit on the sphere (Hermite midpoints), not on the old flat facets.
    const pos = geo.getAttribute('position');
    for (let i = origCount; i < pos.count; i++) {
      expect(Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i))).toBeGreaterThan(0.0995);
    }
    expect(res.regionVerts.length).toBeGreaterThan(20);
  });

  it('builds a tangent frame with u to the left and v toward the head, or anterior on downward normals', () => {
    const post = surfaceFrame(new THREE.Vector3(), new THREE.Vector3(0, -0.45, -0.89));
    expect(post.u.x).toBeCloseTo(1, 5);
    expect(post.v.y).toBeGreaterThan(0);
    const inferior = surfaceFrame(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    expect(inferior.v.z).toBeCloseTo(1, 5);
    expect(Math.abs(inferior.u.dot(inferior.normal))).toBeLessThan(1e-6);
  });

  it('refines a torso region on the rig to ~5 mm edges with watertight topology and normalised skin weights', () => {
    resetAnatomyDetailForTests({ hardwareConcurrency: 16 });
    const pal = adultPalette();
    const baseline = buildProceduralAnimeRig(pal, render);
    const baseTorso = baseline.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
    const baseStats = edgeStats(baseTorso.geometry);
    const baseCount = baseTorso.geometry.getAttribute('position').count;
    const basePos = Array.from(baseTorso.geometry.getAttribute('position').array as Float32Array);
    baseline.dispose();

    withRegionHook(pal, [{ id: 'test.posterior', anchor: 'pelvisPosterior', radiusMm: { u: 30, v: 35, depth: 30 }, refineLevels: 2 }], (ctx, rig) => {
      const torso = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
      const geo = torso.geometry;
      const count = geo.getAttribute('position').count;
      expect(count).toBeGreaterThan(baseCount + 100);
      const stats = edgeStats(geo);
      expect(stats.boundary).toBe(baseStats.boundary);
      expect(stats.nonManifold).toBe(baseStats.nonManifold);
      // Original vertices keep their index and rest position; the remap is the identity.
      expect(Array.from(geo.getAttribute('position').array as Float32Array).slice(0, basePos.length)).toEqual(basePos);
      const remap = ctx.torsoVertexRemap!();
      expect(remap.length).toBe(baseCount);
      expect(remap[baseCount - 1]).toBe(baseCount - 1);
      const sw = geo.getAttribute('skinWeight');
      const si = geo.getAttribute('skinIndex');
      for (let i = baseCount; i < count; i++) {
        const sum = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i);
        expect(Math.abs(sum - 1)).toBeLessThan(1e-5);
        expect(si.getX(i)).toBeLessThan(41);
      }
      // About 20 mm → 5 mm inside the footprint.
      const handle = rig.registerSurfaceRegion!({
        id: 'test.probe',
        anchor: 'pelvisPosterior',
        radiusMm: { u: 18, v: 18, depth: 20 },
        refineLevels: 0,
      });
      const edgeMm = meanEdgeMm(geo, handle!.regionVerts());
      expect(edgeMm).toBeGreaterThan(2);
      expect(edgeMm).toBeLessThan(8.5);
      handle!.dispose();
    });
  });

  it('bakes signed height and region tint into the torso and keeps far skin untouched', () => {
    const spec: Rig3DSurfaceRegionSpec = {
      id: 'test.mound',
      anchor: 'pelvisAnterior',
      radiusMm: { u: 40, v: 40, depth: 35 },
      refineLevels: 1,
      height: (u, v) => 3 * Math.exp(-(u * u + v * v) / 200),
      tint: [{ colorHex: '#7a4a3a', weight: (u, v) => Math.exp(-(u * u + v * v) / 400) }],
    };
    withRegionHook(adultPalette(), [spec], (ctx, rig) => {
      const geo = (rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh).geometry;
      const tint = geo.getAttribute('regionTint');
      expect(tint).toBeDefined();
      const pos = geo.getAttribute('position');
      const anchor = ctx.anchors.pelvisAnterior;
      const normal = ctx.anchors.pelvisNormal;
      let nearest = -1;
      let nearestD = Infinity;
      let far = -1;
      let farD = 0;
      const p = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        const d = p.fromBufferAttribute(pos, i).distanceTo(anchor);
        if (d < nearestD) {
          nearestD = d;
          nearest = i;
        }
        if (d > farD) {
          farD = d;
          far = i;
        }
      }
      // Coverage is stored as 1 - w so untouched skin reads w = 1.
      expect(tint.getW(nearest)).toBeLessThan(0.3);
      expect(tint.getW(far)).toBe(1);
      expect(tint.getX(nearest)).toBeGreaterThan(tint.getZ(nearest));
      // The mound rises outward along the pelvis normal.
      const offset = p.fromBufferAttribute(pos, nearest).sub(anchor).dot(normal) * 1000;
      expect(offset).toBeGreaterThan(1.2);
      expect(offset).toBeLessThan(6);
    });
  });

  it('refuses adult-only regions for characters under 18 and accepts them for adults', () => {
    const spec: Rig3DSurfaceRegionSpec = { id: 'test.adult-region', adultOnly: true, anchor: 'pelvisInferior', radiusMm: { u: 20, v: 20 } };
    const minor = buildProceduralAnimeRig(rigPaletteFromVisualSpec({}, { actorId: 'minor-surface', age: 16 }), render);
    try {
      expect(minor.registerSurfaceRegion!(spec)).toBeNull();
      expect(minor.registerSurfaceRegion!({ ...spec, id: 'test.neutral', adultOnly: false })).not.toBeNull();
    } finally {
      minor.dispose();
    }
    const adult = buildProceduralAnimeRig(adultPalette(18), render);
    try {
      const handle = adult.registerSurfaceRegion!(spec);
      expect(handle).not.toBeNull();
      expect(handle!.regionVerts().length).toBeGreaterThan(0);
    } finally {
      adult.dispose();
    }
  });

  it('keeps the deformTorsoVertices shim working on refined torsos', () => {
    withRegionHook(adultPalette(), [{ id: 'test.shim', anchor: 'pelvisPosterior', radiusMm: { u: 25, v: 25 }, refineLevels: 2 }], (ctx, rig) => {
      const geo = (rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh).geometry;
      const pos = geo.getAttribute('position');
      const before = Array.from(pos.array as Float32Array);
      let seenCount = 0;
      ctx.deformTorsoVertices('shim', (p, _base, count) => {
        seenCount = count;
        for (let i = 1; i < p.length; i += 3) p[i] = p[i]! + 0.004;
      });
      expect(seenCount).toBe(pos.count);
      expect(pos.getY(pos.count - 1)).toBeCloseTo(before[(pos.count - 1) * 3 + 1]! + 0.004, 6);
      ctx.removeTorsoDeformation('shim');
      expect(Array.from(geo.getAttribute('position').array as Float32Array)).toEqual(before);
    });
  });
});

describe('Pose signals and correctives (T-2518)', () => {
  const bonesOf = (root: THREE.Object3D) => {
    const out: Record<string, THREE.Bone> = {};
    root.traverse((o) => {
      if ((o as THREE.Bone).isBone) out[o.name] = o as THREE.Bone;
    });
    return out;
  };

  it('is zero at the rest pose and cleft spread rises monotonically with hip flexion', () => {
    const rig = buildProceduralAnimeRig(adultPalette(), render);
    try {
      const bones = bonesOf(rig.root);
      const rest = computePoseSignals(bones);
      for (const v of Object.values(rest)) expect(Math.abs(v)).toBeLessThan(1e-6);
      let last = -1;
      for (const deg of [0, 20, 45, 70, 90, 110]) {
        // Forward flexion swings the knee toward +Z: a negative rotation about +X.
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (-deg * Math.PI) / 180);
        bones.lThigh!.quaternion.copy(q);
        bones.rThigh!.quaternion.copy(q);
        const s = computePoseSignals(bones);
        expect(s.hipFlexL).toBeCloseTo((deg * Math.PI) / 180, 2);
        expect(s.cleftSpread01).toBeGreaterThanOrEqual(last);
        if (deg > 0) expect(s.cleftSpread01).toBeGreaterThan(last);
        last = s.cleftSpread01;
      }
      expect(last).toBeGreaterThan(0.6);
      // Abduction opens the thighs.
      bones.lThigh!.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.5);
      bones.rThigh!.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.5);
      const spread = computePoseSignals(bones);
      expect(spread.hipAbductL).toBeGreaterThan(0.4);
      expect(spread.hipAbductR).toBeGreaterThan(0.4);
      expect(spread.thighGap01).toBeGreaterThan(0.5);
    } finally {
      rig.dispose();
    }
  });

  it('ships the core gluteal-cleft corrective as a GPU morph target driven by pose, zero at rest', () => {
    const rig = buildProceduralAnimeRig(adultPalette(), render);
    try {
      const torso = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
      const morph = torso.geometry.morphAttributes.position;
      expect(morph?.length).toBeGreaterThanOrEqual(1);
      expect(torso.geometry.morphTargetsRelative).toBe(true);
      const ids = rig.getSurfaceCorrectives!().map((c) => c.id);
      expect(ids).toContain(`${CORE_GLUTEAL_CLEFT_REGION_ID}:cleft-spread`);
      // The delta pushes the cheeks apart: left side +X, right side -X, midline still.
      const delta = morph![0]!;
      let maxL = 0;
      let minR = 0;
      for (let i = 0; i < delta.count; i++) {
        maxL = Math.max(maxL, delta.getX(i));
        minR = Math.min(minR, delta.getX(i));
      }
      expect(maxL * 1000).toBeGreaterThan(4);
      expect(minR * 1000).toBeLessThan(-4);

      const bones = bonesOf(rig.root);
      const flexed = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -1.4);
      // Hold the thighs flexed through the update; the body controller would otherwise re-pose them.
      rig.update(1 / 60, 1 / 60);
      const restInfl = rig.getSurfaceCorrectives!()[0]!.influence;
      bones.lThigh!.quaternion.copy(flexed);
      bones.rThigh!.quaternion.copy(flexed);
      const s = computePoseSignals(bones);
      expect(s.cleftSpread01).toBeGreaterThan(restInfl);
    } finally {
      rig.dispose();
    }
  });

  it('computes pose signals and corrective influences well inside the per-frame budget', () => {
    const rig = buildProceduralAnimeRig(adultPalette(), render);
    try {
      const bones = bonesOf(rig.root);
      const t0 = performance.now();
      for (let i = 0; i < 2000; i++) computePoseSignals(bones);
      const perFrame = (performance.now() - t0) / 2000;
      expect(perFrame).toBeLessThan(0.1);
      const u0 = performance.now();
      for (let i = 0; i < 30; i++) rig.update(1 / 60, (i + 1) / 60);
      expect((performance.now() - u0) / 30).toBeLessThan(25);
    } finally {
      rig.dispose();
    }
  });
});

describe('Anatomy Detail graphics setting (T-2518)', () => {
  it('has the four presets from the plan and validates settings', () => {
    // T-2525: levels are capped per preset, and a per-region triangle budget keeps small regions refined on Low.
    expect(ANATOMY_DETAIL_PRESETS.low.regionSubdivision).toBe(2);
    expect(ANATOMY_DETAIL_PRESETS.medium.regionSubdivision).toBe(3);
    expect(ANATOMY_DETAIL_PRESETS.high.regionSubdivision).toBe(3);
    const budgets = (['low', 'medium', 'high', 'ultra'] as const).map((l) => ANATOMY_DETAIL_PRESETS[l].regionTriangleBudget);
    expect(budgets).toEqual([...budgets].sort((a, b) => a - b));
    expect(budgets[0]).toBeGreaterThan(0);
    expect(ANATOMY_DETAIL_PRESETS.ultra.adaptiveNearCamera).toBe(true);
    expect([ANATOMY_DETAIL_PRESETS.low.canalRings, ANATOMY_DETAIL_PRESETS.low.canalRadial]).toEqual([10, 16]);
    expect([ANATOMY_DETAIL_PRESETS.ultra.canalRings, ANATOMY_DETAIL_PRESETS.ultra.canalRadial]).toEqual([32, 48]);
    expect(ANATOMY_DETAIL_PRESETS.high.maxSkinContacts).toBe(6);
    expect(isAnatomyDetailSetting('ultra')).toBe(true);
    expect(isAnatomyDetailSetting('extreme')).toBe(false);
  });

  it('auto picks High on desktops, Medium on phones, Low on software GPUs, and honours overrides', () => {
    expect(autoAnatomyDetailLevel({ hardwareConcurrency: 16, deviceMemoryGb: 16 })).toBe('high');
    expect(autoAnatomyDetailLevel({ coarsePointer: true, screenShortSidePx: 390 })).toBe('medium');
    expect(autoAnatomyDetailLevel({ gpuRenderer: 'Google SwiftShader' })).toBe('low');
    expect(autoAnatomyDetailLevel({ deviceMemoryGb: 2 })).toBe('low');
    expect(resolveAnatomyDetailPreset('auto', { device: {}, autoStepDown: 1 }).level).toBe('medium');
    expect(resolveAnatomyDetailPreset('ultra', { autoStepDown: 3 }).level).toBe('ultra');
    expect(resolveAnatomyDetailPreset('high', { overrides: { maxSkinContacts: 3 } }).maxSkinContacts).toBe(3);
  });

  it('steps auto down one level after sustained slow frames, never in a manual preset', () => {
    const gov = createAnatomyDetailGovernor({ budgetMs: 20, holdSeconds: 1 });
    let fired = 0;
    for (let i = 0; i < 120; i++) if (gov.sample(1 / 60)) fired++;
    expect(fired).toBe(0);
    for (let i = 0; i < 120; i++) if (gov.sample(0.04)) fired++;
    expect(fired).toBeGreaterThanOrEqual(1);

    resetAnatomyDetailForTests({ hardwareConcurrency: 16 });
    expect(getActiveAnatomyDetail().level).toBe('high');
    let stepped = false;
    for (let i = 0; i < 400 && !stepped; i++) stepped = reportAnatomyFrameTime(0.05, i * 0.05);
    expect(stepped).toBe(true);
    expect(getActiveAnatomyDetail().level).toBe('medium');
    setAnatomyDetailSetting('ultra');
    for (let i = 0; i < 400; i++) expect(reportAnatomyFrameTime(0.05, 100 + i * 0.05)).toBe(false);
    expect(getActiveAnatomyDetail().level).toBe('ultra');
  });

  it('rebuilds live rigs without a reload when the preset changes', () => {
    resetAnatomyDetailForTests({ hardwareConcurrency: 16 });
    setAnatomyDetailSetting('high');
    const seen: string[] = [];
    const off = subscribeAnatomyDetail((p) => seen.push(p.level));
    // A large region, so each preset's per-region triangle budget allows a different depth.
    withRegionHook(
      adultPalette(),
      [{ id: 'test.live', anchor: 'pelvisPosterior', radiusMm: { u: 90, v: 90, depth: 60 }, refineLevels: 3 }],
      (_ctx, rig) => {
        const torso = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
        const high = torso.geometry.getAttribute('position').count;
        setAnatomyDetailSetting('low');
        rig.update(1 / 60, 1 / 60);
        const low = torso.geometry.getAttribute('position').count;
        setAnatomyDetailSetting('medium');
        rig.update(1 / 60, 2 / 60);
        const medium = torso.geometry.getAttribute('position').count;
        expect(low).toBeLessThan(medium);
        expect(medium).toBeLessThan(high);
        // Morph targets survive the rebuild.
        expect(torso.morphTargetInfluences?.length).toBe(torso.geometry.morphAttributes.position?.length);
      },
    );
    off();
    expect(seen).toEqual(['low', 'medium']);
  });

  it('refines small regions fully on Low within the per-region triangle budget, symmetrically (T-2525)', () => {
    resetAnatomyDetailForTests({ hardwareConcurrency: 16 });
    const chest = (anchor: 'chestL' | 'chestR') => ({
      id: `test.${anchor}`,
      anchor,
      radiusMm: { u: 26, v: 26, depth: 20 },
      refineLevels: 3 as const,
    });
    const large = { id: 'test.large', anchor: 'pelvisPosterior' as const, radiusMm: { u: 90, v: 90, depth: 60 }, refineLevels: 3 as const };
    const levelsAt = (level: 'low' | 'high') => {
      setAnatomyDetailSetting(level);
      return withRegionHook(adultPalette(), [chest('chestL'), chest('chestR'), large], (_ctx, rig) => {
        const torso = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
        const probe = rig.registerSurfaceRegion!({ id: 'test.probe', anchor: 'chestL', radiusMm: { u: 10, v: 10, depth: 15 }, refineLevels: 0 });
        const edge = meanEdgeMm(torso.geometry, probe!.regionVerts());
        const out = { edge, count: torso.geometry.getAttribute('position').count };
        probe!.dispose();
        return out;
      });
    };
    const low = levelsAt('low');
    const high = levelsAt('high');
    // Small chest regions refine on Low (≈5 mm) and reach level 3 (≈2.5 mm) on High; the big region is held back on Low.
    expect(low.edge).toBeLessThan(8);
    expect(high.edge).toBeLessThan(3.6);
    expect(high.count).toBeGreaterThan(low.count);
    setAnatomyDetailSetting('high');
  });

  it('reports the applied level per region, equal for mirrored regions', () => {
    resetAnatomyDetailForTests({ hardwareConcurrency: 16 });
    setAnatomyDetailSetting('low');
    withRegionHook(adultPalette(), [], (ctx) => {
      const l = ctx.registerSurfaceRegion!({ id: 'test.l', anchor: 'chestL', radiusMm: { u: 26, v: 26, depth: 20 }, refineLevels: 3 });
      const r = ctx.registerSurfaceRegion!({ id: 'test.r', anchor: 'chestR', radiusMm: { u: 26, v: 26, depth: 20 }, refineLevels: 3 });
      const big = ctx.registerSurfaceRegion!({ id: 'test.big', anchor: 'pelvisPosterior', radiusMm: { u: 90, v: 90, depth: 60 }, refineLevels: 3 });
      // The chest apex is already finely modelled (~4 mm edges), so Low may leave it as is; the budget is per region.
      const lowL = l!.refineLevel();
      expect(r!.refineLevel()).toBe(lowL);
      expect(big!.refineLevel()).toBeLessThanOrEqual(lowL);
      expect(big!.refineLevel()).toBe(0);
      setAnatomyDetailSetting('high');
      expect(r!.refineLevel()).toBe(l!.refineLevel());
      expect(l!.refineLevel()).toBeGreaterThan(lowL);
    });
  });
});

describe('region relax (T-2525)', () => {
  it('fits a quadratic surface exactly', () => {
    const u: number[] = [];
    const v: number[] = [];
    const w: number[] = [];
    for (let x = -20; x <= 20; x += 5)
      for (let y = -20; y <= 20; y += 5) {
        u.push(x);
        v.push(y);
        w.push(1 + 0.2 * x - 0.1 * y - 0.01 * x * x + 0.003 * x * y - 0.02 * y * y);
      }
    const c = fitQuadraticSurface(u, v, w, u.length)!;
    [1, 0.2, -0.1, -0.01, 0.003, -0.02].forEach((want, i) => expect(c[i]).toBeCloseTo(want, 6));
    expect(fitQuadraticSurface([0, 1], [0, 1], [0, 1], 2)).toBeNull();
  });

  it('flattens a small modelled feature under the region but keeps the larger curvature', () => {
    resetAnatomyDetailForTests({ hardwareConcurrency: 16 });
    setAnatomyDetailSetting('high');
    // Height of the skin at the chest anchor above the plane through the 8–20 mm ring around it (mm).
    const prominence = (relax: number) =>
      withRegionHook(
        adultPalette(),
        // Uniform refinement in both runs, so the ring average below samples the same vertex layout (T-2531 made
        // relax regions adaptive by default, which would leave the relaxed quadric coarse and sample it sparsely).
        [{ id: 'test.relax', anchor: 'chestL', radiusMm: { u: 30, v: 30, depth: 22 }, refineLevels: 2, relax, refine: 'uniform' }],
        (ctx, rig) => {
          const torso = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
          const h = rig.registerSurfaceRegion!({ id: 'test.relax.probe', anchor: 'chestL', radiusMm: { u: 22, v: 22, depth: 22 }, refineLevels: 0 })!;
          const local = h.regionLocal();
          let centre = Infinity;
          let centreW = 0;
          const ring: [number, number, number][] = [];
          for (let k = 0; k < local.length / 4; k++) {
            const [u, v, w] = [local[k * 4]!, local[k * 4 + 1]!, local[k * 4 + 2]!];
            const r = Math.hypot(u, v);
            if (r < centre) {
              centre = r;
              centreW = w;
            }
            if (r > 8 && r < 20) ring.push([u, v, w]);
          }
          expect(torso.geometry.getAttribute('position').count).toBeGreaterThan(0);
          // Plane fit through the ring.
          const c = fitQuadraticSurface(
            ring.map((p) => p[0]),
            ring.map((p) => p[1]),
            ring.map((p) => p[2]),
            ring.length,
          )!;
          h.dispose();
          void ctx;
          return { bump: centreW - c[0]!, ringW: ring.reduce((a, p) => a + p[2], 0) / ring.length };
        },
      );
    const before = prominence(0);
    const after = prominence(1);
    expect(before.bump).toBeGreaterThan(2);
    expect(after.bump).toBeLessThan(before.bump * 0.4);
    // The surrounding chest keeps its shape.
    expect(Math.abs(after.ringW - before.ringW)).toBeLessThan(1.5);
  });
});

describe('relax on creased and folded skin (T-2531)', () => {
  // A flat 100 mm sheet whose skin a test damages near the centre, then relaxes with one region.
  const relaxedSheet = (damage: (pos: THREE.BufferAttribute, nrm: THREE.BufferAttribute, at: (x: number, y: number) => number) => void) => {
    const geo = new THREE.PlaneGeometry(0.1, 0.1, 10, 10);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
    const at = (x: number, y: number) => {
      for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getX(i) - x) < 1e-6 && Math.abs(pos.getY(i) - y) < 1e-6) return i;
      throw new Error('no vertex');
    };
    damage(pos, nrm, at);
    const regions = createTorsoSurfaceRegions({
      geometry: geo,
      resolveAnchor: () => null,
      maxSubdivision: 3,
      triangleBudget: 1e5,
      totalTriangleBudget: 1e5,
    });
    regions.register({
      id: 'test.relax.sheet',
      anchor: new THREE.Vector3(),
      normal: new THREE.Vector3(0, 0, 1),
      radiusMm: { u: 45, v: 45, depth: 20 },
      refineLevels: 0,
      relax: 1,
    });
    regions.flush();
    return { geo, regions };
  };

  it('relaxes a crease vertex that faces away from the region', () => {
    let pit = -1;
    const { geo, regions } = relaxedSheet((pos, nrm, at) => {
      // The inner wall of a crease: 4 mm deep, its normal turned away from the region.
      pit = at(0.01, 0);
      pos.setZ(pit, -0.004);
      nrm.setXYZ(pit, 0, 0, -1);
    });
    try {
      const pos = geo.getAttribute('position');
      let z = Infinity;
      for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getX(i) - 0.01) < 1e-6 && Math.abs(pos.getY(i)) < 1e-6) z = pos.getZ(i);
      expect(Math.abs(z)).toBeLessThan(0.0005);
    } finally {
      regions.dispose();
      geo.dispose();
    }
  });

  it('unfolds skin folded over itself before flattening it', () => {
    const { geo, regions } = relaxedSheet((pos, _nrm, at) => {
      // Drag one vertex 15 mm across its neighbour (10 mm grid): the triangles around it invert.
      const i = at(0, 0);
      pos.setX(i, 0.015);
      pos.setZ(i, -0.002);
    });
    try {
      const pos = geo.getAttribute('position');
      const index = geo.index!.array;
      let inverted = 0;
      for (let t = 0; t < index.length; t += 3) {
        const [a, b, c] = [index[t]!, index[t + 1]!, index[t + 2]!];
        const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
        const cy = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
        if (Math.hypot(cx, cy) > 0.03) continue;
        const area = (pos.getX(b) - pos.getX(a)) * (pos.getY(c) - pos.getY(a)) - (pos.getY(b) - pos.getY(a)) * (pos.getX(c) - pos.getX(a));
        if (area <= 0) inverted++;
      }
      expect(inverted).toBe(0);
    } finally {
      regions.dispose();
      geo.dispose();
    }
  });
});

describe('relax spreads out a modelled knob instead of crushing it (T-2531)', () => {
  // A 3 mm grid with an 8 mm knob pinched at its base: the base ring is pulled in under the top (an undercut).
  // The walls face sideways, so the facing test alone never untangles them; flattened in place they would crumple
  // into slivers and folded triangles whose normals point every way (the ink outline then sprays out sideways).
  const relaxKnob = (normals?: (pos: THREE.BufferAttribute, nrm: THREE.BufferAttribute) => void) => {
    const geo = new THREE.PlaneGeometry(0.12, 0.12, 40, 40);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) * 1000;
      const y = pos.getY(i) * 1000;
      const r = Math.hypot(x, y);
      if (r < 4.5) pos.setZ(i, 0.008);
      else if (r < 7) {
        pos.setX(i, (x * 3.6) / r / 1000);
        pos.setY(i, (y * 3.6) / r / 1000);
      }
    }
    geo.computeVertexNormals();
    // The knob's rim and pinched base are its walls: their normals point sideways, as on a modelled knob.
    const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i));
      if (r > 0.003 && r < 0.0045) nrm.setXYZ(i, pos.getX(i) / r, pos.getY(i) / r, 0);
    }
    normals?.(pos, nrm);
    const regions = createTorsoSurfaceRegions({
      geometry: geo,
      resolveAnchor: () => null,
      maxSubdivision: 3,
      triangleBudget: 1e5,
      totalTriangleBudget: 1e5,
    });
    regions.register({
      id: 'test.relax.knob',
      anchor: new THREE.Vector3(0, 0, 0),
      normal: new THREE.Vector3(0, 0, 1),
      radiusMm: { u: 30, v: 30, depth: 22 },
      refineLevels: 0,
      relax: 1,
    });
    regions.flush();
    return { geo, regions };
  };

  it('flattens a knob whose walls and underside all face away', () => {
    // Every vertex from 3 to 7.5 mm out faces down (a pinched underside): its neighbours face away too, so only the
    // relax core takes it in. Left out, it would stand in the relaxed skin as a 1–2 mm sawtooth.
    const { geo, regions } = relaxKnob((pos, nrm) => {
      for (let i = 0; i < pos.count; i++) {
        const r = Math.hypot(pos.getX(i), pos.getY(i));
        if (r > 0.003 && r < 0.0075) nrm.setXYZ(i, 0, 0, -1);
      }
    });
    try {
      const p = geo.getAttribute('position');
      let worst = 0;
      for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i), p.getY(i)) < 0.012) worst = Math.max(worst, Math.abs(p.getZ(i)) * 1000);
      expect(worst).toBeLessThan(0.5);
    } finally {
      regions.dispose();
      geo.dispose();
    }
  });

  it('leaves no crushed or folded triangle and every normal facing out', () => {
    const { geo, regions } = relaxKnob();
    try {
      const p = geo.getAttribute('position');
      const n = geo.getAttribute('normal');
      const index = geo.index!.array;
      let worstQuality = 1;
      for (let t = 0; t < index.length; t += 3) {
        const [a, b, c] = [index[t]!, index[t + 1]!, index[t + 2]!];
        const pa = new THREE.Vector3().fromBufferAttribute(p, a);
        const pb = new THREE.Vector3().fromBufferAttribute(p, b);
        const pc = new THREE.Vector3().fromBufferAttribute(p, c);
        if (Math.hypot(pa.x, pa.y) > 0.012) continue;
        const cross = new THREE.Vector3().subVectors(pb, pa).cross(new THREE.Vector3().subVectors(pc, pa));
        const edges = pa.distanceToSquared(pb) + pb.distanceToSquared(pc) + pc.distanceToSquared(pa);
        // Signed shape quality seen along the region normal: 1 equilateral, ≤ 0 folded.
        worstQuality = Math.min(worstQuality, (2 * Math.sqrt(3) * cross.z) / edges);
      }
      let worstNormal = 1;
      for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i), p.getY(i)) < 0.012) worstNormal = Math.min(worstNormal, n.getZ(i));
      expect(worstQuality).toBeGreaterThan(0.06);
      expect(worstNormal).toBeGreaterThan(0.9);
    } finally {
      regions.dispose();
      geo.dispose();
    }
  });
});

describe('relax keeps the skin curvature around a removed feature (T-2531)', () => {
  // A 4 mm modelled dome (σ 5 mm) on curved skin: relax should remove the dome and continue the surrounding curve
  // through the centre, not leave a raised flat cap with a shoulder at the rim.
  const residualMm = (shape: (rMm: number) => number, domeAtMm = 0) => {
    const geo = new THREE.PlaneGeometry(0.12, 0.12, 40, 40);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const dome = (x: number, y: number) => 4 * Math.exp(-((x - domeAtMm) ** 2 + y * y) / 50);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) * 1000;
      const y = pos.getY(i) * 1000;
      pos.setZ(i, (shape(Math.hypot(x, y)) + dome(x, y)) / 1000);
    }
    geo.computeVertexNormals();
    const regions = createTorsoSurfaceRegions({
      geometry: geo,
      resolveAnchor: () => null,
      maxSubdivision: 3,
      triangleBudget: 1e5,
      totalTriangleBudget: 1e5,
    });
    try {
      regions.register({
        id: 'test.relax.curve',
        anchor: new THREE.Vector3(0, 0, shape(0) / 1000),
        normal: new THREE.Vector3(0, 0, 1),
        radiusMm: { u: 30, v: 30, depth: 22 },
        refineLevels: 0,
        relax: 1,
      });
      regions.flush();
      const p = geo.getAttribute('position');
      let worst = 0;
      for (let i = 0; i < p.count; i++) {
        const r = Math.hypot(p.getX(i), p.getY(i)) * 1000;
        if (r <= 18) worst = Math.max(worst, Math.abs(p.getZ(i) * 1000 - shape(r)));
      }
      return worst;
    } finally {
      regions.dispose();
      geo.dispose();
    }
  };

  it('on flat skin', () => {
    expect(residualMm(() => 0)).toBeLessThan(0.35);
  });

  it('on a curved surface (60 mm sphere)', () => {
    expect(residualMm((r) => -(r * r) / 120)).toBeLessThan(0.35);
  });

  it('when the feature is off the centre, halfway to the rim', () => {
    expect(residualMm(() => 0, 15)).toBeLessThan(0.6);
  });
});
