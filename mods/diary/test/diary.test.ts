import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { addPlayerDiaryNote, diaryEntries, factsOf, playerDiaryNotesOf, writeDay } from '../src';

const makeGame = () =>
  Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
    seed: 18,
    player: { name: 'Alex', pronouns: 'they', age: 24 },
  });

describe('mod-diary', () => {
  it('records daily entries and player notes with deterministic replay', () => {
    const g = makeGame();
    const res = addPlayerDiaryNote(g, 'First morning in Linden City.');
    expect(res.ok).toBe(true);
    expect(playerDiaryNotesOf(g).some((n) => n.text.includes('Linden City'))).toBe(true);
    const facts = factsOf(g, 0, g.world.time + 60);
    expect(facts).toBeTypeOf('object');
    const entry = writeDay(g, 1, 100);
    expect(entry.day).toBe(1);
    expect(Array.isArray(diaryEntries(g))).toBe(true);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
