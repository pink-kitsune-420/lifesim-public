import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { pelvicGirdle } from '../src/lib/rig3d/pelvic-girdle';

it('keeps each curved pelvic surface closed and consistently wound for independent hip offsets', () => {
  for (const scale of [0.82, 1, 1.18]) {
    const g = pelvicGirdle(new THREE.Vector3(0.088, -0.01, -0.01), new THREE.Vector3(-0.121, -0.004, -0.012), 1, scale);
    const edges = new Map<string, number>();
    const p = g.getAttribute('position'),
      n = g.getAttribute('normal');
    const v = (i: number) => new THREE.Vector3().fromBufferAttribute(p, i);
    const volumes: number[] = [];
    let volume = 0,
      min = 1,
      cos = 1;
    for (let i = 0; i < g.index!.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => g.index!.getX(i + k)) as [number, number, number];
      const cross = v(b)
        .sub(v(a))
        .cross(v(c).sub(v(a)));
      min = Math.min(min, cross.length());
      volume += cross.dot(v(a)) / 6;
      const normal = [a, b, c].reduce((sum, j) => sum.add(new THREE.Vector3().fromBufferAttribute(n, j)), new THREE.Vector3());
      cos = Math.min(cos, cross.normalize().dot(normal.normalize()));
      for (const [u, w] of [
        [a, b],
        [b, c],
        [c, a],
      ] as const) {
        const key = u + '-' + w,
          rev = w + '-' + u;
        if (edges.has(rev)) edges.delete(rev);
        else edges.set(key, 1);
      }
      if (!edges.size) {
        volumes.push(volume);
        volume = 0;
      }
    }
    expect(edges.size).toBe(0);
    expect(volumes).toHaveLength(5);
    expect(Math.min(...volumes)).toBeGreaterThan(0);
    expect(min).toBeGreaterThan(1e-9);
    expect(cos).toBeGreaterThan(0);
    g.dispose();
  }
});
it('shares the live hip frame and finish between skeletal body and inspection and frees both', () => {
  for (const speciesModel of ['human', 'skeleton'] as const) {
    const rig = buildProceduralAnimeRig(
      rigPaletteFromVisualSpec(
        { speciesModel, bonePelvis: 'bronze', boneMaterial: 'steel', boneWardrobe: 'bones' },
        { age: 24, dressState: 'clothed' },
      ),
    );
    try {
      if (speciesModel === 'human') {
        expect(rig.root.getObjectByName('pelvic_girdle')).toBeUndefined();
        rig.setDebugOverlay!({ anatomyLayer: 'skeleton' });
        rig.setInspectionVisibility!({ xray: true });
      }
      const mesh = rig.root.getObjectByName('pelvic_girdle') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      expect(mesh.material.name).toBe('study_bronze');
      const removed = vi.fn(),
        released = vi.fn();
      mesh.geometry.addEventListener('dispose', removed);
      mesh.material.addEventListener('dispose', released);
      const hips = rig.root.getObjectByName('hips')!;
      expect(mesh.parent).toBe(hips);
      rig.setAnimationState?.({ bodyLoop: 'run' });
      for (let k = 1; k < 25; k++) {
        rig.update(1 / 60, k / 60);
        rig.root.updateMatrixWorld(true);
        expect(mesh.matrixWorld.equals(hips.matrixWorld)).toBe(true);
        expect(mesh.matrixWorld.determinant()).toBeGreaterThan(0);
      }
      if (speciesModel === 'human') rig.setInspectionVisibility!({ xray: false });
      else rig.dispose();
      expect(removed).toHaveBeenCalledOnce();
      expect(released).toHaveBeenCalledOnce();
      expect(mesh.parent).toBeNull();
    } finally {
      if (speciesModel === 'human') rig.dispose();
    }
  }
});

