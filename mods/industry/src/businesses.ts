// Player-owned businesses, adult (18+) NPC hiring & shifts, pricing markups, wholesale supply
// contracts, rolling 14-day P&L ledger, and source-neutral runtime extension registries.
// Replay-safe, deterministic (FNV-1a / seeded — NEVER mutates `game.rng`).
import { ADULT_AGE, dayOf, type Game, type Id, type Json, type LoreEntry, type Place, type World } from '@lifesim/engine';
import { adultHooksGateAllowed, MONEY, pay, recordBusinessRegularVisit } from '@lifesim/mod-core-life';
import { inferIndustryEra, type IndustryEra } from './catalog';
import { computeShopFullness, facilitiesOf, facilityOf, shopStockStateOf } from './supply';

export const BUSINESSES_STATE = 'businesses';

export type BusinessKind = 'shopfront' | 'workshop' | 'facility' | 'farmstead' | 'venue';
export type BusinessTenure = 'owned' | 'leased';
export type BusinessStaffRole = 'clerk' | 'craftsman' | 'manager' | 'handler';
export type BusinessShift = 'day' | 'evening';

export interface BusinessTemplateExtension {
  id: Id;
  kind: BusinessKind;
  label: string;
  eraLabels?: Partial<Record<IndustryEra, string>>;
  buyPrice: number;
  leaseDaily: number;
  tags?: readonly string[];
  defaultStockItems?: readonly Id[];
  dailyFootTraffic?: number;
  adultOnly?: boolean;
}

export interface ExternalShopStockExtension {
  id: Id;
  adultOnly?: boolean;
  itemsFor?: (game: Game, place: Place) => readonly { id: Id; label?: string; price?: number; qty: number }[];
  stockOf?: (game: Game, placeId: Id, itemId: Id) => number | null;
}

export interface ExternalPriceModifierExtension {
  id: Id;
  adultOnly?: boolean;
  factor: (game: Game, placeId: Id) => number;
}

export interface BusinessStaff {
  npcId: Id;
  role: BusinessStaffRole;
  shift: BusinessShift;
  dailyWage: number;
  hiredDay: number;
}

export interface SupplyContract {
  id: Id;
  sourceFacilityId: Id;
  targetPlaceId: Id;
  itemId: Id;
  qtyPerDay: number;
  unitCost: number;
  active: boolean;
}

export interface BusinessLedgerEntry {
  day: number;
  revenue: number;
  cogs: number;
  payroll: number;
  rent: number;
  loanPayment: number;
  netProfit: number;
}

export interface OwnedBusiness {
  id: Id;
  templateId: Id;
  kind: BusinessKind;
  name: string;
  placeId: Id;
  district: Id;
  era: IndustryEra;
  ownerId: Id;
  tenure: BusinessTenure;
  purchasePrice: number;
  leaseDaily: number;
  markup: number;
  open: boolean;
  staff: BusinessStaff[];
  contracts: SupplyContract[];
  ledger: BusinessLedgerEntry[];
  acquiredDay: number;
  lastProcessedDay: number;
  totalProfit: number;
  loanBillId?: Id;
  dailyLoanShare?: number;
}

export interface BusinessesWorldState {
  businesses: Record<Id, OwnedBusiness>;
}

export interface BusinessListing {
  id: Id;
  templateId: Id;
  kind: BusinessKind;
  name: string;
  placeId: Id;
  district: Id;
  era: IndustryEra;
  buyPrice: number;
  leaseDaily: number;
  baseRevenue: number;
  tags: readonly string[];
  adultOnly?: boolean;
}

export interface BusinessTheme {
  shopLabel: string;
  workshopLabel: string;
  facilityLabel: string;
  farmsteadLabel: string;
  venueLabel: string;
  signPrimary: string;
  signTrim: string;
  bannerOpen: string;
  bannerStaffed: string;
  bannerClosed: string;
  glow: string;
}

