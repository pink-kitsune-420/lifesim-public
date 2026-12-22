import { describe, expect, it } from 'vitest';
import { blobOf, ComfySource, ImageStore, keyOf, OpenAIImageSource, SdApiSource, type ImageCache, type ImageRequest, type ImageSource } from '../src';

// T-806: the shared picture pipeline. Portraits' own tests cover the plain ComfyUI path.
const PNG = 'data:image/png;base64,' + btoa(String.fromCharCode(137, 80, 78, 71, 1, 2, 3));
const req = (key: string, extra: Partial<ImageRequest> = {}): ImageRequest => ({
  key,
  prompt: 'a café',
  negative: 'people',
  seed: 7,
  width: 64,
  height: 64,
  ...extra,
});

function fakeComfy() {
  const calls: { url: string; body?: BodyInit | null }[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url, body: init?.body });
    if (url.endsWith('/upload/image')) return Response.json({ name: 'lifesim-style-x.png', subfolder: '', type: 'input' });
    if (url.endsWith('/prompt')) return Response.json({ prompt_id: 'j' });
    if (url.includes('/history/j')) return Response.json({ j: { outputs: { out: { images: [{ filename: 'a.png', type: 'temp' }] } } } });
    if (url.includes('/view?')) return new Response(new Uint8Array([1]), { headers: { 'content-type': 'image/png' } });
    return new Response('?', { status: 404 });
  }) as typeof fetch;
  return { f, calls };
}

const memoryCache = (): ImageCache & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, get: async (k) => data.get(k), put: async (k, v) => void data.set(k, v) };
};

describe('ComfyUI with a style reference (the art bible)', () => {
  it('uploads the reference once and routes the model through IPAdapter style transfer', async () => {
    const server = fakeComfy();
    const src = new ComfySource({
      endpoint: 'http://pc:8188',
      checkpoint: 'm.safetensors',
      steps: 6,
      cfg: 2,
      sampler: 'dpmpp_sde',
      fetch: server.f,
      pollMs: 1,
    });
    await src.draw(req('a', { style: { image: PNG, weight: 0.6 } }), new AbortController().signal);
    await src.draw(req('b', { style: { image: PNG, weight: 0.6 } }), new AbortController().signal);
    expect(server.calls.filter((c) => c.url.endsWith('/upload/image'))).toHaveLength(1);
    const upload = server.calls.find((c) => c.url.endsWith('/upload/image'))!.body as FormData;
    expect((upload.get('image') as File).size).toBe(7);
    const graph = JSON.parse(server.calls.find((c) => c.url.endsWith('/prompt'))!.body as string).prompt;
    expect(graph.styleImage.inputs.image).toBe('lifesim-style-x.png');
    expect(graph.ipa.inputs).toMatchObject({ weight: 0.6, weight_type: 'style transfer', image: ['styleImage', 0] });
    expect(graph.sample.inputs).toMatchObject({ model: ['ipa', 0], cfg: 2, sampler_name: 'dpmpp_sde', steps: 6 });
    expect(src.id).toBe('comfyui:m.safetensors:6:2:dpmpp_sde:');
  });

  it('without a reference the graph is the plain one', () => {
    const g = new ComfySource({ endpoint: 'x', checkpoint: 'm', steps: 4 }).workflow(req('a'));
    expect(g.ipa).toBeUndefined();
    expect(g.sample!.inputs.model).toEqual(['ckpt', 0]);
  });

  it('uses VAEEncode img2img and optional ControlNet when an init layout image is supplied', async () => {
    const server = fakeComfy();
    const src = new ComfySource({
      endpoint: 'http://pc:8188',
      checkpoint: 'm.safetensors',
      steps: 8,
      controlNetMapModel: 'control_canny.safetensors',
      fetch: server.f,
      pollMs: 1,
    });
    await src.draw(req('map', { width: 896, height: 512, init: { image: PNG, denoise: 0.52 } }), new AbortController().signal);
    const graph = JSON.parse(server.calls.find((c) => c.url.endsWith('/prompt'))!.body as string).prompt;
    expect(graph.initImage.class_type).toBe('LoadImage');
    expect(graph.initEncode.class_type).toBe('VAEEncode');
    expect(graph.size).toBeUndefined();
    expect(graph.sample.inputs.latent_image).toEqual(['initEncode', 0]);
    expect(graph.sample.inputs.denoise).toBe(0.52);
    expect(graph.mapControlNet.inputs.control_net_name).toBe('control_canny.safetensors');
    expect(graph.mapApply.inputs.strength).toBe(0.75);
  });

  it('a job ComfyUI reports as failed is an error, not a wait until the timeout', async () => {
    const f = (async (url: string) =>
      url.endsWith('/prompt') ? Response.json({ prompt_id: 'j' }) : Response.json({ j: { status: { status_str: 'error' } } })) as typeof fetch;
    await expect(
      new ComfySource({ endpoint: 'x', checkpoint: 'm', steps: 4, fetch: f, pollMs: 1 }).draw(req('a'), new AbortController().signal),
    ).rejects.toThrow(/failed/);
  });
});

