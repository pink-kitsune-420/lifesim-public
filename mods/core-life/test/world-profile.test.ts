import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  ERA_WORLD_PROFILES,
  ensureWorldProfileSnapshot,
  hasWorldCapability,
  inferWorldEraFamily,
  placesMatchingRole,
  registerWorldProfilePreset,
  resolveMissingPackFallback,
  resolvePlaceRoles,
  resolveWorldProfile,
  setWorldPlaceBindings,
  setWorldProfile,
  unregisterWorldProfilePreset,
  worldProfilePresetOf,
} from '@lifesim/bundled';
import { inferMediaEra } from '../src/media-studio';
import { inferIndustryEra } from '@lifesim/mod-industry';
import { inferCeremonyEra } from '@lifesim/mod-social';
import { inferBarnEra } from '@lifesim/mod-animals';
import { inferCivicEraStyle } from '@lifesim/mod-governments';
import { inferVehicleEra } from '@lifesim/mod-transport';
import { inferSanitationEra } from '@lifesim/mod-water';

const { content } = loadMods(
  BUNDLED_MODS,
  DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
);

function makeGame() {
  return Game.create(content, 'city.new-in-town', {
    seed: 101,
    player: { name: 'Rowan', pronouns: 'they', age: 27 },
  });
}

describe('Unified WorldProfile, capability resolver, and semantic place-tag auto-binding', () => {
  it('propagates explicit worldProfile eraFamily override across all 7 infer*Era functions with exact replay parity', () => {
    const g = makeGame();
    const prof = setWorldProfile(g, {
      id: 'pack.solarpunk-test',
      eraFamily: 'scifi',
      label: 'Orbital Solarpunk',
      vocabulary: { screenLabel: 'Sun-Glass Holo-Wall', streamPlatform: 'Sol-Net' },
      capabilities: { screens: 'holo-wall', magic: false, spaceflight: true },
      atmosphere: { soundscape: 'orbital-hum', screenGlowHex: '#22d3ee' },
    });
    expect(prof.eraFamily).toBe('scifi');
    expect(inferWorldEraFamily(g.world)).toBe('scifi');
    expect(inferMediaEra(g)).toBe('scifi');
    expect(inferIndustryEra(g.world)).toBe('scifi');
    expect(inferCeremonyEra(g.world)).toBe('scifi');
    expect(inferBarnEra(g.world)).toBe('scifi');
    expect(inferCivicEraStyle(g.world)).toBe('scifi');
    expect(inferVehicleEra(g.world)).toBe('scifi');
    expect(inferSanitationEra(g.world)).toBe('scifi');
    expect(resolveWorldProfile(g).vocabulary.screenLabel).toBe('Sun-Glass Holo-Wall');
    expect(resolveWorldProfile(g).vocabulary.streamPlatform).toBe('Sol-Net');

    const replayed = Game.replay(g.content, g.log);
    expect(replayed.world.flags.worldProfile).toEqual(g.world.flags.worldProfile);
    expect(inferWorldEraFamily(replayed.world)).toBe('scifi');
  });

  it('allows multi-ground district kit overrides inside another era world', () => {
    const g = makeGame();
    ensureWorldProfileSnapshot(g);
    g.setFlag(undefined, 'grounds', {
      lunar: { id: 'lunar', label: 'Moon Base', kit: 'lunar', sky: 'black' },
      fey: { id: 'fey', label: 'Fey Glade', kit: 'fey', sky: 'violet' },
    });
    const distIds = Object.keys(g.world.districts);
    expect(distIds.length).toBeGreaterThanOrEqual(1);
    const d0 = distIds[0]!;
    g.world.districts[d0]!.ground = 'lunar';
    expect(inferWorldEraFamily(g.world, d0)).toBe('scifi');
    expect(resolveWorldProfile(g, d0).capabilities.screens).toBe('holo-wall');

    g.world.districts[d0]!.ground = 'fey';
    expect(inferWorldEraFamily(g.world, d0)).toBe('arcane');
    expect(resolveWorldProfile(g, d0).capabilities.screens).toBe('scrying-mirror');
  });

  it('degrades boolean capabilities gracefully when optional mods are absent', () => {
    const g = makeGame();
    expect(hasWorldCapability(g, 'banking')).toBe(true);
    const minimalContent = {
      ...g.content,
      mods: g.content.mods.filter((m) => m.id === 'core-life'),
    };
    const fakeGame = { world: g.world, content: minimalContent } as unknown as Game;
    const cap = resolveWorldProfile(fakeGame).capabilities;
    expect(cap.banking).toBe(false);
    expect(cap.gridPower).toBe(false);
    expect(cap.transit).toBe(false);
    expect(cap.sanitation).toBe(false);
    expect(cap.law).toBe(false);
    expect(cap.magic).toBe(false);
    expect(cap.spaceflight).toBe(false);
  });

  it('auto-binds semantic place roles from ordinary modpack tags and explicit worldBindings overrides', () => {
    const g = makeGame();
    const d = Object.keys(g.world.districts)[0]!;
    g.emit('place.add', {
      place: { id: 'custom.apothecary', name: 'Herb Shop', district: d, kind: 'shop', tags: ['apothecary'], public: true, description: '' },
    });
    g.emit('place.add', {
      place: { id: 'custom.cantina', name: 'Star Cantina', district: d, kind: 'bar', tags: ['cantina'], public: true, description: '' },
    });
    g.emit('place.add', {
      place: { id: 'custom.smithy', name: 'Iron Smithy', district: d, kind: 'craft', tags: ['smithy'], public: true, description: '' },
    });
    g.emit('place.add', {
      place: { id: 'custom.medbay', name: 'Orbital MedBay', district: d, kind: 'clinic', tags: ['medbay'], public: true, description: '' },
    });
    g.emit('place.add', {
      place: { id: 'custom.conclave', name: 'Rune Conclave', district: d, kind: 'civic', tags: ['conclave'], public: true, description: '' },
    });

    expect(resolvePlaceRoles(g.world.places['custom.apothecary'])).toContain('pharmacy');
    expect(resolvePlaceRoles(g.world.places['custom.cantina'])).toContain('venue');
    expect(resolvePlaceRoles(g.world.places['custom.cantina'])).toContain('stage');
    expect(resolvePlaceRoles(g.world.places['custom.smithy'])).toContain('workshop');
    expect(resolvePlaceRoles(g.world.places['custom.medbay'])).toContain('clinic');
    expect(resolvePlaceRoles(g.world.places['custom.conclave'])).toContain('court');

    setWorldPlaceBindings(g, { court: ['custom.cantina'] });
    expect(placesMatchingRole(g.world, 'court').some((p) => p.id === 'custom.cantina')).toBe(true);
  });

  it('registers profile presets and produces non-destructive fallback notice when packId is missing', () => {
    registerWorldProfilePreset('custom.test', { eraFamily: 'arcane', label: 'Crystal Test' });
    expect(worldProfilePresetOf('custom.test')?.label).toBe('Crystal Test');
    expect(unregisterWorldProfilePreset('custom.test')).toBe(true);

    const g = makeGame();
    setWorldProfile(g, { packId: 'missing-community-pack', eraFamily: 'industrial', label: 'Brass Valley' });
    const fb = resolveMissingPackFallback(g);
    expect(fb.missingPackId).toBe('missing-community-pack');
    expect(fb.fallbackProfile.eraFamily).toBe('industrial');
    expect(fb.notice).toContain('missing-community-pack');
    expect(Object.keys(ERA_WORLD_PROFILES)).toHaveLength(5);
  });
});
