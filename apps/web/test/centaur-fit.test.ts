import * as THREE from 'three';
import { createFloorContacts } from '../src/lib/rig3d/floor-contacts';
import { forelegGap, forelegRest } from '../src/lib/rig3d/centaur-contact';
import { expect, it } from 'vitest';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';

function actor(short = false) {
  const pal = rigPaletteFromVisualSpec(
    {
      speciesModel: 'centaur',
      topStyle: 'tee',
      ...(short ? { heightPct: '118', upperArmLenPct: '85', forearmLenPct: '85', handPct: '80', buildPct: '85' } : {}),
    },
    { age: 24, dressState: 'clothed' },
  );
  return buildProceduralAnimeRig(pal, resolveArtStyle('soft-anime-cel').render);
}

it('joins one continuous centaur waist to the shirt through live refits', () => {
  const rig = actor();
  try {
    const panel = rig.root.getObjectByName('underwear_bottom') as THREE.SkinnedMesh;
    const top = rig.root.getObjectByName('torso_clothing') as THREE.SkinnedMesh;
    const g = panel.geometry;
    const edges = new Map<number, number>();
    const index = g.getIndex()!;
    const count = g.getAttribute('position').count;
    for (let i = 0; i < index.count; i += 3)
      for (let k = 0; k < 3; k++) {
        const a = index.getX(i + k),
          b = index.getX(i + ((k + 1) % 3));
        if (!edges.delete(b * count + a)) edges.set(a * count + b, a);
      }
    const border = [...edges.values()];
    const hips = panel.skeleton.boneInverses[0]!;
    const upper = border.filter((i) => new THREE.Vector3().fromBufferAttribute(g.getAttribute('position'), i).applyMatrix4(hips).y > 0);
    expect(upper).toHaveLength(44);
    expect(border).toHaveLength(2 * upper.length);
    let time = 0;
    for (const ease of [0, -100, 100, 0]) {
      expect(rig.refitGarments!(ease, 0)).toBe(true);
      for (let frame = 0; frame < 10; frame++) rig.update(1 / 30, (time += 1 / 30));
      rig.root.updateMatrixWorld(true);
      const shirt = new Set<string>();
      const point = new THREE.Vector3();
      for (let i = 0; i < top.geometry.getAttribute('position').count; i++) shirt.add(top.getVertexPosition(i, point).toArray().join(','));
      for (const i of upper) expect(shirt.has(panel.getVertexPosition(i, point).toArray().join(','))).toBe(true);
      const skin = g.getAttribute('skinIndex');
      const names = new Set(Array.from({ length: count }, (_, i) => panel.skeleton.bones[skin.getX(i)]!.name));
      expect([...names].some((n) => /Thigh|Shin/.test(n))).toBe(false);
    }
  } finally {
    rig.dispose();
  }
});

it.each([false, true])('brings both hands onto the folded forelegs without passing through them (short arms %s)', (short) => {
  const rig = actor(short);
  try {
    const { root } = rig;
    root.rotation.y = 0.43;
    root.position.set(0.22, 0.14, -0.13);
    root.scale.setScalar(0.9);
    const skin = root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
    const g = skin.geometry;
    const sides = ['l', 'r'].map((side) => {
      const prefix = side === 'l' ? 'taurFL' : 'taurFR';
      const upper = root.getObjectByName(prefix + '_upper')!;
      const delta = root.getObjectByName(prefix + '_lower')!.position;
      const pattern = new RegExp('^' + side + '(Hand|Index|Middle|Pinky|Thumb|Ring)');
      const ids = [...new Set(g.index!.array)].filter((i) => pattern.test(skin.skeleton.bones[g.getAttribute('skinIndex').getX(i)]!.name));
      return { upper, delta, ids };
    });
    const v = new THREE.Vector3();
    let time = 0;
    for (const bodyLoop of ['idle', 'seated', 'idle', 'lying', 'sleeping', 'idle'] as const) {
      rig.setAnimationState!({ bodyLoop });
      for (let frame = 0; frame < 40; frame++) {
        rig.update(1 / 30, (time += 1 / 30));
        root.updateMatrixWorld(true);
        for (const { upper, delta, ids } of sides) {
          const matrix = upper.matrixWorld.clone().invert().multiply(skin.matrixWorld);
          let gap = Infinity;
          for (const i of ids) {
            skin.getVertexPosition(i, v).applyMatrix4(matrix);
            const t = v.y / delta.y;
            if (t < 0 || t > 1) continue;
            const distance = Math.hypot(v.x - t * delta.x, (v.z - t * delta.z) / 1.13);
            gap = Math.min(gap, distance - (0.089 - 0.045 * t + 0.024 * Math.sin(Math.PI * t)));
          }
          expect(gap, bodyLoop + ' ' + frame).toBeGreaterThan(-0.001);
          if (frame >= 35 && bodyLoop !== 'idle') expect(gap, bodyLoop + ' ' + frame).toBeLessThan(0.003);
        }
      }
    }
  } finally {
    rig.dispose();
  }
});

