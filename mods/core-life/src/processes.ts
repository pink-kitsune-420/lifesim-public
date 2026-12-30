// Unified process graph (`processes`) and Economy Realism (`economy.realism`: Cozy / Living / Hardcore).
// Consolidates `extract -> transport -> refine -> fabricate -> consume -> reclaim` with automatic
// backward-compatible shims for `crafting-recipes` and `salvage`.
// Pure deterministic conservation — zero `game.rng` mutation.

import type { Game, Id, ModApi } from '@lifesim/engine';
import { gasOf } from './gas';
import { hasPower } from './mains';
import { sandboxRulesOf } from './sandbox-rules';
import { dryAt } from './taps';
import { inferWorldEraFamily } from './world-profile';

export const PROCESSES_REGISTRY = 'processes';
export const ECONOMY_REALISM_OPTION = 'economy.realism';

export type EconomyRealismMode = 'cozy' | 'living' | 'hardcore';
export type ProcessStage = 'extract' | 'transport' | 'refine' | 'fabricate' | 'consume' | 'reclaim';

export interface ProcessIO {
  itemId?: Id;
  tag?: string;
  qty: number;
  fallbackItemId?: Id;
  label?: string;
}

export interface ProcessUtilityDraw {
  power?: boolean;
  water?: boolean;
  fuel?: boolean;
  vent?: boolean;
}

export interface ProcessDef {
  id: Id;
  label: string;
  stage: ProcessStage;
  description?: string;
  inputs: readonly ProcessIO[];
  outputs: readonly ProcessIO[];
  byproducts?: readonly ProcessIO[];
  minutes: number;
  workstationTag?: string;
  requiredTools?: readonly string[];
  requiredSkill?: { id: Id; min: number; xp?: number };
  requiresKnowledge?: Id;
  utilities?: ProcessUtilityDraw;
  eraTags?: readonly string[];
  legacyCraftingId?: Id;
}

export interface ProcessBatchResult {
  ok: boolean;
  reason?: string;
  batchesRun: number;
  consumed: Record<Id, number>;
  produced: Record<Id, number>;
  byproducts: Record<Id, number>;
  minutes: number;
}

