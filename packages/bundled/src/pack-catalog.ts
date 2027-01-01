// Declarative JSON Pack v2 catalog extensions: garments, wardrobe slots, outfits, equipment,
// furniture, vehicles, traits, backgrounds, character presets, and storefronts.

import type {
  CharacterPresetDef,
  ConditionDef,
  CurrencyDef,
  EquipmentDef,
  GarmentDef,
  ModApi,
  SimModifier,
  Pronouns,
  RecipeCategory,
  RecipeDef,
  SecurityDef,
  ShopDef,
  ShoppingPresetDef,
  StatDef,
  TraitDef,
  WardrobeSlotDef,
  WebSiteDef,
  WorldRulesDef,
} from '@lifesim/engine';
import {
  CHRONIC_CATEGORIES,
  customSpecToChronicDef,
  registerChronicCondition,
  type CustomConditionSpec,
  type MicroNeedDef,
  type EnvironmentMetric,
  type TriggerRule,
  attributeWord,
  BUILTIN_FURNITURE,
  furnitureBook,
  readFurnitureDesign,
  readFurnitureMaterial,
  readFurniturePart,
  registerEquipment,
  slotForDesign,
  type BackgroundDef,
  type FurnitureMaterialDef,
  type FurniturePartDef,
  type FurnitureStarterDef,
  type RoomTemplate,
  readRoomTemplate,
} from '@lifesim/mod-core-life';
import { registerFurniture, type FurnitureDef } from '@lifesim/mod-home';
import { registerGarment, type OutfitDef } from '@lifesim/mod-style';
import type { VehicleDef } from '@lifesim/mod-transport';

type Raw = Record<string, unknown>;
type ErrFn = (where: string, what: string) => void;
type OwnIdFn = (where: string, v: unknown) => string;
type UniqueFn = (where: string, v: string) => void;

export interface PackCatalog {
  microNeeds: MicroNeedDef[];
  chronicConditions: (CustomConditionSpec & { linkedNeeds?: string[]; environmentTriggers?: TriggerRule[]; baseline?: Omit<SimModifier, 'label'> })[];
  wardrobeSlots: WardrobeSlotDef[];
  garments: GarmentDef[];
  outfits: (OutfitDef & { label: string; price?: number; description?: string })[];
  equipment: EquipmentDef[];
  furniture: (FurnitureDef & { label: string; price: number; description: string })[];
  furnitureParts: FurniturePartDef[];
  furnitureMaterials: FurnitureMaterialDef[];
  furnitureStarters: FurnitureStarterDef[];
  roomTemplates: RoomTemplate[];
  vehicles: VehicleDef[];
  attributes: StatDef[];
  conditions: ConditionDef[];
  traits: TraitDef[];
  currencies: CurrencyDef[];
  securities: SecurityDef[];
  websites: WebSiteDef[];
  worldRules: WorldRulesDef[];
  recipes: RecipeDef[];
  shoppingPresets: ShoppingPresetDef[];
  backgrounds: BackgroundDef[];
  characterPresets: CharacterPresetDef[];
  shops: ShopDef[];
}

const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const num = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined;

function list(v: unknown, where: string, err: ErrFn): Raw[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) {
    err(where, 'must be a list');
    return [];
  }
  return v.map((x, i) => {
    if (!isObj(x)) err(`${where}[${i}]`, 'must be an object');
    return isObj(x) ? x : {};
  });
}

function strings(v: unknown, where: string, err: ErrFn): string[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) {
    err(where, 'must be a list of strings');
    return [];
  }
  return v as string[];
}

function numMap(v: unknown, where: string, min: number, max: number, err: ErrFn): Record<string, number> | undefined {
  if (v === undefined) return undefined;
  if (!isObj(v)) {
    err(where, 'must be an object mapping ids to numbers');
    return undefined;
  }
  const out: Record<string, number> = {};
  for (const [k, val] of Object.entries(v)) {
    const n = num(val, min, max);
    if (n === undefined) err(`${where}.${k}`, `must be a number from ${min} to ${max}`);
    else out[k] = n;
  }
  return Object.keys(out).length ? out : undefined;
}

function weatherList(v: unknown, where: string, err: ErrFn): ('rain' | 'cold')[] | undefined {
  if (v === undefined) return undefined;
  const arr = strings(v, where, err);
  const out: ('rain' | 'cold')[] = [];
  for (const w of arr) {
    if (w === 'rain' || w === 'cold') out.push(w);
    else err(where, `unknown weather protection "${w}" (use "rain" or "cold")`);
  }
  return out.length ? out : undefined;
}

