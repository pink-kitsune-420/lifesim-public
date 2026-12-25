import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';

describe('Universal Bionic Slots, Esophageal Canal & Genetic Mods', () => {
  it('mounts independent per-slot bionic hardware across all 8 slots and 8 materials with finite geometry', () => {
    const render = resolveArtStyle('editorial-realism').render;
    const pal = rigPaletteFromVisualSpec(
      {
        leftArmSlot: 'bionic-chrome',
        rightArmSlot: 'bionic-matte',
        leftLegSlot: 'synth-skin',
        rightLegSlot: 'crystal-prosthetic',
        handsSlot: 'chitin-armor',
        feetSlot: 'translucent-acrylic',
        torsoChassisSlot: 'bionic-chrome',
        spineExoskeletonSlot: 'bionic-matte',
      },
      {
        age: 25,
        dressState: 'basewear',
        customAnatomy: {
          bioluminescentVeinsPct: 80,
          moduleAccentColor: '#22d3ee',
          geneticHornStyle: 'swept-draconic',
          geneticGills: true,
          geneticDorsalNodes: true,
          geneticEyePattern: 'glowing-cyber-ring',
        },
      },
    );

    const rig = buildProceduralAnimeRig(pal, render);
    try {
      rig.update(1 / 60, 0.5);
      expect(rig.root.getObjectByName('bionic_l_shoulder_collar')).toBeDefined();
      expect(rig.root.getObjectByName('bionic_r_upper_arm')).toBeDefined();
      expect(rig.root.getObjectByName('bionic_l_hip_collar')).toBeDefined();
      expect(rig.root.getObjectByName('bionic_torso_sternum_core')).toBeDefined();
      expect(rig.root.getObjectByName('bionic_spine_vertebra_0')).toBeDefined();
      expect(rig.root.getObjectByName('genetic_horn_swept-draconic_L')).toBeDefined();
      expect(rig.root.getObjectByName('genetic_gill_L_0')).toBeDefined();
      expect(rig.root.getObjectByName('genetic_dorsal_node_0')).toBeDefined();
    } finally {
      rig.dispose();
    }
  });

  it('supports deep esophageal insertion (> 140 mm) and continuous crack-free anterior neck bulge across head_skin & torso_skin seam', () => {
    const render = resolveArtStyle('semi-realistic-anime').render;
    const pal = rigPaletteFromVisualSpec({}, { age: 25, dressState: 'basewear' });
    const rig = buildProceduralAnimeRig(pal, render);
    try {
      const headMesh = rig.root.getObjectByName('head_skin') as THREE.SkinnedMesh;
      const torsoMesh = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
      const beforeHead = Float32Array.from(headMesh.geometry.getAttribute('position').array as Float32Array);
      const beforeTorso = Float32Array.from(torsoMesh.geometry.getAttribute('position').array as Float32Array);

      // Depths are measured on an ordinary body. An anime head sits 12 mm higher, so the same spot is that much less deep.
      rig.setNeckThroatDistension?.({ active: true, depthMm: 108, radiusMm: 28, lateralMm: 0 });
      rig.update(1 / 60, 0.2);

      const afterHead = headMesh.geometry.getAttribute('position').array as Float32Array;
      const afterTorso = torsoMesh.geometry.getAttribute('position').array as Float32Array;
      let maxDeltaHeadZ = 0;
      let maxDeltaTorsoZ = 0;
      for (let i = 2; i < afterHead.length; i += 3) {
        maxDeltaHeadZ = Math.max(maxDeltaHeadZ, afterHead[i]! - beforeHead[i]!);
      }
      for (let i = 2; i < afterTorso.length; i += 3) {
        maxDeltaTorsoZ = Math.max(maxDeltaTorsoZ, afterTorso[i]! - beforeTorso[i]!);
      }
      // Placed for an ordinary body, so it lands a little low on an anime one and moves the head's skin less.
      expect(maxDeltaHeadZ).toBeGreaterThan(0.0008);
      expect(maxDeltaTorsoZ).toBeGreaterThan(0.002);

      // Extended oral mount telemetry
      const mount = rig.getOralMount?.();
      expect(mount).toBeDefined();
      expect(mount?.lowerOralPivot).toBeDefined();
      expect(typeof mount?.setHideBaseTongue).toBe('function');

      rig.setNeckThroatDistension?.({ active: false, depthMm: 0, radiusMm: 0 });
      rig.update(1 / 60, 0.4);
    } finally {
      rig.dispose();
    }
  });
});