export const CORE_PROCESSES: readonly ProcessDef[] = [
  // Extract
  {
    id: 'proc.extract.ore',
    label: 'Extract raw iron ore',
    stage: 'extract',
    inputs: [],
    outputs: [{ itemId: 'raw-ore', qty: 2, fallbackItemId: 'salvage.metal' }],
    byproducts: [{ itemId: 'building-stone', qty: 1, fallbackItemId: 'salvage.stone' }],
    minutes: 45,
    workstationTag: 'mine',
    requiredTools: ['tool:digging'],
  },
  {
    id: 'proc.extract.coal',
    label: 'Extract fuel coal',
    stage: 'extract',
    inputs: [],
    outputs: [{ itemId: 'coal-seam', qty: 2, fallbackItemId: 'salvage.rubble' }],
    minutes: 40,
    workstationTag: 'mine',
    requiredTools: ['tool:digging'],
  },
  {
    id: 'proc.extract.stone',
    label: 'Quarry building stone',
    stage: 'extract',
    inputs: [],
    outputs: [{ itemId: 'building-stone', qty: 2, fallbackItemId: 'salvage.stone' }],
    minutes: 40,
    workstationTag: 'mine',
  },
  {
    id: 'proc.extract.clay',
    label: 'Dig raw clay',
    stage: 'extract',
    inputs: [],
    outputs: [{ itemId: 'clay', qty: 2, fallbackItemId: 'salvage.rubble' }],
    minutes: 30,
    workstationTag: 'mine',
  },
  {
    id: 'proc.extract.timber',
    label: 'Harvest timber',
    stage: 'extract',
    inputs: [],
    outputs: [{ itemId: 'planks', qty: 2, fallbackItemId: 'salvage.wood' }],
    minutes: 35,
    workstationTag: 'sawmill',
  },
  // Refine
  {
    id: 'proc.refine.iron',
    label: 'Smelt iron ingot',
    stage: 'refine',
    inputs: [
      { itemId: 'raw-ore', qty: 2, fallbackItemId: 'salvage.metal' },
      { itemId: 'coal-seam', qty: 1, fallbackItemId: 'salvage.rubble' },
    ],
    outputs: [{ itemId: 'iron-ingot', qty: 1, fallbackItemId: 'scrap-metal' }],
    byproducts: [{ itemId: 'salvage.rubble', qty: 1 }],
    minutes: 50,
    workstationTag: 'smelter',
    utilities: { fuel: true, vent: true },
  },
  {
    id: 'proc.refine.steel',
    label: 'Refine steel plate',
    stage: 'refine',
    inputs: [
      { itemId: 'iron-ingot', qty: 2, fallbackItemId: 'scrap-metal' },
      { itemId: 'coal-seam', qty: 1, fallbackItemId: 'salvage.rubble' },
    ],
    outputs: [{ itemId: 'steel-plate', qty: 1, fallbackItemId: 'salvage.metal' }],
    byproducts: [{ itemId: 'salvage.rubble', qty: 1 }],
    minutes: 60,
    workstationTag: 'smelter',
    utilities: { power: true, fuel: true, vent: true },
    eraTags: ['industrial', 'modern', 'scifi'],
  },
  {
    id: 'proc.refine.bricks',
    label: 'Fire masonry bricks',
    stage: 'refine',
    inputs: [{ itemId: 'clay', qty: 2, fallbackItemId: 'salvage.rubble' }],
    outputs: [{ itemId: 'building-stone', qty: 2, fallbackItemId: 'salvage.stone' }],
    minutes: 45,
    workstationTag: 'kiln',
    utilities: { fuel: true, vent: true },
  },
  {
    id: 'proc.refine.planks',
    label: 'Mill salvaged timber',
    stage: 'refine',
    inputs: [{ itemId: 'salvage.wood', qty: 1 }],
    outputs: [{ itemId: 'planks', qty: 2, fallbackItemId: 'salvage.wood' }],
    minutes: 30,
    workstationTag: 'sawmill',
  },
  {
    id: 'proc.refine.cloth',
    label: 'Weave cloth from wool',
    stage: 'refine',
    inputs: [{ itemId: 'raw-wool', qty: 1, fallbackItemId: 'salvage.cloth' }],
    outputs: [{ itemId: 'scrap-cloth', qty: 2, fallbackItemId: 'salvage.cloth' }],
    minutes: 40,
    workstationTag: 'loom',
  },
  // Fabricate
  {
    id: 'proc.fabricate.parts',
    label: 'Machine spare parts',
    stage: 'fabricate',
    inputs: [{ itemId: 'scrap-metal', qty: 1, fallbackItemId: 'salvage.metal' }],
    outputs: [{ itemId: 'spare-parts', qty: 2, fallbackItemId: 'salvage.parts' }],
    minutes: 35,
    workstationTag: 'lathe',
    requiredSkill: { id: 'skill.making', min: 8, xp: 3 },
    utilities: { power: true },
  },
  {
    id: 'proc.fabricate.nails',
    label: 'Forge nails',
    stage: 'fabricate',
    inputs: [{ itemId: 'scrap-metal', qty: 1, fallbackItemId: 'salvage.metal' }],
    outputs: [{ itemId: 'nails', qty: 3, fallbackItemId: 'salvage.metal' }],
    minutes: 25,
    workstationTag: 'anvil',
  },
  {
    id: 'proc.fabricate.toolbox',
    label: 'Assemble repair toolbox',
    stage: 'fabricate',
    inputs: [
      { itemId: 'planks', qty: 1, fallbackItemId: 'salvage.wood' },
      { itemId: 'scrap-metal', qty: 1, fallbackItemId: 'salvage.metal' },
      { itemId: 'spare-parts', qty: 1, fallbackItemId: 'salvage.parts' },
    ],
    outputs: [{ itemId: 'toolbox', qty: 1, fallbackItemId: 'salvage.parts' }],
    minutes: 60,
    workstationTag: 'bench',
    requiredSkill: { id: 'skill.making', min: 15, xp: 5 },
  },
  {
    id: 'proc.fabricate.glass',
    label: 'Cast glass panes',
    stage: 'fabricate',
    inputs: [{ itemId: 'terrain.sand', qty: 2, fallbackItemId: 'salvage.rubble' }],
    outputs: [{ itemId: 'salvage.glass', qty: 2 }],
    minutes: 45,
    workstationTag: 'kiln',
    utilities: { fuel: true, vent: true },
  },
  // Reclaim
  {
    id: 'proc.reclaim.metal',
    label: 'Reclaim scrap metal',
    stage: 'reclaim',
    inputs: [{ itemId: 'salvage.metal', qty: 1 }],
    outputs: [{ itemId: 'scrap-metal', qty: 2, fallbackItemId: 'salvage.metal' }],
    minutes: 20,
    workstationTag: 'bench',
    requiredTools: ['tool:hammer'],
  },
  {
    id: 'proc.reclaim.wood',
    label: 'Reclaim salvaged timber',
    stage: 'reclaim',
    inputs: [{ itemId: 'salvage.wood', qty: 1 }],
    outputs: [{ itemId: 'planks', qty: 2, fallbackItemId: 'salvage.wood' }],
    minutes: 20,
    workstationTag: 'bench',
    requiredTools: ['tool:hammer'],
  },
];

