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
  MIN_REFINE_EDGE_MM,
  registerRig3DAttachmentHook,
  reportAnatomyFrameTime,
  resetAnatomyDetailForTests,
  resolveAnatomyDetailPreset,
  setAnatomyDetailSetting,
  subscribeAnatomyDetail,
  surfaceFrame,
  fitQuadraticSurface,
  straightenInwardCurvature,
  fitThinPlate,
  lowPassHeights,
  relaxFadeLowPass,
  RELAX_LOW_PASS_FADE_START,
  smoothMax,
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

  it('blends height towards the footprint direction, with bounded and optional hints', () => {
    const bake = (heightFrameMix?: Rig3DSurfaceRegionSpec['heightFrameMix']) =>
      withRegionHook(
        adultPalette(),
        [
          {
            id: 'test.direction',
            anchor: 'pelvisAnterior',
            radiusMm: { u: 45, v: 55, depth: 45 },
            height: () => 3,
            heightFrameMix,
          },
        ],
        (_, rig) => (rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh).geometry.getAttribute('position').array.slice(),
      );
    const plain = bake();
    const fixed = bake(() => 1);
    const half = bake(() => 0.5);
    let changed = 0;
    for (let i = 0; i < plain.length; i++) {
      if (plain[i] !== fixed[i]) changed++;
      if (Math.abs(half[i]! - (plain[i]! + fixed[i]!) * 0.5) > 1e-6) throw new Error('nonlinear blend at ' + i);
    }
    expect(changed).toBeGreaterThan(30);
    expect(bake(() => 9)).toEqual(fixed);
    expect(bake(() => NaN)).toEqual(plain);
    expect(
      bake(() => {
        throw new Error('unloaded');
      }),
    ).toEqual(plain);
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

describe('relaxConvex keeps a relaxed feature from sinking into a dish (T-2546)', () => {
  // A 140 mm sheet bulging outward across u, with a modelled knob at the centre and a hollow 14 mm above it (like a
  // crease under a muscle edge). The relax fit bends through the hollow; relaxConvex straightens that out.
  const run = (relaxConvex: boolean, hollowMm = 6, surface: Partial<Rig3DSurfaceRegionSpec> = {}) => {
    const geo = new THREE.PlaneGeometry(0.14, 0.14, 28, 28);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const shape = (x: number, y: number) =>
      -(x * x) / 150 + 3 * Math.exp(-(x * x + y * y) / 30) - hollowMm * Math.exp(-(x * x) / 2000 - ((y - 14) * (y - 14)) / 40);
    for (let i = 0; i < pos.count; i++) pos.setZ(i, shape(pos.getX(i) * 1000, pos.getY(i) * 1000) / 1000);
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
        id: 'test.relax.convex',
        anchor: new THREE.Vector3(0, 0, shape(0, 0) / 1000),
        normal: new THREE.Vector3(0, 0, 1),
        radiusMm: { u: 42, v: 42, depth: 22 },
        refineLevels: 0,
        relax: 1,
        relaxConvex,
        ...surface,
      });
      regions.flush();
      const p = geo.getAttribute('position');
      // Heights along u = 0 by v (mm).
      const col = new Map<number, number>();
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 1e-6) col.set(Math.round(p.getY(i) * 1000), p.getZ(i) * 1000);
      return col;
    } finally {
      regions.dispose();
      geo.dispose();
    }
  };

  it('straightens the inward curve and keeps the outward one', () => {
    const plain = run(false);
    const convex = run(true);
    // Sag of the centre below the straight line between v = ±30 mm.
    const sag = (c: Map<number, number>) => (c.get(-30)! + c.get(30)!) / 2 - c.get(0)!;
    expect(sag(plain)).toBeGreaterThan(1);
    expect(sag(convex)).toBeLessThan(0.3);
    // The knob still goes.
    expect(convex.get(0)!).toBeLessThan(1.5);
  });

  it('lifts a deep hollow beside the feature all the way, leaving no step', () => {
    // 10 mm deep: past the default lift limit, so it used to be lifted only part of the way.
    const col = run(true, 10);
    const ys = [...col.keys()].filter((y) => Math.abs(y) <= 30).sort((a, b) => a - b);
    let worst = 0;
    for (let k = 1; k + 1 < ys.length; k++) worst = Math.max(worst, Math.abs(col.get(ys[k - 1]!)! - 2 * col.get(ys[k]!)! + col.get(ys[k + 1]!)!));
    // Second difference over 5 mm steps: a smooth surface bends by well under 1 mm; a step shows as several.
    expect(worst).toBeLessThan(0.8);
  });

  it('lifts the low-pass out of the hollow too, smoothly, and leaves it dished without relaxConvex (T-2547)', () => {
    const lowPass = { relaxSurface: 'low-pass', relaxScaleMm: 10 } as const;
    const sag = (c: Map<number, number>) => (c.get(-30)! + c.get(30)!) / 2 - c.get(0)!;
    const dished = run(false, 6, lowPass);
    const lifted = run(true, 6, lowPass);
    expect(sag(dished)).toBeGreaterThan(0.5);
    expect(sag(lifted)).toBeLessThan(0.5 * sag(dished));
    expect(lifted.get(0)!).toBeLessThan(1.5);
    const ys = [...lifted.keys()].filter((y) => Math.abs(y) <= 35).sort((a, b) => a - b);
    let worst = 0;
    for (let k = 1; k + 1 < ys.length; k++)
      worst = Math.max(worst, Math.abs(lifted.get(ys[k - 1]!)! - 2 * lifted.get(ys[k]!)! + lifted.get(ys[k + 1]!)!));
    expect(worst).toBeLessThan(0.8);
  });

  it('hands the low-pass back over a wide C² band, and blends by a smooth maximum', () => {
    expect(relaxFadeLowPass(0)).toBe(1);
    expect(relaxFadeLowPass(RELAX_LOW_PASS_FADE_START)).toBe(1);
    expect(relaxFadeLowPass(1)).toBe(0);
    // Flat at both ends of the ramp (no slope step), and still near half way at its middle.
    const h = 1e-4;
    expect(Math.abs(relaxFadeLowPass(RELAX_LOW_PASS_FADE_START + h) - 1)).toBeLessThan(1e-9);
    expect(relaxFadeLowPass(1 - h)).toBeLessThan(1e-9);
    expect(relaxFadeLowPass((1 + RELAX_LOW_PASS_FADE_START) / 2)).toBeCloseTo(0.5, 6);
    expect(smoothMax(5, 0, 1)).toBeCloseTo(5, 1);
    expect(smoothMax(0, 0, 1)).toBeCloseTo(0.5, 9);
    expect(smoothMax(2, 3, 0.1)).toBeGreaterThanOrEqual(3);
  });

  it('only clamps inward curvature in a fitted quadratic', () => {
    // w = 0.01·u² − 0.02·v² + 1: inward across u, outward along v.
    const us: number[] = [];
    const vs: number[] = [];
    const ws: number[] = [];
    for (let u = -20; u <= 20; u += 4) for (let v = -20; v <= 20; v += 4) (us.push(u), vs.push(v), ws.push(0.01 * u * u - 0.02 * v * v + 1));
    const c = straightenInwardCurvature([1, 0, 0, 0.01, 0, -0.02], us, vs, ws);
    expect(c[3]).toBeCloseTo(0, 9);
    expect(c[4]).toBeCloseTo(0, 9);
    expect(c[5]).toBeCloseTo(-0.02, 9);
    const dome = [0.5, 0.1, 0, -0.01, 0.002, -0.02];
    expect(straightenInwardCurvature(dome, us, vs, ws)).toBe(dome);
  });
});

