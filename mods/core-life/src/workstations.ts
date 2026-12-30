// Modular workshops/factories (`workstations`), utility-wired plants (`world.flags.plants`),
// and era-scaled logistics (`world.flags.logistics`).
// Untouched worlds omit both flags completely (zero memory & save overhead).
// Pure deterministic batch runner shared by active-bubble and macro settlement ticks — zero `game.rng` mutation.

import type { Game, Id, ModApi, World } from '@lifesim/engine';
import { gasOf } from './gas';
import { hasPower } from './mains';
import { economyRealismOf, processById, runProcessBatch, type ProcessUtilityDraw } from './processes';
import { dryAt } from './taps';
import { trackAgeIdOf } from './timelines';
import { inferWorldEraFamily } from './world-profile';
import { WORLD_VERBS_REGISTRY, type WorldVerbDef } from './world-verbs';

export const WORKSTATIONS_REGISTRY = 'workstations';
export const PLANTS_FLAG = 'plants';
export const LOGISTICS_FLAG = 'logistics';

export type LogisticsTier = 'hand-basket' | 'cart-wagon' | 'lorry-rail' | 'pipe-conveyor-bot';

export interface WorkstationDef {
  id: Id;
  label: string;
  tags: readonly string[];
  footprint: { w: number; d: number };
  utilities: ProcessUtilityDraw;
  queueCapacity: number;
  throughputMult: number;
  cost: number;
  eraTags?: readonly string[];
}

export interface QueuedProcess {
  processId: Id;
  batches: number;
  progressMin: number;
}

export interface InstalledStation {
  uid: string;
  defId: Id;
  installedAt: number;
  queue: QueuedProcess[];
}

export interface ModularPlantState {
  id: string;
  name: string;
  placeId: Id;
  districtId: Id;
  ownerId?: Id;
  stations: InstalledStation[];
  stock: Record<Id, number>;
  ventInstalled: boolean;
  lastTickAt: number;
}

export interface LogisticsSpec {
  tier: LogisticsTier;
  label: string;
  capacityUnits: number;
  speedKmh: number;
  minutesPerRun: number;
}

export interface FreightDispatchRecord {
  id: string;
  fromPlantId: string;
  toPlaceId: Id;
  itemId: Id;
  qty: number;
  tier: LogisticsTier;
  dispatchedAt: number;
  arrivesAt: number;
  delivered?: boolean;
}

export const CORE_WORKSTATIONS: readonly WorkstationDef[] = [
  {
    id: 'ws.sawpit',
    label: 'Sawpit / Sawmill',
    tags: ['sawmill'],
    footprint: { w: 3, d: 2 },
    utilities: {},
    queueCapacity: 4,
    throughputMult: 1,
    cost: 180,
  },
  {
    id: 'ws.kiln',
    label: 'Brick & Glass Kiln',
    tags: ['kiln'],
    footprint: { w: 2.5, d: 2.5 },
    utilities: { fuel: true, vent: true },
    queueCapacity: 4,
    throughputMult: 1,
    cost: 240,
  },
  {
    id: 'ws.smelter',
    label: 'Smelter Furnace',
    tags: ['smelter'],
    footprint: { w: 3, d: 3 },
    utilities: { power: true, fuel: true, vent: true },
    queueCapacity: 6,
    throughputMult: 1.1,
    cost: 420,
  },
  {
    id: 'ws.anvil',
    label: 'Forge & Anvil',
    tags: ['anvil', 'bench'],
    footprint: { w: 2, d: 2 },
    utilities: { fuel: true },
    queueCapacity: 4,
    throughputMult: 1,
    cost: 160,
  },
  {
    id: 'ws.mill',
    label: 'Grinding Mill',
    tags: ['mill'],
    footprint: { w: 3, d: 3 },
    utilities: { power: true },
    queueCapacity: 5,
    throughputMult: 1.1,
    cost: 320,
  },
  {
    id: 'ws.loom',
    label: 'Weaving Loom',
    tags: ['loom'],
    footprint: { w: 2.5, d: 2 },
    utilities: {},
    queueCapacity: 4,
    throughputMult: 1,
    cost: 150,
  },
  {
    id: 'ws.lathe',
    label: 'Machining Lathe',
    tags: ['lathe', 'bench'],
    footprint: { w: 2.5, d: 1.5 },
    utilities: { power: true },
    queueCapacity: 6,
    throughputMult: 1.25,
    cost: 480,
    eraTags: ['industrial', 'modern', 'scifi'],
  },
  {
    id: 'ws.refinery',
    label: 'Refinery Still',
    tags: ['refinery'],
    footprint: { w: 4, d: 3 },
    utilities: { power: true, water: true, fuel: true, vent: true },
    queueCapacity: 8,
    throughputMult: 1.2,
    cost: 680,
    eraTags: ['industrial', 'modern', 'scifi'],
  },
  {
    id: 'ws.assembly-bench',
    label: 'Assembly Bench',
    tags: ['bench'],
    footprint: { w: 2.5, d: 1.5 },
    utilities: {},
    queueCapacity: 6,
    throughputMult: 1,
    cost: 140,
  },
  {
    id: 'ws.storage-rack',
    label: 'Storage Rack',
    tags: ['storage'],
    footprint: { w: 2, d: 1 },
    utilities: {},
    queueCapacity: 0,
    throughputMult: 1,
    cost: 90,
  },
];