/** Active Economy Realism mode (`cozy` / `living` / `hardcore`), falling back cleanly from `economy.supply`. */
export function economyRealismOf(game: Game): EconomyRealismMode {
  if (game.content.worldOptions.has(ECONOMY_REALISM_OPTION)) {
    const v = game.option<string>(ECONOMY_REALISM_OPTION);
    if (v === 'cozy' || v === 'living' || v === 'hardcore') return v;
  }
  if (game.content.worldOptions.has('economy.supply')) {
    const s = game.option<string>('economy.supply');
    if (s === 'abundant') return 'cozy';
    if (s === 'strict') return 'hardcore';
  }
  return 'living';
}

export function resolveProcessItemId(game: Game, io: ProcessIO): Id | null {
  if (io.itemId && game.content.items.has(io.itemId)) return io.itemId;
  if (io.fallbackItemId && game.content.items.has(io.fallbackItemId)) return io.fallbackItemId;
  if (io.tag) {
    const match = game.content.items.all().find((it) => it.tags.includes(io.tag!));
    if (match) return match.id;
  }
  return null;
}

interface LegacyCraftingLike {
  id: Id;
  label: string;
  description?: string;
  needs?: readonly { item?: Id; tag?: string; n?: number; label?: string }[];
  tools?: readonly { tag?: string }[];
  makes?: { item: Id; n?: number };
  minutes?: number;
  skill?: Id;
  hard?: number;
  at?: readonly string[];
}

interface LegacySalvageLike {
  id: Id;
  item?: Id;
  tag?: string;
  gives?: Readonly<Record<Id, number>>;
  tools?: readonly { tag?: string }[];
  minutes?: number;
}

function legacyShims(game: Game, existingIds: Set<Id>): ProcessDef[] {
  const out: ProcessDef[] = [];
  const craftReg = game.content.customRegistry<LegacyCraftingLike>('crafting-recipes');
  if (craftReg) {
    for (const r of craftReg.all()) {
      const id = `shim.craft.${r.id}`;
      if (existingIds.has(id) || !r.makes) continue;
      out.push({
        id,
        label: r.label,
        stage: 'fabricate',
        description: r.description,
        inputs: (r.needs ?? []).map((n) => ({ itemId: n.item, tag: n.tag, qty: n.n ?? 1, label: n.label })),
        outputs: [{ itemId: r.makes.item, qty: r.makes.n ?? 1 }],
        minutes: r.minutes ?? 30,
        workstationTag: r.at?.[0] ?? 'bench',
        requiredTools: (r.tools ?? []).map((t) => t.tag).filter((t): t is string => !!t),
        ...(r.skill && r.hard ? { requiredSkill: { id: r.skill, min: Math.min(40, Math.round(r.hard * 0.5)) } } : {}),
        legacyCraftingId: r.id,
      });
    }
  }
  const salvReg = game.content.customRegistry<LegacySalvageLike>('salvage');
  if (salvReg) {
    for (const s of salvReg.all()) {
      const id = `shim.salvage.${s.id}`;
      if (existingIds.has(id) || !s.gives) continue;
      out.push({
        id,
        label: `Salvage ${s.id}`,
        stage: 'reclaim',
        inputs: [{ itemId: s.item, tag: s.tag, qty: 1 }],
        outputs: Object.entries(s.gives).map(([itemId, qty]) => ({ itemId, qty })),
        minutes: s.minutes ?? 20,
        workstationTag: 'bench',
        requiredTools: (s.tools ?? []).map((t) => t.tag).filter((t): t is string => !!t),
      });
    }
  }
  return out;
}

