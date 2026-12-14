// T-2519: JSON port scenes — any shape or situation, applied through the same gates as code.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  applyPortScene,
  updatePortSceneObject,
  getRig3DObjectProfile,
  normalizePortScene,
  resetAnatomyDetailForTests,
  setAnatomyDetailSetting,
  unregisterRig3DObjectProfile,
} from '../src/lib/rig3d';
import { applyContactMotion, applyOrificeActionToContacts, evaluateOrificeActionWave } from '../src/lib/rig3d/orifice-system';
import { adultPalette, examplePortSpec, useAdultEdition, withPortRig } from './port-test-utils';

useAdultEdition('test.port-scenes.adult');

const created: string[] = [];
beforeEach(() => {
  resetAnatomyDetailForTests({ hardwareConcurrency: 16 });
  setAnatomyDetailSetting('high');
});
afterEach(() => {
  resetAnatomyDetailForTests();
  for (const id of created.splice(0)) unregisterRig3DObjectProfile(id);
});

const examScene = {
  version: 1,
  id: 'exam',
  label: 'Neutral inspection',
  ports: [
    {
      portId: 'example.port',
      wetness: 60,
      hands: [
        { source: 'examiner-1', spread: 'hook-pull', fingerCount: 2, depthMm: 10, pullMm: 10, rollDeg: 180, gloved: true },
        { source: 'examiner-2', spread: 'hook-pull', fingerCount: 2, depthMm: 10, pullMm: 10, rollDeg: 0, gloved: true },
      ],
      objects: [{ id: 'scope', profileId: 'speculum-dilator', depthMm: 30, rollDeg: 90 }],
    },
  ],
};

