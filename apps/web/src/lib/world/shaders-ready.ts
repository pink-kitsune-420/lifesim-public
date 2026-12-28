import type * as THREE from 'three';

/** Longer than this and it may as well be drawn. */
const PATIENCE_MS = 4000;
type Ready = { isReady?: () => boolean };

/**
 * Has the graphics card get the shaders ready for something not drawn before, and waits without holding up the picture.
 * three's own `compileAsync` asks after the material, which others may have had drawn differently, or thrown away, by then.
 */
export async function shadersReady(renderer: THREE.WebGLRenderer, what: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene): Promise<void> {
  const had = new Set<unknown>(renderer.info.programs);
  renderer.compile(what, camera, scene);
  let waiting = ((renderer.info.programs ?? []) as Ready[]).filter((p) => !had.has(p));
  const until = performance.now() + PATIENCE_MS;
  while (waiting.length && performance.now() < until) {
    await new Promise((go) => setTimeout(go, 20));
    waiting = waiting.filter((p) => p.isReady && !p.isReady());
  }
}
