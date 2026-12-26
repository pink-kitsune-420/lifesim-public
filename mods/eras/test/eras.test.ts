import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  ageIdOf,
  BUNDLED_MODS,
  DEFAULT_MODS,
  gasEraOf,
  lessonsHere,
  missionOf,
  missionTargetsOf,
  modsForSetting,
  packEraOf,
  partsFor,
  sitesOf,
  telecomEraOf,
  timelineIdOf,
  vehiclesFor,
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
  {
    id: 'highspire',
    scenario: 'highspire.tower',
    age: 'renaissance',
    timeline: 'arcane-industrial',
    gas: 'none',
    telecom: 'telegraph',
    hasGasSite: false,
  },
  {
    id: 'sunreach',
    scenario: 'sunreach.loft',
    age: 'connected',
    timeline: 'solarpunk',
    gas: 'none',
    telecom: 'cable',
    hasGasSite: false,
  },
  {
    id: 'glimmerfell',
    scenario: 'glimmerfell.cottage',
    age: 'medieval',
    timeline: 'standard',
    gas: 'none',
    telecom: 'none',
    hasGasSite: false,
  },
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

  it('supports Highspire ley-spire power, air-ward lessons, portal crossing to Aurelia, and Aether-Barque flights', () => {
    const enabled = modsForSetting(BUNDLED_MODS, 'highspire', DEFAULT_MODS, DEFAULT_MODS);
    const { content } = loadMods(BUNDLED_MODS, enabled);
    const g = Game.create(content, 'highspire.tower', { seed: 5, player });
    g.emit('stats.set', { who: g.player.id, values: { money: 2000 } });
    expect(sitesOf(g.world).some((s) => s.station?.kind === 'ley-spire')).toBe(true);

    // Archmage Vespera teaches air-ward at the Collegium.
    g.emit('move', { who: g.player.id, to: 'spireward.collegium' });
    g.emit('move', { who: 'vespera', to: 'spireward.collegium' });
    expect(lessonsHere(g, g.player.id).some((l) => l.spell.id === 'air-ward')).toBe(true);

    // Step through the Aether-Gate Terrace to Aurelia Moon-Sanctum and back.
    g.emit('move', { who: g.player.id, to: 'spireward.gate' });
    expect(g.perform('spacecraft.realm-gate||aurelia').ok).toBe(true);
    expect(g.player.location).toBe('aurelia.landing');
    expect(g.player.inventory['aether-ward-charm'] ?? 0).toBeGreaterThan(0);
    expect(g.perform('spacecraft.realm-gate||highspire').ok).toBe(true);
    expect(g.player.location).toBe('spireward.gate');

    // Launch an Arcane Aether-Barque to Aurelia.
    expect(vehiclesFor(g).some((v) => v.id === 'aether-vessel')).toBe(true);
    const target = missionTargetsOf(g).find((t) => t.ground.id === 'aurelia')!;
    expect(target).toBeDefined();
    expect(g.perform(`spacecraft.launch-prep||aether-vessel~${target.ground.id}`).ok).toBe(true);
    expect(g.perform('spacecraft.fuel-stage||').ok).toBe(true);
    expect(g.perform('spacecraft.launch-mission||').ok).toBe(true);
    for (let i = 0; i < 4 && missionOf(g.world)?.phase !== 'landed'; i++) {
      expect(g.perform('spacecraft.advance-stage||').ok).toBe(true);
    }
    expect(missionOf(g.world)?.phase).toBe('landed');
    expect(g.player.location).toBe('aurelia.landing');

    const replayed = Game.replay(content, g.log);
    expect(replayed.unknown).toEqual([]);
    expect(replayed.world).toEqual(g.world);
  });

  it('supports Glimmerfell High Arcana teaching and Star-Arch portal crossing to Feyspire Glade', () => {
    const enabled = modsForSetting(BUNDLED_MODS, 'glimmerfell', DEFAULT_MODS, DEFAULT_MODS);
    const { content } = loadMods(BUNDLED_MODS, enabled);
    const g = Game.create(content, 'glimmerfell.cottage', { seed: 6, player });
    g.emit('move', { who: g.player.id, to: 'starhollow.sanctum' });
    g.emit('move', { who: 'elara', to: 'starhollow.sanctum' });
    const taught = lessonsHere(g, g.player.id).map((l) => l.spell.id);
    expect(taught).toContain('air-ward');
    expect(taught).toContain('great-mend');

    g.emit('move', { who: g.player.id, to: 'starhollow.arch' });
    expect(g.perform('spacecraft.realm-gate||feyspire').ok).toBe(true);
    expect(g.player.location).toBe('feyspire.landing');

    const replayed = Game.replay(content, g.log);
    expect(replayed.unknown).toEqual([]);
    expect(replayed.world).toEqual(g.world);
  });

  it('gives Sunreach 100% renewable stations and Solarpunk mass-timber building parts', () => {
    const enabled = modsForSetting(BUNDLED_MODS, 'sunreach', DEFAULT_MODS, DEFAULT_MODS);
    const { content } = loadMods(BUNDLED_MODS, enabled);
    const g = Game.create(content, 'sunreach.loft', { seed: 8, player });
    const powerSites = sitesOf(g.world).filter((s) => !!s.station);
    expect(powerSites.length).toBe(3);
    expect(powerSites.every((s) => ['solar', 'wind', 'hydro'].includes(s.station!.kind))).toBe(true);
    const partIds = partsFor(g).map((p) => p.id);
    expect(partIds).toContain('wall.mass-timber');
    expect(partIds).toContain('roof.living');
    expect(partIds).toContain('wiring.microgrid');
  });
});
