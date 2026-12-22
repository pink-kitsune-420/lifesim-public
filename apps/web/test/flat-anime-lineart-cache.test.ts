import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { FlatAnimeLineartPass } from '../src/lib/rig3d/flat-anime-lineart';

function createMockRenderer() {
  const target = { width: 320, height: 240 };
  const renderer = {
    capabilities: { isWebGL2: true },
    getDrawingBufferSize: (v: THREE.Vector2) => v.set(target.width, target.height),
    getRenderTarget: () => null,
    setRenderTarget: vi.fn(),
    setClearColor: vi.fn(),
    getClearColor: (c: THREE.Color) => c.set(0x000000),
    getClearAlpha: () => 1,
    getPixelRatio: () => 1,
    clear: vi.fn(),
    render: vi.fn(),
    autoClear: true,
  } as unknown as THREE.WebGLRenderer;
  return { renderer, target };
}

describe('FlatAnimeLineartPass ID-pass cache', () => {
  it('reuses normalRT on exact camera + version match and invalidates on version, camera, or size changes', () => {
    const pass = new FlatAnimeLineartPass();
    const { renderer, target } = createMockRenderer();
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(35, 320 / 240, 0.1, 20);
    cam.position.set(0, 1, 3);
    cam.lookAt(0, 1, 0);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();

    const opts = (idCacheVersion?: number) => ({
      inkColor: new THREE.Color('#231928'),
      inkGain: 1,
      lineArt: 1,
      innerPx: 1.5,
      idCacheVersion,
    });

    // First call populates the ID target.
    pass.overlay(renderer, scene, cam, opts(10));
    expect(pass.idPassCount).toBe(1);

    // Exact same camera + version reuses the ID target (0 additional part-ID renders).
    pass.overlay(renderer, scene, cam, opts(10));
    expect(pass.idPassCount).toBe(1);

    // Bumping idCacheVersion (pose/animation/rig change) invalidates and re-renders.
    pass.overlay(renderer, scene, cam, opts(11));
    expect(pass.idPassCount).toBe(2);

    // Tiny camera move invalidates and re-renders.
    cam.position.x = 0.01;
    cam.updateMatrixWorld();
    pass.overlay(renderer, scene, cam, opts(11));
    expect(pass.idPassCount).toBe(3);

    // Viewport resize invalidates and re-renders.
    target.width = 400;
    pass.overlay(renderer, scene, cam, opts(11));
    expect(pass.idPassCount).toBe(4);

    // Explicit invalidateIdCache() forces a fresh render.
    pass.invalidateIdCache();
    pass.overlay(renderer, scene, cam, opts(11));
    expect(pass.idPassCount).toBe(5);

    // Omitting idCacheVersion never caches.
    pass.overlay(renderer, scene, cam, opts(undefined));
    expect(pass.idPassCount).toBe(6);
    pass.overlay(renderer, scene, cam, opts(undefined));
    expect(pass.idPassCount).toBe(7);

    pass.dispose();
  });
});
