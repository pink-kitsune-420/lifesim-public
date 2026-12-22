// MIT/Apache-2.0 safe image model catalog, backend presets, and local server discovery for the Setup Wizard.

export type ImageBackendKind = 'none' | 'comfyui' | 'sdapi' | 'openai';
export type VramTier = '4-6gb' | '6-8gb' | '10gb+';

export interface ImageBackendPreset {
  id: string;
  label: string;
  kind: ImageBackendKind;
  endpoint: string;
  location: 'local' | 'cloud' | 'offline';
  needsKey?: boolean;
  note: string;
}

export interface SafeImageModel {
  id: string;
  name: string;
  license: 'Apache-2.0' | 'MIT';
  vramTier: VramTier;
  vramLabel: string;
  quality: 'turbo' | 'standard';
  steps: number;
  cfg: number;
  backends: ('comfyui' | 'sdapi' | 'openai')[];
  summary: string;
  installHint: string;
}

export interface DiscoveredService {
  id: string;
  label: string;
  category: 'text' | 'image';
  backend: string;
  endpoint: string;
  reachable: boolean;
  models: string[];
  note: string;
}

export interface BackendCheckResult {
  ok: boolean;
  models: string[];
  message: string;
  latencyMs: number;
}

export const IMAGE_BACKEND_PRESETS: ImageBackendPreset[] = [
  {
    id: 'comfyui',
    label: 'ComfyUI',
    kind: 'comfyui',
    endpoint: 'http://127.0.0.1:8188',
    location: 'local',
    note: 'Local ComfyUI server (supports checkpoints, FLUX.1-schnell, and IPAdapter style transfer).',
  },
  {
    id: 'forge',
    label: 'SD WebUI / Forge',
    kind: 'sdapi',
    endpoint: 'http://127.0.0.1:7860',
    location: 'local',
    note: 'Local Stable Diffusion WebUI Forge or Automatic1111 (start with --api --cors-allow-origins=*).',
  },
  {
    id: 'koboldcpp',
    label: 'KoboldCpp',
    kind: 'sdapi',
    endpoint: 'http://127.0.0.1:5001',
    location: 'local',
    note: 'Single-binary local server that can serve both chat and images via /sdapi/v1/txt2img.',
  },
  {
    id: 'openai-images',
    label: 'OpenAI-Compatible Images API',
    kind: 'openai',
    endpoint: 'http://127.0.0.1:8080/v1',
    location: 'cloud',
    needsKey: true,
    note: 'Works with LocalAI, LiteLLM, Together, Fireworks, or OpenAI /v1/images/generations.',
  },
  {
    id: 'procedural',
    label: 'Built-in Procedural Art (Offline)',
    kind: 'none',
    endpoint: '',
    location: 'offline',
    note: 'Zero GPU required — crisp built-in vector art for items, shops, scenes, and websites.',
  },
];

/**
 * Curated local image models strictly under permissive Apache-2.0 or MIT licenses.
 * Non-commercial models (e.g. SDXL-Turbo, FLUX.1-dev) are deliberately excluded.
 */