export const BUSINESS_THEMES: Readonly<Record<IndustryEra, BusinessTheme>> = {
  medieval: {
    shopLabel: 'Apothecary & Guild Shop',
    workshopLabel: 'Guild Charter Workshop',
    facilityLabel: 'Mill & Stoneworks',
    farmsteadLabel: 'Freehold Farmstead',
    venueLabel: 'Guild Hall & Parlor',
    signPrimary: '#6b4226',
    signTrim: '#d97706',
    bannerOpen: '#15803d',
    bannerStaffed: '#ca8a04',
    bannerClosed: '#57534e',
    glow: '#fbbf24',
  },
  industrial: {
    shopLabel: 'Merchant Emporium',
    workshopLabel: 'Mill & Ironworks',
    facilityLabel: 'Steam Foundry & Depot',
    farmsteadLabel: 'Steam Farm & Dairy',
    venueLabel: 'Gaslight Arcade',
    signPrimary: '#3f3f46',
    signTrim: '#eab308',
    bannerOpen: '#0f766e',
    bannerStaffed: '#ea580c',
    bannerClosed: '#475569',
    glow: '#fb923c',
  },
  modern: {
    shopLabel: 'Corner Market & Shop',
    workshopLabel: 'Auto & Repair Shop',
    facilityLabel: 'Logistics Depot',
    farmsteadLabel: 'Family Farmstead',
    venueLabel: 'Neighborhood Lounge',
    signPrimary: '#1e293b',
    signTrim: '#38bdf8',
    bannerOpen: '#16a34a',
    bannerStaffed: '#f59e0b',
    bannerClosed: '#64748b',
    glow: '#fde047',
  },
  arcane: {
    shopLabel: 'Arcane Emporium',
    workshopLabel: 'Artificer Charter',
    facilityLabel: 'Aether Works & Vault',
    farmsteadLabel: 'Ley-Herb Conservatory',
    venueLabel: 'Sanctum Salon',
    signPrimary: '#312e81',
    signTrim: '#c4b5fd',
    bannerOpen: '#0891b2',
    bannerStaffed: '#a855f7',
    bannerClosed: '#475569',
    glow: '#67e8f9',
  },
  scifi: {
    shopLabel: 'Station Supply Bay',
    workshopLabel: 'Skiff & Mech Garage',
    facilityLabel: 'Orbital Depot',
    farmsteadLabel: 'Hydro-Dome Farmstead',
    venueLabel: 'Starlight Concourse',
    signPrimary: '#0f172a',
    signTrim: '#38bdf8',
    bannerOpen: '#0284c7',
    bannerStaffed: '#22d3ee',
    bannerClosed: '#334155',
    glow: '#7dd3fc',
  },
};

export interface BusinessOpResult {
  ok: boolean;
  reason?: string;
  business?: OwnedBusiness;
}

const MAX_LEDGER_DAYS = 14;
const MIN_MARKUP = 0.85;
const MAX_MARKUP = 1.35;

const BUSINESS_TEMPLATES = new Map<Id, BusinessTemplateExtension>();
const EXTERNAL_STOCK_HOOKS = new Map<Id, ExternalShopStockExtension>();
const EXTERNAL_PRICE_HOOKS = new Map<Id, ExternalPriceModifierExtension>();

function stableHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

export function clampBusinessMarkup(markup: number): number {
  if (!Number.isFinite(markup)) return 1;
  return Math.round(Math.max(MIN_MARKUP, Math.min(MAX_MARKUP, markup)) * 100) / 100;
}

function canUseAdultExtension(ext: { adultOnly?: boolean }, actorAge?: number): boolean {
  if (!ext.adultOnly) return true;
  if (actorAge !== undefined && actorAge < ADULT_AGE) return false;
  return adultHooksGateAllowed(actorAge ?? ADULT_AGE);
}

/** Register a custom business template (used by packs or external add-ons). */
export function registerBusinessTemplate(ext: BusinessTemplateExtension): void {
  if (!ext?.id) return;
  BUSINESS_TEMPLATES.set(ext.id, ext);
}

export function unregisterBusinessTemplate(id: Id): boolean {
  return BUSINESS_TEMPLATES.delete(id);
}

export function businessTemplatesOf(game?: Game, actorAge?: number): BusinessTemplateExtension[] {
  const age = actorAge ?? game?.world.characters[game.world.playerId]?.age;
  return [...BUSINESS_TEMPLATES.values()].filter((t) => canUseAdultExtension(t, age));
}

/** Register an optional external shop-stock extension integrated with `industry`'s stock hook. */
export function registerExternalShopStock(ext: ExternalShopStockExtension): void {
  if (!ext?.id) return;
  EXTERNAL_STOCK_HOOKS.set(ext.id, ext);
}

export function unregisterExternalShopStock(id: Id): boolean {
  return EXTERNAL_STOCK_HOOKS.delete(id);
}

export function externalShopStockOf(game: Game, placeId: Id, itemId: Id): number | null {
  const age = game.world.characters[game.world.playerId]?.age;
  for (const ext of EXTERNAL_STOCK_HOOKS.values()) {
    if (!canUseAdultExtension(ext, age)) continue;
    const v = ext.stockOf?.(game, placeId, itemId);
    if (v !== null && v !== undefined) return v;
  }
  return null;
}

