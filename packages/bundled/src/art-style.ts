// Art style system (game-aware layer). The preset registry itself lives in @lifesim/images so the scene painter and
// image sources can read it without depending on this bundle; this module adds the per-life override stored in
// `world.flags.artStyle` (set through the replayable `world.art-style` event).
import type { Game, Json } from '@lifesim/engine';
import { activeArtStyleSetting, normalizeArtStyleSetting, resolveArtStyle, type ArtStylePreset, type ArtStyleSetting } from '@lifesim/images';

export {
  ART_STYLE_IDS,
  DEFAULT_ART_STYLE_ID,
  activeArtStyle,
  activeArtStyleSetting,
  artStylePresets,
  gradeHex,
  isArtStyleId,
  normalizeArtStyleSetting,
  onArtStyleChange,
  resolveArtStyle,
  setActiveArtStyle,
  type ArtStyleAiTokens,
  type ArtStyleId,
  type ArtStylePreset,
  type ArtStyleRender,
  type ArtStyleSetting,
  type CustomArtStyle,
} from '@lifesim/images';

/** The life's own art style override, if it has one. */
export function worldArtStyleSetting(game: Game | null | undefined): ArtStyleSetting | null {
  const raw = game?.world.flags.artStyle;
  return raw === undefined || raw === null ? null : normalizeArtStyleSetting(raw);
}

/** Effective setting: the life's override, else the browser-wide preference, else the default preset. */
export function artStyleSettingOf(game: Game | null | undefined): ArtStyleSetting {
  return worldArtStyleSetting(game) ?? activeArtStyleSetting();
}

/** Effective, fully-resolved preset for this life. */
export function artStyleOf(game: Game | null | undefined): ArtStylePreset {
  return resolveArtStyle(artStyleSettingOf(game));
}

/** Store an art style on this life (replayable). Pass `null` to follow the browser preference again. */
export function setWorldArtStyle(game: Game, setting: ArtStyleSetting | null): void {
  const value = setting === null ? null : normalizeArtStyleSetting(setting);
  game.emit('world.art-style', { setting: value as unknown as Json });
}