export function readPackCatalog(json: Raw, ownId: OwnIdFn, unique: UniqueFn, err: ErrFn, requires: Record<string, string>): PackCatalog {
  const readTriggers = (raw: unknown, where: string): TriggerRule[] =>
    list(raw, where, err).flatMap((r, i) => {
      const metrics: EnvironmentMetric[] = ['noise', 'crowd', 'brightness', 'exertion', 'airQuality', 'calm'];
      const metric = metrics.find((m) => m === r.metric);
      const min = num(r.min ?? 0, 0, 100),
        max = num(r.max ?? 100, 0, 100),
        pressure = num(r.pressure, 0, 100);
      if (!metric || min === undefined || max === undefined || min > max || pressure === undefined) {
        err(where + '[' + i + ']', 'needs a known environmental metric, ordered 0–100 bounds, and pressure');
        return [];
      }
      return [{ metric, min, max, pressure }];
    });
  const readEffect = (value: unknown, where: string): Omit<SimModifier, 'label'> => {
    if (value === undefined) return {};
    if (!isObj(value)) {
      err(where, 'must be an effect object');
      return {};
    }
    const effect: Omit<SimModifier, 'label'> = {};
    if (value.mood !== undefined) {
      const mood = num(value.mood, -30, 30);
      if (mood === undefined) err(where + '.mood', 'must be between -30 and 30');
      else effect.mood = mood;
    }
    for (const key of ['minutes', 'actionMinutes', 'actionCosts', 'actionOutcomes', 'drains', 'gains', 'impressions'] as const) {
      const table = numMap(value[key], where + '.' + key, key === 'impressions' ? -1 : 0, key === 'impressions' ? 1 : 5, err);
      if (table) effect[key] = table;
    }
    return effect;
  };
  const microNeeds: MicroNeedDef[] = list(json.microNeeds, 'microNeeds', err).map((raw, i) => {
    const where = 'microNeeds[' + i + ']',
      id = ownId(where, raw.id);
    unique(where, id);
    const label = str(raw.label),
      care = isObj(raw.care) ? raw.care : {};
    if (!label || !str(care.label)) err(where, 'needs a label and care.label');

    return {
      id,
      label: label ?? id,
      description: str(raw.description) ?? '',
      lowLabel: str(raw.lowLabel) ?? label ?? id,
      traits: strings(raw.traits, where + '.traits', err),
      triggers: readTriggers(raw.triggers, where + '.triggers'),
      care: {
        label: str(care.label) ?? '',
        minutes: num(care.minutes, 0, 120) ?? 10,
        restore: num(care.restore, 0, 100) ?? 35,
        narration: str(care.narration) ?? 'You take a break.',
      },
      low: { mood: -2, ...readEffect(raw.low, where + '.low') },
      veryLow: { mood: -5, ...readEffect(raw.veryLow, where + '.veryLow') },
      high: readEffect(raw.high, where + '.high'),
    };
  });
  const chronicConditions = list(json.chronicConditions, 'chronicConditions', err).map((raw, i) => {
    const where = 'chronicConditions[' + i + ']',
      id = ownId(where, raw.id);
    unique(where, id);
    const category = CHRONIC_CATEGORIES.find((c) => c.id === raw.category)?.id;
    if (!category || !str(raw.label)) err(where, 'needs a known chronic category and label');
    const linkedNeeds = strings(raw.linkedNeeds, where + '.linkedNeeds', err);
    return {
      id,
      label: str(raw.label) ?? id,
      category: category ?? 'mental',
      summary: str(raw.summary) ?? '',
      careTips: str(raw.careTips) ?? '',
      strengthNote: str(raw.strengthNote),
      triggerKind: 'stress' as const,
      flareMoodPenalty: num(raw.flareMoodPenalty, 0, 30) ?? 5,
      dailyMedLabel: str(raw.dailyMedLabel),
      rescueLabel: str(raw.rescueLabel),
      flareMinutes: numMap(raw.flareMinutes, where + '.flareMinutes', 0.5, 2, err),
      flareDrains: numMap(raw.flareDrains, where + '.flareDrains', 0, 5, err),
      flareMicroNeeds: numMap(raw.flareMicroNeeds, where + '.flareMicroNeeds', 0.5, 2, err),
      ...(linkedNeeds.length ? { linkedNeeds } : {}),
      environmentTriggers: readTriggers(raw.triggers, where + '.triggers'),
      ...(raw.baseline ? { baseline: readEffect(raw.baseline, where + '.baseline') } : {}),
    };
  });
  if (microNeeds.length || chronicConditions.length) requires['core-life'] ??= '^0.3.0';
  const wardrobeSlots: WardrobeSlotDef[] = list(json.wardrobeSlots, 'wardrobeSlots', err).map((raw, i) => {
    const where = `wardrobeSlots[${i}]`;
    const id = str(raw.id) ?? '';
    const label = str(raw.label) ?? '';
    if (!id) err(`${where}.id`, 'needs a slot id');
    if (!label) err(`${where}.label`, 'needs a label');
    const order = raw.order !== undefined ? num(raw.order, 0, 1000) : undefined;
    if (raw.order !== undefined && order === undefined) err(`${where}.order`, 'must be 0–1000');
    return { id, label, ...(order !== undefined ? { order } : {}), ...(raw.optional === true ? { optional: true } : {}) };
  });
  if (wardrobeSlots.length) requires.style ??= '^0.1.0';

  const garments: GarmentDef[] = list(json.garments, 'garments', err).map((raw, i) => {
    const where = `garments[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const slot = str(raw.slot) ?? '';
    const label = str(raw.label) ?? '';
    const wear = str(raw.wear) ?? label.toLowerCase();
    if (!slot) err(`${where}.slot`, 'needs a wardrobe slot id (e.g. "top", "outerwear")');
    if (!label) err(`${where}.label`, 'needs a label');
    const price = raw.price !== undefined ? num(raw.price, 0, 100_000) : undefined;
    if (raw.price !== undefined && price === undefined) err(`${where}.price`, 'must be a number ≥ 0');
    const fits = numMap(raw.fits, `${where}.fits`, -1, 1, err);
    const weatherProtection = weatherList(raw.weatherProtection, `${where}.weatherProtection`, err);
    const tags = strings(raw.tags, `${where}.tags`, err);
    return {
      id,
      slot,
      label,
      wear,
      ...(price !== undefined ? { price } : {}),
      ...(str(raw.soldAt) ? { soldAt: str(raw.soldAt) } : {}),
      ...(str(raw.description) ? { description: str(raw.description) } : {}),
      ...(fits ? { fits } : {}),
      ...(num(raw.lasts, 0.2, 20) !== undefined ? { lasts: num(raw.lasts, 0.2, 20)! } : {}),
      ...(num(raw.grip, 0, 1) !== undefined ? { grip: num(raw.grip, 0, 1)! } : {}),
      ...(weatherProtection ? { weatherProtection } : {}),
      ...(isObj(raw.pockets) && num(raw.pockets.count, 0, 12) !== undefined
        ? {
            pockets: {
              count: Math.round(num(raw.pockets.count, 0, 12)!),
              maxSize: (raw.pockets.maxSize === 'tiny' || raw.pockets.maxSize === 'medium' ? raw.pockets.maxSize : 'small') as
                'tiny' | 'small' | 'medium',
            },
          }
        : {}),
      ...(tags.length ? { tags } : {}),
    };
  });
  if (garments.length) requires.style ??= '^0.1.0';

  const outfits = list(json.outfits, 'outfits', err).map((raw, i) => {
    const where = `outfits[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const label = str(raw.label) ?? '';
    const wear = str(raw.wear) ?? label.toLowerCase();
    if (!label) err(`${where}.label`, 'needs a label');
    const price = raw.price !== undefined ? num(raw.price, 0, 100_000) : undefined;
    if (raw.price !== undefined && price === undefined) err(`${where}.price`, 'must be a number ≥ 0');
    const fits = numMap(raw.fits, `${where}.fits`, -1, 1, err) ?? {};
    return {
      id,
      label,
      wear,
      fits,
      ...(price !== undefined ? { price } : {}),
      ...(str(raw.description) ? { description: str(raw.description) } : {}),
    };
  });
  if (outfits.length) requires.style ??= '^0.1.0';

  const equipment: EquipmentDef[] = list(json.equipment, 'equipment', err).map((raw, i) => {
    const where = `equipment[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const label = str(raw.label) ?? '';
    const slot = str(raw.slot) ?? 'tool';
    const price = num(raw.price, 0, 100_000);
    const soldAt = str(raw.soldAt) ?? 'gear';
    const description = str(raw.description) ?? '';
    if (!label) err(`${where}.label`, 'needs a label');
    if (price === undefined) err(`${where}.price`, 'must be a number ≥ 0');
    const resaleRatio = raw.resaleRatio !== undefined ? num(raw.resaleRatio, 0, 1) : undefined;
    if (raw.resaleRatio !== undefined && resaleRatio === undefined) err(`${where}.resaleRatio`, 'must be between 0 and 1');
    let effects: EquipmentDef['effects'];
    if (raw.effects !== undefined) {
      if (!isObj(raw.effects)) err(`${where}.effects`, 'must be an object');
      else {
        const unlocksTags = strings(raw.effects.unlocksTags, `${where}.effects.unlocksTags`, err);
        const skillMultipliers = numMap(raw.effects.skillMultipliers, `${where}.effects.skillMultipliers`, 0.1, 5, err);
        const weatherProtection = weatherList(raw.effects.weatherProtection, `${where}.effects.weatherProtection`, err);
        const impressionBonus = numMap(raw.effects.impressionBonus, `${where}.effects.impressionBonus`, -1, 1, err);
        const needModifiers = numMap(raw.effects.needModifiers, `${where}.effects.needModifiers`, 0.1, 5, err);
        effects = {
          ...(unlocksTags.length ? { unlocksTags } : {}),
          ...(skillMultipliers ? { skillMultipliers } : {}),
          ...(weatherProtection ? { weatherProtection } : {}),
          ...(impressionBonus ? { impressionBonus } : {}),
          ...(needModifiers ? { needModifiers } : {}),
        };
      }
    }
    const tags = strings(raw.tags, `${where}.tags`, err);
    return {
      id,
      label,
      slot,
      price: price ?? 0,
      soldAt,
      description,
      ...(resaleRatio !== undefined ? { resaleRatio } : {}),
      ...(isObj(raw.carry) && num(raw.carry.capacity, 1, 50) !== undefined
        ? {
            carry: {
              capacity: Math.round(num(raw.carry.capacity, 1, 50)!),
              maxSize: (raw.carry.maxSize === 'small' || raw.carry.maxSize === 'large' ? raw.carry.maxSize : 'medium') as
                'small' | 'medium' | 'large',
            },
          }
        : {}),
      ...(effects ? { effects } : {}),
      ...(tags.length ? { tags } : {}),
    };
  });

  const furnitureParts = list(json.furnitureParts, 'furnitureParts', err).flatMap((raw, i) => {
    const where = `furnitureParts[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const { def, problems } = readFurniturePart({ ...raw, id });
    for (const what of problems) err(where, what);
    return def ? [def] : [];
  });
  const furnitureMaterials = list(json.furnitureMaterials, 'furnitureMaterials', err).flatMap((raw, i) => {
    const where = `furnitureMaterials[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const { def, problems } = readFurnitureMaterial({ ...raw, id });
    for (const what of problems) err(where, what);
    return def ? [def] : [];
  });
  const book = furnitureBook([...BUILTIN_FURNITURE.parts(), ...furnitureParts], [...BUILTIN_FURNITURE.materials(), ...furnitureMaterials]);
  const furnitureStarters = list(json.furnitureStarters, 'furnitureStarters', err).flatMap((raw, i): FurnitureStarterDef[] => {
    const where = `furnitureStarters[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const label = str(raw.label) ?? '';
    if (!label) err(`${where}.label`, 'needs a label');
    const { design, notes } = readFurnitureDesign(raw.design, book);
    for (const what of notes) err(`${where}.design`, what);
    return design ? [{ id, label, words: strings(raw.words, `${where}.words`, err), design: { ...design, id, name: label || design.name } }] : [];
  });
  const roomTemplates = list(json.roomTemplates, 'roomTemplates', err).flatMap((raw, i) => {
    const where = `roomTemplates[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const { template, notes } = readRoomTemplate({ ...raw, id }, book);
    for (const what of notes) err(where, what);
    return template ? [template] : [];
  });
  if (furnitureParts.length || furnitureMaterials.length || furnitureStarters.length || roomTemplates.length) requires['core-life'] ??= '^0.3.0';

  const furniture = list(json.furniture, 'furniture', err).map((raw, i) => {
    const where = `furniture[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const label = str(raw.label) ?? '';
    const made = raw.design === undefined ? null : readFurnitureDesign(raw.design, book);
    for (const what of made?.notes ?? []) err(`${where}.design`, what);
    const design = made?.design ? { ...made.design, id, name: label || made.design.name } : undefined;
    const slot = str(raw.slot) ?? (design ? slotForDesign(design, book) : 'decor');
    const name = str(raw.name) ?? label.toLowerCase();
    const price = num(raw.price, 0, 100_000);
    const look = isObj(raw.look) ? { shape: str(raw.look.shape) ?? '', w: num(raw.look.w, 0.2, 6), d: num(raw.look.d, 0.2, 6) } : undefined;
    if (raw.look !== undefined && (!look?.shape || look.w === undefined || look.d === undefined))
      err(`${where}.look`, 'needs a shape, and w and d between 0.2 and 6 metres');
    const description = str(raw.description) ?? '';
    if (!label) err(`${where}.label`, 'needs a label');
    if (price === undefined) err(`${where}.price`, 'must be a number ≥ 0');
    const sleep = raw.sleep !== undefined ? num(raw.sleep, 0.5, 3) : undefined;
    const tv = raw.tv !== undefined ? num(raw.tv, 0.5, 3) : undefined;
    const decor = raw.decor !== undefined ? num(raw.decor, 0, 6) : undefined;
    const mealBonus = raw.mealBonus !== undefined ? num(raw.mealBonus, 1, 3) : undefined;
    const sellValue = raw.sellValue !== undefined ? num(raw.sellValue, 0, 100_000) : undefined;
    const skillBonus = numMap(raw.skillBonus, `${where}.skillBonus`, 0.5, 3, err);
    return {
      id,
      slot,
      name,
      label,
      price: price ?? 0,
      description,
      ...(sleep !== undefined ? { sleep } : {}),
      ...(tv !== undefined ? { tv } : {}),
      ...(decor !== undefined ? { decor } : {}),
      ...(mealBonus !== undefined ? { mealBonus } : {}),
      ...(sellValue !== undefined ? { sellValue } : {}),
      ...(skillBonus ? { skillBonus } : {}),
      ...(look?.shape && look.w !== undefined && look.d !== undefined ? { look: { shape: look.shape, w: look.w, d: look.d } } : {}),
      ...(design ? { design } : {}),
      ...(isObj(raw.storage) && num(raw.storage.capacity, 1, 100) !== undefined
        ? {
            storage: {
              kind: (raw.storage.kind === 'closet' || raw.storage.kind === 'pantry' ? raw.storage.kind : 'general') as
                'closet' | 'pantry' | 'general',
              capacity: Math.round(num(raw.storage.capacity, 1, 100)!),
            },
          }
        : {}),
    };
  });
  if (furniture.length) requires.home ??= '^0.1.0';

  const vehicles: VehicleDef[] = list(json.vehicles, 'vehicles', err).map((raw, i) => {
    const where = `vehicles[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const label = str(raw.label) ?? '';
    const mode = str(raw.mode) ?? 'bike';
    const price = num(raw.price, 0, 500_000);
    const soldAt = str(raw.soldAt) ?? 'bikes';
    const description = str(raw.description) ?? '';
    if (!label) err(`${where}.label`, 'needs a label');
    if (price === undefined) err(`${where}.price`, 'must be a number ≥ 0');
    const speedKmh = raw.speedKmh !== undefined ? num(raw.speedKmh, 1, 300) : undefined;
    const costPerKm = raw.costPerKm !== undefined ? num(raw.costPerKm, 0, 100) : undefined;
    const impressionBonus = raw.impressionBonus !== undefined ? num(raw.impressionBonus, -1, 1) : undefined;
    const resaleRatio = raw.resaleRatio !== undefined ? num(raw.resaleRatio, 0, 1) : undefined;
    return {
      id,
      label,
      mode,
      price: price ?? 0,
      soldAt,
      parks: raw.parks !== false,
      ...(raw.needsLicence === true ? { needsLicence: true } : {}),
      description,
      ...(speedKmh !== undefined ? { speedKmh } : {}),
      ...(raw.rainProtected === true ? { rainProtected: true } : {}),
      ...(costPerKm !== undefined ? { costPerKm } : {}),
      ...(impressionBonus !== undefined ? { impressionBonus } : {}),
      ...(resaleRatio !== undefined ? { resaleRatio } : {}),
      ...(isObj(raw.cargo) && num(raw.cargo.capacity, 1, 100) !== undefined
        ? {
            cargo: {
              capacity: Math.round(num(raw.cargo.capacity, 1, 100)!),
              maxSize: (raw.cargo.maxSize === 'large' || raw.cargo.maxSize === 'bulky' ? raw.cargo.maxSize : 'medium') as
                'medium' | 'large' | 'bulky',
            },
          }
        : {}),
    };
  });
  if (vehicles.length) requires.transport ??= '^0.1.0';

  const attributes: StatDef[] = list(json.attributes, 'attributes', err).map((raw, i) => {
    const where = `attributes[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const label = str(raw.label) ?? '';
    if (!label) err(`${where}.label`, 'needs a label');
    const min = raw.min !== undefined ? (num(raw.min, -1000, 1000) ?? 0) : 0;
    const max = raw.max !== undefined ? (num(raw.max, min + 1, 1000) ?? 100) : 100;
    const initial = raw.initial !== undefined ? (num(raw.initial, min, max) ?? Math.round((min + max) / 2)) : Math.round((min + max) / 2);
    const boostsSkills = strings(raw.boostsSkills, `${where}.boostsSkills`, err);
    const impressions = numMap(raw.impressions, `${where}.impressions`, -1, 1, err);
    const category = str(raw.category);
    return {
      id,
      label,
      kind: 'attribute',
      min,
      max,
      initial,
      format: 'number',
      ...(str(raw.description) ? { description: str(raw.description) } : {}),
      describe: attributeWord,
      attribute: {
        ...(category ? { category } : {}),
        ...(boostsSkills.length ? { boostsSkills } : {}),
        ...(impressions ? { impressions } : {}),
      },
    };
  });

  const VALID_TONES = new Set<ConditionDef['tone']>(['good', 'bad', 'neutral']);
  const conditions: ConditionDef[] = list(json.conditions, 'conditions', err).map((raw, i) => {
    const where = `conditions[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const label = str(raw.label) ?? '';
    const description = str(raw.description) ?? '';
    if (!label) err(`${where}.label`, 'needs a label');
    const tone = VALID_TONES.has(raw.tone as ConditionDef['tone']) ? (raw.tone as ConditionDef['tone']) : 'neutral';
    const mood = raw.mood !== undefined ? num(raw.mood, -50, 50) : undefined;
    if (raw.mood !== undefined && mood === undefined) err(`${where}.mood`, 'must be between -50 and 50');
    const gains = numMap(raw.gains, `${where}.gains`, 0.1, 5, err);
    const drains = numMap(raw.drains, `${where}.drains`, 0.1, 5, err);
    const impressions = numMap(raw.impressions, `${where}.impressions`, -1, 1, err);
    const remedyTags = strings(raw.remedyTags, `${where}.remedyTags`, err);
    return {
      id,
      label,
      description,
      tone,
      ...(str(raw.category) ? { category: str(raw.category) } : {}),
      ...(mood !== undefined ? { mood } : {}),
      ...(gains ? { gains } : {}),
      ...(drains ? { drains } : {}),
      ...(impressions ? { impressions } : {}),
      ...(str(raw.remedyHint) ? { remedyHint: str(raw.remedyHint) } : {}),
      ...(remedyTags.length ? { remedyTags } : {}),
    };
  });

  const traits: TraitDef[] = list(json.traits, 'traits', err).map((raw, i) => {
    const where = `traits[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const label = str(raw.label) ?? '';
    const description = str(raw.description) ?? '';
    if (!label) err(`${where}.label`, 'needs a label');
    const opposes = strings(raw.opposes, `${where}.opposes`, err);
    const gains = numMap(raw.gains, `${where}.gains`, 0.1, 5, err);
    const drains = numMap(raw.drains, `${where}.drains`, 0.1, 5, err);
    const impressions = numMap(raw.impressions, `${where}.impressions`, -1, 1, err);
    const unlocks = strings(raw.unlocks, `${where}.unlocks`, err);
    const kind = raw.kind === 'habit' ? 'habit' : raw.kind === 'personality' ? 'personality' : undefined;
    return {
      id,
      label,
      description,
      ...(kind ? { kind } : {}),
      ...(opposes.length ? { opposes } : {}),
      ...(gains ? { gains } : {}),
      ...(drains ? { drains } : {}),
      ...(impressions ? { impressions } : {}),
      ...(unlocks.length ? { unlocks } : {}),
      ...(str(raw.habitRule) ? { habitRule: str(raw.habitRule) } : {}),
    };
  });

  const backgrounds: BackgroundDef[] = list(json.backgrounds, 'backgrounds', err).map((raw, i) => {
    const where = `backgrounds[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const label = str(raw.label) ?? '';
    const description = str(raw.description) ?? '';
    if (!label) err(`${where}.label`, 'needs a label');
    const moneyVal = raw.money !== undefined ? num(raw.money, 0, 1_000_000) : undefined;
    const stats = numMap(raw.stats, `${where}.stats`, 0, 100, err);
    return {
      id,
      label,
      description,
      ...(moneyVal !== undefined ? { money: moneyVal } : {}),
      ...(stats ? { stats } : {}),
      ...(str(raw.intro) ? { intro: str(raw.intro) } : {}),
    };
  });

  const characterPresets: CharacterPresetDef[] = list(json.characterPresets, 'characterPresets', err).map((raw, i) => {
    const where = `characterPresets[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const label = str(raw.label) ?? '';
    const tagline = str(raw.tagline) ?? '';
    const bio = str(raw.bio) ?? '';
    if (!label) err(`${where}.label`, 'needs a label');
    const age = raw.age !== undefined ? num(raw.age, 18, 90) : undefined;
    const pronouns = raw.pronouns === 'she' || raw.pronouns === 'he' || raw.pronouns === 'they' ? (raw.pronouns as Pronouns) : undefined;
    const traitsList = strings(raw.traits, `${where}.traits`, err);
    const quirks = strings(raw.quirks, `${where}.quirks`, err);
    const startingStats = numMap(raw.startingStats, `${where}.startingStats`, 0, 100, err);
    const startingItems = numMap(raw.startingItems, `${where}.startingItems`, 1, 20, err);
    const strMap = (v: unknown) => {
      if (!isObj(v)) return undefined;
      const out: Record<string, string> = {};
      for (const [k, val] of Object.entries(v)) if (typeof val === 'string' && val.trim()) out[k] = val.trim();
      return Object.keys(out).length ? out : undefined;
    };
    const appearance = strMap(raw.appearance);
    const worn = strMap(raw.worn);
    return {
      id,
      label,
      tagline,
      bio,
      ...(age !== undefined ? { age: Math.round(age) } : {}),
      ...(pronouns ? { pronouns } : {}),
      ...(str(raw.background) ? { background: str(raw.background) } : {}),
      ...(traitsList.length ? { traits: traitsList } : {}),
      ...(quirks.length ? { quirks } : {}),
      ...(appearance ? { appearance } : {}),
      ...(str(raw.appearanceNote) ? { appearanceNote: str(raw.appearanceNote) } : {}),
      ...(startingStats ? { startingStats } : {}),
      ...(startingItems ? { startingItems } : {}),
      ...(worn ? { worn } : {}),
    };
  });

  const VALID_SHOP_KINDS = new Set<ShopDef['kind']>(['items', 'clothes', 'equipment', 'furniture', 'vehicles', 'mixed']);
  const shops: ShopDef[] = list(json.shops, 'shops', err).map((raw, i) => {
    const where = `shops[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const tag = str(raw.tag) ?? '';
    const title = str(raw.title) ?? '';
    const kind = VALID_SHOP_KINDS.has(raw.kind as ShopDef['kind']) ? (raw.kind as ShopDef['kind']) : 'items';
    if (!tag) err(`${where}.tag`, 'needs a place tag like "shop:clothes"');
    if (!title) err(`${where}.title`, 'needs a title');
    const resaleRatio = raw.resaleRatio !== undefined ? num(raw.resaleRatio, 0, 1) : undefined;
    return {
      id,
      tag,
      title,
      ...(str(raw.subtitle) ? { subtitle: str(raw.subtitle) } : {}),
      kind,
      ...(resaleRatio !== undefined ? { resaleRatio } : {}),
    };
  });

  const currencies: CurrencyDef[] = list(json.currencies, 'currencies', err).map((raw, i) => {
    const where = `currencies[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const name = str(raw.name) ?? str(raw.label) ?? '';
    const symbol = str(raw.symbol) ?? '';
    const code = str(raw.code) ?? symbol.toUpperCase().slice(0, 4);
    if (!name) err(`${where}.name`, 'needs a currency name');
    if (!symbol) err(`${where}.symbol`, 'needs a currency symbol');
    const decimals = raw.decimals !== undefined ? num(raw.decimals, 0, 4) : 2;
    const exchangeScale = raw.exchangeScale !== undefined ? num(raw.exchangeScale, 0.001, 100_000) : 1;
    const position = raw.position === 'suffix' ? 'suffix' : 'prefix';
    return {
      id,
      code,
      name,
      symbol,
      position,
      decimals: decimals !== undefined ? Math.round(decimals) : 2,
      ...(raw.space === true ? { space: true } : {}),
      exchangeScale: exchangeScale ?? 1,
    };
  });

  const securities: SecurityDef[] = list(json.securities, 'securities', err).map((raw, i) => {
    const where = `securities[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const ticker = (str(raw.ticker) ?? '').toUpperCase().slice(0, 8);
    const name = str(raw.name) ?? str(raw.label) ?? '';
    const sector = str(raw.sector) ?? 'index';
    const basePrice = num(raw.basePrice, 0.5, 100_000);
    const volatility = raw.volatility !== undefined ? (num(raw.volatility, 0.002, 0.25) ?? 0.03) : 0.03;
    const drift = raw.drift !== undefined ? (num(raw.drift, -0.5, 1.5) ?? 0.08) : 0.08;
    const dividendYield = raw.dividendYield !== undefined ? num(raw.dividendYield, 0, 0.5) : undefined;
    if (!ticker) err(`${where}.ticker`, 'needs a stock ticker (e.g. "ACME")');
    if (!name) err(`${where}.name`, 'needs a company or fund name');
    if (basePrice === undefined) err(`${where}.basePrice`, 'needs a basePrice ≥ 0.5');
    return {
      id,
      ticker,
      name,
      sector,
      basePrice: basePrice ?? 50,
      volatility,
      drift,
      ...(dividendYield !== undefined ? { dividendYield } : {}),
      description: str(raw.description) ?? '',
    };
  });
  if (securities.length) requires.bank ??= '^0.1.0';

  const websites: WebSiteDef[] = list(json.websites, 'websites', err).map((raw, i) => {
    const where = `websites[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const domain = (str(raw.domain) ?? '').toLowerCase();
    const title = str(raw.title) ?? str(raw.label) ?? '';
    const category = str(raw.category) ?? 'Community';
    const tagline = str(raw.tagline) ?? str(raw.description) ?? '';
    if (!domain) err(`${where}.domain`, 'needs a domain (e.g. "forum.local")');
    if (!title) err(`${where}.title`, 'needs a site title');
    const articles = list(raw.articles, `${where}.articles`, err)
      .map((a) => ({
        title: str(a.title) ?? '',
        body: str(a.body) ?? '',
        ...(str(a.tag) ? { tag: str(a.tag) } : {}),
      }))
      .filter((a) => a.title && a.body);
    return { id, domain, title, category, tagline, ...(articles.length ? { articles } : {}) };
  });
  if (websites.length) requires.internet ??= '^0.1.0';

  const rawRules =
    json.worldRules === undefined
      ? []
      : Array.isArray(json.worldRules)
        ? list(json.worldRules, 'worldRules', err)
        : isObj(json.worldRules)
          ? [json.worldRules]
          : (err('worldRules', 'must be an object or list of objects'), []);
  const worldRules: WorldRulesDef[] = rawRules.map((raw, i) => {
    const where = Array.isArray(json.worldRules) ? `worldRules[${i}]` : 'worldRules';
    const id = ownId(where, raw.id ?? `rules${i ? `-${i}` : ''}`);
    unique(where, id);
    const worldName = str(raw.worldName) ?? str(raw.name) ?? '';
    const era = str(raw.era) ?? 'contemporary';
    const tone = str(raw.tone) ?? 'grounded everyday life';
    const rawSuffix = str(raw.domainSuffix) ?? '.local';
    const domainSuffix = rawSuffix.startsWith('.') ? rawSuffix.toLowerCase() : `.${rawSuffix.toLowerCase()}`;
    const loreSummary = str(raw.loreSummary) ?? str(raw.description) ?? '';
    if (!worldName) err(`${where}.worldName`, 'needs a worldName');
    const allowedTopics = strings(raw.allowedTopics, `${where}.allowedTopics`, err);
    const forbiddenConcepts = strings(raw.forbiddenConcepts, `${where}.forbiddenConcepts`, err);
    const maxAutoSites = raw.maxAutoSites !== undefined ? num(raw.maxAutoSites, 0, 100) : undefined;
    if (raw.maxAutoSites !== undefined && maxAutoSites === undefined) err(`${where}.maxAutoSites`, 'must be 0–100');
    return {
      id,
      worldName,
      era,
      tone,
      domainSuffix,
      loreSummary,
      allowedTopics,
      forbiddenConcepts,
      ...(maxAutoSites !== undefined ? { maxAutoSites: Math.round(maxAutoSites) } : {}),
    };
  });

  const VALID_RECIPE_CATS = new Set<RecipeCategory>(['Breakfast', 'Lunch', 'Dinner', 'Baking & Sweets', 'Drinks & Snacks']);
  const recipes: RecipeDef[] = list(json.recipes, 'recipes', err).map((raw, i) => {
    const where = `recipes[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const label = str(raw.label) ?? '';
    const category = VALID_RECIPE_CATS.has(raw.category as RecipeCategory) ? (raw.category as RecipeCategory) : 'Dinner';
    const description = str(raw.description) ?? '';
    const ingredients = numMap(raw.ingredients, `${where}.ingredients`, 1, 20, err) ?? {};
    const minutes = raw.minutes !== undefined ? (num(raw.minutes, 2, 240) ?? 20) : 20;
    const difficulty = raw.difficulty !== undefined ? (num(raw.difficulty, 0, 100) ?? 30) : 30;
    const food = raw.food !== undefined ? (num(raw.food, 0, 100) ?? 45) : 45;
    const fun = raw.fun !== undefined ? num(raw.fun, 0, 50) : undefined;
    const energy = raw.energy !== undefined ? num(raw.energy, -30, 50) : undefined;
    const portions = raw.portions !== undefined ? num(raw.portions, 1, 8) : undefined;
    const dishes = raw.dishes !== undefined ? num(raw.dishes, 0, 4) : undefined;
    const tags = strings(raw.tags, `${where}.tags`, err);
    if (!label) err(`${where}.label`, 'needs a recipe label');
    if (!Object.keys(ingredients).length) err(`${where}.ingredients`, 'needs at least one ingredient');
    return {
      id,
      label,
      category,
      description,
      ingredients,
      ...(str(raw.appliance) ? { appliance: str(raw.appliance) } : {}),
      minutes: Math.round(minutes),
      difficulty: Math.round(difficulty),
      food: Math.round(food),
      ...(fun !== undefined ? { fun: Math.round(fun) } : {}),
      ...(energy !== undefined ? { energy: Math.round(energy) } : {}),
      ...(portions !== undefined ? { portions: Math.round(portions) } : {}),
      ...(dishes !== undefined ? { dishes: Math.round(dishes) } : {}),
      ...(tags.length ? { tags } : {}),
    };
  });

  const shoppingPresets: ShoppingPresetDef[] = list(json.shoppingPresets, 'shoppingPresets', err).map((raw, i) => {
    const where = `shoppingPresets[${i}]`;
    const id = ownId(where, raw.id);
    unique(where, id);
    const label = str(raw.label) ?? '';
    const shopTag = str(raw.shopTag) ?? 'shop:groceries';
    const category = str(raw.category) ?? 'Bundle';
    const description = str(raw.description) ?? '';
    const items = numMap(raw.items, `${where}.items`, 1, 20, err) ?? {};
    if (!label) err(`${where}.label`, 'needs a preset label');
    if (!Object.keys(items).length) err(`${where}.items`, 'needs at least one item');
    return { id, label, shopTag, category, description, items };
  });

  return {
    microNeeds,
    chronicConditions,
    wardrobeSlots,
    garments,
    outfits,
    equipment,
    furniture,
    furnitureParts,
    furnitureMaterials,
    furnitureStarters,
    roomTemplates,
    vehicles,
    attributes,
    conditions,
    traits,
    currencies,
    securities,
    websites,
    worldRules,
    recipes,
    shoppingPresets,
    backgrounds,
    characterPresets,
    shops,
  };
}

export function registerPackCatalog(api: ModApi, catalog: PackCatalog): void {
  for (const slot of catalog.wardrobeSlots) api.registry<WardrobeSlotDef>('wardrobe-slots').add(slot);
  for (const garment of catalog.garments) registerGarment(api, garment);
  for (const outfit of catalog.outfits) {
    api.registry<OutfitDef>('outfits').add({ id: outfit.id, wear: outfit.wear, fits: outfit.fits });
    if (outfit.price !== undefined) {
      api.item({ id: outfit.id, label: outfit.label, price: outfit.price, tags: ['outfit', 'sold:clothes'], description: outfit.description });
    }
  }
  for (const eq of catalog.equipment) registerEquipment(api, eq);
  for (const def of catalog.furnitureParts ?? []) api.registry<FurniturePartDef>('furniture-parts').add(def);
  for (const def of catalog.furnitureMaterials ?? []) api.registry<FurnitureMaterialDef>('furniture-materials').add(def);
  for (const def of catalog.furnitureStarters ?? []) api.registry<FurnitureStarterDef>('furniture-starters').add(def);
  for (const def of catalog.roomTemplates ?? []) api.registry<RoomTemplate>('room-templates').add(def);
  for (const f of catalog.furniture) {
    const { label, price, description, ...def } = f;
    registerFurniture(api, def, label, price, description);
  }
  for (const v of catalog.vehicles) api.registry<VehicleDef>('vehicles').add(v);
  for (const a of catalog.attributes) api.stat(a);
  for (const n of catalog.microNeeds ?? []) api.registry<MicroNeedDef>('micro-needs').add(n);
  for (const spec of catalog.chronicConditions ?? []) {
    const def = customSpecToChronicDef(spec);
    if (spec.environmentTriggers?.length) {
      def.triggers = [];
      def.environmentTriggers = spec.environmentTriggers;
    }
    def.linkedNeeds = spec.linkedNeeds;
    def.baseline = spec.baseline;
    registerChronicCondition(api, def);
  }
  for (const c of catalog.conditions) api.condition(c);
  for (const t of catalog.traits) api.trait(t);
  for (const cur of catalog.currencies) api.registry<CurrencyDef>('currencies').add(cur);
  for (const sec of catalog.securities) api.registry<SecurityDef>('securities').add(sec);
  for (const site of catalog.websites) api.registry<WebSiteDef>('websites').add(site);
  for (const wr of catalog.worldRules) api.registry<WorldRulesDef>('world-rules').add(wr);
  for (const r of catalog.recipes) api.registry<RecipeDef>('recipes').add(r);
  for (const sp of catalog.shoppingPresets) api.registry<ShoppingPresetDef>('shopping-presets').add(sp);
  for (const b of catalog.backgrounds) api.registry<BackgroundDef>('backgrounds').add(b);
  for (const p of catalog.characterPresets) api.registry<CharacterPresetDef>('character-presets').add(p);
  for (const s of catalog.shops) api.registry<ShopDef>('shops').add(s);
}
