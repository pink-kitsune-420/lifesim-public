import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import {
  computeRig2DFullFraming,
  illustrationForFlatStyle,
  puppetDrawsCharacter,
  puppetUnsupportedFeatures,
  spriteLayout,
  spriteUsesPuppet,
} from '../src/lib/rig2d';
import { illustrator } from '../src/lib/rig2d/illustration';
import { ensembles } from '../src/lib/rig2d/vector-parts';
import { evaluateRig2DFrame } from '../src/lib/rig2d/rig2d-skeleton';
import { hiddenFromIds } from '../src/lib/rig3d/flat-anime-lineart';
import { BUILTIN_POSES } from '@lifesim/bundled';

function makePalette(overrides: Record<string, unknown> = {}) {
  return rigPaletteFromVisualSpec(
    {
      topStyle: 'tee',
      bottomStyle: 'jeans',
      shoeStyle: 'sneakers',
      hairStyle: 'wavy',
      hairColor: 'espresso',
      glasses: 'none',
      earrings: 'none',
      ...overrides,
    },
    { actorId: 'parity-unit', age: 26, dressState: 'clothed' },
  );
}

describe('Phase 7: whole-character puppet capabilities & fallback', () => {
  it('allows plain clothed human with none or natural makeup in both studio and sprite surfaces', () => {
    const plain = makePalette();
    expect(puppetUnsupportedFeatures(plain, { surface: 'studio' })).toEqual([]);
    expect(puppetUnsupportedFeatures(plain, { surface: 'sprite' })).toEqual([]);
    expect(puppetDrawsCharacter(plain, { makeup: { style: 'none' }, surface: 'studio' })).toBe(true);
    expect(puppetDrawsCharacter(plain, { makeup: { style: 'natural' }, surface: 'studio' })).toBe(true);
    expect(puppetDrawsCharacter(plain, { makeup: { style: 'natural' }, surface: 'sprite' })).toBe(true);
  });

  it('flags wearables, accessories, glam makeup, nails, skin marks, bionics, genetic mods, multi-arms, 3D spells, and fluids', () => {
    const plain = makePalette();
    const cases: Array<[string, Parameters<typeof puppetUnsupportedFeatures>[0], Parameters<typeof puppetUnsupportedFeatures>[1], string]> = [
      ['glasses', makePalette({ glasses: 'round' }), { surface: 'studio' }, 'glasses'],
      ['earrings', makePalette({ earrings: 'hoops' }), { surface: 'studio' }, 'earrings'],
      ['headphones', { ...plain, headphones: true }, { surface: 'studio' }, 'headphones'],
      ['mobilityAid', makePalette({ mobilityAid: 'white-cane' }), { surface: 'studio' }, 'mobilityAid'],
      ['skinMarks', { ...plain, skinMarks: [{ id: 'scar' }] as never }, { surface: 'studio' }, 'skinMarks'],
      ['customBodyLayers', { ...plain, customBodyLayers: [{}] as never }, { surface: 'studio' }, 'customBodyLayers'],
      ['makeup-glam', plain, { surface: 'studio', makeup: { style: 'soft-glam' } }, 'makeup'],
      ['makeup-winged', plain, { surface: 'sprite', makeup: { eyelinerStyle: 'winged' } }, 'makeup'],
      ['nails-painted', { ...plain, fingernails: 'glossy-red' as never }, { surface: 'studio' }, 'nails'],
      ['bionics', makePalette({ leftArmSlot: 'bionic' }), { surface: 'studio' }, 'leftArmSlot'],
      ['horns', { ...plain, customAnatomy: { geneticHornStyle: 'curved' } }, { surface: 'studio' }, 'geneticHornStyle'],
      ['gills', { ...plain, customAnatomy: { geneticGills: true } }, { surface: 'studio' }, 'geneticGills'],
      ['biolum', { ...plain, customAnatomy: { bioluminescentVeinsPct: 20 } }, { surface: 'studio' }, 'bioluminescentVeins'],
      ['multi-arms', makePalette({ armPairs: 2 }), { surface: 'studio' }, 'armPairs'],
      ['spell-loop', plain, { surface: 'studio', animationState: { bodyLoop: 'cast-ward' } }, 'loop:cast-ward'],
      ['fluids', plain, { surface: 'studio', hasActiveFluids: true }, 'fluids'],
    ];
    for (const [label, pal, opts, expected] of cases) {
      const reasons = puppetUnsupportedFeatures(pal, opts);
      expect(
        reasons.some((r) => r.includes(expected)),
        label,
      ).toBe(true);
      expect(puppetDrawsCharacter(pal, opts), label).toBe(false);
    }

    // sprite surface enforces biped clothed human; studio allows kemonomimi/wings/tails/quadrupeds
    const kemono = makePalette({ speciesModel: 'kemonomimi', tailStyle: 'mammalian' });
    expect(puppetDrawsCharacter(kemono, { surface: 'studio' })).toBe(true);
    expect(puppetDrawsCharacter(kemono, { surface: 'sprite' })).toBe(false);
    expect(spriteUsesPuppet(plain, [{ pitchDeg: 0 }], { makeup: { style: 'soft-glam' } })).toBe(false);
  });
});

