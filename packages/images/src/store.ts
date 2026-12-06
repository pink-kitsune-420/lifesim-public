// Finished pictures by key, and a queue that draws one at a time (the GPU or CPU is shared with everything else).
import { lookOf, type ImageRequest, type ImageSource } from './source';
import { gpu } from './turns';

/** Where finished pictures are kept between visits: the saves' storage (T-806), or IndexedDB. */
export interface ImageCache {
  get(key: string): Promise<string | undefined>;
  put(key: string, url: string): Promise<void>;
  /** Optional: remove pictures (Clear pictures). */
  del?(keys: string[]): Promise<void>;
  /** Optional: list stored keys with a prefix. */
  keys?(prefix: string): Promise<string[]>;
}

const RETRY_MS = 2 * 60_000;

export interface StoreStatus {
  /** Paused by the player (T-1504): nothing new starts. */
  paused: boolean;
  ready: number;
  drawing: boolean;
  waiting: number;
  failed: number;
  lastError: string | null;
}

export class ImageStore {
  private readonly ready = new Map<string, string>();
  private readonly failed = new Map<string, number>();
  private queued = new Map<string, { req: ImageRequest; source: ImageSource }>();
  private readonly listeners = new Set<() => void>();
  private busy: string | null = null;
  /** Being looked for (by key or look) before it is queued. */
  private finding = new Set<string>();
  /** Looked for with no source to draw it: not looked for again until something is put. */
  private missing = new Set<string>();
  private paused = false;
  /** The picture being drawn: aborted when the store is reset (another world or storage), so it can't hold the GPU. */
  private ctl: AbortController | null = null;
  /** Between taking a picture off the queue and asking the GPU for a turn (T-1506). */
  private preparing = false;
  private gen = 0;
  private idleWaiters: (() => void)[] = [];
  /** Pictures actually drawn (not loaded from the cache). */
  drawn = 0;
  lastError: string | null = null;

  /**
   * @param cache keeps pictures between visits
   * @param shrink optional: make a fresh picture smaller before it is kept (a PNG from ComfyUI to a JPEG)
   */
  constructor(
    private cache?: ImageCache,
    private shrink?: (url: string) => Promise<string>,
  ) {
    gpu.preparing.add(() => this.preparing || (!this.busy && !this.paused && this.queued.size > 0));
  }

  get(key: string): string | undefined {
    return this.ready.get(key);
  }

  /** True while `key` is waiting or being drawn. */
  pending(key: string): boolean {
    return this.busy === key || this.queued.has(key) || this.finding.has(key);
  }

  /**
   * Show this picture when it can be had (T-1503): found among stored pictures (by key, or the same look made for
   * another save, an art pack or another server), else drawn by `source` if there is one.
   */
  want(req: ImageRequest, source?: ImageSource, first = false): void {
    if (this.ready.has(req.key) || this.pending(req.key) || (!source && this.missing.has(req.key))) return;
    this.finding.add(req.key);
    void this.find(req).then((url) => {
      this.finding.delete(req.key);
      if (!url && source) this.request(req, source, first);
      else {
        if (!url) this.missing.add(req.key);
        this.settle();
      }
    });
  }

  /**
   * Queue a picture unless it is ready, queued, being drawn, or failed in the last two minutes. `first` puts it at
   * the front (the place you are at, ahead of a background batch).
   */
  request(req: ImageRequest, source: ImageSource, first = false): void {
    if (this.ready.has(req.key) || this.busy === req.key) return;
    if (this.queued.has(req.key)) {
      if (first) this.queued = new Map([[req.key, this.queued.get(req.key)!], ...this.queued]);
      return;
    }
    const failedAt = this.failed.get(req.key);
    if (failedAt !== undefined && Date.now() - failedAt < RETRY_MS) return;
    // What you're looking at now goes before everything ranked.
    const ranked = first && req.rank === undefined ? { ...req, rank: -1 } : req;
    if (first) this.queued = new Map([[req.key, { req: ranked, source }], ...this.queued]);
    else this.queued.set(req.key, { req: ranked, source });
    void this.pump();
  }