const EMPTY_PLANTS: Record<string, ModularPlantState> = {};

export function workstationsOf(game: Game, opts?: { era?: string }): WorkstationDef[] {
  const all = [...(game.content.customRegistry<WorkstationDef>(WORKSTATIONS_REGISTRY)?.all() ?? [])];
  if (opts?.era === 'all') return all;
  const era = opts?.era ?? inferWorldEraFamily(game.world);
  return all.filter((w) => !w.eraTags?.length || w.eraTags.includes(era));
}

export function workstationOf(game: Game, id: Id): WorkstationDef | undefined {
  return game.content.customRegistry<WorkstationDef>(WORKSTATIONS_REGISTRY)?.get(id);
}

/** Era-scaled logistics tier derived deterministically from world era family and transport tech track. */
export function logisticsForWorld(world: World, districtId?: Id): LogisticsSpec {
  const age = trackAgeIdOf(world, 'transport');
  const era = inferWorldEraFamily(world, districtId);
  if (age === 'automated' || age === 'starfaring' || era === 'scifi') {
    return { tier: 'pipe-conveyor-bot', label: 'Pipes, Conveyors & Automated Haulers', capacityUnits: 400, speedKmh: 90, minutesPerRun: 15 };
  }
  if (age === 'primitive') {
    return { tier: 'hand-basket', label: 'Hand & Basket', capacityUnits: 12, speedKmh: 5, minutesPerRun: 90 };
  }
  if (era === 'medieval' || era === 'arcane') {
    return { tier: 'cart-wagon', label: 'Handcart & Ox Wagon', capacityUnits: 48, speedKmh: 12, minutesPerRun: 60 };
  }
  return { tier: 'lorry-rail', label: 'Lorry & Rail Freight', capacityUnits: 180, speedKmh: 48, minutesPerRun: 30 };
}

export function workshopPlantsOf(world: World): Record<string, ModularPlantState> {
  const raw = world.flags[PLANTS_FLAG];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return EMPTY_PLANTS;
  return raw as unknown as Record<string, ModularPlantState>;
}

export function workshopPlantOf(world: World, plantId: string): ModularPlantState | undefined {
  return workshopPlantsOf(world)[plantId];
}

export function dispatchesOf(world: World): FreightDispatchRecord[] {
  const raw = world.flags[LOGISTICS_FLAG];
  return Array.isArray(raw) ? (raw as unknown as FreightDispatchRecord[]) : [];
}

export function plantUtilityStatus(
  game: Game,
  plant: ModularPlantState,
): { power: boolean; water: boolean; fuel: boolean; vent: boolean; issues: string[] } {
  const power = hasPower(game.world, plant.placeId);
  const water = !dryAt(game.world, plant.placeId);
  const fuel = !gasOf(game.world).cuts[plant.districtId] || (plant.stock['coal-seam'] ?? 0) > 0;
  const vent = plant.ventInstalled;
  const issues: string[] = [];
  if (!power) issues.push('No power');
  if (!water) issues.push('Water dry');
  if (!fuel) issues.push('No fuel/gas');
  if (!vent) issues.push('No vent');
  return { power, water, fuel, vent, issues };
}

