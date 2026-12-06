import { describe, expect, it } from 'vitest';
import { Game, loadMods, MINUTES_PER_DAY } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { DesktopKV } from '../src/lib/desktop';
import { CHUNK, SaveStore } from '../src/lib/saves';

// T-803: the desktop app's saves. The Rust side (apps/desktop/src-tauri/src/kv.rs) has its own tests; this checks
// the web side speaks its protocol: JSON text values, the command names and argument names, null for missing.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;

/** Stands in for the app's commands: what Rust would store, one string per key. */
function fakeApp() {
  const files = new Map<string, string>();
  const calls: string[] = [];
  const invoke = async <T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> => {
    calls.push(cmd);
    switch (cmd) {
      case 'kv_get':
        return (files.get(args.key as string) ?? null) as T;
      case 'kv_set_many':
        for (const [k, v] of args.entries as [string, unknown][]) {
          expect(typeof v, `value for ${k} is sent as JSON text`).toBe('string');
          files.set(k, v as string);
        }
        return undefined as T;
      case 'kv_del_many':
        for (const k of args.keys as string[]) files.delete(k);
        return undefined as T;
      case 'kv_keys':
        return [...files.keys()].filter((k) => k.startsWith(args.prefix as string)).sort() as T;
      case 'saves_dir':
        return '/data/lifesim/saves' as T;
      default:
        throw new Error(`unknown command ${cmd}`);
    }
  };
  return { files, calls, kv: new DesktopKV(invoke) };
}

describe('desktop saves', () => {
  it('a game saved and loaded through the app equals the game', async () => {
    const app = fakeApp();
    const store = new SaveStore(app.kv);
    const g = Game.create(content, 'city.new-in-town', { seed: 3, player: { name: 'Alex', pronouns: 'they', age: 24 } });
    g.perform('core-life.travel||walk:oldtown.cafe');
    g.advance(6 * MINUTES_PER_DAY);
    await store.writeGame('a', g, 'Alex');
    expect(g.log.length).toBeGreaterThan(CHUNK); // more than one log chunk on disk
    expect([...app.files.keys()].some((k) => k.startsWith('log:a:1'))).toBe(true);
    const save = await store.read('a');
    const { game } = Game.load(content, save);
    expect(game.world).toEqual(g.world);
    expect(Game.replay(content, game.log).world).toEqual(g.world);
    expect((await store.list()).map((s) => s.id)).toEqual(['a']);
    await store.remove('a');
    expect(app.files.size).toBe(0);
  });

  it('missing keys come back undefined; empty batches make no calls', async () => {
    const app = fakeApp();
    expect(await app.kv.get('slot:none')).toBeUndefined();
    await app.kv.setMany([]);
    await app.kv.delMany([]);
    expect(app.calls).toEqual(['kv_get']);
    expect(await app.kv.dir()).toBe('/data/lifesim/saves');
  });
});