export const SAFE_IMAGE_MODELS: SafeImageModel[] = [
  {
    id: 'sana-sprint-1.6b',
    name: 'Sana-Sprint 1.6B',
    license: 'Apache-2.0',
    vramTier: '4-6gb',
    vramLabel: '4–6 GB VRAM',
    quality: 'turbo',
    steps: 4,
    cfg: 1,
    backends: ['comfyui', 'openai'],
    summary: 'Ultra-fast, lightweight permissive model ideal for laptops and 6 GB GPUs.',
    installHint: 'Place in ComfyUI/models/checkpoints or run via LocalAI diffusers backend.',
  },
  {
    id: 'pixart-sigma',
    name: 'PixArt-Σ (Sigma 1024px)',
    license: 'Apache-2.0',
    vramTier: '4-6gb',
    vramLabel: '4–6 GB VRAM',
    quality: 'standard',
    steps: 20,
    cfg: 4.5,
    backends: ['comfyui', 'sdapi'],
    summary: 'Sharp, prompt-faithful Apache-2.0 transformer with small memory footprint.',
    installHint: 'Use the PixArt-Sigma checkpoint in ComfyUI or Forge.',
  },
  {
    id: 'flux-schnell-gguf',
    name: 'FLUX.1-schnell (GGUF Q4 / NF4)',
    license: 'Apache-2.0',
    vramTier: '6-8gb',
    vramLabel: '6–8 GB VRAM',
    quality: 'turbo',
    steps: 4,
    cfg: 1,
    backends: ['comfyui', 'sdapi'],
    summary: 'Best all-round Apache-2.0 model for 8 GB cards: 4 steps, crisp illustrations & readable styling.',
    installHint: 'Load the FLUX.1-schnell checkpoint in Forge, KoboldCpp, or ComfyUI.',
  },
  {
    id: 'flux-schnell-fp8',
    name: 'FLUX.1-schnell (FP8)',
    license: 'Apache-2.0',
    vramTier: '10gb+',
    vramLabel: '10–16 GB VRAM',
    quality: 'turbo',
    steps: 4,
    cfg: 1,
    backends: ['comfyui', 'sdapi', 'openai'],
    summary: 'Full-fidelity 4-step Apache-2.0 FLUX.1-schnell checkpoint for fast studio-grade assets.',
    installHint: 'Drop flux1-schnell-fp8.safetensors into ComfyUI/models/checkpoints or Forge.',
  },
  {
    id: 'z-image-turbo',
    name: 'Z-Image-Turbo',
    license: 'Apache-2.0',
    vramTier: '10gb+',
    vramLabel: '10–16 GB VRAM',
    quality: 'turbo',
    steps: 8,
    cfg: 1,
    backends: ['comfyui', 'openai'],
    summary: 'Fast Apache-2.0 image model with strong typography and editorial scene composition.',
    installHint: 'Load via ComfyUI or an OpenAI-compatible local image server.',
  },
  {
    id: 'auraflow-v03',
    name: 'AuraFlow v0.3',
    license: 'Apache-2.0',
    vramTier: '10gb+',
    vramLabel: '10–16 GB VRAM',
    quality: 'standard',
    steps: 24,
    cfg: 3.5,
    backends: ['comfyui', 'sdapi'],
    summary: 'Community-trained Apache-2.0 flow-matching model great for painterly environments.',
    installHint: 'Place auraflow_v0.3.safetensors in ComfyUI/models/checkpoints.',
  },
];

