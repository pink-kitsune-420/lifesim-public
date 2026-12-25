import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, settingScenarios } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';

const start = (setting: string) => {
  const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS));
  return Game.create(content, settingScenarios(content, setting)[0]!.id, { seed: 3, player: { name: 'Alex', pronouns: 'they', age: 25 } });
};
/** Everything anybody could say or be told here. */
const lines = (g: Game) => g.content.texts.all().flatMap((t) => g.fitting(t.variants).map((l) => `${t.id}: ${l}`));

describe('lines that only fit some worlds', () => {
  it.each(['aldermere', 'wrenfield', 'farlight'])('leaves telephones and traffic out of %s', (setting) => {
    const g = start(setting);
    expect(lines(g).filter((l) => /\b(phones?|traffic|telly|television|laptop)\b/i.test(l))).toEqual([]);
    // Nobody is left with nothing to say.
    for (const t of g.content.texts.all()) if (t.variants.length) expect(g.fitting(t.variants).length, t.id).toBeGreaterThan(0);
  });

  it('keeps every line in the city', () => {
    const g = start('city');
    for (const t of g.content.texts.all()) expect(g.fitting(t.variants)).toEqual(t.variants);
  });

  it('keeps the whole pool when nothing in it would fit', () => {
    expect(start('aldermere').fitting(['You look at your phone.'])).toEqual(['You look at your phone.']);
  });
});
