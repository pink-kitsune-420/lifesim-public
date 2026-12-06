// A fake ComfyUI for e2e (T-806, T-1504): page routes answering ComfyUI's HTTP API with a real PNG.
import { deflateSync } from 'node:zlib';
import type { Page, Route } from '@playwright/test';

/** A photo-sized PNG (noise does not compress), so the app's make-it-smaller step has something to do. */
export const PNG = png(640, 400);
/** A small one, for runs of many pictures. */
export const SMALL_PNG = png(96, 64);

export function png(w: number, h: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const t = Buffer.concat([Buffer.from(type), data]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(t));
    return Buffer.concat([len, t, sum]);
  };
  const raw = Buffer.alloc((w * 3 + 1) * h);
  let seed = 7;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      seed = (seed * 1103515245 + 12345) >>> 0;
      const i = y * (w * 3 + 1) + 1 + x * 3;
      raw[i] = (x / 3 + (seed & 31)) & 255;
      raw[i + 1] = (y / 2 + ((seed >> 5) & 31)) & 255;
      raw[i + 2] = (140 + ((seed >> 10) & 31)) & 255;
    }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

interface Job {
  graph: Record<string, { class_type: string; inputs: Record<string, unknown> }>;
}

/** `body`: the picture every job returns (a smaller one keeps a long run quick). `hold`: answer no job until it is false. */
export async function fakeComfy(page: Page, o: { body?: Buffer } = {}) {
  const jobs: Job[] = [];
  const uploads: string[] = [];
  const state = { jobs, uploads, hold: false };
  await page.route('http://127.0.0.1:8188/**', async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname === '/prompt') {
      jobs.push({ graph: (req.postDataJSON() as { prompt: Job['graph'] }).prompt });
      return route.fulfill({ json: { prompt_id: `job-${jobs.length}` } });
    }
    if (url.pathname === '/upload/image') {
      uploads.push(req.headers()['content-type'] ?? '');
      return route.fulfill({ json: { name: 'lifesim-style-ref.png', subfolder: '', type: 'input' } });
    }
    const id = url.pathname.match(/^\/history\/(.+)$/)?.[1];
    if (id && state.hold) return route.fulfill({ json: {} });
    if (id) return route.fulfill({ json: { [id]: { outputs: { out: { images: [{ filename: `${id}.png`, subfolder: '', type: 'temp' }] } } } } });
    if (url.pathname === '/view') return route.fulfill({ body: o.body ?? PNG, contentType: 'image/png' });
    return route.fulfill({ status: 404, body: 'no' });
  });
  return state;
}

/** A fresh game store, with the picture mods on and a checkpoint set (`mods`: which picture mods). */
export async function fresh(page: Page, mods: string[] = ['scenes'], o: { background?: boolean } = {}) {
  await page.goto('/');
  await page.evaluate(
    async ({ mods, background }) => {
      localStorage.clear();
      // The background queue (T-1506) is off unless a test asks: they count jobs.
      localStorage.setItem('lifesim.pictures.background.v1', background ? 'on' : 'off');
      const defaults = ['city', 'weather', 'transport', 'drama', 'health', 'style', 'bank', 'learning', 'aspirations', 'phone', 'ai', 'ai-dialogue'];
      localStorage.setItem('lifesim.mods.v1', JSON.stringify([...defaults, ...mods]));
      localStorage.setItem(
        'lifesim.settings.v1',
        JSON.stringify({ scenes: { checkpoint: 'fake-xl.safetensors' }, portraits: { checkpoint: 'fake-xl.safetensors' } }),
      );
      await new Promise<void>((resolve) => {
        const r = indexedDB.deleteDatabase('lifesim');
        r.onsuccess = r.onerror = r.onblocked = () => resolve();
      });
    },
    { mods, background: o.background },
  );
  await page.reload();
}
