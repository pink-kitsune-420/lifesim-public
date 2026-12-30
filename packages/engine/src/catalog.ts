// Setting-free universal catalog & character customization schemas shared by engine, mods, JSON packs, and UI.

import type { ItemSize, PlayerSpec } from './defs';
import type { Pronouns } from './types';

/** A configurable clothing slot (e.g. modern top/bottom/outerwear/footwear/accessory, or fantasy tunic/cloak/boots). */
export interface WardrobeSlotDef {
  id: string;
  label: string;
  order?: number;
  optional?: boolean;
}

/** A modular piece of clothing worn in a specific wardrobe slot. */
export interface GarmentDef {
  id: string;
  slot: string;
  label: string;
  /** Phrase for narration and descriptions, e.g. "a waterproof parka". */
  wear: string;
  price?: number;
  /** Shop category tag suffix (default 'clothes' -> sold:clothes). */
  soldAt?: string;
  description?: string;
  /** Impression bonuses by context (e.g. { interview: 0.08, date: 0.05 }). */
  fits?: Record<string, number>;
  /** Weather types this garment shields against (e.g. ['rain', 'cold']). */
  weatherProtection?: ('rain' | 'cold')[];
  /** How well it holds on ice and wet ground, 0 (like any other shoe) to 1. */
  grip?: number;
  /** Physical pockets provided while worn (e.g. { count: 2, maxSize: 'small' }). */
  pockets?: { count: number; maxSize: 'tiny' | 'small' | 'medium' };
  /** How long it stands up to being worn, against ordinary cotton at 1. */
  lasts?: number;
  tags?: string[];
}

/** A player-saved multi-slot outfit preset for 1-click changing. */
export interface SavedOutfit {
  id: string;
  name: string;
  slots: Record<string, string>;
}

/** Pure-data mechanical effects for declarative personal equipment & tools. */
export interface EquipmentEffects {
  /** Capability tags unlocked while owned (e.g. 'can:freelance', 'can:photograph', 'can:busk', 'can:brew-coffee'). */
  unlocksTags?: string[];
  /** Skill gain multipliers by skill stat id (e.g. { 'skill.computing': 1.15 }). */
  skillMultipliers?: Record<string, number>;
  /** Weather types shielded while owned/carried. */
  weatherProtection?: ('rain' | 'cold')[];
  /** Impression modifiers by context. */
  impressionBonus?: Record<string, number>;
  /** Bonus need recovery multipliers by need id (e.g. { 'need.fun': 1.15 }). */
  needModifiers?: Record<string, number>;
}

/** A reusable tool, device, bag, or hobby item registered declaratively by mods or JSON packs. */
export interface EquipmentDef {
  id: string;
  label: string;
  slot: string;
  price: number;
  /** Shop category tag suffix (e.g. 'gear' -> sold:gear, 'electronics' -> sold:electronics). */
  soldAt: string;
  description: string;
  /** Fraction of price returned when sold back (default 0.5). */
  resaleRatio?: number;
  /** Physical item size tier when carried. */
  size?: ItemSize;
  /** Approximate physical weight in kilograms. */
  weightKg?: number;
  /** Bag carry capacity added while equipped/carried (e.g. Daypack: { capacity: 7, maxSize: 'medium' }). */
  carry?: { capacity: number; maxSize: 'small' | 'medium' | 'large' };
  effects?: EquipmentEffects;
  tags?: string[];
}

/** Declarative storefront metadata attached to places via place tags (e.g. 'shop:clothes', 'vehicles:bikes'). */
export interface ShopDef {
  id: string;
  /** Place tag that activates this storefront (e.g. 'shop:clothes', 'shop:gear', 'vehicles:bikes'). */
  tag: string;
  title: string;
  subtitle?: string;
  kind: 'items' | 'clothes' | 'equipment' | 'furniture' | 'vehicles' | 'mixed';
  resaleRatio?: number;
}

/** A curated starting character archetype registered by a setting or pack for the Character Wizard. */
export interface CharacterPresetDef {
  id: string;
  label: string;
  tagline: string;
  bio: string;
  age?: number;
  pronouns?: Pronouns;
  background?: string;
  traits?: string[];
  quirks?: string[];
  appearance?: Record<string, string>;
  appearanceNote?: string;
  startingStats?: Record<string, number>;
  startingItems?: Record<string, number>;
  worn?: Record<string, string>;
}