export function externalShopItemsFor(game: Game, place: Place): { id: Id; label?: string; price?: number; qty: number }[] {
  const age = game.world.characters[game.world.playerId]?.age;
  const out: { id: Id; label?: string; price?: number; qty: number }[] = [];
  for (const ext of EXTERNAL_STOCK_HOOKS.values()) {
    if (!canUseAdultExtension(ext, age)) continue;
    const items = ext.itemsFor?.(game, place);
    if (items?.length) out.push(...items);
  }
  return out;
}

/** Register an optional external price modifier integrated with `industry`'s `price-modifiers` hook. */
export function registerExternalPriceModifier(ext: ExternalPriceModifierExtension): void {
  if (!ext?.id) return;
  EXTERNAL_PRICE_HOOKS.set(ext.id, ext);
}

export function unregisterExternalPriceModifier(id: Id): boolean {
  return EXTERNAL_PRICE_HOOKS.delete(id);
}

export function businessesStateOf(world: World): BusinessesWorldState {
  const raw = world.flags[BUSINESSES_STATE] as unknown as Partial<BusinessesWorldState> | undefined;
  if (!raw || typeof raw !== 'object' || !raw.businesses || typeof raw.businesses !== 'object') {
    return { businesses: {} };
  }
  return { businesses: raw.businesses };
}

export function businessesOf(world: World): OwnedBusiness[] {
  return Object.values(businessesStateOf(world).businesses).sort((a, b) => a.id.localeCompare(b.id));
}

export function businessById(world: World, id: Id | undefined): OwnedBusiness | null {
  if (!id) return null;
  return businessesStateOf(world).businesses[id] ?? null;
}

export function businessAt(world: World, placeId: Id | undefined): OwnedBusiness | null {
  if (!placeId) return null;
  return businessesOf(world).find((b) => b.placeId === placeId) ?? null;
}

export function playerBusinessesOf(game: Game, ownerId?: Id): OwnedBusiness[] {
  const who = ownerId ?? game.world.playerId;
  return businessesOf(game.world).filter((b) => b.ownerId === who);
}

/** Combined price factor from player business markup (`0.85..1.35`) plus any active external price modifiers. */
export function businessMarkupFactor(game: Game, placeId: Id): number {
  let factor = 1;
  const biz = businessAt(game.world, placeId);
  if (biz) factor *= clampBusinessMarkup(biz.markup);
  const age = game.world.characters[game.world.playerId]?.age;
  for (const ext of EXTERNAL_PRICE_HOOKS.values()) {
    if (!canUseAdultExtension(ext, age)) continue;
    const f = ext.factor(game, placeId);
    if (Number.isFinite(f) && f > 0) factor *= f;
  }
  return Math.max(0.5, Math.min(2.2, Math.round(factor * 1000) / 1000));
}

function classifyPlaceKind(place: Place): BusinessKind | null {
  const tags = place.tags;
  if (tags.some((t) => t.startsWith('shop:') || t === 'market' || t === 'cafe' || t === 'groceries')) return 'shopfront';
  if (tags.some((t) => t === 'workshop' || t === 'garage' || t === 'smithy' || t === 'forge')) return 'workshop';
  if (tags.some((t) => t === 'warehouse' || t === 'factory' || t === 'mill' || t === 'lumber')) return 'facility';
  if (tags.some((t) => t === 'farm' || t === 'cottage')) return 'farmstead';
  return null;
}

function basePriceForKind(kind: BusinessKind, era: IndustryEra): { buyPrice: number; leaseDaily: number; baseRevenue: number } {
  const eraScale = era === 'scifi' ? 1.2 : era === 'arcane' ? 1.15 : era === 'industrial' ? 1.05 : era === 'medieval' ? 0.9 : 1;
  switch (kind) {
    case 'shopfront':
      return { buyPrice: Math.round(650 * eraScale), leaseDaily: Math.round(28 * eraScale), baseRevenue: Math.round(92 * eraScale) };
    case 'workshop':
      return { buyPrice: Math.round(850 * eraScale), leaseDaily: Math.round(34 * eraScale), baseRevenue: Math.round(115 * eraScale) };
    case 'facility':
      return { buyPrice: Math.round(1200 * eraScale), leaseDaily: Math.round(48 * eraScale), baseRevenue: Math.round(150 * eraScale) };
    case 'farmstead':
      return { buyPrice: Math.round(780 * eraScale), leaseDaily: Math.round(30 * eraScale), baseRevenue: Math.round(100 * eraScale) };
    case 'venue':
      return { buyPrice: Math.round(960 * eraScale), leaseDaily: Math.round(40 * eraScale), baseRevenue: Math.round(135 * eraScale) };
  }
}

