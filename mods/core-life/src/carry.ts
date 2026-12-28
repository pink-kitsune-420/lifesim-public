// Physical item sizes, garment pockets, carry bags, modular Home Storage (Closet/Pantry/Stash),
// Vehicle Trunks/Baskets, and carry-load fatigue calculations. Setting-free and 100% event-sourced.

import { pilesHere, worldPositionOf } from './street';
import type { Content, Character, EquipmentDef, Game, GarmentDef, Id, ItemDef, ItemSize } from '@lifesim/engine';
import { bodyConditioningPerks } from './body-conditioning';
import { strengthOf } from './strength';
import { isPerishableItem } from './food-health';

export const BULKY_DELIVERY_FEE = 8;

export const SIZE_RANK: Record<ItemSize, number> = {
  tiny: 0,
  small: 1,
  medium: 2,
  large: 3,
  bulky: 4,
};

export const SIZE_SLOTS: Record<ItemSize, number> = {
  tiny: 0.5,
  small: 1,
  medium: 2,
  large: 3,
  bulky: 6,
};

export const SIZE_DEFAULT_KG: Record<ItemSize, number> = {
  tiny: 0.15,
  small: 0.55,
  medium: 1.8,
  large: 4.5,
  bulky: 18,
};

export const SIZE_LABELS: Record<ItemSize, string> = {
  tiny: 'Tiny',
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
  bulky: 'Bulky',
};

export type HomeContainerKind = 'closet' | 'fridge' | 'freezer' | 'pantry' | 'general';

export const homeContainerId = (homeId: Id, kind: HomeContainerKind): string => `home:${kind}:${homeId}`;
export const vehicleContainerId = (uid: string): string => `vehicle:${uid}`;

export interface PhysicalInfo {
  size: ItemSize;
  label: string;
  slots: number;
  weightKg: number;
}

/** Infer physical size & weight for any ItemDef (honoring explicit fields first, then tags/registries). */
export function itemPhysical(item: ItemDef): PhysicalInfo {
  let size: ItemSize | undefined = item.size;
  if (!size) {
    const tags = item.tags ?? [];
    if (tags.includes('furniture')) {
      size = tags.some((t) => t === 'slot:decor' || t === 'slot:lighting' || t === 'slot:kitchen') ? 'medium' : 'bulky';
    } else if (tags.includes('snack') || tags.includes('medicine') || /watch|ring|key|tablet|pill|card/i.test(item.id)) {
      size = 'tiny';
    } else if (tags.includes('garment') || tags.includes('outfit') || tags.includes('food') || tags.includes('groceries')) {
      size = /coat|parka|jacket/i.test(item.id) ? 'medium' : 'small';
    } else if (tags.includes('equipment')) {
      size = /guitar|instrument/i.test(item.id) ? 'large' : 'medium';
    } else {
      size = 'small';
    }
  }
  const weightKg = item.weightKg ?? SIZE_DEFAULT_KG[size];
  return { size, label: SIZE_LABELS[size], slots: SIZE_SLOTS[size], weightKg };
}

export function allContainers(game: Game): Record<string, Record<string, number>> {
  return (game.world.flags.containers as Record<string, Record<string, number>> | undefined) ?? {};
}

export function containerContents(game: Game, containerId: string): Record<string, number> {
  return allContainers(game)[containerId] ?? {};
}

export function containerItemCount(game: Game, containerId: string, itemId: Id): number {
  return containerContents(game, containerId)[itemId] ?? 0;
}

export function containerUsedSlots(game: Game, containerId: string): number {
  const contents = containerContents(game, containerId);
  let used = 0;
  for (const [id, qty] of Object.entries(contents)) {
    if (qty <= 0) continue;
    const item = game.content.items.get(id);
    used += (item ? itemPhysical(item).slots : 1) * qty;
  }
  return Math.round(used * 10) / 10;
}

interface FurnitureStorageMeta {
  id: string;
  name: string;
  slot: string;
  storage?: { kind: HomeContainerKind; capacity: number };
}

interface VehicleCargoMeta {
  id: string;
  label: string;
  mode: string;
  parks: boolean;
  cargo?: { capacity: number; maxSize: 'medium' | 'large' | 'bulky' };
}

interface OwnedVehicleState {
  uid: string;
  kind: string;
  at: Id | null;
  stolen?: boolean;
}

export interface HomeStorageInfo {
  kind: HomeContainerKind;
  label: string;
  containerId: string;
  capacity: number;
  usedSlots: number;
  sources: { label: string; bonus: number }[];
  items: { id: Id; label: string; qty: number; size: ItemSize; slots: number; weightKg: number }[];
}

