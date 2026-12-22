import { describe, expect, it } from 'vitest';
import { resolveArtStyle, type RigPalette } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d/procedural-anime-rig';
import { effectiveStagePixelRatio, studioPixelRatio } from '../src/lib/rig3d/studio-review';
import { computeGarmentColorSignature, computeHairGeometrySignature, computePaletteSignature } from '../src/components/stage/stage-rig-builder';
import { computeStageRenderKey, shouldSkipStageRedraw } from '../src/components/stage/stage-render-loop';

const basePalette: RigPalette = {
  actorId: 'phase-a-test',
  displayName: 'Alex',
  age: 24,
  skin: '#f2d3c1',
  skinShade: '#d5a892',
  aura: '#7aa2f7',
  skinUndertone: 'neutral',
  hair: '#3d2c28',
  hairStyle: 'wavy',
  hairBack: 'shoulder',
  hairBangs: 'curtain',
  hairTexture: 'straight',
  eyeColor: '#4f6d9a',
  top: '#6e3a60',
  topAccent: '#2d3342',
  bottom: '#3a5d8c',
  shoes: '#222633',
  topStyle: 'tee',
  bottomStyle: 'jeans',
  shoeStyle: 'sneakers',
  dressState: 'clothed',
  outfitKind: 'casual',
  speciesModel: 'human',
};

