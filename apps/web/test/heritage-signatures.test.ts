import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { createGhostStage } from '../src/lib/rig3d/ghost-stage';

const render = resolveArtStyle('soft-anime-cel').render;
const rigFor = (spec: Record<string, string>) => buildProceduralAnimeRig(rigPaletteFromVisualSpec(spec, { age: 24, dressState: 'clothed' }), render);
// The skin material is shared by the head and body meshes.
const skinHeritage = (rig: ReturnType<typeof rigFor>) => {
  let found: THREE.Vector4 | undefined;
  rig.root.traverse((o) => {
    const mats = (o as THREE.Mesh).material;
    for (const m of [mats].flat()) if (m?.userData?.heritage) found = m.userData.heritage as THREE.Vector4;
  });
  return found;
};

describe('heritage signatures', () => {
  it('undead, plant, fungus and vampire skins carry their signature; humans and elves do not', () => {
    for (const [speciesModel, kind] of [
      ['zombie', 1],
      ['ghoul', 1],
      ['plantfolk', 2],
      ['dryad', 2],
      ['mushroom', 3],
      ['vampire', 4],
    ] as const) {
      const rig = rigFor({ speciesModel });
      try {
        const h = skinHeritage(rig);
        expect(h?.x, speciesModel).toBe(kind);
        expect(h!.y).toBeGreaterThan(0.5);
        // The face line sits on the head, above the hips.
        expect(h!.z).toBeGreaterThan(rig.getJointWorldPositions().neck!.y - 0.25);
      } finally {
        rig.dispose();
      }
    }
    for (const speciesModel of ['human', 'elf']) {
      const rig = rigFor({ speciesModel });
      try {
        expect(skinHeritage(rig), speciesModel).toBeUndefined();
      } finally {
        rig.dispose();
      }
    }
  });
});

describe('ghost below the waist', () => {
  // A renderer stand-in that records what the composite pass is given.
  const draw = (ghostTouch: string) => {
    const rig = rigFor({ speciesModel: 'ghost', ghostTouch });
    const scene = new THREE.Scene();
    scene.add(rig.root);
    const camera = new THREE.PerspectiveCamera(35, 2, 0.1, 50);
    camera.position.set(0, 1, 5);
    camera.lookAt(0, 1, 0);
    const seen: { fade: number; hip: THREE.Vector2; foot: THREE.Vector2 }[] = [];
    const renderer = {
      info: { autoReset: true, reset() {} },
      getDrawingBufferSize: (v: THREE.Vector2) => v.set(400, 200),
      getRenderTarget: () => null,
      getClearColor: (c: THREE.Color) => c,
      getClearAlpha: () => 1,
      setRenderTarget() {},
      setClearColor() {},
      render(target: THREE.Scene) {
        for (const quad of target.children.filter((o) => o.name === 'ghost_silhouette') as THREE.Mesh[]) {
          const u = (quad.material as THREE.ShaderMaterial).uniforms;
          seen.push({ fade: u.fade!.value, hip: u.hipUv!.value.clone(), foot: u.footUv!.value.clone() });
        }
      },
    };
    const stage = createGhostStage();
    try {
      rig.update(1 / 60, 0);
      scene.updateMatrixWorld(true);
      stage.draw(renderer as unknown as THREE.WebGLRenderer, scene, camera, [rig.root]);
    } finally {
      stage.dispose?.();
      rig.dispose();
    }
    return seen;
  };

  it('a ghost trails away from the hips down to the feet, on screen', () => {
    const [frame] = draw('phase');
    expect(frame!.fade).toBe(1);
    expect(frame!.hip.y).toBeGreaterThan(frame!.foot.y + 0.1);
    expect(Math.abs(frame!.hip.x - frame!.foot.x)).toBeLessThan(0.1);
  });

  it('a materialized ghost has its legs', () => {
    expect(draw('solid')[0]!.fade).toBe(0);
  });
});
