// Unified `Deck` vehicle, working construction/extraction machine, and trailer hitching contract (`deck-vehicles`).
// Consolidates `transport`, `cargo-vehicles`, `building-machines`, `boats`, `aircraft`, and `caravans` via
// automatic non-duplicating legacy shims — zero cross-mod imports and zero `game.rng` mutation.

import type { Game, Id, ModApi, World } from '@lifesim/engine';
import { repairStructure, structureDamageMapOf } from './structure-damage';
import { digTerrainAt, gradeTerrainAt, paveTerrainAt } from './terrain-deltas';
import { inferWorldEraFamily } from './world-profile';
import { tickPlantProduction } from './workstations';
import { WORLD_VERBS_REGISTRY, type WorldVerbDef } from './world-verbs';

export const DECK_VEHICLES_REGISTRY = 'deck-vehicles';
export const DECK_HITCHES_FLAG = 'deckHitches';

export type VehicleDomain = 'land' | 'water' | 'air' | 'rail' | 'offworld';

export type MachineAttachment =
  'excavator-bucket' | 'crane-jib' | 'concrete-mixer' | 'logging-grapple' | 'mining-cart' | 'builder-arm' | 'tow-hitch' | 'cargo-bed';

export interface DeckVehicleSpec {
  id: Id;
  label: string;
  domain: VehicleDomain;
  source: 'registry' | 'transport' | 'cargo' | 'machine' | 'boat' | 'aircraft' | 'caravan';
  footprint: { w: number; d: number; h: number };
  seats: number;
  cargoCapacity: number;
  maxCargoKg: number;
  speedKmh: number;
  attachments: readonly MachineAttachment[];
  hitchable?: boolean;
  towCapacityKg?: number;
  materialId: Id;
  maxIntegrity: number;
  eraTags?: readonly string[];
}

export interface MachineOperationResult {
  ok: boolean;
  notice: string;
  yielded?: { itemId: Id; qty: number };
}

