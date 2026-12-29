// npm run art -- <world> [--hybrid] (T-1502): make a world's pictures ahead of time through a local picture server,
// one at a time, skipping what is already made, so a stopped run picks up where it left off. Pictures are kept in
// art/<world>/ (git-ignored); `--pack file` writes an art pack the game imports (Settings › Pictures).
//
//   npm run art -- city --checkpoint flux1-schnell-fp8.safetensors
//   npm run art -- town --hybrid --days 7          most-seen first; the rest is left to play's background queue
//   options: --endpoint http://127.0.0.1:8188 --source comfyui|sdapi --quality turbo|standard --size fast|sharp
//            --variety weather|time --out dir --limit n --pack file --keep-chat --chat-server url --chat-model id
//
// Long runs unload the chat model through the model server's own API first (the maintainer agreed to this); it
// loads again on the next reply. Without --keep-chat, nothing else running on the GPU is touched.
import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { Game, loadMods, type SettingsStore } from '@lifesim/engine';
import { keepPicturesIn, type ImageCache } from '@lifesim/images';
import { artOf, BUNDLED_MODS, DEFAULT_MODS, exportPack, makeArt, modsForSetting, seenCounts, worldOf } from '@lifesim/bundled';

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const opt = (name: string, def?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const world = args.find((a) => !a.startsWith('--') && !args[args.indexOf(a) - 1]?.startsWith('--')) ?? '';
const WORLDS: Record<string, { mods: string[]; scenario: string }> = {
  city: { mods: [...DEFAULT_MODS, 'scenes', 'portraits'], scenario: 'city.new-in-town' },
  town: { mods: modsForSetting(BUNDLED_MODS, 'town', [...DEFAULT_MODS, 'scenes', 'portraits']), scenario: 'town.cottage' },
};
if (!WORLDS[world]) {
  console.error(`Which world? npm run art -- ${Object.keys(WORLDS).join('|')} [--hybrid] [--checkpoint file] (see scripts/art.ts)`);
  process.exit(2);
}

const checkpoint = opt('checkpoint', process.env.LIFESIM_CHECKPOINT ?? '')!;
const source = opt('source', 'comfyui')!;
if (source === 'comfyui' && !checkpoint) {
  console.error('No checkpoint: pass --checkpoint <a file in ComfyUI/models/checkpoints> (or set LIFESIM_CHECKPOINT).');
  process.exit(2);
}
const endpoint = opt('endpoint', source === 'sdapi' ? 'http://127.0.0.1:5001' : 'http://127.0.0.1:8188')!;
const settings: SettingsStore = {
  scenes: { source, endpoint, checkpoint, quality: opt('quality', 'turbo')!, size: opt('size', 'fast')!, variety: opt('variety', 'weather')! },
  portraits: { source, endpoint, checkpoint, ...(source === 'sdapi' ? { steps: opt('quality', 'turbo') === 'turbo' ? 8 : 28 } : {}) },
};
const w = WORLDS[world]!;
const newGame = (seed = 1) =>
  Game.create(loadMods(BUNDLED_MODS, w.mods, { settings }).content, w.scenario, { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });

/** Pictures as files (art/<world>/<key>.png), everything else (looks, picture choices) in meta.json. */
function dirCache(dir: string): ImageCache {
  mkdirSync(dir, { recursive: true });
  const metaFile = join(dir, 'meta.json');
  const meta: Record<string, string> = existsSync(metaFile) ? JSON.parse(readFileSync(metaFile, 'utf8')) : {};
  const ext: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
  const file = (key: string) => readdirSync(dir).find((f) => f.startsWith(`${encodeURIComponent(key)}.`) && f !== 'meta.json');
  return {
    async get(key) {
      // Earlier SD API runs saved SVG stand-ins before portraits supported this backend.
      if (key in meta && !meta[key]!.startsWith('data:image/svg+xml,')) return meta[key];
      const f = file(key);
      if (!f) return undefined;
      const mime = Object.entries(ext).find(([, e]) => f.endsWith(`.${e}`))?.[0] ?? 'image/png';
      return `data:${mime};base64,${readFileSync(join(dir, f)).toString('base64')}`;
    },
    async put(key, value) {
      const m = value.match(/^data:(image\/[a-z]+);base64,(.*)$/s);
      if (m && ext[m[1]!]) writeFileSync(join(dir, `${encodeURIComponent(key)}.${ext[m[1]!]}`), Buffer.from(m[2]!, 'base64'));
      else {
        meta[key] = value;
        writeFileSync(metaFile, JSON.stringify(meta, null, 1));
      }
    },
    async keys(prefix) {
      const files = readdirSync(dir)
        .filter((f) => f !== 'meta.json')
        .map((f) => decodeURIComponent(f.replace(/\.[a-z]+$/, '')));
      return [...files, ...Object.keys(meta)].filter((k) => k.startsWith(prefix));
    },
  };
}

function vram(): string {
  try {
    const cards = readdirSync('/sys/class/drm').filter((c) => /^card\d+$/.test(c));
    for (const c of cards) {
      const used = Number(readFileSync(`/sys/class/drm/${c}/device/mem_info_vram_used`, 'utf8'));
      const total = Number(readFileSync(`/sys/class/drm/${c}/device/mem_info_vram_total`, 'utf8'));
      return `GPU memory ${(used / 1e9).toFixed(2)} of ${(total / 1e9).toFixed(2)} GB in use`;
    }
  } catch {
    /* not readable here */
  }
  return 'GPU memory: not readable';
}

async function unloadChat(): Promise<void> {
  if (flag('keep-chat')) return console.log('Keeping the chat model loaded (--keep-chat).');
  const server = opt('chat-server', 'http://127.0.0.1:8080')!.replace(/\/+$/, '');
  const model = opt('chat-model', 'qwen3.5-9b-fast')!;
  try {
    const r = await fetch(`${server}/models/unload`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model }),
    });
    console.log(
      r.ok
        ? `Unloaded the chat model ${model} to free the GPU; it loads again on the next reply.`
        : `The model server said ${r.status} to unloading ${model}; going on.`,
    );
  } catch {
    console.log('No chat model server answered; going on.');
  }
  console.log(vram());
}

