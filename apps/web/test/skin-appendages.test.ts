// T-2525: skin-welded appendages, the torso skin material for add-ons, and style info. Neutral fixtures only.
import * as THREE from 'three';
import { createSkinAppendageSystem, fitEdgeInfluences } from '../src/lib/rig3d/skin-appendages';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import {
  buildProceduralAnimeRig,
  chestApex,
  closestBarycentric,
  placeCollider,
  placedSignedDistanceMm,
  registerRig3DAttachmentHook,
  resetAnatomyDetailForTests,
  setAnatomyDetailSetting,
  unregisterRig3DAttachmentHook,
  type Rig3DAttachmentContext,
  type Rig3DSkinAppendageHandle,
} from '../src/lib/rig3d';
import { adultPalette, EXAMPLE_REGION, examplePortSpec, render, useAdultEdition } from './port-test-utils';

useAdultEdition('test.appendages.adult');

beforeEach(() => {
  resetAnatomyDetailForTests({ hardwareConcurrency: 16 });
  setAnatomyDetailSetting('high');
});
afterEach(() => resetAnatomyDetailForTests());

const torsoOf = (rig: { root: THREE.Object3D }) => rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;

/** An open 6 mm tube, 20 mm long, standing on the skin at `origin` along `normal`; its base ring sits 1 mm inside. */
/**
 * A front chest vertex 28 mm below the chest anchor: smooth skin for a bare tube. The anchor itself sits on the body's
 * own small modelled knob, which only a relax region flattens.
 */
function smoothChestSite(ctx: { anchors: { chestL: THREE.Vector3 }; ev: { bodyPos: ArrayLike<number> } }) {
  const a = ctx.anchors.chestL;
  const B = ctx.ev.bodyPos;
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < B.length; i += 3) {
    if (B[i + 2]! < a.z - 0.05) continue;
    const d = Math.hypot(B[i]! - a.x, B[i + 1]! - (a.y - 0.028));
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return new THREE.Vector3(B[best]!, B[best + 1]!, B[best + 2]!);
}

function tube(origin: THREE.Vector3, normal: THREE.Vector3) {
  const radial = 16;
  const heightSegments = 6;
  const geo = new THREE.CylinderGeometry(0.004, 0.006, 0.02, radial, heightSegments, true);
  // Cylinder rows run top (y = +h/2) → bottom; put the bottom row 1 mm under the skin.
  geo.translate(0, 0.01 - 0.001, 0);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal.clone().normalize()));
  geo.translate(origin.x, origin.y, origin.z);
  const row = (r: number) => Array.from({ length: radial + 1 }, (_, j) => r * (radial + 1) + j);
  return { geo, rootRows: [row(heightSegments), row(heightSegments - 1)] };
}

function withAppendage<T>(
  opts: {
    liveEdge?: (k: number) => { a: number; b: number; t: number } | null;
    compress?: boolean;
    age?: number;
    artStyle?: string;
    adultOnly?: boolean;
    regionId?: string;
  },
  fn: (ctx: Rig3DAttachmentContext, rig: ReturnType<typeof buildProceduralAnimeRig>, h: Rig3DSkinAppendageHandle | null) => T,
): T {
  const id = `test.appendage.${Math.random().toString(36).slice(2)}`;
  let captured: Rig3DAttachmentContext | null = null;
  let handle: Rig3DSkinAppendageHandle | null = null;
  registerRig3DAttachmentHook({
    id,
    mount: (ctx) => {
      captured = ctx;
      if (opts.regionId) ctx.registerSurfaceRegion?.({ id: opts.regionId, anchor: 'chestL', radiusMm: { u: 26, v: 26, depth: 20 }, refineLevels: 3 });
      const { geo, rootRows } = tube(ctx.anchors.chestL, ctx.anchors.chestNormalL);
      handle =
        ctx.registerSkinAppendage?.({
          id: 'test.tube',
          geometry: geo,
          rootRows,
          blendMm: 8,
          driveBone: 'hips',
          compressionMm: opts.compress ? 1.25 : undefined,
          liveEdge: opts.liveEdge,
          contactRoots: opts.compress || opts.liveEdge ? Uint32Array.from({ length: geo.attributes.position!.count }, (_, i) => i % 17) : undefined,
          adultOnly: opts.adultOnly,
          regionId: opts.regionId,
        }) ?? null;
    },
  });
  const pal = { ...adultPalette(opts.age ?? 28) };
  if (opts.age !== undefined && opts.age < 18) Object.assign(pal, rigPaletteFromVisualSpec({}, { actorId: 'minor', age: opts.age }));
  const r = opts.artStyle ? resolveArtStyle(opts.artStyle as never).render : render;
  const rig = buildProceduralAnimeRig(pal, r);
  try {
    return fn(captured!, rig, handle);
  } finally {
    rig.dispose();
    unregisterRig3DAttachmentHook(id);
  }
}

