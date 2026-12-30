// Unified structural integrity, breakability, salvage drops, utility faults, and town repair crews.
// Event-sourced via permanent `world.structure.damage` / `world.structure.repair` events (NOT noise).
// Untouched worlds omit `world.flags.structureDamage` completely (zero memory & save overhead).
// Pure deterministic math — zero `game.rng` mutation.

import { money, owns, type Game, type Id, type ModApi, type World } from '@lifesim/engine';
import { breakThing, mendThing, spotId, type BrokenKind } from './broken';
import { gasOf, type GasLeak } from './gas';
import { MONEY, pay } from './ledger';
import { mainsOf } from './mains';
import { inferMaterialForKind, materialOf, resolveSalvageDrops } from './materials';
import { canEditWorldTarget } from './mp-policy';
import { sandboxRulesOf } from './sandbox-rules';
import { tapsOf } from './taps';
import { WORLD_VERBS_REGISTRY, type WorldVerbDef } from './world-verbs';

export const STRUCTURE_DAMAGE_FLAG = 'structureDamage';

export type DamageTargetKind =
  | 'building'
  | 'wall'
  | 'window'
  | 'furniture'
  | 'prop'
  | 'road'
  | 'tree'
  | 'boulder'
  | 'vehicle'
  | 'utility-pole'
  | 'utility-pipe'
  | 'gas-valve'
  | 'street-lamp';

export type DamageCause = 'hand' | 'tool' | 'dismantle' | 'vehicle' | 'fire' | 'storm' | 'collapse' | 'salvage';

export type UtilityFaultKind = 'power' | 'water' | 'gas' | 'cable' | 'telegraph';

export interface StructureIntegrityRecord {
  id: string;
  targetKind: DamageTargetKind;
  label: string;
  materialId: Id;
  integrity: number;
  maxIntegrity: number;
  broken: boolean;
  damagedAt: number;
  brokenAt?: number;
  x?: number;
  z?: number;
  placeId?: Id;
  districtId?: Id;
  lastCause: DamageCause;
  lastActorId?: Id;
  utilityKind?: UtilityFaultKind;
  utilityFaultActive?: boolean;
  repairDueAt?: number;
  repairCrewDispatched?: boolean;
  brokenSpotId?: string;
}

export interface StructureDamageEvent {
  targetKind: DamageTargetKind;
  targetId: string;
  amount: number;
  cause: DamageCause;
  actorId?: Id;
  dropSalvage?: boolean;
  materialId?: Id;
  label?: string;
  x?: number;
  z?: number;
  placeId?: Id;
  districtId?: Id;
  maxIntegrity?: number;
  utilityKind?: UtilityFaultKind;
  repairDueAt?: number;
  repairCrewDispatched?: boolean;
  brokenSpotId?: string;
}

export interface StructureRepairEvent {
  targetId: string;
  amount?: number;
  full?: boolean;
  actorId?: Id;
  crew?: boolean;
}

export interface StructureDamageResult {
  ok: boolean;
  guarded?: boolean;
  guardWarning?: string;
  record?: StructureIntegrityRecord;
  justBroke?: boolean;
  salvaged: { itemId: Id; qty: number }[];
  utilityFault?: UtilityFaultKind;
  consequence?: { owed: number; crewDispatched: boolean; notice: string };
}

const EMPTY_DAMAGE: Record<string, StructureIntegrityRecord> = {};
const UTILITY_POWER_WHY = 'a damaged line needs repair';
const UTILITY_WATER_WHY = 'a burst water pipe';
const UTILITY_CABLE_WHY = 'a downed cable line';
const UTILITY_TELEGRAPH_WHY = 'a downed telegraph line';

/** O(1) read of sparse structure integrity records. Returns shared empty map when untouched. */
export function structureDamageMapOf(world: World): Record<string, StructureIntegrityRecord> {
  const raw = world.flags[STRUCTURE_DAMAGE_FLAG];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return EMPTY_DAMAGE;
  return raw as unknown as Record<string, StructureIntegrityRecord>;
}

