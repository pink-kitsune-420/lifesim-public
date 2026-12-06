import { describe, expect, it } from 'vitest';
import { Game, loadMods, MINUTES_PER_DAY } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { MemoryKV, SaveStore, TakenOverError } from '../src/lib/saves';
import { NotPairedError, RemoteKV } from '../src/lib/remote';

// T-804: a phone plays the PC's lives through phone access. The Rust side (apps/desktop/src-tauri/src/remote.rs)
// has its own tests; this checks the web side: the calls it makes, pairing, and two devices on one save.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const newGame = (seed = 1) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const CODE = '0123456789abcdef0123456789abcdef';

/** Stands in for the desktop app's phone access: the same calls, a folder of JSON text by key. */
function fakePc() {
  const files = new Map<string, string>();
  const seen: { url: string; auth: string | null }[] = [];
  const fetchFn = async (url: string, init: RequestInit): Promise<Response> => {
    const auth = new Headers(init.headers).get('authorization');
    seen.push({ url, auth });
    if (auth !== `Bearer ${CODE}`) return Response.json({ error: 'not paired' }, { status: 401 });
    const b = JSON.parse(String(init.body)) as Record<string, unknown>;
    switch (url) {
      case '/api/kv/get':
        return Response.json({ value: files.get(b.key as string) ?? null });
      case '/api/kv/set':
        for (const [k, v] of b.entries as [string, string][]) files.set(k, v);
        return Response.json({});
      case '/api/kv/del':
        for (const k of b.keys as string[]) files.delete(k);
        return Response.json({});
      case '/api/kv/keys':
        return Response.json({ keys: [...files.keys()].filter((k) => k.startsWith(b.prefix as string)).sort() });
    }
    return Response.json({ error: 'no such call' }, { status: 404 });
  };
  return { files, seen, fetchFn };
}

describe('phone access: saves through the PC', () => {
  it('a life saved from the phone lands in the PC folder and loads back the same', async () => {
    const pc = fakePc();
    const store = new SaveStore(new RemoteKV(CODE, pc.fetchFn));
    const g = newGame();
    g.perform('core-life.travel||walk:oldtown.cafe');
    g.advance(MINUTES_PER_DAY);
    await store.writeGame('a', g, 'Alex', 'phone');
    expect(pc.seen.every((s) => s.auth === `Bearer ${CODE}`)).toBe(true);
    expect(JSON.parse(pc.files.get('lock:a')!)).toMatchObject({ owner: 'phone' });
    const { game } = Game.load(content, await store.read('a'));
    expect(game.world).toEqual(g.world);
    expect((await store.list()).map((s) => s.name)).toEqual(['Alex']);
  });

  it('without a pairing code, or with the wrong one, it says how to pair', async () => {
    const pc = fakePc();
    await expect(new SaveStore(new RemoteKV(null, pc.fetchFn)).list()).rejects.toThrow(NotPairedError);
    expect(pc.seen).toEqual([]); // nothing sent without a code
    await expect(new SaveStore(new RemoteKV('f'.repeat(32), pc.fetchFn)).list()).rejects.toThrow(/scan the code/);
  });

  it('an unreachable PC says what to check', async () => {
    const kv = new RemoteKV(CODE, async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(kv.keys('slot:')).rejects.toThrow(/Is the desktop app open, with phone access on\?/);
  });
});

describe('one life on two devices', () => {
  it('the device that opened it last has it; the other one is refused and changes nothing', async () => {
    const folder = new MemoryKV();
    const pc = new SaveStore(folder);
    const phone = new SaveStore(folder);
    const g = newGame();
    await pc.writeGame('a', g, 'Alex', 'pc');
    expect(await pc.holder('a')).toBe('pc');

    // The phone opens the same life and plays a day.
    const onPhone = Game.load(content, await phone.read('a')).game;
    await phone.claim('a', 'phone');
    onPhone.advance(MINUTES_PER_DAY);
    await phone.writeGame('a', onPhone, 'Alex', 'phone');

    // The PC, still open on the old state, tries to autosave: refused, the phone's day stands.
    g.advance(2 * MINUTES_PER_DAY);
    await expect(pc.writeGame('a', g, 'Alex', 'pc')).rejects.toThrow(TakenOverError);
    expect((await pc.read('a')).world.time).toBe(onPhone.world.time);

    // Taking it back on the PC: open again (the phone's day included) and carry on.
    const back = Game.load(content, await pc.read('a')).game;
    await pc.claim('a', 'pc');
    back.advance(60);
    await pc.writeGame('a', back, 'Alex', 'pc');
    await expect(phone.writeGame('a', onPhone, 'Alex', 'phone')).rejects.toThrow(TakenOverError);
    expect(Game.replay(content, (await pc.read('a')).log).world).toEqual(back.world);
  });

  it("a new life is the writing device's from its first save; deleting it removes the lock too", async () => {
    const folder = new MemoryKV();
    const store = new SaveStore(folder);
    await store.writeGame('b', newGame(2), 'Bo', 'phone');
    expect(await store.holder('b')).toBe('phone');
    await store.remove('b');
    expect(await folder.keys('')).toEqual([]);
  });

  it('writes without an owner (copies, imports) are never refused', async () => {
    const store = new SaveStore(new MemoryKV());
    await store.writeGame('c', newGame(3), 'Cy', 'phone');
    await expect(store.writeGame('c', newGame(3), 'Cy')).resolves.toMatchObject({ id: 'c' });
  });
});
