import type { BoardPack } from './board-rules';

/** Validate before constructing a rules definition or offering a pack for preview. */
export function parseBoard(value: unknown, where: string, errors: string[]): BoardPack | undefined {
  const issue = (field: string, message: string) => errors.push(where + '.' + field + ': ' + message);
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    issue('board', 'expected an object');
    return;
  }
  const d = value as Record<string, unknown>;
  const validText = (v: unknown, max = 240): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
  const pair = (v: unknown, max: number): v is [string, string] => Array.isArray(v) && v.length === 2 && v.every((x) => validText(x, max));
  const line = d.rules === 'line';
  const start = errors.length;
  if (d.apiVersion !== 1) issue('apiVersion', 'use version 1');
  if (!validText(d.id, 96)) issue('id', 'expected a pack-prefixed identifier');
  if (!validText(d.title, 80)) issue('title', 'supply a title up to 80 characters');
  if (!validText(d.version, 24) || !/^\d+\.\d+\.\d+$/.test(d.version)) issue('version', 'use a rules version such as 1.0.0');
  if (!line && d.rules !== 'american-checkers') issue('rules', 'choose line or american-checkers');
  if (d.display !== 'board') issue('display', 'expected board');
  if (d.input !== (line ? 'place' : 'move')) issue('input', 'use the input supported by these rules');
  if (!Array.isArray(d.venues) || !d.venues.length || !d.venues.every((x) => validText(x, 64))) issue('venues', 'provide at least one place tag');
  if (!pair(d.seats, 32)) issue('seats', 'provide two seat names');
  if (!pair(d.marks, 8)) issue('marks', 'provide two short piece marks');
  const size = d.size,
    run = d.run;
  if (typeof size !== 'number' || !Number.isInteger(size) || size < 2 || size > 8 || (!line && size !== 8))
    issue('size', 'use 2–8 squares per side, or 8 for checkers');
  if (line && (typeof run !== 'number' || !Number.isInteger(run) || run < 2 || typeof size !== 'number' || run > size))
    issue('run', 'use a line length between 2 and the board size');
  if (typeof d.minutes !== 'number' || !Number.isInteger(d.minutes) || d.minutes < 1 || d.minutes > 60) issue('minutes', 'use 1–60');
  const outcomes = d.outcomes as Record<string, unknown> | undefined;
  if (!outcomes || !['red', 'black', 'draw', 'forfeit'].every((key) => validText(outcomes[key])))
    issue('outcomes', 'provide dialogue for red, black, draw and forfeit');
  if (start === errors.length)
    return {
      apiVersion: 1,
      id: d.id,
      version: d.version,
      title: d.title,
      rules: d.rules,
      venues: d.venues,
      seats: d.seats,
      display: d.display,
      input: d.input,
      size,
      run: line ? run : 0,
      marks: d.marks,
      minutes: d.minutes,
      outcomes: d.outcomes,
    } as BoardPack;
  return undefined;
}
