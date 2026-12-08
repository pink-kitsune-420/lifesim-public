import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  CHARACTER_VISUAL_OPTIONS,
  DEFAULT_MODS,
  addCustomPlaceLive,
  characterPortraitSvg,
  customPlacesOf,
  draftCharacterOffline,
  draftCustomPlaceWithAiOrOffline,
  exportFullWorldBundle,
  importFullWorldBundle,
  inviteContactByPhone,
  visitCustomPlaceLive,
  visualSpecFromCharacter,
} from '../src';

describe('Wave 2 & 3 visual creator, custom AI places, and phone invites', () => {
  const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);

  it('builds deterministic SVG bust portraits from character traits and visualLook overrides', () => {
    const spec = visualSpecFromCharacter({
      id: 'mara',
      name: 'Mara',
      pronouns: 'she',
      traits: ['warm'],
      flags: { appearanceNote: 'curly hair and round glasses' },
    });
    expect(spec.expression).toBe('warm');
    expect(spec.hairStyle).toBe('curly');
    expect(spec.glasses).toBe('round');

    const svgUrl = characterPortraitSvg({ ...spec, hairColor: 'auburn', earrings: 'hoops' }, 'mara', 'Mara');
    expect(svgUrl.startsWith('data:image/svg+xml')).toBe(true);
    expect(CHARACTER_VISUAL_OPTIONS.skin.length).toBeGreaterThanOrEqual(5);
  });

  it('populates structured visualLook and voiceStyle in offline Character Wizard drafts', () => {
    const res = draftCharacterOffline('Warm painter with teal hair and glasses', content, 17);
    expect(res.player.voiceStyle).toBe('warm');
    expect(res.player.visualLook?.hairColor).toBe('teal');
    expect(res.player.visualLook?.glasses).not.toBe('none');
  });

  it('drafts custom places, adds them live with rooms, visits them, and round-trips bundles cleanly', async () => {
    const g = Game.create(content, 'city.new-in-town', { player: { name: 'Ari', pronouns: 'they', age: 25 }, seed: 7 });
    const draft = await draftCustomPlaceWithAiOrOffline(g, 'A midnight vinyl tea bookshop');
    expect(draft.spec.name.length).toBeGreaterThan(2);

    const added = addCustomPlaceLive(g, draft.spec);
    expect(added.ok).toBe(true);
    expect(customPlacesOf(g).some((p) => p.id === added.spec!.id)).toBe(true);
    expect(g.world.places[added.spec!.id]).toBeTruthy();

    const visit = visitCustomPlaceLive(g, added.spec!.id);
    expect(visit.ok).toBe(true);
    expect(g.player.location).toBe(added.spec!.id);

    const bundle = exportFullWorldBundle(g);
    expect(bundle.customPlaces?.some((p) => p.id === added.spec!.id)).toBe(true);

    const g2 = Game.create(content, 'city.new-in-town', { player: { name: 'Ari', pronouns: 'they', age: 25 }, seed: 7 });
    const imported = importFullWorldBundle(g2, bundle);
    expect(imported.ok).toBe(true);
    expect(g2.world.places[added.spec!.id]?.name).toBe(added.spec!.name);

    const replayed = Game.replay(content, g.log);
    expect(replayed.unknown).toEqual([]);
    expect(replayed.world.places[added.spec!.id]?.name).toBe(added.spec!.name);
    expect(replayed.world.characters[g.player.id]?.location).toBe(added.spec!.id);
  });

  it('invites contacts by phone to meet at a public venue when awake', () => {
    const g = Game.create(content, 'city.new-in-town', { player: { name: 'Ari', pronouns: 'they', age: 25 }, seed: 7 });
    const publicPlace = Object.values(g.world.places).find((p) => p.public && p.id !== g.player.location)!;
    const npc = Object.values(g.world.characters).find((c) => !c.isPlayer && c.location !== publicPlace.id)!;

    g.emit('move', { who: g.player.id, to: publicPlace.id });
    g.setRelFlag(g.player.id, npc.id, 'hasNumber', true);
    // Ensure daytime hour (noon)
    const curDay = Math.floor(g.world.time / 1440);
    g.advance(Math.max(1, curDay * 1440 + 12 * 60 - g.world.time));

    const res = inviteContactByPhone(g, npc.id);
    expect(res.ok).toBe(true);
    expect(res.accepted).toBe(true);
    expect(g.world.characters[npc.id]!.location).toBe(publicPlace.id);
  });
});
