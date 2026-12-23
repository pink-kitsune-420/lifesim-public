import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { both, feeling, knows, noteTalk, receptiveness, rollOutcome, whose } from '../src';
import { cafeBoardChoice } from '../src/outings';

const makeGame = () =>
  Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
    seed: 11,
    player: { name: 'Alex', pronouns: 'they', age: 24 },
  });

describe('mod-social', () => {
  it('tracks relationships, receptiveness, outcomes, and replays deterministically', () => {
    const g = makeGame();
    const npc = Object.keys(g.world.characters).find((id) => id !== g.player.id)!;
    const before = knows(g, g.player.id, npc);
    expect(typeof before).toBe('boolean');
    expect(typeof whose(g, g.player.id, npc)).toBe('string');
    expect(typeof feeling(g, g.player.id, npc)).toBe('string');
    const r = receptiveness(g, g.char(npc), g.player);
    expect(r).toBeGreaterThanOrEqual(0);
    expect(r).toBeLessThanOrEqual(1);
    expect(['great', 'good', 'meh', 'bad']).toContain(rollOutcome(g, 0.7));
    noteTalk(g, npc, g.player.id);
    both(g, g.player.id, npc, { affection: 5 });
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('returns a reason string (never boolean false) when cafe board choice is unavailable', () => {
    const g = makeGame();
    const npc = Object.keys(g.world.characters).find((id) => id !== g.player.id)!;
    const avail = cafeBoardChoice.available?.({
      game: g,
      actor: g.player,
      vars: { Name: g.char(npc).name },
      with: npc,
    } as unknown as Parameters<NonNullable<typeof cafeBoardChoice.available>>[0]);
    expect(avail === true || (typeof avail === 'string' && avail.length > 0)).toBe(true);
  });
});
