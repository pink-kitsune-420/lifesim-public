// A town's electricity: stations that make it, high lines that carry it to a substation in each district, and the
// lines in the streets from there. The plan is written into the world when a life begins (or the first time an older one
// is opened), so that the lines everybody sees and the lines the power runs through are the same ones.

import type { Content, Id, World } from '@lifesim/engine';
import { flowOf, type Flow, type NetLine, type NetPoint } from '@lifesim/mod-core-life';
import { chance, drawnAt, STATIONS, type StationKind } from './stations';

export interface StationDef {
  id: Id;
  /** From the `power-stations` registry. */
  kind: string;
  name: string;
  /** Megawatts it was built for. */
  mw: number;
  /** The district its line runs to; otherwise they take turns. */
  to?: Id;
  /** How many map tiles from town it stands, about. */
  far?: number;
}
export interface GridDef {
  id: Id;
  /** Who sends the bill and the van. */
  name: string;
  /** In the order the high lines join them up. */
  districts: Id[];
  stations: StationDef[];
  /** A line from somewhere else altogether. */
  tie?: { name: string; mw: number };
  /** Districts whose streets have cables under them rather than wires over them. */
  buried?: Id[];
  /** Megawatts a district draws at its busiest. */
  each?: number;
  /** Nothing to see out of doors: it all runs inside the walls. */
  inside?: true;
  /** It stopped long ago, and nobody sends a van. The districts listed run again. */
  dead?: { back: Id[] };
}

export type FaultCause = 'storm' | 'tree' | 'worn' | 'trip';
export interface Fault {
  /** The line, substation or station that is out: `high:a|b`, `from:<station>`, `tie:<grid>`, `mains:<district>`, `<station>`. */
  id: string;
  cause: FaultCause;
  at: number;
  /** When it will have been put right. */
  until: number;
  /** Where along the line, 0 to 1, when nobody saw exactly. */
  along: number;
  x?: number;
  z?: number;
  by?: Id;
  /** Somebody has rung up about it. */
  told?: true;
}
export interface PowerState {
  grids: Record<Id, GridDef>;
  faults: Record<string, Fault>;
}

const EMPTY: PowerState = { grids: {}, faults: {} };
export const powerOf = (world: World): PowerState => (world.flags.power as unknown as PowerState | undefined) ?? EMPTY;
export const gridsOf = (world: World): GridDef[] => Object.values(powerOf(world).grids);
export const gridOf = (world: World, district: Id | undefined): GridDef | null =>
  (district && gridsOf(world).find((g) => g.districts.includes(district))) || null;
export const faultsOf = (world: World): Fault[] => Object.values(powerOf(world).faults);

/** The district a station's line comes in at. */
export const comesInAt = (grid: GridDef, station: StationDef): Id =>
  station.to && grid.districts.includes(station.to) ? station.to : grid.districts[grid.stations.indexOf(station) % grid.districts.length]!;

/** The lines of a grid, each with what stands at its ends. */
export function linesOf(grid: GridDef): (NetLine & { what: 'high' | 'from' | 'tie' | 'mains' })[] {
  const d = grid.districts;
  // A ring, so that one broken line leaves nobody in the dark.
  const ring = d.length > 2 ? d.map((a, i) => [a, d[(i + 1) % d.length]!] as const) : d.length === 2 ? [[d[0]!, d[1]!] as const] : [];
  return [
    ...ring.map(([a, b]) => ({ id: `high:${a}|${b}`, a: `sub:${a}`, b: `sub:${b}`, what: 'high' as const })),
    ...grid.stations.map((s) => ({ id: `from:${s.id}`, a: s.id, b: `sub:${comesInAt(grid, s)}`, what: 'from' as const })),
    ...(grid.tie ? [{ id: `tie:${grid.id}`, a: `far:${grid.id}`, b: `sub:${d[0]!}`, what: 'tie' as const }] : []),
    ...d.map((a) => ({ id: `mains:${a}`, a: `sub:${a}`, b: `town:${a}`, what: 'mains' as const })),
  ];
}

