// The action menu (T-1201): what a UI shows by default. A short "Now" list of what matters, everything else that
// can be done folded into one "More" row (by category), everything that can't be done yet folded into "Not yet (n)"
// (with its reasons when opened), and travel as one "Go somewhere" row. The sim measures the same thing.

import type { ActionOption } from './game';

/** At most this many options under "Now". */
export const MENU_NOW = 3;
/** With nothing urgent, Now still shows this many (the first things to do here). */
export const MENU_FILL = 2;
/** Below this, an option isn't "Now" (just something you could do). */
export const MENU_URGENT = 0.15;

export interface Menu {
  now: ActionOption[];
  /** Enabled options not in Now, by category in `order`. */
  more: [category: string, options: ActionOption[]][];
  /** Disabled options (they show their reason when opened). */
  notYet: ActionOption[];
  travel: ActionOption[];
  /** Rows a player sees before opening anything. */
  visible: number;
}

/**
 * Build the menu from `game.options()` (only listed options without a target are used). `order` ranks categories
 * (unknown ones after, by name); `pass` is the category of the ways to let time pass (one is always in Now).
 */
export function buildMenu(options: ActionOption[], order: string[] = [], pass = 'Time'): Menu {
  const rank = (c: string) => {
    const i = order.indexOf(c);
    return i < 0 ? order.length : i;
  };
  const listed = options.filter((o) => o.listed && !o.target);
  const travel = listed.filter((o) => o.category === 'Travel');
  const rest = listed.filter((o) => o.category !== 'Travel');
  const enabled = rest.filter((o) => o.enabled);
  const urgent = enabled
    .filter((o) => (o.urgency ?? 0) >= MENU_URGENT)
    .sort((a, b) => (b.urgency ?? 0) - (a.urgency ?? 0) || rank(a.category) - rank(b.category));
  const now = urgent.slice(0, MENU_NOW - 1);
  // Nothing pressing: the first things in the best-ranked groups (what this place is for), up to MENU_FILL.
  if (now.length < MENU_FILL)
    for (const o of enabled
      .filter((x) => x.category !== pass && !now.includes(x) && (x.urgency ?? 0) >= 0)
      .sort((a, b) => rank(a.category) - rank(b.category))
      .slice(0, MENU_FILL - now.length))
      now.push(o);
  // Always a way to let time pass (the first, the shortest).
  const wait = enabled.find((o) => o.category === pass && !now.includes(o));
  if (wait) now.push(wait);
  else if (urgent[MENU_NOW - 1]) now.push(urgent[MENU_NOW - 1]!);
  const groups = new Map<string, ActionOption[]>();
  for (const o of enabled) if (!now.includes(o)) groups.set(o.category, [...(groups.get(o.category) ?? []), o]);
  const more = [...groups.entries()].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
  const notYet = rest.filter((o) => !o.enabled);
  const visible = now.length + (more.length ? 1 : 0) + (notYet.length ? 1 : 0) + (travel.length ? 1 : 0);
  return { now, more, notYet, travel, visible };
}

/**
 * A label without the name of the person it's with, for a list under their name: "Hang out with Mara Kovač" ->
 * "Hang out", "Ask Mara Kovač out" -> "Ask her out", "Go on a date with Mara Kovač (€15)" -> "Go on a date (€15)".
 */
export function shortLabel(label: string, name: string, them: string, their = them): string {
  if (!name || !label.includes(name)) return label;
  // "Mara's look" becomes "her look" (B-006), then "Mara" becomes "her".
  const out = label.split(`${name}'s`).join(their).split(name).join(them);
  // "... with her" at the end (or before a bracket) says nothing under her name.
  return out.replace(new RegExp(` (?:with|to) ${them}(?=$| \\()`), '');
}

/** A value seen at a game time. */
export interface Sample {
  t: number;
  v: number;
}
/**
 * Which way a value is going (T-1202): compares now with the newest sample at least `minutes` old. `'up'` or
 * `'down'` when it moved by `threshold` or more, else null (also when there is no sample that old yet).
 */
export function trendOf(samples: Sample[], now: Sample, minutes = 60, threshold = 3): 'up' | 'down' | null {
  let then: Sample | undefined;
  for (const s of samples) if (now.t - s.t >= minutes && (!then || s.t > then.t)) then = s;
  if (!then) return null;
  const d = now.v - then.v;
  return d >= threshold ? 'up' : d <= -threshold ? 'down' : null;
}