describe('port scenes', () => {
  it('preserves a held depth even on the first tick of a moving scene', () => {
    const held = { id: 'a', kind: 'object' as const, depthMm: 14, grip: 'locked' as const };
    const free = { ...held, id: 'b', grip: 'free' as const };
    const motion = { kind: 'stroke' as const, amplitudeMm: 8 };
    expect(applyContactMotion(held, motion, 0).depthMm).toBe(14);
    expect(applyContactMotion(free, motion, 0).depthMm).toBe(10);
    const input = { action: 'stroke-slow' as const };
    const wave = { ...evaluateOrificeActionWave(input, 0), insertionDepthScale: 0.5 };
    expect(applyOrificeActionToContacts([held, free], input, wave).map((c) => c.depthMm)).toEqual([14, 7]);
  });
  it('normalises untrusted JSON and drops what it cannot use', () => {
    expect(normalizePortScene(null)).toBeNull();
    expect(normalizePortScene({ version: 2, ports: [] })).toBeNull();
    expect(normalizePortScene({ version: 1, ports: [{ portId: '' }] })).toBeNull();
    const n = normalizePortScene({
      version: 1,
      ports: [
        {
          portId: 'example.port',
          openPct: 500,
          hands: [
            { source: 'robot', spread: 'ring' },
            { source: 'examiner-1', spread: 'nope' },
            { source: 'self-left', spread: 'ring', fingerCount: 9, depthMm: 9999 },
          ],
          objects: [{ depthMm: 10 }, { profileId: 'cylinder', depthMm: -999, motion: { kind: 'stroke', hz: 1e6 } }],
          contacts: [
            { id: 'x', kind: 'object', depthMm: 3 },
            { id: 'y', kind: 'finger', depthMm: 5, angle: 1 },
          ],
          evil: '<script>',
        },
      ],
    })!;
    const p = n.ports[0]!;
    expect(p.openPct).toBe(100);
    expect(p.hands).toEqual([expect.objectContaining({ source: 'self-left', fingerCount: 4, depthMm: 200 })]);
    expect(p.objects).toEqual([
      expect.objectContaining({ profileId: 'cylinder', depthMm: -20, motion: expect.objectContaining({ kind: 'stroke', hz: 20 }) }),
    ]);
    expect(p.contacts?.map((c) => c.id)).toEqual(['y']);
    expect(p).not.toHaveProperty('evil');
  });

  it('applies a neutral two-hand inspection with an object to a port', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_c, rig, [h]) => {
      const res = applyPortScene(rig, examScene, { actorAge: 28 });
      expect(res.refused).toEqual([]);
      expect(res.applied).toEqual(expect.arrayContaining(['hand:examiner-1@example.port', 'hand:examiner-2@example.port', 'port:example.port']));
      let t = 0;
      for (let i = 0; i < 20; i++) rig.update(1 / 60, (t += 1 / 60));
      const ids = h!.getContacts().map((c) => c.id);
      expect(ids).toEqual(expect.arrayContaining(['scope', 'examiner-1:index', 'examiner-2:index']));
      const m = rig.getPortMetrics?.('example.port')!;
      expect(m.contacts.find((c) => c.id === 'scope')).toBeDefined();
      expect(m.apertureMm.w).toBeGreaterThan(20);
      // Re-applying a scene with fewer hands takes the others off.
      applyPortScene(rig, { version: 1, ports: [{ portId: 'example.port', hands: [] }] }, { actorAge: 28 });
      rig.update(1 / 60, (t += 1 / 60));
      expect(rig.getPortFingers?.()).toEqual([]);
      expect(h!.getContacts().some((c) => c.id.startsWith('examiner'))).toBe(false);
    });
  });

  it('registers inline JSON shapes per scene, for any object', () => {
    withPortRig(adultPalette(), [examplePortSpec()], (_c, rig, [h]) => {
      const res = applyPortScene(
        rig,
        {
          version: 1,
          id: 'custom',
          ports: [
            {
              portId: 'example.port',
              objects: [
                {
                  id: 'thing',
                  shape: {
                    id: 'knotted',
                    lengthMm: 120,
                    stations: [
                      { sMm: 0, radiusMm: 6 },
                      { sMm: 40, radiusMm: 12 },
                      { sMm: 60, radiusMm: 7 },
                      { sMm: 120, radiusMm: 9 },
                    ],
                  },
                  depthMm: 45,
                },
              ],
            },
          ],
        },
        { actorAge: 28 },
      );
      created.push(...res.registeredProfiles);
      expect(res.registeredProfiles).toEqual(['scene:custom:knotted']);
      expect(getRig3DObjectProfile('scene:custom:knotted')).toBeDefined();
      expect(h!.getContacts().map((c) => c.id)).toEqual(['thing']);
      for (let i = 0; i < 10; i++) rig.update(1 / 60, 0.1 + i / 60);
      expect(rig.getPortMetrics?.('example.port')!.depthMm).toBeCloseTo(45, 3);
    });
  });

  it('refuses adult-only scenes, shapes, hands and contacts under 18', () => {
    const adultScene = { ...examScene, adultOnly: true };
    const mixed = {
      version: 1,
      id: 'mixed',
      ports: [
        {
          portId: 'mouth',
          hands: [
            { source: 'examiner-1', spread: 'together', fingerCount: 1, depthMm: 10, adultOnly: true },
            { source: 'examiner-2', spread: 'together', fingerCount: 1, depthMm: 5 },
          ],
          objects: [{ shape: { id: 'adult-shape', lengthMm: 80, stations: [{ sMm: 0, radiusMm: 8 }], adultOnly: true }, depthMm: 20 }],
          contacts: [{ id: 'c1', kind: 'finger', depthMm: 4, adultOnly: true }],
        },
        { portId: 'no.such.port' },
      ],
    };
    withPortRig(adultPalette(16), [], (_c, rig) => {
      expect(applyPortScene(rig, adultScene, { actorAge: 16 }).refused).toEqual([{ what: 'scene', reason: 'adult-only' }]);
      const res = applyPortScene(rig, mixed, { actorAge: 16 });
      expect(res.refused.map((r) => r.what).sort()).toEqual(['contact:c1', 'hand:examiner-1', 'port:no.such.port', 'shape:adult-shape']);
      expect(res.registeredProfiles).toEqual([]);
      expect(getRig3DObjectProfile('scene:mixed:adult-shape')).toBeUndefined();
      expect(res.applied).toEqual(expect.arrayContaining(['hand:examiner-2@mouth', 'port:mouth']));
    });
    // The same scene is fine for an adult with the 18+ edition on.
    withPortRig(adultPalette(28), [], (_c, rig) => {
      const res = applyPortScene(rig, mixed, { actorAge: 28 });
      created.push(...res.registeredProfiles);
      expect(res.refused.map((r) => r.what)).toEqual(['port:no.such.port']);
    });
  });
});