function eraBusinessLabel(era: IndustryEra, kind: BusinessKind, placeName: string): string {
  const theme = BUSINESS_THEMES[era];
  const suffix =
    kind === 'workshop'
      ? theme.workshopLabel
      : kind === 'facility'
        ? theme.facilityLabel
        : kind === 'farmstead'
          ? theme.farmsteadLabel
          : kind === 'venue'
            ? theme.venueLabel
            : theme.shopLabel;
  return `${placeName} — ${suffix}`;
}

/** Discover era-matched buyable/leasable venues in this world plus any registered extension templates. */
export function availableBusinessListings(game: Game): BusinessListing[] {
  const ownedPlaces = new Set(businessesOf(game.world).map((b) => b.placeId));
  const out: BusinessListing[] = [];
  const places = Object.values(game.world.places)
    .filter((p) => p.public && !p.hidden && p.district && p.kind !== 'street')
    .sort((a, b) => a.id.localeCompare(b.id));

  for (const p of places) {
    if (ownedPlaces.has(p.id)) continue;
    const kind = classifyPlaceKind(p);
    if (!kind) continue;
    const era = inferIndustryEra(game.world, p.district);
    const pricing = basePriceForKind(kind, era);
    out.push({
      id: `biz:${p.id}`,
      templateId: `builtin:${kind}:${era}`,
      kind,
      name: eraBusinessLabel(era, kind, p.name),
      placeId: p.id,
      district: p.district,
      era,
      buyPrice: pricing.buyPrice,
      leaseDaily: pricing.leaseDaily,
      baseRevenue: pricing.baseRevenue,
      tags: p.tags,
    });
  }

  const hostPlace = places[0];
  if (hostPlace) {
    const playerAge = game.world.characters[game.world.playerId]?.age;
    for (const ext of businessTemplatesOf(game, playerAge)) {
      const host = places.find((p) => !ownedPlaces.has(p.id) && (ext.tags ?? []).some((t) => p.tags.includes(t))) ?? hostPlace;
      const era = inferIndustryEra(game.world, host.district);
      const extLabel = ext.eraLabels?.[era] ?? ext.label;
      const id = `biz-ext:${ext.id}`;
      if (businessesStateOf(game.world).businesses[id]) continue;
      out.push({
        id,
        templateId: ext.id,
        kind: ext.kind,
        name: extLabel,
        placeId: host.id,
        district: host.district,
        era,
        buyPrice: ext.buyPrice,
        leaseDaily: ext.leaseDaily,
        baseRevenue: Math.max(80, Math.round(ext.dailyFootTraffic ?? ext.leaseDaily * 3.4)),
        tags: ext.tags ?? host.tags,
        adultOnly: ext.adultOnly,
      });
    }
  }
  return out;
}

/** Eligible adult (18+) resident NPCs who can be hired onto a business roster. */
export function eligibleBusinessCandidates(game: Game, businessId?: Id): { id: Id; name: string; age: number; roleHint: string }[] {
  const biz = businessById(game.world, businessId);
  const already = new Set(biz?.staff.map((s) => s.npcId) ?? []);
  return Object.values(game.world.characters)
    .filter((c) => !c.isPlayer && !c.flags.fallen && !c.flags.lost && (c.age ?? 0) >= ADULT_AGE && !already.has(c.id))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => ({
      id: c.id,
      name: c.name,
      age: c.age,
      roleHint: String(c.flags.job ?? c.descriptor ?? 'Resident'),
    }));
}

function saveBusinesses(game: Game, next: BusinessesWorldState): void {
  game.emit('industry.businesses', { state: next });
}