export const CHARACTER_CARD_FORMAT = 'lifesim-character';

/** Portable, versioned Character Card JSON for import/export and AI generation. */
export interface CharacterCard {
  format: typeof CHARACTER_CARD_FORMAT;
  version: 1;
  setting?: string;
  scenario?: string;
  player: PlayerSpec;
}

export function exportCharacterCard(player: PlayerSpec, meta?: { setting?: string; scenario?: string }): CharacterCard {
  // Project only the fields supported by portable v1 cards. A live player
  // also carries private identity, extension and starting health settings.
  // Reading each supported value builds plain data from reactive UI stores.
  const result = parseCharacterCard({ format: CHARACTER_CARD_FORMAT, version: 1, setting: meta?.setting, scenario: meta?.scenario, player });
  if (!result.ok) throw new TypeError(result.errors.join(' '));
  return result.card;
}

export type CharacterCardResult = { ok: true; card: CharacterCard } | { ok: false; errors: string[] };

const PRONOUNS = new Set<Pronouns>(['she', 'he', 'they']);

const SAFE_TOKEN_RE = /^[a-z0-9._-]+$/i;

function sanitizeFigure2D(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  if (obj.format !== 'lifesim.character.v1') return undefined;
  const cleanLeaf = (v: unknown, depth: number): unknown => {
    if (v === null || typeof v === 'boolean') return v;
    if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
    if (typeof v === 'string') return v.trim().slice(0, 64);
    if (depth >= 2 || !v || typeof v !== 'object' || Array.isArray(v)) return undefined;
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (!k || k === '__proto__' || k === 'constructor' || k === 'prototype' || k.length > 48) continue;
      const cleaned = cleanLeaf(val, depth + 1);
      if (cleaned !== undefined) out[k] = cleaned;
    }
    return out;
  };
  const out = cleanLeaf(obj, 0);
  return out && typeof out === 'object' && !Array.isArray(out) ? (out as Record<string, unknown>) : undefined;
}

