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
    for (const bodyLoop of ['idle', 'lying', 'sleeping', 'idle'] as const) {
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
            gap = Math.min(gap, distance - (0.084 - 0.04 * t + 0.024 * Math.sin(Math.PI * t)));
          }
          expect(gap).toBeGreaterThan(-0.001);
          if (frame >= 35 && bodyLoop !== 'idle') expect(gap).toBeLessThan(0.003);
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
  speciesModel => {
    const pal = rigPaletteFromVisualSpec({ speciesModel, coatColor: 'species-palette' }, { age: 24, dressState: 'basewear' });
    const rig = buildProceduralAnimeRig(pal, resolveArtStyle('soft-anime-cel').render);
    try {
      const panel = rig.root.getObjectByName('underwear_bottom') as THREE.SkinnedMesh;
      const g = panel.geometry;
      const faces = g.getIndex()!;
      const edge = new Map<string, [number, number]>();
      for (let i = 0; i < faces.count; i += 3) {
        for (let k = 0; k < 3; k++) {
          const a = faces.getX(i + k), b = faces.getX(i + (k + 1) % 3);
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