/** Buy or lease an era-matched business (optionally passing an existing bank loan bill id for financing tracking). */
export function acquireBusiness(
  game: Game,
  ownerId: Id,
  listingId: Id,
  tenure: BusinessTenure,
  opts: { loanBillId?: Id; dailyLoanShare?: number; skipPayment?: boolean } = {},
): BusinessOpResult {
  const owner = game.world.characters[ownerId];
  if (!owner || (owner.age ?? 0) < ADULT_AGE) {
    return { ok: false, reason: 'Only adults aged 18+ may acquire or manage a business.' };
  }
  const listing = availableBusinessListings(game).find((l) => l.id === listingId);
  if (!listing) return { ok: false, reason: 'That business listing is no longer available.' };
  if (listing.adultOnly && !adultHooksGateAllowed(owner.age)) {
    return { ok: false, reason: 'That listing requires an enabled 18+ add-on.' };
  }

  const upfront = tenure === 'owned' ? listing.buyPrice : listing.leaseDaily;
  if (!opts.skipPayment) {
    const balance = game.stat(ownerId, MONEY);
    if (balance + 0.001 < upfront) {
      return { ok: false, reason: `Need ${upfront.toFixed(2)} to ${tenure === 'owned' ? 'buy' : 'lease'} ${listing.name}.` };
    }
    pay(game, ownerId, -upfront, {
      with: listing.name,
      category: 'business',
      note: tenure === 'owned' ? `Purchased ${listing.name}` : `Lease deposit for ${listing.name}`,
    });
  }

  const day = dayOf(game.world.time);
  const business: OwnedBusiness = {
    id: listing.id,
    templateId: listing.templateId,
    kind: listing.kind,
    name: listing.name,
    placeId: listing.placeId,
    district: listing.district,
    era: listing.era,
    ownerId,
    tenure,
    purchasePrice: listing.buyPrice,
    leaseDaily: listing.leaseDaily,
    markup: 1,
    open: true,
    staff: [],
    contracts: [],
    ledger: [],
    acquiredDay: day,
    lastProcessedDay: day,
    totalProfit: 0,
    ...(opts.loanBillId ? { loanBillId: opts.loanBillId } : {}),
    ...(opts.dailyLoanShare ? { dailyLoanShare: opts.dailyLoanShare } : {}),
  };

  const cur = businessesStateOf(game.world);
  const isFirst = Object.keys(cur.businesses).length === 0;
  saveBusinesses(game, { businesses: { ...cur.businesses, [business.id]: business } });

  if (isFirst) {
    const entry: LoreEntry = {
      id: `business:first-acquired:${business.id}`,
      title: `First Business: ${business.name}`,
      category: 'Economy',
      body: `${owner.name} ${tenure === 'owned' ? 'acquired' : 'leased'} ${business.name} in ${listing.district}, marking a new chapter in local trade.`,
      t: game.world.time,
    };
    game.emit('lore.add', { entry });
  }
  game.narrate(
    `You ${tenure === 'owned' ? 'bought' : 'leased'} ${business.name}. Open the Businesses tab in Ownership to hire staff and set markup.`,
    'good',
  );
  return { ok: true, business };
}

/** Hire a real adult (18+) resident NPC onto a business's staff roster via replay-safe `business.hire`. */
export function hireBusinessStaff(
  game: Game,
  businessId: Id,
  npcId: Id,
  role: BusinessStaffRole = 'clerk',
  shift: BusinessShift = 'day',
  dailyWage = 26,
): BusinessOpResult {
  const biz = businessById(game.world, businessId);
  if (!biz) return { ok: false, reason: 'Business not found.' };
  const npc = game.world.characters[npcId];
  if (!npc || npc.isPlayer || npc.flags.fallen || npc.flags.lost) {
    return { ok: false, reason: 'Choose an active resident NPC.' };
  }
  if ((npc.age ?? 0) < ADULT_AGE) {
    return { ok: false, reason: 'Only adult residents aged 18+ may be hired.' };
  }
  if (biz.staff.some((s) => s.npcId === npcId)) {
    return { ok: false, reason: `${npc.name} is already on the roster.` };
  }
  const wage = roundMoney(Math.max(10, Math.min(200, dailyWage)));
  const member: BusinessStaff = { npcId, role, shift, dailyWage: wage, hiredDay: dayOf(game.world.time) };
  game.emit('business.hire', { businessId, member });
  game.setFlag(npcId, 'businessStaff', {
    businessId,
    businessName: biz.name,
    placeId: biz.placeId,
    district: biz.district,
    role,
    shift,
    era: biz.era,
  } as unknown as Json);
  game.narrate(`Hired ${npc.name} as ${role} (${shift} shift, ${wage.toFixed(2)}/day) at ${biz.name}.`, 'good');
  return { ok: true, business: businessById(game.world, businessId) ?? undefined };
}

/** Dismiss a staff member via replay-safe `business.fire`, settling today's accrued wage share. */
export function fireBusinessStaff(game: Game, businessId: Id, npcId: Id): BusinessOpResult {
  const biz = businessById(game.world, businessId);
  if (!biz) return { ok: false, reason: 'Business not found.' };
  const existing = biz.staff.find((s) => s.npcId === npcId);
  if (!existing) return { ok: false, reason: 'Staff member not found on roster.' };

  const severance = roundMoney(existing.dailyWage * 0.5);
  if (game.stat(biz.ownerId, MONEY) >= severance) {
    pay(game, biz.ownerId, -severance, { with: biz.name, category: 'payroll', note: `Severance for ${game.world.characters[npcId]?.name ?? npcId}` });
    if (game.world.characters[npcId]) {
      pay(game, npcId, severance, { with: biz.name, category: 'wages', note: 'Final shift pay' });
    }
  }
  game.emit('business.fire', { businessId, npcId });
  if (game.world.characters[npcId]) game.setFlag(npcId, 'businessStaff', null as never);
  return { ok: true, business: businessById(game.world, businessId) ?? undefined };
}

