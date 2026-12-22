import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  CHARACTER_SPECIES_OPTIONS,
  DEFAULT_MODS,
  FANTASY_SPECIES,
  SPECIES_COAT_TYPES,
  SPECIES_PICKER_OPTIONS,
  SPECIES_PIGMENTS,
  SPECIES_VARIANTS,
  getSpeciesEntry,
  hidesHumanEarsForHead,
  listSpeciesEntries,
  listSpeciesLineages,
  listSpeciesOrigins,
  listSpeciesPlans,
  registerSpecies,
  registerSpeciesLineage,
  registerSpeciesOrigin,
  registerSpeciesPlan,
  resolveArtStyle,
  resolveSpeciesRecipe,
  rigPaletteFromVisualSpec,
  speciesCapabilitiesFor,
  speciesColorsByDefault,
  statureProfileFor,
  unregisterSpecies,
  unregisterSpeciesLineage,
  unregisterSpeciesOrigin,
  unregisterSpeciesPlan,
  type SpeciesModelId,
} from '@lifesim/bundled';
import {
  buildProceduralAnimeRig,
  computeExtensionBoneSpecs,
  computeTopologyMetrics,
  evaluateUniversalHuman,
  resolveBodyPlanDescriptor,
  resolveSpeciesCapabilities,
} from '../src/lib/rig3d';
import { muzzleByHead } from '../src/lib/rig3d/muzzle-fit';
import { hidesHumanEars, muzzleSpecFor } from '../src/lib/rig2d/animal-face-2d';
import { drawnSkin, drawsSkullHead, footKindFor } from '../src/lib/rig2d/species-surface-2d';
import { ANIMAL_LINEAGES, animalLevelPatch, levelUnavailable } from '../src/lib/species/animal-features';
import { resolveBodyMotion } from '../src/lib/rig3d/body-motion';
import { resolveStyleProfile } from '../src/lib/rig3d/style-profile';

const repoRoot = path.resolve(import.meta.dirname, '../../..');