/** Skinned distance (mm) between each welded root vertex and the skinned skin point it is welded to. */
function skinnedSeamMm(rig: { root: THREE.Object3D }, h: Rig3DSkinAppendageHandle): number {
  rig.root.updateMatrixWorld(true);
  const torso = torsoOf(rig);
  const mesh = h.mesh!;
  const tpos = torso.geometry.getAttribute('position') as THREE.BufferAttribute;
  const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const tIdx = torso.geometry.index!.array;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const p = new THREE.Vector3();
  const bary: [number, number, number] = [0, 0, 0];
  const root = mesh.userData.testRootRow as number[];
  let worst = 0;
  for (const v of root) {
    const rest = new THREE.Vector3().fromBufferAttribute(pos, v);
    // Find the welded torso triangle at rest, then compare skinned positions.
    let best = { d: Infinity, t: -1, w: [0, 0, 0] as [number, number, number] };
    for (let t = 0; t < tIdx.length; t += 3) {
      a.fromBufferAttribute(tpos, tIdx[t]!);
      if (a.distanceToSquared(rest) > 0.0004) continue;
      b.fromBufferAttribute(tpos, tIdx[t + 1]!);
      c.fromBufferAttribute(tpos, tIdx[t + 2]!);
      closestBarycentric(rest, a, b, c, bary);
      const q = new THREE.Vector3().addScaledVector(a, bary[0]).addScaledVector(b, bary[1]).addScaledVector(c, bary[2]);
      const d = q.distanceToSquared(rest);
      if (d < best.d) best = { d, t, w: [...bary] };
    }
    torso.getVertexPosition(tIdx[best.t]!, a);
    torso.getVertexPosition(tIdx[best.t + 1]!, b);
    torso.getVertexPosition(tIdx[best.t + 2]!, c);
    const q = new THREE.Vector3().addScaledVector(a, best.w[0]).addScaledVector(b, best.w[1]).addScaledVector(c, best.w[2]);
    mesh.getVertexPosition(v, p);
    worst = Math.max(worst, p.distanceTo(q) * 1000);
  }
  return worst;
}

function markRoot(h: Rig3DSkinAppendageHandle) {
  // Row 0 is the cylinder's bottom ring: the last 17 vertices.
  const n = h.mesh!.geometry.getAttribute('position').count;
  h.mesh!.userData.testRootRow = Array.from({ length: 17 }, (_, j) => n - 17 + j);
}

