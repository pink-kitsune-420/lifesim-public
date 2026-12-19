import { runFixture } from '../../../scripts/rig-audit-fixture.mjs';
import { describe, expect, it } from 'vitest';
import { Vector3, type SkinnedMesh } from 'three';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { hairProbe } from '../../../scripts/rig-hair-probe.mjs';

const render = resolveArtStyle('soft-anime-cel').render;
type Look = Parameters<typeof rigPaletteFromVisualSpec>[0];
function make(hairBack: NonNullable<Look['hairBack']>, traits: Look = {}, fitScope?: object) {
  const palette = rigPaletteFromVisualSpec(
    { hairBack, hairTexture: 'straight', hairBangs: 'wispy', hairColor: 'espresso', topStyle: 'blazer', bottomStyle: 'jeans', ...traits },
    { age: 32, dressState: 'clothed' },
  );
  expect(palette.hairBack).toBe(hairBack);
  return buildProceduralAnimeRig(palette, render, { fitScope });
}
type Rig = ReturnType<typeof make>;
const cap = (rig: Rig) => rig.root.getObjectByName('hair_cap') as SkinnedMesh;
function check(rig: Rig) {
  const { metrics, parts } = hairProbe(rig);
  expect(metrics).toMatchObject({
    self: 0,
    cords: 0,
    folded: 0,
    slivers: 0,
    shortEdges: 0,
    flat: 0,
    open: 0,
    detached: 0,
    loose: 0,
    looseTies: 0,
    head: 0,
    body: 0,
    fabric: 0,
  });
  expect(metrics.faces).toBeGreaterThan(0);
  for (const part of parts) {
    expect(part.worstQuality).toBeGreaterThanOrEqual(0.06);
    expect(part.areaMm2).toBeGreaterThan(0);
    if (part.rings) expect(part.thicknessMm).toBeGreaterThanOrEqual(0.25);
  }
  return metrics;
}
describe('Fitted hair', () => {
  it.each([
    ['cropped', 'blunt', 'straight'],
    ['chin-bob', 'curtain', 'wavy'],
    ['shoulder', 'side-swept', 'coily'],
    ['top-bun', 'pushed-back', 'curly'],
    ['low-ponytail', 'parted', 'straight'],
    ['half-up', 'none', 'curly'],
  ] as const)(
    'keeps the %s sections open in thickness, closed at both ends and attached',
    (back, hairBangs, hairTexture) => {
      const rig = make(back, { hairTexture, hairBangs });
      try {
        check(rig);
      } finally {
        rig.dispose();
      }
    },
    15000,
  );

  it.each(['shoulder', 'mid-back', 'waist-long', 'half-up'] as const)(
    'keeps wavy %s lengths outside the blazer on a compact tilt',
    (back) => {
      const rig = make(back, { heightPct: '82', headPct: '86', hairTexture: 'wavy' });
      try {
        rig.root.getObjectByName('head')!.rotation.set(-0.28, -0.42, -0.2);
        check(rig);
      } finally {
        rig.dispose();
      }
    },
    15000,
  );

  it('keeps the plaits and bands outside the moving blazer on alternate strides', () => {
    const collection = { braids: { topStyle: 'blazer', hairBangs: 'wispy', hairBack: 'twin-braids', hairTexture: 'straight' } };
    let observed = 0;
    runFixture(
      'braids',
      (rig) => (pose) => {
        if (pose !== 'walk' && pose !== 'reaching') return;
        check(rig);
        observed++;
      },
      { cycles: 2, collection },
    );
    expect(observed).toBe(6);
  }, 30000);

  it('keeps both braid bands on the cords and off a large blazer', () => {
    const rig = make('twin-braids', { heightPct: '118', headPct: '114' });
    try {
      expect(rig.root.getObjectByName('hair_back')!.children).toHaveLength(2);
      for (const tilt of [0, 0.32, -0.28]) {
        rig.root.getObjectByName('head')!.rotation.x = tilt;
        expect(check(rig).roots).toBeGreaterThan(0);
      }
    } finally {
      rig.dispose();
    }
  }, 20000);

  it('rests the braids on the worn top and refits them when the top changes', () => {
    const scope = {};
    const tee = make('twin-braids', { topStyle: 'tee' }, scope);
    const front = (rig: Rig) => {
      const position = cap(rig).geometry.getAttribute('position');
      let z = -Infinity;
      for (let i = 0; i < position.count; i++) z = Math.max(z, position.getZ(i));
      return z;
    };
    const teeFront = front(tee);
    tee.dispose();
    const blazer = make('twin-braids', {}, scope),
      fresh = make('twin-braids');
    try {
      // The lapel stands proud of a tee, so the cached tee braids must not be reused.
      expect(front(blazer)).toBeGreaterThan(teeFront + 0.01);
      expect(front(blazer)).toBe(front(fresh));
      check(blazer);
    } finally {
      blazer.dispose();
      fresh.dispose();
    }
  }, 20000);

  it('lets long side locks clear the lapel when the head nods and turns together', () => {
    const rig = make('mid-back', { headPct: '114', bodyFatPct: '75' });
    try {
      rig.root.getObjectByName('head')!.rotation.set(0.32, 0.42, 0.2);
      check(rig);
    } finally {
      rig.dispose();
    }
  }, 15000);

  it('keeps the nape on the head while the rear drape follows the torso and resets after a turn', () => {
    const rig = make('waist-long', { heightPct: '82', headPct: '86', hairTexture: 'coily' });
    try {
      const hair = cap(rig);
      expect(hair.isSkinnedMesh).toBe(true);
      const weight = hair.geometry.getAttribute('skinWeight');
      let low = Infinity,
        high = -Infinity,
        error = 0;
      for (let i = 0; i < weight.count; i++) {
        low = Math.min(low, weight.getX(i));
        high = Math.max(high, weight.getX(i));
        error = Math.max(error, Math.abs(weight.getX(i) + weight.getY(i) + weight.getZ(i) + weight.getW(i) - 1));
      }
      expect(error).toBeLessThan(1e-6);
      expect(low).toBe(0);
      expect(high).toBe(1);
      const head = rig.root.getObjectByName('head')!;
      const read = () => {
        rig.root.updateMatrixWorld(true);
        return [0, weight.count - 9].map((i) => hair.getVertexPosition(i, new Vector3()).applyMatrix4(hair.matrixWorld));
      };
      const rest = read();
      head.rotation.set(0.32, 0.42, 0.2);
      const nod = read();
      expect(rest[0]!.distanceTo(nod[0]!)).toBeGreaterThan(0.01);
      expect(rest[1]!.distanceTo(nod[1]!)).toBeLessThan(1e-6);
      expect(check(rig).extension).toBeLessThan(50);
      head.rotation.set(0, 0, 0);
      const reset = read();
      expect(rest[0]!.distanceTo(reset[0]!)).toBeLessThan(1e-6);
      expect(rest[1]!.distanceTo(reset[1]!)).toBeLessThan(1e-6);
    } finally {
      rig.dispose();
    }
  }, 15000);

  it('rebinds cached lengths to the live rig after a colour edit and invalidates them for a new torso', () => {
    const scope = {};
    const first = make('waist-long', {}, scope);
    const a = cap(first);
    first.dispose();
    const recolour = make('waist-long', { hairColor: 'auburn' }, scope);
    const b = cap(recolour);
    const same = (p: SkinnedMesh, q: SkinnedMesh, key: string) => {
      const x = p.geometry.getAttribute(key).array,
        y = q.geometry.getAttribute(key).array;
      return x !== y && x.length === y.length && x.every((v, i) => Object.is(v, y[i]));
    };
    try {
      expect(b.skeleton).toBeDefined();
      expect(b.skeleton).not.toBe(a.skeleton);
      expect(b.skeleton.bones).toContain(recolour.root.getObjectByName('head'));
      for (const key of ['position', 'skinIndex', 'skinWeight']) expect(same(a, b, key), key).toBe(true);
    } finally {
      recolour.dispose();
    }
    const traits = { torsoLenPct: '112', shoulderPct: '120', heightPct: '118' };
    const changed = make('waist-long', traits, scope),
      fresh = make('waist-long', traits);
    try {
      expect(same(b, cap(changed), 'position')).toBe(false);
      for (const key of ['position', 'skinIndex', 'skinWeight']) expect(same(cap(changed), cap(fresh), key), key).toBe(true);
    } finally {
      changed.dispose();
      fresh.dispose();
    }
  }, 20000);
});
