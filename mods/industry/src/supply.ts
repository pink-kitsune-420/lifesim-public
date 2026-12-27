// Replay-safe world supply chain state: extraction & processing facilities, real shop stockrooms,
// persistent era-themed NPC workers, daily production/restock simulation, and player hands-on work.
// Uses deterministic Rng.fromSeed / diceFor — NEVER game.rng.
import { dayOf, hm, Rng, type Character, type Game, type Id, type Json, type LoreEntry, type RoutineBlock, type World } from '@lifesim/engine';
import { diceFor, groundOfDistrict, MONEY, pay } from '@lifesim/mod-core-life';
import {
  ALL_FACILITY_KINDS,
  FACILITY_THEMES,
  inferIndustryEra,
  PROCESS_RECIPES,
  type FacilityKind,
  type IndustryEra,
  type SupplyMode,
} from './catalog';

export interface FacilityState {
  id: Id;
  kind: FacilityKind;
  name: string;
  district: Id;
  era: IndustryEra;
  stock: Record<Id, number>;
  workers: Id[];
  status: 'active' | 'no-power' | 'damaged' | 'idle';
  lastTickDay: number;
}

export const INDUSTRY_STATE = 'industry';

export interface ShopStockState {
  placeId: Id;
  district: Id;
  items: Record<Id, number>;
  capacity: number;
  fullness: number;
  shortageLevel: number;
  lastRestockDay: number;
}

export interface IndustryWorldState {
  facilities: Record<Id, FacilityState>;
  shops: Record<Id, ShopStockState>;
  lastDay: number;
}

const EMPTY_STATE: IndustryWorldState = { facilities: {}, shops: {}, lastDay: -1 };
const DEFAULT_SHOP_CAP = 12;
const WORKER_FIRST = ['Owen', 'Nadia', 'Tomas', 'Vera', 'Callum', 'Sora', 'Henrik', 'Mabel', 'Tariq', 'Linnea'];
const WORKER_LAST = ['Carver', 'Dalton', 'Hollis', 'Kerr', 'Maddox', 'Okafor', 'Rios', 'Stanton', 'Turner', 'Ward'];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

