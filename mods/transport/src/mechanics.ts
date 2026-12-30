// Realistic vehicle mechanics, component wear, upgrades/modifications, custom paint finishes,
// and vehicle manufacturing from @lifesim/mod-industry supply-chain parts.
// Event-sourced via updateVehicle/setVehicles — NEVER mutates game.rng.
import { dayOf, money, type Game, type Id, type LoreEntry, type World } from '@lifesim/engine';
import { inferWorldEraFamily, MONEY, pay } from '@lifesim/mod-core-life';
import { setVehicles, updateVehicle, vehicleDefs, vehiclesOf, type OwnedVehicle, type VehicleDef } from './index';

export type MechanicsMode = 'off' | 'gentle' | 'realistic';
export type VehicleEra = 'medieval' | 'industrial' | 'modern' | 'arcane' | 'scifi';
export type VehicleModId = 'turbo-tune' | 'heavy-brakes' | 'reinforced-chassis' | 'offroad-tires' | 'cargo-rack' | 'efficiency-kit';

export interface VehicleMechanics {
  engine: number;
  chassis: number;
  brakes: number;
  tires: number;
  fuel: number;
  battery: number;
  odometerKm: number;
}

export interface VehicleModDef {
  id: VehicleModId;
  label: string;
  description: string;
  parts: Readonly<Record<Id, number>>;
  cash: number;
  speedMult?: number;
  accelMult?: number;
  brakeMult?: number;
  wearMult?: number;
  tireWearMult?: number;
  fuelMult?: number;
  extraCargo?: number;
}

export interface VehiclePaintDef {
  id: string;
  label: string;
  hex: string;
  price: number;
}

export interface VehicleBlueprint extends VehicleDef {
  era: VehicleEra;
  parts: Readonly<Record<Id, number>>;
}

export const DEFAULT_MECHANICS: VehicleMechanics = {
  engine: 100,
  chassis: 100,
  brakes: 100,
  tires: 100,
  fuel: 100,
  battery: 100,
  odometerKm: 0,
};

export const VEHICLE_MODS: readonly VehicleModDef[] = [
  {
    id: 'turbo-tune',
    label: 'Turbo / Overdrive Tune',
    description: 'Boosts top speed (+22%) and acceleration (+25%).',
    parts: { 'machine-parts': 1, 'lubricant-oil': 1 },
    cash: 180,
    speedMult: 1.22,
    accelMult: 1.25,
  },
  {
    id: 'heavy-brakes',
    label: 'Heavy-Duty Brakes',
    description: 'Improves stopping power (+32%) on wet or steep roads.',
    parts: { 'steel-plate': 1, 'machine-parts': 1 },
    cash: 130,
    brakeMult: 1.32,
  },
  {
    id: 'reinforced-chassis',
    label: 'Reinforced Chassis & Bullbar',
    description: 'Steel framing & front guard cutting wear by 45%.',
    parts: { 'steel-plate': 2 },
    cash: 220,
    wearMult: 0.55,
  },
  {
    id: 'offroad-tires',
    label: 'All-Terrain Grip Treads',
    description: 'Heavy-tread wheels lowering tire wear by 45%.',
    parts: { bitumen: 1, 'machine-parts': 1 },
    cash: 150,
    tireWearMult: 0.55,
  },
  {
    id: 'cargo-rack',
    label: 'Heavy Cargo Rack',
    description: 'Roof rails & utility tie-downs adding +6 cargo capacity.',
    parts: { 'lumber-plank': 2, 'steel-plate': 1 },
    cash: 140,
    extraCargo: 6,
  },
  {
    id: 'efficiency-kit',
    label: 'Fuel / Aether Efficiency Kit',
    description: 'Electronic injection / crystal regulator saving 35% fuel.',
    parts: { 'electronics-kit': 1, 'lubricant-oil': 1 },
    cash: 210,
    fuelMult: 0.65,
  },
];

