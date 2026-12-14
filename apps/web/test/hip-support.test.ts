import { BufferAttribute, BufferGeometry, Vector3, type SkinnedMesh } from 'three';
import { describe, expect, it } from 'vitest';
import { BUILTIN_POSES } from '@lifesim/bundled';
import { legBendRegions } from '../src/lib/rig3d/leg-bend';
import { createHipSupport, hipSupportAmount } from '../src/lib/rig3d/hip-support';
import { REST_POSE_SIGNALS as rest } from '../src/lib/rig3d/surface-regions';
import { adultPalette, examplePortSpec, useAdultEdition, withPortRig } from './port-test-utils';

const zone = { center: new Vector3(), radiusMm: { x: 100, y: 150, z: 90 } };
const bones = { hips: 0, left: 1, right: 2 };
const seated = { ...rest, hipFlexL: 1, hipFlexR: 1 };

function fixture() {
  const geometry = new BufferGeometry();
  const positions = new Float32Array([0, 0, 0, 0.075, 0, 0, 0, 0, 0.15, 0, 0, 0]);
  const weights = new BufferAttribute(new Float32Array(Array(4).fill([0.4, 0.3, 0.2, 0.1]).flat()), 4);
  const indices = new BufferAttribute(new Uint16Array([0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 4, 1, 2, 3]), 4);
  geometry.setAttribute('skinIndex', indices);
  geometry.setAttribute('skinWeight', weights);
  const original = weights.array.slice();
  const support = createHipSupport(geometry, positions, [zone, zone], bones)!;
  return { geometry, positions, weights, original, support };
}

