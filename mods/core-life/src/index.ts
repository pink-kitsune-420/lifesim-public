import { mergeSpeciesLook } from './species-merges';
import { recordMeal, suspendMissingTract } from './digestion';
import { registerLives } from './lives';
import { registerCoreEquipment } from './equipment';
import { ensureStarterPocketDevice, registerCorePocketDevices } from './pocket-device';
export * from './pocket-device';
export * from './species-merges';
export * from './species-registry';
import { registerCharacterStates } from './character-state';
import { microNeedsOnConsume, registerMicroNeeds } from './micro-needs';
export { ATTRIBUTES, attributeWord, hasWeatherProtection, recordHabitStep } from './character-state';
import { dirtyDishesAt, executeCookRecipe, MAX_SINK_DISHES, planSmartAutoCook, registerCookingSystem } from './cooking';
export * from './cooking';
import { enterSpot, preferredSpotForAction, registerRoomSystem } from './rooms';
import {
  FURNITURE_MATERIALS,
  FURNITURE_PARTS,
  FURNITURE_STARTERS,
  type FurnitureMaterialDef,
  type FurniturePartDef,
  type FurnitureStarterDef,
} from './furniture-design';
import { moveResidents, registerLiving } from './living';
import { registerTownsfolk } from './townsfolk';
import { flyMode, registerAir } from './air';
import { COLD_SLEEP, joined } from './grounds';
import { aircraftModes, registerAircraft } from './aircraft';
import { boatModes, registerBoats } from './boats';
import { registerBreathing } from './breathing';
import { diveMode, registerDiving } from './diving';
import { readCharacterDesign, registerCharacterDesigns, setCharacterDesign } from './character-design';
export * from './character-design';
import { registerScaleTraditions, setCharacterStature } from './occupant-scale';
export * from './occupant-scale';
export * from './furniture-design';
export * from './room-arrangement';
import { ROOM_STARTERS, type RoomTemplate } from './room-template';
export * from './room-template';
import { readCharacterStyle, registerCastStyles, setCharacterStyle } from './cast-style';
export * from './cast-style';
import { registerSandboxRules, sandboxRulesOf } from './sandbox-rules';
export * from './sandbox-rules';
import { chibiLook, registerChibis, setCharacterChibi } from './chibi';
import { registerFigureTypes } from './figure-types';
import { registerTradeGoods } from './trade-goods';
import { registerGrips } from './grips';
import { registerPhysicsRules } from './physics-rules';
import { registerBreakables } from './breakables';
import { registerKnocks } from './knocks';
import { registerHands } from './hands';
import { registerSmallThings } from './small-things';
import { registerThings } from './things';
import { labourModes, registerStrength } from './strength';
import { registerWater, swimMode } from './water';
import { registerWet } from './wet';
import { registerSeasons } from './seasons';
import { registerWarmth } from './warmth';
import { registerClimate } from './climate';
import { registerLiquids } from './liquids';
import { registerSlippery } from './slippery';
import { ofThisAge, registerAges } from './ages';
import { registerLandmarks } from './landmarks';
import { registerTownLife } from './town-life';
import { registerWorldAtlas } from './world-atlas';
import { registerWorldVerbs } from './world-verbs';
import { registerTerrainDeltas } from './terrain-deltas';
import { registerBroken } from './broken';
import { registerMaterials } from './materials';
import { registerMpPolicy } from './mp-policy';
import { registerStructureDamage } from './structure-damage';
import { registerProcesses } from './processes';
import { registerWorkstations } from './workstations';
import { registerDeckVehicles } from './deck-vehicles';
import { registerJobRoles } from './job-roles';
import { registerLiveInteractions } from './live-interactions';
import { registerKitchenLive } from './kitchen-live';
import { registerTabletopLive } from './tabletop-live';
import { registerHomeLive } from './home-live';
import { registerWorkLive } from './work-live';
import { registerCharge } from './charge';
import { hasPower, registerMains } from './mains';
import { registerGas } from './gas';
import { registerTaps, useWater, waterStops } from './taps';
import { registerBetweenPlayers } from './between-players';
import { registerStreet, TOWN_GROWTH, type GroundItem, type WorldPosition } from './street';
export * from './rooms';
export * from './street';
export * from './diving';
export * from './breathing';
export * from './trade-goods';
export * from './water';
export * from './wet';
export * from './seasons';
export * from './plant-look';
export * from './warmth';
export * from './climate';
export * from './liquids';
export * from './slippery';
export * from './ages';
export * from './broken';
export * from './mains';
export * from './gas';
export * from './taps';
export * from './charge';
export * from './networks';
export * from './aircraft';
export * from './boats';
export * from './air';
export * from './figure-types';
export * from './chibi';
export * from './surfaces';
export * from './living';
import {
  absorbNutrients,
  freshnessOf,
  itemGlycemicLoad,
  itemNutrients,
  registerFoodHealthSystem,
  triggerSpoiledFoodReaction,
  vitalsOf,
} from './food-health';
export * from './health';
export type { Feed } from './body-power';
import { chronicHealthOf, registerChronicHealthSystem } from './health-conditions';
export * from './environment';
export * from './ai-continuity';
import { registerClinicalHealthSystem } from './clinical';
import { recordSleepSession, registerMedicalSimSystem } from './medical-sim';
import { registerMindBodyIdentitySystem } from './mind-body-identity';
export * from './wardrobe';
import { registerNpcPhysiologySystem } from './npc-physiology';
import { registerWorldCalendarSystem } from './world-calendar';
export * from './world-calendar';
export * from './world-profile';
export * from './npc-immersion';
import { registerStoryDirectorSystem } from './story-director';
export * from './story-director';
export * from './dialogue-presets';
import { bodyConditioningPerks, recoverBodyZones, registerBodyConditioningSystem } from './body-conditioning';
import { registerBodyHairSystem } from './body-hair';
import { registerBodySchemaSystem } from './body-schemas';
import { registerBiologyProfileSystem, runsOnCharge } from './biology-profiles';
import { registerSensoryPerceptionSystem } from './sensory-perception';
import { registerSkillTreeSystem } from './skill-trees';
export * from './skill-trees';
import { registerTrainingSystem, hasActiveMembership, trainingStateOf } from './training';
export * from './training';
import { registerExerciseSystem } from './exercises';
export * from './exercises';
export * from './minigames';
import { registerNavigationSystem } from './navigation';
export * from './navigation';
import {
  BULKY_DELIVERY_FEE,
  carrySummary,
  containerItemCount,
  homeContainerId,
  itemPhysical,
  parkedBulkyVehicle,
  syncEncumbrance,
  travelEnergyRate,
} from './carry';
export * from './carry';
import { MONEY, moveMoney, pay, registerLedger } from './ledger';
import { CORE_CONTEXTS, LINE_GUARDS, say, type LineContextDef, type VoiceSheet, type ChatTopicDef } from './lines';
import {
  fmtDuration,
  fmtDateTime,
  nextOpening,
  hm,
  routineAt,
  minuteOfDay,
  partOfDay,
  money,
  type ActionCtx,
  type Character,
  type CharacterPresetDef,
  type EquipmentDef,
  type Game,
  type Id,
  type ItemDef,
  type Json,
  type ModApi,
  type ModDefinition,
  type Place,
  type PlayerSpec,
  type ShopDef,
  type ShoppingPresetDef,
  owns,
  type LineGuard,
} from '@lifesim/engine';

// ---- shared vocabulary other mods build on ----------------------------------------------------

export { rememberEncounter, lastEncounter, learnResidentName, rematchGreeting } from './encounters';

export const NEEDS = [
  {
    id: 'need.food',
    label: 'Food',
    description: 'A meal or snack helps when you feel hungry.',
    perHour: 5.5,
    warn: 'Your stomach is growling.',
    critical: "You're starving; it's hard to think about anything else.",
  },
  {
    id: 'need.energy',
    label: 'Energy',
    description: 'Sleep or take a nap to feel rested.',
    perHour: 4.2,
    warn: "You're getting tired.",
    critical: "You're exhausted. Your eyes keep closing on their own.",
  },
  {
    id: 'need.hygiene',
    label: 'Hygiene',
    description: 'Showering helps you feel clean again.',
    perHour: 2.5,
    warn: 'You could really use a shower.',
    critical: 'People are starting to keep their distance. You need a shower.',
  },
  {
    id: 'need.fun',
    label: 'Fun',
    description: 'Make time for a pastime you enjoy.',
    perHour: 3,
    warn: "You're bored.",
    critical: 'Everything feels grey and pointless. You need to do something you enjoy.',
  },
  {
    id: 'need.social',
    label: 'Social',
    description: 'Spending time with someone helps you feel connected.',
    perHour: 1.6,
    warn: 'You feel a bit lonely.',
    critical: "You haven't really talked to anyone in ages. It's getting to you.",
  },
] as const;
export type NeedId = (typeof NEEDS)[number]['id'];

export * from './lives';
export * from './lines';
export * from './ledger';

/**
 * A starting background (T-702): who you were before the game starts. Settings register them (contacts are
 * setting-specific); the scenario calls `applyBackground` after creating the player.
 */
export interface BackgroundDef {
  id: string;
  label: string;
  description: string;
  /** Starting money before difficulty (default: the scenario's own). */
  money?: number;
  /** Stats set outright (skills). */
  stats?: Record<string, number>;
  /** Character flags (a licence, a certificate). */
  flags?: Record<string, Json>;
  /** Anything else, through events: people you already know. */
  setup?(game: Game, who: Id): void;
  /** A line for the first morning. */
  intro?: string;
}
export const backgroundsOf = (game: Game) => game.content.customRegistry<BackgroundDef>('backgrounds')!;

/** Apply a background to `who` (unknown or missing id: none). Returns the background used. */
export function applyBackground(game: Game, who: Id, id: string | undefined, baseMoney: number): BackgroundDef | undefined {
  const def = id ? backgroundsOf(game).get(id) : undefined;
  if (!def) return undefined;
  game.emit('stats.set', { who, values: { ...(def.stats ?? {}), [MONEY]: startingMoney(game, def.money ?? baseMoney) } });
  for (const [k, v] of Object.entries(def.flags ?? {})) game.setFlag(who, k, v);
  game.setFlag(who, 'background', def.id);
  def.setup?.(game, who);
  return def;
}

/** At most `max` traits, known ones only, no opposites (the first one wins). */
export function pickTraits(game: Game, wanted: string[] | undefined, max = 3, sandbox = false): string[] {
  const out: string[] = [];
  for (const t of wanted ?? []) {
    const def = game.content.traits.get(t);
    if (!def || out.includes(t) || (!sandbox && out.length >= max)) continue;
    if (!sandbox && out.some((o) => def.opposes?.includes(o) || game.content.traits.get(o)?.opposes?.includes(t))) continue;
    out.push(t);
  }
  return out;
}

/** Declarative equipment, shop, and character-preset registries shared across settings and JSON packs. */
export const equipmentDefs = (game: Game) => game.content.customRegistry<EquipmentDef>('equipment');
export const shopsOf = (game: Game) => game.content.customRegistry<ShopDef>('shops');
export const characterPresetsOf = (game: Game) => game.content.customRegistry<CharacterPresetDef>('character-presets');

export function registerEquipment(api: ModApi, def: EquipmentDef): void {
  api.registry<EquipmentDef>('equipment').add(def);
  api.item({
    id: def.id,
    label: def.label,
    price: def.price,
    ...(def.size ? { size: def.size } : {}),
    ...(def.weightKg !== undefined ? { weightKg: def.weightKg } : {}),
    tags: [...new Set(['equipment', `sold:${def.soldAt}`, ...(def.tags ?? [])])],
    description: def.description,
  });
}

export function ownedEquipment(game: Game, who: Id): EquipmentDef[] {
  const reg = equipmentDefs(game);
  if (!reg) return [];
  const me = game.char(who);
  const inv = me.inventory;
  const atHome = !!me.homeId && me.location === me.homeId;
  const stashId = atHome ? homeContainerId(me.homeId!, 'general') : undefined;
  return reg.all().filter((d) => (inv[d.id] ?? 0) > 0 || (stashId ? containerItemCount(game, stashId, d.id) > 0 : false));
}

export function hasEquipmentTag(game: Game, who: Id, tag: string): boolean {
  return ownedEquipment(game, who).some((d) => d.effects?.unlocksTags?.includes(tag));
}

export function equipmentSkillMultiplier(game: Game, who: Id, skillId: string): number {
  let mult = 1;
  for (const d of ownedEquipment(game, who)) {
    const bonus = d.effects?.skillMultipliers?.[skillId];
    if (bonus && bonus > 0) mult *= bonus;
  }
  return mult;
}

export function equipmentWeatherProtection(game: Game, who: Id): Set<'rain' | 'cold'> {
  const out = new Set<'rain' | 'cold'>();
  for (const d of ownedEquipment(game, who)) {
    for (const w of d.effects?.weatherProtection ?? []) out.add(w);
  }
  return out;
}