  /** Drop everything still waiting (the picture being drawn finishes). */
  cancel(): void {
    this.queued.clear();
    this.notify();
  }

  /** Forget pictures held in memory (after the cache was cleared). */
  forget(keys?: string[]): void {
    if (!keys) this.ready.clear();
    else for (const k of keys) this.ready.delete(k);
    this.notify();
  }

  /** Put a picture in place by hand (not drawn): the player's own, or one from an art pack (with its request: found by look too). */
  async put(key: string, url: string, req?: ImageRequest): Promise<void> {
    this.ready.set(key, url);
    this.missing.clear();
    await this.cache?.put(key, url).catch(() => undefined);
    if (req) await this.cache?.put(lookOf(req), key).catch(() => undefined);
    this.notify();
  }

  /** Keep a picture by its look alone (T-1605): a request with the same look finds it later. */
  async keep(look: string, url: string): Promise<void> {
    const key = `k${look}`;
    await this.cache?.put(key, url).catch(() => undefined);
    if (!(await this.cache?.get(look).catch(() => undefined))) await this.cache?.put(look, key).catch(() => undefined);
    this.missing.clear();
    this.notify();
  }

  /**
   * Find a picture without drawing (T-1503): by its key, or one already made of the same look (another save, an art
   * pack, another server). Found, it is ready under this key.
   */
  async find(req: ImageRequest): Promise<string | undefined> {
    const have = this.ready.get(req.key);
    if (have) return have;
    let url = await this.cache?.get(req.key).catch(() => undefined);
    if (!url) {
      const other = await this.cache?.get(lookOf(req)).catch(() => undefined);
      if (other && other !== req.key) url = this.ready.get(other) ?? (await this.cache?.get(other).catch(() => undefined));
    }
    if (!url && req.previous) url = await this.find(req.previous);
    if (url) {
      this.ready.set(req.key, url);
      this.notify();
    }
    return url;
  }

  /** Pictures stored before looks were kept (T-1503 migration): keep each one found under its look too. */
  async rememberLooks(reqs: ImageRequest[]): Promise<number> {
    let n = 0;
    for (const req of reqs) {
      const look = lookOf(req);
      if (await this.cache?.get(look).catch(() => undefined)) continue;
      if (!(await this.cache?.get(req.key).catch(() => undefined))) continue;
      await this.cache?.put(look, req.key).catch(() => undefined);
      n++;
    }
    return n;
  }

  /** Look in the cache only, without drawing. */
  async load(key: string): Promise<string | undefined> {
    const have = this.ready.get(key);
    if (have) return have;
    const url = await this.cache?.get(key).catch(() => undefined);
    if (url) {
      this.ready.set(key, url);
      this.notify();
    }
    return url;
  }

  /** Stop starting pictures (the one being drawn finishes), or go on. */
  pause(paused: boolean): void {
    this.paused = paused;
    this.notify();
    if (!paused) void this.pump();
  }

