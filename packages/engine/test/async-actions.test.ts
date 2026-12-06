import { describe, expect, it } from 'vitest';
import { Game, loadMods, type Character, type ModDefinition } from '../src';

// T-203: typed input, an async prepare step, and panel-only actions.
const person = (id: string, extra: Partial<Character> = {}): Character => ({
  id,
  name: id,
  descriptor: id,
  pronouns: 'they',
  age: 30,
  lod: 'abstract',
  location: 'room',
  stats: {},
  inventory: {},
  conditions: {},
  traits: [],
  flags: {},
  ...extra,
});

let prepareCalls = 0;
let release: (() => void) | null = null;

const mod: ModDefinition = {
  id: 'echo',
  name: 'Echo',
  version: '1.0.0',
  setup(api) {
    api.event<{ text: string; source: string }>({
      id: 'echo.said',
      reduce(world, d) {
        world.flags.said = [...((world.flags.said as string[]) ?? []), `${d.source}:${d.text}`];
      },
    });
    api.action({
      id: 'echo.say',
      label: 'Say',
      category: 'Talk',
      listed: false,
      input: { label: 'Say something', maxLength: 10 },
      minutes: 2,
      async prepare(ctx) {
        prepareCalls++;
        if (ctx.input === 'boom') throw new Error('model exploded');
        if (ctx.input === 'wait') await new Promise<void>((r) => (release = r));
        if (ctx.input === 'dice') ctx.rng.next();
        return { reply: ctx.input!.toUpperCase() };
      },
      perform(ctx) {
        const prepared = ctx.prepared as { reply: string } | undefined;
        ctx.game.emit('echo.said', { text: prepared?.reply ?? `(${ctx.input})`, source: prepared ? 'ai' : 'template' });
      },
    });
    api.action({
      id: 'echo.wave',
      label: 'Wave',
      category: 'Social',
      visible: (ctx) => !ctx.world.flags.noWave,
      minutes: 1,
      perform: (ctx) => ctx.game.emit('echo.said', { text: 'wave', source: 'plain' }),
    });
    // A follow-up the UI runs by itself (T-207): enabled while something waits for it, gone once done.
    api.action({
      id: 'echo.follow-up',
      label: 'Follow up',
      category: 'Talk',
      auto: true,
      visible: (ctx) => (said(ctx.game) ?? []).some((s) => s.startsWith('ai:')) && !ctx.world.flags.followedUp,
      minutes: 0,
      perform: (ctx) => ctx.game.emit('flag.set', { key: 'followedUp', value: true }),
    });
    api.scenario({
      id: 'echo.start',
      label: 'S',
      description: '',
      setup({ game }) {
        game.emit('place.add', { place: { id: 'room', name: 'Room', district: 'd', kind: 'room', tags: [], public: true, description: '' } });
        game.emit('character.add', { character: person('me', { isPlayer: true, lod: 'full' }) });
        game.emit('player.set', { id: 'me' });
      },
    });
  },
};

const start = () => Game.create(loadMods([mod], ['echo']).content, 'echo.start', { seed: 1, player: { name: 'me', pronouns: 'they', age: 30 } });
const said = (g: Game) => g.world.flags.said as string[] | undefined;

describe('actions with typed input and an async prepare step', () => {
  it('options say which actions are panel-only and which take input', () => {
    const g = start();
    const say = g.options().find((o) => o.actionId === 'echo.say')!;
    expect(say.listed).toBe(false);
    expect(say.input).toEqual({ label: 'Say something', maxLength: 10 });
    expect(g.options().find((o) => o.actionId === 'echo.wave')!.listed).toBe(true);
  });

  it('auto actions: marked for the UI, never in the main list, gone once performed', async () => {
    const g = start();
    expect(g.options().some((o) => o.auto)).toBe(false);
    await g.performAsync('echo.say||', undefined, { input: 'hi' });
    const follow = g.options().find((o) => o.auto);
    expect(follow).toMatchObject({ actionId: 'echo.follow-up', enabled: true, listed: false, auto: true });
    expect(g.options().find((o) => o.actionId === 'echo.wave')!.auto).toBeUndefined();
    await g.performAsync(follow!.key);
    expect(g.options().some((o) => o.auto)).toBe(false);
  });

  it('performAsync runs prepare, then perform with its result; the text is in the log and replays', async () => {
    const g = start();
    const r = await g.performAsync('echo.say||', undefined, { input: '  hello  ' });
    expect(r.ok).toBe(true);
    expect(said(g)).toEqual(['ai:HELLO']);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('input is trimmed and cut to maxLength; missing input is refused', async () => {
    const g = start();
    await g.performAsync('echo.say||', undefined, { input: 'abcdefghijklmnop' });
    expect(said(g)).toEqual(['ai:ABCDEFGHIJ']);
    expect(await g.performAsync('echo.say||', undefined, { input: '   ' })).toMatchObject({ ok: false, reason: 'Say something first.' });
    expect(g.perform('echo.say||')).toMatchObject({ ok: false, reason: 'Say something first.' });
  });

  it('prepare cannot move the seeded RNG (the sequence stays the same with and without a model)', async () => {
    const a = start();
    const b = start();
    await a.performAsync('echo.say||', undefined, { input: 'dice' });
    b.perform('echo.say||', undefined, { input: 'dice' });
    expect(a.rng.snapshot()).toEqual(b.rng.snapshot());
  });

  it('sync perform skips prepare (the written fallback is used)', () => {
    const g = start();
    prepareCalls = 0;
    expect(g.perform('echo.say||', undefined, { input: 'hi' }).ok).toBe(true);
    expect(prepareCalls).toBe(0);
    expect(said(g)).toEqual(['template:(hi)']);
  });

  it('a throwing prepare is a runtime problem, and perform falls back', async () => {
    const g = start();
    const r = await g.performAsync('echo.say||', undefined, { input: 'boom' });
    expect(r.ok).toBe(true);
    expect(said(g)).toEqual(['template:(boom)']);
    expect(g.runtimeProblems.some((p) => p.where === 'action echo.say.prepare' && /exploded/.test(p.message))).toBe(true);
  });

  it('one at a time: a second action while one is pending is refused, and pending says what runs', async () => {
    const g = start();
    const first = g.performAsync('echo.say||', undefined, { input: 'wait' });
    expect(g.pending).toMatchObject({ actionId: 'echo.say', label: 'Say' });
    expect(await g.performAsync('echo.wave||')).toMatchObject({ ok: false, reason: 'Busy.' });
    expect(g.perform('echo.wave||')).toMatchObject({ ok: false, reason: 'Busy.' });
    await new Promise((r) => setTimeout(r, 0));
    release!();
    expect((await first).ok).toBe(true);
    expect(g.pending).toBeNull();
    expect(said(g)).toEqual(['ai:WAIT']);
  });

  it('an option that stopped being possible during the wait fails cleanly', async () => {
    const g = start();
    const p = g.performAsync('echo.say||', undefined, { input: 'wait' });
    // The world changes while the model thinks (in a real game: a save loaded, a scripted event).
    g.world.flags.noSay = true;
    g.content.actions.get('echo.say')!.visible = (ctx) => !ctx.world.flags.noSay;
    await new Promise((r) => setTimeout(r, 0));
    release!();
    expect(await p).toMatchObject({ ok: false, reason: "That's no longer possible." });
    expect(said(g)).toBeUndefined();
  });
});
