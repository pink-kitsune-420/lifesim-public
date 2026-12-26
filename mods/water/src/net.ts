// A town's water: where it is taken from, the works that clean it, the tower that keeps it, a main under every district
// and the sewers that take it away. The plan is written into the world when a life begins, like the electricity's.

import type { Content, Id, World } from '@lifesim/engine';
import { cutIn, flowOf, type NetLine, type NetPoint } from '@lifesim/mod-core-life';

export interface WaterDef {
  id: Id;
  /** Who sends the bill and the van. */
  name: string;
  /** Districts with pipes. */
  districts: Id[];
  from: { kind: 'river' | 'springs' | 'reservoir' | 'sea' | 'recycled'; name: string };
  /** Where it is cleaned and pumped. `powered` is the district whose electricity turns the pumps; without one it runs downhill. */
  works: { name: string; powered?: Id };
  /** What it stands in, and for how many hours that lasts with the pumps stopped. */
  tower: { name: string; hours: number; /** The district it stands beside; the first one when nobody says. */ at?: Id };
  /** Where the sewers go, and whose electricity lifts it there. Without one there are none. */
  sewage?: { name: string; powered?: Id };
  /** Nothing to see out of doors: it all runs inside the walls. */
  inside?: true;
  /** Districts without pipes, where people fetch their own. */
  carried?: Id[];
  /** Where they fetch it from. */
  by?: 'well' | 'pump' | 'stream';
}

export type TroubleCause = 'worn' | 'frost' | 'storm' | 'blocked' | 'trip' | 'mended';
export interface Trouble {
  /** `main:<district>`, `trunk:<net>`, `pumps:<net>`, `sewer:<district>`, `foul:<district>`, `lateral:<placeId>`, `riser:<placeId>`. */
  id: string;
  cause: TroubleCause;
  at: number;
  until: number;
  /** Where along the streets, 0 to 1, when nobody saw exactly. */
  along: number;
  x?: number;
  z?: number;
  /** Somebody has rung up about it. */
  told?: true;
}
/** How full a tower was at a moment, and whether the pumps have been running since. */
export interface Tank {
  full: number;
  at: number;
  pumping: boolean;
}
export interface WaterState {
  nets: Record<Id, WaterDef>;
  troubles: Record<string, Trouble>;
  tanks: Record<Id, Tank>;
  /** Since when a sewage works has stood still. */
  still: Record<Id, number>;
}

const EMPTY: WaterState = { nets: {}, troubles: {}, tanks: {}, still: {} };
export const waterOf = (world: World): WaterState => (world.flags.water as unknown as WaterState | undefined) ?? EMPTY;
export const netsOf = (world: World): WaterDef[] => Object.values(waterOf(world).nets);
export const netOf = (world: World, district: Id | undefined): WaterDef | null =>
  (district && netsOf(world).find((n) => n.districts.includes(district) || n.carried?.includes(district))) || null;
export const troublesOf = (world: World): Trouble[] => Object.values(waterOf(world).troubles);

/** The pipes of a town: from the works up to the tower, and from the tower down to each district. */
export function pipesOf(net: WaterDef): NetLine[] {
  return [
    { id: `trunk:${net.id}`, a: `works:${net.id}`, b: `tower:${net.id}` },
    ...net.districts.map((d) => ({ id: `main:${d}`, a: `tower:${net.id}`, b: `town:${d}` })),
  ];
}

/** Whether the works is sending water up to the tower. */
export function pumpsRun(world: World, net: WaterDef): boolean {
  const { troubles } = waterOf(world);
  if (troubles[`pumps:${net.id}`] || troubles[`trunk:${net.id}`]) return false;
  const cut = net.works.powered ? cutIn(world, net.works.powered) : null;
  return !cut;
}
/** Hours to fill an empty tower. */
const FILLS_IN = 5;
/** How full the tower is now, 0 to 1. */
export function towerNow(world: World, net: WaterDef): number {
  const t = waterOf(world).tanks[net.id];
  if (!t) return 1;
  const hours = (world.time - t.at) / 60;
  return Math.min(1, Math.max(0, t.full + (t.pumping ? hours / FILLS_IN : -hours / net.tower.hours)));
}

/** Which districts have water in their pipes. */
export function runningTo(world: World, net: WaterDef): Record<Id, 'yes' | 'cut' | 'short'> {
  const points: NetPoint[] = [
    { id: `works:${net.id}`, gives: pumpsRun(world, net) ? net.districts.length : 0 },
    { id: `tower:${net.id}`, gives: towerNow(world, net) > 0 ? net.districts.length : 0 },
    ...net.districts.map((d) => ({ id: `town:${d}`, takes: 1 })),
  ];
  const { fed } = flowOf(points, pipesOf(net), new Set(Object.keys(waterOf(world).troubles)));
  return Object.fromEntries(net.districts.map((d) => [d, fed[`town:${d}`]!]));
}

/** What is said about dry taps: "a main has burst". */
export function whyDry(world: World, net: WaterDef, district: Id): string {
  const { troubles } = waterOf(world);
  const main = troubles[`main:${district}`];
  if (main) return main.cause === 'frost' ? 'the frost has split a main' : 'a main has burst under the street';
  if (troubles[`trunk:${net.id}`]) return `the big pipe from ${net.works.name} has burst, and ${net.tower.name} is empty`;
  if (troubles[`pumps:${net.id}`]) return `the pumps at ${net.works.name} have stopped, and ${net.tower.name} is empty`;
  return `there is no power for the pumps, and ${net.tower.name} is empty`;
}

/** The plan for a modern town nobody has written one for. */
export function usualNet(world: World): WaterDef | null {
  const kit = world.flags.worldKit;
  if (kit && kit !== 'modern' && kit !== 'cyberpunk') return null;
  const districts = Object.values(world.districts).filter((d) => !d.ground).map((d) => d.id); // prettier-ignore
  const first = districts[0];
  if (!first) return null;
  return {
    id: 'town',
    name: `${world.districts[first]!.name} Water`,
    districts,
    from: { kind: 'springs', name: 'the hill springs' },
    works: { name: 'the waterworks', powered: first },
    tower: { name: 'the water tower', hours: 10 },
    sewage: { name: 'the sewage works', powered: first },
  };
}
/** Every net there should be in this world. */
export function plannedNets(world: World, content: Content): WaterDef[] {
  const has = (d: Id) => !!world.districts[d];
  const written = (content.customRegistry<WaterDef>('water-nets')?.all() ?? []).filter((n) => [...n.districts, ...(n.carried ?? [])].some(has));
  if (written.length)
    return written.map((n) => ({ ...n, districts: n.districts.filter(has), ...(n.carried ? { carried: n.carried.filter(has) } : {}) }));
  const usual = usualNet(world);
  return usual ? [usual] : [];
}
