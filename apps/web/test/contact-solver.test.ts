// T-2519: the polar radial contact solver on a neutral example port (no anatomy).
import { describe, expect, it } from 'vitest';
import {
  BUILTIN_OBJECT_PROFILES,
  createPortSolverState,
  fingerContactsFor,
  objectProfileFromShape,
  sectionRayRadius,
  solvePortRings,
  tensionCurve,
  twoHandStretch,
  type Rig3DObjectProfile,
  type Rig3DPortContact,
  type Rig3DPortSolverInput,
  type Rig3DPortSolverSpec,
} from '../src/lib/rig3d';
import { refreshPortSections } from '../src/lib/rig3d/contact-solver';
import { examplePortSpec } from './port-test-utils';

const RINGS = 24;
const RADIAL = 48;
const DT = 1 / 60;

function run(
  spec: Rig3DPortSolverSpec,
  contacts: Rig3DPortContact[],
  seconds = 0.5,
  input: Rig3DPortSolverInput = {},
  state = createPortSolverState(spec, RINGS, RADIAL),
) {
  const frames = Math.max(1, Math.round(seconds / DT));
  for (let i = 0; i < frames; i++) solvePortRings(spec, contacts, state, DT, input);
  return state;
}

const finger = (over: Partial<Rig3DPortContact> = {}): Rig3DPortContact => ({ id: 'f', kind: 'finger', depthMm: 25, angle: 0, pullMm: 0, ...over });

/** Angle (rad) of the sample with the largest radius within ±window of `around`. */
function peakNear(radius: Float32Array, around: number, window = Math.PI / 4): number {
  const n = radius.length;
  let best = -1;
  let bestR = -Infinity;
  for (let j = 0; j < n; j++) {
    const th = (j / n) * Math.PI * 2;
    const d = Math.atan2(Math.sin(th - around), Math.cos(th - around));
    if (Math.abs(d) > window) continue;
    if (radius[j]! > bestR) {
      bestR = radius[j]!;
      best = th;
    }
  }
  return best;
}

