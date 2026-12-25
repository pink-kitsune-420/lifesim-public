// What is on the end of the line. The game decides what bites and how it ends; a view may play the fight in between.
import type { Game, Id, World } from '@lifesim/engine';
import { worldPositionOf, weatherOver } from '@lifesim/mod-core-life';
import { BAIT, type FishKind, type Hour, type WaterKind } from './fish';

export interface Water {
  kind: WaterKind;
  /** Metres under the float. */
  depth: number;
}
/** A place with water to fish in, where its tags don't already say so. */
export interface FishingWater extends Water {
  /** The place. */
  id: Id;
}

export interface Line {
  who: Id;
  place: Id;
  /** Something has taken it and may still let go; or it is hooked and fights. */
  phase: 'bite' | 'reel';
  fish: Id;
  kg: number;
  /** When it took. */
  at: number;
  /** How much line is out: 1 when it is far off, 0 in the net. */
  out: number;
  /** How near the line is to parting, 0 to 1. */
  strain: number;
  turn: number;
}

/** Views say which water someone stands beside by an id of this kind among the things in reach: `water:lake:2.4`. */
export const waterId = (w: Water): string => `water:${w.kind}:${Math.round(w.depth * 10) / 10}`;

const BY_TAG: readonly [string, Water][] = [
  ['fish-market', { kind: 'sea', depth: 4 }],
  ['quay', { kind: 'sea', depth: 4 }],
  ['boats', { kind: 'lake', depth: 3 }],
  ['swimming', { kind: 'lake', depth: 2.5 }],
];

/** The water someone can reach with a line from where they are. */
export function waterHere(game: Game, who: Id): Water | null {
  const pos = who === game.world.playerId ? worldPositionOf(game.world) : null;
  if (pos?.room === null) {
    const id = pos.beside?.find((b) => b.startsWith('water:'));
    const [, kind, depth] = id?.split(':') ?? [];
    return kind ? { kind: kind as WaterKind, depth: Number(depth) || 1 } : null;
  }
  const place = game.world.places[game.char(who).location];
  if (!place) return null;
  const listed = game.content.customRegistry<FishingWater>('fishing-waters')?.get(place.id);
  return listed ?? BY_TAG.find(([tag]) => place.tags.includes(tag))?.[1] ?? null;
}

export function hourOf(game: Game): Hour {
  const h = (game.world.time / 60) % 24;
  return h >= 4.5 && h < 8.5 ? 'dawn' : h >= 8.5 && h < 17.5 ? 'day' : h >= 17.5 && h < 21.5 ? 'dusk' : 'night';
}

/** The line someone has a fish on, unless that is long over. */
export function lineOf(game: Game, who: Id): Line | null {
  const line = game.world.flags.fishing as unknown as Line | undefined;
  if (!line || line.who !== who || game.world.time - line.at > (line.phase === 'bite' ? 20 : 120)) return null;
  return line.place === game.char(who).location ? line : null;
}

export interface Caught {
  n: number;
  /** The heaviest, in kilograms. */
  best: number;
}
export const bookOf = (world: World, who: Id): Record<Id, Caught> =>
  (world.characters[who]?.flags.fishBook as unknown as Record<Id, Caught> | undefined) ?? {};

/** What would take a line here at this hour, and how likely each is. */
export function fishHere(game: Game, water: Water): { fish: FishKind; weight: number }[] {
  const hour = hourOf(game);
  return (game.content.customRegistry<FishKind>('fish')?.all() ?? []).flatMap((fish) => {
    const weight = fish.in.includes(water.kind) && water.depth >= fish.deep ? fish.common * fish.hours[hour] : 0;
    return weight > 0 ? [{ fish, weight }] : [];
  });
}

/** The chance that anything bites before you pull the line in. */
export function biteChance(game: Game, who: Id, water: Water): number {
  const hour = hourOf(game);
  const weather = (weatherOver(game.world) as { id?: string } | undefined)?.id;
  const good = { dawn: 0.2, dusk: 0.2, day: 0, night: -0.05 }[hour] + (weather === 'rain' ? 0.1 : weather === 'sunny' && hour === 'day' ? -0.08 : 0);
  const shallow = water.depth < 0.6 ? -0.25 : 0;
  const bait = game.has(who, BAIT) ? 0.16 : 0;
  return Math.max(0.1, Math.min(0.95, 0.56 + good + shallow + bait + game.stat(who, 'skill.fishing') * 0.0025));
}

/** How long until something happens. Known when the line goes in, so that the wait can be shown. */
export function waitFor(game: Game, who: Id): number {
  const casts = Number(game.char(who).flags.casts ?? 0);
  const n = Math.sin((game.world.seed % 9973) + casts * 78.233) * 43758.5453;
  return 10 + Math.round((n - Math.floor(n)) * 5) * 5;
}

/** What the fish is doing this turn: it runs in bursts, and more of them the harder it fights. */
export function isRunning(game: Game, line: Line): boolean {
  const fight = game.content.customRegistry<FishKind>('fish')?.get(line.fish)?.fight ?? 0.3;
  const n = Math.sin(line.at * 0.37 + line.turn * 12.9898 + line.kg * 4.1) * 43758.5453;
  return n - Math.floor(n) < 0.3 + fight * 0.35;
}

export type Pull = 'steady' | 'heave' | 'give';
/** A turn of the fight: how much line comes in or goes out, and what it does to the line. */
export function pullOn(game: Game, line: Line, how: Pull): { line: Line; end: 'landed' | 'snapped' | 'slipped' | null } {
  const fight = game.content.customRegistry<FishKind>('fish')?.get(line.fish)?.fight ?? 0.3;
  const runs = isRunning(game, line);
  const knack = 1 - game.stat(line.who, 'skill.fishing') * 0.004;
  const [out, strain] = runs
    ? { steady: [0.02, 0.22 + fight * 0.2], heave: [-0.22, 0.42 + fight * 0.35], give: [0.12, -0.32] }[how]
    : { steady: [-0.27, -0.06], heave: [-0.42, 0.16 + fight * 0.16], give: [0.05, -0.45] }[how];
  const next: Line = {
    ...line,
    turn: line.turn + 1,
    out: Math.round(Math.min(1.2, line.out + out!) * 100) / 100,
    strain: Math.round(Math.max(0, line.strain + (strain! > 0 ? strain! * knack : strain!)) * 100) / 100,
  };
  // A slack line lets a tired fish shake the hook out.
  const slack = !runs && how === 'give' && line.strain < 0.05;
  return { line: next, end: next.strain >= 1 ? 'snapped' : slack || next.out >= 1.2 ? 'slipped' : next.out <= 0 ? 'landed' : null };
}
