// Pinned shortcuts (T-1405): up to three things the player wants at hand, kept per save as a UI preference (never in
// the world, so replays and other devices are unaffected). A trip pins the place, so it survives a change of the
// usual way there; anything else pins its option.

import { leavesOf, type ActBranch, type ActionOption } from '@lifesim/engine';

export const MAX_PINS = 3;
const KEY = 'lifesim.pins.v1';

/** What a pin remembers for an option. */
export function pinIdOf(o: ActionOption): string {
  const to = o.category === 'Travel' && o.data && typeof o.data === 'object' && !Array.isArray(o.data) ? (o.data as { to?: unknown }).to : undefined;
  return typeof to === 'string' ? `go:${to}` : o.key;
}

/** The pins that can be done here and now, with a short label: the place for a trip, a label without its price. */
export function resolvePins(tree: ActBranch, pins: string[]): { id: string; label: string; option: ActionOption }[] {
  const leaves = leavesOf(tree);
  const out = [];
  for (const id of pins) {
    // A place: its usual way (a leaf right under its area), not one of the other ways.
    const f = id.startsWith('go:')
      ? leaves.find((l) => l.trail.length === 2 && pinIdOf(l.leaf.option) === id)
      : leaves.find((l) => l.leaf.option.key === id);
    if (!f || !f.leaf.option.enabled) continue;
    out.push({ id, label: f.leaf.label.replace(/\s*\([^)]*\)$/, ''), option: f.leaf.option });
  }
  return out;
}

function readAll(): Record<string, string[]> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, string[]>) : {};
  } catch {
    return {};
  }
}

export function readPins(slot: string | null): string[] {
  if (!slot) return [];
  const v = readAll()[slot];
  return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, MAX_PINS) : [];
}

export function writePins(slot: string | null, pins: string[]): void {
  if (!slot) return;
  const all = readAll();
  if (pins.length) all[slot] = pins.slice(0, MAX_PINS);
  else delete all[slot];
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* private mode: this session only */
  }
}

// ---- notes seen on the pause screen (T-1406), the same way: per save, in this browser ----
const SEEN = 'lifesim.seen.v1';
export function readSeen(slot: string | null): string[] {
  if (!slot) return [];
  try {
    const all = JSON.parse(localStorage.getItem(SEEN) ?? '{}') as Record<string, unknown>;
    const v = all[slot];
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
export function writeSeen(slot: string | null, keys: string[]): void {
  if (!slot) return;
  try {
    const all = JSON.parse(localStorage.getItem(SEEN) ?? '{}') as Record<string, unknown>;
    all[slot] = keys;
    localStorage.setItem(SEEN, JSON.stringify(all));
  } catch {
    /* private mode */
  }
}
