// Reactive art style for the UI: the browser preference (display.ts) plus the open life's override
// (`world.flags.artStyle`). Renderers call `currentArtStyle()` inside a derived so a change repaints at once.
import type { Content } from '@lifesim/engine';
import {
  artStyleOf,
  artStyleSettingOf,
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
  return artStyleOf(session.game, currentContent());
}

/** What is loaded: the open life's mods, or on the title screen everything switched on. */
export const currentContent = (): Content => session.game?.content ?? session.preview.content;

/** True when the open life stores its own style rather than following the browser preference. */
export function lifeHasOwnArtStyle(): boolean {
  void session.version;
  return worldArtStyleSetting(session.game) !== null;
}

/**
 * Choose a style. It always becomes the browser preference; with a life open it is also stored on that life (replayable
 * `world.art-style` event) so the save keeps its look on another device. Body and face types somebody chose stay.
 */
export function chooseArtStyle(setting: ArtStyleSetting, opts: { applyToLife?: boolean } = {}): void {
  const d = loadDisplay();
  const kept = (own: ArtStyleSetting | null): ArtStyleSetting => ({ ...figureOf(own), ...setting });
  const mine = kept(d.artStyle);
  saveDisplay({ ...d, artStyle: mine });
  document.documentElement.dataset.artStyle = mine.id;
  setActiveArtStyle(mine);
  if (session.game && opts.applyToLife !== false) {
    setWorldArtStyle(session.game, kept(worldArtStyleSetting(session.game)));
    session.version++;
  }
}

const figureOf = (s: ArtStyleSetting | null): Pick<ArtStyleSetting, 'bodyType' | 'faceType'> => ({
  ...(s?.bodyType ? { bodyType: s.bodyType } : {}),
  ...(s?.faceType ? { faceType: s.faceType } : {}),
});

/** Choose a body or face type for this life, or for the browser while none is open. `null` goes back to what the game pack or style says. */
export function chooseFigure(part: 'bodyType' | 'faceType', id: string | null): void {
  const without = (s: ArtStyleSetting): ArtStyleSetting => {
    const { [part]: _was, ...rest } = s;
    return id ? { ...rest, [part]: id } : rest;
  };
  if (session.game) {
    // Only this part is decided. The other one stays open to what the game pack says.
    const { bodyType: _b, faceType: _f, ...style } = artStyleSettingOf(session.game);
    setWorldArtStyle(session.game, without(worldArtStyleSetting(session.game) ?? style));
    session.version++;
    return;
  }
  const d = loadDisplay();
  const mine = without(d.artStyle);
  saveDisplay({ ...d, artStyle: mine });
  setActiveArtStyle(mine);
}
