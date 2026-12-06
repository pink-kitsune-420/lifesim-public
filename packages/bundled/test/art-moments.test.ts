import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeComfy, keepPicturesIn, type FakeComfy } from '@lifesim/images';
import { activeStory } from '@lifesim/mod-story';
import { artOf, exportPack, importPack, readPack } from '../src';
import { artWorld, memoryCache, SERVER } from './art-helpers';

// T-1605: a moment in a story asks for its own picture (what it shows, at the time of day): found at once (stored, or
// kept from an art pack), else drawn; the place's picture until then, and again when the story is over.
let comfy: FakeComfy;
beforeEach(() => {
  comfy = fakeComfy();
  vi.stubGlobal('fetch', comfy.fetch);
});
afterEach(() => {
  vi.unstubAllGlobals();
  keepPicturesIn(undefined);
});

type G = ReturnType<typeof artWorld>;
const settle = async (g: G) => {
  for (const d of g.content.art.all()) await d.idle?.();
};
function pipe(g: G) {
  g.emit('story.queue', { story: { id: 'drama.burst-pipe', vars: {}, at: g.world.time } });
  for (let i = 0; i < 6 && !activeStory(g); i++) g.advance(5);
  expect(activeStory(g)?.picture).toBe('water spreading across a bathroom floor from a burst pipe');
}
const here = (g: G) => g.backdropOf(g.player.location);
/** Look at the scene until nothing more is coming (the first look loads the world's picture settings). */
async function look(g: G) {
  for (let i = 0; i < 4; i++) {
    here(g);
    await settle(g);
    await new Promise((r) => setTimeout(r, 0));
  }
  return here(g)!;
}

describe('T-1605: pictures for moments', () => {
  it('drawn live: the place picture until the moment is ready, the moment while the story is open, the place after', async () => {
    keepPicturesIn(memoryCache());
    const g = artWorld('city', 1, SERVER);
    const place = (await look(g)).url;
    expect(place).toMatch(/^data:image\/png/);
    pipe(g);
    // Asked for now; until it's drawn, the place.
    expect(here(g)!.url).toBe(place);
    await look(g);
    expect(comfy.jobs.at(-1)!.prompt).toContain('burst pipe');
    expect(comfy.jobs.at(-1)!.prompt).not.toMatch(/Riverside|flat/);
    const moment = here(g)!;
    expect(moment.alt).toBe('Picture: A burst pipe');
    expect(moment.url).toMatch(/^data:image\/png/);
    // The story over: the place again. The moment is on the world's list now (a Moments picture).
    g.perform(g.options().find((o) => o.actionId === 'story.choose' && o.key.endsWith('|wait'))!.key);
    expect(here(g)!.alt).toBeUndefined();
    expect(
      artOf(g)
        .filter((i) => i.kind === 'moment')
        .map((i) => [i.label, i.note]),
    ).toEqual([['A burst pipe', 'morning']]);
  });

  it('from an art pack: kept by look in a game that never saw it, and shown at once with no server', async () => {
    keepPicturesIn(memoryCache());
    const a = artWorld('city', 1, SERVER);
    pipe(a);
    await look(a);
    const pack = readPack(JSON.parse(JSON.stringify(await exportPack(a))));
    const moments = pack.pictures.filter((p) => p.kind === 'moment');
    expect(moments).toHaveLength(1);
    // Another game, another seed (another weather), its own storage, no server.
    keepPicturesIn(memoryCache());
    const b = artWorld('city', 7);
    const r = await importPack(b, pack);
    expect(r.kept).toBe(1);
    const jobs = comfy.jobs.length;
    pipe(b);
    expect((await look(b)).url).toBe(moments[0]!.url);
    expect(comfy.jobs.length).toBe(jobs);
  });

  it('every story a life event or a resident’s life plays has a picture with no people in it', () => {
    const g = artWorld('city');
    const stories = g.content.customRegistry<{ id: string; picture?: unknown }>('storylets')!.all();
    const missing = stories.filter((s) => /^(drama|social\.life)\./.test(s.id) && !s.picture).map((s) => s.id);
    expect(missing).toEqual([]);
    // Every description, for every kind it can take: things and settings only.
    const PEOPLE = /\b(man|men|woman|women|person|people|friend|friends|girl|boy|child|children|he|she|him|her|they|couple|face|faces)\b/i;
    const ctx = (kind: string) => ({ game: g, actor: g.player, vars: { kind } });
    const said = stories.flatMap((s) =>
      typeof s.picture === 'string'
        ? [s.picture]
        : typeof s.picture === 'function' && s.id !== 'drama.written'
          ? ['wardrobe', 'plants', 'lend', 'savings', 'fit', 'friends', 'promotion', ''].map((k) => (s.picture as (c: unknown) => string)(ctx(k)))
          : [],
    );
    expect(said.length).toBeGreaterThan(25);
    expect(said.filter((t) => PEOPLE.test(t))).toEqual([]);
  });
});
