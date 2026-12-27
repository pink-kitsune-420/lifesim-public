import * as timeline from './lib/studio/timeline';
import { Registry } from './lib/studio/registry';
import { StudioDocument } from './lib/studio/document';
import { mount } from 'svelte';
import {
  registerHandlingProfile,
  handlingProfile,
  registerOuterwearPath,
  outerwearPathsOf,
  MOD_API_VERSION,
  REPRODUCTIVE_ANATOMY_OPTIONS,
  activeEditionAddon,
  editionAddonsOf,
  isAdultHooksAllowed,
  isEditionAddonEnabled,
  isModApiCompatible,
  registerAnatomyExtension,
  registerDialogueContextHook,
  registerEditionAddon,
  registerRigBodyLayerHook,
  setEditionAddonEnabled,
  unregisterAnatomyExtension,
  unregisterDialogueContextHook,
  artStylePresets,
  unregisterEditionAddon,
  unregisterRigBodyLayerHook,
  vitalsOf,
  identityAnatomyOf,
  biologyProfileOf,
  divergentNeedSummaryOf,
  sensoryProfileOf,
  TACTILE_FEEL_CURVES,
  getSpeciesEntry,
  listSpeciesEntries,
  speciesCapabilitiesFor,
  resolveSpeciesRecipe,
  registerSpecies,
  unregisterSpecies,
  registerSpeciesPlan,
  unregisterSpeciesPlan,
  listSpeciesPlans,
  registerSpeciesLineage,
  unregisterSpeciesLineage,
  listSpeciesLineages,
  registerSpeciesOrigin,
  unregisterSpeciesOrigin,
  listSpeciesOrigins,
  registerBusinessTemplate,
  unregisterBusinessTemplate,
  businessTemplatesOf,
  registerExternalShopStock,
  unregisterExternalShopStock,
  registerExternalPriceModifier,
  unregisterExternalPriceModifier,
  registerExternalFurniture,
  registerExternalInteractable,
  unregisterExternalInteractable,
  externalInteractablesOf,
  registerExternalBuildingExtension,
  unregisterExternalBuildingExtension,
  externalBuildingExtensionsOf,
  unregisterExternalFurniture,
  externalFurnitureOf,
  externalFurnitureById,
  furnitureInPlace,
  placeFurnitureInRoom,
  moveFurnitureToRoom,
  packUpFurniture,
  acquireAndPlaceExternalFurniture,
  registerDivergentNeedHook,
  unregisterDivergentNeedHook,
  divergentNeedHooksOf,
  registerExternalAugment,
  unregisterExternalAugment,
  externalAugmentsOf,
  registerExternalSpell,
  unregisterExternalSpell,
  externalSpellsOf,
  registerCivicLawExtension,
  unregisterCivicLawExtension,
  civicLawExtensionsOf,
  registerEditionControlSection,
  unregisterEditionControlSection,
  editionControlSectionsOf,
  registerWasteDischargeSink,
  unregisterWasteDischargeSink,
  useBathroom,
  digestionOf,
  digestiveFill,
  configureDigestion,
  bathroomUrgencyOf,
  colonCleanlinessOf,
  flushBowel,
  infuseColonFluid,
  receiveWasteAtDistrict,
  sanitationOf,
  sanitationAtDistrict,
  sanitationModeOf,
  MEDIA_ERA_LABELS,
  MEDIA_GEAR_TIERS,
  MEDIA_STREAM_GENRES,
  activeLivestreamOf,
  allWatchableMoviesOf,
  attachWebmToMovie,
  collectMediaRoyalties,
  endLivestream,
  externalMediaGenresOf,
  externalScreenChannelsOf,
  externalStreamSegmentsOf,
  filmProjectsOf,
  inferMediaEra,
  mediaProfileOf,
  registerExternalMediaGenre,
  registerExternalMovieReel,
  registerExternalScreenChannel,
  registerExternalStreamSegment,
  releaseFilmProject,
  releasedMoviesOf,
  runStreamSegment,
  setMediaProfile,
  shootFilmScene,
  startFilmProject,
  startLivestream,
  unregisterExternalMediaGenre,
  unregisterExternalMovieReel,
  unregisterExternalScreenChannel,
  unregisterExternalStreamSegment,
  upgradeMediaGear,
  WORLD_PROFILE_FLAG,
  WORLD_BINDINGS_FLAG,
  ERA_WORLD_PROFILES,
  PLACE_ROLE_TAG_MAP,
  inferWorldEraFamily,
  defaultWorldProfileForEra,
  resolveWorldProfile,
  setWorldProfile,
  ensureWorldProfileSnapshot,
  hasWorldCapability,
  worldPlaceBindingsOf,
  setWorldPlaceBindings,
  resolvePlaceRoles,
  placesMatchingRole,
  registerWorldProfilePreset,
  unregisterWorldProfilePreset,
  worldProfilePresetOf,
  resolveMissingPackFallback,
  eligibleAdultTownGuests,
  hostNpcWatchParty,
  npcImmersionOf,
  businessRegularsOf,
  recordBusinessRegularVisit,
  townMoodNotes,
  businessesOf,
} from '@lifesim/bundled';
import { session } from './lib/session.svelte';
import App from './App.svelte';
import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import '@fontsource-variable/literata/opsz.css';
import '@fontsource-variable/literata/opsz-italic.css';
import './app.css';
import { applyDisplay, loadDisplay } from './lib/display';
import { currentArtStyle, initArtStyle } from './lib/art-style.svelte';
import {
  registerHudOverlayHook,
  registerRoomPropHook,
  registerRig3DAnimationHook,
  registerRig3DAttachmentHook,
  registerRig3DModularPart,
  hudOverlayHooksOf,
  roomPropHooksOf,
  rig3DAnimationHooksOf,
  rig3DAttachmentHooksOf,
  rig3DModularPartsOf,
  unregisterHudOverlayHook,
  unregisterRoomPropHook,
  unregisterRig3DAnimationHook,
  unregisterRig3DAttachmentHook,
  unregisterRig3DModularPart,
} from './lib/rig3d/mod-hooks';
import { registerRig2DAttachmentHook, rig2DAttachmentHooksOf, unregisterRig2DAttachmentHook } from './lib/rig2d/mod-hooks';
import { registerRig3DObjectProfile, rig3DObjectProfilesOf, unregisterRig3DObjectProfile } from './lib/rig3d/object-profiles';
import { fingerContactsFor, twoHandStretch } from './lib/rig3d/finger-effectors';
import { normalizePortScene } from './lib/rig3d/port-scenes';
import { FURNITURE_PRESETS, alignRigToFurniture, createSceneTimelinePlayer, solveCharacterPairInteraction } from './lib/rig3d/scene-interaction';
import {
  applyProjectedHandTargetsToRig2DFrame,
  ChoreographySession,
  getActivityGraph,
  listActivityGraphs,
  projectChoreographyTo2D,
  registerActivityGraph,
  subscribeChoreographyRegistry,
  unregisterActivityGraph,
  unregisterActivityGraphsByOwner,
  validateActivityGraph,
  worldChoreographySession,
} from './lib/rig3d/choreography';
import { observeControls } from './lib/observer.svelte';

