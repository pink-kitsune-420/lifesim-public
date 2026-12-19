import { expect, it } from 'vitest';
import * as THREE from 'three';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';

it('rests the reclined seat and heels on the same local plane through playback and pause', () => {
  for (const [heightPct, rate, styledProportions] of [
    ['82', 30, false],
    ['100', 60, false],
    ['118', 90, false],
    // A fuller anime seat rests on triangles painted only to the soft glutes.
    ['82', 30, true],
  ] as const) {
    const rig = buildProceduralAnimeRig(
      rigPaletteFromVisualSpec({ heightPct, bottomStyle: 'jeans', topStyle: 'tee' }, { actorId: 'reclined', age: 24, dressState: 'clothed' }),
      resolveArtStyle('soft-anime-cel').render,
      { styledProportions },
    );
    try {
      const hip = rig.root.getObjectByName('hips')!;
      rig.root.position.set(0.32, 0.14, -0.26);
      rig.root.rotation.y = 0.73;
      rig.root.scale.setScalar(1.17);
      const v = new THREE.Vector3();
      function plane(name: string) {
        const m = rig.root.getObjectByName(name) as THREE.SkinnedMesh;
        const relative = rig.root.matrixWorld.clone().invert().multiply(m.matrixWorld);
        let low = Infinity;
        for (const i of new Set(m.geometry.index!.array)) low = Math.min(low, m.getVertexPosition(i, v).applyMatrix4(relative).y);
        return low;
      }
      const dt = 1 / rate;
      let elapsed = 0,
        prior = 0,
        peak = 0;
      for (const bodyLoop of ['idle', 'lying-reclined', 'idle'] as const) {
        rig.setAnimationState?.({ bodyLoop, localFloor: true });
        rig.setPlayback?.({ paused: false });
        for (let k = 0; k < rate; k++) {
          rig.update(dt, (elapsed += dt));
          if (prior) peak = Math.max(peak, Math.abs(hip.position.y - prior));
          prior = hip.position.y;
        }
        if (bodyLoop === 'lying-reclined') {
          for (const paused of [false, true]) {
            rig.setPlayback?.({ paused });
            rig.update(paused ? 0 : dt, elapsed);
            expect(Math.abs(plane('pelvis_bottoms'))).toBeLessThan(0.002);
            expect(Math.abs(plane('shoes'))).toBeLessThan(0.002);
          }
        }
      }
      expect(peak).toBeLessThan(4 / rate);
      expect(hip.position.y).toBeGreaterThan(0.65);
    } finally {
      rig.dispose();
    }
  }
}, 30000);
