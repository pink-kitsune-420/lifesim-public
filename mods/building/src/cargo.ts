// Universal cargo vehicles (handcart, ox cart, steam wagon, flatbed lorry, hover hauler, drivable mini digger) that work in every
// world setting without requiring `mods/transport`. They store real weighted items in `cargo:<uid>` containers via `storage.transfer`.
import type { Game, Id, ItemDef, ModApi, World } from '@lifesim/engine';
import {
  ageNamed,
  containerContents,
  containerItemCount,
  itemPhysical,
  pilesHere,
  TECH_AGES,
  trackAgeIdOf,
  trackAgeOf,
  transferStorageItem,
  worldPositionOf,
} from '@lifesim/mod-core-life';
import { kitOf, type PartNeed } from './parts';

export type CargoKind = 'handcart' | 'ox-cart' | 'steam-wagon' | 'lorry' | 'hauler' | 'digger';

export interface CargoVehicleDef {
  id: CargoKind;
  label: string;
  about: string;
  from: Id;
  until?: Id;
  kits?: readonly string[];
  buyPrice: number;
  hirePrice: number;
  craftNeeds?: readonly PartNeed[];
  craftMinutes?: number;
  capacity: number;
  maxSize: 'large' | 'bulky';
  maxKg: number;
  speedKmh: number;
  minutesPerKm: number;
  energyPerHour: number;
  machineRole?: Id;
  w: number;
  d: number;
  h: number;
}

export interface CargoVehicle {
  uid: string;
  kind: CargoKind;
  own: Id;
  /** Place id where it is parked, or null while with its owner. */
  at: Id | null;
  spot?: { x: number; z: number; yaw: number };
  rider?: Id;
  hired?: boolean;
  since: number;
}

export const CARGO_VEHICLES: readonly CargoVehicleDef[] = [
  {
    id: 'handcart',
    label: 'Handcart',
    about: 'Two spoked wheels, a timber bed and twin pull handles. Light enough to build and haul anywhere.',
    from: 'primitive',
    until: 'connected',
    buyPrice: 45,
    hirePrice: 12,
    craftNeeds: [
      { tag: 'material:wood', n: 6, label: 'planks' },
      { tag: 'material:beam', n: 2, label: 'beams' },
    ],
    craftMinutes: 45,
    capacity: 24,
    maxSize: 'bulky',
    maxKg: 220,
    speedKmh: 6,
    minutesPerKm: 11,
    energyPerHour: 12,
    w: 1.0,
    d: 1.7,
    h: 1.0,
  },
  {
    id: 'ox-cart',
    label: 'Ox cart',
    about: 'Stout slatted wagon drawn by a steady ox. Carries logs, stone, timber and full harvests.',
    from: 'ancient',
    until: 'steam',
    buyPrice: 140,
    hirePrice: 28,
    capacity: 56,
    maxSize: 'bulky',
    maxKg: 850,
    speedKmh: 7,
    minutesPerKm: 9,
    energyPerHour: 3,
    w: 1.7,
    d: 3.0,
    h: 1.4,
  },
  {
    id: 'steam-wagon',
    label: 'Steam wagon',
    about: 'Coal-fired iron flatbed with a tall brass-banded funnel. Hauls heavy loads down country roads.',
    from: 'steam',
    until: 'electric',
    buyPrice: 480,
    hirePrice: 75,
    capacity: 84,
    maxSize: 'bulky',
    maxKg: 1600,
    speedKmh: 18,
    minutesPerKm: 4.5,
    energyPerHour: 2,
    w: 2.0,
    d: 4.2,
    h: 2.4,
  },
  {
    id: 'lorry',
    label: 'Flatbed lorry',
    about: 'A sturdy work lorry with side rails and headboard for pallets of bricks, beams, logs and produce.',
    from: 'electric',
    until: 'connected',
    buyPrice: 2400,
    hirePrice: 120,
    capacity: 120,
    maxSize: 'bulky',
    maxKg: 3000,
    speedKmh: 45,
    minutesPerKm: 2.4,
    energyPerHour: 1,
    w: 2.2,
    d: 5.2,
    h: 2.3,
  },
  {
    id: 'hauler',
    label: 'Hover hauler',
    about: 'An alloy freighter gliding clear of the ground on repulsor pads. Huge capacity, silent drive.',
    from: 'automated',
    until: 'starfaring',
    buyPrice: 2200,
    hirePrice: 140,
    capacity: 160,
    maxSize: 'bulky',
    maxKg: 4500,
    speedKmh: 58,
    minutesPerKm: 1.9,
    energyPerHour: 0.5,
    w: 2.3,
    d: 4.8,
    h: 1.9,
  },
  {
    id: 'digger',
    label: 'Mini digger',
    about: 'A drivable rubber-tracked excavator. Park it beside a building site to cut footings by machine.',
    from: 'digital',
    until: 'connected',
    buyPrice: 4800,
    hirePrice: 160,
    capacity: 12,
    maxSize: 'bulky',
    maxKg: 350,
    speedKmh: 12,
    minutesPerKm: 6,
    energyPerHour: 1,
    machineRole: 'digger',
    w: 1.6,
    d: 3.2,
    h: 2.3,
  },
];