describe("relaxSurface: 'thin-plate' continues the body's own changing curvature (T-2546)", () => {
  // A 140 mm sheet whose curvature grows toward the sides (like a torso curving round), with a 3 mm knob at the centre
  // and a broad shallow hollow running across it 32 mm above the centre (like the edge of a muscle), which crosses the rim.
  const truth = (x: number, y: number) => -(x * x) / 400 - (x * x * x * x) / 600000 - (y * y) / 900 - 2 * Math.exp(-((y - 32) ** 2) / 120);
  const rimBend = (relaxSurface: 'quadratic' | 'thin-plate') => {
    const geo = new THREE.PlaneGeometry(0.14, 0.14, 35, 35);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) * 1000;
      const y = pos.getY(i) * 1000;
      pos.setZ(i, (truth(x, y) + 3 * Math.exp(-(x * x + y * y) / 30)) / 1000);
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
        id: 'test.relax.tps',
        anchor: new THREE.Vector3(0, 0, truth(0, 0) / 1000),
        normal: new THREE.Vector3(0, 0, 1),
        radiusMm: { u: 42, v: 42, depth: 22 },
        refineLevels: 0,
        relax: 1,
        relaxSurface,
      });
      regions.flush();
      const p = geo.getAttribute('position');
      // Height error against the true surface on the 4 mm grid, by (x, y) in mm.
      const err = new Map<string, number>();
      for (let i = 0; i < p.count; i++) {
        const x = Math.round(p.getX(i) * 1000);
        const y = Math.round(p.getY(i) * 1000);
        err.set(`${x},${y}`, p.getZ(i) * 1000 - truth(x, y));
      }
      // A ring shows as a bend in the error along a line out from the centre: its second difference, 26–50 mm out.
      let bend = 0;
      for (const [x, y] of [...err.keys()].map((k) => k.split(',').map(Number) as [number, number])) {
        const r = Math.hypot(x, y);
        if (r < 26 || r > 50) continue;
        for (const [dx, dy] of [
          [4, 0],
          [0, 4],
        ] as const) {
          if (Math.abs(dx ? x : y) < 20) continue;
          const a0 = err.get(`${x - dx},${y - dy}`);
          const a2 = err.get(`${x + dx},${y + dy}`);
          if (a0 === undefined || a2 === undefined) continue;
          bend = Math.max(bend, Math.abs(a0 - 2 * err.get(`${x},${y}`)! + a2));
        }
      }
      return bend;
    } finally {
      regions.dispose();
      geo.dispose();
    }
  };

  it('blends into the surrounding skin at the rim without the bend a single quadratic leaves', () => {
    const quad = rimBend('quadratic');
    const tps = rimBend('thin-plate');
    // The quadratic ends the hollow abruptly at the rim (a ring); the thin-plate fill carries it in smoothly.
    expect(quad).toBeGreaterThan(0.3);
    expect(tps).toBeLessThan(0.6 * quad);
  });

  it('fits a thin-plate spline that reproduces a plane and passes near its samples', () => {
    const us: number[] = [];
    const vs: number[] = [];
    const ws: number[] = [];
    for (let a = 0; a < 24; a++) {
      const t = (a / 24) * Math.PI * 2;
      us.push(40 * Math.cos(t));
      vs.push(40 * Math.sin(t));
      ws.push(1 + 0.2 * 40 * Math.cos(t) - 0.1 * 40 * Math.sin(t));
    }
    const f = fitThinPlate(us, vs, ws)!;
    expect(f(0, 0)).toBeCloseTo(1, 6);
    expect(f(10, -5)).toBeCloseTo(1 + 2 + 0.5, 6);
    expect(fitThinPlate([0, 1], [0, 1], [0, 0])).toBeNull();
  });
});

