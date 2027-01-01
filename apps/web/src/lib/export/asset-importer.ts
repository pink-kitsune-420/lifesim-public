// Round-trip creator importer (`.lifesim-building.json`, `.lifesim-pack.json`, OC Passport JSON,
// Blender Bundle `.zip`) and client-side custom `.glb` mesh override store for LifeSim Base Edition.
// Pure TypeScript (zero Svelte runes) with IndexedDB persistence and automatic Node/memory fallback.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { parseCharacterCard, type CharacterCard } from '@lifesim/engine';
import { readFurnitureDesign, zipEntries } from '@lifesim/bundled';
import { BUILDING_BLUEPRINT_FORMAT, type BuildingBlueprintV1 } from './asset-catalog-exporter';
import { slugifyExportName } from './scene-exporter';
import { readLayout } from './building-layout';

export const MAX_GLB_BYTES = 25 * 1024 * 1024;
export const WARN_TRIANGLES = 60_000;
export const MAX_TRIANGLES = 250_000;

export type CustomMeshSlotCategory = 'prop' | 'building' | 'character';

export interface CustomMeshOverrideMeta {
  slotKey: string;
  category: CustomMeshSlotCategory;
  targetId: string;
  label: string;
  filename: string;
  byteLength: number;
  triangleCount: number;
  meshCount: number;
  bounds: { w: number; h: number; d: number };
  warnings: string[];
  importedAt: string;
}

export type ValidateGlbResult =
  | {
      ok: true;
      group: THREE.Group;
      meta: Omit<CustomMeshOverrideMeta, 'slotKey' | 'category' | 'targetId' | 'label'>;
    }
  | {
      ok: false;
      error: string;
    };

export type ParsedCreatorImport =
  | { kind: 'glb'; filename: string; bytes: Uint8Array }
  | { kind: 'building-blueprint'; filename: string; blueprint: BuildingBlueprintV1 }
  | { kind: 'character-passport'; filename: string; card: CharacterCard }
  | { kind: 'cast-passports'; filename: string; cards: CharacterCard[] }
  | { kind: 'world-pack'; filename: string; pack: Record<string, unknown>; jsonText: string }
  | { kind: 'bundle-zip'; filename: string; items: ParsedCreatorImport[] }
  | { kind: 'error'; filename: string; message: string };

export function makeOverrideSlotKey(category: CustomMeshSlotCategory, targetId: string): string {
  return `${category}:${slugifyExportName(targetId)}`;
}

/** Strictly disable local custom `.glb` overrides in multiplayer sessions to guarantee sync & parity. */
export function canRenderCustomMeshOverrides(multiplayerConnected: boolean): boolean {
  return !multiplayerConnected;
}

function toExactArrayBuffer(data: ArrayBuffer | Uint8Array): ArrayBuffer {
  if (data instanceof ArrayBuffer) return data;
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return copy.buffer;
}

/** Dispose all geometries, materials, and textures attached to an imported GLB wrapper group. */
export function disposeImportedGroup(root: THREE.Object3D): void {
  const seenGeo = new Set<THREE.BufferGeometry>();
  const seenMat = new Set<THREE.Material>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry && !seenGeo.has(obj.geometry)) {
        seenGeo.add(obj.geometry);
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || seenMat.has(m)) continue;
        seenMat.add(m);
        for (const val of Object.values(m)) {
          if (val instanceof THREE.Texture) val.dispose();
        }
        m.dispose();
      }
    }
  });
}

/**
 * Validate a binary `.glb` (glTF 2.0) buffer client-side, enforce byte/triangle limits,
 * normalize horizontal center to `(0, *, 0)` and ground `min.y = 0`, and auto-fit extreme scale mismatches.
 */
