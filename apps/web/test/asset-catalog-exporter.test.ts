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

import { zipEntries } from '@lifesim/bundled';
import {
  BUILDING_BLUEPRINT_FORMAT,
  CREATOR_ASSET_CATALOG,
  CREATOR_PROP_CATALOG,
  CREATOR_VEHICLE_CATALOG,
  buildCatalogAssetMesh,
  exportBuildingBlueprintJson,
  exportBuildingBundle,
  exportCatalogAsset,
  exportWorldDistrictBundle,
  type BuildingBlueprintV1,
} from '../src/lib/export/asset-catalog-exporter';

describe('Export Slice 3 — Asset Catalog, Building Blueprints & World Pack Exporter', () => {
  it('exposes curated props and RIDES-backed vehicles', () => {
    expect(CREATOR_PROP_CATALOG.length).toBeGreaterThanOrEqual(20);
    expect(CREATOR_VEHICLE_CATALOG.length).toBeGreaterThanOrEqual(1);
    expect(CREATOR_ASSET_CATALOG.length).toBe(CREATOR_PROP_CATALOG.length + CREATOR_VEHICLE_CATALOG.length);
  });

  it('builds centered (0,0,0) grounded meshes for modern/medieval props and vehicles', async () => {
    const sofa = CREATOR_PROP_CATALOG.find((e) => e.id === 'sofa')!;
    const fridge = CREATOR_PROP_CATALOG.find((e) => e.id === 'fridge')!;
    const car = CREATOR_VEHICLE_CATALOG.find((e) => e.kind === 'car') ?? CREATOR_VEHICLE_CATALOG[0]!;

    for (const [entry, era] of [
      [sofa, 'modern'],
      [fridge, 'medieval'],
      [car, 'modern'],
    ] as const) {
      const built = buildCatalogAssetMesh(entry, { era });
      try {
        const box = new THREE.Box3().setFromObject(built.group);
        expect(box.isEmpty()).toBe(false);
        const center = new THREE.Vector3();
        box.getCenter(center);
        expect(Math.abs(center.x)).toBeLessThan(0.05);
        expect(Math.abs(center.z)).toBeLessThan(0.05);
        expect(Math.abs(box.min.y)).toBeLessThan(0.05);
      } finally {
        built.dispose();
      }
    }

    const glb = await exportCatalogAsset(sofa, { format: 'glb', era: 'modern' });
    const bytes = new Uint8Array(await glb.blob.arrayBuffer());
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe('glTF');
    expect(glb.filename).toBe('sofa.glb');

    const stl = await exportCatalogAsset(sofa, { format: 'stl', era: 'modern' });
    expect(stl.filename).toBe('sofa.stl');
    expect(stl.byteLength).toBeGreaterThan(84);
  });

  it('exports Building Blueprint JSON and Building Blender Bundle ZIP', async () => {
    const blueprint: BuildingBlueprintV1 = {
      format: BUILDING_BLUEPRINT_FORMAT,
      version: 1,
      id: 'riverside-flat',
      name: 'Your flat',
      placeKind: 'home',
      districtId: 'riverside',
      rooms: [
        { id: 'living', name: 'Living Room', kind: 'living' },
        { id: 'kitchen', name: 'Kitchen', kind: 'kitchen' },
      ],
      furniture: [{ id: 'sofa', kind: 'sofa', roomId: 'living', label: 'Blue Sofa' }],
      exportedAt: new Date().toISOString(),
    };

    const jsonRes = exportBuildingBlueprintJson(blueprint);
    expect(jsonRes.filename).toBe('your-flat.lifesim-building.json');
    expect(JSON.parse(await jsonRes.blob.text()).format).toBe('lifesim-building-blueprint');

    const arch = new THREE.Mesh(new THREE.BoxGeometry(5, 2.7, 5), new THREE.MeshStandardMaterial({ color: '#c4b8a6' }));
    const zipRes = await exportBuildingBundle({ architecture: [arch] }, blueprint, {
      name: 'Your flat',
      format: 'blender-zip',
      worldName: 'Linden City',
    });
    const names = zipEntries(new Uint8Array(await zipRes.blob.arrayBuffer()))
      .map((e) => e.name)
      .sort();
    expect(names).toEqual(['LICENSE-EXPORT.txt', 'manifest.json', 'setup_in_blender.py', 'your-flat.glb', 'your-flat.lifesim-building.json']);
  });

  it('exports playable lifesim-pack JSON and World & District Bundle ZIP with simplified block mesh', async () => {
    const pack = {
      format: 'lifesim-pack',
      id: 'export-riverside',
      name: 'Riverside Block',
      version: '1.0.0',
      districts: [{ id: 'riverside', name: 'Riverside', x: 0, y: 0 }],
      places: [{ id: 'riverside.flat', name: 'Your flat', district: 'riverside', kind: 'home', tags: ['home'], description: '', public: false }],
      characters: [{ format: 'lifesim-character', version: 1, player: { name: 'Sam', age: 27, pronouns: 'she' } }],
    };

    const jsonRes = await exportWorldDistrictBundle(null, pack, { name: 'Riverside Block', format: 'pack-json' });
    expect(jsonRes.filename).toBe('riverside-block.lifesim-pack.json');

    const blockMesh = new THREE.Mesh(new THREE.BoxGeometry(12, 6, 8), new THREE.MeshStandardMaterial({ color: '#8d99ae' }));
    const zipRes = await exportWorldDistrictBundle({ architecture: [blockMesh] }, pack, {
      name: 'Riverside Block',
      format: 'pack-zip',
      radiusM: 40,
    });
    const entries = zipEntries(new Uint8Array(await zipRes.blob.arrayBuffer()));
    const names = entries.map((e) => e.name).sort();
    expect(names).toEqual(['LICENSE-EXPORT.txt', 'riverside-block-block.glb', 'riverside-block.lifesim-pack.json', 'setup_in_blender.py']);
  });
});
