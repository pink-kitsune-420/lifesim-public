import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeComfy, gpu, keepPicturesIn, type FakeComfy } from '@lifesim/images';
import { OpenAIProvider } from '@lifesim/mod-ai';
import { artOf, artQueueOrder, queueArt } from '../src';
import { artWorld, memoryCache, SERVER } from './art-helpers';

// T-1506: during play pictures are made in the background, what you're about to see first, taking turns with the
// chat model: a reply never waits for a picture, no picture starts while a reply is being written, the server frees
// its memory for the model between pictures, and the queue carries on after.
let comfy: FakeComfy;
const MODEL_MS = 30;
const chat = async (url: string) => {
  await new Promise((r) => setTimeout(r, MODEL_MS));
  if (url.endsWith('/models')) return Response.json({ data: [{ id: 'test-9b' }] });
  return Response.json({ model: 'test-9b', choices: [{ message: { content: 'Hi there.' }, finish_reason: 'stop' }] });
};
beforeEach(() => {
  comfy = fakeComfy('http://127.0.0.1:8188', 120);
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    return url.startsWith('http://127.0.0.1:8080') ? chat(url) : comfy.fetch(input, init);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  keepPicturesIn(undefined);
});
const model = () =>
  new OpenAIProvider({ enabled: true, endpoint: 'http://127.0.0.1:8080/v1', model: 'test-9b', apiKey: '', timeout: 5, structured: 'json_schema' });

describe('T-1506: the background queue and GPU turn-taking', () => {
  it('what you see now first, then this place and the people here, then places nearest first', () => {
    const g = artWorld('city', 1, SERVER);
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    const order = artQueueOrder(g);
    expect(order).toHaveLength(artOf(g).length);
    const now = new Set(g.content.art.all().flatMap((d) => d.seenNow?.(g) ?? []));
    expect(order.slice(0, now.size).every((i) => now.has(i.key))).toBe(true);
    // All 12 of the café before anywhere else.
    const firstOther = order.findIndex((i) => i.kind === 'place' && i.subject !== 'oldtown.cafe');
    expect(order.slice(0, firstOther).filter((i) => i.kind === 'place')).toHaveLength(12);
  });

  it('a reply never waits for a picture; no picture starts meanwhile; memory is freed; the queue resumes', { timeout: 15000 }, async () => {
    keepPicturesIn(memoryCache());
    const g = artWorld('town', 1, SERVER);
    const ai = model();
    expect(queueArt(g)).toBe(127);
    // A picture is being drawn (120 ms each).
    await vi.waitFor(() => expect(comfy.active).toBe(1));
    const t = Date.now();
    const jobsAtStart = comfy.jobs.length;
    const r = await ai.complete({ messages: [{ role: 'user', content: 'Hello' }] });
    const took = Date.now() - t;
    expect(r.ok).toBe(true);
    // The reply took the model's time, not the picture's (the model server is a separate fake; nothing in the
    // game made the reply wait for the picture queue).
    expect(took).toBeLessThan(120);
    // Nothing new was started while the reply held the GPU.
    expect(comfy.jobs.length).toBe(jobsAtStart);
    expect(gpu.held).toBe(false);
    // ComfyUI is polled each second: the picture in hand finishes, then and its server was asked to free memory for the model.
    await vi.waitFor(() => expect(comfy.frees).toBe(1), { timeout: 4000 });
    // The queue carries on: more pictures, one at a time.
    await vi.waitFor(() => expect(comfy.jobs.length).toBeGreaterThan(jobsAtStart + 2), { timeout: 4000 });
    comfy.delayMs = 0;
    expect(comfy.maxActive).toBe(1);
    for (const d of g.content.art.all()) d.pause?.(true);
  });

  it('pictures from two mods never share the GPU, and take their turns in the one order', async () => {
    keepPicturesIn(memoryCache());
    comfy.delayMs = 0;
    const g = artWorld('town', 1, SERVER);
    g.emit('move', { who: 'player', to: 'harbour.anchor' });
    const order = artQueueOrder(g).map((i) => `${i.request.seed}|${i.request.prompt}`);
    queueArt(g);
    await vi.waitFor(() => expect(comfy.jobs.length).toBeGreaterThan(40), { timeout: 10000 });
    expect(comfy.maxActive).toBe(1);
    // Places and portraits interleave exactly as the order says (the Anchor and the people in it first).
    expect(comfy.jobs.slice(0, 40).map((j) => `${j.seed}|${j.prompt}`)).toEqual(order.slice(0, 40));
    for (const d of g.content.art.all()) d.pause?.(true);
  });
});