export const CORE_DECK_VEHICLES: readonly DeckVehicleSpec[] = [
  {
    id: 'deck.digger',
    label: 'Excavator / Digger',
    domain: 'land',
    source: 'registry',
    footprint: { w: 1.8, d: 3.4, h: 2.5 },
    seats: 1,
    cargoCapacity: 8,
    maxCargoKg: 450,
    speedKmh: 14,
    attachments: ['excavator-bucket', 'cargo-bed'],
    materialId: 'steel',
    maxIntegrity: 160,
    eraTags: ['industrial', 'modern', 'scifi'],
  },
  {
    id: 'deck.crane',
    label: 'Mobile Crane',
    domain: 'land',
    source: 'registry',
    footprint: { w: 2.4, d: 5.4, h: 7.8 },
    seats: 1,
    cargoCapacity: 6,
    maxCargoKg: 800,
    speedKmh: 28,
    attachments: ['crane-jib', 'tow-hitch'],
    towCapacityKg: 2400,
    materialId: 'steel',
    maxIntegrity: 180,
    eraTags: ['industrial', 'modern', 'scifi'],
  },
  {
    id: 'deck.concrete-lorry',
    label: 'Concrete Lorry',
    domain: 'land',
    source: 'registry',
    footprint: { w: 2.4, d: 6.2, h: 3.2 },
    seats: 2,
    cargoCapacity: 12,
    maxCargoKg: 1800,
    speedKmh: 45,
    attachments: ['concrete-mixer'],
    materialId: 'steel',
    maxIntegrity: 170,
    eraTags: ['modern', 'scifi'],
  },
  {
    id: 'deck.logging-lorry',
    label: 'Logging Lorry',
    domain: 'land',
    source: 'registry',
    footprint: { w: 2.4, d: 6.8, h: 3.0 },
    seats: 2,
    cargoCapacity: 24,
    maxCargoKg: 2200,
    speedKmh: 52,
    attachments: ['logging-grapple', 'cargo-bed', 'tow-hitch'],
    towCapacityKg: 2000,
    materialId: 'steel',
    maxIntegrity: 150,
    eraTags: ['industrial', 'modern'],
  },
  {
    id: 'deck.mining-cart',
    label: 'Mining Cart',
    domain: 'rail',
    source: 'registry',
    footprint: { w: 1.1, d: 1.8, h: 1.1 },
    seats: 1,
    cargoCapacity: 20,
    maxCargoKg: 650,
    speedKmh: 10,
    attachments: ['mining-cart', 'cargo-bed'],
    hitchable: true,
    materialId: 'iron',
    maxIntegrity: 130,
  },
  {
    id: 'deck.builder-bot',
    label: 'Builder Bot',
    domain: 'offworld',
    source: 'registry',
    footprint: { w: 1.4, d: 1.6, h: 1.8 },
    seats: 0,
    cargoCapacity: 10,
    maxCargoKg: 300,
    speedKmh: 18,
    attachments: ['builder-arm', 'cargo-bed'],
    materialId: 'steel',
    maxIntegrity: 140,
    eraTags: ['scifi'],
  },
  {
    id: 'deck.handcart',
    label: 'Handcart',
    domain: 'land',
    source: 'registry',
    footprint: { w: 1.0, d: 1.7, h: 1.0 },
    seats: 0,
    cargoCapacity: 24,
    maxCargoKg: 220,
    speedKmh: 6,
    attachments: ['cargo-bed'],
    hitchable: true,
    materialId: 'wood',
    maxIntegrity: 80,
  },
  {
    id: 'deck.ox-wagon',
    label: 'Ox Wagon',
    domain: 'land',
    source: 'registry',
    footprint: { w: 1.8, d: 3.4, h: 1.6 },
    seats: 2,
    cargoCapacity: 56,
    maxCargoKg: 850,
    speedKmh: 8,
    attachments: ['cargo-bed', 'tow-hitch'],
    towCapacityKg: 600,
    materialId: 'wood',
    maxIntegrity: 110,
    eraTags: ['medieval', 'arcane', 'industrial'],
  },
  {
    id: 'deck.flatbed-lorry',
    label: 'Flatbed Lorry',
    domain: 'land',
    source: 'registry',
    footprint: { w: 2.3, d: 5.6, h: 2.5 },
    seats: 2,
    cargoCapacity: 48,
    maxCargoKg: 2400,
    speedKmh: 65,
    attachments: ['cargo-bed', 'tow-hitch'],
    towCapacityKg: 1800,
    materialId: 'steel',
    maxIntegrity: 150,
    eraTags: ['industrial', 'modern'],
  },
  {
    id: 'deck.cargo-trailer',
    label: 'Cargo Trailer',
    domain: 'land',
    source: 'registry',
    footprint: { w: 2.0, d: 3.8, h: 1.4 },
    seats: 0,
    cargoCapacity: 36,
    maxCargoKg: 1400,
    speedKmh: 0,
    attachments: ['cargo-bed'],
    hitchable: true,
    materialId: 'steel',
    maxIntegrity: 120,
  },
];

const EMPTY_HITCHES: Record<string, string> = {};

