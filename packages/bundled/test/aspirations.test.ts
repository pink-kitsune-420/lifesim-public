import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, SLOTS, type PanelBlock } from '@lifesim/engine';
import { aspirationsOf } from '@lifesim/mod-aspirations';
import { AXES } from '@lifesim/mod-social';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-604: long-term goals the player picks, tracked, and reached through what actually happens.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const start = (seed = 1, c = content) => Game.create(c, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const blocks = (g: Game, slot: string, id: string): PanelBlock[] => g.panels(slot, { viewer: 'player' }).find((p) => p.id === id)?.blocks ?? [];
const buttons = (g: Game) => blocks(g, SLOTS.goals, 'aspirations.choose').flatMap((b) => (b.type === 'actions' ? b.actions : []));
/** Pick a goal the way the UI does: the Game tab's button. */
function pick(g: Game, label: RegExp): void {
  const b = buttons(g).find((x) => label.test(x.label));
  expect(b?.enabled, b?.reason ?? `no button ${label}`).toBe(true);
  expect(g.perform(b!.key).ok).toBe(true);
}
const reached = (g: Game) => Object.keys(aspirationsOf(g, 'player').done);

describe('aspirations', () => {
  it('saving up: picked and tracked under Goals, reached by actually saving', () => {
    const g = start();
    until(g, day(0, 10));
    expect(JSON.stringify(blocks(g, SLOTS.goals, 'aspirations.goals'))).toContain('No goals yet');
    pick(g, /Put €1,000\.00 aside/);
    const you = () => JSON.stringify(blocks(g, SLOTS.goals, 'aspirations.goals'));
    expect(you()).toContain('Put €1,000.00 aside');
    expect(you()).toContain('€0.00 of €1,000.00 saved');
    // Money in your account isn't money put aside.
    g.emit('stats.set', { who: 'player', values: { money: 5000 } });
    g.advance(120);
    expect(reached(g)).toEqual([]);
    for (let i = 0; i < 2; i++) g.perform(g.options().find((o) => o.actionId === 'bank.save' && o.variant === 'in:200')!.key);
    expect(you()).toContain('€400.00 of €1,000.00 saved');
    for (let i = 0; i < 3; i++) g.perform(g.options().find((o) => o.actionId === 'bank.save' && o.variant === 'in:200')!.key);
    g.advance(60);
    expect(reached(g)).toEqual(['savings']);
    expect(g.log.some((e) => e.type === 'narrate' && /^Goal reached: Put €1,000\.00 aside/.test(e.data.text))).toBe(true);
    expect(g.memoriesOf('player').some((m) => m.kind === 'aspiration')).toBe(true);
    expect(g.hasCondition('player', 'proud')).toBe(true);
    expect(you()).toContain('No goals yet');
    expect(JSON.stringify(blocks(g, SLOTS.goals, 'aspirations.choose'))).toContain('Reached');
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('three good friends: reached when friendships form', () => {
    const g = start();
    until(g, day(0, 10));
    pick(g, /Make three good friends/);
    for (const [i, who] of ['mara', 'priya', 'tom'].entries()) {
      for (const [a, b] of [
        ['player', who],
        [who, 'player'],
      ] as const) {
        g.setRelFlag(a, b, 'knowsName', true);
        g.setRelFlag(a, b, 'lastTalk', g.world.time);
        g.relate(a, b, { [AXES.familiarity]: 45, [AXES.affection]: 40 });
      }
      g.advance(60);
      expect(JSON.stringify(blocks(g, SLOTS.goals, 'aspirations.goals')), who).toContain(i < 2 ? `${i + 1} of 3` : 'No goals yet');
    }
    expect(reached(g)).toEqual(['friends']);
  });

  it('a promotion only counts if it comes after you set the goal', () => {
    const g = start();
    // Friday afternoon, after the shift (so no shift is missed before the review).
    until(g, day(4, 14));
    // Eligible for shift lead at Friday's review.
    g.emit('stats.set', { who: 'player', values: { 'skill.service': 40 } });
    g.emit('flag.set', {
      who: 'player',
      key: 'job',
      value: { id: 'city.barista', since: -30 * MINUTES_PER_DAY, performance: 90, missed: 0, owed: 0, done: [] },
    });
    until(g, day(5, 1));
    expect(g.memoriesOf('player').some((m) => /promoted/i.test(m.text))).toBe(true);
    pick(g, /Get a promotion/);
    g.advance(120);
    expect(reached(g)).toEqual([]);
    // Shift lead → assistant manager, earned again (next Friday afternoon).
    until(g, day(11, 16));
    g.emit('stats.set', { who: 'player', values: { 'skill.service': 60 } });
    g.emit('flag.set', {
      who: 'player',
      key: 'job',
      value: { id: 'city.shift-lead', since: -40 * MINUTES_PER_DAY, performance: 90, missed: 0, owed: 0, done: [] },
    });
    until(g, day(12, 1));
    expect(reached(g)).toEqual(['promotion']);
  });

  it('three at a time; dropping one frees a slot', () => {
    const g = start();
    until(g, day(0, 10));
    pick(g, /Put €1,000\.00 aside/);
    pick(g, /Get fit/);
    pick(g, /Pass your driving test/);
    const fourth = buttons(g).find((b) => /Make three good friends/.test(b.label));
    expect(fourth?.reason).toBe('You already have three goals. Drop one first.');
    const drop = buttons(g).find((b) => /^Drop: Get fit/.test(b.label));
    g.perform(drop!.key);
    expect(Object.keys(aspirationsOf(g, 'player').active)).toEqual(['savings', 'licence']);
    expect(buttons(g).find((b) => /Make three good friends/.test(b.label))?.enabled).toBe(true);
    // The goals aren't cluttering the list of things to do.
    expect(g.options().filter((o) => o.listed && o.category === 'Goals')).toEqual([]);
  });

  it('a goal only exists if the mod behind it is on', () => {
    const noBank = loadMods(
      BUNDLED_MODS,
      DEFAULT_MODS.filter((m) => m !== 'bank'),
    ).content;
    const g = start(1, noBank);
    until(g, day(0, 10));
    expect(buttons(g).some((b) => /aside/.test(b.label))).toBe(false);
    expect(buttons(g).some((b) => /Get fit/.test(b.label))).toBe(true);
  });
});
