import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  FANTASY_SPECIES,
  SPECIES_PIGMENTS,
  visualSpecFromCharacter,
  CHARACTER_SPECIES_OPTIONS,
  resolveArtStyle,
  rigPaletteFromVisualSpec,
  type CoatColorId,
  type SpeciesModelId,
} from '@lifesim/bundled';
import { buildProceduralAnimeRig, resolveBodyPlanDescriptor, positionCameraForRig } from '../src/lib/rig3d';

describe('species & anthro character models', () => {
  it('restores species coats separately from skin and body plan for every Studio species', () => {
    expect(Object.keys(SPECIES_PIGMENTS).sort()).toEqual(CHARACTER_SPECIES_OPTIONS.speciesModel.map((o) => o.id).sort());
    for (const speciesModel of Object.keys(SPECIES_PIGMENTS) as SpeciesModelId[]) {
      const pigment = SPECIES_PIGMENTS[speciesModel];
      const palette = (coatColor: CoatColorId) => {
        const saved = { speciesModel, coatColor };
        const spec = visualSpecFromCharacter({ id: 'look', flags: { visualLook: saved } });
        expect(spec).toMatchObject(saved);
        return rigPaletteFromVisualSpec(spec, { age: 24, dressState: 'basewear' });
      };
      const full = palette('species-palette');
      const original = palette('match-skin');
      const markings = palette('species-markings');
      expect(full.skin).toBe(pigment.base);
      expect(full.speciesPigment).toEqual(pigment);
      expect(original.speciesPigment).toBeUndefined();
      expect(markings.skin).toBe(original.skin);
      expect(markings.speciesPigment).toEqual(pigment);
      expect(resolveBodyPlanDescriptor(full)).toEqual(resolveBodyPlanDescriptor(original));
    }
  });

  it('mounts and disposes all registered anatomy-neutral species models with finite geometry and coat palette sync', () => {
    const render = resolveArtStyle('semi-realistic-anime').render;
    const coatMap: Partial<Record<SpeciesModelId, CoatColorId>> = {
      'anthro-canine': 'silver-wolf',
      'anthro-feline': 'golden-tabby',
      'anthro-equine': 'chestnut-bay',
      dragonkin: 'emerald-scale',
      'anthro-lagomorph': 'snow-white',
    };
    const countNodes = (root: THREE.Object3D, prefix: string) => {
      let n = 0;
      root.traverse((o) => {
        if (o.name.startsWith(prefix)) n++;
      });
      return n;
    };

    for (const opt of CHARACTER_SPECIES_OPTIONS.speciesModel) {
      const speciesModel = opt.id as SpeciesModelId;
      const coatColor = coatMap[speciesModel] ?? 'match-skin';
      const pal = rigPaletteFromVisualSpec(
        { speciesModel, coatColor, legStance: 'digitigrade', shoeLayer: 'removed' },
        { actorId: `species-${speciesModel}`, age: 24, dressState: 'basewear' },
      );
      if (coatColor !== 'match-skin') {
        const expectedSwatch = CHARACTER_SPECIES_OPTIONS.coatColor.find((c) => c.id === coatColor)?.swatch;
        expect(pal.skin).toBe(expectedSwatch);
      }
      const rig = buildProceduralAnimeRig(pal, render);
      try {
        rig.update(1 / 60, 0.25);
        const headCount = countNodes(rig.root, 'species_');
        if (speciesModel === 'human') {
          expect(countNodes(rig.root, 'species_muzzle_')).toBe(0);
          expect(countNodes(rig.root, 'species_tail_')).toBe(0);
        } else {
          expect(headCount).toBeGreaterThan(0);
          rig.root.traverse((obj) => {
            if (obj instanceof THREE.Mesh && obj.name.startsWith('species_')) {
              const pos = obj.geometry.getAttribute('position');
              for (let i = 0; i < pos.count; i++) {
                expect(Number.isFinite(pos.getX(i))).toBe(true);
                expect(Number.isFinite(pos.getY(i))).toBe(true);
                expect(Number.isFinite(pos.getZ(i))).toBe(true);
              }
            }
          });
        }
      } finally {
        rig.dispose();
      }
    }
  });
});