export const VEHICLE_PAINTS: readonly VehiclePaintDef[] = [
  { id: 'racing-red', label: 'Racing Red', hex: '#dc2626', price: 80 },
  { id: 'cobalt-blue', label: 'Cobalt Blue', hex: '#1d4ed8', price: 80 },
  { id: 'emerald-green', label: 'Emerald Green', hex: '#059669', price: 85 },
  { id: 'industrial-yellow', label: 'Industrial Yellow', hex: '#eab308', price: 75 },
  { id: 'matte-obsidian', label: 'Matte Obsidian', hex: '#18181b', price: 110 },
  { id: 'arcane-violet', label: 'Arcane Violet', hex: '#7c3aed', price: 120 },
  { id: 'pearl-white', label: 'Pearl White', hex: '#f8fafc', price: 90 },
];

export const VEHICLE_BLUEPRINTS: readonly VehicleBlueprint[] = [
  {
    id: 'wooden-cart',
    era: 'medieval',
    label: 'Timber Wagon',
    mode: 'bike',
    price: 240,
    soldAt: 'custom',
    parks: true,
    speedKmh: 18,
    resaleRatio: 0.7,
    cargo: { capacity: 12, maxSize: 'bulky' },
    description: 'Hand-framed oak wagon with iron-rimmed wheels built at the wainwright forge.',
    parts: { 'lumber-plank': 3, 'iron-ingot': 1 },
  },
  {
    id: 'steam-runabout',
    era: 'industrial',
    label: 'Steam Runabout',
    mode: 'car',
    price: 1400,
    soldAt: 'custom',
    parks: true,
    needsLicence: true,
    speedKmh: 38,
    rainProtected: true,
    resaleRatio: 0.72,
    cargo: { capacity: 10, maxSize: 'large' },
    description: 'Brass-boiler road carriage fired by coal and steered by iron tiller.',
    parts: { 'steel-plate': 2, 'machine-parts': 2, 'coal-seam': 2 },
  },
  {
    id: 'custom-roadster',
    era: 'modern',
    label: 'Custom Roadster',
    mode: 'car',
    price: 3600,
    soldAt: 'custom',
    parks: true,
    needsLicence: true,
    speedKmh: 76,
    rainProtected: true,
    impressionBonus: 0.12,
    resaleRatio: 0.78,
    cargo: { capacity: 8, maxSize: 'large' },
    description: 'Hand-assembled steel sports coupe tuned for sharp cornering and high speed.',
    parts: { 'steel-plate': 2, 'machine-parts': 3, 'lubricant-oil': 2, 'electronics-kit': 1 },
  },
  {
    id: 'utility-pickup',
    era: 'modern',
    label: 'Utility Pickup',
    mode: 'car',
    price: 3200,
    soldAt: 'custom',
    parks: true,
    needsLicence: true,
    speedKmh: 56,
    rainProtected: true,
    resaleRatio: 0.75,
    cargo: { capacity: 24, maxSize: 'bulky' },
    description: 'Reinforced flatbed pickup hauling heavy lumber, pallets, and workshop supplies.',
    parts: { 'steel-plate': 3, 'machine-parts': 2, 'lumber-plank': 2 },
  },
  {
    id: 'ley-glider',
    era: 'arcane',
    label: 'Arcane Ley-Glider',
    mode: 'ebike',
    price: 1800,
    soldAt: 'custom',
    parks: true,
    speedKmh: 44,
    impressionBonus: 0.1,
    resaleRatio: 0.75,
    cargo: { capacity: 10, maxSize: 'large' },
    description: 'Gilded timber cycle suspended on faceted crystal wards and distilled aether.',
    parts: { 'lumber-plank': 2, 'refined-crystal': 2, 'distilled-aether': 1 },
  },
  {
    id: 'hover-buggy',
    era: 'scifi',
    label: 'Hover Buggy',
    mode: 'car',
    price: 4400,
    soldAt: 'custom',
    parks: true,
    needsLicence: true,
    speedKmh: 82,
    rainProtected: true,
    resaleRatio: 0.8,
    cargo: { capacity: 16, maxSize: 'bulky' },
    description: 'All-terrain repulsor buggy assembled from steel plates, relays, and refined fuel cells.',
    parts: { 'steel-plate': 2, 'machine-parts': 2, 'electronics-kit': 2, 'refined-fuel': 1 },
  },
];