describe('Phase 8 unified species registry', () => {
  it('holds all 57 built-in species with complete typed entries and zero drift across legacy exports', () => {
    const entries = listSpeciesEntries();
    expect(entries.length).toBeGreaterThanOrEqual(57);
    expect(CHARACTER_SPECIES_OPTIONS.speciesModel.map((o) => o.id)).toEqual(entries.map((e) => e.id));
    expect(Object.keys(SPECIES_PIGMENTS).sort()).toEqual(entries.map((e) => e.id).sort());
    expect(Object.keys(FANTASY_SPECIES).length).toBe(40);

    for (const entry of entries) {
      expect(entry.id).toBeTruthy();
      expect(entry.label).toBeTruthy();
      expect(entry.recipe.bodyPlan).toBe(entry.bodyPlan.lowerBody);
      expect(entry.recipe.lineage).toBeTruthy();
      expect(entry.recipe.blend).toBeTruthy();
      expect(entry.recipe.origin).toBeTruthy();
      expect(entry.headMorph).toBe(entry.bodyPlan.headMorph);
      expect(entry.surface.medium).toBe(entry.bodyPlan.surfaceMedium);
      expect(SPECIES_PIGMENTS[entry.id as SpeciesModelId]).toEqual(entry.surface.pigment);
      if (entry.surface.coatTypes?.length) {
        expect(SPECIES_COAT_TYPES[entry.id as SpeciesModelId]).toEqual(entry.surface.coatTypes);
      }
      expect(speciesColorsByDefault(entry.id)).toBe(!entry.capabilities.keepsSkinByDefault);
      const pal = rigPaletteFromVisualSpec({ speciesModel: entry.id as SpeciesModelId }, { age: 25, dressState: 'basewear' });
      expect(pal.speciesCapabilities).toEqual(entry.capabilities);
      const plan = resolveBodyPlanDescriptor(pal);
      expect(plan.lowerBody).toBe(entry.bodyPlan.lowerBody);
      expect(plan.headMorph).toBe(entry.bodyPlan.headMorph);
      expect(plan.surfaceMedium).toBe(entry.bodyPlan.surfaceMedium);
      expect(plan.tailChain).toBe(entry.bodyPlan.tailChain);
      expect(resolveSpeciesRecipe(entry.id)).toEqual(entry.recipe);
      expect(statureProfileFor({ speciesModel: entry.id, headMorph: entry.headMorph })).toEqual(entry.stature);
    }

    const covered = SPECIES_PICKER_OPTIONS.flatMap((o) => SPECIES_VARIANTS[o.id]?.options.map((v) => v.id) ?? [o.id]);
    expect(covered.sort()).toEqual(CHARACTER_SPECIES_OPTIONS.speciesModel.map((o) => o.id).sort());
  });

  it('closes the four SPECIES-AUDIT.md data & geometry glitches', () => {
    // 1. Shark tail resolves to aquatic-shark with 5 tail bones.
    const sharkPlan = resolveBodyPlanDescriptor({ speciesModel: 'anthro-shark' });
    expect(sharkPlan.tailChain).toBe('aquatic-shark');
    expect(resolveBodyPlanDescriptor({ speciesModel: 'anthro-shark', tailStyle: 'shark-fin' }).tailChain).toBe('aquatic-shark');
    const sharkTailBones = computeExtensionBoneSpecs(sharkPlan).filter((b) => b.chainRole === 'tail');
    expect(sharkTailBones).toHaveLength(5);
    expect(speciesCapabilitiesFor('anthro-shark').dorsalFin).toBe(true);

    // 2. Skeleton surface resolves to bone (never skin), and 2D/3D agree on skull + skeletal capability.
    const skelPal = rigPaletteFromVisualSpec({ speciesModel: 'skeleton' }, { age: 25, dressState: 'clothed' });
    expect(FANTASY_SPECIES.skeleton.surface).toBe('bone');
    expect(resolveBodyPlanDescriptor(skelPal).surfaceMedium).toBe('bone');
    expect(speciesCapabilitiesFor(skelPal).skeletal).toBe(true);
    expect(drawsSkullHead(skelPal)).toBe(true);
    expect(drawnSkin(skelPal)).toBe(SPECIES_PIGMENTS.skeleton.base);

    // Mutating speciesModel on an existing palette must not inherit stale speciesCapabilities.
    const spreadSkel = {
      ...rigPaletteFromVisualSpec({ speciesModel: 'human' }, { age: 25, dressState: 'clothed' }),
      speciesModel: 'skeleton' as SpeciesModelId,
    };
    expect(speciesCapabilitiesFor(spreadSkel).skeletal).toBe(true);
    expect(resolveSpeciesCapabilities(spreadSkel).skeletal).toBe(true);
    const customCaps = { ...speciesCapabilitiesFor('human'), clawSharpness: 0.77, defaultPelvicOutlet: 'cloaca' as const };
    expect(speciesCapabilitiesFor({ speciesModel: 'unregistered-custom', speciesCapabilities: customCaps }).clawSharpness).toBe(0.77);
    expect(speciesCapabilitiesFor({ speciesCapabilities: customCaps }).defaultPelvicOutlet).toBe('cloaca');

    // 3. Lagomorph muzzle exists in 3D and 2D, and Rabbit supports human / features / anthro.
    const bunnyPlan = resolveBodyPlanDescriptor({ speciesModel: 'anthro-lagomorph' });
    expect(bunnyPlan.headMorph).toBe('muzzle-lagomorph');
    expect(muzzleByHead['muzzle-lagomorph']).toBeDefined();
    expect(muzzleSpecFor('muzzle-lagomorph')).not.toBeNull();
    expect(hidesHumanEars('muzzle-lagomorph')).toBe(true);
    expect(hidesHumanEarsForHead('muzzle-lagomorph')).toBe(true);
    const rabbit = ANIMAL_LINEAGES.find((l) => l.id === 'rabbit')!;
    expect(levelUnavailable(rabbit, 'features')).toBeNull();
    expect(levelUnavailable(rabbit, 'anthro')).toBeNull();
    expect(animalLevelPatch(rabbit, 'features').headMorph).toBe('kemonomimi');
    expect(resolveBodyPlanDescriptor(animalLevelPatch(rabbit, 'anthro') as never).headMorph).toBe('muzzle-lagomorph');

    // 4. 3D anthro heads tuck human outer ears while preserving vertex count and earlobe landmarks.
    const render = resolveArtStyle('soft-anime-cel').render;
    const profile = resolveStyleProfile(render);
    const humanEv = evaluateUniversalHuman(
      rigPaletteFromVisualSpec({ speciesModel: 'human', headMorph: 'human' }, { age: 25, dressState: 'clothed' }),
      render,
      profile,
    );
    for (const headMorph of ['muzzle-canine', 'muzzle-feline', 'muzzle-lagomorph', 'kemonomimi'] as const) {
      const ev = evaluateUniversalHuman(
        rigPaletteFromVisualSpec({ speciesModel: 'human', headMorph }, { age: 25, dressState: 'clothed' }),
        render,
        profile,
      );
      expect(ev.bodyPos.length, headMorph).toBe(humanEv.bodyPos.length);
      expect(ev.oralLandmarks.earLobeL.distanceTo(humanEv.oralLandmarks.earLobeL)).toBeLessThan(1e-5);
      // Compare left ear outer vertex max |x| (tucked inward relative to human head).
      const maxX = (pos: Float32Array) => {
        let m = 0;
        const lobeY = humanEv.oralLandmarks.earLobeL.y;
        const lobeZ = humanEv.oralLandmarks.earLobeL.z;
        for (let i = 0; i < pos.length; i += 3) {
          if (Math.abs(pos[i + 1]! - lobeY) < 0.04 && Math.abs(pos[i + 2]! - lobeZ) < 0.04 && pos[i]! > 0.04) {
            m = Math.max(m, pos[i]!);
          }
        }
        return m;
      };
      expect(maxX(ev.bodyPos), headMorph).toBeLessThan(maxX(humanEv.bodyPos));
    }
  });

  it('supports mod registration of custom plans, lineages, origins, and species with zero core edits', () => {
    const id = 'mod-gryphon-test';
    const planId = 'mod-gryphon-plan-test';
    const lineageId = 'mod-gryphon-lineage-test';
    const originId = 'mod-gryphon-origin-test';

    const unPlan = registerSpeciesPlan({ id: planId, label: 'Test Taur', lowerBody: 'quadruped' });
    const unLineage = registerSpeciesLineage({
      id: lineageId,
      label: 'Gryphon',
      defaultSurface: 'feathers',
      defaultPelvicOutlet: 'cloaca',
      cloacaKind: 'avian',
    });
    const unOrigin = registerSpeciesOrigin({ id: originId, label: 'Mythic' });
    const unSpecies = registerSpecies({
      id,
      label: 'Mod Gryphon',
      recipe: { bodyPlan: 'quadruped', lineage: lineageId, blend: 'hybrid', origin: originId as never },
      bodyPlan: {
        lowerBody: 'quadruped',
        armPairs: 1,
        wingPairs: 1,
        wingMount: 'dorsal-wing',
        tailChain: 'feathered-fan',
        surfaceMedium: 'feathers',
        headMorph: 'beak-avian',
      },
      surface: {
        medium: 'feathers',
        pigment: { base: '#b08b57', accent: '#f2e0b4', motif: 'plume' },
        keepsSkinByDefault: false,
      },
      headMorph: 'beak-avian',
      defaults: { tailStyle: 'avian-fan' },
      capabilities: {
        ...speciesCapabilitiesFor('human'),
        defaultPelvicOutlet: 'cloaca',
        cloacaKind: 'avian',
        clawSharpness: 0.9,
        footKind: 'talon',
        wingStyle: 'feathered',
        keepsSkinByDefault: false,
        allowPaintedAnimeSculpt: false,
      },
    });

    try {
      expect(() => registerSpecies({ ...getSpeciesEntry('human')!, id: 'human' })).toThrow(/overwrite built-in/);
      expect(listSpeciesPlans().some((p) => p.id === planId)).toBe(true);
      expect(listSpeciesLineages().some((l) => l.id === lineageId)).toBe(true);
      expect(listSpeciesOrigins().some((o) => o.id === originId)).toBe(true);

      const pal = rigPaletteFromVisualSpec({ speciesModel: id as SpeciesModelId }, { age: 25, dressState: 'basewear' });
      expect(resolveBodyPlanDescriptor(pal).lowerBody).toBe('quadruped');
      expect(resolveSpeciesCapabilities(pal).defaultPelvicOutlet).toBe('cloaca');
      expect(resolveSpeciesCapabilities(pal).clawSharpness).toBe(0.9);
      expect(footKindFor(pal)).toBe('bare'); // quadruped does not use digitigrade biped foot

      const rig = buildProceduralAnimeRig(pal, resolveArtStyle('soft-anime-cel').render);
      try {
        expect(rig.getBodyPlan!().speciesId).toBe(id);
        expect(rig.getTopologyMetrics!().isQuadruped).toBe(true);
        expect(rig.getTopologyMetrics!().portAnchors.pelvicPosterior.portKey).toBe('pelvicPosterior');
      } finally {
        rig.dispose();
      }
    } finally {
      unSpecies();
      unPlan();
      unLineage();
      unOrigin();
    }
    expect(getSpeciesEntry(id)).toBeUndefined();
  });

  it('keeps zero residual hardcoded speciesModel / speciesId / activeSpecies checks across core builders and UI', () => {
    const files = [
      'mods/core-life/src/biology-profiles.ts',
      'mods/core-life/src/body-capabilities.ts',
      'packages/bundled/src/pose-rig.ts',
      'apps/web/src/lib/rig3d/procedural-anime-rig.ts',
      'apps/web/src/lib/rig3d/species-model-builder.ts',
      'apps/web/src/lib/rig3d/painted-face.ts',
      'apps/web/src/lib/rig3d/mobility.ts',
      'apps/web/src/lib/rig2d/species-surface-2d.ts',
      'apps/web/src/lib/rig2d/species-layers.ts',
      'apps/web/src/lib/scene2d/renderer.ts',
      'apps/web/src/components/BodyPlanControls.svelte',
      'apps/web/src/components/BodyMaterialControls.svelte',
      'apps/web/src/components/IndividualFeatures.svelte',
      'apps/web/src/components/character/AnatomyAddonsTab.svelte',
      'apps/web/src/components/character/SpeciesBodyPlanTab.svelte',
    ];
    const pattern = /\b(?:speciesModel|speciesId|activeSpecies)\s*===?\s*'[^']+'/;
    for (const rel of files) {
      const content = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
      expect(pattern.test(content), `${rel} still contains a hardcoded species branch`).toBe(false);
    }
  });

  it('resolves cross-species AdaptivePortAnchorFrame ports and body-motion purely by body plan', () => {
    const plans = ['biped', 'digitigrade', 'quadruped', 'serpentine', 'arachnid', 'aquatic-fin', 'cecaelia-tentacles', 'gelatinous'] as const;
    const allMetrics = plans.map((lowerBody) => {
      const plan = resolveBodyPlanDescriptor({ speciesModel: 'human', lowerBody });
      return { lowerBody, metrics: computeTopologyMetrics(plan, 1) };
    });
    for (const { lowerBody, metrics } of allMetrics) {
      for (const portKey of ['pelvicAnterior', 'pelvicInferior', 'pelvicPosterior', 'perinealBridge'] as const) {
        const anchor = metrics.portAnchors[portKey];
        expect(anchor.portKey, `${lowerBody}.${portKey}`).toBe(portKey);
        for (const n of [...anchor.offsetM, ...anchor.axisLocal, ...anchor.upLocal]) {
          expect(Number.isFinite(n)).toBe(true);
        }
      }
    }
    // Two distinct species sharing the exact same body plan produce identical motion plans.
    expect(resolveBodyMotion(resolveBodyPlanDescriptor({ speciesModel: 'anthro-canine' }).lowerBody, 'walk')).toEqual(
      resolveBodyMotion(resolveBodyPlanDescriptor({ speciesModel: 'dragonkin' }).lowerBody, 'walk'),
    );
    expect(resolveBodyMotion(resolveBodyPlanDescriptor({ speciesModel: 'elf' }).lowerBody, 'seated')).toEqual(
      resolveBodyMotion(resolveBodyPlanDescriptor({ speciesModel: 'orc' }).lowerBody, 'seated'),
    );
  });

  it('migrates legacy & merged species saves cleanly and keeps deterministic replay green', () => {
    const { content } = loadMods(
      BUNDLED_MODS,
      DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
    );
    const g = Game.create(content, 'city.new-in-town', { seed: 9, player: { name: 'Ari', age: 29, pronouns: 'they' } });
    const who = g.player.id;
    const save = g.save();
    save.mods.find((m) => m.id === 'core-life')!.version = '0.3.0';
    save.world.characters[who]!.flags.visualLook = { speciesModel: 'anthro-draconic', tailStyle: 'draconic-ridged' };
    const others = Object.keys(save.world.characters).filter((id) => id !== who);
    save.world.characters[others[0]!]!.flags.visualLook = { speciesModel: 'incubus' };
    save.world.characters[others[1]!]!.flags.visualLook = { speciesModel: 'anthro-shark' };
    save.world.characters[others[2]!]!.flags.visualLook = { speciesModel: 'skeleton' };

    const loaded = Game.load(content, save);
    expect(loaded.game.world.characters[who]!.flags.visualLook).toMatchObject({ speciesModel: 'dragonkin', coatColor: 'emerald-scale' });
    expect(loaded.game.world.characters[others[0]!]!.flags.visualLook).toMatchObject({ speciesModel: 'incubus' });
    expect(loaded.game.world.characters[others[1]!]!.flags.visualLook).toMatchObject({ speciesModel: 'anthro-shark' });
    expect(loaded.game.world.characters[others[2]!]!.flags.visualLook).toMatchObject({ speciesModel: 'skeleton' });
    expect(Game.load(content, loaded.game.save()).migrated).toEqual([]);
    expect(Game.replay(content, loaded.game.log).world).toEqual(loaded.game.world);
  });
});