export interface BusinessPolicyPatch {
  markup?: number;
  open?: boolean;
  wageAdjust?: { npcId: Id; dailyWage: number };
  shiftAdjust?: { npcId: Id; shift: BusinessShift };
  roleAdjust?: { npcId: Id; role: BusinessStaffRole };
  contract?: SupplyContract;
  removeContractId?: Id;
  toggleContractId?: Id;
}

/** Update markup (`0.85..1.35`), open status, wages/shifts, or supply contracts via `business.set-policy`. */
export function setBusinessPolicy(game: Game, businessId: Id, patch: BusinessPolicyPatch): BusinessOpResult {
  const biz = businessById(game.world, businessId);
  if (!biz) return { ok: false, reason: 'Business not found.' };
  const normalized: BusinessPolicyPatch = {
    ...patch,
    ...(patch.markup !== undefined ? { markup: clampBusinessMarkup(patch.markup) } : {}),
    ...(patch.wageAdjust
      ? { wageAdjust: { npcId: patch.wageAdjust.npcId, dailyWage: roundMoney(Math.max(10, Math.min(200, patch.wageAdjust.dailyWage))) } }
      : {}),
  };
  game.emit('business.set-policy', { businessId, patch: normalized as unknown as Json });
  return { ok: true, business: businessById(game.world, businessId) ?? undefined };
}

/** Convenience helper to add or replace a wholesale supply contract linking a facility to an owned business. */
export function addSupplyContract(game: Game, businessId: Id, sourceFacilityId: Id, itemId: Id, qtyPerDay = 3): BusinessOpResult {
  const biz = businessById(game.world, businessId);
  const fac = facilityOf(game.world, sourceFacilityId);
  if (!biz || !fac) return { ok: false, reason: 'Business or source facility not found.' };
  const item = game.content.items.get(itemId);
  const unitCost = roundMoney(Math.max(1, (item?.price ?? 8) * 0.55));
  const id = `contract:${businessId}:${sourceFacilityId}:${itemId}`;
  const contract: SupplyContract = {
    id,
    sourceFacilityId,
    targetPlaceId: biz.placeId,
    itemId,
    qtyPerDay: Math.max(1, Math.min(20, Math.round(qtyPerDay))),
    unitCost,
    active: true,
  };
  return setBusinessPolicy(game, businessId, { contract });
}

/** Hands-on owner/manager shift: boosts stockroom fullness, generates immediate sales, and builds charisma. */
export function workOwnerShift(game: Game, businessId: Id, actorId: Id): { ok: boolean; reason?: string; earned: number } {
  const biz = businessById(game.world, businessId);
  if (!biz) return { ok: false, reason: 'Business not found.', earned: 0 };
  if (biz.ownerId !== actorId) return { ok: false, reason: 'Only the business owner can run an owner shift.', earned: 0 };

  const base = basePriceForKind(biz.kind, biz.era).baseRevenue * 0.45;
  const skillBoost = 1 + (game.content.stats.has('skill.charisma') ? game.stat(actorId, 'skill.charisma') / 250 : 0);
  const staffBoost = 1 + Math.min(0.4, biz.staff.length * 0.12);
  const earned = roundMoney(base * clampBusinessMarkup(biz.markup) * skillBoost * staffBoost);
  pay(game, actorId, earned, { with: biz.name, category: 'business', note: 'Owner shift sales' });

  const shop = shopStockStateOf(game.world, biz.placeId);
  if (shop) {
    const items = { ...shop.items };
    for (const k of Object.keys(items)) items[k] = Math.min(shop.capacity, (items[k] ?? 0) + 1);
    game.emit('industry.shop-stock', {
      placeId: biz.placeId,
      shop: { ...shop, items, fullness: computeShopFullness(items, shop.capacity), shortageLevel: 0 },
    });
  }

  if (game.content.stats.has('skill.charisma')) game.addStats(actorId, { 'skill.charisma': 0.7 });
  if (game.content.stats.has('need.energy')) game.addStats(actorId, { 'need.energy': -8 });
  game.narrate(`You worked a hands-on manager shift at ${biz.name}, netting ${earned.toFixed(2)} and straightening stock.`, 'good');
  return { ok: true, earned };
}