export const WORKSHOP_THEME: Readonly<Record<VehicleEra, { label: string; verb: string }>> = {
  medieval: { label: 'Wainwright Forge', verb: 'Maintain & forge' },
  industrial: { label: 'Steam Coachworks', verb: 'Overhaul & build' },
  modern: { label: 'Auto Garage', verb: 'Service & tune' },
  arcane: { label: 'Artificer Bay', verb: 'Infuse & craft' },
  scifi: { label: 'Rover Hangar', verb: 'Diagnostic & fab' },
};

export function inferVehicleEra(world: World, district?: Id): VehicleEra {
  return inferWorldEraFamily(world, district);
}

export function mechanicsModeOf(game: Game): MechanicsMode {
  if (!game.content.worldOptions.has('transport.mechanics')) return 'gentle';
  const v = game.option<string>('transport.mechanics');
  return v === 'off' || v === 'realistic' ? v : 'gentle';
}

export function vehicleMechanicsOf(v: OwnedVehicle): VehicleMechanics {
  return { ...DEFAULT_MECHANICS, ...(v.mechanics ?? {}) };
}

export function vehicleHealthPct(v: OwnedVehicle): number {
  const m = vehicleMechanicsOf(v);
  return Math.round((m.engine + m.chassis + m.brakes + m.tires) / 4);
}

export function vehiclePerformanceOf(v: OwnedVehicle): {
  speedMult: number;
  accelMult: number;
  brakeMult: number;
  fuelMult: number;
  wearMult: number;
  tireWearMult: number;
  extraCargo: number;
} {
  const m = vehicleMechanicsOf(v);
  const installed = new Set(v.mods ?? []);
  let speedMult = 0.55 + (Math.min(m.engine, m.tires) / 100) * 0.45;
  let accelMult = 0.65 + (m.engine / 100) * 0.35;
  let brakeMult = 0.6 + (m.brakes / 100) * 0.4;
  let fuelMult = 1;
  let wearMult = 1;
  let tireWearMult = 1;
  let extraCargo = 0;

  for (const mod of VEHICLE_MODS) {
    if (!installed.has(mod.id)) continue;
    if (mod.speedMult) speedMult *= mod.speedMult;
    if (mod.accelMult) accelMult *= mod.accelMult;
    if (mod.brakeMult) brakeMult *= mod.brakeMult;
    if (mod.fuelMult) fuelMult *= mod.fuelMult;
    if (mod.wearMult) wearMult *= mod.wearMult;
    if (mod.tireWearMult) tireWearMult *= mod.tireWearMult;
    if (mod.extraCargo) extraCargo += mod.extraCargo;
  }

  return {
    speedMult: Math.round(speedMult * 100) / 100,
    accelMult: Math.round(accelMult * 100) / 100,
    brakeMult: Math.round(brakeMult * 100) / 100,
    fuelMult: Math.round(fuelMult * 100) / 100,
    wearMult: Math.round(wearMult * 100) / 100,
    tireWearMult: Math.round(tireWearMult * 100) / 100,
    extraCargo,
  };
}

const clampPct = (n: number) => Math.max(0, Math.min(100, Math.round(n * 10) / 10));