export function processesOf(
  game: Game,
  opts?: { stage?: ProcessStage; workstationTag?: string; includeShims?: boolean; era?: string },
): ProcessDef[] {
  const base = [...(game.content.customRegistry<ProcessDef>(PROCESSES_REGISTRY)?.all() ?? [])];
  const ids = new Set(base.map((p) => p.id));
  const combined = opts?.includeShims === false ? base : [...base, ...legacyShims(game, ids)];
  const eraFilter = opts?.era === 'all' ? null : (opts?.era ?? inferWorldEraFamily(game.world));
  return combined.filter((p) => {
    if (opts?.stage && p.stage !== opts.stage) return false;
    if (opts?.workstationTag && p.workstationTag !== opts.workstationTag) return false;
    if (eraFilter && p.eraTags?.length && !p.eraTags.includes(eraFilter)) return false;
    return true;
  });
}

export function processById(game: Game, id: Id): ProcessDef | undefined {
  const direct = game.content.customRegistry<ProcessDef>(PROCESSES_REGISTRY)?.get(id);
  if (direct) return direct;
  return processesOf(game, { era: 'all', includeShims: true }).find((p) => p.id === id);
}

/**
 * Execute one or more batches of a unified process with strict deterministic conservation.
 * Zero `game.rng` mutation. Uses `stockPool` when provided, otherwise the actor's inventory.
 */
