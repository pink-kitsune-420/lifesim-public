import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY } from '@lifesim/engine';
import { AXES, allFacts, learnFact, threadOf, unsettled, type Pledge } from '@lifesim/mod-social';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-304: beliefs can differ from the truth; lies and secrets are records, and they can come out.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const know = (g: Game, a: string, b: string, axes: Record<string, number> = {}) => {
  for (const [x, y] of [
    [a, b],
    [b, a],
  ] as const) {
    g.setRelFlag(x, y, 'knowsName', true);
    g.relate(x, y, { [AXES.familiarity]: 40, [AXES.affection]: 25, [AXES.trust]: 20, ...axes });
  }
};

/** Alex promises to meet Mara in the park on Tuesday at 16:00, then spends that hour at the pub, where Tom works. */
function stoodUpAtThePub(seed = 1) {
  const g = Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
  until(g, day(0, 15));
  know(g, 'player', 'mara');
  const at = day(1, 16);
  const promise: Pledge = {
    id: `meet:player:mara:${g.world.time}`,
    kind: 'meet',
    by: 'player',
    to: 'mara',
    made: g.world.time,
    place: 'riverside.park',
    at,
    due: at + 60,
    status: 'open',
  };
  g.emit('promise.make', { promise });
  g.setFlag('mara', 'appointment', { place: 'riverside.park', from: at - 15, until: at + 90 });
  until(g, day(1, 15, 50));
  g.emit('move', { who: 'player', to: 'oldtown.pub' });
  until(g, day(1, 17, 30));
  return { g, promise };
}
/**
 * Tuesday 17:30, straight after the missed meeting, Alex finds Mara: before the first hour of gossip, so she hasn't
 * heard from Tom yet (by the next morning she often has: he phones her that evening).
 */
const excuses = (g: Game) => {
  expect(g.world.time).toBe(day(1, 17, 30));
  g.emit('move', { who: 'player', to: 'riverside.park' });
  g.emit('move', { who: 'mara', to: 'riverside.park' });
  return g.options().filter((o) => o.actionId === 'social.excuse' && o.target === 'mara');
};
const seenFact = (g: Game) => allFacts(g).find((f) => f.id.startsWith('seen:'));
const lieFact = (g: Game) => allFacts(g).find((f) => f.true === false);

