import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';

beforeAll(() => {
  if (typeof globalThis.FileReader === 'undefined') {
    class NodeFileReader {
      result: ArrayBuffer | string | null = null;
      onloadend: (() => void) | null = null;
      onerror: ((err: unknown) => void) | null = null;
      readAsArrayBuffer(blob: Blob) {
        blob
          .arrayBuffer()
          .then((buf) => {
            this.result = buf;
            this.onloadend?.();
          })
          .catch((err) => this.onerror?.(err));
      }
      readAsDataURL(blob: Blob) {
        blob
          .arrayBuffer()
          .then((buf) => {
            const b64 = Buffer.from(buf).toString('base64');
            this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
            this.onloadend?.();
          })
          .catch((err) => this.onerror?.(err));
      }
    }
    (globalThis as unknown as { FileReader: typeof NodeFileReader }).FileReader = NodeFileReader;
  }
});

import {
  BUILDING_BLUEPRINT_FORMAT,
  CREATOR_PROP_CATALOG,
  exportBuildingBundle,
  exportCatalogAsset,
  type BuildingBlueprintV1,
} from '../src/lib/export/asset-catalog-exporter';
import {
  MAX_GLB_BYTES,
  canRenderCustomMeshOverrides,
  customAssetOverrides,
  disposeImportedGroup,
  makeOverrideSlotKey,
  parseCreatorImportFile,
  validateAndNormalizeGlb,
} from '../src/lib/export/asset-importer';

describe('Export Slice 4 — Round-Trip Importer & Custom .glb Mesh Overrides', () => {
  it('round-trips a procedural sofa .glb through export -> validateAndNormalizeGlb cleanly', async () => {
    const sofa = CREATOR_PROP_CATALOG.find((e) => e.id === 'sofa')!;
    const exported = await exportCatalogAsset(sofa, { format: 'glb', era: 'modern' });
    const bytes = new Uint8Array(await exported.blob.arrayBuffer());

    const imported = await validateAndNormalizeGlb(bytes, {
      filename: 'sofa.glb',
      targetDims: { w: sofa.defaultW, d: sofa.defaultD },
    });
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    try {
      expect(imported.meta.triangleCount).toBeGreaterThan(20);
      expect(imported.meta.meshCount).toBeGreaterThan(0);
      const box = new THREE.Box3().setFromObject(imported.group);
      const center = new THREE.Vector3();
      box.getCenter(center);
      expect(Math.abs(center.x)).toBeLessThan(0.05);
      expect(Math.abs(center.z)).toBeLessThan(0.05);
      expect(Math.abs(box.min.y)).toBeLessThan(0.05);
    } finally {
      disposeImportedGroup(imported.group);
    }
  });

  it('rejects empty, corrupt, and oversized .glb files safely', async () => {
    const empty = await validateAndNormalizeGlb(new Uint8Array(0));
    expect(empty.ok).toBe(false);

    const bogus = await validateAndNormalizeGlb(new TextEncoder().encode('NOT_A_GLB_FILE_1234'));
    expect(bogus.ok).toBe(false);

    const tooBig = new Uint8Array(MAX_GLB_BYTES + 16);
    const oversized = await validateAndNormalizeGlb(tooBig);
    expect(oversized.ok).toBe(false);
    if (!oversized.ok) expect(oversized.error).toContain('capped at 25 MB');
  });

  it('auto-detects building blueprints, world packs, adult passports (rejecting underage), and full bundle ZIPs', async () => {
    const bp: BuildingBlueprintV1 = {
      format: BUILDING_BLUEPRINT_FORMAT,
      version: 1,
      id: 'flat-test',
      name: 'Your flat',
      rooms: [{ id: 'living', name: 'Living Room' }],
      furniture: [{ id: 'sofa', kind: 'sofa', roomId: 'living' }],
      exportedAt: new Date().toISOString(),
    };
    const bpParsed = await parseCreatorImportFile('your-flat.lifesim-building.json', new TextEncoder().encode(JSON.stringify(bp)));
    expect(bpParsed.kind).toBe('building-blueprint');

    const pack = { format: 'lifesim-pack', id: 'my-block', name: 'My Block', version: '1.0.0', places: [] };
    const packParsed = await parseCreatorImportFile('my-block.lifesim-pack.json', new TextEncoder().encode(JSON.stringify(pack)));
    expect(packParsed.kind).toBe('world-pack');

    const adultCard = { format: 'lifesim-character', version: 1, player: { name: 'Dana', age: 25, pronouns: 'she' } };
    const adultParsed = await parseCreatorImportFile('dana-passport.json', new TextEncoder().encode(JSON.stringify(adultCard)));
    expect(adultParsed.kind).toBe('character-passport');

    const minorCard = { format: 'lifesim-character', version: 1, player: { name: 'Kid', age: 12, pronouns: 'they' } };
    const minorParsed = await parseCreatorImportFile('kid-passport.json', new TextEncoder().encode(JSON.stringify(minorCard)));
    expect(minorParsed.kind).toBe('error');

    const box = new THREE.Mesh(new THREE.BoxGeometry(4, 2.5, 4), new THREE.MeshStandardMaterial({ color: '#c0b0a0' }));
    const zipRes = await exportBuildingBundle({ architecture: [box] }, bp, { name: 'Your flat', format: 'blender-zip' });
    const zipParsed = await parseCreatorImportFile(zipRes.filename, new Uint8Array(await zipRes.blob.arrayBuffer()));
    expect(zipParsed.kind).toBe('bundle-zip');
    if (zipParsed.kind === 'bundle-zip') {
      const kinds = zipParsed.items.map((i) => i.kind).sort();
      expect(kinds).toEqual(['building-blueprint', 'glb']);
    }
  });

  it('stores/removes custom overrides in memory fallback and disables them in multiplayer', async () => {
    expect(canRenderCustomMeshOverrides(true)).toBe(false);
    expect(canRenderCustomMeshOverrides(false)).toBe(true);

    const slotKey = makeOverrideSlotKey('prop', 'sofa');
    const dummy = new Uint8Array([103, 108, 84, 70, 2, 0, 0, 0, 12, 0, 0, 0]).buffer;
    await customAssetOverrides.clearAll();
    await customAssetOverrides.setOverride(
      {
        slotKey,
        category: 'prop',
        targetId: 'sofa',
        label: 'Sofa / Couch',
        filename: 'sofa.glb',
        byteLength: dummy.byteLength,
        triangleCount: 156,
        meshCount: 1,
        bounds: { w: 2.1, h: 0.85, d: 0.9 },
        warnings: [],
        importedAt: new Date().toISOString(),
      },
      dummy,
    );
    expect(customAssetOverrides.list()).toHaveLength(1);
    expect(customAssetOverrides.getBuffer(slotKey)?.byteLength).toBe(dummy.byteLength);
    expect(customAssetOverrides.getPropBufferMap().has(slotKey)).toBe(true);

    await customAssetOverrides.removeOverride(slotKey);
    expect(customAssetOverrides.list()).toHaveLength(0);
    expect(customAssetOverrides.getBuffer(slotKey)).toBeNull();
  });
});

