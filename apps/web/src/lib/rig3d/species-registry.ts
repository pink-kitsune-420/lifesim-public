// Rig3D facade over the canonical species registry (`@lifesim/bundled`).
import type { RigPalette, SpeciesCapabilities } from '@lifesim/bundled';
import { speciesCapabilitiesFor } from '@lifesim/bundled';
import type { BodyPlanDescriptor } from './body-plan';

export {
  HIDES_HUMAN_EARS_HEADS,
  getSpeciesEntry,
  hasSpeciesEntry,
  hidesHumanEarsForHead,
  isBuiltinSpeciesId,
  listSpeciesEntries,
  listSpeciesLineages,
  listSpeciesOrigins,
  listSpeciesPlans,
  registerSpecies,
  registerSpeciesLineage,
  registerSpeciesOrigin,
  registerSpeciesPlan,
  resolveSpeciesRecipe,
  speciesCapabilitiesFor,
  statureProfileFor,
  unregisterSpecies,
  unregisterSpeciesLineage,
  unregisterSpeciesOrigin,
  unregisterSpeciesPlan,
  type SpeciesArmPairCount,
  type SpeciesBiologyPresetId,
  type SpeciesBlendId,
  type SpeciesBodyPlanDefaults,
  type SpeciesCapabilities,
  type SpeciesCoatTypeDef,
  type SpeciesFootKind,
  type SpeciesLineageDef,
  type SpeciesLowerBodyId,
  type SpeciesOriginDef,
  type SpeciesOriginId,
  type SpeciesPigmentDef,
  type SpeciesPigmentMotif,
  type SpeciesPlanDef,
  type SpeciesRecipe,
  type SpeciesRegistryEntry,
  type SpeciesStatureProfile,
  type SpeciesSurfaceMediumId,
  type SpeciesSurfaceSpec,
  type SpeciesTailChainId,
  type SpeciesTentacleStyle,
  type SpeciesWingMountId,
  type SpeciesWingPairCount,
  type SpeciesWingStyle,
} from '@lifesim/bundled';

/**
 * Resolve effective species capabilities for a palette (and optional resolved BodyPlanDescriptor),
 * honoring explicit surfaceMedium / lowerBody overrides (e.g. synth-metal or translucent-gel).
 */
export function resolveSpeciesCapabilities(
  pal: Partial<RigPalette> | undefined,
  plan?: Pick<BodyPlanDescriptor, 'speciesId' | 'surfaceMedium' | 'lowerBody'>,
): SpeciesCapabilities {
  const speciesModel = pal?.speciesModel ?? plan?.speciesId ?? 'human';
  const surfaceMedium = plan?.surfaceMedium ?? pal?.surfaceMedium;
  const lowerBody = plan?.lowerBody ?? pal?.lowerBody;
  return speciesCapabilitiesFor({
    speciesModel,
    surfaceMedium,
    lowerBody,
    speciesCapabilities: pal?.speciesCapabilities,
  });
}