describe('beliefs and lies', () => {
  it('whoever saw you elsewhere during the meeting knows where you really were', () => {
    const { g } = stoodUpAtThePub();
    const seen = seenFact(g)!;
    expect(seen.text).toBe('Alex was at The Copper Kettle on Tuesday at 16:00.');
    expect(seen.known.map((k) => k.who)).toContain('tom');
    expect(seen.true).not.toBe(false);
  });

  it('a lie is believed, and exposed when a witness talks', () => {
    const { g } = stoodUpAtThePub();
    const opts = excuses(g);
    expect(opts.map((o) => o.label)).toEqual(['Admit to Mara Kovač that you forgot', 'Tell Mara Kovač you were ill']);
    const trust = g.axis('mara', 'player', AXES.trust);
    g.perform(opts.find((o) => o.variant === 'ill')!.key);
    const lie = lieFact(g)!;
    expect(lie).toMatchObject({ text: 'Alex was ill on Tuesday.', by: 'player', about: ['player'] });
    expect(lie.known.find((k) => k.who === 'mara')).toMatchObject({ from: 'player', how: 'told' });
    expect(lie.known.find((k) => k.who === 'mara')!.believes).not.toBe(false);
    // Believed: it repairs things, and the broken promise is no longer "unsettled".
    const repaired = g.axis('mara', 'player', AXES.trust);
    expect(repaired).toBeGreaterThan(trust);
    expect(unsettled(g, 'mara', 'player')).toEqual([]);
    expect(g.memoriesOf('mara', 'player').some((m) => /said they were ill/.test(m.text))).toBe(true);

    // The witness talks: Tom tells Mara where Alex really was.
    learnFact(g, seenFact(g)!, 'mara', 'tom', 'told');
    const after = allFacts(g).find((f) => f.id === lie.id)!;
    expect(after.known.find((k) => k.who === 'mara')!.believes).toBe(false);
    expect(g.axis('mara', 'player', AXES.trust)).toBeLessThanOrEqual(repaired - 15);
    expect(g.memoriesOf('mara', 'player').some((m) => m.kind === 'lie' && /Alex lied to me/.test(m.text))).toBe(true);
    expect(threadOf(g, 'mara', 'player')!.beats.some((b) => b.kind === 'lie')).toBe(true);
    expect(
      allFacts(g)
        .find((f) => f.text === 'Alex lied to Mara Kovač.')
        ?.known.map((k) => k.who),
    ).toContain('mara');
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('the truth is never exposed', () => {
    const { g } = stoodUpAtThePub();
    g.perform(excuses(g).find((o) => o.variant === 'forgot')!.key);
    expect(lieFact(g)).toBeUndefined();
    learnFact(g, seenFact(g)!, 'mara', 'tom', 'told');
    expect(g.memoriesOf('mara', 'player').some((m) => m.kind === 'lie')).toBe(false);
  });

  it('a lie to someone who already knows the truth is not believed', () => {
    const { g } = stoodUpAtThePub();
    learnFact(g, seenFact(g)!, 'mara', 'tom', 'told');
    const trust = g.axis('mara', 'player', AXES.trust);
    g.perform(excuses(g).find((o) => o.variant === 'ill')!.key);
    expect(lieFact(g)!.known.find((k) => k.who === 'mara')!.believes).toBe(false);
    expect(g.axis('mara', 'player', AXES.trust)).toBeLessThan(trust);
  });

  it('an unrelated true fact does not expose a lie', () => {
    const { g } = stoodUpAtThePub();
    g.perform(excuses(g).find((o) => o.variant === 'ill')!.key);
    const other = allFacts(g).find((f) => f.id === 'self:new-in-town:player');
    expect(other).toBeUndefined();
    g.perform(g.options().find((o) => o.actionId === 'social.share' && o.target === 'mara' && o.variant === 'new-in-town')!.key);
    expect(lieFact(g)!.known.find((k) => k.who === 'mara')!.believes).not.toBe(false);
  });
});

describe('secrets', () => {
  /** Sam trusts Alex enough to confide once their ordinary facts are told. */
  function confided() {
    for (let seed = 1; seed < 30; seed++) {
      const g = Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
      until(g, day(0, 18));
      g.emit('move', { who: 'player', to: 'northgate.gym' });
      g.emit('move', { who: 'sam', to: 'northgate.gym' });
      know(g, 'player', 'sam', { [AXES.trust]: 45, [AXES.affection]: 40, [AXES.familiarity]: 60 });
      g.setRelFlag('player', 'sam', 'learned', 99);
      for (let i = 0; i < 6 && !allFacts(g).some((f) => f.secret); i++) {
        const o = g.options().find((x) => x.actionId === 'social.ask-life' && x.target === 'sam');
        if (o?.enabled) g.perform(o.key, undefined, { invited: true });
        g.advance(60);
        g.emit('move', { who: 'sam', to: 'northgate.gym' });
        g.emit('move', { who: 'player', to: 'northgate.gym' });
      }
      const secret = allFacts(g).find((f) => f.secret);
      if (secret) return { g, secret };
    }
    throw new Error('Sam never confided');
  }

  it('confided only with enough trust, as a secret the player knows; being told is not a leak', () => {
    const { secret } = confided();
    expect(secret.about).toEqual(['sam']);
    expect(secret.out).toBeFalsy();
    expect(secret.known.find((k) => k.who === 'player')).toMatchObject({ from: 'sam', how: 'told' });
  });

  it('passed on, it comes out: Sam finds out and trusts Alex less', () => {
    const { g, secret } = confided();
    // Tom (Sam's friend) hears it from Alex.
    g.emit('move', { who: 'player', to: 'oldtown.pub' });
    g.emit('move', { who: 'tom', to: 'oldtown.pub' });
    know(g, 'player', 'tom');
    const trust = g.axis('sam', 'player', AXES.trust);
    const tell = g.options().find((o) => o.actionId === 'social.share' && o.target === 'tom' && o.variant === `pass:${secret.id}`)!;
    expect(tell.label).toMatch(/^Tell Tomasz Lenz: Sam Rivera/);
    g.perform(tell.key);
    expect(allFacts(g).find((f) => f.id === secret.id)!.out).toBe(true);
    expect(g.axis('sam', 'player', AXES.trust)).toBeLessThanOrEqual(trust - 15);
    expect(g.memoriesOf('sam', 'player').some((m) => /secret/i.test(m.text))).toBe(true);
  });
});
