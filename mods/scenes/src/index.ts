// Scene pictures (T-806): an optional mod that shows a picture of the place you're in, drawn by a local ComfyUI
// server in the world's art bible style, varied by time of day and weather, and kept so each is drawn once.
// Nothing here touches the world: pictures and the player's picture choices live with the saves' storage, not in
// the event log.
import { weatherOver } from '@lifesim/mod-core-life';
import {
  minuteOfDay,
  SLOTS,
  type ArtDef,
  type ArtItem,
  type Backdrop,
  type BackdropMenuItem,
  type Game,
  type Id,
  type ModDefinition,
  type Place,
} from '@lifesim/engine';
import {
  artStyleFromWorldFlag,
  ComfySource,
  hash32,
  keyOf,
  managedStore,
  OpenAIImageSource,
  SdApiSource,
  type ImageRequest,
  type VisualRequestDirector,
  type ImageSource,
} from '@lifesim/images';
import { bandAt, momentPrompt, PLAIN_BIBLE, scenePrompt, skyOf, type ArtBible, type Band, type Sky } from './bible';
import { indoorPainting, painting } from './paint';

export * from './bible';
export { indoorPainting, painting } from './paint';

/** Shared by every loaded world: the same picture is drawn once. */
export const sceneStore = managedStore();

const BANDS: Band[] = ['morning', 'day', 'evening', 'night'];
const SKIES: Sky[] = ['clear', 'grey', 'wet'];
const QUALITY = {
  turbo: { steps: 8, cfg: 2, sampler: 'dpmpp_sde', scheduler: 'karras', sdapi: 'Euler a' },
  standard: { steps: 28, cfg: 6, sampler: 'dpmpp_2m', scheduler: 'karras', sdapi: 'DPM++ 2M Karras' },
} as const;
const SIZES = { fast: [896, 576], sharp: [1216, 832] } as const;

/** The player's picture choices for one world, kept with the pictures. */
interface Prefs {
  /** Which drawing of a place ("Draw another" counts up). */
  variant: Record<Id, number>;
  /** Places with the player's own picture. */
  own: Record<Id, true>;
  /** The picture whose style every new picture copies (a key in the store). */
  style?: string;
  /** One picture drawn again (T-1504): "place|band|sky" → how many times. */
  redo?: Record<string, number>;
}

const prefsByWorld = new Map<string, { prefs: Prefs; from: unknown }>();
const loading = new Set<string>();
const listeners = new Set<() => void>();
const ping = () => listeners.forEach((fn) => fn());
sceneStore.onChange(ping);

function prefsFor(world: string): Prefs | undefined {
  const have = prefsByWorld.get(world);
  const storage = sceneStore.storage;
  if (have && have.from === storage) return have.prefs;
  if (!storage) {
    // Nowhere to keep them yet (tests, or before the app has said): in memory only.
    const prefs = have?.prefs ?? { variant: {}, own: {} };
    prefsByWorld.set(world, { prefs, from: storage });
    return prefs;
  }
  if (!loading.has(world)) {
    loading.add(world);
    void storage
      .get(`prefs:${world}`)
      .catch(() => undefined)
      .then((raw) => {
        let prefs: Prefs = { variant: {}, own: {} };
        try {
          if (raw) prefs = { variant: {}, own: {}, ...(JSON.parse(raw) as Partial<Prefs>) };
        } catch {
          // Unreadable: start again.
        }
        prefsByWorld.set(world, { prefs, from: storage });
        loading.delete(world);
        ping();
      });
  }
  return undefined;
}

async function savePrefs(world: string, prefs: Prefs): Promise<void> {
  prefsByWorld.set(world, { prefs, from: sceneStore.storage });
  await sceneStore.storage?.put(`prefs:${world}`, JSON.stringify(prefs));
  ping();
}

const ownKey = (world: string, place: Id) => `own:${world}:${place}`;

export interface SceneOptions {
  source: ImageSource | undefined;
  width: number;
  height: number;
  /** Vary by weather too, or by time of day only. */
  weather: boolean;
  style: string;
  avoid: string;
  match: number;
}

