import { describe, expect, it } from 'vitest';
import { Game, loadMods, SLOTS, type ModDefinition } from '../src';

const base: ModDefinition = {
  id: 'base',
  name: 'Base',
  version: '1.0.0',
  setup(api) {
    api.stat({ id: 'coins', label: 'Coins', kind: 'resource', initial: 0 });
    api.panel({
      id: 'base.wallet',
      slot: SLOTS.you,
      order: 20,
      render: (game, ctx) => ({ title: 'Wallet', blocks: [{ type: 'text', text: `${game.stat(ctx.viewer, 'coins')} coins` }] }),
    });
    api.panel({ id: 'base.hidden', slot: SLOTS.you, render: () => null });
    api.panel({
      id: 'base.broken',
      slot: SLOTS.you,
      render: () => {
        throw new Error('panel bug');
      },
    });
    api.scenario({
      id: 'base.start',
      label: 'Start',
      description: '',
      setup({ game }) {
        game.emit('place.add', { place: { id: 'room', name: 'Room', district: 'd', kind: 'room', tags: [], public: true, description: '' } });
        game.emit('character.add', {
          character: {
            id: 'p',
            name: 'P',
            descriptor: 'p',
            pronouns: 'they',
            age: 30,
            isPlayer: true,
            lod: 'full',
            location: 'room',
            stats: { coins: 3 },
            inventory: {},
            conditions: {},
            traits: [],
            flags: {},
          },
        });
        game.emit('player.set', { id: 'p' });
      },
    });
  },
};

const extra: ModDefinition = {
  id: 'extra',
  name: 'Extra',
  version: '1.0.0',
  requires: { base: '^1.0.0' },
  setup(api) {
    api.panel({ id: 'extra.first', slot: SLOTS.you, order: 1, render: () => ({ title: 'First', blocks: [] }) });
    api.panel({ id: 'extra.game', slot: SLOTS.game, render: () => ({ title: 'Extra options', blocks: [] }) });
  },
};

const start = (mods: string[]) =>
  Game.create(loadMods([base, extra], mods).content, 'base.start', { seed: 1, player: { name: 'P', pronouns: 'they', age: 30 } });

describe('UI slots', () => {
  it('renders panels for a slot in order, skips null, and reports a throwing panel without breaking the rest', () => {
    const g = start(['base', 'extra']);
    const panels = g.panels(SLOTS.you, { viewer: 'p' });
    expect(panels.map((p) => p.id)).toEqual(['extra.first', 'base.wallet']);
    expect(panels[1]).toMatchObject({ mod: 'base', title: 'Wallet', blocks: [{ type: 'text', text: '3 coins' }] });
    expect(g.runtimeProblems.map((p) => p.where)).toEqual(['panel base.broken']);
    expect(g.panels(SLOTS.game, { viewer: 'p' }).map((p) => p.id)).toEqual(['extra.game']);
  });

  it('turning a mod off removes its panels', () => {
    const g = start(['base']);
    expect(g.panels(SLOTS.you, { viewer: 'p' }).map((p) => p.id)).toEqual(['base.wallet']);
    expect(g.panels(SLOTS.game, { viewer: 'p' })).toEqual([]);
  });

  it('rendering a panel never changes the world', () => {
    const g = start(['base', 'extra']);
    const before = JSON.stringify(g.world);
    const n = g.log.length;
    g.panels(SLOTS.you, { viewer: 'p' });
    expect(JSON.stringify(g.world)).toBe(before);
    expect(g.log.length).toBe(n);
  });
});

describe('openPanels (B-016)', () => {
  it("asks a panel's own `open` check instead of rendering it; renders those without one", () => {
    let rendered = 0;
    let asked = 0;
    const probe: ModDefinition = {
      id: 'probe',
      name: 'Probe',
      version: '1.0.0',
      requires: { base: '^1.0.0' },
      setup(api) {
        api.panel({
          id: 'probe.checked',
          slot: SLOTS.dialog,
          render: () => {
            rendered++;
            return { blocks: [] };
          },
          open: () => {
            asked++;
            return true;
          },
        });
        api.panel({ id: 'probe.plain', slot: SLOTS.dialog, render: () => ({ blocks: [] }) });
        api.panel({ id: 'probe.closed', slot: SLOTS.dialog, render: () => null });
      },
    };
    const g = Game.create(loadMods([base, probe], ['base', 'probe']).content, 'base.start', {
      seed: 1,
      player: { name: 'P', pronouns: 'they', age: 30 },
    });
    expect(g.openPanels(SLOTS.dialog, { viewer: 'p' })).toEqual(['probe.checked', 'probe.plain']);
    expect(asked).toBe(1);
    expect(rendered).toBe(0);
  });
});