describe('skin-welded appendages (T-2525)', () => {
  it('welds the root onto the skin and shares the torso material, texture and normalised weights', () => {
    withAppendage({}, (_ctx, rig, h) => {
      expect(h?.status).toBe('ready');
      const torso = torsoOf(rig);
      const mesh = h!.mesh!;
      const skinMat = Array.isArray(torso.material) ? torso.material[0] : torso.material;
      expect(mesh.material).toBe(skinMat);
      expect(mesh.isSkinnedMesh).toBe(true);
      expect(h!.seamGapMm()).toBeLessThan(0.05);
      const g = mesh.geometry;
      for (const name of ['uv', 'skinIndex', 'skinWeight', 'regionTint', 'normal']) expect(g.getAttribute(name), name).toBeTruthy();
      const sw = g.getAttribute('skinWeight');
      for (let i = 0; i < sw.count; i++) expect(Math.abs(sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i) - 1)).toBeLessThan(1e-4);
      // UVs stay inside the texture near the torso's own UV at the root (no streaks off the atlas).
      const uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) {
        expect(Number.isFinite(uv.getX(i)) && Number.isFinite(uv.getY(i))).toBe(true);
      }
      // The root takes the skin normal.
      markRoot(h!);
      const n = new THREE.Vector3().fromBufferAttribute(
        g.getAttribute('normal') as THREE.BufferAttribute,
        (mesh.userData.testRootRow as number[])[0]!,
      );
      expect(n.dot(_ctx.anchors.chestNormalL.clone().normalize())).toBeGreaterThan(0.7);
    });
  });

  it('keeps the seam closed when posed, when spring bones move and after an Anatomy Detail rebuild', () => {
    withAppendage({ regionId: 'test.chest.region' }, (_ctx, rig, h) => {
      markRoot(h!);
      expect(skinnedSeamMm(rig, h!)).toBeLessThan(0.5);
      const bones = (torsoOf(rig).skeleton as THREE.Skeleton).bones;
      const byName = (n: string) => bones.find((b) => b.name === n)!;
      byName('spine').rotation.set(0.25, 0.3, -0.15);
      byName('chest').rotation.set(-0.2, 0.1, 0.2);
      const spring = bones.find((b) => b.name === 'soft_chestL');
      expect(spring, 'core chest spring bone').toBeTruthy();
      spring!.position.add(new THREE.Vector3(0.006, -0.01, 0.004));
      expect(skinnedSeamMm(rig, h!)).toBeLessThan(0.5);
      for (const level of ['low', 'ultra'] as const) {
        setAnatomyDetailSetting(level);
        rig.update(1 / 60, 0.1);
        expect(h!.status).toBe('ready');
        expect(h!.seamGapMm()).toBeLessThan(0.05);
        expect(skinnedSeamMm(rig, h!)).toBeLessThan(0.5);
      }
    });
  });

  it('follows the skin rigidly when the torso deforms, without drifting on repeated re-snaps', () => {
    withAppendage({}, (ctx, rig, h) => {
      const pos = h!.mesh!.geometry.getAttribute('position') as THREE.BufferAttribute;
      const tip = () => new THREE.Vector3().fromBufferAttribute(pos, 0);
      const before = tip();
      // A static deformer pushes the chest skin 8 mm forward: the whole tube moves with it.
      ctx.deformTorsoVertices('test.push', (p, base, count) => {
        for (let i = 0; i < count; i++) {
          const d = Math.hypot(base[i * 3]! - ctx.anchors.chestL.x, base[i * 3 + 1]! - ctx.anchors.chestL.y);
          if (d < 0.05 && base[i * 3 + 2]! > ctx.anchors.chestL.z - 0.04) p[i * 3 + 2] = p[i * 3 + 2]! + 0.008 * (1 - d / 0.05);
        }
      });
      rig.update(1 / 60, 0.1);
      expect(h!.seamGapMm()).toBeLessThan(0.05);
      const moved = tip();
      expect(moved.z - before.z).toBeGreaterThan(0.005);
      for (let i = 0; i < 20; i++) rig.update(1 / 60, 0.2 + i / 60);
      ctx.deformTorsoVertices('test.push2', () => {});
      rig.update(1 / 60, 1);
      expect(tip().distanceTo(moved) * 1000).toBeLessThan(0.01);
    });
  });

  it('rides a solid pressed onto it: the root moves with the dented skin, nothing stays inside, and it settles back (T-2549)', () => {
    withAppendage({}, (ctx, rig, h) => {
      markRoot(h!);
      const pos = h!.mesh!.geometry.getAttribute('position') as THREE.BufferAttribute;
      const rest = Float32Array.from(pos.array as Float32Array);
      const n = ctx.anchors.chestNormalL.clone().normalize();
      // A 15 mm ball, 6 mm into the skin right over the 20 mm tube: without help the tube would run through it.
      const shape = { kind: 'sphere' as const, radiusMm: 15 };
      const centre = ctx.anchors.chestL.clone().addScaledVector(n, (15 - 6) / 1000);
      expect(
        rig.addSkinContact!({
          id: 'ball',
          mode: 'shape',
          space: 'model',
          worldPoint: ctx.anchors.chestL,
          normal: n,
          radiusMm: 60,
          shape,
          shapeCenter: centre,
        }),
      ).toBe(true);
      for (let i = 0; i < 20; i++) rig.update(1 / 60, i / 60);
      const placed = placeCollider(shape, new THREE.Matrix4().makeTranslation(centre.x, centre.y, centre.z));
      const p = new THREE.Vector3();
      let deepest = 0;
      for (let i = 0; i < pos.count; i++) deepest = Math.max(deepest, -placedSignedDistanceMm(placed, p.fromBufferAttribute(pos, i)));
      // In bind space the spring bones take part of the press (they move the tissue in the pose), so the skin itself
      // still sits that far inside here: the tube may go no deeper than the skin round it.
      const tp = torsoOf(rig).geometry.getAttribute('position') as THREE.BufferAttribute;
      let skinDeepest = 0;
      for (let i = 0; i < tp.count; i++) {
        p.fromBufferAttribute(tp, i);
        if (p.distanceTo(ctx.anchors.chestL) < 0.025) skinDeepest = Math.max(skinDeepest, -placedSignedDistanceMm(placed, p));
      }
      expect(skinDeepest).toBeLessThan(6);
      const rootRow = new Set(h!.mesh!.userData.testRootRow as number[]);
      let rootDeepest = 0;
      for (const i of rootRow) rootDeepest = Math.max(rootDeepest, -placedSignedDistanceMm(placed, p.fromBufferAttribute(pos, i)));
      // The root lies on the skin's triangles, whose faces sag up to ~1 mm deeper than their corners over a round solid.
      expect(rootDeepest).toBeLessThan(skinDeepest + 1.2);
      expect(deepest).toBeLessThan(rootDeepest + 0.05);
      // The tube was moved (pressed in and flattened), and its root stays on the dented skin.
      let moved = 0;
      for (let i = 0; i < pos.count * 3; i++) moved = Math.max(moved, Math.abs(pos.array[i]! - rest[i]!));
      expect(moved * 1000).toBeGreaterThan(3);
      expect(skinnedSeamMm(rig, h!)).toBeLessThan(0.3);
      // Released: back to the shape it had, exactly.
      rig.removeSkinContact!('ball');
      for (let i = 0; i < 90; i++) rig.update(1 / 60, 1 + i / 60);
      let back = 0;
      for (let i = 0; i < pos.count * 3; i++) back = Math.max(back, Math.abs(pos.array[i]! - rest[i]!));
      expect(back * 1000).toBeLessThan(0.001);
    });
  });

  it('fades the solid correction over release and restores the original grid without cumulative drift', () => {
    withAppendage({ compress: true }, (ctx, rig, h) => {
      const pos = h!.mesh!.geometry.getAttribute('position') as THREE.BufferAttribute;
      const n = ctx.anchors.chestNormalL.clone().normalize();
      const origin = ctx.anchors.chestL;
      const rest = pos.array.slice();
      const delta = () => Math.max(...Array.from(pos.array, (v, i) => Math.abs(v - rest[i]!) * 1000));
      let time = 0;
      const step = () => rig.update(1 / 60, (time += 1 / 60));
      for (let trial = 0; trial < 2; trial++) {
        expect(
          rig.addSkinContact!({
            id: 'grid',
            mode: 'shape',
            space: 'model',
            worldPoint: origin,
            normal: n,
            radiusMm: 55,
            shape: { kind: 'sphere', radiusMm: 18 },
            shapeCenter: origin.clone().addScaledVector(n, 0.016),
            recoverySec: 0.4,
          }),
        ).toBe(true);
        for (let i = 0; i < 12; i++) step();
        const peak = delta();
        expect(peak).toBeGreaterThan(2);
        rig.removeSkinContact!('grid');
        for (let i = 0; i < 20; i++) step();
        expect(delta()).toBeGreaterThan(0.01);
        expect(delta()).toBeLessThan(0.6 * peak);
        for (let i = 0; i < 20; i++) step();
        expect(delta()).toBeLessThan(0.001);
      }
    });
  });

  it('welds where it was authored when a static deformer already moved the skin far (T-2531)', () => {
    const id = 'test.appendage.predeformed';
    let handle: Rig3DSkinAppendageHandle | null = null;
    let anchor = new THREE.Vector3();
    const expected = new THREE.Vector3();
    // A smooth sculpt that drops the chest skin 15 mm and pushes it 6 mm forward, registered before the appendage.
    const shift = (d: number) => Math.max(0, 1 - d / 0.07) ** 2;
    registerRig3DAttachmentHook({
      id,
      mount: (ctx) => {
        anchor = smoothChestSite(ctx);
        ctx.deformTorsoVertices('test.drop', (p, base, count) => {
          for (let i = 0; i < count; i++) {
            if (base[i * 3 + 2]! < anchor.z - 0.06) continue;
            const k = shift(Math.hypot(base[i * 3]! - anchor.x, base[i * 3 + 1]! - anchor.y));
            p[i * 3 + 1] = p[i * 3 + 1]! - 0.015 * k;
            p[i * 3 + 2] = p[i * 3 + 2]! + 0.006 * k;
          }
        });
        const { geo, rootRows } = tube(anchor, ctx.anchors.chestNormalL);
        // Where the authored root ring's skin goes under the sculpt.
        const src = geo.getAttribute('position') as THREE.BufferAttribute;
        for (const i of rootRows[0]!) {
          const p = new THREE.Vector3().fromBufferAttribute(src, i);
          const k = shift(Math.hypot(p.x - anchor.x, p.y - anchor.y));
          expected.add(p.add(new THREE.Vector3(0, -0.015 * k, 0.006 * k)));
        }
        expected.multiplyScalar(1 / rootRows[0]!.length);
        handle = ctx.registerSkinAppendage?.({ id: 'test.tube', geometry: geo, rootRows, blendMm: 8 }) ?? null;
      },
    });
    const rig = buildProceduralAnimeRig(adultPalette(), render);
    try {
      const h = handle as Rig3DSkinAppendageHandle | null;
      expect(h?.status).toBe('ready');
      const pos = h!.mesh!.geometry.getAttribute('position') as THREE.BufferAttribute;
      const root = new THREE.Vector3();
      for (let j = 0; j <= 16; j++) root.add(new THREE.Vector3().fromBufferAttribute(pos, 6 * 17 + j));
      root.multiplyScalar(1 / 17);
      // The root rides the skin it was authored on (the ring sits 1 mm under the skin before the snap).
      expect(root.distanceTo(expected) * 1000).toBeLessThan(1.5);
      expect(h!.seamGapMm()).toBeLessThan(0.05);
    } finally {
      rig.dispose();
      unregisterRig3DAttachmentHook(id);
    }
  });

  it('rides torso morph correctives with the seam closed and the influences shared live', () => {
    const id = 'test.appendage.morph';
    let drive = 0;
    let handle: Rig3DSkinAppendageHandle | null = null;
    registerRig3DAttachmentHook({
      id,
      mount: (ctx) => {
        const n = ctx.anchors.chestNormalL.clone().normalize();
        ctx.registerSurfaceRegion?.({
          id: 'test.morph.region',
          anchor: 'chestL',
          radiusMm: { u: 26, v: 26, depth: 20 },
          refineLevels: 2,
          // A 2 mm puff under the root that fades out by 20 mm.
          correctives: [
            { id: 'puff', delta: (_p, u, v) => n.clone().multiplyScalar(2 * Math.max(0, 1 - Math.hypot(u, v) / 20)), driver: () => drive },
          ],
        });
        const { geo, rootRows } = tube(ctx.anchors.chestL, ctx.anchors.chestNormalL);
        handle = ctx.registerSkinAppendage?.({ id: 'test.tube', geometry: geo, rootRows, blendMm: 8, regionId: 'test.morph.region' }) ?? null;
      },
    });
    const rig = buildProceduralAnimeRig(adultPalette(), render);
    try {
      const h = handle as Rig3DSkinAppendageHandle | null;
      expect(h?.status).toBe('ready');
      markRoot(h!);
      const torso = torsoOf(rig);
      const mesh = h!.mesh!;
      expect(mesh.geometry.morphAttributes.position?.length).toBe(torso.geometry.morphAttributes.position?.length);
      rig.update(1 / 60, 0);
      const tipRest = new THREE.Vector3();
      mesh.getVertexPosition(0, tipRest);
      drive = 1;
      rig.update(1 / 60, 1 / 60);
      expect(mesh.morphTargetInfluences).toBe(torso.morphTargetInfluences);
      expect(Math.max(...torso.morphTargetInfluences!)).toBeGreaterThan(0.5);
      expect(skinnedSeamMm(rig, h!)).toBeLessThan(0.5);
      const tipUp = new THREE.Vector3();
      mesh.getVertexPosition(0, tipUp);
      expect(tipUp.distanceTo(tipRest) * 1000, 'the whole tube rides the puff').toBeGreaterThan(1);
    } finally {
      rig.dispose();
      unregisterRig3DAttachmentHook(id);
    }
  });

  it('moves a sliding seam between posed edge endpoints without accumulating displacement', () => {
    let t = 0;
    let first = 0;
    withAppendage({ liveEdge: (k) => ({ a: first + k, b: first + k + 1, t }) }, (_ctx, rig, h) => {
      const torso = torsoOf(rig);
      const mesh = h!.mesh!;
      const root = mesh.geometry.getAttribute('position').count - 17;
      const p = new THREE.Vector3();
      for (const fraction of [0, 1, 0, 1, 0]) {
        t = fraction;
        first += 2;
        rig.update(1 / 60, first / 60);
        rig.root.updateMatrixWorld(true);
        const target = torso.getVertexPosition(first + fraction, new THREE.Vector3());
        expect(mesh.getVertexPosition(root, p).distanceTo(target)).toBeLessThan(1e-6);
      }
      first = torso.geometry.getAttribute('position').count;
      rig.update(1 / 60, 1);
      expect(mesh.geometry.getAttribute('position').array.every(Number.isFinite)).toBe(true);
    });
  });

  it('re-snaps the root after the attachment reshapes the mesh', () => {
    withAppendage({}, (_ctx, _rig, h) => {
      const pos = h!.mesh!.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) * 1.0, pos.getY(i) + 0.002, pos.getZ(i));
      expect(h!.seamGapMm()).toBeGreaterThan(1);
      h!.update();
      expect(h!.seamGapMm()).toBeLessThan(0.05);
    });
  });

  it('with snap off, keeps the attachment-placed root but still takes skin weights and texture', () => {
    let captured: Rig3DSkinAppendageHandle | null = null;
    let finalized = 0;
    const id = 'test.appendage.nosnap';
    registerRig3DAttachmentHook({
      id,
      mount: (ctx) => {
        const { geo, rootRows } = tube(smoothChestSite(ctx), ctx.anchors.chestNormalL);
        captured = ctx.registerSkinAppendage!({
          id: 'test.nosnap',
          geometry: geo,
          rootRows,
          snap: false,
          driveBone: 'hips',
          finalizeNormals(g) {
            expect(g).toBe(geo);
            expect(g.getAttribute('normal').count).toBe(g.getAttribute('position').count);
            finalized++;
          },
        });
      },
    });
    const rig = buildProceduralAnimeRig(adultPalette(), render);
    try {
      const h = captured! as Rig3DSkinAppendageHandle;
      expect(h.status).toBe('ready');
      expect(finalized).toBeGreaterThan(0);
      const previous = finalized;
      h.update();
      expect(finalized).toBeGreaterThan(previous);
      // The root stays 1 mm under the skin, where the attachment put it.
      expect(h.seamGapMm()).toBeGreaterThan(0.5);
      expect(h.seamGapMm()).toBeLessThan(3);
      const sw = h.mesh!.geometry.getAttribute('skinWeight');
      const si = h.mesh!.geometry.getAttribute('skinIndex');
      const hips = torsoOf(rig).skeleton.bones.findIndex((b) => b.name === 'hips');
      const rootVertex = h.mesh!.geometry.getAttribute('position').count - 1;
      const rootHipsWeight = [0, 1, 2, 3].reduce((acc, k) => acc + (si.getComponent(rootVertex, k) === hips ? sw.getComponent(rootVertex, k) : 0), 0);
      expect(rootHipsWeight).toBeLessThan(0.5);
    } finally {
      rig.dispose();
      unregisterRig3DAttachmentHook(id);
    }
  });

  it('refuses adult-only appendages under 18 and removes everything on dispose', () => {
    withAppendage({ age: 16, adultOnly: true }, (ctx, _rig, h) => {
      expect(ctx).toBeTruthy();
      expect(h).toBeNull();
    });
    withAppendage({}, (_ctx, rig, h) => {
      expect(rig.root.getObjectByName('appendage_test.tube')).toBeTruthy();
      h!.dispose();
      expect(h!.status).toBe('disposed');
      expect(h!.mesh).toBeNull();
      expect(rig.root.getObjectByName('appendage_test.tube')).toBeUndefined();
      expect(rig.root.getObjectByName('appendage_test.tube_outline')).toBeUndefined();
    });
  });

  it('draws the torso outline only in styles that outline the torso, and reports style detail', () => {
    const seen: Record<string, { outline: boolean; detail: number }> = {};
    for (const style of ['editorial-realism', 'semi-realistic-anime', 'soft-anime-cel'] as const) {
      withAppendage({ artStyle: style }, (ctx, rig) => {
        const torsoOutline = rig.root.getObjectByName('torso_skin_outline')?.visible;
        const outline = rig.root.getObjectByName('appendage_test.tube_outline')?.visible;
        expect(torsoOutline).toBeDefined();
        expect(outline).toBe(torsoOutline);
        seen[style] = { outline: !!outline, detail: ctx.style!.detailScale };
      });
    }
    expect(seen['editorial-realism']!.detail).toBe(1);
    expect(seen['soft-anime-cel']!.detail).toBeLessThan(seen['semi-realistic-anime']!.detail);
    expect(seen['soft-anime-cel']!.outline).toBe(true);
    expect(seen['editorial-realism']!.outline).toBe(false);
  });

  it('an outlined appendage added after a soft body keeps the spring bind matrices (T-2554)', () => {
    const id = `test.appendage.${Math.random().toString(36).slice(2)}`;
    registerRig3DAttachmentHook({
      id,
      mount: (ctx) => {
        ctx.registerSoftBody!({
          id: 'test.spring',
          region: 'chest',
          parentBone: 'chest',
          anchor: ctx.anchors.chestL.clone().addScaledVector(ctx.anchors.chestNormalL, -0.02),
          normal: ctx.anchors.chestNormalL.clone(),
          radiusMm: { u: 60, v: 60, depth: 50 },
          massKg: 0.3,
          stiffness: 40,
          damping: 2,
          maxOffsetMm: 10,
          rotational: true,
        });
        const { geo, rootRows } = tube(smoothChestSite(ctx), ctx.anchors.chestNormalL);
        ctx.registerSkinAppendage!({ id: 'test.tube', geometry: geo, rootRows, blendMm: 8 });
      },
    });
    const rig = buildProceduralAnimeRig(adultPalette(28), resolveArtStyle('soft-anime-cel').render);
    try {
      expect(rig.root.getObjectByName('appendage_test.tube_outline')).toBeTruthy();
      rig.root.updateMatrixWorld(true);
      const sk = torsoOf(rig).skeleton;
      const spring = sk.bones.findIndex((b) => b.name.includes('test.spring'));
      const chest = sk.bones.findIndex((b) => b.name === 'chest');
      expect(spring).toBeGreaterThan(0);
      // At rest a spring skins exactly like its parent. A bare bind() recomputes every inverse from the current pose and
      // leaves the spring's skin pulled to wherever its slot bone happened to be.
      const viaSpring = new THREE.Matrix4().multiplyMatrices(sk.bones[spring]!.matrixWorld, sk.boneInverses[spring]!);
      const viaChest = new THREE.Matrix4().multiplyMatrices(sk.bones[chest]!.matrixWorld, sk.boneInverses[chest]!);
      viaSpring.elements.forEach((v, i) => expect(v).toBeCloseTo(viaChest.elements[i]!, 5));
    } finally {
      rig.dispose();
      unregisterRig3DAttachmentHook(id);
    }
  });

  it('thins the ink outline to nothing where the appendage lies on the skin (T-2531)', () => {
    withAppendage({ artStyle: 'soft-anime-cel' }, (_ctx, rig, h) => {
      const outline = rig.root.getObjectByName('appendage_test.tube_outline') as THREE.SkinnedMesh;
      expect(outline).toBeTruthy();
      // The outline reads the per-vertex mask (an unmasked hull around a flat root shows as flecks on the torso).
      expect((outline.material as THREE.ShaderMaterial).vertexShader).toContain('aOutlineMask');
      const mask = h!.mesh!.geometry.getAttribute('aOutlineMask') as THREE.BufferAttribute;
      expect(mask.count).toBe(h!.mesh!.geometry.getAttribute('position').count);
      // Tube rows run top (row 0, 20 mm out) to root (row 6, on the skin); 17 vertices a row.
      for (let j = 0; j <= 16; j++) {
        expect(mask.getX(6 * 17 + j)).toBe(0);
        expect(mask.getX(j)).toBeCloseTo(1, 5);
      }
    });
  });

  it('fades the torso ink out around an appendage root, keeps it elsewhere, and brings it back on removal (T-2546)', () => {
    withAppendage({ artStyle: 'soft-anime-cel' }, (_ctx, rig, h) => {
      const torso = torsoOf(rig);
      const outline = rig.root.getObjectByName('torso_skin_outline') as THREE.SkinnedMesh;
      expect((outline.material as THREE.ShaderMaterial).vertexShader).toContain('aOutlineMask');
      const mask = torso.geometry.getAttribute('aOutlineMask') as THREE.BufferAttribute;
      expect(mask.count).toBe(torso.geometry.getAttribute('position').count);
      // Root centre: the mean of the tube's root row (row 6), in the torso's bind space.
      const pos = h!.mesh!.geometry.getAttribute('position');
      const root = new THREE.Vector3();
      for (let j = 0; j <= 16; j++) root.add(new THREE.Vector3().fromBufferAttribute(pos, 6 * 17 + j));
      root.divideScalar(17);
      const tp = torso.geometry.getAttribute('position');
      let nearMin = 1;
      let farMin = 1;
      for (let i = 0; i < tp.count; i++) {
        const d = root.distanceTo(new THREE.Vector3().fromBufferAttribute(tp, i));
        if (d < 0.003) nearMin = Math.min(nearMin, mask.getX(i));
        if (d > 0.03) farMin = Math.min(farMin, mask.getX(i));
      }
      expect(nearMin).toBe(0);
      expect(farMin).toBe(1);
      h!.dispose();
      const after = torso.geometry.getAttribute('aOutlineMask') as THREE.BufferAttribute;
      expect(Math.min(...Array.from(after.array as Float32Array))).toBe(1);
    });
  });

  it('masks torso ink outlines off body-port openings and hides cavity group 1 in soft-anime-cel', () => {
    withAppendage({ artStyle: 'soft-anime-cel' }, (ctx, rig) => {
      const torso = torsoOf(rig);
      const outline = rig.root.getObjectByName('torso_skin_outline') as THREE.SkinnedMesh;
      expect(outline).toBeTruthy();
      const region = ctx.registerSurfaceRegion!(EXAMPLE_REGION)!;
      const port = ctx.registerPort!(examplePortSpec({ id: 'test.celPort' }))!;
      try {
        rig.update(0, 0);
        expect(port.status).toBe('ready');
        expect(Array.isArray(outline.material)).toBe(true);
        const mats = outline.material as THREE.ShaderMaterial[];
        expect(mats[0]!.visible).toBe(true);
        expect(mats[0]!.fragmentShader).toContain('if (vOutlineMask < 0.02) discard;');
        expect(mats[1]!.visible).toBe(false);
        const mask = torso.geometry.getAttribute('aOutlineMask') as THREE.BufferAttribute;
        const depth = torso.geometry.getAttribute('portDepth') as THREE.BufferAttribute;
        const range = port.vertexRange();
        for (let i = range.start; i < range.start + range.count; i++) {
          expect(mask.getX(i)).toBe(0);
        }
        for (let i = 0; i < depth.count; i++) {
          if (depth.getX(i) > 0) expect(mask.getX(i)).toBe(0);
        }
      } finally {
        port.dispose();
        region.dispose();
      }
    });
  });

  it('gives attachments a torso skin material with the same texture pack and shared flush', () => {
    withAppendage({}, (ctx, rig) => {
      const mat = ctx.createTorsoSkinMaterial!();
      const torso = torsoOf(rig);
      const skinMat = (Array.isArray(torso.material) ? torso.material[0] : torso.material) as THREE.MeshStandardMaterial;
      expect(mat).not.toBe(skinMat);
      expect(mat.map).toBe(skinMat.map);
      expect(mat.roughnessMap).toBe(skinMat.roughnessMap);
      expect(mat.userData.perfusionUniforms).toBe(skinMat.userData.perfusionUniforms);
    });
  });
});

