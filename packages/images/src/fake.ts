// A fake ComfyUI for tests (T-1502): the HTTP API the ComfySource uses, in memory. Each picture is a few distinct
// bytes (its seed), so tests can tell pictures apart. Install with `globalThis.fetch = fake.fetch` (or vi.stubGlobal).

export interface FakeComfy {
  fetch: typeof fetch;
  /** Every job queued, with its graph. */
  jobs: { id: string; seed: number; prompt: string }[];
  /** Times /free was called. */
  frees: number;
  /** While true, jobs fail. */
  down: boolean;
  /** Milliseconds each picture takes. */
  delayMs: number;
  /** Jobs being drawn right now (more than 1 means two pictures shared the GPU). */
  active: number;
  maxActive: number;
}

export function fakeComfy(base = 'http://127.0.0.1:8188', delayMs = 0): FakeComfy {
  const done = new Map<string, number>();
  const fake: FakeComfy = {
    jobs: [],
    frees: 0,
    down: false,
    delayMs,
    active: 0,
    maxActive: 0,
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.startsWith(base)) throw new TypeError(`fetch failed: ${url}`);
      if (fake.down) throw new TypeError('fetch failed: ECONNREFUSED');
      const path = url.slice(base.length);
      if (path === '/prompt') {
        const graph = JSON.parse(String(init?.body)).prompt as Record<string, { class_type: string; inputs: Record<string, unknown> }>;
        const node = (t: string) => Object.values(graph).find((n) => n.class_type === t);
        const seed = Number(node('KSampler')?.inputs.seed ?? 0);
        const prompt = String(Object.values(graph).find((n) => n.class_type === 'CLIPTextEncode')?.inputs.text ?? '');
        const id = `job${fake.jobs.length + 1}`;
        fake.jobs.push({ id, seed, prompt });
        fake.active++;
        fake.maxActive = Math.max(fake.maxActive, fake.active);
        const finish = () => {
          fake.active--;
          done.set(id, seed);
        };
        if (fake.delayMs > 0) setTimeout(finish, fake.delayMs);
        else finish();
        return Response.json({ prompt_id: id });
      }
      const h = path.match(/^\/history\/(.+)$/);
      if (h) {
        const id = decodeURIComponent(h[1]!);
        if (!done.has(id)) return Response.json({});
        return Response.json({ [id]: { outputs: { out: { images: [{ filename: `${id}.png`, subfolder: '', type: 'temp' }] } } } });
      }
      if (path.startsWith('/view?')) {
        const id = new URLSearchParams(path.slice(6)).get('filename')!.replace(/\.png$/, '');
        const seed = done.get(id) ?? 0;
        return new Response(new Uint8Array([137, 80, 78, 71, seed & 255, (seed >> 8) & 255, (seed >> 16) & 255, (seed >> 24) & 255]), {
          headers: { 'content-type': 'image/png' },
        });
      }
      if (path === '/free') {
        fake.frees++;
        return Response.json({});
      }
      if (path === '/upload/image') return Response.json({ name: 'style.png' });
      return new Response('not found', { status: 404 });
    },
  };
  return fake;
}
