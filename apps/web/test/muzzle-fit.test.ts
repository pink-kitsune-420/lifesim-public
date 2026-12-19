import { getUniversalHumanAsset } from '../src/lib/rig3d/universal-human-data';
import { expect, it } from 'vitest';
import { Box3, Mesh, Ray, SkinnedMesh, Vector3 } from 'three';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';

const render = resolveArtStyle('soft-anime-cel').render;
const adult = { age: 24, dressState: 'clothed' } as const;

it.each(['82', '100', '118'])('keeps the active canine lip socket under the fitted nose at %s percent height', (heightPct) => {
  const pal = rigPaletteFromVisualSpec({ speciesModel: 'anthro-canine', heightPct }, adult);
  const rig = buildProceduralAnimeRig(pal, render);
  try {
    const nose = rig.root.getObjectByName('species_muzzle_canine') as Mesh;
    const jaw = rig.root.getObjectByName('lower_oral_pivot')!;
    for (const open of [0, 0.6, 0.88, 1]) {
      rig.setOralState!({ action: 'wide-open', jawOpen: open, lipOpen: open });
      rig.update(1 / 60, open);
      const lip = rig.getInspectionPort!('mouth')!.frameAt(0).position;
      const offset = nose.worldToLocal(lip.clone());
      expect(offset.y).toBeLessThan(-0.005);
      expect(offset.z).toBeGreaterThan(-0.036);
      expect(offset.z).toBeLessThan(0);
      if (open) {
        // The jaw turns less as the snout lengthens: the same gape at the lips needs a smaller angle.
        expect(jaw.rotation.x).toBeGreaterThan(open * 0.16);
        expect(jaw.rotation.x).toBeLessThan(open * 0.44);
      }
    }
  } finally {
    rig.dispose();
  }
});

it.each(['vampire', 'ghoul', 'werewolf'] as const)('builds %s fangs from the actual upper canines, including restorations', (speciesModel) => {
  const pal = rigPaletteFromVisualSpec({ speciesModel, dentalTeeth: '6:missing,11:gold-crown' }, adult);
  const rig = buildProceduralAnimeRig(pal, render);
  try {
    const arch = rig.root.getObjectByName('dental_arch_upper')!;
    const mesh = arch.getObjectByName('teeth_upper') as Mesh;
    const gold = arch.getObjectByName('gold_teeth_upper') as Mesh;
    expect(rig.root.getObjectByName('species_fang_-1')).toBeUndefined();
    expect(rig.root.getObjectByName('species_fang_1')).toBeUndefined();
    const lowest = (m: Mesh) => {
      const points = m.geometry.getAttribute('position');
      const point = new Vector3();
      let minY = Infinity;
      for (let i = 0; i < points.count; i++) minY = Math.min(minY, point.fromBufferAttribute(points, i).y);
      return minY;
    };
    expect(lowest(mesh) - lowest(gold)).toBeGreaterThan(0.003);
  } finally {
    rig.dispose();
  }
});

// Measure the distance along the posed ear axis to the actual scalp.
// A floating pivot has no forward intersection. A buried tip fails the upper bound.
function scalpDepth(rig: ReturnType<typeof buildProceduralAnimeRig>, side: string) {
  const ear = rig.root.getObjectByName('species_ear_' + side)!;
  const skin = rig.root.getObjectByName('head_skin') as SkinnedMesh;
  const index = skin.geometry.index!;
  const origin = ear.getWorldPosition(new Vector3());
  const ray = new Ray(origin, new Vector3(0, 1, 0).transformDirection(ear.matrixWorld));
  const points = Array.from({ length: skin.geometry.getAttribute('position').count }, (_, i) =>
    skin.getVertexPosition(i, new Vector3()).applyMatrix4(skin.matrixWorld),
  );
  const hit = new Vector3();
  let depth = 0;
  for (let i = 0; i < skin.geometry.groups[0]!.count; i += 3) {
    if (ray.intersectTriangle(points[index.getX(i)]!, points[index.getX(i + 1)]!, points[index.getX(i + 2)]!, false, hit)) {
      depth = Math.max(depth, origin.distanceTo(hit));
    }
  }
  return depth;
}

it.each(['anthro-canine', 'anthro-feline', 'anthro-lagomorph', 'anthro-bat'] as const)(
  'seats both %s ear pivots in the posed scalp on the smallest head',
  (speciesModel) => {
    const pal = rigPaletteFromVisualSpec({ speciesModel, heightPct: '82', headPct: '86' }, adult);
    const rig = buildProceduralAnimeRig(pal, render);
    try {
      for (const t of [0, Math.PI / 5.4]) {
        rig.update(1 / 60, t);
        rig.root.updateMatrixWorld(true);
        for (const side of ['L', 'R']) {
          const depth = scalpDepth(rig, side);
          expect(depth).toBeGreaterThan(0.002);
          expect(depth).toBeLessThan(0.03);
        }
      }
    } finally {
      rig.dispose();
    }
  },
);

// Compare posed triangles, not bind-pose bounds. Only the first material
// group is exterior skin. The lining shares an edge with the lips.
function surface(mesh: Mesh, count = mesh.geometry.index!.count, start = 0) {
  const index = mesh.geometry.index!;
  const points = Array.from({ length: mesh.geometry.getAttribute('position').count }, (_, i) =>
    mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld),
  );
  return Array.from({ length: count / 3 }, (_, i) => {
    const vertices = [0, 1, 2].map((k) => points[index.getX(start + 3 * i + k)]!);
    return { vertices, bounds: new Box3().setFromPoints(vertices) };
  });
}

