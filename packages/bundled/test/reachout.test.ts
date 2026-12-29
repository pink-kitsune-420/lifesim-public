import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, routineAt } from '@lifesim/engine';
import { AXES, invitesOf, promisesOf, unsettled, type Invite } from '@lifesim/mod-social';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-404: residents reach out: texts, invitations (which become promises when you accept) and knocks on the door.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const start = (seed = 1) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const friends = (g: Game, who: string, number = true) => {
  for (const [a, b] of [
    ['player', who],
    [who, 'player'],
  ] as const) {
    g.setRelFlag(a, b, 'knowsName', true);
    if (number) g.setRelFlag(a, b, 'hasNumber', true);
    g.relate(a, b, { [AXES.familiarity]: 45, [AXES.affection]: 45, [AXES.trust]: 30 });
  }
};
/** Advance an hour at a time until `who` has invited the player (at most `days`). */
function waitForInvite(g: Game, who: string, days = 10): Invite {
  const end = g.world.time + days * MINUTES_PER_DAY;
  while (g.world.time < end) {
    const inv = invitesOf(g, 'pending').find((i) => i.from === who);
    if (inv) return inv;
    g.advance(60);
  }
  throw new Error(`${who} never invited`);
}
const answer = (g: Game, inv: Invite, how: 'accept' | 'decline') => {
  const o = g.options().find((x) => x.actionId === `social.invite-${how}` && x.variant === inv.id);
  expect(o?.enabled, o?.reason).toBe(true);
  g.perform(o!.key);
};

describe('NPCs reach out', () => {
  it('a friend with your number invites you to somewhere she will be', () => {
    const g = start();
    until(g, day(0, 9));
    friends(g, 'mara');
    const inv = waitForInvite(g, 'mara');
    expect(inv.at).toBeGreaterThanOrEqual(g.world.time + 20 * 60);
    expect(inv.at).toBeLessThanOrEqual(g.world.time + 7 * MINUTES_PER_DAY + 60);
    // Her own routine has her there then, off the clock.
    const block = routineAt(g.char('mara'), inv.at);
    expect(block?.at).toBe(inv.place);
    expect(block?.busy).toBeFalsy();
    expect(g.log.some((e) => e.type === 'narrate' && /Mara Kovač texts:/.test(e.data.text))).toBe(true);
  });

  it('accepting makes a promise; going keeps it', () => {
    const g = start();
    until(g, day(0, 9));
    friends(g, 'mara');
    const inv = waitForInvite(g, 'mara');
    const label = g.options().find((x) => x.actionId === 'social.invite-accept' && x.variant === inv.id)!.label;
    expect(label).toMatch(/^Accept Mara Kovač's invitation: .+, \w+day at \d\d:\d\d$/);
    answer(g, inv, 'accept');
    const p = promisesOf(g, 'player').find((x) => x.to === 'mara')!;
    expect(p).toMatchObject({ kind: 'meet', place: inv.place, at: inv.at });
    expect(g.char('mara').flags.appointment).toMatchObject({ place: inv.place });
    const aff = g.axis('mara', 'player', AXES.affection);
    until(g, inv.at - 15);
    g.emit('move', { who: 'player', to: inv.place });
    until(g, inv.at + 45);
    expect(promisesOf(g, 'player', 'all').find((x) => x.id === p.id)!.status).toBe('kept');
    expect(g.axis('mara', 'player', AXES.affection)).toBeGreaterThan(aff);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('accepting and not going breaks the promise, and she stops inviting you for two weeks', () => {
    const g = start();
    until(g, day(0, 9));
    friends(g, 'mara');
    const inv = waitForInvite(g, 'mara');
    answer(g, inv, 'accept');
    const trust = g.axis('mara', 'player', AXES.trust);
    until(g, inv.at + 3 * 60);
    expect(promisesOf(g, 'player', 'all').find((x) => x.to === 'mara')!.status).toBe('broken');
    expect(g.axis('mara', 'player', AXES.trust)).toBeLessThan(trust);
    expect(unsettled(g, 'mara', 'player').length).toBe(1);
    // Keep her fond of you: it's the pause, not her feelings, that stops the invitations.
    g.relate('mara', 'player', { [AXES.affection]: 20 });
    const paused = g.world.time;
    until(g, paused + 13 * MINUTES_PER_DAY);
    expect(invitesOf(g, 'all').filter((i) => i.from === 'mara' && i.made > paused)).toEqual([]);
  });

  it('an invitation you ignore expires without a promise', () => {
    const g = start();
    until(g, day(0, 9));
    friends(g, 'mara');
    const inv = waitForInvite(g, 'mara');
    const aff = g.axis('mara', 'player', AXES.affection);
    until(g, inv.at + 60);
    expect(invitesOf(g, 'all').find((i) => i.id === inv.id)!.status).toBe('expired');
    expect(promisesOf(g, 'player', 'all')).toEqual([]);
    expect(g.axis('mara', 'player', AXES.affection)).toBeLessThan(aff);
  });

  it('declining is fine', () => {
    const g = start();
    until(g, day(0, 9));
    friends(g, 'mara');
    const inv = waitForInvite(g, 'mara');
    const trust = g.axis('mara', 'player', AXES.trust);
    answer(g, inv, 'decline');
    until(g, inv.at + 3 * 60);
    expect(promisesOf(g, 'player', 'all')).toEqual([]);
    expect(g.axis('mara', 'player', AXES.trust)).toBe(trust);
    expect(unsettled(g, 'mara', 'player')).toEqual([]);
  });

  it('no number, no invitations; and never more often than every 4 days', () => {
    const g = start();
    until(g, day(0, 9));
    friends(g, 'mara', false);
    until(g, day(20, 9));
    expect(invitesOf(g, 'all')).toEqual([]);

    const h = start(2);
    until(h, day(0, 9));
    friends(h, 'mara');
    for (let d = 1; d <= 30; d++) {
      until(h, day(d, 9));
      for (const i of invitesOf(h, 'pending')) answer(h, i, 'decline');
    }
    const made = invitesOf(h, 'all')
      .filter((i) => i.from === 'mara')
      .map((i) => i.made);
    expect(made.length).toBeGreaterThan(1);
    for (let i = 1; i < made.length; i++) expect(made[i]! - made[i - 1]!).toBeGreaterThanOrEqual(4 * MINUTES_PER_DAY);
  });

  it('a neighbour knocks on the door, comes in for a while, and goes', () => {
    const g = start();
    until(g, day(0, 17));
    friends(g, 'greta');
    let knocked = -1;
    for (let d = 0; d < 14 && knocked < 0; d++) {
      for (let h = 17; h < 21 && knocked < 0; h++) {
        until(g, day(d, h));
        g.emit('move', { who: 'player', to: 'riverside.flat' });
        g.advance(60);
        if (g.char('greta').location === 'riverside.flat') knocked = g.world.time;
      }
    }
    expect(knocked).toBeGreaterThan(0);
    expect(g.log.some((e) => e.type === 'narrate' && /knock at the door|^knock knock\./i.test(e.data.text))).toBe(true);
    until(g, knocked + 90);
    expect(g.char('greta').location).not.toBe('riverside.flat');
    // Not again the same evening (or the next two).
    const knocks = () => g.log.filter((e) => e.type === 'narrate' && /knock at the door|^knock knock\./i.test(e.data.text)).length;
    const n = knocks();
    for (let h = 0; h < 2 * 24; h++) {
      g.emit('move', { who: 'player', to: 'riverside.flat' });
      g.advance(60);
    }
    expect(knocks()).toBe(n);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });
});
