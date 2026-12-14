import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, SLOTS, type Character } from '@lifesim/engine';
import { AXES, stageOf } from '@lifesim/mod-social';
import { buildSceneCard } from '@lifesim/mod-ai-dialogue';
import { activeStory } from '@lifesim/mod-story';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-603: relationship stages, from stranger to moving in, and breaking up.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const start = (seed = 1) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const fresh = { 'need.food': 90, 'need.energy': 90, 'need.hygiene': 90, 'need.fun': 90, 'need.social': 60, money: 3000 };
const opt = (g: Game, action: string, target: string) => g.options().find((o) => o.actionId === action && o.target === target);
const lines = (g: Game, re: RegExp) => g.log.filter((e) => e.type === 'narrate' && re.test(e.data.text));

/** Somewhere public with `who` while they're free; false if that doesn't happen today. */
function meet(g: Game, who: string, d: number): boolean {
  for (let h = 9; h <= 22; h++) {
    if (g.world.time > day(d, h)) continue;
    until(g, day(d, h));
    const c: Character = g.char(who);
    const place = g.world.places[c.location];
    const busy = c.routine?.some((b) => b.busy && b.at === c.location && b.days.includes(Math.floor(g.world.time / MINUTES_PER_DAY) % 7));
    if (!place || place.hidden || !place.public || busy) continue;
    g.emit('stats.set', { who: 'player', values: fresh });
    g.emit('move', { who: 'player', to: c.location });
    return true;
  }
  return false;
}
/** Do `action` with `who` if it's on offer and allowed; a date or hang-out is a scene, played with the first choice each time. */
function tryDo(g: Game, action: string, who: string): boolean {
  const o = opt(g, action, who);
  if (!o?.enabled) return false;
  g.perform(o.key);
  for (let i = 0; i < 4 && activeStory(g); i++) {
    const choice = g.options().find((x) => x.actionId === 'story.choose' && x.enabled);
    if (!choice) break;
    g.perform(choice.key);
  }
  return true;
}

