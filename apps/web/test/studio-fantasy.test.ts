import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import { resolveArtStyle, rigPaletteFromVisualSpec, visualSpecFromCharacter, type SpeciesModelId } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { createStageShadow } from '../src/lib/rig3d/stage-shadow';

const make = (speciesModel: SpeciesModelId) =>
  buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel }, { age: 24, dressState: 'clothed' }), resolveArtStyle('soft-anime-cel').render);
describe('Studio fantasy anatomy and animation', () => {
  it('keeps touch preferences in the look and limits their effect to ghosts', () => {
    for (const ghostTouch of ['phase', 'mutual', 'solid', 'invalid']) {
      const saved = visualSpecFromCharacter({ id: 'adult', flags: { visualLook: { speciesModel: 'ghost', ghostTouch } } });
      const actor = { age: 24, dressState: 'clothed' } as const;
      expect(rigPaletteFromVisualSpec(saved, actor).ghostTouch).toBe(ghostTouch === 'invalid' ? 'phase' : ghostTouch);
      expect(rigPaletteFromVisualSpec({ ...saved, speciesModel: 'human' }, actor).ghostTouch).toBeUndefined();
    }
  });
  it.each([
    ['centaur', 'quadruped-trot', 4, /^species_centaur_hoof_/],
    ['arachne-insectoid', 'arachnid-skitter', 8, /^species_arachne_leg_.*_tibia$/],
  ] as const)('grounds the animated %s silhouette in a transformed stage', (species, bodyLoop, count, match) => {
    const rig = make(species),
      shadow = createStageShadow();
    try {
      rig.root.position.set(0.3, 0.15, -0.5);
      rig.root.rotation.y = 0.56;
      rig.root.scale.setScalar(0.88);
      rig.setAnimationState!({ bodyLoop });
      const feet: THREE.Mesh[] = [];
      rig.root.traverseVisible((o) => {
        if (o instanceof THREE.Mesh && match.test(o.name)) feet.push(o);
      });
      expect(feet.length).toBe(count);
      const p = new THREE.Vector3();
      const swing = feet.map(() => 0);
      for (let i = 0; i < 14; i++) {
        rig.update(0, i / 10);
        rig.root.updateMatrixWorld(true);
        const supports = rig.getStageContacts!();
        expect(supports).toHaveLength(count);
        shadow.update(rig.getInteractionSockets!(), true, undefined, supports);
        const min = Math.min(
          ...feet.map((m, j) => {
            let y = Infinity;
            for (const k of new Set(m.geometry.index!.array)) y = Math.min(y, m.getVertexPosition(k, p).applyMatrix4(m.matrixWorld).y);
            swing[j] = Math.max(swing[j]!, y - 0.15);
            return y;
          }),
        );
        expect(Math.abs(min - 0.15)).toBeLessThan(0.002);
        expect(shadow.mesh.position.y).toBeCloseTo(min - 0.012, 5);
      }
      expect(Math.min(...swing)).toBeGreaterThan(0.028);
      rig.setAnimationState!({ bodyLoop: 'idle' });
      rig.update(0, 1.6);
      expect(rig.getStageContacts!().every((v) => Number.isFinite(v.length()))).toBe(true);
    } finally {
      shadow.dispose();
      rig.dispose();
    }
  });

  it('keeps visible orc tusks in sync with the hidden internal jaw through opening and recovery', () => {
    const rig = make('orc');
    try {
      const jaw = rig.root.getObjectByName('species_jaw')!,
        pivot = rig.root.getObjectByName('lower_oral_pivot')!;
      const tusk = rig.root.getObjectByName('species_tusk_1')!;
      rig.setOralState!({ action: 'auto', jawOpen: -1 });
      rig.update(0.05, 12);
      rig.setOralState!({ jawOpen: 0.8 });
      // Zero duration advances one fallback frame during playback. A 100 ms
      // update lets the jaw reach its target while a swallow would still be active.
      rig.update(0.1, 12.1);
      expect(jaw.rotation.x).toBeCloseTo(0.8 * 0.44, 6);
      rig.update(0.1, 29);
      expect(jaw.rotation.x).toBeCloseTo(0.8 * 0.44, 6);
      rig.setOralState!({ jawOpen: 0 });
      rig.update(0.1, 30);
      expect(jaw.rotation.x).toBeCloseTo(0, 6);
      const samples = [];
      for (const jawOpen of [0, 0.86, 0]) {
        rig.setOralState!({ jawOpen });
        for (let f = 0; f < 16; f++) rig.update(1 / 30, f / 30 + samples.length);
        let visible = 0;
        rig.root.traverseVisible((o) => {
          if (o.name.startsWith('species_tusk_')) visible++;
        });
        expect(visible).toBe(2);
        expect(jaw.quaternion.angleTo(pivot.quaternion)).toBeLessThan(1e-6);
        expect(jaw.position.distanceTo(pivot.position)).toBeLessThan(1e-6);
        samples.push(jaw.localToWorld(tusk.position.clone()).applyMatrix4(jaw.parent!.matrixWorld.clone().invert()));
      }
      expect(samples[1]!.distanceTo(samples[0]!)).toBeGreaterThan(0.002);
      expect(samples[2]!.distanceTo(samples[0]!)).toBeLessThan(0.001);
    } finally {
      rig.dispose();
    }
  });
  it('validates and restores cheek ink from saved appearance', () => {
    for (const tattooStyle of ['crescent', 'rune', 'thorn', 'none', 'corrupt']) {
      const look = visualSpecFromCharacter({ id: 'look', flags: { visualLook: { tattooStyle } } });
      expect(rigPaletteFromVisualSpec(look, { age: 24 }).tattooStyle).toBe(tattooStyle === 'corrupt' ? undefined : tattooStyle);
    }
  });
  it('synchronizes the spell phase with motion controls and retires the previous geometry', () => {
    const rig = make('elf');
    try {
      let previous: THREE.Object3D | undefined;
      for (const bodyLoop of ['cast-ward', 'mimic-surprise', 'grimoire'] as const) {
        rig.setAnimationState!({ bodyLoop, motionRhythm: 2, motionPhaseOffsetRad: 0.2, motionIntensity: 0.75 });
        rig.update(0, 0.35);
        if (previous) expect(previous.parent).toBeNull();
        const prop = rig.root.getObjectByName(bodyLoop)!;
        expect(prop.userData.phase).toBeCloseTo(0.25);
        const start = prop.children[0]!.quaternion.clone();
        rig.update(0, 0.8);
        expect(prop.userData.phase).toBeCloseTo(0.5);
        expect(prop.children[0]!.quaternion.angleTo(start)).toBeGreaterThan(0.1);
        rig.update(0, 2.15);
        expect(prop.children[0]!.quaternion.angleTo(start)).toBeLessThan(1e-5);
        previous = prop;
      }
      rig.setAnimationState!({ bodyLoop: 'idle' });
      rig.update(0, 3);
      expect(previous!.parent).toBeNull();
    } finally {
      rig.dispose();
    }
  });
});

