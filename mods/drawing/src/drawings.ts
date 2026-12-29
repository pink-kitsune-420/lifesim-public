import { owns, type Id, type World } from '@lifesim/engine';
import { strokesFit } from './strokes';

/** Which way the wall looks. */
export type Face = 'x' | '-x' | 'z' | '-z';

/** What somebody made, before it is up. */
export interface Work {
  by: Id;
  /** Which of the drawing tools. */
  tool: Id;
  /** The place whose wall it is. Most houses in a street are nobody's in particular. */
  place?: Id;
  /** It is the sign over the door of that place, and hangs wherever that hangs: `x`, `y` and `z` are where that was. */
  sign?: true;
  /** A sign with the old name still under it. */
  name?: true;
  /** The middle of its lower edge, in street metres, with `y` above the ground there. */
  x: number;
  y: number;
  z: number;
  face: Face;
  /** Metres. */
  w: number;
  h: number;
  /** See `strokes.ts`. */
  strokes: string;
}
export interface Drawing extends Work {
  n: number;
  /** World time it was finished, or begun if there is an `until`. */
  at: number;
  /** Somebody of the town made it. Until it is `found`, `x`, `y`, `z` and `face` say nothing: the first view to come near finds room on a wall. */
  town?: true;
  found?: true;
  /** Not on the place itself but on a house near it. */
  beside?: true;
  /** World time it is done: until then it grows. */
  until?: number;
  /** "a cat". */
  what?: string;
}
/** What somebody of the town draws. */
export interface TownWork {
  by: Id;
  tool: Id;
  place: Id;
  sign?: true;
  beside?: true;
  w: number;
  h: number;
  strokes: string;
  what: string;
  at: number;
  until: number;
}
interface Drawings {
  next: number;
  list: Drawing[];
}

/** As much as a town keeps. The oldest on walls make room; signs stay. */
export const MOST = 160;
export const MOST_TEXT = 480_000;
export const WIDEST = 3.2;
export const TALLEST = 2.4;
/** Nobody reaches higher than this from the ground. */
export const REACH_M = 2.5;

export type Where = 'everywhere' | 'own' | 'nobody';
export const WHERE = 'drawing.where';
export const TROUBLE = 'drawing.trouble';

const kept = (world: World): Drawings => (world.flags.drawings as unknown as Drawings | undefined) ?? { next: 1, list: [] };
export const drawingsOf = (world: World): readonly Drawing[] => kept(world).list;
export const drawingOf = (world: World, n: number): Drawing | undefined => drawingsOf(world).find((d) => d.n === n);
/** Places whose owner wants nobody else to draw on them. */
export const closedPlaces = (world: World): readonly Id[] => (world.flags.undrawable as unknown as Id[] | undefined) ?? [];

/** Why somebody may not draw here at all, or null. That it is allowed says nothing about whether it is lawful. */
export function whyNot(world: World, who: Id, place: Id | undefined, sign = false): string | null {
  const p = place === undefined ? null : world.places[place];
  if (p === undefined || (sign && !p)) return 'There is nothing to draw on.';
  const mine = owns(p, who);
  const where = (world.options?.[WHERE] as Where | undefined) ?? 'everywhere';
  if (where === 'nobody') return 'Drawing on walls is switched off in this world.';
  if (sign && !mine) return 'The sign belongs to somebody else.';
  if (!mine && where === 'own') return 'In this world you can only draw on what is yours.';
  if (!mine && p && closedPlaces(world).includes(p.id)) return 'The owner wants nobody to draw here.';
  return null;
}

const round = (n: number) => Math.round(n * 1000) / 1000;
/** A work as it may be saved, or null. It can come from another player's computer, so nothing about it is taken on trust. */
export function fitWork(it: unknown): Work | null {
  if (!it || typeof it !== 'object') return null;
  const w = it as Record<string, unknown>;
  const words = [w.by, w.tool, w.place ?? 'none'].every((s) => typeof s === 'string' && s.length > 0 && s.length < 120);
  const numbers = [w.x, w.y, w.z, w.w, w.h].every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e6);
  if (!words || !numbers || !['x', '-x', 'z', '-z'].includes(w.face as string) || !strokesFit(w.strokes)) return null;
  const k = w as unknown as Work;
  const sign = k.sign === true;
  if (k.w < 0.2 || k.h < 0.1 || k.w > (sign ? 24 : WIDEST) || k.h > TALLEST || (!sign && (k.y < -1 || k.y + k.h > REACH_M + 0.5))) return null;
  return { by: k.by, tool: k.tool, ...(k.place ? { place: k.place } : {}), ...(sign ? { sign: true as const, ...(k.name === true ? { name: true as const } : {}) } : {}), x: round(k.x), y: round(k.y), z: round(k.z), face: k.face, w: round(k.w), h: round(k.h), strokes: k.strokes }; // prettier-ignore
}

/** The town with one more drawing in it. */
export function withWork(world: World, it: unknown): Drawings | null {
  const work = fitWork(it);
  if (!work || whyNot(world, work.by, work.place, work.sign)) return null;
  return added(world, { ...work, at: world.time });
}
/** The town with something in it that one of its own made. */
export function withTownWork(world: World, d: TownWork): Drawings | null {
  const work = fitWork({ ...d, x: 0, y: 0, z: 0, face: 'z', name: d.sign });
  if (!work?.place || !world.places[work.place] || world.characters[work.by]?.isPlayer || typeof d.what !== 'string') return null;
  if (![d.at, d.until].every(Number.isFinite) || d.at > world.time || d.until > world.time + 240) return null;
  if (closedPlaces(world).includes(work.place)) return null;
  // Nobody paints over what a player made of their own sign.
  if (work.sign && kept(world).list.some((k) => k.sign && !k.town && k.place === work.place)) return null;
  return added(world, { ...work, at: d.at, town: true, ...(d.beside ? { beside: true as const } : {}), until: d.until, what: d.what.slice(0, 60) });
}
export interface Found extends Pick<Work, 'x' | 'y' | 'z' | 'face' | 'w' | 'h'> {
  n: number;
}
/** The town with one of its own drawings at the spot a view found for it. Null when it has one, or can't be there. */
export function withFound(world: World, it: Found): Drawings | null {
  const { next, list } = kept(world);
  const d = list.find((k) => k.n === it?.n);
  if (!d?.town || d.found) return null;
  const { x, y, z, face, w, h } = it;
  const work = fitWork({ ...d, x, y, z, face, w, h });
  return work && { next, list: list.map((k) => (k === d ? { ...d, ...work, found: true as const } : k)) };
}
function added(world: World, work: Omit<Drawing, 'n'>): Drawings {
  const { next, list } = kept(world);
  const all = [...list.filter((d) => !(work.sign && d.sign && d.place === work.place)), { ...work, n: next }];
  let text = all.reduce((sum, d) => sum + d.strokes.length, 0);
  while (all.length > MOST || text > MOST_TEXT) {
    // What a player made stays longest.
    const town = all.findIndex((d) => d.town);
    const old = town >= 0 ? town : all.findIndex((d) => !d.sign);
    const [out] = all.splice(Math.max(0, old), 1);
    text -= out!.strokes.length;
  }
  return { next: next + 1, list: all };
}
export function without(world: World, ids: readonly number[]): Drawings {
  const { next, list } = kept(world);
  return { next, list: list.filter((d) => !ids.includes(d.n)) };
}