describe('Phase A: modular rig, live updates, DPR & held-frame skip', () => {
  it('rebuilds hair meshes in-place via updateHairLive without replacing rig.root', () => {
    const style = resolveArtStyle('modern-anime-cel').render;
    const rig = buildProceduralAnimeRig({ ...basePalette }, style);
    try {
      const rootRef = rig.root;
      const beforeNames: string[] = [];
      rig.root.traverse((o) => {
        if (o.name && /hair/i.test(o.name)) beforeNames.push(o.name);
      });
      expect(rig.updateHairLive?.({ ...basePalette, hairStyle: 'short', hairBack: 'cropped', hairBangs: 'side-swept' })).toBe(true);
      expect(rig.root).toBe(rootRef);
      const afterNames: string[] = [];
      rig.root.traverse((o) => {
        if (o.name && /hair/i.test(o.name)) afterNames.push(o.name);
      });
      expect(afterNames.length).toBeGreaterThan(0);
      expect(beforeNames.length).toBeGreaterThan(0);

      // Headwear refuses live hair swap so headwear fitting stays exact.
      expect(
        rig.updateHairLive?.({
          ...basePalette,
          hairStyle: 'long',
          wornHeadwear: { kind: 'cap', color: '#222222' } as unknown as RigPalette['wornHeadwear'],
        }),
      ).toBe(false);
    } finally {
      rig.dispose();
    }
  });

  it('updates garment colors in-place via updateGarmentColorsLive and guards shoes/uncensored', () => {
    const style = resolveArtStyle('modern-anime-cel').render;
    const rig = buildProceduralAnimeRig({ ...basePalette }, style);
    try {
      const rootRef = rig.root;
      expect(rig.updateGarmentColorsLive?.({ ...basePalette, top: '#1e6e5c', bottom: '#2b2f45' })).toBe(true);
      expect(rig.root).toBe(rootRef);
      // Shoe color uses vertex colors -> falls back to full rebuild.
      expect(rig.updateGarmentColorsLive?.({ ...basePalette, top: '#1e6e5c', shoes: '#cc3333' })).toBe(false);
    } finally {
      rig.dispose();
    }
  });

  it('isolates signature helpers for hair geometry and garment colors', () => {
    const hairChanged = {
      ...basePalette,
      hairStyle: 'long' as const,
      hairBack: 'mid-back' as const,
      hairBangs: 'blunt' as const,
      hairTexture: 'curly' as const,
    };
    expect(computeHairGeometrySignature(hairChanged)).toBe(computeHairGeometrySignature(basePalette));
    expect(computePaletteSignature(hairChanged)).not.toBe(computePaletteSignature(basePalette));
    expect(computeHairGeometrySignature({ ...basePalette, top: '#000000' })).not.toBe(computeHairGeometrySignature(basePalette));

    const colorChanged = { ...basePalette, top: '#aa1122', bottom: '#112233', topAccent: '#445566' };
    expect(computeGarmentColorSignature(colorChanged)).toBe(computeGarmentColorSignature(basePalette));
    expect(computePaletteSignature(colorChanged)).not.toBe(computePaletteSignature(basePalette));
    expect(computeGarmentColorSignature({ ...basePalette, shoes: '#ffffff' })).not.toBe(computeGarmentColorSignature(basePalette));
  });

  it('keeps desktop studioPixelRatio parity and caps mobile & slow-GPU DPR safely', () => {
    expect(effectiveStagePixelRatio(2, 1280)).toBe(studioPixelRatio(2));
    expect(effectiveStagePixelRatio(1, 1280)).toBe(studioPixelRatio(1));
    expect(effectiveStagePixelRatio(2, 1280, 30)).toBe(studioPixelRatio(2, 30));
    // Mobile (< 640px) caps resting DPR at 1.25 and drops to 1 when slow.
    expect(effectiveStagePixelRatio(2, 390)).toBe(1.25);
    expect(effectiveStagePixelRatio(1, 390)).toBe(1);
    expect(effectiveStagePixelRatio(2, 390, undefined, 50)).toBe(1);
    // Slow desktop GPU caps at 1.25 (42..58 ms) and 1.0 (> 58 ms).
    expect(effectiveStagePixelRatio(2, 1280, undefined, 48)).toBe(1.25);
    expect(effectiveStagePixelRatio(2, 1280, undefined, 62)).toBe(1);
  });

  it('skips held-frame WebGL redraw only when stepAdvanced is false and key matches', () => {
    const baseKeyArgs = {
      idCacheVersion: 3,
      cw: 640,
      ch: 380,
      pixelRatio: 1.5,
      liveYaw: -28,
      effPitchDeg: 4,
      liveZoom: 1,
      livePanX: 0,
      livePanY: 0,
      cameraMode: 'full' as const,
      inspectionPortId: 'mouth',
      isFlat2D: false,
      illustrated: false,
      flat2DStyle: 'auto' as const,
      flat2DFraming: 'auto' as const,
      flat2DShowVitals: true,
      flat2DShowSkeleton: false,
      showTailAside: false,
      showAiPolish2D: true,
      polishCount: 0,
      polishStatus: 'none' as const,
      artId: 'anime',
      renderStyleId: 'modern-anime-cel',
      viewAngleSet: 'studio',
      drawingSeconds: 1.25,
      inspectionSig: 'sig',
      anatomyLabelMode: 'hover' as const,
      hasActiveFluids: false,
      draw2D: false,
      fallback: undefined,
    };
    const key = computeStageRenderKey(baseKeyArgs);
    const skipBase = {
      forceRedraw: false,
      stepAdvanced: false,
      sculpting: false,
      clothing: false,
      hasFlight: false,
      interiorActive: false,
      passMode: 'color' as const,
      isGhostActor: false,
      resized: false,
      renderKey: key,
      lastKey: key,
    };
    expect(shouldSkipStageRedraw(skipBase)).toBe(true);
    expect(shouldSkipStageRedraw({ ...skipBase, stepAdvanced: true })).toBe(false);
    expect(shouldSkipStageRedraw({ ...skipBase, forceRedraw: true })).toBe(false);
    expect(shouldSkipStageRedraw({ ...skipBase, resized: true })).toBe(false);
    expect(shouldSkipStageRedraw({ ...skipBase, sculpting: true })).toBe(false);
    expect(shouldSkipStageRedraw({ ...skipBase, clothing: true })).toBe(false);
    expect(shouldSkipStageRedraw({ ...skipBase, hasFlight: true })).toBe(false);
    expect(shouldSkipStageRedraw({ ...skipBase, interiorActive: true })).toBe(false);
    expect(shouldSkipStageRedraw({ ...skipBase, passMode: 'normal' })).toBe(false);
    expect(shouldSkipStageRedraw({ ...skipBase, isGhostActor: true })).toBe(false);
    expect(shouldSkipStageRedraw({ ...skipBase, lastKey: '' })).toBe(false);

    expect(computeStageRenderKey({ ...baseKeyArgs, liveYaw: -20 })).not.toBe(key);
    expect(computeStageRenderKey({ ...baseKeyArgs, idCacheVersion: 4 })).not.toBe(key);
    expect(computeStageRenderKey({ ...baseKeyArgs, pixelRatio: 1.25 })).not.toBe(key);
  });
});