/** Deterministic daily simulation of all player-owned businesses: contracts, staffing, P&L ledger. NEVER touches `game.rng`. */
export function stepOwnedBusinesses(game: Game): boolean {
  const cur = businessesStateOf(game.world);
  const entries = Object.values(cur.businesses);
  if (!entries.length) return false;
  const day = dayOf(game.world.time);
  let changed = false;
  const nextBusinesses: Record<Id, OwnedBusiness> = { ...cur.businesses };

  for (const biz of entries) {
    if (day <= biz.lastProcessedDay) continue;
    changed = true;
    const daysElapsed = Math.min(7, day - biz.lastProcessedDay);
    let updated = { ...biz, ledger: [...biz.ledger] };

    for (let d = biz.lastProcessedDay + 1; d <= biz.lastProcessedDay + daysElapsed; d++) {
      let cogs = 0;
      const shop = shopStockStateOf(game.world, updated.placeId);
      let shopItems = shop ? { ...shop.items } : null;
      let shopDirty = false;

      // 1. Execute active wholesale supply contracts from facilities to linked shop shelves
      for (const ct of updated.contracts) {
        if (!ct.active || !updated.open) continue;
        const fac = facilityOf(game.world, ct.sourceFacilityId);
        if (!fac || fac.status !== 'active') continue;
        const available = fac.stock[ct.itemId] ?? 0;
        const moved = Math.min(ct.qtyPerDay, available > 0 ? available : ct.qtyPerDay);
        if (available > 0) {
          const nextStock = { ...fac.stock, [ct.itemId]: Math.max(0, available - moved) };
          game.emit('industry.facility-stock', { facilityId: fac.id, stock: nextStock });
        }
        if (shopItems) {
          const key = ct.itemId in shopItems ? ct.itemId : Object.keys(shopItems)[0];
          if (key) {
            shopItems[key] = Math.min(shop!.capacity, (shopItems[key] ?? 0) + moved);
            shopDirty = true;
          }
        }
        cogs += moved * ct.unitCost;
      }

      // 2. Staffed businesses automatically restock linked shelves & run supply recipes
      if (updated.open && updated.staff.length > 0 && shopItems) {
        const restockBoost = Math.min(3, updated.staff.length);
        for (const k of Object.keys(shopItems)) {
          shopItems[k] = Math.min(shop!.capacity, (shopItems[k] ?? 0) + restockBoost);
        }
        shopDirty = true;
      }

      if (shop && shopItems && shopDirty) {
        game.emit('industry.shop-stock', {
          placeId: updated.placeId,
          shop: {
            ...shop,
            items: shopItems,
            fullness: computeShopFullness(shopItems, shop.capacity),
            shortageLevel: Math.max(0, shop.shortageLevel - 1),
            lastRestockDay: d,
          },
        });
      }

      // Record a deterministic recurring visit from a real adult town resident.
      if (updated.open) {
        recordBusinessRegularVisit(game, updated.id, { day: d });
      }
      // 3. Deterministic foot-traffic revenue scaled by markup elasticity & staffing
      const pricing = basePriceForKind(updated.kind, updated.era);
      const markup = clampBusinessMarkup(updated.markup);
      const elasticity = Math.max(0.58, 1.38 - (markup - 0.85) * 1.15);
      const h = (stableHash(`${game.world.seed}|${updated.id}|${d}`) % 1000) / 1000;
      const noise = 0.88 + h * 0.24;
      const staffPower = updated.staff.length > 0 ? 1 + Math.min(0.8, updated.staff.length * 0.25) : 0.48;
      const revenue = updated.open ? roundMoney(pricing.baseRevenue * markup * elasticity * staffPower * noise) : 0;
      const baselineCogs = updated.open ? roundMoney(revenue * 0.3) : 0;
      const totalCogs = roundMoney(cogs + baselineCogs);
      const payroll = roundMoney(updated.staff.reduce((sum, s) => sum + s.dailyWage, 0));
      const rent = updated.tenure === 'leased' ? updated.leaseDaily : 0;
      const loanPayment = updated.dailyLoanShare ? roundMoney(updated.dailyLoanShare) : 0;
      const netProfit = roundMoney(revenue - totalCogs - payroll - rent - loanPayment);

      // Settle owner net cashflow & NPC wages
      if (netProfit !== 0 && game.world.characters[updated.ownerId]) {
        pay(game, updated.ownerId, netProfit, {
          with: updated.name,
          category: 'business',
          note: `Day ${d + 1} net profit (${netProfit >= 0 ? '+' : ''}${netProfit.toFixed(2)})`,
        });
      }
      for (const s of updated.staff) {
        if (game.world.characters[s.npcId]) {
          pay(game, s.npcId, s.dailyWage, { with: updated.name, category: 'wages', note: `${s.role} shift` });
        }
      }

      const row: BusinessLedgerEntry = { day: d, revenue, cogs: totalCogs, payroll, rent, loanPayment, netProfit };
      updated.ledger = [...updated.ledger, row].slice(-MAX_LEDGER_DAYS);
      updated.totalProfit = roundMoney(updated.totalProfit + netProfit);
      updated.lastProcessedDay = d;

      // Profit milestones via lore.add
      if (updated.totalProfit >= 500 && updated.totalProfit - netProfit < 500) {
        const entry: LoreEntry = {
          id: `business:milestone-500:${updated.id}`,
          title: `${updated.name} Hits 500 Profit`,
          category: 'Economy',
          body: `${updated.name} passed 500 in cumulative net profit, cementing its reputation in ${updated.district}.`,
          t: game.world.time,
        };
        game.emit('lore.add', { entry });
      }
    }

    nextBusinesses[biz.id] = updated;
  }

  if (changed) saveBusinesses(game, { businesses: nextBusinesses });
  return changed;
}

