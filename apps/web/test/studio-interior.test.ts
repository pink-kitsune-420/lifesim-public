import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { garmentSpace, approachGap } from '../src/lib/garment-space';
import { garmentTargets } from '../src/lib/garment-room';
import { buildGarmentInterior, interiorTransform, overviewCamera } from '../src/lib/rig3d/garment-interior';
import { placementMotion } from '../src/lib/rig3d/garment-placement';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { render } from './port-test-utils';

const points = garmentTargets(
  [
    { id: 'oak', label: 'Oak table', height: 0.8, occupied: false },
    { id: 'shelf', label: 'Hall shelf', height: 0.94, occupied: false },
  ],
  [],
);
function hall() {
  return garmentSpace('Hall', 'hallway', 1.25, points)!;
}
describe('Shared handling space', () => {
  it('separates overlapping pack spots and preserves addresses in both views', () => {
    const room = hall();
    expect(room).toEqual(hall());
    expect(room.anchors.map((a) => a.id)).toEqual(['oak', 'shelf', '']);
    for (const a of room.anchors) {
      expect(a.walk).toBeGreaterThan(0);
      const local = interiorTransform(a);
      const target = new T.Vector3(a.x, a.height, a.z).applyMatrix4(local);
      expect(target.x).toBeCloseTo(0);
      expect(target.y).toEqual(a.height);
      expect(target.z).toBeCloseTo(a.depth);
      for (let t = 0; t <= 1; t += 0.05) {
        const p = new T.Vector3(0, 0, -a.walk * t).applyMatrix4(local.clone().invert());
        expect(Math.abs(p.x) + 0.41).toBeLessThanOrEqual(room.width / 2);
        expect(Math.abs(p.z) + 0.41).toBeLessThanOrEqual(room.depth / 2);
        for (const o of [...room.furniture, ...room.anchors])
          if (o !== a) expect(Math.abs(p.x - o.x) >= o.w / 2 + 0.41 || Math.abs(p.z - o.z) >= o.d / 2 + 0.41).toBe(true);
      }
    }
  });
  it('handles missing coordinates, crowded rooms and a zero-length walk', () => {
    expect(garmentSpace('Room', 'living', NaN, [{ ...points[0]!, x: Infinity, y: NaN }])?.anchors[0]?.x).toBe(0);
    expect(garmentSpace('Room', 'living', 1, Array(21).fill(points[0]))).toBeUndefined();
    expect(approachGap(0, 0)).toBe(0);
    const gaps = Array.from({ length: 32 }, (_, i) => approachGap(1.18, i / 15));
    expect(gaps[0]).toBe(1.18);
    expect(gaps.at(-1)).toBe(0);
    expect(gaps).toEqual(gaps.slice().sort((a, b) => b - a));
  });
  it('projects the plan, picks the actual folded copy and owns a single set of resources', () => {
    const room = hall(),
      scene = new T.Scene(),
      camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 20);
    const at = room.anchors[0]!;
    at.copies.push({ serial: 9, color: '#cc7711' });
    const { eye, horizontal, vertical } = overviewCamera(camera, room);
    Object.assign(camera, { left: -horizontal, right: horizontal, top: vertical, bottom: -vertical });
    camera.updateProjectionMatrix();
    const resources: { dispose(): void }[] = [];
    const { group, hit } = buildGarmentInterior(
      {
        scene,
        own: (value) => {
          resources.push(value);
          return value;
        },
      },
      room,
      eye,
    );
    expect(resources.length).toBe(3);
    const ray = new T.Raycaster();
    const p = new T.Vector3(at.x, at.height + 0.08, at.z).project(camera);
    expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThan(1);
    ray.setFromCamera(new T.Vector2(p.x, p.y), camera);
    expect(hit(ray.intersectObject(group, false)[0]!.instanceId!)).toBe('oak');
    const active = buildGarmentInterior(
      {
        scene,
        own: (value) => {
          resources.push(value);
          return value;
        },
      },
      room,
      eye,
      { at, serial: 9 },
    );
    expect(active.group.count).toBeLessThan(group.count);
    for (const r of resources) r.dispose();
  });
});
describe('Walk, carry and retrieve', () => {
  it.each([0, 0.82, 0.94])('keeps the fitted fold still at %s m until reaching it', (height) => {
    const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ topStyle: 'blazer', topLayer: 'removed' }), render);
    try {
      const action = placementMotion(rig, 'surface', height, 1.18);
      action.step(0);
      const cloth = rig.root.getObjectByName('jacket_in_motion') as T.Mesh;
      const vertices = cloth.geometry.getAttribute('position') as T.BufferAttribute;
      const sample = () => cloth.localToWorld(new T.Vector3().fromBufferAttribute(vertices, 0));
      const resting = sample(),
        version = vertices.version;
      expect(resting.y).toBeGreaterThanOrEqual(height);
      for (let i = 0; i < 20; i++) {
        expect(action.step(0.08).held).toBe(false);
        expect(sample().distanceTo(resting)).toBeLessThan(0.0001);
        expect(vertices.version).toBe(version);
      }
      expect(rig.root.position.z).toBeGreaterThan(-0.2);
      for (let i = 0; i < 30; i++) action.step(0.08);
      expect(action.gap).toBe(0);
      expect(rig.dressing!.held).toBe(true);
      expect(sample().distanceTo(resting)).toBeGreaterThan(0.1);
      action.decide('place');
      for (let i = 0; i < 24; i++) action.step(0.08);
      expect(action.step(0).result).toBe('placed');
      expect(sample().distanceTo(resting)).toBeLessThan(0.0001);
    } finally {
      rig.dispose();
    }
  });
  it.each(['worn', 'carried'] as const)('waits for arrival with a %s coat and respects cancellation', (origin) => {
    const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ topStyle: 'blazer', topLayer: origin === 'worn' ? 'worn' : 'removed' }), render);
    try {
      const action = placementMotion(rig, origin, 0.8, 1.18);
      for (let i = 0; i < 16; i++) expect(action.step(0.08).held).toBe(false);
      expect(rig.root.getObjectByName(origin === 'worn' ? 'torso_clothing' : 'jacket_in_motion')?.visible).toBe(true);
      action.decide('place');
      for (let i = 0; i < 44; i++) action.step(0.08);
      expect(action.step(0).held).toBe(true);
      rig.dressing!.cancel();
      expect(action.step(0.08).result).toBe('cancel');
    } finally {
      rig.dispose();
    }
  });
});
