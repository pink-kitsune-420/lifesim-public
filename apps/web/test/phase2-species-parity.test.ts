import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  effectiveCoatColor,
  listSpeciesEntries,
  resolveArtStyle,
  rigPaletteFromVisualSpec,
  speciesColorsByDefault,
  speciesPigmentFor,
  type SpeciesModelId,
} from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { computeRig2DFullFraming, evaluateRig2DFrame, puppetUnsupportedFeatures } from '../src/lib/rig2d';
import { useAdultEdition, render } from './port-test-utils';

useAdultEdition('test.phase2.species.parity');

describe('Phase 2 species parity & stability', () => {
  it('F-03: skips instanced mesh ink hull wrapping on skeleton so world bounds stay human-sized', () => {
    const pal = rigPaletteFromVisualSpec({ speciesModel: 'skeleton' }, { age: 24, dressState: 'uncensored' });
    const rig = buildProceduralAnimeRig(pal, resolveArtStyle('modern-anime-cel').render);
    try {
      rig.update(1 / 60, 0);
      rig.root.updateMatrixWorld(true);
      let hullFound = false;
      const box = new THREE.Box3();
      rig.root.traverseVisible((obj) => {
        if (obj.name === 'ink_hull:anatomy_skeleton') hullFound = true;
        if ((obj as THREE.Mesh).isMesh && !obj.userData?.isStageHelper) {
          box.expandByObject(obj);
        }
      });
      expect(hullFound).toBe(false);
      const size = box.getSize(new THREE.Vector3());
      expect(size.x).toBeLessThan(1.1);
      expect(size.z).toBeLessThan(0.8);
    } finally {
      rig.dispose();
    }
  });

  it('F-04: defaults skeleton to bare bones in adult uncensored view while keeping minors and basewear clothed', () => {
    const adultUnc = rigPaletteFromVisualSpec({ speciesModel: 'skeleton' }, { age: 24, dressState: 'uncensored' });
    expect(adultUnc.boneWardrobe).toBe('bones');
    const rigUnc = buildProceduralAnimeRig(adultUnc, render);
    try {
      rigUnc.update(1 / 60, 0);
      expect(rigUnc.root.getObjectByName('underwear_bottom')?.visible).toBe(false);
    } finally {
      rigUnc.dispose();
    }

    const adultBase = rigPaletteFromVisualSpec({ speciesModel: 'skeleton' }, { age: 24, dressState: 'basewear' });
    expect(adultBase.boneWardrobe).toBe('outfit');
    const minor = rigPaletteFromVisualSpec({ speciesModel: 'skeleton' }, { age: 16, dressState: 'uncensored' });
    expect(minor.dressState).toBe('basewear');
    expect(minor.boneWardrobe).toBe('outfit');
  });

  it('F-12: applies species-palette automatically for keepsSkinByDefault:false species while honoring match-skin', () => {
    for (const id of ['anthro-shark', 'anthro-frog', 'anthro-mouse', 'anthro-rat', 'anthro-raccoon', 'werewolf', 'bubblegum'] as const) {
      expect(speciesColorsByDefault(id), id).toBe(true);
      expect(effectiveCoatColor({ speciesModel: id }), id).toBe('species-palette');
      const pigment = speciesPigmentFor({ speciesModel: id });
      expect(pigment?.base, id).toMatch(/^#[0-9a-f]{6}$/i);
      const pal = rigPaletteFromVisualSpec({ speciesModel: id }, { age: 24, dressState: 'clothed' });
      expect(pal.skin.toLowerCase(), id).toBe(pigment!.base.toLowerCase());
      const override = rigPaletteFromVisualSpec({ speciesModel: id, coatColor: 'match-skin', skin: 'warm' }, { age: 24, dressState: 'clothed' });
      expect(override.speciesPigment, id).toBeUndefined();
    }
  });

  it('F-05: steers lamia-naga serpentine coil away from a partner positioned on its default curl side', () => {
    const pal = rigPaletteFromVisualSpec({ speciesModel: 'lamia-naga', glasses: 'none', earrings: 'none' }, { age: 24, dressState: 'uncensored' });
    const rig = buildProceduralAnimeRig(pal, render);
    try {
      rig.update(1 / 60, 0);
      rig.root.updateMatrixWorld(true);
      const coil5 = rig.root.getObjectByName('coil5')!;
      const defaultPos = new THREE.Vector3();
      coil5.getWorldPosition(defaultPos);

      // Place a partner collider on the default curl side (-X in actor-local coords)
      const colliderMat = new THREE.Matrix4().makeTranslation(defaultPos.x < 0 ? -0.45 : 0.45, 0.2, 0.0);
      rig.setSceneColliders!('test-partner', [
        {
          id: 'partner-hips',
          shape: { kind: 'capsule', radiusMm: 120, halfLengthMm: 220 },
          matrixWorld: colliderMat,
        },
      ]);
      rig.update(1 / 60, 0.5);
      rig.root.updateMatrixWorld(true);
      const steeredPos = new THREE.Vector3();
      coil5.getWorldPosition(steeredPos);
      // After adding a collider on the -X side, coil5 must curl toward +X away from it
      expect(steeredPos.x).toBeGreaterThan(0);
    } finally {
      rig.dispose();
    }
  });

  it('F-18: blends non-biped clothed waistband with upper garment instead of denim shorts bottom color', () => {
    const pal = rigPaletteFromVisualSpec(
      { speciesModel: 'centaur', outfitColor: 'crimson', bottomColor: 'navy', topStyle: 'tee' },
      { age: 24, dressState: 'clothed' },
    );
    const rig = buildProceduralAnimeRig(pal, render);
    try {
      const top = rig.root.getObjectByName('torso_clothing') as THREE.SkinnedMesh;
      const waist = rig.root.getObjectByName('underwear_bottom') as THREE.SkinnedMesh;
      expect(waist).toBeDefined();
      const topColor = (top.material as THREE.MeshStandardMaterial).color.getHexString();
      const waistColor = (waist.material as THREE.MeshStandardMaterial).color.getHexString();
      expect(waistColor).toBe(topColor);
    } finally {
      rig.dispose();
    }
  });

  it('F-18: reserves extra top headroom in 2D framing for mushroom caps and reports intrinsic 2D support', () => {
    const pal = rigPaletteFromVisualSpec({ speciesModel: 'mushroom', glasses: 'none', earrings: 'none' }, { age: 24, dressState: 'clothed' });
    const frame = evaluateRig2DFrame({
      actorId: 'mush',
      pose: { key: 'idle', label: 'Idle', hipY: 0, spineAngle: 0, armL: 0, armR: 0, legL: 0, legR: 0 } as never,
      palette: pal,
      stageWidth: 360,
      stageHeight: 420,
      centerX: 180,
      groundY: 360,
      figureHeightPx: 300,
    });
    const framing = computeRig2DFullFraming(frame, 360, 420);
    expect(framing.zoom).toBeLessThanOrEqual(1);
    const allIds = listSpeciesEntries().map((e) => e.id);
    const direct = allIds.filter((id) => {
      const p = rigPaletteFromVisualSpec(
        { speciesModel: id as SpeciesModelId, glasses: 'none', earrings: 'none' },
        { age: 24, dressState: 'clothed' },
      );
      return puppetUnsupportedFeatures(p, { surface: 'studio' }).length === 0;
    });
    expect(direct.length).toBeGreaterThanOrEqual(56);
  });

  it('polish: ghost emits zero floating head wisp meshes in 3D', () => {
    const pal = rigPaletteFromVisualSpec({ speciesModel: 'ghost', glasses: 'none', earrings: 'none' }, { age: 24, dressState: 'clothed' });
    const rig = buildProceduralAnimeRig(pal, render);
    try {
      const wisps: string[] = [];
      rig.root.traverse((obj) => {
        if (obj.name.startsWith('species_ghost_wisp_')) wisps.push(obj.name);
      });
      expect(wisps).toHaveLength(0);
    } finally {
      rig.dispose();
    }
  });

  it('polish: arachnid 2D silhouette rotates and changes projected coordinates across yaw angles', async () => {
    const { renderRig2DStage } = await import('../src/lib/rig2d');
    const style = resolveArtStyle('modern-anime-cel');
    const pal = rigPaletteFromVisualSpec(
      { speciesModel: 'human', lowerBody: 'arachnid', armPairs: '1', glasses: 'none', earrings: 'none' },
      { age: 24, dressState: 'clothed' },
    );
    const trace = (yawDeg: number) => {
      const calls: string[] = [];
      const ctx = new Proxy(
        {
          canvas: { width: 320, height: 320 },
          save() {},
          restore() {},
          translate() {},
          rotate() {},
          scale() {},
          setTransform() {},
          clearRect() {},
          fillRect() {},
          strokeRect() {},
          beginPath() {},
          closePath() {},
          clip() {},
          fill() {},
          stroke() {},
          moveTo(x: number, y: number) {
            calls.push(`m:${x.toFixed(1)},${y.toFixed(1)}`);
          },
          lineTo(x: number, y: number) {
            calls.push(`l:${x.toFixed(1)},${y.toFixed(1)}`);
          },
          quadraticCurveTo() {},
          bezierCurveTo() {},
          arc() {},
          ellipse(x: number, y: number, rx: number, ry: number) {
            calls.push(`e:${x.toFixed(1)},${y.toFixed(1)},${rx.toFixed(1)},${ry.toFixed(1)}`);
          },
          roundRect() {},
          rect() {},
          measureText: (t: string) => ({ width: t.length * 6 }),
          fillText() {},
          createLinearGradient: () => ({ addColorStop() {} }),
          createRadialGradient: () => ({ addColorStop() {} }),
          createPattern: () => null,
          getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
        },
        { get: (t, k) => (k in t ? (t as Record<string | symbol, unknown>)[k] : () => {}) },
      ) as unknown as CanvasRenderingContext2D;
      renderRig2DStage(ctx, {
        width: 320,
        height: 320,
        style,
        primary: {
          palette: pal,
          pose: { key: 'idle', label: 'Idle', hipY: 0, spineAngle: 0, armL: 0, armR: 0, legL: 0, legR: 0 } as never,
          actorAge: 24,
          yawDeg,
        },
      });
      return calls.join('|');
    };
    const front = trace(0);
    const side = trace(90);
    const back = trace(180);
    expect(front).not.toBe(side);
    expect(front).not.toBe(back);
    expect(side).not.toBe(back);

    // Verify posterior spider abdomen rotates behind the character's back (same side rule as quadruped-croup.ts -55 * yaw).
    const ellipses = (yawDeg: number) => {
      const es: Array<{ x: number; y: number; rx: number; ry: number }> = [];
      const ctx = new Proxy(
        {
          canvas: { width: 320, height: 320 },
          ellipse(x: number, y: number, rx: number, ry: number) {
            es.push({ x, y, rx, ry });
          },
          measureText: (t: string) => ({ width: t.length * 6 }),
          createLinearGradient: () => ({ addColorStop() {} }),
          createRadialGradient: () => ({ addColorStop() {} }),
          createPattern: () => null,
          getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
        },
        { get: (t, k) => (k in t ? (t as Record<string | symbol, unknown>)[k] : () => {}) },
      ) as unknown as CanvasRenderingContext2D;
      renderRig2DStage(ctx, {
        width: 320,
        height: 320,
        style,
        primary: {
          palette: pal,
          pose: { key: 'idle', label: 'Idle', hipY: 0, spineAngle: 0, armL: 0, armR: 0, legL: 0, legR: 0 } as never,
          actorAge: 24,
          yawDeg,
        },
      });
      return es;
    };
    const largestAbdomen = (yawDeg: number) =>
      ellipses(yawDeg).reduce((best, cur) => (cur.rx * cur.ry > best.rx * best.ry && cur.rx < 45 ? cur : best), { x: 0, y: 0, rx: 0, ry: 0 });
    // At yaw=+90 (facing right), posterior abdomen (lz = -34) must sit at negative X (behind back).
    // At yaw=-90 (facing left), posterior abdomen must sit at positive X (behind back).
    expect(largestAbdomen(90).x).toBeLessThan(0);
    expect(largestAbdomen(-90).x).toBeGreaterThan(0);
  });
});
