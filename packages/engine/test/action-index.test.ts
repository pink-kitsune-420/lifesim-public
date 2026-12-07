import { describe, expect, it } from 'vitest';
import { buildActionIndex, Game, loadMods, SLOTS, type ModDefinition } from '../src';

const sampleMod: ModDefinition = {
  id: 'sample-world',
  name: 'Sample World',
  version: '1.0.0',
  setup(api) {
    api.hubSection({ id: 'jobs', keywords: ['hiring', 'work'] });
    api.hubSection({
      id: 'workshop',
      label: 'Workshop',
      summary: 'Blueprints and tools',
      icon: 'bag',
      order: 55,
      slot: 'workshop-slot',
      keywords: ['craft', 'blueprint'],
    });
    api.action({
      id: 'sample.greet',
      label: (c) => `Greet ${c.game.displayName(c.actor.id, c.target!.id)}`,
      category: 'Social',
      target: 'character',
      priority: 10,
      primary: true,
      minutes: 1,
      perform() {},
    });
    api.action({
      id: 'sample.wave',
      label: (c) => `Wave at ${c.game.displayName(c.actor.id, c.target!.id)}`,
      category: 'Social',
      target: 'character',
      priority: 40,
      minutes: 1,
      perform() {},
    });
    api.action({
      id: 'sample.brew',
      label: 'Brew tea',
      category: 'Kitchen',
      priority: 15,
      note: 'Uses tea leaves',
      minutes: 5,
      perform() {},
    });
    api.action({
      id: 'sample.locked',
      label: 'Bake bread',
      category: 'Kitchen',
      minutes: 30,
      available: () => 'Needs flour.',
      perform() {},
    });
    api.action({
      id: 'sample.go',
      label: 'Travel',
      category: 'Travel',
      variants: (c) =>
        Object.values(c.world.places)
          .filter((p) => p.id !== c.place.id)
          .map((p) => ({
            key: 'walk:' + p.id,
            label: `Walk to ${p.name}`,
            data: { to: p.id, label: 'Walk', closed: p.id === 'closed-shop' },
          })),
      minutes: (c) => (c.variant?.key === 'walk:square' ? 5 : 12),
      perform() {},
    });
    api.panel({
      id: 'sample.workshop-panel',
      slot: 'workshop-slot',
      render: () => ({ title: 'Bench', blocks: [{ type: 'text', text: 'Ready to craft.' }] }),
    });
    api.panel({
      id: 'sample.workspace-panel',
      slot: SLOTS.workspace,
      render: () => ({ title: 'Notes', defaultOpen: true, blocks: [{ type: 'text', text: 'Pinboard' }] }),
    });
    api.scenario({
      id: 'sample.start',
      label: 'Start',
      description: 'Test world',
      setup({ game }) {
        game.emit('district.add', { district: { id: 'center', name: 'Center', description: '' } });
        game.emit('place.add', {
          place: { id: 'home', name: 'Cottage', district: 'center', kind: 'home', tags: ['home'], public: false, description: '' },
        });
        game.emit('place.add', {
          place: { id: 'square', name: 'Market Square', district: 'center', kind: 'square', tags: ['public'], public: true, description: '' },
        });
        game.emit('place.add', {
          place: { id: 'closed-shop', name: 'Bakery', district: 'center', kind: 'shop', tags: ['shop'], public: true, description: '' },
        });
        game.emit('character.add', {
          character: {
            id: 'player',
            name: 'Alex',
            descriptor: 'Alex',
            pronouns: 'they',
            age: 24,
            isPlayer: true,
            location: 'home',
            stats: {},
            inventory: {},
            conditions: {},
            traits: [],
            flags: {},
          },
        });
        game.emit('player.set', { id: 'player' });
        game.emit('character.add', {
          character: {
            id: 'npc.ria',
            name: 'Ria',
            descriptor: 'a potter',
            pronouns: 'she',
            age: 28,
            location: 'home',
            stats: {},
            inventory: {},
            conditions: {},
            traits: [],
            flags: {},
          },
        });
      },
    });
  },
};

describe('buildActionIndex and declarative hub sections', () => {
  it('indexes local categories, nearby places, residents, and custom hub sections without hardcoded mod logic', () => {
    const { content } = loadMods([sampleMod], ['sample-world']);
    const game = Game.create(content, 'sample.start', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
    const index = buildActionIndex(game, ['Kitchen']);

    // Local categories keep enabled items sorted with notes and blocked items with reasons
    const kitchen = index.localCategories.find((c) => c.label === 'Kitchen')!;
    expect(kitchen).toBeDefined();
    expect(kitchen.enabledCount).toBe(1);
    expect(kitchen.blockedCount).toBe(1);
    expect(kitchen.items[0]).toMatchObject({ kind: 'option', label: 'Brew tea', note: 'Uses tea leaves' });
    expect(kitchen.blocked[0]?.reason).toBe('Needs flour.');

    // Direct shortcuts surface immediately executable local actions
    expect(index.directNow.map((o) => o.actionId)).toContain('sample.brew');

    // Nearby travel ranks open closest places ahead of closed places
    expect(index.nearbyPlaces.map((d) => d.label)).toEqual(['Market Square', 'Bakery']);
    expect(index.nearbyPlaces[0]?.closed).toBe(false);
    expect(index.nearbyPlaces[1]?.closed).toBe(true);

    // Residents identify primary action and sort quick actions by ActionDef.priority
    const ria = index.people.find((p) => p.who === 'npc.ria')!;
    expect(ria.primary?.actionId).toBe('sample.greet');
    expect(ria.quick.map((l) => l.option.actionId)).toEqual(['sample.greet', 'sample.wave']);

    // Custom mod hub sections and keyword-augmented built-in sections are searchable
    expect(index.hubSections.some((s) => s.id === 'workshop' && !s.builtin && s.slot === 'workshop-slot')).toBe(true);
    expect(index.search('blueprint').sections.map((s) => s.id)).toEqual(['workshop']);
    expect(index.search('hiring').sections.map((s) => s.id)).toEqual(['jobs']);
    expect(index.search('tea').options[0]?.leaf.option.actionId).toBe('sample.brew');

    // Workspace panels can opt into defaultOpen
    expect(game.panels(SLOTS.workspace, { viewer: game.player.id })[0]?.defaultOpen).toBe(true);
  });
});