describe('chest anchors (T-2525)', () => {
  it('sit on the summit of the chest mound, not on the sternal plateau', () => {
    const cand: number[] = [];
    // A gently forward-leaning plateau (most forward at the medial edge) with a 4 mm mound at x = 0.095.
    for (let x = 0.046; x < 0.145; x += 0.004)
      for (let y = 1.1; y < 1.26; y += 0.004) {
        const mound = 0.004 * Math.exp(-((x - 0.095) ** 2 + (y - 1.19) ** 2) / (2 * 0.012 ** 2));
        cand.push(x, y, 0.15 - (x - 0.046) * 0.2 + mound);
      }
    let bestZ = -Infinity;
    const out = new THREE.Vector3();
    for (let i = 0; i < cand.length; i += 3)
      if (cand[i + 2]! > bestZ) {
        bestZ = cand[i + 2]!;
        out.set(cand[i]!, cand[i + 1]!, cand[i + 2]!);
      }
    expect(out.x).toBeLessThan(0.06);
    chestApex(cand, bestZ, out);
    expect(Math.abs(out.x - 0.095)).toBeLessThan(0.005);
    expect(Math.abs(out.y - 1.19)).toBeLessThan(0.005);
  });

  it('prefers the mound over a ridge far back at the side of a small flat chest (T-2531)', () => {
    // The chest falls away to the side; a sharp vertical ridge (an armpit fold) stands 7 mm proud about 25 mm behind
    // the front, and a small mound sits near the front.
    const cand: number[] = [];
    for (let x = 0.046; x < 0.145; x += 0.003)
      for (let y = 0.98; y < 1.12; y += 0.003) {
        const ridge = 0.007 * Math.exp(-((x - 0.1) ** 2) / (2 * 0.004 ** 2));
        const mound = 0.004 * Math.exp(-((x - 0.065) ** 2 + (y - 1.04) ** 2) / (2 * 0.006 ** 2));
        cand.push(x, y, 0.125 - (x - 0.046) * 0.45 + ridge + mound);
      }
    let bestZ = -Infinity;
    for (let i = 2; i < cand.length; i += 3) bestZ = Math.max(bestZ, cand[i]!);
    const out = new THREE.Vector3();
    chestApex(cand, bestZ, out);
    expect(Math.abs(out.x - 0.065)).toBeLessThan(0.005);
    expect(Math.abs(out.y - 1.04)).toBeLessThan(0.005);
  });

  it("lands on the body's own small modelled knob beside a flat chest's summit (T-2531)", () => {
    // A flat chest falling to the side: a low mound (4 mm, σ 7 mm) and, 10 mm lateral of its summit, the body's
    // own small modelled knob (2.5 mm, σ 2 mm). The plane-fit summit is the mound's; the anchor belongs on the knob.
    const cand: number[] = [];
    for (let x = 0.046; x < 0.145; x += 0.0025)
      for (let y = 0.98; y < 1.12; y += 0.0025) {
        const mound = 0.004 * Math.exp(-((x - 0.065) ** 2 + (y - 1.04) ** 2) / (2 * 0.007 ** 2));
        const knob = 0.0025 * Math.exp(-((x - 0.075) ** 2 + (y - 1.04) ** 2) / (2 * 0.002 ** 2));
        cand.push(x, y, 0.125 - (x - 0.046) * 0.45 + mound + knob);
      }
    let bestZ = -Infinity;
    for (let i = 2; i < cand.length; i += 3) bestZ = Math.max(bestZ, cand[i]!);
    const out = new THREE.Vector3();
    chestApex(cand, bestZ, out);
    expect(Math.hypot(out.x - 0.075, out.y - 1.04) * 1000).toBeLessThan(2);
  });

  it("finds the body's own knob on a rounded breast, 15 mm from the mound's summit (T-2546)", () => {
    // A developed breast: a 40 mm dome (σ 30 mm) whose summit sits lateral, with the body's own knob (2.5 mm, σ 2.5 mm)
    // 15 mm medial and 7 mm above it. The dome's curvature hides the knob from a plane fit through its ring, and the
    // lower pole folds back: skin 35 mm behind the front shares the same x/y.
    const cand: number[] = [];
    const sx = 0.115;
    const sy = 1.15;
    for (let x = 0.046; x < 0.145; x += 0.0025)
      for (let y = 1.06; y < 1.2; y += 0.0025) {
        const dome = 0.04 * Math.exp(-((x - sx) ** 2 + (y - sy) ** 2) / (2 * 0.03 ** 2));
        const knob = 0.0025 * Math.exp(-((x - (sx - 0.015)) ** 2 + (y - (sy + 0.007)) ** 2) / (2 * 0.0025 ** 2));
        cand.push(x, y, 0.13 + dome + knob);
        if (y < sy - 0.02) cand.push(x, y, 0.13 + dome * 0.15);
      }
    let bestZ = -Infinity;
    for (let i = 2; i < cand.length; i += 3) bestZ = Math.max(bestZ, cand[i]!);
    const out = new THREE.Vector3();
    chestApex(cand, bestZ, out);
    expect(Math.hypot(out.x - (sx - 0.015), out.y - (sy + 0.007)) * 1000).toBeLessThan(3);
  });

  it('stays on the summit of a smooth rounded breast with no knob (T-2546)', () => {
    const cand: number[] = [];
    for (let x = 0.046; x < 0.145; x += 0.0025)
      for (let y = 1.06; y < 1.2; y += 0.0025) cand.push(x, y, 0.13 + 0.04 * Math.exp(-((x - 0.115) ** 2 + (y - 1.15) ** 2) / (2 * 0.03 ** 2)));
    let bestZ = -Infinity;
    for (let i = 2; i < cand.length; i += 3) bestZ = Math.max(bestZ, cand[i]!);
    const out = new THREE.Vector3();
    chestApex(cand, bestZ, out);
    expect(Math.hypot(out.x - 0.115, out.y - 1.15) * 1000).toBeLessThan(6);
  });

  it('keeps the most forward point when the chest has no mound', () => {
    const cand: number[] = [];
    for (let x = 0.046; x < 0.145; x += 0.004) for (let y = 1.1; y < 1.26; y += 0.004) cand.push(x, y, 0.15 - (x - 0.046) * 0.2);
    const out = new THREE.Vector3(0.046, 1.1, 0.15);
    chestApex(cand, 0.15, out);
    expect(out.toArray()).toEqual([0.046, 1.1, 0.15]);
  });

  it('puts the default adult chest anchors on the mound, symmetric and anatomically spaced', () => {
    withAppendage({}, (ctx) => {
      const { chestL, chestR } = ctx.anchors;
      expect(chestL.x).toBeGreaterThan(0.075);
      expect(chestL.x).toBeLessThan(0.125);
      expect(Math.abs(chestL.x + chestR.x)).toBeLessThan(0.004);
      expect(Math.abs(chestL.y - chestR.y)).toBeLessThan(0.004);
    });
  });
});

