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
  /** Something large hanging in it. */
  globes?: { color: string; size: number; way: number; up: number; ring?: string }[];
}

export interface Ground {
  id: Id;
  name: string;
  about: string;
  /** What its towns are built like, by the name of a world kit. */
  kit?: string;
  /** What there is to breathe outdoors. `kept` is held in under a roof or a dome. */
  air?: 'open' | 'kept' | 'thin' | 'none';
  /** Nothing to stand on past the edge of its districts. */
  adrift?: boolean;
  /** Weight, against what people are used to. */
  pull?: number;
  sky?: GroundSky;
  /** Where it lies among the others, for a chart: millions of kilometres from the middle. */
  at?: { x: number; y: number };
}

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

/** Why nobody can go out of the door of a place, or null. */
export function whyNoWayOut(world: World, place?: Id): string | null {
  const ground = groundAt(world, place);
  return ground?.adrift && ground.air === 'none' ? 'There is nothing outside to step on to, and nothing to breathe.' : null;
}

/** Weight where somebody is, against what people are used to. */
export const pullAt = (world: World, place?: Id): number => groundAt(world, place)?.pull ?? 1;
