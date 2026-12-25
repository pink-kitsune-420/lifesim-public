import { describe, expect, it } from 'vitest';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { Vector3, type SkinnedMesh } from 'three';
import { buildProceduralAnimeRig, evaluateUniversalHuman, resolveMorphWeights, resolveStyleProfile } from '../src/lib/rig3d';
import { buildFittedGarmentGeometry, GARMENT_BITS, garmentSourceIndices } from '../src/lib/rig3d/universal-human-data';
import { compressedChestSites } from '../src/lib/rig3d/chest-compression';
import { inspectMeshQuality } from '../src/lib/rig3d/mesh-quality';

const render = resolveArtStyle('soft-anime-cel').render;
const profile = resolveStyleProfile(render);
const look = (n: number, frame = 100, topStyle = 'tee') =>
  rigPaletteFromVisualSpec(
    { chestStyle: 'balanced', chestContourPct: String(n), frameBlendPct: String(frame), topStyle, bottomStyle: 'jeans' },
    { age: 32, dressState: 'clothed' },
  );
const evaluate = (pal: ReturnType<typeof look>) => evaluateUniversalHuman(pal, render, profile);

describe('welded chest and fitted fabric support', () => {
  it('leaves nonnegative cup weights alone and keeps landmark anchors on both sides', () => {
    const flat = look(0);
    expect(resolveMorphWeights(flat, render, profile).chest_compression).toBeGreaterThan(0);
    for (const n of [50, 75, 100]) {
      const weights = resolveMorphWeights(look(n), render, profile);
      if (n === 50) expect(weights.breast_cup).toBeCloseTo(0, 14);
      else expect(weights.breast_cup).toBeGreaterThan(0);
      expect(weights.chest_compression).toBe(0);
    }
    const body = evaluate(flat);
    const sites = compressedChestSites(body.asset)!;
    expect(body.bodyPos[sites.left]).toBeGreaterThan(0.05);
    expect(body.bodyPos[sites.right]).toBeLessThan(-0.05);
    expect(body.bodyPos[sites.left]! + body.bodyPos[sites.right]!).toBeCloseTo(0, 2);
    for (const i of [1, 2]) expect(body.bodyPos[sites.left + i]).toBeCloseTo(body.bodyPos[sites.right + i]!, 2);
  });
  it.each([
    [-100, 0, 100, 'hoodie'],
    [100, 100, 0, 'tee'],
    [0, 50, 18, 'tank'],
  ] as const)('matches a fresh %i-frame rig while dragging %i to %i in a %s', (frame, start, end, style) => {
    const pal = look(start, frame, style);
    const target = { ...pal, chestContourPct: end };
    const rig = buildProceduralAnimeRig(pal, render);
    const fresh = buildProceduralAnimeRig(target, render);
    const geo = (r: typeof rig, name: string) => (r.root.getObjectByName(name) as SkinnedMesh).geometry;
    try {
      const top = geo(rig, 'torso_clothing');
      const old = top.attributes.position!.array.slice();
      const normal = top.attributes.normal!;
      const idx = top.index;
      for (const n of [end, 32, end]) {
        expect(rig.previewPalette!({ ...pal, chestContourPct: n })).toBe(true);
        expect(geo(rig, 'torso_clothing')).toBe(top);
        expect(top.index).toBe(idx);
        expect(top.attributes.normal).toBe(normal);
        expect(inspectMeshQuality(top).folded).toBe(0);
      }
      for (const name of ['torso_skin', 'torso_clothing']) {
        const a = geo(rig, name).attributes.position!.array;
        const b = geo(fresh, name).attributes.position!.array;
        expect(a.length).toBe(b.length);
        let delta = 0;
        for (let k = 0; k < a.length; k++) delta = Math.max(delta, Math.abs(a[k]! - b[k]!));
        // Metres. An anime body reshapes the points a lot, and the rounding with them: a hundredth of a millimetre.
        expect(delta).toBeLessThan(0.00002);
      }
      expect(rig.previewPalette!(pal)).toBe(true);
      expect(top.attributes.position!.array).toEqual(old);
    } finally {
      rig.dispose();
      fresh.dispose();
    }
  });
  it.each([-100, 0, 100])('hangs a single layer without folds on a %i frame, whatever the chest', (frame) => {
    for (const n of [0, 18, 32, 50, 75, 100]) {
      const top = buildFittedGarmentGeometry(evaluate(look(n, frame)), { bitMask: GARMENT_BITS.LONGSLEEVE, offsetM: 0.0064, drapeStrength: 0.88 });
      expect(inspectMeshQuality(top).folded, `contour ${n}`).toBe(0);
    }
  });
  it('shares the same support and skin weights along a refitted knee seam', () => {
    const body = evaluate({ ...look(0), heightScale: 0.82, thighScale: 1.2 });
    const knee = body.joints[3 * 14 + 1]! + 0.02;
    const opts = { bitMask: GARMENT_BITS.TROUSERS, offsetM: 0.0064, retainSources: true };
    const fits: ((ease: number, strength: number) => void)[] = [];
    const adjust = {
      ease: 1,
      drapeStrength: 0,
      register(fit: (ease: number, strength: number) => void) {
        fits.push(fit);
      },
    };
    const upper = buildFittedGarmentGeometry(body, { ...opts, minY: knee, freezeMinYEdge: true }, adjust);
    const lower = buildFittedGarmentGeometry(body, { ...opts, maxY: knee, freezeMaxYEdge: true }, adjust);
    try {
      const ids = new Map(Array.from(garmentSourceIndices(lower)!, (v, i) => [v, i] as const));
      const paired = Array.from(garmentSourceIndices(upper)!, (v, i) => [i, ids.get(v)] as const).filter(([, j]) => j !== undefined);
      expect(paired.length).toBeGreaterThan(40);
      for (const ease of [1.5, 0.5, 1]) {
        for (const fit of fits) fit(ease, 0);
        for (const [i, j] of paired) {
          const a = new Vector3().fromBufferAttribute(upper.attributes.position!, i);
          expect(a.distanceTo(new Vector3().fromBufferAttribute(lower.attributes.position!, j!))).toBe(0);
          for (const name of ['skinIndex', 'skinWeight'])
            for (let k = 0; k < 4; k++) expect(upper.attributes[name]!.getComponent(i, k)).toBe(lower.attributes[name]!.getComponent(j!, k));
        }
      }
    } finally {
      upper.dispose();
      lower.dispose();
    }
  });
});