export function structureIntegrityAt(world: World, targetId: string): StructureIntegrityRecord | undefined {
  return structureDamageMapOf(world)[targetId];
}

export function damagedStructuresInDistrict(world: World, districtId: Id): StructureIntegrityRecord[] {
  const map = structureDamageMapOf(world);
  const out: StructureIntegrityRecord[] = [];
  for (const rec of Object.values(map)) {
    if (rec.districtId === districtId) out.push(rec);
  }
  return out;
}

export function defaultUtilityKindFor(targetKind: DamageTargetKind): UtilityFaultKind | undefined {
  if (targetKind === 'utility-pole' || targetKind === 'street-lamp') return 'power';
  if (targetKind === 'utility-pipe') return 'water';
  if (targetKind === 'gas-valve') return 'gas';
  return undefined;
}

function brokenKindFor(targetKind: DamageTargetKind): BrokenKind {
  if (targetKind === 'building' || targetKind === 'wall' || targetKind === 'window') return 'roof';
  if (targetKind === 'vehicle') return 'car';
  if (targetKind === 'tree') return 'tree';
  return 'thing';
}

function triggerUtilityFault(
  game: Game,
  utilityKind: UtilityFaultKind,
  targetId: string,
  districtId: Id,
  placeId: Id | undefined,
  until: number | undefined,
  x: number | undefined,
  z: number | undefined,
): void {
  const now = game.world.time;
  if (utilityKind === 'power') {
    const mains = mainsOf(game.world);
    if (!mains.cuts[districtId]) {
      game.emit('world.mains', {
        cuts: { ...mains.cuts, [districtId]: { since: now, why: UTILITY_POWER_WHY, ...(until !== undefined ? { until } : {}) } },
      });
    }
    return;
  }
  if (utilityKind === 'cable') {
    const mains = mainsOf(game.world);
    const cur = mains.cableCuts ?? {};
    if (!cur[districtId]) {
      game.emit('world.mains', {
        cableCuts: { ...cur, [districtId]: { since: now, why: UTILITY_CABLE_WHY, ...(until !== undefined ? { until } : {}) } },
      });
    }
    return;
  }
  if (utilityKind === 'telegraph') {
    const mains = mainsOf(game.world);
    const cur = mains.telegraphCuts ?? {};
    if (!cur[districtId]) {
      game.emit('world.mains', {
        telegraphCuts: { ...cur, [districtId]: { since: now, why: UTILITY_TELEGRAPH_WHY, ...(until !== undefined ? { until } : {}) } },
      });
    }
    return;
  }
  if (utilityKind === 'water') {
    const taps = tapsOf(game.world);
    if (placeId) {
      game.emit('world.taps', {
        placeDry: { ...(taps.placeDry ?? {}), [placeId]: { since: now, why: UTILITY_WATER_WHY, ...(until !== undefined ? { until } : {}) } },
      });
    } else if (!taps.dry[districtId]) {
      game.emit('world.taps', {
        dry: { ...taps.dry, [districtId]: { since: now, why: UTILITY_WATER_WHY, ...(until !== undefined ? { until } : {}) } },
      });
    }
    return;
  }
  if (utilityKind === 'gas') {
    const gas = gasOf(game.world);
    const leakId = `struct:${targetId}`;
    const leak: GasLeak = {
      id: leakId,
      district: districtId,
      ...(placeId ? { place: placeId } : {}),
      since: now,
      until: until ?? now + 360,
      along: 0.5,
      ...(x !== undefined ? { x } : {}),
      ...(z !== undefined ? { z } : {}),
      severity: 'minor',
    };
    game.emit('world.gas', { leaks: { ...gas.leaks, [leakId]: leak } });
  }
}

