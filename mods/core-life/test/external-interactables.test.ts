import { afterEach, describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  externalInteractablesOf,
  registerEditionAddon,
  registerExternalInteractable,
  setEditionAddonEnabled,
  unregisterEditionAddon,
  unregisterExternalInteractable,
} from '@lifesim/bundled';

const TEST_ADDON = 'test.interactable.addon';
const { content } = loadMods(
  BUNDLED_MODS,
  DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
);

afterEach(() => {
  unregisterExternalInteractable('test.ext.kiosk');
  unregisterExternalInteractable('test.ext.adult-zone');
  unregisterEditionAddon(TEST_ADDON);
});

describe('Source-neutral ExternalInteractable registry', () => {
  it('filters by roleTags, furnitureId, and strict adultOnly gate', () => {
    const g = Game.create(content, 'city.new-in-town', { seed: 9, player: { name: 'Ari', pronouns: 'they', age: 25 } });
    registerExternalInteractable({
      id: 'test.ext.kiosk',
      label: 'Test Kiosk',
      roleTags: ['cafe'],
      onUse: () => ({ ok: true, message: 'Used kiosk.' }),
    });
    registerExternalInteractable({
      id: 'test.ext.adult-zone',
      label: 'Adult Test Zone',
      furnitureId: 'test.alcove',
      adultOnly: true,
      onUse: () => ({ ok: true, message: 'Used zone.' }),
    });

    const cafeMatch = externalInteractablesOf({ game: g, placeId: 'p1', actorId: g.player.id, placeTags: ['cafe'], furnitureIds: [] });
    expect(cafeMatch.some((x) => x.id === 'test.ext.kiosk')).toBe(true);
    expect(cafeMatch.some((x) => x.id === 'test.ext.adult-zone')).toBe(false);

    // Enable 18+ add-on gate and verify adult interactable unlocks only for matching furniture & age >= 18
    registerEditionAddon({
      id: TEST_ADDON,
      label: 'Test Adult Addon',
      description: 'Test',
      ageGate: 18,
    });
    setEditionAddonEnabled(TEST_ADDON, true);
    const adultMatch = externalInteractablesOf({
      game: g,
      placeId: 'p1',
      actorId: g.player.id,
      placeTags: ['home'],
      furnitureIds: ['test.alcove'],
      actorAge: 25,
    });
    expect(adultMatch.some((x) => x.id === 'test.ext.adult-zone')).toBe(true);

    const minorBlocked = externalInteractablesOf({
      game: g,
      placeId: 'p1',
      actorId: g.player.id,
      placeTags: ['home'],
      furnitureIds: ['test.alcove'],
      actorAge: 17,
    });
    expect(minorBlocked.some((x) => x.id === 'test.ext.adult-zone')).toBe(false);
  });
});
