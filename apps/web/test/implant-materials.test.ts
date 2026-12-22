import { fingertip } from '../src/lib/rig3d/finger-pad';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  BONE_MATERIALS,
  BONE_REGIONS,
  boneMaterialsOf,
  rigPaletteFromVisualSpec,
  visualSpecFromCharacter,
  type BoneMaterials,
} from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { characterRegistry, project, applyPatch } from '../src/lib/studio/character';

describe('independent bone and skin materials', () => {
  it('preserves regional selections in the Studio document and saved visual look', () => {
    const look = {
      boneMaterial: 'titanium',
      boneSkull: 'ceramic',
      boneRFemur: 'gold',
      boneLRadius: 'steel',
      boneLUlna: 'bone',
      surfaceMedium: 'silicone',
    } as const;
    const empty = { look: {}, fields: {}, traits: {} };
    const patch = project(characterRegistry([]), { ...empty, look });
    const saved = applyPatch(empty, patch);
    expect(saved.look).toMatchObject(look);
    const spec = visualSpecFromCharacter({ id: 'test', flags: { visualLook: JSON.parse(JSON.stringify(saved.look)) } });
    expect(spec).toMatchObject(look);
    expect(rigPaletteFromVisualSpec(spec, { age: 24, dressState: 'clothed' })).toMatchObject(look);
    expect(boneMaterialsOf({ boneMaterial: 'invalid', boneLHand: 'inherit', boneSkull: 'constructor' })).toEqual({});
    expect(boneMaterialsOf({})).toEqual({});
  });
  it('batches all regions by chosen finish without changing attachment counts', () => {
    const values: BoneMaterials = {};
    const keys = Object.keys(BONE_REGIONS) as (keyof typeof BONE_REGIONS)[];
    keys.forEach((key, i) => (values[key] = BONE_MATERIALS[i % BONE_MATERIALS.length]!.id));
    for (const speciesModel of ['human', 'skeleton'] as const) {
      const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel, ...values }, { age: 24, dressState: 'clothed' }));
      try {
        rig.setDebugOverlay!({ anatomyLayer: 'skeleton' });
        rig.setInspectionVisibility!({ xray: true });
        rig.update(0.02, 0.1);
        const seen = new Set<string>();
        // Match every new distal link separately so none can mask a
        // missing legacy attachment in the original 344-segment budget.
        const distal = new Map<string, { center: THREE.Vector3; material: string }>();
        const skin = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
        for (const side of ['l', 'r'])
          for (const digit of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
            const bone = rig.root.getObjectByName(side + digit + '2') as THREE.Bone;
            const center = bone.localToWorld(fingertip(bone, skin).multiplyScalar(0.5));
            distal.set(bone.name, { center, material: 'study_' + values[side === 'l' ? 'boneLHand' : 'boneRHand'] });
          }
        expect(distal.size).toBe(10);
        const matrix = new THREE.Matrix4(),
          position = new THREE.Vector3();
        const checked = new Set<THREE.BufferGeometry>();
        // Check the two new femoral necks separately from all legacy links.
        const necks = new Set<string>();
        let count = 0,
          total = 0;
        rig.root.traverse((obj) => {
          if (!(obj instanceof THREE.InstancedMesh) || !obj.name.startsWith('anatomy_skeleton')) return;
          if (!checked.has(obj.geometry)) {
            checked.add(obj.geometry);
            const actual = obj.geometry as THREE.LatheGeometry;
            const original = new THREE.LatheGeometry(actual.parameters.points, actual.parameters.segments);
            try {
              const pos = original.getAttribute('position');
              const indices = original.index!;
              const expected: number[] = [];
              for (let i = 0; i < indices.count; i += 3) {
                const face = [indices.getX(i), indices.getX(i + 1), indices.getX(i + 2)];
                const [a, b, c] = face.map((j) => new THREE.Vector3().fromBufferAttribute(pos, j));
                const triangle = new THREE.Triangle(a, b, c);
                if (!triangle.getArea()) continue;
                const normal = triangle.getNormal(new THREE.Vector3());
                const centre = triangle.getMidpoint(new THREE.Vector3());
                expect(normal.dot(centre.setY(0))).toBeGreaterThan(0);
                expected.push(...face);
              }
              expect(expected).toHaveLength(126 * 3);
              expect(Array.from(actual.index!.array)).toEqual(expected);
              for (const key of ['position', 'normal', 'uv']) expect(actual.getAttribute(key).array).toEqual(original.getAttribute(key).array);
            } finally {
              original.dispose();
            }
          }
          total += obj.count;
          for (let i = 0; i < obj.count; ++i) {
            obj.getMatrixAt(i, matrix);
            expect(matrix.determinant()).toBeGreaterThan(0);
            position.setFromMatrixPosition(matrix).applyMatrix4(obj.matrixWorld);
            const link = [...distal].find(([, entry]) => entry.center.distanceTo(position) < 0.00001);
            if (!link) {
              let neck = false;
              for (const side of ['l', 'r']) {
                const thigh = rig.root.getObjectByName(side + 'Thigh')!;
                const local = thigh.worldToLocal(position.clone());
                if (Math.abs(local.z) > 0.00001 || Math.abs(local.y + 0.0105) > 0.002) continue;
                if (Math.abs(local.x * (side === 'l' ? 1 : -1) - 0.0135) > 0.003) continue;
                expect(obj.material.name).toBe('study_' + values[side === 'l' ? 'boneLFemur' : 'boneRFemur']);
                expect(necks.has(side)).toBe(false);
                necks.add(side);
                neck = true;
              }
              if (!neck) count++;
              continue;
            }
            expect(obj.material.name).toBe(link[1].material);
            distal.delete(link[0]);
          }
          expect(obj.instanceMatrix.array.every(Number.isFinite)).toBe(true);
          for (const key of obj.userData.regions as (keyof typeof BONE_REGIONS)[]) {
            expect(obj.material.name).toBe('study_' + values[key]);
            seen.add(key);
          }
        });
        expect([...seen].sort()).toEqual([...keys].sort());
        expect(count).toBe(344);
        expect([...distal.keys()]).toEqual([]);
        expect([...necks].sort()).toEqual(['l', 'r']);
        expect(total).toBe(356);
        expect((rig.root.getObjectByName('cranial_vault') as THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>).material.name).toBe(
          'study_' + values.boneSkull,
        );
      } finally {
        rig.dispose();
      }
    }
  });
});