export function runProcessBatch(
  game: Game,
  processId: Id,
  opts?: {
    actorId?: Id;
    stockPool?: Record<Id, number>;
    placeId?: Id;
    batches?: number;
    ignoreUtilities?: boolean;
    ignoreTools?: boolean;
    ventInstalled?: boolean;
  },
): ProcessBatchResult {
  const proc = processById(game, processId);
  if (!proc) return { ok: false, reason: `Unknown process "${processId}".`, batchesRun: 0, consumed: {}, produced: {}, byproducts: {}, minutes: 0 };
  const batches = Math.max(1, Math.trunc(opts?.batches ?? 1));
  const actorId = opts?.actorId ?? game.player.id;
  const realism = economyRealismOf(game);
  const free = sandboxRulesOf(game).freeEdit || !!game.world.characters[actorId]?.flags.sandbox;
  const pool = opts?.stockPool;

  // Check utility availability under Living / Hardcore
  if (!opts?.ignoreUtilities && !free && realism !== 'cozy' && proc.utilities && opts?.placeId) {
    if (proc.utilities.power && !hasPower(game.world, opts.placeId)) {
      return { ok: false, reason: 'Halted: no power at this facility.', batchesRun: 0, consumed: {}, produced: {}, byproducts: {}, minutes: 0 };
    }
    if (proc.utilities.water && dryAt(game.world, opts.placeId)) {
      return { ok: false, reason: 'Halted: water supply is dry.', batchesRun: 0, consumed: {}, produced: {}, byproducts: {}, minutes: 0 };
    }
    if (proc.utilities.vent && opts.ventInstalled === false) {
      return {
        ok: false,
        reason: 'Halted: ventilation hood or flue required.',
        batchesRun: 0,
        consumed: {},
        produced: {},
        byproducts: {},
        minutes: 0,
      };
    }
    if (proc.utilities.fuel) {
      const hasGasOrFuel =
        !gasOf(game.world).cuts[game.world.places[opts.placeId]?.district ?? ''] ||
        ((pool ? pool['coal-seam'] : game.world.characters[actorId]?.inventory['coal-seam']) ?? 0) > 0;
      if (!hasGasOrFuel && realism === 'hardcore') {
        return { ok: false, reason: 'Halted: no fuel or gas supply.', batchesRun: 0, consumed: {}, produced: {}, byproducts: {}, minutes: 0 };
      }
    }
  }

  // Check tools & skill when an actor runs it directly
  if (!opts?.ignoreTools && !free && realism !== 'cozy' && !pool && game.world.characters[actorId]) {
    const inv = game.world.characters[actorId]!.inventory;
    for (const tag of proc.requiredTools ?? []) {
      const has = Object.entries(inv).some(([id, n]) => n > 0 && !!game.content.items.get(id)?.tags.includes(tag));
      if (!has) {
        return {
          ok: false,
          reason: `Missing required tool (${tag.replace(/^tool:/, '')}).`,
          batchesRun: 0,
          consumed: {},
          produced: {},
          byproducts: {},
          minutes: 0,
        };
      }
    }
    if (proc.requiredSkill && game.content.stats.has(proc.requiredSkill.id)) {
      const cur = game.stat(actorId, proc.requiredSkill.id);
      if (cur < proc.requiredSkill.min) {
        return {
          ok: false,
          reason: `Requires ${proc.requiredSkill.id.replace(/^skill\./, '')} level ${proc.requiredSkill.min} (you have ${Math.floor(cur)}).`,
          batchesRun: 0,
          consumed: {},
          produced: {},
          byproducts: {},
          minutes: 0,
        };
      }
    }
  }

  // Resolve and verify inputs (exact mass conservation across Cozy / Living / Hardcore)
  const resolvedIn: { itemId: Id; qty: number }[] = [];
  for (const io of proc.inputs) {
    const itemId = resolveProcessItemId(game, io);
    if (!itemId) {
      return {
        ok: false,
        reason: `Unavailable input item (${io.itemId ?? io.tag}).`,
        batchesRun: 0,
        consumed: {},
        produced: {},
        byproducts: {},
        minutes: 0,
      };
    }
    const qty = Math.max(1, Math.round(io.qty * batches));
    const have = pool ? (pool[itemId] ?? 0) : (game.world.characters[actorId]?.inventory[itemId] ?? 0);
    if (have < qty) {
      const label = game.content.items.get(itemId)?.label ?? itemId;
      return {
        ok: false,
        reason: `Short on ${label} (need ${qty}, have ${have}).`,
        batchesRun: 0,
        consumed: {},
        produced: {},
        byproducts: {},
        minutes: 0,
      };
    }
    resolvedIn.push({ itemId, qty });
  }

  const consumed: Record<Id, number> = {};
  for (const r of resolvedIn) {
    if (pool) pool[r.itemId] = Math.max(0, (pool[r.itemId] ?? 0) - r.qty);
    else if (game.world.characters[actorId]) game.give(actorId, r.itemId, -r.qty);
    consumed[r.itemId] = (consumed[r.itemId] ?? 0) + r.qty;
  }

  const produced: Record<Id, number> = {};
  for (const io of proc.outputs) {
    const itemId = resolveProcessItemId(game, io);
    if (!itemId) continue;
    const qty = Math.max(1, Math.round(io.qty * batches));
    if (pool) pool[itemId] = (pool[itemId] ?? 0) + qty;
    else if (game.world.characters[actorId]) game.give(actorId, itemId, qty);
    produced[itemId] = (produced[itemId] ?? 0) + qty;
  }

  const byproducts: Record<Id, number> = {};
  for (const io of proc.byproducts ?? []) {
    const itemId = resolveProcessItemId(game, io);
    if (!itemId) continue;
    const qty = Math.max(1, Math.round(io.qty * batches));
    if (pool) pool[itemId] = (pool[itemId] ?? 0) + qty;
    else if (game.world.characters[actorId]) game.give(actorId, itemId, qty);
    byproducts[itemId] = (byproducts[itemId] ?? 0) + qty;
  }

  if (!pool && proc.requiredSkill?.xp && game.content.stats.has(proc.requiredSkill.id) && game.world.characters[actorId]) {
    game.addStats(actorId, { [proc.requiredSkill.id]: proc.requiredSkill.xp * batches });
  }

  return { ok: true, batchesRun: batches, consumed, produced, byproducts, minutes: proc.minutes * batches };
}

export function registerProcesses(api: ModApi): void {
  const reg = api.defineRegistry<ProcessDef>(PROCESSES_REGISTRY);
  for (const p of CORE_PROCESSES) reg.add(p);

  api.worldOption({
    id: ECONOMY_REALISM_OPTION,
    anytime: true,
    label: 'Economy realism',
    type: 'select',
    default: 'living',
    description:
      'Cozy: softens utility outages & skill gates. Living: working supply chains with real outages & shortages. Hardcore: strict zero-fallback conservation.',
    options: [
      { value: 'cozy', label: 'Cozy (forgiving)' },
      { value: 'living', label: 'Living (default)' },
      { value: 'hardcore', label: 'Hardcore (strict conservation)' },
    ],
  });
}
