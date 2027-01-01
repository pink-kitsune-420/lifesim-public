// Unified `.lifesim-bundle.zip` & single-asset `.json` export/import pipeline.
// Auto-detects LifeSim Creator Bundles, single Creator Assets, OC Passports, Building Blueprints,
// World Packs, standalone ActivityGraphs, and `.glb`/`.vrm` meshes.
import { BUILTIN_FURNITURE, FURNITURE_FORMAT, readFurnitureDesign, readRoomTemplate, ROOM_FORMAT, zipEntries } from '@lifesim/bundled';
import { parseCharacterCard, type CharacterCard } from '@lifesim/engine';
import { customAssetOverrides, makeOverrideSlotKey, validateAndNormalizeGlb } from '../export/asset-importer';
import { BUILDING_BLUEPRINT_FORMAT } from '../export/asset-catalog-exporter';
import { validateActivityGraph, type ActivityGraph } from '../rig3d/choreography';
import { createZipBlob, type ZipInputFile } from '../rig3d/zip-store';
import { copyOf, libraryDraft } from './furniture-edit';
import { keepRoom } from './room-files';
import { creatorLibrary, type CreatorAssetKind, type CreatorAssetRecord } from './creator-library';

export const CREATOR_BUNDLE_FORMAT = 'lifesim-creator-bundle' as const;
export const CREATOR_ASSET_FORMAT = 'lifesim-creator-asset' as const;

export interface CreatorBundleManifest {
  format: typeof CREATOR_BUNDLE_FORMAT;
  version: 1;
  name: string;
  createdAt: string;
  items: {
    id: string;
    kind: CreatorAssetKind;
    name: string;
    path: string;
    adultOnly: boolean;
    customSlotKey?: string;
    meshPath?: string;
  }[];
}

export interface CreatorImportResult {
  ok: boolean;
  imported: CreatorAssetRecord[];
  notes: string[];
  errors: string[];
}

function slug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'asset'
  );
}