describe('species loft topology', () => {
  it.each(['anthro-equine', 'anthro-canine', 'anthro-feline', 'dragonkin', 'centaur', 'harpy-avian', 'merfolk', 'arachne-insectoid'] as const)(
    'keeps %s surfaces finite with outward closed skins and continuous tail joints',
    (speciesModel) => {
      const rig = buildProceduralAnimeRig(
        rigPaletteFromVisualSpec({ speciesModel }, { age: 24, dressState: 'clothed' }),
        resolveArtStyle('soft-anime-cel').render,
      );
      try {
        const tail = rig.root.getObjectByName('species_tail_mesh_0') as THREE.SkinnedMesh | undefined;
        if (speciesModel !== 'merfolk' && speciesModel !== 'arachne-insectoid') {
          expect(tail?.isSkinnedMesh).toBe(true);
          expect(rig.root.getObjectByName('species_tail_mesh_1')).toBeUndefined();
        }
        for (const time of [0, 0.48, 1.1, 2.3, 3.6]) {
          rig.update(1 / 30, time);
          rig.root.updateMatrixWorld(true);
          rig.root.traverseVisible((mesh) => {
            if (!(mesh instanceof THREE.Mesh) || (!mesh.name.startsWith('species_') && !mesh.parent?.name.startsWith('species_'))) return;
            if (time && mesh !== tail) return;
            const geometry = mesh.geometry;
            const indices = geometry.getIndex()?.array;
            if (!indices) return;
            const points = Array.from({ length: geometry.attributes.position.count }, (_, i) => mesh.getVertexPosition(i, new THREE.Vector3()));
            const edges = new Map<number, number>();
            let minArea = Infinity,
              volume = 0;
            const n = new THREE.Vector3(),
              d = new THREE.Vector3();
            for (let i = 0; i < indices.length; i += 3) {
              const a = points[indices[i]]!,
                b = points[indices[i + 1]]!,
                c = points[indices[i + 2]]!;
              n.subVectors(b, a).cross(d.subVectors(c, a));
              minArea = Math.min(minArea, n.lengthSq());
              volume += a.dot(n);
              for (let j = 0; j < 3; j++) {
                const u = indices[i + j],
                  v = indices[i + ((j + 1) % 3)];
                const key = Math.min(u, v) * points.length + Math.max(u, v);
                edges.set(key, (edges.get(key) ?? 0) + 1);
              }
            }
            expect(minArea, mesh.name).toBeGreaterThan(1e-20);
            const closed = Array.from(edges.values()).every((count) => count === 2);
            if (mesh === tail || mesh.name.startsWith('species_muzzle_') || mesh.name.startsWith('species_wing_'))
              expect(closed, mesh.name).toBe(true);
            if (closed) expect(volume, mesh.name).toBeGreaterThan(0);
          });
        }
      } finally {
        rig.dispose();
      }
    },
  );
});

it('keeps each species forefoot on the toe hinge with the intended digits and a finite sole through motion', () => {
  const render = resolveArtStyle('soft-anime-cel').render;
  for (const [speciesModel, part, digits] of [
    ['anthro-canine', 'paw_accent', 4],
    ['anthro-equine', 'hoof_accent', 0],
    ['anthro-avian', 'talon_foot', 3],
  ] as const) {
    const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel }, { age: 24, dressState: 'clothed' }), render);
    try {
      const feet: THREE.Object3D[] = [];
      rig.root.traverseVisible((m) => {
        if (m.name === 'species_' + part) feet.push(m);
      });
      expect(feet).toHaveLength(2);
      for (const foot of feet) {
        expect(foot.parent?.name).toMatch(/^[lr]Toe$/);
        expect(foot.children.filter((c) => c.name.startsWith('species_digit_'))).toHaveLength(digits);
        const sole = foot.children[0] as THREE.Mesh;
        sole.geometry.computeBoundingBox();
        expect(sole.geometry.boundingBox!.min.y).toBeLessThan(-0.01);
        expect(sole.geometry.boundingBox!.max.z).toBeGreaterThan(0.015);
      }
      for (let i = 0; i < 25; i++) {
        rig.update(1 / 30, i / 30);
        rig.root.updateMatrixWorld(true);
        for (const foot of feet) {
          const delta = foot.getWorldPosition(new THREE.Vector3()).distanceTo(foot.parent!.getWorldPosition(new THREE.Vector3()));
          expect(delta).toBeCloseTo(foot.position.length(), 5);
        }
      }
    } finally {
      rig.dispose();
    }
  }
});