/**
 * Apply optional Character Wizard customizations (bio, quirks, appearance note, skill allocations,
 * sandbox overrides, starter gear/wardrobe, custom portrait) through engine events so replay stays exact.
 */
export function applyPlayerCustomizations(game: Game, who: Id, player: PlayerSpec): void {
  if (player.bio?.trim()) game.emit('character.bio.set', { who, bio: player.bio.trim() });
  if (player.quirks?.length)
    game.setFlag(
      who,
      'quirks',
      player.quirks
        .map((q) => q.trim())
        .filter(Boolean)
        .slice(0, 6),
    );
  if (player.appearanceNote?.trim()) game.setFlag(who, 'appearanceNote', player.appearanceNote.trim().slice(0, 200));
  if (player.visualLook && Object.keys(player.visualLook).length) game.setFlag(who, 'visualLook', player.visualLook);
  if (player.voiceStyle?.trim() && player.voiceStyle.trim() !== 'auto') game.setFlag(who, 'voiceStyle', player.voiceStyle.trim().slice(0, 32));
  if (player.voiceNote?.trim()) game.setFlag(who, 'voiceNote', player.voiceNote.trim().slice(0, 160));
  if (player.portrait?.trim()) game.setFlag(who, 'customPortrait', player.portrait.trim());
  if (player.sandbox) game.setFlag(who, 'sandbox', true);
  if (player.startingStats && Object.keys(player.startingStats).length) {
    const valid: Record<string, number> = {};
    for (const [statId, value] of Object.entries(player.startingStats)) {
      if (!game.content.stats.has(statId) || !Number.isFinite(value)) continue;
      valid[statId] = Math.min(100, Math.max(0, Math.round(value)));
    }
    if (Object.keys(valid).length) game.emit('stats.set', { who, values: valid });
  }
  if (player.sandbox && typeof player.startingMoney === 'number' && Number.isFinite(player.startingMoney) && player.startingMoney >= 0) {
    game.emit('stats.set', { who, values: { [MONEY]: Math.min(1_000_000, Math.round(player.startingMoney)) } });
  }
  if (player.startingItems) {
    for (const [itemId, qty] of Object.entries(player.startingItems)) {
      if (!game.content.items.has(itemId) || !Number.isFinite(qty) || qty <= 0) continue;
      game.give(who, itemId, Math.min(20, Math.round(qty)));
    }
  }
  if (player.worn && Object.keys(player.worn).length) {
    const clean: Record<string, string> = {};
    for (const [slot, garmentId] of Object.entries(player.worn)) {
      if (slot && garmentId) {
        clean[slot] = garmentId;
        if (game.content.items.has(garmentId) && !game.has(who, garmentId)) game.give(who, garmentId, 1);
      }
    }
    if (Object.keys(clean).length) game.setFlag(who, 'worn', clean);
  }
  if (player.characterStyle && Object.keys(player.characterStyle).length) {
    try {
      const clean = readCharacterStyle(player.characterStyle);
      if (clean.figure || clean.artStyle) setCharacterStyle(game, who, clean);
    } catch {
      // Ignore malformed optional override cleanly so new games still start.
    }
  }
  const vlSpecies = typeof player.visualLook?.speciesModel === 'string' ? player.visualLook.speciesModel.trim() : '';
  if (vlSpecies && vlSpecies !== 'human') game.setFlag(who, 'speciesModel', vlSpecies);
  if (player.scaleTradition !== undefined || player.heightScale !== undefined || player.buildScale !== undefined) {
    try {
      setCharacterStature(game, who, {
        ...(player.scaleTradition !== undefined ? { scaleTradition: player.scaleTradition } : {}),
        ...(player.heightScale !== undefined ? { heightScale: player.heightScale } : {}),
        ...(player.buildScale !== undefined ? { buildScale: player.buildScale } : {}),
      });
    } catch {
      // Ignore unknown tradition id cleanly so new games still start.
    }
  }
  if (player.chibi2D) {
    try {
      setCharacterChibi(game, who, chibiLook(player.chibi2D.label, player.chibi2D.shape));
    } catch {
      // Ignore malformed optional chibi look cleanly.
    }
  }
  if (player.figure2D) {
    try {
      setCharacterDesign(game, who, readCharacterDesign(player.figure2D));
    } catch {
      // Ignore malformed optional regular design cleanly.
    }
  }
  ensureStarterPocketDevice(game, who);
}

// Each slot stores kind first and the user-authored starting age last.
// Moving or restyling the same mark must not restart its elapsed game time.
export function skinMarkStart(before: unknown, after: string | undefined, started: unknown, now: number): number {
  if (typeof before !== 'string' || !after) return now;
  const a = before.split('.');
  const b = after.split('.');
  if (a.length !== 11 || b.length !== 11 || a[0] !== b[0] || a[10] !== b[10]) return now;
  return typeof started === 'number' && Number.isFinite(started) ? started : 0;
}

/** Update the live player's structured visualLook and optional appearance note via replay-safe engine flags. */
export function setPlayerVisualLook(game: Game, visualLook: object, opts: { appearanceNote?: string; who?: Id } = {}): void {
  const who = opts.who ?? game.player.id;
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(visualLook)) {
    if (typeof k === 'string' && typeof v === 'string' && v.trim()) clean[k] = v.trim().slice(0, 48);
  }
  const previous = game.world.characters[who]?.flags;
  const priorLook = previous?.visualLook as Record<string, unknown> | undefined;
  const priorStarts = previous?.skinMarkStarts as Record<string, unknown> | undefined;
  const starts: Record<string, number> = {};
  for (const [key, value] of Object.entries(clean)) {
    if (!/^skinMark[1-8]$/.test(key)) continue;
    const old = priorStarts?.[key];
    starts[key] = skinMarkStart(priorLook?.[key], value, old, game.world.time);
  }
  if (priorStarts || Object.keys(starts).length) game.setFlag(who, 'skinMarkStarts', starts);
  game.setFlag(who, 'visualLook', clean);
  if (clean.speciesModel) {
    if (clean.speciesModel === 'human') game.setFlag(who, 'speciesModel', null);
    else game.setFlag(who, 'speciesModel', clean.speciesModel);
  }
  if (opts.appearanceNote !== undefined) {
    game.setFlag(who, 'appearanceNote', opts.appearanceNote.trim().slice(0, 200));
  }
}

/** Looks a player can pick (T-702). Keys are stored; the text is how strangers see you. */
export const APPEARANCE = {
  hair: [
    { value: 'short-dark', label: 'Short dark hair', text: 'short dark hair' },
    { value: 'long-red', label: 'Long red hair', text: 'long red hair' },
    { value: 'curly-black', label: 'Curly black hair', text: 'curly black hair' },
    { value: 'blond-bun', label: 'Blond hair in a bun', text: 'blond hair in a bun' },
    { value: 'braids', label: 'Braids', text: 'long braids' },
    { value: 'shaved', label: 'Shaved head', text: 'a shaved head' },
    { value: 'grey', label: 'Grey hair', text: 'neat grey hair' },
    { value: 'dyed-blue', label: 'Dyed blue hair', text: 'dyed blue hair' },
  ],
  look: [
    { value: 'denim', label: 'Denim jacket', text: 'a denim jacket' },
    { value: 'glasses', label: 'Round glasses', text: 'round glasses' },
    { value: 'hoodie', label: 'Oversized hoodie', text: 'an oversized hoodie' },
    { value: 'coat', label: 'Smart coat', text: 'a smart wool coat' },
    { value: 'tattoos', label: 'Tattooed arms', text: 'tattooed arms' },
    { value: 'freckles', label: 'Freckles', text: 'a lot of freckles' },
  ],
} as const;
export type AppearanceKey = keyof typeof APPEARANCE;
/** One appearance choice as the 'appearance' registry lists it. */
export interface AppearanceDef {
  id: string;
  label: string;
  options: { value: string; label: string }[];
}

/** Change someone's looks (a haircut, a dye job): their descriptor follows, and portraits are redrawn. */
export function setAppearance(game: Game, who: Id, change: Record<string, string>): void {
  const now = (game.char(who).flags.appearance as Record<string, string> | undefined) ?? {};
  game.emit('appearance.set', { who, appearance: { ...now, ...change } });
}

/** How a stranger sees you: "someone with long red hair and round glasses". Unknown keys fall back to the first. */
export function appearanceDescriptor(app: Record<string, string> | undefined): string {
  const pick = (k: AppearanceKey) =>
    (APPEARANCE[k] as readonly { value: string; text: string }[]).find((o) => o.value === app?.[k]) ?? APPEARANCE[k][0];
  return `someone with ${pick('hair').text} and ${pick('look').text}`;
}

/** World difficulty (T-701): how much money you start with and how fast your own needs wear down. */
export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFFICULTY: Record<Difficulty, { money: number; needs: number }> = {
  easy: { money: 1.5, needs: 0.8 },
  normal: { money: 1, needs: 1 },
  hard: { money: 0.5, needs: 1.25 },
};
export const difficultyOf = (game: Game): Difficulty =>
  game.content.worldOptions.get('core-life.difficulty') ? game.option<Difficulty>('core-life.difficulty') : 'normal';
/** A scenario's starting money, scaled by the world's difficulty. */
export const startingMoney = (game: Game, base: number): number => Math.round(base * DIFFICULTY[difficultyOf(game)].money * 100) / 100;

/**
 * First impressions (T-502): how someone comes across in a context, as a change to the odds (0 = neutral).
 * Mods add entries to the `impressions` registry (clothes, grooming...); work and social read the total.
 */
export type ImpressionContext = 'interview' | 'social' | 'date';
export interface ImpressionDef {
  id: string;
  apply(game: Game, who: Id, context: ImpressionContext): number;
}
export function impression(game: Game, who: Id, context: ImpressionContext): number {
  let sum = 0;
  for (const d of game.content.customRegistry<ImpressionDef>('impressions')?.all() ?? []) sum += d.apply(game, who, context);
  return Math.round(sum * 1000) / 1000;
}
/** Unwashed is the one rule core-life knows: a job interview needs hygiene 40, a first chat 25. */
const HYGIENE_IMPRESSION: ImpressionDef = {
  id: 'hygiene',
  apply(game, who, context) {
    const h = game.stat(who, 'need.hygiene');
    if (context === 'interview') return h < 40 ? -0.25 : 0;
    if (context === 'date') return h < 40 ? -0.2 : 0;
    return h < 25 ? -0.15 : 0;
  },
};

/**
 * Temporarily broken things at a place (a burst pipe, a power cut): `world.flags.outOfOrder[placeId][tag] = until`.
 * Anything may set it (through `setFlag`); the home actions here check it and say why they can't be used.
 */
export type OutOfOrder = Record<string, Record<string, number>>;
export const outOfOrder = (game: Game, placeId: string, tag: string): boolean =>
  ((game.world.flags.outOfOrder as OutOfOrder | undefined)?.[placeId]?.[tag] ?? -1) > game.world.time ||
  (tag in UNPOWERED && !hasPower(game.world, placeId));
/** What stops with the power, and what to say about it. */
const UNPOWERED: Record<string, string> = { kitchen: 'The power is out, and the cooker with it.', tv: "There's no power for the TV." };
const BROKEN_LABEL: Record<string, string> = {
  shower: 'The shower is out of order.',
  kitchen: 'The kitchen is out of order.',
  tv: "There's no power for the TV.",
};
const broken = (ctx: { game: Game; place: { id: string } }, tag: string): string | null =>
  !outOfOrder(ctx.game, ctx.place.id, tag)
    ? null
    : hasPower(ctx.game.world, ctx.place.id)
      ? BROKEN_LABEL[tag]!
      : (UNPOWERED[tag] ?? BROKEN_LABEL[tag]!);
/**
 * How many of an item one person holds at most (B-008). Served things are used on the spot (no limit); a
 * `carry:N` tag sets it; furniture is one at a time; anything else up to CARRY_DEFAULT.
 */
export const CARRY_DEFAULT = 6;
export function carryLimit(item: ItemDef): number {
  if (item.tags.includes('served')) return Infinity;
  const tag = item.tags.find((t) => t.startsWith('carry:'));
  if (tag) return Number(tag.slice(6)) || CARRY_DEFAULT;
  return item.tags.includes('furniture') ? 1 : CARRY_DEFAULT;
}

export const MOOD = 'mood';

/** Mood 0..100 from needs and conditions. Other mods can patch this derived stat. */
export function computeMood(game: Game, who: Id): number {
  const weights: Record<string, number> = { 'need.food': 1.2, 'need.energy': 1.2, 'need.hygiene': 0.8, 'need.fun': 1, 'need.social': 0.8 };
  let sum = 0;
  let total = 0;
  let penalty = 0;
  for (const n of NEEDS) {
    const v = game.stat(who, n.id);
    const w = weights[n.id] ?? 1;
    sum += v * w;
    total += w;
    if (v < 15) penalty += 8;
  }
  let mood = sum / total - penalty;
  for (const id of Object.keys(game.char(who).conditions)) {
    if (game.hasCondition(who, id)) mood += game.content.conditions.get(id)?.mood ?? 0;
  }
  for (const m of game.modifiersOf(who)) if (m.mood && Number.isFinite(m.mood)) mood += m.mood;
  return Math.max(0, Math.min(100, Math.round(mood)));
}

