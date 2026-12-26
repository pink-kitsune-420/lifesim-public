// Off-world hydroponics, moonlit ley-terrariums, Colony Pantry, and autonomous daily colonist production.
// Entirely event-sourced so `Game.replay(content, game.log)` reproduces every harvest, trickle, and auto-patch identically.
import { money, type Game, type Id, type ModApi, type World } from '@lifesim/engine';
import { groundAt, groundsOf, type Ground, type LivingActDef } from '@lifesim/mod-core-life';
import { colonyResidentsOf, colonistsOnGround, habitatDomesOnGround } from './crew';
import { isArcaneIsruGround, isruReserveOf } from './isru';

export const COLONY_PANTRY = 'colonyPantry';
export const COLONY_REPORTS = 'colonyReports';
export const HYDRO_HARVESTS = 'hydroHarvests';
export const COLONY_LAST_DAY = 'colonyLastDay';

const PATCH_ITEMS: readonly Id[] = ['hull-patch', 'crystal-seal'];
const ISRU_PER_COLONIST_DAY = 15;

export interface ColonyPantry {
  items: Record<Id, number>;
  updatedAt: number;
}

export interface ColonyReport {
  groundId: Id;
  day: number;
  isruAdded: number;
  cropsAdded: number;
  breachPatched?: string;
  summary: string;
}

export interface ColonyDigest {
  groundId: Id;
  groundName: string;
  arcane: boolean;
  colonistCount: number;
  dailyIsru: number;
  pantryItems: Record<Id, number>;
  totalCrops: number;
  stockedPatches: number;
  lastReport?: ColonyReport;
}

interface HouseBreachLite {
  id: Id;
  name: string;
  district: Id;
  place?: Id;
  buildingClass?: string;
  worn?: Record<Id, number>;
  breach?: { pieceId: string; cause: string; severity: number; at: number };
}

export const colonyPantriesOf = (world: World): Record<Id, ColonyPantry> =>
  (world.flags[COLONY_PANTRY] as unknown as Record<Id, ColonyPantry> | undefined) ?? {};

export const colonyPantryOf = (world: World, groundId: Id | null): Record<Id, number> =>
  groundId ? (colonyPantriesOf(world)[groundId]?.items ?? {}) : {};

export const colonyReportsOf = (world: World): Record<Id, ColonyReport> =>
  (world.flags[COLONY_REPORTS] as unknown as Record<Id, ColonyReport> | undefined) ?? {};

const hydroHarvestsOf = (world: World): Record<Id, number> => (world.flags[HYDRO_HARVESTS] as unknown as Record<Id, number> | undefined) ?? {};

export function hydroCropForGround(game: Game, ground: Ground | null, dayIndex = 0): Id {
  const arcane = isArcaneIsruGround(game, ground);
  if (arcane) return Math.abs(dayIndex) % 2 === 0 ? 'moonberry' : 'starlight-herb';
  if (ground?.kit === 'martian') return Math.abs(dayIndex) % 2 === 0 ? 'martian-tubers' : 'hydro-greens';
  return Math.abs(dayIndex) % 2 === 0 ? 'hydro-greens' : 'martian-tubers';
}

export function canHarvestHydroponics(game: Game, groundId: Id | null): boolean {
  if (!groundId) return false;
  if (habitatDomesOnGround(game.world, groundId).length === 0) return false;
  const day = Math.floor(game.world.time / 1440);
  return hydroHarvestsOf(game.world)[groundId] !== day;
}

export function colonyDigestsOf(game: Game): ColonyDigest[] {
  const world = game.world;
  const grounds = groundsOf(world);
  const reports = colonyReportsOf(world);
  const ids = new Set<Id>();

  for (const r of Object.values(colonyResidentsOf(world))) ids.add(r.groundId);
  for (const [gid, p] of Object.entries(colonyPantriesOf(world))) {
    if (Object.values(p.items).some((q) => q > 0)) ids.add(gid);
  }
  for (const gid of Object.keys(grounds)) {
    if (gid !== 'earth' && gid !== 'open-space' && habitatDomesOnGround(world, gid).length > 0) ids.add(gid);
  }

  const out: ColonyDigest[] = [];
  for (const gid of ids) {
    const g = grounds[gid] ?? null;
    const cols = colonistsOnGround(world, gid);
    const items = colonyPantryOf(world, gid);
    let totalCrops = 0;
    let stockedPatches = 0;
    for (const [itemId, qty] of Object.entries(items)) {
      if (qty <= 0) continue;
      if (PATCH_ITEMS.includes(itemId)) stockedPatches += qty;
      else totalCrops += qty;
    }
    out.push({
      groundId: gid,
      groundName: g?.name ?? gid,
      arcane: isArcaneIsruGround(game, g),
      colonistCount: cols.length,
      dailyIsru: cols.length * ISRU_PER_COLONIST_DAY,
      pantryItems: items,
      totalCrops,
      stockedPatches,
      ...(reports[gid] ? { lastReport: reports[gid] } : {}),
    });
  }

  return out.sort((a, b) => b.colonistCount - a.colonistCount || a.groundName.localeCompare(b.groundName));
}

