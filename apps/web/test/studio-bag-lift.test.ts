import { describe, it, expect } from 'vitest';
import { Mesh, Quaternion, Vector3 } from 'three';
import { handlingProfile, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { strapSteps } from '../src/lib/rig3d/strap-contact';
import { palmFraction } from '../src/lib/rig3d/bag-reach';
import { render } from './port-test-utils';

describe('Wrist and supported bag follow the same bridge', () => {
  it.each([
    ['canvas-tote', 1, '80', 'surface'],
    ['messenger-bag', 0.7, '120', 'surface'],
    ['canvas-tote', 0.8, '120', 'worn'],
    ['messenger-bag', 1, '80', 'worn'],
  ] as const)('%s at %s m with %s%% hands starting on %s', (item, height, handPct, origin) => {
    const profile = handlingProfile(item);
    const rig = buildProceduralAnimeRig(
      {
        ...rigPaletteFromVisualSpec({ topStyle: 'blazer', handPct }, { age: 32, dressState: 'clothed' }),
        handlingBag: { profile, stowed: origin === 'surface' },
      },
      render,
    );
    const { root, dressing } = rig;
    const d = dressing!;
    const prefix = profile.hand === 'left' ? 'l' : 'r';
    const wrist = root.getObjectByName(prefix + 'Hand')!,
      middle = root.getObjectByName(prefix + 'Middle1')!;
    const active = d.movingMesh as Mesh;
    const dt = 0.05;
    let time = 0;
    const step = () => {
      rig.update(dt, (time += dt));
      root.updateMatrixWorld(true);
    };
    const grip = () => {
      expect(active.visible).toBe(true);
      const p = active.geometry.getAttribute('position');
      const center = p.count - 4 * (strapSteps + 1) + 2 * strapSteps;
      const seat = active.localToWorld(new Vector3().fromBufferAttribute(p, center).lerp(new Vector3().fromBufferAttribute(p, center + 2), 0.5));
      const palm = wrist.getWorldPosition(new Vector3()).lerp(middle.getWorldPosition(new Vector3()), palmFraction);
      expect(seat.distanceTo(palm)).toBeLessThan(0.004);
    };
    try {
      root.position.set(2, 0.32, -1);
      root.rotation.y = 1.15;
      for (let i = 0; i < 4; i++) step();
      d.handle(origin, height, () => {});
      if (origin === 'worn') {
        let turns = 0,
          travel = 0;
        let old = wrist.getWorldQuaternion(new Quaternion()),
          point = wrist.getWorldPosition(new Vector3());
        for (let i = 0; i < 60 && !d.held; i++) {
          step();
          const q = wrist.getWorldQuaternion(new Quaternion()),
            next = wrist.getWorldPosition(new Vector3());
          turns = Math.max(turns, old.angleTo(q));
          travel = Math.max(travel, point.distanceTo(next));
          old = q;
          point = next;
        }
        expect(d.held).toBe(true);
        expect(turns).toBeLessThan(0.9);
        expect(travel).toBeLessThan(0.225);
        grip();
        d.decide('place');
      }
      // The reversible support leg lasts 1.8 s. Sample the full loaded
      // portion in both directions, before the fingers start to open.
      for (let i = 1; i <= 36; i++) {
        step();
        const progress = origin === 'surface' ? 1 - i / 36 : i / 36;
        if (progress <= 0.6) grip();
      }
      if (origin === 'surface') {
        if (!d.held) step();
        expect(d.held).toBe(true);
        grip();
      } else {
        if (d.active) step();
        expect(d.active).toBe(false);
        expect(active.position.y).toBeCloseTo(height + 0.003, 5);
      }
    } finally {
      rig.dispose();
    }
  });
});
