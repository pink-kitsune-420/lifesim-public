// Setting-free unified structure layer bridging town `Place` / `BuildingBlueprint` buildings,
// player-built `House`s (`world.flags.houses`, duck-typed with zero cross-mod imports), and modular plants.
// Pure read/delegate helpers — zero `game.rng` mutation.

import { owns, type Game, type Id } from '@lifesim/engine';
import { indoorClimate } from './climate';
import { hasGas } from './gas';
import { hasPower } from './mains';
import { inferMaterialForKind, materialOf } from './materials';
import {
  applyStructureDamage,
  callRepairService,
  repairStructure,
  structureIntegrityAt,
  type DamageCause,
  type StructureDamageResult,
} from './structure-damage';
import { dryAt } from './taps';
import { plantUtilityStatus, workshopPlantsOf } from './workstations';

export type StructureSource = 'town-place' | 'player-house' | 'modular-plant';

export interface StructureUtilitySnapshot {
  power: boolean;
  water: boolean;
  gas: boolean;
  hvac: 'ok' | 'unheated' | 'breached' | 'unvented';
  online: boolean;
}

export interface UnifiedStructureRecord {
  id: string;
  source: StructureSource;
  name: string;
  districtId: Id;
  placeId?: Id;
  ownerId?: Id;
  materialId: Id;
  integrity: number;
  maxIntegrity: number;
  integrityPct: number;
  broken: boolean;
  utilities: StructureUtilitySnapshot;
  stationCount: number;
  activeHazards: string[];
}

interface DuckHouse {
  id: string;
  own?: Id;
  name?: string;
  district?: Id;
  placeId?: Id;
  utilityOnline?: boolean;
  gutterBlocked?: boolean;
  fire?: Record<string, number>;
  damp?: Record<string, number>;
  breach?: { pieceId?: string; cause?: string };
}

/**
 * List unified structures across town places, player-built houses, and modular plants
 * with merged integrity, utility state (power/water/gas/HVAC), hazards, and station counts.
 */
export function structuresOf(game: Game, opts?: { districtId?: Id; source?: StructureSource; ownerId?: Id }): UnifiedStructureRecord[] {
  const { world } = game;
  const plants = workshopPlantsOf(world);
  const stationCountByPlace = new Map<Id, number>();
  for (const p of Object.values(plants)) {
    stationCountByPlace.set(p.placeId, (stationCountByPlace.get(p.placeId) ?? 0) + p.stations.length);
  }

  const out: UnifiedStructureRecord[] = [];

  if (!opts?.source || opts.source === 'town-place') {
    for (const place of Object.values(world.places)) {
      if (opts?.districtId && place.district !== opts.districtId) continue;
      const owner = Object.values(world.characters).find((c) => owns(place, c.id))?.id;
      if (opts?.ownerId && owner !== opts.ownerId) continue;
      const id = `place:${place.id}`;
      const matId = inferMaterialForKind(place.kind || 'building');
      const maxDefault = materialOf(game, matId)?.maxIntegrity ?? 130;
      const dmg = structureIntegrityAt(world, id);
      const maxIntegrity = dmg?.maxIntegrity ?? maxDefault;
      const integrity = dmg?.integrity ?? maxIntegrity;
      const power = hasPower(world, place.id);
      const water = !dryAt(world, place.id);
      const gas = hasGas(world, place.id);
      const climate = indoorClimate(world, place.id);
      const breached = place.tags.includes('depressurized');
      const hvac: StructureUtilitySnapshot['hvac'] = breached ? 'breached' : climate.tempC < 12 ? 'unheated' : 'ok';
      const hazards: string[] = [];
      if (breached) hazards.push('depressurized');
      if (!power) hazards.push('no-power');
      if (!water) hazards.push('dry-taps');
      if (!gas) hazards.push('no-gas');
      if (climate.sootBlocked) hazards.push('chimney-blocked');
      out.push({
        id,
        source: 'town-place',
        name: place.name,
        districtId: place.district,
        placeId: place.id,
        ...(owner ? { ownerId: owner } : {}),
        materialId: dmg?.materialId ?? matId,
        integrity,
        maxIntegrity,
        integrityPct: Math.round((integrity / Math.max(1, maxIntegrity)) * 100),
        broken: !!dmg?.broken,
        utilities: { power, water, gas, hvac, online: power && water && !breached },
        stationCount: stationCountByPlace.get(place.id) ?? 0,
        activeHazards: hazards,
      });
    }
  }

  if (!opts?.source || opts.source === 'player-house') {
    const rawHouses = world.flags.houses;
    if (rawHouses && typeof rawHouses === 'object' && !Array.isArray(rawHouses)) {
      for (const h of Object.values(rawHouses as unknown as Record<string, DuckHouse>)) {
        if (!h?.id) continue;
        const districtId = h.district ?? (h.placeId ? world.places[h.placeId]?.district : undefined) ?? '';
        if (opts?.districtId && districtId !== opts.districtId) continue;
        if (opts?.ownerId && h.own !== opts.ownerId) continue;
        const id = `house:${h.id}`;
        const matId = 'wood';
        const maxDefault = materialOf(game, matId)?.maxIntegrity ?? 85;
        const dmg = structureIntegrityAt(world, id);
        const maxIntegrity = dmg?.maxIntegrity ?? maxDefault;
        const integrity = dmg?.integrity ?? maxIntegrity;
        const power = h.placeId ? hasPower(world, h.placeId) : (h.utilityOnline ?? true);
        const water = h.placeId ? !dryAt(world, h.placeId) : (h.utilityOnline ?? true);
        const gas = h.placeId ? hasGas(world, h.placeId) : true;
        const hazards: string[] = [];
        if (h.fire && Object.values(h.fire).some((v) => v > 0)) hazards.push('fire');
        if (h.breach) hazards.push('breach');
        if (h.gutterBlocked) hazards.push('gutter-blocked');
        if (h.damp && Object.values(h.damp).some((v) => v >= 50)) hazards.push('damp');
        const hvac: StructureUtilitySnapshot['hvac'] = h.breach ? 'breached' : 'ok';
        out.push({
          id,
          source: 'player-house',
          name: h.name ?? h.id,
          districtId,
          ...(h.placeId ? { placeId: h.placeId } : {}),
          ...(h.own ? { ownerId: h.own } : {}),
          materialId: dmg?.materialId ?? matId,
          integrity,
          maxIntegrity,
          integrityPct: Math.round((integrity / Math.max(1, maxIntegrity)) * 100),
          broken: !!dmg?.broken,
          utilities: { power, water, gas, hvac, online: power && water && !h.breach },
          stationCount: h.placeId ? (stationCountByPlace.get(h.placeId) ?? 0) : 0,
          activeHazards: hazards,
        });
      }
    }
  }

  if (!opts?.source || opts.source === 'modular-plant') {
    for (const plant of Object.values(plants)) {
      if (opts?.districtId && plant.districtId !== opts.districtId) continue;
      if (opts?.ownerId && plant.ownerId !== opts.ownerId) continue;
      const matId = 'steel';
      const maxDefault = materialOf(game, matId)?.maxIntegrity ?? 100;
      const dmg = structureIntegrityAt(world, plant.id);
      const maxIntegrity = dmg?.maxIntegrity ?? maxDefault;
      const integrity = dmg?.integrity ?? maxIntegrity;
      const utils = plantUtilityStatus(game, plant);
      const hvac: StructureUtilitySnapshot['hvac'] = !utils.vent ? 'unvented' : 'ok';
      out.push({
        id: plant.id,
        source: 'modular-plant',
        name: plant.name,
        districtId: plant.districtId,
        placeId: plant.placeId,
        ...(plant.ownerId ? { ownerId: plant.ownerId } : {}),
        materialId: dmg?.materialId ?? matId,
        integrity,
        maxIntegrity,
        integrityPct: Math.round((integrity / Math.max(1, maxIntegrity)) * 100),
        broken: !!dmg?.broken,
        utilities: { power: utils.power, water: utils.water, gas: utils.fuel, hvac, online: utils.issues.length === 0 },
        stationCount: plant.stations.length,
        activeHazards: utils.issues,
      });
    }
  }

  return out;
}

