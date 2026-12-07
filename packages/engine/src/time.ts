import type { Character, Hours, RoutineBlock } from './types';

export const MINUTES_PER_DAY = 1440;
/** Systems run on 15-minute boundaries. */
export const TICK = 15;
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export const WEEKDAYS_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export const WEEKDAYS_ALL = [0, 1, 2, 3, 4, 5, 6];
export const WORKDAYS = [0, 1, 2, 3, 4];
export const WEEKEND = [5, 6];

export const hm = (hours: number, minutes = 0): number => hours * 60 + minutes;

/** Day index, 0-based (day 0 is a Monday). */
export const dayOf = (t: number): number => Math.floor(t / MINUTES_PER_DAY);
export const minuteOfDay = (t: number): number => ((t % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
/** 0 = Monday .. 6 = Sunday. */
export const weekdayOf = (t: number): number => dayOf(t) % 7;
export const startOfDay = (t: number): number => dayOf(t) * MINUTES_PER_DAY;

export function fmtClock(minutesOfDay: number): string {
  const m = minuteOfDay(minutesOfDay);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function fmtDay(t: number): string {
  return `${WEEKDAYS[weekdayOf(t)]}, day ${dayOf(t) + 1}`;
}

export function fmtDateTime(t: number): string {
  return `${WEEKDAYS_SHORT[weekdayOf(t)]} · day ${dayOf(t) + 1} · ${fmtClock(t)}`;
}

export function fmtDuration(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h}h ${rest}m` : `${h}h`;
}

/** "in 3 days", "in 5h 20m": coarse when far away. */
export function fmtUntil(minutes: number): string {
  if (minutes >= 2 * 1440) return `${Math.round(minutes / 1440)} days`;
  if (minutes >= 1440) return `${Math.floor(minutes / 60)}h`;
  return fmtDuration(minutes);
}

export type PartOfDay = 'night' | 'morning' | 'afternoon' | 'evening';
export function partOfDay(t: number): PartOfDay {
  const h = minuteOfDay(t) / 60;
  if (h < 5) return 'night';
  if (h < 12) return 'morning';
  if (h < 18) return 'afternoon';
  if (h < 22) return 'evening';
  return 'night';
}

/** True when a minute-of-day falls in [from, to); `to <= from` wraps past midnight. */
export function inWindow(mod: number, from: number, to: number): boolean {
  if (from === to) return true;
  return from < to ? mod >= from && mod < to : mod >= from || mod < to;
}

/**
 * Is a weekly window active at time t? For a window that wraps past midnight, the early-morning part
 * belongs to the previous day (a Friday 22:00-02:00 window is active at 01:00 on Saturday).
 */
export function inWeeklyWindow(t: number, days: number[] | undefined, from: number, to: number): boolean {
  const mod = minuteOfDay(t);
  if (!inWindow(mod, from, to)) return false;
  if (!days) return true;
  const wraps = to <= from && from !== to;
  const day = wraps && mod < to ? (weekdayOf(t) + 6) % 7 : weekdayOf(t);
  return days.includes(day);
}

export function isOpen(hours: Hours | undefined, t: number): boolean {
  if (!hours) return true;
  return inWeeklyWindow(t, hours.days, hours.open, hours.close);
}

/** The next weekly opening after a closed arrival, including overnight hours. */
export function nextOpening(hours: Hours | undefined, arrival: number): number | undefined {
  if (!hours || isOpen(hours, arrival)) return undefined;
  for (let day = 0; day <= 7; day++) {
    const t = startOfDay(arrival) + day * MINUTES_PER_DAY + (hours.open === hours.close ? 0 : hours.open);
    if (t > arrival && isOpen(hours, t)) return t;
  }
  return undefined;
}

export function fmtHours(hours: Hours | undefined): string {
  if (!hours) return 'always open';
  const span = `${fmtClock(hours.open)}–${fmtClock(hours.close)}`;
  if (!hours.days || hours.days.length === 7) return `daily ${span}`;
  return `${hours.days.map((d) => WEEKDAYS_SHORT[d]).join(' ')} ${span}`;
}

/** The routine block that puts a character somewhere at time t (null = nowhere in particular: home). */
export function routineAt(c: Pick<Character, 'routine'>, t: number): RoutineBlock | null {
  return c.routine?.find((b) => inWeeklyWindow(t, b.days, b.from, b.to)) ?? null;
}