function clearUtilityFault(game: Game, rec: StructureIntegrityRecord): void {
  const { utilityKind, districtId, placeId, id } = rec;
  if (!utilityKind || !districtId) return;
  if (utilityKind === 'power') {
    const mains = mainsOf(game.world);
    if (mains.cuts[districtId]?.why === UTILITY_POWER_WHY) {
      const next = { ...mains.cuts };
      delete next[districtId];
      game.emit('world.mains', { cuts: next });
    }
    return;
  }
  if (utilityKind === 'cable') {
    const mains = mainsOf(game.world);
    if (mains.cableCuts?.[districtId]?.why === UTILITY_CABLE_WHY) {
      const next = { ...mains.cableCuts };
      delete next[districtId];
      game.emit('world.mains', { cableCuts: next });
    }
    return;
  }
  if (utilityKind === 'telegraph') {
    const mains = mainsOf(game.world);
    if (mains.telegraphCuts?.[districtId]?.why === UTILITY_TELEGRAPH_WHY) {
      const next = { ...mains.telegraphCuts };
      delete next[districtId];
      game.emit('world.mains', { telegraphCuts: next });
    }
    return;
  }
  if (utilityKind === 'water') {
    const taps = tapsOf(game.world);
    if (placeId && taps.placeDry?.[placeId]?.why === UTILITY_WATER_WHY) {
      game.emit('world.taps', { placeDry: { [placeId]: null } });
    } else if (taps.dry[districtId]?.why === UTILITY_WATER_WHY) {
      const next = { ...taps.dry };
      delete next[districtId];
      game.emit('world.taps', { dry: next });
    }
    return;
  }
  if (utilityKind === 'gas') {
    const gas = gasOf(game.world);
    const leakId = `struct:${id}`;
    if (gas.leaks[leakId]) {
      const next = { ...gas.leaks };
      delete next[leakId];
      game.emit('world.gas', { leaks: next });
    }
  }
}

/**
 * Apply unified physical damage to a building, prop, vehicle, tree, boulder, road, or utility fixture.
 * Enforces `world.mp-policy` accidental-hit guards, emits salvage drops on break, cascades utility faults,
 * bridges to `world.broken` for existing rendering/debt handling, and schedules town repair crews.
 */