function seedFrom(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function supplyModeOf(game: Game): SupplyMode {
  if (!game.content.worldOptions.has('economy.supply')) return 'living';
  const v = game.option<string>('economy.supply');
  return v === 'strict' || v === 'abundant' ? v : 'living';
}

export const industryOf = (world: World): IndustryWorldState =>
  (world.flags[INDUSTRY_STATE] as unknown as IndustryWorldState | undefined) ?? EMPTY_STATE;

export const facilitiesOf = (world: World): FacilityState[] => Object.values(industryOf(world).facilities).sort((a, b) => a.id.localeCompare(b.id));

export const facilityOf = (world: World, id: Id | undefined): FacilityState | null => (id ? (industryOf(world).facilities[id] ?? null) : null);

export const shopStockStateOf = (world: World, placeId: Id | undefined): ShopStockState | null =>
  placeId ? (industryOf(world).shops[placeId] ?? null) : null;

export function shopFullnessOf(world: World, placeId: Id | undefined): number {
  const s = shopStockStateOf(world, placeId);
  return s ? s.fullness : 1;
}

export function computeShopFullness(items: Readonly<Record<Id, number>>, capacity: number): number {
  const vals = Object.values(items);
  if (!vals.length || capacity <= 0) return 1;
  const total = vals.reduce((sum, n) => sum + Math.max(0, Math.min(capacity, n)), 0);
  return Math.max(0, Math.min(1, Math.round((total / (vals.length * capacity)) * 100) / 100));
}

export function supplyPriceFactor(game: Game, placeId: Id): number {
  if (supplyModeOf(game) === 'abundant') return 1;
  const s = shopStockStateOf(game.world, placeId);
  if (!s) return 1;
  if (s.fullness >= 0.7) return 1;
  if (s.fullness >= 0.35) return 1.08;
  return s.shortageLevel >= 2 ? 1.25 : 1.18;
}

export function supplyStatusLabel(world: World, placeId: Id): string | null {
  const s = shopStockStateOf(world, placeId);
  if (!s) return null;
  if (s.fullness <= 0.01) return 'Out of stock';
  if (s.fullness < 0.35) return s.shortageLevel >= 2 ? 'Shortage (+25%)' : 'Shortage (+18%)';
  if (s.fullness < 0.7) return 'Low stock (+8%)';
  return 'Well stocked';
}

function shopSoldItems(game: Game, placeId: Id): Id[] {
  const place = game.world.places[placeId];
  if (!place) return [];
  const cats = place.tags.filter((t) => t.startsWith('shop:')).map((t) => `sold:${t.slice(5)}`);
  if (!cats.length) return [];
  return game.content.items
    .all()
    .filter((it) => it.price !== undefined && it.tags.some((t) => cats.includes(t)))
    .map((it) => it.id)
    .slice(0, 18);
}

function facilitySeedStock(kind: FacilityKind): Record<Id, number> {
  switch (kind) {
    case 'mine':
      return { 'raw-ore': 10, 'coal-seam': 10, limestone: 8, 'raw-crystal': 6, 'iron-ingot': 4, 'steel-plate': 3, 'cement-bag': 4 };
    case 'oil-refinery':
      return { 'crude-oil': 10, 'pine-pitch': 6, 'refined-fuel': 5, 'lubricant-oil': 5, 'plastic-pellets': 4, bitumen: 4, 'distilled-aether': 3 };
    case 'sawmill':
      return { 'raw-timber': 12, 'debarked-log': 6, 'lumber-plank': 10, 'structural-beam': 4, 'wood-pulp': 6, 'charcoal-sack': 6 };
    case 'factory':
      return {
        'steel-plate': 5,
        'lubricant-oil': 4,
        'copper-wire': 5,
        'plastic-pellets': 4,
        'machine-parts': 4,
        'glass-pane': 4,
        'electronics-kit': 3,
        'packaged-goods': 8,
      };
    case 'warehouse':
      return { 'packaged-goods': 14, 'lumber-plank': 12, 'machine-parts': 6, 'refined-fuel': 6, 'supply-pallet': 6 };
  }
}

function chooseDistricts(world: World): Id[] {
  const all = Object.keys(world.districts).sort();
  const habitable = all.filter((id) => {
    const g = groundOfDistrict(world, id);
    return !g || (!g.adrift && g.air !== 'none');
  });
  return habitable.length ? habitable : all;
}

function emitSync(game: Game, next: IndustryWorldState): void {
  game.emit('industry.sync', { state: next });
}

function spawnWorker(game: Game, facility: FacilityState, era: IndustryEra): Id {
  const wid = `industry.worker.${facility.kind}.${facility.district}`;
  if (game.world.characters[wid]) return wid;
  const theme = FACILITY_THEMES[era][facility.kind];
  const rng = Rng.fromSeed(seedFrom(wid));
  const first = WORKER_FIRST[rng.int(0, WORKER_FIRST.length - 1)]!;
  const last = WORKER_LAST[rng.int(0, WORKER_LAST.length - 1)]!;
  const pronouns = rng.next() < 0.5 ? 'she' : 'he';
  // Keep industry workers at their own hidden facility workplace so they don't crowd public cafés or skew ambient gossip.
  const workPlaceId = facility.id;
  if (!game.world.places[workPlaceId]) {
    game.emit('place.add', {
      place: {
        id: workPlaceId,
        name: facility.name,
        district: facility.district,
        description: `The working floor of ${facility.name}.`,
        tags: ['industry', 'workplace', facility.kind],
        public: false,
        hidden: true,
        rooms: [],
      } as never,
    });
  }
  const routine: RoutineBlock[] = [
    { days: ALL_DAYS, from: hm(7, 30), to: hm(17, 0), at: workPlaceId, doing: `working at ${facility.name}` },
    { days: ALL_DAYS, from: hm(17, 0), to: hm(21, 0), at: workPlaceId, doing: 'winding down after shift' },
  ];
  const character: Character = {
    id: wid,
    name: `${first} ${last}`,
    descriptor: `${theme.workerRole.toLowerCase()} in work gear`,
    pronouns,
    age: 24 + rng.int(0, 28),
    lod: 'abstract',
    location: workPlaceId,
    homeId: workPlaceId,
    stats: { [MONEY]: 380 },
    inventory: {},
    conditions: {},
    traits: ['industrious'],
    routine,
    flags: {
      industryWorker: {
        facilityId: facility.id,
        kind: facility.kind,
        role: theme.workerRole,
        uniformMain: theme.uniformMain,
        uniformTrim: theme.uniformTrim,
      } as unknown as Json,
      job: theme.workerRole,
      facts: [`${pronouns} works as a ${theme.workerRole.toLowerCase()} at ${facility.name}`],
    },
  };
  game.emit('character.add', { character });
  return wid;
}

/** Deterministically initialize era-matched supply-chain facilities, workers & shop stockrooms. NEVER touches `game.rng`. */
export function ensureIndustryWorld(game: Game): void {
  const prev = industryOf(game.world);
  const districts = chooseDistricts(game.world);
  if (!districts.length) return;

  const facilities: Record<Id, FacilityState> = { ...prev.facilities };
  const shops: Record<Id, ShopStockState> = { ...prev.shops };
  let changed = false;

  ALL_FACILITY_KINDS.forEach((kind, idx) => {
    const id = `industry.${kind}`;
    if (!facilities[id]) {
      const district = districts[idx % districts.length]!;
      const era = inferIndustryEra(game.world, district);
      const theme = FACILITY_THEMES[era][kind];
      const f: FacilityState = {
        id,
        kind,
        name: theme.name,
        district,
        era,
        stock: facilitySeedStock(kind),
        workers: [],
        status: 'active',
        lastTickDay: dayOf(game.world.time),
      };
      f.workers = [spawnWorker(game, f, era)];
      facilities[id] = f;
      changed = true;
    } else if (!facilities[id]!.workers.some((w) => !!game.world.characters[w])) {
      const f = facilities[id]!;
      facilities[id] = { ...f, workers: [spawnWorker(game, f, f.era)] };
      changed = true;
    }
  });

  for (const p of Object.values(game.world.places)) {
    if (!p.tags.some((t) => t.startsWith('shop:')) || p.hidden) continue;
    if (shops[p.id]) continue;
    const sold = shopSoldItems(game, p.id);
    if (!sold.length) continue;
    const rng = Rng.fromSeed(seedFrom(`shop:${p.id}`));
    const items: Record<Id, number> = {};
    for (const itemId of sold) items[itemId] = 8 + rng.int(0, 4);
    shops[p.id] = {
      placeId: p.id,
      district: p.district,
      items,
      capacity: DEFAULT_SHOP_CAP,
      fullness: computeShopFullness(items, DEFAULT_SHOP_CAP),
      shortageLevel: 0,
      lastRestockDay: dayOf(game.world.time),
    };
    changed = true;
  }

  if (changed) emitSync(game, { facilities, shops, lastDay: prev.lastDay < 0 ? dayOf(game.world.time) : prev.lastDay });
}

function districtPowerOut(world: World, district: Id): boolean {
  const power = world.flags.power as { grids?: Record<string, { cuts?: Record<string, unknown> }> } | undefined;
  if (!power?.grids) return false;
  return Object.values(power.grids).some((g) => !!g.cuts?.[district]);
}

function facilityHasFire(world: World, district: Id): boolean {
  const inc = world.flags.buildingIncidents as Record<Id, { district?: Id; fire?: number }> | undefined;
  if (!inc) return false;
  return Object.values(inc).some((i) => i.district === district && (i.fire ?? 0) > 0);
}

/** Daily automated supply-chain production & warehouse→shop restock cycle. NEVER touches `game.rng`. */
export function stepIndustrySupply(game: Game): void {
  const cur = industryOf(game.world);
  if (!Object.keys(cur.facilities).length) return;
  const day = dayOf(game.world.time);
  const dice = diceFor(game, `industry:${day}`);
  const mode = supplyModeOf(game);

  let changed = false;
  const facilities: Record<Id, FacilityState> = {};
  for (const [id, f] of Object.entries(cur.facilities)) {
    const needsGrid = f.era === 'modern' || f.era === 'industrial' || f.era === 'scifi';
    const powerOut = needsGrid && districtPowerOut(game.world, f.district);
    const onFire = facilityHasFire(game.world, f.district);
    const status: FacilityState['status'] = onFire ? 'damaged' : powerOut ? 'no-power' : 'active';
    let stock = f.stock;
    let lastTickDay = f.lastTickDay;
    if (status !== f.status) changed = true;

    if (day > f.lastTickDay && status === 'active') {
      stock = { ...f.stock };
      const add = (k: Id, n: number) => {
        stock[k] = Math.min(80, Math.max(0, (stock[k] ?? 0) + n));
      };
      if (f.kind === 'mine') {
        add('raw-ore', 3);
        add('coal-seam', 2);
        add('limestone', 2);
        if ((stock['raw-ore'] ?? 0) >= 1 && (stock['coal-seam'] ?? 0) >= 1) {
          add('raw-ore', -1);
          add('coal-seam', -1);
          add('iron-ingot', 1);
        }
        if ((stock['iron-ingot'] ?? 0) >= 1 && (stock['coal-seam'] ?? 0) >= 1) {
          add('iron-ingot', -1);
          add('coal-seam', -1);
          add('steel-plate', 1);
        }
      } else if (f.kind === 'oil-refinery') {
        add('crude-oil', 3);
        if ((stock['crude-oil'] ?? 0) >= 1) {
          add('crude-oil', -1);
          add('refined-fuel', 2);
          add('lubricant-oil', 1);
          add('bitumen', 1);
          add('plastic-pellets', 1);
        }
      } else if (f.kind === 'sawmill') {
        add('raw-timber', 3);
        if ((stock['raw-timber'] ?? 0) >= 1) {
          add('raw-timber', -1);
          add('debarked-log', 1);
        }
        if ((stock['debarked-log'] ?? 0) >= 1) {
          add('debarked-log', -1);
          add('lumber-plank', 2);
          add('wood-pulp', 1);
        }
      } else if (f.kind === 'factory') {
        add('machine-parts', 1);
        add('glass-pane', 1);
        add('packaged-goods', 3);
      } else if (f.kind === 'warehouse') {
        add('packaged-goods', 4);
        add('lumber-plank', 2);
        add('supply-pallet', 2);
      }
      lastTickDay = day;
      changed = true;
    }
    facilities[id] = { ...f, status, stock, lastTickDay };
  }

  const shops: Record<Id, ShopStockState> = {};
  const wh = facilities['industry.warehouse'];
  const whOnline = !!wh && wh.status === 'active';
  for (const [pid, s] of Object.entries(cur.shops)) {
    let next = s;
    if (day > s.lastRestockDay) {
      const items = { ...s.items };
      if (mode === 'abundant') {
        for (const k of Object.keys(items)) items[k] = s.capacity;
        next = { ...s, items, fullness: 1, shortageLevel: 0, lastRestockDay: day };
      } else if (whOnline && (wh!.stock['packaged-goods'] ?? 0) > 0) {
        for (const k of Object.keys(items)) {
          const curQty = items[k] ?? 0;
          // Ambient town shoppers slightly buy down stock before delivery restores it
          const bought = dice.next() < 0.35 ? 1 : 0;
          items[k] = Math.min(s.capacity, Math.max(0, curQty - bought + 2));
        }
        wh!.stock['packaged-goods'] = Math.max(0, (wh!.stock['packaged-goods'] ?? 0) - 1);
        next = {
          ...s,
          items,
          fullness: computeShopFullness(items, s.capacity),
          shortageLevel: Math.max(0, s.shortageLevel - 1),
          lastRestockDay: day,
        };
      } else {
        for (const k of Object.keys(items)) {
          const curQty = items[k] ?? 0;
          if (curQty > 0 && dice.next() < 0.55) items[k] = curQty - 1;
        }
        next = {
          ...s,
          items,
          fullness: computeShopFullness(items, s.capacity),
          shortageLevel: Math.min(4, s.shortageLevel + 1),
          lastRestockDay: day,
        };
      }
      changed = true;
    }
    shops[pid] = next;
  }

  if (changed) emitSync(game, { facilities, shops, lastDay: Math.max(cur.lastDay, day) });
}

/** Adjust a single shop's real stockroom/shelf count after a buy (`delta < 0`) or player sale (`delta > 0`). */
export function adjustShopStock(game: Game, placeId: Id, itemId: Id, delta: number): void {
  if (!delta) return;
  const s = shopStockStateOf(game.world, placeId);
  if (!s) return;
  const items = { ...s.items };
  const prev = items[itemId] ?? Math.round(s.capacity * s.fullness);
  const nextQty = Math.max(0, Math.min(s.capacity, prev + delta));
  if (nextQty === prev) return;
  items[itemId] = nextQty;
  const next: ShopStockState = {
    ...s,
    items,
    fullness: computeShopFullness(items, s.capacity),
    shortageLevel: delta > 0 ? Math.max(0, s.shortageLevel - 1) : s.shortageLevel,
  };
  game.emit('industry.shop-stock', { placeId, shop: next });
}

/** Hands-on player shift / equipment processing step at any extraction, processing, or warehouse facility. */
export function runFacilityProcess(
  game: Game,
  facilityId: Id,
  recipeId: Id,
  actorId: Id,
): { ok: boolean; reason?: string; produced: Record<Id, number>; paid: number } {
  const f = facilityOf(game.world, facilityId);
  const recipe = PROCESS_RECIPES.find((r) => r.id === recipeId && r.facility === f?.kind);
  if (!f || !recipe) return { ok: false, reason: 'Facility or process not found.', produced: {}, paid: 0 };
  if (f.status === 'no-power') return { ok: false, reason: `${f.name} has no electrical power right now.`, produced: {}, paid: 0 };
  if (f.status === 'damaged') return { ok: false, reason: `${f.name} is halted during an active fire.`, produced: {}, paid: 0 };

  const actor = game.world.characters[actorId];
  if (!actor) return { ok: false, reason: 'Worker not found.', produced: {}, paid: 0 };

  // Check inputs from actor inventory first, falling back to facility yard stock
  const fromPlayer: Record<Id, number> = {};
  const fromYard: Record<Id, number> = {};
  const nextYard = { ...f.stock };

  for (const [itemId, need] of Object.entries(recipe.inputs)) {
    const invQty = actor.inventory[itemId] ?? 0;
    const yardQty = nextYard[itemId] ?? 0;
    // Allow timber mod 'log' to substitute for 'raw-timber' at sawmills
    const logAlt = itemId === 'raw-timber' ? (actor.inventory['log'] ?? 0) : 0;
    if (invQty + logAlt + yardQty < need) {
      const label = game.content.items.get(itemId)?.label ?? itemId;
      return { ok: false, reason: `Need ${need}× ${label.toLowerCase()} in inventory or yard stock.`, produced: {}, paid: 0 };
    }
    let rem = need;
    const takeInv = Math.min(rem, invQty);
    if (takeInv > 0) {
      fromPlayer[itemId] = (fromPlayer[itemId] ?? 0) + takeInv;
      rem -= takeInv;
    }
    if (rem > 0 && logAlt > 0) {
      const takeLog = Math.min(rem, logAlt);
      fromPlayer['log'] = (fromPlayer['log'] ?? 0) + takeLog;
      rem -= takeLog;
    }
    if (rem > 0) {
      fromYard[itemId] = rem;
      nextYard[itemId] = Math.max(0, yardQty - rem);
    }
  }

  for (const [id, qty] of Object.entries(fromPlayer)) game.give(actorId, id, -qty);
  const produced: Record<Id, number> = {};
  for (const [id, qty] of Object.entries(recipe.outputs)) {
    produced[id] = qty;
    if (game.content.items.has(id)) game.give(actorId, id, qty);
    nextYard[id] = Math.min(80, (nextYard[id] ?? 0) + 1);
  }
  game.emit('industry.facility-stock', { facilityId: f.id, stock: nextYard });
  pay(game, actorId, recipe.pay, { with: f.name, category: 'wages', note: recipe.label });
  if (recipe.skill && game.content.stats.has(recipe.skill)) game.addStats(actorId, { [recipe.skill]: 1.4 });

  const loreId = `industry:${f.kind}`;
  if (!((game.world.flags.lore as { id: string }[] | undefined) ?? []).some((l) => l.id === loreId)) {
    const entry: LoreEntry = {
      id: loreId,
      title: `First shift at ${f.name}`,
      category: 'Industry',
      body: `Completed "${recipe.label}" at ${f.name}, moving real raw inputs and processed goods along the local supply chain.`,
      t: game.world.time,
    };
    game.emit('lore.add', { entry });
  }
  if (actor.isPlayer) {
    const outText = Object.entries(produced)
      .map(([id, n]) => `${n}× ${(game.content.items.get(id)?.label ?? id).toLowerCase()}`)
      .join(', ');
    game.narrate(`${f.name}: completed ${recipe.label.toLowerCase()} → ${outText} (+${recipe.pay} pay).`, 'good');
  }
  return { ok: true, produced, paid: recipe.pay };
}

/** Deliver a supply pallet (or wholesale packaged goods) into a shop's backroom stockroom. */
export function deliverPalletToShop(game: Game, placeId: Id, actorId: Id): { ok: boolean; reason?: string; bonus: number } {
  const s = shopStockStateOf(game.world, placeId);
  const place = game.world.places[placeId];
  const actor = game.world.characters[actorId];
  if (!s || !place || !actor) return { ok: false, reason: 'No stockroom here.', bonus: 0 };

  const pallet = (actor.inventory['supply-pallet'] ?? 0) > 0;
  const boxed = (actor.inventory['packaged-goods'] ?? 0) > 0;
  if (!pallet && !boxed) return { ok: false, reason: 'Carry a shop restock pallet or wholesale boxed goods.', bonus: 0 };

  const used = pallet ? 'supply-pallet' : 'packaged-goods';
  const boost = pallet ? 4 : 2;
  const bonus = pallet ? 95 : 42;
  game.give(actorId, used, -1);

  const items = { ...s.items };
  for (const k of Object.keys(items)) items[k] = Math.min(s.capacity, (items[k] ?? 0) + boost);
  const next: ShopStockState = {
    ...s,
    items,
    fullness: computeShopFullness(items, s.capacity),
    shortageLevel: 0,
    lastRestockDay: dayOf(game.world.time),
  };
  game.emit('industry.shop-stock', { placeId, shop: next });
  pay(game, actorId, bonus, { with: place.name, category: 'wages', note: `Restock delivery (${used})` });
  if (actor.isPlayer) {
    game.narrate(
      `Delivered ${pallet ? 'a restock pallet' : 'wholesale boxed goods'} to ${place.name}'s backroom (+${bonus} bonus, shelves now ${Math.round(next.fullness * 100)}% full).`,
      'good',
    );
  }
  return { ok: true, bonus };
}