describe('Phase 7: outfit & illustration parity', () => {
  it('maps flat shader styles consistently across Studio 2D and sprite bake', () => {
    const cel = resolveArtStyle('soft-anime-cel').render;
    const anime = resolveArtStyle('semi-realistic-anime').render;
    const painter = resolveArtStyle('painterly-cozy').render;
    const illus = resolveArtStyle('semi-realistic-illustrated').render;
    expect(illustrationForFlatStyle('auto', cel)).toBe('ink');
    expect(illustrationForFlatStyle('auto', anime)).toBe('ink');
    expect(illustrationForFlatStyle('auto', painter)).toBe('paint');
    expect(illustrationForFlatStyle('auto', illus)).toBe('paper');
    expect(illustrationForFlatStyle('cel', cel)).toBe('cel');
    expect(illustrationForFlatStyle('pixel-art', cel)).toBe('pixel');
    expect(illustrationForFlatStyle('pixel-modern', cel)).toBe('pixel');
  });

  it('draws palette-matched silhouettes without explicit parts and preserves explicit Scene Studio ensembles', () => {
    const prevPath2D = (globalThis as Record<string, unknown>).Path2D;
    const prevDOMMatrix = (globalThis as Record<string, unknown>).DOMMatrix;
    const paths: string[] = [];
    class MockPath2D {
      constructor(public d = '') {
        paths.push(d);
      }
      addPath() {}
    }
    class MockDOMMatrix {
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
    (globalThis as Record<string, unknown>).Path2D = MockPath2D;
    (globalThis as Record<string, unknown>).DOMMatrix = prevDOMMatrix ?? MockDOMMatrix;

    const grad = { addColorStop: vi.fn() };
    const noop = vi.fn();
    const ctx = {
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
      transform: noop,
      createRadialGradient: () => grad,
      createLinearGradient: () => grad,
      globalAlpha: 1,
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'round',
      lineJoin: 'round',
    } as unknown as CanvasRenderingContext2D;

    try {
      const style = resolveArtStyle('soft-anime-cel');
      const runBody = (palette: ReturnType<typeof makePalette>, explicitParts?: typeof ensembles.Original) => {
        paths.length = 0;
        const frame = evaluateRig2DFrame({
          actorId: 'outfit',
          pose: BUILTIN_POSES['studio-stand']!,
          palette,
          stageWidth: 400,
          stageHeight: 400,
          yawDeg: 0,
        });
        const inst = illustrator(ctx, frame, palette, style, 'ink', false, undefined, explicitParts);
        inst.body();
        inst.arm('l');
        inst.leg('l');
        return paths.join(' ');
      };

      const blazerLapels = 'M-8 -2 L-11 6 -7 7 -9 10 0 22 -4 5Z';
      const teeData = runBody(makePalette({ topStyle: 'tee', bottomStyle: 'jeans' }));
      const jacketData = runBody(makePalette({ topStyle: 'jacket', bottomStyle: 'jeans' }));
      const explicitBlazerData = runBody(makePalette({ topStyle: 'tee', bottomStyle: 'jeans' }), ensembles.Original);
      const skirtData = runBody(makePalette({ topStyle: 'tee', bottomStyle: 'skirt' }));
      const hoodieData = runBody(makePalette({ topStyle: 'hoodie', bottomStyle: 'shorts' }));
      const dressData = runBody(makePalette({ topStyle: 'dress', bottomStyle: 'jeans' }));

      const zipJacketCollar = 'M-11 -4 L-6 4 0 5 6 4 11 -4 L7 -5 0 -1 -7 -5Z';
      expect(teeData).not.toContain(blazerLapels);
      expect(jacketData).toContain(zipJacketCollar);
      expect(jacketData).toContain('M0 5 V50');
      expect(jacketData).not.toContain(blazerLapels);
      expect(explicitBlazerData).toContain(blazerLapels);
      expect(skirtData).not.toContain(blazerLapels);
      expect(hoodieData).toContain('M-11 41 L-6 31 H6 L11 41'); // hoodie pocket
      expect(dressData).not.toContain(blazerLapels);
      // Skirt & dress produce distinct paths from trousers/tee (and bare legs omit fabric cuff folds).
      expect(skirtData).not.toEqual(teeData);
      expect(dressData).not.toEqual(teeData);
      expect(dressData).not.toEqual(skirtData);
    } finally {
      (globalThis as Record<string, unknown>).Path2D = prevPath2D;
      (globalThis as Record<string, unknown>).DOMMatrix = prevDOMMatrix;
    }
  });
});

describe('Phase 7: tall-character (118%) headroom', () => {
  it('expands worldHeightM for 118% height while keeping 100% contract intact', () => {
    const std = spriteLayout({
      name: 'Std',
      palette: makePalette({ heightPct: '100' }),
      style: resolveArtStyle('soft-anime-cel'),
      angleSet: 'studio',
      clip: 'idle',
      treatment: 'standard',
    });
    const tall = spriteLayout({
      name: 'Tall',
      palette: makePalette({ heightPct: '118' }),
      style: resolveArtStyle('soft-anime-cel'),
      angleSet: 'studio',
      clip: 'idle',
      treatment: 'standard',
    });
    const tallKemono = spriteLayout({
      name: 'TallKemono',
      palette: makePalette({ heightPct: '118', speciesModel: 'kemonomimi' }),
      style: resolveArtStyle('soft-anime-cel'),
      angleSet: 'studio',
      clip: 'idle',
      treatment: 'standard',
    });

    expect(std.pixelsPerMetre).toBeCloseTo(std.frameHeight / 2.4, 5);
    expect(tall.pixelsPerMetre).toBeLessThan(std.pixelsPerMetre);
    expect(tallKemono.pixelsPerMetre).toBeLessThan(tall.pixelsPerMetre);
  });

  it('computeRig2DFullFraming prevents top cropping in a 360px cell at 118% height', () => {
    const frame = evaluateRig2DFrame({
      actorId: 'tall',
      pose: BUILTIN_POSES['studio-stand']!,
      palette: makePalette({ heightPct: '118' }),
      stageWidth: 360,
      stageHeight: 360,
      groundY: 360 * 0.78,
      figureHeightPx: 360 * 0.68,
    });
    const fit = computeRig2DFullFraming(frame, 360, 360);
    const headTop = frame.joints.head.y - frame.headRadiusPx * 1.65;
    const screenHeadTop = 180 + (headTop - fit.cy) * fit.zoom;
    expect(screenHeadTop).toBeGreaterThanOrEqual(360 * 0.05);
  });
});

describe('Phase 7: FlatAnimeLineartPass overlay & ID exclusions', () => {
  it('excludes alpha-cutout overlays, fluid materials, and non-depth-writing translucent lenses while keeping opaque garments', () => {
    const geo = new THREE.BoxGeometry(1, 1, 1);

    const alphaCard = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, alphaTest: 0.14, opacity: 0.78 }));
    expect(hiddenFromIds(alphaCard)).toBe(true);

    const fluidMat = new THREE.ShaderMaterial();
    fluidMat.userData.isFluidMaterial = true;
    const fluidMesh = new THREE.Mesh(geo, fluidMat);
    expect(hiddenFromIds(fluidMesh)).toBe(true);

    const lensMesh = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ transparent: true, depthWrite: false, opacity: 0.79 }));
    expect(hiddenFromIds(lensMesh)).toBe(true);

    const nonStruct = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
    nonStruct.userData.isNonStructural = true;
    expect(hiddenFromIds(nonStruct)).toBe(true);

    const opaqueRim = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#222222' }));
    expect(hiddenFromIds(opaqueRim)).toBe(false);

    const sheerDepthGarment = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ transparent: true, depthWrite: true, opacity: 0.72 }));
    expect(hiddenFromIds(sheerDepthGarment)).toBe(false);

    geo.dispose();
  });
});