it('matches live skinned foreleg contacts across wrist, morph and pose changes', () => {
  const rig = actor();
  try {
    const { root } = rig;
    root.position.set(0.25, -0.1, 0.5);
    root.rotation.y = 0.53;
    root.scale.setScalar(1.2);
    const skin = root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
    const contacts = createFloorContacts(skin, [], 0.5, 0.1);
    const point = new THREE.Vector3();
    let time = 0;
    for (const bodyLoop of ['lying', 'sleeping'] as const) {
      rig.setAnimationState!({ bodyLoop });
      for (let i = 0; i < 75; i++) rig.update(1 / 60, (time += 1 / 60));
      for (const side of ['l', 'r'] as const) {
        const wrist = root.getObjectByName(side + 'Hand')!;
        for (const angle of [0, 0.1, -0.1]) {
          wrist.rotateX(angle);
          if (skin.morphTargetInfluences?.length) skin.morphTargetInfluences[0] = angle ? 0.3 : 0;
          root.updateMatrixWorld(true);
          const { inverse, delta } = forelegRest(root, side)!;
          const matrix = inverse.clone().multiply(skin.matrixWorld);
          const indices = skin.geometry.getAttribute('skinIndex');
          let minimum = Infinity;
          for (const id of new Set(skin.geometry.index!.array)) {
            const name = skin.skeleton.bones[indices.getX(id)]!.name;
            if (name[0] !== side || !/^[lr](Hand|Thumb|Index|Middle|Ring|Pinky)/.test(name)) continue;
            minimum = Math.min(minimum, forelegGap(skin.getVertexPosition(id, point).applyMatrix4(matrix), delta));
          }
          expect(Number.isFinite(minimum)).toBe(true);
          expect(contacts.toLeg(side, inverse, delta)).toBeCloseTo(minimum, 12);
        }
      }
    }
  } finally {
    rig.dispose();
  }
});

it.each(['lamia-naga', 'merfolk', 'arachne-insectoid', 'cecaelia', 'kraken', 'centaur'] as const)(
  'fits one waist with no thigh cuffs on %s through garment refits',
  (speciesModel) => {
    const pal = rigPaletteFromVisualSpec({ speciesModel, coatColor: 'species-palette' }, { age: 24, dressState: 'basewear' });
    const rig = buildProceduralAnimeRig(pal, resolveArtStyle('soft-anime-cel').render);
    try {
      const panel = rig.root.getObjectByName('underwear_bottom') as THREE.SkinnedMesh;
      const g = panel.geometry;
      const faces = g.getIndex()!;
      const edge = new Map<string, [number, number]>();
      for (let i = 0; i < faces.count; i += 3) {
        for (let k = 0; k < 3; k++) {
          const a = faces.getX(i + k),
            b = faces.getX(i + ((k + 1) % 3));
          if (!edge.delete([b, a].join())) edge.set([a, b].join(), [a, b]);
        }
      }
      const next = new Map(edge.values());
      expect(next.size).toBe(edge.size);
      let loops = 0;
      while (next.size) {
        const start = next.keys().next().value!;
        let i = start;
        while (next.has(i)) {
          const end = next.get(i)!;
          next.delete(i);
          i = end;
        }
        expect(i).toBe(start);
        loops++;
      }
      expect(loops).toBe(2);
      const pos = g.getAttribute('position');
      const tri = new THREE.Triangle();
      for (const ease of [-100, 100, 0]) {
        expect(rig.refitGarments!(ease, 0)).toBe(true);
        let minimum = Infinity;
        for (let i = 0; i < faces.count; i += 3) {
          tri.a.fromBufferAttribute(pos, faces.getX(i));
          tri.b.fromBufferAttribute(pos, faces.getX(i + 1));
          tri.c.fromBufferAttribute(pos, faces.getX(i + 2));
          minimum = Math.min(minimum, tri.getArea());
        }
        expect(minimum).toBeGreaterThan(1e-10);
      }
    } finally {
      rig.dispose();
    }
  },
);

