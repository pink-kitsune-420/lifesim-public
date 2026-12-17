import { describe, expect, it, afterEach, vi } from 'vitest';
import { BUILTIN_POSES, artStylePresets, type RigPalette } from '@lifesim/bundled';
import {
  clearRig2DAtlasCache,
  getOrBakeRig2DAtlas,
  registerRig2DAttachmentHook,
  renderRig2DStage,
  rig2DAtlasCacheStats,
  unregisterRig2DAttachmentHook,
  type Rig2DAttachmentSlot,
} from '../src/lib/rig2d';

const SAMPLE_PALETTE: RigPalette = {
  skin: '#e8c1a0',
  skinShade: '#c69370',
  hair: '#3d2820',
  hairStyle: 'long',
  top: '#38598b',
  topAccent: '#223859',
  bottom: '#2b3240',
  shoes: '#1d1e24',
  aura: '#4ade80',
  outfitKind: 'casual',
  expression: 'happy',
  age: 24,
  dressState: 'clothed',
};

function makeMockCtx(): CanvasRenderingContext2D {
  const grad = { addColorStop: vi.fn() };
  const noop = vi.fn();
  return {
    save: noop,
    restore: noop,
    clearRect: noop,
    fillRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    bezierCurveTo: noop,
    quadraticCurveTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    clip: noop,
    fill: noop,
    stroke: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    fillText: noop,
    measureText: () => ({ width: 42 }),
    createRadialGradient: () => grad,
    createLinearGradient: () => grad,
    createPattern: () => null,
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
  } as unknown as CanvasRenderingContext2D;
}

afterEach(() => {
  clearRig2DAtlasCache();
  unregisterRig2DAttachmentHook('test.puppet.sfw');
  unregisterRig2DAttachmentHook('test.puppet.adult');
});

describe('rig2d-puppet & atlas baker (Phase 3B)', () => {
  it('renders solo, multi-angle, all 4 representation modes, vitals FX, and two-actor scenes across all 5 art styles', () => {
    const ctx = makeMockCtx();
    const styles = artStylePresets();
    expect(styles.length).toBeGreaterThanOrEqual(5);
    expect(styles[0]!.label).toBe('Modern Anime');

    for (const style of styles) {
      for (const representationMode of ['anime', 'vn-portrait', 'chibi', 'hybrid-3d'] as const) {
        const solo = renderRig2DStage(ctx, {
          width: 420,
          height: 260,
          style,
          representationMode,
          posePreset: representationMode === 'anime' ? 'look-back' : 'contrapposto',
          showVitalsFx: true,
          elapsedSeconds: 1.2,
          primary: {
            pose: BUILTIN_POSES['lift-rack'],
            palette: {
              ...SAMPLE_PALETTE,
              energyPct: 24,
              exertionPct: 78,
              sweat: true,
              flushPct: 0.65,
              bandage: true,
              flowAura: true,
              freckles: true,
              glasses: true,
              earrings: 'stud',
            },
            viewAngle: representationMode === 'anime' ? 'side' : 'three-quarter-back',
            animationState: { bodyLoop: 'dance' },
            oralState: { mode: 'speaking' },
          },
        });
        expect(solo.primaryFrame.representationMode).toBe(representationMode);
        expect(solo.companionFrame).toBeNull();
      }

      const pair = renderRig2DStage(ctx, {
        width: 420,
        height: 260,
        style,
        elapsedSeconds: 1.2,
        pairActionId: 'pair.test',
        pairPhase: 0.4,
        showSkeleton: true,
        primary: {
          label: 'Alex',
          pose: BUILTIN_POSES['lift-rack'],
          palette: SAMPLE_PALETTE,
          animationState: { bodyLoop: 'idle' },
        },
        companion: {
          label: 'Sam',
          pose: BUILTIN_POSES['lift-rack'],
          palette: { ...SAMPLE_PALETTE, hair: '#c99f58', dressState: 'basewear' },
          animationState: { bodyLoop: 'talking' },
        },
      });
      expect(pair.companionFrame).not.toBeNull();
    }
  });

  it('caps the hybrid texture atlas LRU cache to 4 entries and under 2 MB', () => {
    const style = artStylePresets()[0]!;
    for (let i = 0; i < 8; i++) {
      getOrBakeRig2DAtlas(null, { ...SAMPLE_PALETTE, skin: `#e${i}c1a0` }, style);
    }
    const stats = rig2DAtlasCacheStats();
    expect(stats.entries).toBeLessThanOrEqual(4);
    expect(stats.estimatedBytes).toBeLessThan(2 * 1024 * 1024);
  });

  it('forwards pair permission only for the current frame and a selected action', () => {
    const seen: (boolean | undefined)[] = [];
    registerRig2DAttachmentHook({
      id: 'test.puppet.sfw',
      draw: (slot, context) => {
        if (slot === 'pair-between' || slot === 'pair-foreground') seen.push(context.pairPermitted);
      },
    });
    const actor = { palette: SAMPLE_PALETTE, pose: BUILTIN_POSES['lift-rack'] };
    for (const [pairActionId, pairPermitted] of [
      ['pair.test', undefined], ['pair.test', true], ['pair.test', false], [null, true], [' ', true],
    ] as const) {
      renderRig2DStage(makeMockCtx(), {
        width: 420, height: 260, style: artStylePresets()[0]!, primary: actor, companion: actor,
        pairActionId, pairPermitted,
      });
    }
    expect(seen).toEqual([false, false, true, true, false, false, false, false, false, false]);
  });

  it('invokes Rig2DAttachmentHooks across all depth slots and blocks adultOnly hooks under 18', () => {
    const slotsSeen = new Set<Rig2DAttachmentSlot>();
    let adultCalls = 0;

    registerRig2DAttachmentHook({
      id: 'test.puppet.sfw',
      adultOnly: false,
      draw: (slot) => {
        slotsSeen.add(slot);
      },
    });
    registerRig2DAttachmentHook({
      id: 'test.puppet.adult',
      adultOnly: true,
      draw: () => {
        adultCalls += 1;
      },
    });

    const ctx = makeMockCtx();
    const style = artStylePresets()[0]!;
    renderRig2DStage(ctx, {
      width: 420,
      height: 260,
      style,
      primary: {
        pose: BUILTIN_POSES['lift-rack'],
        palette: { ...SAMPLE_PALETTE, age: 17 },
        actorAge: 17,
      },
      companion: {
        pose: BUILTIN_POSES['lift-rack'],
        palette: { ...SAMPLE_PALETTE, age: 17 },
        actorAge: 17,
      },
    });

    expect(adultCalls).toBe(0);
    expect(slotsSeen.has('behind-body')).toBe(true);
    expect(slotsSeen.has('over-torso')).toBe(true);
    expect(slotsSeen.has('over-pelvis')).toBe(true);
    expect(slotsSeen.has('over-head')).toBe(true);
    expect(slotsSeen.has('pair-between')).toBe(true);
    expect(slotsSeen.has('pair-foreground')).toBe(true);
  });
});