import { mountBuildingOverride } from '../src/lib/export/asset-importer';
import { loadVrmOrGlbFromBuffer } from '../src/lib/rig3d/vrm-loader';
it('fits solo building shells, cancels stale loads and accepts binary character buffers', async () => {
  const asset = await exportCatalogAsset(
    CREATOR_PROP_CATALOG.find((e) => e.id === 'sofa')!,
    { format: 'glb', era: 'modern' },
  );
  const data = await asset.blob.arrayBuffer();
  const rig = await loadVrmOrGlbFromBuffer(data.slice(0));
  expect(rig.root.children).toHaveLength(1);
  rig.dispose();
  const shell = new THREE.Group(),
    original = new THREE.Group();
  shell.add(original);
  const lot = { w: 5, d: 3, x: 2, y: 1, z: 4 };
  const cancel = mountBuildingOverride(shell, data.slice(0), lot, () => {
    throw Error('stale');
  });
  cancel();
  let release = () => {};
  await new Promise<void>((resolve) => {
    release = mountBuildingOverride(shell, data, lot, resolve);
  });
  expect(original.visible).toBe(false);
  expect(shell.children).toHaveLength(2);
  const box = new THREE.Box3().setFromObject(shell.children[1]!);
  expect(box.min.y).toBeCloseTo(1);
  expect(box.max.x - box.min.x).toBeLessThanOrEqual(5.05);
  expect(box.max.z - box.min.z).toBeLessThanOrEqual(3.05);
  release();
  expect(shell.children).toHaveLength(1);
});