describe('expanded species profiles', () => {
  it('retains explicit face, tail and body overrides across the saved-look path', () => {
    const ids = CHARACTER_SPECIES_OPTIONS.speciesModel.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [speciesModel, defaults] of Object.entries(FANTASY_SPECIES)) {
      expect(ids).toContain(speciesModel);
      const saved = { speciesModel, tailStyle: defaults.tail, headMorph: defaults.head };
      const look = visualSpecFromCharacter({ id: 'look', flags: { visualLook: saved } });
      expect(look).toMatchObject(saved);
      const custom = { ...look, tailStyle: 'none' as const, headMorph: 'human', lowerBody: 'serpentine' };
      const pal = rigPaletteFromVisualSpec(custom, { age: 25, dressState: 'clothed' });
      expect(resolveBodyPlanDescriptor(pal)).toMatchObject({ speciesId: speciesModel, lowerBody: 'serpentine', headMorph: 'human' });
    }
  });

  it.each(Object.entries(FANTASY_SPECIES))('mounts %s features with automatic framing and both body frames', (id, defaults) => {
    const render = resolveArtStyle('soft-anime-cel').render;
    for (const bodyFrame of ['feminine', 'masculine'] as const) {
      const pal = rigPaletteFromVisualSpec({ speciesModel: id as SpeciesModelId }, { age: 25, bodyFrame, dressState: 'clothed' });
      const rig = buildProceduralAnimeRig(pal, render);
      try {
        rig.update(1 / 60, 0.1);
        rig.root.updateMatrixWorld(true);
        const plan = rig.getBodyPlan!();
        expect(plan.headMorph).toBe(defaults.head);
        expect(plan.wingPairs).toBe(defaults.wings);
        expect(plan.lowerBody).toBe(defaults.legs);
        const features = rig.root.getObjectByName('species_head_' + defaults.head)!;
        expect(features.children.length).toBeGreaterThan(0);
        const tail = rig.root.getObjectByName('species_tail_mesh_0');
        expect(Boolean(tail)).toBe(defaults.tail !== 'none');
        if (id === 'anthro-shark') expect(rig.root.getObjectByName('species_shark_dorsal')).toBeDefined();
        for (const aspect of [0.65, 1.4]) {
          const camera = new THREE.PerspectiveCamera(34, aspect, 0.01, 20);
          positionCameraForRig(camera, rig, 'face', -0.5);
          camera.updateMatrixWorld(true);
          let extent = 0;
          features.traverseVisible((m) => {
            if (!(m instanceof THREE.Mesh)) return;
            const p = m.geometry.getAttribute('position');
            const point = new THREE.Vector3();
            for (let i = 0; i < p.count; i++) {
              point.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).project(camera);
              extent = Math.max(extent, Math.abs(point.x), Math.abs(point.y));
            }
          });
          // Ghost omits floating head flame wisps in favor of translucent spectral shading (Phase 2).
          if (id !== 'ghost') expect(extent).toBeGreaterThan(0);
          expect(extent).toBeLessThan(1);
        }
      } finally {
        rig.dispose();
      }
    }
  });
});

it.each(['anthro-equine', 'anthro-canine', 'fox', 'wolf', 'dog'] as const)(
  'keeps the %s tail behind the knees with a moving tip as the torso turns',
  (speciesModel) => {
    const rig = buildProceduralAnimeRig(
      rigPaletteFromVisualSpec({ speciesModel }, { age: 24, dressState: 'clothed' }),
      resolveArtStyle('soft-anime-cel').render,
    );
    try {
      const mesh = rig.root.getObjectByName('species_tail_mesh_0') as THREE.SkinnedMesh;
      const uv = mesh.geometry.getAttribute('uv');
      const v = new THREE.Vector3();
      const dock = rig.root.getObjectByName('tail0')!;
      const sway: number[] = [];
      rig.setAnimationState!({ bodyLoop: 'all-fours' });
      for (let i = 0; i < 40; i++) {
        rig.update(1 / 30, i / 30);
        rig.root.updateMatrixWorld(true);
        const tip = new THREE.Vector3();
        let count = 0;
        for (let j = 0; j < uv.count; j++) {
          if (uv.getY(j) < 0.99) continue;
          tip.add(mesh.getVertexPosition(j, v).applyMatrix4(mesh.matrixWorld));
          count++;
        }
        expect(count).toBeGreaterThan(0);
        tip.divideScalar(count);
        expect(tip.y).toBeGreaterThan(0.1);
        tip.sub(dock.getWorldPosition(v));
        // Phase 3 lifted equine tail drape so the tail arches clearly behind and above the perineum (F-08).
        expect(tip.z).toBeLessThan(speciesModel === 'anthro-equine' ? -0.1 : -0.2);
        if (speciesModel === 'anthro-equine') expect(tip.y).toBeLessThan(0.6);
        sway.push(tip.x);
      }
      expect(Math.max(...sway) - Math.min(...sway)).toBeGreaterThan(0.02);
    } finally {
      rig.dispose();
    }
  },
);

