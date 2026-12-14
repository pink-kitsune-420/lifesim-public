import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { artStylePresets, resolveArtStyle, type RigPalette } from '@lifesim/bundled';
import { beginFlatAnimeScenePass, FLAT_ANIME_UNIFORMS, resolveFlatAnimeStyleParams, resolveStyleProfile } from '../src/lib/rig3d';
import {
  applyChibiProportionsTemporary,
  BakedSpriteCache,
  ORTHO_STANDOFF_M,
  orthoMetresPerPixel,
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
  it('resolves clean flat-anime shading parameters across every built-in and custom art style', () => {
    for (const preset of artStylePresets()) {
      const profile = resolveStyleProfile(preset.render);
      const flat = resolveFlatAnimeStyleParams(preset.render, profile);
      expect(flat.celMix).toBeGreaterThanOrEqual(0.62);
      expect(flat.celMix).toBeLessThanOrEqual(0.98);
      expect(flat.inkGain).toBeGreaterThanOrEqual(0.7);
      expect(flat.inkGain).toBeLessThanOrEqual(1.38);
      expect(flat.inkColor.startsWith('#')).toBe(true);
      expect(flat.backdrop.startsWith('#')).toBe(true);
    }

    const photo = resolveArtStyle('editorial-realism');
    const customFlat = resolveFlatAnimeStyleParams(
      { ...photo.render, cel: true, line: 1.1, warmth: 0.35, lineColor: '#301d28' },
      resolveStyleProfile(photo.render),
    );
    expect(customFlat.celMix).toBeGreaterThan(0.7);
    expect(customFlat.inkColor).toBe('#301d28');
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
});