export async function validateAndNormalizeGlb(
  input: ArrayBuffer | Uint8Array,
  opts: {
    filename?: string;
    targetDims?: { w?: number; h?: number; d?: number };
  } = {},
): Promise<ValidateGlbResult> {
  const filename = opts.filename || 'custom.glb';
  const buffer = toExactArrayBuffer(input);
  const byteLength = buffer.byteLength;

  if (byteLength < 12) {
    return { ok: false, error: 'File is empty or too small to be a valid binary glTF 2.0 (.glb) model.' };
  }
  if (byteLength > MAX_GLB_BYTES) {
    const mb = (byteLength / (1024 * 1024)).toFixed(1);
    return { ok: false, error: `File is ${mb} MB — custom .glb overrides are capped at ${MAX_GLB_BYTES / (1024 * 1024)} MB.` };
  }

  const header = new Uint8Array(buffer, 0, 12);
  const magic = String.fromCharCode(header[0]!, header[1]!, header[2]!, header[3]!);
  if (magic !== 'glTF') {
    return { ok: false, error: 'Invalid .glb header — expected binary glTF 2.0 ("glTF" magic bytes).' };
  }
  const version = new DataView(buffer).getUint32(4, true);
  if (version !== 2) {
    return { ok: false, error: `Unsupported glTF binary version ${version} (expected glTF 2.0).` };
  }

  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    if (!/^(data:|blob:)/i.test(url)) throw new Error('Embed all images and buffers in the model.');
    return url;
  });
  const loader = new GLTFLoader(manager);
  let gltf;
  try {
    gltf = await loader.parseAsync(buffer, '');
  } catch (err) {
    return { ok: false, error: `Could not parse .glb: ${(err as Error).message || String(err)}` };
  }

  let meshCount = 0;
  let triangleCount = 0;
  gltf.scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      meshCount += 1;
      const geo = obj.geometry;
      const tri = geo.index ? geo.index.count / 3 : (geo.getAttribute('position')?.count ?? 0) / 3;
      const instances = obj instanceof THREE.InstancedMesh ? obj.count : 1;
      triangleCount += Math.round(tri * Math.max(1, instances));
    }
  });

  if (meshCount === 0 || triangleCount === 0) {
    disposeImportedGroup(gltf.scene);
    return { ok: false, error: 'This .glb file contains no renderable mesh geometry.' };
  }
  if (triangleCount > MAX_TRIANGLES) {
    disposeImportedGroup(gltf.scene);
    return {
      ok: false,
      error: `Model has ${triangleCount.toLocaleString()} triangles (max ${MAX_TRIANGLES.toLocaleString()}). Decimate it in Blender before importing.`,
    };
  }

  const warnings: string[] = [];
  if (triangleCount > WARN_TRIANGLES) {
    warnings.push(`High triangle count (${triangleCount.toLocaleString()} tris) — may affect performance on mobile.`);
  }

  const wrapper = new THREE.Group();
  wrapper.name = `custom_glb_${slugifyExportName(filename.replace(/\.glb$/i, ''))}`;
  wrapper.add(gltf.scene);
  wrapper.updateMatrixWorld(true);

  const initialBox = new THREE.Box3().setFromObject(gltf.scene);
  const size = new THREE.Vector3();
  initialBox.getSize(size);

  if (opts.targetDims) {
    const targetSpan = opts.targetDims.h ?? Math.max(opts.targetDims.w ?? 0, opts.targetDims.d ?? 0);
    const actualSpan = opts.targetDims.h ? size.y : Math.max(size.x, size.z);
    if (targetSpan > 0.05 && actualSpan > 1e-4) {
      const ratio = actualSpan / targetSpan;
      if (ratio > 2.2 || ratio < 0.35) {
        const scale = targetSpan / actualSpan;
        gltf.scene.scale.multiplyScalar(scale);
        wrapper.updateMatrixWorld(true);
        warnings.push(`Auto-scaled from ${actualSpan.toFixed(2)}m to fit ${targetSpan.toFixed(2)}m slot.`);
      }
    }
  }

  const finalBox = new THREE.Box3().setFromObject(gltf.scene);
  const center = new THREE.Vector3();
  const finalSize = new THREE.Vector3();
  finalBox.getCenter(center);
  finalBox.getSize(finalSize);
  gltf.scene.position.x -= center.x;
  gltf.scene.position.y -= finalBox.min.y;
  gltf.scene.position.z -= center.z;
  wrapper.updateMatrixWorld(true);

  return {
    ok: true,
    group: wrapper,
    meta: {
      filename,
      byteLength,
      triangleCount,
      meshCount,
      bounds: {
        w: Number(finalSize.x.toFixed(3)),
        h: Number(finalSize.y.toFixed(3)),
        d: Number(finalSize.z.toFixed(3)),
      },
      warnings,
      importedAt: new Date().toISOString(),
    },
  };
}

