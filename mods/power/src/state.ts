// Keeping the power on, and what happens when it goes. Every change is an event; who is without is worked out from the
// plan, the weather and what is broken, and written down for everything else to read (`mainsOf` in core-life).

import { MINUTES_PER_DAY, type Game, type Id, type ModApi } from '@lifesim/engine';
import { diceFor, isStormy, mainsOf, type Mains, type PowerCut } from '@lifesim/mod-core-life';
import {
  faultsOf,
  flowNow,
  gridOf,
  gridsOf,
  hoursFor,
  linesOf,
  plannedGrids,
  powerOf,
  whyOut,
  type Fault,
  type FaultCause,
  type GridDef,
  type PowerState,
} from './grid';
import { STATIONS, sunOver, type StationKind } from './stations';
import { telecomEraOf } from './telecom';

export const CUTS = 'power.cuts';
export type HowOften = 'never' | 'some' | 'often';
export const howOften = (game: Game): HowOften => (game.option<string>(CUTS) as HowOften) ?? 'some';
const kindsOf = (game: Game): readonly StationKind[] => game.content.customRegistry<StationKind>('power-stations')?.all() ?? STATIONS;

type Change =
  { grids: Record<Id, GridDef> } | { fault: Fault } | { mended: string[] } | { told: string[]; sooner: number } | { stored: Record<Id, Stored> };
/** How much of a home battery has been used up, in minutes, and when that was so. */
interface Stored {
  used: number;
  at: number;
}
const storedIn = (game: Game): Record<Id, Stored> => (powerOf(game.world) as PowerState & { stored?: Record<Id, Stored> }).stored ?? {};

export function registerPowerState(api: ModApi): void {
  api.event<Change>({
    id: 'power.change',
    noise: true,
    reduce(world, d) {
      const was = powerOf(world) as PowerState & { stored?: Record<Id, Stored> };
      const faults = { ...was.faults };
      if ('fault' in d) faults[d.fault.id] = d.fault;
      if ('mended' in d) for (const id of d.mended) delete faults[id];
      if ('told' in d)
        for (const id of d.told) {
          const f = faults[id];
          if (f) faults[id] = { ...f, told: true, until: world.time + Math.round((f.until - world.time) * d.sooner) };
        }
      world.flags.power = {
        ...was,
        faults,
        ...('grids' in d ? { grids: d.grids } : {}),
        ...('stored' in d ? { stored: { ...was.stored, ...d.stored } } : {}),
      } as never;
    },
  });
}

/** Write the plan down, if this world has none yet. */
export function layGrids(game: Game): void {
  if (game.world.flags.power) return;
  const all = plannedGrids(game.world, game.content);
  if (all.length) game.emit('power.change', { grids: Object.fromEntries(all.map((g) => [g.id, g])) });
  // One that stopped long ago is off from the first moment.
  if (all.some((g) => g.dead)) settle(game);
}

/** Something on the grid stops working until somebody has been to see to it. */
export function breakLine(game: Game, id: string, cause: FaultCause, at: { x?: number; z?: number; by?: Id; hours?: number } = {}): Fault {
  const { hours, ...rest } = at;
  const { time } = game.world;
  const durationH = hours ?? hoursFor(game.world, id, cause);
  const fault: Fault = {
    id,
    cause,
    at: time,
    until: time + Math.round(durationH * 60),
    along: Math.round(diceFor(game, `along|${id}`).next() * 100) / 100,
    ...rest,
  };
  game.emit('power.change', { fault });
  // A storm or fallen tree taking down a street pole also severs the lower-rack cable line in modern ages.
  if (id.startsWith('mains:') && (cause === 'storm' || cause === 'tree') && telecomEraOf(game.world) === 'cable') {
    const district = id.slice('mains:'.length);
    const cableId = `cable:${district}`;
    if (!powerOf(game.world).faults[cableId]) {
      game.emit('power.change', {
        fault: {
          id: cableId,
          cause,
          at: time,
          until: time + Math.round(durationH * 60),
          along: fault.along,
          ...rest,
        },
      });
    }
  }
  settle(game);
  return fault;
}
export function mendLines(game: Game, ids: string[]): void {
  if (ids.length) game.emit('power.change', { mended: ids });
  settle(game);
}