/** Apply deterministic distance-based wear & fuel/battery drain after travel. NEVER touches `game.rng`. */
export function applyTripWear(game: Game, who: Id, uid: string, km: number): void {
  const mode = mechanicsModeOf(game);
  if (mode === 'off' || km <= 0) return;
  const v = vehiclesOf(game, who).find((x) => x.uid === uid);
  if (!v) return;
  const def = vehicleDefs(game).get(v.kind);
  const scale = mode === 'realistic' ? 1.15 : 0.5;
  const perf = vehiclePerformanceOf(v);
  const m = vehicleMechanicsOf(v);

  const next: VehicleMechanics = {
    engine: clampPct(m.engine - km * 0.45 * scale * perf.wearMult),
    chassis: clampPct(m.chassis - km * 0.25 * scale * perf.wearMult),
    brakes: clampPct(m.brakes - km * 0.55 * scale * perf.wearMult),
    tires: clampPct(m.tires - km * 0.65 * scale * perf.wearMult * perf.tireWearMult),
    fuel: def?.mode === 'car' ? clampPct(m.fuel - km * 3.8 * scale * perf.fuelMult) : m.fuel,
    battery: def?.mode === 'ebike' ? clampPct(m.battery - km * 4.2 * scale * perf.fuelMult) : m.battery,
    odometerKm: Math.round((m.odometerKm + km) * 10) / 10,
  };

  updateVehicle(game, who, uid, (cur) => ({ ...cur, mechanics: next }));
  if (game.char(who).isPlayer) {
    if (def?.mode === 'car' && next.fuel < 20)
      game.narrate(`Low fuel warning on your ${def.label.toLowerCase()} (${Math.round(next.fuel)}%).`, 'warn');
    if (Math.min(next.engine, next.brakes, next.tires) < 35) {
      game.narrate(`Your ${def?.label.toLowerCase() ?? 'vehicle'} needs workshop service soon.`, 'warn');
    }
  }
}

/**
 * Apply deterministic collision wear from a vehicle bump (`impactSpeedMps` >= 1.2 m/s).
 * Reduces `chassis` primarily so visible rust/dents show up via the existing wear tier.
 * Returns chassis damage dealt. NEVER touches `game.rng`.
 */
export function applyCollisionWear(game: Game, who: Id, uid: string, impactSpeedMps: number): number {
  const mode = mechanicsModeOf(game);
  if (mode === 'off' || !Number.isFinite(impactSpeedMps) || impactSpeedMps < 1.2) return 0;
  const v = vehiclesOf(game, who).find((x) => x.uid === uid);
  if (!v) return 0;
  const scale = mode === 'realistic' ? 1.15 : 0.55;
  const perf = vehiclePerformanceOf(v);
  const m = vehicleMechanicsOf(v);
  const severity = Math.min(18, (impactSpeedMps - 0.6) * 2.4);
  const chassisDmg = Math.round(severity * scale * perf.wearMult * 10) / 10;
  if (chassisDmg <= 0) return 0;
  const engineDmg = Math.round(chassisDmg * 0.35 * 10) / 10;
  const tireDmg = Math.round(chassisDmg * 0.25 * perf.tireWearMult * 10) / 10;
  const next: VehicleMechanics = {
    ...m,
    chassis: clampPct(m.chassis - chassisDmg),
    engine: clampPct(m.engine - engineDmg),
    tires: clampPct(m.tires - tireDmg),
  };
  updateVehicle(game, who, uid, (cur) => ({ ...cur, mechanics: next }));
  return Math.round((m.chassis - next.chassis) * 10) / 10;
}

