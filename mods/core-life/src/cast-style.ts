// Universe cast style and interdimensional per-character figure + art/shading style overrides.
// Pure engine-layer data and helpers: zero RNG draws, setting-free, and strictly additive (default = 'match-art').
import type { Game, Id, ModApi } from '@lifesim/engine';
import { characterDesign, characterDesignsOf, readCharacterDesign, type CharacterDesign } from './character-design';
import { characterChibi, chibiLook, chibiPresetsOf, type ChibiLook } from './chibi';
import { resolveBuildingTradition, scaleTraditionById, SCALE_TRADITIONS_FLAG, type ScaleTraditionsState } from './occupant-scale';

export const CAST_STYLE_OPTION_ID = 'core-life.castStyle';
export const CAST_STYLE_FLAG = 'castStyle';
export const CHARACTER_STYLE_FLAG = 'characterStyle';

export const BUILTIN_CAST_STYLES = ['match-art', 'regular', 'chibi-rounded', 'chibi-compact'] as const;
export type BuiltinCastStyleId = (typeof BUILTIN_CAST_STYLES)[number];

/** Built-in art/shading style choices that individual characters can carry across worlds. */
export const CHARACTER_ART_STYLE_OPTIONS = [
  { id: 'semi-realistic-anime', label: 'Modern Anime' },
  { id: 'semi-realistic-illustrated', label: 'Illustrated' },
  { id: 'soft-anime-cel', label: 'Soft Anime Cel' },
  { id: 'hard-cel', label: 'Hard Cel Anime' },
  { id: 'painterly-cozy', label: 'Painterly Cozy' },
  { id: 'watercolor', label: 'Watercolor Wash' },
  { id: 'comic-halftone', label: 'Comic Halftone' },
  { id: 'pixel-art', label: 'Retro Pixel' },
  { id: 'pixel-modern', label: 'Modern Pixel' },
  { id: 'editorial-realism', label: 'Editorial Realism' },
] as const;

const ART_STYLE_ID_SET = new Set<string>(CHARACTER_ART_STYLE_OPTIONS.map((o) => o.id));
const FIGURE_TOKEN_RE = /^[a-z0-9._-]+$/i;

export interface CharacterStyleOverride {
  /** `'regular'`, `'chibi-rounded'`, `'chibi-compact'`, or a registered `chibi-shapes` / `character-designs` preset ID. Omit to inherit. */
  figure?: string;
  /** Art/shading style ID from `CHARACTER_ART_STYLE_OPTIONS`. Omit to inherit the universe art style. */
  artStyle?: string;
}

export interface ResolvedCharacterStyle {
  /** Effective figure mode (`'match-art'`, `'regular'`, `'chibi-rounded'`, `'chibi-compact'`, `'chibi-custom'`, or preset id). */
  figure: string;
  /** Explicit per-actor 3D chibi decision: `true` = force chibi (when clothed), `false` = force regular, `null` = follow camera/view default. */
  chibi3D: boolean | null;
  /** Resolved 2D chibi look when figure resolves to chibi, else `null`. */
  chibi2D: ChibiLook | null;
  /** Resolved 2D regular design when figure resolves to a custom regular design, else `null`. */
  regular2D: CharacterDesign | null;
  /** Per-character art/shading style ID override, or `null` to inherit the universe's active art style. */
  artStyleId: string | null;
}

const FROZEN_CHIBI_ROUNDED: ChibiLook = (() => {
  const look = chibiLook('A · Rounded', { compact: 0 });
  Object.freeze(look.shape);
  return Object.freeze(look);
})();

const FROZEN_CHIBI_COMPACT: ChibiLook = (() => {
  const look = chibiLook('B · Compact', { compact: 100 });
  Object.freeze(look.shape);
  return Object.freeze(look);
})();

const presetChibiCache = new Map<string, ChibiLook>();

