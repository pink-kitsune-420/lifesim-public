import { it, expect } from 'vitest';
import * as THREE from 'three';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';

it.each(['merfolk', 'lamia-naga', 'cecaelia', 'arachne-insectoid'] as const)(
  'grounds the loaded %s surface at rest without changing stage placement',
  (speciesModel) => {
    for (const heightPct of ['82', '100', '118']) {
      const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel, heightPct }, { age: 32, dressState: 'clothed' }));
      try {
        const origin = new THREE.Vector3(0.21, 0.17, -0.36);
        rig.root.position.copy(origin);
        rig.root.scale.setScalar(0.89);
        rig.root.rotation.y = 0.73;
        let standing = 0;
        const hips = rig.root.getObjectByName('hips')!;
        for (const bodyLoop of ['idle', 'talking', 'seated', 'lounging'] as const) {
          rig.setAnimationState!({ bodyLoop, localFloor: true });
          for (let i = 0; i <= 30; i++) {
            rig.update(1 / 30, i / 30);
            if (i % 5) continue;
            rig.root.updateMatrixWorld(true);
            expect(rig.root.position.equals(origin)).toBe(true);
            const low = Math.min(...rig.getStageContacts!().map((p) => p.y));
            expect(Math.abs(low - origin.y), heightPct + ' ' + bodyLoop + ' ' + i).toBeLessThan(0.0005);
          }
          if (bodyLoop === 'idle') standing = hips.position.y;
          if (bodyLoop === 'seated') expect(hips.position.y).toBeLessThan(standing - 0.12);
        }
        if (speciesModel === 'merfolk') {
          rig.setAnimationState!({ bodyLoop: 'aquatic-swim' });
          const heights = [];
          for (let i = 0; i <= 60; i++) {
            rig.update(1 / 30, i / 30);
            rig.root.updateMatrixWorld(true);
            heights.push(Math.min(...rig.getStageContacts!().map((p) => p.y)));
          }
          expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.16);
        }
      } finally {
        rig.dispose();
      }
    }
  },
  15000,
);

it.each(['centaur', 'merfolk', 'lamia-naga', 'cecaelia', 'arachne-insectoid'] as const)(
  'extends the loaded %s chain with stature and preserves its floor contact',
  (speciesModel) => {
    const hipHeights = [];
    for (const heightPct of ['82', '100', '118']) {
      const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel, heightPct }, { age: 32, dressState: 'clothed' }));
      try {
        rig.setAnimationState!({ bodyLoop: 'idle' });
        rig.update(0, 1.1);
        rig.root.updateMatrixWorld(true);
        hipHeights.push(rig.root.getObjectByName('hips')!.getWorldPosition(new THREE.Vector3()).y);
        const gait = speciesModel === 'centaur' ? 'quadruped-trot' : speciesModel === 'arachne-insectoid' ? 'arachnid-skitter' : null;
        if (gait) rig.setAnimationState!({ bodyLoop: gait });
        for (let i = 0; i <= 12; i++) {
          rig.update(0, i / 12);
          rig.root.updateMatrixWorld(true);
          expect(Math.abs(Math.min(...rig.getStageContacts!().map((p) => p.y)))).toBeLessThan(0.002);
        }
      } finally {
        rig.dispose();
      }
    }
    for (let i = 1; i < hipHeights.length; i++) expect(hipHeights[i]! - hipHeights[i - 1]!).toBeGreaterThan(0.1);
  },
  15000,
);

