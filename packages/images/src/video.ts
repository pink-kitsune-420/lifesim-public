// Optional AI video & animated motion generation (Tier 3 Cutscenes) — ComfyUI (Wan 2.1) & OpenAI-compatible video endpoints.
import { blobOf, toBase64 } from './source';

export type VideoBackendKind = 'none' | 'comfy-wan' | 'comfy-ltx' | 'comfy-animatediff' | 'openai-video';
/**
 * What is offered. LTX-Video (a licence of its own) and AnimateDiff (runs on Stable Diffusion 1.5: OpenRAIL-M, with
 * conditions) are not, but go on working for whoever had set one up.
 */
export const VIDEO_BACKENDS: readonly { id: VideoBackendKind; label: string; license?: 'Apache-2.0' | 'MIT' }[] = [
  { id: 'none', label: 'None (drawn cutscenes only, no graphics card needed)' },
  { id: 'comfy-wan', label: 'ComfyUI · Wan 2.1', license: 'Apache-2.0' },
  { id: 'openai-video', label: 'OpenAI-compatible video server' },
];
const NO_LONGER: Partial<Record<VideoBackendKind, string>> = { 'comfy-ltx': 'LTX-Video', 'comfy-animatediff': 'AnimateDiff' };
/** The offers, and whatever somebody has set up already. */
export function videoBackendsFor(now: VideoBackendKind): { id: VideoBackendKind; label: string }[] {
  const old = NO_LONGER[now];
  return [...VIDEO_BACKENDS, ...(old ? [{ id: now, label: `ComfyUI · ${old} (check its licence)` }] : [])];
}
export type CutsceneMode = 'off' | 'milestones' | 'adaptive';

export interface VideoConfig {
  backend: VideoBackendKind;
  endpoint: string;
  model?: string;
  apiKey?: string;
  steps?: number;
  seconds?: number;
  customWorkflowJson?: string;
}

export interface VideoRequest {
  key?: string;
  prompt: string;
  negativePrompt?: string;
  /** Optional Tier 2 illustration data/blob URL for Image-to-Video (I2V). */
  startImage?: string;
  seconds?: number;
  seed?: number;
  width?: number;
  height?: number;
  uncensored?: boolean;
}

export interface VideoResult {
  url: string;
  mime: string;
}

export interface VideoSource {
  readonly id: string;
  generate(req: VideoRequest, signal?: AbortSignal): Promise<VideoResult>;
}

const LS_VIDEO_KEY = 'lifesim.video.config';
const LS_CUTSCENE_MODE_KEY = 'lifesim.cutscene.mode';

export const DEFAULT_VIDEO_CONFIG: VideoConfig = {
  backend: 'none',
  endpoint: 'http://127.0.0.1:8188',
  model: 'wan2.1_i2v_480p_14B_fp8_e4m3fn.safetensors',
  steps: 18,
  seconds: 4,
};

export function loadVideoConfig(): VideoConfig {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_VIDEO_CONFIG };
  try {
    const raw = localStorage.getItem(LS_VIDEO_KEY);
    if (!raw) return { ...DEFAULT_VIDEO_CONFIG };
    const parsed = JSON.parse(raw) as Partial<VideoConfig>;
    return {
      ...DEFAULT_VIDEO_CONFIG,
      ...parsed,
      backend:
        parsed.backend === 'comfy-wan' ||
        parsed.backend === 'comfy-ltx' ||
        parsed.backend === 'comfy-animatediff' ||
        parsed.backend === 'openai-video'
          ? parsed.backend
          : 'none',
    };
  } catch {
    return { ...DEFAULT_VIDEO_CONFIG };
  }
}

export function saveVideoConfig(cfg: VideoConfig): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LS_VIDEO_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors in restricted sandboxes.
  }
}

export function loadCutsceneMode(): CutsceneMode {
  if (typeof localStorage === 'undefined') return 'milestones';
  try {
    const v = localStorage.getItem(LS_CUTSCENE_MODE_KEY);
    return v === 'off' || v === 'adaptive' ? v : 'milestones';
  } catch {
    return 'milestones';
  }
}