describe('retriangulate flips slivers into well-shaped triangles (T-2546)', () => {
  const minQuality = (geo: THREE.BufferGeometry, maxR: number, shift?: (x: number, y: number) => [number, number, number]) => {
    const pos = geo.getAttribute('position');
    const index = geo.index!.array;
    const p = (i: number) => {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const d = shift ? shift(x, y) : [0, 0, 0];
      return new THREE.Vector3(x + d[0], y + d[1], pos.getZ(i) + d[2]);
    };
    let worst = 1;
    let facingOut = true;
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [p(index[t]!), p(index[t + 1]!), p(index[t + 2]!)];
      // Measured where the footprint is at rest, whatever the deformation does.
      if ([index[t]!, index[t + 1]!, index[t + 2]!].some((i) => Math.hypot(pos.getX(i), pos.getY(i)) > maxR)) continue;
      const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
      if (n.z <= 0) facingOut = false;
      const l2 = a.distanceToSquared(b) + b.distanceToSquared(c) + c.distanceToSquared(a);
      worst = Math.min(worst, (2 * Math.sqrt(3) * n.length()) / l2);
    }
    return { worst, facingOut };
  };
  const spec = (retriangulate: boolean): Rig3DSurfaceRegionSpec => ({
    id: 'test.flip',
    anchor: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 0, 1),
    radiusMm: { u: 60, v: 60, depth: 30 },
    refine: 'adaptive',
    retriangulate,
  });
  const shearedGrid = () => {
    const geo = new THREE.PlaneGeometry(0.16, 0.16, 12, 12);
    const pos = geo.getAttribute('position');
    // Every quad's modelled diagonal becomes the long one: slivers like the fans a base mesh leaves around a mound.
    for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) + 2.4 * pos.getY(i));
    return geo;
  };

  it('replaces slivers inside the footprint without adding triangles, folding or touching the outside', () => {
    const plain = shearedGrid();
    const flipped = shearedGrid();
    const before = plain.index!.count;
    refineTorsoRegion(plain, spec(false), 0);
    refineTorsoRegion(flipped, spec(true), 0);
    expect(flipped.index!.count).toBe(before);
    const a = minQuality(plain, 0.04);
    const b = minQuality(flipped, 0.04);
    expect(b.facingOut).toBe(true);
    expect(a.worst).toBeLessThan(0.25);
    expect(b.worst).toBeGreaterThan(a.worst + 0.15);
    // Outside the footprint the index is untouched.
    const keyOf = (geo: THREE.BufferGeometry) => {
      const pos = geo.getAttribute('position');
      const idx = geo.index!.array;
      const out: string[] = [];
      for (let t = 0; t < idx.length; t += 3) {
        const far = [0, 1, 2].every((k) => Math.hypot(pos.getX(idx[t + k]!), pos.getY(idx[t + k]!)) > 0.075);
        if (far) out.push([idx[t], idx[t + 1], idx[t + 2]].join(','));
      }
      return out.sort().join(' ');
    };
    expect(keyOf(flipped)).toBe(keyOf(plain));
    plain.dispose();
    flipped.dispose();
  });

  it('judges triangle shape on the deformed skin that pointwise deformers make', () => {
    const shear = (x: number, y: number): [number, number, number] => [2.4 * y, 0, 0];
    const sampler = (x: number, y: number, _z: number, out: Float64Array, o: number) => {
      const d = shear(x, y);
      out[o] = d[0];
      out[o + 1] = d[1];
      out[o + 2] = d[2];
    };
    const flat = () => new THREE.PlaneGeometry(0.16, 0.16, 12, 12);
    const blind = flat();
    const seeing = flat();
    refineTorsoRegion(blind, spec(true), 0);
    refineTorsoRegion(seeing, spec(true), 0, { displacement: sampler });
    const a = minQuality(blind, 0.04, shear);
    const b = minQuality(seeing, 0.04, shear);
    expect(b.facingOut).toBe(true);
    expect(b.worst).toBeGreaterThan(a.worst + 0.15);
    blind.dispose();
    seeing.dispose();
  });
});

