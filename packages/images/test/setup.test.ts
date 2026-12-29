import { describe, expect, it } from 'vitest';
import {
  IMAGE_BACKEND_PRESETS,
  OpenAIImageSource,
  probeLocalServices,
  SAFE_IMAGE_MODELS,
  testImageBackend,
  VIDEO_BACKENDS,
  videoBackendsFor,
} from '../src';

describe('MIT/Apache-2.0 Image Setup & OpenAIImageSource', () => {
  it('only recommends strictly Apache-2.0 or MIT licensed image models across VRAM tiers', () => {
    expect(SAFE_IMAGE_MODELS.length).toBeGreaterThanOrEqual(5);
    for (const m of SAFE_IMAGE_MODELS) {
      expect(['Apache-2.0', 'MIT']).toContain(m.license);
      expect(m.name.toLowerCase()).not.toContain('sdxl-turbo');
      expect(m.name.toLowerCase()).not.toContain('flux.1-dev');
      // OpenRAIL++: commercial use, but with conditions.
      expect(m.name.toLowerCase()).not.toContain('pixart');
      // Needs Google's Gemma 2, which has terms of its own.
      expect(m.name.toLowerCase()).not.toContain('sana');
    }
    expect(IMAGE_BACKEND_PRESETS.some((p) => p.kind === 'comfyui')).toBe(true);
    expect(IMAGE_BACKEND_PRESETS.some((p) => p.kind === 'openai')).toBe(true);
    expect(IMAGE_BACKEND_PRESETS.some((p) => p.kind === 'none')).toBe(true);
  });

  it('offers only video models under an open licence, and keeps what somebody had set up', () => {
    for (const b of VIDEO_BACKENDS) if (b.id.startsWith('comfy')) expect(['Apache-2.0', 'MIT'], b.label).toContain(b.license);
    expect(VIDEO_BACKENDS.map((b) => b.id)).not.toContain('comfy-ltx');
    expect(videoBackendsFor('comfy-wan')).toHaveLength(VIDEO_BACKENDS.length);
    expect(videoBackendsFor('comfy-ltx').at(-1)).toEqual({ id: 'comfy-ltx', label: 'ComfyUI · LTX-Video (check its licence)' });
  });

  it('draws images via OpenAI-compatible /images/generations (b64_json)', async () => {
    const mockFetch = (async (url: string, init?: RequestInit) => {
      expect(String(url)).toBe('http://127.0.0.1:8080/v1/images/generations');
      const headers = init?.headers as Record<string, string>;
      expect(headers.authorization).toBe('Bearer test-key');
      return new Response(JSON.stringify({ data: [{ b64_json: 'iVBORw0KGgo=' }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    const src = new OpenAIImageSource({ endpoint: 'http://127.0.0.1:8080/v1', model: 'flux-schnell', apiKey: 'test-key', fetch: mockFetch });
    const dataUrl = await src.draw(
      { key: 'k1', prompt: 'red bicycle', negative: '', seed: 1, width: 512, height: 512 },
      new AbortController().signal,
    );
    expect(dataUrl).toBe('data:image/png;base64,iVBORw0KGgo=');
  });

  it('tests ComfyUI, SD API, OpenAI, and probes local services cleanly', async () => {
    const mockFetch = (async (url: string) => {
      const u = String(url);
      if (u.includes(':8188/object_info/CheckpointLoaderSimple')) {
        return Response.json({
          CheckpointLoaderSimple: { input: { required: { ckpt_name: [['flux1-schnell-fp8.safetensors', 'sana-sprint.safetensors']] } } },
        });
      }
      if (u.includes(':7860/sdapi/v1/sd-models')) {
        return Response.json([{ model_name: 'flux1-schnell-gguf' }]);
      }
      if (u.includes(':11434/v1/models')) {
        return Response.json({ data: [{ id: 'qwen2.5:7b' }] });
      }
      throw new Error('ECONNREFUSED');
    }) as typeof fetch;

    const comfy = await testImageBackend({ kind: 'comfyui', endpoint: 'http://127.0.0.1:8188' }, mockFetch);
    expect(comfy.ok).toBe(true);
    expect(comfy.models).toEqual(['flux1-schnell-fp8.safetensors', 'sana-sprint.safetensors']);

    const forge = await testImageBackend({ kind: 'sdapi', endpoint: 'http://127.0.0.1:7860' }, mockFetch);
    expect(forge.ok).toBe(true);
    expect(forge.models).toEqual(['flux1-schnell-gguf']);

    const offline = await testImageBackend({ kind: 'none', endpoint: '' }, mockFetch);
    expect(offline.ok).toBe(true);

    const probed = await probeLocalServices(mockFetch);
    expect(probed.find((s) => s.id === 'ollama')?.reachable).toBe(true);
    expect(probed.find((s) => s.id === 'comfyui')?.reachable).toBe(true);
    expect(probed.find((s) => s.id === 'forge')?.reachable).toBe(true);
    expect(probed.find((s) => s.id === 'koboldcpp')?.reachable).toBe(false);
  });
});
