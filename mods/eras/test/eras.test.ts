import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  ageIdOf,
  BUNDLED_MODS,
  DEFAULT_MODS,
  gasEraOf,
  modsForSetting,
  packEraOf,
  sitesOf,
  telecomEraOf,
  timelineIdOf,
  worldMapChunkDb,
} from '@lifesim/bundled';

const player = { name: 'Alex', pronouns: 'they' as const, age: 25 };

const CASES = [
  { id: 'stone-hearth', scenario: 'stone-hearth.camp', age: 'primitive', timeline: 'standard', gas: 'none', telecom: 'none', hasGasSite: false },
  { id: 'ironbridge', scenario: 'ironbridge.terrace', age: 'steam', timeline: 'standard', gas: 'coal-gas', telecom: 'telegraph', hasGasSite: true },
  {
    id: 'new-foundry',
    scenario: 'new-foundry.walkup',
    age: 'electric',
    timeline: 'standard',
    gas: 'coal-gas',
    telecom: 'telegraph',
    hasGasSite: true,
  },
  { id: 'oakridge', scenario: 'oakridge.ranch', age: 'digital', timeline: 'standard', gas: 'natural-gas', telecom: 'cable', hasGasSite: true },
  { id: 'brassworks', scenario: 'brassworks.loft', age: 'steam', timeline: 'steampunk', gas: 'coal-gas', telecom: 'telegraph', hasGasSite: true },
] as const;

describe('playable era & alternate-history game packs', () => {
  it.each(CASES)('$id loads cleanly, matches its era/timeline, builds chunks, preserves sitesOf order, and replays exactly', (c) => {
    const enabled = modsForSetting(BUNDLED_MODS, c.id, DEFAULT_MODS, DEFAULT_MODS);
    const { content } = loadMods(BUNDLED_MODS, enabled);
    const mod = BUNDLED_MODS.find((m) => m.id === c.id)!;
    const era = packEraOf(mod);
    expect(era.ageId).toBe(c.age);
    expect(era.timelineId).toBe(c.timeline);
    expect(era.isAlternate).toBe(c.timeline !== 'standard');

    const g = Game.create(content, c.scenario, { seed: 9, player });
    g.advance(120);
    expect(g.runtimeProblems).toEqual([]);
    expect(ageIdOf(g.world)).toBe(c.age);
    expect(timelineIdOf(g.world)).toBe(c.timeline);
    expect(gasEraOf(g.world)).toBe(c.gas);
    expect(telecomEraOf(g.world)).toBe(c.telecom);

    // Confirm chunk map generation succeeds without errors.
    const layout = worldMapChunkDb.layout(g.world);
    expect(layout.cities.size).toBeGreaterThan(0);

    // Confirm sitesOf order is strictly power -> water -> gas and excludes built:.
    const sites = sitesOf(g.world);
    let phase = 0;
    for (const s of sites) {
      expect(s.id.startsWith('built:')).toBe(false);
      const kindPhase = s.station ? 0 : s.water ? 1 : s.gas ? 2 : 0;
      expect(kindPhase).toBeGreaterThanOrEqual(phase);
      phase = kindPhase;
    }
    expect(sites.some((s) => !!s.gas)).toBe(c.hasGasSite);

    // Exact replay determinism.
    const replayed = Game.replay(content, g.log);
    expect(replayed.unknown).toEqual([]);
    expect(replayed.world).toEqual(g.world);
  });

  it('guards gas-nets registration cleanly when the power mod is not loaded', () => {
    const base = ['core-life', 'social', 'work', 'water', 'ironbridge'];
    const { content } = loadMods(BUNDLED_MODS, base);
    const g = Game.create(content, 'ironbridge.terrace', { seed: 3, player });
    expect(g.runtimeProblems).toEqual([]);
    expect(sitesOf(g.world).some((s) => !!s.gas)).toBe(false);
  });
});