/** The world's art bible: the setting's own, or a plain one. */
/**
 * A life that chose its own art style (world.flags.artStyle) draws its scenes in it, so places match the characters
 * and cutscenes. Without one, the world's art bible (or the player's style setting) decides, as before, so art packs
 * and pictures already made still fit.
 */
function lifeStyleWords(game: Game, setting: string): string {
  if (setting.trim() || game.world.flags.artStyle === undefined) return setting;
  return artStyleFromWorldFlag(game.world.flags.artStyle).ai.positive;
}

function lifeAvoidWords(game: Game, setting: string): string {
  if (game.world.flags.artStyle === undefined) return setting;
  return [setting.trim(), artStyleFromWorldFlag(game.world.flags.artStyle).ai.negative].filter(Boolean).join(', ');
}

export function bibleOf(game: Game): ArtBible {
  return game.content.customRegistry<ArtBible>('art-bibles')?.all()[0] ?? PLAIN_BIBLE;
}

/** Everything that decides how `place` looks right now. */
export function moment(game: Game, _place: Id, weather: boolean): { band: Band; sky: Sky } {
  const w = weatherOver(game.world) as { id?: string } | undefined;
  return { band: bandAt(minuteOfDay(game.world.time)), sky: weather ? skyOf(w?.id) : 'grey' };
}

/** The picture to draw for `place` at a moment, in a variant (a seed per place and variant: same composition all day). */
export function sceneRequest(
  game: Game,
  place: Place,
  band: Band,
  sky: Sky,
  variant: number,
  o: SceneOptions,
  styleRef?: { key: string; image: string },
  redo = 0,
): ImageRequest {
  const bible = bibleOf(game);
  const view = { viewpoint: place.viewpoint, kind: place.kind, description: place.description, district: game.world.districts[place.district]?.name };
  const { prompt, negative } = scenePrompt(bible, view, band, sky, lifeStyleWords(game, o.style), lifeAvoidWords(game, o.avoid));
  const seed = hash32(`scene|${place.id}|${variant}${redo ? `|redo${redo}` : ''}`);
  const style = styleRef ? { image: styleRef.image, weight: o.match } : undefined;
  const key = keyOf('s', [o.source?.id ?? '', prompt, negative, seed, o.width, o.height, styleRef?.key ?? '', style?.weight ?? 0]);
  const previous =
    place.viewpoint && place.viewpoint !== 'exterior'
      ? sceneRequest(game, { ...place, viewpoint: undefined }, band, sky, variant, o, styleRef, redo)
      : undefined;
  const req = { previous, key, prompt, negative, seed, width: o.width, height: o.height, style };
  const director = game.content.customRegistry<VisualRequestDirector<Game>>('visual-requests')?.get('bible');
  return (
    director?.compile(game, req, o.source?.id ?? '', { kind: 'scene', cast: [], place: place.name, placeId: place.id, sequence: String(seed) }) ?? req
  );
}

function playerAppearanceSuffix(game: Game): string {
  const me = game.player;
  const look = (me.flags.visualLook ?? undefined) as Record<string, string | undefined> | undefined;
  const note = typeof me.flags.appearanceNote === 'string' ? me.flags.appearanceNote.trim() : '';
  if (!look && !note) return '';
  const parts: string[] = [];
  if (look) {
    if (look.bodyPreset && look.bodyPreset !== 'average') parts.push(`${look.bodyPreset} build`);
    if (look.hairColor || look.hairStyle) {
      parts.push([look.hairColor, look.hairStyle, 'hair'].filter(Boolean).join(' '));
    }
    if (look.topStyle || look.outfitColor) {
      parts.push(`wearing ${[look.outfitColor, look.topStyle ?? 'top'].filter(Boolean).join(' ')}`);
    }
    if (look.bottomStyle && look.topStyle !== 'dress') {
      parts.push([look.bottomColor, look.bottomStyle].filter(Boolean).join(' '));
    }
    if (look.glasses && look.glasses !== 'none') parts.push(`${look.glasses} glasses`);
  }
  if (note) parts.push(note.slice(0, 120));
  return parts.length ? `, featuring protagonist (${parts.join(', ')})` : '';
}