function frozenChibiPreset(id: string, label: string, shape: object): ChibiLook {
  const key = `${id}|${label}|${JSON.stringify(shape)}`;
  let look = presetChibiCache.get(key);
  if (!look) {
    look = chibiLook(label, shape);
    Object.freeze(look.shape);
    Object.freeze(look);
    if (presetChibiCache.size >= 64) presetChibiCache.clear();
    presetChibiCache.set(key, look);
  }
  return look;
}

export function isValidCharacterArtStyleId(id: string | undefined | null): boolean {
  return typeof id === 'string' && ART_STYLE_ID_SET.has(id.trim());
}

/** Strictly validate a per-character style override object. Throws on unknown keys or invalid values. */
export function readCharacterStyle(raw: unknown): CharacterStyleOverride {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw Error('Character style must be an object.');
  }
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (key !== 'figure' && key !== 'artStyle') {
      throw Error(`Unknown character style field "${key}".`);
    }
  }
  const out: CharacterStyleOverride = {};
  if (obj.figure !== undefined) {
    if (typeof obj.figure !== 'string') throw Error('characterStyle.figure must be a string.');
    const fig = obj.figure.trim();
    if (!fig || fig.length > 64 || !FIGURE_TOKEN_RE.test(fig)) {
      throw Error('characterStyle.figure must be a valid preset id (1-64 chars: letters, digits, ., _, -).');
    }
    if (fig !== 'match-art') out.figure = fig;
  }
  if (obj.artStyle !== undefined) {
    if (typeof obj.artStyle !== 'string') throw Error('characterStyle.artStyle must be a string.');
    const art = obj.artStyle.trim();
    if (!isValidCharacterArtStyleId(art)) {
      throw Error(`Unknown characterStyle.artStyle "${art}".`);
    }
    out.artStyle = art;
  }
  return out;
}

export function registerCastStyles(api: ModApi): void {
  api.worldOption({
    id: CAST_STYLE_OPTION_ID,
    label: 'Cast style (default residents)',
    type: 'select',
    default: 'match-art',
    description: 'Default figure style for locals in this universe. Individual or visiting characters can still keep their own style.',
    options: [
      { value: 'match-art', label: 'Follow art style (default)' },
      { value: 'regular', label: 'Regular proportions' },
      { value: 'chibi-rounded', label: 'Chibi · Rounded' },
      { value: 'chibi-compact', label: 'Chibi · Compact' },
    ],
  });

  api.event<{ style: string | null }>({
    id: 'world.cast-style',
    reduce(world, d) {
      if (d.style === null || !d.style.trim() || d.style === 'match-art') {
        delete world.flags[CAST_STYLE_FLAG];
      } else {
        world.flags[CAST_STYLE_FLAG] = d.style.trim();
      }
    },
  });

  api.event<{ who: Id; style: CharacterStyleOverride | null }>({
    id: 'character.style.set',
    reduce(world, d) {
      const c = world.characters[d.who];
      if (!c) return;
      if (!d.style || (!d.style.figure && !d.style.artStyle)) {
        delete c.flags[CHARACTER_STYLE_FLAG];
      } else {
        c.flags[CHARACTER_STYLE_FLAG] = { ...d.style };
      }
    },
  });
}

export function worldCastStyleOf(game: Game | null | undefined): string {
  if (!game) return 'match-art';
  const flag = game.world.flags[CAST_STYLE_FLAG];
  if (typeof flag === 'string' && flag.trim()) return flag.trim();
  const opt = game.option(CAST_STYLE_OPTION_ID);
  return typeof opt === 'string' && opt.trim() ? opt.trim() : 'match-art';
}

export function setWorldCastStyle(game: Game, style: string | null): void {
  const next = style === null || !style.trim() || style.trim() === 'match-art' ? null : style.trim();
  if (next !== null && (next.length > 64 || !FIGURE_TOKEN_RE.test(next))) {
    throw Error(`Invalid cast style "${next}".`);
  }
  game.emit('world.cast-style', { style: next });
}

const savedOverride = new WeakMap<object, CharacterStyleOverride | null>();