export function serviceVehicle(
  game: Game,
  who: Id,
  uid: string,
  useInventoryParts = true,
): { ok: boolean; reason?: string; cost: number; usedParts: string[] } {
  const v = vehiclesOf(game, who).find((x) => x.uid === uid && !x.stolen);
  if (!v) return { ok: false, reason: 'Vehicle not found.', cost: 0, usedParts: [] };
  const m = vehicleMechanicsOf(v);
  const missing = 400 - (m.engine + m.chassis + m.brakes + m.tires);
  const baseFee = Math.max(v.broken ? v.broken.worth : 15, Math.round(missing * 0.85));

  const usedParts: string[] = [];
  const inv = game.world.characters[who]?.inventory ?? {};
  let discount = 0;
  if (useInventoryParts) {
    for (const partId of ['machine-parts', 'lubricant-oil', 'steel-plate']) {
      if ((inv[partId] ?? 0) > 0 && discount < 0.7) {
        usedParts.push(partId);
        discount = Math.min(0.7, discount + 0.35);
      }
    }
  }
  const cost = Math.max(0, Math.round(baseFee * (1 - discount)));
  if (cost > 0 && game.stat(who, MONEY) < cost) {
    return { ok: false, reason: `You need ${money(cost)} for service.`, cost, usedParts: [] };
  }
  for (const partId of usedParts) game.give(who, partId, -1);
  if (cost > 0) pay(game, who, -cost, { with: 'Workshop Service', category: 'transport', note: vehicleDefs(game).get(v.kind)?.label ?? v.kind });

  updateVehicle(game, who, uid, ({ broken: _b, ...cur }) => ({
    ...cur,
    mechanics: { ...vehicleMechanicsOf(cur), engine: 100, chassis: 100, brakes: 100, tires: 100, battery: 100 },
  }));
  if (game.content.stats.has('skill.mechanics')) game.addStats(who, { 'skill.mechanics': 1.5 });
  if (game.char(who).isPlayer) {
    const label = v.customName ?? vehicleDefs(game).get(v.kind)?.label ?? v.kind;
    game.narrate(
      `Serviced ${label}: engine, chassis, brakes, and tires restored to 100%${usedParts.length ? ` (used ${usedParts.join(', ')})` : ''} for ${money(cost)}.`,
      'good',
    );
  }
  return { ok: true, cost, usedParts };
}

export function refuelVehicle(game: Game, who: Id, uid: string): { ok: boolean; reason?: string; cost: number; usedItem?: string } {
  const v = vehiclesOf(game, who).find((x) => x.uid === uid && !x.stolen);
  if (!v) return { ok: false, reason: 'Vehicle not found.', cost: 0 };
  const m = vehicleMechanicsOf(v);
  const inv = game.world.characters[who]?.inventory ?? {};
  const canister = ['refined-fuel', 'distilled-aether'].find((id) => (inv[id] ?? 0) > 0);
  if (canister) {
    game.give(who, canister, -1);
    updateVehicle(game, who, uid, (cur) => ({ ...cur, mechanics: { ...vehicleMechanicsOf(cur), fuel: 100, battery: 100 } }));
    if (game.char(who).isPlayer) game.narrate(`Refueled using your ${canister.replace('-', ' ')} — tank is at 100%.`, 'good');
    return { ok: true, cost: 0, usedItem: canister };
  }
  const missing = Math.max(100 - m.fuel, 100 - m.battery);
  const cost = Math.max(5, Math.ceil(missing * 0.45));
  if (game.stat(who, MONEY) < cost) return { ok: false, reason: `You need ${money(cost)} to refuel.`, cost };
  pay(game, who, -cost, { with: 'Fuel Station', category: 'transport', note: vehicleDefs(game).get(v.kind)?.label ?? v.kind });
  updateVehicle(game, who, uid, (cur) => ({ ...cur, mechanics: { ...vehicleMechanicsOf(cur), fuel: 100, battery: 100 } }));
  if (game.char(who).isPlayer) game.narrate(`Topped off fuel and battery to 100% for ${money(cost)}.`, 'good');
  return { ok: true, cost };
}

