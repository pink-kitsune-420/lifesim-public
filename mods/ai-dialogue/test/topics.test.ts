import { describe, expect, it } from 'vitest';
import { Game, SLOTS } from '@lifesim/engine';
import { setProvider } from '@lifesim/mod-ai';
import { FakeProvider } from './fake';
import { activeTalk, topicsFor } from '../src';
import { content, moveTo, start } from './scenes';

function cafe() {
  const g = start(1);
  moveTo(g, 'player', 'oldtown.cafe');
  setProvider(content, null);
  g.perform(g.options().find((o) => o.actionId === 'talk.start' && o.target === 'mara')!.key);
  return g;
}
const raise = (g: Game) => g.options().filter((o) => o.actionId === 'talk.topic');

describe('bringing up a topic', () => {
  it('offers topics with a few ways to put each, in the panel, with the words filled in', () => {
    const g = cafe();
    const block = g
      .panels(SLOTS.dialog, { viewer: 'player' })
      .flatMap((p) => p.blocks)
      .find((b) => b.type === 'topics');
    expect(block?.type === 'topics' && block.topics.length).toBeGreaterThan(1);
    if (block?.type !== 'topics') return;
    for (const t of block.topics) {
      expect(t.actions.length, t.label).toBeGreaterThan(0);
      for (const a of t.actions) {
        expect(a.label).not.toMatch(/[{}[\]]/);
        expect(raise(g).some((o) => o.key === a.key)).toBe(true);
      }
    }
  });

  it('says the chosen words, gets an answer about it without a model, and replays', () => {
    const g = cafe();
    const option = raise(g).find((o) => o.key.endsWith(':ask'))!;
    expect(g.perform(option.key).ok).toBe(true);
    const [mine, theirs] = activeTalk(g)!.lines.slice(-2);
    expect(mine).toMatchObject({ by: 'player', text: option.label, intent: 'ask' });
    expect(theirs).toMatchObject({ by: 'mara', source: 'template' });
    expect(theirs!.text).not.toMatch(/[{}[\]]/);
    // It has come up now, so it isn't offered again.
    expect(raise(g).some((o) => o.category === option.category)).toBe(false);
    const again = Game.replay(content, g.log);
    expect(again.world.flags.talk).toEqual(g.world.flags.talk);
  });

  it('only offers someone’s private interests once they have mentioned them', () => {
    const g = cafe();
    const own = 'staying in the city, or not';
    expect(topicsFor(g, 'player', 'mara').some((t) => t.heard === own)).toBe(false);
    g.emit('talk.line', { line: { by: 'mara', text: `Lately it’s all ${own}.`, t: g.world.time, source: 'template' }, suggestions: null });
    expect(topicsFor(g, 'player', 'mara').some((t) => t.heard === own)).toBe(true);
  });

  it('sends the chosen words to the model when there is one', async () => {
    const g = cafe();
    const fake = new FakeProvider();
    setProvider(content, fake);
    const option = raise(g)[0]!;
    expect((await g.performAsync(option.key)).ok).toBe(true);
    expect(JSON.stringify(fake.requests ?? [])).toContain(option.label.slice(0, 20));
    expect(activeTalk(g)!.lines.at(-1)).toMatchObject({ by: 'mara', source: 'ai' });
  });
});