it.each([
  ['centaur', 'species_centaur_equine_barrel'],
  ['arachne-insectoid', 'species_arachne_abdomen'],
] as const)('frames the rear body of %s without moving the camera inside it', (speciesModel, mesh) => {
  const pal = rigPaletteFromVisualSpec({ speciesModel }, { age: 24, dressState: 'basewear' });
  const rig = buildProceduralAnimeRig(pal, resolveArtStyle('soft-anime-cel').render);
  try {
    const body = rig.root.getObjectByName(mesh) as THREE.Mesh;
    for (const aspect of [0.6, 1.5]) {
      const camera = new THREE.PerspectiveCamera(34, aspect, 0.005, 60);
      for (const preset of ['rear', 'lower'] as const) {
        const yaw = preset === 'rear' ? -0.48 : Math.PI;
        const target = positionCameraForRig(camera, rig, preset, yaw);
        const distance = camera.position.distanceTo(target);
        const p = new THREE.Vector3();
        let extent = 0;
        const pos = body.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          p.fromBufferAttribute(pos, i).applyMatrix4(body.matrixWorld).project(camera);
          extent = Math.max(extent, Math.abs(p.x), Math.abs(p.y), Math.abs(p.z));
        }
        expect(extent).toBeLessThan(1);
        positionCameraForRig(camera, rig, preset, yaw, 0.06, 2);
        expect(camera.position.distanceTo(target)).toBeCloseTo(distance / 2);
      }
    }
  } finally {
    rig.dispose();
  }
});

it('keeps the aquatic loft closed and responsive to swim intensity with stable mark addresses', () => {
  const rig = buildProceduralAnimeRig(
    rigPaletteFromVisualSpec({ speciesModel: 'merfolk', coatColor: 'species-palette' }, { age: 24, dressState: 'clothed' }),
  );
  try {
    const mesh = rig.root.getObjectByName('species_merfolk_fin_0') as THREE.SkinnedMesh;
    const indices = mesh.geometry.index!.array;
    expect(indices.length).toBe(1952 * 3);
    const directed = new Set<string>();
    for (let i = 0; i < indices.length; i += 3)
      for (let k = 0; k < 3; k++) {
        const a = indices[i + k],
          b = indices[i + ((k + 1) % 3)];
        if (!directed.delete(b + ',' + a)) directed.add(a + ',' + b);
      }
    expect(directed.size).toBe(0);
    const amplitudes: number[] = [];
    for (const motionIntensity of [0.45, 1.25]) {
      rig.setAnimationState!({ bodyLoop: 'aquatic-swim', motionIntensity });
      let max = 0;
      for (let i = 0; i <= 60; i++) {
        rig.update(1 / 30, i / 30);
        const fin = rig.root.getObjectByName('fin4')!;
        max = Math.max(max, Math.abs(fin.rotation.x));
        if (i % 6) continue;
        const points = Array.from({ length: mesh.geometry.attributes.position.count }, (_, j) => mesh.getVertexPosition(j, new THREE.Vector3()));
        const normal = new THREE.Vector3(),
          delta = new THREE.Vector3();
        let volume = 0,
          min = Infinity;
        for (let f = 0; f < indices.length; f += 3) {
          const a = points[indices[f]!]!,
            b = points[indices[f + 1]!]!,
            c = points[indices[f + 2]!]!;
          normal.subVectors(b, a).cross(delta.subVectors(c, a));
          volume += a.dot(normal);
          min = Math.min(min, normal.lengthSq());
        }
        expect(volume).toBeGreaterThan(0);
        expect(min).toBeGreaterThan(1e-14);
      }
      amplitudes.push(max);
    }
    expect(amplitudes[1]!).toBeGreaterThan(1.6 * amplitudes[0]!);
  } finally {
    rig.dispose();
  }
});
