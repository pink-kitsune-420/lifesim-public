import { describe, expect, it } from 'vitest';
import { BufferGeometry, Mesh, Triangle, Vector3 as V } from 'three';
import { handlingProfile, resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { createTriangleCrossingTest, inspectCrossings } from '../src/lib/rig3d/mesh-quality';
import { strapSteps } from '../src/lib/rig3d/strap-contact';
import { createStrapProbe } from '../../../scripts/rig-strap-probe.mjs';

describe('Fitted strap through the whole reach and release', () => {
  it('finds a sleeve between rails even when no rail cuts the sleeve', () => {
    const crosses = createTriangleCrossingTest();
    const strap = new Triangle(new V(-0.015, 0, 0), new V(0.015, 0, 0), new V(-0.015, 0.042, 0));
    const sleeve = new Triangle(new V(-0.002, 0.012, -0.002), new V(-0.002, 0.012, 0.002), new V(0.001, 0.017, 0));
    expect(crosses(strap, sleeve)).toBe(true);
    expect(crosses(sleeve, strap)).toBe(true);
    sleeve.a.z = 0;
    expect(crosses(strap, sleeve)).toBe(false);
    sleeve.b.z = 0;
    expect(crosses(strap, sleeve)).toBe(false);
  });
  it('keeps both sides of a tight webbing bend facing out on the way back to the shoulder', () => {
    const profile = { ...handlingProfile('canvas-tote'), hand: 'left' as const };
    const pal = rigPaletteFromVisualSpec(
      { topStyle: 'blazer', bottomStyle: 'jeans', handPct: '80', frameBlendPct: '100' },
      { age: 32, dressState: 'clothed' },
    );
    const rig = buildProceduralAnimeRig({ ...pal, handlingBag: { profile, stowed: false } }, resolveArtStyle('soft-anime-cel').render);
    try {
      const d = rig.dressing!,
        worn = rig.root.getObjectByName('worn_shoulder_bag') as Mesh,
        inspect = createStrapProbe(worn, profile);
      let t = 0;
      const tick = (dt: number) => {
        rig.update(dt, (t += dt));
        rig.root.updateMatrixWorld(true);
      };
      for (let i = 0; i < 4; i++) tick(0.05);
      d.handle!('worn', 0.8, () => {});
      let defects = 0;
      for (let step = 1; step <= 94; step++) {
        if (step === 51) {
          expect(d.held).toBe(true);
          d.decide!('return');
        }
        tick(profile.seconds / 44);
        const r = inspect(worn.visible ? worn : (d.movingMesh as Mesh));
        defects += r.bandFolds + r.bandSlivers;
      }
      expect(defects).toBe(0);
    } finally {
      rig.dispose();
    }
  });
  it('keeps the inner and outer edges apart while turning a full-length tote towards the body', () => {
    const profile = { ...handlingProfile('canvas-tote'), hand: 'left' as const };
    const pal = rigPaletteFromVisualSpec(
      { topStyle: 'blazer', bottomStyle: 'jeans', upperArmLenPct: '85', forearmLenPct: '115', handPct: '120', armPct: '132' },
      { age: 32, dressState: 'clothed' },
    );
    const rig = buildProceduralAnimeRig({ ...pal, handlingBag: { profile, stowed: false } }, resolveArtStyle('soft-anime-cel').render);
    const band = new BufferGeometry();
    try {
      const d = rig.dressing!,
        active = d.movingMesh as Mesh;
      // Read every strap triangle directly from the shared live buffer.
      band.setAttribute('position', active.geometry.getAttribute('position'));
      band.setIndex(Array.from(active.geometry.index!.array.slice(-24 * strapSteps)));
      const mesh = new Mesh(band, active.material);
      let t = 0;
      const tick = (dt: number) => {
        rig.update(dt, (t += dt));
        rig.root.updateMatrixWorld(true);
      };
      for (let i = 0; i < 4; i++) tick(0.05);
      d.handle!('worn', 0.8, () => {});
      for (let step = 1; step <= 74; step++) {
        tick(profile.seconds / 99);
        if (step >= 64) {
          expect(active.visible).toBe(true);
          expect(inspectCrossings(mesh).count, 'step ' + step).toBe(0);
        }
      }
    } finally {
      band.dispose();
      rig.dispose();
    }
  });
  it.each([
    ['left', 'canvas-tote', 0.8, 44, {}],
    ['right', 'canvas-tote', 1, 99, { heightPct: '114', shoulderPct: '114', upperArmLenPct: '115', forearmLenPct: '85', handPct: '120' }],
    ['left', 'messenger-bag', 0, 44, { heightPct: '87', shoulderPct: '90', upperArmLenPct: '85', forearmLenPct: '115', handPct: '80' }],
  ] as const)('keeps the edge lit and the loop continuous for %s %s at %s m / %i steps', (hand, family, support, steps, look) => {
    const compact = family === 'canvas-tote';
    const profile = { ...handlingProfile(family), hand, ...(compact ? { width: 0.23, height: 0.17, strap: 0.22 } : {}) };
    const pal = rigPaletteFromVisualSpec({ topStyle: 'blazer', bottomStyle: 'jeans', ...look }, { age: 32, dressState: 'clothed' });
    const rig = buildProceduralAnimeRig({ ...pal, handlingBag: { profile, stowed: false } }, resolveArtStyle('soft-anime-cel').render);
    try {
      const d = rig.dressing!,
        worn = rig.root.getObjectByName('worn_shoulder_bag') as Mesh;
      const probe = createStrapProbe(worn, profile),
        moving = d.movingMesh as Mesh;
      const g = worn.geometry,
        position = g.getAttribute('position'),
        normal = g.getAttribute('normal');
      let clock = 0,
        issues = 0,
        peak = -Infinity,
        spread = 0,
        compressed = 0,
        normalError = 0;
      const tick = (dt: number) => {
        rig.update(dt, (clock += dt));
        rig.root.updateMatrixWorld(true);
      };
      for (let i = 0; i < 4; i++) tick(0.05);
      const before = probe(worn);
      d.handle!('worn', support, () => {});
      for (let i = 1; i <= 2 * steps + 6; i++) {
        if (i === steps + 7) {
          expect(d.held).toBe(true);
          d.decide!('place');
        }
        tick(profile.seconds / steps);
        const bag = worn.visible ? worn : moving;
        if (!bag.visible || bag.geometry !== g) throw Error('Lost the shared strap mesh at ' + i);
        const row = probe(bag);
        issues += row.bandFolds + row.bandSlivers;
        peak = Math.max(peak, row.lengthPct);
        spread = Math.max(spread, row.longPct);
        compressed = Math.min(compressed, row.shortPct);
        for (let k = normal.count - 4 * (strapSteps + 1); k < normal.count; k++) {
          const size = Math.hypot(normal.getX(k), normal.getY(k), normal.getZ(k));
          normalError = Math.max(normalError, Math.abs(size - 1));
        }
      }
      expect(issues).toBe(0);
      expect(normalError).toBeLessThan(1e-5);
      // Guard both the loop and local sampling. Rings can slide and bunch
      // as the handle folds down onto the case. Neither is cloth strain.
      expect(peak).toBeLessThan(20);
      expect(spread).toBeLessThan(270);
      expect(compressed).toBeGreaterThan(-85);
      const after = probe(moving, true);
      expect(after.fittedMm).toBe(before.fittedMm);
      expect(after.spans).toHaveLength(strapSteps);
      expect(after.loopMm).toBeLessThan(before.fittedMm * 0.6);
      expect(g.getAttribute('position')).toBe(position);
      expect(g.getAttribute('normal')).toBe(normal);
    } finally {
      rig.dispose();
    }
  });
  it('unwinds the shoulder as a long upper arm clears the buckle on return', () => {
    const profile = { ...handlingProfile('canvas-tote'), hand: 'left' as const, width: 0.23, height: 0.17, strap: 0.22 };
    const pal = rigPaletteFromVisualSpec(
      {
        topStyle: 'blazer',
        bottomStyle: 'jeans',
        heightPct: '118',
        shoulderPct: '120',
        upperArmLenPct: '115',
        forearmLenPct: '85',
        handPct: '120',
        chestPct: '130',
      },
      { age: 32, dressState: 'clothed' },
    );
    const rig = buildProceduralAnimeRig({ ...pal, handlingBag: { profile, stowed: false } }, resolveArtStyle('soft-anime-cel').render);
    try {
      const d = rig.dressing!;
      const worn = rig.root.getObjectByName('worn_shoulder_bag') as Mesh;
      const sample = createStrapProbe(worn, profile);
      const steps = 99;
      const dt = profile.seconds / steps;
      let clock = 0,
        peak = 0,
        failures = 0;
      const tick = () => {
        rig.update(dt, (clock += dt));
        rig.root.updateMatrixWorld(true);
      };
      for (let i = 0; i < 4; i++) tick();
      d.handle!('worn', 1, () => {});
      for (let i = 1; i <= steps * 2 + 6; i++) {
        if (i === steps + 7) {
          expect(d.held).toBe(true);
          d.decide!('return');
        }
        tick();
        const row = sample(worn.visible ? worn : (d.movingMesh as Mesh));
        peak = Math.max(peak, row.lengthPct);
        failures += row.bandSlivers + row.bandFolds;
      }
      expect(failures).toBe(0);
      expect(peak).toBeLessThan(20);
      expect(worn.visible).toBe(true);
    } finally {
      rig.dispose();
    }
  });
});
