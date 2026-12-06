import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeComfy, keepPicturesIn, type FakeComfy } from '@lifesim/images';
import { artOf, exportPack, importPack, makeArt, migratePictures, readPack } from '../src';
import { artWorld, memoryCache, SERVER } from './art-helpers';

// T-1503: pictures belong to the world: every save of it, with any server or none, uses what is already made. Only
// the player (and anyone whose looks change in that save) is drawn per save.
let comfy: FakeComfy;
beforeEach(() => {
  comfy = fakeComfy();
  vi.stubGlobal('fetch', comfy.fetch);
});
afterEach(() => {
  vi.unstubAllGlobals();
  keepPicturesIn(undefined);
});

/** Everything a save would show: every place at every moment and every person, asked for as play would. */
async function showAll(g: ReturnType<typeof artWorld>) {
  for (const d of g.content.art.all()) d.queue?.(d.list(g));
  for (const d of g.content.art.all()) await d.idle?.();
  return artOf(g).filter((i) => g.content.art.get(i.by)?.url?.(i.key)).length;
}

describe('T-1503: pictures per world', () => {
  it('a new save of a generated world makes no requests but the player', async () => {
    const cache = memoryCache();
    keepPicturesIn(cache);
    await makeArt(artWorld('town', 1, SERVER));
    expect(comfy.jobs).toHaveLength(126);
    keepPicturesIn(cache);
    const save = artWorld('town', 42, SERVER);
    expect(await showAll(save)).toBe(127);
    // One more job: this save's player.
    expect(comfy.jobs).toHaveLength(127);
    expect(comfy.jobs.at(-1)!.prompt).toContain('24-year-old person');
  });

  it('another checkpoint or size, or no server at all: the world’s pictures are still the ones made', async () => {
    const cache = memoryCache();
    keepPicturesIn(cache);
    await makeArt(artWorld('town', 1, SERVER));
    // Another checkpoint and bigger pictures: other keys, the same looks.
    keepPicturesIn(cache);
    const other = artWorld('town', 2, { scenes: { checkpoint: 'other.safetensors', size: 'sharp' }, portraits: { checkpoint: 'other.safetensors' } });
    for (const d of other.content.art.all()) d.queue?.(d.list(other).filter((i) => !i.perSave));
    for (const d of other.content.art.all()) await d.idle?.();
    expect(comfy.jobs).toHaveLength(126);
    // No server: shown all the same.
    keepPicturesIn(cache);
    const none = artWorld('town', 3);
    const cottage = 'harbour.cottage';
    expect(none.backdropOf(cottage)?.url).toMatch(/^data:image\/svg/);
    for (const d of none.content.art.all()) await d.idle?.();
    expect(none.backdropOf(cottage)?.url).toMatch(/^data:image\/png/);
    const someone = artOf(none).find((i) => i.kind === 'person' && !i.perSave)!.subject;
    none.avatarOf(someone);
    for (const d of none.content.art.all()) await d.idle?.();
    expect(none.avatarOf(someone)).toMatch(/^data:image\/png/);
    expect(comfy.jobs).toHaveLength(126);
  });

  it('migration: pictures made before looks were kept are found by every save, once per world', async () => {
    const cache = memoryCache();
    keepPicturesIn(cache);
    await makeArt(artWorld('town', 1, SERVER));
    // The old layout: pictures under their keys only.
    for (const k of [...cache.data.keys()]) if (k.startsWith('l')) cache.data.delete(k);
    keepPicturesIn(cache);
    const before = artWorld('town', 3);
    before.backdropOf('harbour.cottage');
    for (const d of before.content.art.all()) await d.idle?.();
    expect(before.backdropOf('harbour.cottage')?.url).toMatch(/^data:image\/svg/);
    // The game migrates on load: one pass for the world, then never again.
    keepPicturesIn(cache);
    expect(await migratePictures(artWorld('town', 1, SERVER), cache)).toBe(126);
    expect(await migratePictures(artWorld('town', 1, SERVER), cache)).toBe(0);
    keepPicturesIn(cache);
    const after = artWorld('town', 3);
    after.backdropOf('harbour.cottage');
    for (const d of after.content.art.all()) await d.idle?.();
    expect(after.backdropOf('harbour.cottage')?.url).toMatch(/^data:image\/png/);
    expect(comfy.jobs).toHaveLength(126);
  });
});

describe('T-1505: art packs', () => {
  it('a pack round-trips by look; wrong files, other worlds and non-pictures are refused', async () => {
    const cache = memoryCache();
    keepPicturesIn(cache);
    await makeArt(artWorld('town', 1, SERVER), { limit: 5 });
    const pack = await exportPack(artWorld('town', 1, SERVER));
    expect(pack.pictures).toHaveLength(5);
    expect(() => readPack({ hello: 1 })).toThrow('isn’t a lifesim art pack');
    expect(() => readPack({ ...pack, version: 2 })).toThrow('version 2');
    const junk = readPack({ ...pack, pictures: [...pack.pictures, { ...pack.pictures[0], url: 'javascript:alert(1)' }] });
    expect(junk.pictures).toHaveLength(5);
    keepPicturesIn(memoryCache());
    await expect(importPack(artWorld('city', 1), pack)).rejects.toThrow('another world (town)');
    const none = artWorld('town', 9);
    expect(await importPack(none, readPack(JSON.parse(JSON.stringify(pack))))).toEqual({ added: 5, kept: 0, unused: 0 });
    expect(comfy.jobs).toHaveLength(5);
  });
});