/** The picture server answers (checked before anything is unloaded). */
async function serverUp(): Promise<boolean> {
  const probe = source === 'sdapi' ? '/sdapi/v1/sd-models' : '/system_stats';
  try {
    return (await fetch(`${endpoint.replace(/\/+$/, '')}${probe}`, { signal: AbortSignal.timeout(5000) })).ok;
  } catch {
    return false;
  }
}

const out = opt('out', join('art', world))!;
const cache = dirCache(out);
keepPicturesIn(cache);
const game = newGame();
const items = artOf(game).filter((i) => !i.perSave);
console.log(
  `${worldOf(game)}: ${items.length} pictures (${items.filter((i) => i.kind === 'place').length} of places, ${items.filter((i) => i.kind === 'person').length} portraits), kept in ${out}. ${vram()}`,
);
const missing = (await Promise.all(items.map(async (i) => !(await game.content.art.get(i.by)?.find?.(i))))).filter(Boolean).length;
if (missing && !(await serverUp())) {
  console.error(
    `No picture server answers at ${endpoint}. Start it (or pass --endpoint) and run again; ${items.length - missing} of ${items.length} are made.`,
  );
  process.exit(1);
}
const counts = flag('hybrid') ? seenCounts(newGame(), Number(opt('days', '7'))) : undefined;
const started = Date.now();
const result = await makeArt(game, {
  counts,
  hybrid: flag('hybrid'),
  limit: opt('limit') ? Number(opt('limit')) : undefined,
  beforeFirst: unloadChat,
  onProgress(p) {
    const drawn = p.made + p.failed;
    const per = drawn ? (Date.now() - started) / drawn : 0;
    const eta = per ? ` · about ${Math.ceil(((p.total - p.done) * per) / 60000)} min left` : '';
    const what = `${p.item.label}${p.item.note ? `, ${p.item.note}` : ''}`;
    const tail = p.result === 'made' ? `made in ${(p.ms / 1000).toFixed(1)} s` : p.result === 'stored' ? 'already made' : `failed: ${p.error}`;
    console.log(`[${p.done}/${p.total}] ${what}: ${tail}${p.result === 'made' ? eta : ''}`);
  },
});
if (result.stopped) console.log(result.stopped);
console.log(
  `Done: ${result.made} made, ${result.stored} already there, ${result.failed} failed${result.left.length ? `; ${result.left.length} left for the background queue during play` : ''}.`,
);
const pack = opt('pack');
if (pack) {
  const p = await exportPack(game, { world: true });
  writeFileSync(pack, JSON.stringify(p));
  console.log(`Art pack: ${pack} (${p.pictures.length} pictures). Import it in Settings › Pictures.`);
}
process.exit(result.failed ? 1 : 0);
