// Visual identity bible: everything a picture or clip must agree on to look like the same life from one frame to the
// next: the art style, each person's stable look, the place and its light, plus deterministic seeds. Every AI image
// or video request (portraits, scenes, cutscenes) is compiled from it, so a character keeps one face, one palette and
// one style across portraits, cutscenes and video, and the same moment always gets the same seed.

import type { Game, Id } from '@lifesim/engine';
import {
  hash32,
  lookOf,
  keyOf,
  isArtStyleId,
  resolveArtStyle,
  type ArtStylePreset,
  type CharacterReference,
  type ImageRequest,
  type InitImageReference,
  type LoraReference,
  type PoseReference,
  type VideoRequest,
  type VisualRequestDirector,
} from '@lifesim/images';
import { environmentOf, identityAnatomyOf, summarizeCustomAnatomyContext } from '@lifesim/mod-core-life';
import { artStyleOf } from './art-style';
import { activeEditionAddon, isAdultHooksAllowed } from './edition';
import { characterPromptFromVisualSpec, visualSpecFromCharacter } from './procedural-art';

export interface VisualCharacterEntry {
  id: Id;
  name: string;
  /** Stable appearance tokens (hair, eyes, skin, build, outfit, accessories): the same in every request. */
  descriptor: string;
  /** Per-character seed: the same person keeps the same face where a backend uses the seed for identity. */
  seed: number;
  /** A raster picture of this person (an AI portrait), used as an identity reference where the backend can. */
  reference?: CharacterReference;
}

export interface VisualIdentityBible {
  version: 1;
  /** The art style AI requests use (the life's style, or an add-on's art direction mapped onto a preset). */
  style: Pick<ArtStylePreset, 'id' | 'label'> & { positive: string; negative: string; motion: string };
  /** Base seed for this life: everything else derives from it. */
  seed: number;
  characters: Record<Id, VisualCharacterEntry>;
  /** Where the player is now, for scene requests. */
  scene: { placeId?: Id; place: string; light: string; weather: string };
  /** Extra prompt tokens from an enabled edition add-on for adults (its `promptPresets`). */
  addon?: { positive?: string; negative?: string; motion?: string };
  loras: LoraReference[];
}

/** A 31-bit, stable seed from any parts (never Math.random): the same inputs always draw the same picture. */
export function stableSeed(...parts: (string | number | undefined)[]): number {
  return hash32(parts.map((p) => String(p ?? '')).join('|')) & 0x7fffffff;
}

const LIGHT: Record<string, string> = {
  dawn: 'soft dawn light',
  daylight: 'natural daylight',
  dusk: 'golden dusk light',
  night: 'evening lamplight',
};

const ALIAS_KEYS = ['aiArtStyle'];

/** An add-on's art direction for this person, mapped through its `artStyleAliases` onto a built-in preset id. */
function addonArtStyleId(game: Game): string | undefined {
  const addon = activeEditionAddon(game.player.age);
  const aliases = addon?.artStyleAliases;
  if (!addon || !aliases) return undefined;
  const custom = identityAnatomyOf(game, game.player.id).customAnatomy ?? {};
  for (const [k, v] of Object.entries(custom)) {
    if (!ALIAS_KEYS.some((a) => k === a || k.endsWith(`:${a}`))) continue;
    const target = typeof v === 'string' ? aliases[v] : undefined;
    if (target) return target;
  }
  return undefined;
}

function characterEntry(game: Game, id: Id, base: number): VisualCharacterEntry | undefined {
  const c = game.world.characters[id];
  if (!c) return undefined;
  const spec = visualSpecFromCharacter(c);
  const who = c.pronouns === 'she' ? 'woman' : c.pronouns === 'he' ? 'man' : 'person';
  const note = typeof c.flags.appearanceNote === 'string' ? c.flags.appearanceNote.trim().slice(0, 120) : '';
  const worn = (c.flags.worn ?? (c.flags.wardrobe as { worn?: Record<string, string> } | undefined)?.worn ?? {}) as Record<string, string>;
  const registry = game.content.customRegistry<{ id: string; wear: string }>('garments');
  const outfit = Object.values(worn)
    .map((item) => registry?.get(item)?.wear)
    .filter(Boolean)
    .join(', ');
  const additions = summarizeCustomAnatomyContext(game, id, { includeAdult: isAdultHooksAllowed(c.age), channel: 'visual' });
  const portrait =
    typeof c.flags.customPortrait === 'string' && c.flags.customPortrait.startsWith('data:image/') ? c.flags.customPortrait : undefined;
  return {
    id,
    name: c.name,
    descriptor: `${c.name}, ${c.age}-year-old ${who}, ${characterPromptFromVisualSpec(spec)}${note ? `, ${note}` : ''}${outfit ? `, wearing ${outfit}` : ''}${additions ? `, ${additions}` : ''}`,
    seed: stableSeed(base, 'character', id),
    ...(portrait ? { reference: { image: portrait, weight: 0.6 } } : {}),
  };
}