function legacyDeckShims(game: Game, existingIds: Set<Id>): DeckVehicleSpec[] {
  const out: DeckVehicleSpec[] = [];
  const push = (s: DeckVehicleSpec) => {
    if (!existingIds.has(s.id)) {
      existingIds.add(s.id);
      out.push(s);
    }
  };

  const vehReg = game.content.customRegistry<{
    id: Id;
    label: string;
    afloat?: boolean;
    speedKmh?: number;
    cargo?: { capacity?: number };
    eras?: string[];
  }>('vehicles');
  if (vehReg) {
    for (const v of vehReg.all()) {
      push({
        id: `shim.veh.${v.id}`,
        label: v.label,
        domain: v.afloat ? 'water' : v.id.includes('plane') || v.id.includes('heli') ? 'air' : 'land',
        source: 'transport',
        footprint: { w: 1.9, d: 4.1, h: 1.5 },
        seats: 2,
        cargoCapacity: v.cargo?.capacity ?? 8,
        maxCargoKg: (v.cargo?.capacity ?? 8) * 18,
        speedKmh: v.speedKmh ?? 40,
        attachments: ['cargo-bed'],
        materialId: 'steel',
        maxIntegrity: 100,
        ...(v.eras?.length ? { eraTags: v.eras } : {}),
      });
    }
  }

  const cargoReg = game.content.customRegistry<{
    id: Id;
    label: string;
    w?: number;
    d?: number;
    h?: number;
    capacity?: number;
    maxKg?: number;
    speedKmh?: number;
    machineRole?: string;
  }>('cargo-vehicles');
  if (cargoReg) {
    for (const c of cargoReg.all()) {
      const attachments: MachineAttachment[] = ['cargo-bed'];
      if (c.machineRole === 'digger') attachments.push('excavator-bucket');
      if (c.id === 'handcart') attachments.push('tow-hitch');
      push({
        id: `shim.cargo.${c.id}`,
        label: c.label,
        domain: 'land',
        source: 'cargo',
        footprint: { w: c.w ?? 2, d: c.d ?? 3.6, h: c.h ?? 2 },
        seats: 1,
        cargoCapacity: c.capacity ?? 24,
        maxCargoKg: c.maxKg ?? 800,
        speedKmh: c.speedKmh ?? 18,
        attachments,
        hitchable: c.id === 'handcart',
        materialId: c.id === 'handcart' || c.id === 'ox-cart' ? 'wood' : 'steel',
        maxIntegrity: 120,
      });
    }
  }

  const machReg = game.content.customRegistry<{ id: Id; label: string; role?: string; w?: number; d?: number; h?: number }>('building-machines');
  if (machReg) {
    for (const m of machReg.all()) {
      const att: MachineAttachment =
        m.role === 'digger' ? 'excavator-bucket' : m.role === 'mixer' ? 'concrete-mixer' : m.role === 'bot' ? 'builder-arm' : 'crane-jib';
      push({
        id: `shim.machine.${m.id}`,
        label: m.label,
        domain: m.role === 'bot' ? 'offworld' : 'land',
        source: 'machine',
        footprint: { w: m.w ?? 2.2, d: m.d ?? 3.8, h: m.h ?? 3.2 },
        seats: m.role === 'bot' ? 0 : 1,
        cargoCapacity: 6,
        maxCargoKg: 500,
        speedKmh: m.role === 'bot' ? 16 : 12,
        attachments: [att],
        materialId: 'steel',
        maxIntegrity: 160,
      });
    }
  }

  const boatReg = game.content.customRegistry<{ id: Id; label: string }>('boats');
  if (boatReg) {
    for (const b of boatReg.all()) {
      push({
        id: `shim.boat.${b.id}`,
        label: b.label,
        domain: 'water',
        source: 'boat',
        footprint: { w: 2.2, d: 5.5, h: 1.6 },
        seats: 2,
        cargoCapacity: 16,
        maxCargoKg: 500,
        speedKmh: 22,
        attachments: ['cargo-bed'],
        materialId: 'wood',
        maxIntegrity: 110,
      });
    }
  }

  const airReg = game.content.customRegistry<{ id: Id; label: string }>('aircraft');
  if (airReg) {
    for (const a of airReg.all()) {
      push({
        id: `shim.air.${a.id}`,
        label: a.label,
        domain: 'air',
        source: 'aircraft',
        footprint: { w: 8, d: 6.5, h: 2.4 },
        seats: 2,
        cargoCapacity: 8,
        maxCargoKg: 350,
        speedKmh: 180,
        attachments: ['cargo-bed'],
        materialId: 'steel',
        maxIntegrity: 120,
      });
    }
  }

  return out;
}

