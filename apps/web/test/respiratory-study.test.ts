import { getUniversalHumanAsset } from '../src/lib/rig3d/universal-human-data';
import { expect, it } from 'vitest';
import * as THREE from 'three';
import { BUILTIN_POSES, rigPaletteFromVisualSpec, visualSpecFromCharacter } from '@lifesim/bundled';
import { buildProceduralAnimeRig, createInspectionController } from '../src/lib/rig3d';
import { abdominalPlan, createExchangeModel, respiratoryPlan } from '../src/lib/rig3d/respiration';
import { lungGeometry } from '../src/lib/rig3d/respiratory-mesh';
import { characterRegistry, project, applyPatch } from '../src/lib/studio/character';

it('preserves independent organ overrides across saved characters and respects legacy selections', () => {
  const look = {
    lungType: 'bionic',
    pumpType: 'cyber',
    abdominalType: 'enhanced',
    exchangeModel: 'dynamic',
    internalOrganOverride: 'radiator-lungs',
  };
  const empty = { look: {}, fields: {}, traits: {} };
  const saved = applyPatch(empty, project(characterRegistry([]), { ...empty, look }));
  const spec = visualSpecFromCharacter({ id: 'organ-test', flags: { visualLook: JSON.parse(JSON.stringify(saved.look)) } });
  const pal = rigPaletteFromVisualSpec(spec, { age: 24, dressState: 'clothed' });
  expect(pal).toMatchObject(look);
  expect(respiratoryPlan(pal)).toEqual({ exchange: 'bionic', pump: 'cyber', medium: 'blood', dynamic: true });
  expect(abdominalPlan(pal)).toBe('enhanced');
  expect(respiratoryPlan({ internalOrganOverride: 'radiator-lungs' }).medium).toBe('coolant');
  expect(respiratoryPlan({}).dynamic).toBe(false);
});

it('keeps dynamic exchange independent of frame rate with gradual recovery', () => {
  const run = (fps: number, lungType: string) => {
    const model = createExchangeModel();
    const plan = respiratoryPlan({ lungType, exchangeModel: 'dynamic' });
    const step = (effort: number) => model(plan, 1 / fps, effort ? 12 : 22, effort ? 0.7 : 1.2, effort);
    for (let i = 1; i < 5 * fps; i++) step(1);
    const low = step(1);
    expect(model(plan, 0, 14, 1, 0)).toEqual(low);
    for (let i = 1; i < 6 * fps; i++) step(0);
    return { low, after: step(0) };
  };
  const a = run(30, 'biological'),
    b = run(120, 'biological');
  expect(a.low.oxygen).toBeCloseTo(b.low.oxygen, 7);
  expect(a.low.load).toBeGreaterThan(a.after.load);
  expect(a.low.oxygen).toBeLessThan(a.after.oxygen);
  expect(a.after.oxygen).toBeLessThan(98.5);
  expect(run(60, 'augmented').low.oxygen).toBeGreaterThan(a.low.oxygen);
  const r = run(60, 'radiator');
  expect(r.low.heat).toBeGreaterThan(r.after.heat);
});

it('keeps exchange surfaces nondegenerate with consistent normals', () => {
  for (const k of ['biological', 'bionic', 'radiator', 'augmented', 'branchial', 'foliar'] as const)
    for (const side of [-1, 1]) {
      const g = lungGeometry(k, side, 0.82, 1.18);
      const p = g.getAttribute('position'),
        n = g.getAttribute('normal'),
        idx = g.getIndex()!;
      let reversed = 0,
        min = Infinity;
      for (let j = 0; j < idx.count; j += 3) {
        const v = (offset: number, attr = p) => new THREE.Vector3().fromBufferAttribute(attr, idx.getX(j + offset));
        const cross = v(1)
          .sub(v(0))
          .cross(v(2).sub(v(0)));
        min = Math.min(min, cross.length());
        if (cross.dot(v(0, n).add(v(1, n)).add(v(2, n))) <= 0) reversed++;
      }
      expect(min, k).toBeGreaterThan(1e-12);
      expect(reversed, k + ' ' + side).toBe(0);
      g.dispose();
    }
});