/** The picture of a story's moment (T-1605) at a time of day. */
export function momentRequest(
  game: Game,
  what: string,
  band: Band,
  o: SceneOptions,
  styleRef?: { key: string; image: string },
  identity = '',
): ImageRequest {
  const suffix = playerAppearanceSuffix(game);
  const base = momentPrompt(bibleOf(game), what, band, lifeStyleWords(game, o.style), lifeAvoidWords(game, o.avoid), !!suffix);
  const prompt = suffix ? `${base.prompt}${suffix}` : base.prompt;
  const negative = base.negative;
  const seed = hash32(`moment|${what}` + (identity ? '|' + identity : ''));
  const style = styleRef ? { image: styleRef.image, weight: o.match } : undefined;
  const key = keyOf('s', [o.source?.id ?? '', prompt, negative, seed, o.width, o.height, styleRef?.key ?? '', style?.weight ?? 0]);
  const req = { key, prompt, negative, seed, width: o.width, height: o.height, style };
  const director = game.content.customRegistry<VisualRequestDirector<Game>>('visual-requests')?.get('bible');
  return director?.compile(game, req, o.source?.id ?? '', { kind: 'scene', cast: suffix ? [game.player.id] : [], sequence: String(seed) }) ?? req;
}
/** The story open now, if it has a picture to show (the story mod keeps it in world.flags.story). */
const storyMoment = (game: Game) => {
  const s = game.world.flags.story as { picture?: string; title?: string; pictureIdentity?: string } | undefined;
  return s?.picture ? { what: s.picture, title: s.title ?? '', identity: s.pictureIdentity } : null;
};
/** Every moment this save has seen, with its time of day (story starts survive compaction). */
function seenMoments(game: Game): { what: string; title: string; band: Band; identity?: string }[] {
  const out = new Map<string, { what: string; title: string; band: Band; identity?: string }>();
  for (const e of game.log) {
    if (e.type !== 'story.start' || typeof e.data.picture !== 'string') continue;
    const band = bandAt(minuteOfDay(e.t));
    const identity = typeof e.data.pictureIdentity === 'string' ? e.data.pictureIdentity : undefined;
    out.set(JSON.stringify([e.data.picture, band, identity]), { identity, what: e.data.picture, title: String(e.data.title ?? ''), band });
  }
  return [...out.values()];
}

const momentKey = (place: Id, band: Band, sky: Sky) => `${place}|${band}|${sky}`;
const SKY_WORDS: Record<Sky, string> = { clear: 'clear', grey: 'grey', wet: 'rain' };

/** Places worth a picture: public ones the player can go to, and wherever the player is. */
function placesToPrepare(game: Game): Place[] {
  return Object.values(game.world.places).filter((p) => (p.public && !p.hidden) || p.id === game.player.location);
}