const furniture = (game: Game) => (game.world.flags.furniture as Record<Id, string[]> | undefined) ?? {};
const BATTERY_MINUTES = 8 * 60;
/** Homes with something of their own carry on for as long as it lasts. */
function ownPower(game: Game, cuts: Record<Id, PowerCut>): void {
  const { world } = game;
  const own: Mains['own'] = {};
  const stored: Record<Id, Stored> = {};
  const now = world.time;
  const next = now + 30;
  const has = mainsOf(world).own;
  for (const p of Object.values(world.places)) {
    if (!cuts[p.district] || cuts[p.district]!.gone || (has[p.id] ?? -1) >= next) continue;
    if (p.tags.includes('hospital')) own[p.id] = now + MINUTES_PER_DAY;
    const things = furniture(game)[p.id];
    if (!things?.length) continue;
    if (things.includes('home-solar') && sunOver(world) > 0.12) own[p.id] = next;
    else if (things.includes('home-battery')) {
      // It fills up again while the street has power.
      const was = storedIn(game)[p.id];
      const used = was ? Math.max(0, was.used - Math.max(0, cuts[p.district]!.since - was.at) * 1.3) : 0;
      if (used >= BATTERY_MINUTES) continue;
      stored[p.id] = { used: used + 15, at: now };
      own[p.id] = now + 16;
    }
  }
  if (Object.keys(stored).length) game.emit('power.change', { stored });
  if (Object.keys(own).length) game.emit('world.mains', { own });
}

/** Work out who has power now, and write it down if that has changed. */
export function settle(game: Game): void {
  const { world } = game;
  const mains = mainsOf(world);
  const was = mains.cuts;
  const wasCable = mains.cableCuts ?? {};
  const wasTelegraph = mains.telegraphCuts ?? {};
  const cuts: Record<Id, PowerCut> = {};
  const cableCuts: Record<Id, PowerCut> = {};
  const telegraphCuts: Record<Id, PowerCut> = {};
  const era = telecomEraOf(world);
  const allFaults = powerOf(world).faults;
  const whyFault = (f: Fault): string =>
    f.cause === 'storm' ? 'a storm brought a line down' : f.cause === 'tree' ? 'a fallen tree severed the line' : 'a cable fault in the street';
  for (const grid of gridsOf(world)) {
    if (grid.dead) {
      for (const d of grid.districts)
        if (!grid.dead.back.includes(d)) {
          cuts[d] = was[d] ?? { since: world.time, why: 'nobody has made any for a long time', gone: true };
          if (era === 'cable')
            cableCuts[d] = wasCable[d] ?? { since: world.time, why: 'nobody has maintained the lines for a long time', gone: true };
        }
      continue;
    }
    const { fed } = flowNow(world, grid, kindsOf(game));
    for (const d of grid.districts) {
      const how = fed[`town:${d}`];
      if (how && how !== 'yes' && !(how === 'short' && howOften(game) === 'never')) {
        const until = allFaults[`mains:${d}`]?.until ?? (how === 'cut' ? firstBack(game, grid) : undefined);
        cuts[d] = { since: was[d]?.since ?? world.time, why: whyOut(world, grid, d, how), ...(until === undefined ? {} : { until }) };
      }
      if (era === 'cable') {
        const cf = allFaults[`cable:${d}`];
        if (cf) {
          cableCuts[d] = { since: wasCable[d]?.since ?? cf.at, why: whyFault(cf), until: cf.until };
        }
      }
    }
  }
  if (era === 'telegraph') {
    for (const d of Object.keys(world.districts)) {
      const tf = allFaults[`telegraph:${d}`];
      if (tf) telegraphCuts[d] = { since: wasTelegraph[d]?.since ?? tf.at, why: whyFault(tf), until: tf.until };
    }
  }
  const cutsChanged = JSON.stringify(cuts) !== JSON.stringify(was);
  const cableChanged = JSON.stringify(cableCuts) !== JSON.stringify(wasCable);
  const telegraphChanged = JSON.stringify(telegraphCuts) !== JSON.stringify(wasTelegraph);
  if (cutsChanged || cableChanged || telegraphChanged) {
    game.emit('world.mains', {
      cuts,
      ...(era === 'cable' || Object.keys(wasCable).length ? { cableCuts } : {}),
      ...(era === 'telegraph' || Object.keys(wasTelegraph).length ? { telegraphCuts } : {}),
    });
  }
  if (Object.keys(cuts).length) ownPower(game, cuts);
}
const firstBack = (game: Game, grid: GridDef): number | undefined => {
  const ids = new Set(linesOf(grid).map((l) => l.id));
  const due = faultsOf(game.world).filter((f) => ids.has(f.id));
  return due.length ? Math.min(...due.map((f) => f.until)) : undefined;
};