const modApi = {
  studio: Object.freeze({
    version: 1,
    Registry,
    StudioDocument,
    timeline,
    registerHandlingProfile,
    handlingProfile,
    registerOuterwearPath,
    outerwearPathsOf,
  }),
  MOD_API_VERSION,
  isModApiCompatible,
  REPRODUCTIVE_ANATOMY_OPTIONS,
  registerEditionAddon,
  unregisterEditionAddon,
  editionAddonsOf,
  isEditionAddonEnabled,
  setEditionAddonEnabled,
  activeEditionAddon,
  isAdultHooksAllowed,
  registerAnatomyExtension,
  unregisterAnatomyExtension,
  registerRigBodyLayerHook,
  unregisterRigBodyLayerHook,
  registerDialogueContextHook,
  unregisterDialogueContextHook,
  // Additive (still MOD_API_VERSION 1): unified species registry & mod extension hooks (Phase 8).
  getSpeciesEntry,
  listSpeciesEntries,
  speciesCapabilitiesFor,
  resolveSpeciesRecipe,
  registerSpecies,
  unregisterSpecies,
  registerSpeciesPlan,
  unregisterSpeciesPlan,
  listSpeciesPlans,
  registerSpeciesLineage,
  unregisterSpeciesLineage,
  listSpeciesLineages,
  registerSpeciesOrigin,
  unregisterSpeciesOrigin,
  listSpeciesOrigins,
  // Additive (still MOD_API_VERSION 1): add-ons read the active art style so their layers shade like the rig.
  currentArtStyle,
  artStylePresets,
  registerRig3DAttachmentHook,
  unregisterRig3DAttachmentHook,
  rig3DAttachmentHooksOf,
  registerRig2DAttachmentHook,
  unregisterRig2DAttachmentHook,
  rig2DAttachmentHooksOf,
  registerRig3DAnimationHook,
  unregisterRig3DAnimationHook,
  rig3DAnimationHooksOf,
  registerRig3DModularPart,
  unregisterRig3DModularPart,
  rig3DModularPartsOf,
  registerHudOverlayHook,
  unregisterHudOverlayHook,
  hudOverlayHooksOf,
  registerRoomPropHook,
  unregisterRoomPropHook,
  roomPropHooksOf,
  getActorEndocrineProfile(actorId?: string) {
    const g = session.game;
    if (!g) return null;
    const who = actorId || g.player.id;
    const ch = g.world.characters[who];
    if (!ch) return null;
    const vitals = vitalsOf(g, who);
    const idAnat = identityAnatomyOf(g, who);
    return {
      actorId: who,
      cycle: vitals.cycle,
      reproductiveAnatomy: idAnat.reproductiveAnatomy,
      menstruates: idAnat.menstruates,
      customAnatomy: idAnat.customAnatomy,
    };
  },
  applyActorWellnessDelta(actorId: string | undefined, deltas: { mood?: number; stress?: number; energy?: number; intimacy?: number }) {
    const g = session.game;
    if (!g || !deltas) return false;
    const who = actorId || g.player.id;
    if (!g.world.characters[who]) return false;
    const patch: Record<string, number> = {};
    const addIfHas = (id: string, v: number | undefined) => {
      if (typeof v === 'number' && Number.isFinite(v) && v !== 0 && g.content.stats.has(id)) {
        patch[id] = (patch[id] ?? 0) + Math.max(-40, Math.min(40, v));
      }
    };
    addIfHas('need.fun', deltas.mood);
    addIfHas('need.energy', deltas.energy);
    addIfHas('need.social', deltas.intimacy);
    if (typeof deltas.stress === 'number' && Number.isFinite(deltas.stress)) {
      addIfHas('need.fun', -deltas.stress * 0.4);
    }
    if (Object.keys(patch).length === 0) return false;
    session.mutate((game) => {
      game.addStats(who, patch);
    });
    return true;
  },
  // Additive (T-2519): object shapes, hand contacts and scene validation for body ports.
  registerRig3DObjectProfile,
  unregisterRig3DObjectProfile,
  rig3DObjectProfilesOf,
  fingerContactsFor,
  twoHandStretch,
  normalizePortScene,
  FURNITURE_PRESETS,
  alignRigToFurniture,
  solveCharacterPairInteraction,
  createSceneTimelinePlayer,
  // Additive (Phase 6C): declarative ActivityGraph registry hooks for optional packs.
  registerActivityGraph,
  unregisterActivityGraph,
  unregisterActivityGraphsByOwner,
  listActivityGraphs,
  getActivityGraph,
  validateActivityGraph,
  subscribeChoreographyRegistry,
  // Additive (Phase 6D): cross-mode 2D projection & shared ChoreographySession runtime.
  ChoreographySession,
  worldChoreographySession,
  projectChoreographyTo2D,
  applyProjectedHandTargetsToRig2DFrame,
  getActorBiologyProfile(actorId?: string) {
    const g = session.game;
    if (!g) return null;
    const who = actorId || g.player.id;
    if (!g.world.characters[who]) return null;
    return divergentNeedSummaryOf(g, who);
  },
  // Additive (Living Economy & World Extensions): neutral runtime extension registries for packs & add-ons.
  registerBusinessTemplate,
  unregisterBusinessTemplate,
  businessTemplatesOf,
  registerExternalShopStock,
  unregisterExternalShopStock,
  registerExternalPriceModifier,
  unregisterExternalPriceModifier,
  registerExternalFurniture,
  registerExternalInteractable,
  unregisterExternalInteractable,
  externalInteractablesOf,
  registerExternalBuildingExtension,
  unregisterExternalBuildingExtension,
  externalBuildingExtensionsOf,
  unregisterExternalFurniture,
  externalFurnitureOf,
  externalFurnitureById,
  furnitureInPlace,
  placeFurnitureInRoom,
  moveFurnitureToRoom,
  packUpFurniture,
  acquireAndPlaceExternalFurniture,
  registerDivergentNeedHook,
  unregisterDivergentNeedHook,
  divergentNeedHooksOf,
  registerExternalAugment,
  unregisterExternalAugment,
  externalAugmentsOf,
  registerExternalSpell,
  unregisterExternalSpell,
  externalSpellsOf,
  registerCivicLawExtension,
  unregisterCivicLawExtension,
  civicLawExtensionsOf,
  registerEditionControlSection,
  unregisterEditionControlSection,
  editionControlSectionsOf,
  registerWasteDischargeSink,
  unregisterWasteDischargeSink,
  useBathroom,
  digestionOf,
  digestiveFill,
  configureDigestion,
  bathroomUrgencyOf,
  colonCleanlinessOf,
  flushBowel,
  infuseColonFluid,
  receiveWasteAtDistrict,
  sanitationOf,
  sanitationAtDistrict,
  sanitationModeOf,
  MEDIA_ERA_LABELS,
  MEDIA_GEAR_TIERS,
  MEDIA_STREAM_GENRES,
  activeLivestreamOf,
  allWatchableMoviesOf,
  attachWebmToMovie,
  collectMediaRoyalties,
  endLivestream,
  externalMediaGenresOf,
  externalScreenChannelsOf,
  externalStreamSegmentsOf,
  filmProjectsOf,
  inferMediaEra,
  mediaProfileOf,
  registerExternalMediaGenre,
  registerExternalMovieReel,
  registerExternalScreenChannel,
  registerExternalStreamSegment,
  releaseFilmProject,
  releasedMoviesOf,
  runStreamSegment,
  setMediaProfile,
  shootFilmScene,
  startFilmProject,
  startLivestream,
  unregisterExternalMediaGenre,
  unregisterExternalMovieReel,
  unregisterExternalScreenChannel,
  unregisterExternalStreamSegment,
  upgradeMediaGear,
  WORLD_PROFILE_FLAG,
  WORLD_BINDINGS_FLAG,
  ERA_WORLD_PROFILES,
  PLACE_ROLE_TAG_MAP,
  inferWorldEraFamily,
  defaultWorldProfileForEra,
  resolveWorldProfile,
  setWorldProfile,
  ensureWorldProfileSnapshot,
  hasWorldCapability,
  worldPlaceBindingsOf,
  setWorldPlaceBindings,
  resolvePlaceRoles,
  placesMatchingRole,
  registerWorldProfilePreset,
  unregisterWorldProfilePreset,
  worldProfilePresetOf,
  resolveMissingPackFallback,
  eligibleAdultTownGuests,
  hostNpcWatchParty,
  npcImmersionOf,
  businessRegularsOf,
  recordBusinessRegularVisit,
  getSessionGame: () => session.game,
  mutateGame: (fn: (game: unknown) => void) => {
    if (session.game) session.mutate((g) => fn(g));
  },
  townMoodNotes,
  getLivingWorldSnapshot(district?: string) {
    const g = session.game;
    if (!g) return null;
    const loc = g.world.places[g.player.location];
    const dist = district ?? loc?.district;
    return {
      district: dist ?? null,
      moodNotes: townMoodNotes(g, dist),
      businesses: businessesOf(g.world).map((b) => ({
        id: b.id,
        name: b.name,
        kind: b.kind,
        era: b.era,
        district: b.district,
        open: b.open,
        staffCount: b.staff.length,
      })),
      household: (g.world.flags.households as Record<string, unknown> | undefined) ?? null,
      townLife: (g.world.flags.townLife as Record<string, unknown> | undefined) ?? null,
    };
  },
  getActorSensoryProfile(actorId?: string) {
    const g = session.game;
    if (!g) return null;
    const who = actorId || g.player.id;
    if (!g.world.characters[who]) return null;
    const p = sensoryProfileOf(g, who);
    return { ...p, curve: TACTILE_FEEL_CURVES[p.feelCurve] };
  },
};
(globalThis as Record<string, unknown>).__LIFESIM_MOD_API__ = modApi;
const preloaded = (globalThis as { __LIFESIM_PRELOADED_ADDONS__?: ((api: typeof modApi) => void)[] }).__LIFESIM_PRELOADED_ADDONS__;
if (Array.isArray(preloaded)) {
  for (const fn of preloaded) {
    try {
      if (typeof fn === 'function') fn(modApi);
    } catch {
      // Never block app boot on an external add-on init error.
    }
  }
}

const target = document.getElementById('app')!;
const stopObserving = observeControls(target);
if (import.meta.hot) import.meta.hot.dispose(stopObserving);

// Text size, contrast and motion before the first paint (T-1802).
applyDisplay(loadDisplay());
initArtStyle();

export default mount(App, { target });