export function applyStructureDamage(
  game: Game,
  opts: {
    targetKind: DamageTargetKind;
    targetId: string;
    amount: number;
    cause?: DamageCause;
    actorId?: Id;
    dropSalvage?: boolean;
    confirmedGuard?: boolean;
    materialId?: Id;
    label?: string;
    x?: number;
    z?: number;
    placeId?: Id;
    districtId?: Id;
    isPublic?: boolean;
    isUtility?: boolean;
    isWild?: boolean;
    ownerId?: Id;
    utilityKind?: UtilityFaultKind;
  },
): StructureDamageResult {
  const actorId = opts.actorId ?? game.player.id;
  const materialId = opts.materialId ?? inferMaterialForKind(opts.targetKind);
  const mat = materialOf(game, materialId);
  const maxIntegrity = mat?.maxIntegrity ?? 100;
  const utilityKind = opts.utilityKind ?? defaultUtilityKindFor(opts.targetKind);
  const isUtility = opts.isUtility ?? !!utilityKind;
  const districtId = opts.districtId ?? (opts.placeId ? game.world.places[opts.placeId]?.district : undefined);
  const perm = canEditWorldTarget(game, actorId, {
    kind: opts.targetKind,
    placeId: opts.placeId,
    ownerId: opts.ownerId,
    isPublic: opts.isPublic ?? (!opts.placeId && !opts.isWild),
    isUtility,
    isWild: opts.isWild,
  });

  if (perm.requiresGuard && !opts.confirmedGuard) {
    return { ok: false, guarded: true, guardWarning: perm.guardWarning, salvaged: [] };
  }

  const prev = structureIntegrityAt(game.world, opts.targetId);
  const wasBroken = !!prev?.broken;
  const prevIntegrity = prev?.integrity ?? maxIntegrity;
  const dmg = Math.max(1, Math.round(opts.amount));
  const nextIntegrity = Math.max(0, prevIntegrity - dmg);
  const justBroke = !wasBroken && nextIntegrity === 0;
  const label = opts.label ?? prev?.label ?? opts.targetKind;
  const left = game.world.flags.worldKit === 'ruined';
  const dispatchCrew = justBroke && !left && (perm.incursConsequence || isUtility);
  const repairDueAt = dispatchCrew ? game.world.time + (isUtility ? 360 : 720) : prev?.repairDueAt;

  let brokenSpotId = prev?.brokenSpotId;
  let owed = 0;
  if (justBroke && opts.x !== undefined && opts.z !== undefined) {
    const b = breakThing(game, {
      what: brokenKindFor(opts.targetKind),
      name: label,
      x: opts.x,
      z: opts.z,
      ...(opts.placeId ? { place: opts.placeId } : {}),
      ...(perm.incursConsequence ? { by: actorId } : {}),
    });
    brokenSpotId = b.id;
    owed = b.owed ?? 0;
  }

  game.emit('world.structure.damage', {
    targetKind: opts.targetKind,
    targetId: opts.targetId,
    amount: dmg,
    cause: opts.cause ?? 'tool',
    actorId,
    dropSalvage: opts.dropSalvage,
    materialId,
    label,
    maxIntegrity: prev?.maxIntegrity ?? maxIntegrity,
    ...(opts.x !== undefined ? { x: opts.x } : {}),
    ...(opts.z !== undefined ? { z: opts.z } : {}),
    ...(opts.placeId ? { placeId: opts.placeId } : {}),
    ...(districtId ? { districtId } : {}),
    ...(utilityKind ? { utilityKind } : {}),
    ...(repairDueAt !== undefined ? { repairDueAt } : {}),
    ...(dispatchCrew ? { repairCrewDispatched: true } : {}),
    ...(brokenSpotId ? { brokenSpotId } : {}),
  });

  const salvaged: { itemId: Id; qty: number }[] = [];
  if (justBroke && opts.dropSalvage !== false) {
    for (const drop of resolveSalvageDrops(game, materialId)) {
      if (game.world.characters[actorId]) game.give(actorId, drop.itemId, drop.qty);
      salvaged.push(drop);
    }
  }

  let triggeredFault: UtilityFaultKind | undefined;
  if (justBroke && utilityKind && districtId) {
    triggerUtilityFault(game, utilityKind, opts.targetId, districtId, opts.placeId, repairDueAt, opts.x, opts.z);
    triggeredFault = utilityKind;
  }

  let consequence: StructureDamageResult['consequence'];
  if (justBroke && perm.incursConsequence) {
    const place = opts.placeId ? game.world.places[opts.placeId] : undefined;
    if (place) {
      const owner = Object.values(game.world.characters).find((c) => c.id !== actorId && !c.isPlayer && (owns(place, c.id) || c.homeId === place.id));
      if (owner) {
        game.relate(owner.id, actorId, { affection: -8 });
        game.remember(owner.id, [actorId], `Saw ${label} damaged on their property.`, { kind: 'conflict', salience: 5 });
      }
    }
    const parts: string[] = [];
    if (triggeredFault) parts.push(`${triggeredFault} outage triggered`);
    if (owed > 0) parts.push(`fine owed`);
    if (dispatchCrew) parts.push(`repair crew dispatched`);
    const notice = parts.length ? `${label} broken (${parts.join(', ')}).` : `${label} broken.`;
    consequence = { owed, crewDispatched: dispatchCrew, notice };
    if (game.world.characters[actorId]?.isPlayer) game.narrate(notice, 'warn');
  }

  const record = structureIntegrityAt(game.world, opts.targetId);
  return { ok: true, record, justBroke, salvaged, utilityFault: triggeredFault, consequence };
}

