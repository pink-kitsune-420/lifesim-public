// Where pictures come from (T-703, T-806): a local ComfyUI server, or a mod's own placeholder drawing.

/** A style to copy (the art bible's reference picture): ComfyUI's IPAdapter transfers its look, not its content. */
export interface StyleReference {
  /** A data: URL of the picture. */
  image: string;
  /** 0..1. How strongly new pictures follow it. */
  weight: number;
}

export interface ImageRequest {
  /** Cache key: changes whenever anything that affects the picture changes. */
  key: string;
  prompt: string;
  negative: string;
  seed: number;
  width: number;
  height: number;
  style?: StyleReference;
  /** Where it stands in the order pictures are wanted (T-1506): lower is drawn first. Not part of the picture. */
  rank?: number;
  /** Compatible earlier rendition to check in local storage. */
  previous?: ImageRequest;
}

export interface ImageSource {
  /** Part of the cache key. */
  readonly id: string;
  /** Can copy a style reference picture (ComfyUI with IPAdapter). */
  readonly styles?: boolean;
  /** Resolves to a data: URL. */
  draw(req: ImageRequest, signal: AbortSignal): Promise<string>;
  /** Optional: let go of the GPU's memory (T-1506), so the chat model can have it back between pictures. */
  free?(): Promise<void>;
}

/**
 * What a picture shows, whoever draws it (T-1503): its prompt, seed and style, not the server, checkpoint or size.
 * Pictures are also kept under this, so a new save, an art pack or another server finds a picture already made.
 */
let lastStyle: { image: string; hash: number } | undefined;
export function lookOf(req: ImageRequest): string {
  let style = '';
  if (req.style) {
    if (lastStyle?.image !== req.style.image) lastStyle = { image: req.style.image, hash: hash32(req.style.image) };
    style = `${lastStyle.hash}:${req.style.weight}`;
  }
  return keyOf('l', [req.prompt, req.negative, req.seed, style]);
}

/** FNV-1a, 32 bit. */
export function hash32(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A short, stable key for anything that can be turned into JSON. */
export const keyOf = (prefix: string, parts: unknown): string => {
  const s = JSON.stringify(parts);
  return `${prefix}${hash32(s).toString(36)}${hash32(`~${s}`).toString(36)}`;
};

export interface ComfyOptions {
  endpoint: string;
  checkpoint: string;
  steps: number;
  /** Classifier-free guidance. Turbo checkpoints want ~2, ordinary ones 5..7. */
  cfg?: number;
  sampler?: string;
  scheduler?: string;
  /** Shown in ComfyUI's queue. */
  client?: string;
  fetch?: typeof fetch;
  pollMs?: number;
  timeoutMs?: number;
}

type Graph = Record<string, { class_type: string; inputs: Record<string, unknown> }>;

/** A ComfyUI server's HTTP API: queue a text-to-image graph, wait for it, fetch the picture. */
export class ComfySource implements ImageSource {
  readonly id: string;
  readonly styles = true;
  private readonly f: typeof fetch;
  private readonly uploaded = new Map<string, string>();

  constructor(private readonly o: ComfyOptions) {
    const extra = o.cfg !== undefined || o.sampler || o.scheduler ? `:${o.cfg ?? ''}:${o.sampler ?? ''}:${o.scheduler ?? ''}` : '';
    this.id = `comfyui:${o.checkpoint}:${o.steps}${extra}`;
    this.f = o.fetch ?? ((...a) => fetch(...a));
  }

  private get base(): string {
    return this.o.endpoint.replace(/\/+$/, '');
  }

  /**
   * The graph, in ComfyUI's API format. PreviewImage keeps results in ComfyUI's temp folder, not its outputs. With a
   * style reference (already uploaded as `styleFile`), IPAdapter's style transfer sits between the model and the sampler.
   */
  workflow(req: ImageRequest, styleFile?: string): Graph {
    const g: Graph = {
      ckpt: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: this.o.checkpoint } },
      pos: { class_type: 'CLIPTextEncode', inputs: { text: req.prompt, clip: ['ckpt', 1] } },
      neg: { class_type: 'CLIPTextEncode', inputs: { text: req.negative, clip: ['ckpt', 1] } },
      size: { class_type: 'EmptyLatentImage', inputs: { width: req.width, height: req.height, batch_size: 1 } },
      sample: {
        class_type: 'KSampler',
        inputs: {
          model: ['ckpt', 0],
          positive: ['pos', 0],
          negative: ['neg', 0],
          latent_image: ['size', 0],
          seed: req.seed,
          steps: this.o.steps,
          cfg: this.o.cfg ?? 6,
          sampler_name: this.o.sampler ?? 'euler',
          scheduler: this.o.scheduler ?? 'normal',
          denoise: 1,
        },
      },
      decode: { class_type: 'VAEDecode', inputs: { samples: ['sample', 0], vae: ['ckpt', 2] } },
      out: { class_type: 'PreviewImage', inputs: { images: ['decode', 0] } },
    };
    if (req.style && styleFile) {
      g.styleImage = { class_type: 'LoadImage', inputs: { image: styleFile } };
      g.ipaLoader = { class_type: 'IPAdapterUnifiedLoader', inputs: { model: ['ckpt', 0], preset: 'PLUS (high strength)' } };
      g.ipa = {
        class_type: 'IPAdapterAdvanced',
        inputs: {
          model: ['ipaLoader', 0],
          ipadapter: ['ipaLoader', 1],
          image: ['styleImage', 0],
          weight: req.style.weight,
          weight_type: 'style transfer',
          combine_embeds: 'concat',
          start_at: 0,
          end_at: 1,
          embeds_scaling: 'V only',
        },
      };
      g.sample!.inputs.model = ['ipa', 0];
    }
    return g;
  }

  /** Put the style picture in ComfyUI's input folder once (named by its content), and return its name there. */
  private async upload(image: string, signal: AbortSignal): Promise<string> {
    const name = `lifesim-style-${keyOf('', image)}.png`;
    const known = this.uploaded.get(name);
    if (known) return known;
    const blob = blobOf(image);
    const form = new FormData();
    form.append('image', blob, name);
    form.append('overwrite', 'true');
    const r = await this.f(`${this.base}/upload/image`, { method: 'POST', body: form, signal });
    if (!r.ok) throw new Error(`ComfyUI didn't take the style picture (HTTP ${r.status}).`);
    const got = ((await r.json()) as { name?: string }).name ?? name;
    this.uploaded.set(name, got);
    return got;
  }

  async free(): Promise<void> {
    await this.f(`${this.base}/free`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ unload_models: true, free_memory: true }),
    }).catch(() => undefined);
  }

  async draw(req: ImageRequest, signal: AbortSignal): Promise<string> {
    const styleFile = req.style ? await this.upload(req.style.image, signal) : undefined;
    const queued = await this.f(`${this.base}/prompt`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: this.workflow(req, styleFile), client_id: this.o.client ?? 'lifesim' }),
      signal,
    });
    if (!queued.ok) throw new Error(`ComfyUI refused the job (HTTP ${queued.status}).`);
    const id = ((await queued.json()) as { prompt_id?: string }).prompt_id;
    if (!id) throw new Error('ComfyUI did not return a job id.');
    const deadline = Date.now() + (this.o.timeoutMs ?? 120_000);
    for (;;) {
      if (signal.aborted) throw new Error('Cancelled.');
      if (Date.now() > deadline) throw new Error('ComfyUI took too long.');
      const h = await this.f(`${this.base}/history/${encodeURIComponent(id)}`, { signal });
      if (h.ok) {
        const all = (await h.json()) as Record<
          string,
          { outputs?: Record<string, { images?: { filename: string; subfolder?: string; type?: string }[] }>; status?: { status_str?: string } }
        >;
        const job = all[id];
        const img = job?.outputs?.out?.images?.[0];
        if (img) {
          const q = new URLSearchParams({ filename: img.filename, subfolder: img.subfolder ?? '', type: img.type ?? 'temp' });
          const r = await this.f(`${this.base}/view?${q}`, { signal });
          if (!r.ok) throw new Error(`ComfyUI could not send the picture (HTTP ${r.status}).`);
          const bytes = new Uint8Array(await r.arrayBuffer());
          return `data:${r.headers.get('content-type') ?? 'image/png'};base64,${toBase64(bytes)}`;
        }
        if (job?.status?.status_str === 'error') throw new Error('ComfyUI failed on this picture (see its console).');
      }
      await new Promise((res) => setTimeout(res, this.o.pollMs ?? 1000));
    }
  }
}