  status(): StoreStatus {
    return {
      paused: this.paused,
      ready: this.ready.size,
      drawing: this.busy !== null,
      waiting: this.queued.size,
      failed: this.failed.size,
      lastError: this.lastError,
    };
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Resolves when nothing is queued or being drawn (tests). */
  idle(): Promise<void> {
    if (!this.busy && this.queued.size === 0 && this.finding.size === 0) return Promise.resolve();
    return new Promise((res) => this.idleWaiters.push(res));
  }

  /** Forget everything (tests, or a new cache). */
  reset(cache?: ImageCache, shrink?: (url: string) => Promise<string>): void {
    this.ready.clear();
    this.failed.clear();
    this.ctl?.abort();
    this.gen++;
    this.busy = null;
    this.ctl = null;
    this.preparing = false;
    this.queued.clear();
    this.finding.clear();
    this.missing.clear();
    this.paused = false;
    this.drawn = 0;
    this.lastError = null;
    this.cache = cache;
    this.shrink = shrink;
  }

  /** The cache pictures are kept in (Clear pictures removes keys from it). */
  get storage(): ImageCache | undefined {
    return this.cache;
  }

  /** Everyone waiting for idle hears it, once nothing is queued, drawn or looked for. */
  private settle(): void {
    if (this.busy || this.queued.size || this.finding.size) return;
    const w = this.idleWaiters;
    this.idleWaiters = [];
    for (const res of w) res();
  }

  private notify(): void {
    for (const fn of this.listeners) fn();
  }

  private async pump(): Promise<void> {
    if (this.busy || this.paused) return;
    const next = this.queued.entries().next();
    if (next.done) return this.settle();
    const [key, { req, source }] = next.value;
    this.queued.delete(key);
    // A reset (another world or storage) starts a new generation: this picture's ending then changes nothing.
    const gen = this.gen;
    const mine = () => gen === this.gen;
    this.busy = key;
    this.preparing = true;
    const ctl = (this.ctl = new AbortController());
    try {
      let url = await this.find(req);
      if (!url) {
        // One picture at a time on the GPU, and never while a reply holds it (T-1506).
        this.preparing = false;
        url = await gpu.picture(async () => {
          if (ctl.signal.aborted) throw new Error('Cancelled.');
          const taken = gpu.taken;
          const drawn = await source.draw(req, ctl.signal);
          // Keeping this one and taking the next off the queue: the GPU's next turn waits for us.
          if (mine()) this.preparing = true;
          // The model wanted the GPU while this was drawn: let the server free its memory for the model's turn.
          if ((gpu.held || gpu.taken > taken) && source.free) {
            gpu.freed++;
            await source.free();
          }
          return drawn;
        }, req.rank);
        if (!mine()) return;
        this.drawn++;
        if (this.shrink) url = await this.shrink(url).catch(() => url!);
        await this.cache?.put(key, url).catch(() => undefined);
        await this.cache?.put(lookOf(req), key).catch(() => undefined);
      }
      if (!mine()) return;
      this.ready.set(key, url);
      this.failed.delete(key);
      this.lastError = null;
    } catch (err) {
      if (!mine()) return;
      this.failed.set(key, Date.now());
      this.lastError = err instanceof Error ? err.message : String(err);
    } finally {
      if (mine()) {
        this.busy = null;
        this.ctl = null;
        this.preparing = false;
      }
    }
    this.notify();
    void this.pump();
  }
}

/** IndexedDB, when the platform has it. */
export function browserCache(db = 'lifesim-portraits'): ImageCache | undefined {
  if (typeof indexedDB === 'undefined') return undefined;
  const open = () =>
    new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open(db, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('pictures');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  let conn: Promise<IDBDatabase> | undefined;
  const run = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) =>
    (conn ??= open()).then(
      (d) =>
        new Promise<T>((res, rej) => {
          const req = fn(d.transaction('pictures', mode).objectStore('pictures'));
          req.onsuccess = () => res(req.result);
          req.onerror = () => rej(req.error);
        }),
    );
  return {
    get: (key) => run<string | undefined>('readonly', (s) => s.get(key) as IDBRequest<string | undefined>),
    put: (key, url) => run('readwrite', (s) => s.put(url, key)).then(() => undefined),
  };
}

// ---- where pictures are kept: chosen once by the app (T-806) ----

const stores = new Set<ImageStore>();
let where: { cache?: ImageCache; shrink?: (url: string) => Promise<string> } = {};

/** A store that follows `keepPicturesIn`: mods create theirs with this. Pictures stay in memory until then. */
export function managedStore(): ImageStore {
  const s = new ImageStore(where.cache, where.shrink);
  stores.add(s);
  return s;
}

/** The app says where pictures live (with the saves), and how to make fresh ones smaller. */
export function keepPicturesIn(cache: ImageCache | undefined, shrink?: (url: string) => Promise<string>): void {
  where = { cache, shrink };
  for (const s of stores) s.reset(cache, shrink);
}