export const cargoContainerId = (uid: string): string => `cargo:${uid}`;

export const cargoOf = (world: World): Record<string, CargoVehicle> =>
  (world.flags.cargo as unknown as Record<string, CargoVehicle> | undefined) ?? {};

const allCargo = (game: Game): readonly CargoVehicleDef[] => game.content.customRegistry<CargoVehicleDef>('cargo-vehicles')?.all() ?? CARGO_VEHICLES;

export const cargoDef = (game: Game, kind: Id): CargoVehicleDef | undefined => allCargo(game).find((c) => c.id === kind);

export function cargoFor(game: Game): CargoVehicleDef[] {
  const now = trackAgeOf(game.world, 'transport', game).order;
  const order = (id: Id | undefined, otherwise: number) => (id ? (ageNamed(game, id)?.order ?? otherwise) : otherwise);
  const kit = kitOf(game.world);
  const ruined = kit === 'ruined';
  return allCargo(game).filter(
    (c) =>
      (!c.kits || c.kits.includes(kit)) && ((order(c.from, Infinity) <= now && now <= order(c.until, Infinity)) || (ruined && c.id === 'handcart')),
  );
}

/** Local buy or hire price scaled to world economy and `building.cost`. */
export function cargoPrice(game: Game, def: CargoVehicleDef, hire = false): number {
  const kit = kitOf(game.world);
  const goods = kit === 'medieval' ? 0.35 : kit === 'ruined' ? 0 : 1;
  const costKey = String(game.option('building.cost'));
  const mult = costKey === 'free' ? 0 : costKey === 'cheap' ? 0.3 : 1;
  const raw = (hire ? def.hirePrice : def.buyPrice) * goods * mult;
  return raw < 50 ? Math.round(raw) : Math.round(raw / 5) * 5;
}

/** Total weight in kilograms currently loaded in a cargo vehicle. */
export function cargoWeightKg(game: Game, uid: string): number {
  const contents = containerContents(game, cargoContainerId(uid));
  let total = 0;
  for (const [id, qty] of Object.entries(contents)) {
    if (qty <= 0) continue;
    const item = game.content.items.get(id);
    total += (item ? itemPhysical(item).weightKg : 0.55) * qty;
  }
  return Math.round(total * 10) / 10;
}

/** True for items that commonly travel in cargo vehicles (building materials, logs, firewood, harvests). */
export function isCargoItem(item: ItemDef): boolean {
  const tags = item.tags ?? [];
  return tags.some(
    (t) =>
      t === 'material' ||
      t === 'building-material' ||
      t === 'material:log' ||
      t === 'material:firewood' ||
      t === 'material:stick' ||
      t === 'produce' ||
      t === 'animal-feed' ||
      t === 'food' ||
      t === 'ingredient' ||
      t === 'fuel',
  );
}

export function ridingCargo(game: Game, who: Id): CargoVehicle | null {
  return Object.values(cargoOf(game.world)).find((v) => v.rider === who) ?? null;
}

/** Owned/hired cargo vehicles that are currently ridden, within `radius` m outdoors, or parked at the actor's place. */
export function cargoNear(game: Game, who: Id, radius = 18): CargoVehicle[] {
  const me = game.char(who);
  const pos = worldPositionOf(game.world, who);
  return Object.values(cargoOf(game.world)).filter((v) => {
    if (v.own !== who) return false;
    if (v.rider === who) return true;
    if (pos?.room === null && v.spot) return Math.hypot(v.spot.x - pos.x, v.spot.z - pos.z) <= radius;
    return v.at === null || v.at === me.location;
  });
}

const ageOrder = (id: Id | undefined, otherwise: number) => TECH_AGES.find((a) => a.id === id)?.order ?? otherwise;

export function deliveryVehicleKindForWorld(world: World): CargoKind {
  if (kitOf(world) === 'ruined') return 'handcart';
  const ord = ageOrder(trackAgeIdOf(world, 'transport'), 60);
  if (ord >= ageOrder('automated', 70)) return 'hauler';
  if (ord >= ageOrder('electric', 40)) return 'lorry';
  if (ord >= ageOrder('steam', 30)) return 'steam-wagon';
  if (ord >= ageOrder('ancient', 10)) return 'ox-cart';
  return 'handcart';
}

export const deliveryVehicleKind = (game: Game): CargoKind => deliveryVehicleKindForWorld(game.world);

