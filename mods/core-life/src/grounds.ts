// Grounds: pieces of land that aren't joined to each other. A town has one, and nobody has to say so. A world with a
// station and a planet has several: you can walk about on each, and no road leads from one to the next. Districts say
// which one they are on (`District.ground`); what a ground is like is saved with the world, like its districts.

import type { Id, Place, World } from '@lifesim/engine';

export interface GroundSky {
  /** Colours at noon, overhead and low down. Without them it is the sky everybody knows. */
  top?: string;
  low?: string;
  /** How much the sun and the weather change it: 0 in space, 1 under an ordinary sky. */
  day?: number;
  /** How bright it is where the sun never moves, 0 to 1. */
  light?: number;
  /** Something large hanging in it. */
  globes?: { color: string; size: number; way: number; up: number; ring?: string }[];
}

/** What grows, stands and lives on a ground that isn't like Earth. Anything left out is as it is on Oriel. */
export interface GroundLand {
  /** What colour the grass is, or whatever lies there instead. */
  grass?: string;
  leaves?: readonly string[];
  stem?: string;
  /** Leaves of the other sort. */
  copper?: string;
  /** Things that shine by themselves. */
  lights?: readonly string[];
  /** The shape of what stands where trees would: shelves of leaf, caps on stalks, crystals, or nothing. */
  grows?: 'shelves' | 'caps' | 'none' | 'crystals';
  /** How people build: a drum under a leaf, a coil of shells, pressurized domes, or arcane spires. */
  builds?: 'drums' | 'shells' | 'domes' | 'spires';
  /** Impact craters scattered across barren planetary/lunar surfaces. */
  craters?: boolean;
  walls?: readonly string[];
  /** Small wild creatures, by the names the views know: flitter, skitter, drift, dustwing, shellback. */
  wild?: readonly string[];
}

/** A sun. `mass` is against ours. */
export interface Star {
  name: string;
  mass: number;
  color?: string;
}
/** How a ground goes round: a planet round its star, or a station round a planet. */
export interface Orbit {
  /** The star, or the id of the ground that is the planet. */
  around: Id | Star;
  /** From the middle of one to the middle of the other, in kilometres. */
  far: number;
  /** Where on its way round it is when a life begins, 0 to 1. */
  turn?: number;
}

export interface Ground {
  id: Id;
  name: string;
  about: string;
  /** What its towns are built like, by the name of a world kit. */
  kit?: string;
  /** What there is to breathe outdoors. `kept` is held in under a roof or a dome. */
  air?: 'open' | 'kept' | 'thin' | 'none';
  /** Kinds of body, by species id, that were made for its air and need no help with it. */
  natives?: readonly string[];
  land?: GroundLand;
  /** Nothing to stand on past the edge of its districts. */
  adrift?: boolean;
  /** Weight, against what people are used to. */
  pull?: number;
  sky?: GroundSky;
  /** Where it lies among the others, for a chart: millions of kilometres from the middle. */
  at?: { x: number; y: number };
  /** How it really moves. With this on every ground there are ports on, ships can fly by orbital mechanics. */
  orbit?: Orbit;
  /** Kilometres from its middle to its surface. */
  size?: number;
  /** What it looks like from a long way off. */
  seen?: { color: string; ring?: string };
}

/** The condition of somebody asleep in the cold on a long flight: nothing in them runs down. */
export const COLD_SLEEP = 'cold-sleep';

/** The world flag they are kept in. A setting sets it when a life begins. */
export const GROUNDS = 'grounds';

export const groundsOf = (world: World): Record<Id, Ground> => (world.flags[GROUNDS] as unknown as Record<Id, Ground> | undefined) ?? {};

/** The ground a district is on; null in a world that is all one piece. */
export function groundOfDistrict(world: World, district: Id | undefined): Ground | null {
  const id = district ? world.districts[district]?.ground : undefined;
  return id ? (groundsOf(world)[id] ?? null) : null;
}

/** The ground a place is on, or the one the player is on. */
export const groundAt = (world: World, place: Id | undefined = world.characters[world.playerId]?.location): Ground | null =>
  groundOfDistrict(world, place ? world.places[place]?.district : undefined);

/** Whether there is a way from one to the other without leaving the ground. */
export const joined = (world: World, a: Place, b: Place): boolean => world.districts[a.district]?.ground === world.districts[b.district]?.ground;

/** Whatever a weather mod says it is like out, for the ground the player is on. There is none on a station or between planets. */
export const weatherOver = (world: World): { id?: string; label?: string; line?: string } | undefined =>
  groundAt(world)?.adrift ? undefined : (world.flags.weather as { id?: string; label?: string; line?: string } | undefined);

/** Whether it is blowing hard enough to bring branches down: a storm is rain or snow with more behind it. */
export const isStormy = (world: World): boolean => !!(weatherOver(world) as { storm?: boolean } | undefined)?.storm;

/** Whether snow is lying where the player is. */
export const snowOn = (world: World): boolean => !groundAt(world) && !!(world.flags.weather as { lying?: boolean } | undefined)?.lying;

/** Weight where somebody is, against what people are used to. */
export const pullAt = (world: World, place?: Id): number => groundAt(world, place)?.pull ?? 1;