export function structureById(game: Game, id: string): UnifiedStructureRecord | undefined {
  return structuresOf(game).find((s) => s.id === id);
}

/** Apply damage to any unified structure (`town-place`, `player-house`, or `modular-plant`). */
export function damageUnifiedStructure(
  game: Game,
  structureId: string,
  opts: { amount: number; cause?: DamageCause; actorId?: Id; confirmedGuard?: boolean; dropSalvage?: boolean },
): StructureDamageResult {
  const s = structureById(game, structureId);
  if (!s) return { ok: false, salvaged: [] };
  const isPublic = s.source === 'town-place' && !s.ownerId;
  return applyStructureDamage(game, {
    targetKind: s.source === 'modular-plant' ? 'prop' : 'building',
    targetId: s.id,
    label: s.name,
    materialId: s.materialId,
    amount: opts.amount,
    cause: opts.cause ?? 'tool',
    actorId: opts.actorId,
    confirmedGuard: opts.confirmedGuard,
    dropSalvage: opts.dropSalvage,
    placeId: s.placeId,
    districtId: s.districtId,
    ownerId: s.ownerId,
    isPublic,
  });
}

/** Repair any unified structure directly (checking prerequisites when requested) or via technician service. */
export function repairUnifiedStructure(
  game: Game,
  structureId: string,
  opts?: { actorId?: Id; useService?: boolean; checkRequirements?: boolean },
): { ok: boolean; notice: string } {
  const s = structureById(game, structureId);
  if (!s) return { ok: false, notice: 'Structure not found.' };
  if (opts?.useService) {
    const res = callRepairService(game, s.id, { actorId: opts.actorId });
    return { ok: res.ok, notice: res.notice ?? res.reason ?? 'Repair service unavailable.' };
  }
  const ok = repairStructure(game, s.id, { full: true, actorId: opts?.actorId, checkRequirements: opts?.checkRequirements });
  return { ok, notice: ok ? `Repaired ${s.name}.` : `Missing tools, skill, or materials to repair ${s.name}.` };
}