/** The bible for this life right now: the player, `cast`, and whoever shares the player's place. Pure. */
export function visualBibleOf(game: Game, cast: readonly Id[] = [], includeNearby = true): VisualIdentityBible {
  const life = artStyleOf(game);
  const aliased = addonArtStyleId(game);
  const style = aliased && isArtStyleId(aliased) ? resolveArtStyle(aliased) : life;
  const seed = stableSeed('lifesim', game.world.seed, game.world.playerId);
  const here = game.player.location;
  const ids = new Set<Id>(
    includeNearby
      ? [
          game.player.id,
          ...cast,
          ...Object.values(game.world.characters)
            .filter((c) => c.location === here)
            .map((c) => c.id),
        ]
      : cast,
  );
  const characters: Record<Id, VisualCharacterEntry> = {};
  for (const id of ids) {
    const e = characterEntry(game, id, seed);
    if (e) characters[id] = e;
  }
  const env = environmentOf(game, game.player.id);
  const place = here ? game.world.places[here] : undefined;
  const addon = activeEditionAddon(game.player.age);
  const presets = addon?.promptPolicy === 'relaxed' ? addon.promptPresets : undefined;
  return {
    version: 1,
    style: {
      id: style.id,
      label: style.label,
      positive: [
        style.ai.positive,
        typeof game.world.flags.styleOverride === 'string' ? game.world.flags.styleOverride.trim().slice(0, 160) : '',
        game.content.customRegistry<{ id: string; palette: string }>('art-bibles')?.all()[0]?.palette,
      ]
        .filter(Boolean)
        .join(', '),
      negative: style.ai.negative,
      motion: style.ai.motion,
    },
    seed,
    characters,
    scene: {
      ...(place ? { placeId: place.id } : {}),
      place: place?.name ?? 'town',
      light: LIGHT[env.light] ?? 'natural light',
      weather: env.weatherLabel,
    },
    ...(presets
      ? {
          addon: {
            ...(presets.recommendedPromptTags ? { positive: presets.recommendedPromptTags } : {}),
            ...(presets.negativeSafetyGuard ? { negative: presets.negativeSafetyGuard } : {}),
            ...(presets.videoStyleNote ? { motion: presets.videoStyleNote } : {}),
          },
        }
      : {}),
    loras: String(game.content.settings('scenes').loras ?? '')
      .split(/[\n,]/)
      .map((name) => name.trim())
      .filter(Boolean)
      .map((name) => ({ name })),
  };
}

export interface VisualRequestSpec {
  kind: 'portrait' | 'scene' | 'cutscene' | 'map';
  /** What happens in the frame ("laughing over coffee"); composition only, no style words. */
  action?: string;
  /** Who is in the frame (player first by default for portraits and cutscenes). */
  cast?: readonly Id[];
  /** Distinguishes frames of one sequence (a beat id); part of the seed. */
  beat?: string;
  /** A stable id of the sequence (a cutscene template); part of the seed. */
  sequence?: string;
  pose?: PoseReference;
  init?: InitImageReference;
  width?: number;
  height?: number;
  /** Prompt safety negatives the caller must always keep (age and content guards). */
  baseNegative?: string;
}

export type CompiledVisualRequest = ImageRequest & { motion: string; styleId: string };

const SIZE: Record<VisualRequestSpec['kind'], [number, number]> = {
  portrait: [512, 640],
  scene: [768, 448],
  cutscene: [768, 448],
  map: [768, 768],
};

const join = (...parts: (string | undefined)[]) =>
  parts
    .map((p) => p?.trim())
    .filter(Boolean)
    .join(', ');

