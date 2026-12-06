import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { voiceOf, voices } from '@lifesim/mod-core-life';
import { budgetFor, buildSceneCard, DIRECTOR_PREFIX, estimateTokens } from '@lifesim/mod-ai-dialogue';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '../src';
import { FLATMATES } from '@lifesim/mod-city';

// T-1001: every resident has a voice sheet in the setting's data, and the scene card uses it within budget.
const settings = [
  { name: 'Linden City', mods: DEFAULT_MODS, scenario: 'city.new-in-town', extra: FLATMATES.map((f) => f.id) },
  { name: 'Harrow Bay', mods: modsForSetting(BUNDLED_MODS, 'town', DEFAULT_MODS), scenario: 'town.cottage', extra: [] as string[] },
];

describe('voice sheets', () => {
  for (const s of settings) {
    it(`${s.name}: every resident has one, and opinions are about real residents`, () => {
      const content = loadMods(BUNDLED_MODS, s.mods).content;
      const g = Game.create(content, s.scenario, { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
      const residents = Object.values(g.world.characters).filter((c) => !c.isPlayer);
      expect(residents.length).toBeGreaterThan(5);
      const ids = new Set([...residents.map((c) => c.id), ...s.extra]);
      for (const id of ids) {
        const v = voiceOf(g, id);
        expect(v, id).toBeDefined();
        expect(v!.style.length, id).toBeGreaterThan(20);
        expect(v!.samples.length, id).toBeGreaterThanOrEqual(2);
        expect(v!.topics.length, id).toBeGreaterThanOrEqual(2);
        for (const other of Object.keys(v!.opinions ?? {})) expect(ids.has(other) && other !== id, `${id} on ${other}`).toBe(true);
      }
      for (const v of voices(g)!.all()) expect(ids.has(v.id), `sheet for unknown ${v.id}`).toBe(true);
    });

    it(`${s.name}: each resident's card shows the voice and stays within every budget`, () => {
      const content = loadMods(BUNDLED_MODS, s.mods).content;
      const g = Game.create(content, s.scenario, { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
      for (const c of Object.values(g.world.characters).filter((x) => !x.isPlayer)) {
        g.emit('move', { who: 'player', to: c.location });
        const medium = buildSceneCard(g, c.id, 'player', budgetFor('medium'));
        expect(medium.text, c.id).toContain(`How you talk: ${voiceOf(g, c.id)!.style}`);
        expect(medium.text, c.id).toContain(voiceOf(g, c.id)!.samples[0]!);
        for (const size of ['small', 'medium', 'large'] as const) {
          const b = budgetFor(size);
          expect(estimateTokens(DIRECTOR_PREFIX) + buildSceneCard(g, c.id, 'player', b).tokens, `${c.id} ${size}`).toBeLessThanOrEqual(b.tokens);
        }
      }
    });
  }

  it('opinions only of people present and known by name', () => {
    const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
    const g = Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
    for (const id of ['player', 'mara', 'jonas']) g.emit('move', { who: id, to: 'oldtown.cafe' });
    g.emit('move', { who: 'greta', to: 'riverside.park' });
    const card = buildSceneCard(g, 'mara', 'player').text;
    expect(g.rel('mara', 'jonas').flags.knowsName).toBe(true);
    expect(card).toContain(`You think: ${voiceOf(g, 'mara')!.opinions!.jonas}`);
    expect(card).not.toContain(voiceOf(g, 'mara')!.opinions!.greta!);
    // Someone she doesn't know by name gets no opinion, even with a sheet entry.
    g.setRelFlag('mara', 'jonas', 'knowsName', false);
    expect(buildSceneCard(g, 'mara', 'player').text).not.toContain('You think:');
  });
});
