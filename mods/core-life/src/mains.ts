// Whether there is power somewhere. Whoever runs a grid writes down here which districts are without; homes, shops and
// every view ask here and nowhere else. In a world nobody has said anything about, everything simply works.

import type { Id, ModApi, World } from '@lifesim/engine';

export interface PowerCut {
  since: number;
  /** Why, as it reads after "The power is out: ". */
  why: string;
  /** When it is expected back. */
  until?: number;
  /** Long gone: people here get by without it, and nothing they do needs it. */
  gone?: true;
}
export interface Mains {
  /** By district. */
  cuts: Record<Id, PowerCut>;
  /** Places with some of their own, and until when. */
  own: Record<Id, number>;
  /**
   * Districts whose street lamps somebody has to light: until when they burn, which are lit before all of them are, and
   * how many there are at most.
   */
  lamps?: Record<Id, { until: number; some?: string[]; most?: number }>;
}

const NONE: Mains = { cuts: {}, own: {} };
export const mainsOf = (world: World): Mains => (world.flags.mains as unknown as Mains | undefined) ?? NONE;

/** A house nobody has laid wires in yet. */
const UNWIRED: PowerCut = { since: 0, why: 'there are no wires in the house yet' };

/** The cut a district is in, or null. */
export const cutIn = (world: World, district: Id | undefined): PowerCut | null => (district && mainsOf(world).cuts[district]) || null;
/** The same for a place, unless it has power of its own. */
export function powerCutAt(world: World, place: Id): PowerCut | null {
  if ((mainsOf(world).own[place] ?? -1) > world.time) return null;
  const p = world.places[place];
  const cut = cutIn(world, p?.district);
  return !cut && p?.tags.includes('no-wiring') ? UNWIRED : cut;
}
/** Whether what runs on electricity there runs. */
export const hasPower = (world: World, place: Id): boolean => {
  const cut = powerCutAt(world, place);
  return !cut || !!cut.gone;
};
/** Whether any light shows in its windows after dark from the mains. */
export const lightsWork = (world: World, place: Id): boolean => !powerCutAt(world, place);

/** Whether the street lamps of a district are oil or tallow, and lit by hand. */
export const lampsByHand = (world: World, district: Id): boolean => !!mainsOf(world).lamps?.[district];
/** The most street lamps a district has, or undefined where every street has its own. */
export const lampsIn = (world: World, district: Id | undefined): number | undefined =>
  district ? mainsOf(world).lamps?.[district]?.most : undefined;
/** Whether a street lamp burns after dark: any of them, or the one at a spot (see `spotId`). */
export function lampLit(world: World, district: Id, spot?: string): boolean {
  const hand = mainsOf(world).lamps?.[district];
  if (!hand) return !cutIn(world, district);
  return hand.until > world.time && (!hand.some || (!!spot && hand.some.includes(spot)));
}

export function registerMains(api: ModApi): void {
  api.event<{ cuts?: Record<Id, PowerCut>; own?: Record<Id, number>; lamps?: Mains['lamps'] }>({
    id: 'world.mains',
    noise: true,
    reduce(world, d) {
      const was = mainsOf(world);
      world.flags.mains = {
        cuts: d.cuts ?? was.cuts,
        own: { ...was.own, ...d.own },
        ...(was.lamps || d.lamps ? { lamps: { ...was.lamps, ...d.lamps } } : {}),
      } as never;
    },
  });
}
