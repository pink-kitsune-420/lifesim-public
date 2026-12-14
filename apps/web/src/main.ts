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
} from '@lifesim/bundled';
import App from './App.svelte';
import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import '@fontsource-variable/literata/opsz.css';
import '@fontsource-variable/literata/opsz-italic.css';
import './app.css';
import { applyDisplay, loadDisplay } from './lib/display';
import { currentArtStyle, initArtStyle } from './lib/art-style.svelte';
import {
  registerRig3DAnimationHook,
  registerRig3DAttachmentHook,
  rig3DAnimationHooksOf,
  rig3DAttachmentHooksOf,
  unregisterRig3DAnimationHook,
  unregisterRig3DAttachmentHook,
} from './lib/rig3d/mod-hooks';
import { registerRig2DAttachmentHook, rig2DAttachmentHooksOf, unregisterRig2DAttachmentHook } from './lib/rig2d/mod-hooks';
import { registerRig3DObjectProfile, rig3DObjectProfilesOf, unregisterRig3DObjectProfile } from './lib/rig3d/object-profiles';
import { fingerContactsFor, twoHandStretch } from './lib/rig3d/finger-effectors';
import { normalizePortScene } from './lib/rig3d/port-scenes';
import { FURNITURE_PRESETS, alignRigToFurniture, createSceneTimelinePlayer, solveCharacterPairInteraction } from './lib/rig3d/scene-interaction';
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