it('preserves the slime body plan and inspection layers under an opaque skin', () => {
  for (const surfaceMedium of ['auto', 'translucent-gel', 'skin', 'silicone', 'titanium', 'carbon'] as const) {
    const gel = surfaceMedium === 'auto' || surfaceMedium === 'translucent-gel';
    const pal = rigPaletteFromVisualSpec({ speciesModel: 'slime-gelatinous', surfaceMedium }, { age: 24, dressState: 'clothed' });
    const rig = buildProceduralAnimeRig(pal);
    try {
      rig.update(1 / 60, 0);
      expect(rig.getTopologyMetrics!().isGelatinous).toBe(true);
      const core = rig.root.getObjectByName('organ_heart')!;
      expect(core.visible).toBe(gel);
      for (const name of ['head_skin', 'torso_skin']) {
        const mesh = rig.root.getObjectByName(name) as THREE.Mesh;
        const material = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
        expect(material.transparent).toBe(gel);
        expect(material.depthWrite).toBe(!gel);
        expect(material.opacity).toBe(gel ? 0.72 : 1);
      }
      rig.setInspectionVisibility!({ xray: true });
      expect(core.visible).toBe(true);
      rig.setInspectionVisibility!({ xray: false });
      expect(core.visible).toBe(gel);
    } finally {
      rig.dispose();
    }
  }
});
