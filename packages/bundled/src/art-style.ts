// Art style system (game-aware layer). The preset registry itself lives in @lifesim/images so the scene painter and
// image sources can read it without depending on this bundle; this module adds the per-life override stored in
// `world.flags.artStyle` (set through the replayable `world.art-style` event).
import type { Content, Game, Json } from '@lifesim/engine';
import { BODY_TYPES, FACE_TYPES, MATCH_ART_STYLE, resolveCharacterStyle, type BodyTypeDef, type FaceTypeDef } from '@lifesim/mod-core-life';
import { activeArtStyleSetting, normalizeArtStyleSetting, resolveArtStyle, type ArtStylePreset, type ArtStyleSetting } from '@lifesim/images';

export {
  BUILTIN_SCALE_TRADITIONS,
  FURNITURE_FIT_TAGS,
  SCALE_TRADITIONS_FLAG,
  WORLD_SCALE_OPTION_ID,
  architectureForTradition,
  canClimbNarrowAccess,
  characterStatureOf,
  doorClearanceFor,
  furnitureFitsOccupant,
  isStandardTradition,
  occupantProfileForCharacter,
  occupantProfileFromSpecies,
  readScaleTradition,
  resolveBuildingTradition,
  resolveBuildingTraditionForWorld,
  resolveDistrictTradition,
  resolveDistrictTraditionForWorld,
  scaleTraditionById,
  scaleTraditionFromList,
  scaleTraditionsOf,
  setBuildingTradition,
  setCharacterStature,
  setDistrictTradition,
  traditionIdForSpecies,
  worldScaleModeFromWorld,
  worldScaleModeOf,
  BUILTIN_CAST_STYLES,
  CAST_STYLE_FLAG,
  CAST_STYLE_OPTION_ID,
  CHARACTER_ART_STYLE_OPTIONS,
  CHARACTER_STYLE_FLAG,
  SANDBOX_RULES_FLAG,
  bringNpcHere,
  characterStyleOf,
  isValidCharacterArtStyleId,
  readCharacterStyle,
  resolveCharacterStyle,
  sandboxRulesOf,
  setCharacterStyle,
  setSandboxRules,
  setWorldCastStyle,
  worldCastStyleOf,
  type BuiltinCastStyleId,
  type CharacterStatureOverride,
  type CharacterStyleOverride,
  type ResolvedCharacterStyle,
  type SandboxRulesState,
  type ArchitectureMetrics,
  type FurnitureFitTag,
  type OccupantProfile,
  type ScaleTraditionDef,
  type ScaleTraditionsState,
  DESIGN_HAIR,
  DESIGN_GLASSES,
  characterDesignsOf,
  characterDesign,
  readCharacterDesign,
  setCharacterDesign,
  type CharacterDesign,
  type DesignPreset,
  type DesignDetails,
  type FaceTypeBase,
  BODY_TYPE_LIMITS,
  BODY_TYPES,
  FACE_TYPE_PARTS,
  FACE_TYPES,
  MATCH_ART_STYLE,
  type BodyTypeDef,
  type FaceTypeDef,
} from '@lifesim/mod-core-life';

export {
  ART_STYLE_IDS,
  DEFAULT_ART_STYLE_ID,
  activeArtStyle,
  activeArtStyleSetting,
  artStylePresets,
  figureKeyOf,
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
  type FigurePart,
} from '@lifesim/images';

/** The life's own art style override, if it has one. */
export function worldArtStyleSetting(game: Game | null | undefined): ArtStyleSetting | null {
  const raw = game?.world.flags.artStyle;
  return raw === undefined || raw === null ? null : normalizeArtStyleSetting(raw);
}

/** How the open life's game pack wants people and places to look, where it says. */
const packLook = (game: Game | null | undefined) => (game ? game.content.scenarios.get(game.world.scenario)?.look : undefined);

