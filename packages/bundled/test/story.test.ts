import { describe, expect, it } from 'vitest';
import { Game, loadMods, SLOTS, type ModDefinition } from '@lifesim/engine';
import { activeStory, startStory, storyQueue, type StoryletDef } from '@lifesim/mod-story';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-1101: storylets: situations in steps, with choices, played from the dialog slot.
const LOST_CAT: StoryletDef = {
  id: 'test.lost-cat',
  title: 'A cat on the stairs',
  steps: {
    start: {
      text: 'A thin grey cat is sitting on the stairs, crying. Its collar says {cat}.',
      choices: [
        {
          id: 'feed',
          label: 'Give it some of your groceries',
          available: (c) => (c.game.player.inventory.groceries ?? 0) > 0 || 'You have no food to give.',
          choose: (c) => {
            c.game.give(c.actor.id, 'groceries', -1);
            return { text: '{cat} eats like it hasn’t in days.', next: 'owner', vars: { fed: 'yes' } };
          },
        },
        { id: 'leave', label: 'Leave it be', choose: () => ({ text: 'You step around it. It watches you go.' }) },
        { id: 'never', label: 'Hidden choice', available: () => false, choose: () => ({}) },
      ],
    },
    owner: {
      text: 'A door opens upstairs: "{cat}! There you are!"',
      choices: [
        {
          id: 'chat',
          label: 'Say hello to the owner',
          minutes: 10,
          choose: (c) => {
            c.game.addStats(c.actor.id, { 'need.social': 10 });
            return { text: 'You chat for a while about cats.', tone: 'good' };
          },
        },
        { id: 'go', label: 'Slip away', choose: () => ({}) },
      ],
    },
  },
};
const testMod: ModDefinition = {
  id: 'test-stories',
  name: 'Test stories',
  version: '0.0.1',
  description: 'A storylet for tests.',
  requires: { story: '^0.1.0' },
  setup(api) {
    api.registry<StoryletDef>('storylets').add(LOST_CAT);
  },
};
const content = loadMods([...BUNDLED_MODS, testMod], [...DEFAULT_MODS, testMod.id]).content;
const start = () => Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const choices = (g: Game) => g.options().filter((o) => o.actionId === 'story.choose');
const choose = (g: Game, label: string) => g.perform(choices(g).find((o) => o.label === label)!.key);

describe('storylets', () => {
  it('a two-step story plays through its choices, from the dialog slot, and replays', () => {
    const g = start();
    expect(content.problems.filter((p) => p.severity === 'error')).toEqual([]);
    expect(startStory(g, 'test.lost-cat', { vars: { cat: 'Smoke' } })).toBe(true);
    expect(activeStory(g)).toMatchObject({ id: 'test.lost-cat', step: 'start', title: 'A cat on the stairs' });
    // In the dialog slot, with its text and its choices; the hidden one isn't offered.
    const panel = g.panels(SLOTS.dialog, { viewer: 'player' }).find((p) => p.id === 'story.dialog')!;
    expect(panel.title).toBe('A cat on the stairs');
    expect(JSON.stringify(panel.blocks)).toContain('Its collar says Smoke.');
    expect(choices(g).map((o) => o.label)).toEqual(['Give it some of your groceries', 'Leave it be']);
    const food = g.player.inventory.groceries ?? 0;
    expect(food).toBeGreaterThan(0);
    choose(g, 'Give it some of your groceries');
    expect(g.player.inventory.groceries ?? 0).toBe(food - 1);
    expect(activeStory(g)).toMatchObject({ step: 'owner', vars: { cat: 'Smoke', fed: 'yes' } });
    const t0 = g.world.time;
    const social = g.stat('player', 'need.social');
    choose(g, 'Say hello to the owner');
    expect(g.world.time - t0).toBeGreaterThanOrEqual(10);
    expect(g.stat('player', 'need.social')).toBeGreaterThan(social);
    expect(activeStory(g)).toBeUndefined();
    // The story is in the feed, in order.
    const said = g.log.filter((e) => e.type === 'narrate' && e.data.tag === 'story').map((e) => e.data.text);
    expect(said).toEqual([
      'A thin grey cat is sitting on the stairs, crying. Its collar says Smoke.',
      'Smoke eats like it hasn’t in days.',
      'A door opens upstairs: "Smoke! There you are!"',
      'You chat for a while about cats.',
    ]);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
    expect(g.runtimeProblems).toEqual([]);
  });

  it('a choice that can’t be taken shows its reason', () => {
    const g = start();
    g.give('player', 'groceries', -(g.player.inventory.groceries ?? 0));
    startStory(g, 'test.lost-cat', { vars: { cat: 'Smoke' } });
    const feed = choices(g).find((o) => o.label === 'Give it some of your groceries')!;
    expect(feed.enabled).toBe(false);
    expect(feed.reason).toBe('You have no food to give.');
    const panel = g.panels(SLOTS.dialog, { viewer: 'player' }).find((p) => p.id === 'story.dialog')!;
    expect(JSON.stringify(panel.blocks)).toContain('You have no food to give.');
  });

  it('saves and loads in the middle of a story, and goes on the same', () => {
    const g = start();
    startStory(g, 'test.lost-cat', { vars: { cat: 'Smoke' } });
    choose(g, 'Give it some of your groceries');
    const loaded = Game.load(content, JSON.parse(JSON.stringify(g.save()))).game;
    expect(activeStory(loaded)).toEqual(activeStory(g));
    choose(loaded, 'Slip away');
    choose(g, 'Slip away');
    expect(loaded.world).toEqual(g.world);
    expect(activeStory(loaded)).toBeUndefined();
  });

  it('one at a time: a second story waits its turn, and an unknown one is refused', () => {
    const g = start();
    startStory(g, 'test.lost-cat', { vars: { cat: 'Smoke' } });
    startStory(g, 'test.lost-cat', { vars: { cat: 'Ash' } });
    expect(storyQueue(g)).toHaveLength(1);
    choose(g, 'Leave it be');
    expect(activeStory(g)?.vars.cat).toBe('Ash');
    expect(storyQueue(g)).toHaveLength(0);
    expect(startStory(g, 'no.such-story')).toBe(false);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('waits while a conversation is open, and starts when it ends', () => {
    const g = start();
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    g.emit('move', { who: 'mara', to: 'oldtown.cafe' });
    g.perform(g.options().find((o) => o.actionId === 'talk.start' && o.target === 'mara')!.key);
    startStory(g, 'test.lost-cat', { vars: { cat: 'Smoke' } });
    expect(activeStory(g)).toBeUndefined();
    g.perform(g.options().find((o) => o.actionId === 'talk.leave')!.key);
    expect(activeStory(g)?.id).toBe('test.lost-cat');
  });
});
