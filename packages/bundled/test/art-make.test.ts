import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeComfy, keepPicturesIn, type FakeComfy } from '@lifesim/images';
import { artOf, makeArt, seenCounts } from '../src';
import { artWorld, memoryCache, SERVER } from './art-helpers';

// T-1502: making a world's pictures ahead of time, through a fake ComfyUI: resumable, and most-seen first.
let comfy: FakeComfy;
beforeEach(() => {
  comfy = fakeComfy();
  vi.stubGlobal('fetch', comfy.fetch);
});
afterEach(() => {
  vi.unstubAllGlobals();
  keepPicturesIn(undefined);
});

describe('T-1502: npm run art', () => {
  it('makes every picture of a world once; stopped and run again, nothing made is drawn again', async () => {
    const cache = memoryCache();
    keepPicturesIn(cache);
    const first = await makeArt(artWorld('town', 1, SERVER), { limit: 30 });
    expect(first.made).toBe(30);
    expect(comfy.jobs).toHaveLength(30);
    // The run stops; a new process (fresh stores, the same pictures on disk) runs it again.
    keepPicturesIn(cache);
    let before = 0;
    const again = await makeArt(artWorld('town', 1, SERVER), {
      beforeFirst: async () => {
        before++;
      },
    });
    expect(again).toMatchObject({ total: 138, stored: 30, made: 108, failed: 0 });
    expect(before).toBe(1);
    expect(comfy.jobs).toHaveLength(138);
    // Every job a different picture: nothing was drawn twice.
    expect(new Set(comfy.jobs.map((j) => `${j.seed}|${j.prompt}`)).size).toBe(138);
    // A third run draws nothing and never unloads the chat model.
    keepPicturesIn(cache);
    const third = await makeArt(artWorld('town', 1, SERVER), { beforeFirst: async () => void before++ });
    expect(third).toMatchObject({ stored: 138, made: 0 });
    expect(before).toBe(1);
    expect(comfy.jobs).toHaveLength(138);
  });

  it('SD API draws every adult resident as well as every place, and resumes with no requests', async () => {
    const requests: { prompt: string; negative_prompt: string }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      expect(url).toBe('http://127.0.0.1:5001/sdapi/v1/txt2img');
      requests.push(JSON.parse(String(init.body)));
      return Response.json({ images: ['aW1hZ2U='] });
    });
    const cache = memoryCache();
    keepPicturesIn(cache);
    const api = { source: 'sdapi', endpoint: 'http://127.0.0.1:5001' };
    const world = () => artWorld('town', 1, { scenes: api, portraits: api });
    expect(await makeArt(world())).toMatchObject({ made: 138, failed: 0 });
    const portraits = requests.filter((r) => r.prompt.includes('head-and-shoulders portrait'));
    expect(portraits).toHaveLength(6);
    expect(portraits.every((r) => r.prompt.includes('everyday clothes') && r.negative_prompt.includes('full body'))).toBe(true);
    keepPicturesIn(cache);
    expect(await makeArt(world())).toMatchObject({ stored: 138, made: 0 });
    expect(requests).toHaveLength(138);
  });
  it('--hybrid makes the most-seen set first and leaves the rest for the background queue', async () => {
    keepPicturesIn(memoryCache());
    const counts = seenCounts(artWorld('town', 1, SERVER), 3);
    const g = artWorld('town', 1, SERVER);
    const order: string[] = [];
    const r = await makeArt(g, { counts, hybrid: true, onProgress: (p) => order.push(p.item.key) });
    const seen = artOf(g).filter((i) => !i.perSave && (counts.get(i.key) ?? 0) > 0);
    expect(r.made).toBe(seen.length);
    expect(r.made).toBeGreaterThan(3);
    expect(r.made + r.left.length).toBe(138);
    // Most-seen first.
    const n = order.map((k) => counts.get(k)!);
    expect(n).toEqual([...n].sort((a, b) => b - a));
    expect(r.left.every((i) => !counts.get(i.key))).toBe(true);
  });

  it('with no picture server, nothing is made and each says why', async () => {
    keepPicturesIn(memoryCache());
    comfy.down = true;
    const r = await makeArt(artWorld('town', 1, SERVER), { limit: 1 });
    expect(r.failed).toBeGreaterThan(0);
    expect(r.made).toBe(0);
  });
});
