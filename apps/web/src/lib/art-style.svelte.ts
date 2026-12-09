// Reactive art style for the UI: the browser preference (display.ts) plus the open life's override
// (`world.flags.artStyle`). Renderers call `currentArtStyle()` inside a derived so a change repaints at once.
import {
  artStyleOf,
  onArtStyleChange,
  setActiveArtStyle,
  setWorldArtStyle,
  worldArtStyleSetting,
  type ArtStylePreset,
  type ArtStyleSetting,
} from '@lifesim/bundled';
import { loadDisplay, saveDisplay } from './display';
import { session } from './session.svelte';

class ArtStyleTick {
  n = $state(0);
}
const tick = new ArtStyleTick();
onArtStyleChange(() => tick.n++);

/** Load the browser preference into the shared registry (call once at startup). */
export function initArtStyle(): void {
  setActiveArtStyle(loadDisplay().artStyle);
}

/** Effective preset for the open life (or the browser preference before a life starts). */
export function currentArtStyle(): ArtStylePreset {
  void tick.n;
  void session.version;
  return artStyleOf(session.game);
}

/** True when the open life stores its own style rather than following the browser preference. */
export function lifeHasOwnArtStyle(): boolean {
  void session.version;
  return worldArtStyleSetting(session.game) !== null;
}

/**
 * Choose a style. It always becomes the browser preference; with a life open it is also stored on that life (replayable
 * `world.art-style` event) so the save keeps its look on another device.
 */
export function chooseArtStyle(setting: ArtStyleSetting, opts: { applyToLife?: boolean } = {}): void {
  const d = loadDisplay();
  saveDisplay({ ...d, artStyle: setting });
  document.documentElement.dataset.artStyle = setting.id;
  setActiveArtStyle(setting);
  if (session.game && opts.applyToLife !== false) {
    setWorldArtStyle(session.game, setting);
    session.version++;
  }
}
