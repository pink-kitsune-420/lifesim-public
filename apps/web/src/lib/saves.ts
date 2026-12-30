// Save slots on a key-value backend (IndexedDB in the browser, memory in tests). One save is split into a small
// meta record, the current state (world, rng, mods) and the event log in fixed-size chunks, so autosaving after
// every action writes the state and the newest chunk instead of the whole history.
//
//   slot:<id>       SlotMeta
//   state:<id>      SaveState
//   log:<id>:<n>    GameEvent[] (events n*CHUNK .. n*CHUNK+CHUNK-1)
//   lock:<id>       SlotLock: the device that has the life open (T-804)

import { dayOf, type Game, type GameEvent, type SaveFile } from '@lifesim/engine';
import { boardResumeLabel } from '@lifesim/bundled';

export const CHUNK = 1000;

export interface KV {
  get<T>(key: string): Promise<T | undefined>;
  /** Optional batched read in a single transaction (faster on long IndexedDB saves). */
  getMany?<T>(keys: readonly string[]): Promise<(T | undefined)[]>;
  /** All writes in one call land together or not at all. */
  setMany(entries: [string, unknown][]): Promise<void>;
  delMany(keys: string[]): Promise<void>;
  /** Keys starting with `prefix`, sorted. */
  keys(prefix: string): Promise<string[]>;
}

export interface SlotMeta {
  id: string;
  name: string;
  player: string;
  scenario: string;
  /** 1-based in-game day and the game time. */
  day: number;
  time: number;
  savedAt: string;
  events: number;
  /** Current board label. Absent from older slot records. */
  resume?: string | null;
  /** Bookkeeping for incremental writes. */
  chunks: number;
  firstSeq: number;
  lastSeq: number;
}

type SaveState = Omit<SaveFile, 'log'>;

/**
 * Who has a life open. With phone access (T-804) the PC and a phone share one save folder; the device that opened
 * a life most recently has it, and the other one's saves are refused (`TakenOverError`) so they can't overwrite it.
 */
export interface SlotLock {
  owner: string;
  at: string;
}

export class TakenOverError extends Error {
  constructor() {
    super('This life is open on another device now.');
    this.name = 'TakenOverError';
  }
}

export class MemoryKV implements KV {
  private readonly map = new Map<string, unknown>();
  async get<T>(key: string): Promise<T | undefined> {
    const v = this.map.get(key);
    return v === undefined ? undefined : (structuredClone(v) as T);
  }
  async getMany<T>(keys: readonly string[]): Promise<(T | undefined)[]> {
    const out = new Array<T | undefined>(keys.length);
    for (let i = 0; i < keys.length; i++) {
      const v = this.map.get(keys[i]!);
      out[i] = v === undefined ? undefined : (structuredClone(v) as T);
    }
    return out;
  }
  async setMany(entries: [string, unknown][]): Promise<void> {
    const cloned = entries.map(([k, v]) => [k, structuredClone(v)] as const);
    for (const [k, v] of cloned) this.map.set(k, v);
  }
  async delMany(keys: string[]): Promise<void> {
    for (const k of keys) this.map.delete(k);
  }
  async keys(prefix: string): Promise<string[]> {
    return [...this.map.keys()].filter((k) => k.startsWith(prefix)).sort();
  }
}

/** IndexedDB, one object store of string keys. */
export class IndexedKV implements KV {
  private db: Promise<IDBDatabase>;

