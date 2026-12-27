import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  allWatchableMoviesOf,
  businessTemplatesOf,
  checkPack,
  civicLawExtensionsOf,
  draftPackEntryOffline,
  externalMediaGenresOf,
  externalScreenChannelsOf,
  inferWorldEraFamily,
  packToMod,
  placesMatchingRole,
  resolveMissingPackFallback,
  resolveWorldProfile,
  setWorldProfile,
} from '@lifesim/bundled';

const showcasePath = path.resolve(import.meta.dirname, '../../../templates/pack/living-world-showcase.json');
const showcaseJson = JSON.parse(fs.readFileSync(showcasePath, 'utf8'));

describe('Slice 2 — Extended lifesim-pack schema, validator, studio drafters & showcase template', () => {
  it('validates living-world-showcase.json with zero errors and registers all living-world & media extensions', () => {
    const parsed = packToMod(showcaseJson, ['city']);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const baseIds = DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue');
    const baseContent = loadMods(BUNDLED_MODS, baseIds).content;
    const issues = checkPack(parsed.pack, baseContent, 'city.new-in-town');
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]);

    const { content } = loadMods([...BUNDLED_MODS, parsed.mod], [...baseIds, parsed.mod.id]);
    expect(businessTemplatesOf().some((b) => b.id === 'solarpunk-frontier.solar-roastery')).toBe(true);
    expect(civicLawExtensionsOf().some((l) => l.id === 'solarpunk-frontier.green-charter')).toBe(true);
    expect(externalScreenChannelsOf().some((c) => c.id === 'solarpunk-frontier.ch.canopy-news')).toBe(true);
    expect(externalMediaGenresOf().some((g) => g.id === 'solarpunk-frontier.genre.hydro-doc')).toBe(true);

    const g = Game.create(content, 'city.new-in-town', { seed: 42, player: { name: 'Sage', pronouns: 'they', age: 26 } });
    // Apply showcase worldProfile & bindings directly as a world scenario would
    setWorldProfile(g, parsed.pack.worldProfile!);
    expect(inferWorldEraFamily(g.world)).toBe('scifi');
    expect(resolveWorldProfile(g).vocabulary.screenLabel).toBe('Sun-Glass Holo-Wall');
    expect(allWatchableMoviesOf(g).some((m) => m.id === 'solarpunk-frontier.film.green-horizon')).toBe(true);

    const replayed = Game.replay(content, g.log);
    expect(replayed.world.flags.worldProfile).toEqual(g.world.flags.worldProfile);

    // Check semantic binding helper works with pack place definitions
    g.emit('place.add', { place: parsed.pack.places[0]! });
    expect(placesMatchingRole(g.world, 'pharmacy').some((p) => p.id === 'solarpunk-frontier.botanical-hub')).toBe(true);
  });

  it('rejects adultOnly: true inside Base lifesim-pack JSON', () => {
    const bad = {
      format: 'lifesim-pack',
      id: 'bad-pack',
      name: 'Bad Pack',
      version: '0.1.0',
      businesses: [{ id: 'bad-pack.v', label: 'Bad', adultOnly: true }],
    };
    const res = packToMod(bad, ['city']);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors.some((e) => e.includes('store-friendly'))).toBe(true);
  });

  it('provides offline Pack Studio drafters for worldProfile, business, civicLaw, mediaChannel & movieReel', () => {
    expect(draftPackEntryOffline('Solarpunk orbital town', 'worldProfile', 'demo').entry.eraFamily).toBe('scifi');
    expect(draftPackEntryOffline('Artisan tea house', 'business', 'demo').entry.adultOnly).toBe(false);
    expect(draftPackEntryOffline('Quiet hours rule', 'civicLaw', 'demo').entry.choices).toBeTruthy();
    expect(draftPackEntryOffline('Late jazz radio', 'mediaChannel', 'demo').entry.category).toBe('Community');
    expect(draftPackEntryOffline('Harbor lights', 'movieReel', 'demo').entry.title).toBe('Harbor lights');
  });

  it('gracefully falls back when a save references a missing custom packId', () => {
    const baseIds = DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue');
    const { content } = loadMods(BUNDLED_MODS, baseIds);
    const g = Game.create(content, 'city.new-in-town', { seed: 7, player: { name: 'Kai', pronouns: 'they', age: 29 } });
    setWorldProfile(g, { packId: 'removed-pack', eraFamily: 'arcane', label: 'Old Fey Realm' });
    const fb = resolveMissingPackFallback(g);
    expect(fb.missingPackId).toBe('removed-pack');
    expect(fb.fallbackProfile.eraFamily).toBe('arcane');
    expect(fb.notice).toContain('removed-pack');
  });
});
