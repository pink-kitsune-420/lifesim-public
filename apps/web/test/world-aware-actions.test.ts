import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { ADULT_AGE, Game, loadMods } from '@lifesim/engine';
import { evaluateActionLocationGate } from '../src/lib/world/action-location-gate';
import { interactablesNear } from '../src/lib/world/interactables';
import { WorldController } from '../src/lib/world/world-controller';

function makeGame() {
  const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
  const game = Game.create(content, 'city.new-in-town', {
    seed: 17,
    player: { name: 'Alex', pronouns: 'they', age: ADULT_AGE, bio: '', appearance: {} as never },
  });
  return { content, game };
}

describe('Wave 4 Slice 4A: world-aware action engine & [E] prompt hygiene', () => {
  it('never blocks actions in Text or VN modes', () => {
    const { game } = makeGame();
    for (const mode of ['text', 'vn'] as const) {
      expect(evaluateActionLocationGate(game, 'transport.build-vehicle', { worldViewMode: mode, outdoors: true }).allowed).toBe(true);
      expect(evaluateActionLocationGate(game, 'core-life.cook', { worldViewMode: mode, outdoors: true }).allowed).toBe(true);
      expect(evaluateActionLocationGate(game, 'work.shift', { worldViewMode: mode, outdoors: true }).allowed).toBe(true);
      expect(evaluateActionLocationGate(game, 'core-life.sleep', { worldViewMode: mode, outdoors: true }).allowed).toBe(true);
      expect(evaluateActionLocationGate(game, 'core-life.shower', { worldViewMode: mode, outdoors: true }).allowed).toBe(true);
    }
  });

  it('gates workshop crafts, cooking, sleep, shower, and work shifts physically in walkable modes', () => {
    const { game } = makeGame();
    const parkCtx = { worldViewMode: '2.5d' as const, outdoors: true };

    const craft = evaluateActionLocationGate(game, 'transport.build-vehicle', parkCtx);
    expect(craft.allowed).toBe(false);
    expect(craft.requiredKind).toBe('workshop');
    expect(craft.reason).toMatch(/workshop|garage/i);

    const cook = evaluateActionLocationGate(game, 'core-life.cook', parkCtx);
    expect(cook.allowed).toBe(false);
    expect(cook.requiredKind).toBe('kitchen');

    const sleep = evaluateActionLocationGate(game, 'core-life.sleep', parkCtx);
    expect(sleep.allowed).toBe(false);

    const shift = evaluateActionLocationGate(game, 'work.shift', parkCtx);
    expect(shift.allowed).toBe(false);

    // Allowed when physically standing inside matching rooms / yards
    expect(evaluateActionLocationGate(game, 'transport.build-vehicle', { ...parkCtx, nearWorkshop: true }).allowed).toBe(true);
    expect(
      evaluateActionLocationGate(game, 'transport.build-vehicle', {
        worldViewMode: '3d',
        outdoors: false,
        insideRoomKind: 'workshop',
      }).allowed,
    ).toBe(true);
    expect(
      evaluateActionLocationGate(game, 'core-life.cook', {
        worldViewMode: 'angled-2d',
        outdoors: false,
        insideRoomKind: 'kitchen',
      }).allowed,
    ).toBe(true);
    expect(evaluateActionLocationGate(game, 'core-life.cook', { ...parkCtx, nearHearth: true }).allowed).toBe(true);
    // Moving transit deck blocks workshop crafts and cooking
    expect(evaluateActionLocationGate(game, 'transport.build-vehicle', { ...parkCtx, onDeck: true }).allowed).toBe(false);
    expect(evaluateActionLocationGate(game, 'core-life.cook', { ...parkCtx, onDeck: true }).allowed).toBe(false);
  });

  it('deduplicates contextual [E] prompts and isolates indoor/outdoor prompts', () => {
    const { game } = makeGame();
    const ctrl = new WorldController(game);
    const outPrompts = interactablesNear(game, ctrl, false);
    const outIds = outPrompts.map((p) => p.id);
    expect(new Set(outIds).size).toBe(outIds.length);
    const outPairs = outPrompts.map((p) => `${p.kind}|${p.label}|${p.verb}`);
    expect(new Set(outPairs).size).toBe(outPairs.length);

    // Inside room: zero street utility prompts leak through walls
    ctrl.goInside();
    const inPrompts = interactablesNear(game, ctrl, false);
    for (const p of inPrompts) {
      expect(['gas-valve', 'manhole', 'pole', 'vehicle', 'caravan', 'rail']).not.toContain(p.kind);
    }
  });
});