describe('minimum refinement edge (T-2546)', () => {
  it('never splits a triangle into edges shorter than MIN_REFINE_EDGE_MM, however many levels are asked', () => {
    const geo = new THREE.PlaneGeometry(0.02, 0.02, 4, 4);
    refineTorsoRegion(
      geo,
      {
        id: 'test.min-edge',
        anchor: new THREE.Vector3(),
        normal: new THREE.Vector3(0, 0, 1),
        radiusMm: { u: 30, v: 30, depth: 10 },
        refine: 'uniform',
      },
      4,
    );
    const pos = geo.getAttribute('position');
    const idx = geo.index!.array;
    let shortest = Infinity;
    for (let t = 0; t < idx.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const a = idx[t + k]!;
        const b = idx[t + ((k + 1) % 3)]!;
        shortest = Math.min(shortest, Math.hypot(pos.getX(a) - pos.getX(b), pos.getY(a) - pos.getY(b)) * 1000);
      }
    }
    // 5 mm cells: two levels reach 1.25 mm; a third would make 0.63 mm edges.
    expect(shortest).toBeGreaterThanOrEqual(MIN_REFINE_EDGE_MM);
    expect(shortest).toBeLessThan(2 * MIN_REFINE_EDGE_MM);
    geo.dispose();
  });
});