export function tickColonies(game: Game): void {
  const day = Math.floor(game.world.time / 1440);
  const lastDay = game.world.flags[COLONY_LAST_DAY] as number | undefined;
  const residents = Object.values(colonyResidentsOf(game.world));
  if (!residents.length) return;
  if (lastDay === undefined) {
    // Establish the starting day baseline so newly settled colonists produce after the first full day.
    game.emit('flag.set', { key: COLONY_LAST_DAY, value: day as never });
    return;
  }
  if (day <= lastDay) return;

  const byGround = new Map<Id, typeof residents>();
  for (const r of residents) {
    const arr = byGround.get(r.groundId) ?? [];
    arr.push(r);
    byGround.set(r.groundId, arr);
  }

  const grounds = groundsOf(game.world);
  const houses = game.content.isLoaded('building') ? (game.world.flags.houses as unknown as Record<Id, HouseBreachLite> | undefined) : undefined;

  for (const [groundId, cols] of byGround.entries()) {
    const g = grounds[groundId] ?? null;
    const isruAdded = cols.length * ISRU_PER_COLONIST_DAY;
    const cropsAdded = cols.length;
    const cropId = hydroCropForGround(game, g, day);

    game.emit('spacecraft.isru-reserve', { groundId, delta: isruAdded });
    game.emit('spacecraft.pantry-delta', { groundId, item: cropId, qty: cropsAdded });

    let breachPatched: string | undefined;
    const hasFixer = cols.some((c) => c.role === 'engineer' || c.role === 'arcanist');
    if (houses) {
      for (const h of Object.values(houses)) {
        if (h.buildingClass !== 'habitat-dome' || !h.breach) continue;
        if (game.world.districts[h.district]?.ground !== groundId) continue;
        const pantry = colonyPantryOf(game.world, groundId);
        const patchId = PATCH_ITEMS.find((id) => (pantry[id] ?? 0) > 0);
        if (hasFixer && patchId) {
          game.emit('spacecraft.pantry-delta', { groundId, item: patchId, qty: -1 });
          game.emit('building.house', {
            id: h.id,
            patch: { worn: { ...(h.worn ?? {}), [h.breach.pieceId]: 100 } },
            drop: ['breach'],
          });
          if (h.place && game.world.places[h.place]) {
            const tags = game.world.places[h.place]!.tags.filter((t) => t !== 'depressurized');
            if (!tags.includes('pressurized')) tags.push('pressurized');
            game.emit('place.update', { id: h.place, patch: { tags } });
          }
          breachPatched = h.name;
          game.as(game.world.playerId, () => {
            game.narrate(`Colony crew automatically sealed a pressure breach at ${h.name} using a stocked patch.`, 'good');
          });
        } else {
          game.as(game.world.playerId, () => {
            game.narrate(
              hasFixer
                ? `Colony alert: ${h.name} has a pressure breach and the Colony Pantry is out of hull patches / crystal seals.`
                : `Colony alert: ${h.name} on ${g?.name ?? groundId} has a pressure breach needing repair.`,
              'warn',
            );
          });
        }
      }
    }

    const cropLabel = game.content.items.get(cropId)?.label ?? cropId;
    const summary = `+${money(isruAdded)} ISRU, +${cropsAdded} ${cropLabel}${breachPatched ? `, sealed ${breachPatched}` : ''}`;
    game.emit('spacecraft.colony-report', {
      day,
      report: { groundId, day, isruAdded, cropsAdded, ...(breachPatched ? { breachPatched } : {}), summary },
    });
  }
}

