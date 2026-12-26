import { describe, expect, it } from 'vitest';
import {
  ambientChatterOf,
  BUNDLED_MODS,
  BUILTIN_CALENDAR_EVENTS,
  DEFAULT_MODS,
  modsForSetting,
  npcForageTick,
  npcTendPublicBeds,
  settingScenarios,
  stepTownLife,
  townLifeOf,
  townMoodNotes,
  buildAiContinuityContext,
  savedBeds,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { picked } from '../../foraging/src';

const start = (setting = 'city', seed = 29, options: Record<string, string> = {}) => {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, settingScenarios(content, setting)[0]!.id, {
    seed,
    player: { name: 'Rowan', pronouns: 'they', age: 29 },
    options: {
      'power.cuts': 'never',
      'water.trouble': 'never',
      'gas.cuts': 'never',
      'core-life.town-life': 'living',
      ...options,
    },
  });
  return { content, game };
};

describe('Slice 4 — living residents, town gatherings, chatter, continuity & NPC tending/foraging', () => {
  it('registers Thursday Council Debate in the built-in calendar', () => {
    const ev = BUILTIN_CALENDAR_EVENTS.find((e) => e.id === 'cal.council-debate');
    expect(ev).toBeTruthy();
    expect(ev?.weekday).toBe(3);
    expect(ev?.venueTag).toBe('civic');
  });

  it('schedules Sunday Market Day & Thursday Council Debate across living/quiet/off without touching game.rng', () => {
    const living = start('city', 19, { 'core-life.town-life': 'living' });
    const quiet = start('city', 19, { 'core-life.town-life': 'quiet' });
    const off = start('city', 19, { 'core-life.town-life': 'off' });

    // Sunday Day 6 at 10:00 (6 * 1440 + 600)
    const sundayMorning = 6 * 1440 + 600;
    for (const { game } of [living, quiet, off]) {
      game.world.time = sundayMorning;
    }
    const rngBefore = living.game.rng.snapshot();
    stepTownLife(living.game);
    stepTownLife(quiet.game);
    stepTownLife(off.game);
    expect(living.game.rng.snapshot()).toEqual(rngBefore);

    const gLive = townLifeOf(living.game.world).activeGathering;
    expect(gLive?.kind).toBe('market-day');
    expect(gLive?.attendees.length).toBeGreaterThanOrEqual(1);
    expect(ambientChatterOf(living.game.world).length).toBe(2);
    expect(ambientChatterOf(quiet.game.world).length).toBe(1);
    expect(townLifeOf(off.game.world).activeGathering).toBeNull();
    expect(ambientChatterOf(off.game.world)).toEqual([]);

    // Player joins Market Day -> social/fun/familiarity + berries + Lore Codex entry
    const me = living.game.player.id;
    const socialBefore = living.game.stat(me, 'need.social');
    const funBefore = living.game.stat(me, 'need.fun');
    const berriesBefore = living.game.has(me, 'ing.berries');
    const firstNpc = gLive!.attendees[0]!;
    const famBefore = living.game.axis(me, firstNpc, 'familiarity');

    living.game.emit('move', { who: me, to: gLive!.venueId });
    const joinOpt = living.game.options(me, { action: 'core-life.join-town-gathering' })[0];
    expect(joinOpt).toBeTruthy();
    const res = living.game.perform(joinOpt!.key, me);
    expect(res.ok).toBe(true);
    expect(living.game.stat(me, 'need.social')).toBeGreaterThan(socialBefore);
    expect(living.game.stat(me, 'need.fun')).toBeGreaterThan(funBefore);
    if (living.game.content.stats.has('familiarity')) {
      expect(living.game.axis(me, firstNpc, 'familiarity')).toBeGreaterThan(famBefore);
    }
    if (living.game.content.items.has('ing.berries')) {
      expect(living.game.has(me, 'ing.berries')).toBe(berriesBefore + 1);
    }
    const lore = (living.game.world.flags.lore as unknown as { id: string }[] | undefined) ?? [];
    expect(lore.some((l) => l.id === `town-gathering:market-day:${gLive!.day}`)).toBe(true);

    // Thursday Day 3 at 17:00 (3 * 1440 + 1020)
    living.game.world.time = 3 * 1440 + 1020;
    stepTownLife(living.game);
    expect(townLifeOf(living.game.world).activeGathering?.kind).toBe('council-debate');
    expect(Game.replay(living.content, living.game.log).world).toEqual(living.game.world);
  });

  it('prioritizes fire, storm, shortage, sanitation, and curfew in townMoodNotes and buildAiContinuityContext', () => {
    const { game } = start('city', 31);
    const place = game.place(game.player.location);
    game.world.flags.buildingIncidents = { [place.id]: { fire: 2 } } as never;
    game.world.flags.weather = { id: 'storm', label: 'Storm', storm: true } as never;
    game.world.flags.industry = { shops: { [place.id]: { placeId: place.id, shortageLevel: 0.7 } } } as never;
    game.world.flags.sanitation = { sites: { [`san:${place.district}`]: { overflowing: true, fill: 100 } } } as never;
    game.world.flags.civicStreets = { [place.district]: { curfew: 'night' } } as never;

    const notes = townMoodNotes(game, place.district);
    expect(notes.some((n) => n.includes('fire'))).toBe(true);
    expect(notes.some((n) => n.includes('storm'))).toBe(true);
    expect(notes.some((n) => n.includes('shortage'))).toBe(true);
    expect(notes.some((n) => n.includes('overflowing'))).toBe(true);
    expect(notes.some((n) => n.includes('curfew'))).toBe(true);

    const ctx = buildAiContinuityContext(game, { purpose: 'dialogue' });
    expect(ctx.facts.surroundings.some((s) => s.includes('fire'))).toBe(true);
    expect(ctx.text).toContain('fire');
  });

  it('tends unowned public farm beds while strictly sparing player-owned beds', () => {
    const { content, game } = start('aldermere', 43);
    const farm = Object.values(game.world.places).find((p) => p.public && p.tags.includes('farm') && !p.tags.includes('home'));
    expect(farm).toBeTruthy();
    const me = game.player.id;
    const publicBedId = `${farm!.id}#0`;
    const playerByBedId = `${farm!.id}#1`;
    const playerOwnBedId = `plot.10.10#0`;

    game.emit('farming.beds', {
      beds: [
        { id: publicBedId, crop: 'carrot', growth: 0.3, water: 20, weeds: 50, health: 80 },
        { id: playerByBedId, crop: 'carrot', growth: 0.3, water: 20, weeds: 50, health: 80, by: me },
        { id: playerOwnBedId, crop: 'carrot', growth: 0.3, water: 20, weeds: 50, health: 80, own: me, at: { x: 1, z: 1 } },
      ],
    });

    const rngBefore = game.rng.snapshot();
    const tended = npcTendPublicBeds(game);
    expect(game.rng.snapshot()).toEqual(rngBefore);
    expect(tended).toBe(1);

    const beds = savedBeds(game.world);
    expect(beds[publicBedId]!.water).toBeGreaterThanOrEqual(85);
    expect(beds[publicBedId]!.weeds).toBe(20);
    // Player-sown & player-owned beds untouched!
    expect(beds[playerByBedId]!.water).toBe(20);
    expect(beds[playerByBedId]!.weeds).toBe(50);
    expect(beds[playerOwnBedId]!.water).toBe(20);
    expect(beds[playerOwnBedId]!.weeds).toBe(50);

    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });

  it('forages wild edible items for NPCs during calm daytime without touching world.flags.foraged or game.rng', () => {
    const storm = start('aldermere', 53);
    storm.game.world.time = 600;
    storm.game.world.flags.weather = { id: 'storm', label: 'Storm', storm: true } as never;
    expect(npcForageTick(storm.game)).toBeNull();

    const { content, game } = start('aldermere', 53);
    game.advance(120); // advance into calm morning window via engine clock
    const rngBefore = game.rng.snapshot();
    const foragedBefore = structuredClone(picked(game.world));
    const got = npcForageTick(game);
    expect(game.rng.snapshot()).toEqual(rngBefore);
    expect(got).toBeTruthy();
    expect(game.has(got!.who, got!.item)).toBeGreaterThanOrEqual(1);
    expect(picked(game.world)).toEqual(foragedBefore);
    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });
});