export function moodWord(mood: number): string {
  if (mood >= 85) return 'great';
  if (mood >= 65) return 'good';
  if (mood >= 45) return 'okay';
  if (mood >= 25) return 'low';
  return 'miserable';
}

/** Apply an item's effects to someone (eating, drinking...). */
export function consume(game: Game, who: Id, item: ItemDef): void {
  if (item.effects?.stats) game.addStats(who, item.effects.stats);
  if (item.effects?.condition) game.addCondition(who, item.effects.condition.id, item.effects.condition.hours);
  microNeedsOnConsume(game, who, item.id, item.tags);
  const id = item.id.toLowerCase();
  const prof = itemNutrients(item.id, item);
  const gi = itemGlycemicLoad(item.id, item);
  const drink = item.tags.includes('drink') || /coffee|espresso|latte|water|juice|soda|smoothie/.test(id);
  if (drink || item.tags.some((tag) => tag === 'meal' || tag === 'food') || (item.effects?.stats?.['need.food'] ?? 0) > 0) {
    recordMeal(game, who, prof, drink ? 'drink' : item.tags.includes('meal') ? 'meal' : 'snack');
  }
  if (Object.values(prof).some((v) => v !== 0) || gi.carbsGrams > 0) {
    absorbNutrients(game, who, prof, {
      sugary: /pastry|cake|donut|chocolate|honey|sugar/.test(id),
      caffeinated: /coffee|espresso|latte/.test(id) || item.effects?.condition?.id === 'caffeinated',
      carbsGrams: gi.carbsGrams,
    });
  }
}

export function canEnter(game: Game, who: Id, place: Place): boolean {
  return place.public || owns(place, who);
}

/** Straight-line distance between two places, in km; 0.4 km within a district. */
export function distanceKm(game: Game, a: Place, b: Place): number {
  if (a.district === b.district) return a.id === b.id ? 0 : 0.4;
  const da = game.world.districts[a.district];
  const db = game.world.districts[b.district];
  if (!da || !db) return 2;
  return Math.hypot(da.x - db.x, da.y - db.y);
}

export const walkMinutes = (km: number) => round5(km * 13 + 3);
export const busMinutes = (km: number) => round5(9 + km * 3.5);
export const BUS_FARE = 2.8;

/** A way of getting from place to place. Register more with api.registry<TravelMode>('travel-modes'). */
export interface TravelMode {
  id: string;
  /** Short name for buttons: "Walk", "Bike", "Taxi". */
  label: string;
  /** Verb for the action label: "Cycle" -> "Cycle to Bean & Bloom". Defaults to label. */
  verb?: string;
  /** Sort order in menus; walking is 0. */
  order?: number;
  /** Out in the open: weather applies. */
  exposed?: boolean;
  minutes(km: number, game: Game, who: Id): number;
  /** false = not offered; a string = shown disabled with that reason. */
  available?(game: Game, who: Id, from: Place, to: Place, km: number): boolean | string;
  /** Charged when you set off. */
  cost?(game: Game, who: Id, km: number, minutes: number): number;
  /** Optional estimated energy cost (positive number) for display in travel options. */
  energyCost?(game: Game, who: Id, minutes: number): number;
  /** Effects while travelling, per step. */
  tick?(game: Game, who: Id, minutes: number): void;
  /** After arriving (move the vehicle along, roll for a fall...). */
  arrive?(game: Game, who: Id, from: Place, to: Place, km: number): void;
}

/** The `data` of a travel action variant. */
export interface TravelData {
  to: Id;
  mode: string;
  label: string;
  km: number;
  minutes: number;
  cost: number;
  energy?: number;
  reason: string | null;
  closed: boolean;
  opening?: string;
}

/** Setting-free hook allowing mods (e.g. diplomacy treaties, scarcity, tariffs) to scale shop prices. */
export interface PriceModifier {
  id: Id;
  /** Multiplicative factor applied to item base price at `place` (1 = unchanged). */
  factor(game: Game, place: Id, item: ItemDef): number;
}

/** Effective shop price after all registered `price-modifiers` (clamped 0.4..2.5, rounded to cents). */
export function effectiveItemPrice(game: Game, place: Id, item: ItemDef): number {
  if (sandboxRulesOf(game).freeShopping) return 0;
  const base = item.price ?? 0;
  if (base <= 0) return 0;
  const mods = game.content.customRegistry<PriceModifier>('price-modifiers')?.all() ?? [];
  let mult = 1;
  for (const m of mods) {
    const f = m.factor(game, place, item);
    if (Number.isFinite(f) && f > 0) mult *= f;
  }
  const clamped = Math.max(0.4, Math.min(2.5, mult));
  return Math.round(base * clamped * 100) / 100;
}

/** Setting-free hook allowing mods (e.g. `@lifesim/mod-industry`) to track real shop stockrooms & shelves. */
export interface ShopStockHook {
  id: Id;
  /** Current available units of `item` at `place`, or `null` when untracked / unlimited. */
  stockOf(game: Game, place: Id, item: ItemDef): number | null;
  /** Non-null message if purchase is blocked (e.g. strict mode out-of-stock). */
  blockReason?(game: Game, place: Id, item: ItemDef): string | null;
  /** Invoked after a purchase (`delta < 0`) or player sale (`delta > 0`). */
  onTrade?(game: Game, place: Id, item: Id, delta: number): void;
}

/** Lowest tracked available stock across registered `shop-stock` hooks, or `null` if unlimited. */
export function shopStockOf(game: Game, place: Id, item: ItemDef): number | null {
  const hooks = game.content.customRegistry<ShopStockHook>('shop-stock')?.all() ?? [];
  let min: number | null = null;
  for (const h of hooks) {
    const n = h.stockOf(game, place, item);
    if (typeof n === 'number' && Number.isFinite(n)) min = min === null ? n : Math.min(min, n);
  }
  return min;
}

/** First non-null block reason from registered `shop-stock` hooks (e.g. strict out-of-stock). */
export function shopStockBlock(game: Game, place: Id, item: ItemDef): string | null {
  const hooks = game.content.customRegistry<ShopStockHook>('shop-stock')?.all() ?? [];
  for (const h of hooks) {
    const reason = h.blockReason?.(game, place, item);
    if (reason) return reason;
  }
  return null;
}

/** Notify registered `shop-stock` hooks after a purchase (`delta < 0`) or sale (`delta > 0`). */
export function notifyShopTrade(game: Game, place: Id, item: Id, delta: number): void {
  const hooks = game.content.customRegistry<ShopStockHook>('shop-stock')?.all() ?? [];
  for (const h of hooks) h.onTrade?.(game, place, item, delta);
}

/** What a bought thing counts as in the ledger: a drink at a bar, food, or shopping. */
export function spendCategory(item: ItemDef): string {
  if (item.tags.includes('sold:bar')) return 'drink';
  if (item.tags.includes('food') || item.tags.includes('groceries') || item.tags.includes('served')) return 'food';
  return 'shopping';
}

export const round5 = (m: number) => Math.max(5, Math.round(m / 5) * 5);

/** Where a routine puts someone at time t (null = nowhere in particular: home). Same as the engine's routineAt. */
export const routineSpot = (c: Character, t: number) => routineAt(c, t);

// ---- the mod ----------------------------------------------------------------------------------

/** Cook a meal from a classic bag of groceries (fallback when no specific ingredients are stocked); returns the roll. */

function cook(g: Game, who: Id): number {
  const skill = g.stat(who, 'skill.cooking');
  const roll = g.rng.next() * 40 + skill;
  const me = g.char(who);
  const pantryId = me.homeId && me.location === me.homeId ? homeContainerId(me.homeId, 'pantry') : undefined;
  if (pantryId && containerItemCount(g, pantryId, 'groceries') > 0) {
    g.emit('storage.adjust', { container: pantryId, item: 'groceries', delta: -1 });
  } else {
    g.give(who, 'groceries', -1);
  }
  g.addStats(who, { 'need.food': 55, 'need.fun': roll > 50 ? 8 : 3, 'skill.cooking': Math.max(0.5, 3 - skill / 40) });
  if (roll > 45) g.addCondition(who, 'full', 4);
  return roll;
}
function shower(g: Game, who: Id): void {
  g.addStats(who, { 'need.hygiene': 100, 'need.fun': 2 });
}
/** The start of the usual evening: dinner if there's food, a shower if needed (T-1203). */
function evening(ctx: ActionCtx): void {
  const g = ctx.game;
  const me = ctx.actor.id;
  const did: string[] = [];
  const kitchen = ctx.place.tags.includes('kitchen') && !broken(ctx, 'kitchen') && !waterStops(g, 'core-life.cook', ctx.place.id);
  const eveningPlan = kitchen && g.stat(me, 'need.food') < 75 ? planSmartAutoCook(g, me) : null;
  if (eveningPlan) {
    if (eveningPlan.recipe) {
      executeCookRecipe(g, me, eveningPlan.recipe, undefined, eveningPlan.kind === 'freestyle' ? 'freestyle' : 'auto', { skipAdvance: true });
    } else {
      cook(g, me);
    }
    did.push('cook');
  } else if (g.stat(me, 'need.food') < 60) {
    const food = Object.keys(ctx.actor.inventory)
      .map((id) => g.content.items.get(id))
      .find((it): it is ItemDef => !!it && it.tags.includes('food') && (kitchen || it.tags.includes('snack')));
    if (food) {
      g.give(me, food.id, -1);
      consume(g, me, food);
      did.push('eat');
    }
  }
  if (
    ctx.place.tags.includes('shower') &&
    !broken(ctx, 'shower') &&
    !waterStops(g, 'core-life.shower', ctx.place.id) &&
    g.stat(me, 'need.hygiene') < 60
  ) {
    shower(g, me);
    useWater(g, ctx.place.id, 12);
    did.push('shower');
  }
  // Through the line contexts (T-1803): a setting can add its own evenings.
  g.narrate(say(g, `core-life.evening.${did.join('-') || 'rest'}`, {}, { who: me, at: ctx.place.id }));
}

/** The open-ended wait's longest stretch, and when the usual evening ends (T-1203). */
export const WAIT_UNTIL_MAX = 3 * 60;
const EVENING_END = 22 * 60 + 30;

/** Needs in words (T-1202), from best to worst: 80+, 55+, 35+, 15+, below. */
const NEED_WORDS: Record<NeedId, [string, string, string, string, string]> = {
  'need.food': ['full', 'fed', 'peckish', 'hungry', 'starving'],
  'need.energy': ['rested', 'awake', 'tired', 'very tired', 'exhausted'],
  'need.hygiene': ['fresh', 'clean enough', 'a bit grubby', 'grimy', 'filthy'],
  'need.fun': ['cheerful', 'fine', 'bored', 'very bored', 'miserable'],
  'need.social': ['connected', 'fine', 'a bit lonely', 'lonely', 'cut off'],
};
export function needWord(need: NeedId, v: number): string {
  const w = NEED_WORDS[need];
  return v >= 80 ? w[0] : v >= 55 ? w[1] : v >= 35 ? w[2] : v >= 15 ? w[3] : w[4];
}

/** How pressing a need is, 0..1: nothing above `at`, rising to 1 at zero (menus put the fix under "Now", T-1201). */
export function pressing(game: Game, who: Id, need: string, at: number): number {
  const v = game.stat(who, need);
  return v < at ? (at - v) / at : 0;
}

