import { describe, expect, it } from 'vitest';
import { budgetFor, buildSceneCard, memoryScore, DIRECTOR_PREFIX, estimateTokens } from '../src';
import { at, know, moveTo, SCENES, start } from './scenes';

describe('scene cards', () => {
  for (const scene of SCENES) {
    it(`${scene.name}: golden file and within the 9B budget`, async () => {
      const g = start(1);
      scene.build(g);
      const card = buildSceneCard(g, scene.speaker, 'player', budgetFor('medium'));
      expect(estimateTokens(DIRECTOR_PREFIX) + card.tokens).toBeLessThanOrEqual(1800);
      await expect(card.text).toMatchFileSnapshot(`golden/${scene.name}.txt`);
    });
  }

  it('the director prefix is the same text in every request (cache-friendly) and the card never has raw numbers for feelings', () => {
    const g = start();
    moveTo(g, 'player', 'oldtown.cafe');
    know(g, 'mara', 'player');
    g.relate('mara', 'player', { 'rel.affection': 37, 'rel.familiarity': 23 });
    const card = buildSceneCard(g, 'mara', 'player');
    expect(card.text).not.toMatch(/\b37\b|\b23\b/);
    expect(DIRECTOR_PREFIX).toMatchSnapshot();
  });

  it('a crowded scene with hundreds of memories still fits each budget', () => {
    const g = start();
    at(g, 4, 21, 30);
    moveTo(g, 'player', 'oldtown.pub');
    for (const id of ['mara', 'jonas', 'priya', 'elif', 'greta', 'viktor', 'nina']) moveTo(g, id, 'oldtown.pub');
    for (let i = 0; i < 300; i++)
      g.remember(
        'tom',
        ['player', 'mara'],
        `A long memory about an evening at the pub, number ${i}, with a lot of detail about who said what to whom.`,
        {
          salience: 1 + (i % 9),
        },
      );
    for (const size of ['small', 'medium', 'large'] as const) {
      const b = budgetFor(size);
      const card = buildSceneCard(g, 'tom', 'player', b);
      expect(estimateTokens(DIRECTOR_PREFIX) + card.tokens, size).toBeLessThanOrEqual(b.tokens);
      expect(card.memories.length).toBeGreaterThan(0);
      expect(card.memories.length).toBeLessThanOrEqual(b.memories);
    }
  });

  it('picks memories by salience, recency and who is present', () => {
    const g = start();
    moveTo(g, 'player', 'oldtown.cafe');
    g.remember('mara', [], 'Old trivial thing.', { salience: 1 });
    g.remember('mara', ['player'], 'Alex remembered my name.', { salience: 3 });
    g.remember('mara', [], 'My mother called with bad news.', { salience: 9 });
    at(g, 20, 8);
    moveTo(g, 'player', 'oldtown.cafe');
    g.remember('mara', [], 'A quiet shift today.', { salience: 2 });
    // Mara has her own life too (gossip she heard over those 20 days), so check the ranking, not the exact list.
    const top = buildSceneCard(g, 'mara', 'player', { tokens: 1800, memories: 3 }).memories.map((m) => m.text);
    expect(top).toContain('Alex remembered my name.');
    expect(top).toContain('My mother called with bad news.');
    expect(top).not.toContain('Old trivial thing.');
    const present = new Set(['player', ...g.presentAt('oldtown.cafe').map((c) => c.id)]);
    const score = (text: string) =>
      memoryScore(
        g.memoriesOf('mara').find((m) => m.text === text)!,
        g.world.time,
        'player',
        present,
      );
    // Recent beats old when both are trivial.
    expect(score('A quiet shift today.')).toBeGreaterThan(score('Old trivial thing.'));
  });
});

describe('who knows what', () => {
  it("another character's facts and memories never reach the card, until the speaker has their own memory of it", () => {
    const g = start();
    at(g, 2, 8, 30);
    moveTo(g, 'player', 'riverside.park');
    know(g, 'greta', 'player');
    // Mara's own facts, and the player's private memories, are not Greta's knowledge.
    g.remember('player', ['mara'], 'Mara Kovač: she secretly plans to leave the city.', { kind: 'learned', salience: 5 });
    g.remember('mara', ['player'], 'I told Alex I might leave the city.', { kind: 'opened-up', salience: 5 });
    const before = buildSceneCard(g, 'greta', 'player').text;
    for (const fact of g.char('mara').flags.facts as string[]) expect(before).not.toContain(fact.slice(0, 30));
    expect(before).not.toMatch(/leave the city/);
    // Once Greta has heard it herself, she can mention it.
    g.remember('greta', ['mara'], 'Heard that Mara might leave the city.', { kind: 'heard', salience: 5 });
    expect(buildSceneCard(g, 'greta', 'player').text).toMatch(/Mara might leave the city/);
  });

  it('strangers appear by how they look, never by a name the speaker has not learned', () => {
    const g = start();
    moveTo(g, 'player', 'oldtown.cafe');
    const card = buildSceneCard(g, 'mara', 'player').text;
    expect(card).not.toContain('Alex');
    expect(card).toMatch(/someone you have not met \(you don't know their name\)/);
    // Mara knows Jonas (a tie from the city): by name.
    expect(card).toMatch(/- Jonas Weber, doing the books behind the counter: you know them well/);
  });

  it('never mentions attraction toward or from someone under 18', () => {
    const g = start();
    // Adults-only sim: a minor can never be added through events, so inject one directly to prove this guard still fails closed.
    g.world.characters.kid = { ...structuredClone(g.char('sam')), id: 'kid', name: 'Kid', age: 16 };
    moveTo(g, 'player', 'oldtown.cafe');
    moveTo(g, 'kid', 'oldtown.cafe');
    know(g, 'kid', 'player');
    g.relate('kid', 'player', { 'rel.attraction': 80, 'rel.familiarity': 30 });
    expect(buildSceneCard(g, 'kid', 'player').text).not.toMatch(/attractive/);
  });
});

describe('character facts', () => {
  it('never address the reader: they appear in the journal and in the character’s own scene card', () => {
    const g = start();
    for (const c of Object.values(g.world.characters))
      for (const f of (c.flags.facts as string[] | undefined) ?? []) expect(f, `${c.id}: ${f}`).not.toMatch(/\byou(r|rs|rself)?\b/i);
  });
});
