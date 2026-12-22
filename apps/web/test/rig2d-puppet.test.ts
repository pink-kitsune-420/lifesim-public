import { illustrator } from '../src/lib/rig2d/illustration';
import { evaluateRig2DFrame } from '../src/lib/rig2d/rig2d-skeleton';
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

it('moves the painted eyes up and down the face as the camera tilts', () => {
  // Track the Canvas Y transform of both irises in a straight-on portrait.
  // Ignore the small head roll so this measures placement relative to the skull.
  const eyes = (pitchDeg: number) => {
    const f = evaluateRig2DFrame({
      palette: SAMPLE_PALETTE,
      pose: BUILTIN_POSES['studio-stand']!,
      stageWidth: 600,
      stageHeight: 600,
      yawDeg: 0,
      pitchDeg,
    });
    const ctx = makeMockCtx();
    const stack: [number, number][] = [];
    const centres: number[] = [];
    let y = 0,
      scale = 1;
    ctx.save = () => stack.push([y, scale]);
    ctx.restore = () => {
      [y, scale] = stack.pop()!;
    };
    ctx.translate = (_, dy) => {
      y += dy * scale;
    };
    ctx.scale = (_, sy) => {
      scale *= sy;
    };
    ctx.ellipse = (_, cy, rx, ry) => {
      if (rx === 12.8 && ry === 14.7) centres.push((y + cy * scale - f.joints.head.y) / f.headRadiusPx);
    };
    illustrator(ctx, f, SAMPLE_PALETTE, artStylePresets()[0]!, 'cel', false).head();
    expect(stack).toHaveLength(0);
    expect(centres).toHaveLength(2);
    return centres;
  };
  vi.stubGlobal('Path2D', class {});
  try {
    for (const y of eyes(4)) expect(Math.abs(y)).toBeLessThan(0.1);
    for (const y of eyes(-20)) expect(y).toBeLessThan(-0.23);
    for (const y of eyes(35)) expect(y).toBeGreaterThan(0.35);
  } finally {
    vi.unstubAllGlobals();
  }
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
      ['pair.test', undefined],
      ['pair.test', true],
      ['pair.test', false],
      [null, true],
      [' ', true],
    ] as const) {
      renderRig2DStage(makeMockCtx(), {
        width: 420,
        height: 260,
        style: artStylePresets()[0]!,
        primary: actor,
        companion: actor,
        pairActionId,
        pairPermitted,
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

it('uses the resolved lower body and limb overrides in the Canvas fallback', async () => {
  const { speciesLayers } = await import('../src/lib/rig2d/species-layers');
  const ctx = makeMockCtx();
  const style = artStylePresets()[0]!;
  const render = (spec: Partial<RigPalette>) => {
    const palette = { ...SAMPLE_PALETTE, ...spec };
    const { primaryFrame } = renderRig2DStage(ctx, {
      width: 384,
      height: 384,
      style,
      primary: { palette, pose: BUILTIN_POSES['studio-stand'] },
      showSkeleton: true,
    });
    return speciesLayers(ctx, primaryFrame, palette, style);
  };
  for (const speciesModel of ['merfolk', 'lamia-naga', 'cecaelia', 'centaur', 'arachne-insectoid'] as const)
    expect(render({ speciesModel }).hideBipedalLegs).toBe(true);
  expect(render({ speciesModel: 'arachne-insectoid' }).armPairs).toBe(2);
  expect(render({ speciesModel: 'centaur', lowerBody: 'biped' }).hideBipedalLegs).toBe(false);
  expect(render({ speciesModel: 'human', lowerBody: 'serpentine', armPairs: 0 })).toMatchObject({ hideBipedalLegs: true, armPairs: 0 });
});

it('centers the current projected target at any inspection zoom, preserving manual pan', () => {
  const ctx = makeMockCtx();
  const translate = vi.fn();
  ctx.translate = translate;
  registerRig2DAttachmentHook({
    id: 'test.puppet.sfw',
    locate: (key, { frame }) =>
      key === 'marker'
        ? {
            region: 'rear',
            yaw: 180,
            x: frame.anchors.rearCenter.x,
            y: frame.anchors.rearCenter.y + 12,
          }
        : undefined,
    draw: () => {},
  });
  for (const userZoom of [0.8, 1, 2.5]) {
    translate.mockClear();
    const { primaryFrame: frame } = renderRig2DStage(ctx, {
      width: 600,
      height: 400,
      style: artStylePresets()[0]!,
      primary: { pose: BUILTIN_POSES['studio-stand']!, palette: SAMPLE_PALETTE, yawDeg: 0 },
      cameraMode: 'port-macro',
      inspectionId: 'marker',
      userZoom,
      userPanX: 3,
      userPanY: 5,
    });
    expect(frame.isBackView).toBe(true);
    expect(translate).toHaveBeenCalledWith(303, 205);
    expect(translate).toHaveBeenCalledWith(-frame.anchors.rearCenter.x, -frame.anchors.rearCenter.y - 12);
  }
});

it('keeps solid fills and strokes opaque across full 0-180 yaw turns and damps stroke width under zoom', () => {
  const prevPath2D = (globalThis as Record<string, unknown>).Path2D;
  const prevDOMMatrix = (globalThis as Record<string, unknown>).DOMMatrix;
  class MockPath2D {
    addPath() {}
  }
  class MockDOMMatrix {
    a = 1;
    b = 0;
    c = 0;
    d = 1;
    e = 0;
    f = 0;
    translate() {
      return this;
    }
    rotate() {
      return this;
    }
    scale() {
      return this;
    }
  }
  (globalThis as Record<string, unknown>).Path2D = prevPath2D ?? MockPath2D;
  (globalThis as Record<string, unknown>).DOMMatrix = prevDOMMatrix ?? MockDOMMatrix;

  try {
    const style = artStylePresets()[0]!;
    const makeTrackingCtx = () => {
      const stack: number[] = [];
      const strokeWidths: number[] = [];
      const strokeAlphas: number[] = [];
      const grad = { addColorStop: vi.fn() };
      const ctx = {
        globalAlpha: 1,
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        lineCap: 'butt',
        lineJoin: 'miter',
        font: '',
        textAlign: 'left',
        textBaseline: 'alphabetic',
        save() {
          stack.push(ctx.globalAlpha);
        },
        restore() {
          if (stack.length) ctx.globalAlpha = stack.pop()!;
        },
        clearRect: vi.fn(),
        fillRect: vi.fn(),
        beginPath: vi.fn(),
        closePath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        bezierCurveTo: vi.fn(),
        quadraticCurveTo: vi.fn(),
        arc: vi.fn(),
        ellipse: vi.fn(),
        rect: vi.fn(),
        roundRect: vi.fn(),
        clip: vi.fn(),
        fill: vi.fn(),
        stroke: vi.fn(() => {
          strokeWidths.push(ctx.lineWidth);
          strokeAlphas.push(ctx.globalAlpha);
        }),
        translate: vi.fn(),
        scale: vi.fn(),
        rotate: vi.fn(),
        transform: vi.fn(),
        fillText: vi.fn(),
        measureText: () => ({ width: 42 }),
        createRadialGradient: () => grad,
        createLinearGradient: () => grad,
        createPattern: () => null,
      };
      return { ctx: ctx as unknown as CanvasRenderingContext2D, strokeWidths, strokeAlphas };
    };

    for (const speciesModel of ['human', 'centaur'] as const) {
      for (const illustration of ['ink', 'cel'] as const) {
        for (const yawDeg of [0, 30, 60, 85, 90, 95, 120, 150, 180]) {
          const tracker = makeTrackingCtx();
          renderRig2DStage(tracker.ctx, {
            width: 600,
            height: 480,
            style,
            primary: {
              pose: BUILTIN_POSES['studio-stand']!,
              palette: { ...SAMPLE_PALETTE, speciesModel },
              yawDeg,
              illustration,
            },
          });
          expect(tracker.strokeAlphas.length).toBeGreaterThan(0);
          expect(tracker.strokeAlphas.every((a) => a === 1)).toBe(true);
        }
      }
    }

    const baseTracker = makeTrackingCtx();
    renderRig2DStage(baseTracker.ctx, {
      width: 600,
      height: 480,
      style,
      userZoom: 1,
      primary: {
        pose: BUILTIN_POSES['studio-stand']!,
        palette: { ...SAMPLE_PALETTE, speciesModel: 'centaur' },
        yawDeg: 30,
        illustration: 'ink',
      },
    });
    const zoomTracker = makeTrackingCtx();
    renderRig2DStage(zoomTracker.ctx, {
      width: 600,
      height: 480,
      style,
      userZoom: 4,
      primary: {
        pose: BUILTIN_POSES['studio-stand']!,
        palette: { ...SAMPLE_PALETTE, speciesModel: 'centaur' },
        yawDeg: 30,
        illustration: 'ink',
      },
    });
    const maxAt1 = Math.max(...baseTracker.strokeWidths);
    const maxAt4 = Math.max(...zoomTracker.strokeWidths);
    expect(maxAt4).toBeLessThan(maxAt1);
    expect(maxAt4 * 4).toBeLessThan(maxAt1 * 1.65);
  } finally {
    (globalThis as Record<string, unknown>).Path2D = prevPath2D;
    (globalThis as Record<string, unknown>).DOMMatrix = prevDOMMatrix;
  }
});
