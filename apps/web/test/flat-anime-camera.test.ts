import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { artStylePresets, CHARACTER_FACE_OPTIONS, resolveArtStyle, rigPaletteFromVisualSpec, type RigPalette } from '@lifesim/bundled';
import {
  beginFlatAnimeScenePass,
  evaluateUniversalHuman,
  FLAT_2D_STYLE_OPTIONS,
  FLAT_ANIME_UNIFORMS,
  FlatAnimeLineartPass,
  patchMaterialForFlat2D,
  resolveEffectiveFlat2DStyle,
  resolveFlatAnimeStyleParams,
  resolveMorphWeights,
  resolveStyleProfile,
} from '../src/lib/rig3d';
import { buildHeadGeometry } from '../src/lib/rig3d/universal-human-data';
import {
  applyChibiProportionsTemporary,
  BakedSpriteCache,
  ORTHO_STANDOFF_M,
  orthoMetresPerPixel,
  quantizePixelArtData,
  renderFlatAnimeOverlay2D,
  syncOrthoCameraFromPerspective,
  zoomOrthoTowardCursor,
} from '../src/lib/rig2d';
import type { Rig3DInstance } from '../src/lib/rig3d/rig3d-types';

const TEST_PALETTE: RigPalette = {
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
  expression: 'flustered',
  exertionPct: 78,
  flushPct: 0.72,
  sweat: true,
  flowAura: true,
  age: 24,
  dressState: 'clothed',
  displayName: 'Test Actor',
};

function makeOverlayMockCtx(): { ctx: CanvasRenderingContext2D; counts: { strokes: number; fills: number; texts: string[] } } {
  const counts = { strokes: 0, fills: 0, texts: [] as string[] };
  const noop = vi.fn();
  const grad = { addColorStop: vi.fn() };
  const ctx = {
    save: noop,
    restore: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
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
    fill: () => {
      counts.fills++;
    },
    stroke: () => {
      counts.strokes++;
    },
    fillText: (text: string) => {
      counts.texts.push(text);
    },
    measureText: (text: string) => ({ width: text.length * 7 }),
    createRadialGradient: () => grad,
    createLinearGradient: () => grad,
    translate: noop,
    rotate: noop,
    scale: noop,
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'round',
    font: '12px sans-serif',
    textBaseline: 'middle',
  } as unknown as CanvasRenderingContext2D;
  return { ctx, counts };
}