describe('the picture queue', () => {
  const recorder = () => {
    const order: string[] = [];
    const src: ImageSource = { id: 's', draw: async (r) => (order.push(r.key), await new Promise((res) => setTimeout(res, 2)), PNG) };
    return { order, src };
  };

  it('the place you are at goes ahead of a background batch', async () => {
    const { order, src } = recorder();
    const store = new ImageStore();
    for (const k of ['b1', 'b2', 'b3']) store.request(req(k), src);
    store.request(req('here'), src, true);
    await store.idle();
    expect(order).toEqual(['b1', 'here', 'b2', 'b3']);
  });

  it('cancel drops what is waiting; a hand-placed picture is kept and found again', async () => {
    const { order, src } = recorder();
    const cache = memoryCache();
    const store = new ImageStore(cache);
    for (const k of ['b1', 'b2', 'b3']) store.request(req(k), src);
    store.cancel();
    await store.idle();
    expect(order).toEqual(['b1']);
    await store.put('own', PNG);
    const again = new ImageStore(cache);
    expect(again.get('own')).toBeUndefined();
    expect(await again.load('own')).toBe(PNG);
    expect(again.get('own')).toBe(PNG);
  });

  it('fresh pictures are made smaller before they are kept', async () => {
    const cache = memoryCache();
    const store = new ImageStore(cache, async (url) => `${url}#small`);
    store.request(req('k'), { id: 's', draw: async () => PNG });
    await store.idle();
    expect(cache.data.get('k')).toBe(`${PNG}#small`);
  });
});

describe('helpers', () => {
  it('keys are stable and change with any part', () => {
    expect(keyOf('s', [1, 'a'])).toBe(keyOf('s', [1, 'a']));
    expect(keyOf('s', [1, 'a'])).not.toBe(keyOf('s', [1, 'b']));
  });
  it('data: URLs become blobs for uploading', async () => {
    expect(new Uint8Array(await blobOf(PNG).arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71, 1, 2, 3]));
    expect(await blobOf('data:image/svg+xml,%3Csvg%2F%3E').text()).toBe('<svg/>');
  });
});

describe('the sdapi picture API (KoboldCpp, Forge, A1111)', () => {
  it('one request with the prompt, seed, size and sampler; the picture comes back as a data: URL', async () => {
    const sent: { url: string; body: Record<string, unknown> }[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      sent.push({ url, body: JSON.parse(String(init!.body)) });
      return Response.json({ images: [btoa('png!')] });
    }) as typeof fetch;
    const src = new SdApiSource({ endpoint: 'http://127.0.0.1:5001/', steps: 8, cfg: 2, sampler: 'Euler a', fetch: f });
    expect(await src.draw(req('k', { width: 896, height: 576 }), new AbortController().signal)).toBe(`data:image/png;base64,${btoa('png!')}`);
    expect(sent[0]!.url).toBe('http://127.0.0.1:5001/sdapi/v1/txt2img');
    expect(sent[0]!.body).toMatchObject({
      prompt: 'a café',
      negative_prompt: 'people',
      seed: 7,
      steps: 8,
      cfg_scale: 2,
      sampler_name: 'Euler a',
      width: 896,
      height: 576,
    });
    expect((src as ImageSource).styles).toBeFalsy();
  });

  it('dispatches /sdapi/v1/img2img with init_images and denoising_strength when req.init is set', async () => {
    const sent: { url: string; body: Record<string, unknown> }[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      sent.push({ url, body: JSON.parse(String(init!.body)) });
      return Response.json({ images: [btoa('map!')] });
    }) as typeof fetch;
    const src = new SdApiSource({ endpoint: 'http://127.0.0.1:5001/', steps: 8, cfg: 5, sampler: 'Euler a', fetch: f });
    await src.draw(req('m', { init: { image: PNG, denoise: 0.5 } }), new AbortController().signal);
    expect(sent[0]!.url).toBe('http://127.0.0.1:5001/sdapi/v1/img2img');
    expect(sent[0]!.body.denoising_strength).toBe(0.5);
    expect(Array.isArray(sent[0]!.body.init_images)).toBe(true);
    expect((sent[0]!.body.init_images as string[])[0]).toBe(PNG.replace(/^data:[^,]+,/, ''));
  });

  it('a refusal or an empty answer is an error', async () => {
    const refuse = new SdApiSource({
      endpoint: 'x',
      steps: 8,
      cfg: 2,
      sampler: 'Euler a',
      fetch: (async () => new Response('busy', { status: 503 })) as typeof fetch,
    });
    await expect(refuse.draw(req('k'), new AbortController().signal)).rejects.toThrow(/HTTP 503/);
    const empty = new SdApiSource({
      endpoint: 'x',
      steps: 8,
      cfg: 2,
      sampler: 'Euler a',
      fetch: (async () => Response.json({ images: [] })) as typeof fetch,
    });
    await expect(empty.draw(req('k'), new AbortController().signal)).rejects.toThrow(/no picture/);
  });
});

