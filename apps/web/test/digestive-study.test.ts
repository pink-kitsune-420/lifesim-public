import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BUILTIN_POSES, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';

describe('digestive inspection', () => {
  for (const speciesModel of ['human', 'gnome', 'synthetic-android'] as const) {
    it('opens and restores the terminal fan for ' + speciesModel, () => {
      const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel }, { age: 24, dressState: 'clothed' }));
      const get = (name: string) => rig.root.getObjectByName(name) as THREE.Mesh;
      const tick = () => {
        for (let j = 0; j < 3; j++) rig.update(0.05, j * 0.05);
        rig.root.updateMatrixWorld(true);
      };
      try {
        expect(get('digestive_study')).toBeUndefined();
        const mouth = rig.getInspectionPort!('mouth')!;
        const original = mouth.getMetrics().lengthMm;
        rig.setInspectionVisibility!({ interiorPortId: 'mouth' });
        tick();
        const throat = get('pharynx_throat').geometry;
        const normalCount = throat.drawRange.count;
        rig.setInspectionVisibility!({ interiorPortId: 'digestive-study' });
        const path = rig.getInspectionPort!('digestive-study')!;
        for (const pitch of [0, 25, -25]) {
          rig.setAnimationState!({ bodyLoop: 'idle', bodyParts: { headPitch: pitch, spinePitch: pitch } });
          tick();
          const mesh = get('digestive_study');
          expect(mesh.visible).toBe(true);
          const first = mesh.geometry.getAttribute('position');
          const source = throat.getAttribute('position');
          const radial = (normalCount - throat.drawRange.count) / 3;
          expect(radial).toBeGreaterThan(8);
          for (let i = 0; i < radial; i++) {
            const v = new THREE.Vector3().fromBufferAttribute(first, i);
            const w = new THREE.Vector3().fromBufferAttribute(source, source.count - 2 - radial + i);
            expect(v.distanceTo(w)).toBeLessThan(1e-7);
          }
          expect(path.canalLengthMm()).toBeGreaterThan(mouth.canalLengthMm() * 3);
          expect(path.passive).toBe(true);
          expect(path.getContacts()).toHaveLength(0);
          const end = mesh.localToWorld(new THREE.Vector3().fromBufferAttribute(first, first.count - 1));
          expect(path.centerAt(1).distanceTo(end)).toBeLessThan(1e-6);
          expect(mouth.getMetrics().lengthMm).toBeCloseTo(original);
          for (let i = 1; i <= 128; i++) {
            const f = path.frameAt(i / 128);
            expect(f.axis.length()).toBeCloseTo(1);
            expect(f.right.dot(f.axis)).toBeCloseTo(0);
          }
        }
        rig.setInspectionVisibility!({ interiorPortId: 'mouth' });
        tick();
        expect(get('digestive_study').visible).toBe(false);
        expect(throat.drawRange.count).toBe(normalCount);
      } finally {
        rig.dispose();
      }
    });
  }
});

it('keeps scope and X-ray geometry synchronized across filling and recovery', () => {
  const pal = rigPaletteFromVisualSpec({ speciesModel: 'gnome', heightPct: '82', buildPct: '132' }, { age: 24, dressState: 'clothed' });
  const rig = buildProceduralAnimeRig(pal);
  try {
    rig.update(1 / 60, 0.1);
    const snapshot = (scope: boolean) => {
      rig.setInspectionVisibility!(scope ? { interiorPortId: 'digestive-study' } : { xray: true, interiorPortId: null });
      const mesh = rig.root.getObjectByName(scope ? 'digestive_study' : 'organ_digestive_tract') as THREE.Mesh;
      expect(mesh.visible).toBe(true);
      return mesh.geometry.getAttribute('position').array.slice();
    };
    const distance = (a: ArrayLike<number>, b: ArrayLike<number>) => {
      expect(a.length).toBe(b.length);
      let max = 0;
      for (let i = 0; i < a.length; i++) max = Math.max(max, Math.abs(a[i]! - b[i]!));
      return max;
    };
    const rest = rig.getOrganFillState!();
    const initial = snapshot(false);
    for (const field of ['bladderFill01', 'stomachFill01', 'bowelFill01'] as const) {
      rig.setOrganFillState!({ [field]: 1 });
      const loaded = snapshot(true);
      expect(distance(initial, loaded)).toBeGreaterThan(0.001);
      expect(distance(snapshot(false), loaded)).toBeLessThan(1e-6);
      rig.setOrganFillState!(rest);
      expect(distance(snapshot(true), initial)).toBeLessThan(1e-6);
    }
  } finally {
    rig.dispose();
  }
});

