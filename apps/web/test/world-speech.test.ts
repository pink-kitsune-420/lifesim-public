import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { placeBubbles, readFor, readingMs, speechParts } from '../src/lib/world/speech';
import { WorldController } from '../src/lib/world/world-controller';

describe('speech bubbles', () => {
  it('tells speech from what people do while speaking', () => {
    expect(speechParts('Mara nods. "Hi there." She smiles. “Coffee?”', true)).toEqual([
      { text: 'Mara nods.', act: true },
      { text: 'Hi there.', act: false },
      { text: 'She smiles.', act: true },
      { text: 'Coffee?', act: false },
    ]);
    // Twice in a row: the pattern keeps no state between lines.
    for (let i = 0; i < 2; i++) expect(speechParts('"Hi."', true)).toEqual([{ text: 'Hi.', act: false }]);
    expect(speechParts('*waves* hello')).toEqual([
      { text: 'waves', act: true },
      { text: 'hello', act: false },
    ]);
    expect(speechParts('She checks the time.', true)[0]!.act).toBe(true);
    expect(speechParts('See you!')[0]!.act).toBe(false);
  });

  it('gives longer lines longer, within reason', () => {
    expect(readingMs('Hi.')).toBeGreaterThan(2000);
    expect(readingMs('x'.repeat(100))).toBeGreaterThan(readingMs('Hi.'));
    expect(readingMs('x'.repeat(400))).toBeLessThanOrEqual(14_000);
  });

  it('gives you the time to read on a slow computer, too', () => {
    // Looked at every 300 ms as a rule: that is the clock.
    expect(readFor(300)).toBe(300);
    // In a tab nobody is looking at, the clock stands still.
    expect(readFor(1000, true)).toBe(0);
    // A picture every three seconds: a short line is still there after several of them.
    let left = readingMs('*waves* Hello there');
    for (let pictures = 0; pictures < 6; pictures++) left -= readFor(3000);
    expect(left).toBeGreaterThan(0);
  });

  it('keeps bubbles in view, apart, and off the other face', () => {
    const boxes = [
      { x: 10, y: 200, w: 180, h: 50 },
      { x: 60, y: 210, w: 180, h: 50 },
    ];
    const [a, b] = placeBubbles(boxes, 400, 400);
    expect(a!.x).toBeGreaterThanOrEqual(0);
    expect(b!.y + 50).toBeLessThanOrEqual(a!.y);
    // Someone standing right behind the speaker stays visible.
    const [c] = placeBubbles([{ x: 200, y: 200, w: 140, h: 50 }], 600, 400, [{ x: 205, y: 150 }]);
    expect(c!.x > 205 + 20 || c!.x + 140 < 205 - 20).toBe(true);
    // No room above, as on a phone: still apart.
    const [d, e] = placeBubbles([{ x: 120, y: 50, w: 200, h: 40 }, { x: 260, y: 60, w: 200, h: 60 }], 390, 300); // prettier-ignore
    expect(e!.y >= d!.y + 40 || e!.x >= d!.x + 200 || e!.x + 200 <= d!.x).toBe(true);
  });
});

describe('talking in the world', () => {
  it('walks you up to someone and turns you to face each other until it is over', () => {
    const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
    const game = Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } });
    game.advance(120);
    game.emit('move', { who: game.player.id, to: 'oldtown.cafe' });
    const ctrl = new WorldController(game);
    ctrl.syncFromGame(true);
    const other = ctrl.getNpcsInRoom().find((n) => n.posture === 'stand')!;
    expect(other).toBeDefined();
    const gap = () => Math.hypot(ctrl.getPlayer().x - other.x, ctrl.getPlayer().z - other.z);
    const before = gap();
    ctrl.setTalk(other.id);
    for (let i = 0; i < 160; i++) ctrl.step(0.05, {});
    expect(gap()).toBeLessThanOrEqual(Math.max(before, 1.8));
    const me = ctrl.getPlayer();
    const facing = Math.atan2(other.x - me.x, other.z - me.z);
    expect(Math.cos(me.yawRad - facing)).toBeGreaterThan(0.98);
    const them = ctrl.getNpcsInRoom().find((n) => n.id === other.id)!;
    expect(them.motion).toBe('talking');
    expect(Math.cos(them.yawRad - facing)).toBeLessThan(-0.98);
    ctrl.setTalk(null);
    expect(ctrl.getTalkPartner()).toBeNull();
    expect(ctrl.getNpcsInRoom().find((n) => n.id === other.id)!.yawRad).toBe(other.yawRad);
  });
});