export function deckVehiclesOf(
  game: Game,
  opts?: { domain?: VehicleDomain; attachment?: MachineAttachment; includeShims?: boolean; era?: string },
): DeckVehicleSpec[] {
  const base = [...(game.content.customRegistry<DeckVehicleSpec>(DECK_VEHICLES_REGISTRY)?.all() ?? [])];
  const ids = new Set(base.map((v) => v.id));
  const combined = opts?.includeShims === false ? base : [...base, ...legacyDeckShims(game, ids)];
  const era = opts?.era === 'all' ? null : (opts?.era ?? inferWorldEraFamily(game.world));
  return combined.filter((v) => {
    if (opts?.domain && v.domain !== opts.domain) return false;
    if (opts?.attachment && !v.attachments.includes(opts.attachment)) return false;
    if (era && v.eraTags?.length && !v.eraTags.includes(era)) return false;
    return true;
  });
}

export function deckVehicleById(game: Game, id: Id): DeckVehicleSpec | undefined {
  const direct = game.content.customRegistry<DeckVehicleSpec>(DECK_VEHICLES_REGISTRY)?.get(id);
  if (direct) return direct;
  return deckVehiclesOf(game, { era: 'all', includeShims: true }).find((v) => v.id === id);
}

/** O(1) read of trailer hitches (`tractorUid -> trailerUid`). Returns shared empty map when untouched. */
export function deckHitchesOf(world: World): Record<string, string> {
  const raw = world.flags[DECK_HITCHES_FLAG];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return EMPTY_HITCHES;
  return raw as unknown as Record<string, string>;
}

export function hitchedTrailerOf(world: World, tractorUid: string): string | null {
  return deckHitchesOf(world)[tractorUid] ?? null;
}

export function hitchDeckTrailer(game: Game, tractorUid: string, trailerUid: string): void {
  if (!tractorUid || !trailerUid || tractorUid === trailerUid) return;
  game.emit('world.deck.hitch', { tractorUid, trailerUid });
}

export function unhitchDeckTrailer(game: Game, tractorUid: string): void {
  if (!deckHitchesOf(game.world)[tractorUid]) return;
  game.emit('world.deck.hitch', { tractorUid, trailerUid: null });
}

export function combinedCargoCapacity(game: Game, tractorSpecId: Id, trailerSpecId?: Id): { slots: number; maxKg: number } {
  const tractor = deckVehicleById(game, tractorSpecId);
  const trailer = trailerSpecId ? deckVehicleById(game, trailerSpecId) : undefined;
  return {
    slots: (tractor?.cargoCapacity ?? 0) + (trailer?.cargoCapacity ?? 0),
    maxKg: (tractor?.maxCargoKg ?? 0) + (trailer?.maxCargoKg ?? 0),
  };
}