function parseJsonImport(filename: string, text: string): ParsedCreatorImport {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    return { kind: 'error', filename, message: `Invalid JSON: ${(err as Error).message || String(err)}` };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { kind: 'error', filename, message: 'Expected a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;

  if (obj.format === BUILDING_BLUEPRINT_FORMAT) {
    if (obj.version !== 1 || !Array.isArray(obj.rooms) || !Array.isArray(obj.furniture)) {
      return { kind: 'error', filename, message: 'Invalid building blueprint structure (expected version 1 with rooms & furniture arrays).' };
    }
    const { layout: _layout, designs: _designs, ...plain } = obj as unknown as BuildingBlueprintV1;
    const layout = readLayout(_layout);
    const designs = (Array.isArray(_designs) ? _designs : []).flatMap((d) => readFurnitureDesign(d).design ?? []);
    return {
      kind: 'building-blueprint',
      filename,
      blueprint: { ...plain, ...(layout.length ? { layout } : {}), ...(designs.length ? { designs } : {}) },
    };
  }

  if (obj.format === 'lifesim-character') {
    const parsed = parseCharacterCard(obj);
    if (!parsed.ok) return { kind: 'error', filename, message: `Invalid character passport: ${parsed.errors.join(' ')}` };
    return { kind: 'character-passport', filename, card: parsed.card };
  }

  if (obj.format === 'lifesim-cast-passports') {
    if (!Array.isArray(obj.characters)) {
      return { kind: 'error', filename, message: 'Cast passports file must contain a characters array.' };
    }
    const cards: CharacterCard[] = [];
    for (const row of obj.characters) {
      const candidate = row && typeof row === 'object' && 'passport' in row ? (row as { passport: unknown }).passport : row;
      const parsed = parseCharacterCard(candidate);
      if (parsed.ok) cards.push(parsed.card);
    }
    if (cards.length === 0) {
      return { kind: 'error', filename, message: 'No valid adult OC Passport cards found in cast bundle.' };
    }
    return { kind: 'cast-passports', filename, cards };
  }

  if (obj.format === 'lifesim-pack') {
    return { kind: 'world-pack', filename, pack: obj, jsonText: text };
  }

  return {
    kind: 'error',
    filename,
    message: `Unrecognized file format "${String(obj.format ?? 'unknown')}". Expected building blueprint, lifesim-pack, or OC Passport JSON.`,
  };
}

/** Auto-detect and validate any creator import file (`.glb`, `.json`, or Blender/World `.zip`). */
export async function parseCreatorImportFile(filename: string, data: ArrayBuffer | Uint8Array): Promise<ParsedCreatorImport> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const lower = filename.toLowerCase();

  if (lower.endsWith('.glb') || lower.endsWith('.vrm')) {
    return { kind: 'glb', filename, bytes };
  }

  if (lower.endsWith('.zip')) {
    try {
      const entries = zipEntries(bytes);
      const items: ParsedCreatorImport[] = [];
      for (const entry of entries) {
        const ename = entry.name.toLowerCase();
        if (ename.endsWith('.glb')) {
          items.push({ kind: 'glb', filename: entry.name, bytes: await entry.read() });
        } else if (ename.endsWith('.json') && !ename.endsWith('manifest.json')) {
          const text = new TextDecoder().decode(await entry.read());
          const parsed = parseJsonImport(entry.name, text);
          if (parsed.kind !== 'error') items.push(parsed);
        }
      }
      if (items.length === 0) {
        return {
          kind: 'error',
          filename,
          message: 'ZIP archive contained no supported .lifesim-building.json, .lifesim-pack.json, passport, or .glb files.',
        };
      }
      return { kind: 'bundle-zip', filename, items };
    } catch (err) {
      return { kind: 'error', filename, message: `Could not read ZIP archive: ${(err as Error).message || String(err)}` };
    }
  }

  if (lower.endsWith('.json')) {
    return parseJsonImport(filename, new TextDecoder().decode(bytes));
  }

  return { kind: 'error', filename, message: `Unsupported file type "${filename}". Choose a .json, .zip, or .glb file.` };
}

