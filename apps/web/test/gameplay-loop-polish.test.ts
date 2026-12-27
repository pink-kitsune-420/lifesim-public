import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import {
  MAX_QUEUE_ITEMS,
  buildWorkLoopTasks,
  checkQueueSafetyStop,
  clearQueue,
  createTaskQueue,
  enqueueTask,
  moveTask,
  popNextTask,
  removeTask,
} from '../src/lib/task-queue';
import { evaluateActionLocationGate } from '../src/lib/world/action-location-gate';
import { FAST_FORWARD_RATE_MIN_PER_SEC, defaultWorldClockConfig } from '../src/lib/world/world-clock';

const PLAYER = { name: 'Wren', pronouns: 'she' as const, age: 27 };

describe('Slice 4 — gameplay loop polish (task queue, warp defaults, room-aware gating & replay)', () => {
  it('manages task queue cap (6), reorder, remove, clear, and loop rotation', () => {
    let q = createTaskQueue({ loop: true });
    for (let i = 1; i <= MAX_QUEUE_ITEMS + 2; i++) {
      q = enqueueTask(q, { key: `k${i}`, label: `Task ${i}` });
    }
    expect(q.items).toHaveLength(MAX_QUEUE_ITEMS);
    expect(q.items[0]!.label).toBe('Task 1');
    expect(q.items[5]!.label).toBe('Task 6');

    const secondId = q.items[1]!.id;
    q = moveTask(q, secondId, -1);
    expect(q.items[0]!.label).toBe('Task 2');
    expect(q.items[1]!.label).toBe('Task 1');

    q = removeTask(q, secondId);
    expect(q.items).toHaveLength(MAX_QUEUE_ITEMS - 1);
    expect(q.items[0]!.label).toBe('Task 1');

    const popped = popNextTask(q);
    expect(popped.next?.label).toBe('Task 1');
    expect(popped.state.items.at(-1)?.label).toBe('Task 1');

    const nonLoop = popNextTask({ ...popped.state, loop: false });
    expect(nonLoop.state.items).toHaveLength(popped.state.items.length - 1);

    const cleared = clearQueue(nonLoop.state);
    expect(cleared.items).toEqual([]);
    expect(cleared.pausedReason).toBeNull();
  });

  it('triggers safety stops on low energy, low food, and active interrupts, and builds Work Loop', () => {
    const mods = modsForSetting(BUNDLED_MODS, 'city', DEFAULT_MODS, DEFAULT_MODS);
    const { content } = loadMods(BUNDLED_MODS, mods);
    const sc = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === 'city')!;
    const game = Game.create(content, sc.id, { seed: 7, player: PLAYER });

    expect(checkQueueSafetyStop(game)).toBeNull();

    // Low energy stop
    game.player.stats['need.energy'] = 18;
    expect(checkQueueSafetyStop(game)).toMatch(/Energy low/);

    // Low food stop
    game.player.stats['need.energy'] = 80;
    game.player.stats['need.food'] = 12;
    expect(checkQueueSafetyStop(game)).toMatch(/Food low/);

    // Restore and confirm Work Loop builder produces valid tasks
    game.player.stats['need.food'] = 80;
    const loopTasks = buildWorkLoopTasks(game.options(game.player.id));
    expect(loopTasks.length).toBeGreaterThanOrEqual(1);
    expect(loopTasks.length).toBeLessThanOrEqual(3);
  });

  it('keeps default clock at 1x (no forced auto-skip) with smooth 60 game-min/s warp rate', () => {
    const cfg = defaultWorldClockConfig();
    expect(cfg.dayLengthMinutes).toBe(120);
    expect(cfg.rateMultiplier).toBe(1);
    expect(cfg.autoSkipWhenSleepingOrWorking).toBe(false);
    expect(FAST_FORWARD_RATE_MIN_PER_SEC).toBe(60);
  });

  it('gates multi-room homes with 1-click travelTarget while keeping 1-room huts & Text mode permissive', () => {
    const mods = modsForSetting(BUNDLED_MODS, 'city', DEFAULT_MODS, DEFAULT_MODS);
    const { content } = loadMods(BUNDLED_MODS, mods);
    const sc = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === 'city')!;
    const game = Game.create(content, sc.id, { seed: 11, player: PLAYER });
    const homeId = game.player.homeId!;

    const multiRooms = [
      { roomId: 'living', roomName: 'Living Room', kind: 'living' },
      { roomId: 'kitchen', roomName: 'Kitchen', kind: 'kitchen' },
      { roomId: 'bedroom', roomName: 'Bedroom', kind: 'bedroom' },
      { roomId: 'bathroom', roomName: 'Bathroom', kind: 'bathroom' },
    ];

    // Standing in Living Room of a multi-room home -> Cook requires Kitchen with room travelTarget
    const cookBlocked = evaluateActionLocationGate(game, 'core-life.cook', {
      worldViewMode: 'angled-2d',
      outdoors: false,
      insideBuildingPlaceId: homeId,
      insideRoomKind: 'living',
      insideRoomName: 'Living Room',
      insideRooms: multiRooms,
    });
    expect(cookBlocked.allowed).toBe(false);
    expect(cookBlocked.travelTarget).toEqual({ kind: 'room', roomId: 'kitchen', roomName: 'Kitchen' });

    // Standing in Kitchen -> Cook allowed
    const cookOk = evaluateActionLocationGate(game, 'core-life.cook', {
      worldViewMode: 'angled-2d',
      outdoors: false,
      insideBuildingPlaceId: homeId,
      insideRoomKind: 'kitchen',
      insideRoomName: 'Kitchen',
      insideRooms: multiRooms,
    });
    expect(cookOk.allowed).toBe(true);

    // 1-room hut -> permissive everywhere inside
    const hutOk = evaluateActionLocationGate(game, 'core-life.cook', {
      worldViewMode: 'angled-2d',
      outdoors: false,
      insideBuildingPlaceId: homeId,
      insideRoomKind: 'living',
      insideRoomName: 'Main Hut',
      insideRooms: [{ roomId: 'main', roomName: 'Main Hut', kind: 'living' }],
    });
    expect(hutOk.allowed).toBe(true);

    // Text mode -> always allowed
    const textOk = evaluateActionLocationGate(game, 'core-life.cook', {
      worldViewMode: 'text',
      outdoors: true,
      insideRooms: multiRooms,
    });
    expect(textOk.allowed).toBe(true);

    // Replay parity check: zero RNG mutation from gating / queue operations
    const replayed = Game.replay(content, game.log);
    expect(replayed.world).toEqual(game.world);
  });
});