export function characterStyleOf(game: Game | null | undefined, who: Id): CharacterStyleOverride | null {
  const raw = game?.world.characters[who]?.flags[CHARACTER_STYLE_FLAG];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!savedOverride.has(raw)) {
    try {
      const parsed = readCharacterStyle(raw);
      savedOverride.set(raw, parsed.figure || parsed.artStyle ? Object.freeze(parsed) : null);
    } catch {
      savedOverride.set(raw, null);
    }
  }
  return savedOverride.get(raw) ?? null;
}

export function setCharacterStyle(game: Game, who: Id, style: CharacterStyleOverride | null): void {
  if (!Object.hasOwn(game.world.characters, who)) throw Error('Choose an existing character.');
  if (style === null) {
    game.emit('character.style.set', { who, style: null });
    return;
  }
  const clean = readCharacterStyle(style);
  game.emit('character.style.set', { who, style: clean.figure || clean.artStyle ? clean : null });
}

function speciesIdOfChar(ch: Game['world']['characters'][string] | undefined): string | undefined {
  if (!ch) return undefined;
  if (typeof ch.flags.speciesModel === 'string' && ch.flags.speciesModel) return ch.flags.speciesModel;
  const vl = ch.flags.visualLook;
  if (vl && typeof vl === 'object' && !Array.isArray(vl)) {
    const sp = (vl as { speciesModel?: unknown }).speciesModel;
    if (typeof sp === 'string' && sp) return sp;
  }
  return undefined;
}

function hasExplicitTraditionOverride(game: Game, ch: Game['world']['characters'][string]): boolean {
  if (typeof ch.flags.scaleTradition === 'string' && ch.flags.scaleTradition) return true;
  if (!ch.homeId) return false;
  const raw = game.world.flags[SCALE_TRADITIONS_FLAG] as Partial<ScaleTraditionsState> | undefined;
  if (!raw || typeof raw !== 'object') return false;
  if (raw.buildings && Object.hasOwn(raw.buildings, ch.homeId)) return true;
  const distId = game.world.places[ch.homeId]?.district;
  if (distId && raw.districts && Object.hasOwn(raw.districts, distId)) return true;
  return false;
}

function resolveFigureToken(
  game: Game,
  token: string,
  fallbackRegular: CharacterDesign | null,
  artStyleId: string | null,
): ResolvedCharacterStyle | null {
  if (token === 'regular') {
    return { figure: 'regular', chibi3D: false, chibi2D: null, regular2D: fallbackRegular, artStyleId };
  }
  if (token === 'chibi-rounded' || token === 'rounded') {
    return { figure: 'chibi-rounded', chibi3D: true, chibi2D: FROZEN_CHIBI_ROUNDED, regular2D: fallbackRegular, artStyleId };
  }
  if (token === 'chibi-compact' || token === 'compact') {
    return { figure: 'chibi-compact', chibi3D: true, chibi2D: FROZEN_CHIBI_COMPACT, regular2D: fallbackRegular, artStyleId };
  }
  const chibiPreset = chibiPresetsOf(game.content).find((p) => p.id === token);
  if (chibiPreset) {
    return {
      figure: chibiPreset.id,
      chibi3D: true,
      chibi2D: frozenChibiPreset(chibiPreset.id, chibiPreset.label, chibiPreset.shape),
      regular2D: fallbackRegular,
      artStyleId,
    };
  }
  const designPreset = characterDesignsOf(game.content).find((p) => p.id === token);
  if (designPreset) {
    let regular2D: CharacterDesign | null = fallbackRegular;
    try {
      regular2D = readCharacterDesign({ ...designPreset, format: 'lifesim.character.v1' });
    } catch {
      // Keep fallback if a preset fails validation.
    }
    return { figure: designPreset.id, chibi3D: false, chibi2D: null, regular2D, artStyleId };
  }
  return null;
}

const MATCH_ART_DEFAULT: ResolvedCharacterStyle = Object.freeze({
  figure: 'match-art',
  chibi3D: null,
  chibi2D: null,
  regular2D: null,
  artStyleId: null,
});

