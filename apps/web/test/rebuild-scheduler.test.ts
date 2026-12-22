// T-2554: live sliders. The scheduler coalesces changes into one build per frame and never re-enters; a draft rig raised
// in place matches a full build; attachments bind once per build; live custom anatomy only takes the keys it may.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  buildProceduralAnimeRig,
  createRebuildScheduler,
  getActiveAnatomyDetail,
  registerRig3DAttachmentHook,
  unregisterRig3DAttachmentHook,
  type Rig3DAttachmentContext,
  type Rig3DSurfaceRegionSpec,
} from '../src/lib/rig3d';
import { adultPalette, render, useAdultEdition } from './port-test-utils';

function fakeClock() {
  let frames: Array<{ id: number; cb: () => void }> = [];
  let timers: Array<{ id: number; at: number; cb: () => void }> = [];
  let now = 0;
  let next = 1;
  return {
    requestFrame: (cb: () => void) => {
      const id = next++;
      frames.push({ id, cb });
      return id;
    },
    cancelFrame: (id: number) => {
      frames = frames.filter((f) => f.id !== id);
    },
    setTimer: (cb: () => void, ms: number) => {
      const id = next++;
      timers.push({ id, at: now + ms, cb });
      return id;
    },
    clearTimer: (id: unknown) => {
      timers = timers.filter((t) => t.id !== id);
    },
    frame() {
      const due = frames;
      frames = [];
      for (const f of due) f.cb();
    },
    advance(ms: number) {
      now += ms;
      const due = timers.filter((t) => t.at <= now);
      timers = timers.filter((t) => t.at > now);
      for (const t of due) t.cb();
    },
  };
}

describe('rebuild scheduler', () => {
  it('keeps a held slider live across a stalled frame and settles once on release', () => {
    const clock = fakeClock();
    let pressed = true;
    let settles = 0;
    const s = createRebuildScheduler({
      ...clock,
      settleMs: 250,
      unchanged: () => false,
      dragging: () => pressed,
      applyLive: () => true,
      build: () => {
        throw Error('unexpected build');
      },
      settle: () => void settles++,
    });
    s.request();
    clock.advance(520);
    s.request();
    clock.advance(300);
    expect(settles).toBe(0);
    pressed = false;
    s.settleNow();
    clock.advance(300);
    expect(settles).toBe(1);
    s.dispose();
  });
  it('coalesces rapid changes into one draft per frame and one settle', () => {
    const clock = fakeClock();
    const builds: boolean[] = [];
    let settles = 0;
    let value = 0;
    let built = 0;
    const s = createRebuildScheduler({
      ...clock,
      settleMs: 250,
      unchanged: () => value === built,
      applyLive: () => false,
      build: (draft) => {
        builds.push(draft);
        built = value;
      },
      settle: () => void settles++,
    });
    for (let i = 1; i <= 20; i++) {
      value = i;
      s.request();
    }
    clock.frame();
    expect(builds).toEqual([true]);
    expect(built).toBe(20);
    // A drag: one change per frame, 16 ms apart, keeps drafting and never settles.
    for (let i = 21; i <= 30; i++) {
      value = i;
      s.request();
      clock.frame();
      clock.advance(16);
    }
    expect(builds.length).toBe(11);
    expect(builds.every((d) => d)).toBe(true);
    expect(settles).toBe(0);
    clock.advance(250);
    expect(settles).toBe(1);
    // The same values again do nothing.
    s.request();
    clock.frame();
    clock.advance(300);
    expect(builds.length).toBe(11);
    expect(settles).toBe(1);
  });

  it('never re-enters a running build and builds again with the latest values', async () => {
    const clock = fakeClock();
    let release: () => void = () => {};
    let running = 0;
    let maxRunning = 0;
    const seen: number[] = [];
    let value = 0;
    const s = createRebuildScheduler({
      ...clock,
      settleMs: 250,
      unchanged: () => false,
      applyLive: () => false,
      build: async () => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        seen.push(value);
        await new Promise<void>((r) => (release = r));
        running--;
      },
      settle: () => {},
    });
    value = 1;
    s.request();
    clock.frame();
    for (value = 2; value <= 5; value++) s.request();
    value = 5;
    clock.frame();
    expect(seen).toEqual([1]);
    release();
    await Promise.resolve();
    await Promise.resolve();
    clock.frame();
    expect(seen).toEqual([1, 5]);
    expect(maxRunning).toBe(1);
    release();
  });

  it('settles at once on release, and a build still queued then is full quality', () => {
    const clock = fakeClock();
    const builds: boolean[] = [];
    let settles = 0;
    let value = 0;
    let built = 0;
    const s = createRebuildScheduler({
      ...clock,
      settleMs: 250,
      unchanged: () => value === built,
      applyLive: () => false,
      build: (draft) => {
        builds.push(draft);
        built = value;
      },
      settle: () => void settles++,
    });
    value = 1;
    s.request();
    clock.frame();
    s.settleNow();
    expect(settles).toBe(1);
    value = 2;
    s.request();
    s.settleNow();
    expect(settles).toBe(1);
    clock.frame();
    expect(builds).toEqual([true, false]);
    clock.advance(500);
    expect(settles).toBe(1);
  });

  it('builds once at full quality when the settle finds only a preview', () => {
    const clock = fakeClock();
    const builds: boolean[] = [];
    const s = createRebuildScheduler({
      ...clock,
      settleMs: 250,
      unchanged: () => false,
      applyLive: () => true,
      build: (draft) => void builds.push(draft),
      settle: () => builds.length === 0,
    });
    for (let i = 0; i < 5; i++) {
      s.request();
      clock.frame();
      clock.advance(16);
    }
    expect(builds).toEqual([]);
    s.settleNow();
    clock.frame();
    expect(builds).toEqual([false]);
  });

  it('takes live changes without a build and still settles', () => {
    const clock = fakeClock();
    let builds = 0;
    let settles = 0;
    const s = createRebuildScheduler({
      ...clock,
      settleMs: 250,
      unchanged: () => false,
      applyLive: () => true,
      build: () => void builds++,
      settle: () => void settles++,
    });
    for (let i = 0; i < 10; i++) {
      s.request();
      clock.frame();
      clock.advance(30);
    }
    clock.advance(250);
    expect(builds).toBe(0);
    expect(settles).toBe(1);
  });
});