export function takeCargoVehicle(game: Game, who: Id, uid: string): void {
  const v = cargoOf(game.world)[uid];
  if (!v) return;
  game.emit('building.cargo', { uid, patch: { rider: who, at: v.at === null ? null : game.char(who).location }, drop: ['spot'] });
}

/** It stands somewhere else now, though nobody drove it there. */
export function moveCargoVehicle(game: Game, uid: string, spot: { x: number; z: number; yaw: number }, at?: Id): void {
  const v = cargoOf(game.world)[uid];
  if (v && !v.rider) game.emit('building.cargo', { uid, patch: { ...(v.at === null || !at ? {} : { at }), spot } });
}

export function parkCargoVehicle(game: Game, who: Id, spot: { x: number; z: number; yaw: number }, at: Id = game.char(who).location): void {
  const v = ridingCargo(game, who);
  if (!v) return;
  game.emit('building.cargo', { uid: v.uid, patch: { ...(v.at === null ? {} : { at }), spot }, drop: ['rider'] });
}

export function loadCargoFromBag(game: Game, who: Id, uid: string, itemId: Id, qty = 1): { ok: boolean; message: string } {
  return transferStorageItem(game, who, 'person', cargoContainerId(uid), itemId, qty);
}

export function unloadCargoToBag(game: Game, who: Id, uid: string, itemId: Id, qty = 1): { ok: boolean; message: string } {
  return transferStorageItem(game, who, cargoContainerId(uid), 'person', itemId, qty);
}

export function loadCargoFromPile(game: Game, who: Id, uid: string, pileId: string, itemId: Id, qty = 1): { ok: boolean; message: string } {
  const res = transferStorageItem(game, who, `ground:${pileId}`, cargoContainerId(uid), itemId, qty);
  if (!res.ok) return res;
  const still = pilesHere(game).find((p) => p.id === pileId);
  if (still && still.items.every((i) => i.qty <= 0)) game.emit('world.ground.remove', { id: pileId });
  return res;
}

/**
 * Unload materials from a cargo vehicle into a building site's `stock` heap.
 * Routes through balanced `storage.transfer` (`cargo:<uid>` -> `'person'`) then `game.give(..., -n)` + `building.house` patch
 * so replay and container ledgers stay exact with zero negative counts.
 */
export function unloadCargoToSite(
  game: Game,
  who: Id,
  uid: string,
  houseId: string,
  filter?: (item: ItemDef) => boolean,
): { ok: boolean; moved: Record<Id, number>; message: string } {
  const houses = (game.world.flags.houses as unknown as Record<string, { stock: Record<Id, number> }> | undefined) ?? {};
  const h = houses[houseId];
  if (!h) return { ok: false, moved: {}, message: 'That building site isn’t here.' };
  const cid = cargoContainerId(uid);
  const contents = { ...containerContents(game, cid) };
  const moved: Record<Id, number> = {};
  const stock = { ...h.stock };
  for (const [itemId, qty] of Object.entries(contents)) {
    if (qty <= 0) continue;
    const def = game.content.items.get(itemId);
    const keep = filter
      ? def
        ? filter(def)
        : false
      : !!def?.tags.some((t) => t === 'material' || t === 'building-material' || t.startsWith('material:'));
    if (!keep) continue;
    const avail = containerItemCount(game, cid, itemId);
    if (avail <= 0) continue;
    const r = transferStorageItem(game, who, cid, 'person', itemId, avail);
    if (!r.ok) continue;
    game.give(who, itemId, -avail);
    stock[itemId] = (stock[itemId] ?? 0) + avail;
    moved[itemId] = avail;
  }
  if (!Object.keys(moved).length) return { ok: false, moved: {}, message: 'No building materials in that cargo bed.' };
  game.emit('building.house', { id: houseId, patch: { stock } });
  const summary = Object.entries(moved)
    .map(([id, n]) => `${n} × ${game.content.items.get(id)?.label.toLowerCase() ?? id}`)
    .join(', ');
  return { ok: true, moved, message: `Unloaded onto the site: ${summary}.` };
}

type CargoEvent = { put: CargoVehicle } | { uid: string; patch: Partial<CargoVehicle>; drop?: (keyof CargoVehicle)[] } | { gone: string };

export function registerCargo(api: ModApi): void {
  const reg = api.defineRegistry<CargoVehicleDef>('cargo-vehicles');
  for (const c of CARGO_VEHICLES) reg.add(c);
  api.event<CargoEvent>({
    id: 'building.cargo',
    noise: true,
    reduce(world, d) {
      const all = { ...cargoOf(world) };
      if ('put' in d) all[d.put.uid] = structuredClone(d.put);
      else if ('gone' in d) delete all[d.gone];
      else {
        const cur = all[d.uid];
        if (!cur) return;
        const next = { ...cur, ...structuredClone(d.patch) };
        for (const k of d.drop ?? []) delete next[k];
        all[d.uid] = next;
      }
      world.flags.cargo = all as never;
    },
  });
}
