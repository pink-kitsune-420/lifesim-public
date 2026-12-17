import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { resolveArtStyle, rigPaletteFromVisualSpec, type SpeciesModelId } from '@lifesim/bundled';
import {
  buildProceduralAnimeRig,
  clampBoneRotation,
  createAnatomyPhysiologyEngine,
  resolveBodyPlanDescriptor,
  computeTopologyMetrics,
} from '../src/lib/rig3d';

describe('Universal Adaptive BodyPlanDescriptor, Expanded Skeleton & Muscle Engine', () => {
  it('resolves all monster/fantasy species and gender presentations cleanly with adaptive leg culling', () => {
    const cases: Array<{
      speciesModel: SpeciesModelId;
      lowerBody?: string;
      genderPresentation: 'feminine' | 'masculine' | 'androgynous';
      hideLegs: boolean;
    }> = [
      { speciesModel: 'harpy-avian', genderPresentation: 'feminine', hideLegs: false },
      { speciesModel: 'slime-gelatinous', genderPresentation: 'androgynous', hideLegs: false },
      { speciesModel: 'centaur', genderPresentation: 'masculine', hideLegs: true },
      { speciesModel: 'lamia-naga', genderPresentation: 'feminine', hideLegs: true },
      { speciesModel: 'arachne-insectoid', genderPresentation: 'masculine', hideLegs: true },
      { speciesModel: 'lizardfolk-reptilian', genderPresentation: 'androgynous', hideLegs: false },
      { speciesModel: 'dragonkin', genderPresentation: 'feminine', hideLegs: false },
      { speciesModel: 'merfolk', genderPresentation: 'masculine', hideLegs: true },
      { speciesModel: 'cecaelia', genderPresentation: 'feminine', hideLegs: true },
    ];
    const render = resolveArtStyle('semi-realistic-anime').render;

    for (const c of cases) {
      const pal = rigPaletteFromVisualSpec(
        { speciesModel: c.speciesModel, genderPresentation: c.genderPresentation, shoeLayer: 'removed' },
        { age: 25, dressState: 'basewear' },
      );
      const plan = resolveBodyPlanDescriptor(pal);
      const metrics = computeTopologyMetrics(plan, 1);
      expect(plan.genderPresentation).toBe(c.genderPresentation);
      expect(metrics.hideBipedalLegs).toBe(c.hideLegs);

      const rig = buildProceduralAnimeRig(pal, render);
      try {
        expect(rig.getBodyPlan?.().speciesId).toBe(c.speciesModel);
        expect(rig.getTopologyMetrics?.().hideBipedalLegs).toBe(c.hideLegs);
        const animations: Array<
          | 'quadruped-trot'
          | 'serpentine-slither'
          | 'serpentine-coil'
          | 'arachnid-skitter'
          | 'avian-wing-flap'
          | 'slime-bounce'
          | 'aquatic-swim'
          | 'tentacle-sway'
          | 'multi-arm-gesture'
        > = [
          'quadruped-trot',
          'serpentine-slither',
          'serpentine-coil',
          'arachnid-skitter',
          'avian-wing-flap',
          'slime-bounce',
          'aquatic-swim',
          'tentacle-sway',
          'multi-arm-gesture',
        ];
        rig.setAnimationState?.({ bodyLoop: animations[0] });
        rig.update(1 / 60, 0.25);
        for (const anim of animations) {
          rig.setAnimationState?.({ bodyLoop: anim });
          rig.update(1 / 60, 0.4);
        }
        const torso = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
        expect(torso).toBeDefined();
        const pos = torso.geometry.getAttribute('position');
        expect(pos.count).toBeGreaterThan(200);
      } finally {
        rig.dispose();
      }
    }
  });

  it('clamps expanded extension bone ROM and steps expanded muscle groups cleanly', () => {
    const DEG = Math.PI / 180;
    const e = new THREE.Euler(3.0, -3.0, 2.5, 'XYZ');
    clampBoneRotation('tail0', e);
    expect(Math.abs(e.x)).toBeLessThanOrEqual(75 * DEG + 1e-6);
    clampBoneRotation('wingL1', e);
    expect(Math.abs(e.z)).toBeLessThanOrEqual(110 * DEG + 1e-6);

    const eng = createAnatomyPhysiologyEngine();
    const t = eng.step(0.016, 1.0, {
      boneNames: ['hips', 'spine', 'chest'],
      exertionPct: 75,
      stressPct: 10,
      expression: 'calm',
      visemeId: 'REST',
      landmarks: {
        jawTmj: [0, 1.5, 0.02],
        hyoid: [0, 1.4, 0.02],
        palateSoft: [0, 1.54, 0.04],
        uvula: [0, 1.53, 0.02],
        pharynxLumen: [0, 1.48, 0.01],
      },
      bodyAction: 'avian-wing-flap',
      jawOpen: 0.2,
      lipOpen: 0.2,
      lipPurse: 0,
      cheekPuff: 0,
      tongueOut: 0,
      throatExpansion: 0.1,
      swallowActive: false,
      blinkAmt: 0,
      browsUp: 0,
      armIkActiveR: true,
      armIkActiveL: true,
      gripLoadL: 0.5,
      gripLoadR: 0.5,
      propWidthMm: 0,
      propHeightMm: 0,
      propInsertionMm: 0,
    });
    expect(t.muscles.dorsalWingL).toBeGreaterThan(0.1);
    expect(t.muscles.pectoralisL).toBeGreaterThan(0);
    expect(t.muscles.gluteusR).toBeGreaterThanOrEqual(0);
  });
});

it('resolves gait and footwear together from explicit stance and keeps replacement body plans', () => {
  const stance = (speciesModel: SpeciesModelId, legStance?: string) =>
    resolveBodyPlanDescriptor({ speciesModel, legStance });
  expect(stance('anthro-canine').lowerBody).toBe('digitigrade');
  expect(stance('anthro-canine', 'plantigrade').lowerBody).toBe('biped');
  expect(computeTopologyMetrics(stance('anthro-canine', 'plantigrade'), 1).clothingFootwearSupported).toBe(true);
  expect(stance('human', 'digitigrade').lowerBody).toBe('digitigrade');
  expect(stance('lamia-naga', 'digitigrade').lowerBody).toBe('serpentine');
  expect(stance('centaur', 'plantigrade').lowerBody).toBe('quadruped');
});