export interface RepairRequirements {
  requiredToolTag: string;
  requiredToolLabel: string;
  minSkill: number;
  requiredMaterials: { itemId: Id; qty: number }[];
  serviceCost: number;
  canSelfRepair: boolean;
  missingReasons: string[];
}

/** Realistic tool, skill, and material prerequisites for repairing a damaged structure, plus call-for-help cost. */
export function repairRequirementsFor(game: Game, rec: StructureIntegrityRecord, actorId: Id = game.player.id): RepairRequirements {
  const mat = materialOf(game, rec.materialId);
  const category = mat?.category ?? 'wood';
  const requiredToolTag =
    rec.utilityKind || category === 'metal' || category === 'glass' ? 'tool:fixing' : category === 'fabric' ? 'tool:sewing' : 'tool:hammer';
  const requiredToolLabel = requiredToolTag === 'tool:fixing' ? 'repair tools' : requiredToolTag === 'tool:sewing' ? 'a sewing kit' : 'a hammer';
  const minSkill = rec.utilityKind ? 18 : category === 'metal' ? 10 : category === 'wood' || category === 'masonry' || category === 'stone' ? 5 : 0;

  const requiredMaterials = resolveSalvageDrops(game, rec.materialId, { ratio: 0.5 }).slice(0, 1);
  const left = game.world.flags.worldKit === 'ruined';
  const actor = game.world.characters[actorId];
  const free = sandboxRulesOf(game).freeEdit || !!actor?.flags.sandbox;
  const serviceCost = left || free ? 0 : rec.utilityKind ? 85 : Math.max(25, Math.round(rec.maxIntegrity * 0.45));

  if (free) {
    return { requiredToolTag, requiredToolLabel, minSkill, requiredMaterials, serviceCost, canSelfRepair: true, missingReasons: [] };
  }

  const missingReasons: string[] = [];
  const inv = actor?.inventory ?? {};
  const hasTool = Object.entries(inv).some(([id, n]) => n > 0 && !!game.content.items.get(id)?.tags.includes(requiredToolTag));
  if (!hasTool) missingReasons.push(`Needs ${requiredToolLabel}`);

  if (minSkill > 0 && game.content.stats.has('skill.making')) {
    const skill = game.stat(actorId, 'skill.making');
    if (skill < minSkill) missingReasons.push(`Needs Making skill ${minSkill} (you have ${Math.floor(skill)})`);
  }

  for (const m of requiredMaterials) {
    const have = inv[m.itemId] ?? 0;
    if (have < m.qty) {
      const label = game.content.items.get(m.itemId)?.label ?? m.itemId;
      missingReasons.push(`Needs ${m.qty}× ${label}`);
    }
  }

  return {
    requiredToolTag,
    requiredToolLabel,
    minSkill,
    requiredMaterials,
    serviceCost,
    canSelfRepair: missingReasons.length === 0,
    missingReasons,
  };
}

/** Call a technician/repair service when the player lacks tools, skill, or materials. */
export function callRepairService(
  game: Game,
  targetId: string,
  opts?: { actorId?: Id },
): { ok: boolean; cost: number; reason?: string; notice?: string } {
  const actorId = opts?.actorId ?? game.player.id;
  const rec = structureIntegrityAt(game.world, targetId);
  if (!rec) return { ok: false, cost: 0, reason: 'Nothing here needs repair.' };
  const req = repairRequirementsFor(game, rec, actorId);
  const free = sandboxRulesOf(game).freeShopping || sandboxRulesOf(game).freeEdit || !!game.world.characters[actorId]?.flags.sandbox;
  const cost = free ? 0 : req.serviceCost;
  if (cost > 0 && game.stat(actorId, MONEY) < cost) {
    return { ok: false, cost, reason: `Needs ${money(cost)} to call a repair technician.` };
  }
  if (cost > 0) {
    pay(game, actorId, -cost, { with: 'Repair Service', category: 'fees', note: rec.label });
  }
  repairStructure(game, targetId, { full: true, actorId, crew: true });
  const notice = cost > 0 ? `A technician arrived and repaired ${rec.label} (${money(cost)}).` : `A technician arrived and repaired ${rec.label}.`;
  if (game.world.characters[actorId]?.isPlayer) game.narrate(notice, 'good');
  return { ok: true, cost, notice };
}

