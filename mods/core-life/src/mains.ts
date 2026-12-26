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
}

const NONE: Mains = { cuts: {}, own: {} };
export const mainsOf = (world: World): Mains => (world.flags.mains as unknown as Mains | undefined) ?? NONE;

/** The cut a district is in, or null. */
export const cutIn = (world: World, district: Id | undefined): PowerCut | null => (district && mainsOf(world).cuts[district]) || null;
/** The same for a place, unless it has power of its own. */
export function powerCutAt(world: World, place: Id): PowerCut | null {
  if ((mainsOf(world).own[place] ?? -1) > world.time) return null;
  return cutIn(world, world.places[place]?.district);
}
/** Whether what runs on electricity there runs. */
export const hasPower = (world: World, place: Id): boolean => {
  const cut = powerCutAt(world, place);
  return !cut || !!cut.gone;
};
/** Whether any light shows in its windows after dark from the mains. */
export const lightsWork = (world: World, place: Id): boolean => !powerCutAt(world, place);

export function registerMains(api: ModApi): void {
  api.event<{ cuts?: Record<Id, PowerCut>; own?: Record<Id, number> }>({
    id: 'world.mains',
    noise: true,
    reduce(world, d) {
      const was = mainsOf(world);
      world.flags.mains = { cuts: d.cuts ?? was.cuts, own: { ...was.own, ...d.own } } as never;
    },
  });
}