it('synchronizes breathing, X-ray contents and inspection material restoration', () => {
  for (const speciesModel of ['human', 'synthetic-android', 'jelly', 'ghost', 'skeleton', 'plantfolk', 'merfolk'] as const) {
    const pal = rigPaletteFromVisualSpec({ speciesModel, exchangeModel: 'dynamic' }, { age: 24, dressState: 'clothed' });
    const rig = buildProceduralAnimeRig(pal);
    try {
      const plan = respiratoryPlan(pal);
      rig.setAnimationState!({ breathing: { rateBpm: 24, depth: 1, exertionPct: 40 } });
      expect(rig.root.getObjectByName('organ_digestive_tract')).toBeUndefined();
      rig.setInspectionVisibility!({ xray: true });
      rig.update(1 / 60, 0.43);
      const c = rig.getAnatomyTelemetry!()!.circulatory;
      expect(c.respiratory).toEqual(plan);
      const lung = rig.root.getObjectByName('organ_lung_L');
      if (plan.exchange === 'none' || plan.exchange === 'diffuse') {
        expect(lung).toBeUndefined();
        expect(c.respirationRateBpm).toBe(0);
      } else {
        expect(lung?.visible).toBe(true);
        expect(lung?.userData.variant).toBe(plan.exchange);
        expect(c.respirationRateBpm).toBe(24);
        const wave = -Math.cos(c.respirationPhase * 2 * Math.PI) * 1.26;
        expect(lung!.scale.x).toBeCloseTo(1 + wave * (plan.exchange === 'radiator' ? 0.012 : 0.05), 5);
      }
      const route = rig.root.getObjectByName('organ_digestive_tract') as THREE.Mesh | undefined;
      if (abdominalPlan(pal) === 'none') expect(route).toBeUndefined();
      else {
        expect(route?.visible).toBe(true);
        expect(route!.geometry.getAttribute('position').array.every(Number.isFinite)).toBe(true);
        expect(rig.root.getObjectByName('organ_kidney_R')!.visible).toBe(true);
        expect(rig.root.getObjectByName('organ_stomach')!.visible).toBe(false);
      }
      rig.setInspectionVisibility!({ xray: false });
      if (route) expect(route.visible).toBe(false);
      if (speciesModel === 'human') {
        const inspect = createInspectionController(rig.root);
        const outline = (rig.root.getObjectByName('head_skin_outline') as THREE.Mesh).material;
        const m = (Array.isArray(outline) ? outline[0] : outline) as THREE.ShaderMaterial;
        inspect.setSettings({ xray: true, xrayOpacity: 0.17 });
        expect(m.uniforms.uOutlineOpacity!.value).toBe(0.17);
        inspect.setSettings({ xray: false });
        expect(m.uniforms.uOutlineOpacity!.value).toBe(1);
        inspect.dispose();
      }
    } finally {
      rig.dispose();
    }
  }
}, 30000);

it('keeps the filters and pelvic organs inside the posed body across contrasting proportions', () => {
  const ray = new THREE.Ray();
  const point = new THREE.Vector3();
  const skinA = new THREE.Vector3(),
    skinB = new THREE.Vector3(),
    skinC = new THREE.Vector3();
  for (const [speciesModel, heightPct, buildPct] of [
    ['human', 100, 100],
    ['synthetic-android', 118, 76],
    ['gnome', 82, 132],
    ['dwarf', 82, 132],
  ] as const) {
    const pal = rigPaletteFromVisualSpec(
      { speciesModel, heightPct: String(heightPct), buildPct: String(buildPct) },
      { age: 24, dressState: 'clothed' },
    );
    const rig = buildProceduralAnimeRig(pal);
    try {
      rig.setInspectionVisibility!({ xray: true });
      const skin = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
      for (const pose of ['studio-stand', 'squat-deep'] as const) {
        rig.applyPose(BUILTIN_POSES[pose]!);
        for (let i = 1; i <= 4; i++) rig.update(1 / 60, i / 60);
        rig.root.updateMatrixWorld(true);
        skin.skeleton.update();
        // Clothing can suppress rendered skin faces. Use the full underlying surface.
        const skinPoints = Array.from({ length: skin.geometry.getAttribute('position').count }, (_, i) =>
          skin.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(skin.matrixWorld),
        );
        const tris = getUniversalHumanAsset().torsoTris;
        for (const name of ['kidney_R', 'kidney_L', 'bladder', 'digestive_tract']) {
          const mesh = rig.root.getObjectByName('organ_' + name) as THREE.Mesh;
          const g = mesh.geometry;
          const verts = Array.from({ length: g.getAttribute('position').count }, (_, i) =>
            mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld),
          );
          const bounds = new THREE.Box3().setFromPoints(verts);
          const face = new THREE.Triangle(skinA, skinB, skinC);
          const ix = g.getIndex()!;
          for (let t = 0; t < tris.length; t += 3) {
            face.set(skinPoints[tris[t]!]!, skinPoints[tris[t + 1]!]!, skinPoints[tris[t + 2]!]!);
            if (!bounds.intersectsTriangle(face)) continue;
            const box = new THREE.Box3().setFromPoints([skinA, skinB, skinC]);
            for (let j = 0; j < ix.count; j++) {
              const a = verts[ix.getX(j)]!;
              const b = verts[ix.getX(j % 3 === 2 ? j - 2 : j + 1)]!;
              if (Math.min(a.y, b.y) > box.max.y || Math.max(a.y, b.y) < box.min.y) continue;
              ray.origin.copy(a);
              ray.direction.subVectors(b, a).normalize();
              if (ray.intersectTriangle(skinA, skinB, skinC, false, point) && point.distanceToSquared(a) < b.distanceToSquared(a)) {
                throw new Error(`${speciesModel} ${pose} ${name} edge ${j} crosses skin triangle ${t / 3}`);
              }
            }
          }
        }
      }
    } finally {
      rig.dispose();
    }
  }
}, 30000);