export function exportSingleAssetJson(record: CreatorAssetRecord): { blob: Blob; filename: string; byteLength: number } {
  const json = JSON.stringify({ format: CREATOR_ASSET_FORMAT, version: 1, record }, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  return { blob, filename: `${slug(record.name)}.lifesim-asset.json`, byteLength: blob.size };
}

export function exportCreatorBundleZip(
  records: readonly CreatorAssetRecord[],
  bundleName = 'lifesim-creator-bundle',
): { blob: Blob; filename: string; byteLength: number } {
  const files: ZipInputFile[] = [];
  const manifestItems: CreatorBundleManifest['items'] = [];
  const packedMeshes = new Set<string>();

  records.forEach((rec, idx) => {
    const assetPath = `assets/${rec.kind}/${String(idx + 1).padStart(2, '0')}-${slug(rec.name)}.json`;
    files.push({
      name: assetPath,
      data: JSON.stringify({ format: CREATOR_ASSET_FORMAT, version: 1, record: rec }, null, 2),
    });

    let meshPath: string | undefined;
    if (rec.customSlotKey) {
      const buf = customAssetOverrides.getBuffer(rec.customSlotKey);
      if (buf && !packedMeshes.has(rec.customSlotKey)) {
        meshPath = `meshes/${rec.customSlotKey.replace(/[^a-zA-Z0-9._-]+/g, '_')}.glb`;
        files.push({ name: meshPath, data: new Uint8Array(buf) });
        packedMeshes.add(rec.customSlotKey);
      }
    }

    manifestItems.push({
      id: rec.id,
      kind: rec.kind,
      name: rec.name,
      path: assetPath,
      adultOnly: rec.adultOnly,
      ...(rec.customSlotKey ? { customSlotKey: rec.customSlotKey } : {}),
      ...(meshPath ? { meshPath } : {}),
    });
  });

  const manifest: CreatorBundleManifest = {
    format: CREATOR_BUNDLE_FORMAT,
    version: 1,
    name: bundleName,
    createdAt: new Date().toISOString(),
    items: manifestItems,
  };
  files.unshift({ name: 'manifest.json', data: JSON.stringify(manifest, null, 2) });

  const blob = createZipBlob(files);
  return { blob, filename: `${slug(bundleName)}.lifesim-bundle.zip`, byteLength: blob.size };
}

function importParsedJsonObject(filename: string, obj: Record<string, unknown>, out: CreatorImportResult): void {
  if (obj.format === CREATOR_ASSET_FORMAT && obj.record && typeof obj.record === 'object') {
    const rec = obj.record as Partial<CreatorAssetRecord>;
    if (!rec.kind || !rec.name || !rec.payload) {
      out.errors.push(`${filename}: invalid creator asset record.`);
      return;
    }
    // What is in a room is checked, whichever way it comes in.
    const room = rec.kind === 'room' ? readRoomTemplate(rec.payload).template : null;
    if (rec.kind === 'room' && !room) {
      out.errors.push(`${filename}: this is not a room.`);
      return;
    }
    const saved = creatorLibrary.save({
      id: rec.id,
      kind: rec.kind,
      name: rec.name,
      description: rec.description,
      tags: rec.tags,
      era: rec.era,
      author: rec.author,
      enabled: rec.enabled !== false,
      adultOnly: rec.adultOnly === true,
      payload: room ? (room as unknown as Record<string, unknown>) : rec.payload,
      customSlotKey: rec.customSlotKey,
      thumbnailDataUrl: rec.thumbnailDataUrl,
    });
    out.imported.push(saved);
    out.notes.push(`Imported ${saved.kind}: ${saved.name}`);
    return;
  }

  if (obj.format === 'lifesim-character') {
    const parsed = parseCharacterCard(obj);
    if (!parsed.ok) {
      out.errors.push(`${filename}: invalid OC passport (${parsed.errors.join(' ')})`);
      return;
    }
    const saved = creatorLibrary.savePassport(parsed.card);
    out.imported.push(saved);
    out.notes.push(`Imported OC Passport: ${saved.name}`);
    return;
  }

  if (obj.format === 'lifesim-cast-passports' && Array.isArray(obj.characters)) {
    let count = 0;
    for (const row of obj.characters) {
      const candidate = row && typeof row === 'object' && 'passport' in row ? (row as { passport: unknown }).passport : row;
      const parsed = parseCharacterCard(candidate);
      if (parsed.ok) {
        out.imported.push(creatorLibrary.savePassport(parsed.card as CharacterCard));
        count++;
      }
    }
    if (count > 0) out.notes.push(`Imported ${count} OC Passport(s) from ${filename}`);
    else out.errors.push(`${filename}: no valid OC Passports found.`);
    return;
  }

  if (obj.format === FURNITURE_FORMAT) {
    const { design, notes } = readFurnitureDesign(obj);
    if (!design) {
      out.errors.push(`${filename}: ${notes.join(' ')}`);
      return;
    }
    // Somebody else's piece mustn't take the place of one's own that happens to have the same id.
    const own = creatorLibrary.get(`furniture-${design.id}`);
    const same = own && JSON.stringify(own.payload.design) === JSON.stringify(design);
    const saved = creatorLibrary.save(libraryDraft(own && !same ? copyOf(design) : design, BUILTIN_FURNITURE));
    out.imported.push(saved);
    out.notes.push([`Imported furniture: ${saved.name}`, ...notes].join('. '));
    return;
  }

  if (obj.format === ROOM_FORMAT) {
    const { template, notes } = readRoomTemplate(obj);
    if (!template) {
      out.errors.push(`${filename}: ${notes.join(' ')}`);
      return;
    }
    const saved = keepRoom(template);
    out.imported.push(saved);
    out.notes.push([`Imported room: ${saved.name}`, ...notes].join('. '));
    return;
  }

  if (obj.format === BUILDING_BLUEPRINT_FORMAT) {
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : filename.replace(/\.json$/i, '');
    const saved = creatorLibrary.save({
      kind: 'building',
      name,
      description: 'Imported building blueprint',
      tags: ['blueprint'],
      payload: obj,
    });
    out.imported.push(saved);
    out.notes.push(`Imported building blueprint: ${saved.name}`);
    return;
  }

  if (obj.format === 'lifesim-pack') {
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : filename.replace(/\.json$/i, '');
    const saved = creatorLibrary.save({
      kind: 'world',
      name,
      description: 'Imported LifeSim world/content pack',
      tags: ['pack'],
      adultOnly: obj.adultOnly === true,
      payload: obj,
    });
    out.imported.push(saved);
    out.notes.push(`Imported world pack: ${saved.name}`);
    return;
  }

  if (validateActivityGraph(obj) === null) {
    const graph = obj as unknown as ActivityGraph;
    const saved = creatorLibrary.save({
      id: `graph-${graph.id}`,
      kind: 'animation',
      name: graph.label,
      description: `ActivityGraph (${graph.category})`,
      tags: ['graph', graph.category],
      adultOnly: graph.adultOnly,
      payload: { mode: 'graph', graph },
    });
    out.imported.push(saved);
    out.notes.push(`Imported ActivityGraph: ${saved.name}`);
    return;
  }

  out.errors.push(`${filename}: unrecognized JSON format "${String(obj.format ?? 'unknown')}".`);
}

async function importGlbMesh(
  filename: string,
  bytes: Uint8Array,
  slotKeyOverride: string | undefined,
  out: CreatorImportResult,
): Promise<string | null> {
  const res = await validateAndNormalizeGlb(bytes, { filename });
  if (!res.ok) {
    out.errors.push(`${filename}: ${res.error}`);
    return null;
  }
  const slotKey = slotKeyOverride || makeOverrideSlotKey('prop', slug(filename.replace(/\.(glb|vrm)$/i, '')));
  const exactBuf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  await customAssetOverrides.setOverride(
    {
      ...res.meta,
      slotKey,
      category: 'prop',
      targetId: slug(filename.replace(/\.(glb|vrm)$/i, '')),
      label: filename.replace(/\.(glb|vrm)$/i, ''),
    },
    exactBuf,
  );
  out.notes.push(`Stored custom mesh override: ${filename}`);
  return slotKey;
}

export async function importCreatorFile(filename: string, data: ArrayBuffer | Uint8Array): Promise<CreatorImportResult> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const lower = filename.toLowerCase();
  const out: CreatorImportResult = { ok: false, imported: [], notes: [], errors: [] };

  if (lower.endsWith('.glb') || lower.endsWith('.vrm')) {
    const slotKey = await importGlbMesh(filename, bytes, undefined, out);
    if (slotKey) {
      const label = filename.replace(/\.(glb|vrm)$/i, '');
      const saved = creatorLibrary.save({
        kind: 'prop',
        name: label,
        description: 'Custom imported 3D mesh',
        tags: ['glb', 'custom'],
        customSlotKey: slotKey,
        payload: { category: 'custom', customSlotKey: slotKey, scale: 1 },
      });
      out.imported.push(saved);
    }
    out.ok = out.imported.length > 0;
    return out;
  }

  if (lower.endsWith('.json')) {
    try {
      const parsed = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        out.errors.push(`${filename}: JSON root must be an object.`);
      } else {
        importParsedJsonObject(filename, parsed as Record<string, unknown>, out);
      }
    } catch {
      out.errors.push(`${filename}: could not parse JSON.`);
    }
    out.ok = out.imported.length > 0;
    return out;
  }

  if (lower.endsWith('.zip')) {
    try {
      const entries = zipEntries(bytes);
      const manifestEntry = entries.find((e) => e.name.toLowerCase() === 'manifest.json');
      let manifest: CreatorBundleManifest | null = null;
      if (manifestEntry) {
        try {
          const parsed = JSON.parse(new TextDecoder().decode(await manifestEntry.read())) as Partial<CreatorBundleManifest>;
          if (parsed.format === CREATOR_BUNDLE_FORMAT && Array.isArray(parsed.items)) {
            manifest = parsed as CreatorBundleManifest;
          }
        } catch {
          // Fall back to generic ZIP scan.
        }
      }

      const meshSlotsByPath = new Map<string, string>();
      if (manifest) {
        for (const item of manifest.items) {
          if (item.meshPath && item.customSlotKey) meshSlotsByPath.set(item.meshPath, item.customSlotKey);
        }
      }

      // Import meshes first so asset records reference ready slots.
      for (const entry of entries) {
        if (entry.name.toLowerCase().endsWith('.glb') || entry.name.toLowerCase().endsWith('.vrm')) {
          const slotKey = await importGlbMesh(entry.name, await entry.read(), meshSlotsByPath.get(entry.name), out);
          if (slotKey && !manifest) {
            const label =
              entry.name
                .split('/')
                .pop()
                ?.replace(/\.(glb|vrm)$/i, '') || 'custom-mesh';
            out.imported.push(
              creatorLibrary.save({
                kind: 'prop',
                name: label,
                description: `Imported from ${filename}`,
                tags: ['glb', 'zip'],
                customSlotKey: slotKey,
                payload: { category: 'custom', customSlotKey: slotKey, scale: 1 },
              }),
            );
          }
        }
      }

      for (const entry of entries) {
        const ename = entry.name.toLowerCase();
        if (!ename.endsWith('.json') || ename === 'manifest.json') continue;
        try {
          const obj = JSON.parse(new TextDecoder().decode(await entry.read())) as Record<string, unknown>;
          importParsedJsonObject(entry.name, obj, out);
        } catch {
          out.errors.push(`${entry.name}: invalid JSON inside ZIP.`);
        }
      }
    } catch (err) {
      out.errors.push(`${filename}: could not read ZIP (${(err as Error).message || String(err)}).`);
    }
    out.ok = out.imported.length > 0;
    return out;
  }

  out.errors.push(`Unsupported file type "${filename}". Use .lifesim-bundle.zip, .zip, .json, .glb, or .vrm.`);
  return out;
}
