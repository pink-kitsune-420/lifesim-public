import { describe, expect, it } from 'vitest';
import { setProvider } from '@lifesim/mod-ai';
import { promisesOf, unsettled, type Pledge } from '@lifesim/mod-social';
import { fill, Game } from '@lifesim/engine';
import { activeTalk, buildSceneCard, endTalk } from '../src';
import { FakeProvider } from './fake';
import { content, at, know, moveTo, start } from './scenes';

// T-301: what a promise looks like from the other side of a conversation.
const promise = (g: Game, p: Partial<Pledge>) => {
  const pledge: Pledge = {
    id: `meet:player:mara:${g.world.time}`,
    kind: 'meet',
    by: 'player',
    to: 'mara',
    made: g.world.time,
    place: 'riverside.park',
    at: g.world.time + 60,
    due: g.world.time + 120,
    status: 'open',
    ...p,
  };
  g.emit('promise.make', { promise: pledge });
  return pledge;
};
/** Monday 15:00, Mara and Alex know each other; Alex promises to meet her in the park at 16:00 and doesn't go. */
const stoodUp = () => {
  const g = start(1);
  at(g, 0, 15);
  know(g, 'mara', 'player');
  g.relate('mara', 'player', { 'rel.familiarity': 40, 'rel.affection': 25, 'rel.trust': 30 });
  const p = promise(g, {});
  moveTo(g, 'player', 'riverside.homes');
  at(g, 0, 18);
  return { g, p };
};

describe('promises in conversations', () => {
  it('an open promise is a plan on their card', () => {
    const g = start(1);
    at(g, 0, 15);
    know(g, 'mara', 'player');
    promise(g, {});
    expect(buildSceneCard(g, 'mara', 'player').text).toContain('- Plans: they promised to meet you at Riverside Park on Monday at 16:00.');
  });

  it('a broken one is unsettled: on their card, and in their written greeting with the AI off', () => {
    const { g, p } = stoodUp();
    expect(promisesOf(g, 'player', 'all')[0]!.status).toBe('broken');
    expect(unsettled(g, 'mara', 'player').map((x) => x.id)).toEqual([p.id]);
    // Next day at the café, she's working.
    at(g, 1, 8);
    moveTo(g, 'player', 'oldtown.cafe');
    const card = buildSceneCard(g, 'mara', 'player').text;
    expect(card).toContain(
      "- Unsettled: they promised to meet you at Riverside Park on Monday at 16:00 and never came. You haven't talked about it since; it's on your mind.",
    );
    // And the memory itself is among the first things she remembers.
    expect(card).toMatch(/## What you remember[\s\S]*promised to meet me at Riverside Park on Monday at 16:00 and never came/);
    setProvider(content, null);
    g.perform('talk.start|mara|');
    const greeting = activeTalk(g)!.lines[0]!.text;
    // One of the written lines for a missed meeting, filled in for her.
    const v = g.vars('mara');
    const written = content.texts.require('talk.greet.unsettled.meet').variants.map((t) => fill(t, v));
    expect(written).toContain(greeting);
  });

  it('with the model on, the opening turn asks them to bring it up (the player never mentions it)', async () => {
    const { g } = stoodUp();
    at(g, 1, 8);
    moveTo(g, 'player', 'oldtown.cafe');
    const fake = new FakeProvider();
    setProvider(content, fake);
    await g.performAsync('talk.start|mara|');
    setProvider(content, null);
    expect(fake.requests[0]!.messages.at(-1)!.content).toMatch(/Something is unsettled between you/);
    expect(fake.requests[0]!.messages[0]!.content).toMatch(/- Unsettled: they promised to meet you/);
  });

  it('once they have talked, it is aired: no longer unsettled, but still remembered', () => {
    const { g } = stoodUp();
    at(g, 1, 8);
    moveTo(g, 'player', 'oldtown.cafe');
    setProvider(content, null);
    g.perform('talk.start|mara|');
    endTalk(g, 'left');
    expect(unsettled(g, 'mara', 'player')).toEqual([]);
    const card = buildSceneCard(g, 'mara', 'player').text;
    expect(card).not.toContain('Unsettled');
    expect(card).toContain('and never came');
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('a stranger greeting is unchanged by promises made by someone else', () => {
    const g = start(1);
    at(g, 1, 8);
    moveTo(g, 'player', 'oldtown.cafe');
    setProvider(content, null);
    g.perform('talk.start|mara|');
    expect(activeTalk(g)!.lines[0]!.text).not.toMatch(/waited/i);
  });
});