describe('relationship stages', () => {
  it('a full arc by playing: stranger, acquaintance, friend, close friend, dating, partner, living together', () => {
    const g = start();
    const seen: string[] = [stageOf(g, 'player', 'mara')];
    const note = () => {
      const s = stageOf(g, 'player', 'mara');
      if (s !== seen[seen.length - 1]) seen.push(s);
    };
    until(g, day(0, 9));
    for (let d = 0; d < 120 && stageOf(g, 'player', 'mara') !== 'living-together'; d++) {
      if (!meet(g, 'mara', d)) continue;
      tryDo(g, 'social.introduce', 'mara');
      // Whatever the stage allows, most important first.
      for (const a of [
        'social.ask-move-in',
        'social.ask-partner',
        'social.ask-out',
        'social.date',
        'social.confide',
        'social.hang-out',
        'social.chat',
      ])
        if (tryDo(g, a, 'mara')) break;
      // Stay in touch between meetings, the way someone keen would.
      if (g.rel('player', 'mara').flags.hasNumber !== true) tryDo(g, 'social.ask-number', 'mara');
      g.advance(60);
      note();
      if (stageOf(g, 'player', 'mara') === 'living-together') break;
      until(g, day(d, 23));
      g.emit('move', { who: 'player', to: 'riverside.flat' });
      g.emit('stats.set', { who: 'player', values: fresh });
      g.perform(g.options().find((o) => o.actionId === 'social.text' && o.variant === 'mara')?.key ?? 'core-life.wait||60');
      note();
    }
    expect(seen).toEqual(['stranger', 'acquaintance', 'friend', 'close-friend', 'dating', 'partner', 'living-together']);
    // Both sides agree.
    expect(stageOf(g, 'mara', 'player')).toBe('living-together');
    expect(g.char('mara').homeId).toBe('riverside.flat');
    expect(g.memoriesOf('mara').some((m) => /moved in/i.test(m.text))).toBe(true);
    const card = JSON.stringify(g.panels(SLOTS.person, { viewer: 'player', subject: 'mara' }));
    expect(card).toContain('Living together');
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
    expect(g.runtimeProblems).toEqual([]);
  });

  it('dating someone you never see or text: warnings, then they end it', () => {
    const g = start();
    until(g, day(0, 9));
    for (const [a, b] of [
      ['player', 'mara'],
      ['mara', 'player'],
    ] as const) {
      g.setRelFlag(a, b, 'knowsName', true);
      g.setRelFlag(a, b, 'hasNumber', true);
      g.setRelFlag(a, b, 'dating', { since: g.world.time, dates: 1, lastDate: g.world.time });
      g.setRelFlag(a, b, 'lastTalk', g.world.time);
      g.relate(a, b, { [AXES.familiarity]: 50, [AXES.affection]: 50, [AXES.attraction]: 50, [AXES.trust]: 30 });
    }
    expect(stageOf(g, 'player', 'mara')).toBe('dating');
    // The model is told where things stand, as a fact from the records.
    expect(buildSceneCard(g, 'mara', 'player').text).toContain('You are dating');
    until(g, day(30, 9));
    expect(lines(g, /haven't (seen|heard)/i).length).toBeGreaterThanOrEqual(1);
    expect(lines(g, /ends it|break(s)? up/i).length).toBe(1);
    expect(stageOf(g, 'player', 'mara')).not.toBe('dating');
    expect(stageOf(g, 'mara', 'player')).not.toBe('dating');
    expect(g.memoriesOf('mara').some((m) => /broke up|ended it/i.test(m.text))).toBe(true);
    expect(buildSceneCard(g, 'mara', 'player').text).not.toContain('You are dating');
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('breaking up with someone you live with: they move out and the rent is yours again', () => {
    const g = start();
    until(g, day(1, 9));
    for (const [a, b] of [
      ['player', 'mara'],
      ['mara', 'player'],
    ] as const) {
      g.setRelFlag(a, b, 'knowsName', true);
      g.setRelFlag(a, b, 'partner', true);
      g.setRelFlag(a, b, 'dating', { since: 0, dates: 5, lastDate: g.world.time });
      g.setRelFlag(a, b, 'partnerSince', 0);
      g.relate(a, b, { [AXES.familiarity]: 80, [AXES.affection]: 85, [AXES.attraction]: 60, [AXES.trust]: 60 });
    }
    expect(meet(g, 'mara', 1) || meet(g, 'mara', 2)).toBe(true);
    // Not until they've been together a fortnight.
    expect(opt(g, 'social.ask-move-in', 'mara')?.reason).toBe('Give it time. You have only just got together.');
    g.setRelFlag('player', 'mara', 'partnerSince', -20 * MINUTES_PER_DAY);
    g.setRelFlag('mara', 'player', 'partnerSince', -20 * MINUTES_PER_DAY);
    const ask = opt(g, 'social.ask-move-in', 'mara');
    expect(ask?.enabled, ask?.reason).toBe(true);
    g.perform(ask!.key);
    expect(g.char('mara').homeId).toBe('riverside.flat');
    until(g, day(7, 10));
    expect(lines(g, /^Rent day: €97\.50 /).length).toBe(1);
    // It's over.
    expect(meet(g, 'mara', 7) || meet(g, 'mara', 8) || meet(g, 'mara', 9)).toBe(true);
    g.perform(opt(g, 'social.break-up', 'mara')!.key);
    expect(stageOf(g, 'player', 'mara')).toBe('acquaintance');
    expect(g.char('mara').homeId).toBe('riverside.homes');
    expect(g.axis('mara', 'player', AXES.tension)).toBeGreaterThan(10);
    until(g, day(14, 10));
    expect(lines(g, /^Rent day: €195\.00 /).length).toBe(1);
    expect(g.runtimeProblems).toEqual([]);
  });

  it('a flatmate in the spare room blocks moving in; an eviction sends a live-in partner home, still together', () => {
    const together = (g: Game) => {
      for (const [a, b] of [
        ['player', 'mara'],
        ['mara', 'player'],
      ] as const) {
        g.setRelFlag(a, b, 'knowsName', true);
        g.setRelFlag(a, b, 'partner', true);
        g.setRelFlag(a, b, 'partnerSince', -30 * MINUTES_PER_DAY);
        g.relate(a, b, { [AXES.familiarity]: 80, [AXES.affection]: 90, [AXES.trust]: 60 });
      }
    };
    const g = start();
    until(g, day(1, 9));
    together(g);
    g.emit('stats.set', { who: 'player', values: fresh });
    g.perform(g.options().find((o) => o.actionId === 'city.move' && o.variant === 'eastfield.twobed')!.key);
    g.perform(g.options().find((o) => o.actionId === 'city.advertise')!.key);
    until(g, day(5, 9));
    expect(meet(g, 'mara', 5) || meet(g, 'mara', 6)).toBe(true);
    expect(opt(g, 'social.ask-move-in', 'mara')?.reason).toMatch(/^Your flat is full: \w+ has the spare room\.$/);

    const h = start(2);
    until(h, day(1, 9));
    together(h);
    let asked = false;
    for (let d = 1; d < 10 && h.char('mara').homeId !== 'riverside.flat'; d++) {
      if (!meet(h, 'mara', d)) continue;
      const o = opt(h, 'social.ask-move-in', 'mara');
      if (o?.enabled) {
        h.perform(o.key);
        asked = true;
      }
    }
    expect(asked).toBe(true);
    expect(h.char('mara').homeId).toBe('riverside.flat');
    // Four missed rents.
    for (const d of [14, 21, 28, 35]) {
      until(h, day(d, 8));
      h.emit('stats.set', { who: 'player', values: { ...fresh, money: 0 } });
      until(h, day(d, 10));
    }
    expect(h.char('player').homeId).toBe('riverside.hostel');
    expect(h.char('mara').homeId).toBe('riverside.homes');
    expect(stageOf(h, 'player', 'mara')).toBe('partner');
    expect(h.runtimeProblems).toEqual([]);
  });

  it('asking someone out: the reasons say why not', () => {
    const g = start();
    until(g, day(0, 9));
    g.setRelFlag('player', 'mara', 'knowsName', true);
    g.setRelFlag('mara', 'player', 'knowsName', true);
    expect(meet(g, 'mara', 0) || meet(g, 'mara', 2)).toBe(true);
    expect(opt(g, 'social.ask-out', 'mara')?.reason).toBe('Too soon. Get to know them first.');
    g.relate('mara', 'player', { [AXES.familiarity]: 40, [AXES.affection]: 40 });
    expect(opt(g, 'social.ask-out', 'mara')?.reason).toBe("They don't see you that way.");
    g.relate('mara', 'player', { [AXES.attraction]: 40 });
    expect(opt(g, 'social.ask-out', 'mara')?.enabled).toBe(true);
    // Already with someone else.
    g.setRelFlag('player', 'priya', 'dating', { since: 0, dates: 0 });
    g.setRelFlag('priya', 'player', 'dating', { since: 0, dates: 0 });
    expect(opt(g, 'social.ask-out', 'mara')?.reason).toBe("You're already seeing someone.");
  });

  it('the age guard: nobody under 18 is ever offered romance, however close', () => {
    const g = start();
    until(g, day(0, 9));
    const teen: Character = {
      ...structuredClone(g.char('mara')),
      id: 'teen',
      name: 'Robin Ash',
      age: 16,
      routine: [],
      homeId: 'riverside.homes',
      flags: {},
    };
    // Adults-only sim: a minor can never be added through events, so inject one directly to prove this guard still fails closed.
    g.world.characters.teen = { ...structuredClone(teen), location: 'riverside.park' };
    g.emit('move', { who: 'player', to: 'riverside.park' });
    for (const [a, b] of [
      ['player', 'teen'],
      ['teen', 'player'],
    ] as const) {
      g.setRelFlag(a, b, 'knowsName', true);
      g.relate(a, b, { [AXES.familiarity]: 90, [AXES.affection]: 90, [AXES.trust]: 90 });
    }
    // Attraction is a romantic axis: the engine keeps it at zero with a minor.
    g.relate('teen', 'player', { [AXES.attraction]: 90 });
    expect(g.axis('teen', 'player', AXES.attraction)).toBe(0);
    g.advance(60);
    // (No routine: they went home in that hour. Back to the park.)
    g.emit('move', { who: 'teen', to: 'riverside.park' });
    expect(stageOf(g, 'player', 'teen')).toBe('friend');
    const offered = g.options().filter((o) => o.target === 'teen');
    expect(offered.some((o) => o.category === 'Romance')).toBe(false);
    expect(offered.some((o) => o.actionId === 'social.hang-out')).toBe(true);
    expect(g.perform('social.ask-out|teen|').ok).toBe(false);
    expect(stageOf(g, 'player', 'teen')).not.toBe('dating');
  });
});