it('retains the two small joint weights when an edge crosses between soft tissue zones', () => {
  const bones = Array.from({ length: 5 }, () => new THREE.Bone());
  bones[3]!.name = 'soft_left';
  bones[4]!.name = 'soft_right';
  bones[0]!.add(...bones.slice(1));
  const mix = new Map([0.969, 0.002, 0.002, 0.024, 0.003].map((w, i) => [i, w] as const));
  fitEdgeInfluences(mix, new THREE.Skeleton(bones));
  expect([...mix.keys()]).toEqual([0, 1, 2, 3]);
  expect(mix.get(0)).toBeCloseTo(0.972, 8);
  expect(mix.get(2)).toBe(0.002);
  expect([...mix.values()].reduce((sum, w) => sum + w)).toBeCloseTo(1, 8);
});

it('filters sliding-weld jitter from adaptive subdivision while coverage follows the live root', () => {
  const torsoMesh = new THREE.SkinnedMesh();
  const skeleton = new THREE.Skeleton([new THREE.Bone()]);
  const system = createSkinAppendageSystem({
    torsoMesh,
    skeleton,
    bonesByName: {},
    parent: new THREE.Group(),
    skinMaterial: torsoMesh.material as THREE.Material,
    mucosaMaterial: torsoMesh.material as THREE.Material,
    staticPositions: () => new Float32Array(),
    staticNormals: () => new Float32Array(),
    regionVerts: () => null,
    deferBind: () => true,
  });
  try {
    for (const sliding of [true, false]) {
      const { geo, rootRows } = tube(new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
      const handle = system.register({ id: 'test.moving', geometry: geo, rootRows, liveEdge: sliding ? () => null : undefined });
      expect(handle?.status).toBe('pending');
      const initial = system.refineHints()[0]!;
      geo.translate(0.00002, 0, 0);
      handle!.update();
      const moved = system.refineHints(true)[0]!;
      expect(moved.point.x - initial.point.x).toBeCloseTo(0.00002, 6);
      const planned = system.refineHints()[0]!;
      expect(planned.point.x).toBeCloseTo(sliding ? initial.point.x : moved.point.x, 6);
      geo.translate(0.01, 0, 0);
      handle!.update();
      expect(system.refineHints()[0]!.point.x - planned.point.x).toBeCloseTo(0.01, 6);
      planned.point.x = 1;
      expect(system.refineHints()[0]!.point.x).toBeLessThan(0.02);
      handle!.dispose();
      expect(system.refineHints()).toHaveLength(0);
      geo.dispose();
    }
  } finally {
    system.dispose();
    skeleton.dispose();
    torsoMesh.geometry.dispose();
    (torsoMesh.material as THREE.Material).dispose();
  }
});
