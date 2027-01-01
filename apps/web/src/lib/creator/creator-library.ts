// Persistent, offline-first Modular Creator Library for LifeSim.
// Backed by IndexedDB ('lifesim_creator_library_v1') with graceful localStorage and in-memory fallback.
// Automatically registers enabled Solo creations into ChoreographyRegistry and Rig3D animation hooks.
import { isAdultHooksAllowed, type FurnitureDesign } from '@lifesim/bundled';
import { ADULT_AGE } from '@lifesim/engine';
import { exportCharacterCard, parseCharacterCard, type CharacterCard } from '@lifesim/engine';
import { registerActivityGraph, unregisterActivityGraphsByOwner, validateActivityGraph, type ActivityGraph } from '../rig3d/choreography';
import { registerRig3DAnimationHook, unregisterRig3DAnimationHook } from '../rig3d/mod-hooks';
import type { BodyAnimationId } from '../rig3d/rig3d-types';

export type CreatorAssetKind = 'character' | 'animation' | 'prop' | 'room' | 'building' | 'world';

export interface CreatorPropPayload {
  baseCatalogId?: string;
  category: string;
  posture?: 'stand' | 'sit' | 'lie';
  scale?: number;
  colorHex?: string;
  customSlotKey?: string;
  /** A piece of furniture made of parts. Read it with `designOfRecord`, which checks it. */
  design?: FurnitureDesign;
}

export interface CreatorAnimationPayload {
  mode: 'graph' | 'clip';
  graph?: ActivityGraph;
  clipId?: string;
  baseLoop?: BodyAnimationId;
  durationSec?: number;
  expression?: string;
}

export interface CreatorAssetRecord {
  id: string;
  kind: CreatorAssetKind;
  name: string;
  description: string;
  tags: string[];
  era: string;
  author: string;
  enabled: boolean;
  adultOnly: boolean;
  updatedAt: number;
  payload: Record<string, unknown>;
  customSlotKey?: string;
  thumbnailDataUrl?: string;
}

export interface CreatorAssetDraft {
  id?: string;
  kind: CreatorAssetKind;
  name: string;
  description?: string;
  tags?: string[];
  era?: string;
  author?: string;
  enabled?: boolean;
  adultOnly?: boolean;
  payload: Record<string, unknown>;
  customSlotKey?: string;
  thumbnailDataUrl?: string;
}

export interface CreatorAccessOpts {
  includeAdult?: boolean;
  actorAge?: number;
  onlyEnabled?: boolean;
}

const DB_NAME = 'lifesim_creator_library_v1';
const STORE_NAME = 'assets';
const FALLBACK_KEY = 'lifesim.creatorLibrary.v1';
const PASSPORT_KEY = 'lifesim.passports.v1';
const MAX_RECORDS = 240;

export interface PassportBridge {
  entries(): readonly { id: string; savedAt: number; card: CharacterCard }[];
  save(card: CharacterCard, existingId?: string): { entry: { id: string; savedAt: number; card: CharacterCard } };
}

let passportBridge: PassportBridge | null = null;

export function registerCreatorPassportBridge(bridge: PassportBridge): void {
  passportBridge = bridge;
}

function readLocalPassports(): { id: string; savedAt: number; card: CharacterCard }[] {
  if (passportBridge) return [...passportBridge.entries()];
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PASSPORT_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [];
    const out: { id: string; savedAt: number; card: CharacterCard }[] = [];
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const o = item as Record<string, unknown>;
      const parsed = parseCharacterCard(o.card);
      if (typeof o.id === 'string' && o.id.trim() && parsed.ok) {
        out.push({ id: o.id.trim(), savedAt: typeof o.savedAt === 'number' ? o.savedAt : Date.now(), card: parsed.card });
      }
    }
    return out;
  } catch {
    return [];
  }
}

let records: CreatorAssetRecord[] = [];
let hydrated = false;
let hydratePromise: Promise<void> | null = null;
const listeners = new Set<() => void>();
const registeredClipHookIds = new Set<string>();

function emit(): void {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // Keep other subscribers healthy.
    }
  }
}

