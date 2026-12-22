import { expect, it } from 'vitest';
import * as THREE from 'three';
import { BUILTIN_POSES, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { resolveBodyMotion } from '../src/lib/rig3d/body-motion';
import { alignRigToFurniture } from '../src/lib/rig3d/scene-interaction';

it.each([
  ['quadruped', 'quadruped-trot'],
  ['serpentine', 'serpentine-slither'],
  ['arachnid', 'arachnid-skitter'],
  ['aquatic-fin', 'aquatic-swim'],
  ['cecaelia-tentacles', 'tentacle-sway'],
] as const)('selects travel from the %s skeleton without changing custom actions', (plan, gait) => {
  const speeds = (['walk', 'jog', 'run'] as const).map((action) => {
    const motion = resolveBodyMotion(plan, action);
    expect(motion.loop).toBe(gait);
    return motion.tempo;
  });
  expect(speeds[0]).toBeLessThan(speeds[1]!);
  expect(speeds[1]).toBeLessThan(speeds[2]!);
  expect(resolveBodyMotion(plan, 'pose-static').folded).toBe(false);
  expect(resolveBodyMotion(plan, 'seated', true).folded).toBe(false);
  expect(resolveBodyMotion(plan, 'walk', true).loop).toBe('walk');
  expect(resolveBodyMotion(plan, 'talking').loop).toBe('talking');
});

it.each(['biped', 'digitigrade', 'gelatinous'] as const)('keeps existing %s actions intact', (plan) => {
  for (const action of ['seated', 'walk', 'run', 'jog', 'sleeping'] as const) {
    expect(resolveBodyMotion(plan, action)).toMatchObject({ loop: action, lower: action, folded: false, tempo: 1 });
  }
});

it.each(['82', '100', '118'])('grounds four limbs at %s percent stature for a seat, chair and drawn pose', (heightPct) => {
  const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel: 'centaur', heightPct }, { age: 30, dressState: 'clothed' }));
  try {
    const { root } = rig;
    const hips = root.getObjectByName('hips')!;
    const barrel = root.getObjectByName('species_centaur_equine_barrel') as THREE.Mesh;
    const v = new THREE.Vector3();
    const meshes = [barrel];
    root.traverseVisible((obj) => {
      if (obj instanceof THREE.Mesh && obj.name.startsWith('species_centaur_leg_')) meshes.push(obj);
    });
    const low = (mesh: THREE.Mesh) => {
      let y = Infinity;
      for (let i = 0; i < mesh.geometry.getAttribute('position').count; i++)
        y = Math.min(y, mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).y);
      return y;
    };
    let t = 0;
    for (const preset of ['chair', 'couch', 'desk-chair', 'sit-cafe-sip', 'sit-meditate-in'] as const) {
      if (preset === 'sit-cafe-sip' || preset === 'sit-meditate-in') {
        rig.applyPose(BUILTIN_POSES[preset]!);
        rig.setAnimationState!({ bodyLoop: 'pose-static' });
      } else alignRigToFurniture(rig, preset);
      for (let i = 0; i < 40; i++) rig.update(1 / 30, (t += 1 / 30));
      root.updateMatrixWorld(true);
      expect(root.position.y).toBe(0);
      expect(low(barrel), preset).toBeLessThan(0.01);
      expect(Math.min(...meshes.map(low)), preset).toBeGreaterThan(-0.001);
      expect(Math.abs(hips.rotation.x)).toBeLessThan(0.01);
      const feet = rig.getStageContacts!();
      expect(feet).toHaveLength(4);
      for (const foot of feet) expect(Math.abs(foot.y)).toBeLessThan(0.001);
    }
  } finally {
    rig.dispose();
  }
});

it('uses the fitted quadruped legs for generic movements on a custom body and can reverse a sit', () => {
  const pal = rigPaletteFromVisualSpec({ speciesModel: 'human' }, { age: 30, dressState: 'clothed' });
  const rig = buildProceduralAnimeRig({ ...pal, lowerBody: 'quadruped' });
  try {
    let t = 60;
    let last: number | undefined;
    const hips = rig.root.getObjectByName('hips')!;
    for (const [bodyLoop, count] of [
      ['idle', 5],
      ['seated', 15],
      ['idle', 8],
      ['seated', 40],
      ['walk', 80],
      ['jog', 50],
      ['run', 50],
    ] as const) {
      let high = 0;
      for (let frame = 0; frame < count; frame++) {
        rig.setAnimationState!({ bodyLoop });
        rig.update(1 / 30, (t += 1 / 30));
        rig.root.updateMatrixWorld(true);
        const soles = rig.getStageContacts!().map((p) => p.y);
        high = Math.max(...soles, high);
        expect(Math.abs(Math.min(...soles))).toBeLessThan(0.001);
        if (last !== undefined) expect(Math.abs(hips.position.y - last), bodyLoop + ' ' + frame).toBeLessThan(0.045);
        last = hips.position.y;
      }
      if (bodyLoop === 'seated' && count === 40) expect(last).toBeLessThan(0.33);
      if (bodyLoop === 'walk' || bodyLoop === 'jog' || bodyLoop === 'run') expect(high).toBeGreaterThan(0.04);
    }
  } finally {
    rig.dispose();
  }
});