it('cleans up repeated scene shapes and restores previous inputs on a scene change', () => {
  withPortRig(adultPalette(), [examplePortSpec()], (_c, rig, [h]) => {
    const item = { id: 'piece', shape: { id: 'rod', lengthMm: 60, stations: [{ sMm: 0, radiusMm: 4 }] }, depthMm: 18 };
    const first = applyPortScene(rig, { version: 1, ports: [{ portId: 'example.port', objects: [item, item] }] }, { actorAge: 28 });
    rig.update(1 / 60, 1);
    expect(first.refused).toEqual([]);
    expect(new Set(h!.getContacts().map((c) => c.id)).size).toBe(2);
    expect(rig.root.children.filter((c) => c.name.startsWith('scene-object:'))).toHaveLength(2);
    expect(rig.getSceneColliders?.().length).toBeGreaterThan(1);
    applyPortScene(rig, { version: 1, ports: [{ portId: 'mouth' }] }, { actorAge: 28 });
    rig.update(1 / 60, 2);
    for (const id of first.registeredProfiles) expect(getRig3DObjectProfile(id)).toBeUndefined();
    expect(h!.getContacts()).toHaveLength(0);
    expect(rig.root.children.filter((c) => c.name.startsWith('scene-object:'))).toHaveLength(0);
  });
});
it('does not admit an adult scene with a spoofed caller age', () => {
  withPortRig(adultPalette(16), [], (_c, rig) => {
    expect(applyPortScene(rig, { version: 1, adultOnly: true, ports: [{ portId: 'mouth' }] }, { actorAge: 28 }).refused.length).toBe(1);
  });
});
it('bends a canal from the original curve and returns to the identical endpoint', () => {
  let shift = 0;
  const spec = examplePortSpec();
  spec.canal.bendMm = () => ({ u: shift, v: 0 });
  withPortRig(adultPalette(), [spec], (_c, rig, [h]) => {
    const a = h!.centerAt(1);
    const rim = h!.centerAt(0);
    shift = 5;
    for (let i = 0; i < 8; i++) rig.update(1 / 60, i / 60);
    expect(h!.centerAt(1).distanceTo(a)).toBeCloseTo(0.005, 5);
    expect(h!.centerAt(0).distanceTo(rim)).toBeLessThan(1e-6);
    shift = 0;
    rig.update(1 / 60, 1);
    expect(h!.centerAt(1).distanceTo(a)).toBeLessThan(1e-6);
  });
});

it('edits animated inline profiles in place on both bindings and controllers', () => {
  withPortRig(adultPalette(), [examplePortSpec()], (_c, rig) => {
    const shape = { id: 'oval', lengthMm: 83, stations: [{ sMm: 0, a: 7, b: 5 }] };
    for (const portId of ['example.port', 'mouth']) {
      const scene = { version: 1, ports: [{ portId, objects: [{ id: 'piece', shape, depthMm: 22 }] }] };
      const result = applyPortScene(rig, scene, { actorAge: 28 });
      expect(result.refused).toEqual([]);
      rig.update(1 / 60, 1);
      const mesh = rig.root.getObjectByName('scene-object:' + portId + ':piece');
      expect(mesh).toBeTruthy();
      const profile = getRig3DObjectProfile(result.registeredProfiles[0]);
      for (let i = 0; i < 5; i++) {
        expect(updatePortSceneObject(rig, portId, 0, { depthMm: 30 + i, rollDeg: i * 10, motion: { kind: 'twist' } })).toBe(true);
        rig.update(1 / 60, 2 + i / 60);
        expect(getRig3DObjectProfile(result.registeredProfiles[0])).toBe(profile);
        expect(rig.root.getObjectByName(mesh!.name)).toBe(mesh);
        expect(rig.getPortMetrics?.(portId)?.contacts[0]?.depthMm).toBeCloseTo(30 + i);
      }
      expect(updatePortSceneObject(rig, portId, 4, { depthMm: 12 })).toBe(false);
    }
  });
});