it('uses a directional horse coat on the barrel and legs and keeps explicit colors', () => {
  for (const coatColor of [undefined, 'match-skin', 'snow-white'] as const) {
    const pal = rigPaletteFromVisualSpec({ speciesModel: 'centaur', ...(coatColor ? { coatColor } : {}) }, { age: 30, dressState: 'clothed' });
    const rig = buildProceduralAnimeRig(pal, resolveArtStyle('soft-anime-cel').render);
    try {
      const barrel = rig.root.getObjectByName('species_centaur_equine_barrel') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      const leg = rig.root.getObjectByName('species_centaur_leg_FL_upper') as typeof barrel;
      expect(barrel.material.customProgramCacheKey()).toContain('barrel-hair');
      expect(leg.material.customProgramCacheKey()).toContain('leg-hair');
      const coat = new THREE.Color().fromBufferAttribute(barrel.geometry.getAttribute('color') as THREE.BufferAttribute, 0);
      const position = barrel.geometry.getAttribute('position');
      const colors = barrel.geometry.getAttribute('color');
      const center: number[] = [],
        flanks: number[] = [];
      for (let i = 0; i < position.count; i++) {
        if (position.getZ(i) > -0.61 || position.getY(i) > -0.1) continue;
        if (Math.abs(position.getX(i)) < 0.028) center.push(colors.getX(i));
        if (Math.abs(position.getX(i)) > 0.11) flanks.push(colors.getX(i));
      }
      expect(center.length).toBeGreaterThan(0);
      expect(flanks.length).toBeGreaterThan(0);
      expect(Math.min(...center)).toBeLessThan(Math.min(...flanks) * 0.8);
      expect(coat.getHexString()).toBe(new THREE.Color(coatColor ? pal.skin : '#c58c65').getHexString());
    } finally {
      rig.dispose();
    }
  }
});

it('rounds both quarters around a shallow midline and tapers the thighs towards the original joints', () => {
  const pal = rigPaletteFromVisualSpec({ speciesModel: 'centaur' }, { age: 30, dressState: 'clothed' });
  const rig = buildProceduralAnimeRig(pal, resolveArtStyle('soft-anime-cel').render);
  try {
    const points = (name: string) => {
      const mesh = rig.root.getObjectByName(name) as THREE.Mesh;
      const position = mesh.geometry.getAttribute('position');
      return Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i));
    };
    const rear = points('species_centaur_equine_barrel').filter((p) => p.z < -0.66 && Math.abs(p.y + 0.112) < 0.03);
    const back = (side: number) => Math.min(...rear.filter((p) => Math.abs(p.x - side * 0.08) < 0.015).map((p) => p.z));
    expect(back(1)).toBeCloseTo(back(-1), 5);
    const inset = back(0) - back(1);
    expect(inset).toBeGreaterThan(0.008);
    expect(inset).toBeLessThan(0.045);
    for (const side of ['L', 'R']) {
      const thigh = points('species_centaur_leg_B' + side + '_upper');
      const fore = points('species_centaur_leg_F' + side + '_upper');
      const depth = (ps: THREE.Vector3[]) => new THREE.Box3().setFromPoints(ps).getSize(new THREE.Vector3()).z;
      expect(depth(thigh)).toBeGreaterThan(depth(fore) * 1.2);
      expect(depth(thigh.filter((p) => p.y < -0.31))).toBeCloseTo(depth(fore.filter((p) => p.y < -0.31)), 4);
    }
  } finally {
    rig.dispose();
  }
});