export function installVehicleMod(game: Game, who: Id, uid: string, modId: VehicleModId): { ok: boolean; reason?: string; cost: number } {
  const v = vehiclesOf(game, who).find((x) => x.uid === uid && !x.stolen);
  const mod = VEHICLE_MODS.find((m) => m.id === modId);
  if (!v || !mod) return { ok: false, reason: 'Vehicle or upgrade not found.', cost: 0 };
  if (v.mods?.includes(modId)) return { ok: false, reason: `${mod.label} is already installed.`, cost: 0 };

  const inv = game.world.characters[who]?.inventory ?? {};
  const hasAllParts = Object.entries(mod.parts).every(([id, q]) => (inv[id] ?? 0) >= q);
  const cost = hasAllParts ? Math.round(mod.cash * 0.5) : mod.cash;
  if (cost > 0 && game.stat(who, MONEY) < cost) return { ok: false, reason: `You need ${money(cost)} for ${mod.label}.`, cost };
  if (hasAllParts) {
    for (const [id, q] of Object.entries(mod.parts)) game.give(who, id, -q);
  }
  if (cost > 0) pay(game, who, -cost, { with: 'Vehicle Upgrade', category: 'transport', note: mod.label });

  updateVehicle(game, who, uid, (cur) => ({ ...cur, mods: [...(cur.mods ?? []), modId] }));
  if (game.content.stats.has('skill.mechanics')) game.addStats(who, { 'skill.mechanics': 2.0 });
  if (game.char(who).isPlayer) {
    game.narrate(`Installed ${mod.label} on ${v.customName ?? vehicleDefs(game).get(v.kind)?.label ?? v.kind}.`, 'good');
  }
  return { ok: true, cost };
}

export function paintVehicle(game: Game, who: Id, uid: string, paintId: string): { ok: boolean; reason?: string; cost: number } {
  const v = vehiclesOf(game, who).find((x) => x.uid === uid && !x.stolen);
  const paint = VEHICLE_PAINTS.find((p) => p.id === paintId);
  if (!v || !paint) return { ok: false, reason: 'Vehicle or paint finish not found.', cost: 0 };
  if (game.stat(who, MONEY) < paint.price) return { ok: false, reason: `You need ${money(paint.price)} for a repaint.`, cost: paint.price };
  pay(game, who, -paint.price, { with: 'Paint Booth', category: 'transport', note: paint.label });
  updateVehicle(game, who, uid, (cur) => ({ ...cur, paint: paint.hex }));
  if (game.char(who).isPlayer) game.narrate(`Repainted in ${paint.label}.`, 'good');
  return { ok: true, cost: paint.price };
}

export function manufactureVehicle(
  game: Game,
  who: Id,
  blueprintId: Id,
  customName?: string,
): { ok: boolean; reason?: string; vehicle?: OwnedVehicle } {
  const bp = VEHICLE_BLUEPRINTS.find((b) => b.id === blueprintId);
  if (!bp) return { ok: false, reason: 'Blueprint not found.' };
  const inv = game.world.characters[who]?.inventory ?? {};
  const missing = Object.entries(bp.parts)
    .filter(([id, need]) => (inv[id] ?? 0) < need)
    .map(([id, need]) => `${need}× ${game.content.items.get(id)?.label ?? id}`);
  if (missing.length) {
    return { ok: false, reason: `Missing parts: ${missing.join(', ')}.` };
  }
  for (const [id, need] of Object.entries(bp.parts)) game.give(who, id, -need);

  const uid = `${bp.id}-${game.world.time}-${vehiclesOf(game, who).length}`;
  const built: OwnedVehicle = {
    uid,
    kind: bp.id,
    at: game.char(who).location,
    mechanics: { ...DEFAULT_MECHANICS },
    mods: [],
    ...(customName ? { customName } : {}),
  };
  setVehicles(game, who, [...vehiclesOf(game, who), built]);
  if (game.content.stats.has('skill.mechanics')) game.addStats(who, { 'skill.mechanics': 4.0 });

  const entry: LoreEntry = {
    id: `vehicle-built:${bp.id}:${dayOf(game.world.time)}`,
    title: `Built ${customName ?? bp.label}`,
    category: 'Craft',
    body: `Assembled a custom ${bp.label} from real supply-chain components at the workshop.`,
    t: game.world.time,
  };
  game.emit('lore.add', { entry });
  if (game.char(who).isPlayer) game.narrate(`Finished assembling your custom ${customName ?? bp.label}! It is parked outside.`, 'good');
  return { ok: true, vehicle: built };
}
