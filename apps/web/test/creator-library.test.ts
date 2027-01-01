import { beforeEach, describe, expect, it } from 'vitest';
import { exportCharacterCard } from '@lifesim/engine';
import { listActivityGraphs, type ActivityGraph } from '../src/lib/rig3d/choreography';
import { rig3DAnimationHooksOf } from '../src/lib/rig3d/mod-hooks';
import { creatorLibrary } from '../src/lib/creator/creator-library';
import { CREATOR_BUNDLE_FORMAT, exportCreatorBundleZip, exportSingleAssetJson, importCreatorFile } from '../src/lib/creator/creator-bundle';

const sampleGraph: ActivityGraph = {
  id: 'creator.test-wave',
  version: 1,
  label: 'Test Friendly Wave',
  category: 'platonic',
  adultOnly: false,
  minActors: 1,
  maxActors: 2,
  roles: [{ roleId: 'actor', label: 'Actor', preferredStances: ['stand'], canEscalatePosture: false, allowContact: false }],
  constraints: [],
  handGrips: [],
  gaze: [],
};

describe('Modular Creator Library & Bundle Pipeline', () => {
  beforeEach(() => {
    creatorLibrary.clear();
  });

  it('supports CRUD, Solo enable toggle, and live ActivityGraph/clip auto-registration', () => {
    const graphRec = creatorLibrary.save({
      kind: 'animation',
      name: 'Friendly Wave Graph',
      payload: { mode: 'graph', graph: sampleGraph },
    });
    expect(listActivityGraphs().some((g) => g.id === 'creator.test-wave')).toBe(true);

    const clipRec = creatorLibrary.save({
      kind: 'animation',
      name: 'Bright Idle Clip',
      payload: { mode: 'clip', baseLoop: 'idle' },
    });
    expect(rig3DAnimationHooksOf().some((h) => h.id === `creator:${clipRec.id}`)).toBe(true);

    creatorLibrary.toggleEnabled(graphRec.id, false);
    expect(listActivityGraphs().some((g) => g.id === 'creator.test-wave')).toBe(false);
    expect(creatorLibrary.list({ onlyEnabled: true }).some((r) => r.id === graphRec.id)).toBe(false);

    creatorLibrary.remove(clipRec.id);
    expect(rig3DAnimationHooksOf().some((h) => h.id === `creator:${clipRec.id}`)).toBe(false);
  });

  it('strictly enforces the 18+ age gate on adultOnly library records', () => {
    creatorLibrary.save({
      kind: 'prop',
      name: 'Adult Only Prop',
      adultOnly: true,
      payload: { category: 'custom' },
    });
    creatorLibrary.save({
      kind: 'prop',
      name: 'All Ages Chair',
      adultOnly: false,
      payload: { category: 'furniture' },
    });

    expect(creatorLibrary.list().map((r) => r.name)).toEqual(['All Ages Chair']);
    expect(creatorLibrary.list({ includeAdult: true, actorAge: 16 }).map((r) => r.name)).toEqual(['All Ages Chair']);
    expect(creatorLibrary.list({ includeAdult: false, actorAge: 25 }).map((r) => r.name)).toEqual(['All Ages Chair']);
  });

  it('round-trips multi-asset .lifesim-bundle.zip archives and single-asset JSON', async () => {
    const prop = creatorLibrary.save({
      kind: 'prop',
      name: 'Cozy Cafe Stool',
      era: 'modern',
      tags: ['cafe', 'sit'],
      payload: { category: 'furniture', posture: 'sit', scale: 1.1 },
    });
    const anim = creatorLibrary.save({
      kind: 'animation',
      name: 'Custom Bow',
      payload: { mode: 'clip', baseLoop: 'idle' },
    });

    const single = exportSingleAssetJson(prop);
    const singleBytes = new Uint8Array(await single.blob.arrayBuffer());
    const bundle = exportCreatorBundleZip([prop, anim], 'test-pack');
    expect(bundle.filename).toBe('test-pack.lifesim-bundle.zip');
    const bundleBytes = new Uint8Array(await bundle.blob.arrayBuffer());

    creatorLibrary.clear();
    expect(creatorLibrary.list()).toHaveLength(0);

    const resSingle = await importCreatorFile(single.filename, singleBytes);
    expect(resSingle.ok).toBe(true);
    expect(resSingle.imported[0]?.name).toBe('Cozy Cafe Stool');

    creatorLibrary.clear();
    const resBundle = await importCreatorFile(bundle.filename, bundleBytes);
    expect(resBundle.ok).toBe(true);
    expect(resBundle.imported.length).toBe(2);
    expect(creatorLibrary.byKind('prop')[0]?.name).toBe('Cozy Cafe Stool');
    expect(creatorLibrary.byKind('animation')[0]?.name).toBe('Custom Bow');
    expect(CREATOR_BUNDLE_FORMAT).toBe('lifesim-creator-bundle');
  });

  it('auto-detects OC Passport, Building Blueprint, World Pack, and ActivityGraph JSON imports', async () => {
    const card = exportCharacterCard({ name: 'Nova', age: 25, pronouns: 'she' }, { setting: 'city' });
    const enc = new TextEncoder();

    const r1 = await importCreatorFile('nova.json', enc.encode(JSON.stringify(card)));
    expect(r1.ok).toBe(true);
    expect(r1.imported[0]?.kind).toBe('character');

    const bp = { format: 'lifesim-building-blueprint', version: 1, name: 'Corner Bakery', rooms: [], furniture: [] };
    const r2 = await importCreatorFile('bakery.json', enc.encode(JSON.stringify(bp)));
    expect(r2.ok).toBe(true);
    expect(r2.imported[0]?.kind).toBe('building');

    const pack = { format: 'lifesim-pack', version: 1, id: 'custom-town', name: 'Harbor Folk' };
    const r3 = await importCreatorFile('pack.json', enc.encode(JSON.stringify(pack)));
    expect(r3.ok).toBe(true);
    expect(r3.imported[0]?.kind).toBe('world');

    const r4 = await importCreatorFile('wave.json', enc.encode(JSON.stringify(sampleGraph)));
    expect(r4.ok).toBe(true);
    expect(r4.imported[0]?.kind).toBe('animation');
  });
});
