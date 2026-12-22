import { expect, it } from 'vitest';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { InstancedMesh, Matrix4, Vector3 } from 'three';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { createSaliva } from '../src/lib/rig3d/saliva';

it('keeps supply, release and recovery independent of render rate', () => {
  for (const hz of [24, 30, 60, 120]) {
    const sim = createSaliva('saliva', false);
    expect(sim.request('')).toBe(true);
    expect(sim.request('')).toBe(false);
    const shots: number[] = [];
    for (let i = 0; i < hz; i++) {
      const amount = sim.advance(1 / hz, 100, false, false, '');
      if (amount) shots.push(amount);
    }
    expect(shots).toEqual([0.32]);
    expect(sim.read('').volumeMl).toBeCloseTo(0.59, 8);
    expect(sim.read('').phase).toBe('ready');
    expect(sim.request('')).toBe(true);
    expect(sim.advance(0.3, 100, false, true, '')).toBe(0);
    const once = sim.read('').volumeMl;
    sim.advance(0.1, 100, false, true, '');
    expect(sim.read('').volumeMl).toBeCloseTo(once + 0.001);
    expect(sim.read('').ejectedMl).toBe(0.32);
    expect(sim.read('').volumeMl).toBeLessThan(0.59);
  }
});

it('bounds oral supply and handles absent mouths and synthetic replacements', () => {
  const absent = createSaliva('none', false);
  expect(absent.request('')).toBe(false);
  expect(absent.withdraw(1)).toBe(0);
  const wet = createSaliva('saliva', false);
  const dry = createSaliva('saliva', false);
  const pump = createSaliva('synthetic', true);
  for (const sim of [wet, dry, pump]) {
    expect(sim.withdraw(NaN)).toBe(0);
    expect(sim.withdraw(3)).toBeCloseTo(0.9);
    expect(sim.request('')).toBe(false);
    sim.advance(5, 60, sim === wet, false, '');
  }
  expect(wet.read('').volumeMl).toBeGreaterThan(dry.read('').volumeMl);
  expect(pump.request('')).toBe(true);
  expect(pump.advance(0.4, 60, false, false, 'Prop')).toBe(0);
  pump.advance(100, 60, false, false, '');
  expect(pump.read('').volumeMl).toBe(pump.read('').capacityMl);
});

it('launches from the posed face once and keeps airborne drops in world space', () => {
  const pal = rigPaletteFromVisualSpec({ motionStyle: 'natural' }, { age: 24, dressState: 'clothed' });
  const rig = buildProceduralAnimeRig(pal);
  try {
    rig.root.position.set(1, 0, 2);
    rig.root.rotation.y = Math.PI / 2;
    rig.update(1 / 60, 0);
    const pool = rig.root.getObjectByName('fluid_droplet_pool') as InstancedMesh;
    const first = () => {
      pool.updateWorldMatrix(true, false);
      const m = new Matrix4();
      pool.getMatrixAt(0, m);
      return new Vector3().setFromMatrixPosition(m.premultiply(pool.matrixWorld));
    };
    rig.fluidSystem!.setQualityMode('off');
    expect(rig.requestSpit!()).toBe(false);
    rig.fluidSystem!.setQualityMode('dynamic');
    expect(rig.requestSpit!()).toBe(true);
    rig.setPlayback!({ paused: true, speed: 1 });
    const frozen = rig.getSaliva!();
    rig.update(0.4, 0.4);
    expect(rig.getSaliva!()).toEqual(frozen);
    rig.setPlayback!({ paused: false, speed: 1 });
    for (let i = 0; i < 15; i++) rig.update(1 / 60, (i + 1) / 60);
    expect(pool.count).toBe(4);
    const pos = first();
    expect(pos.distanceTo(rig.getInspectionPort!('mouth')!.frameAt(0).position)).toBeLessThan(0.09);
    rig.root.position.x += 2;
    rig.update(1 / 60, 16 / 60);
    expect(first().distanceTo(pos)).toBeLessThan(0.05);
    expect(first().x).toBeGreaterThan(pos.x);
    expect(rig.getSaliva!().ejectedMl).toBeCloseTo(0.32);
    rig.fluidSystem!.cleanAll();
    expect(pool.count).toBe(0);
  } finally {
    rig.dispose();
  }
}, 30000);