/** Validate and normalize a parsed Character Card JSON object. */
export function parseCharacterCard(raw: unknown): CharacterCardResult {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, errors: ['Character card must be a JSON object.'] };
  const obj = raw as Record<string, unknown>;
  if (obj.format !== CHARACTER_CARD_FORMAT) errors.push(`format must be "${CHARACTER_CARD_FORMAT}".`);
  if (obj.version !== 1) errors.push('version must be 1.');
  const p = obj.player;
  if (!p || typeof p !== 'object' || Array.isArray(p)) return { ok: false, errors: [...errors, 'player object is required.'] };
  const pl = p as Record<string, unknown>;
  const name = typeof pl.name === 'string' ? pl.name.trim() : '';
  if (!name) errors.push('player.name is required.');
  const pronouns = typeof pl.pronouns === 'string' && PRONOUNS.has(pl.pronouns as Pronouns) ? (pl.pronouns as Pronouns) : 'they';
  if (pl.pronouns !== undefined && !PRONOUNS.has(pl.pronouns as Pronouns)) errors.push('player.pronouns must be "she", "he", or "they".');
  const ageNum = typeof pl.age === 'number' && Number.isFinite(pl.age) ? Math.round(pl.age) : 24;
  if (ageNum < 18 || ageNum > 90) errors.push('player.age must be between 18 and 90.');
  if (errors.length) return { ok: false, errors };

  const stringRecord = (v: unknown): Record<string, string> | undefined => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
    const out: Record<string, string> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) if (typeof val === 'string' && val.trim()) out[k] = val.trim();
    return Object.keys(out).length ? out : undefined;
  };
  const numRecord = (v: unknown, min: number, max: number): Record<string, number> | undefined => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
    const out: Record<string, number> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (typeof val === 'number' && Number.isFinite(val)) out[k] = Math.min(max, Math.max(min, val));
    }
    return Object.keys(out).length ? out : undefined;
  };
  const stringList = (v: unknown): string[] | undefined =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim()) : undefined;

  let characterStyle: PlayerSpec['characterStyle'];
  if (pl.characterStyle && typeof pl.characterStyle === 'object' && !Array.isArray(pl.characterStyle)) {
    const cs = pl.characterStyle as Record<string, unknown>;
    const fig = typeof cs.figure === 'string' ? cs.figure.trim() : '';
    const art = typeof cs.artStyle === 'string' ? cs.artStyle.trim() : '';
    const out: { figure?: string; artStyle?: string } = {};
    if (fig && fig.length <= 64 && SAFE_TOKEN_RE.test(fig) && fig !== 'match-art') out.figure = fig;
    if (art && art.length <= 48 && SAFE_TOKEN_RE.test(art)) out.artStyle = art;
    if (out.figure || out.artStyle) characterStyle = out;
  }

  const rawTrad = typeof pl.scaleTradition === 'string' ? pl.scaleTradition.trim() : '';
  const scaleTradition = rawTrad && rawTrad.length <= 64 && SAFE_TOKEN_RE.test(rawTrad) ? rawTrad : undefined;

  const heightScale =
    typeof pl.heightScale === 'number' && Number.isFinite(pl.heightScale) && Math.abs(pl.heightScale - 1) >= 0.005
      ? Math.round(Math.min(2.5, Math.max(0.55, pl.heightScale)) * 1000) / 1000
      : undefined;
  const buildScale =
    typeof pl.buildScale === 'number' && Number.isFinite(pl.buildScale) && Math.abs(pl.buildScale - 1) >= 0.005
      ? Math.round(Math.min(2.2, Math.max(0.65, pl.buildScale)) * 1000) / 1000
      : undefined;

  let chibi2D: PlayerSpec['chibi2D'];
  if (pl.chibi2D && typeof pl.chibi2D === 'object' && !Array.isArray(pl.chibi2D)) {
    const c2 = pl.chibi2D as Record<string, unknown>;
    const label = typeof c2.label === 'string' ? c2.label.trim().slice(0, 36) : '';
    const shape = numRecord(c2.shape, -100, 200);
    if (label && shape) chibi2D = { label, shape };
  }

  const figure2D = sanitizeFigure2D(pl.figure2D);

  const player: PlayerSpec = {
    name,
    pronouns,
    age: ageNum,
    ...(typeof pl.background === 'string' && pl.background.trim() ? { background: pl.background.trim() } : {}),
    ...(stringList(pl.traits)?.length ? { traits: stringList(pl.traits) } : {}),
    ...(stringRecord(pl.appearance) ? { appearance: stringRecord(pl.appearance) } : {}),
    ...(typeof pl.appearanceNote === 'string' && pl.appearanceNote.trim() ? { appearanceNote: pl.appearanceNote.trim().slice(0, 200) } : {}),
    ...(stringRecord(pl.visualLook) ? { visualLook: stringRecord(pl.visualLook) } : {}),
    ...(typeof pl.voiceStyle === 'string' && pl.voiceStyle.trim() ? { voiceStyle: pl.voiceStyle.trim().slice(0, 32) } : {}),
    ...(typeof pl.voiceNote === 'string' && pl.voiceNote.trim() ? { voiceNote: pl.voiceNote.trim().slice(0, 160) } : {}),
    ...(typeof pl.bio === 'string' && pl.bio.trim() ? { bio: pl.bio.trim().slice(0, 400) } : {}),
    ...(stringList(pl.quirks)?.length ? { quirks: stringList(pl.quirks)!.slice(0, 6) } : {}),
    ...(numRecord(pl.startingStats, 0, 100) ? { startingStats: numRecord(pl.startingStats, 0, 100) } : {}),
    ...(typeof pl.startingMoney === 'number' && Number.isFinite(pl.startingMoney) && pl.startingMoney >= 0
      ? { startingMoney: Math.min(1_000_000, Math.round(pl.startingMoney)) }
      : {}),
    ...(numRecord(pl.startingItems, 1, 99) ? { startingItems: numRecord(pl.startingItems, 1, 99) } : {}),
    ...(stringRecord(pl.worn) ? { worn: stringRecord(pl.worn) } : {}),
    ...(typeof pl.portrait === 'string' &&
    (pl.portrait.startsWith('data:image/') || pl.portrait.startsWith('./') || pl.portrait.startsWith('https://'))
      ? { portrait: pl.portrait }
      : {}),
    ...(characterStyle ? { characterStyle } : {}),
    ...(scaleTradition ? { scaleTradition } : {}),
    ...(heightScale !== undefined ? { heightScale } : {}),
    ...(buildScale !== undefined ? { buildScale } : {}),
    ...(chibi2D ? { chibi2D } : {}),
    ...(figure2D ? { figure2D } : {}),
    ...(pl.sandbox === true ? { sandbox: true } : {}),
  };

  return {
    ok: true,
    card: {
      format: CHARACTER_CARD_FORMAT,
      version: 1,
      ...(typeof obj.setting === 'string' && obj.setting.trim() ? { setting: obj.setting.trim() } : {}),
      ...(typeof obj.scenario === 'string' && obj.scenario.trim() ? { scenario: obj.scenario.trim() } : {}),
      player,
    },
  };
}