function crossesSkin(part: Mesh, skin: ReturnType<typeof surface>, group?: { count: number; start: number }) {
  const ray = new Ray(),
    hit = new Vector3();
  const pierces = (a: Vector3[], b: Vector3[]) =>
    a.some((start, i) => {
      const end = a[(i + 1) % 3]!;
      ray.origin.copy(start);
      ray.direction.subVectors(end, start).normalize();
      if (!ray.intersectTriangle(b[0]!, b[1]!, b[2]!, false, hit)) return false;
      return start.distanceTo(hit) > 1e-6 && start.distanceTo(hit) < start.distanceTo(end) - 1e-6;
    });
  const faces = surface(part, group?.count, group?.start);
  const bounds = faces.reduce((box, face) => box.union(face.bounds), new Box3());
  return skin.some(
    (s) =>
      bounds.intersectsBox(s.bounds) &&
      faces.some((f) => f.bounds.intersectsBox(s.bounds) && (pierces(f.vertices, s.vertices) || pierces(s.vertices, f.vertices))),
  );
}

it.each(['anthro-equine', 'anthro-feline', 'anthro-bat', 'werewolf', 'anthro-raccoon', 'anthro-mouse', 'anthro-rat', 'anthro-canine'] as const)(
  'seats the %s nose and keeps both arches inside the smallest face at full opening',
  (speciesModel) => {
    const pal = rigPaletteFromVisualSpec({ speciesModel, heightPct: '82', headPct: '86' }, adult);
    const rig = buildProceduralAnimeRig(pal, render);
    try {
      rig.setOralState!({ action: 'wide-open', jawOpen: 1, lipOpen: 1 });
      rig.update(1 / 60, 1);
      rig.root.updateMatrixWorld(true);
      const head = rig.root.getObjectByName('head_skin') as SkinnedMesh;
      head.skeleton.update();
      const skin = surface(head, head.geometry.groups[0]!.count);
      for (const name of ['gums_upper', 'gums_lower', 'teeth_upper', 'teeth_lower']) {
        expect(crossesSkin(rig.root.getObjectByName(name) as Mesh, skin), name).toBe(false);
      }
      const id = rig.getBodyPlan!().headMorph.replace('muzzle-', '');
      const nose = rig.root.getObjectByName('species_muzzle_' + id) as Mesh;
      expect(crossesSkin(nose, skin)).toBe(true);
      const lip = rig.getInspectionPort!('mouth')!.frameAt(0).position.clone();
      expect(nose.worldToLocal(lip).y).toBeLessThan(-0.01);
    } finally {
      rig.dispose();
    }
  },
);

it.each(['human', 'gnome'] as const)('keeps a distinct %s lip rim and a continuous cheek through combined overrides', (speciesModel) => {
  const pal = rigPaletteFromVisualSpec({ speciesModel, heightPct: '82', headPct: '86', lipFullness: 'thin' }, adult);
  const rig = buildProceduralAnimeRig(pal, render);
  try {
    rig.setPlayback!({ paused: true });
    const asset = getUniversalHumanAsset();
    const head = rig.root.getObjectByName('head_skin') as SkinnedMesh;
    const [skin, lining] = head.geometry.groups;
    const rim = asset.lipRings[0]!.map((v) => asset.headSrc.indexOf(v));
    for (const [jawOpen, lipOpen, lipRoll, lipPurse] of [
      [1, 1, 0, 0],
      [1, 1, -1, 0],
      [1, 1, 0, 1],
      [0.5, 1, 0, 0],
      [1, 0, 0, 0],
      [0, 0, 1, 1],
    ] as const) {
      rig.setOralState!({ action: 'wide-open', jawOpen, lipOpen, lipRoll, lipPurse });
      rig.update(0, 0);
      rig.root.updateMatrixWorld(true);
      head.skeleton.update();
      const edge = rim.map((v) => head.getVertexPosition(v, new Vector3()));
      // Every segment must have length, including the corners at full gape.
      expect(Math.min(...edge.map((p, i) => p.distanceTo(edge[(i + 1) % edge.length]!)))).toBeGreaterThan(0.0001);
      if (lipOpen) {
        expect(edge[0]!.distanceTo(edge[19]!)).toBeGreaterThan(0.015);
        expect(crossesSkin(head, surface(head, skin!.count), lining!)).toBe(false);
      } else {
        // Different tessellations must describe exactly the same closed line.
        const lower = [19, 18, 17, 16, 15, 14, 13, 25, 24, 23, 22, 21, 20];
        [0, 2, 4, 6, 8, 10, 11, 27, 28, 30, 32, 34, 36].forEach((i, k) => {
          expect(edge[i]!.distanceTo(edge[lower[k]!]!)).toBeLessThan(1e-9);
        });
        for (const i of [1, 3, 5, 7, 9, 29, 31, 33, 35, 37]) {
          const midpoint = edge[i - 1]!.clone().lerp(edge[(i + 1) % edge.length]!, 0.5);
          expect(edge[i]!.distanceTo(midpoint)).toBeLessThan(1e-9);
        }
      }
    }
  } finally {
    rig.dispose();
  }
});