const kindOf = (id: string, kinds?: readonly StationKind[]) => (kinds ?? STATIONS).find((k) => k.id === id);
/** What a station can give now, in megawatts. */
export const outputOf = (world: World, s: StationDef, kinds?: readonly StationKind[]): number =>
  Math.max(0, Math.round(s.mw * (kindOf(s.kind, kinds)?.gives(world, s.id) ?? 0) * 10) / 10);

/** Who has power at this moment, and which station it comes from. */
export function flowNow(world: World, grid: GridDef, kinds?: readonly StationKind[]): Flow {
  const broken = new Set(Object.keys(powerOf(world).faults));
  const back = grid.dead?.back;
  const sources: (NetPoint & { first: number })[] = [
    ...grid.stations.map((s) => ({ id: s.id, gives: back ? 0 : outputOf(world, s, kinds), first: kindOf(s.kind, kinds)?.first ? 0 : 1 })),
    ...(grid.tie ? [{ id: `far:${grid.id}`, gives: back ? 0 : grid.tie.mw, first: 2 }] : []),
  ].sort((a, b) => a.first - b.first);
  const draw = Math.round((grid.each ?? 10) * drawnAt(world) * 10) / 10;
  const turn = Math.floor(world.time / 120);
  const points: NetPoint[] = [
    ...sources,
    ...grid.districts.map((d) => ({ id: `sub:${d}` })),
    // When there isn't enough they take turns, two hours at a time; whoever has the hospital comes last.
    ...grid.districts.map((d, i) => ({
      id: `town:${d}`,
      takes: draw,
      matters: hasHospital(world, d) ? 100 : (i + turn) % grid.districts.length,
    })),
  ];
  const flow = flowOf(points, linesOf(grid), broken);
  for (const d of back ?? []) flow.fed[`town:${d}`] = 'yes';
  return flow;
}
const hasHospital = (world: World, district: Id): boolean =>
  Object.values(world.places).some((p) => p.district === district && p.tags.includes('hospital'));

/** What is said about a cut: "a line is down". */
export function whyOut(world: World, grid: GridDef, district: Id, fed: 'cut' | 'short'): string {
  if (fed === 'short') return 'there isn’t enough to go round, and the districts are taking turns';
  const mains = powerOf(world).faults[`mains:${district}`];
  if (mains) return { storm: 'the storm brought a line down', tree: 'a tree came down on a line', worn: 'something under the street gave out', trip: 'a fuse the size of a loaf has gone' }[mains.cause]; // prettier-ignore
  return 'the lines into the district are down';
}

/** The plan for a modern town nobody has written one for. */
export function usualGrid(world: World): GridDef | null {
  const kit = world.flags.worldKit;
  if (kit && kit !== 'modern' && kit !== 'cyberpunk') return null;
  const districts = Object.values(world.districts).filter((d) => !d.ground);
  if (!districts.length) return null;
  const first = districts[0]!;
  return {
    id: 'town',
    name: `${first.name} Electricity`,
    districts: districts.map((d) => d.id),
    stations: [
      { id: 'town.wind', kind: 'wind', name: 'The wind farm', mw: 8 },
      { id: 'town.solar', kind: 'solar', name: 'The solar field', mw: 6 },
    ],
    tie: { name: 'the national grid', mw: 11 * districts.length },
  };
}
/** Every grid there should be in this world. */
export function plannedGrids(world: World, content: Content): GridDef[] {
  const written = (content.customRegistry<GridDef>('power-grids')?.all() ?? []).filter((g) => g.districts.some((d) => world.districts[d]));
  if (written.length) return written.map((g) => ({ ...g, districts: g.districts.filter((d) => world.districts[d]) }));
  const usual = usualGrid(world);
  return usual ? [usual] : [];
}

/** Hours until somebody has put it right. */
export function hoursFor(world: World, id: string, cause: FaultCause): number {
  const spread = 0.7 + 0.6 * chance(`${world.seed}|${world.time}|${id}`);
  const usual = id.startsWith('mains:') ? 3.5 : /^(high|from|tie):/.test(id) ? 7 : 12;
  return Math.max(1, Math.round(usual * spread * (cause === 'storm' ? 1.6 : 1)));
}