/** Repair a damaged or broken structure. Full repair clears `brokenThings` and any utility fault it caused. */
export function repairStructure(
  game: Game,
  targetId: string,
  opts?: { amount?: number; full?: boolean; actorId?: Id; crew?: boolean; checkRequirements?: boolean },
): boolean {
  const rec = structureIntegrityAt(game.world, targetId);
  if (!rec) return false;
  const actorId = opts?.actorId ?? game.player.id;
  if (opts?.checkRequirements && !opts.crew) {
    const req = repairRequirementsFor(game, rec, actorId);
    if (!req.canSelfRepair) return false;
    if (!sandboxRulesOf(game).freeEdit && !game.world.characters[actorId]?.flags.sandbox) {
      for (const m of req.requiredMaterials) {
        if (game.world.characters[actorId]) game.give(actorId, m.itemId, -m.qty);
      }
      if (game.content.stats.has('skill.making') && game.world.characters[actorId]) {
        game.addStats(actorId, { 'skill.making': 2 });
      }
    }
  }
  const full = opts?.full || (opts?.amount !== undefined && rec.integrity + Math.round(opts.amount) >= rec.maxIntegrity);
  game.emit('world.structure.repair', {
    targetId,
    ...(opts?.amount !== undefined ? { amount: opts.amount } : {}),
    ...(opts?.full ? { full: true } : {}),
    ...(opts?.actorId ? { actorId: opts.actorId } : {}),
    ...(opts?.crew ? { crew: true } : {}),
  });
  if (full) {
    if (rec.brokenSpotId) mendThing(game, rec.brokenSpotId);
    if (rec.utilityFaultActive) clearUtilityFault(game, rec);
  }
  return true;
}

const STRUCTURE_VERBS: readonly WorldVerbDef[] = [
  {
    id: 'structure.break',
    label: 'Break / Dismantle',
    category: 'Build',
    modes: ['hands-on', 'queued'],
    targetKinds: ['structure', 'prop', 'vehicle', 'utility'],
    requiredTools: ['tool:hammer'],
    minutes: 20,
    interruptible: true,
  },
  {
    id: 'structure.salvage',
    label: 'Salvage materials',
    category: 'Build',
    modes: ['hands-on', 'queued', 'managed'],
    targetKinds: ['structure', 'prop', 'vehicle'],
    minutes: 25,
    interruptible: true,
  },
  {
    id: 'structure.repair',
    label: 'Repair damage',
    category: 'Damage',
    modes: ['hands-on', 'queued', 'managed'],
    targetKinds: ['structure', 'prop', 'vehicle', 'utility'],
    minutes: 30,
    interruptible: true,
  },
];