export interface SdApiOptions {
  endpoint: string;
  steps: number;
  cfg: number;
  /** The server's own sampler name ("Euler a", "DPM++ 2M Karras"). */
  sampler: string;
  fetch?: typeof fetch;
}

/**
 * The "sdapi" picture API that KoboldCpp, Stable Diffusion WebUI Forge and A1111 share: one request, one picture,
 * with whatever model the server has loaded. No style references.
 */
export class SdApiSource implements ImageSource {
  readonly id: string;
  private readonly f: typeof fetch;

  constructor(private readonly o: SdApiOptions) {
    this.id = `sdapi:${o.endpoint}:${o.steps}:${o.cfg}:${o.sampler}`;
    this.f = o.fetch ?? ((...a) => fetch(...a));
  }

  async draw(req: ImageRequest, signal: AbortSignal): Promise<string> {
    const r = await this.f(`${this.o.endpoint.replace(/\/+$/, '')}/sdapi/v1/txt2img`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        prompt: req.prompt,
        negative_prompt: req.negative,
        seed: req.seed,
        steps: this.o.steps,
        cfg_scale: this.o.cfg,
        sampler_name: this.o.sampler,
        width: req.width,
        height: req.height,
        batch_size: 1,
        n_iter: 1,
      }),
      signal,
    });
    if (!r.ok) throw new Error(`The picture server refused the job (HTTP ${r.status}).`);
    const image = ((await r.json()) as { images?: string[] }).images?.[0];
    if (!image) throw new Error('The picture server sent no picture.');
    return image.startsWith('data:') ? image : `data:image/png;base64,${image}`;
  }
}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** A data: URL as a Blob (for uploads). */
export function blobOf(dataUrl: string): Blob {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl);
  if (!m) throw new Error('Not a data: URL.');
  const type = m[1] ?? 'application/octet-stream';
  if (!m[2]) return new Blob([decodeURIComponent(m[3]!)], { type });
  const bin = atob(m[3]!);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}
