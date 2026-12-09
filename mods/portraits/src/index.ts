// Portraits (T-703): an optional mod that draws a picture of each person, with a local ComfyUI server or as
// placeholders. A fixed seed per person and a prompt from their age and looks; a new look draws a new picture.
// Nothing here touches the world: pictures live in a browser cache, keyed by everything that shapes them.
import { SLOTS, type ArtDef, type ArtItem, type Game, type Id, type ModDefinition } from '@lifesim/engine';
import { ComfySource, hash32, PlaceholderSource, type PortraitRequest, type PortraitSource } from './source';
import { type VisualRequestDirector, artStyleFromWorldFlag, managedStore, OpenAIImageSource, SdApiSource } from '@lifesim/images';

export * from './source';
export * from './store';

/** Shared by every loaded world: the same person with the same look is one picture. Kept where the app says (T-806). */
export const portraitStore = managedStore();

const NEGATIVE = 'full body, text, watermark, signature, deformed, extra fingers, cartoon, 3d render';
const SIZE = 512;

/**
 * What to draw for `who`, or undefined for nobody: no pictures of anyone under 18 (the model and checkpoint are the
 * player's own; initials are the safe default for children).
 */
export function portraitRequest(game: Game, who: Id, sourceId: string, redo = 0): PortraitRequest | undefined {
  const c = game.world.characters[who];
  if (!c || c.age < 18) return undefined;
  const noun = c.pronouns === 'she' ? 'woman' : c.pronouns === 'he' ? 'man' : 'person';
  const look = c.descriptor && c.descriptor !== 'you' ? `, ${c.descriptor}` : '';
  // A life with its own art style draws its people in it (matching the rig and cutscenes); otherwise photos, as before.
  const lifeStyle = game.world.flags.artStyle === undefined ? null : artStyleFromWorldFlag(game.world.flags.artStyle);
  const prompt = lifeStyle
    ? `head-and-shoulders portrait of a ${c.age}-year-old ${noun}${look}, everyday clothes, natural expression, soft window light, plain background, ${lifeStyle.ai.positive}`
    : `head-and-shoulders portrait photo of a ${c.age}-year-old ${noun}${look}, everyday clothes, natural expression, soft window light, plain background`;
  const seed = hash32(`portrait|${who}${redo ? `|redo${redo}` : ''}`);
  const negative = lifeStyle ? `${NEGATIVE.replace(', cartoon', '')}, ${lifeStyle.ai.negative}` : NEGATIVE;
  const key = `p${hash32(JSON.stringify([sourceId, prompt, negative, seed, SIZE])).toString(36)}${hash32(`${prompt}|${seed}`).toString(36)}`;
  const request = {
    key,
    prompt,
    negative,
    seed,
    width: SIZE,
    height: SIZE,
  };
  const director = game.content.customRegistry<VisualRequestDirector<Game>>('visual-requests')?.get('bible');
  return (
    director?.compile(
      game,
      {
        ...request,
        prompt: [look.slice(2), 'everyday clothes, natural expression, soft window light, plain background'].filter(Boolean).join(', '),
        negative: NEGATIVE.replace(', cartoon', ''),
      },
      sourceId,
      { kind: 'portrait', cast: [who], sequence: String(redo) },
    ) ?? request
  );
}

/** The world a game is in: the mod that owns its scenario ('city', 'town'). Pictures are shared by its saves. */
export const worldOf = (game: Game): string => game.content.scenarios.ownerOf(game.world.scenario) ?? game.world.scenario;

/** Portraits drawn again (T-1504), per world: who → how many times. Kept with the pictures. */
const redos = new Map<string, Record<Id, number>>();
const loadingRedo = new Set<string>();
function redoFor(world: string): Record<Id, number> {
  const have = redos.get(world);
  if (have) return have;
  const storage = portraitStore.storage;
  if (storage && !loadingRedo.has(world)) {
    loadingRedo.add(world);
    void storage
      .get(`prefs:portraits:${world}`)
      .catch(() => undefined)
      .then((raw) => {
        try {
          redos.set(world, { ...(raw ? (JSON.parse(raw) as Record<Id, number>) : {}), ...redos.get(world) });
        } catch {
          redos.set(world, redos.get(world) ?? {});
        }
        portraitStore.forget([]);
      });
  }
  return {};
}

/**
 * Every portrait a world needs (T-1501): each adult who lives there, and the player (this save's own). Nobody under
 * 18 is on the list.
 */
export function portraitArt(source: () => PortraitSource | undefined): ArtDef {
  const list = (game: Game): ArtItem[] => {
    const redo = redoFor(worldOf(game));
    const out: ArtItem[] = [];
    const chars = Object.values(game.world.characters).sort((a, b) => Number(a.isPlayer) - Number(b.isPlayer) || a.id.localeCompare(b.id));
    for (const c of chars) {
      const request = portraitRequest(game, c.id, source()?.id ?? '', redo[c.id]);
      if (!request) continue;
      out.push({
        key: request.key,
        kind: 'person',
        subject: c.id,
        label: c.isPlayer ? `${c.name} (you)` : c.name,
        perSave: c.isPlayer || undefined,
        request,
      });
    }
    return out;
  };
  return {
    id: 'portraits.art',
    list,
    seenNow: (game) =>
      list(game)
        .filter((i) => i.subject !== game.world.playerId && game.world.characters[i.subject]?.location === game.player.location)
        .map((i) => i.key),
    put: (item, url) => portraitStore.put(item.key, url, item.request),
    remember: (items) => portraitStore.rememberLooks(items.map((i) => i.request)),
    url: (key) => portraitStore.get(key),
    find: (item) => portraitStore.find(item.request),
    queue(items, first) {
      const src = source();
      if (!src) return;
      for (const i of first ? [...items].reverse() : items) portraitStore.request(i.request, src, first);
    },
    async redo(game, key) {
      const item = list(game).find((i) => i.key === key);
      if (!item) throw new Error('That portrait isn’t in this world’s list.');
      const world = worldOf(game);
      const next = { ...redoFor(world), [item.subject]: (redoFor(world)[item.subject] ?? 0) + 1 };
      redos.set(world, next);
      await portraitStore.storage?.put(`prefs:portraits:${world}`, JSON.stringify(next));
      portraitStore.forget([]);
    },
    pause: (paused) => portraitStore.pause(paused),
    status: () => ({ ...portraitStore.status(), canDraw: !!source() }),
    idle: () => portraitStore.idle(),
    onChange: (fn) => portraitStore.onChange(fn),
  };
}

