import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, type SkinnedMesh, type BufferAttribute } from 'three';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';

function subject() {
  const pal = rigPaletteFromVisualSpec({ hairBack: 'cropped', topStyle: 'blazer' }, { age: 32, dressState: 'clothed' });
  const rig = buildProceduralAnimeRig({ ...pal, energyPct: 100 }, resolveArtStyle('soft-anime-cel').render);
  const mesh = (name: string) => rig.root.getObjectByName(name) as SkinnedMesh;
  const attr = (name: string) => mesh(name).geometry.getAttribute('position') as BufferAttribute;
  const skin = attr('head_skin'),
    lashes = attr('eyelashes');
  type State = Parameters<NonNullable<typeof rig.setAnimationState>>[0];
  const pose = (eyes: State['eyes'] = {}, face: State['face'] = {}) => {
    rig.setAnimationState!({
      eyes: { gazeMode: 'manual', blinkL: 0, blinkR: 0, wideEyes: 0, eyeSquint: 0, ...eyes },
      face: { smile: 0, frown: 0, pout: 0, browsUp: 0, browsFurrow: 0, neckStrain: 0, ...face },
    });
    rig.update(0, 0);
    rig.root.updateMatrixWorld(true);
  };
  pose();
  pose();
  const initial = new Float32Array(skin.array);
  const hairs = new Float32Array(lashes.array);
  const delta = (side = 0, a = skin, base = initial) => {
    let max = 0;
    for (let i = 0; i < a.count; i++) {
      if (side && base[i * 3]! * side <= 0) continue;
      const d = Math.hypot(a.getX(i) - base[i * 3]!, a.getY(i) - base[i * 3 + 1]!, a.getZ(i) - base[i * 3 + 2]!);
      max = Math.max(d, max);
    }
    return 1000 * max;
  };
  return { rig, mesh, skin, lashes, pose, delta, lash: (side: number) => delta(side, lashes, hairs) };
}

describe('Independent eyelids and authored expressions', () => {
  it.each([1, -1])('keeps the opposite eyelid and lashes still on a unilateral blink (%i)', (side) => {
    const { rig, pose, delta, lash } = subject();
    try {
      pose(side === 1 ? { blinkL: 1 } : { blinkR: 1 });
      expect(delta(side)).toBeGreaterThan(5);
      expect(delta(-side)).toBeLessThan(0.001);
      expect(lash(side)).toBeGreaterThan(1);
      expect(lash(-side)).toBeLessThan(0.001);
      pose();
      expect(delta()).toBeLessThan(0.001);
      expect(lash(0)).toBeLessThan(0.001);
    } finally {
      rig.dispose();
    }
  });

  it('keeps fine manual lid adjustments even while the pose and clock are unchanged', () => {
    const { rig, pose, delta, skin } = subject();
    try {
      pose({ blinkL: 0.02 });
      expect(delta(1)).toBeGreaterThan(0.05);
      const once = delta(1);
      pose({ blinkL: 0.021 });
      expect(delta(1)).toBeGreaterThan(once);
      const version = skin.version;
      pose({ blinkL: 0.021 });
      expect(skin.version).toBe(version);
    } finally {
      rig.dispose();
    }
  });

  it.each(['smile', 'frown', 'pout', 'browsUp', 'browsFurrow', 'neckStrain', 'wideEyes', 'eyeSquint'])(
    'updates %s immediately at a fixed time and recovers on release',
    (key) => {
      const { rig, skin, pose, delta } = subject();
      try {
        const apply = () => (key === 'wideEyes' || key === 'eyeSquint' ? pose({ [key]: 0.82 }) : pose({}, { [key]: 0.82 }));
        apply();
        expect(delta()).toBeGreaterThan(0.08);
        const version = skin.version;
        apply();
        expect(skin.version).toBe(version);
        pose();
        expect(delta()).toBeLessThan(0.001);
      } finally {
        rig.dispose();
      }
    },
  );

  it('culls only the closed globe and restores both eyes after opening or turning back', () => {
    const { rig, mesh, pose } = subject();
    const camera = new PerspectiveCamera(30, 1, 0.01, 10);
    const read = (z = 1) => {
      camera.position.set(0, 1.6, z);
      camera.updateMatrixWorld();
      rig.updateVisibility!(camera);
      return ['lEyeBall', 'rEyeBall', 'eyelashes'].map((name) => mesh(name).visible);
    };
    try {
      pose({ blinkL: 1 });
      expect(read()).toEqual([false, true, true]);
      pose({ blinkR: 1 });
      expect(read()).toEqual([true, false, true]);
      pose({ blinkL: 1, blinkR: 1 });
      expect(read()).toEqual([false, false, true]);
      pose();
      expect(read(-1)).toEqual([false, false, false]);
      expect(read()).toEqual([true, true, true]);
    } finally {
      rig.dispose();
    }
  });
});

describe('Fitted lid ink', () => {
  it('tracks the upper margin independently and restores both curves after a wink', () => {
    const { mesh, pose, skin } = subject();
    const material = mesh('head_skin').material;
    if (!Array.isArray(material)) throw Error('Expected grouped skin');
    const values = material[0]!.userData.liner.uLidLine.value as import('three').Vector4[];
    const initial = values.map((v) => v.clone());
    for (const left of [true, false]) {
      const moving = left ? 5 : 18;
      const still = left ? 18 : 5;
      const vertex = left ? 2349 : 2;
      for (const weight of [0.1, 0.5, 1, 0.6]) {
        pose(left ? { blinkL: weight } : { blinkR: weight });
        const point = values[moving]!;
        expect(point.y).toBeLessThan(initial[moving]!.y);
        expect(point.y - point.w * 0.44).toBeCloseTo(skin.getY(vertex), 7);
        expect(point.z).toBeCloseTo(skin.getZ(vertex), 7);
        expect(point.w).toBeCloseTo(initial[moving]!.w, 4);
        expect(values[still]).toEqual(initial[still]);
      }
      pose();
      expect(values).toEqual(initial);
    }
  });

  it('updates line weight in place when makeup changes on a closed eye', () => {
    const { rig, mesh, pose } = subject();
    const material = mesh('head_skin').material;
    if (!Array.isArray(material)) throw Error('Expected grouped skin');
    const line = material[0]!.userData.liner.uLidLine.value as import('three').Vector4[];
    pose({ blinkL: 1 });
    rig.setMakeup!({ eyelinerStyle: 'tightline' });
    const tight = line[5]!.clone();
    rig.setMakeup!({ eyelinerStyle: 'dramatic' });
    expect(line[5]!.w).toBeGreaterThan(tight.w);
    expect(line[5]!.z).toEqual(tight.z);
    rig.setMakeup!({ eyelinerStyle: 'tightline' });
    expect(line[5]).toEqual(tight);
  });
});