/** Effective setting, part by part: the life's own choice, else the game pack's, else the browser-wide preference. */
export function artStyleSettingOf(game: Game | null | undefined): ArtStyleSetting {
  const life = worldArtStyleSetting(game);
  const pack = packLook(game);
  const browser = activeArtStyleSetting();
  const { bodyType: _b, faceType: _f, ...style } = life ?? (pack?.artStyle ? normalizeArtStyleSetting(pack.artStyle) : browser);
  const bodyType = life?.bodyType ?? pack?.bodyType ?? browser.bodyType;
  const faceType = life?.faceType ?? pack?.faceType ?? browser.faceType;
  return { ...style, ...(bodyType ? { bodyType } : {}), ...(faceType ? { faceType } : {}) };
}

/** Every body type and face type there is to choose from: mods and packs add theirs to core-life's registries. */
export const bodyTypesOf = (content: Content | null | undefined): readonly BodyTypeDef[] =>
  content?.customRegistry<BodyTypeDef>('body-types')?.all() ?? BODY_TYPES;
export const faceTypesOf = (content: Content | null | undefined): readonly FaceTypeDef[] =>
  content?.customRegistry<FaceTypeDef>('face-types')?.all() ?? FACE_TYPES;

/** The style with its body and face types looked up. One that is gone (its mod was taken out) leaves that part to the style. */
export function dressArtStyle(setting: ArtStyleSetting, content: Content | null | undefined): ArtStylePreset {
  const preset = resolveArtStyle(setting);
  const body = setting.bodyType && setting.bodyType !== MATCH_ART_STYLE && bodyTypesOf(content).find((t) => t.id === setting.bodyType);
  const face = setting.faceType && setting.faceType !== MATCH_ART_STYLE && faceTypesOf(content).find((t) => t.id === setting.faceType);
  if (body) preset.render.body = { id: body.id, shape: { ...body.shape } };
  if (face) preset.render.face = { id: face.id, shape: { ...face.shape }, ...(face.like ? { like: face.like } : {}) };
  return preset;
}

/** Effective, fully-resolved preset for this life, or for the title screen when only the content is there. */
export function artStyleOf(game: Game | null | undefined, content: Content | null | undefined = game?.content): ArtStylePreset {
  return dressArtStyle(artStyleSettingOf(game), content);
}

const actorArtCache = new WeakMap<Content, Map<string, ArtStylePreset>>();

/**
 * Resolve an individual character's effective art/shading preset, returning the exact `baseArt` reference
 * whenever they have no interdimensional `characterStyle.artStyle` override (zero allocations on the default path).
 */
export function artStyleForCharacter(game: Game | null | undefined, who: string, baseArt: ArtStylePreset = artStyleOf(game)): ArtStylePreset {
  if (!game) return baseArt;
  const resolved = resolveCharacterStyle(game, who);
  if (!resolved.artStyleId) return baseArt;
  let byId = actorArtCache.get(game.content);
  if (!byId) {
    byId = new Map();
    actorArtCache.set(game.content, byId);
  }
  const key = resolved.artStyleId;
  let preset = byId.get(key);
  if (!preset) {
    preset = dressArtStyle(normalizeArtStyleSetting(key), game.content);
    byId.set(key, preset);
  }
  return preset;
}

/** Store an art style on this life (replayable). Pass `null` to follow the browser preference again. */
export function setWorldArtStyle(game: Game, setting: ArtStyleSetting | null): void {
  const value = setting === null ? null : normalizeArtStyleSetting(setting);
  game.emit('world.art-style', { setting: value as unknown as Json });
}

export {
  CHIBI_CONTROLS,
  CHIBI_PRESETS,
  chibiLook,
  characterChibi,
  readChibiLook,
  readChibiShape,
  setCharacterChibi,
  chibiPresetsOf,
  type ChibiPreset,
  type ChibiLook,
  type ChibiShape,
} from '@lifesim/mod-core-life';
