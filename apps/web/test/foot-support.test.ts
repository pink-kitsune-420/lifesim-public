import { describe, it, expect } from 'vitest';
import { Mesh, type SkinnedMesh, Vector3 } from 'three';
import { type CharacterVisualSpec, BUILTIN_POSES, resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { resolveStyleProfile } from '../src/lib/rig3d/style-profile';
import { evaluateUniversalHuman, getUniversalHumanAsset } from '../src/lib/rig3d/universal-human-data';
import { bandProbe } from '../../../scripts/rig-band-probe.mjs';

const render = resolveArtStyle('soft-anime-cel').render;

function make(look: Partial<CharacterVisualSpec>) {
  return buildProceduralAnimeRig(
    rigPaletteFromVisualSpec({ topStyle: 'tee', bottomStyle: 'jeans', ...look }, { actorId: 'hip-motion', age: 32, dressState: 'clothed' }),
    render,
  );
}

describe('toe and ankle support', () => {
  it('keeps the weighted distal leg on its own side of the skeleton', () => {
    const { bodySkinIdx: ids, bodySkinW: w, meta } = getUniversalHumanAsset();
    const names = meta.boneNames;
    let points = 0;
    const wrong: number[] = [];
    for (let i = 0; i < w.length; i += 4) {
      const joint = names[ids[i]!]!;
      if (!/^[lr](Shin|Toe|Foot)$/.test(joint)) continue;
      points++;
      let sum = 0;
      for (let k = i; k < i + 4; k++) {
        const other = names[ids[k]!]!;
        sum += w[k]!;
        if (w[k] && /^[lr](Shin|Toe|Foot)$/.test(other) && other[0] !== joint[0]) wrong.push(i / 4);
      }
      if (sum !== 255) wrong.push(i / 4);
    }
    expect(points).toBeGreaterThan(1700);
    expect(wrong).toEqual([]);
  });

  it('retains space between adjacent crease rows on small feet', () => {
    const a = getUniversalHumanAsset();
    const palette = rigPaletteFromVisualSpec(
      { shoeStyle: 'sandals', topStyle: 'hoodie', bottomStyle: 'jeans', frameBlendPct: '-72', heightPct: '100', footPct: '80' },
      { age: 86, dressState: 'clothed' },
    );
    const { bodyPos: p } = evaluateUniversalHuman(palette, render, resolveStyleProfile(render));
    let min = Infinity,
      n = 0;
    for (let t = 0; t < a.allTris.length; t += 3) {
      for (let j = 0; j < 3; j++) {
        const u = 3 * a.allTris[t + j]!,
          v = 3 * a.allTris[t + ((j + 1) % 3)]!;
        if (a.bodyPos[u + 1]! > a.meta.posQuant * 0.135) continue;
        min = Math.min(min, Math.hypot(p[u]! - p[v]!, p[u + 1]! - p[v + 1]!, p[u + 2]! - p[v + 2]!));
        n++;
      }
    }
    expect(n).toBeGreaterThan(12000);
    expect(min * 1000).toBeGreaterThanOrEqual(0.4);
  });

  it.each(['0', '82', '100'])('keeps the smallest toe clear at frame blend %s', (frameBlendPct) => {
    const rig = make({ shoeStyle: 'barefoot', bottomStyle: 'shorts', frameBlendPct });
    try {
      const sample = bandProbe(rig, rig.root.getObjectByName('torso_skin') as SkinnedMesh, 'feet');
      const bind = sample(true);
      expect(bind.visible).toBeGreaterThan(4000);
      expect(bind.counts.skin).toBe(0);
    } finally {
      rig.dispose();
    }
  });

  it.each([
    { shoeStyle: 'boots', heightPct: '82', legLenPct: '84', footPct: '120', calfPct: '78', garmentEasePct: '-100' },
    { shoeStyle: 'sneakers', heightPct: '118', legLenPct: '116', footPct: '80', calfPct: '120', garmentEasePct: '100', frameBlendPct: '100' },
    { shoeStyle: 'loafers', heightPct: '118', legLenPct: '116', footPct: '120', calfPct: '78', garmentEasePct: '100', frameBlendPct: '-100' },
    { shoeStyle: 'sandals', bottomStyle: 'shorts', footPct: '80', calfPct: '80', frameBlendPct: '-82' },
  ])(
    'keeps the whole cuff, skin and $shoeStyle separate through a deep bend',
    (look) => {
      const rig = make(look);
      try {
        expect(rig.root.getObjectByName('shoes')).toBeDefined();
        rig.setDetailViewDistance?.(0.35);
        const sample = bandProbe(rig, rig.root.getObjectByName('torso_skin') as SkinnedMesh, 'feet');
        let t = 0;
        for (let i = 0; i < 4; i++) rig.update(1 / 60, (t += 1 / 60));
        for (const key of ['squat-stand', 'sit-couch-relax', 'squat-deep', 'squat-stand'] as const) {
          rig.applyPose!(BUILTIN_POSES[key]);
          rig.setAnimationState!({ bodyLoop: 'pose-static' });
          for (let f = 1; f <= 34; f++) {
            rig.update(1 / 60, (t += 1 / 60));
            if (![5, 12, 34].includes(f)) continue;
            rig.root.updateMatrixWorld(true);
            const row = sample(false);
            expect(row.cloth).toBeGreaterThan(0);
            expect(row.counts, key + ' ' + f).toEqual({ skin: 0, cloth: 0, mixed: 0, visible: 0 });
          }
        }
      } finally {
        rig.dispose();
      }
    },
    20000,
  );
});

describe('grounded species motion', () => {
  it.each(['anthro-equine', 'anthro-canine', 'anthro-avian'] as const)(
    'uses the visible %s digits for walking and allows running flight on a transformed stage',
    (speciesModel) => {
      const rig = make({ speciesModel });
      try {
        const root = rig.root;
        root.position.set(0.15, 0.53, -0.3);
        root.rotation.y = 0.4;
        root.scale.setScalar(1.21);
        const soles: Mesh[] = [];
        root.traverseVisible((obj) => {
          if (obj instanceof Mesh && /^species_(hoof|pad|digit)_[lr]/.test(obj.name)) soles.push(obj);
        });
        expect(soles.length).toBe(speciesModel === 'anthro-equine' ? 2 : speciesModel === 'anthro-avian' ? 8 : 10);
        const point = new Vector3();
        let time = 0;
        for (const bodyLoop of ['walk', 'run', 'jog', 'walk'] as const) {
          rig.setAnimationState!({ bodyLoop });
          let flight = 0;
          for (let frame = 0; frame < 48; frame++) {
            rig.update(1 / 30, (time += 1 / 30));
            root.updateMatrixWorld(true);
            let low = Infinity;
            for (const mesh of soles) {
              const position = mesh.geometry.getAttribute('position');
              for (let i = 0; i < position.count; i++) {
                point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
                low = Math.min(low, point.y - root.position.y);
              }
            }
            const contacts = rig.getStageContacts!();
            expect(contacts).toHaveLength(2);
            expect(Math.min(...contacts.map((p) => p.y)) - root.position.y).toBeCloseTo(low, 6);
            expect(low).toBeGreaterThanOrEqual(-1e-6);
            flight = Math.max(flight, low);
          }
          if (bodyLoop === 'walk') expect(flight).toBeLessThan(1e-6);
          else expect(flight).toBeGreaterThan(0.01);
        }
      } finally {
        rig.dispose();
      }
    },
  );

  it.each(['angel', 'human', 'anthro-avian', 'anthro-equine'] as const)(
    'allows %s to lie flat and recover without dropping through the floor',
    (speciesModel) => {
      const rig = make({ speciesModel });
      try {
        const hips = rig.root.getObjectByName('hips')!;
        const point = new Vector3();
        let previous: number | undefined;
        let time = 0;
        for (const bodyLoop of ['idle', 'lying', 'idle', 'sleeping', 'seated'] as const) {
          rig.setAnimationState!({ bodyLoop });
          for (let i = 0; i < 52; i++) {
            rig.update(1 / 60, (time += 1 / 60));
            rig.root.updateMatrixWorld(true);
            if (previous !== undefined) expect(Math.abs(hips.position.y - previous)).toBeLessThan(0.08);
            previous = hips.position.y;
            if (bodyLoop !== 'lying' && bodyLoop !== 'sleeping') continue;
            let low = Infinity;
            rig.root.traverseVisible((mesh) => {
              if (!(mesh instanceof Mesh) || !/^(shoes|species_(hoof|pad|digit|tail_mesh|harpy_plumage_ruff|wing_))/.test(mesh.name)) return;
              const positions = mesh.geometry.getAttribute('position');
              for (let j = 0; j < positions.count; j++) {
                mesh.getVertexPosition(j, point).applyMatrix4(mesh.matrixWorld);
                low = Math.min(low, point.y);
              }
            });
            expect(Number.isFinite(low)).toBe(true);
            expect(low).toBeGreaterThanOrEqual(-0.001);
          }
          if (bodyLoop === 'lying' || bodyLoop === 'sleeping') expect(hips.rotation.x).toBeLessThan(-1.4);
          if (bodyLoop === 'idle') expect(Math.abs(hips.rotation.x)).toBeLessThan(0.1);
        }
      } finally {
        rig.dispose();
      }
    },
  );

  it('uses time-based recovery from a side-view couch at high refresh rates', () => {
    const rig = make({ speciesModel: 'anthro-equine' });
    try {
      rig.root.position.y = 0.53;
      rig.root.scale.setScalar(1.21);
      rig.applyPose!(BUILTIN_POSES['sit-couch-relax']);
      rig.setAnimationState!({ bodyLoop: 'pose-static' });
      let t = 0;
      for (let i = 0; i < 90; i++) rig.update(1 / 120, (t += 1 / 120));
      const hips = rig.root.getObjectByName('hips')!;
      const seat = hips.position.y;
      let previous = seat;
      rig.setAnimationState!({ bodyLoop: 'walk' });
      for (let i = 0; i < 72; i++) {
        rig.update(1 / 120, (t += 1 / 120));
        expect(Math.abs(hips.position.y - previous)).toBeLessThan(0.03);
        previous = hips.position.y;
      }
      expect(hips.position.y - seat).toBeGreaterThan(0.25);
    } finally {
      rig.dispose();
    }
  });

  it('keeps both trouser hems free of sharp hanging corners above raised heels', () => {
    const rig = make({ speciesModel: 'anthro-equine' });
    try {
      rig.setAnimationState!({ bodyLoop: 'pose-static' });
      rig.update(1 / 60, 1 / 60);
      rig.root.updateMatrixWorld(true);
      const shin = rig.root.getObjectByName('shin') as SkinnedMesh;
      const index = shin.geometry.index!;
      const rim = new Map<number, Set<number>>();
      const toggle = (a: number, b: number) => {
        const edges = rim.get(a) ?? new Set<number>();
        if (!edges.delete(b)) edges.add(b);
        rim.set(a, edges);
      };
      for (let i = 0; i < index.count; i += 3) {
        for (let j = 0; j < 3; j++) {
          const a = index.getX(i + j),
            b = index.getX(i + ((j + 1) % 3));
          toggle(a, b);
          toggle(b, a);
        }
      }
      const at = (i: number) => shin.getVertexPosition(i, new Vector3()).applyMatrix4(shin.matrixWorld);
      for (const side of ['l', 'r']) {
        const ankle = rig.root.getObjectByName(side + 'Foot')!.getWorldPosition(new Vector3());
        const hem = [...rim.keys()].filter((i) => rim.get(i)!.size === 2 && at(i).distanceTo(ankle) < 0.12);
        expect(hem.length).toBeGreaterThan(12);
        const tip = hem.reduce((a, b) => (at(b).y < at(a).y ? b : a));
        const [u, v] = [...rim.get(tip)!].map((i) => at(i).sub(at(tip)));
        expect(u!.angleTo(v!)).toBeGreaterThan(Math.PI / 2);
      }
    } finally {
      rig.dispose();
    }
  });
});