async function fetchJsonWithTimeout(url: string, fetchFn: typeof fetch, headers: Record<string, string> = {}, timeoutMs = 1500): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { headers, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Verify connectivity and discover available checkpoints/models for any configured image backend. */
export async function testImageBackend(
  config: { kind: ImageBackendKind; endpoint: string; apiKey?: string },
  fetchFn: typeof fetch = fetch,
): Promise<BackendCheckResult> {
  const t0 = Date.now();
  if (config.kind === 'none') {
    return { ok: true, models: [], message: 'Using built-in procedural vector art (0 GB VRAM).', latencyMs: 0 };
  }
  const base = config.endpoint.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(base)) {
    return { ok: false, models: [], message: 'Enter an http:// or https:// endpoint URL first.', latencyMs: 0 };
  }

  try {
    if (config.kind === 'comfyui') {
      const info = (await fetchJsonWithTimeout(`${base}/object_info/CheckpointLoaderSimple`, fetchFn, {}, 3000)) as {
        CheckpointLoaderSimple?: { input?: { required?: { ckpt_name?: unknown[] } } };
      };
      const rawList = info?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0];
      const models = Array.isArray(rawList) ? rawList.filter((x): x is string => typeof x === 'string').sort() : [];
      return {
        ok: true,
        models,
        latencyMs: Date.now() - t0,
        message: models.length
          ? `Connected to ComfyUI (${models.length} checkpoint${models.length === 1 ? '' : 's'} found).`
          : 'Connected to ComfyUI (no checkpoints reported in CheckpointLoaderSimple).',
      };
    }

    if (config.kind === 'sdapi') {
      const raw = (await fetchJsonWithTimeout(`${base}/sdapi/v1/sd-models`, fetchFn, {}, 3000)) as
        { title?: string; model_name?: string }[] | undefined;
      const models = Array.isArray(raw) ? raw.map((m) => m.model_name || m.title || '').filter(Boolean) : [];
      return {
        ok: true,
        models,
        latencyMs: Date.now() - t0,
        message: models.length
          ? `Connected to SD API (${models.length} model${models.length === 1 ? '' : 's'} available).`
          : 'Connected to SD API server.',
      };
    }

    // OpenAI-compatible Images API
    const headers: Record<string, string> = {};
    if (config.apiKey?.trim()) headers.authorization = `Bearer ${config.apiKey.trim()}`;
    const modelsUrl = /\/models$/i.test(base) ? base : `${base}/models`;
    const raw = (await fetchJsonWithTimeout(modelsUrl, fetchFn, headers, 3500)) as { data?: { id?: string }[] };
    const models = Array.isArray(raw?.data)
      ? raw.data
          .map((m) => m.id ?? '')
          .filter(Boolean)
          .sort()
      : [];
    return {
      ok: true,
      models,
      latencyMs: Date.now() - t0,
      message: models.length ? `Connected (${models.length} models listed).` : 'Endpoint reachable.',
    };
  } catch (err) {
    return {
      ok: false,
      models: [],
      latencyMs: Date.now() - t0,
      message: `Could not reach ${base}: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/** Probe common localhost ports for running Text AI and Image AI servers in parallel. */
export async function probeLocalServices(fetchFn: typeof fetch = fetch): Promise<DiscoveredService[]> {
  const targets: { id: string; label: string; category: 'text' | 'image'; backend: string; endpoint: string; probe: () => Promise<string[]> }[] = [
    {
      id: 'llamacpp',
      label: 'llama.cpp / local server',
      category: 'text',
      backend: 'openai-chat',
      endpoint: 'http://127.0.0.1:8080/v1',
      probe: async () => {
        const d = (await fetchJsonWithTimeout('http://127.0.0.1:8080/v1/models', fetchFn)) as { data?: { id?: string }[] };
        return (d.data ?? []).map((x) => x.id ?? '').filter(Boolean);
      },
    },
    {
      id: 'ollama',
      label: 'Ollama',
      category: 'text',
      backend: 'openai-chat',
      endpoint: 'http://127.0.0.1:11434/v1',
      probe: async () => {
        const d = (await fetchJsonWithTimeout('http://127.0.0.1:11434/v1/models', fetchFn)) as { data?: { id?: string }[] };
        return (d.data ?? []).map((x) => x.id ?? '').filter(Boolean);
      },
    },
    {
      id: 'lmstudio',
      label: 'LM Studio',
      category: 'text',
      backend: 'openai-chat',
      endpoint: 'http://127.0.0.1:1234/v1',
      probe: async () => {
        const d = (await fetchJsonWithTimeout('http://127.0.0.1:1234/v1/models', fetchFn)) as { data?: { id?: string }[] };
        return (d.data ?? []).map((x) => x.id ?? '').filter(Boolean);
      },
    },
    {
      id: 'comfyui',
      label: 'ComfyUI',
      category: 'image',
      backend: 'comfyui',
      endpoint: 'http://127.0.0.1:8188',
      probe: async () => {
        const r = await testImageBackend({ kind: 'comfyui', endpoint: 'http://127.0.0.1:8188' }, fetchFn);
        if (!r.ok) throw new Error(r.message);
        return r.models;
      },
    },
    {
      id: 'forge',
      label: 'SD WebUI / Forge',
      category: 'image',
      backend: 'sdapi',
      endpoint: 'http://127.0.0.1:7860',
      probe: async () => {
        const r = await testImageBackend({ kind: 'sdapi', endpoint: 'http://127.0.0.1:7860' }, fetchFn);
        if (!r.ok) throw new Error(r.message);
        return r.models;
      },
    },
    {
      id: 'koboldcpp',
      label: 'KoboldCpp',
      category: 'image',
      backend: 'sdapi',
      endpoint: 'http://127.0.0.1:5001',
      probe: async () => {
        const r = await testImageBackend({ kind: 'sdapi', endpoint: 'http://127.0.0.1:5001' }, fetchFn);
        if (!r.ok) throw new Error(r.message);
        return r.models;
      },
    },
  ];

  return Promise.all(
    targets.map(async (t) => {
      try {
        const models = await t.probe();
        return {
          id: t.id,
          label: t.label,
          category: t.category,
          backend: t.backend,
          endpoint: t.endpoint,
          reachable: true,
          models,
          note: models.length ? `${models.length} model${models.length === 1 ? '' : 's'} detected` : 'Running on localhost',
        };
      } catch {
        return {
          id: t.id,
          label: t.label,
          category: t.category,
          backend: t.backend,
          endpoint: t.endpoint,
          reachable: false,
          models: [],
          note: 'Not detected on default port',
        };
      }
    }),
  );
}