describe('optional hip support', () => {
  useAdultEdition('test.hip-support.adult');
  it('uses finite, bounded responses for flexion, inward motion and spread', () => {
    expect(hipSupportAmount(0, 0)).toBe(0);
    expect(hipSupportAmount(NaN, 0)).toBe(0);
    expect(hipSupportAmount(1, Infinity)).toBe(0);
    expect(hipSupportAmount(1, 0.42)).toBe(0);
    expect(hipSupportAmount(0, -0.1)).toBeGreaterThan(0);
    expect(hipSupportAmount(0.25, 0)).toBeCloseTo(hipSupportAmount(1, 0) / 2);
    expect(hipSupportAmount(1, -1)).toBeLessThan(1);
  });

  it('merges overlaps, conserves weights and leaves springs, distant and hipless vertices alone', () => {
    const { weights, original, support } = fixture();
    support.update(seated);
    expect(weights.getX(0)).toBeCloseTo(0.4 + 0.5 * hipSupportAmount(1, 0));
    expect(weights.getX(1)).toBeCloseTo(0.4 + 0.25 * hipSupportAmount(1, 0));
    for (let i = 0; i < 2; i++) {
      expect(weights.getW(i)).toBe(original[4 * i + 3]);
      expect(weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i)).toBeCloseTo(1, 6);
    }
    expect(weights.array.slice(8)).toEqual(original.slice(8));
    support.dispose();
    expect(weights.array).toEqual(original);
  });

  it('changes sides without accumulating drift and skips unchanged uploads', () => {
    const { weights, original, support } = fixture();
    support.update(rest);
    expect(weights.version).toBe(0);
    for (let i = 0; i < 100; i++) {
      support.update({ ...rest, hipFlexL: 1 });
      expect(weights.getY(0)).toBeLessThan(0.3);
      expect(weights.getZ(0)).toBe(original[2]);
      support.update({ ...rest, hipFlexR: 1 });
      expect(weights.getY(0)).toBe(original[1]);
      expect(weights.getZ(0)).toBeLessThan(0.2);
    }
    const version = weights.version;
    support.update({ ...rest, hipFlexR: 1 });
    expect(weights.version).toBe(version);
    support.update(rest);
    expect(weights.array).toEqual(original);
  });

  it('adopts a new soft-tissue paint and never undoes a later external repaint', () => {
    const { weights, original, support } = fixture();
    support.update(seated);
    weights.array.set(original);
    weights.setXYZW(0, 0.15, 0.25, 0.35, 0.25);
    weights.needsUpdate = true;
    const next = weights.array.slice();
    support.update(seated);
    expect(weights.getX(0)).toBeGreaterThan(0.15);
    support.update(rest);
    expect(weights.array).toEqual(next);
    support.update(seated);
    weights.array.set(original);
    weights.needsUpdate = true;
    support.dispose();
    expect(weights.array).toEqual(original);
  });

  it('borrows only zero padding and restores both attributes across a release or disposal', () => {
    const { geometry, weights, support } = fixture();
    const index = geometry.getAttribute('skinIndex') as BufferAttribute;
    index.setXYZW(3, 1, 1, 2, 3);
    weights.setXYZW(3, 0, 0.7, 0.2, 0.1);
    const ids = index.array.slice();
    const paint = weights.array.slice();
    support.update(seated);
    expect(index.getX(3)).toBe(bones.hips);
    expect(weights.getX(3)).toBeCloseTo(0.9 * hipSupportAmount(1, 0));
    expect(weights.getW(3)).toBe(paint[15]);
    const version = index.version;
    support.update({ ...rest, hipFlexR: 1 });
    expect(index.version).toBe(version);
    expect(weights.getX(3)).toBeCloseTo(0.2 * hipSupportAmount(1, 0));
    support.update(rest);
    expect(index.array).toEqual(ids);
    expect(weights.array).toEqual(paint);
    support.update(seated);
    support.dispose();
    expect(index.array).toEqual(ids);
    expect(weights.array).toEqual(paint);
  });

  it('releases padding on a weights-only repaint and respects a newly occupied slot', () => {
    const { geometry, weights, support } = fixture();
    const index = geometry.getAttribute('skinIndex') as BufferAttribute;
    weights.setXYZW(3, 0, 0.8, 0.1, 0.1);
    const paint = weights.array.slice();
    support.update(seated);
    weights.array.set(paint);
    weights.needsUpdate = true;
    support.update(rest);
    expect(index.getX(3)).toBe(4);
    support.update(seated);
    weights.array.set(paint);
    index.setX(3, 5);
    index.needsUpdate = weights.needsUpdate = true;
    support.dispose();
    expect(index.getX(3)).toBe(5);
    expect(weights.array).toEqual(paint);
  });

  it('blends the extra footprint per side only on inward movement and never adds zones twice', () => {
    const { geometry, positions, weights, original } = fixture();
    const extended = { ...zone, inwardRadiusMm: { x: 100, y: 150, z: 300 } };
    const support = createHipSupport(geometry, positions, [extended, zone, extended], bones)!;
    support.update(seated);
    expect(weights.getY(2)).toBe(original[9]);
    support.update({ ...seated, hipAbductL: -0.26 });
    expect(weights.getY(2)).toBeCloseTo(0.3 * (1 - 0.98 / 2));
    support.update({ ...seated, hipAbductL: -0.45 });
    expect(weights.getY(2)).toBeCloseTo(0.3 * 0.02);
    expect(weights.getZ(2)).toBe(original[10]);
    support.update({ ...seated, hipAbductL: 0.3 });
    expect(weights.getY(2)).toBe(original[9]);
    support.dispose();
    expect(weights.array).toEqual(original);
  });

  it('supports an offset front crease and a tilted inner zone without affecting the opposite leg', () => {
    const { geometry, positions, weights, original } = fixture();
    const volume = { x: 50, y: 50, z: 100, offsetZ: 100, slope: 1, offsetY: -50, core: 0.6 };
    const front = createHipSupport(geometry, positions, [{ ...zone, frontRadiusMm: volume }], bones)!;
    front.update({ ...rest, hipFlexL: 1 });
    expect(weights.getY(2)).toBeCloseTo(0.3 * 0.02);
    expect(weights.getZ(2)).toBe(original[10]);
    front.dispose();
    const inner = createHipSupport(geometry, positions, [{ ...zone, inwardRadiusMm: volume }], bones)!;
    inner.update(seated);
    expect(weights.getY(2)).toBe(original[9]);
    inner.update({ ...rest, hipAbductL: -0.5 });
    expect(weights.getY(2)).toBeCloseTo(0.3 * 0.02);
    inner.dispose();
    expect(weights.array).toEqual(original);
  });

  it('uses signed support bands only within the main footprint and ignores malformed widths', () => {
    const { geometry, positions, weights, original } = fixture();
    const band = { x: 40, y: 50, z: 30, amount: -0.1 };
    const support = createHipSupport(
      geometry,
      positions,
      [{ ...zone, bandsMm: [band, { ...band, x: 0 }, { ...band, y: Infinity }, { ...band, z: NaN }, { ...band, amount: 5 }] }],
      bones,
    )!;
    support.update(seated);
    expect(weights.getX(0)).toBeCloseTo(0.4 + 0.5 * 0.98 * 0.9, 6);
    expect(weights.getX(2)).toBe(original[8]);
    support.dispose();
    expect(weights.array).toEqual(original);
  });

  it('retains a fraction of inward support separately per thigh through a forward bend', () => {
    const { geometry, positions, weights, original } = fixture();
    const inwardRadiusMm = { x: 200, y: 200, z: 200 };
    const support = createHipSupport(
      geometry,
      positions,
      [
        { ...zone, inwardRadiusMm, inwardHold: 0.5 },
        { ...zone, inwardRadiusMm, inwardHold: Infinity },
      ],
      bones,
    )!;
    support.update({ ...seated, hipAbductL: -0.08, hipAbductR: 0.2 });
    // At x=75 mm the normal volume is half strength and the inner one full.
    expect(weights.getY(1)).toBeCloseTo(0.3 * (1 - 0.98 * 0.75), 6);
    expect(weights.getZ(1)).toBeCloseTo(0.2 * (1 - hipSupportAmount(1, 0.2) * 0.5), 6);
    expect(weights.getX(1) + weights.getY(1) + weights.getZ(1) + weights.getW(1)).toBeCloseTo(1, 6);
    support.update({ ...seated, hipAbductL: 0.38, hipAbductR: 0.38 });
    expect(weights.array).toEqual(original);
  });

  it('delays release only inside an opted-in footprint and restores the spread leg', () => {
    const { geometry, positions, weights, original } = fixture();
    const small = { center: zone.center, radiusMm: { x: 50, y: 100, z: 100 }, spreadHold: 1 };
    const support = createHipSupport(geometry, positions, [zone, small, small], bones)!;
    const pose = { ...rest, hipFlexL: 1, hipAbductL: 0.23 };
    support.update(pose);
    expect(weights.getY(0)).toBeCloseTo(0.3 * 0.02);
    expect(weights.getZ(0)).toBe(original[2]);
    expect(weights.getY(1)).toBeCloseTo(0.3 * (1 - 0.5 * hipSupportAmount(1, 0.23)));
    const version = weights.version;
    support.update(pose);
    expect(weights.version).toBe(version);
    support.update({ ...pose, hipAbductL: 0.305 });
    expect(weights.getY(0)).toBeCloseTo(0.3 * (1 - 0.98 / 2));
    expect(weights.getX(0) + weights.getY(0)).toBeCloseTo(0.7);
    support.update({ ...pose, hipAbductL: 0.38 });
    expect(weights.array).toEqual(original);
    support.dispose();
  });

  it('bounds held spring weights and ignores invalid hold fractions', () => {
    const { geometry, positions, weights, original } = fixture();
    const pose = { ...rest, hipFlexL: 1, hipAbductL: 0.305 };
    for (const spreadHold of [0.8, 0, -1, 2, NaN]) {
      const support = createHipSupport(geometry, positions, [{ ...zone, spreadHold, springShare: 0.5 }], {
        ...bones,
        springSide: (i) => (i === 3 ? 0 : undefined),
      })!;
      support.update(pose);
      const amount = spreadHold === 0.8 ? 0.8 * 0.49 : hipSupportAmount(1, pose.hipAbductL);
      expect(weights.getW(0)).toBeCloseTo(0.1 * (1 - 0.5 * amount));
      expect(weights.getX(0)).toBeCloseTo(0.4 + 0.35 * amount);
      support.dispose();
      expect(weights.array).toEqual(original);
    }
  });

  it('shares the transfer with opted-in thigh springs and follows their parent after repaint', () => {
    const { geometry, positions, weights, original } = fixture();
    let side: 0 | 1 = 0;
    const support = createHipSupport(geometry, positions, [{ ...zone, springShare: 0.8 }, zone], {
      ...bones,
      springSide: (index) => (index === 3 ? side : undefined),
    })!;
    const left = { ...rest, hipFlexL: 1 };
    support.update(left);
    expect(weights.getW(0)).toBeCloseTo(0.1 * (1 - 0.8 * 0.98), 6);
    expect(weights.getX(0)).toBeCloseTo(0.4 + (0.3 + 0.08) * 0.98, 6);
    expect(weights.getW(2)).toBe(original[11]);
    expect(weights.getW(3)).toBe(original[15]);
    const version = weights.version;
    support.update(left);
    expect(weights.version).toBe(version);
    side = 1;
    weights.array.set(original);
    weights.needsUpdate = true;
    support.update(left);
    expect(weights.getW(0)).toBe(original[3]);
    support.update({ ...rest, hipFlexR: 1 });
    expect(weights.getW(0)).toBeLessThan(original[3]!);
    support.update(rest);
    expect(weights.array).toEqual(original);
    support.dispose();
  });

  it('keeps invalid optional support and spring shares out of the paint', () => {
    const { geometry, positions, weights, original } = fixture();
    const support = createHipSupport(
      geometry,
      positions,
      [
        { ...zone, springShare: 2, frontRadiusMm: { ...zone.radiusMm, offsetZ: 150, core: 1 } },
        { ...zone, springShare: NaN, inwardRadiusMm: { ...zone.radiusMm, offsetZ: 150, slope: NaN } },
      ],
      { ...bones, springSide: (index) => (index === 3 ? 0 : undefined) },
    )!;
    support.update({ ...seated, hipAbductL: -0.5 });
    expect(weights.getW(0)).toBe(original[3]);
    expect(weights.getY(2)).toBe(original[9]);
    support.dispose();
    expect(weights.array).toEqual(original);
  });

  it('keeps the normalized posterior anchor stable across heights for each build', () => {
    const sample = (heightScale: number, buildScale: number) =>
      withPortRig({ ...adultPalette(), heightScale, buildScale }, [], ({ anchors }) => {
        const p = anchors.pelvisPosterior.clone().sub(anchors.hipsCenter);
        return [p.y / heightScale, p.z / (1 + (buildScale - 1) * 0.92)];
      });
    // Build also sculpts the mesh, so compare each build to its own reference.
    const standard = sample(1, 1);
    for (const [height, build] of [
      [0.82, 1],
      [0.84, 1],
      [0.85, 1],
      [0.82, 0.9],
      [1.18, 1.15],
    ] as const) {
      const actual = sample(height, build);
      const reference = build === 1 ? standard : sample(1, build);
      expect(actual[0]).toBeCloseTo(reference[0]!, 5);
      expect(actual[1]).toBeCloseTo(reference[1]!, 5);
    }
  });

  it('keeps the inferior attachment near the fitted midline when the thighs widen', () => {
    for (const [heightScale, legLenScale, thighScale, hipScale] of [
      [1, 1, 1, 1],
      [0.82, 0.84, 1.15, 1],
      [1, 1, 1.34, 1],
      [1, 1, 1.34, 0.78],
    ] as const) {
      withPortRig({ ...adultPalette(), heightScale, legLenScale, thighScale, hipScale }, [], ({ anchors }, rig) => {
        const p = anchors.pelvisInferior;
        const drop = (anchors.hipsCenter.y - p.y) / heightScale;
        expect(p.x).toBe(0);
        // True midline crotch floor sits ~91.5 mm below hipsCenter and ~28 mm anterior of origin.
        expect(drop).toBeGreaterThan(0.075);
        expect(drop).toBeLessThan(0.105);
        expect(Math.abs(p.z - 0.028)).toBeLessThan(0.012);
        // Anchor must sit flush on the torso skin (never floating 20+ mm below on an inner-thigh overhang).
        const pos = (rig.root.getObjectByName('torso_skin') as SkinnedMesh).geometry.getAttribute('position');
        let minDist = Infinity;
        for (let i = 0; i < pos.count; i++) {
          const d = Math.hypot(pos.getX(i) - p.x, pos.getY(i) - p.y, pos.getZ(i) - p.z);
          if (d < minDist) minDist = d;
        }
        expect(minDist).toBeLessThan(0.003);
      });
    }
  }, 20000);

  it('leaves neutral proportions alone and drives each joint independently within its displacement cap', () => {
    const joints = Array.from({ length: 19 }, () => new Vector3());
    joints[14]!.y = joints[17]!.y = -0.3;
    const palette = { ...adultPalette(), thighScale: 1, hipScale: 1, legLenScale: 1, upperLegLenPct: 100 };
    expect(legBendRegions(palette, joints, 1, 1)).toHaveLength(0);
    const regions = legBendRegions({ ...palette, thighScale: 1.34 }, joints, 1, 1);
    expect(regions).toHaveLength(4);
    for (const r of regions) {
      const shape = r.correctives![0]!;
      expect(shape.driver(rest)).toBe(0);
      expect(shape.driver({ ...rest, kneeFlexL: 2 })).toBe(r.id === 'core.left-knee' ? 1 : 0);
      expect(shape.driver({ ...rest, hipFlexR: 2 })).toBe(r.id === 'core.right-hip' ? 1 : 0);
      const center = r.anchor as Vector3;
      const point = center.clone().add(new Vector3(r.id.includes('left') ? 0.1 : -0.1, 0, r.id.includes('knee') ? -0.15 : 0.15));
      const delta = shape.delta(point, 0, 0, { origin: center, normal: r.normal!, u: new Vector3(1, 0, 0), v: new Vector3(0, 1, 0) });
      expect(delta.z).toBe(r.id.includes('knee') ? 60 : -42);
      if (r.id.includes('knee')) {
        point.z = center.z - 0.04;
        const shallow = shape.delta(point, 0, 0, { origin: center, normal: r.normal!, u: new Vector3(1, 0, 0), v: new Vector3(0, 1, 0) });
        expect(shallow.z).toBeCloseTo(34);
        point.z = center.z + 0.04;
        expect(shape.delta(point, 0, 0, { origin: center, normal: r.normal!, u: new Vector3(1, 0, 0), v: new Vector3(0, 1, 0) }).z).toBeCloseTo(0);
      }
    }
  });

  it('detects rear skin on both sides of the same knee without affecting the opposite leg', () => {
    const joints = Array.from({ length: 19 }, () => new Vector3());
    joints[14]!.set(0.14, -0.4, 0);
    joints[17]!.set(-0.14, -0.4, 0);
    const palette = { ...adultPalette(), thighScale: 1, hipScale: 1, legLenScale: 1, upperLegLenPct: 100 };
    const points = [0.14, -0.35, -0.06, -0.14, -0.45, -0.06, 0.14, -0.45, 0.06];
    expect(legBendRegions(palette, joints, 1, 1, points)).toHaveLength(0);
    points.push(0.14, -0.45, -0.06);
    const regions = legBendRegions(palette, joints, 1, 1, points);
    expect(regions.map((r) => r.id)).toEqual(['core.left-knee']);
    const driver = regions[0]!.correctives![0]!.driver;
    expect(driver(rest)).toBe(0);
    expect(driver({ ...rest, kneeFlexL: 1.5 })).toBeCloseTo(0.85);
  });

  it('activates the fitted knee morph through the pose driver and releases it on standing', () => {
    withPortRig({ ...adultPalette(), thighScale: 1.34 }, [], (_, rig) => {
      let clock = 0;
      const influences = (pose: 'squat-deep' | 'squat-stand') => {
        rig.applyPose(BUILTIN_POSES[pose]!);
        for (let i = 0; i < 60; i++) rig.update(1 / 60, (clock += 1 / 60));
        return rig.getSurfaceCorrectives!()
          .filter((c) => c.id.endsWith(':compression'))
          .map((c) => c.influence);
      };
      expect(influences('squat-deep')).toEqual([1, 1, 1, 1]);
      expect(influences('squat-stand')).toEqual([0, 0, 0, 0]);
    });
  });

  it('does nothing without an opt-in or a complete skeleton', () => {
    const { geometry, positions } = fixture();
    expect(createHipSupport(geometry, positions, [], bones)).toBeUndefined();
    expect(createHipSupport(geometry, positions, [zone], { ...bones, right: -1 })).toBeUndefined();
  });

  it('applies to a registered example in a posed rig only with valid radii', () => {
    const poseWeights = (radius?: typeof zone.radiusMm) =>
      withPortRig(adultPalette(), [examplePortSpec({ hipSupportMm: radius })], (_, rig, [port]) => {
        rig.applyPose(BUILTIN_POSES['sit-couch-relax']!);
        for (let i = 1; i <= 12; i++) rig.update(1 / 60, i / 60);
        expect(port?.status).toBe('ready');
        const mesh = rig.root.getObjectByName('torso_skin') as SkinnedMesh;
        return mesh.geometry.getAttribute('skinWeight').array.slice();
      });
    const baseline = poseWeights();
    expect(poseWeights({ ...zone.radiusMm, x: NaN })).toEqual(baseline);
    expect(poseWeights(zone.radiusMm)).not.toEqual(baseline);
  });
});
