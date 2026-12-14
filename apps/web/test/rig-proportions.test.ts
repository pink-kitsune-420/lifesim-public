import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { rigPaletteFromVisualSpec, rigDimensions, rigDimensionKeys, visualSpecFromCharacter, type RigPalette } from '@lifesim/bundled';
import { evaluateUniversalHuman, resolveStyleProfile, buildFittedGarmentGeometry, GARMENT_BITS } from '../src/lib/rig3d';
import { captureShape, shapeAt } from '../src/lib/body-shape';
import { render, adultPalette } from './port-test-utils';
const fit = (changes: Partial<RigPalette>) => evaluateUniversalHuman({ ...adultPalette(), ...changes }, render, resolveStyleProfile(render));
const rest = fit({});
const bone = (ev: typeof rest, i: number) => new Vector3().fromArray(ev.joints, i * 3);
const dist = (ev: typeof rest, a: number, b: number) => bone(ev, a).distanceTo(bone(ev, b));
describe('Shared body proportions', () => {
  it('keeps a saved endpoint in the palette and progression', () => {
    const look = Object.fromEntries(rigDimensionKeys.map((k) => [k, String(rigDimensions[k][2])]));
    const spec = visualSpecFromCharacter({ id: 'test', flags: { visualLook: look } });
    expect(spec).toMatchObject(look);
    const p = rigPaletteFromVisualSpec(spec, { age: 28 });
    const point = captureShape('', p, [], {}, look);
    expect(shapeAt([point], 0, [], {}, p).look).toMatchObject(look);
  });
  it('scales adjacent segments independently and carries the fingers', () => {
    const ev = fit({ upperArmLenPct: 115, forearmLenPct: 85, handPct: 120 });
    expect(dist(ev, 6, 7) / dist(rest, 6, 7)).toBeCloseTo(1.15, 5);
    expect(dist(ev, 7, 8) / dist(rest, 7, 8)).toBeCloseTo(0.85, 5);
    expect(dist(ev, 8, 21) / dist(rest, 8, 21)).toBeCloseTo(1.2, 5);
    expect(dist(ev, 13, 14)).toBeCloseTo(dist(rest, 13, 14), 6);
    expect(dist(ev, 9, 10)).toBeCloseTo(dist(rest, 9, 10), 6);
  });
  it('retargets feet, facial parts, the floor and trouser weights', () => {
    const ev = fit({ legLenScale: 1.14, upperLegLenPct: 112, lowerLegLenPct: 88, footPct: 118, torsoLenScale: 1.1, headScale: 1.13 });
    expect(dist(ev, 13, 14) / dist(rest, 13, 14)).toBeCloseTo(1.14 * 1.12, 5);
    expect(dist(ev, 14, 15) / dist(rest, 14, 15)).toBeCloseTo(1.14 * 0.88, 5);
    expect(dist(ev, 15, 39) / dist(rest, 15, 39)).toBeCloseTo(1.18, 5);
    expect(ev.eyeCenterL.distanceTo(ev.eyeCenterR) / rest.eyeCenterL.distanceTo(rest.eyeCenterR)).toBeCloseTo(1.13, 5);
    expect(Math.min(...ev.bodyPos.filter((_, i) => i % 3 === 1))).toBeCloseTo(0, 6);
    const trousers = (e: typeof ev) => buildFittedGarmentGeometry(e, { bitMask: GARMENT_BITS.TROUSERS, offsetM: 0.006 });
    const a = trousers(rest),
      b = trousers(ev);
    expect(b.getAttribute('skinIndex').array).toEqual(a.getAttribute('skinIndex').array);
    expect(b.getAttribute('position').array).not.toEqual(a.getAttribute('position').array);
    a.dispose();
    b.dispose();
  });
  it('does not edit the shared decoded rest mesh', () => {
    const before = rest.bodyPos.slice();
    for (const k of rigDimensionKeys) {
      if (k.startsWith('garment')) continue;
      const ev = fit({ [k]: rigDimensions[k][2] });
      expect(ev.bodyPos.every(Number.isFinite), k).toBe(true);
      expect(
        ev.bodyPos.some((v, i) => Math.abs(v - before[i]!) > 1e-5),
        k,
      ).toBe(true);
    }
    expect(fit({}).bodyPos).toEqual(before);
  });
});

it('updates nearby body colliders and removes them on separation, swap and disposal', async () => {
  const { createBodyCollisionGroup, buildProceduralAnimeRig } = await import('../src/lib/rig3d');
  const actors = [1, 2, 3].map((i) => buildProceduralAnimeRig({ ...adultPalette(), dressState: 'clothed', heightScale: 0.8 + i * 0.1 }, render));
  const [a, b, c] = actors;
  const link = createBodyCollisionGroup('group');
  try {
    link.update(actors);
    const shapes = a!.getSceneColliders!();
    expect(shapes.some((s) => s.id.startsWith('group:1'))).toBe(true);
    expect(shapes.some((s) => s.id.startsWith('group:2'))).toBe(true);
    expect(shapes.some((s) => s.id.startsWith('group:0'))).toBe(false);
    b!.root.position.x = 4;
    link.update([a!, b!]);
    for (const actor of [a, b, c]) expect(actor!.getSceneColliders!()).toHaveLength(0);
    b!.root.position.x = 0;
    link.update([b!, a!]);
    link.dispose();
    expect(b!.getSceneColliders!()).toHaveLength(0);
  } finally {
    link.dispose();
    actors.forEach((actor) => actor.dispose());
  }
});

it('measures symmetric world-space actor clearance without applying forces or using incomplete poses', async () => {
  const { measureBodyClearance, buildProceduralAnimeRig } = await import('../src/lib/rig3d');
  const actor = buildProceduralAnimeRig({ ...adultPalette(), dressState: 'clothed' }, render);
  try {
    const a = actor.getJointWorldPositions();
    const b = actor.getJointWorldPositions();
    const same = measureBodyClearance(a, b)!;
    expect(same.overlaps).toBeGreaterThan(10);
    expect(same.gapMm).toBeLessThan(0);
    for (const p of Object.values(b)) p.x += 1.5;
    const far = measureBodyClearance(a, b)!;
    expect(far.overlaps).toBe(0);
    expect(far.gapMm).toBeGreaterThan(0);
    expect(measureBodyClearance(b, a)!.gapMm).toBeCloseTo(far.gapMm, 7);
    expect(actor.getSceneColliders!()).toHaveLength(0);
    expect(measureBodyClearance(a, {})).toBeNull();
    b.lHip!.x = Number.NaN;
    expect(measureBodyClearance(a, b)).toBeNull();
  } finally {
    actor.dispose();
  }
});

it('protects the inner thigh seam during asymmetric scaling', () => {
  const p = rigPaletteFromVisualSpec(
    {
      frameBlendPct: '-37',
      hipPct: '104',
      buildPct: '97',
      bodyFatPct: '76',
      muscleTonePct: '40',
      thighPct: '109',
      thighBalancePct: '-34',
      upperLegLenPct: '94',
      lowerLegLenPct: '109',
      hipDepthPct: '98',
      torsoLenPct: '99',
      heightPct: '104',
    },
    { actorId: 'body-sweep', age: 28 },
  );
  const mesh = fit(p);
  const point = (k: number) => new Vector3().fromArray(mesh.bodyPos, k * 3);
  expect(point(4375).distanceTo(point(4374))).toBeGreaterThan(0.001);
});