interface StoredOverrideRecord {
  meta: CustomMeshOverrideMeta;
  buffer: ArrayBuffer;
}

const DB_NAME = 'lifesim_custom_assets_v1';
const STORE_NAME = 'overrides';

function openOverrideDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

class CustomAssetOverrideStore {
  private readonly cache = new Map<string, StoredOverrideRecord>();
  private readonly listeners = new Set<() => void>();
  private initPromise: Promise<void> | null = null;

  private notify(): void {
    for (const fn of this.listeners) fn();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      const db = await openOverrideDb();
      if (!db) return;
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const store = tx.objectStore(STORE_NAME);
          const req = store.openCursor();
          req.onsuccess = () => {
            const cursor = req.result;
            if (!cursor) {
              this.notify();
              resolve();
              return;
            }
            const val = cursor.value as StoredOverrideRecord | undefined;
            if (val?.meta?.slotKey && val.buffer instanceof ArrayBuffer) {
              this.cache.set(val.meta.slotKey, val);
            }
            cursor.continue();
          };
          req.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
      db.close();
    })();
    return this.initPromise;
  }

  list(): CustomMeshOverrideMeta[] {
    return [...this.cache.values()].map((r) => r.meta);
  }

  getBuffer(slotKey: string): ArrayBuffer | null {
    const rec = this.cache.get(slotKey);
    return rec ? rec.buffer.slice(0) : null;
  }

  getPropBufferMap(): Map<string, ArrayBuffer> {
    const out = new Map<string, ArrayBuffer>();
    for (const [k, v] of this.cache.entries()) {
      if (v.meta.category === 'prop') out.set(k, v.buffer.slice(0));
    }
    return out;
  }

  async setOverride(meta: CustomMeshOverrideMeta, buffer: ArrayBuffer): Promise<void> {
    const copy = buffer.slice(0);
    this.cache.set(meta.slotKey, { meta, buffer: copy });
    this.notify();
    const db = await openOverrideDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put({ meta, buffer: copy }, meta.slotKey);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  }

  async removeOverride(slotKey: string): Promise<void> {
    if (!this.cache.delete(slotKey)) return;
    this.notify();
    const db = await openOverrideDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(slotKey);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  }

  async clearAll(): Promise<void> {
    this.cache.clear();
    this.notify();
    const db = await openOverrideDb();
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
    db.close();
  }
}

export const customAssetOverrides = new CustomAssetOverrideStore();

/** Keep the procedural shell visible until a complete, fitted replacement is ready. */
export function mountBuildingOverride(
  shell: THREE.Group,
  data: ArrayBuffer,
  lot: { x: number; y: number; z: number; w: number; d: number },
  refresh: () => void,
) {
  let active = true;
  let model: THREE.Group | undefined;
  const original = [...shell.children];
  void validateAndNormalizeGlb(data)
    .then((result) => {
      if (!result.ok) return;
      const { group, meta } = result;
      const scale = Math.min(lot.w / meta.bounds.w, lot.d / meta.bounds.d);
      if (!active || !Number.isFinite(scale) || scale <= 0) {
        disposeImportedGroup(group);
        return;
      }
      model = group;
      group.scale.setScalar(scale);
      group.position.set(lot.x, lot.y, lot.z);
      for (const part of original) part.visible = false;
      shell.add(group);
      refresh();
    })
    .catch(() => {
      /* Keep the built-in shell. */
    });
  return () => {
    active = false;
    if (model) {
      model.removeFromParent();
      disposeImportedGroup(model);
      model = undefined;
    }
  };
}