  constructor(name = 'lifesim') {
    this.db = new Promise((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  private async run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
    const db = await this.db;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('kv', mode);
      const req = fn(tx.objectStore('kv'));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('save aborted'));
    });
  }

  get<T>(key: string): Promise<T | undefined> {
    return this.run('readonly', (s) => s.get(key) as IDBRequest<T>);
  }
  async getMany<T>(keys: readonly string[]): Promise<(T | undefined)[]> {
    if (!keys.length) return [];
    const db = await this.db;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readonly');
      const store = tx.objectStore('kv');
      const out = new Array<T | undefined>(keys.length);
      for (let i = 0; i < keys.length; i++) {
        const req = store.get(keys[i]!) as IDBRequest<T | undefined>;
        req.onsuccess = () => {
          out[i] = req.result;
        };
      }
      tx.oncomplete = () => resolve(out);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('save read aborted'));
    });
  }
  async setMany(entries: [string, unknown][]): Promise<void> {
    await this.run('readwrite', (s) => {
      for (const [k, v] of entries) s.put(v, k);
    });
  }
  async delMany(keys: string[]): Promise<void> {
    await this.run('readwrite', (s) => {
      for (const k of keys) s.delete(k);
    });
  }
  async keys(prefix: string): Promise<string[]> {
    const keys = await this.run('readonly', (s) => s.getAllKeys(IDBKeyRange.bound(prefix, `${prefix}￿`)));
    return ((keys ?? []) as string[]).sort();
  }
}

const chunkKey = (id: string, n: number) => `log:${id}:${n}`;
const chunkIndex = (key: string) => Number(key.slice(key.lastIndexOf(':') + 1));

export class SaveStore {
  constructor(readonly kv: KV) {}

  async list(): Promise<SlotMeta[]> {
    const keys = await this.kv.keys('slot:');
    const metas = await Promise.all(keys.map((k) => this.kv.get<SlotMeta>(k)));
    const sorted = metas.filter((m): m is SlotMeta => !!m).sort((a, b) => b.savedAt.localeCompare(a.savedAt) || b.id.localeCompare(a.id));
    const latest = sorted[0];
    if (latest && latest.resume === undefined) {
      const state = await this.kv.get<SaveState>('state:' + latest.id);
      if (state) latest.resume = boardResumeLabel(state.world);
    }
    return sorted;
  }

  /**
   * Write a running game to a slot, touching only the log chunks that changed since the last write. With `owner`
   * (the writing device), the write is refused if another device has opened the slot since, and otherwise keeps
   * the slot this device's.
   */
  async writeGame(id: string, game: Game, name: string, owner?: string): Promise<SlotMeta> {
    if (owner) {
      const holder = await this.holder(id);
      if (holder && holder !== owner) throw new TakenOverError();
    }
    const log = game.log;
    const prev = await this.kv.get<SlotMeta>(`slot:${id}`);
    const chunks = Math.ceil(log.length / CHUNK);
    // The stored prefix is still valid if the log only grew since: same first event, same event at the old end.
    let from = 0;
    if (prev && prev.events <= log.length && log[0]?.seq === prev.firstSeq && log[prev.events - 1]?.seq === prev.lastSeq) {
      from = Math.floor(prev.events / CHUNK);
    }
    const savedAt = new Date().toISOString();
    const meta: SlotMeta = {
      id,
      name,
      player: game.player.name,
      resume: boardResumeLabel(game.world),
      scenario: game.world.scenario,
      day: dayOf(game.world.time) + 1,
      time: game.world.time,
      savedAt,
      events: log.length,
      chunks,
      firstSeq: log[0]?.seq ?? 0,
      lastSeq: log.at(-1)?.seq ?? 0,
    };
    const state: SaveState = {
      format: 'lifesim-save',
      version: 1,
      savedAt,
      mods: game.content.mods.map((m) => ({ id: m.id, version: m.version })),
      rng: game.rng.snapshot(),
      world: game.world,
    };
    const entries: [string, unknown][] = [
      [`state:${id}`, state],
      [`slot:${id}`, meta],
    ];
    for (let n = from; n < chunks; n++) entries.push([chunkKey(id, n), log.slice(n * CHUNK, (n + 1) * CHUNK)]);
    if (owner) entries.push([`lock:${id}`, { owner, at: savedAt } satisfies SlotLock]);
    await this.kv.setMany(entries);
    if (prev && prev.chunks > chunks) {
      const stale = (await this.kv.keys(`log:${id}:`)).filter((k) => chunkIndex(k) >= chunks);
      await this.kv.delMany(stale);
    }
    return meta;
  }

