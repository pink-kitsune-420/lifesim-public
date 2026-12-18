import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { resolveArtStyle } from '@lifesim/bundled';
import { lightProfile } from '../src/lib/rig2d/surface-light';
import { croupProjection, projectedHip } from '../src/lib/rig2d/quadruped-croup';
import { readQuadrupedLoad } from '../src/lib/rig3d/centaur-muscles';
import { legLoad, hipRelief, musclePeak } from '../src/lib/rig3d/hindquarter-profile';

describe('illustrated surface response', () => {
  it('lets the renderer specialize material and outline independently from art direction', () => {
    const art = resolveArtStyle('soft-anime-cel');
    const cel = lightProfile(art, 'cel', 'fur');
    expect(cel.hard).toBe(true);
    expect(cel.grain).toBeGreaterThan(0);
    expect(lightProfile(art, 'pixel', 'fur').grain).toBe(0);
    expect(lightProfile(art, 'paper', 'fur').grain).toBe(0);
    expect(lightProfile(art, 'paint').edge).toBeGreaterThan(cel.edge);
    expect(lightProfile(art, 'ink').line).toBeGreaterThan(cel.line);
    expect(cel.line).toBeGreaterThan(lightProfile(art, 'paper').line);
    expect(lightProfile(art, 'paper').line).toBeGreaterThan(lightProfile(art, 'paint').line);
    expect(lightProfile(art, 'ink', 'steel').light).toBeGreaterThan(cel.light);
    expect(lightProfile({ ...art, render: { ...art.render, line: 0, shading: 0 } })).toMatchObject({ line: 0, shadow: 0 });
    const baseLine = lightProfile(art, 'ink', 'skin', 1).line;
    const zoom4Line = lightProfile(art, 'ink', 'skin', 4).line;
    expect(zoom4Line).toBeLessThan(baseLine);
    expect(zoom4Line * 4).toBeLessThan(baseLine * 1.65);
  });
  it('uses the solved bone axes even for poses with twist', () => {
    const upper = new THREE.Bone(),
      lower = new THREE.Bone();
    for (const t of [-1, -0.55, 0, 0.3, 0.65, 1]) {
      upper.rotation.set(t, 0.3, -0.19);
      lower.rotation.set(-t, 0.14, 0.02);
      const axis = () => new THREE.Vector3(0, -1, 0);
      const expected = legLoad(-axis().applyQuaternion(upper.quaternion).z, axis().applyQuaternion(lower.quaternion).z);
      const load = readQuadrupedLoad({ taurBL_upper: upper, taurBL_lower: lower });
      expect(load.BL!.middle).toBeCloseTo(expected.middle);
      expect(load.BL!.superficial).toBeCloseTo(expected.superficial);
      expect(load.BR).toBeUndefined();
    }
  });
  it('shares the recessed seam, clips only the near side and mirrors the loaded leg', () => {
    expect(hipRelief(0).seat).toBeLessThan(hipRelief(musclePeak).seat);
    const loads = { BL: legLoad(0.42, 0.25), BR: legLoad(-0.4, 0.33) };
    for (let deg = 90; deg <= 180; deg++) {
      const yaw = Math.sin((deg * Math.PI) / 180),
        back = -Math.cos((deg * Math.PI) / 180);
      const c = croupProjection(yaw, back, 85);
      const hip = projectedHip(c, 1, yaw, back, false, loads);
      const mirror = projectedHip(croupProjection(-yaw, back, 85), -1, -yaw, back, true, loads);
      expect(hip.peak).toBeCloseTo(-mirror.peak);
      expect(hip.lift).toBeCloseTo(mirror.lift);
      expect(hip.overlap).toBeCloseTo(mirror.overlap);
      expect(projectedHip(c, -1, yaw, back, false, loads).overlap).toBe(0);
      if (deg === 180) expect(hip.overlap).toBe(0);
      if (deg === 125) expect(hip.overlap).toBeGreaterThan(1);
    }
  });
});