export function installWorkstation(
  game: Game,
  opts: { plantId: string; placeId: Id; name?: string; defId: Id; ownerId?: Id; ventInstalled?: boolean; seedStock?: Record<Id, number> },
): { ok: boolean; reason?: string; stationUid?: string } {
  const def = workstationOf(game, opts.defId);
  if (!def) return { ok: false, reason: `Unknown workstation "${opts.defId}".` };
  const place = game.world.places[opts.placeId];
  if (!place) return { ok: false, reason: `Unknown place "${opts.placeId}".` };
  const existing = workshopPlantOf(game.world, opts.plantId);
  const idx = (existing?.stations.length ?? 0) + 1;
  const stationUid = `${opts.plantId}:${def.id}:${idx}`;
  game.emit('world.plant.install', {
    plantId: opts.plantId,
    name: opts.name ?? `${place.name} Workshop`,
    placeId: opts.placeId,
    districtId: place.district,
    ownerId: opts.ownerId,
    ventInstalled: opts.ventInstalled ?? true,
    stationUid,
    defId: def.id,
    seedStock: opts.seedStock,
  });
  return { ok: true, stationUid };
}

export function queuePlantProcess(game: Game, plantId: string, stationUid: string, processId: Id, batches = 1): { ok: boolean; reason?: string } {
  const plant = workshopPlantOf(game.world, plantId);
  if (!plant) return { ok: false, reason: 'Plant not found.' };
  const st = plant.stations.find((s) => s.uid === stationUid);
  if (!st) return { ok: false, reason: 'Workstation not found.' };
  const def = workstationOf(game, st.defId);
  const proc = processById(game, processId);
  if (!def || !proc) return { ok: false, reason: 'Unknown station or process.' };
  if (st.queue.length >= Math.max(1, def.queueCapacity)) return { ok: false, reason: 'Workstation queue is full.' };
  game.emit('world.plant.queue', { plantId, stationUid, processId, batches: Math.max(1, Math.trunc(batches)) });
  return { ok: true };
}

export function transferPlantStock(game: Game, plantId: string, itemId: Id, delta: number, actorId?: Id): boolean {
  if (!workshopPlantOf(game.world, plantId) || delta === 0) return false;
  game.emit('world.plant.stock', { plantId, itemId, delta: Math.trunc(delta) });
  if (actorId && game.world.characters[actorId]) game.give(actorId, itemId, -Math.trunc(delta));
  return true;
}

export function dispatchPlantFreight(
  game: Game,
  opts: { fromPlantId: string; toPlaceId: Id; itemId: Id; qty: number; actorId?: Id },
): { ok: boolean; reason?: string; dispatch?: FreightDispatchRecord } {
  const plant = workshopPlantOf(game.world, opts.fromPlantId);
  if (!plant) return { ok: false, reason: 'Source plant not found.' };
  if (!game.world.places[opts.toPlaceId]) return { ok: false, reason: 'Destination place not found.' };
  const spec = logisticsForWorld(game.world, plant.districtId);
  const qty = Math.min(spec.capacityUnits, Math.max(1, Math.trunc(opts.qty)));
  if ((plant.stock[opts.itemId] ?? 0) < qty) return { ok: false, reason: `Insufficient plant stock (have ${plant.stock[opts.itemId] ?? 0}).` };
  const id = `fr:${opts.fromPlantId}:${game.world.time}:${dispatchesOf(game.world).length + 1}`;
  const dispatch: FreightDispatchRecord = {
    id,
    fromPlantId: opts.fromPlantId,
    toPlaceId: opts.toPlaceId,
    itemId: opts.itemId,
    qty,
    tier: spec.tier,
    dispatchedAt: game.world.time,
    arrivesAt: game.world.time + spec.minutesPerRun,
  };
  game.emit('world.plant.stock', { plantId: opts.fromPlantId, itemId: opts.itemId, delta: -qty });
  game.emit('world.logistics.dispatch', dispatch);
  return { ok: true, dispatch };
}