it('drives each hindquarter from the solved stride without moving the coat centerline or stifle sockets', () => {
  const rig = actor();
  try {
    const mesh = (suffix: string) => rig.root.getObjectByName('species_centaur_' + suffix) as THREE.Mesh;
    const barrel = mesh('equine_barrel');
    const legs = [mesh('leg_BL_upper'), mesh('leg_BR_upper')];
    expect(mesh('leg_FL_upper').morphTargetInfluences).toBeUndefined();
    for (const m of [barrel, ...legs]) {
      const g = m.geometry;
      expect(g.morphTargetsRelative).toBe(true);
      const position = g.getAttribute('position');
      const targets = g.morphAttributes.position!;
      expect(targets.length).toBe(m === barrel ? 4 : 3);
      expect(g.morphAttributes.normal).toHaveLength(targets.length);
      for (const [k, delta] of targets.entries()) {
        let max = 0;
        let pinned = 0;
        const step = new THREE.Vector3();
        for (let i = 0; i < position.count; i++) {
          const distance = step.fromBufferAttribute(delta, i).length();
          max = Math.max(max, distance);
          if (m === barrel ? Math.abs(position.getX(i)) < 0.04 : g.getAttribute('uv').getY(i) > 0.96) {
            pinned = Math.max(pinned, distance);
          }
        }
        expect(max).toBeGreaterThan(0.004);
        expect(max).toBeLessThan(0.018);
        expect(pinned).toBe(0);
        const normals = g.morphAttributes.normal![k]!.array;
        expect(normals.every(Number.isFinite)).toBe(true);
        expect(normals.some((x) => Math.abs(x) > 0.01)).toBe(true);
      }
    }
    const weights = (m: THREE.Mesh, name: string) => m.morphTargetInfluences![m.morphTargetDictionary![name]!]!;
    // Idle plants all four hooves with a slight bend. Compare the recovered
    // pose to the loaded stance before the trot, including both thighs.
    let time = 0;
    const stance = () => {
      rig.setAnimationState!({ bodyLoop: 'idle' });
      for (let i = 0; i < 36; i++) rig.update(1 / 30, (time += 1 / 30));
      return [barrel, ...legs].flatMap((m) => m.morphTargetInfluences!);
    };
    const initial = stance();
    const strides: number[][] = [];
    rig.setAnimationState!({ bodyLoop: 'quadruped-trot' });
    for (let frame = 0; frame < 42; frame++) {
      rig.update(1 / 30, (time += 1 / 30));
      strides.push([
        weights(barrel, 'gluteusMediusL') - weights(barrel, 'gluteusMediusR'),
        weights(legs[0]!, 'semitendinosus') - weights(legs[1]!, 'semitendinosus'),
      ]);
    }
    for (const i of [0, 1]) {
      const difference = strides.map((s) => s[i]!);
      expect(Math.min(...difference)).toBeLessThan(-0.3);
      expect(Math.max(...difference)).toBeGreaterThan(0.3);
    }
    const recovered = stance();
    expect(recovered).toHaveLength(10);
    for (const [i, value] of recovered.entries()) expect(Math.abs(value - initial[i]!)).toBeLessThan(0.06);
  } finally {
    rig.dispose();
  }
});

it('reserves space between the medial thigh roots behind the pelvis', () => {
  const rig = actor();
  try {
    for (const side of ['L', 'R']) {
      const thigh = rig.root.getObjectByName('species_centaur_leg_B' + side + '_upper') as THREE.Mesh;
      const joint = thigh.parent!;
      const p = thigh.geometry.getAttribute('position');
      const samples: number[] = [];
      for (let i = 0; i < p.count; i++) {
        if (p.getZ(i) < -0.09 && p.getY(i) >= -0.12 && p.getY(i) <= 0) {
          samples.push(Math.abs(joint.position.x + p.getX(i)));
        }
      }
      expect(samples.length).toBeGreaterThan(10);
      expect(Math.min(...samples)).toBeGreaterThan(0.04);
    }
  } finally {
    rig.dispose();
  }
});

it('keeps a human complexion above the automatic centaur coat and respects explicit surfaces', () => {
  const render = resolveArtStyle('soft-anime-cel').render;
  for (const [coatColor, surfaceMedium, code] of [
    ['snow-white', 'auto', 0],
    ['obsidian', 'skin', 0],
    ['species-palette', 'auto', 0],
    ['match-skin', 'auto', 0],
    ['chestnut-bay', 'fur', 1],
    ['snow-white', 'scales', 2],
  ] as const) {
    const pal = rigPaletteFromVisualSpec({ speciesModel: 'centaur', skin: 'chestnut', coatColor, surfaceMedium }, { age: 30, dressState: 'clothed' });
    expect(pal.upperSkin?.skin).toBe('#8b573b');
    const original = pal.skin;
    const rig = buildProceduralAnimeRig(pal, render);
    try {
      const body = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      expect(body.material.userData.perfusionUniforms.uSurfaceMedium.value).toBe(code);
      const barrel = rig.root.getObjectByName('species_centaur_equine_barrel') as typeof body;
      const coat = new THREE.Color().fromBufferAttribute(barrel.geometry.getAttribute('color') as THREE.BufferAttribute, 0);
      expect(coat.getHexString()).toBe(new THREE.Color(original).getHexString());
      expect(pal.skin).toBe(original);
      if (code === 0) {
        expect(body.material.customProgramCacheKey()).toContain('centaur-waist');
        expect(body.material.userData.bodyPattern).toBeUndefined();
      }
      if (surfaceMedium === 'auto') {
        expect(rig.getBodyPlan!().surfaceMedium).toBe('fur');
        expect(barrel.material.customProgramCacheKey()).toContain('barrel-hair');
      }
    } finally {
      rig.dispose();
    }
  }
});