describe('OpenAIImageSource', () => {
  it('keeps JSON POST to /images/generations when req.init is omitted', async () => {
    const calls: { url: string; headers: Record<string, string>; body: unknown }[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      calls.push({ url, headers: init?.headers as Record<string, string>, body: init?.body });
      return Response.json({ data: [{ b64_json: btoa('gen!') }] });
    }) as typeof fetch;
    const src = new OpenAIImageSource({ endpoint: 'https://api.example/v1', model: 'gpt-image-1', apiKey: 'sk-test', fetch: f });
    const out = await src.draw(req('g'), new AbortController().signal);
    expect(out).toBe(`data:image/png;base64,${btoa('gen!')}`);
    expect(calls[0]!.url).toBe('https://api.example/v1/images/generations');
    expect(calls[0]!.headers['content-type']).toBe('application/json');
    expect(calls[0]!.headers.authorization).toBe('Bearer sk-test');
    const parsed = JSON.parse(String(calls[0]!.body));
    expect(parsed).toEqual({ prompt: 'a café', size: '64x64', n: 1, model: 'gpt-image-1' });
  });

  it('sends FormData POST to /images/edits with image when only req.init is set', async () => {
    const calls: { url: string; headers: Record<string, string>; form: FormData }[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      calls.push({ url, headers: init?.headers as Record<string, string>, form: init?.body as FormData });
      return Response.json({ data: [{ b64_json: btoa('edit!') }] });
    }) as typeof fetch;
    const src = new OpenAIImageSource({ endpoint: 'https://api.example/v1/images/generations', model: 'flux-edit', fetch: f });
    const out = await src.draw(req('e1', { init: { image: PNG, denoise: 0.52 } }), new AbortController().signal);
    expect(out).toBe(`data:image/png;base64,${btoa('edit!')}`);
    expect(calls[0]!.url).toBe('https://api.example/v1/images/edits');
    expect(calls[0]!.headers['content-type']).toBeUndefined();
    const form = calls[0]!.form;
    expect(form).toBeInstanceOf(FormData);
    expect(form.get('image')).toBeInstanceOf(Blob);
    expect(form.get('image[]')).toBeNull();
    expect(form.get('prompt')).toBe('a café');
    expect(form.get('size')).toBe('64x64');
    expect(form.get('n')).toBe('1');
    expect(form.get('model')).toBe('flux-edit');
    expect(form.get('response_format')).toBe('b64_json');
  });

  it('sends image[] init and reference when both req.init and req.characterRef are set', async () => {
    const calls: { url: string; form: FormData }[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      calls.push({ url, form: init?.body as FormData });
      return Response.json({ data: [{ b64_json: btoa('ref!') }] });
    }) as typeof fetch;
    const src = new OpenAIImageSource({ endpoint: 'https://api.example/v1/', model: 'gpt-image-1', fetch: f });
    await src.draw(req('e2', { init: { image: PNG, denoise: 0.52 }, characterRef: { image: PNG, weight: 0.65 } }), new AbortController().signal);
    expect(calls[0]!.url).toBe('https://api.example/v1/images/edits');
    const imgs = calls[0]!.form.getAll('image[]');
    expect(imgs).toHaveLength(2);
    expect(calls[0]!.form.get('response_format')).toBeNull();
  });
});

describe('T-1506: a reset lets go of the GPU', () => {
  it('a picture stuck on a server that lost the job is aborted when the store is reset, and the next one draws', async () => {
    let lost = true;
    const stuck = {
      id: 'stuck',
      draw: (_req: unknown, signal: AbortSignal) =>
        new Promise<string>((res, rej) => {
          if (!lost) return res('data:image/png;base64,AA==');
          signal.addEventListener('abort', () => rej(new Error('Cancelled.')));
        }),
    };
    const store = new ImageStore();
    const req = (key: string) => ({ key, prompt: key, negative: '', seed: 1, width: 8, height: 8 });
    store.request(req('a'), stuck);
    await new Promise((r) => setTimeout(r, 10));
    expect(store.status().drawing).toBe(true);
    store.reset();
    lost = false;
    store.request(req('b'), stuck);
    await store.idle();
    expect(store.get('b')).toBeTruthy();
    expect(store.status().lastError).toBeNull();
  });
});