export function homeStorageSummary(game: Game, who: Id): HomeStorageInfo[] {
  const me = game.char(who);
  const homeId = me.homeId;
  if (!homeId) return [];
  const homePlace = game.world.places[homeId];
  const isDorm = !!homePlace?.tags.includes('dorm');
  const placedIds = ((game.world.flags.furniture as Record<string, string[]> | undefined) ?? {})[homeId] ?? [];
  const furnReg = game.content.customRegistry<FurnitureStorageMeta>('furniture');

  const base: Record<HomeContainerKind, { label: string; cap: number }> = {
    closet: { label: 'Home Closet', cap: isDorm ? 4 : 8 },
    fridge: { label: 'Home Fridge', cap: isDorm ? 3 : 12 },
    freezer: { label: 'Home Freezer', cap: isDorm ? 0 : 8 },
    pantry: { label: 'Home Pantry', cap: isDorm ? 2 : 8 },
    general: { label: 'Home Stash', cap: isDorm ? 4 : 10 },
  };

  return (['closet', 'fridge', 'freezer', 'pantry', 'general'] as HomeContainerKind[]).map((kind) => {
    const sources: { label: string; bonus: number }[] = [{ label: isDorm ? 'Dorm locker' : 'Built-in flat space', bonus: base[kind].cap }];
    let capacity = base[kind].cap;
    for (const fid of placedIds) {
      const def = furnReg?.get(fid);
      if (def?.storage?.kind === kind && def.storage.capacity > 0) {
        capacity += def.storage.capacity;
        const lbl = game.content.items.get(fid)?.label ?? def.name;
        sources.push({ label: lbl, bonus: def.storage.capacity });
      }
    }
    const containerId = homeContainerId(homeId, kind);
    const contents = containerContents(game, containerId);
    const items = Object.entries(contents)
      .filter(([, q]) => q > 0)
      .map(([id, qty]) => {
        const def = game.content.items.get(id);
        const phys = def ? itemPhysical(def) : { size: 'small' as ItemSize, slots: 1, weightKg: 0.5 };
        return { id, label: def?.label ?? id, qty, size: phys.size, slots: phys.slots, weightKg: phys.weightKg };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
    return {
      kind,
      label: base[kind].label,
      containerId,
      capacity,
      usedSlots: containerUsedSlots(game, containerId),
      sources,
      items,
    };
  });
}

export interface VehicleCargoInfo {
  uid: string;
  kind: string;
  label: string;
  at: Id | null;
  here: boolean;
  containerId: string;
  capacity: number;
  maxSize: 'medium' | 'large' | 'bulky';
  maxKg?: number;
  weightKg?: number;
  usedSlots: number;
  items: { id: Id; label: string; qty: number; size: ItemSize; slots: number; weightKg: number }[];
}

interface WorldCargoEntry {
  uid: string;
  kind: string;
  own: Id;
  at: Id | null;
  spot?: { x: number; z: number; yaw: number };
  rider?: Id;
}

interface WorldCargoDefMeta {
  id: string;
  label: string;
  capacity: number;
  maxSize: 'large' | 'bulky';
  maxKg?: number;
}

const cargoItemsOf = (game: Game, containerId: string) => {
  const contents = containerContents(game, containerId);
  let weightKg = 0;
  const items = Object.entries(contents)
    .filter(([, q]) => q > 0)
    .map(([id, qty]) => {
      const item = game.content.items.get(id);
      const phys = item ? itemPhysical(item) : { size: 'small' as ItemSize, slots: 1, weightKg: 0.5 };
      weightKg += phys.weightKg * qty;
      return { id, label: item?.label ?? id, qty, size: phys.size, slots: phys.slots, weightKg: phys.weightKg };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
  return { items, weightKg: Math.round(weightKg * 10) / 10 };
};

export function vehicleCargoSummary(game: Game, who: Id): VehicleCargoInfo[] {
  const me = game.char(who);
  const owned = ((me.flags.vehicles as unknown as OwnedVehicleState[] | undefined) ?? []).filter((v) => !v.stolen);
  const vehReg = game.content.customRegistry<VehicleCargoMeta>('vehicles');
  const out: VehicleCargoInfo[] = [];
  for (const v of owned) {
    const def = vehReg?.get(v.kind);
    if (!def?.cargo || def.cargo.capacity <= 0) continue;
    const containerId = vehicleContainerId(v.uid);
    const { items, weightKg } = cargoItemsOf(game, containerId);
    out.push({
      uid: v.uid,
      kind: v.kind,
      label: def.label,
      at: v.at,
      here: v.at === null || v.at === me.location,
      containerId,
      capacity: def.cargo.capacity,
      maxSize: def.cargo.maxSize,
      weightKg,
      usedSlots: containerUsedSlots(game, containerId),
      items,
    });
  }
  const cargoMap = (game.world.flags.cargo as unknown as Record<string, WorldCargoEntry> | undefined) ?? {};
  const cargoReg = game.content.customRegistry<WorldCargoDefMeta>('cargo-vehicles');
  const pos = worldPositionOf(game.world, who);
  for (const cv of Object.values(cargoMap)) {
    if (cv.own !== who) continue;
    const def = cargoReg?.get(cv.kind);
    if (!def || def.capacity <= 0) continue;
    const containerId = `cargo:${cv.uid}`;
    const { items, weightKg } = cargoItemsOf(game, containerId);
    const here =
      cv.rider === who ||
      cv.at === null ||
      (pos?.room === null && cv.spot ? Math.hypot(cv.spot.x - pos.x, cv.spot.z - pos.z) <= 20 : cv.at === me.location);
    out.push({
      uid: cv.uid,
      kind: cv.kind,
      label: def.label,
      at: cv.at,
      here,
      containerId,
      capacity: def.capacity,
      maxSize: def.maxSize,
      ...(def.maxKg !== undefined ? { maxKg: def.maxKg } : {}),
      weightKg,
      usedSlots: containerUsedSlots(game, containerId),
      items,
    });
  }
  return out;
}

/** Find a vehicle parked at `placeId` capable of hauling a `bulky` item with free trunk room. */
export function parkedBulkyVehicle(game: Game, who: Id, placeId: Id): VehicleCargoInfo | undefined {
  return vehicleCargoSummary(game, who).find(
    (v) => (v.at === placeId || v.at === null) && v.maxSize === 'bulky' && v.usedSlots + SIZE_SLOTS.bulky <= v.capacity,
  );
}

export type LoadLevel = 'light' | 'moderate' | 'heavy' | 'overloaded';

export interface CarriedItemView {
  id: Id;
  label: string;
  qty: number;
  size: ItemSize;
  sizeLabel: string;
  slots: number;
  weightKg: number;
  where: 'pockets' | 'bag' | 'hands' | 'overflow';
  suggestedHomeKind: HomeContainerKind;
}

export interface CarrySummary {
  pocketCapacity: number;
  pocketUsed: number;
  pocketMaxSize: 'tiny' | 'small' | 'medium';
  pocketSources: { label: string; count: number; maxSize: 'tiny' | 'small' | 'medium' }[];
  activeBag: { id: Id; label: string; capacity: number; maxSize: 'small' | 'medium' | 'large'; used: number } | null;
  ownedBags: { id: Id; label: string; capacity: number; maxSize: 'small' | 'medium' | 'large'; active: boolean }[];
  handsUsed: number;
  handsCapacity: number;
  overflowCount: number;
  totalWeightKg: number;
  totalSlots: number;
  totalCapacity: number;
  loadLevel: LoadLevel;
  loadLabel: string;
  energyMultiplier: number;
  speedMultiplier: number;
  items: CarriedItemView[];
}

export function suggestedHomeBucket(item: ItemDef | undefined): HomeContainerKind {
  if (!item) return 'general';
  if (item.tags.includes('garment') || item.tags.includes('outfit')) return 'closet';
  if (isPerishableItem(item.id) || item.tags.includes('leftover')) return 'fridge';
  if (item.tags.includes('food') || item.tags.includes('groceries') || item.tags.includes('snack')) return 'pantry';
  return 'general';
}

// The same active copy powers storage capacity, room previews and equipment.
export function carriedBagsOf(content: Content, me: Character) {
  const equipReg = content.customRegistry<EquipmentDef>('equipment');
  const ownedBagsRaw = (equipReg?.all() ?? []).filter((e) => e.carry && (me.inventory[e.id] ?? 0) > 0);
  const preferredBag = typeof me.flags.activeBag === 'string' ? me.flags.activeBag : undefined;
  const chosenBag =
    ownedBagsRaw.find((b) => b.id === preferredBag) ??
    ownedBagsRaw.slice().sort((a, b) => (b.carry?.capacity ?? 0) - (a.carry?.capacity ?? 0))[0] ??
    null;

  return { ownedBagsRaw, chosenBag };
}

/** Full real-time carry, pocket, bag, weight, and fatigue breakdown for a character. */
export function carrySummary(game: Game, who: Id): CarrySummary {
  const me = game.char(who);
  const wornMap = (me.flags.worn as Record<string, string> | undefined) ?? {};
  const wornIds = Object.values(wornMap);
  const wornCounts = new Map<string, number>();
  for (const wid of wornIds) wornCounts.set(wid, (wornCounts.get(wid) ?? 0) + 1);

  const garmentReg = game.content.customRegistry<GarmentDef>('garments');

  // 1. Pockets from currently worn garments (default everyday jeans & tee = 2 small pockets)
  const pocketSources: { label: string; count: number; maxSize: 'tiny' | 'small' | 'medium' }[] = [];
  let pocketCapacity = 0;
  let pocketMaxRank = 0;
  for (const wid of wornIds) {
    const g = garmentReg?.get(wid);
    if (g?.pockets && g.pockets.count > 0) {
      pocketSources.push({ label: g.label, count: g.pockets.count, maxSize: g.pockets.maxSize });
      pocketCapacity += g.pockets.count;
      pocketMaxRank = Math.max(pocketMaxRank, SIZE_RANK[g.pockets.maxSize]);
    }
  }
  if (!wornIds.length) {
    pocketSources.push({ label: 'Everyday jeans & jacket', count: 4, maxSize: 'small' });
    pocketCapacity = 4;
    pocketMaxRank = SIZE_RANK.small;
  }
  const pocketMaxSize: 'tiny' | 'small' | 'medium' =
    pocketMaxRank >= SIZE_RANK.medium ? 'medium' : pocketMaxRank >= SIZE_RANK.small ? 'small' : 'tiny';

  // 2. Carried bags in inventory
  const { ownedBagsRaw, chosenBag } = carriedBagsOf(game.content, me);
  const ownedBags = ownedBagsRaw.map((b) => ({
    id: b.id,
    label: b.label,
    capacity: b.carry!.capacity,
    maxSize: b.carry!.maxSize,
    active: b.id === chosenBag?.id,
  }));

  // 3. Allocate each carried item (excluding worn clothes and the currently equipped bag itself)
  let pocketUsed = 0;
  let bagUsed = 0;
  let handsUsed = 0;
  const handsCapacity = 2;
  let overflowCount = 0;
  let totalWeightKg = chosenBag
    ? itemPhysical(game.content.items.get(chosenBag.id) ?? { id: chosenBag.id, label: chosenBag.label, tags: [] }).weightKg
    : 0;
  let totalSlots = 0;
  let hasBulky = false;
  const items: CarriedItemView[] = [];

  const entries = Object.entries(me.inventory)
    .filter(([, q]) => q > 0)
    .map(([id, rawQty]) => {
      const wornQty = wornCounts.get(id) ?? 0;
      const bagSelf = chosenBag?.id === id ? 1 : 0;
      const qty = Math.max(0, rawQty - wornQty - bagSelf);
      return { id, qty, def: game.content.items.get(id) };
    })
    .filter((e) => e.qty > 0)
    .sort((a, b) => {
      const pa = a.def ? itemPhysical(a.def).size : 'small';
      const pb = b.def ? itemPhysical(b.def).size : 'small';
      return SIZE_RANK[pa] - SIZE_RANK[pb] || a.id.localeCompare(b.id);
    });

  for (const e of entries) {
    const def = e.def;
    const phys = def ? itemPhysical(def) : { size: 'small' as ItemSize, label: 'Small', slots: 1, weightKg: 0.55 };
    const unitSlots = phys.slots;
    if (phys.size === 'bulky') hasBulky = true;
    totalWeightKg += phys.weightKg * e.qty;
    totalSlots += unitSlots * e.qty;

    let itemWhere: CarriedItemView['where'] = 'pockets';
    for (let i = 0; i < e.qty; i++) {
      if (SIZE_RANK[phys.size] <= pocketMaxRank && pocketUsed + unitSlots <= pocketCapacity) {
        pocketUsed += unitSlots;
        itemWhere = 'pockets';
      } else if (chosenBag && SIZE_RANK[phys.size] <= SIZE_RANK[chosenBag.carry!.maxSize] && bagUsed + unitSlots <= chosenBag.carry!.capacity) {
        bagUsed += unitSlots;
        itemWhere = 'bag';
      } else if (phys.size !== 'bulky' && handsUsed < handsCapacity) {
        handsUsed += 1;
        itemWhere = 'hands';
      } else {
        overflowCount += 1;
        itemWhere = 'overflow';
      }
    }

    items.push({
      id: e.id,
      label: def?.label ?? e.id,
      qty: e.qty,
      size: phys.size,
      sizeLabel: phys.label,
      slots: Math.round(unitSlots * e.qty * 10) / 10,
      weightKg: Math.round(phys.weightKg * e.qty * 10) / 10,
      where: itemWhere,
      suggestedHomeKind: suggestedHomeBucket(def),
    });
  }

  const totalCapacity = pocketCapacity + (chosenBag?.carry?.capacity ?? 0);
  const roundedKg = Math.round(totalWeightKg * 10) / 10;
  let loadLevel: LoadLevel = 'light';
  let loadLabel = 'Light';
  let energyMultiplier = 1;
  let speedMultiplier = 1;

  const carryBonus = bodyConditioningPerks(game, who).carryBonusKg;
  // What is a light load to an orc is a heavy one to a harpy.
  const eased = roundedKg / Math.max(0.3, strengthOf(game, who, 'lift').frame);
  const bulky = hasBulky && eased * 2 > roundedKg;
  if (overflowCount > 0 || bulky || eased > 15 + carryBonus) {
    loadLevel = 'overloaded';
    loadLabel = 'Overloaded';
    energyMultiplier = 1.45;
    speedMultiplier = 1.12;
  } else if (eased > 8 + carryBonus || (totalCapacity > 0 && totalSlots / totalCapacity > 0.9 && eased > 3.5 + carryBonus * 0.5)) {
    loadLevel = 'heavy';
    loadLabel = 'Heavy';
    energyMultiplier = 1.22;
    speedMultiplier = 1;
  } else if (eased > 3.5 + carryBonus * 0.5 || (totalCapacity > 0 && totalSlots / totalCapacity > 0.85)) {
    loadLevel = 'moderate';
    loadLabel = 'Moderate';
    energyMultiplier = 1.08;
    speedMultiplier = 1;
  }

  return {
    pocketCapacity,
    pocketUsed: Math.round(pocketUsed * 10) / 10,
    pocketMaxSize,
    pocketSources,
    activeBag: chosenBag
      ? {
          id: chosenBag.id,
          label: chosenBag.label,
          capacity: chosenBag.carry!.capacity,
          maxSize: chosenBag.carry!.maxSize,
          used: Math.round(bagUsed * 10) / 10,
        }
      : null,
    ownedBags,
    handsUsed,
    handsCapacity,
    overflowCount,
    totalWeightKg: roundedKg,
    totalSlots: Math.round(totalSlots * 10) / 10,
    totalCapacity,
    loadLevel,
    loadLabel,
    energyMultiplier,
    speedMultiplier,
    items,
  };
}

/** Sync the declarative `encumbered` condition cleanly from the character's current carry load. */
export function syncEncumbrance(game: Game, who: Id): void {
  if (!game.content.conditions.has('encumbered')) return;
  const c = game.world.characters[who];
  if (!c || !c.isPlayer) return;
  const summary = carrySummary(game, who);
  if (summary.loadLevel === 'overloaded') {
    if (!game.hasCondition(who, 'encumbered')) game.addCondition(who, 'encumbered', 24 * 7);
  } else if (game.hasCondition(who, 'encumbered')) {
    game.removeCondition(who, 'encumbered');
  }
}

/** Move `qty` of `itemId` between 'person', Home Closet/Fridge/Freezer/Pantry/Stash, or a parked Vehicle Trunk/Basket. */
export function transferStorageItem(game: Game, who: Id, rawFrom: string, rawTo: string, itemId: Id, qty = 1): { ok: boolean; message: string } {
  const from = rawFrom === 'inventory' ? 'person' : rawFrom;
  const to = rawTo === 'inventory' ? 'person' : rawTo;
  const n = Math.max(1, Math.floor(qty));
  if (from === to) return { ok: false, message: 'Already in that container.' };
  const me = game.char(who);
  const item = game.content.items.get(itemId);
  const label = item?.label ?? itemId;
  const phys = item ? itemPhysical(item) : { size: 'small' as ItemSize, slots: 1, weightKg: 0.55, label: 'Small' };

  const checkAccess = (cid: string): string | undefined => {
    if (cid === 'person') return undefined;
    if (cid.startsWith('home:')) {
      const homeId = cid.split(':')[2];
      if (!homeId || me.location !== homeId) return 'Go home to access your home storage.';
      return undefined;
    }
    if (cid.startsWith('vehicle:')) {
      const uid = cid.slice('vehicle:'.length);
      const veh = vehicleCargoSummary(game, who).find((v) => v.uid === uid && v.containerId === cid);
      if (!veh) return 'Vehicle not found.';
      if (!veh.here) return `Your ${veh.label.toLowerCase()} is parked somewhere else.`;
      return undefined;
    }
    if (cid.startsWith('cargo:')) {
      const uid = cid.slice('cargo:'.length);
      const veh = vehicleCargoSummary(game, who).find((v) => v.uid === uid && v.containerId === cid);
      if (!veh) return 'Cargo vehicle not found.';
      if (!veh.here) return `Your ${veh.label.toLowerCase()} is parked somewhere else.`;
      return undefined;
    }
    if (cid.startsWith('ground:')) {
      return pilesHere(game).some((p) => `ground:${p.id}` === cid) ? undefined : 'That is somewhere else.';
    }
    return 'Unknown storage container.';
  };

  const errFrom = checkAccess(from);
  if (errFrom) return { ok: false, message: errFrom };
  const errTo = checkAccess(to);
  if (errTo) return { ok: false, message: errTo };

  // Check source stock
  const avail = from === 'person' ? game.has(who, itemId) : containerItemCount(game, from, itemId);
  if (avail < n) return { ok: false, message: `You don’t have ${n}× ${label} there.` };

  // Check destination capacity & size limits for off-person containers
  if (to.startsWith('home:')) {
    const kind = to.split(':')[1] as HomeContainerKind;
    const info = homeStorageSummary(game, who).find((h) => h.kind === kind);
    if (!info) return { ok: false, message: 'No home storage available.' };
    if (info.usedSlots + phys.slots * n > info.capacity + 0.001) {
      return {
        ok: false,
        message: `${info.label} is full (${info.usedSlots}/${info.capacity}). Add storage furniture like a wardrobe or bookshelf!`,
      };
    }
  } else if (to.startsWith('vehicle:') || to.startsWith('cargo:')) {
    const uid = to.slice(to.indexOf(':') + 1);
    const veh = vehicleCargoSummary(game, who).find((v) => v.uid === uid && v.containerId === to);
    if (!veh) return { ok: false, message: 'Vehicle not found.' };
    if (SIZE_RANK[phys.size] > SIZE_RANK[veh.maxSize]) {
      return { ok: false, message: `${label} (${phys.label}) is too large for your ${veh.label.toLowerCase()} (max ${SIZE_LABELS[veh.maxSize]}).` };
    }
    if (veh.usedSlots + phys.slots * n > veh.capacity + 0.001) {
      return { ok: false, message: `Your ${veh.label.toLowerCase()} cargo is full (${veh.usedSlots}/${veh.capacity}).` };
    }
    if (veh.maxKg !== undefined && (veh.weightKg ?? 0) + phys.weightKg * n > veh.maxKg + 0.001) {
      return {
        ok: false,
        message: `Too heavy for your ${veh.label.toLowerCase()} (${Math.round((veh.weightKg ?? 0) + phys.weightKg * n)} / ${veh.maxKg} kg).`,
      };
    }
  }

  game.emit('storage.transfer', { who, from, to, item: itemId, qty: n });
  syncEncumbrance(game, who);
  return { ok: true, message: `Moved ${n > 1 ? `${n}× ` : ''}${label}.` };
}

export function setEquippedBag(game: Game, who: Id, bagId: string | null): void {
  game.setFlag(who, 'activeBag', bagId);
  syncEncumbrance(game, who);
}

/** Stamina multiplier for physical travel based on Vitality, Fitness, and current carry load. */
export function travelEnergyRate(game: Game, who: Id, basePerHour: number, loadSensitive = true): number {
  const vitality = game.content.stats.has('attribute.vitality') ? game.stat(who, 'attribute.vitality') : 50;
  const fitness = game.content.stats.has('skill.fitness') ? game.stat(who, 'skill.fitness') : 0;
  // Vitality 50 -> 1.0x, 100 -> 0.8x, 0 -> 1.2x; Fitness 100 -> extra 0.82x efficiency.
  const vitScale = 1 - ((vitality - 50) / 50) * 0.2;
  const fitScale = Math.max(0.8, 1 - (fitness / 100) * 0.2);
  const loadScale = loadSensitive ? carrySummary(game, who).energyMultiplier : 1;
  return basePerHour * vitScale * fitScale * loadScale;
}