export function slugifyAssetId(kind: CreatorAssetKind, name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  return `${kind}-${slug || 'item'}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function isAdultAllowed(opts?: CreatorAccessOpts): boolean {
  if (!opts?.includeAdult) return false;
  const age = opts.actorAge ?? 0;
  return Number.isFinite(age) && age >= ADULT_AGE && isAdultHooksAllowed(age);
}

function sanitizeRecord(raw: unknown): CreatorAssetRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const kind = o.kind;
  if (kind !== 'character' && kind !== 'animation' && kind !== 'prop' && kind !== 'room' && kind !== 'building' && kind !== 'world') return null;
  const id = typeof o.id === 'string' && o.id.trim() ? o.id.trim().slice(0, 96) : '';
  const name = typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 80) : '';
  if (!id || !name) return null;
  const payload = o.payload && typeof o.payload === 'object' && !Array.isArray(o.payload) ? (o.payload as Record<string, unknown>) : {};
  return {
    id,
    kind,
    name,
    description: typeof o.description === 'string' ? o.description.slice(0, 280) : '',
    tags: Array.isArray(o.tags)
      ? o.tags
          .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
          .map((t) => t.trim().slice(0, 28))
          .slice(0, 12)
      : [],
    era: typeof o.era === 'string' && o.era.trim() ? o.era.trim().slice(0, 32) : 'any',
    author: typeof o.author === 'string' ? o.author.trim().slice(0, 48) : 'Player',
    enabled: o.enabled !== false,
    adultOnly: o.adultOnly === true,
    updatedAt: typeof o.updatedAt === 'number' && Number.isFinite(o.updatedAt) ? o.updatedAt : Date.now(),
    payload,
    ...(typeof o.customSlotKey === 'string' && o.customSlotKey.trim() ? { customSlotKey: o.customSlotKey.trim().slice(0, 128) } : {}),
    ...(typeof o.thumbnailDataUrl === 'string' && o.thumbnailDataUrl.startsWith('data:image/') && o.thumbnailDataUrl.length < 180_000
      ? { thumbnailDataUrl: o.thumbnailDataUrl }
      : {}),
  };
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readFallback(): CreatorAssetRecord[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [];
    return arr
      .map(sanitizeRecord)
      .filter((r): r is CreatorAssetRecord => r !== null)
      .slice(0, MAX_RECORDS);
  } catch {
    return [];
  }
}

function writeFallback(list: readonly CreatorAssetRecord[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(list.slice(0, MAX_RECORDS)));
  } catch {
    // Ignore storage quota or private mode failures cleanly.
  }
}

async function persistRecord(rec: CreatorAssetRecord): Promise<void> {
  writeFallback(records);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function deleteRecord(id: string): Promise<void> {
  writeFallback(records);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function clearStorage(): Promise<void> {
  writeFallback([]);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** Sync all enabled Solo library creations into ChoreographyRegistry and Rig3D animation hooks. */
export function syncCreatorLibraryHooks(): void {
  unregisterActivityGraphsByOwner('creator-library');
  for (const hookId of registeredClipHookIds) unregisterRig3DAnimationHook(hookId);
  registeredClipHookIds.clear();

  for (const rec of records) {
    if (!rec.enabled || rec.kind !== 'animation') continue;
    const payload = rec.payload as Partial<CreatorAnimationPayload>;
    if (payload.mode === 'graph' && payload.graph) {
      const graph: ActivityGraph = {
        ...payload.graph,
        adultOnly: payload.graph.adultOnly || rec.adultOnly,
      };
      if (validateActivityGraph(graph) === null) {
        registerActivityGraph(graph, 'creator-library');
      }
    } else if (payload.mode === 'clip') {
      const hookId = `creator:${rec.id}`;
      registerRig3DAnimationHook({
        id: hookId,
        label: rec.name,
        category: 'activity',
        description: rec.description || 'Custom clip from My Library',
        source: 'creator-library',
        tags: rec.tags,
        adultOnly: rec.adultOnly,
        bodyLoop: (payload.baseLoop as BodyAnimationId | undefined) ?? 'idle',
      });
      registeredClipHookIds.add(hookId);
    }
  }
}

export const creatorLibrary = {
  get hydrated(): boolean {
    return hydrated;
  },

  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  async hydrate(): Promise<void> {
    if (hydrated) return;
    if (hydratePromise) return hydratePromise;
    hydratePromise = (async () => {
      const fromFallback = readFallback();
      const db = await openDb();
      let merged = fromFallback;
      if (db) {
        const fromDb = await new Promise<CreatorAssetRecord[]>((resolve) => {
          try {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const req = tx.objectStore(STORE_NAME).getAll();
            req.onsuccess = () => {
              const arr = Array.isArray(req.result) ? req.result : [];
              resolve(arr.map(sanitizeRecord).filter((r): r is CreatorAssetRecord => r !== null));
            };
            req.onerror = () => resolve([]);
          } catch {
            resolve([]);
          }
        });
        if (fromDb.length > 0) {
          const map = new Map<string, CreatorAssetRecord>();
          for (const r of [...fromFallback, ...fromDb]) {
            const prev = map.get(r.id);
            if (!prev || r.updatedAt >= prev.updatedAt) map.set(r.id, r);
          }
          merged = [...map.values()];
        }
      }
      records = merged.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_RECORDS);
      hydrated = true;
      syncCreatorLibraryHooks();
      emit();
    })();
    return hydratePromise;
  },

  list(opts?: CreatorAccessOpts): CreatorAssetRecord[] {
    const allowAdult = isAdultAllowed(opts);
    return records.filter((r) => {
      if (opts?.onlyEnabled && !r.enabled) return false;
      if (r.adultOnly && !allowAdult) return false;
      return true;
    });
  },

  byKind(kind: CreatorAssetKind, opts?: CreatorAccessOpts): CreatorAssetRecord[] {
    return this.list(opts).filter((r) => r.kind === kind);
  },

  get(id: string): CreatorAssetRecord | undefined {
    return records.find((r) => r.id === id);
  },

  /** Returns all saved characters, seamlessly merging Creator Library entries with existing OC Passports. */
  allCharacters(opts?: CreatorAccessOpts): CreatorAssetRecord[] {
    const libChars = this.byKind('character', opts);
    const seenIds = new Set(libChars.map((r) => r.id));
    const seenNames = new Set(libChars.map((r) => r.name.toLowerCase()));
    const out: CreatorAssetRecord[] = [...libChars];
    for (const p of readLocalPassports()) {
      if (seenIds.has(p.id) || seenNames.has(p.card.player.name.toLowerCase())) continue;
      out.push({
        id: p.id,
        kind: 'character',
        name: p.card.player.name,
        description: `Saved OC Passport (${p.card.setting || 'universal'})`,
        tags: ['passport'],
        era: 'any',
        author: 'Player',
        enabled: true,
        adultOnly: false,
        updatedAt: p.savedAt,
        payload: p.card as unknown as Record<string, unknown>,
      });
    }
    return out;
  },

  enabledProps(opts?: CreatorAccessOpts): CreatorAssetRecord[] {
    return this.byKind('prop', { ...opts, onlyEnabled: true });
  },

  save(draft: CreatorAssetDraft): CreatorAssetRecord {
    const id = draft.id?.trim() || slugifyAssetId(draft.kind, draft.name);
    const record: CreatorAssetRecord = sanitizeRecord({
      id,
      kind: draft.kind,
      name: draft.name,
      description: draft.description ?? '',
      tags: draft.tags ?? [],
      era: draft.era ?? 'any',
      author: draft.author ?? 'Player',
      enabled: draft.enabled !== false,
      adultOnly: draft.adultOnly === true,
      updatedAt: Date.now(),
      payload: draft.payload,
      customSlotKey: draft.customSlotKey,
      thumbnailDataUrl: draft.thumbnailDataUrl,
    })!;
    if (!record) throw new Error('Invalid creator asset record.');
    records = [record, ...records.filter((r) => r.id !== record.id)].slice(0, MAX_RECORDS);
    syncCreatorLibraryHooks();
    emit();
    void persistRecord(record);
    return record;
  },

  savePassport(card: CharacterCard, existingId?: string): CreatorAssetRecord {
    const checked = exportCharacterCard(card.player, { setting: card.setting, scenario: card.scenario });
    const savedEntry = passportBridge
      ? passportBridge.save(checked, existingId).entry
      : { id: existingId || slugifyAssetId('character', checked.player.name), savedAt: Date.now(), card: checked };
    return this.save({
      id: savedEntry.id,
      kind: 'character',
      name: savedEntry.card.player.name,
      description: `OC Passport · ${savedEntry.card.setting || 'universal'}`,
      tags: ['passport', savedEntry.card.setting || 'universal'],
      era: 'any',
      author: 'Player',
      enabled: true,
      adultOnly: false,
      payload: savedEntry.card as unknown as Record<string, unknown>,
    });
  },

  toggleEnabled(id: string, next?: boolean): CreatorAssetRecord | null {
    const target = records.find((r) => r.id === id);
    if (!target) return null;
    const updated: CreatorAssetRecord = { ...target, enabled: next ?? !target.enabled, updatedAt: Date.now() };
    records = records.map((r) => (r.id === id ? updated : r));
    syncCreatorLibraryHooks();
    emit();
    void persistRecord(updated);
    return updated;
  },

  remove(id: string): boolean {
    const prevLen = records.length;
    records = records.filter((r) => r.id !== id);
    if (records.length === prevLen) return false;
    syncCreatorLibraryHooks();
    emit();
    void deleteRecord(id);
    return true;
  },

  clear(): void {
    records = [];
    syncCreatorLibraryHooks();
    emit();
    void clearStorage();
  },
};