// Test the actual triangle edges, including the far side of each bend.
// A ray from the centre of each ring can miss a fold between rings.
function expectClearRoute(mesh: THREE.Mesh, neighbours: THREE.Mesh[]) {
  function triangles(part: THREE.Mesh) {
    const g = part.geometry;
    const points = Array.from({ length: g.getAttribute('position').count }, (_, i) =>
      part.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(part.matrixWorld),
    );
    const index = g.getIndex()!;
    return Array.from({ length: index.count / 3 }, (_, i) => {
      const v = [0, 1, 2].map((offset) => points[index.getX(3 * i + offset)]!);
      return { part, i, v, box: new THREE.Box3().setFromPoints(v) };
    });
  }

  const ray = new THREE.Ray();
  const point = new THREE.Vector3();
  function crosses(a: THREE.Vector3[], b: THREE.Vector3[]) {
    for (let i = 0; i < 3; i++) {
      const start = a[i]!,
        end = a[(i + 1) % 3]!;
      ray.origin.copy(start);
      ray.direction.subVectors(end, start).normalize();
      if (ray.intersectTriangle(b[0]!, b[1]!, b[2]!, false, point) && start.distanceToSquared(point) < start.distanceToSquared(end)) return true;
    }
    return false;
  }
  const faces = [mesh, ...neighbours].flatMap(triangles).sort((a, b) => a.box.min.y - b.box.min.y);
  for (let i = 0; i < faces.length; i++) {
    const a = faces[i]!;
    for (let j = i + 1; j < faces.length; j++) {
      const b = faces[j]!;
      if (b.box.min.y > a.box.max.y) break;
      if (a.part !== mesh && b.part !== mesh) continue;
      if (!a.box.intersectsBox(b.box) || a.v.some((v) => b.v.includes(v))) continue;
      if (crosses(a.v, b.v) || crosses(b.v, a.v)) throw new Error(`${a.part.name} face ${a.i} intersects ${b.part.name} face ${b.i}`);
    }
  }
}

it('clears adjacent loops, filters and bladder under combined load', () => {
  for (const [speciesModel, heightPct, buildPct] of [
    ['gnome', '82', '132'],
    ['synthetic-android', '118', '76'],
  ] as const) {
    const pal = rigPaletteFromVisualSpec({ speciesModel, heightPct, buildPct }, { age: 24, dressState: 'clothed' });
    const rig = buildProceduralAnimeRig(pal);
    try {
      rig.setOrganFillState!({ bladderFill01: 1, stomachFill01: 1, bowelFill01: 1 });
      rig.setInspectionVisibility!({ xray: true });
      const get = (suffix: string) => rig.root.getObjectByName('organ_' + suffix) as THREE.Mesh;
      for (const pose of ['studio-stand', 'squat-deep'] as const) {
        rig.applyPose(BUILTIN_POSES[pose]!);
        for (let i = 1; i <= 4; i++) rig.update(1 / 60, i / 60);
        rig.root.updateMatrixWorld(true);
        expectClearRoute(get('digestive_tract'), ['kidney_L', 'kidney_R', 'bladder', 'liver'].map(get));
      }
    } finally {
      rig.dispose();
    }
  }
}, 30000);
