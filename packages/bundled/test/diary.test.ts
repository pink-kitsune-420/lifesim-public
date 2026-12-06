import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, SLOTS } from '@lifesim/engine';
import { DIARY_KEEP, diaryEntries } from '@lifesim/mod-diary';
import { fireDrama } from '@lifesim/mod-drama';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '../src';

// T-1104: the day written up at midnight, with no model: a recap in the feed, a diary in the Journal, "Previously" on load.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const start = (scenario = 'city.new-in-town') => Game.create(content, scenario, { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const choose = (g: Game, label: string) => g.perform(g.options().find((o) => o.actionId === 'story.choose' && o.label === label)!.key);
const text = (p: { blocks: { type: string; text?: string }[] }) =>
  p.blocks
    .map((b) => b.text ?? '')
    .filter(Boolean)
    .join('\n');

describe('the diary', () => {
  it('the recap at midnight names what really happened that day', () => {
    const g = start();
    g.advance(MINUTES_PER_DAY + hm(10) - g.world.time);
    // Tuesday: a café, then the park; a burst pipe at home (the plumber is too dear: mop up); €12 spent.
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    g.advance(60);
    g.emit('move', { who: 'player', to: 'riverside.park' });
    g.emit('move', { who: 'player', to: g.player.homeId! });
    fireDrama(g, 'burst-pipe');
    choose(g, 'Mop up and wait for the morning');
    const money = g.stat('player', 'money');
    g.advance(2 * MINUTES_PER_DAY - g.world.time);
    const recap = g.log.filter((e) => e.type === 'narrate' && e.data.tag === 'recap').at(-1)!.data.text as string;
    expect(recap).toMatch(/^Tuesday, in short: /);
    expect(recap).toContain('a pipe burst at home');
    const entry = diaryEntries(g).at(-1)!;
    expect(entry.day).toBe(1);
    expect(entry.text).toContain('Went to Bean & Bloom and Riverside Park.');
    expect(entry.text).toContain('A pipe burst at home; no shower until the plumber came.');
    // The money line is the day's real change.
    const start2 = g.log.filter((e) => e.type === 'diary.write').at(-2)!.data.money as number;
    const delta = Math.round((money - start2) * 100) / 100;
    if (Math.abs(delta) >= 1) expect(entry.text).toContain(`€${Math.abs(delta).toFixed(delta % 1 === 0 ? 0 : 2)}`);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('a scene with no memory of its own is told with what you chose', () => {
    const g = start();
    g.advance(hm(20) - g.world.time);
    for (const [a, b] of [
      ['player', 'mara'],
      ['mara', 'player'],
    ] as const) {
      g.setRelFlag(a, b, 'knowsName', true);
      g.setRelFlag(a, b, 'friends', true);
    }
    g.emit('move', { who: 'player', to: 'riverside.park' });
    g.emit('move', { who: 'mara', to: 'riverside.park' });
    g.perform(g.options().find((o) => o.actionId === 'social.hang-out' && o.target === 'mara')!.key);
    choose(g, 'Play a game of something');
    choose(g, 'Ask more about it');
    g.advance(MINUTES_PER_DAY - g.world.time);
    expect(diaryEntries(g).at(-1)!.text).toContain('Time with Mara Kovač (play a game of something, then ask more about it).');
  });

  it('a week: an entry for every day in the Journal, newest first, and the oldest go after a while', () => {
    const g = start();
    g.advance(7 * MINUTES_PER_DAY + hm(9) - g.world.time);
    expect(diaryEntries(g).map((e) => e.day)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    const journal = g.panels(SLOTS.journal, { viewer: 'player' }).find((p) => p.id === 'diary.journal')!;
    const headings = journal.blocks.filter((b) => b.type === 'text' && b.strong).map((b) => (b as { text: string }).text);
    expect(headings).toEqual([
      'Monday, day 8 (today)',
      'Sunday, day 7',
      'Saturday, day 6',
      'Friday, day 5',
      'Thursday, day 4',
      'Wednesday, day 3',
      'Tuesday, day 2',
      'Monday, day 1',
    ]);
    // A day spent in: said so.
    expect(diaryEntries(g)[3]!.text).toMatch(/Stayed in all day\.|Didn't go out\.|Never left the flat\.|A day at home\.|Stayed home\./);
    expect(DIARY_KEEP).toBeGreaterThanOrEqual(90);
  });

  it('after a save and load: "Previously", with yesterday and where you are', () => {
    const g = start();
    g.advance(MINUTES_PER_DAY + hm(9) - g.world.time);
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    const loaded = Game.load(content, JSON.parse(JSON.stringify(g.save()))).game;
    const card = loaded.panels(SLOTS.previously, { viewer: 'player' }).find((p) => p.id === 'diary.previously')!;
    expect(card.title).toBe('Previously');
    expect(text(card)).toMatch(/^Yesterday: /);
    expect(text(card)).toContain('Moved into Linden Street 12');
    expect(text(card)).toContain("It's 09:00 on Tuesday, and you're at Bean & Bloom.");
  });

  it('Harrow Bay keeps a diary too', () => {
    const town = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'town', DEFAULT_MODS)).content;
    const g = Game.create(town, 'town.cottage', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
    g.advance(2 * MINUTES_PER_DAY - g.world.time);
    expect(diaryEntries(g)).toHaveLength(2);
    expect(diaryEntries(g)[0]!.text.length).toBeGreaterThan(20);
    expect(g.runtimeProblems).toEqual([]);
  });
});
