import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  buildAiContinuityContext,
  businessRegularsOf,
  eligibleAdultTownGuests,
  hostNpcWatchParty,
  npcImmersionOf,
  recordBusinessRegularVisit,
  setMediaProfile,
} from '@lifesim/bundled';

const { content } = loadMods(
  BUNDLED_MODS,
  DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
);

function makeGame() {
  return Game.create(content, 'city.new-in-town', {
    seed: 202,
    player: { name: 'Avery', pronouns: 'they', age: 28 },
  });
}

describe('Slice 3 — Persistent Town NPC Immersion', () => {
  it('hosts watch parties with real adult town NPCs, produces reactions, enforces replay parity, and enriches AI continuity', () => {
    const g = makeGame();
    const guests = eligibleAdultTownGuests(g, g.player.id, 3);
    expect(guests.length).toBeGreaterThanOrEqual(1);

    const res = hostNpcWatchParty(
      g,
      g.player.id,
      guests.map((x) => x.id),
      { title: 'Evening Classic', rating: 88 },
    );
    expect(res.ok).toBe(true);
    expect(res.party?.guests.length).toBe(guests.length);
    expect(npcImmersionOf(g).totalPartiesHosted).toBe(1);

    const replayed = Game.replay(content, g.log);
    expect(replayed.world.flags.npcImmersionV1).toEqual(g.world.flags.npcImmersionV1);

    // Continuity includes watch party & respects discreetPersona
    setMediaProfile(g, g.player.id, { discreetPersona: true, stageName: 'SecretAlias' });
    const ctx = buildAiContinuityContext(g, { purpose: 'dialogue' });
    expect(ctx.text).toContain('Evening Classic');
    expect(ctx.text).not.toContain('SecretAlias');
  });

  it('tracks persistent returning business regulars deterministically', () => {
    const g = makeGame();
    const r1 = recordBusinessRegularVisit(g, 'biz.cafe', { day: 1 });
    const r2 = recordBusinessRegularVisit(g, 'biz.cafe', { day: 2 });
    expect(r1).not.toBeNull();
    expect(r2).not.toBeNull();
    const list = businessRegularsOf(g, 'biz.cafe');
    expect(list.length).toBeGreaterThanOrEqual(1);
    expect(list.reduce((s, r) => s + r.visits, 0)).toBe(2);
  });
});
