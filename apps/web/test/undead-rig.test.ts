import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { rigPaletteFromVisualSpec, visualSpecFromCharacter } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { characterRegistry, project } from '../src/lib/studio/character';

describe('skeletal body', () => {
  for (const spectralArm of ['attached', 'left', 'right'] as const) {
    it('keeps ' + spectralArm + ' in Studio, on reload and through motion', () => {
      const look = { speciesModel: 'skeleton', boneWardrobe: 'bones', spectralArm } as const;
      const spec = visualSpecFromCharacter({ id: 'bones', flags: { visualLook: look } });
      expect(spec).toMatchObject(look);
      const patch = project(characterRegistry([]), { look, fields: {}, traits: {} });
      expect(patch['lifesim.look.spectralArm']).toBe(spectralArm);
      expect(patch['lifesim.look.boneWardrobe']).toBe('bones');
      const pal = rigPaletteFromVisualSpec(spec, { age: 24, dressState: 'clothed' });
      expect(pal).toMatchObject(look);
      const rig = buildProceduralAnimeRig(pal);
      try {
        const get = (name: string) => rig.root.getObjectByName(name)!;
        const skeleton = (get('head_skin') as THREE.SkinnedMesh).skeleton;
        const arm = skeleton.bones.find((b) => b.name === (spectralArm === 'left' ? 'lForearm' : 'rForearm'))!;
        const origin = arm.position.clone();
        expect(get('torso_clothing').visible).toBe(false);
        expect(rig.getInspectionPort!('mouth')).toBeNull();
        expect(rig.getOrifices!()).toHaveLength(0);
        if (spectralArm !== 'attached') expect(get('species_undead_link').parent).toBe(arm);
        else expect(get('species_undead_link')).toBeUndefined();
        rig.setAnimationState!({ bodyLoop: 'idle' });
        for (let i = 0; i < 40; i++) rig.update(0.025, i * 0.025);
        expect(arm.position.distanceTo(origin)).toBeLessThan(0.03);
        expect(get('head_skin').visible).toBe(false);
        const instance = get('anatomy_skeleton') as THREE.InstancedMesh;
        expect(instance.instanceMatrix.array.every(Number.isFinite)).toBe(true);
      } finally {
        rig.dispose();
      }
    });
  }
});