describe('flattening under a covered footprint (T-2546)', () => {
  it('levels a pit under a hint with flattenMm onto the surrounding ring, and leaves the skin outside alone', () => {
    const geo = new THREE.PlaneGeometry(0.06, 0.06, 30, 30); // 2 mm grid
    const pos = geo.getAttribute('position');
    const hint = new THREE.Vector3(0.003, 0.002, 0);
    // A 2 mm pit 2 mm from the hint, and a 1.5 mm tilt of the whole sheet.
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const pit = -0.002 * Math.exp(-((x - 0.004) ** 2 + (y - 0.002) ** 2) / (2 * 0.0012 ** 2));
      pos.setZ(i, 0.05 * x + pit);
    }
    geo.computeVertexNormals();
    const before = Float32Array.from(pos.array as Float32Array);
    const regions = createTorsoSurfaceRegions({ geometry: geo, resolveAnchor: () => null, maxSubdivision: 0 });
    try {
      regions.addRefineHint(() => [{ point: hint, radiusMm: 9, flattenMm: 5 }]);
      regions.register({
        id: 'test.flatten',
        anchor: new THREE.Vector3(),
        normal: new THREE.Vector3(0, 0, 1),
        radiusMm: { u: 25, v: 25, depth: 20 },
        refineLevels: 0,
      });
      regions.flush();
      const p = geo.getAttribute('position');
      let worstInside = 0;
      let movedOutside = 0;
      for (let i = 0; i < p.count; i++) {
        const d = Math.hypot(p.getX(i) - hint.x, p.getY(i) - hint.y) * 1000;
        const plane = 0.05 * p.getX(i);
        if (d < 5) worstInside = Math.max(worstInside, Math.abs(p.getZ(i) - plane) * 1000);
        else if (i < before.length / 3 && Math.abs(p.getZ(i) - before[i * 3 + 2]!) > 1e-7) movedOutside++;
      }
      // The pit was 2 mm deep; the ring (5–8.5 mm) still holds a little of its tail.
      expect(worstInside).toBeLessThan(0.25);
      expect(movedOutside).toBe(0);
    } finally {
      regions.dispose();
      geo.dispose();
    }
  });

  it('keeps the curvature of a dome under the footprint (the fit continues the surrounding surface)', () => {
    const geo = new THREE.PlaneGeometry(0.06, 0.06, 30, 30);
    const pos = geo.getAttribute('position');
    // A puffy dome, 3 mm high at the hint: -120 m⁻¹ curvature.
    const dome = (x: number, y: number) => 0.003 - 60 * (x * x + y * y);
    for (let i = 0; i < pos.count; i++) pos.setZ(i, dome(pos.getX(i), pos.getY(i)));
    geo.computeVertexNormals();
    const regions = createTorsoSurfaceRegions({ geometry: geo, resolveAnchor: () => null, maxSubdivision: 0 });
    try {
      regions.addRefineHint(() => [{ point: new THREE.Vector3(), radiusMm: 9, flattenMm: 5 }]);
      regions.register({
        id: 'test.flatten.dome',
        anchor: new THREE.Vector3(),
        normal: new THREE.Vector3(0, 0, 1),
        radiusMm: { u: 25, v: 25, depth: 20 },
        refineLevels: 0,
      });
      regions.flush();
      const p = geo.getAttribute('position');
      let worst = 0;
      for (let i = 0; i < p.count; i++) {
        if (Math.hypot(p.getX(i), p.getY(i)) < 0.005) worst = Math.max(worst, Math.abs(p.getZ(i) - dome(p.getX(i), p.getY(i))) * 1000);
      }
      expect(worst).toBeLessThan(0.1);
    } finally {
      regions.dispose();
      geo.dispose();
    }
  });
});