export const portraits: ModDefinition = {
  id: 'portraits',
  name: 'Portraits',
  version: '0.1.0',
  description: 'Pictures of people instead of initials, drawn by a local ComfyUI or SD API server (or simple placeholders).',
  requires: { 'core-life': '^0.3.0' },
  optional: { scenes: '^0.1.0' },
  tags: ['images', 'optional'],
  settings: [
    {
      id: 'source',
      label: 'Pictures from',
      type: 'select',
      default: 'comfyui',
      options: [
        { value: 'comfyui', label: 'ComfyUI (local server)' },
        { value: 'sdapi', label: 'SD API (local server)' },
        { value: 'openai', label: 'OpenAI-compatible Images API' },
        { value: 'placeholder', label: 'Placeholders (no server)' },
      ],
    },
    { id: 'endpoint', label: 'Picture server address', type: 'url', default: 'http://127.0.0.1:8188' },
    {
      id: 'checkpoint',
      label: 'Checkpoint / Model',
      type: 'string',
      default: '',
      placeholder: 'a file name from ComfyUI/models/checkpoints or OpenAI model id',
      description: 'The image model ComfyUI should use (or model id for OpenAI-compatible image servers).',
      maxLength: 200,
    },
    { id: 'apiKey', label: 'Image API key (optional)', type: 'secret', default: '', maxLength: 200 },
    { id: 'steps', label: 'Steps', type: 'number', default: 20, min: 4, max: 60, integer: true },
  ],
  setup(api) {
    const shared = api.content.settings('scenes');
    const unified =
      !!shared.source && (shared.source === 'painted' || shared.source === 'openai' || shared.source === 'sdapi' || !!shared.checkpoint);
    const kind = unified ? (shared.source === 'painted' ? 'placeholder' : shared.source) : api.setting<string>('source');
    const checkpoint = String(unified ? (shared.checkpoint ?? '') : api.setting<string>('checkpoint')).trim();
    const endpoint = String(unified ? (shared.endpoint ?? '') : api.setting<string>('endpoint'));
    const apiKey = String(unified ? (shared.apiKey ?? '') : api.setting<string>('apiKey')).trim();
    const steps = unified ? (shared.quality === 'standard' ? 24 : 8) : api.setting<number>('steps');
    let source: PortraitSource | undefined;
    let why: string | undefined;
    if (kind === 'placeholder') source = new PlaceholderSource();
    else if (kind === 'sdapi') {
      source = new SdApiSource({ endpoint, steps, cfg: steps <= 8 ? 2 : 6, sampler: steps <= 8 ? 'Euler a' : 'DPM++ 2M Karras' });
    } else if (kind === 'openai') {
      source = new OpenAIImageSource({ endpoint, model: checkpoint || undefined, apiKey: apiKey || undefined });
    } else if (!checkpoint) why = 'No checkpoint set yet (Mods → Portraits → Checkpoint). Showing initials.';
    else
      source = new ComfySource({
        endpoint,
        checkpoint,
        steps,
        controlNetPoseModel: String(shared.controlNetPoseModel ?? ''),
        controlNetMapModel: String(shared.controlNetMapModel ?? ''),
        client: 'lifesim-portraits',
      });

    api.avatar({
      id: 'portraits.picture',
      src(game, who) {
        const req = portraitRequest(game, who, source?.id ?? '', redoFor(worldOf(game))[who]);
        if (!req) return undefined;
        const url = portraitStore.get(req.key);
        // Made before (another save, an art pack, another server)? Else drawn, if there's a server.
        if (!url) portraitStore.want(req, source, true);
        return url;
      },
      onChange: (fn) => portraitStore.onChange(fn),
    });

    api.art(portraitArt(() => source));

    api.panel({
      id: 'portraits.status',
      slot: SLOTS.settings,
      order: 90,
      render() {
        const st = portraitStore.status();
        const lines: string[] = [];
        if (why) lines.push(why);
        else if (kind === 'placeholder') lines.push('Placeholder pictures.');
        else if (kind === 'sdapi') lines.push(`From the SD API at ${endpoint}.`);
        else lines.push(`From ComfyUI at ${endpoint}, with ${checkpoint}.`);
        if (source) lines.push(`${st.ready} ready${st.drawing ? ', drawing one' : ''}${st.waiting ? `, ${st.waiting} waiting` : ''}.`);
        if (source && st.lastError) lines.push(`Last problem: ${st.lastError} Initials are shown until it works.`);
        lines.push('Nobody under 18 gets a picture.');
        return {
          title: 'Portraits',
          blocks: lines.map((text, i) => ({ type: 'text' as const, text, tone: i === 2 && st.lastError ? ('bad' as const) : undefined })),
        };
      },
    });
  },
};
