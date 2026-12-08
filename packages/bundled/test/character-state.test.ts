import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, packToMod, draftCharacterOffline, draftPackEntryOffline } from '../src';
import { ATTRIBUTES, impression } from '@lifesim/mod-core-life';

function startGame(playerOverrides: Partial<Parameters<typeof Game.create>[2]['player']> = {}, mods = DEFAULT_MODS) {
  const { content } = loadMods(BUNDLED_MODS, mods);
  const g = Game.create(content, 'city.new-in-town', {
    seed: 1337,
    player: {
      name: 'Riley',
      pronouns: 'they',
      age: 25,
      ...playerOverrides,
    },
  });
  return { g, content };
}

describe('Modular Core Attributes, Character States, and Interactive Traits', () => {
  it('registers all 5 Core Attributes and scales matching skill gains and impressions', () => {
    const { g } = startGame({
      startingStats: {
        [ATTRIBUTES.mind]: 100,
        [ATTRIBUTES.presence]: 90,
      },
    });
    expect(g.stat('player', ATTRIBUTES.mind)).toBe(100);
    expect(g.stat('player', ATTRIBUTES.vitality)).toBe(50);
    expect(g.stat('player', ATTRIBUTES.presence)).toBe(90);
    expect(g.stat('player', ATTRIBUTES.creativity)).toBe(50);
    expect(g.stat('player', ATTRIBUTES.composure)).toBe(50);

    const beforeComp = g.stat('player', 'skill.computing');
    g.addStats('player', { 'skill.computing': 10 });
    // Mind at 100 gives 1.2x skill gain on computing.
    expect(g.stat('player', 'skill.computing') - beforeComp).toBeCloseTo(12, 3);

    const highPresenceImp = impression(g, 'player', 'social');
    g.setStats('player', { [ATTRIBUTES.presence]: 10 });
    const lowPresenceImp = impression(g, 'player', 'social');
    expect(highPresenceImp).toBeGreaterThan(lowPresenceImp + 0.08);
  });

  it('applies declarative Condition gains/drains and replays cleanly with trait mutations', () => {
    const { g, content } = startGame({ traits: ['creative'] });
    g.addCondition('player', 'in-the-zone', 2);
    const before = g.stat('player', 'skill.computing');
    g.addStats('player', { 'skill.computing': 10 });
    // In the zone gives 1.2x computing gain (Mind is neutral 50 -> 1.0x).
    expect(g.stat('player', 'skill.computing') - before).toBeCloseTo(12, 3);

    g.removeCondition('player', 'in-the-zone');
    expect(g.hasCondition('player', 'in-the-zone')).toBe(false);

    g.addTrait('player', 'habit.grounded');
    expect(g.player.traits).toContain('habit.grounded');
    g.removeTrait('player', 'habit.grounded');
    expect(g.player.traits).not.toContain('habit.grounded');

    const replayed = Game.replay(content, g.log);
    expect(replayed.world).toEqual(g.world);
  });

  it('blocks rain-soaked with umbrella equipment and lets player dry off indoors when soaked', () => {
    const { g } = startGame();
    g.setFlag(undefined, 'weather', { id: 'rain', label: 'Rain', line: 'Steady rain.' });

    const travel = () => g.options().find((o) => o.actionId === 'core-life.travel' && o.enabled && o.label.toLowerCase().includes('walk'));
    const walkOut = travel();
    expect(walkOut).toBeDefined();
    g.perform(walkOut!.key);
    expect(g.hasCondition('player', 'rain-soaked')).toBe(true);

    // Dry off indoors clears rain-soaked cleanly.
    const dryOpt = g.options().find((o) => o.actionId === 'core-life.dry-off' && o.enabled);
    expect(dryOpt).toBeDefined();
    g.perform(dryOpt!.key);
    expect(g.hasCondition('player', 'rain-soaked')).toBe(false);

    // Carrying an umbrella protects against rain-soaked on the next walk.
    g.give('player', 'umbrella', 1);
    const walkDry = travel();
    expect(walkDry).toBeDefined();
    g.perform(walkDry!.key);
    expect(g.hasCondition('player', 'rain-soaked')).toBe(false);
  });

  it('unlocks signature trait actions and develops dynamic Lifestyle Habits through play', () => {
    const { g } = startGame({ traits: ['creative', 'bookish'] });
    const sketch = g.options().find((o) => o.actionId === 'core-life.trait-sketch' && o.enabled);
    const study = g.options().find((o) => o.actionId === 'core-life.trait-deep-study' && o.enabled);
    expect(sketch).toBeDefined();
    expect(study).toBeDefined();

    g.perform(sketch!.key);
    expect(g.hasCondition('player', 'inspired')).toBe(true);
    expect(g.stat('player', ATTRIBUTES.creativity)).toBeGreaterThan(50);

    // Taking 3 quiet breathers to shake off stress earns the Grounded lifestyle habit.
    for (let i = 0; i < 3; i++) {
      g.addCondition('player', 'stressed', 2);
      const breathe = g.options().find((o) => o.actionId === 'core-life.breathe' && o.enabled);
      expect(breathe).toBeDefined();
      g.perform(breathe!.key);
      expect(g.hasCondition('player', 'stressed')).toBe(false);
    }
    expect(g.player.traits).toContain('habit.grounded');
  });

  it('supports Pack v2 JSON authoring for custom attributes, traits, and character states', () => {
    const res = packToMod({
      format: 'lifesim-pack',
      id: 'arcana-pack',
      name: 'Arcana Pack',
      version: '0.1.0',
      description: 'Adds custom attributes, traits, and states.',
      requires: { 'core-life': '^0.3.0' },
      attributes: [
        {
          id: 'arcana-pack.arcana',
          label: 'Arcana',
          initial: 60,
          min: 0,
          max: 100,
          description: 'Attunement to ley lines.',
          boostsSkills: ['skill.computing'],
          impressions: { social: 0.05 },
        },
      ],
      traits: [
        {
          id: 'arcana-pack.ley-touched',
          label: 'Ley-touched',
          description: 'Learns arcane disciplines faster.',
          gains: { 'skill.cooking': 1.3 },
          impressions: { general: 0.05 },
          unlocks: ['Read the stars'],
        },
      ],
      conditions: [
        {
          id: 'arcana-pack.mana-surge',
          label: 'Mana surge',
          description: 'Crackling focus.',
          tone: 'good',
          mood: 9,
          gains: { 'skill.fitness': 1.25 },
          remedyHint: 'Channel it into practice.',
        },
      ],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const { content } = loadMods([...BUNDLED_MODS, res.mod], [...DEFAULT_MODS, res.mod.id]);
    const g = Game.create(content, 'city.new-in-town', {
      seed: 99,
      player: { name: 'Lyra', pronouns: 'she', age: 24, traits: ['arcana-pack.ley-touched'] },
    });
    expect(g.stat('player', 'arcana-pack.arcana')).toBe(60);
    g.addCondition('player', 'arcana-pack.mana-surge', 2);
    const beforeFit = g.stat('player', 'skill.fitness');
    g.addStats('player', { 'skill.fitness': 10 });
    expect(g.stat('player', 'skill.fitness') - beforeFit).toBeCloseTo(12.5, 3);

    // Offline wizard & Pack Studio drafts produce valid entries for new kinds.
    const draft = draftCharacterOffline('creative bookish photographer', content, 7);
    expect(draft.player.startingStats?.[ATTRIBUTES.creativity]).toBeDefined();
    expect(draftPackEntryOffline('Street Cred', 'attribute', 'my-pack').entry.label).toBe('Street Cred');
    expect(draftPackEntryOffline('Overworked', 'condition', 'my-pack').entry.tone).toBe('bad');
  });
});