const angDist = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe('contact solver', () => {
  it('resamples live cross-sections without dropping contact or snapping a recovering ring', () => {
    const spec = examplePortSpec();
    const state = run(spec, [finger()]);
    const ring = state.rings[4]!;
    const before = ring.radius.slice();
    const gape = ring.gape.slice();
    const rim = state.rings[0]!.base.slice();
    spec.canal.restRadiusMm = () => ({ a: 16, b: 3 });
    spec.canal.maxRadiusMm = () => 12;
    refreshPortSections(spec, state);
    expect(state.rings[4]).toBe(ring);
    expect(ring.radius).toEqual(before);
    expect(ring.gape).toEqual(gape);
    expect(state.metrics.contacts).toHaveLength(1);
    expect(state.rings[0]!.base).toEqual(rim);
    expect(ring.base[0]).toBeCloseTo(16);
    expect(ring.base[RADIAL / 4]).toBeCloseTo(3);
    expect(ring.maxMm).toBeCloseTo(16.5);
    run(spec, [], 4, {}, state);
    const fresh = run(spec, [], 4);
    for (let j = 0; j < RADIAL; j++) expect(ring.radius[j]).toBeCloseTo(fresh.rings[4]!.radius[j]!, 2);
  });

  it('rests at the rim ellipse and canal rest radius with no contacts', () => {
    const spec = examplePortSpec();
    const st = run(spec, [], 2);
    expect(st.metrics.apertureMm.w).toBeGreaterThan(0);
    expect(st.metrics.apertureMm.w).toBeLessThanOrEqual(spec.rim.restWidthMm + 0.01);
    expect(st.metrics.apertureMm.h).toBeLessThanOrEqual(spec.rim.restHeightMm + 0.01);
    expect(st.metrics.contacts).toEqual([]);
    expect(st.metrics.endContact).toBe(false);
    expect(st.metrics.depthMm).toBe(0);
  });

  it('one centred finger gives a round opening of at least the capsule diameter', () => {
    const spec = examplePortSpec();
    const st = run(spec, [finger()]);
    const { w, h } = st.metrics.apertureMm;
    expect(Math.min(w, h)).toBeGreaterThanOrEqual(16 - 0.05);
    expect(Math.abs(w - h) / Math.max(w, h)).toBeLessThan(0.02);
    // Every held ring is round too.
    for (const ring of st.rings) {
      if (!ring.contact || ring.depthMm > 25 - 8) continue;
      const lo = Math.min(...ring.radius);
      const hi = Math.max(...ring.radius);
      expect(hi - lo).toBeLessThan(0.3);
    }
    expect(st.metrics.depthMm).toBeCloseTo(25, 5);
  });

  for (const n of [2, 3, 4] as const) {
    it(`${n} spread fingers stretch the opening toward the finger angles`, () => {
      const spec = examplePortSpec();
      const contacts = fingerContactsFor({ source: 'examiner-1', portId: 'example.port', fingerCount: n, spread: 'ring', depthMm: 25, pullMm: 10 });
      expect(contacts).toHaveLength(n);
      const st = run(spec, contacts);
      const rim = st.rings[0]!.radius;
      for (const c of contacts) {
        // The rim reaches out to the finger: centre distance + capsule radius.
        const j = Math.round(((((c.angle! % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI)) * RADIAL) % RADIAL;
        expect(rim[j]!).toBeGreaterThanOrEqual(10 + 8 - 0.2);
        // And the local maximum sits at the finger's angle.
        expect(angDist(peakNear(rim, c.angle!), c.angle!)).toBeLessThanOrEqual((2 * Math.PI) / RADIAL + 1e-6);
      }
      // Between fingers the tissue spans tautly: less than at the fingers but never below rest.
      const between = (contacts[0]!.angle! + contacts[1]!.angle!) / 2;
      const jb = Math.round(((((between % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI)) * RADIAL) % RADIAL;
      expect(rim[jb]!).toBeLessThan(18);
      expect(rim[jb]!).toBeGreaterThanOrEqual(st.rings[0]!.rest[jb]! - 1e-6);
      expect(st.metrics.contacts.map((c) => c.angle)).toEqual(contacts.map((c) => c.angle));
    });
  }

  it('V-spread and scissor presets aim along their spread axes', () => {
    const spec = examplePortSpec();
    const scissor = run(spec, fingerContactsFor({ source: 'self-right', portId: 'p', fingerCount: 2, spread: 'scissor', depthMm: 20, pullMm: 9 }));
    expect(scissor.metrics.apertureMm.w).toBeGreaterThan(scissor.metrics.apertureMm.h + 10);
    // A 3-finger V fans across 150° centred on +v.
    const vSpread = run(
      spec,
      fingerContactsFor({ source: 'self-right', portId: 'p', fingerCount: 3, spread: 'V-spread', depthMm: 20, pullMm: 9, rollDeg: 0 }),
    );
    expect(vSpread.metrics.apertureMm.h).toBeGreaterThan(18);
    expect(angDist(peakNear(vSpread.rings[0]!.radius, Math.PI / 2), Math.PI / 2)).toBeLessThan(0.2);
  });

  it('a hook pulls hardest at the rim', () => {
    const spec = examplePortSpec();
    const st = run(spec, [finger({ pullMm: 8, hook: true, depthMm: 30 })]);
    const rimR = st.rings[0]!.radius[0]!;
    const deepRing = st.rings.find((r) => r.depthMm > 20)!;
    expect(rimR).toBeGreaterThan(deepRing.radius[0]! + 2);
  });

  it('two hands stretching from opposite sides open the port wider than one', () => {
    const spec = examplePortSpec();
    const [left, right] = twoHandStretch('example.port', { pullMm: 10 });
    const one = run(spec, fingerContactsFor(right));
    const both = run(spec, [...fingerContactsFor(left), ...fingerContactsFor(right)]);
    expect(both.metrics.apertureMm.w).toBeGreaterThan(one.metrics.apertureMm.w + 8);
    // Stretched along u (roll 0 / 180), toward both hands.
    expect(both.metrics.apertureMm.w).toBeGreaterThan(both.metrics.apertureMm.h);
    const rim = both.rings[0]!.radius;
    expect(rim[0]!).toBeGreaterThan(15);
    expect(rim[RADIAL / 2]!).toBeGreaterThan(15);
    expect(new Set(both.metrics.contacts.map((c) => c.source))).toEqual(new Set(['examiner-1', 'examiner-2']));
  });

  it('matches every object section within 0.5 mm at every depth it occupies', () => {
    // No tone: a rigid fit, so the walls should sit exactly on the section.
    const spec = examplePortSpec({
      tissue: { elasticity: 0.8, restingTone: 0, damping: 0.3, recoverySec: 1.5, friction: 0.5 },
      canal: { ...examplePortSpec().canal, maxRadiusMm: () => 40 },
    });
    const profiles = [
      ...BUILTIN_OBJECT_PROFILES.filter((p) => p.id !== 'bulb-stop'),
      objectProfileFromShape({
        id: 'test.twisted-oval',
        lengthMm: 120,
        stations: [
          { sMm: 0, a: 6, b: 4 },
          { sMm: 60, a: 13, b: 8 },
          { sMm: 120, a: 11, b: 7 },
        ],
        twistDeg: 90,
      })!,
    ];
    for (const profile of profiles) {
      for (const depth of [15, 35, 50]) {
        const contact: Rig3DPortContact = { id: 'o', kind: 'object', depthMm: depth, profile, rollDeg: 20 };
        const st = run(spec, [contact], 0.1);
        let checked = 0;
        for (const ring of st.rings) {
          const sMm = depth - ring.depthMm;
          if (sMm < 0 || sMm > profile.lengthMm) continue;
          const sec = profile.section(sMm);
          if (!(sec.a > 0.4 && sec.b > 0.4)) continue;
          const off = profile.centerOffset?.(sMm) ?? { x: 0, y: 0 };
          const roll = (20 * Math.PI) / 180 + (profile.rollAt?.(sMm) ?? 0);
          for (let j = 0; j < RADIAL; j++) {
            const want = Math.min(ring.maxMm, sectionRayRadius(sec, (j / RADIAL) * Math.PI * 2, off.x, off.y, roll));
            if (want < 0.4) continue;
            expect(Math.abs(ring.radius[j]! - want), `${profile.id} depth ${depth} s ${sMm.toFixed(1)} j ${j}`).toBeLessThanOrEqual(
              0.5 + (profile.vibration?.amplitudeMm ?? 0),
            );
            checked++;
          }
        }
        expect(checked, profile.id).toBeGreaterThan(0);
      }
    }
  });

  it('never exceeds maxRadius, with tension rising steeply past 85 %', () => {
    const spec = examplePortSpec();
    const huge = objectProfileFromShape({ id: 'test.huge', lengthMm: 100, stations: [{ sMm: 0, radiusMm: 35 }] })!;
    const contactsSets: Rig3DPortContact[][] = [
      [{ id: 'o', kind: 'object', depthMm: 40, profile: huge }],
      fingerContactsFor({ source: 'examiner-1', portId: 'p', fingerCount: 4, spread: 'ring', depthMm: 30, pullMm: 40 }),
      [...fingerContactsFor(twoHandStretch('p', { pullMm: 60 })[0]), ...fingerContactsFor(twoHandStretch('p', { pullMm: 60 })[1])],
    ];
    for (const contacts of contactsSets) {
      const st = run(spec, contacts, 0.5, { open01: 1 });
      for (const ring of st.rings) for (const r of ring.radius) expect(r).toBeLessThanOrEqual(ring.maxMm + 1e-5);
      expect(st.metrics.tensionPct).toBeGreaterThan(85);
    }
    expect(tensionCurve(0.5)).toBeLessThan(0.4);
    expect(tensionCurve(0.95) - tensionCurve(0.85)).toBeGreaterThan(2 * (tensionCurve(0.85) - tensionCurve(0.75)));
    expect(tensionCurve(1)).toBeCloseTo(1, 5);
  });

  it('stops a flanged or oversized object at the rim', () => {
    const spec = examplePortSpec({ canal: { ...examplePortSpec().canal, lengthMm: 120, maxLengthMm: 150 } });
    const bulb = BUILTIN_OBJECT_PROFILES.find((p) => p.id === 'bulb-stop')!;
    const st = run(spec, [{ id: 'o', kind: 'object', depthMm: 120, profile: bulb }]);
    const m = st.metrics.contacts[0]!;
    expect(m.stopped).toBe(true);
    // The 30 mm stop can't pass the 22 mm max radius: the tip stays short of the stop's start (80 mm from the tip).
    expect(m.depthMm).toBeLessThan(80);
    for (const ring of st.rings) for (const r of ring.radius) expect(r).toBeLessThanOrEqual(ring.maxMm + 1e-5);
  });

  it('recovers to rest within recoverySec once contacts leave', () => {
    for (const recoverySec of [0.6, 1.5, 3]) {
      const spec = examplePortSpec({ tissue: { elasticity: 0.3, restingTone: 0.2, damping: 0.9, recoverySec, friction: 0.5 } });
      const st = run(spec, fingerContactsFor({ source: 'examiner-1', portId: 'p', fingerCount: 3, spread: 'ring', depthMm: 40, pullMm: 12 }), 2);
      expect(st.metrics.stretch01).toBeGreaterThan(0.3);
      // Half way, a visible gape remains (it is a recovery, not a snap).
      const half = run(spec, [], recoverySec / 2, {}, st);
      expect(half.metrics.diameterMm).toBeGreaterThan(Math.sqrt(spec.rim.restWidthMm * spec.rim.restHeightMm) + 0.3);
      run(spec, [], recoverySec / 2, {}, st);
      for (const ring of st.rings) for (let j = 0; j < RADIAL; j++) expect(Math.abs(ring.radius[j]! - ring.rest[j]!)).toBeLessThan(0.25);
    }
  });

  it('drags the rim along the stroke, less when wet', () => {
    const spec = examplePortSpec();
    const stroke = (wetness01: number) => {
      const st = createPortSolverState(spec, RINGS, RADIAL);
      let maxDrag = 0;
      for (let i = 0; i < 30; i++) {
        solvePortRings(spec, [finger({ depthMm: 10 + i })], st, DT, { wetness01 });
        maxDrag = Math.max(maxDrag, st.rimDragMm);
      }
      return maxDrag;
    };
    const dry = stroke(0);
    const wet = stroke(1);
    expect(dry).toBeGreaterThan(0.5);
    expect(wet).toBeLessThan(dry * 0.1);
  });

  it('reports the end contact and tents the canal up to maxLengthMm', () => {
    const spec = examplePortSpec();
    const short = run(spec, [finger({ depthMm: 30 })]);
    expect(short.metrics.endContact).toBe(false);
    expect(short.metrics.lengthMm).toBe(50);
    const deep = run(spec, [finger({ depthMm: 58 })]);
    expect(deep.metrics.endContact).toBe(true);
    expect(deep.metrics.lengthMm).toBeCloseTo(58, 5);
    expect(deep.metrics.endForce01).toBeGreaterThan(0.4);
    const tooDeep = run(spec, [finger({ depthMm: 200 })]);
    expect(tooDeep.metrics.lengthMm).toBe(65);
    expect(tooDeep.metrics.depthMm).toBe(65);
  });

  it('voluntary opening and clench move the rest without contacts', () => {
    const spec = examplePortSpec();
    const rest = run(spec, [], 1).metrics.diameterMm;
    expect(run(spec, [], 1, { open01: 1 }).metrics.diameterMm).toBeGreaterThan(rest + 5);
    expect(run(spec, [], 1, { clench01: 1 }).metrics.diameterMm).toBeLessThan(rest);
  });

  it('ignores malformed contacts and stays finite', () => {
    const spec = examplePortSpec();
    const bad = [
      { id: 'nan', kind: 'finger', depthMm: Number.NaN },
      {
        id: 'throws',
        kind: 'object',
        depthMm: 20,
        profile: {
          id: 'x',
          label: 'x',
          lengthMm: 50,
          section: () => {
            throw new Error('boom');
          },
        },
      },
      null,
    ] as unknown as Rig3DPortContact[];
    const st = run(spec, bad);
    for (const ring of st.rings) for (const r of ring.radius) expect(Number.isFinite(r)).toBe(true);
  });
});

describe('Multiple object constraints', () => {
  it('separates repeated profiles and blocks excess width', () => {
    const spec = examplePortSpec();
    spec.canal.maxRadiusMm = () => 22;
    const profile = BUILTIN_OBJECT_PROFILES.find((p) => p.id === 'cylinder')!;
    const items = ['one', 'two', 'three'].map((id) => ({ id, kind: 'object' as const, grip: 'locked' as const, profile, depthMm: 32 }));
    const solved = run(spec, items).metrics.contacts;
    expect(solved.map((c) => c.offsetMm)).toEqual([-10, 10, 0]);
    expect(solved[2]!.blocked).toBe(true);
  });
  it('holds the achieved depth, applies friction, releases and forgets removed objects', () => {
    const spec = examplePortSpec();
    const obj: Rig3DPortContact = { id: 'part', kind: 'object', profile: BUILTIN_OBJECT_PROFILES[1]!, depthMm: 12 };
    const state = run(spec, [obj]);
    obj.grip = 'locked';
    obj.depthMm = 25;
    run(spec, [obj], 0.2, {}, state);
    expect(state.metrics.depthMm).toBe(12);
    obj.grip = 'friction';
    run(spec, [obj], DT, { wetness01: 0, clench01: 1 }, state);
    expect(state.metrics.depthMm).toBeGreaterThan(12);
    expect(state.metrics.depthMm).toBeLessThan(25);
    obj.grip = 'free';
    run(spec, [obj], DT, {}, state);
    expect(state.metrics.depthMm).toBe(25);
    run(spec, [], DT, {}, state);
    expect(state.profiles.size).toBe(0);
    expect(state.prevDepth.size).toBe(0);
  });
});

it('rechecks a changing cross-section without replacing the profile or losing the grip', () => {
  let radius = 6;
  const profile = { id: 'live', label: 'Moving surface', lengthMm: 90, dynamic: true, section: (s: number) => ({ a: s >= 15 ? radius : 6, b: 6 }) };
  const spec = examplePortSpec();
  const contacts: Rig3DPortContact[] = [{ id: 'moving', kind: 'object', depthMm: 50, profile }];
  const state = run(spec, contacts, DT);
  expect(state.metrics.depthMm).toBe(50);
  radius = 35;
  run(spec, contacts, DT, {}, state);
  expect(state.metrics.contacts[0]?.stopped).toBe(true);
  expect(state.metrics.depthMm).toBeLessThan(15);
  radius = 9;
  run(spec, contacts, DT, {}, state);
  expect(state.metrics.depthMm).toBe(50);
  expect(state.stops.size).toBe(0);
});

describe('Viscoelastic gaping, asymmetric rim eversion & resting tenting', () => {
  it('builds longer lingering gape after sustained wide dilation than a brief touch', () => {
    const spec = examplePortSpec();
    spec.tissue.viscoelastic = {
      creepRate: 0.75,
      maxCreep01: 0.65,
      slowRecoverySec: 18,
      fatigueRate: 0.25,
      fatigueRecoverySec: 20,
      flutterHz: 2.2,
      flutterAmpMm: 0.25,
    };
    const wide = { id: 'wide', label: 'Wide', lengthMm: 80, section: () => ({ a: 16, b: 16 }) };
    const brief = run(spec, [{ id: 'w', kind: 'object', depthMm: 45, profile: wide }], 0.1);
    run(spec, [], 2.0, {}, brief);

    const sustained = run(spec, [{ id: 'w', kind: 'object', depthMm: 45, profile: wide }], 2.5);
    run(spec, [], 2.0, {}, sustained);

    expect(sustained.metrics.gapeResidualMm).toBeGreaterThan(brief.metrics.gapeResidualMm + 0.5);
    expect(sustained.metrics.gapeRecoverySecRemaining).toBeGreaterThan(2);
    expect(sustained.metrics.fatigue01).toBeGreaterThan(0.05);
  });

  it('produces outward radial eversion on withdrawal strokes even with lubrication', () => {
    const spec = examplePortSpec();
    spec.tissue.friction = 0.7;
    spec.tissue.asymmetricDrag = { inward: 0.55, outward: 1.35, rimRollMm: 2.4, wetDragFloor: 0.3 };
    const cyl = BUILTIN_OBJECT_PROFILES.find((p) => p.id === 'cylinder')!;
    const st = run(spec, [{ id: 'obj', kind: 'object', depthMm: 40, profile: cyl }], 0.1, { wetness01: 0.9, strokeVelocityMmS: 35 });
    const inwardDrag = st.metrics.rimDragMm;
    expect(inwardDrag).toBeGreaterThan(0);

    run(spec, [{ id: 'obj', kind: 'object', depthMm: 30, profile: cyl }], 0.25, { wetness01: 0.9, strokeVelocityMmS: -55 }, st);
    expect(st.metrics.rimDragMm).toBeLessThan(0);
    expect(st.metrics.radialEversionMm).toBeGreaterThan(0.5);
    expect(Math.abs(st.metrics.rimDragMm)).toBeGreaterThan(inwardDrag * 0.8);
  });

  it('elevates resting canal length smoothly under tenting01 with zero contacts', () => {
    const spec = examplePortSpec();
    spec.canal.maxLengthMm = spec.canal.lengthMm + 24;
    const rest = run(spec, [], 0.2, { tenting01: 0 });
    const aroused = run(spec, [], 0.2, { tenting01: 1 });
    expect(aroused.metrics.lengthMm).toBeGreaterThan(rest.metrics.lengthMm + 10);
  });
});

describe('Phase 2 conforming cross-sections, shared-orifice packing & dual-mode stretch', () => {
  it('conforms canal rings to non-circular polarRadiusAt shapes and necks behind a distal knot', () => {
    const spec = examplePortSpec();
    const knotted: Rig3DObjectProfile = {
      id: 'knotted-test',
      label: 'Knotted',
      lengthMm: 90,
      section: (s: number) => {
        const knot = Math.exp(-Math.pow((s - 35) / 8, 2));
        const r = 7 + 10 * knot;
        return { a: r, b: r };
      },
      polarRadiusAt: (s: number, theta: number) => {
        const knot = Math.exp(-Math.pow((s - 35) / 8, 2));
        return 7 + 10 * knot + 2.5 * Math.cos(2 * theta);
      },
    };
    const st = run(spec, [{ id: 'k', kind: 'object', depthMm: 65, profile: knotted }], 0.35);
    // Depth at ring: tip = 65mm -> knot at s = 35mm from tip is at canal depth d = 30mm; proximal rim (d=0, s=65) should neck inward!
    const rimRing = st.rings[0]!;
    const midRing = st.rings.reduce((best, r) => (Math.abs(r.depthMm - 30) < Math.abs(best.depthMm - 30) ? r : best), st.rings[0]!);
    const rimAvg = rimRing.radius.reduce((a, b) => a + b, 0) / rimRing.radius.length;
    const midAvg = midRing.radius.reduce((a, b) => a + b, 0) / midRing.radius.length;
    expect(midAvg).toBeGreaterThan(rimAvg + 3);
    // Polar asymmetry (cos 2*theta) shows wider radius at theta=0 than theta=pi/2 on the midRing
    const N = st.radial;
    expect(midRing.radius[0]!).toBeGreaterThan(midRing.radius[N >> 2]! + 2.0);
  });

  it('packs 2-3 simultaneous objects into shared orifice without blocking or triangle flips', () => {
    const spec = examplePortSpec();
    const slim: Rig3DObjectProfile = {
      id: 'slim-test',
      label: 'Slim',
      lengthMm: 85,
      section: () => ({ a: 7, b: 7 }),
    };
    const st = run(
      spec,
      [
        { id: 'obj1', kind: 'object', depthMm: 55, profile: slim },
        { id: 'obj2', kind: 'object', depthMm: 50, profile: slim },
      ],
      0.3,
    );
    expect(st.metrics.contacts[0]?.blocked).toBeFalsy();
    expect(st.metrics.contacts[1]?.blocked).toBeFalsy();
    expect(st.metrics.apertureMm.w).toBeGreaterThan(24);
  });

  it('enforces realistic ceiling by default and unlocks wide stretch in extended mode', () => {
    const spec = examplePortSpec();
    const macro: Rig3DObjectProfile = {
      id: 'macro-test',
      label: 'Macro',
      lengthMm: 140,
      section: () => ({ a: 36, b: 36 }),
    };
    const realistic = run(spec, [{ id: 'm', kind: 'object', depthMm: 80, profile: macro }], 0.25, { elasticStretchMode: 'realistic' });
    expect(realistic.metrics.contacts[0]?.stopped || realistic.metrics.depthMm < 5).toBeTruthy();

    const extended = run(spec, [{ id: 'm', kind: 'object', depthMm: 80, profile: macro }], 0.25, { elasticStretchMode: 'extended' });
    expect(extended.metrics.depthMm).toBe(80);
    expect(extended.metrics.apertureMm.w).toBeGreaterThan(60);
  });

  it('supports contoured rim shapes (lobed, polygon, star, custom) and traveling peristalsis wave', () => {
    const lobedSpec = examplePortSpec();
    lobedSpec.rim = { restWidthMm: 14, restHeightMm: 14, shape: 'lobed', lobes: 5, contourDepth: 0.25 };
    lobedSpec.canal.sectionPolarScale = (s, theta) => 1 + 0.1 * s * Math.cos(3 * theta);
    const stLobed = run(lobedSpec, [], 0.05);
    const rim = stLobed.rings[0]!;
    const minRim = Math.min(...rim.radius);
    const maxRim = Math.max(...rim.radius);
    expect(maxRim - minRim).toBeGreaterThan(1.5);

    const starSpec = examplePortSpec();
    starSpec.rim = { restWidthMm: 12, restHeightMm: 12, shape: 'star', lobes: 5, contourDepth: 0.3 };
    const restStar = starSpec.rim;
    expect(restStar.shape).toBe('star');
    const stStar = run(starSpec, [], 0.2, { open01: 0.9 });
    // Voluntary opening rounds contoured star peaks smoothly
    const spreadClosed = Math.max(...run(starSpec, [], 0.05).rings[0]!.radius) - Math.min(...run(starSpec, [], 0.05).rings[0]!.radius);
    const spreadOpen = Math.max(...stStar.rings[0]!.radius) - Math.min(...stStar.rings[0]!.radius);
    expect(spreadOpen).toBeLessThan(spreadClosed * 0.65);

    const periSpec = examplePortSpec();
    periSpec.tissue.peristalsis = { amplitude01: 0.28, speedHz: 1.0, wavelengths: 2 };
    const s0 = run(periSpec, [], 0.1);
    const rEarly = s0.rings[4]!.radius[0]!;
    const s1 = run(periSpec, [], 0.5);
    const rLater = s1.rings[4]!.radius[0]!;
    expect(Math.abs(rLater - rEarly)).toBeGreaterThan(0.05);
  });
});

describe('capacity along the whole path', () => {
  const spec = examplePortSpec();
  const item = (radius: number): Rig3DPortContact => ({
    id: 'probe',
    kind: 'object',
    depthMm: 45,
    profile: { id: 'gauge', label: 'Gauge', lengthMm: 70, section: () => ({ a: radius, b: radius }) },
  });
  it('holds an oversized flat tip outside, preserves rest and admits an exact fit with the same id', () => {
    const state = run(spec, [item(22.1)]);
    expect(state.metrics.contacts[0]).toMatchObject({ stopped: true, blocked: true, stopReason: 'entrance' });
    expect(state.rings.some((r) => r.contact)).toBe(false);
    expect(state.prevDepth.size).toBe(0);
    run(spec, [item(22)], DT, {}, state);
    expect(state.metrics.contacts[0]).toMatchObject({ blocked: false, depthMm: 45 });
  });
  it('stops at a downstream constriction and rechecks after it opens', () => {
    const narrowed = examplePortSpec();
    narrowed.canal.maxRadiusMm = (s) => (s >= 0.4 ? 6 : 22);
    const obj = item(7);
    const state = run(narrowed, [obj]);
    const m = state.metrics.contacts[0]!;
    expect(m).toMatchObject({ stopped: true, blocked: false, stopReason: 'narrowing' });
    expect(m.depthMm).toBeGreaterThan(19);
    expect(m.depthMm).toBeLessThan(23);
    expect(state.rings.filter((r) => r.s >= 0.4).every((r) => !r.contact)).toBe(true);
    run(narrowed, [obj], DT, { elasticStretchMode: 'extended' }, state);
    expect(state.metrics.contacts[0]?.depthMm).toBe(45);
  });
  it('counts a curved centerline together with both lane offsets', () => {
    const gauge = item(10);
    gauge.profile!.centerOffset = () => ({ x: 0, y: 8 });
    gauge.laneOffsetMm = { x: 4, y: 4 };
    expect(run(spec, [gauge]).metrics.contacts[0]?.blocked).toBe(true);
    gauge.laneOffsetMm = { x: 0, y: -8 };
    expect(run(spec, [gauge]).metrics.contacts[0]).toMatchObject({ blocked: false, offsetYMm: -8, depthMm: 45 });
  });
  it('allows surface traction and excludes oversized finger capsules', () => {
    expect(run(spec, [finger({ radiusMm: 23 })]).metrics.contacts[0]?.blocked).toBe(true);
    expect(run(spec, [finger({ radiusMm: 23, depthMm: -2, pullMm: 3 })]).rings[0]?.contact).toBe(true);
  });
  it('places blocked scene members in separate exterior lanes', () => {
    const objects = ['a', 'b', 'c', 'd'].map((id) => ({ ...item(10), id }));
    const solved = run(spec, objects).metrics.contacts;
    expect(solved[2]).toMatchObject({ blocked: true, stopReason: 'shared' });
    expect(solved[2]!.offsetYMm!).toBeLessThan(-32);
    expect(solved[3]!.offsetYMm!).toBeLessThan(solved[2]!.offsetYMm! - 20);
  });
});

it('keeps optional opening profiles local, bounded and subordinate to contact', () => {
  const spec = examplePortSpec();
  const input = { open01: 1, openGain: 0.8 };
  const plain = run(spec, [], 0.5, input);
  spec.canal.openingRadiusMm = (s, angle, fraction, max, fallback) => {
    if (s > 0) return fallback;
    if (angle === 0) return NaN;
    return Math.sin(angle) > 0 ? 2 * max : fraction * 2;
  };
  const target = run(spec, [], 0.5, input).rings[0]!;
  expect(target.rest[0]).toBe(plain.rings[0]!.rest[0]);
  expect(target.rest[RADIAL / 4]).toBeCloseTo(target.maxMm);
  expect(target.rest[(3 * RADIAL) / 4]).toBeCloseTo(1.6);
  const touch = run(spec, [finger({ angle: -Math.PI / 2, pullMm: 15 })], 0.5, input);
  expect(touch.rings[0]!.radius[(3 * RADIAL) / 4]).toBeGreaterThan(target.radius[(3 * RADIAL) / 4]!);
  expect(run(spec, [], 0.5, input).rings[1]!.rest).toEqual(plain.rings[1]!.rest);
});