describe('Phase 10: semi-realistic-illustrated & comic-halftone 2D puppet regression guard', () => {
  it('removes legacy #ecb955 orange waist-band, sash, and elbow/knee/ear dots while keeping crisp ink outlines and halftone shadow', () => {
    const prevPath2D = (globalThis as Record<string, unknown>).Path2D;
    const prevDOMMatrix = (globalThis as Record<string, unknown>).DOMMatrix;
    class MockPath2D {
      constructor(public d = '') {}
      addPath() {}
    }
    class MockDOMMatrix {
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
    (globalThis as Record<string, unknown>).Path2D = MockPath2D;
    (globalThis as Record<string, unknown>).DOMMatrix = prevDOMMatrix ?? MockDOMMatrix;

    try {
      for (const styleId of ['semi-realistic-illustrated', 'comic-halftone'] as const) {
        const style = resolveArtStyle(styleId === 'comic-halftone' ? 'semi-realistic-illustrated' : styleId);
        for (const [label, palOverrides] of [
          ['tee+jeans', { topStyle: 'tee', bottomStyle: 'jeans', dressState: 'clothed' }],
          ['jacket+jeans', { topStyle: 'jacket', bottomStyle: 'jeans', dressState: 'clothed' }],
          ['hoodie+shorts', { topStyle: 'hoodie', bottomStyle: 'shorts', dressState: 'clothed' }],
          ['dress', { topStyle: 'dress', bottomStyle: 'jeans', dressState: 'clothed' }],
          ['skirt', { topStyle: 'tee', bottomStyle: 'skirt', dressState: 'clothed' }],
          ['basewear', { topStyle: 'tee', bottomStyle: 'jeans', dressState: 'basewear' }],
        ] as const) {
          const palette = rigPaletteFromVisualSpec(
            { topStyle: palOverrides.topStyle, bottomStyle: palOverrides.bottomStyle, shoeStyle: 'sneakers', hairStyle: 'wavy' },
            { actorId: `paper-${styleId}-${label}`, age: 26, dressState: palOverrides.dressState },
          );
          const frame = evaluateRig2DFrame({
            actorId: palette.actorId!,
            pose: BUILTIN_POSES['studio-stand']!,
            palette,
            stageWidth: 400,
            stageHeight: 400,
            yawDeg: 0,
          });
          const colors: string[] = [];
          const ellipses: Array<[number, number, number, number]> = [];
          let arcCount = 0;
          let strokedWithWidth = 0;
          let activeFill = '';
          let activeStroke = '';
          let activeWidth = 0;
          const grad = { addColorStop: vi.fn() };
          const noop = vi.fn();
          const ctx = {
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
            rect: noop,
            roundRect: noop,
            clip: noop,
            translate: noop,
            scale: noop,
            rotate: noop,
            transform: noop,
            createRadialGradient: () => grad,
            createLinearGradient: () => grad,
            arc: () => {
              arcCount++;
            },
            ellipse: (x: number, y: number, rx: number, ry: number) => {
              ellipses.push([x, y, rx, ry]);
            },
            fill: () => {
              if (typeof activeFill === 'string') colors.push(activeFill.toLowerCase());
            },
            stroke: () => {
              if (typeof activeStroke === 'string') colors.push(activeStroke.toLowerCase());
              if (activeWidth > 0) strokedWithWidth++;
            },
            globalAlpha: 1,
            lineCap: 'round',
            lineJoin: 'round',
            get fillStyle() {
              return activeFill;
            },
            set fillStyle(v: unknown) {
              activeFill = typeof v === 'string' ? v : '';
            },
            get strokeStyle() {
              return activeStroke;
            },
            set strokeStyle(v: unknown) {
              activeStroke = typeof v === 'string' ? v : '';
            },
            get lineWidth() {
              return activeWidth;
            },
            set lineWidth(v: number) {
              activeWidth = v;
            },
          } as unknown as CanvasRenderingContext2D;

          const inst = illustrator(ctx, frame, palette, style, 'paper', false);
          inst.backHair();
          inst.arm('l');
          inst.arm('r');
          inst.leg('l');
          inst.leg('r');
          inst.body();
          inst.head();

          expect(
            colors.some((c) => c.includes('ecb955')),
            `${styleId} ${label} must not emit #ecb955`,
          ).toBe(false);
          expect(strokedWithWidth, `${styleId} ${label} must keep graphic ink outlines`).toBeGreaterThan(0);
          expect(arcCount, `${styleId} ${label} must draw halftone shadow dots`).toBeGreaterThan(0);

          const joints = [frame.joints.lKnee, frame.joints.rKnee, frame.joints.lElbow, frame.joints.rElbow];
          for (const [ex, ey] of ellipses) {
            for (const jt of joints) {
              expect(Math.hypot(ex - jt.x, ey - jt.y), `${styleId} ${label} must not draw joint rivet dot`).toBeGreaterThan(0.5);
            }
          }
        }
      }
    } finally {
      (globalThis as Record<string, unknown>).Path2D = prevPath2D;
      (globalThis as Record<string, unknown>).DOMMatrix = prevDOMMatrix;
    }
  });
});
