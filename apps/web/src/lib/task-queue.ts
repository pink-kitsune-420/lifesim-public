// Pure client-side task queue & conditional loop engine (zero DOM, zero game.rng mutation).

import type { ActionOption, Game } from '@lifesim/engine';

export const MAX_QUEUE_ITEMS = 6;
export const SAFETY_MIN_ENERGY = 25;
export const SAFETY_MIN_FOOD = 25;

export interface QueuedTask {
  id: string;
  key: string;
  label: string;
  actionId?: string;
  category?: string;
  invited?: boolean;
  meta?: string;
}

export interface TaskQueueState {
  items: QueuedTask[];
  maxItems: number;
  loop: boolean;
  autoWarp: boolean;
  pausedReason: string | null;
}

let seqCounter = 0;

export function createTaskQueue(overrides: Partial<TaskQueueState> = {}): TaskQueueState {
  return {
    items: [],
    maxItems: MAX_QUEUE_ITEMS,
    loop: false,
    autoWarp: false,
    pausedReason: null,
    ...overrides,
  };
}

export function enqueueTask(state: TaskQueueState, task: Omit<QueuedTask, 'id'> & { id?: string }): TaskQueueState {
  if (state.items.length >= state.maxItems) return state;
  const id = task.id ?? `qt:${Date.now().toString(36)}:${++seqCounter}`;
  return {
    ...state,
    pausedReason: null,
    items: [...state.items, { ...task, id }],
  };
}

export function removeTask(state: TaskQueueState, id: string): TaskQueueState {
  const next = state.items.filter((t) => t.id !== id);
  if (next.length === state.items.length) return state;
  return { ...state, items: next };
}

export function moveTask(state: TaskQueueState, id: string, dir: -1 | 1): TaskQueueState {
  const idx = state.items.findIndex((t) => t.id === id);
  if (idx < 0) return state;
  const swap = idx + dir;
  if (swap < 0 || swap >= state.items.length) return state;
  const items = [...state.items];
  const a = items[idx]!;
  items[idx] = items[swap]!;
  items[swap] = a;
  return { ...state, items };
}

export function clearQueue(state: TaskQueueState): TaskQueueState {
  if (!state.items.length && !state.pausedReason) return state;
  return { ...state, items: [], pausedReason: null };
}

export function popNextTask(state: TaskQueueState): { next: QueuedTask | null; state: TaskQueueState } {
  if (!state.items.length) return { next: null, state };
  const [head, ...rest] = state.items;
  const items = state.loop ? [...rest, head!] : rest;
  return { next: head!, state: { ...state, items, pausedReason: null } };
}

/**
 * Check safety stops before auto-advancing the next queued task.
 * Returns a human-readable reason when the loop should pause cleanly.
 */
export function checkQueueSafetyStop(game: Game): string | null {
  if (game.pending) return 'Paused: decision waiting';
  const energy = game.stat(game.player.id, 'need.energy');
  if (Number.isFinite(energy) && energy < SAFETY_MIN_ENERGY) {
    return `Paused: Energy low (${Math.round(energy)}%)`;
  }
  const food = game.stat(game.player.id, 'need.food');
  if (Number.isFinite(food) && food < SAFETY_MIN_FOOD) {
    return `Paused: Food low (${Math.round(food)}%)`;
  }
  return null;
}

/**
 * Build a balanced, era-appropriate Day-1 Work Loop (Work -> Eat -> Rest) from currently available options.
 */
export function buildWorkLoopTasks(options: readonly ActionOption[]): Omit<QueuedTask, 'id'>[] {
  const enabled = options.filter((o) => o.enabled);
  const work = enabled.find(
    (o) => /^work\.(shift|clock-in|work)(\b|$)/i.test(o.actionId) || /\b(shift|work|forage|gather|smith|craft)\b/i.test(o.label),
  );
  const eat = enabled.find((o) => /^core-life\.(eat|cook|meal)/i.test(o.actionId) || /\b(eat|meal|snack|cook|dine)\b/i.test(o.label));
  const rest = enabled.find((o) => /^core-life\.(sleep|rest|nap)/i.test(o.actionId) || /\b(sleep|nap|rest)\b/i.test(o.label));

  const picked: Omit<QueuedTask, 'id'>[] = [];
  for (const opt of [work, eat, rest]) {
    if (!opt) continue;
    if (picked.some((p) => p.key === opt.key)) continue;
    picked.push({
      key: opt.key,
      label: opt.label,
      actionId: opt.actionId,
      ...(opt.minutes > 0 ? { meta: `${opt.minutes}m` } : {}),
    });
  }
  return picked;
}