export function registerStructureDamage(api: ModApi): void {
  const verbs = api.registry<WorldVerbDef>(WORLD_VERBS_REGISTRY);
  for (const v of STRUCTURE_VERBS) verbs.add(v);

  api.event<StructureDamageEvent>({
    id: 'world.structure.damage',
    reduce(world, d) {
      const prevMap = structureDamageMapOf(world);
      const nextMap: Record<string, StructureIntegrityRecord> = prevMap === EMPTY_DAMAGE ? {} : { ...prevMap };
      const prev = nextMap[d.targetId];
      const maxIntegrity = prev?.maxIntegrity ?? d.maxIntegrity ?? 100;
      const integrity = Math.max(0, (prev?.integrity ?? maxIntegrity) - Math.max(1, Math.round(d.amount)));
      const broken = integrity === 0;
      nextMap[d.targetId] = {
        id: d.targetId,
        targetKind: d.targetKind,
        label: d.label ?? prev?.label ?? d.targetKind,
        materialId: d.materialId ?? prev?.materialId ?? inferMaterialForKind(d.targetKind),
        integrity,
        maxIntegrity,
        broken,
        damagedAt: prev?.damagedAt ?? world.time,
        ...(broken ? { brokenAt: prev?.brokenAt ?? world.time } : {}),
        ...(d.x !== undefined ? { x: d.x } : prev?.x !== undefined ? { x: prev.x } : {}),
        ...(d.z !== undefined ? { z: d.z } : prev?.z !== undefined ? { z: prev.z } : {}),
        ...(d.placeId ? { placeId: d.placeId } : prev?.placeId ? { placeId: prev.placeId } : {}),
        ...(d.districtId ? { districtId: d.districtId } : prev?.districtId ? { districtId: prev.districtId } : {}),
        lastCause: d.cause,
        ...(d.actorId ? { lastActorId: d.actorId } : prev?.lastActorId ? { lastActorId: prev.lastActorId } : {}),
        ...(d.utilityKind ? { utilityKind: d.utilityKind } : prev?.utilityKind ? { utilityKind: prev.utilityKind } : {}),
        ...(broken && (d.utilityKind || prev?.utilityKind) ? { utilityFaultActive: true } : {}),
        ...(d.repairDueAt !== undefined ? { repairDueAt: d.repairDueAt } : prev?.repairDueAt !== undefined ? { repairDueAt: prev.repairDueAt } : {}),
        ...(d.repairCrewDispatched || prev?.repairCrewDispatched ? { repairCrewDispatched: true } : {}),
        ...(d.brokenSpotId ? { brokenSpotId: d.brokenSpotId } : prev?.brokenSpotId ? { brokenSpotId: prev.brokenSpotId } : {}),
      };
      world.flags[STRUCTURE_DAMAGE_FLAG] = nextMap as never;
    },
  });

  api.event<StructureRepairEvent>({
    id: 'world.structure.repair',
    reduce(world, d) {
      const prevMap = structureDamageMapOf(world);
      const prev = prevMap[d.targetId];
      if (!prev) return;
      const nextMap: Record<string, StructureIntegrityRecord> = { ...prevMap };
      const nextIntegrity = d.full
        ? prev.maxIntegrity
        : Math.min(prev.maxIntegrity, prev.integrity + Math.max(1, Math.round(d.amount ?? prev.maxIntegrity)));
      if (nextIntegrity >= prev.maxIntegrity) {
        delete nextMap[d.targetId];
      } else {
        nextMap[d.targetId] = {
          ...prev,
          integrity: nextIntegrity,
          broken: false,
          utilityFaultActive: false,
        };
      }
      if (Object.keys(nextMap).length === 0) delete world.flags[STRUCTURE_DAMAGE_FLAG];
      else world.flags[STRUCTURE_DAMAGE_FLAG] = nextMap as never;
    },
  });

  api.system({
    id: 'core-life.repair-crews',
    every: 240,
    offset: 30,
    run(game) {
      if (!game.world.flags[STRUCTURE_DAMAGE_FLAG]) return;
      const now = game.world.time;
      const playerDistrict = game.world.places[game.player.location]?.district;
      for (const rec of Object.values(structureDamageMapOf(game.world))) {
        if (!rec.repairCrewDispatched || rec.repairDueAt === undefined || now < rec.repairDueAt) continue;
        if (repairStructure(game, rec.id, { full: true, crew: true }) && rec.districtId && rec.districtId === playerDistrict) {
          game.narrate(`A town repair crew restored ${rec.label}.`, 'good');
        }
      }
    },
  });
}