/**
 * Resolve a character's effective figure style & per-character art/shading style override (zero RNG draws).
 * Precedence:
 *   1. Explicit `characterStyle.figure === 'regular'` (lets a regular visitor stay regular in a chibi world)
 *   2. Explicit per-character `chibi2D` design
 *   3. Explicit `characterStyle.figure` preset
 *   4. Explicit per-character `figure2D` regular design
 *   5. Explicit per-character / district / building scale tradition with `visualDefault === 'chibi'` (for humans)
 *   6. Universe `castStyle` option/flag (if not `'match-art'`)
 *   7. Homeworld scale tradition `visualDefault === 'chibi'` (for humans)
 *   8. `'match-art'` legacy default
 */
export function resolveCharacterStyle(game: Game | null | undefined, who: Id): ResolvedCharacterStyle {
  if (!game) return MATCH_ART_DEFAULT;
  const ch = game.world.characters[who];
  const override = characterStyleOf(game, who);
  const artStyleId = override?.artStyle ?? null;
  if (!ch) {
    return artStyleId ? { ...MATCH_ART_DEFAULT, artStyleId } : MATCH_ART_DEFAULT;
  }
  const explicitChibi = characterChibi(game, who);
  const explicitDesign = characterDesign(game, who);

  // 1. Explicit regular override beats world cast style & home enclave defaults.
  if (override?.figure === 'regular') {
    return { figure: 'regular', chibi3D: false, chibi2D: null, regular2D: explicitDesign, artStyleId };
  }
  // 2. Explicit 2D chibi design on the character.
  if (explicitChibi) {
    return { figure: 'chibi-custom', chibi3D: true, chibi2D: explicitChibi, regular2D: explicitDesign, artStyleId };
  }
  // 3. Explicit characterStyle.figure preset token.
  if (override?.figure) {
    const resolved = resolveFigureToken(game, override.figure, explicitDesign, artStyleId);
    if (resolved) return resolved;
  }
  // 4. Explicit regular 2D character design.
  if (explicitDesign) {
    return { figure: 'regular', chibi3D: false, chibi2D: null, regular2D: explicitDesign, artStyleId };
  }

  const sp = speciesIdOfChar(ch);
  const isHuman = !sp || sp === 'human';
  const castStyle = worldCastStyleOf(game);

  // 5. Explicit home enclave / building / character scale tradition (e.g., Chibi Quarter resident inside a Cosmopolitan world).
  if (isHuman && hasExplicitTraditionOverride(game, ch)) {
    const explicitTrad = typeof ch.flags.scaleTradition === 'string' && ch.flags.scaleTradition ? ch.flags.scaleTradition : undefined;
    const trad = explicitTrad ? scaleTraditionById(game.content, explicitTrad) : ch.homeId ? resolveBuildingTradition(game, ch.homeId) : null;
    if (trad?.visualDefault === 'chibi') {
      const token = castStyle === 'chibi-compact' ? 'chibi-compact' : 'chibi-rounded';
      const resolved = resolveFigureToken(game, token, null, artStyleId);
      if (resolved) return resolved;
    }
  }

  // 6. Universe castStyle default.
  if (castStyle !== 'match-art') {
    const resolved = resolveFigureToken(game, castStyle, null, artStyleId);
    if (resolved) return resolved;
  }

  // 7. World/home scale tradition visual default (e.g., Chibi world with castStyle === 'match-art').
  if (isHuman) {
    const homeTrad = ch.homeId ? resolveBuildingTradition(game, ch.homeId) : null;
    if (homeTrad?.visualDefault === 'chibi') {
      return { figure: 'chibi-rounded', chibi3D: true, chibi2D: FROZEN_CHIBI_ROUNDED, regular2D: null, artStyleId };
    }
  }

  return artStyleId ? { ...MATCH_ART_DEFAULT, artStyleId } : MATCH_ART_DEFAULT;
}