export function sceneBackdrop(o: SceneOptions, why?: string) {
  const world = (game: Game) => bibleOf(game).id;

  /** Found among stored pictures, or drawn if there's a server (first in line: you're there now). */
  const want = (req: ImageRequest, first: boolean) => sceneStore.want(req, o.source, first);

  /** The style picture, once it's loaded (undefined: none set, or still loading). */
  function styleRef(prefs: Prefs): { key: string; image: string } | 'loading' | undefined {
    if (!prefs.style) return undefined;
    const image = sceneStore.get(prefs.style);
    if (image) return { key: prefs.style, image };
    void sceneStore.load(prefs.style);
    return 'loading';
  }

  /** What is shown for `place` now, and the key it's stored under (if it's a real picture). */
  function current(game: Game, placeId: Id): { shown: Backdrop; key?: string; prefs?: Prefs } {
    const place = game.world.places[placeId];
    const { band, sky } = moment(game, placeId, o.weather);
    const painted = (note?: string): { shown: Backdrop } => ({
      shown: {
        url:
          place?.viewpoint === 'interior'
            ? indoorPainting(place.tags.includes('cottage') ? 'cottage' : place.kind, band, sky, artStyleFromWorldFlag(game.world.flags.artStyle))
            : painting(placeId, band, sky, place?.kind, artStyleFromWorldFlag(game.world.flags.artStyle)),
        note,
      },
    });
    if (!place) return painted();
    const prefs = prefsFor(world(game));
    if (!prefs) return painted();
    if (prefs.own[placeId]) {
      const key = ownKey(world(game), placeId);
      const own = sceneStore.get(key);
      if (own) return { shown: { url: own, note: 'Your own picture' }, key, prefs };
      void sceneStore.load(key);
      return { ...painted(), prefs };
    }
    // A story with a picture of its own is open (T-1605): its moment, found at once (stored, or from an art pack) or
    // drawn; the place's picture until it is ready.
    const m = placeId === game.player.location ? storyMoment(game) : null;
    if (m) {
      const ref = styleRef(prefs);
      if (ref !== 'loading') {
        const req = momentRequest(game, m.what, band, o, ref, m.identity);
        const url = sceneStore.get(req.key);
        if (url) return { shown: { url, alt: `Picture: ${m.title}` }, key: req.key, prefs };
        want(req, true);
      }
    }
    const ref = styleRef(prefs);
    if (ref === 'loading') return { ...painted(), prefs };
    const req = sceneRequest(game, place, band, sky, prefs.variant[placeId] ?? 0, o, ref, prefs.redo?.[momentKey(placeId, band, sky)]);
    const url = sceneStore.get(req.key);
    if (url) return { shown: { url }, key: req.key, prefs };
    want(req, true);
    // No server: a picture made before (an art pack, another save) still shows once found; else painted.
    if (!o.source) return { ...painted(why), prefs };
    const st = sceneStore.status();
    const note = st.lastError && !sceneStore.pending(req.key) ? `No picture yet: ${st.lastError}` : 'Drawing this picture…';
    return { ...painted(note), prefs };
  }

  return {
    id: 'scenes.picture',
    src: (game: Game, place: Id) => current(game, place).shown,
    menu(game: Game, place: Id): BackdropMenuItem[] {
      const { key, prefs } = current(game, place);
      if (!prefs) return [];
      const items: BackdropMenuItem[] = [];
      if (prefs.own[place]) items.push({ id: 'drawn', label: 'Back to drawn pictures' });
      else if (o.source) {
        items.push({ id: 'another', label: 'Draw another' });
        if ((prefs.variant[place] ?? 0) > 0) items.push({ id: 'previous', label: 'Previous picture' });
      }
      items.push({ id: 'own', label: prefs.own[place] ? 'Use a different picture of my own…' : 'Use my own picture…', file: true });
      if (o.source?.styles && key && prefs.style !== key) items.push({ id: 'style', label: 'Draw every place in this picture’s style' });
      if (prefs.style) items.push({ id: 'nostyle', label: 'Stop copying a picture’s style' });
      if (o.source) {
        const waiting = sceneStore.status().waiting;
        items.push(
          waiting > 1 ? { id: 'stop', label: `Stop preparing (${waiting} waiting)` } : { id: 'prepare', label: 'Prepare pictures of every place' },
        );
        items.push({
          id: 'clear',
          label: 'Clear drawn pictures',
          confirm: 'Delete every drawn picture of this world? They are drawn again as you visit places. Your own pictures stay.',
        });
      }
      return items;
    },
    async choose(game: Game, place: Id, item: string, file?: string): Promise<void> {
      const w = world(game);
      const prefs = prefsFor(w);
      if (!prefs) throw new Error('Pictures are still loading. Try again in a moment.');
      const next: Prefs = { variant: { ...prefs.variant }, own: { ...prefs.own }, style: prefs.style, redo: prefs.redo };
      switch (item) {
        case 'another':
          next.variant[place] = (prefs.variant[place] ?? 0) + 1;
          break;
        case 'previous':
          next.variant[place] = Math.max(0, (prefs.variant[place] ?? 0) - 1);
          break;
        case 'own': {
          if (!file || !/^data:image\/(png|jpeg|webp|gif);base64,/.test(file)) throw new Error('That file isn’t a picture.');
          await sceneStore.put(ownKey(w, place), file);
          next.own[place] = true;
          break;
        }
        case 'drawn': {
          delete next.own[place];
          const key = ownKey(w, place);
          if (next.style !== key) {
            await sceneStore.storage?.del?.([key]);
            sceneStore.forget([key]);
          }
          break;
        }
        case 'style': {
          const { key } = current(game, place);
          if (!key) throw new Error('There’s no picture here yet to copy.');
          next.style = key;
          break;
        }
        case 'nostyle':
          delete next.style;
          break;
        case 'prepare': {
          if (!o.source) throw new Error('No picture server is set up.');
          const now = moment(game, place, o.weather);
          const skies = o.weather ? [now.sky, ...SKIES.filter((s) => s !== now.sky)] : ['grey' as const];
          const bands = [now.band, ...BANDS.filter((b) => b !== now.band)];
          const ref = styleRef(prefs);
          if (ref === 'loading') throw new Error('The style picture is still loading. Try again in a moment.');
          // Every place as it looks right now first, then the other times of day and weathers.
          const places = placesToPrepare(game).filter((p) => !prefs.own[p.id]);
          const all = skies.flatMap((sky) =>
            bands.flatMap((band) =>
              places.map((p) => sceneRequest(game, p, band, sky, prefs.variant[p.id] ?? 0, o, ref, prefs.redo?.[momentKey(p.id, band, sky)])),
            ),
          );
          // Looked for together and queued in order, or whatever is quickest to look for would be drawn first.
          const have = await Promise.all(all.map((req) => sceneStore.find(req)));
          for (const [i, req] of all.entries()) if (!have[i]) sceneStore.request(req, o.source);
          return;
        }
        case 'stop':
          sceneStore.cancel();
          return;
        case 'clear': {
          const storage = sceneStore.storage;
          const keys = ((await storage?.keys?.('s')) ?? []).filter((k) => k !== prefs.style);
          sceneStore.cancel();
          await storage?.del?.(keys);
          sceneStore.forget(storage?.keys ? keys : undefined);
          return;
        }
        default:
          throw new Error(`Unknown picture choice "${item}".`);
      }
      await savePrefs(w, next);
    },
    onChange(fn: () => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

/**
 * Every picture of every place worth one (T-1501): 4 times of day × 3 skies (or 4 times without weather), skipping
 * places with the player's own picture. Requests match what the scene shows, so a picture made ahead is the one used.
 */
export function sceneArt(o: SceneOptions): ArtDef {
  const world = (game: Game) => bibleOf(game).id;
  /** A listed key's place and moment, for redo. */
  const momentOf = new Map<string, string>();
  const list = (game: Game): ArtItem[] => {
    const prefs = prefsFor(world(game)) ?? { variant: {}, own: {} };
    const ref = prefs.style ? sceneStore.get(prefs.style) : undefined;
    const style = prefs.style && ref ? { key: prefs.style, image: ref } : undefined;
    const skies: Sky[] = o.weather ? SKIES : ['grey'];
    const out: ArtItem[] = [];
    momentOf.clear();
    for (const p of placesToPrepare(game)) {
      if (prefs.own[p.id]) continue;
      for (const band of BANDS)
        for (const sky of skies) {
          const request = sceneRequest(game, p, band, sky, prefs.variant[p.id] ?? 0, o, style, prefs.redo?.[momentKey(p.id, band, sky)]);
          momentOf.set(request.key, momentKey(p.id, band, sky));
          out.push({
            ...(request.previous ? { previousRequest: request.previous } : {}),
            key: request.key,
            kind: 'place',
            subject: p.id,
            label: p.name,
            note: o.weather ? `${band}, ${SKY_WORDS[sky]}` : band,
            request,
          });
        }
    }
    // Moments this save has seen (T-1605), at the time of day they happened.
    for (const m of seenMoments(game)) {
      const request = momentRequest(game, m.what, m.band, o, style, m.identity);
      out.push({ key: request.key, kind: 'moment', subject: m.what, label: m.title, note: m.band, request });
    }
    return out;
  };
  return {
    id: 'scenes.art',
    list,
    seenNow(game) {
      const here = game.player.location;
      const { band, sky } = moment(game, here, o.weather);
      return list(game)
        .filter((i) => i.subject === here && i.note === (o.weather ? `${band}, ${SKY_WORDS[sky]}` : band))
        .map((i) => i.key);
    },
    put: (item, url) => sceneStore.put(item.key, url, item.request as ImageRequest),
    keep: (look, url) => sceneStore.keep(look, url),
    remember: (items) => sceneStore.rememberLooks(items.map((i) => i.request as ImageRequest)),
    url: (key) => sceneStore.get(key),
    find: (item) => sceneStore.find(item.request as ImageRequest),
    queue(items, first) {
      if (!o.source) return;
      for (const i of first ? [...items].reverse() : items) sceneStore.request(i.request as ImageRequest, o.source, first);
    },
    async redo(game, key) {
      const w = world(game);
      const prefs = prefsFor(w);
      const item = list(game).find((i) => i.key === key);
      if (!prefs || !item) throw new Error('That picture isn’t in this world’s list.');
      const mk = momentOf.get(key)!;
      await savePrefs(w, { ...prefs, redo: { ...prefs.redo, [mk]: (prefs.redo?.[mk] ?? 0) + 1 } });
    },
    pause: (paused) => sceneStore.pause(paused),
    status: () => ({ ...sceneStore.status(), canDraw: !!o.source }),
    idle: () => sceneStore.idle(),
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export const scenes: ModDefinition = {
  id: 'scenes',
  name: 'Scene pictures',
  version: '0.1.0',
  description: 'A picture of the place you are in, drawn by a local ComfyUI server in the world’s art style (or painted placeholders).',
  requires: { 'core-life': '^0.3.0' },
  tags: ['images', 'optional'],
  settings: [
    {
      id: 'source',
      label: 'Pictures from',
      type: 'select',
      default: 'comfyui',
      options: [
        { value: 'comfyui', label: 'ComfyUI (local server)' },
        { value: 'sdapi', label: 'KoboldCpp, Forge or A1111 (sdapi)' },
        { value: 'openai', label: 'OpenAI-compatible Images API (/v1/images/generations)' },
        { value: 'painted', label: 'Painted placeholders (no server)' },
      ],
    },
    {
      id: 'endpoint',
      label: 'Picture server address',
      type: 'url',
      default: 'http://127.0.0.1:8188',
      description: 'ComfyUI usually runs at http://127.0.0.1:8188, KoboldCpp at http://127.0.0.1:5001, Forge and A1111 at http://127.0.0.1:7860.',
    },
    { id: 'controlNetPoseModel', label: 'Pose ControlNet model', type: 'string', default: '', maxLength: 200 },
    { id: 'controlNetMapModel', label: 'Map ControlNet model', type: 'string', default: '', maxLength: 200 },
    { id: 'loras', label: 'LoRA model filenames (one per line)', type: 'string', default: '', maxLength: 2000 },
    {
      id: 'checkpoint',
      label: 'Checkpoint / Model',
      type: 'string',
      default: '',
      placeholder: 'a file name from ComfyUI/models/checkpoints or OpenAI model id',
      description:
        'Image checkpoint for ComfyUI (e.g. an Apache-2.0 FLUX.1-schnell or Z-Image checkpoint) or model id for OpenAI-compatible image servers.',
      maxLength: 200,
    },
    {
      id: 'apiKey',
      label: 'Image API key (optional)',
      type: 'secret',
      default: '',
      placeholder: 'leave blank for local servers',
      description: 'Only needed for cloud OpenAI-compatible image APIs. Stays in this browser.',
      maxLength: 200,
    },
    {
      id: 'quality',
      label: 'Model type',
      type: 'select',
      default: 'turbo',
      options: [
        { value: 'turbo', label: 'Turbo or Lightning (8 steps, fast)' },
        { value: 'standard', label: 'Standard (28 steps)' },
      ],
    },
    {
      id: 'size',
      label: 'Picture size',
      type: 'select',
      default: 'fast',
      options: [
        { value: 'fast', label: '896 × 576 (faster)' },
        { value: 'sharp', label: '1216 × 832 (sharper)' },
      ],
    },
    {
      id: 'variety',
      label: 'A picture for each',
      type: 'select',
      default: 'weather',
      options: [
        { value: 'weather', label: 'Time of day and weather (12 per place)' },
        { value: 'time', label: 'Time of day (4 per place)' },
      ],
    },
    {
      id: 'style',
      label: 'Your own style',
      type: 'string',
      default: '',
      placeholder: 'empty: the world’s art bible',
      description: 'Replaces the world’s style line, e.g. “watercolour illustration, soft paper texture”.',
      maxLength: 400,
    },
    { id: 'avoid', label: 'Never draw', type: 'string', default: '', placeholder: 'e.g. cars, snow', maxLength: 300 },
    { id: 'match', label: 'How closely to copy a style picture', type: 'number', default: 0.6, min: 0.1, max: 1 },
  ],
  setup(api) {
    api.defineRegistry<ArtBible>('art-bibles');
    const kind = api.setting<string>('source');
    const checkpoint = api.setting<string>('checkpoint').trim();
    const endpoint = api.setting<string>('endpoint');
    const apiKey = api.setting<string>('apiKey').trim();
    const q = QUALITY[api.setting<string>('quality') as keyof typeof QUALITY] ?? QUALITY.turbo;
    const [width, height] = SIZES[api.setting<string>('size') as keyof typeof SIZES] ?? SIZES.fast;
    let source: ImageSource | undefined;
    let why: string | undefined;
    if (kind === 'comfyui' && !checkpoint) why = 'No checkpoint set yet (Mods → Scene pictures → Checkpoint).';
    else if (kind === 'comfyui')
      source = new ComfySource({
        endpoint,
        checkpoint,
        ...q,
        controlNetPoseModel: api.setting<string>('controlNetPoseModel'),
        controlNetMapModel: api.setting<string>('controlNetMapModel'),
        client: 'lifesim-scenes',
        timeoutMs: 15 * 60_000,
      });
    else if (kind === 'sdapi') source = new SdApiSource({ endpoint, steps: q.steps, cfg: q.cfg, sampler: q.sdapi });
    else if (kind === 'openai') source = new OpenAIImageSource({ endpoint, model: checkpoint || undefined, apiKey: apiKey || undefined });
    const opts: SceneOptions = {
      source,
      width,
      height,
      weather: api.setting<string>('variety') !== 'time',
      style: api.setting<string>('style'),
      avoid: api.setting<string>('avoid'),
      match: api.setting<number>('match'),
    };
    api.backdrop(sceneBackdrop(opts, why));
    api.art(sceneArt(opts));

    api.panel({
      id: 'scenes.status',
      slot: SLOTS.settings,
      order: 91,
      render(game) {
        const st = sceneStore.status();
        const bible = bibleOf(game);
        const world = game.content.mods.find((m) => m.id === bible.id)?.name;
        const lines: { text: string; tone?: 'bad' }[] = [];
        lines.push({ text: world ? `Art bible: ${world}’s.` : 'Art bible: a plain one (this world has none).' });
        if (opts.style.trim()) lines.push({ text: `Your own style: ${opts.style.trim()}` });
        if (why) lines.push({ text: `${why} Showing painted pictures.` });
        else if (!source) lines.push({ text: 'Painted placeholders.' });
        else {
          lines.push({ text: kind === 'sdapi' ? `From the picture server at ${endpoint}.` : `From ComfyUI at ${endpoint}, with ${checkpoint}.` });
          lines.push({ text: `${st.ready} ready${st.drawing ? ', drawing one' : ''}${st.waiting ? `, ${st.waiting} waiting` : ''}.` });
          if (st.lastError) lines.push({ text: `Last problem: ${st.lastError}`, tone: 'bad' });
        }
        lines.push({
          text: 'Pictures show places, never anyone’s face and never children. Use the menu on a picture to draw another, use your own, or copy its style.',
        });
        return { title: 'Scene pictures', blocks: lines.map((l) => ({ type: 'text' as const, ...l })) };
      },
    });
  },
};