it('preserves authored stature and limb settings across species switches and scales both frames', () => {
  for (const bodyFrame of ['feminine', 'masculine'] as const) {
    const heights = [];
    for (const speciesModel of ['gnome', 'dwarf', 'goblin', 'human', 'giant'] as const) {
      const source = Object.freeze({ speciesModel, heightPct: '100', upperArmLenPct: '112', handPct: '100' });
      const options = { bodyFrame, age: 24, dressState: 'clothed' as const };
      const saved = visualSpecFromCharacter({ id: 'adult', flags: { visualLook: source } });
      expect(saved.speciesModel).toBe(speciesModel);
      const pal = rigPaletteFromVisualSpec(saved, options);
      const taller = rigPaletteFromVisualSpec({ ...saved, heightPct: '110', upperArmLenPct: '115' }, options);
      expect(taller.heightScale).toBeGreaterThan(pal.heightScale!);
      expect(taller.upperArmLenPct).toBeGreaterThan(pal.upperArmLenPct!);
      const rig = buildProceduralAnimeRig(pal);
      try {
        rig.update(1 / 60, 0);
        heights.push(rig.getJointWorldPositions().head!.y);
      } finally {
        rig.dispose();
      }
      expect(rigPaletteFromVisualSpec({ ...saved, speciesModel: 'human' }, options).upperArmLenPct).toBe(112);
    }
    for (let i = 1; i < heights.length; i++) expect(heights[i]!).toBeGreaterThan(heights[i - 1]! + 0.05);
  }
}, 20000);

it('folds the centaur legs under a level barrel and returns to a four-foot stance', () => {
  const rig = make('centaur');
  const root = rig.root;
  try {
    root.position.set(0.3, 0.15, -0.5);
    root.rotation.y = 0.56;
    root.scale.setScalar(0.88);
    const local = new THREE.Matrix4();
    const v = new THREE.Vector3();
    const hips = root.getObjectByName('hips')!;
    const barrel = root.getObjectByName('species_centaur_equine_barrel') as THREE.Mesh;
    const legs: THREE.Mesh[] = [];
    root.traverseVisible((o) => {
      if (o instanceof THREE.Mesh && /^species_centaur_leg_/.test(o.name)) legs.push(o);
    });
    expect(legs.length).toBe(12);
    const lowest = (m: THREE.Mesh) => {
      let low = Infinity;
      for (let i = 0; i < m.geometry.getAttribute('position').count; i++) {
        m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).applyMatrix4(local);
        low = Math.min(low, v.y);
      }
      return low;
    };
    let t = 0;
    for (const bodyLoop of ['idle', 'lying', 'sleeping', 'seated', 'idle'] as const) {
      rig.setAnimationState!({ bodyLoop });
      for (let frame = 0; frame < 40; frame++) {
        const previous = hips.position.y;
        rig.update(1 / 30, (t += 1 / 30));
        root.updateMatrixWorld(true);
        local.copy(root.matrixWorld).invert();
        if (frame || t > 0.05) expect(Math.abs(previous - hips.position.y)).toBeLessThan(0.034);
        const feet = rig.getStageContacts!();
        expect(feet).toHaveLength(4);
        for (const foot of feet) expect(Math.abs(foot.clone().applyMatrix4(local).y)).toBeLessThan(0.001);
        expect(Math.min(lowest(barrel), ...legs.map(lowest))).toBeGreaterThan(-0.001);
      }
      if (bodyLoop === 'lying' || bodyLoop === 'sleeping') {
        expect(lowest(barrel)).toBeLessThan(0.01);
        expect(Math.abs(hips.rotation.x)).toBeLessThan(0.01);
        for (const tag of ['FL', 'FR', 'BL', 'BR']) {
          const knee = root
            .getObjectByName('taur' + tag + '_lower')!
            .getWorldPosition(v)
            .applyMatrix4(local);
          expect(knee.y).toBeLessThan(0.11);
          expect(Math.abs(knee.x)).toBeLessThan(0.28);
        }
      } else if (bodyLoop === 'idle') expect(lowest(barrel)).toBeGreaterThan(0.49);
    }
  } finally {
    rig.dispose();
  }
}, 15000);
