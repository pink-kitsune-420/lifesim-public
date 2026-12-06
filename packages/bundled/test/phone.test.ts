import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, SLOTS } from '@lifesim/engine';
import { phoneOf } from '@lifesim/mod-phone';
import { addFact, AXES, learnFact } from '@lifesim/mod-social';
import { infect } from '@lifesim/mod-health';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-605: the phone. Messages, a call log, and a feed of things the player could plausibly see, and nothing else.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const start = (seed = 1) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const fresh = { 'need.food': 90, 'need.energy': 90, 'need.hygiene': 90, 'need.fun': 90, 'need.social': 50 };
const feed = (g: Game) => JSON.stringify(g.panels(SLOTS.phone, { viewer: 'player' }).find((p) => p.id === 'social.feed') ?? null);
const connect = (g: Game, who: string) => {
  for (const [a, b] of [
    ['player', who],
    [who, 'player'],
  ]) {
    g.setRelFlag(a, b, 'knowsName', true);
    g.setRelFlag(a, b, 'hasNumber', true);
    g.relate(a, b, { [AXES.familiarity]: 30, [AXES.affection]: 25 });
  }
};
/** A couple bond between two residents, the way drift makes them. */
const couple = (g: Game, a: string, b: string) => g.emit('social.bond', { a, b, kind: 'couple', reason: 'they kept running into each other' });

describe('the phone', () => {
  it('the feed: posts from people you know and have the number of, never from strangers', () => {
    const g = start();
    until(g, day(0, 10));
    // Viktor and Greta get together; the player knows neither.
    couple(g, 'viktor', 'greta');
    const { posts } = phoneOf(g);
    expect(posts.some((p) => p.by === 'viktor' && /Greta/.test(p.text))).toBe(true);
    expect(feed(g)).not.toMatch(/Viktor|Greta/);
    // Knowing someone's name isn't following them.
    g.setRelFlag('player', 'viktor', 'knowsName', true);
    g.setRelFlag('viktor', 'player', 'knowsName', true);
    expect(feed(g)).not.toMatch(/Greta/);
    // Having their number is.
    connect(g, 'viktor');
    expect(feed(g)).toMatch(/Viktor/);
    expect(feed(g)).toMatch(/Greta/);
  });

  it('what you heard: only facts you actually know and believe, and never secrets', () => {
    const g = start();
    until(g, day(0, 10));
    connect(g, 'mara');
    const heard = addFact(g, { id: 'test:heard', about: ['jonas'], text: 'Jonas is thinking of selling the café.', kind: 'event', juicy: 4 }, [
      'mara',
    ]);
    const unknown = addFact(
      g,
      { id: 'test:unknown', about: ['priya'], text: 'Priya has applied for a job in another city.', kind: 'event', juicy: 4 },
      ['tom'],
    );
    const secret = addFact(
      g,
      { id: 'test:secret', about: ['mara'], text: 'Mara is thinking of quitting.', kind: 'personal', juicy: 5, secret: true },
      ['mara'],
    );
    const lie = addFact(g, { id: 'test:lie', about: ['tom'], text: 'Tom won the lottery.', kind: 'event', juicy: 5, true: false, by: 'elif' }, [
      'elif',
    ]);
    learnFact(g, heard, 'player', 'mara', 'told');
    learnFact(g, secret, 'player', 'mara', 'told');
    learnFact(g, lie, 'player', 'elif', 'told');
    g.emit('fact.disbelieve', { id: lie.id, who: 'player' });
    expect(feed(g)).toContain('Jonas is thinking of selling the café.');
    expect(feed(g)).toContain('from Mara');
    expect(feed(g)).not.toContain(unknown.text);
    expect(feed(g)).not.toContain(secret.text);
    expect(feed(g)).not.toContain(lie.text);
  });

  it('a friend with the flu posts about it; a stranger with the flu does not show up', () => {
    const g = start();
    until(g, day(0, 10));
    connect(g, 'mara');
    infect(g, 'mara', 'flu', { sev: 1, stage: 'sick' });
    infect(g, 'daniel', 'flu', { sev: 1, stage: 'sick' });
    expect(feed(g)).toMatch(/Mara[^"]*flu/);
    expect(feed(g)).not.toMatch(/Daniel/);
  });

  it('messages: your texts and their replies, texts out of the blue, and calls', () => {
    const g = start();
    until(g, day(1, 10));
    connect(g, 'mara');
    g.emit('stats.set', { who: 'player', values: fresh });
    g.emit('move', { who: 'player', to: 'riverside.park' });
    g.perform(g.options().find((o) => o.actionId === 'social.text' && o.variant === 'mara')!.key);
    const thread = phoneOf(g).threads.mara!;
    expect(thread.name).toBe('Mara Kovač');
    expect(thread.msgs.length).toBeGreaterThanOrEqual(1);
    expect(thread.msgs[0]!.me).toBe(true);
    // Calling in sick goes in the call log.
    g.emit('flag.set', { who: 'player', key: 'job', value: { id: 'city.barista', since: 0, performance: 60, missed: 0, owed: 0, done: [] } });
    infect(g, 'player', 'flu', { sev: 1, stage: 'sick' });
    g.perform(g.options().find((o) => o.actionId === 'health.call-in-sick')!.key);
    expect(phoneOf(g).calls.some((c) => c.dir === 'out' && c.name === 'Bean & Bloom')).toBe(true);
    const panels = JSON.stringify(g.panels(SLOTS.phone, { viewer: 'player' }));
    expect(panels).toContain('Messages');
    expect(panels).toContain('Mara Kovač');
    expect(panels).toContain('Calls');
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('two weeks of a friend reaching out: the texts are in the thread', () => {
    const g = start();
    until(g, day(0, 9));
    connect(g, 'mara');
    g.relate('mara', 'player', { [AXES.affection]: 40 });
    for (let d = 1; d <= 14; d++) {
      until(g, day(d, 8));
      g.emit('stats.set', { who: 'player', values: { ...fresh, money: 500 } });
    }
    const texted = g.log.filter((e) => e.type === 'narrate' && /^Mara( Kovač)? texts:/.test(e.data.text)).length;
    expect(texted).toBeGreaterThan(0);
    expect(phoneOf(g).threads.mara!.msgs.filter((m) => !m.me).length).toBeGreaterThanOrEqual(texted);
    expect(g.runtimeProblems).toEqual([]);
  });

  it('without the phone mod there is no phone tab, and texting still works', () => {
    const noPhone = loadMods(
      BUNDLED_MODS,
      DEFAULT_MODS.filter((m) => m !== 'phone'),
    ).content;
    const g = Game.create(noPhone, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
    until(g, day(1, 10));
    connect(g, 'mara');
    g.emit('move', { who: 'player', to: 'riverside.park' });
    expect(g.perform(g.options().find((o) => o.actionId === 'social.text' && o.variant === 'mara')!.key).ok).toBe(true);
    expect(g.panels(SLOTS.phone, { viewer: 'player' })).toEqual([]);
    expect(g.runtimeProblems).toEqual([]);
  });
});