describe('retriangulate leaves a relaxing region its own triangles (T-2546)', () => {
  it('flips nothing inside another region that relaxes', () => {
    const triangles = (keepOut: boolean) => {
      const geo = new THREE.PlaneGeometry(0.16, 0.16, 12, 12);
      const pos = geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) + 2.4 * pos.getY(i));
      geo.computeVertexNormals();
      const regions = createTorsoSurfaceRegions({ geometry: geo, resolveAnchor: () => null, maxSubdivision: 0 });
      const z = new THREE.Vector3(0, 0, 1);
      regions.register({
        id: 'test.keep.large',
        anchor: new THREE.Vector3(),
        normal: z,
        radiusMm: { u: 60, v: 60, depth: 30 },
        refineLevels: 0,
        refine: 'adaptive',
        retriangulate: true,
      });
      if (keepOut)
        regions.register({
          id: 'test.keep.small',
          anchor: new THREE.Vector3(),
          normal: z,
          radiusMm: { u: 25, v: 25, depth: 30 },
          refineLevels: 0,
          relax: 1,
        });
      regions.flush();
      const p = geo.getAttribute('position');
      const idx = geo.index!.array;
      const near: string[] = [];
      for (let t = 0; t < idx.length; t += 3) {
        const corners = [idx[t]!, idx[t + 1]!, idx[t + 2]!];
        if (corners.every((i) => Math.hypot(p.getX(i), p.getY(i)) < 0.02)) near.push([...corners].sort((a, b) => a - b).join(','));
      }
      regions.dispose();
      geo.dispose();
      return near.sort().join(' ');
    };
    const pristine = (() => {
      const geo = new THREE.PlaneGeometry(0.16, 0.16, 12, 12);
      const pos = geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) + 2.4 * pos.getY(i));
      const idx = geo.index!.array;
      const near: string[] = [];
      for (let t = 0; t < idx.length; t += 3) {
        const corners = [idx[t]!, idx[t + 1]!, idx[t + 2]!];
        if (corners.every((i) => Math.hypot(pos.getX(i), pos.getY(i)) < 0.02)) near.push([...corners].sort((a, b) => a - b).join(','));
      }
      geo.dispose();
      return near.sort().join(' ');
    })();
    // Alone, the large region re-triangulates the middle; with a relaxing region there, the middle keeps its triangles.
    expect(triangles(false)).not.toBe(pristine);
    expect(triangles(true)).toBe(pristine);
  });
});