/**
 * Deterministic plant batch runner shared identically by active-bubble ticks and off-screen macro reconciliation.
 * Calling `tickPlantProduction(g, id, 30)` 12 times produces the exact same output as calling it once with `360`.
 */
export function tickPlantProduction(
  game: Game,
  plantId: string,
  elapsedMinutes: number,
): { batchesCompleted: number; haltedByUtility?: string; produced: Record<Id, number> } {
  const plant = workshopPlantOf(game.world, plantId);
  if (!plant || elapsedMinutes <= 0) return { batchesCompleted: 0, produced: {} };

  const realism = economyRealismOf(game);
  const nextStock: Record<Id, number> = { ...plant.stock };
  const nextStations: InstalledStation[] = plant.stations.map((s) => ({
    ...s,
    queue: s.queue.map((q) => ({ ...q })),
  }));
  const produced: Record<Id, number> = {};
  let batchesCompleted = 0;
  let haltedByUtility: string | undefined;

  for (const st of nextStations) {
    const def = workstationOf(game, st.defId);
    if (!def || !st.queue.length) continue;
    let remaining = elapsedMinutes * def.throughputMult;
    while (st.queue.length > 0 && remaining > 0) {
      const head = st.queue[0]!;
      const proc = processById(game, head.processId);
      if (!proc) {
        st.queue.shift();
        continue;
      }
      const needMin = Math.max(1, proc.minutes - head.progressMin);
      if (remaining < needMin) {
        head.progressMin += remaining;
        remaining = 0;
        break;
      }
      const res = runProcessBatch(game, proc.id, {
        stockPool: nextStock,
        placeId: plant.placeId,
        batches: 1,
        ignoreTools: true,
        ventInstalled: plant.ventInstalled,
      });
      if (!res.ok) {
        if (realism !== 'cozy' && res.reason?.startsWith('Halted:')) haltedByUtility = res.reason;
        break;
      }
      remaining -= needMin;
      head.progressMin = 0;
      head.batches -= 1;
      batchesCompleted += 1;
      for (const [k, v] of Object.entries(res.produced)) produced[k] = (produced[k] ?? 0) + v;
      if (head.batches <= 0) st.queue.shift();
    }
  }

  game.emit('world.plant.tick', { plantId, stock: nextStock, stations: nextStations, at: game.world.time });
  return { batchesCompleted, haltedByUtility, produced };
}

const PLANT_VERBS: readonly WorldVerbDef[] = [
  {
    id: 'process.run',
    label: 'Run process batch',
    category: 'Work',
    modes: ['hands-on', 'queued', 'managed'],
    targetKinds: ['workshop', 'industry'],
    minutes: 30,
    interruptible: true,
  },
  {
    id: 'plant.install',
    label: 'Install workstation',
    category: 'Build',
    modes: ['hands-on', 'managed'],
    targetKinds: ['workshop', 'industry'],
    minutes: 45,
  },
  { id: 'plant.queue', label: 'Queue production', category: 'Work', modes: ['queued', 'managed'], targetKinds: ['workshop', 'industry'], minutes: 5 },
  {
    id: 'logistics.dispatch',
    label: 'Dispatch freight',
    category: 'Work',
    modes: ['queued', 'managed'],
    targetKinds: ['workshop', 'industry', 'caravan'],
    minutes: 10,
  },
];

