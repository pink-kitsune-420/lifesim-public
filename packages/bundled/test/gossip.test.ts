import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, type Character } from '@lifesim/engine';
import { AXES, allFacts, factsKnownBy, knowersOf } from '@lifesim/mod-social';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-303: facts travel along the social graph, weighted by traits and closeness, and each knowing says how.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);

const hermit = (): Character => ({
  id: 'hermit',
  name: 'Hal Moss',
  descriptor: 'a man who keeps to himself',
  pronouns: 'he',
  age: 60,
  lod: 'abstract',
  location: 'riverside.park',
  stats: {},
  inventory: {},
  conditions: {},
  traits: ['nosy'],
  flags: {},
});

/** Monday 8:30 in the park: Alex, who knows Greta a little, tells her they're new in town. */
function toldGreta(seed: number) {
  const g = Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
  g.emit('character.add', { character: hermit() });
  until(g, day(0, 8, 30));
  g.emit('move', { who: 'player', to: 'riverside.park' });
  g.emit('move', { who: 'greta', to: 'riverside.park' });
  for (const [a, b] of [
    ['player', 'greta'],
    ['greta', 'player'],
  ] as const) {
    g.setRelFlag(a, b, 'knowsName', true);
    g.relate(a, b, { [AXES.familiarity]: 25, [AXES.affection]: 15 });
  }
  const share = g.options().find((o) => o.actionId === 'social.share' && o.target === 'greta' && o.variant === 'new-in-town');
  expect(share?.enabled, share?.reason).toBe(true);
  expect(share!.label).toBe("Tell Greta Holm you're new in town");
  g.perform(share!.key);
  const fact = allFacts(g).find((f) => f.text === 'Alex is new in town.')!;
  return { g, fact };
}

describe('gossip', () => {
  it('telling someone records who told them and how; they remember it', () => {
    const { g, fact } = toldGreta(1);
    expect(fact.about).toEqual(['player']);
    expect(fact.known.find((k) => k.who === 'greta')).toMatchObject({ from: 'player', how: 'told' });
    expect(fact.known.find((k) => k.who === 'player')).toMatchObject({ how: 'own' });
    expect(g.memoriesOf('greta', 'player').some((m) => m.text === 'Alex told me: Alex is new in town.')).toBe(true);
    expect(factsKnownBy(g, 'greta').map((f) => f.id)).toContain(fact.id);
  });

  it('a fact told to Greta reaches Mara within 3 days in most seeds, and never the man with no ties', () => {
    let reached = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const { g, fact } = toldGreta(seed);
      until(g, fact.t + 3 * MINUTES_PER_DAY);
      if (knowersOf(g, fact.id).includes('mara')) reached++;
      until(g, fact.t + 10 * MINUTES_PER_DAY);
      expect(knowersOf(g, fact.id), `seed ${seed}`).not.toContain('hermit');
    }
    expect(reached).toBeGreaterThanOrEqual(6);
  });

  it('every knowing came from someone who knew it earlier and knows the learner by name', () => {
    const { g, fact } = toldGreta(2);
    until(g, fact.t + 7 * MINUTES_PER_DAY);
    const f = allFacts(g).find((x) => x.id === fact.id)!;
    expect(f.known.length).toBeGreaterThan(3);
    for (const k of f.known) {
      if (k.how === 'own') continue;
      const teller = f.known.find((x) => x.who === k.from);
      expect(teller, `${k.who} heard it from ${k.from}`).toBeDefined();
      expect(teller!.t).toBeLessThanOrEqual(k.t);
      expect(g.rel(k.from!, k.who).flags.knowsName).toBe(true);
      expect(['told', 'heard']).toContain(k.how);
    }
    // Mara remembers who told her.
    const mara = f.known.find((k) => k.who === 'mara');
    if (mara) expect(g.memoriesOf('mara', 'player').some((m) => m.text.endsWith('told me: Alex is new in town.'))).toBe(true);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('a broken promise is a fact the other person can spread', () => {
    const g = Game.create(content, 'city.new-in-town', { seed: 3, player: { name: 'Alex', pronouns: 'they', age: 24 } });
    until(g, day(0, 15));
    for (const [a, b] of [
      ['player', 'mara'],
      ['mara', 'player'],
    ] as const)
      g.setRelFlag(a, b, 'knowsName', true);
    const t = g.world.time;
    g.emit('promise.make', {
      promise: {
        id: `meet:player:mara:${t}`,
        kind: 'meet',
        by: 'player',
        to: 'mara',
        made: t,
        place: 'riverside.park',
        at: t + 60,
        due: t + 120,
        status: 'open',
      },
    });
    until(g, day(0, 18));
    const f = allFacts(g).find((x) => x.about.includes('player') && x.about.includes('mara'))!;
    expect(f.text).toBe('Alex stood Mara Kovač up at Riverside Park.');
    expect(f.known.find((k) => k.who === 'mara')).toMatchObject({ how: 'own' });
  });

  it('neighbours at home are not "together": a district\'s homes are one hidden place for many homes', () => {
    const { g, fact } = toldGreta(5);
    // Late evening, everyone at home in Riverside: no face-to-face telling there.
    until(g, day(0, 21, 30));
    const f = allFacts(g).find((x) => x.id === fact.id)!;
    for (const k of f.known.filter((x) => x.how === 'told' && x.from !== 'player'))
      expect(g.world.places[g.char(k.who).location]?.hidden && k.t >= day(0, 21)).toBeFalsy();
  });

  it('old news stops spreading, and the store stays bounded', () => {
    const { g, fact } = toldGreta(4);
    until(g, fact.t + 20 * MINUTES_PER_DAY);
    const n = knowersOf(g, fact.id).length;
    until(g, fact.t + 30 * MINUTES_PER_DAY);
    expect(knowersOf(g, fact.id).length).toBe(n);
  });
});
