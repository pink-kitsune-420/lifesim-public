import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { allWebsitesOf, contactOf, isInternetAvailable, phone, phoneCall, phoneOf, phonePost, phoneText } from '../src';

describe('mod-phone', () => {
  it('supports texts, calls, posts, internet websites, and deterministic replay', () => {
    expect(phone.id).toBe('phone');
    const g = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
      seed: 23,
      player: { name: 'Alex', pronouns: 'they', age: 24 },
    });
    const npc = Object.keys(g.world.characters).find((id) => id !== g.player.id)!;
    const c = contactOf(g, npc);
    phoneText(g, c, true, 'Hey there!');
    phoneCall(g, c, 'out', 'Checked in');
    phonePost(g, g.player.id, 'Sunny morning!');
    const st = phoneOf(g);
    expect(st.threads[npc]?.msgs.length).toBeGreaterThanOrEqual(1);
    expect(st.calls.length).toBeGreaterThanOrEqual(1);
    expect(st.posts.length).toBeGreaterThanOrEqual(1);
    expect(allWebsitesOf(g).length).toBeGreaterThan(0);
    expect(typeof isInternetAvailable(g)).toBe('boolean');
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