it('matches the six deformed shadow footprints to independent world-space samples', () => {
  const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel: 'cecaelia' }, { age: 32, dressState: 'clothed' }));
  try {
    rig.root.rotation.y = -0.79;
    rig.root.position.set(0.45, 0.26, -0.31);
    rig.root.scale.setScalar(1.13);
    rig.setAnimationState!({ bodyLoop: 'tentacle-wave' });
    for (let i = 0; i < 6; i++) {
      rig.update(0, i * 0.45);
      rig.root.updateMatrixWorld(true);
      const actual = rig.getStageContacts!();
      expect(actual).toHaveLength(6);
      for (let j = 0; j < 6; j++) {
        const m = rig.root.getObjectByName('species_cecaelia_tentacle_' + j + '_0') as THREE.SkinnedMesh;
        const vertices = Array.from(new Set(m.geometry.index!.array), (k) => m.getVertexPosition(k, new THREE.Vector3()).applyMatrix4(m.matrixWorld));
        const low = Math.min(...vertices.map((v) => v.y));
        let total = 0;
        const mean = new THREE.Vector3();
        for (const v of vertices) {
          const w = Math.max(0, 1 - (v.y - low) / 0.012);
          total += w;
          mean.addScaledVector(v, w);
        }
        expect(actual[j]!.distanceTo(mean.divideScalar(total).setY(low))).toBeLessThan(1e-6);
      }
    }
  } finally {
    rig.dispose();
  }
});

it.each([
  ['lamia-naga', 'serpentine-slither', '118'],
  ['lamia-naga', 'serpentine-coil', '82'],
  ['cecaelia', 'tentacle-fan', '118'],
  ['kraken', 'tentacle-wave', '82'],
  ['abyssal', 'tentacle-sway', '82'],
  ['arachne-insectoid', 'multi-arm-gesture', '118'],
] as const)('keeps %s loaded throughout %s and its return to rest', (speciesModel, motion, heightPct) => {
  const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel, heightPct }, { age: 28, dressState: 'clothed' }));
  try {
    rig.root.position.set(-0.4, 0.19, 0.6);
    rig.root.scale.setScalar(0.87);
    rig.root.rotation.y = 2.3;
    let error = 0;
    for (let i = 0; i < 88; i++) {
      if (i === 0 || i === 8 || i === 68) rig.setAnimationState!({ bodyLoop: i === 8 ? motion : 'idle' });
      rig.update(1 / 30, i / 30);
      rig.root.updateMatrixWorld(true);
      const low = Math.min(...rig.getStageContacts!().map((p) => p.y));
      error = Math.max(error, Math.abs(low - rig.root.position.y));
    }
    expect(error).toBeLessThan(0.0005);
  } finally {
    rig.dispose();
  }
});

it.each([30, 60, 120])('blends out of a raised tentacle wave without a one-frame reset at %i Hz', (fps) => {
  const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel: 'cecaelia' }, { age: 28, dressState: 'clothed' }));
  try {
    const tip = rig.root.getObjectByName('tentacle1_2')!;
    const sample = () => tip.getWorldPosition(new THREE.Vector3());
    rig.setAnimationState!({ bodyLoop: 'tentacle-wave' });
    rig.update(0, 1.9);
    const high = sample();
    rig.setAnimationState!({ bodyLoop: 'idle' });
    rig.update(1 / fps, 1.9 + 1 / fps);
    const first = sample();
    expect(high.distanceTo(first) * fps).toBeLessThan(3);
    rig.update(0, 1.9 + 1 / fps);
    expect(sample().distanceTo(first)).toBeLessThan(0.01);
    for (let i = 2; i <= fps; i++) rig.update(1 / fps, 1.9 + i / fps);
    expect(sample().distanceTo(high)).toBeGreaterThan(0.38);
  } finally {
    rig.dispose();
  }
});

it('reverses an interrupted lower-body transition from its current weights', async () => {
  const { createExtensionBlend } = await import('../src/lib/rig3d/extension-motion');
  const step = createExtensionBlend();
  step('tentacle-fan', 0);
  const mixed = { ...step('tentacle-wave', 0.2) };
  expect(mixed['tentacle-wave']).toBeCloseTo(0.5);
  expect(mixed['tentacle-fan']).toBeCloseTo(0.5);
  const interrupted = { ...step('idle', 1 / 120) };
  expect(interrupted['tentacle-fan']).toBeGreaterThan(0.49);
  expect(interrupted['tentacle-wave']).toBeGreaterThan(0.49);
  expect(step('idle', 0)).toEqual(interrupted);
  for (let i = 0; i < 60; i++) step('idle', 1 / 120);
  expect(Object.values(step('idle', 0)).every((v) => v === 0)).toBe(true);
});