it('keeps two open lower rings in the pelvic mesh itself across asymmetric sizes', () => {
  for (const scale of [0.82, 1, 1.18]) {
    const g = pelvicGirdle(new THREE.Vector3(0.088, -0.01, -0.01), new THREE.Vector3(-0.121, -0.004, -0.012), 1, scale);
    const idx = g.index!,
      pos = g.getAttribute('position');
    const edges = new Map<string, number>();
    for (let i = 0; i < idx.count; i += 3)
      for (let j = 0; j < 3; j++) {
        const a = idx.getX(i + j),
          b = idx.getX(i + ((j + 1) % 3));
        const key = Math.min(a, b) + '_' + Math.max(a, b);
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    expect([...edges.values()].every((n) => n === 2)).toBe(true);
    // The sacrum and paired wings each have Euler characteristic 2.
    // The two closed rings around the openings each contribute 0.
    expect(pos.count - edges.size + idx.count / 3).toBe(6);
    expect(Array.from(pos.array).filter((v, i) => i % 3 === 1 && v < -0.05 * scale).length).toBeGreaterThan(120);
    g.dispose();
  }
});

it.each(['82', '100', '118'])('connects the offset femoral neck to both hinges at %s percent height', (heightPct) => {
  const rig = buildProceduralAnimeRig(
    rigPaletteFromVisualSpec(
      { speciesModel: 'skeleton', boneWardrobe: 'bones', heightPct, bonePelvis: 'bronze', boneLFemur: 'ceramic', boneRFemur: 'gold' },
      { age: 32, dressState: 'clothed' },
    ),
  );
  try {
    for (const bodyLoop of ['idle', 'run', 'seated', 'kneeling'] as const) {
      rig.setAnimationState!({ bodyLoop });
      for (let frame = 0; frame < 26; frame++) rig.update(1 / 30, frame / 30);
      rig.root.updateMatrixWorld(true);
      for (const [side, finish] of [
        ['l', 'ceramic'],
        ['r', 'gold'],
      ] as const) {
        const thigh = rig.root.getObjectByName(side + 'Thigh')!;
        const hip = thigh.getWorldPosition(new THREE.Vector3());
        const knee = rig.root.getObjectByName(side + 'Shin')!.getWorldPosition(new THREE.Vector3());
        const batch = rig.root.getObjectByName('anatomy_skeleton_' + finish) as THREE.InstancedMesh;
        expect(batch.count).toBe(2);
        const joint = (index: number, endpoint: THREE.Vector3) => {
          const matrix = new THREE.Matrix4();
          batch.getMatrixAt(index, matrix);
          const center = new THREE.Vector3().setFromMatrixPosition(matrix).applyMatrix4(batch.matrixWorld);
          return center.multiplyScalar(2).sub(endpoint);
        };
        const junction = joint(0, hip);
        expect(junction.distanceTo(joint(1, knee))).toBeLessThan(0.00001);
        const local = thigh.worldToLocal(junction);
        expect(local.x * (side === 'l' ? 1 : -1)).toBeGreaterThan(0.019);
        expect(local.y).toBeLessThan(-0.012);
        expect(Math.abs(local.z)).toBeLessThan(0.00001);
      }
    }
  } finally {
    rig.dispose();
  }
});

it.each(['kneeling', 'seated'] as const)('keeps the posed skeletal femurs inside the thigh panels while %s', async (bodyLoop) => {
  const rig = buildProceduralAnimeRig(
    rigPaletteFromVisualSpec(
      { speciesModel: 'skeleton', boneWardrobe: 'outfit', boneLFemur: 'ceramic', boneRFemur: 'gold' },
      { age: 32, dressState: 'clothed' },
    ),
  );
  try {
    rig.setAnimationState!({ bodyLoop, localFloor: true });
    for (let i = 0; i <= 54; i++) rig.update(1 / 30, i / 30);
    rig.root.updateMatrixWorld(true);
    const panel = rig.root.getObjectByName('thigh') as THREE.SkinnedMesh;
    const leg = rig.root.getObjectByName('shin') as THREE.SkinnedMesh;
    const { garmentSourceIndices } = await import('../src/lib/rig3d/universal-human-data');
    const lower = new Map(Array.from(garmentSourceIndices(leg.geometry)!, (v, i) => [v, i] as const));
    const points = Array.from({ length: panel.geometry.getAttribute('position').count }, (_, i) =>
      panel.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(panel.matrixWorld),
    );
    let joined = 0;
    garmentSourceIndices(panel.geometry)!.forEach((id, i) => {
      const j = lower.get(id);
      if (j === undefined) return;
      const q = leg.getVertexPosition(j, new THREE.Vector3()).applyMatrix4(leg.matrixWorld);
      expect(points[i]!.distanceTo(q)).toBeLessThan(0.000001);
      joined++;
    });
    expect(joined).toBeGreaterThan(20);
    const ray = new THREE.Ray(),
      hit = new THREE.Vector3();
    const fabric = panel.geometry.index!;
    let crossings = 0;
    for (const finish of ['ceramic', 'gold']) {
      const batch = rig.root.getObjectByName('anatomy_skeleton_' + finish) as THREE.InstancedMesh;
      expect(batch.count).toBe(2);
      const transform = new THREE.Matrix4();
      batch.getMatrixAt(1, transform);
      transform.premultiply(batch.matrixWorld);
      const g = batch.geometry,
        index = g.index!;
      const shaft = Array.from({ length: g.getAttribute('position').count }, (_, i) =>
        new THREE.Vector3().fromBufferAttribute(g.getAttribute('position'), i).applyMatrix4(transform),
      );
      const bounds = new THREE.Box3().setFromPoints(shaft);
      const triangle = new THREE.Triangle();
      for (let f = 0; f < fabric.count; f += 3) {
        triangle.set(points[fabric.getX(f)]!, points[fabric.getX(f + 1)]!, points[fabric.getX(f + 2)]!);
        if (!bounds.intersectsTriangle(triangle)) continue;
        for (let k = 0; k < index.count; k += 3) {
          for (let edge = 0; edge < 3; edge++) {
            const p = shaft[index.getX(k + edge)]!,
              q = shaft[index.getX(k + ((edge + 1) % 3))]!;
            ray.origin.copy(p);
            ray.direction.subVectors(q, p).normalize();
            if (ray.intersectTriangle(triangle.a, triangle.b, triangle.c, false, hit) && p.distanceToSquared(hit) < p.distanceToSquared(q))
              crossings++;
          }
        }
      }
    }
    expect(crossings).toBe(0);
  } finally {
    rig.dispose();
  }
});

it('retains trouser area through the deepest part of an interrupted kneel', () => {
  const rig = buildProceduralAnimeRig(
    rigPaletteFromVisualSpec(
      {
        speciesModel: 'skeleton',
        boneWardrobe: 'outfit',
        heightPct: '110',
        hipPct: '111',
        legLenPct: '101',
        thighPct: '89',
        calfPct: '115',
        garmentEasePct: '-49',
      },
      { age: 32, dressState: 'clothed' },
    ),
  );
  try {
    const panels = ['thigh', 'shin'].map((name) => rig.root.getObjectByName(name) as THREE.SkinnedMesh);
    const tri = new THREE.Triangle();
    let smallest = Infinity;
    for (let tick = 0; tick <= 145; tick++) {
      if (tick % 60 === 0) rig.setAnimationState!({ bodyLoop: tick === 0 ? 'walk' : tick === 60 ? 'kneeling' : 'seated', localFloor: true });
      rig.update(1 / 60, tick / 60);
      if (tick < 120) continue;
      rig.root.updateMatrixWorld(true);
      for (const panel of panels) {
        const g = panel.geometry,
          index = g.index!,
          position = g.getAttribute('position');
        const posed = Array.from({ length: position.count }, (_, i) => panel.getVertexPosition(i, new THREE.Vector3()));
        for (let k = 0; k < index.count; k += 3) {
          const a = index.getX(k),
            b = index.getX(k + 1),
            c = index.getX(k + 2);
          tri.a.fromBufferAttribute(position, a);
          tri.b.fromBufferAttribute(position, b);
          tri.c.fromBufferAttribute(position, c);
          const rest = tri.getArea();
          if (rest > 1e-9) smallest = Math.min(smallest, tri.set(posed[a]!, posed[b]!, posed[c]!).getArea() / rest);
        }
      }
    }
    expect(smallest).toBeGreaterThan(0.05);
  } finally {
    rig.dispose();
  }
});