export const coreLife: ModDefinition = {
  id: 'core-life',
  name: 'Core Life',
  version: '0.3.5',
  description: 'Needs, mood, money, eating, sleeping, hygiene, shopping, travel and daily routines.',
  migrations: [
    {
      to: '0.2.0',
      describe: 'travel became a registry of ways to get around (walk, bus, and whatever other mods add)',
      // 0.1 saved the same data 0.2 does; only the travel options (never saved) changed. Kept as a documented step
      // so the version history is explicit.
      run() {},
    },
    {
      to: '0.3.0',
      describe:
        'residents have needs, money and mood now; in older saves they start rested, fed and with no savings until the setting gives them some',
      // Additive: residents' needs start at the stat defaults, and a setting mod adds budgets in its own migration.
      run() {},
    },
    {
      to: '0.3.1',
      describe: 'merged species: Anthro Draconic characters are Dragonkin now and keep their green scales',
      run(world) {
        for (const c of Object.values(world.characters)) mergeSpeciesLook(c.flags?.visualLook as Record<string, unknown> | undefined);
      },
    },
    {
      to: '0.3.2',
      describe: 'the town is laid out half as large again, with room for real roads; what was outdoors moves with it',
      run(world) {
        const spread = (p: { x?: number; z?: number }) => {
          if (p.x !== undefined) p.x *= TOWN_GROWTH;
          if (p.z !== undefined) p.z *= TOWN_GROWTH;
        };
        const you = world.flags.worldPosition as unknown as WorldPosition | null | undefined;
        if (you?.room === null) spread(you);
        for (const g of Object.values((world.flags.groundItems as unknown as Record<string, GroundItem> | undefined) ?? {}))
          if (g.room === null) spread(g);
      },
    },
    {
      to: '0.3.3',
      describe: 'optional 2D chibi designs are saved per character. Existing characters keep their look',
      // Absence is the legacy setting. Never assign a design based on a camera or a pack.
      run() {},
    },
    { to: '0.3.4', describe: 'optional regular 2D designs leave existing appearances alone', run() {} },
    { to: '0.3.5', describe: 'optional world scale traditions leave existing worlds and saves unchanged', run() {} },
  ],
  setup(api) {
    api.worldOption({
      id: 'core-life.difficulty',
      label: 'Difficulty',
      type: 'select',
      default: 'normal',
      description: 'Easy: more starting money, needs wear down slower. Hard: half the money, needs wear down faster.',
      options: [
        { value: 'easy', label: 'Easy' },
        { value: 'normal', label: 'Normal' },
        { value: 'hard', label: 'Hard' },
      ],
    });
    api.defineRegistry<ImpressionDef>('impressions').add(HYGIENE_IMPRESSION);
    api.registry<ImpressionDef>('impressions').add({
      id: 'equipment',
      apply(game, who, context) {
        let sum = 0;
        for (const d of ownedEquipment(game, who)) sum += d.effects?.impressionBonus?.[context] ?? 0;
        return sum;
      },
    });
    api.defineRegistry<BackgroundDef>('backgrounds');
    const furnitureParts = api.defineRegistry<FurniturePartDef>('furniture-parts');
    for (const def of FURNITURE_PARTS) furnitureParts.add(def);
    const furnitureMaterials = api.defineRegistry<FurnitureMaterialDef>('furniture-materials');
    for (const def of FURNITURE_MATERIALS) furnitureMaterials.add(def);
    const roomTemplates = api.defineRegistry<RoomTemplate>('room-templates');
    for (const t of ROOM_STARTERS) roomTemplates.add(t);
    const furnitureStarters = api.defineRegistry<FurnitureStarterDef>('furniture-starters');
    for (const def of FURNITURE_STARTERS) furnitureStarters.add(def);
    api.defineRegistry<EquipmentDef>('equipment');
    api.defineRegistry<ShopDef>('shops');
    api.defineRegistry<ShoppingPresetDef>('shopping-presets');
    api.defineRegistry<CharacterPresetDef>('character-presets');
    api.defineRegistry<import('@lifesim/engine').CurrencyDef>('currencies');
    api.defineRegistry<import('@lifesim/engine').LoreEntry>('lore');
    api.defineRegistry<PriceModifier>('price-modifiers');
    api.defineRegistry<ShopStockHook>('shop-stock');
    api.defineRegistry<import('@lifesim/engine').WorldRulesDef>('world-rules');
    api.event<{ entry: import('@lifesim/engine').LoreEntry }>({
      id: 'lore.add',
      reduce(world, d) {
        const prev = ((world.flags.lore as unknown as import('@lifesim/engine').LoreEntry[] | undefined) ?? []).filter((l) => l.id !== d.entry.id);
        prev.unshift(structuredClone({ ...d.entry, t: d.entry.t ?? world.time }));
        world.flags.lore = prev.slice(0, 80) as unknown as Json;
      },
      describe: (d) => `Lore recorded: ${d.entry.title}`,
    });
    registerCoreEquipment(api);
    registerCorePocketDevices(api);

    api.event<{ who: Id; bio: string }>({
      id: 'character.bio.set',
      reduce(world, d) {
        world.characters[d.who]!.bio = d.bio;
      },
    });
    api.defineRegistry<import('@lifesim/engine').LayoutPreset>('layout-presets');
    api.event<{ who: Id; appearance: Record<string, string> }>({
      id: 'appearance.set',
      reduce(world, d) {
        const c = world.characters[d.who]!;
        c.flags.appearance = { ...d.appearance };
        c.descriptor = appearanceDescriptor(d.appearance);
      },
      describe: (d) => `${d.who} changed their look.`,
    });
    // Looks a character creator can offer (UIs read this registry; they can't import mods).
    const looks = api.defineRegistry<AppearanceDef>('appearance');
    looks.add({ id: 'hair', label: 'Hair', options: APPEARANCE.hair.map(({ value, label }) => ({ value, label })) });
    looks.add({ id: 'look', label: 'Something people notice', options: APPEARANCE.look.map(({ value, label }) => ({ value, label })) });
    for (const n of NEEDS)
      api.stat({
        id: n.id,
        label: n.label,
        description: n.description,
        kind: 'need',
        min: 0,
        max: 100,
        initial: 75,
        format: 'percent',
        describe: (v) => needWord(n.id, v),
      });
    api.stat({ id: MONEY, label: 'Money', kind: 'resource', initial: 0, format: 'money' });
    api.stat({
      id: 'skill.cooking',
      label: 'Cooking',
      kind: 'skill',
      skill: { category: 'Everyday life' },
      min: 0,
      max: 100,
      initial: 0,
      format: 'level',
    });
    api.stat({
      id: 'skill.fitness',
      label: 'Fitness',
      kind: 'skill',
      skill: { category: 'Movement' },
      min: 0,
      max: 100,
      initial: 0,
      format: 'level',
    });
    api.derived({ id: MOOD, label: 'Mood', format: 'percent', compute: computeMood, describe: moodWord });

    registerCharacterStates(api);
    registerCookingSystem(api);
    registerRoomSystem(api);
    registerStreet(api);
    registerBetweenPlayers(api);
    registerAir(api);
    registerWater(api);
    registerStrength(api);
    registerGrips(api);
    registerPhysicsRules(api);
    registerThings(api);
    registerHands(api);
    registerSmallThings(api);
    registerWet(api);
    registerSeasons(api);
    registerWarmth(api);
    registerLiquids(api);
    registerBreakables(api);
    registerSlippery(api);
    registerKnocks(api);
    registerDiving(api);
    registerBreathing(api);
    registerTradeGoods(api);
    registerFigureTypes(api);
    registerChibis(api);
    registerCharacterDesigns(api);
    registerScaleTraditions(api);
    registerCastStyles(api);
    registerSandboxRules(api);
    registerBoats(api);
    registerAircraft(api);
    registerLiving(api);
    registerTownsfolk(api);
    registerFoodHealthSystem(api);
    registerChronicHealthSystem(api);
    registerMicroNeeds(api);
    registerClinicalHealthSystem(api);
    registerMedicalSimSystem(api);
    registerMindBodyIdentitySystem(api);
    registerNpcPhysiologySystem(api);
    registerWorldCalendarSystem(api);
    registerStoryDirectorSystem(api);
    registerBodyConditioningSystem(api);
    registerBodyHairSystem(api);
    registerBodySchemaSystem(api);
    registerBiologyProfileSystem(api);
    registerSensoryPerceptionSystem(api);
    registerSkillTreeSystem(api);
    registerTrainingSystem(api);
    registerExerciseSystem(api);
    registerNavigationSystem(api);
    registerAges(api);
    registerLandmarks(api);
    registerTownLife(api);
    registerWorldVerbs(api);
    registerWorldAtlas(api);
    registerTerrainDeltas(api);
    registerBroken(api);
    registerMaterials(api);
    registerMpPolicy(api);
    registerStructureDamage(api);
    registerProcesses(api);
    registerWorkstations(api);
    registerDeckVehicles(api);
    registerJobRoles(api);
    registerLiveInteractions(api);
    registerKitchenLive(api);
    registerTabletopLive(api);
    registerHomeLive(api);
    registerWorkLive(api);
    registerMains(api);
    registerGas(api);
    registerTaps(api);
    registerClimate(api);
    registerCharge(api);

    // ---- Physical carry, pockets, and modular storage events ----
    api.condition({
      id: COLD_SLEEP,
      label: 'In cold sleep',
      description: 'Hardly a heartbeat to the minute. You don’t get hungry, tired or lonely.',
      tone: 'neutral',
      category: 'physical',
      drains: Object.fromEntries(NEEDS.map((n) => [n.id, 0])),
      remedyHint: 'You wake when the ship gets there.',
    });
    api.condition({
      id: 'encumbered',
      label: 'Weighed Down',
      description: 'Your pockets and hands are overloaded — walking and biking drain extra energy.',
      tone: 'bad',
      category: 'physical',
      mood: -3,
      drains: { 'need.energy': 1.15 },
      remedyHint: 'Stash spare items in your Home Closet, Pantry, Stash, or a parked vehicle trunk (Me → Carry & Storage).',
      remedyTags: ['need.energy'],
    });

    api.event<{ container: string; item: Id; delta: number }>({
      id: 'storage.adjust',
      reduce(world, d) {
        const all = { ...((world.flags.containers as Record<string, Record<string, number>> | undefined) ?? {}) };
        const bucket = { ...(all[d.container] ?? {}) };
        const next = (bucket[d.item] ?? 0) + d.delta;
        if (next <= 0) delete bucket[d.item];
        else bucket[d.item] = next;
        if (Object.keys(bucket).length) all[d.container] = bucket;
        else delete all[d.container];
        world.flags.containers = all;
      },
      describe: () => null,
    });

    api.event<{ who: Id; from: string; to: string; item: Id; qty: number }>({
      id: 'storage.transfer',
      reduce(world, d) {
        const take = (cid: string) => {
          if (cid === 'person') {
            const c = world.characters[d.who];
            if (!c) return;
            const n = (c.inventory[d.item] ?? 0) - d.qty;
            if (n <= 0) delete c.inventory[d.item];
            else c.inventory[d.item] = n;
          } else {
            const all = { ...((world.flags.containers as Record<string, Record<string, number>> | undefined) ?? {}) };
            const bucket = { ...(all[cid] ?? {}) };
            const n = (bucket[d.item] ?? 0) - d.qty;
            if (n <= 0) delete bucket[d.item];
            else bucket[d.item] = n;
            if (Object.keys(bucket).length) all[cid] = bucket;
            else delete all[cid];
            world.flags.containers = all;
          }
        };
        const put = (cid: string) => {
          if (cid === 'person') {
            const c = world.characters[d.who];
            if (!c) return;
            c.inventory[d.item] = (c.inventory[d.item] ?? 0) + d.qty;
          } else {
            const all = { ...((world.flags.containers as Record<string, Record<string, number>> | undefined) ?? {}) };
            const bucket = { ...(all[cid] ?? {}) };
            bucket[d.item] = (bucket[d.item] ?? 0) + d.qty;
            all[cid] = bucket;
            world.flags.containers = all;
          }
        };
        take(d.from);
        put(d.to);
      },
      describe: () => null,
    });

    api.on('flag.set', (ev, game) => {
      const { who, key } = ev.data as { who?: Id; key: string };
      if (who && key === 'visualLook') suspendMissingTract(game, who);
    });

    api.on('item.add', (ev, game) => {
      const who = (ev.data as { who?: Id } | undefined)?.who;
      if (who && who === game.world.playerId) syncEncumbrance(game, who);
    });

    // ---- systems ----

    api.system({
      id: 'core-life.need-warnings',
      each: 'player',
      every: 60,
      run(game) {
        const p = game.player;
        const warned = (p.flags.needWarned as Record<string, number> | undefined) ?? {};
        const next = { ...warned };
        for (const n of NEEDS) {
          const v = game.stat(p.id, n.id);
          const level = v < 10 ? 2 : v < 25 ? 1 : 0;
          const before = warned[n.id] ?? 0;
          if (level > before)
            game.narrate(
              say(
                game,
                `core-life.${n.id === 'need.food' && runsOnCharge(game, p.id) ? 'need.charge' : n.id}.${level === 2 ? 'critical' : 'warn'}`,
                {},
                { who: p.id },
              ),
              level === 2 ? 'bad' : 'warn',
            );
          next[n.id] = level;
        }
        if (JSON.stringify(next) !== JSON.stringify(warned)) game.setFlag(p.id, 'needWarned', next);
      },
    });

    api.system({
      id: 'core-life.routines',
      run(game) {
        const players = game.players().map((id) => game.char(id));
        // Comings and goings where a player is (T-903): in the weather, the hour and the place.
        const notice = (player: Character, c: Character, at: Id, how: 'leaves' | 'arrives') => {
          if (player.activity && ['core-life.sleep', 'core-life.travel'].includes(player.activity.action)) return;
          game.narrate(say(game, `core-life.${how}`, game.vars(c.id), { who: c.id, at }), 'info', at, {
            tag: how === 'leaves' ? 'departure' : 'arrival',
            who: [c.id],
          });
          // Someone you know walks in: a "wait until something happens" ends (T-1203). Strangers come and go.
          if (how === 'arrives' && game.world.relations[player.id]?.[c.id]?.flags.knowsName)
            game.interrupt(`${game.displayName(player.id, c.id)} arrives.`);
        };
        moveResidents(game, (c, from, to, how) => {
          const at = how === 'leaves' ? from : to;
          for (const p of players) if (p.location === at) game.as(p.id, () => notice(p, c, at, how));
        });
      },
    });

    registerLives(api);
    // Each player has their own (see seats.ts).
    api.personal(
      'worldPosition',
      'currentSpot',
      'currentRoom',
      'ledger',
      'calendarAttended',
      'defaultPocketDevice',
      'dialogue.customPresets',
      'artStyle',
      'styleOverride',
    );
    registerLedger(api);

    // Context for written lines (T-903): time of day and the place's tags; other mods add more.
    const contexts = api.defineRegistry<LineContextDef>('line-contexts');
    const guards = api.defineRegistry<LineGuard>('line-guards');
    for (const g of LINE_GUARDS) guards.add(g);
    api.defineRegistry<VoiceSheet>('voices');
    api.defineRegistry<ChatTopicDef>('chat-topics');
    // Need warnings (T-1002): several ways to say each, so a week of hunger doesn't read the same.
    api.text('core-life.need.food.warn', [
      NEEDS.find((n) => n.id === 'need.food')!.warn,
      ...[
        "You're getting hungry.",
        'You could do with something to eat.',
        'Your mind keeps drifting to food.',
        'Lunch, or dinner, or anything, would be good about now.',
      ],
    ]);
    api.text('core-life.need.food.critical', [
      NEEDS.find((n) => n.id === 'need.food')!.critical,
      ...[
        'Hunger is all you can think about.',
        'You feel light-headed. You need to eat.',
        'Your hands are shaky. Eat something, soon.',
        "You're running on empty.",
      ],
    ]);
    api.text('core-life.need.charge.warn', [
      'Your charge is getting low.',
      'A small amber light comes on at the edge of what you can see.',
      'You catch yourself looking for sockets.',
      'You turn off two thoughts you weren’t using.',
    ]);
    api.text('core-life.need.charge.critical', [
      'You are nearly flat. Everything takes a moment longer than it should.',
      'Red light. You need to plug in, and soon.',
      'Your hands have gone to half speed to save the rest of you.',
      'You are running on the last of it.',
    ]);
    api.text('core-life.need.energy.warn', [
      NEEDS.find((n) => n.id === 'need.energy')!.warn,
      ...['A yawn sneaks up on you.', 'You could do with a rest.', 'Your eyelids feel heavy.', "You're running low on energy."],
    ]);
    api.text('core-life.need.energy.critical', [
      NEEDS.find((n) => n.id === 'need.energy')!.critical,
      ...[
        'You can barely keep your eyes open.',
        "You're dead on your feet.",
        'Everything is slow and foggy. You need sleep.',
        'You are exhausted, bone-deep.',
      ],
    ]);
    api.text('core-life.need.hygiene.warn', [
      NEEDS.find((n) => n.id === 'need.hygiene')!.warn,
      ...['You feel a bit grubby.', 'A shower would be nice about now.', 'You catch a whiff of yourself. Hm.', "You're not exactly fresh."],
    ]);
    api.text('core-life.need.hygiene.critical', [
      NEEDS.find((n) => n.id === 'need.hygiene')!.critical,
      ...[
        'You really, really need a wash.',
        'Someone wrinkles their nose near you. Fair enough.',
        'You feel grimy all over.',
        "It's been too long since a shower.",
      ],
    ]);
    api.text('core-life.need.fun.warn', [
      NEEDS.find((n) => n.id === 'need.fun')!.warn,
      ...['Everything feels a bit samey.', 'You could do with something fun.', "You're restless.", 'The day drags.'],
    ]);
    api.text('core-life.need.fun.critical', [
      NEEDS.find((n) => n.id === 'need.fun')!.critical,
      ...[
        "You can't remember the last time you enjoyed anything.",
        'Life feels flat and grey.',
        'You badly need something to look forward to.',
        "Nothing seems fun any more. That's a warning sign.",
      ],
    ]);
    api.text('core-life.need.social.warn', [
      NEEDS.find((n) => n.id === 'need.social')!.warn,
      ...[
        'You miss having someone to talk to.',
        "It's been quiet. Too quiet.",
        'You could do with some company.',
        'You check your phone for messages. Nothing.',
      ],
    ]);
    api.text('core-life.need.social.critical', [
      NEEDS.find((n) => n.id === 'need.social')!.critical,
      ...[
        'The loneliness is getting heavy.',
        "You'd give a lot for a real conversation.",
        'Days without real company are wearing you down.',
        'You feel very alone.',
      ],
    ]);
    for (const c of CORE_CONTEXTS) contexts.add(c);

    api.text('core-life.leaves', [
      '{Name} leaves.',
      '{Name} heads out.',
      '{Name} gathers {their} things and goes.',
      '{Name} checks the time and slips away.',
      '{Name} says a general goodbye to the room and goes.',
    ]);
    api.text('core-life.arrives', [
      '{Name} comes in.',
      '{Name} arrives.',
      '{Name} shows up.',
      '{Name} turns up and looks around for somewhere to be.',
      '{Name} wanders in.',
    ]);
    api.text('core-life.arrives.morning', [
      '{Name} arrives, still half asleep.',
      '{Name} comes in with the morning, yawning.',
      '{Name} shows up, clutching the start of the day like a cup of coffee.',
    ]);
    api.text('core-life.arrives.evening', [
      '{Name} arrives, shrugging off the day.',
      '{Name} comes in out of the evening, looking for company.',
      '{Name} turns up, done with work and glad of it.',
    ]);
    api.text('core-life.arrives.night', ['{Name} comes in late, out of the dark.', '{Name} turns up at this hour, looking wide awake.']);
    api.text('core-life.leaves.evening', ['{Name} heads home for the night.', '{Name} calls it a day and goes.', '{Name} leaves, yawning.']);
    api.text('core-life.leaves.night', ['{Name} slips out into the night.', '{Name} finally goes home to bed.']);
    api.text('core-life.arrives.bar', ['{Name} pushes through the door and waves at someone.', '{Name} comes in and heads straight for the bar.']);
    api.text('core-life.arrives.park', ['{Name} comes along the path.', '{Name} strolls into the park.']);
    api.text('core-life.leaves.park', ['{Name} heads off down the path.', '{Name} leaves the park by the far gate.']);

    // ---- words players use (T-1404): searching what you can do, and a need's "ways to fix it" ----
    const WORDS: Record<string, string[]> = {
      eat: ['eat', 'cook', 'meal', 'food', 'order', 'sandwich', 'noodles', 'pastry', 'snack'],
      hungry: ['eat', 'cook', 'meal', 'food', 'order'],
      food: ['eat', 'cook', 'meal', 'food', 'groceries', 'order'],
      starving: ['eat', 'cook', 'meal', 'food'],
      peckish: ['eat', 'snack', 'pastry'],
      dinner: ['cook', 'eat', 'meal'],
      lunch: ['eat', 'cook', 'meal', 'sandwich'],
      breakfast: ['eat', 'pastry', 'cook'],
      sleep: ['sleep', 'nap', 'bed'],
      tired: ['sleep', 'nap', 'coffee'],
      energy: ['sleep', 'nap', 'coffee'],
      exhausted: ['sleep', 'nap'],
      rest: ['nap', 'sleep', 'evening'],
      bed: ['sleep'],
      wash: ['shower', 'wash'],
      shower: ['shower'],
      bath: ['shower'],
      clean: ['shower', 'tidy', 'laundry'],
      hygiene: ['shower', 'wash'],
      grubby: ['shower', 'wash'],
      grimy: ['shower', 'wash'],
      filthy: ['shower', 'wash'],
      tv: ['tv'],
      telly: ['tv'],
      television: ['tv'],
      watch: ['tv', 'watch'],
      fun: ['tv', 'game', 'play', 'walk', 'drink', 'evening'],
      bored: ['tv', 'game', 'play', 'walk', 'drink'],
      miserable: ['tv', 'walk', 'talk', 'evening'],
      stroll: ['walk'],
      social: ['talk', 'chat', 'text', 'call', 'hang'],
      lonely: ['talk', 'chat', 'text', 'call', 'hang'],
      talk: ['talk', 'chat', 'small'],
      chat: ['talk', 'chat', 'small'],
      speak: ['talk'],
      hello: ['introduce'],
      hi: ['introduce'],
      meet: ['introduce'],
      work: ['shift', 'work', 'apply'],
      job: ['apply', 'job', 'shift'],
      study: ['study', 'class', 'learn'],
      read: ['study', 'read', 'book'],
      learn: ['study', 'class', 'learn'],
      relax: ['tv', 'evening', 'walk'],
      home: ['flat', 'home', 'cottage'],
      save: ['savings'],
      shop: ['buy', 'groceries', 'shop'],
      buy: ['buy', 'order'],
    };
    for (const [word, means] of Object.entries(WORDS)) api.words(word, means);

    // ---- actions ----

    api.action({
      id: 'core-life.wait',
      label: 'Wait',
      category: 'Time',
      variants: () => [
        // Labels never repeat the duration: every UI shows it next to them (T-1402).
        { key: '15', label: 'Wait a little' },
        { key: '60', label: 'Wait a while' },
        { key: 'until', label: 'Wait until something happens' },
      ],
      minutes: (ctx) => (ctx.variant?.key === 'until' ? WAIT_UNTIL_MAX : Number(ctx.variant?.key ?? 15)),
      // Only the open-ended wait stops early (someone you know arrives or comes over, a scene starts, a text).
      interruptible: (ctx) => ctx.variant?.key === 'until',
      urgency: (ctx) => (ctx.variant?.key === 'until' ? -1 : 0),
      perform(ctx) {
        if (ctx.variant?.key === 'until' && ctx.world.time - (ctx.actor.flags.waitFrom as number) >= WAIT_UNTIL_MAX)
          ctx.game.narrate(say(ctx.game, 'core-life.wait.nothing', {}, { who: ctx.actor.id, at: ctx.place.id }));
      },
      start(ctx) {
        if (ctx.variant?.key === 'until') ctx.game.setFlag(ctx.actor.id, 'waitFrom', ctx.world.time);
      },
    });
    api.text('core-life.wait.nothing', [
      'Three hours, and nothing much happens.',
      'You wait. Nothing happens, at length.',
      'The hours slide by without anything to show for them.',
      'Nothing comes of the wait but a stiff neck.',
      'Time passes. Nobody turns up.',
      'You watch the light change on the wall, and that is all that happens.',
      'Nobody comes, nothing calls. You let the time go.',
      'You count the cracks in the ceiling, then lose count.',
      'A long, empty stretch. You almost enjoy it.',
      'The clock does all the work. You just watch it.',
    ]);
    api.text('core-life.wait.nothing.night', [
      'The night goes by outside the window. Nothing comes of it.',
      'Hours of dark and quiet. Nobody turns up.',
      'You sit up with the night, and it has nothing to say.',
    ]);
    api.text('core-life.wait.nothing.home', [
      'The flat stays quiet. Even the radiator has nothing to say.',
      'Nobody knocks, nobody calls. Just you and the walls.',
      'You drift from room to room for a while. The flat has nothing new to show you.',
    ]);
    api.text('core-life.wait.nothing.cafe', [
      'Cups come and go, none of them yours. Nobody you know walks in.',
      'Strangers drift in and out. Nobody you know.',
      'You sit a long while at the table. The door opens for everyone but your people.',
    ]);

    api.action({
      id: 'core-life.sleep',
      benefits: (ctx) => ({ 'need.energy': (Number(ctx.variant?.data ?? 60) * 16.2) / 60 }),
      label: 'Sleep',
      category: 'Needs',
      visible: (ctx) => ctx.place.tags.includes('bed') && owns(ctx.place, ctx.actor.id),
      variants: (ctx) => {
        const e = ctx.game.stat(ctx.actor.id, 'need.energy');
        const toFull = Math.min(10 * 60, Math.max(60, Math.ceil((((100 - e) / 12) * 60) / 15) * 15));
        return [
          { key: 'nap', label: 'Take a nap', data: 60 },
          { key: 'full', label: 'Sleep until rested', data: toFull },
        ];
      },
      available: (ctx) => (ctx.game.stat(ctx.actor.id, 'need.energy') > 85 ? "You're not tired." : true),
      // Tired, or bedtime: a full night first; a nap when it's only the afternoon slump.
      urgency(ctx) {
        const tired = pressing(ctx.game, ctx.actor.id, 'need.energy', 35);
        const h = minuteOfDay(ctx.world.time) / 60;
        const late = h >= 22.5 || h < 5 ? 0.6 : 0;
        // Not tired and not bedtime (just woken up): never offered first (T-1402).
        if (!tired && !late) return -1;
        return ctx.variant?.key === 'full' ? Math.max(tired, late) : late ? 0 : tired * 0.8;
      },
      minutes: (ctx) => Number(ctx.variant?.data ?? 60),
      tick(ctx, m) {
        // Offsets the waking decay: net energy +12/h, food and hygiene drain slower, fun and social pause.
        ctx.game.addStats(ctx.actor.id, {
          'need.energy': (16.2 * m) / 60,
          'need.food': (2.5 * m) / 60,
          'need.hygiene': (1 * m) / 60,
          'need.fun': (3 * m) / 60,
          'need.social': (1.6 * m) / 60,
        });
        const ins = chronicHealthOf(ctx.game, ctx.actor.id).insomnia;
        if (!ctx.game.char(ctx.actor.id).flags.sleepDisrupted && ((ins?.flare ?? 0) >= 55 || ctx.game.hasCondition(ctx.actor.id, 'insomnia-wired'))) {
          ctx.game.setFlag(ctx.actor.id, 'sleepDisrupted', true);
        }
      },
      perform(ctx) {
        const bedTarget = preferredSpotForAction(ctx.place, 'core-life.sleep');
        if (bedTarget) enterSpot(ctx.game, ctx.place.id, bedTarget.room.id, bedTarget.spot.id);
        const slept = Number(ctx.variant?.data ?? 60);
        const g = ctx.game;
        const who = ctx.actor.id;
        const vNow = vitalsOf(g, who);
        const chronic = { ...chronicHealthOf(g, who) };
        const insomniaFlaring = (chronic.insomnia?.flare ?? 0) >= 55 || g.hasCondition(who, 'insomnia-wired') || !!g.char(who).flags.sleepDisrupted;
        if (g.char(who).flags.sleepDisrupted) g.setFlag(who, 'sleepDisrupted', false);

        if (slept >= 6 * 60) {
          recordSleepSession(g, who, slept / 60);
          // Overnight recovery clears muscle soreness, resets cortisol, boosts immunity, and eases chronic flares
          if (g.hasCondition(who, 'muscle-soreness')) g.removeCondition(who, 'muscle-soreness');
          recoverBodyZones(g, who, insomniaFlaring ? 35 : 65);
          const melBoost = vNow.hormones.melatonin >= 55 ? 6 : 0;
          const cortisolDrop = insomniaFlaring ? 6 : 16 + melBoost;
          g.emit('vitals.update', {
            who,
            vitals: {
              ...vNow,
              hormones: {
                ...vNow.hormones,
                cortisol: Math.max(0, Math.round(vNow.hormones.cortisol - cortisolDrop)),
                immunity: Math.min(100, Math.round(vNow.hormones.immunity + (insomniaFlaring ? 2 : 6))),
              },
            } as unknown as Json,
          });
          let cChanged = false;
          for (const [cid, st] of Object.entries(chronic)) {
            if (st && st.flare > 0) {
              const drop = cid === 'insomnia' ? 14 : 18;
              chronic[cid] = { ...st, flare: Math.max(0, Math.round(st.flare - drop)) };
              cChanged = true;
            }
          }
          if (cChanged) g.emit('chronic.update', { who, map: chronic as unknown as Json });

          if (insomniaFlaring) {
            g.addStats(who, { 'need.energy': -12 });
            g.narrate('Restless, broken sleep — insomnia kept your mind buzzing. Evening melatonin or a calm wind-down would help.', 'warn');
            return;
          }
          g.addCondition(who, 'well-rested', 10);
        }
        // B-007: the waking line depends on when you wake ("Morning light" at 21:00 read wrong).
        const key = slept >= 6 * 60 ? 'core-life.slept' : 'core-life.napped';
        const timed = `${key}.${partOfDay(g.world.time)}`;
        g.narrate(g.text(g.content.texts.has(timed) ? timed : key));
      },
    });
    api.text('core-life.slept', [
      'You wake up rested.',
      'You sleep deeply and wake feeling like a person again.',
      'You sleep well and wake clear-headed.',
      'A long, dreamless sleep. You feel new.',
      'You wake rested, the bed warm and the room quiet.',
    ]);
    api.text('core-life.slept.morning', [
      'You wake up rested.',
      'You sleep deeply and wake feeling like a person again.',
      'Morning light finds you. You slept well.',
      'You wake before the alarm, rested for once.',
      'Birdsong and grey light. You slept well.',
    ]);
    api.text('core-life.slept.afternoon', [
      'You wake up rested, the day half gone.',
      'You sleep deeply and wake to afternoon light.',
      'You surface in the afternoon, rested and a little lost.',
      'An afternoon wake-up. Your body needed that.',
      'You wake to the sounds of the day going on without you.',
    ]);
    api.text('core-life.slept.evening', [
      'You wake up rested as the evening comes in.',
      'You sleep deeply and wake to the streetlights coming on.',
      'You wake as the evening settles, rested.',
      "It's evening. You slept well, if at an odd hour.",
      'You wake to dusk at the window, feeling much better.',
    ]);
    api.text('core-life.slept.night', [
      'You wake rested in the dark.',
      'You sleep deeply and wake in the middle of the night, wide awake.',
      'You wake in the small hours, oddly alert.',
      "It's still dark. You feel rested anyway.",
      "The house is silent. You slept well, and now you're awake.",
    ]);
    api.text('core-life.napped', [
      'You doze for a while.',
      'A short nap takes the edge off.',
      "You close your eyes for a minute. It's longer than a minute.",
      'A nap, a strange dream, and you feel a bit better.',
      'You drift off and wake with the pillow crease on your cheek.',
    ]);

    api.action({
      id: 'core-life.shower',
      benefits: () => ({ 'need.hygiene': 100 }),
      label: 'Take a shower',
      category: 'Needs',
      visible: (ctx) => ctx.place.tags.includes('shower') && (owns(ctx.place, ctx.actor.id) || ctx.place.tags.includes('public-shower')),
      available: (ctx) => broken(ctx, 'shower') ?? (ctx.game.stat(ctx.actor.id, 'need.hygiene') > 92 ? "You're already clean." : true),
      urgency: (ctx) => pressing(ctx.game, ctx.actor.id, 'need.hygiene', 40),
      minutes: 20,
      perform(ctx) {
        const bathTarget = preferredSpotForAction(ctx.place, 'core-life.shower');
        if (bathTarget) enterSpot(ctx.game, ctx.place.id, bathTarget.room.id, bathTarget.spot.id);
        shower(ctx.game, ctx.actor.id);
        ctx.game.narrate(ctx.game.text('core-life.showered'));
      },
    });
    api.text('core-life.showered', [
      'Hot water, then clean clothes. Much better.',
      'You stand under the shower longer than you need to.',
      "The water's hot for once. You feel human again.",
      'A quick shower, a clean towel. Better.',
      'You wash the day off and come out a new person.',
    ]);

    api.action({
      id: 'core-life.eat',
      benefits: (ctx) => ctx.game.content.items.get(ctx.variant!.key)?.effects?.stats,
      label: 'Eat',
      category: 'Needs',
      note: 'From your inventory',
      variants: (ctx) =>
        Object.keys(ctx.actor.inventory)
          .map((id) => ctx.game.content.items.get(id))
          .filter((it): it is ItemDef => !!it && it.tags.includes('food') && (!it.tags.includes('ingredient') || it.tags.includes('snack')))
          .map((it) => ({ key: it.id, label: `Eat ${it.label.toLowerCase()} (${ctx.actor.inventory[it.id]})` })),
      available(ctx) {
        const item = ctx.game.content.items.require(ctx.variant!.key);
        if (!item.tags.includes('snack') && !ctx.place.tags.includes('kitchen')) return 'Needs a kitchen.';
        if (!item.tags.includes('snack') && broken(ctx, 'kitchen')) return broken(ctx, 'kitchen')!;
        if (ctx.game.stat(ctx.actor.id, 'need.food') > 90) return "You're not hungry.";
        return true;
      },
      urgency: (ctx) => pressing(ctx.game, ctx.actor.id, 'need.food', 50),
      minutes: (ctx) => ctx.game.content.items.get(ctx.variant?.key ?? '')?.minutes ?? 10,
      perform(ctx) {
        const item = ctx.game.content.items.require(ctx.variant!.key);
        const fresh = freshnessOf(ctx.game, 'person', item.id);
        ctx.game.give(ctx.actor.id, item.id, -1);
        if (fresh.state === 'spoiled') {
          triggerSpoiledFoodReaction(ctx.game, ctx.actor.id, item.label);
          return;
        }
        consume(ctx.game, ctx.actor.id, item);
        // Several ways to say it (T-1803): a week of the same snack doesn't read the same.
        ctx.game.narrate(say(ctx.game, 'core-life.eat.item', { item: item.label.toLowerCase() }, { who: ctx.actor.id, at: ctx.place.id }));
      },
    });

    api.action({
      id: 'core-life.cook',
      benefits: (ctx) => ({ 'need.food': planSmartAutoCook(ctx.game, ctx.actor.id)?.foodGain ?? 55 }),
      label: (ctx) => planSmartAutoCook(ctx.game, ctx.actor.id)?.label ?? 'Cook a meal',
      category: 'Needs',
      priority: 20,
      note: (ctx) => planSmartAutoCook(ctx.game, ctx.actor.id)?.note ?? 'Uses ingredients or groceries',
      description: 'Automatically picks and cooks the best meal from your ingredients or groceries, based on time of day and Cooking skill.',
      visible: (ctx) => ctx.place.tags.includes('kitchen') && owns(ctx.place, ctx.actor.id),
      available(ctx) {
        const brk = broken(ctx, 'kitchen');
        if (brk) return brk;
        if (planSmartAutoCook(ctx.game, ctx.actor.id)) return true;
        if (dirtyDishesAt(ctx.game, ctx.place.id) >= MAX_SINK_DISHES) return 'The kitchen sink is full — wash up first.';
        return 'You need ingredients or groceries.';
      },
      urgency: (ctx) => pressing(ctx.game, ctx.actor.id, 'need.food', 50),
      minutes: (ctx) => planSmartAutoCook(ctx.game, ctx.actor.id)?.minutes ?? 45,
      perform(ctx) {
        const g = ctx.game;
        const kTarget = preferredSpotForAction(ctx.place, 'core-life.cook');
        if (kTarget) enterSpot(g, ctx.place.id, kTarget.room.id, kTarget.spot.id);
        const plan = planSmartAutoCook(g, ctx.actor.id);
        if (plan?.recipe) {
          executeCookRecipe(g, ctx.actor.id, plan.recipe, undefined, plan.kind === 'freestyle' ? 'freestyle' : 'auto', {
            skipAdvance: true,
          });
          return;
        }
        const roll = cook(g, ctx.actor.id);
        g.narrate(g.text(roll > 70 ? 'core-life.cook.great' : roll > 35 ? 'core-life.cook.ok' : 'core-life.cook.bad'));
      },
    });
    api.text('core-life.cook.great', [
      'You cook something genuinely good. You eat slowly.',
      'It comes out better than you expected. You might be getting the hang of this.',
      'The kitchen smells wonderful. You even wash up after.',
      "A proper meal, cooked from scratch. You're proud of yourself.",
      "You nail it. You'd serve this to guests.",
    ]);
    api.text('core-life.cook.ok', [
      'You make a simple meal. It does the job.',
      'Pasta, again. Filling enough.',
      "Rice, vegetables, whatever's left. It works.",
      "Nothing fancy, but it's hot and it's food.",
      'A sandwich, upgraded. It counts as cooking.',
    ]);
    api.text('core-life.cook.bad', [
      'Slightly burnt, slightly raw. You eat it anyway.',
      'You set off the smoke alarm, but dinner is technically edible.',
      'Too much salt. Far too much salt. You eat it with lots of water.',
      'The pan wins this round. Dinner is mostly edible.',
      'It looked better in your head.',
    ]);

    // T-1203: the evening you'd have anyway, in one go: dinner if there's something to cook, a shower if you need
    // one, then feet up until 22:30. Stops early like a wait (someone you know turns up, a scene, a text).
    api.action({
      id: 'core-life.evening',
      label: 'Your usual evening (until 22:30)',
      category: 'Time',
      description: 'Dinner if there is food to cook, a shower if you need one, then some time to yourself.',
      visible: (ctx) => owns(ctx.place, ctx.actor.id) && ctx.place.tags.includes('bed'),
      available(ctx) {
        const h = minuteOfDay(ctx.world.time) / 60;
        if (h < 17) return 'Only in the evening (from 17:00).';
        if (h >= 21.75 || h < 5) return "It's nearly bedtime.";
        return true;
      },
      urgency: (ctx) => (minuteOfDay(ctx.world.time) >= 18 * 60 ? 0.2 : 0),
      minutes: (ctx) => Math.max(45, EVENING_END - minuteOfDay(ctx.world.time)),
      interruptible: true,
      tick(ctx, m) {
        // Dinner and a shower first, told after the evening's line in the feed (the activity has begun).
        if (ctx.world.time === ctx.actor.activity?.from) evening(ctx);
        const tv = ctx.place.tags.includes('tv') && !broken(ctx, 'tv');
        ctx.game.addStats(ctx.actor.id, { 'need.fun': ((tv ? 7 : 5) * m) / 60 });
      },
      perform(ctx) {
        ctx.game.narrate(say(ctx.game, 'core-life.evening.end', {}, { who: ctx.actor.id, at: ctx.place.id }));
      },
    });
    api.text('core-life.evening.cook', [
      'You cook, eat, and wash up. The evening opens out.',
      'Dinner first, from what you bought. Not bad.',
      'You make something simple and eat it in front of the window.',
      'Something in a pan, something on a plate. Fed.',
      'You cook the usual. It tastes like home now.',
    ]);
    api.text('core-life.evening.eat', [
      'You eat what there is.',
      'Dinner is whatever is in the cupboard. It does.',
      "Not a real dinner, but you're fed.",
      'You eat standing at the counter.',
      'Something quick to eat, and you sit down.',
    ]);
    api.text('core-life.evening.shower', [
      'A shower first, to wash the day off.',
      'You shower and change into something soft.',
      'Hot water, clean clothes, the evening ahead.',
      'You stand under the shower until the day lets go.',
      'A long shower. Better.',
    ]);
    api.text('core-life.evening.cook-shower', [
      'Dinner, washing up, a shower. The usual, and it helps.',
      'You cook, eat, shower, and sit down at last.',
      'The evening routine: a pan, a plate, a hot shower.',
      'You make dinner, then wash the day off.',
      'Food first, then a shower. Then nothing at all.',
    ]);
    api.text('core-life.evening.eat-shower', [
      'Something quick to eat, then a shower.',
      'You eat what there is and wash the day off.',
      'A cupboard dinner and a hot shower.',
      'You eat, shower, and put your feet up.',
      'Dinner from a packet, then the shower.',
    ]);
    api.text('core-life.evening.rest', [
      'Nothing to do but sit down. You do.',
      'You put your feet up.',
      'A quiet evening in, just as it comes.',
      'You settle in for the evening.',
      'Your own four walls, and nobody needing anything.',
    ]);
    api.text('core-life.evening.end', [
      'The evening goes the way your evenings go.',
      'A quiet evening, and the street outside goes dark.',
      'You lose an evening to small comforts. Fair enough.',
      'The evening winds down on its own.',
      'By the end of it you are yawning.',
    ]);

    api.action({
      id: 'core-life.tv',
      benefits: () => ({ 'need.fun': 9 }),
      label: 'Watch TV',
      category: 'Leisure',
      visible: (ctx) => ctx.place.tags.includes('tv') && owns(ctx.place, ctx.actor.id),
      available: (ctx) => broken(ctx, 'tv') ?? true,
      minutes: 60,
      tick: (ctx, m) => ctx.game.addStats(ctx.actor.id, { 'need.fun': (9 * m) / 60 }),
      perform(ctx) {
        const tvTarget = preferredSpotForAction(ctx.place, 'core-life.tv');
        if (tvTarget) enterSpot(ctx.game, ctx.place.id, tvTarget.room.id, tvTarget.spot.id);
        ctx.game.narrate(say(ctx.game, 'core-life.tv', {}, { who: ctx.actor.id, at: ctx.place.id }));
      },
    });
    api.text('core-life.tv', [
      'You watch an episode of something forgettable.',
      'A cooking show, then half a documentary.',
      'You scroll between channels and settle on a crime drama.',
      'A quiz show. You get three answers right and feel like a genius.',
      "An old film you've seen before. Still good.",
      'A nature documentary. A penguin makes a bad decision.',
      'A panel show where everyone talks at once. You laugh anyway.',
      'The news, then the weather, then something you only half watch.',
      'A baking competition. Someone’s cake collapses and you feel it personally.',
      'Two episodes of a detective series. You guessed wrong both times.',
      'You find a film halfway through and stay for the end.',
      'A home makeover show. You look round your own walls afterwards.',
    ]);
    api.text('core-life.study', [
      "Two hours of {skill}. It's starting to make sense.",
      'Two hours with {skill}. Your notes are a mess, but you get it now.',
      'You work through a chapter on {skill} and try the exercises. Most come out right.',
      'Two hours of {skill}, and one thing finally clicks.',
      'A long stretch of {skill}. Your head is full, in a good way.',
      'You go over the {skill} you did last time, then a bit more. It sticks better.',
    ]);
    api.text('core-life.eat.item', [
      'You eat the {item}.',
      'The {item}, and that will do for now.',
      'You eat the {item} without really tasting it.',
      'You sit down with the {item}. Better.',
      'The {item} goes down quickly.',
      'You eat the {item} standing up.',
    ]);

    api.action({
      id: 'core-life.walk',
      benefits: () => ({ 'need.fun': 6 }),
      label: 'Go for a walk',
      category: 'Leisure',
      visible: (ctx) => ctx.place.tags.includes('park'),
      minutes: 45,
      tick: (ctx, m) => ctx.game.addStats(ctx.actor.id, { 'need.fun': (8 * m) / 60, 'skill.fitness': (0.6 * m) / 60 }),
      perform(ctx) {
        // Settings add lines for their own parks (`core-life.walk.day.park`), through the place's tags.
        ctx.game.narrate(say(ctx.game, `core-life.walk.${partKey(ctx.world.time)}`, {}, { who: ctx.actor.id, at: ctx.place.id }));
      },
    });
    api.text('core-life.walk.day', [
      'You walk at your own pace and let your thoughts wander.',
      'Fresh air and a bit of distance from everything. It helps.',
      'You walk with no particular plan, and it helps.',
      'A breeze, a bit of sky. You come back calmer.',
      "A long walk. You notice things you'd never seen before.",
    ]);
    api.text('core-life.walk.night', [
      'Everything is dark and quiet. Your eyes slowly adjust.',
      'A fox crosses the path ahead of you and is gone.',
      "Your footsteps are the only sound. It's peaceful.",
      'A slow walk in the dark, breath clouding.',
      "Somewhere far away, traffic. Here it's just you and the night.",
    ]);

    api.action({
      id: 'core-life.workout',
      label: 'Work out',
      category: 'Fitness',
      note: (ctx) => (hasActiveMembership(ctx.game, ctx.actor.id, 'gym') ? 'Free (Member)' : `${money(6, { compact: true })} day pass`),
      description: 'Builds fitness & strength discipline XP; free with a Gym or All-Access membership.',
      visible: (ctx) => ctx.place.tags.includes('gym'),
      available(ctx) {
        if (!ctx.game.isOpen(ctx.place)) return 'Closed.';
        const member = hasActiveMembership(ctx.game, ctx.actor.id, 'gym');
        if (!member && ctx.game.stat(ctx.actor.id, MONEY) < 6) return "You can't afford a day pass.";
        if (ctx.game.stat(ctx.actor.id, 'need.energy') < 20) return 'Too tired.';
        return true;
      },
      minutes: 60,
      tick: (ctx, m) =>
        ctx.game.addStats(ctx.actor.id, {
          'need.energy': (-12 * m) / 60,
          'need.hygiene': (-30 * m) / 60,
          'need.fun': (6 * m) / 60,
          'skill.fitness': (Math.max(0.5, 2.5 - ctx.game.stat(ctx.actor.id, 'skill.fitness') / 50) * m) / 60,
        }),
      start(ctx) {
        if (!hasActiveMembership(ctx.game, ctx.actor.id, 'gym')) {
          pay(ctx.game, ctx.actor.id, -6, { with: ctx.place.name, category: 'going out', note: 'Gym' });
        }
      },
      perform(ctx) {
        const g = ctx.game;
        const who = ctx.actor.id;
        g.addCondition(who, 'endorphins', 3);
        absorbNutrients(g, who, { hydration: -14, protein: -8 }, { carbsGrams: 0 });
        const vNow = vitalsOf(g, who);
        g.emit('vitals.update', {
          who,
          vitals: {
            ...vNow,
            hormones: {
              ...vNow.hormones,
              serotonin: Math.min(100, Math.round(vNow.hormones.serotonin + 6)),
              cortisol: Math.max(0, Math.round(vNow.hormones.cortisol - 6)),
            },
            diabetes: {
              ...vNow.diabetes,
              prevGlucoseMgDl: vNow.diabetes.glucoseMgDl,
              glucoseMgDl: Math.max(66, Math.round(vNow.diabetes.glucoseMgDl - 18)),
            },
          } as unknown as Json,
        });
        const tst = trainingStateOf(g, who);
        const cur = tst.disciplines.strength ?? { xp: 0, rankIndex: 0, sessions: 0, sparringCount: 0 };
        g.emit('training.update', {
          who,
          state: {
            ...tst,
            totalSessions: tst.totalSessions + 1,
            disciplines: {
              ...tst.disciplines,
              strength: { ...cur, xp: Math.min(1200, cur.xp + 18), sessions: cur.sessions + 1, lastTrainedAt: g.world.time },
            },
          } as unknown as Json,
        });
        g.narrate(g.text('core-life.workout'));
      },
    });
    api.text('core-life.workout', [
      'Weights, then the rowing machine until your arms shake.',
      'You run on the treadmill watching muted music videos.',
      'A good session. Everything aches in the right way.',
      'Squats, then the bike. You leave dripping and pleased.',
      "A hard session. Tomorrow you'll feel it.",
      "You beat last week's time by a few seconds.",
    ]);

    // Study: places tagged "study:<skill id>" offer one option per skill.
    api.action({
      id: 'core-life.study',
      label: 'Study',
      category: 'Skills',
      priority: 20,
      variants: (ctx) =>
        ctx.place.tags
          .filter((t) => t.startsWith('study:'))
          .map((t) => t.slice(6))
          .filter((id) => ctx.game.content.stats.has(id))
          .map((id) => ({ key: id, label: `Study ${ctx.game.content.stats.require(id).label.toLowerCase()}` })),
      available(ctx) {
        if (!ctx.game.isOpen(ctx.place)) return 'Closed.';
        if (ctx.game.stat(ctx.actor.id, 'need.energy') < 20) return 'Too tired to focus.';
        return true;
      },
      minutes: 120,
      tick(ctx, m) {
        const id = ctx.variant!.key;
        const gain = Math.max(0.4, 2.5 - ctx.game.stat(ctx.actor.id, id) / 40);
        ctx.game.addStats(ctx.actor.id, { [id]: (gain * m) / 60, 'need.fun': (-2 * m) / 60, 'need.energy': (-2 * m) / 60 });
      },
      perform(ctx) {
        const label = ctx.game.content.stats.require(ctx.variant!.key).label.toLowerCase();
        ctx.game.narrate(say(ctx.game, 'core-life.study', { skill: label }, { who: ctx.actor.id, at: ctx.place.id }));
      },
    });

    const checkout = (ctx: ActionCtx) => {
      const key = ctx.variant!.key;
      const cash = key.startsWith('cash:');
      return { item: ctx.game.content.items.require(cash ? key.slice(5) : key), account: cash ? 'bank.cash' : MONEY };
    };
    // Shopping: places tagged "shop:<cat>" sell items tagged "sold:<cat>". "served" items are consumed on the spot.
    api.action({
      id: 'core-life.buy',
      benefits: (ctx) => {
        const { item } = checkout(ctx);
        return item.tags.includes('served') ? item.effects?.stats : undefined;
      },
      label: 'Buy',
      category: 'Shop',
      priority: 20,
      visible: (ctx) => ctx.place.tags.some((t) => t.startsWith('shop:')),
      variants(ctx) {
        const cats = ctx.place.tags.filter((t) => t.startsWith('shop:')).map((t) => `sold:${t.slice(5)}`);
        const bulkyCar = parkedBulkyVehicle(ctx.game, ctx.actor.id, ctx.place.id);
        const homePlace = ctx.actor.homeId ? ctx.game.world.places[ctx.actor.homeId] : undefined;
        const canDeliver = !!homePlace && !homePlace.tags.includes('dorm');
        const sandbox = !!ctx.actor.flags.sandbox || sandboxRulesOf(ctx.game).freeShopping;
        return ctx.game.content.items
          .all()
          .filter((it) => it.price !== undefined && it.tags.some((t) => cats.includes(t)) && ofThisAge(ctx.game, it))
          .flatMap((it) => {
            const tenders =
              ctx.game.content.stats.has('bank.cash') && (ctx.game.stat(ctx.actor.id, 'bank.cash') > 0 || ctx.place.tags.includes('cash-only'))
                ? ['card', 'cash']
                : ['card'];
            const isBulky = itemPhysical(it).size === 'bulky';
            const logistics = isBulky
              ? bulkyCar
                ? ` · Loads into your ${bulkyCar.label} trunk (free)`
                : canDeliver
                  ? ` · Home delivery (${sandbox ? 'free' : `+${money(BULKY_DELIVERY_FEE)}`})`
                  : ' · Requires a car trunk or home address'
              : '';
            return tenders.map((tender) => ({
              key: tender === 'cash' ? 'cash:' + it.id : it.id,
              label: `${it.tags.includes('served') ? 'Order' : 'Buy'} ${it.label.toLowerCase()} (${money(effectiveItemPrice(ctx.game, ctx.place.id, it))})${tenders.length > 1 ? ` · ${tender}` : ''}`,
              category: it.tags.includes('served') ? 'Order' : 'Shop',
              description: `${it.description ?? ''}${logistics}`.trim(),
            }));
          });
      },
      available(ctx) {
        const { item, account } = checkout(ctx);
        if (!ctx.game.isOpen(ctx.place)) return 'Closed.';
        const isBulky = itemPhysical(item).size === 'bulky';
        const bulkyCar = isBulky ? parkedBulkyVehicle(ctx.game, ctx.actor.id, ctx.place.id) : undefined;
        const homePlace = ctx.actor.homeId ? ctx.game.world.places[ctx.actor.homeId] : undefined;
        const canDeliver = !!homePlace && !homePlace.tags.includes('dorm');
        const deliveryFee =
          isBulky && !bulkyCar && canDeliver && !ctx.actor.flags.sandbox && !sandboxRulesOf(ctx.game).freeShopping ? BULKY_DELIVERY_FEE : 0;
        const unitPrice = effectiveItemPrice(ctx.game, ctx.place.id, item);
        const totalCost = unitPrice + deliveryFee;

        const storedAtHome = isBulky && ctx.actor.homeId ? containerItemCount(ctx.game, homeContainerId(ctx.actor.homeId, 'general'), item.id) : 0;
        if (ctx.game.has(ctx.actor.id, item.id) + storedAtHome >= carryLimit(item)) return "You can't carry any more.";
        if (isBulky && !bulkyCar && !canDeliver) return 'Too bulky to carry — you need a parked car or a flat for delivery.';
        if (account === MONEY && ctx.game.content.stats.has('bank.cash') && ctx.place.tags.includes('cash-only'))
          return 'This place takes cash only.';
        const stockBlock = shopStockBlock(ctx.game, ctx.place.id, item);
        if (stockBlock) return stockBlock;
        if (account !== MONEY && ctx.game.stat(ctx.actor.id, account) < totalCost) return 'You need more cash in hand.';
        if (ctx.game.stat(ctx.actor.id, account) < totalCost) return "You can't afford it.";
        return true;
      },
      minutes: (ctx) => {
        const item = ctx.variant && checkout(ctx).item;
        return item?.tags.includes('served') ? (item.minutes ?? 15) : 5;
      },
      // Hungry: food you can have here. Nothing to eat at home: food to take home.
      urgency(ctx) {
        const it = ctx.variant && checkout(ctx).item;
        if (!it) return 0;
        const servedMeal = it.tags.includes('served') && (it.effects?.stats?.['need.food'] ?? 0) > 0;
        if (!servedMeal && !it.tags.includes('food')) return 0;
        const hungry = pressing(ctx.game, ctx.actor.id, 'need.food', 50);
        if (it.tags.includes('served') || it.tags.includes('snack')) return hungry * 0.8;
        const stocked = Object.keys(ctx.actor.inventory).some((id) => ctx.game.content.items.get(id)?.tags.includes('food'));
        return stocked ? 0 : 0.3;
      },
      perform(ctx) {
        const g = ctx.game;
        const { item, account } = checkout(ctx);
        const isBulky = itemPhysical(item).size === 'bulky';
        const bulkyCar = isBulky ? parkedBulkyVehicle(g, ctx.actor.id, ctx.place.id) : undefined;
        const homePlace = ctx.actor.homeId ? g.world.places[ctx.actor.homeId] : undefined;
        const canDeliver = !!homePlace && !homePlace.tags.includes('dorm');
        const deliveryFee =
          isBulky && !bulkyCar && canDeliver && !ctx.actor.flags.sandbox && !sandboxRulesOf(g).freeShopping ? BULKY_DELIVERY_FEE : 0;
        const unitPrice = effectiveItemPrice(g, ctx.place.id, item);
        moveMoney(
          g,
          ctx.actor.id,
          { [account]: -(unitPrice + deliveryFee) },
          { with: ctx.place.name, category: spendCategory(item), note: deliveryFee ? `${item.label} + delivery` : item.label },
        );
        if (item.tags.includes('served')) {
          consume(g, ctx.actor.id, item);
          g.narrate(g.content.texts.has(`served.${item.id}`) ? g.text(`served.${item.id}`) : `You have the ${item.label.toLowerCase()}.`);
        } else if (isBulky && bulkyCar) {
          g.emit('storage.adjust', { container: bulkyCar.containerId, item: item.id, delta: 1 });
          g.narrate(`You buy ${item.label.toLowerCase()} and load it into your ${bulkyCar.label.toLowerCase()} trunk.`, 'info');
        } else if (isBulky && canDeliver && ctx.actor.homeId) {
          g.emit('storage.adjust', { container: homeContainerId(ctx.actor.homeId, 'general'), item: item.id, delta: 1 });
          g.narrate(
            `You buy ${item.label.toLowerCase()} with local delivery${deliveryFee ? ` (${money(deliveryFee)})` : ''} — it will be waiting at home.`,
            'info',
          );
        } else {
          g.give(ctx.actor.id, item.id, 1);
          g.narrate(`You buy ${item.label.toLowerCase()}.`, 'info');
        }
        notifyShopTrade(g, ctx.place.id, item.id, -1);
      },
    });

    // Sell back owned equipment at a matching shop (or via the Equipment panel).
    api.action({
      id: 'core-life.sell-equipment',
      label: 'Sell equipment',
      category: 'Shop',
      listed: false,
      visible: (ctx) => !!ctx.actor.isPlayer && ownedEquipment(ctx.game, ctx.actor.id).length > 0,
      variants(ctx) {
        return ownedEquipment(ctx.game, ctx.actor.id).map((d) => {
          const refund = Math.round(d.price * (d.resaleRatio ?? 0.5));
          return { key: d.id, label: `Sell ${d.label.toLowerCase()} (+${money(refund)})`, description: d.description };
        });
      },
      available(ctx) {
        const d = equipmentDefs(ctx.game)?.get(ctx.variant!.key);
        if (!d || !ctx.game.has(ctx.actor.id, d.id)) return "You don't own that.";
        return true;
      },
      minutes: 5,
      perform(ctx) {
        const d = equipmentDefs(ctx.game)!.require(ctx.variant!.key);
        const refund = Math.round(d.price * (d.resaleRatio ?? 0.5));
        ctx.game.give(ctx.actor.id, d.id, -1);
        pay(ctx.game, ctx.actor.id, refund, { with: ctx.place.name, category: 'sales', note: `Sold ${d.label}` });
        ctx.game.narrate(`You sell your ${d.label.toLowerCase()} for ${money(refund)}.`, 'info');
      },
    });

    // Travel: one option per destination and way of getting there. Other mods add ways (bike, car, taxi...)
    // to the 'travel-modes' registry; walking and the bus are built in.
    const modes = api.defineRegistry<TravelMode>('travel-modes');
    modes.add({
      id: 'walk',
      label: 'Walk',
      order: 0,
      exposed: true,
      minutes: (km, game, who) =>
        round5(walkMinutes(km) * carrySummary(game, who).speedMultiplier * bodyConditioningPerks(game, who).travelSpeedMult),
      energyCost: (game, who, m) => Math.round((travelEnergyRate(game, who, 6, true) * bodyConditioningPerks(game, who).travelEnergyMult * m) / 60),
      tick: (game, who, m) =>
        game.addStats(who, {
          'skill.fitness': (0.5 * m) / 60,
          'need.energy': (-travelEnergyRate(game, who, 6, true) * bodyConditioningPerks(game, who).travelEnergyMult * m) / 60,
        }),
    });
    modes.add(flyMode);
    for (const mode of [swimMode, diveMode, ...boatModes, ...aircraftModes, ...labourModes]) modes.add(mode);
    modes.add({
      id: 'bus',
      label: 'Bus',
      order: 40,
      minutes: (km) => busMinutes(km),
      cost: () => BUS_FARE,
      energyCost: (_game, _who, m) => Math.round((1 * m) / 60),
      tick: (game, who, m) => game.addStats(who, { 'need.energy': (-1 * m) / 60 }),
      available(game, _who, _from, _to, km) {
        if (km <= 1.2) return false;
        const m = minuteOfDay(game.world.time);
        if (m >= hm(0, 30) && m < hm(5, 30)) return 'No buses at this hour.';
        return true;
      },
    });

    const travelData = (ctx: ActionCtx) => ctx.variant!.data as unknown as TravelData;
    api.action({
      id: 'core-life.travel',
      label: 'Go',
      category: 'Travel',
      variants(ctx) {
        const g = ctx.game;
        const out = [];
        const all = modes.all().sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
        // What a way there costs in strength goes by how long it takes (and by the load, which is the same all through
        // this list), so it is worked out once for each.
        const tiring = new Map<string, number>();
        const energyOf = (mode: TravelMode, minutes: number) => {
          const key = `${mode.id}:${minutes}`;
          let n = tiring.get(key);
          if (n === undefined) tiring.set(key, (n = Math.max(0, Math.round(mode.energyCost?.(g, ctx.actor.id, minutes) ?? 0))));
          return n;
        };
        const lasting = new Map<string, number>();
        const minutesOf = (mode: TravelMode, km: number) => {
          const key = `${mode.id}:${km}`;
          let n = lasting.get(key);
          if (n === undefined) lasting.set(key, (n = mode.minutes(km, g, ctx.actor.id)));
          return n;
        };
        for (const p of Object.values(g.world.places)) {
          if (p.id === ctx.place.id || p.hidden || !canEnter(g, ctx.actor.id, p) || !joined(g.world, ctx.place, p)) continue;
          const km = distanceKm(g, ctx.place, p);
          for (const mode of all) {
            const ok = mode.available ? mode.available(g, ctx.actor.id, ctx.place, p, km) : true;
            if (ok === false) continue;
            const minutes = minutesOf(mode, km);
            const cost = Math.round((mode.cost?.(g, ctx.actor.id, km, minutes) ?? 0) * 100) / 100;
            const energy = energyOf(mode, minutes);
            const closed = p.hours && !g.isOpen(p, g.world.time + minutes);
            const opens = closed ? nextOpening(p.hours, g.world.time + minutes) : undefined;
            const data: TravelData = {
              ...(opens === undefined ? {} : { opening: fmtDateTime(opens) }),
              to: p.id,
              mode: mode.id,
              label: mode.label,
              km,
              minutes,
              cost,
              ...(energy > 0 ? { energy } : {}),
              reason: typeof ok === 'string' ? ok : null,
              closed: !!closed,
            };
            out.push({
              key: `${mode.id}:${p.id}`,
              label: `${mode.verb ?? mode.label} to ${p.name}`,
              category: 'Travel',
              description: `${mode.label}, ${fmtDuration(minutes)}${cost ? `, ${money(cost)}` : ''}${energy > 0 ? `, −${energy} energy` : ''}${closed ? ', closed on arrival' : ''}`,
              data: data as unknown as Json,
            });
          }
        }
        return out;
      },
      available(ctx) {
        const d = travelData(ctx);
        if (d.reason) return d.reason;
        if (d.cost > ctx.game.stat(ctx.actor.id, MONEY)) return "You can't afford it.";
        return true;
      },
      minutes: (ctx) => travelData(ctx).minutes,
      start(ctx) {
        const d = travelData(ctx);
        if (d.cost) pay(ctx.game, ctx.actor.id, -d.cost, { with: d.label, category: 'transport', note: 'Fare' });
      },
      tick(ctx, m) {
        modes.get(travelData(ctx).mode)?.tick?.(ctx.game, ctx.actor.id, m);
      },
      perform(ctx) {
        const d = travelData(ctx);
        const from = ctx.place;
        ctx.game.emit('move', { who: ctx.actor.id, to: d.to });
        ctx.game.narrate(`You arrive at ${ctx.game.place(d.to).name.replace(/\.$/, '')}.`, 'info', d.to);
        modes.get(d.mode)?.arrive?.(ctx.game, ctx.actor.id, from, ctx.game.place(d.to), d.km);
      },
    });
  },
};

function partKey(t: number): 'day' | 'night' {
  const m = minuteOfDay(t);
  return m >= hm(6) && m < hm(20) ? 'day' : 'night';
}

export { needRemedies } from './advice';

export { worldRulesOf } from './world-rules';
export * from './grounds';
export * from './strength';
export * from './grips';
export * from './physics-rules';
export * from './breakables';
export * from './knocks';
export * from './things';
export * from './hands';
export * from './small-things';
export * from './landmarks';
export * from './town-life';
export * from './world-atlas';
export * from './world-verbs';
export * from './terrain-deltas';
export * from './materials';
export * from './mp-policy';
export * from './structure-damage';
export * from './processes';
export * from './workstations';
export * from './structures';
export * from './deck-vehicles';
export * from './job-roles';
export * from './live-interactions';
export * from './kitchen-live';
export * from './tabletop-live';
export * from './home-live';
export * from './work-live';
export * from './bio-extensions';
export * from './media-studio';
