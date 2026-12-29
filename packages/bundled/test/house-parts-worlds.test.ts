import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { readyPlans, wontDo } from '@lifesim/mod-building';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, settingsIn } from '../src';

// Five worlds had no floors at all to build with: their ready drawings had pieces made of nothing, and "Start a house here"
// failed there without a word.
describe('ready drawings in every world', () => {
  for (const { id } of settingsIn(BUNDLED_MODS))
    it(`${id}: every piece is made of something that world has, and at least one house can be begun`, () => {
      const content = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, id, DEFAULT_MODS)).content;
      const g = Game.create(content, content.scenarios.all()[0]!.id, { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
      const plans = readyPlans(g);
      expect(plans.length).toBeGreaterThan(0);
      for (const { ready, draft } of plans)
        expect(
          Object.entries(draft.frame).flatMap(([at, p]) => (p.part ? [] : [`${ready.id} ${at} ${p.kind}`])),
          ready.id,
        ).toEqual([]);
      const wrong = plans.map(({ ready, draft }) => `${ready.id}: ${wontDo(g, draft) ?? 'fine'}`);
      expect(wrong.filter((w) => w.endsWith(': fine')).length, wrong.join(' | ')).toBeGreaterThan(0);
    });
});