// ---- Universal Currency, Banking, Stock Exchange & Modern Internet Schemas ----

/** A declarative currency format registered by a setting, JSON pack, or built-in preset. */
export interface CurrencyDef {
  id: string;
  code: string;
  name: string;
  symbol: string;
  /** 'prefix' (€12.50) or 'suffix' (12 gp). Defaults to 'prefix'. */
  position?: 'prefix' | 'suffix';
  /** Fractional decimal places (default 2; use 0 for JPY, Gold, Credits). */
  decimals?: number;
  /** Insert a space between symbol and number (e.g. "12 gp"). */
  space?: boolean;
  /** Display conversion multiplier from canonical base units (default 1; e.g. 150 for JPY). */
  exchangeScale?: number;
}

export const DEFAULT_CURRENCY: CurrencyDef = {
  id: 'eur',
  code: 'EUR',
  name: 'Euro',
  symbol: '€',
  position: 'prefix',
  decimals: 2,
  exchangeScale: 1,
};

export const BUILTIN_CURRENCIES: CurrencyDef[] = [
  DEFAULT_CURRENCY,
  { id: 'usd', code: 'USD', name: 'US Dollar', symbol: '$', position: 'prefix', decimals: 2, exchangeScale: 1 },
  { id: 'gbp', code: 'GBP', name: 'British Pound', symbol: '£', position: 'prefix', decimals: 2, exchangeScale: 1 },
  { id: 'jpy', code: 'JPY', name: 'Japanese Yen', symbol: '¥', position: 'prefix', decimals: 0, exchangeScale: 150 },
  { id: 'credits', code: 'CRD', name: 'Credits', symbol: '₡', position: 'prefix', decimals: 0, exchangeScale: 10 },
  { id: 'gold', code: 'GP', name: 'Gold Pieces', symbol: 'gp', position: 'suffix', decimals: 0, space: true, exchangeScale: 1 },
];

/** A declarative financial account registered by banking/economy mods or JSON packs. */
export interface AccountDef {
  /** Stat id storing the balance (e.g. 'money', 'bank.savings', 'bank.cd', 'bank.cash', 'bank.brokerage'). */
  id: string;
  label: string;
  kind: 'checking' | 'savings' | 'term' | 'cash' | 'brokerage';
  description: string;
  /** Annualized percentage yield (e.g. 0.045 = 4.5% APY). */
  apy?: number;
  /** Lock duration in days for term deposits / CDs. */
  lockDays?: number;
  /** Early withdrawal penalty fraction (e.g. 0.02 = 2%). */
  earlyPenalty?: number;
  /** True if deposits/withdrawals require an ATM or bank branch unless in Sandbox mode. */
  atmOnly?: boolean;
}

/** A declarative tradable security (stock, index ETF, bond fund, commodity) on the Stock Exchange. */
export interface SecurityDef {
  id: string;
  ticker: string;
  name: string;
  sector: string;
  basePrice: number;
  /** Daily standard-deviation-like volatility (0.005..0.15). */
  volatility: number;
  /** Annualized expected drift (e.g. 0.08 = +8%/yr). */
  drift: number;
  /** Annualized dividend yield paid out weekly (e.g. 0.03 = 3%/yr). */
  dividendYield?: number;
  description: string;
}