/**
 * One image request from the bible: composition, then the cast's stable descriptors, then the place and light, then
 * the style tokens. The seed comes from the life, the sequence, the beat and the cast, never from chance; the first
 * cast member's reference picture (if any) keeps their identity; pose and map ControlNets pass through.
 */
export function compileVisualRequest(bible: VisualIdentityBible, spec: VisualRequestSpec): CompiledVisualRequest {
  const cast = (spec.cast !== undefined ? spec.cast : spec.kind === 'map' ? [] : [Object.keys(bible.characters)[0]!]).filter(
    (id) => bible.characters[id],
  );
  const people = cast.map((id) => bible.characters[id]!.descriptor);
  const subject =
    spec.kind === 'portrait' ? 'head-and-shoulders portrait' : spec.kind === 'map' ? 'top-down illustrated map' : 'cinematic wide frame';
  const prompt = join(
    subject,
    spec.action,
    people.length ? people.join('; ') : undefined,
    spec.kind === 'portrait' || !bible.scene.place ? undefined : `at ${bible.scene.place}`,
    spec.kind === 'map' ? undefined : bible.scene.light,
    bible.style.positive,
    bible.addon?.positive,
  );
  const negative = join(spec.baseNegative, bible.style.negative, bible.addon?.negative);
  const seed = stableSeed(
    bible.seed,
    spec.kind,
    spec.kind === 'portrait' ? '' : bible.scene.placeId,
    spec.sequence,
    spec.beat,
    ...cast.map((id) => bible.characters[id]!.seed),
  );
  const [w, h] = SIZE[spec.kind];
  const ref = cast.length ? bible.characters[cast[0]!]?.reference : undefined;
  const request = {
    key: '',
    prompt,
    negative,
    seed,
    width: spec.width ?? w,
    height: spec.height ?? h,
    ...(spec.pose ? { pose: spec.pose } : {}),
    ...(spec.init ? { init: spec.init } : {}),
    ...(ref ? { characterRef: ref } : {}),
    ...(bible.loras.length ? { loras: bible.loras } : {}),
    motion: join(bible.style.motion, bible.addon?.motion),
    styleId: bible.style.id,
  };
  request.key = keyOf('visual:' + spec.kind, [lookOf(request), request.width, request.height]);
  return request;
}

/** A video request matching a compiled image (same prompt, seed and style motion), optionally starting from it. */
export function compileVideoRequest(
  img: CompiledVisualRequest,
  opts: { startImage?: string; seconds?: number; uncensored?: boolean } = {},
): VideoRequest {
  return {
    key: keyOf('video', [img.key, img.motion, opts.seconds ?? 4, opts.startImage ? hash32(opts.startImage) : 0, opts.uncensored ?? false]),
    prompt: join(img.prompt, img.motion),
    negativePrompt: img.negative,
    seed: img.seed,
    seconds: opts.seconds ?? 4,
    width: 640,
    height: 368,
    ...(opts.startImage ? { startImage: opts.startImage } : {}),
    ...(opts.uncensored ? { uncensored: true } : {}),
  };
}

export const visualRequestDirector: VisualRequestDirector<Game> = {
  id: 'bible',
  compile(game, req, source, subject) {
    const bible = visualBibleOf(game, subject.cast, false);
    if (!subject.cast.includes(game.world.playerId)) {
      bible.seed = stableSeed('world-art', game.content.scenarios.ownerOf(game.world.scenario) ?? game.world.scenario);
      for (const actor of Object.values(bible.characters)) actor.seed = stableSeed(bible.seed, 'character', actor.id);
    }
    // A prepared image may show a remote place at another hour. Its composition already specifies the light.
    bible.scene = { ...bible.scene, place: subject.place ?? '', placeId: subject.placeId, light: '' };
    const compiled = compileVisualRequest(bible, {
      kind: subject.kind,
      action: req.prompt,
      baseNegative: req.negative,
      cast: subject.cast,
      sequence: subject.sequence,
      width: req.width,
      height: req.height,
    });
    const out = { ...req, ...compiled, style: req.style, previous: req.previous };
    out.key = keyOf(subject.kind === 'portrait' ? 'p' : 's', [source, lookOf(out), out.width, out.height]);
    return out;
  },
};