export function registerWorkstations(api: ModApi): void {
  const reg = api.defineRegistry<WorkstationDef>(WORKSTATIONS_REGISTRY);
  for (const ws of CORE_WORKSTATIONS) reg.add(ws);
  const verbs = api.registry<WorldVerbDef>(WORLD_VERBS_REGISTRY);
  for (const v of PLANT_VERBS) verbs.add(v);

  api.event<{
    plantId: string;
    name: string;
    placeId: Id;
    districtId: Id;
    ownerId?: Id;
    ventInstalled: boolean;
    stationUid: string;
    defId: Id;
    seedStock?: Record<Id, number>;
  }>({
    id: 'world.plant.install',
    reduce(world, d) {
      const prev = workshopPlantsOf(world);
      const next: Record<string, ModularPlantState> = prev === EMPTY_PLANTS ? {} : { ...prev };
      const cur = next[d.plantId] ?? {
        id: d.plantId,
        name: d.name,
        placeId: d.placeId,
        districtId: d.districtId,
        ...(d.ownerId ? { ownerId: d.ownerId } : {}),
        stations: [],
        stock: {},
        ventInstalled: d.ventInstalled,
        lastTickAt: world.time,
      };
      const stock = { ...cur.stock };
      if (d.seedStock) {
        for (const [k, v] of Object.entries(d.seedStock)) stock[k] = (stock[k] ?? 0) + v;
      }
      next[d.plantId] = {
        ...cur,
        stock,
        stations: [...cur.stations, { uid: d.stationUid, defId: d.defId, installedAt: world.time, queue: [] }],
      };
      world.flags[PLANTS_FLAG] = next as never;
    },
  });

  api.event<{ plantId: string; stationUid: string; processId: Id; batches: number }>({
    id: 'world.plant.queue',
    reduce(world, d) {
      const prev = workshopPlantsOf(world);
      const cur = prev[d.plantId];
      if (!cur) return;
      const next = { ...prev };
      next[d.plantId] = {
        ...cur,
        stations: cur.stations.map((s) =>
          s.uid === d.stationUid ? { ...s, queue: [...s.queue, { processId: d.processId, batches: d.batches, progressMin: 0 }] } : s,
        ),
      };
      world.flags[PLANTS_FLAG] = next as never;
    },
  });

  api.event<{ plantId: string; itemId: Id; delta: number }>({
    id: 'world.plant.stock',
    reduce(world, d) {
      const prev = workshopPlantsOf(world);
      const cur = prev[d.plantId];
      if (!cur) return;
      const stock = { ...cur.stock };
      const v = Math.max(0, (stock[d.itemId] ?? 0) + d.delta);
      if (v === 0) delete stock[d.itemId];
      else stock[d.itemId] = v;
      world.flags[PLANTS_FLAG] = { ...prev, [d.plantId]: { ...cur, stock } } as never;
    },
  });

  api.event<{ plantId: string; stock: Record<Id, number>; stations: InstalledStation[]; at: number }>({
    id: 'world.plant.tick',
    reduce(world, d) {
      const prev = workshopPlantsOf(world);
      const cur = prev[d.plantId];
      if (!cur) return;
      world.flags[PLANTS_FLAG] = { ...prev, [d.plantId]: { ...cur, stock: d.stock, stations: d.stations, lastTickAt: d.at } } as never;
    },
  });

  api.event<FreightDispatchRecord>({
    id: 'world.logistics.dispatch',
    reduce(world, d) {
      const list = [...dispatchesOf(world), d];
      world.flags[LOGISTICS_FLAG] = list as never;
    },
  });

  api.event<{ id: string }>({
    id: 'world.logistics.deliver',
    reduce(world, d) {
      const list = dispatchesOf(world).map((r) => (r.id === d.id ? { ...r, delivered: true } : r));
      world.flags[LOGISTICS_FLAG] = list as never;
    },
  });

  api.system({
    id: 'core-life.plant-tick',
    every: 240,
    offset: 60,
    run(game) {
      if (!game.world.flags[PLANTS_FLAG] && !game.world.flags[LOGISTICS_FLAG]) return;
      const now = game.world.time;
      for (const plant of Object.values(workshopPlantsOf(game.world))) {
        const dt = now - plant.lastTickAt;
        if (dt > 0 && plant.stations.some((s) => s.queue.length > 0)) {
          tickPlantProduction(game, plant.id, dt);
        }
      }
      for (const fr of dispatchesOf(game.world)) {
        if (fr.delivered || now < fr.arrivesAt) continue;
        game.emit('world.logistics.deliver', { id: fr.id });
        const owner = workshopPlantsOf(game.world)[fr.fromPlantId]?.ownerId ?? game.player.id;
        if (game.world.characters[owner]) {
          game.give(owner, fr.itemId, fr.qty);
          if (game.world.characters[owner]?.isPlayer) {
            const label = game.content.items.get(fr.itemId)?.label ?? fr.itemId;
            game.narrate(`Freight arrived: ${fr.qty}× ${label} delivered to ${game.world.places[fr.toPlaceId]?.name ?? fr.toPlaceId}.`, 'good');
          }
        }
      }
    },
  });
}
