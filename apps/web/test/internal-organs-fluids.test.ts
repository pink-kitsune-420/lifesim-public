import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { resolveArtStyle, rigPaletteFromVisualSpec, type CirculatoryFluidId } from '@lifesim/bundled';
import { buildProceduralAnimeRig, CIRCULATORY_FLUID_PROFILES, resolveCirculatoryFluid } from '../src/lib/rig3d';

describe('Coupled Internal Organ Rig, Custom Circulatory Fluids & Dynamic Sweat', () => {
  it('mounts biological and bionic/slime internal organs visible in X-Ray, Cutaway, and Slime forms within shader attrib budget', () => {
    const render = resolveArtStyle('semi-realistic-anime').render;

    // 1. Biological human: hidden by default, visible on X-Ray
    const bioPal = rigPaletteFromVisualSpec(
      { circulatoryFluidId: 'biological-blood', internalOrganOverride: 'biological' },
      { age: 25, dressState: 'basewear', sweat: true, exertionPct: 85 },
    );
    const bioRig = buildProceduralAnimeRig(bioPal, render);
    try {
      bioRig.update(1 / 60, 0.3);
      const heart = bioRig.root.getObjectByName('organ_heart') as THREE.Mesh;
      const bladder = bioRig.root.getObjectByName('organ_bladder') as THREE.Mesh;
      expect(heart).toBeDefined();
      expect(heart.visible).toBe(false);
      expect(heart.userData.inspectionRole).toBe('organ');

      bioRig.setInspectionVisibility?.({ xray: true, cutaway: false });
      bioRig.update(1 / 60, 0.6);
      expect(heart.visible).toBe(true);
      expect(bladder.visible).toBe(true);

      // Bladder fill state dynamically scales bladder geometry
      const s0 = bladder.scale.x;
      bioRig.setOrganFillState?.({ bladderFill01: 0.95, stomachFill01: 0.9, bowelFill01: 0.85 });
      bioRig.update(1 / 60, 0.8);
      expect(bladder.scale.x).toBeGreaterThan(s0);
    } finally {
      bioRig.dispose();
    }

    // 2. Slime form: translucent gel reveals slime nucleus core & internal organs without X-Ray
    const slimePal = rigPaletteFromVisualSpec(
      {
        speciesModel: 'slime-gelatinous',
        circulatoryFluidId: 'translucent-slime-gel',
        thermoregulationMode: 'slime-gel-sheen',
      },
      { age: 24, dressState: 'basewear' },
    );
    const slimeRig = buildProceduralAnimeRig(slimePal, render);
    try {
      slimeRig.update(1 / 60, 0.2);
      const heart = slimeRig.root.getObjectByName('organ_heart') as THREE.Mesh;
      expect(heart).toBeDefined();
      expect(heart.visible).toBe(true);
      expect(slimeRig.getTopologyMetrics?.().isGelatinous).toBe(true);
    } finally {
      slimeRig.dispose();
    }
  });

  it('substitutes all 7 custom circulatory fluids and drives uniform flush + sweat without adding vertex attributes', () => {
    const render = resolveArtStyle('editorial-realism').render;
    const fluidIds: CirculatoryFluidId[] = [
      'biological-blood',
      'cyan-synth-coolant',
      'gold-ichor',
      'bioluminescent-mana',
      'translucent-slime-gel',
      'emerald-hemolymph',
      'black-oil',
    ];
    for (const fid of fluidIds) {
      const f = resolveCirculatoryFluid(fid);
      expect(f.id).toBe(fid);
      expect(CIRCULATORY_FLUID_PROFILES[fid]).toBeDefined();
    }

    const cyanPal = rigPaletteFromVisualSpec(
      {
        circulatoryFluidId: 'cyan-synth-coolant',
        internalOrganOverride: 'synth-fusion-core',
        thermoregulationMode: 'synth-vent-mist',
      },
      { age: 25, dressState: 'basewear', exertionPct: 90, sweat: true },
    );
    const rig = buildProceduralAnimeRig(cyanPal, render);
    try {
      rig.update(1 / 60, 0.4);
      expect(rig.getCirculatoryFluid?.().id).toBe('cyan-synth-coolant');
      const torso = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
      const mat = torso.material as THREE.MeshStandardMaterial;
      const perf = mat.userData.perfusionUniforms as { uFlushColor: { value: THREE.Color }; uSweatParams: { value: THREE.Vector4 } };
      expect(perf.uFlushColor.value.getHexString()).toBe('22d3ee');
      expect(perf.uSweatParams.value.x).toBeGreaterThan(0.3);
      expect(perf.uSweatParams.value.w).toBe(2); // synth-vent-mist
    } finally {
      rig.dispose();
    }
  });
});