it.each([30, 60, 120])('lands an aquatic fin without snapping the hips or distal joint at %i Hz', (hz) => {
  const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel: 'merfolk', heightPct: '118' }, { age: 32, dressState: 'clothed' }));
  try {
    const hip = rig.root.getObjectByName('hips')!;
    const joint = rig.root.getObjectByName('fin4')!;
    const tip = () => joint.getWorldPosition(new THREE.Vector3());
    const dt = 1 / hz;
    rig.root.position.set(0.12, 0.27, -0.31);
    rig.root.rotation.y = 0.93;
    rig.setAnimationState!({ bodyLoop: 'aquatic-swim', localFloor: true });
    for (let i = -hz; i <= 0; i++) rig.update(dt, 2.8 + i * dt);
    const before = tip();
    const height = hip.position.y;
    rig.setAnimationState!({ bodyLoop: 'idle' });
    rig.update(dt, 2.8 + dt);
    expect(before.distanceTo(tip()) * hz).toBeLessThan(1.5);
    expect(Math.abs(hip.position.y - height) * hz).toBeLessThan(0.7);
    const stopped = tip();
    rig.setPlayback!({ paused: true });
    rig.update(dt, 2.8 + dt);
    expect(stopped.distanceTo(tip())).toBeLessThan(0.0005);
    rig.setPlayback!({ paused: false });
    for (let i = 2; i <= hz / 2; i++) rig.update(dt, 2.8 + i * dt);
    rig.root.updateMatrixWorld(true);
    const low = Math.min(...rig.getStageContacts!().map((p) => p.y));
    expect(Math.abs(low - 0.27)).toBeLessThan(0.0005);
    expect(stopped.distanceTo(tip())).toBeGreaterThan(0.1);
  } finally {
    rig.dispose();
  }
});

it('carries a partially landed fin into a second stroke and closes a submerged gap from below', async () => {
  const { createFinSupport, createSwimTransfer } = await import('../src/lib/rig3d/extension-motion');
  const support = createFinSupport();
  const step = createSwimTransfer();
  expect(support(undefined, step('aquatic-swim', 0))).toBe(0);
  expect(support(-0.18, step('idle', 0.1))).toBeCloseTo(-0.028125);
  const offset = support(-0.12, step('talking', 0.1));
  expect(offset + 0.12).toBeCloseTo(0.09);
  expect(support(undefined, step('aquatic-swim', 0.2))).toBeCloseTo(offset / 2);
  expect(support(undefined, step('aquatic-swim', 0.2))).toBe(0);
  expect(support(0.12, step('idle', 0.2))).toBeCloseTo(0.06);
  expect(support(0.05, step('idle', 0.2))).toBeCloseTo(0.05);
});

it('keeps centaur support continuous between kneeling variants and standing', () => {
  const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel: 'centaur' }, { age: 30, dressState: 'clothed' }));
  try {
    const hips = rig.root.getObjectByName('hips')!;
    let elapsed = 0,
      peak = 0;
    let last: number | undefined;
    for (const [bodyLoop, steps] of [
      ['kneeling', 60],
      ['idle', 12],
      ['kneeling-spread', 60],
      ['idle', 60],
    ] as const) {
      rig.setAnimationState!({ bodyLoop });
      for (let i = 0; i < steps; i++) {
        rig.update(1 / 30, (elapsed += 1 / 30));
        const y = hips.getWorldPosition(new THREE.Vector3()).y;
        if (last !== undefined) peak = Math.max(peak, Math.abs(y - last));
        last = y;
      }
    }
    expect(peak).toBeLessThan(0.06);
  } finally {
    rig.dispose();
  }
}, 15000);