export function registerColonies(api: ModApi): void {
  api.item({
    id: 'hydro-greens',
    label: 'Hydroponic Greens',
    price: 14,
    tags: ['food', 'snack', 'groceries', 'space:crop'],
    minutes: 8,
    effects: { stats: { 'need.food': 22, 'need.energy': 4 } },
    description: 'Crisp LED-grown salad greens harvested from a pressurized habitat grow bay.',
  });
  api.item({
    id: 'martian-tubers',
    label: 'Martian Tubers',
    price: 18,
    tags: ['food', 'groceries', 'space:crop'],
    minutes: 12,
    effects: { stats: { 'need.food': 34, 'need.energy': 6 } },
    description: 'Dense, earthy tubers cultivated in mineralized off-world regolith trays.',
  });
  api.item({
    id: 'starlight-herb',
    label: 'Starlight Herb',
    price: 16,
    tags: ['food', 'snack', 'magic:herb', 'space:crop'],
    minutes: 8,
    effects: { stats: { 'need.food': 18, 'need.fun': 8 } },
    description: 'Silver-veined leaves grown under crystal light; restorative and aromatic.',
  });
  api.item({
    id: 'moonberry',
    label: 'Moonberry Cluster',
    price: 20,
    tags: ['food', 'snack', 'groceries', 'space:crop'],
    minutes: 8,
    effects: { stats: { 'need.food': 26, 'need.fun': 10 } },
    description: 'Translucent twilight berries nurtured in a moonlit ley-terrarium.',
  });

  api.event<{ groundId: Id; item: Id; qty: number }>({
    id: 'spacecraft.pantry-delta',
    reduce(world, d) {
      const pantries = colonyPantriesOf(world);
      const prev = pantries[d.groundId]?.items ?? {};
      const nextItems = { ...prev };
      const nextQty = Math.max(0, Math.round((nextItems[d.item] ?? 0) + d.qty));
      if (nextQty > 0) nextItems[d.item] = nextQty;
      else delete nextItems[d.item];
      world.flags[COLONY_PANTRY] = {
        ...pantries,
        [d.groundId]: { items: nextItems, updatedAt: world.time },
      } as never;
    },
  });
  api.event<{ report: ColonyReport; day: number }>({
    id: 'spacecraft.colony-report',
    reduce(world, d) {
      world.flags[COLONY_REPORTS] = {
        ...colonyReportsOf(world),
        [d.report.groundId]: structuredClone(d.report),
      } as never;
      world.flags[COLONY_LAST_DAY] = Math.max((world.flags[COLONY_LAST_DAY] as number | undefined) ?? -1, d.day) as never;
    },
  });
  api.event<{ groundId: Id; day: number }>({
    id: 'spacecraft.hydro-harvest',
    reduce(world, d) {
      world.flags[HYDRO_HARVESTS] = { ...hydroHarvestsOf(world), [d.groundId]: d.day } as never;
    },
  });

  if (api.content.customRegistry<LivingActDef>('living-acts')) {
    const living = api.registry<LivingActDef>('living-acts');
    const isColonist = (ctx: { who: { id: Id }; game: Game }) => !!colonyResidentsOf(ctx.game.world)[ctx.who.id];
    living.add({
      id: 'colony.hydro',
      label: 'tending the hydroponic bay',
      tags: ['pressurized', 'safe-house'],
      motion: 'gardening',
      weight: (ctx) => (isColonist(ctx) ? 6 : 0),
    });
    living.add({
      id: 'colony.isru',
      label: 'calibrating the ISRU refinery',
      tags: ['pressurized', 'launch-site'],
      motion: 'working',
      weight: (ctx) => (isColonist(ctx) ? 5 : 0),
    });
    living.add({
      id: 'colony.seals',
      label: 'checking habitat pressure seals',
      tags: ['pressurized'],
      motion: 'working',
      weight: (ctx) => (isColonist(ctx) ? 4 : 0),
    });
    living.add({
      id: 'colony.terrarium',
      label: 'attuning the crystal terrarium',
      tags: ['realm-portal', 'pressurized'],
      motion: 'gardening',
      weight: (ctx) => (isColonist(ctx) ? 4 : 0),
    });
  }

  api.action({
    id: 'spacecraft.harvest-hydroponics',
    label: 'Harvest hydroponic crops',
    category: 'Travel',
    description: 'Tend the dome grow bay (or moonlit ley-terrarium) and harvest fresh off-world crops.',
    visible(ctx) {
      if (!ctx.actor.isPlayer) return false;
      const g = groundAt(ctx.world, ctx.place.id);
      return !!g && habitatDomesOnGround(ctx.world, g.id).length > 0;
    },
    available(ctx) {
      const g = groundAt(ctx.world, ctx.place.id);
      if (!g) return 'No habitat dome on this ground.';
      return canHarvestHydroponics(ctx.game, g.id) ? true : 'Crops need until tomorrow to regrow.';
    },
    minutes: 15,
    perform(ctx) {
      const g = groundAt(ctx.world, ctx.place.id);
      if (!g) return;
      const day = Math.floor(ctx.game.world.time / 1440);
      const cropId = hydroCropForGround(ctx.game, g, day);
      const qty = 2 + (colonistsOnGround(ctx.world, g.id).length > 0 ? 1 : 0);
      ctx.game.give(ctx.actor.id, cropId, qty);
      ctx.game.emit('spacecraft.hydro-harvest', { groundId: g.id, day });
      const label = ctx.game.content.items.get(cropId)?.label ?? cropId;
      ctx.game.narrate(`Harvested ${qty}× ${label} from the ${isArcaneIsruGround(ctx.game, g) ? 'ley-terrarium' : 'hydroponic bay'}.`, 'good');
    },
  });

  api.action({
    id: 'spacecraft.collect-pantry',
    label: 'Collect colony pantry crops',
    category: 'Travel',
    description: 'Pick up fresh food harvested by your settled habitat colonists.',
    visible(ctx) {
      if (!ctx.actor.isPlayer) return false;
      const g = groundAt(ctx.world, ctx.place.id);
      if (!g) return false;
      const pantry = colonyPantryOf(ctx.world, g.id);
      return Object.entries(pantry).some(([id, qty]) => qty > 0 && !PATCH_ITEMS.includes(id));
    },
    minutes: 5,
    perform(ctx) {
      const g = groundAt(ctx.world, ctx.place.id);
      if (!g) return;
      const pantry = colonyPantryOf(ctx.world, g.id);
      const taken: string[] = [];
      for (const [itemId, qty] of Object.entries(pantry)) {
        if (qty <= 0 || PATCH_ITEMS.includes(itemId)) continue;
        ctx.game.emit('spacecraft.pantry-delta', { groundId: g.id, item: itemId, qty: -qty });
        ctx.game.give(ctx.actor.id, itemId, qty);
        taken.push(`${qty}× ${ctx.game.content.items.get(itemId)?.label ?? itemId}`);
      }
      if (taken.length) {
        const res = isruReserveOf(ctx.game.world, g.id);
        ctx.game.narrate(`Collected from ${g.name} Colony Pantry: ${taken.join(', ')} (local ISRU reserve: ${money(res)}).`, 'good');
      }
    },
  });

  api.action({
    id: 'spacecraft.stock-pantry-patch',
    label: 'Stock hull patch in colony pantry',
    category: 'Travel',
    description: 'Leave a Sintered Hull Patch or Fused Crystal Seal so engineer/arcanist colonists can auto-seal future breaches.',
    visible(ctx) {
      if (!ctx.actor.isPlayer) return false;
      const g = groundAt(ctx.world, ctx.place.id);
      if (!g || g.id === 'earth' || g.id === 'open-space') return false;
      const hasColony = habitatDomesOnGround(ctx.world, g.id).length > 0 || colonistsOnGround(ctx.world, g.id).length > 0;
      return hasColony && PATCH_ITEMS.some((id) => (ctx.actor.inventory?.[id] ?? 0) > 0);
    },
    minutes: 5,
    perform(ctx) {
      const g = groundAt(ctx.world, ctx.place.id);
      if (!g) return;
      const patchId = PATCH_ITEMS.find((id) => (ctx.actor.inventory?.[id] ?? 0) > 0);
      if (!patchId) return;
      ctx.game.give(ctx.actor.id, patchId, -1);
      ctx.game.emit('spacecraft.pantry-delta', { groundId: g.id, item: patchId, qty: 1 });
      const label = ctx.game.content.items.get(patchId)?.label ?? patchId;
      ctx.game.narrate(`Stocked 1× ${label} in the ${g.name} Colony Pantry for automatic breach repair.`, 'good');
    },
  });
}
