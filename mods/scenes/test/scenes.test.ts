import { beforeEach, describe, expect, it } from 'vitest';
import { Game, loadMods, MINUTES_PER_DAY } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { keepPicturesIn, type ImageCache, type ImageRequest, type ImageSource } from '@lifesim/images';
import { ALWAYS_AVOID, bandAt, bibleOf, sceneBackdrop, sceneStore, scenePrompt, skyOf, PLAIN_BIBLE, type SceneOptions } from '../src';

// T-806: pictures of places in the world's art style, kept so each is drawn once, and the player's choices.
const PNG = (n: string) => `data:image/png;base64,${btoa(n)}`;

function fakeSource(ms = 0) {
  const drawn: ImageRequest[] = [];
  const source: ImageSource = {
    id: 'fake',
    styles: true,
    draw: async (r) => {
      drawn.push(r);
      if (ms) await new Promise((res) => setTimeout(res, ms));
      return PNG(`${r.seed}|${r.prompt.length}|${r.style ? 's' : ''}`);
    },
  };
  return { drawn, source };
}
function memoryCache(): ImageCache & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get: async (k) => data.get(k),
    put: async (k, v) => void data.set(k, v),
    del: async (ks) => ks.forEach((k) => data.delete(k)),
    keys: async (p) => [...data.keys()].filter((k) => k.startsWith(p)),
  };
}
const world = (mods = [...DEFAULT_MODS, 'scenes']) =>
  Game.create(loadMods(BUNDLED_MODS, mods).content, 'city.new-in-town', { seed: 3, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const opts = (source?: ImageSource, extra: Partial<SceneOptions> = {}): SceneOptions => ({
  source,
  width: 64,
  height: 64,
  weather: true,
  style: '',
  avoid: '',
  match: 0.6,
  ...extra,
});
/** Let the store load prefs and pictures, and draw what's queued. */
const settle = async () => {
  for (let i = 0; i < 5; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await sceneStore.idle();
  }
};
const CAFE = 'oldtown.cafe';
/** Look at a place until its picture is there (prefs load, then the cache or a drawing), as the UI does. */
async function look(bd: ReturnType<typeof sceneBackdrop>, g: Game, place: string) {
  for (let i = 0; i < 4; i++) {
    const got = bd.src(g, place);
    if (!got.url.startsWith('data:image/svg')) return got;
    await settle();
  }
  return bd.src(g, place);
}

let cache: ReturnType<typeof memoryCache>;
beforeEach(() => {
  cache = memoryCache();
  keepPicturesIn(cache);
});

describe('the art bible and the prompt', () => {
  it('Linden City brings its own bible; without the scenes mod the city still loads', () => {
    expect(bibleOf(world()).id).toBe('city');
    expect(bibleOf(world()).style).toMatch(/European city/);
    expect(() => world(DEFAULT_MODS)).not.toThrow();
  });

  it('style, palette, the place, its district, the light and the sky, in that order; never people or children', () => {
    const { prompt, negative } = scenePrompt(
      PLAIN_BIBLE,
      { kind: 'cafe', description: 'A small café with plants.', district: 'Old Town' },
      'night',
      'wet',
    );
    expect(prompt.indexOf(PLAIN_BIBLE.style)).toBe(0);
    expect(prompt).toContain('a cafe in Old Town, A small café with plants, night');
    expect(prompt).toContain('rain, wet surfaces');
    expect(prompt).not.toMatch(/Bean|Bloom/);
    expect(negative.startsWith(ALWAYS_AVOID)).toBe(true);
    expect(negative).toMatch(/\bchild\b.*\bpeople in focus\b/);
  });

  it("the player's own style replaces the bible's style line; their 'never draw' is added to the bible's", () => {
    const b = { ...PLAIN_BIBLE, avoid: 'snow' };
    const { prompt, negative } = scenePrompt(b, { kind: 'park', description: 'Grass.' }, 'day', 'clear', 'watercolour illustration', 'cars');
    expect(prompt.startsWith('watercolour illustration, ')).toBe(true);
    expect(prompt).not.toContain(PLAIN_BIBLE.style);
    expect(negative.endsWith('snow, cars')).toBe(true);
  });

  it('times of day and weathers', () => {
    expect([6 * 60, 12 * 60, 18 * 60, 23 * 60, 2 * 60].map(bandAt)).toEqual(['morning', 'day', 'evening', 'night', 'night']);
    expect(['sunny', 'cloudy', 'cold', 'rain', undefined].map(skyOf)).toEqual(['clear', 'grey', 'grey', 'wet', 'grey']);
  });
});

describe('scene pictures', () => {
  it('a painted stand-in first, then the drawn picture; drawn once, and found in the cache next time', async () => {
    const g = world();
    g.perform('core-life.travel||walk:oldtown.cafe');
    const { drawn, source } = fakeSource();
    const bd = sceneBackdrop(opts(source));
    bd.src(g, CAFE);
    await settle();
    const first = bd.src(g, CAFE);
    expect(first.url).toMatch(/^data:image\/svg\+xml,/);
    expect(first.note).toBe('Drawing this picture…');
    await settle();
    const pic = bd.src(g, CAFE);
    expect(pic.url).toMatch(/^data:image\/png/);
    expect(drawn).toHaveLength(1);
    expect(drawn[0]!.prompt).toMatch(/European city.*a cafe in Old Town/);
    // A new session: the store forgets, the cache remembers.
    keepPicturesIn(cache);
    bd.src(g, CAFE);
    await settle();
    expect(bd.src(g, CAFE).url).toBe(pic.url);
    expect(drawn).toHaveLength(1);
  });

  it('a new picture for another time of day or weather, the same seed (composition) for the place', async () => {
    const g = world();
    const { drawn, source } = fakeSource();
    const bd = sceneBackdrop(opts(source));
    g.world.flags.weather = { id: 'sunny', label: 'Sunny', line: '' };
    const morning = (await look(bd, g, CAFE)).url;
    g.advance(10 * 60 + 30); // 18:00, evening
    const evening = (await look(bd, g, CAFE)).url;
    g.world.flags.weather = { id: 'rain', label: 'Rain', line: '' };
    const wet = (await look(bd, g, CAFE)).url;
    expect(new Set([morning, evening, wet]).size).toBe(3);
    expect(drawn).toHaveLength(3);
    expect(drawn[1]!.prompt).toMatch(/evening/);
    expect(drawn[2]!.prompt).toMatch(/rain, wet pavements/);
    expect(new Set(drawn.map((r) => r.seed)).size).toBe(1);
    // By time of day only, the weather doesn't matter.
    const byTime = sceneBackdrop(opts(source, { weather: false }));
    const inRain = (await look(byTime, g, CAFE)).url;
    g.world.flags.weather = { id: 'sunny', label: 'Sunny', line: '' };
    expect((await look(byTime, g, CAFE)).url).toBe(inRain);
  });

  it('draw another, then the previous one again without drawing it twice', async () => {
    const g = world();
    const { drawn, source } = fakeSource();
    const bd = sceneBackdrop(opts(source));
    const one = (await look(bd, g, CAFE)).url;
    expect(bd.menu(g, CAFE).map((m) => m.id)).toEqual(['another', 'own', 'style', 'prepare', 'clear']);
    await bd.choose(g, CAFE, 'another');
    const two = (await look(bd, g, CAFE)).url;
    expect(two).not.toBe(one);
    expect(drawn[1]!.seed).not.toBe(drawn[0]!.seed);
    expect(bd.menu(g, CAFE).map((m) => m.id)).toContain('previous');
    await bd.choose(g, CAFE, 'previous');
    expect((await look(bd, g, CAFE)).url).toBe(one);
    expect(drawn).toHaveLength(2);
    // A server that can't copy a style (sdapi) doesn't offer it.
    const plain = sceneBackdrop(opts({ id: 'sdapi', draw: source.draw }));
    await look(plain, g, CAFE);
    expect(plain.menu(g, CAFE).map((m) => m.id)).not.toContain('style');
  });

  it("the player's own picture stands in for every time of day, until they go back to drawn ones", async () => {
    const g = world();
    const { source } = fakeSource();
    const bd = sceneBackdrop(opts(source));
    bd.src(g, CAFE);
    await settle();
    await expect(bd.choose(g, CAFE, 'own', 'data:text/html;base64,PGI+')).rejects.toThrow(/isn’t a picture/);
    await bd.choose(g, CAFE, 'own', PNG('mine'));
    expect(bd.src(g, CAFE)).toEqual({ url: PNG('mine'), note: 'Your own picture' });
    g.advance(10 * 60);
    expect(bd.src(g, CAFE).url).toBe(PNG('mine'));
    expect(bd.menu(g, CAFE)[0]).toEqual({ id: 'drawn', label: 'Back to drawn pictures' });
    // Kept with the saves: a new session finds it.
    keepPicturesIn(cache);
    bd.src(g, CAFE);
    await settle();
    expect(bd.src(g, CAFE).url).toBe(PNG('mine'));
    await bd.choose(g, CAFE, 'drawn');
    expect(bd.src(g, CAFE).url).not.toBe(PNG('mine'));
    expect([...cache.data.keys()].some((k) => k.startsWith('own:'))).toBe(false);
  });

  it('copying a picture’s style: every new picture is drawn with it, until stopped', async () => {
    const g = world();
    const { drawn, source } = fakeSource();
    const bd = sceneBackdrop(opts(source));
    const ref = (await look(bd, g, CAFE)).url;
    await bd.choose(g, CAFE, 'style');
    expect(bd.menu(g, CAFE).map((m) => m.id)).toContain('nostyle');
    await look(bd, g, 'riverside.park');
    expect(drawn.at(-1)!.style).toEqual({ image: ref, weight: 0.6 });
    await bd.choose(g, CAFE, 'nostyle');
    await look(bd, g, 'riverside.park');
    expect(drawn.at(-1)!.style).toBeUndefined();
  });

  it('prepare draws every place as it looks now first; stop drops the rest; clear keeps your own pictures', async () => {
    const g = world();
    const { drawn, source } = fakeSource(1);
    const bd = sceneBackdrop(opts(source));
    await look(bd, g, CAFE);
    drawn.length = 0;
    await bd.choose(g, 'riverside.park', 'own', PNG('mine'));
    await bd.choose(g, CAFE, 'prepare');
    await new Promise((r) => setTimeout(r, 0)); // the cache has been checked; the rest is queued
    // Public places, and wherever you are (your flat).
    const places = Object.values(g.world.places).filter((p) => (p.public && !p.hidden) || p.id === g.player.location).length;
    expect(bd.menu(g, CAFE).find((m) => m.id === 'stop')?.label).toMatch(/Stop preparing \(\d+ waiting\)/);
    await bd.choose(g, CAFE, 'stop');
    await settle();
    expect(drawn.length).toBeLessThan(places);
    // Now let a whole round through: every place except the one with your own picture, now's light first.
    await bd.choose(g, CAFE, 'prepare');
    await settle();
    const now = drawn.slice(0, places - 1).map((r) => r.prompt.includes('soft daylight') || r.prompt.includes('low gold sunlight'));
    expect(now.every(Boolean)).toBe(true);
    // 12 per place, less the one already drawn before preparing.
    expect(drawn.length).toBe((places - 1) * 12 - 1);
    await bd.choose(g, CAFE, 'clear');
    expect([...cache.data.keys()].filter((k) => k.startsWith('s'))).toEqual([]);
    expect(cache.data.has('own:city:riverside.park')).toBe(true);
    expect(cache.data.has('prefs:city')).toBe(true);
  });

  it('without a picture server: painted pictures, a reason, and your own picture still works', async () => {
    const g = world();
    const bd = sceneBackdrop(opts(undefined), 'No checkpoint set yet.');
    bd.src(g, CAFE);
    await settle();
    expect(bd.src(g, CAFE)).toMatchObject({ url: expect.stringMatching(/^data:image\/svg/), note: 'No checkpoint set yet.' });
    expect(bd.menu(g, CAFE).map((m) => m.id)).toEqual(['own']);
  });

  it('pictures never enter the world: a day of play replays the same with the mod on', async () => {
    const g = world();
    const { source } = fakeSource();
    const bd = sceneBackdrop(opts(source));
    for (let i = 0; i < 3; i++) {
      bd.src(g, g.player.location);
      g.advance(MINUTES_PER_DAY / 3);
      await settle();
    }
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