  /** This device opens the slot: from now on, other devices' saves to it are refused. */
  async claim(id: string, owner: string): Promise<void> {
    await this.kv.setMany([[`lock:${id}`, { owner, at: new Date().toISOString() } satisfies SlotLock]]);
  }

  /** The device that has the slot open, if any. */
  async holder(id: string): Promise<string | undefined> {
    return (await this.kv.get<SlotLock>(`lock:${id}`))?.owner;
  }

  async meta(id: string): Promise<SlotMeta | undefined> {
    return this.kv.get<SlotMeta>(`slot:${id}`);
  }

  async read(id: string): Promise<SaveFile> {
    const [meta, state] = await Promise.all([this.kv.get<SlotMeta>(`slot:${id}`), this.kv.get<SaveState>(`state:${id}`)]);
    if (!meta || !state) throw new Error('That save slot is empty or damaged.');
    const chunkKeys = Array.from({ length: meta.chunks }, (_, n) => chunkKey(id, n));
    const parts = this.kv.getMany
      ? await this.kv.getMany<GameEvent[]>(chunkKeys)
      : await Promise.all(chunkKeys.map((k) => this.kv.get<GameEvent[]>(k)));
    if (parts.some((p) => !p)) throw new Error('Part of this save is missing; it cannot be loaded.');
    const log = new Array<GameEvent>(meta.events);
    let offset = 0;
    for (let i = 0; i < parts.length; i++) {
      const chunk = parts[i]!;
      for (let j = 0; j < chunk.length; j++) log[offset++] = chunk[j]!;
    }
    if (offset !== meta.events) throw new Error('This save is incomplete; it cannot be loaded.');
    return { ...state, log };
  }

  async remove(id: string): Promise<void> {
    await this.kv.delMany([`slot:${id}`, `state:${id}`, `lock:${id}`, ...(await this.kv.keys(`log:${id}:`))]);
  }

  async copy(id: string, newId: string, name: string): Promise<void> {
    const { log, ...state } = await this.read(id);
    const meta = (await this.meta(id))!;
    const entries: [string, unknown][] = [
      [`state:${newId}`, state],
      [`slot:${newId}`, { ...meta, id: newId, name, savedAt: new Date().toISOString() }],
    ];
    for (let n = 0; n < meta.chunks; n++) entries.push([chunkKey(newId, n), log.slice(n * CHUNK, (n + 1) * CHUNK)]);
    await this.kv.setMany(entries);
  }

  /** Bring a whole SaveFile (an imported file, the old localStorage save) into a new slot. */
  async writeFile(id: string, save: SaveFile, name: string): Promise<void> {
    const player = save.world.characters[save.world.playerId]?.name ?? '?';
    const chunks = Math.ceil(save.log.length / CHUNK);
    const meta: SlotMeta = {
      id,
      name,
      player,
      scenario: save.world.scenario,
      resume: boardResumeLabel(save.world),
      day: dayOf(save.world.time) + 1,
      time: save.world.time,
      savedAt: new Date().toISOString(),
      events: save.log.length,
      chunks,
      firstSeq: save.log[0]?.seq ?? 0,
      lastSeq: save.log.at(-1)?.seq ?? 0,
    };
    const { log, ...state } = save;
    const entries: [string, unknown][] = [
      [`state:${id}`, state],
      [`slot:${id}`, meta],
    ];
    for (let n = 0; n < chunks; n++) entries.push([chunkKey(id, n), log.slice(n * CHUNK, (n + 1) * CHUNK)]);
    await this.kv.setMany(entries);
  }

  /** The M0 single save from localStorage, moved into a slot. Returns the slot id, or null if it wasn't a save. */
  async importLegacy(raw: string): Promise<string | null> {
    let save: SaveFile;
    try {
      save = JSON.parse(raw) as SaveFile;
    } catch {
      return null;
    }
    if (save?.format !== 'lifesim-save') return null;
    const id = newSlotId();
    await this.writeFile(id, save, 'Imported from an older version');
    return id;
  }
}

let counter = 0;
export function newSlotId(): string {
  counter = (counter + 1) % 1000;
  return `${Date.now().toString(36)}-${counter.toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}