describe('2.5D Flat-Anime Camera, Style Params & Baker Cache', () => {
  it('resolves style-native 2D/3D shader parameters across all art styles and all viewport shader options', () => {
    const celMixes = new Set<string>();
    for (const preset of artStylePresets()) {
      const profile = resolveStyleProfile(preset.render);
      const flat = resolveFlatAnimeStyleParams(preset.render, profile, 'cel');
      expect(flat.celMix).toBeGreaterThanOrEqual(0.2);
      expect(flat.celMix).toBeLessThanOrEqual(0.98);
      expect(flat.inkGain).toBeGreaterThanOrEqual(0.22);
      expect(flat.inkGain).toBeLessThanOrEqual(1.52);
      expect(flat.inkColor.startsWith('#')).toBe(true);
      expect(flat.backdrop.startsWith('#')).toBe(true);
      celMixes.add(`${preset.id}:${flat.celMix.toFixed(2)}`);
    }
    expect(celMixes.size).toBe(artStylePresets().length);

    expect(resolveEffectiveFlat2DStyle('auto', resolveStyleProfile(resolveArtStyle('soft-anime-cel').render))).toBe('drawn-anime');
    expect(resolveEffectiveFlat2DStyle('auto', resolveStyleProfile(resolveArtStyle('semi-realistic-anime').render))).toBe('drawn-anime');
    expect(resolveEffectiveFlat2DStyle('auto', resolveStyleProfile(resolveArtStyle('semi-realistic-illustrated').render))).toBe('comic-halftone');
    expect(resolveEffectiveFlat2DStyle('auto', resolveStyleProfile(resolveArtStyle('painterly-cozy').render))).toBe('watercolor');
    expect(resolveEffectiveFlat2DStyle('auto', resolveStyleProfile(resolveArtStyle('editorial-realism').render))).toBe('cel');
    expect(resolveEffectiveFlat2DStyle('pixel-modern', resolveStyleProfile(resolveArtStyle('painterly-cozy').render))).toBe('pixel-modern');

    const modern = resolveArtStyle('semi-realistic-anime');
    const modeParams = FLAT_2D_STYLE_OPTIONS.map((m) => resolveFlatAnimeStyleParams(modern.render, resolveStyleProfile(modern.render), m.id));
    expect(new Set(modeParams.map((p) => p.modeId)).size).toBe(6);
    expect(modeParams.find((p) => p.renderStyle === 'drawn-anime')!.faceFlatten).toBeGreaterThan(0.9);
    expect(modeParams.find((p) => p.renderStyle === 'comic-halftone')!.inkGain).toBeGreaterThan(1.2);
    expect(modeParams.find((p) => p.renderStyle === 'watercolor')!.celMix).toBeLessThan(0.45);
    expect(modeParams.find((p) => p.renderStyle === 'pixel-modern')!.inkGain).toBeLessThan(1.0);
  });

  it('drives distinct facial morph vectors per anime archetype while preserving eye size monotonicity', () => {
    const style = resolveArtStyle('semi-realistic-anime');
    const profile = resolveStyleProfile(style.render);
    const archetypes = CHARACTER_FACE_OPTIONS.faceArchetype.filter((a) => a.id !== 'auto');
    const vectors = archetypes.map((a) => {
      const pal = rigPaletteFromVisualSpec({ faceArchetype: a.id as never }, { actorId: 'arch-test' });
      return resolveMorphWeights(pal, style.render, profile);
    });
    expect(new Set(vectors.map((v) => `${v.eyes_height.toFixed(2)}:${v.cheekbones.toFixed(2)}:${v.chin_width.toFixed(2)}`)).size).toBe(
      archetypes.length,
    );

    const smallEye = resolveMorphWeights(
      rigPaletteFromVisualSpec({ faceArchetype: 'soft-moe', eyeSizePct: '85' }, { actorId: 'eye-test' }),
      style.render,
      profile,
    );
    const bigEye = resolveMorphWeights(
      rigPaletteFromVisualSpec({ faceArchetype: 'soft-moe', eyeSizePct: '118' }, { actorId: 'eye-test' }),
      style.render,
      profile,
    );
    expect(bigEye.eyes_size).toBeGreaterThan(smallEye.eyes_size!);
  });

  it.each(['retro', 'modern'] as const)('groups faint texture and preserves single-cell highlights in %s', (preset) => {
    const w = 11;
    const image = new Uint8ClampedArray(w * w * 4);
    for (let i = 0; i < w * w; i++) image.set([87, 87, 87, 255], i * 4);
    const center = 4 * (5 * w + 5);
    image.set([95, 95, 95, 255], center);
    image.set([255, 255, 255, 255], 4 * (2 * w + 2));
    image.set([0, 0, 0, 255], 4 * (8 * w + 8));
    quantizePixelArtData(image, w, w, { preset, hueShift: 0, levels: 14 });
    expect(image.slice(center, center + 4)).toEqual(image.slice(0, 4));
    expect(image[4 * (2 * w + 2)]).toBe(255);
    expect(image[4 * (8 * w + 8)]).toBe(0);
    const flat = new Uint8ClampedArray(w * w * 4);
    for (let i = 0; i < w * w; i++) flat.set([21, 25, 40, 255], i * 4);
    quantizePixelArtData(flat, w, w, { preset, hueShift: 1, ditherStrength: 0.8 });
    expect(new Set(new Uint32Array(flat.buffer)).size).toBe(1);
  });

  it('quantizes pixel art buffer cleanly for retro and modern (selective-outline) presets', () => {
    const w = 8;
    const h = 8;
    const buf = new Uint8ClampedArray(w * h * 4);
    for (let y = 2; y <= 5; y++) {
      for (let x = 2; x <= 5; x++) {
        const i = (y * w + x) * 4;
        buf[i] = 240;
        buf[i + 1] = 198;
        buf[i + 2] = 172;
        buf[i + 3] = 255;
      }
    }
    quantizePixelArtData(buf, w, h, { transparent: true, levels: 12 });
    const edgeIdx = (1 * w + 3) * 4;
    expect(buf[edgeIdx + 3]).toBe(255);
    expect(buf[edgeIdx]).toBeLessThan(40);
    expect(buf[edgeIdx + 1]).toBeLessThan(40);
    expect(buf[0 + 3]).toBe(0);

    // Modern Pixel Art: selective tinted outlines mirror adjacent pigment (warm skin vs cool indigo) and richer ramp
    const mw = 12;
    const mh = 8;
    const modBuf = new Uint8ClampedArray(mw * mh * 4);
    for (let y = 2; y <= 5; y++) {
      for (let x = 2; x <= 5; x++) {
        const i = (y * mw + x) * 4;
        modBuf[i] = 242;
        modBuf[i + 1] = 186;
        modBuf[i + 2] = 158;
        modBuf[i + 3] = 255;
      }
      for (let x = 7; x <= 10; x++) {
        const i = (y * mw + x) * 4;
        modBuf[i] = 74;
        modBuf[i + 1] = 86;
        modBuf[i + 2] = 172;
        modBuf[i + 3] = 255;
      }
    }
    quantizePixelArtData(modBuf, mw, mh, { preset: 'modern', transparent: true });
    const warmEdge = (1 * mw + 3) * 4;
    const coolEdge = (1 * mw + 8) * 4;
    expect(modBuf[warmEdge + 3]).toBe(255);
    expect(modBuf[coolEdge + 3]).toBe(255);
    expect(modBuf[warmEdge]).toBeGreaterThan(modBuf[coolEdge]!);
    expect(modBuf[coolEdge + 2]).toBeGreaterThan(modBuf[warmEdge + 2]!);

    // Smooth gradient preserves richer mid-tones in modern preset than retro preset
    const makeGrad = () => {
      const g = new Uint8ClampedArray(64 * 2 * 4);
      for (let x = 0; x < 64; x++) {
        for (let y = 0; y < 2; y++) {
          const i = (y * 64 + x) * 4;
          g[i] = Math.round((x / 63) * 240);
          g[i + 1] = Math.round((x / 63) * 190);
          g[i + 2] = Math.round((x / 63) * 170);
          g[i + 3] = 255;
        }
      }
      return g;
    };
    const retroGrad = makeGrad();
    const modernGrad = makeGrad();
    quantizePixelArtData(retroGrad, 64, 2, { preset: 'retro' });
    quantizePixelArtData(modernGrad, 64, 2, { preset: 'modern' });
    const uniqueColors = (arr: Uint8ClampedArray) => {
      const set = new Set<string>();
      for (let i = 0; i < arr.length; i += 4) set.add(`${arr[i]}:${arr[i + 1]}:${arr[i + 2]}`);
      return set.size;
    };
    expect(uniqueColors(modernGrad)).toBeGreaterThan(uniqueColors(retroGrad));
  });

  it('zeros inverted-hull outline mask around eyeball sockets and lateral corners while keeping outer head silhouette', () => {
    const preset = resolveArtStyle('semi-realistic-anime');
    const ev = evaluateUniversalHuman(TEST_PALETTE, preset.render, resolveStyleProfile(preset.render));
    const headGeo = buildHeadGeometry(ev);
    const pos = headGeo.getAttribute('position') as THREE.BufferAttribute;
    const mask = headGeo.getAttribute('aOutlineMask') as THREE.BufferAttribute;

    let eyeSocketVerts = 0;
    let farSilhouetteVerts = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const dL = Math.hypot(x - ev.eyeCenterL.x, y - ev.eyeCenterL.y, z - ev.eyeCenterL.z);
      const dR = Math.hypot(x - ev.eyeCenterR.x, y - ev.eyeCenterR.y, z - ev.eyeCenterR.z);
      if (Math.min(dL, dR) < 0.02 * ev.headSize) {
        eyeSocketVerts++;
        expect(mask.getX(i)).toBeLessThan(0.05);
      }
      if (z < ev.eyeCenterL.z - 0.065 * ev.headSize && y > ev.eyeCenterL.y - 0.02) {
        farSilhouetteVerts++;
        expect(mask.getX(i)).toBeGreaterThan(0.9);
      }
    }
    expect(eyeSocketVerts).toBeGreaterThan(10);
    expect(farSilhouetteVerts).toBeGreaterThan(20);
  });

  it('positions orthographic camera cleanly with 6 m standoff and exact pixel/zoom math', () => {
    const persp = new THREE.PerspectiveCamera(34, 4 / 3, 0.05, 30);
    const target = new THREE.Vector3(0, 0.92, 0);
    persp.position.set(0, 0.92, 3.8);
    persp.lookAt(target);
    const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 20);

    const res = syncOrthoCameraFromPerspective({
      orthoCam: ortho,
      perspCam: persp,
      target,
      dist: 3.8,
      aspect: 4 / 3,
      framingMode: 'auto',
      zoom: 1,
    });

    expect(ortho.position.distanceTo(target)).toBeCloseTo(ORTHO_STANDOFF_M, 5);
    expect(ortho.top - ortho.bottom).toBeCloseTo(res.worldHeight, 5);
    expect(ortho.right - ortho.left).toBeCloseTo(res.worldHeight * (4 / 3), 5);
    expect(orthoMetresPerPixel(ortho, 400)).toBeCloseTo(res.worldHeight / 400, 6);

    const zoomed = zoomOrthoTowardCursor({
      zoom: 1,
      factor: 2,
      worldHeight: res.worldHeight,
      aspect: 4 / 3,
      ndcX: 0.5,
      ndcY: -0.25,
    });
    expect(zoomed.zoom).toBeCloseTo(2, 5);
    expect(zoomed.dPanX).toBeGreaterThan(0);
    expect(zoomed.dPanY).toBeLessThan(0);
  });

  it('applies and restores temporary Chibi bone scaling without leaving leftover transform mutations', () => {
    const root = new THREE.Group();
    const hips = new THREE.Bone();
    hips.name = 'hips';
    hips.position.set(0, 0.96, 0);
    hips.scale.set(1, 1, 1);
    const head = new THREE.Bone();
    head.name = 'head';
    head.scale.set(1, 1, 1);
    hips.add(head);
    root.add(hips);

    const mockRig = {
      root,
      kind: 'procedural',
      applyPose: () => {},
      update: () => {},
      getJointWorldPositions: () => ({}),
      getBoundingMetrics: () => ({ minY: 0, maxY: 1.68, height: 1.68, centerY: 0.84 }),
      dispose: () => {},
    } as unknown as Rig3DInstance;

    const restore = applyChibiProportionsTemporary(mockRig);
    expect(head.scale.x).toBeGreaterThan(1.2);
    expect(hips.scale.y).toBeLessThan(0.9);
    expect(hips.position.y).toBeLessThan(0.9);

    restore();
    expect(head.scale.x).toBeCloseTo(1, 6);
    expect(head.scale.y).toBeCloseTo(1, 6);
    expect(hips.scale.y).toBeCloseTo(1, 6);
    expect(hips.position.y).toBeCloseTo(0.96, 6);
  });

  it('toggles flat-anime scene state and restores 3D uniforms and hidden outlines cleanly', () => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#121521');
    const sourceMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    sourceMesh.visible = true;
    const hiddenMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    hiddenMesh.visible = false;

    const visibleOutline = new THREE.Mesh(sourceMesh.geometry, new THREE.MeshBasicMaterial());
    visibleOutline.userData.isOutline = true;
    visibleOutline.userData.sourceMesh = sourceMesh;
    visibleOutline.visible = false;

    const stowedOutline = new THREE.Mesh(hiddenMesh.geometry, new THREE.MeshBasicMaterial());
    stowedOutline.userData.isOutline = true;
    stowedOutline.userData.sourceMesh = hiddenMesh;
    stowedOutline.visible = false;

    scene.add(sourceMesh, hiddenMesh, visibleOutline, stowedOutline);

    const mockRenderer = { toneMappingExposure: 0.78 } as unknown as THREE.WebGLRenderer;
    const hemi = new THREE.HemisphereLight('#dce6ff', '#4f3a30', 0.4);
    const key = new THREE.DirectionalLight('#fff0de', 1.25);

    const preset = resolveArtStyle('editorial-realism');
    const restore = beginFlatAnimeScenePass(
      scene,
      { renderer: mockRenderer, hemiLight: hemi, keyLight: key },
      preset.render,
      resolveStyleProfile(preset.render),
    );

    expect(FLAT_ANIME_UNIFORMS.uFlat2D.value).toBe(1);
    expect(visibleOutline.visible).toBe(true);
    expect(stowedOutline.visible).toBe(false);

    restore();
    expect(FLAT_ANIME_UNIFORMS.uFlat2D.value).toBe(0);
    expect(visibleOutline.visible).toBe(false);
    expect(stowedOutline.visible).toBe(false);
    expect(mockRenderer.toneMappingExposure).toBeCloseTo(0.78, 5);
  });

  it('enforces the <2 MB LRU byte budget in BakedSpriteCache', () => {
    const cache = new BakedSpriteCache<{ id: string }>(1000);
    expect(cache.set({ key: 'too-big', canvas: { id: 'x' }, width: 100, height: 100, bytes: 1200, joints2D: {} })).toBe(false);
    expect(cache.set({ key: 'a', canvas: { id: 'a' }, width: 10, height: 10, bytes: 450, joints2D: {} })).toBe(true);
    expect(cache.set({ key: 'b', canvas: { id: 'b' }, width: 10, height: 10, bytes: 450, joints2D: {} })).toBe(true);
    // Touch 'a' so 'b' becomes LRU
    expect(cache.get('a')?.canvas.id).toBe('a');
    expect(cache.set({ key: 'c', canvas: { id: 'c' }, width: 10, height: 10, bytes: 450, joints2D: {} })).toBe(true);
    expect(cache.totalBytes).toBeLessThanOrEqual(1000);
    expect(cache.has('a')).toBe(true);
    expect(cache.has('b')).toBe(false);
    expect(cache.has('c')).toBe(true);
  });

  it('draws joint-locked blush/sweat/sparkles, VN nameplate and skeleton on the 2D overlay', () => {
    const { ctx, counts } = makeOverlayMockCtx();
    renderFlatAnimeOverlay2D(ctx, {
      width: 360,
      height: 520,
      palette: TEST_PALETTE,
      joints2D: {
        head: { x: 180, y: 120, visible: true },
        neck: { x: 180, y: 165, visible: true },
        nose: { x: 180, y: 128, visible: true },
        lEye: { x: 194, y: 116, visible: true },
        rEye: { x: 166, y: 116, visible: true },
        lShoulder: { x: 205, y: 175, visible: true },
        rShoulder: { x: 155, y: 175, visible: true },
        lHip: { x: 195, y: 270, visible: true },
        rHip: { x: 165, y: 270, visible: true },
        lKnee: { x: 195, y: 360, visible: true },
        rKnee: { x: 165, y: 360, visible: true },
        lAnkle: { x: 196, y: 450, visible: true },
        rAnkle: { x: 164, y: 450, visible: true },
      },
      elapsedSeconds: 1.2,
      yawDeg: 0,
      framingMode: 'vn-portrait',
      showVitalsFx: true,
      showSkeleton: true,
      playerLabel: 'Kitsune',
    });

    expect(counts.fills).toBeGreaterThan(4);
    expect(counts.strokes).toBeGreaterThan(10);
    expect(counts.texts).toContain('Kitsune');
  });

  it('idempotently patches standalone PBR materials for flat-2D mode and safely falls back in headless lineart pass', () => {
    const stdMat = new THREE.MeshStandardMaterial({ color: '#f0b89c' });
    const prevCompile = vi.fn();
    stdMat.onBeforeCompile = prevCompile;

    patchMaterialForFlat2D(stdMat);
    expect(stdMat.userData.flat2DPatched).toBe(true);
    const firstHook = stdMat.onBeforeCompile;
    patchMaterialForFlat2D(stdMat);
    expect(stdMat.onBeforeCompile).toBe(firstHook);

    const mockShader = {
      uniforms: {} as Record<string, unknown>,
      fragmentShader: '#include <common>\nvoid main(){#include <tonemapping_fragment>}',
    } as THREE.WebGLProgramParametersWithUniforms;
    stdMat.onBeforeCompile(mockShader, {} as THREE.WebGLRenderer);
    expect(prevCompile).toHaveBeenCalledTimes(1);
    expect(mockShader.uniforms.uFlat2D).toBe(FLAT_ANIME_UNIFORMS.uFlat2D);
    expect(mockShader.fragmentShader).toContain('FLAT2D_PBR_CEL_BLOCK');

    // Non-PBR materials are ignored cleanly
    const basicMat = new THREE.MeshBasicMaterial();
    patchMaterialForFlat2D(basicMat);
    expect(basicMat.userData.flat2DPatched).toBeUndefined();

    // Lineart pass falls back to direct render on non-WebGL2/mock renderers and disposes cleanly
    const lineart = new FlatAnimeLineartPass();
    const fallbackRender = vi.fn();
    const mockRenderer = {
      capabilities: { isWebGL2: false },
      getDrawingBufferSize: (out: THREE.Vector2) => out.set(800, 600),
      render: fallbackRender,
    } as unknown as THREE.WebGLRenderer;
    const mockScene = new THREE.Scene();
    const mockCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 20);
    lineart.render(mockRenderer, mockScene, mockCam, { inkColor: new THREE.Color('#2c1b2e'), inkGain: 1 });
    expect(fallbackRender).toHaveBeenCalledWith(mockScene, mockCam);
    lineart.dispose();
  });
});