describe("relaxSurface: 'low-pass' removes only detail narrower than relaxScaleMm (T-2546)", () => {
  // A 100 mm sheet sampled finely near the middle and coarsely outside, as refined skin is.
  const grid = (field: (u: number, v: number) => number) => {
    const us: number[] = [];
    const vs: number[] = [];
    for (let u = -50; u <= 50; u += 1)
      for (let v = -50; v <= 50; v += 1) {
        const fine = Math.hypot(u, v) < 15;
        if (!fine && (u % 4 !== 0 || v % 4 !== 0)) continue;
        us.push(u);
        vs.push(v);
      }
    const ws = us.map((u, k) => field(u, vs[k]!));
    const area = us.map((u, k) => (Math.hypot(u, vs[k]!) < 15 ? 1 : 16));
    return { us, vs, ws, area };
  };
  const at = (g: { us: number[]; vs: number[] }, h: Float64Array, u: number, v: number) => {
    const k = g.us.findIndex((x, i) => x === u && g.vs[i] === v);
    return h[k]!;
  };
  const mound = (u: number, v: number) => 4 * Math.exp(-(u * u + v * v) / (2 * 22 * 22));
  const knob = (u: number, v: number) => 4 * Math.exp(-(u * u + v * v) / (2 * 2.5 * 2.5));
  const crease = (u: number, v: number) => -2 * Math.exp(-((v - 10) ** 2) / (2 * 1.5 * 1.5));

  it('keeps a dense fit within 0.05 mm of the vertex solve', () => {
    const g = grid((u, v) => mound(u, v) + knob(u, v) + crease(u, v));
    const reference = lowPassHeights(g.us, g.vs, g.ws, g.area, 12);
    const fast = lowPassHeights(g.us, g.vs, g.ws, g.area, 12, 3, 2, true);
    const error = Math.max(...fast.map((h, i) => Math.abs(h - reference[i]!)));
    expect(error).toBeGreaterThan(0);
    expect(error).toBeLessThan(0.05);
  });

  it('takes a 2–3 mm knob and the crease beside it down to a small fraction, keeping the broad mound under them', () => {
    const g = grid((u, v) => mound(u, v) + knob(u, v) + crease(u, v));
    const h = lowPassHeights(g.us, g.vs, g.ws, g.area);
    expect(at(g, h, 0, 0) - mound(0, 0)).toBeLessThan(0.6);
    expect(Math.abs(at(g, h, 0, 10) - mound(0, 10))).toBeLessThan(0.6);
    // The mound alone loses little height.
    const m = grid(mound);
    const hm = lowPassHeights(m.us, m.vs, m.ws, m.area);
    expect(mound(0, 0) - at(m, hm, 0, 0)).toBeLessThan(0.45);
  });

  it('keeps the summit of a breast-sized dome: curvature is kept, where a plane fit lowered it by 2 mm (T-2547)', () => {
    const dome = (u: number, v: number) => 40 * Math.exp(-(u * u + v * v) / (2 * 30 * 30));
    const g = grid((u, v) => dome(u, v) + knob(u, v));
    const curved = lowPassHeights(g.us, g.vs, g.ws, g.area);
    const plane = lowPassHeights(g.us, g.vs, g.ws, g.area, 7, 3, 1);
    // Across the areola (within 12 mm of the summit) the curved fit neither sits low nor keeps the knob.
    for (const [u, v] of [
      [0, 0],
      [6, 0],
      [0, 12],
    ] as const)
      expect(Math.abs(at(g, curved, u, v) - dome(u, v))).toBeLessThan(0.5);
    expect(dome(0, 0) - at(g, plane, 0, 0)).toBeGreaterThan(1.5);
  });

  it('keeps a sloping plane exactly, even at the footprint edge where all neighbours lie on one side', () => {
    const plane = (u: number, v: number) => 0.3 * u - 0.2 * v + 5;
    const g = grid(plane);
    const h = lowPassHeights(g.us, g.vs, g.ws, g.area);
    for (const [u, v] of [
      [0, 0],
      [48, 0],
      [-48, 48],
    ] as const)
      expect(Math.abs(at(g, h, u, v) - plane(u, v))).toBeLessThan(1e-6);
  });

  it('is not outvoted by densely refined skin: area weights match the filter on uniformly sampled skin', () => {
    const field = (u: number, v: number) => mound(u, v) + knob(u, v);
    const g = grid(field);
    const us: number[] = [];
    const vs: number[] = [];
    for (let u = -50; u <= 50; u += 1) for (let v = -50; v <= 50; v += 1) (us.push(u), vs.push(v));
    const uniform = lowPassHeights(
      us,
      vs,
      us.map((u, k) => field(u, vs[k]!)),
      us.map(() => 1),
    );
    const truth = (u: number, v: number) => uniform[us.findIndex((x, i) => x === u && vs[i] === v)]!;
    const weighted = lowPassHeights(g.us, g.vs, g.ws, g.area);
    // Across the refined patch's edge and inside it, mixed-density skin gives the same result as uniform skin.
    for (const [u, v] of [
      [0, 0],
      [8, 0],
      [16, 0],
      [20, 4],
    ] as const)
      expect(Math.abs(at(g, weighted, u, v) - truth(u, v))).toBeLessThan(0.05);
  });
});

it('lazy preview scalars match eagerly refined attributes after detail changes', () => {
  const geo = new THREE.PlaneGeometry(0.08, 0.08, 4, 4);
  const source = Float32Array.from({ length: geo.getAttribute('position').count }, (_, i) => Math.sin(i) * 0.01);
  geo.setAttribute('reference', new THREE.BufferAttribute(source.slice(), 1));
  const system = createTorsoSurfaceRegions({
    geometry: geo,
    resolveAnchor: () => null,
    maxSubdivision: 3,
    triangleBudget: 1e5,
    totalTriangleBudget: 1e5,
  });
  try {
    system.register({
      id: 'test.preview',
      anchor: new THREE.Vector3(),
      normal: new THREE.Vector3(0, 0, 1),
      radiusMm: { u: 32, v: 32, depth: 20 },
      refine: 'uniform',
      refineLevels: 2,
    });
    for (const level of [2, 0, 1] as const) {
      system.setMaxSubdivision(level);
      system.flush();
      const field = system.refineScalar(source);
      expect(field.length > source.length).toBe(level > 0);
      expect(field).toEqual(geo.getAttribute('reference').array);
    }
    expect(() => system.refineScalar(new Float32Array(1))).toThrow();
  } finally {
    system.dispose();
    geo.dispose();
  }
});