const OFTEN: Record<HowOften, number> = { never: 0, some: 1, often: 3.5 };
/** What wears out, trips or blows down in an hour. */
function trouble(game: Game): void {
  const much = OFTEN[howOften(game)];
  if (!much) return;
  const { world } = game;
  const storm = isStormy(world);
  const era = telecomEraOf(world);
  for (const grid of gridsOf(world)) {
    if (grid.dead) continue;
    const dice = diceFor(game, `power|${grid.id}`);
    for (const l of linesOf(grid)) {
      const roll = dice.next();
      if (powerOf(world).faults[l.id]) continue;
      const buried = grid.inside || (l.what === 'mains' && grid.buried?.includes(l.a.slice(4)));
      const blown = storm && !buried ? (l.what === 'mains' ? 0.035 : 0.008) : 0;
      const worn = l.what === 'mains' ? 0.0011 : 0.0003;
      if (roll < (blown + worn) * much) breakLine(game, l.id, roll < blown * much ? 'storm' : 'worn');
      // Independent cable/fibre line fault on overhead streets in modern ages.
      if (era === 'cable' && l.what === 'mains' && !buried) {
        const d = l.a.slice(4);
        const cableId = `cable:${d}`;
        if (!powerOf(world).faults[cableId]) {
          const cRoll = dice.next();
          const cBlown = storm ? 0.015 : 0;
          const cWorn = 0.0008;
          if (cRoll < (cBlown + cWorn) * much) breakLine(game, cableId, cRoll < cBlown * much ? 'storm' : 'worn');
        }
      }
    }
    for (const s of grid.stations) {
      if (dice.next() >= 0.0009 * much || powerOf(world).faults[s.id]) continue;
      breakLine(game, s.id, 'trip', { hours: kindsOf(game).find((k) => k.id === s.kind)?.restart ?? 6 });
    }
  }
  if (era === 'telegraph') {
    const dice = diceFor(game, 'telegraph');
    for (const d of Object.keys(world.districts)) {
      const tid = `telegraph:${d}`;
      if (powerOf(world).faults[tid]) continue;
      const roll = dice.next();
      const blown = storm ? 0.025 : 0;
      const worn = 0.0009;
      if (roll < (blown + worn) * much) breakLine(game, tid, roll < blown * much ? 'storm' : 'worn');
    }
  }
}

export function runPower(game: Game): void {
  layGrids(game);
  const { world } = game;
  if (!gridsOf(world).length) return;
  const done = faultsOf(world).filter((f) => f.until <= world.time);
  if (done.length) game.emit('power.change', { mended: done.map((f) => f.id) });
  if (world.time % 60 === 0) trouble(game);
  settle(game);
}

/** The faults that leave a district without, those nobody has rung up about yet. */
export function unreported(game: Game, district: Id): Fault[] {
  const grid = gridOf(game.world, district);
  if (!grid || grid.dead) return [];
  const ids = new Set([`mains:${district}`, ...linesOf(grid).flatMap((l) => (l.what === 'mains' ? [] : [l.id]))]);
  return faultsOf(game.world).filter((f) => ids.has(f.id) && !f.told);
}
