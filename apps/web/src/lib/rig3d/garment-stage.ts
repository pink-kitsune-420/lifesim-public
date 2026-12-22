import * as T from 'three';
import { applyCharacterToneMapping } from './tone-mapping';
import { measure } from '../studio/profile';
import type { RigPalette } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from './procedural-anime-rig';
import type { Rig3DInstance } from './rig3d-types';

/** Own each viewer's actors and GPU resources. Paint can be called again
 * on resize without sampling a new pose or advancing the simulation. */
export function createGarmentStage(canvas: HTMLCanvasElement, palettes: RigPalette[], render: Parameters<typeof buildProceduralAnimeRig>[1]) {
  const scene = new T.Scene();
  const rigs: Rig3DInstance[] = [];
  const resources = new Set<{ dispose: () => void }>();
  function own<U extends { dispose: () => void }>(v: U) {
    resources.add(v);
    return v;
  }
  let renderer: T.WebGLRenderer | undefined;
  function dispose(releaseContext = false) {
    for (const rig of rigs.splice(0)) rig.dispose();
    for (const value of resources) value.dispose();
    resources.clear();
    scene.clear();
    renderer?.dispose();
    if (releaseContext) renderer?.forceContextLoss();
    renderer = undefined;
  }
  try {
    // Resolve in the compositor like the editors. A multisampled default
    // framebuffer can dominate a software WebGL frame even at 510 × 301.
    renderer = new T.WebGLRenderer({ canvas, alpha: false, antialias: false });
    renderer.outputColorSpace = T.SRGBColorSpace;
    applyCharacterToneMapping(renderer, 0.85);
    scene.background = new T.Color('#161f30');
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 20);
    const light = new T.DirectionalLight('#fff3df', 1.65);
    light.position.set(1, 3, 4);
    const rim = new T.DirectionalLight('#b7dfff', 1.3);
    rim.position.set(-3, 2, -2);
    scene.add(light, rim, new T.HemisphereLight('#eef6ff', '#928683', 1.18));
    for (const pal of palettes) {
      const rig = buildProceduralAnimeRig({ ...pal, dressState: 'clothed' }, render);
      rigs.push(rig);
      scene.add(rig.root);
    }
    const head = rigs.length ? Math.max(...rigs.map((r) => r.getJointWorldPositions().head!.y)) + 0.23 : 0;
    let w = 0,
      h = 0;
    function paint(vertical = head * 0.45, horizontal = 0.865, prepare?: (camera: T.OrthographicCamera) => void) {
      if (!renderer || renderer.getContext().isContextLost()) throw Error('Viewer unavailable');
      const width = canvas.clientWidth,
        height = canvas.clientHeight;
      if (!width || !height) throw Error('Viewer hidden');
      if (width !== w || height !== h) {
        w = width;
        h = height;
        // Four shaded samples per CSS pixel, including on 1× desktops.
        // Update the backing store once and leave layout and picking alone.
        renderer.setDrawingBufferSize(w, h, 2);
      }
      const ratio = w / h,
        span = Math.max(vertical, horizontal / ratio);
      if (camera.top !== span || camera.right !== span * ratio) {
        camera.left = -span * ratio;
        camera.right = span * ratio;
        camera.top = span;
        camera.bottom = -span;
        camera.updateProjectionMatrix();
      }

      prepare?.(camera);
      const finish = measure('garment render submission');
      renderer.render(scene, camera);
      finish();
    }
    return { scene, camera, head, own, rigs, paint, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
