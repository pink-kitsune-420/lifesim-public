import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  ageIdOf,
  ageNamed,
  ageOf,
  BUNDLED_MODS,
  DEFAULT_MODS,
  gasEraOf,
  knows,
  knowsTrack,
  modsForSetting,
  packEraOf,
  packToMod,
  TECH_AGES,
  TECH_TIMELINES,
  TECH_TRACKS,
  telecomEraOf,
  timelineIdOf,
  timelineOf,
  timelineSummary,
  timelineTagsOf,
  trackAgeIdOf,
  trackAgeOf,
} from '../src';

const player = { name: 'Wren Hale', pronouns: 'she' as const, age: 27 };
const createCity = (options: Record<string, string | boolean> = {}) =>
  Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', { seed: 7, player, options });

describe('modular technology timelines & alternate history', () => {
  it('keeps TECH_AGES order backward-compatible and adds renaissance at order 25', () => {
    const order = (id: string) => TECH_AGES.find((a) => a.id === id)?.order;
    expect(order('primitive')).toBe(0);
    expect(order('ancient')).toBe(10);
    expect(order('medieval')).toBe(20);
    expect(order('renaissance')).toBe(25);
    expect(order('steam')).toBe(30);
    expect(order('electric')).toBe(40);
    expect(order('digital')).toBe(50);
    expect(order('connected')).toBe(60);
    expect(order('automated')).toBe(70);
    expect(order('starfaring')).toBe(80);
    expect(TECH_AGES.every((a, i) => i === 0 || a.order > TECH_AGES[i - 1]!.order)).toBe(true);

    const g = createCity();
    expect(ageIdOf(g.world)).toBe('connected');
    expect(ageOf(g).id).toBe('connected');
    expect(ageNamed(g, 'renaissance')?.label).toBe('Renaissance');
    expect(knows(g, 'renaissance')).toBe(true);
    expect(knows(g, 'no-such-age')).toBe(false);
  });

  it('decouples visual kit, base techAge, magic, and domain tracks across built-in alternate timelines', () => {
    const g = createCity();
    expect(timelineIdOf(g.world)).toBe('standard');
    expect(timelineOf(g.world, g).id).toBe('standard');
    expect(timelineSummary(g.world, g).isAlternate).toBe(false);

    // Medieval look with steam tech (no timeline override needed).
    g.emit('flag.set', { key: 'worldKit', value: 'medieval' });
    g.emit('flag.set', { key: 'techAge', value: 'steam' });
    expect(ageOf(g).id).toBe('steam');
    expect(gasEraOf(g.world)).toBe('coal-gas');
    expect(telecomEraOf(g.world)).toBe('telegraph');

    // Steampunk: high steam/coal-gas/telegraph, NO digital silicon.
    g.emit('flag.set', { key: 'techTimeline', value: 'steampunk' });
    expect(timelineOf(g.world, g).badge).toBe('Steampunk');
    expect(timelineTagsOf(g.world, g)).toContain('steampunk');
    expect(trackAgeIdOf(g.world, 'power', g)).toBe('steam');
    expect(trackAgeIdOf(g.world, 'comms', g)).toBe('steam');
    expect(trackAgeIdOf(g.world, 'gas', g)).toBe('steam');
    expect(knowsTrack(g, 'power', 'steam')).toBe(true);
    expect(knowsTrack(g, 'power', 'digital')).toBe(false);
    expect(knowsTrack(g, 'medicine', 'electric')).toBe(true);
    expect(gasEraOf(g.world)).toBe('coal-gas');
    expect(telecomEraOf(g.world)).toBe('telegraph');

    // Solarpunk: connected clean power & comms, fossil gas rolled back.
    g.emit('flag.set', { key: 'techTimeline', value: 'solarpunk' });
    expect(gasEraOf(g.world)).toBe('none');
    expect(telecomEraOf(g.world)).toBe('cable');
    expect(knowsTrack(g, 'building', 'connected')).toBe(true);

    // Arcane-Industrial: medieval/renaissance masonry + electric-tier lighting.
    g.emit('flag.set', { key: 'techTimeline', value: 'arcane-industrial' });
    expect(trackAgeOf(g.world, 'power', g).id).toBe('electric');
    expect(trackAgeOf(g.world, 'building', g).id).toBe('renaissance');
    expect(timelineTagsOf(g.world, g)).toContain('arcane');

    // Direct per-track override beats timeline defaults.
    g.emit('flag.set', { key: 'techTracks', value: { comms: 'connected', gas: 'digital' } });
    expect(telecomEraOf(g.world)).toBe('cable');
    expect(gasEraOf(g.world)).toBe('natural-gas');
    expect(timelineSummary(g.world, g).isAlternate).toBe(true);
    for (const track of TECH_TRACKS) expect(timelineSummary(g.world, g).tracks[track].id).toBeTruthy();

    // Replay determinism holds for every flag change.
    const back = Game.replay(g.content, g.log);
    expect(back.unknown).toEqual([]);
    expect(back.world).toEqual(g.world);
  });

  it('supports the core-life.tech-timeline world option and keeps replay exact', () => {
    const g = createCity({ 'core-life.tech-timeline': 'steampunk' });
    expect(g.world.flags.techTimeline).toBe('steampunk');
    expect(timelineOf(g.world, g).id).toBe('steampunk');
    expect(gasEraOf(g.world)).toBe('coal-gas');
    expect(telecomEraOf(g.world)).toBe('telegraph');
    const back = Game.replay(g.content, g.log);
    expect(back.world).toEqual(g.world);
  });

  it('allows JSON packs to register custom techAges, techTimelines, and techTracks without engine changes', () => {
    const built = packToMod({
      format: 'lifesim-pack',
      id: 'clock-isle',
      name: 'Clockwork Isle',
      version: '0.1.0',
      world: true,
      worldKit: 'medieval',
      techAge: 'renaissance',
      techTimeline: 'clockwork-renaissance',
      techTracks: { comms: 'steam' },
      techAges: [{ id: 'aether', label: 'Aether Era', order: 35, years: 'alt-1850', about: 'Wind and amber-glass dynamos.' }],
      techTimelines: [
        {
          id: 'clockwork-renaissance',
          label: 'Clockwork Renaissance',
          badge: 'Clockwork',
          about: 'Springs, slate vaults and early telegraph towers.',
          tracks: { power: 'aether', building: 'renaissance' },
          tags: ['steampunk'],
        },
      ],
      districts: [{ id: 'quay', name: 'Clock Quay', x: 0, y: 0, description: 'Harbour clocks.' }],
      places: [
        {
          id: 'clock-isle.home',
          name: 'Tower Loft',
          district: 'quay',
          kind: 'home',
          tags: ['home', 'bed'],
          public: false,
          description: 'Up the stairs.',
        },
      ],
      scenarios: [
        {
          id: 'clock-isle.start',
          label: 'Start at Clock Quay',
          description: 'A custom timeline.',
          tags: ['steampunk'],
          startPlace: 'clock-isle.home',
          homePlace: 'clock-isle.home',
          startingMoney: 100,
          intro: 'Ticks and gulls.',
        },
      ],
    });
    expect(built.ok, built.ok ? '' : built.errors.join('; ')).toBe(true);
    if (!built.ok) return;
    expect(built.mod.tags).toContain('age:renaissance');
    expect(built.mod.tags).toContain('timeline:clockwork-renaissance');

    const all = [...BUNDLED_MODS, built.mod];
    const enabled = [...modsForSetting(all, 'clock-isle', DEFAULT_MODS, DEFAULT_MODS)];
    const loaded = loadMods(all, enabled).content;
    const g = Game.create(loaded, 'clock-isle.start', { seed: 3, player });
    expect(ageOf(g).id).toBe('renaissance');
    expect(timelineOf(g.world, g).id).toBe('clockwork-renaissance');
    expect(trackAgeOf(g.world, 'power', g).id).toBe('aether');
    expect(trackAgeOf(g.world, 'comms', g).id).toBe('steam');
    expect(telecomEraOf(g.world)).toBe('telegraph');
    expect(TECH_TIMELINES.length).toBeGreaterThanOrEqual(5);
    expect(packEraOf(BUNDLED_MODS.find((m) => m.id === 'brassworks')!).timelineBadge).toBe('Steampunk');
  });
});