/** Execute a working machine attachment deterministically against terrain, structures, or modular plants. */
export function operateDeckMachine(
  game: Game,
  opts: {
    specId: Id;
    attachment?: MachineAttachment;
    actorId?: Id;
    x?: number;
    z?: number;
    layer?: number;
    targetStructureId?: string;
    plantId?: string;
  },
): MachineOperationResult {
  const spec = deckVehicleById(game, opts.specId);
  if (!spec) return { ok: false, notice: `Unknown machine "${opts.specId}".` };
  const att = opts.attachment ?? spec.attachments[0];
  const actorId = opts.actorId ?? game.player.id;
  const x = opts.x ?? 0;
  const z = opts.z ?? 0;
  const layer = opts.layer ?? 0;

  if (att === 'excavator-bucket') {
    const res = digTerrainAt(game, x, z, { layer, depthMm: 1200, actorId });
    const drop = res.yielded ? ` (+${res.yielded.qty} ${game.content.items.get(res.yielded.itemId)?.label ?? res.yielded.itemId})` : '';
    return {
      ok: true,
      notice: `${spec.label} excavated ${res.material} (−1.2 m)${drop}.`,
      yielded: res.yielded,
    };
  }

  if (att === 'concrete-mixer') {
    gradeTerrainAt(game, x, z, { targetDepthMm: 0, actorId });
    paveTerrainAt(game, x, z, { material: 'concrete', actorId });
    return { ok: true, notice: `${spec.label} graded and poured a concrete slab.` };
  }

  if (att === 'crane-jib' || att === 'builder-arm') {
    const damagedId = opts.targetStructureId ?? Object.keys(structureDamageMapOf(game.world))[0];
    if (damagedId && repairStructure(game, damagedId, { full: true, actorId, crew: true })) {
      return { ok: true, notice: `${spec.label} lifted and repaired ${damagedId}.` };
    }
    if (opts.plantId) {
      const tick = tickPlantProduction(game, opts.plantId, 90);
      return { ok: true, notice: `${spec.label} assisted workshop (${tick.batchesCompleted} batch(es) completed).` };
    }
    return { ok: true, notice: `${spec.label} is ready (no damaged structures or active queues here).` };
  }

  if (att === 'logging-grapple') {
    const itemId = game.content.items.has('planks') ? 'planks' : 'salvage.wood';
    if (game.world.characters[actorId] && game.content.items.has(itemId)) game.give(actorId, itemId, 2);
    return { ok: true, notice: `${spec.label} loaded +2 ${game.content.items.get(itemId)?.label ?? itemId}.`, yielded: { itemId, qty: 2 } };
  }

  if (att === 'mining-cart') {
    const itemId = game.content.items.has('raw-ore') ? 'raw-ore' : 'salvage.metal';
    if (game.world.characters[actorId] && game.content.items.has(itemId)) game.give(actorId, itemId, 2);
    return { ok: true, notice: `${spec.label} hauled +2 ${game.content.items.get(itemId)?.label ?? itemId}.`, yielded: { itemId, qty: 2 } };
  }

  return { ok: true, notice: `${spec.label} ready for cargo hauling (${spec.cargoCapacity} slots, ${spec.maxCargoKg} kg).` };
}

const DECK_VERBS: readonly WorldVerbDef[] = [
  {
    id: 'machine.dig',
    label: 'Excavate with machine',
    category: 'Build',
    modes: ['hands-on', 'queued'],
    targetKinds: ['land', 'vehicle'],
    minutes: 15,
  },
  {
    id: 'machine.pour',
    label: 'Pour concrete slab',
    category: 'Build',
    modes: ['hands-on', 'queued'],
    targetKinds: ['land', 'vehicle'],
    minutes: 20,
  },
  {
    id: 'machine.crane',
    label: 'Lift & repair with crane',
    category: 'Build',
    modes: ['hands-on', 'managed'],
    targetKinds: ['structure', 'vehicle'],
    minutes: 30,
  },
  { id: 'deck.hitch', label: 'Hitch / unhitch trailer', category: 'Go', modes: ['hands-on'], targetKinds: ['vehicle'], minutes: 5 },
];

export function registerDeckVehicles(api: ModApi): void {
  const reg = api.defineRegistry<DeckVehicleSpec>(DECK_VEHICLES_REGISTRY);
  for (const v of CORE_DECK_VEHICLES) reg.add(v);
  const verbs = api.registry<WorldVerbDef>(WORLD_VERBS_REGISTRY);
  for (const v of DECK_VERBS) verbs.add(v);

  api.event<{ tractorUid: string; trailerUid: string | null }>({
    id: 'world.deck.hitch',
    reduce(world, d) {
      const prev = deckHitchesOf(world);
      const next = prev === EMPTY_HITCHES ? {} : { ...prev };
      if (d.trailerUid) next[d.tractorUid] = d.trailerUid;
      else delete next[d.tractorUid];
      if (Object.keys(next).length === 0) delete world.flags[DECK_HITCHES_FLAG];
      else world.flags[DECK_HITCHES_FLAG] = next as never;
    },
  });
}
