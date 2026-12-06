import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, SLOTS } from '@lifesim/engine';
import { setProvider, type CompleteRequest, type CompleteResult, type Provider, type ProviderStatus } from '@lifesim/mod-ai';
import { buildSceneCard } from '@lifesim/mod-ai-dialogue';
import { addFact, ago, AXES, digest, learnFact, type Pledge } from '@lifesim/mod-social';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-305: "how things stand" between two people, from the records alone, in the People tab and on the scene card.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const start = () => {
  const g = Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
  until(g, day(0, 9));
  for (const [a, b] of [
    ['player', 'mara'],
    ['mara', 'player'],
  ] as const) {
    g.setRelFlag(a, b, 'knowsName', true);
    g.relate(a, b, { [AXES.familiarity]: 35, [AXES.affection]: 20, [AXES.trust]: 25 });
  }
  return g;
};
const panelText = (g: Game) =>
  g
    .panels(SLOTS.person, { viewer: 'player', subject: 'mara' })
    .flatMap((p) => p.blocks)
    .flatMap((b) => (b.type === 'text' ? [b.text] : []))
    .join(' ');

/** A provider that only counts: rendering must never ask the model. */
class Counting implements Provider {
  settings = { enabled: true, endpoint: 'x', model: 'x', apiKey: '', timeout: 30, structured: 'json_schema' as const };
  status: ProviderStatus = { state: 'ok', message: 'ok' };
  requests: CompleteRequest[] = [];
  async health() {
    return { ok: true, message: 'ok' };
  }
  async warmUp(): Promise<CompleteResult> {
    return { ok: true, text: '', ms: 0, model: 'x' };
  }
  onStatus() {
    return () => {};
  }
  async complete(req: CompleteRequest): Promise<CompleteResult> {
    this.requests.push(req);
    return { ok: true, text: '{}', json: {}, ms: 0, model: 'x' };
  }
}

describe('how things stand', () => {
  it('in the People tab: feelings, talks, a debt until it is repaid', () => {
    const g = start();
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    g.emit('move', { who: 'mara', to: 'oldtown.cafe' });
    g.perform('social.chat|mara|');
    const t = g.world.time;
    const debt: Pledge = {
      id: `repay:player:mara:${t}`,
      kind: 'repay',
      by: 'player',
      to: 'mara',
      made: t,
      amount: 20,
      due: t + 7 * MINUTES_PER_DAY,
      status: 'open',
    };
    g.emit('promise.make', { promise: debt });
    const text = panelText(g);
    expect(text).toMatch(/^Knows you fairly well; likes you\./);
    expect(text).toContain('You have talked once.');
    expect(text).toContain('You owe her €20 (by Monday).');
    expect(text).toContain('Last talked just now.');
    // Paid back: the debt line goes, and the kept promise is counted.
    g.addStats('player', { money: 50 });
    g.perform('social.repay|mara|');
    expect(panelText(g)).not.toContain('You owe');
    expect(panelText(g)).toContain('One promise kept.');
  });

  it('the trend follows how they feel about you, against a week ago', () => {
    const g = start();
    until(g, day(2, 9));
    g.relate('mara', 'player', { [AXES.affection]: 12 });
    until(g, day(5, 9));
    expect(digest(g, 'player', 'mara', 'player')).toContain('She is warmer toward you than a week ago.');
    // The player's own feelings don't count.
    const g2 = start();
    until(g2, day(2, 9));
    g2.relate('player', 'mara', { [AXES.affection]: 30 });
    until(g2, day(5, 9));
    expect(digest(g2, 'player', 'mara', 'player').join(' ')).not.toMatch(/warmer|cooler/);
  });

  it('what they heard second-hand, and who from; first-hand knowledge is not "heard"', () => {
    const g = start();
    const f = addFact(g, { id: 'test:fight', about: ['player', 'jonas'], text: 'Alex shouted at Jonas Weber.', kind: 'event', juicy: 3 }, ['jonas']);
    learnFact(g, f, 'mara', 'jonas', 'told');
    // Alex hasn't learned Jonas's name: he's described as Alex sees him.
    expect(digest(g, 'player', 'mara', 'player')).toContain(
      'She has heard that Alex shouted at Jonas Weber (from a broad man in a flour-dusted apron).',
    );
    g.setRelFlag('player', 'jonas', 'knowsName', true);
    expect(digest(g, 'player', 'mara', 'player')).toContain('She has heard that Alex shouted at Jonas Weber (from Jonas Weber).');
    // On her scene card, from her side.
    const card = buildSceneCard(g, 'mara', 'player').text;
    expect(card).toMatch(/## Between you\n- How things stand: .*You heard that Alex shouted at Jonas Weber \(from Jonas Weber\)\./);
    // Jonas saw it himself: nothing "heard".
    expect(digest(g, 'player', 'jonas', 'player').join(' ')).not.toMatch(/heard/);
  });

  it('something unsettled, and an exposed lie, are part of it', () => {
    const g = start();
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
    until(g, t + 4 * 60);
    expect(digest(g, 'player', 'mara', 'player')).toContain("She is still upset that you didn't come to Riverside Park.");
    // A lie she believed, then the truth from someone else: she knows you lied.
    expect(digest(g, 'player', 'mara', 'player').join(' ')).not.toMatch(/lied/);
    const topic = 'whereabouts:player:test';
    const lie = addFact(
      g,
      { id: 'lie:test', about: ['player'], text: 'Alex was ill.', kind: 'personal', juicy: 1, true: false, topic, by: 'player' },
      ['player'],
      ['player'],
    );
    learnFact(g, lie, 'mara', 'player', 'told');
    const truth = addFact(g, { id: 'seen:test', about: ['player'], text: 'Alex was at the pub.', kind: 'event', juicy: 2, topic }, ['tom']);
    learnFact(g, truth, 'mara', 'tom', 'told');
    expect(digest(g, 'player', 'mara', 'player')).toContain('She knows you lied to her.');
  });

  it('says how long ago in words', () => {
    expect([10, 40, 60, 200, 1440, 20 * 1440 - 1].map(ago)).toEqual([
      'just now',
      '40 minutes ago',
      'an hour ago',
      '3 hours ago',
      'yesterday',
      '20 days ago',
    ]);
  });

  it('never calls the model', () => {
    const g = start();
    const spy = new Counting();
    setProvider(content, spy);
    panelText(g);
    buildSceneCard(g, 'mara', 'player');
    digest(g, 'player', 'mara', 'player');
    setProvider(content, null);
    expect(spy.requests).toEqual([]);
  });
});
