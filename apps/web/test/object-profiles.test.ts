// T-2519: neutral object profiles, the JSON shape spec, the registry and its age gate, and the legacy prop mapping.
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BUILTIN_OBJECT_PROFILES,
  buildObjectProfileGeometry,
  createParametricOrificeProp,
  getRig3DObjectProfile,
  isValidObjectProfile,
  legacyPropRadiusScale,
  normalizeObjectShapeSpec,
  objectProfileFromPropSpec,
  objectProfileFromShape,
  registerRig3DObjectProfile,
  resolveOrificePropProfile,
  rig3DObjectProfilesOf,
  sectionDiameterMm,
  sectionRayRadius,
  subscribeRig3DObjectProfiles,
  unregisterRig3DObjectProfile,
  type Rig3DObjectProfile,
} from '../src/lib/rig3d';
import { useAdultEdition } from './port-test-utils';

useAdultEdition('test.object-profiles.adult');

const registered: string[] = [];
const reg = (p: Parameters<typeof registerRig3DObjectProfile>[0]) => {
  const ok = registerRig3DObjectProfile(p);
  if (ok) registered.push(p.id);
  return ok;
};
afterEach(() => {
  for (const id of registered.splice(0)) unregisterRig3DObjectProfile(id);
});

/** Every lofted ring of the geometry matches section() within 0.5 mm. */
function expectGeometryMatches(p: Rig3DObjectProfile) {
  const geo = buildObjectProfileGeometry(p, { radial: 32 });
  const pos = geo.getAttribute('position');
  const samples = geo.userData.sectionSamplesMm as number[];
  const radial = geo.userData.radial as number;
  expect(samples[0]).toBe(0);
  expect(samples[samples.length - 1]).toBe(p.lengthMm);
  for (let k = 0; k < samples.length; k++) {
    const s = samples[k]!;
    const sec = p.section(s);
    const off = p.centerOffset?.(s) ?? { x: 0, y: 0 };
    const roll = p.rollAt?.(s) ?? 0;
    for (let j = 0; j < radial; j++) {
      const i = k * radial + j;
      const x = pos.getX(i) * 1000 - off.x;
      const y = pos.getY(i) * 1000 - off.y;
      expect(pos.getZ(i) * 1000).toBeCloseTo(s, 3);
      // The vertex lies on the section ellipse (rotated by roll).
      const th = Math.atan2(y, x);
      const want = sectionRayRadius(sec, th, 0, 0, roll);
      expect(Math.abs(Math.hypot(x, y) - want), `${p.id} s ${s} j ${j}`).toBeLessThan(0.5);
    }
  }
  // Closed: no boundary edges.
  const idx = geo.index!.array;
  const edges = new Map<string, number>();
  for (let t = 0; t < idx.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = idx[t + e]!;
      const b = idx[t + ((e + 1) % 3)]!;
      const k = a < b ? `${a}:${b}` : `${b}:${a}`;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  for (const n of edges.values()) expect(n).toBe(2);
  geo.dispose();
}

describe('object profiles', () => {
  it('ships the neutral presets, all valid', () => {
    const ids = BUILTIN_OBJECT_PROFILES.map((p) => p.id);
    for (const id of ['finger-capsule', 'cylinder', 'tapered', 'oval', 'bead-chain', 'ribbed', 'speculum-dilator']) expect(ids).toContain(id);
    for (const p of BUILTIN_OBJECT_PROFILES) {
      expect(isValidObjectProfile(p), p.id).toBe(true);
      expect(p.adultOnly).toBeFalsy();
    }
    const finger = getRig3DObjectProfile('finger-capsule')!;
    expect(sectionDiameterMm(finger.section(40))).toBeCloseTo(16, 5);
    const oval = getRig3DObjectProfile('oval')!.section(70);
    expect(oval.a).toBeGreaterThan(oval.b);
    // Bead chain alternates beads and cord.
    const beads = getRig3DObjectProfile('bead-chain')!;
    expect(beads.section(7).a).toBeCloseTo(7, 1);
    expect(beads.section(16).a).toBeCloseTo(3, 5);
  });

  it('lofts every preset from section() within 0.5 mm', () => {
    for (const p of BUILTIN_OBJECT_PROFILES) expectGeometryMatches(p);
  });

  it('builds universal shapes from JSON stations with a monotone cubic (no overshoot)', () => {
    const p = objectProfileFromShape({
      id: 'test.steps',
      lengthMm: 100,
      stations: [
        { sMm: 0, radiusMm: 5 },
        { sMm: 20, radiusMm: 15 },
        { sMm: 40, radiusMm: 15 },
        { sMm: 60, radiusMm: 8 },
        { sMm: 100, radiusMm: 8 },
      ],
      tipStyle: 'blunt',
    })!;
    expect(p).not.toBeNull();
    for (let s = 1; s < 99; s += 0.5) {
      const r = p.section(s).a;
      expect(r).toBeLessThanOrEqual(15 + 1e-6);
      expect(r).toBeGreaterThanOrEqual(5 - 1e-6 - (s < 3 ? 5 : 0));
      // Flat between equal stations: monotone interpolation keeps plateaus flat.
      if (s >= 20 && s <= 40) expect(r).toBeCloseTo(15, 5);
    }
    expectGeometryMatches(p);
  });

  it('supports elliptical stations, twist, curve, ribs, vibration and rigidity', () => {
    const p = objectProfileFromShape({
      id: 'test.everything',
      lengthMm: 140,
      stations: [
        { sMm: 0, a: 8, b: 5 },
        { sMm: 140, a: 14, b: 9 },
      ],
      twistDeg: 180,
      curveDeg: 30,
      curvePlaneDeg: 90,
      ribs: { pitchMm: 12, depthMm: 1.5, fromMm: 20, toMm: 100 },
      vibration: { hz: 80, amplitudeMm: 0.4 },
      rigidity: 0.4,
    })!;
    expect(p.rollAt!(140)).toBeCloseTo(Math.PI, 5);
    expect(Math.abs(p.centerOffset!(140).y)).toBeGreaterThan(5);
    expect(p.centerOffset!(0)).toEqual({ x: -0, y: -0 });
    expect(p.section(20).a - p.section(26).a).toBeGreaterThan(1);
    expect(p.vibration).toEqual({ hz: 80, amplitudeMm: 0.4 });
    expect(p.rigidity).toBe(0.4);
    expectGeometryMatches(p);
  });

  it('clamps untrusted shape JSON and rejects unusable specs', () => {
    expect(normalizeObjectShapeSpec(null)).toBeNull();
    expect(normalizeObjectShapeSpec({ id: 'x' })).toBeNull();
    expect(normalizeObjectShapeSpec({ id: 'x', lengthMm: 50, stations: [{ sMm: 'a', radiusMm: 3 }] })).toBeNull();
    const n = normalizeObjectShapeSpec({
      id: '  spaced  ',
      lengthMm: 99999,
      stations: [
        { sMm: 10, radiusMm: 999 },
        { sMm: 10, radiusMm: 3 },
        { sMm: -5, radiusMm: 2 },
      ],
      vibration: { hz: 1e9, amplitudeMm: 50 },
      colorHex: 'javascript:alert(1)',
      tags: ['a', 3, 'b'],
      adultOnly: 'yes',
    })!;
    expect(n.id).toBe('spaced');
    expect(n.lengthMm).toBe(400);
    expect(n.stations).toEqual([
      { sMm: 0, radiusMm: 2 },
      { sMm: 10, radiusMm: 60 },
    ]);
    expect(n.vibration).toEqual({ hz: 250, amplitudeMm: 2 });
    expect(n.colorHex).toBeUndefined();
    expect(n.tags).toEqual(['a', 'b']);
    expect(n.adultOnly).toBe(false);
  });

  it('registers add-on profiles as code or JSON, never over a built-in', () => {
    let notified = 0;
    const off = subscribeRig3DObjectProfiles(() => notified++);
    expect(reg({ id: 'cylinder', lengthMm: 10, stations: [{ sMm: 0, radiusMm: 3 }] })).toBe(false);
    expect(reg({ id: 'test.bad', label: 'Bad', lengthMm: 10, section: () => ({ a: Number.NaN, b: 1 }) })).toBe(false);
    expect(reg({ id: 'test.code', label: 'Code', lengthMm: 60, section: () => ({ a: 6, b: 6 }) })).toBe(true);
    expect(reg({ id: 'test.json', lengthMm: 60, stations: [{ sMm: 0, radiusMm: 6 }] })).toBe(true);
    expect(getRig3DObjectProfile('test.code')?.label).toBe('Code');
    expect(getRig3DObjectProfile('test.json')?.section(30).a).toBeCloseTo(6, 5);
    expect(rig3DObjectProfilesOf().map((p) => p.id)).toEqual(expect.arrayContaining(['test.code', 'test.json', 'cylinder']));
    expect(notified).toBe(2);
    expect(unregisterRig3DObjectProfile('test.code')).toBe(true);
    expect(getRig3DObjectProfile('test.code')).toBeUndefined();
    off();
  });

  it('hides adult-only profiles from minors whatever the caller asks', () => {
    expect(reg({ id: 'test.adult-shape', lengthMm: 80, stations: [{ sMm: 0, radiusMm: 9 }], adultOnly: true })).toBe(true);
    expect(getRig3DObjectProfile('test.adult-shape', { actorAge: 28 })).toBeDefined();
    expect(getRig3DObjectProfile('test.adult-shape', { actorAge: 16 })).toBeUndefined();
    expect(getRig3DObjectProfile('test.adult-shape', { actorAge: 16, includeAdult: true })).toBeUndefined();
    expect(getRig3DObjectProfile('test.adult-shape', { includeAdult: false })).toBeUndefined();
    expect(rig3DObjectProfilesOf({ actorAge: 17, includeAdult: true }).map((p) => p.id)).not.toContain('test.adult-shape');
    expect(rig3DObjectProfilesOf({ actorAge: 30 }).map((p) => p.id)).toContain('test.adult-shape');
    // The prop resolver falls back to the neutral legacy outline instead.
    expect(resolveOrificePropProfile({ kind: 'cylinder', diameterMm: 20, objectProfileId: 'test.adult-shape' }, { allowAdult: false }).id).toMatch(
      /^prop:/,
    );
    expect(resolveOrificePropProfile({ kind: 'cylinder', diameterMm: 20, objectProfileId: 'test.adult-shape' }, { allowAdult: true }).id).toBe(
      'test.adult-shape',
    );
  });

  it('maps the legacy prop spec onto a profile with the same outline', () => {
    for (const kind of ['cylinder', 'oval', 'dilator', 'anatomical-probe'] as const) {
      const spec = { kind, diameterMm: 24, aspectRatio: kind === 'oval' ? 0.7 : 1, lengthMm: 120, taperTip: false, flareBase: false };
      const p = objectProfileFromPropSpec(spec);
      expect(isValidObjectProfile(p), kind).toBe(true);
      for (let s = 2; s < 118; s += 4) {
        const k = legacyPropRadiusScale(1 - s / 120, spec);
        expect(p.section(s).a).toBeCloseTo(12 * k, 6);
        expect(p.section(s).b).toBeCloseTo(12 * spec.aspectRatio * k, 6);
      }
      expect(p.flaredBase).toBe(kind === 'dilator');
      expect(!!p.centerOffset).toBe(kind === 'anatomical-probe');
      expectGeometryMatches(p);
    }
    expect(resolveOrificePropProfile({ kind: 'cylinder', diameterMm: 20, objectProfileId: 'ribbed' }).id).toBe('ribbed');
  });

  it('lofts the parametric prop from the resolved profile', () => {
    const prop = createParametricOrificeProp(THREE);
    const socket = { position: new THREE.Vector3(), axis: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0) };
    const res = prop.update({ kind: 'cylinder', diameterMm: 20, objectProfileId: 'oval', insertionDepthMm: 40 }, socket, 0, 1 / 60);
    const mesh = prop.group.getObjectByProperty('type', 'Mesh') as THREE.Mesh;
    const pos = mesh.geometry.getAttribute('position');
    const oval = getRig3DObjectProfile('oval')!;
    expect(pos.count).toBe(buildObjectProfileGeometry(oval).getAttribute('position').count);
    expect(res.activeContactDiameterMm).toBeCloseTo(sectionDiameterMm(oval.section(40)), 1);
    prop.dispose();
  });
});