export function saveCutsceneMode(mode: CutsceneMode): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LS_CUTSCENE_MODE_KEY, mode);
  } catch {
    // Ignore storage errors.
  }
}

type ComfyGraph = Record<string, { class_type: string; inputs: Record<string, unknown> }>;

function replacePlaceholders(node: unknown, vars: Record<string, string | number>): unknown {
  if (typeof node === 'string') {
    let out = node;
    for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{{${k}}}`, String(v));
    return out;
  }
  if (Array.isArray(node)) return node.map((x) => replacePlaceholders(x, vars));
  if (node && typeof node === 'object') {
    const res: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node)) res[k] = replacePlaceholders(v, vars);
    return res;
  }
  return node;
}

export class ComfyVideoSource implements VideoSource {
  readonly id: string;
  private readonly f: typeof fetch;
  private readonly cfg: VideoConfig;

  constructor(cfg: VideoConfig, customFetch?: typeof fetch) {
    this.cfg = cfg;
    this.id = `${cfg.backend}:${cfg.model ?? 'default'}`;
    this.f = customFetch ?? ((...a) => fetch(...a));
  }

  private get base(): string {
    return (this.cfg.endpoint || 'http://127.0.0.1:8188').replace(/\/+$/, '');
  }

  private async uploadStartImage(imageUrl: string, signal?: AbortSignal): Promise<string> {
    const blob = imageUrl.startsWith('data:') ? blobOf(imageUrl) : await (await this.f(imageUrl, { signal })).blob();
    const form = new FormData();
    form.append('image', blob, `lifesim-cutscene-${Date.now()}.png`);
    form.append('overwrite', 'true');
    const r = await this.f(`${this.base}/upload/image`, { method: 'POST', body: form, signal });
    if (!r.ok) throw new Error(`ComfyUI image upload failed (HTTP ${r.status}).`);
    const payload = (await r.json()) as { name?: string };
    return payload.name ?? 'lifesim-cutscene.png';
  }

  workflow(req: VideoRequest, uploadedImage?: string): ComfyGraph {
    const width = req.width ?? 640;
    const height = req.height ?? 368;
    const seconds = Math.max(2, Math.min(8, Math.round(req.seconds ?? this.cfg.seconds ?? 4)));
    const seed = req.seed ?? Math.floor(Math.random() * 1e9);
    const steps = Math.max(8, Math.min(40, this.cfg.steps ?? 18));
    const neg =
      req.negativePrompt ?? (req.uncensored ? 'text, watermark, blurry, distorted limbs' : 'text, watermark, blurry, distorted limbs, nsfw, nudity');
    const modelName =
      this.cfg.model?.trim() || (this.cfg.backend === 'comfy-ltx' ? 'ltx-video-2b-v0.9.5.safetensors' : 'wan2.1_i2v_480p_14B_fp8_e4m3fn.safetensors');

    if (this.cfg.customWorkflowJson?.trim()) {
      const parsed = JSON.parse(this.cfg.customWorkflowJson) as ComfyGraph;
      return replacePlaceholders(parsed, {
        prompt: req.prompt,
        negative: neg,
        seed,
        seconds,
        steps,
        width,
        height,
        model: modelName,
        image: uploadedImage ?? '',
      }) as ComfyGraph;
    }

    if (this.cfg.backend === 'comfy-animatediff') {
      return {
        ckpt: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: modelName } },
        pos: { class_type: 'CLIPTextEncode', inputs: { text: req.prompt, clip: ['ckpt', 1] } },
        neg: { class_type: 'CLIPTextEncode', inputs: { text: neg, clip: ['ckpt', 1] } },
        ad: {
          class_type: 'ADE_AnimateDiffLoaderWithContext',
          inputs: { model: ['ckpt', 0], model_name: 'mm_sd_v15_v2.ckpt', beta_schedule: 'sqrt_linear' },
        },
        latent: { class_type: 'EmptyLatentImage', inputs: { width, height, batch_size: Math.min(24, seconds * 8) } },
        sample: {
          class_type: 'KSampler',
          inputs: {
            model: ['ad', 0],
            positive: ['pos', 0],
            negative: ['neg', 0],
            latent_image: ['latent', 0],
            seed,
            steps,
            cfg: 6.5,
            sampler_name: 'euler',
            scheduler: 'normal',
            denoise: 1,
          },
        },
        decode: { class_type: 'VAEDecode', inputs: { samples: ['sample', 0], vae: ['ckpt', 2] } },
        out: {
          class_type: 'VHS_VideoCombine',
          inputs: { images: ['decode', 0], frame_rate: 8, format: 'video/h264-mp4', filename_prefix: 'lifesim-cutscene', save_output: false },
        },
      };
    }

    // Standard Wan 2.1 / LTX-Video ComfyUI graph supporting optional I2V start frame.
    const g: ComfyGraph = {
      ckpt: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: modelName } },
      pos: { class_type: 'CLIPTextEncode', inputs: { text: req.prompt, clip: ['ckpt', 1] } },
      neg: { class_type: 'CLIPTextEncode', inputs: { text: neg, clip: ['ckpt', 1] } },
      latent: { class_type: 'EmptyHunyuanLatentVideo', inputs: { width, height, length: seconds * 12 + 1, batch_size: 1 } },
      sample: {
        class_type: 'KSampler',
        inputs: {
          model: ['ckpt', 0],
          positive: ['pos', 0],
          negative: ['neg', 0],
          latent_image: ['latent', 0],
          seed,
          steps,
          cfg: 5.5,
          sampler_name: 'euler',
          scheduler: 'simple',
          denoise: 1,
        },
      },
      decode: { class_type: 'VAEDecode', inputs: { samples: ['sample', 0], vae: ['ckpt', 2] } },
      out: {
        class_type: 'VHS_VideoCombine',
        inputs: { images: ['decode', 0], frame_rate: 16, format: 'video/h264-mp4', filename_prefix: 'lifesim-cutscene', save_output: false },
      },
    };
    if (uploadedImage) {
      g.startImg = { class_type: 'LoadImage', inputs: { image: uploadedImage } };
      g.i2v = {
        class_type: this.cfg.backend === 'comfy-ltx' ? 'LTXVImgToVideo' : 'WanImageToVideo',
        inputs: {
          positive: ['pos', 0],
          negative: ['neg', 0],
          vae: ['ckpt', 2],
          start_image: ['startImg', 0],
          width,
          height,
          length: seconds * 12 + 1,
          batch_size: 1,
        },
      };
      g.sample!.inputs.positive = ['i2v', 0];
      g.sample!.inputs.negative = ['i2v', 1];
      g.sample!.inputs.latent_image = ['i2v', 2];
    }
    return g;
  }

  async generate(req: VideoRequest, signal?: AbortSignal): Promise<VideoResult> {
    const uploaded = req.startImage ? await this.uploadStartImage(req.startImage, signal) : undefined;
    const queued = await this.f(`${this.base}/prompt`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: this.workflow(req, uploaded), client_id: 'lifesim-video' }),
      signal,
    });
    if (!queued.ok) throw new Error(`ComfyUI video request failed (HTTP ${queued.status}).`);
    const id = ((await queued.json()) as { prompt_id?: string }).prompt_id;
    if (!id) throw new Error('ComfyUI did not return a prompt_id for video.');

    const deadline = Date.now() + 240_000;
    for (;;) {
      if (signal?.aborted) throw new Error('Video generation cancelled.');
      if (Date.now() > deadline) throw new Error('ComfyUI video generation timed out.');
      const h = await this.f(`${this.base}/history/${encodeURIComponent(id)}`, { signal });
      if (h.ok) {
        const all = (await h.json()) as Record<
          string,
          {
            outputs?: Record<
              string,
              {
                gifs?: { filename: string; subfolder?: string; type?: string; format?: string }[];
                images?: { filename: string; subfolder?: string; type?: string }[];
              }
            >;
            status?: { status_str?: string };
          }
        >;
        const job = all[id];
        const vid = job?.outputs?.out?.gifs?.[0] ?? job?.outputs?.out?.images?.[0];
        if (vid) {
          const q = new URLSearchParams({ filename: vid.filename, subfolder: vid.subfolder ?? '', type: vid.type ?? 'temp' });
          const res = await this.f(`${this.base}/view?${q}`, { signal });
          if (!res.ok) throw new Error(`ComfyUI failed sending rendered video (HTTP ${res.status}).`);
          const mime = res.headers.get('content-type') ?? (vid.filename.endsWith('.webp') ? 'image/webp' : 'video/mp4');
          const bytes = new Uint8Array(await res.arrayBuffer());
          return { url: `data:${mime};base64,${toBase64(bytes)}`, mime };
        }
        if (job?.status?.status_str === 'error') throw new Error('ComfyUI failed rendering the video clip.');
      }
      await new Promise((r) => setTimeout(r, 1200));
    }
  }
}

export class OpenAiVideoSource implements VideoSource {
  readonly id: string;
  private readonly f: typeof fetch;
  private readonly cfg: VideoConfig;

  constructor(cfg: VideoConfig, customFetch?: typeof fetch) {
    this.cfg = cfg;
    this.id = `openai-video:${cfg.model ?? 'default'}`;
    this.f = customFetch ?? ((...a) => fetch(...a));
  }

  private get url(): string {
    const clean = (this.cfg.endpoint || 'http://127.0.0.1:8080/v1').replace(/\/+$/, '');
    return /\/videos\/generations$/i.test(clean) ? clean : `${clean}/videos/generations`;
  }

  async generate(req: VideoRequest, signal?: AbortSignal): Promise<VideoResult> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (this.cfg.apiKey?.trim()) headers.authorization = `Bearer ${this.cfg.apiKey.trim()}`;
    const body: Record<string, unknown> = {
      prompt: req.prompt,
      duration: Math.max(2, Math.min(10, Math.round(req.seconds ?? this.cfg.seconds ?? 4))),
      size: `${req.width ?? 640}x${req.height ?? 368}`,
      response_format: 'b64_json',
    };
    if (this.cfg.model?.trim()) body.model = this.cfg.model.trim();
    if (req.startImage) body.image = req.startImage;
    const res = await this.f(this.url, { method: 'POST', headers, body: JSON.stringify(body), signal });
    if (!res.ok) throw new Error(`Video API refused the job (HTTP ${res.status}).`);
    const payload = (await res.json()) as { data?: { b64_json?: string; url?: string; mime?: string }[] };
    const first = payload.data?.[0];
    if (first?.b64_json) {
      const mime = first.mime ?? 'video/mp4';
      return {
        url: first.b64_json.startsWith('data:') ? first.b64_json : `data:${mime};base64,${first.b64_json}`,
        mime,
      };
    }
    if (first?.url) {
      if (first.url.startsWith('data:')) return { url: first.url, mime: first.mime ?? 'video/mp4' };
      const r = await this.f(first.url, { signal });
      if (!r.ok) throw new Error(`Could not fetch generated video URL (HTTP ${r.status}).`);
      const mime = r.headers.get('content-type') ?? first.mime ?? 'video/mp4';
      const bytes = new Uint8Array(await r.arrayBuffer());
      return { url: `data:${mime};base64,${toBase64(bytes)}`, mime };
    }
    throw new Error('Video API returned no clip.');
  }
}

export function videoSourceFromConfig(cfg: VideoConfig = loadVideoConfig()): VideoSource | null {
  if (cfg.backend === 'none' || !cfg.endpoint.trim()) return null;
  if (cfg.backend === 'openai-video') return new OpenAiVideoSource(cfg);
  return new ComfyVideoSource(cfg);
}