export interface MarketHolding {
  shares: number;
  avgCost: number;
}

export interface MarketHeadline {
  t: number;
  ticker: string;
  headline: string;
  pct: number;
}

export interface MarketState {
  prices: Record<string, number>;
  history: Record<string, number[]>;
  holdings: Record<string, MarketHolding>;
  headlines: MarketHeadline[];
  lastTickDay?: number;
}

/** An article or static entry hosted inside a declarative WebSiteDef. */
export interface WebArticleDef {
  title: string;
  body: string;
  tag?: string;
}

/** A declarative website for the modern-setting In-Game Browser. */
export interface WebSiteDef {
  id: string;
  domain: string;
  title: string;
  category: string;
  tagline: string;
  /** Built-in interactive web app renderer, if any. */
  builtin?: 'news' | 'bank' | 'exchange' | 'jobs' | 'shop' | 'social' | 'wiki' | 'recipes';
  /** Custom articles/entries rendered on pack-authored or AI-generated websites. */
  articles?: WebArticleDef[];
  /** True when created dynamically during play via Web Generator. */
  generated?: boolean;
}

/** A world lore / codex entry registered by packs or spawned live via World Forge. */
export interface LoreEntry {
  id: string;
  title: string;
  category: string;
  body: string;
  t?: number;
}

/** Declarative world-consistency rules governing diegetic website discovery, tone, and lore boundaries. */
export interface WorldRulesDef {
  id: string;
  worldName: string;
  /** e.g. 'contemporary', 'coastal-modern', 'cyberpunk', 'fantasy'. */
  era: string;
  /** Style guidance for procedural & AI copy (e.g. 'grounded, realistic small-city everyday life'). */
  tone: string;
  /** Local domain suffix for world-derived sites (e.g. '.linden', '.bay', '.local'). */
  domainSuffix: string;
  /** High-level lore summary grounding generated content in this setting. */
  loreSummary: string;
  /** Topics naturally present in this world's local web. */
  allowedTopics: string[];
  /** Out-of-setting anachronisms rejected with a diegetic 404 in normal browsing. */
  forbiddenConcepts: string[];
  /** Cap on cached auto-discovered sites per save (default 24). */
  maxAutoSites?: number;
}

export type RecipeCategory = 'Breakfast' | 'Lunch' | 'Dinner' | 'Baking & Sweets' | 'Drinks & Snacks';

/** A modular declarative culinary recipe cooked via minigame or 1-click skill-based auto-cook. */
export interface RecipeDef {
  id: string;
  label: string;
  category: RecipeCategory;
  description: string;
  /** Specific ingredient item ids & required quantities (e.g. { 'ing.eggs': 1, 'ing.butter': 1 }). */
  ingredients: Record<string, number>;
  /** Required kitchen appliance tag (defaults to 'appliance:stovetop', built into any home kitchen). */
  appliance?: string;
  /** Base cooking duration in minutes. */
  minutes: number;
  /** Difficulty 0..100 (scales minigame sweet-spot & auto-cook quality). */
  difficulty: number;
  /** Base food need restored on a Homemade meal. */
  food: number;
  /** Optional fun bonus. */
  fun?: number;
  /** Optional energy boost (e.g. espresso/breakfast). */
  energy?: number;
  /** Total portions produced (extra portions beyond 1 are stored in Home Pantry as leftovers). */
  portions?: number;
  /** Dirty dishes left in the sink after cooking (defaults to 1). */
  dishes?: number;
  tags?: string[];
}

/** A reusable 1-click shopping bundle / preset for StorefrontPop & smart shopping. */
export interface ShoppingPresetDef {
  id: string;
  label: string;
  /** Place tag where this preset is relevant (e.g. 'shop:groceries', 'shop:clothes', 'shop:gear'). */
  shopTag: string;
  category: string;
  description: string;
  /** Item ids & quantities added to the cart. */
  items: Record<string, number>;
}