/** Suggest default supply-chain source facilities matching this world's active industry yards. */
export function businessSupplyOptions(game: Game): { facilityId: Id; facilityName: string; items: { id: Id; label: string }[] }[] {
  return facilitiesOf(game.world).map((f) => ({
    facilityId: f.id,
    facilityName: f.name,
    items: Object.keys(f.stock)
      .slice(0, 6)
      .map((id) => ({ id, label: game.content.items.get(id)?.label ?? id })),
  }));
}

/** Pure reducer helper for `business.hire`, `business.fire`, and `business.set-policy` events. */
export function reduceBusinessHire(world: World, businessId: Id, member: BusinessStaff): void {
  const cur = businessesStateOf(world);
  const biz = cur.businesses[businessId];
  if (!biz || biz.staff.some((s) => s.npcId === member.npcId)) return;
  world.flags[BUSINESSES_STATE] = {
    businesses: {
      ...cur.businesses,
      [businessId]: { ...biz, staff: [...biz.staff, structuredClone(member)] },
    },
  } as unknown as Json;
}

export function reduceBusinessFire(world: World, businessId: Id, npcId: Id): void {
  const cur = businessesStateOf(world);
  const biz = cur.businesses[businessId];
  if (!biz) return;
  world.flags[BUSINESSES_STATE] = {
    businesses: {
      ...cur.businesses,
      [businessId]: { ...biz, staff: biz.staff.filter((s) => s.npcId !== npcId) },
    },
  } as unknown as Json;
}

export function reduceBusinessPolicy(world: World, businessId: Id, patch: BusinessPolicyPatch): void {
  const cur = businessesStateOf(world);
  const biz = cur.businesses[businessId];
  if (!biz) return;
  let staff = biz.staff;
  if (patch.wageAdjust) {
    staff = staff.map((s) => (s.npcId === patch.wageAdjust!.npcId ? { ...s, dailyWage: patch.wageAdjust!.dailyWage } : s));
  }
  if (patch.shiftAdjust) {
    staff = staff.map((s) => (s.npcId === patch.shiftAdjust!.npcId ? { ...s, shift: patch.shiftAdjust!.shift } : s));
  }
  if (patch.roleAdjust) {
    staff = staff.map((s) => (s.npcId === patch.roleAdjust!.npcId ? { ...s, role: patch.roleAdjust!.role } : s));
  }
  let contracts = biz.contracts;
  if (patch.contract) {
    const rest = contracts.filter((c) => c.id !== patch.contract!.id);
    contracts = [...rest, structuredClone(patch.contract)];
  }
  if (patch.removeContractId) {
    contracts = contracts.filter((c) => c.id !== patch.removeContractId);
  }
  if (patch.toggleContractId) {
    contracts = contracts.map((c) => (c.id === patch.toggleContractId ? { ...c, active: !c.active } : c));
  }
  world.flags[BUSINESSES_STATE] = {
    businesses: {
      ...cur.businesses,
      [businessId]: {
        ...biz,
        markup: patch.markup !== undefined ? clampBusinessMarkup(patch.markup) : biz.markup,
        open: patch.open !== undefined ? patch.open : biz.open,
        staff,
        contracts,
      },
    },
  } as unknown as Json;
}
