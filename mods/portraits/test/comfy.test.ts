import { describe, expect, it } from 'vitest';
import { ComfySource, PlaceholderSource, PortraitStore, type PortraitRequest, type PortraitSource } from '../src';

// T-703: the ComfyUI client against a fake server, and the queue that draws one picture at a time.
const req = (key = 'k1', prompt = 'portrait of a 30-year-old woman, someone with long red hair'): PortraitRequest => ({
  key,
  prompt,
  negative: 'watermark',
  seed: 1234,
  width: 512,
  height: 512,
});

function fakeComfy(opts: { readyAfter?: number; fail?: 'refuse' | 'down' } = {}) {
  const calls: { url: string; body?: unknown }[] = [];
  let polls = 0;
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url, body: init?.body ? JSON.parse(init.body as string) : undefined });
    if (opts.fail === 'down') throw new TypeError('fetch failed');
    if (url.endsWith('/prompt')) return opts.fail === 'refuse' ? new Response('no', { status: 400 }) : Response.json({ prompt_id: 'job-1' });
    if (url.includes('/history/job-1')) {
      polls++;
      if (polls < (opts.readyAfter ?? 2)) return Response.json({});
      return Response.json({ 'job-1': { outputs: { out: { images: [{ filename: 'a.png', subfolder: '', type: 'temp' }] } } } });
    }
    if (url.includes('/view?')) return new Response(new Uint8Array([137, 80, 78, 71]), { headers: { 'content-type': 'image/png' } });
    return new Response('?', { status: 404 });
  }) as typeof fetch;
  return { f, calls, polls: () => polls };
}

describe('ComfyUI portraits', () => {
  it('queues the graph with the checkpoint, the fixed seed and the prompt, waits, and returns the picture', async () => {
    const server = fakeComfy({ readyAfter: 3 });
    const src = new ComfySource({ endpoint: 'http://127.0.0.1:8188/', checkpoint: 'my-model.safetensors', steps: 12, fetch: server.f, pollMs: 1 });
    const url = await src.draw(req(), new AbortController().signal);
    expect(url).toBe(`data:image/png;base64,${btoa(String.fromCharCode(137, 80, 78, 71))}`);
    const post = server.calls[0]!;
    expect(post.url).toBe('http://127.0.0.1:8188/prompt');
    const graph = (post.body as { prompt: Record<string, { class_type: string; inputs: Record<string, unknown> }> }).prompt;
    expect(graph.ckpt!.inputs.ckpt_name).toBe('my-model.safetensors');
    expect(graph.sample!.inputs).toMatchObject({ seed: 1234, steps: 12 });
    expect(graph.pos!.inputs.text).toContain('long red hair');
    expect(graph.neg!.inputs.text).toBe('watermark');
    expect(graph.out!.class_type).toBe('PreviewImage');
    expect(server.polls()).toBe(3);
    expect(server.calls.at(-1)!.url).toBe('http://127.0.0.1:8188/view?filename=a.png&subfolder=&type=temp');
  });

  it('a refused job or an unreachable server is an error the store records, and initials stay', async () => {
    for (const fail of ['refuse', 'down'] as const) {
      const store = new PortraitStore();
      const src = new ComfySource({ endpoint: 'http://127.0.0.1:8188', checkpoint: 'm', steps: 20, fetch: fakeComfy({ fail }).f, pollMs: 1 });
      store.request(req(), src);
      await store.idle();
      expect(store.get('k1')).toBeUndefined();
      expect(store.status()).toMatchObject({ ready: 0, failed: 1 });
      expect(store.status().lastError).toMatch(fail === 'refuse' ? /refused/ : /fetch failed/);
      // Not retried straight away (no hammering a server that is down).
      store.request(req(), src);
      expect(store.status().waiting).toBe(0);
    }
  });

  it('the store draws one picture at a time, once per key, and says when one is ready', async () => {
    let running = 0;
    let most = 0;
    const slow: PortraitSource = {
      id: 'slow',
      async draw(r) {
        running++;
        most = Math.max(most, running);
        await new Promise((res) => setTimeout(res, 5));
        running--;
        return new PlaceholderSource().draw(r);
      },
    };
    const store = new PortraitStore();
    let changes = 0;
    store.onChange(() => changes++);
    for (const k of ['a', 'b', 'c', 'a', 'b']) store.request(req(k), slow);
    await store.idle();
    expect(most).toBe(1);
    expect(store.drawn).toBe(3);
    expect(changes).toBe(3);
    expect(store.get('a')).toMatch(/^data:image\/svg\+xml,/);
    store.request(req('a'), slow);
    await store.idle();
    expect(store.drawn).toBe(3);
  });

  it('a cache serves pictures without drawing them again', async () => {
    const saved = new Map<string, string>();
    const cache = { get: async (k: string) => saved.get(k), put: async (k: string, v: string) => void saved.set(k, v) };
    const first = new PortraitStore(cache);
    first.request(req('x'), new PlaceholderSource());
    await first.idle();
    const second = new PortraitStore(cache);
    second.request(req('x'), new PlaceholderSource());
    await second.idle();
    expect(second.drawn).toBe(0);
    expect(second.get('x')).toBe(first.get('x'));
  });
});