const CHEST_REGION: Rig3DSurfaceRegionSpec = {
  id: 'test.rebuild.chest',
  anchor: 'chestL',
  radiusMm: { u: 40, v: 40, depth: 40 },
  refine: 'adaptive',
  refineLevels: 2,
};

function tube(origin: THREE.Vector3, normal: THREE.Vector3) {
  const radial = 16;
  const rows = 4;
  const geo = new THREE.CylinderGeometry(0.004, 0.006, 0.012, radial, rows, true);
  geo.translate(0, 0.006 - 0.001, 0);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal.clone().normalize()));
  geo.translate(origin.x, origin.y, origin.z);
  const row = (r: number) => Array.from({ length: radial + 1 }, (_, j) => r * (radial + 1) + j);
  return { geo, rootRows: [row(rows), row(rows - 1)] };
}

const torsoOf = (rig: { root: THREE.Object3D }) => {
  let torso: THREE.Mesh | null = null;
  rig.root.traverse((o) => {
    if (o.name === 'torso_skin') torso = o as THREE.Mesh;
  });
  const g = (torso as unknown as THREE.Mesh).geometry;
  return { pos: Array.from(g.getAttribute('position').array as Float32Array), index: Array.from(g.index!.array) };
};

describe('draft rigs (T-2554)', () => {
  useAdultEdition('test.rebuild.adult');

  function withRegionHook<T>(fn: () => T, live: string[] = []): T {
    const id = `test.rebuild.${Math.random().toString(36).slice(2)}`;
    registerRig3DAttachmentHook({
      id,
      liveCustomAnatomyKeys: live,
      mount: (ctx: Rig3DAttachmentContext) => {
        ctx.registerSurfaceRegion?.(CHEST_REGION);
        const { geo, rootRows } = tube(ctx.anchors.chestL, ctx.anchors.chestNormalL);
        ctx.registerSkinAppendage?.({ id: 'test.rebuild.tube', geometry: geo, rootRows, regionId: CHEST_REGION.id });
        // Live keys count only for an attachment that mounted.
        return {};
      },
    });
    try {
      return fn();
    } finally {
      unregisterRig3DAttachmentHook(id);
    }
  }

  it('a draft raised in place matches a full build re-planned at the same frame', () =>
    withRegionHook(() => {
      const pal = adultPalette(30);
      const draftPreset = { ...getActiveAnatomyDetail(), regionSubdivision: 0 as const };
      const full = buildProceduralAnimeRig(pal, render);
      full.update(0, 0);
      full.setDetailPreset!(draftPreset);
      full.update(0, 0);
      full.setDetailPreset!(null);
      full.update(0, 0);
      const draft = buildProceduralAnimeRig(pal, render, { detailPreset: draftPreset });
      expect(draft.getDetailState!().override).toBe(true);
      draft.update(0, 0);
      draft.update(0, 0);
      draft.setDetailPreset!(null);
      expect(draft.getDetailState!().override).toBe(false);
      draft.update(0, 0);
      expect(torsoOf(draft)).toEqual(torsoOf(full));
      // Planning again with the same inputs changes nothing: a plan never depends on earlier plans.
      const cold = buildProceduralAnimeRig(pal, render);
      expect(torsoOf(cold).index).toEqual(torsoOf(full).index);
      full.setDetailPreset!(draftPreset);
      full.update(0, 0);
      full.setDetailPreset!(null);
      full.update(0, 0);
      expect(torsoOf(full).index).toEqual(torsoOf(cold).index);
      cold.dispose();
      full.dispose();
      draft.dispose();
    }));

  it('a build re-plans the skin once, with its appendages bound', () =>
    withRegionHook(() => {
      const rig = buildProceduralAnimeRig(adultPalette(30), render);
      const r0 = rig.getDetailState!().rebuilds;
      rig.update(0, 0);
      const r1 = rig.getDetailState!().rebuilds;
      rig.update(1 / 60, 0);
      expect([r0, r1, rig.getDetailState!().rebuilds]).toEqual([1, 1, 1]);
      rig.dispose();
    }));

  it('previews chest size live, close to a real build, and refuses other body changes', () => {
    const pal = { ...adultPalette(30), chestScale: 1 };
    const rig = buildProceduralAnimeRig(pal, render);
    rig.update(0, 0);
    expect(rig.previewPalette!({ ...pal, heightScale: 1.1 })).toBe(false);
    expect(rig.previewPalette!({ ...pal, chestScale: 1.2 })).toBe(true);
    rig.update(0, 0);
    const preview = torsoOf(rig).pos;
    const real = buildProceduralAnimeRig({ ...pal, chestScale: 1.2 }, render);
    real.update(0, 0);
    const target = torsoOf(real).pos;
    const before = buildProceduralAnimeRig(pal, render);
    before.update(0, 0);
    const base = torsoOf(before).pos;
    // Original torso vertices keep their indices through refinement: compare those.
    const n = Math.min(preview.length, target.length, base.length);
    let err = 0;
    let moved = 0;
    for (let i = 0; i < n; i += 3) {
      err = Math.max(err, Math.hypot(preview[i]! - target[i]!, preview[i + 1]! - target[i + 1]!, preview[i + 2]! - target[i + 2]!));
      moved = Math.max(moved, Math.hypot(target[i]! - base[i]!, target[i + 1]! - base[i + 1]!, target[i + 2]! - base[i + 2]!));
    }
    expect(moved * 1000).toBeGreaterThan(5);
    // The body is linear in its morph weights: the preview is the real chest within 0.05 mm.
    expect(err * 1000).toBeLessThan(0.05);
    for (const r of [rig, real, before]) r.dispose();
  });
  // Regression: the preview added raw morph deltas to a body already warped to its proportions, so any non-default
  // proportions (or an anime style's) drifted from a fresh build.
  it.each([
    ['custom proportions', { torsoLenScale: 1.08, headScale: 1.15, armScale: 0.92, neckPct: 85 }, {}],
    ['an anime style', {}, { styledProportions: true }],
  ] as const)('previews chest size like a real build with %s', (_, shape, options) => {
    const pal = { ...adultPalette(30), chestScale: 1, ...shape };
    const rig = buildProceduralAnimeRig(pal, render, options);
    rig.update(0, 0);
    expect(rig.previewPalette!({ ...pal, chestScale: 1.2 })).toBe(true);
    rig.update(0, 0);
    const preview = torsoOf(rig).pos;
    const real = buildProceduralAnimeRig({ ...pal, chestScale: 1.2 }, render, options);
    real.update(0, 0);
    const target = torsoOf(real).pos;
    const n = Math.min(preview.length, target.length);
    let err = 0;
    for (let i = 0; i < n; i += 3)
      err = Math.max(err, Math.hypot(preview[i]! - target[i]!, preview[i + 1]! - target[i + 1]!, preview[i + 2]! - target[i + 2]!));
    expect(err * 1000).toBeLessThan(0.05);
    for (const r of [rig, real]) r.dispose();
  });

  it('live custom anatomy takes only the keys an attachment follows', () =>
    withRegionHook(() => {
      const pal = { ...adultPalette(30), customAnatomy: { 'test.live': 1, 'test.other': 1 } };
      const rig = buildProceduralAnimeRig(pal, render);
      expect(rig.setCustomAnatomy!({ 'test.live': 2, 'test.other': 1 })).toBe(true);
      expect(rig.setCustomAnatomy!({ 'test.live': 2, 'test.other': 2 })).toBe(false);
      expect(rig.setCustomAnatomy!({ 'test.live': 2, 'test.other': 1, gluteFullness: 0.8 })).toBe(false);
      rig.dispose();
    }, ['test.live', 'gluteFullness']));
});
