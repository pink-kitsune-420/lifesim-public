import type { SkillProfile } from './skills';
import type { SettingDef, SettingValue } from './settings';
// Definitions mods register. Data fields are plain; behaviour is functions that receive the Game.

import type { Game } from './game';
import type { Content } from './content';
import type { Rng } from './rng';
import type { Character, GameEvent, Id, Json, Place, Pronouns, World } from './types';

export type StatKind = 'need' | 'skill' | 'resource' | 'attribute' | 'relation';
export type StatFormat = 'percent' | 'money' | 'level' | 'number' | 'signed';

/** Declarative gameplay profile for an attribute stat (`kind: 'attribute'`). */
export interface AttributeProfile {
  /** Grouping label in UIs (e.g. 'Core', 'Mental', 'Physical'). */
  category?: string;
  /** Skill stat ids whose positive gains scale slightly with this attribute (use '*' for all skills). */
  boostsSkills?: string[];
  /** Impression offset per +50 above neutral (50), keyed by impression context (e.g. 'social', 'interview', 'date'). */
  impressions?: Record<string, number>;
}

export interface StatDef {
  id: string;
  label: string;
  kind: StatKind;
  skill?: SkillProfile;
  attribute?: AttributeProfile;
  min?: number;
  max?: number;
  initial: number;
  format?: StatFormat;
  description?: string;
  hidden?: boolean;
  /** Higher is worse (tension, debt): UIs colour it as a warning. */
  negative?: boolean;
  /** A romantic relation axis (attraction): the engine never changes it between a minor and anyone. */
  romantic?: boolean;
  /** The value in a word or two ("hungry", "warm"): UIs show this instead of the number (T-1202). */
  describe?(value: number): string;
}

export interface ItemEffects {
  stats?: Record<string, number>;
  condition?: { id: string; hours: number };
}

export type ItemSize = 'tiny' | 'small' | 'medium' | 'large' | 'bulky';

export interface ItemDef {
  id: string;
  label: string;
  description?: string;
  price?: number;
  /** e.g. 'food', 'snack', 'served', 'sold:groceries'. Actions look at tags. */
  tags: string[];
  /** Physical carry size tier for pockets, bags, trunks, and home storage. */
  size?: ItemSize;
  /** What it looks like when put down: a shape the views know, e.g. 'board-game', 'cards', 'book', 'mug', 'bottle', 'box'. Guessed from tags when absent. */
  shape?: string;
  /** What it is made of for breaking and handling (e.g. 'glass', 'china', 'pottery', 'wood', 'metal', 'cloth'). Guessed when absent. */
  material?: string;
  /** Liquid inside, if any (id in the `liquids` registry, e.g. 'coffee', 'wine', 'water'): spills when dropped or tipped hard. */
  liquid?: string;
  /** Approximate physical weight in kilograms (used for carry fatigue). */
  weightKg?: number;
  /** Time to use or eat it. */
  minutes?: number;
  effects?: ItemEffects;
}

export interface ConditionDef {
  id: string;
  label: string;
  description: string;
  tone: 'good' | 'bad' | 'neutral';
  /** Optional grouping tag for UIs and filters (e.g. 'mood', 'physical', 'social', 'weather'). */
  category?: string;
  /** Added to the derived mood while active. */
  mood?: number;
  /** Multiplies positive stat changes through `game.addStats` while active. */
  gains?: Record<string, number>;
  /** Multiplies negative stat changes through `game.addStats` while active. */
  drains?: Record<string, number>;
  /** Impression bonuses/penalties by context (e.g. 'general', 'interview', 'social', 'date'). */
  impressions?: Record<string, number>;
  /** Plain-English tip shown in the State Inspector explaining how to clear or sustain this state. */
  remedyHint?: string;
  /** Need ids or action keywords used to suggest 1-click remedies in the State Inspector. */
  remedyTags?: string[];
  /** Multiplies option time by action category ('Work', 'Exercise'...) or '*' while active (clamped 0.5..2). */
  minutes?: Record<string, number>;
}

/**
 * A live effect on someone computed from the world (a micro-need running low, the weather, a custom condition's
 * flare). Unlike a condition it is never stored: `resolve` reads state, so saves and replay stay unchanged.
 */
export interface SimModifier {
  /** What causes it, shown to the player ("Thirsty", "Cold, wet weather"). */
  label: string;
  tone?: 'good' | 'bad' | 'neutral';
  /** Added to the derived mood. */
  mood?: number;
  /** Multiplies positive stat changes through `game.addStats`. */
  gains?: Record<string, number>;
  /** Multiplies negative stat changes through `game.addStats`. */
  drains?: Record<string, number>;
  /**
   * Multiplies option time by action category or '*' (all), clamped 0.5..2 overall. Leave out categories whose time
   * is fixed or paid by the hour (a work shift): slower there should mean less done, not a longer shift.
   */
  minutes?: Record<string, number>;
  actionMinutes?: Record<string, number>;
  actionCosts?: Record<string, number>;
  actionOutcomes?: Record<string, number>;
  /** Impression bonuses/penalties by context (e.g. 'general', 'interview', 'social', 'date'). */
  impressions?: Record<string, number>;
}

export interface SimModifierDef extends Partial<SimModifier> {
  id: string;
  /** A static definition can be scoped to the owner of a trait or active condition. */
  trait?: Id;
  condition?: Id;
  /** Pure and cheap: reads the world, never changes it. Return nothing when there is no effect. */
  resolve?(game: Game, who: Id): readonly SimModifier[] | undefined;
}

/** A resolved modifier with the def that produced it. */
export interface ActiveSimModifier extends SimModifier {
  source: string;
}

export interface TraitDef {
  id: string;
  label: string;
  description: string;
  /** 'personality' (chosen at creation) or 'habit' (earned/faded through play). Defaults to 'personality'. */
  kind?: 'personality' | 'habit';
  opposes?: string[];
  /** Multiplies gains (positive changes through `game.addStats`) of these stats for anyone with the trait. */
  gains?: Record<string, number>;
  /** Multiplies losses (negative changes through `game.addStats`) of these stats for anyone with the trait. */
  drains?: Record<string, number>;
  /** Impression bonuses/penalties by context (e.g. 'general', 'interview', 'social', 'date'). */
  impressions?: Record<string, number>;
  /** Plain-English labels for signature actions or perks unlocked by this trait. */
  unlocks?: string[];
  /** Short hint explaining how an earned Lifestyle Habit develops or fades. */
  habitRule?: string;
}

export interface TextDef {
  id: string;
  variants: string[];
}

export interface DerivedDef {
  id: string;
  label: string;
  format?: StatFormat;
  compute(game: Game, who: Id): number;
  /** A word for the value ("good" for mood 70), shown next to the number. */
  describe?(value: number): string;
}

export interface EventDef<T = any> {
  /** The event type. */
  id: string;
  /** Apply the event to the world. Must be deterministic and use nothing but the world, the data and content. */
  reduce(world: World, data: T, content: Content): void;
  /** One line for the history view, or null to leave it out. */
  describe?(data: T, world: World): string | null;
  /** Bookkeeping (decay, timers): hidden from history views. */
  noise?: boolean;
  /** The lines of text this event shows the player, so written-line pickers can avoid repeating them (T-1002). */
  lines?(data: T): string[];
}

export interface SystemDef {
  id: string;
  /** Run every N minutes (a multiple of TICK). Default TICK. */
  every?: number;
  /** Minutes past the period: every 1440 with offset 540 = daily at 09:00. */
  offset?: number;
  /** Looks after the one who is playing: with several players it runs for each of them who is here. */
  each?: 'player';
  run(game: Game): void;
}

export interface ActionVariant {
  key: string;
  label: string;
  category?: string;
  description?: string;
  data?: Json;
}

export interface ActionCtx {
  readonly game: Game;
  readonly world: World;
  readonly rng: Rng;
  readonly actor: Character;
  readonly place: Place;
  readonly target?: Character;
  readonly variant?: ActionVariant;
  /** The line the player typed, for actions with `input` (trimmed, at most `maxLength`). */
  readonly input?: string;
  /** What `prepare` returned (only in `perform`, only via `performAsync`, undefined if it failed). */
  readonly prepared?: Json;
  /** The other person asked for this (accepting their offer). A hint; availability is still checked. */
  readonly invited?: boolean;
}

export interface ActionInput {
  label: string;
  placeholder?: string;
  maxLength: number;
  /**
   * A way to say what you do in your own words (T-1404): a UI's Act search box may send what the player typed to
   * this option when they ask, instead of showing a box of its own.
   */
  act?: boolean;
}

/**
 * A gate disables options from any mod (a cut-off phone disables everything in 'Phone'). It runs after an option's
 * own `available()` says yes, and returns true or the reason shown on the disabled option.
 */
/**
 * A picture for a character (T-703), drawn by a mod (portraits). The UI shows the first avatar that has a picture
 * and falls back to initials. `src` must be cheap and may start work in the background (it returns undefined until
 * the picture is ready); call the `onChange` listeners when pictures arrive so the UI looks again.
 */
export interface AvatarDef {
  id: string;
  src(game: Game, who: Id): string | undefined;
  onChange?(listener: () => void): () => void;
}

/** A picture of a place (T-806), as a backdrop mod gives it to the UI. */
export interface Backdrop {
  url: string;
  /** What the picture shows, for a screen reader, when it isn't the place itself (a moment: T-1605). */
  alt?: string;
  /** A short line under the picture ("Drawing a new one…", "Your own picture"). */
  note?: string;
}

/** Something the player can do with a place's picture. `file` asks the UI for a picture file first. */
export interface BackdropMenuItem {
  id: string;
  label: string;
  file?: boolean;
  /** Ask this first ("Delete every drawn picture?"); the UI only goes ahead on yes. */
  confirm?: string;
}

/**
 * A picture for a place (T-806), drawn by a mod (scenes). Like avatars: `src` must be cheap and may start work in the
 * background, returning undefined until something is ready; call the `onChange` listeners when pictures arrive. The
 * menu holds what the player can do with the picture (draw another, use their own); `choose` does it. None of this
 * touches the world: pictures are not part of the save's events.
 */
export interface BackdropDef {
  id: string;
  src(game: Game, place: Id): Backdrop | undefined;
  menu?(game: Game, place: Id): BackdropMenuItem[];
  /** `file`: a data: URL of the picture the player picked, for items with `file: true`. */
  choose?(game: Game, place: Id, item: string, file?: string): void | Promise<void>;
  onChange?(listener: () => void): () => void;
}

/** What to draw (T-1501): an image request, as a picture mod makes it. `key` changes when anything that shapes it does. */
export interface ArtRequest {
  key: string;
  prompt: string;
  negative: string;
  seed: number;
  width: number;
  height: number;
  pose?: { image: string; strength?: number; controlNetModel?: string };
}

/** One picture a world or a save needs (T-1501). */
export interface ArtItem {
  /** Earlier rendering of this same place, for existing art packs. */
  previousRequest?: ArtItem['request'];
  key: string;
  /** What it is of: a place, interior room, person, moment, item/gear, web banner, dish, minigame station, body schema, skill, pose, or map. */
  kind: 'place' | 'room' | 'person' | 'moment' | 'item' | 'web' | 'recipe' | 'station' | 'body' | 'skill' | 'pose' | 'map';
  subject: Id;
  /** "Bean & Bloom", "Mara Kovač". */
  label: string;
  /** Which picture of it: "morning, rain". */
  note?: string;
  /** Belongs to this save only (the player's portrait), not to the world every save shares. */
  perSave?: boolean;
  request: ArtRequest;
}

export interface ArtStatus {
  ready: number;
  drawing: boolean;
  waiting: number;
  failed: number;
  lastError: string | null;
  /** The queue is paused by the player (T-1504). */
  paused?: boolean;
  /** A picture server is set up, so pictures can be made (else only stored ones, from a pack, show). */
  canDraw?: boolean;
}

/**
 * The pictures a mod makes (T-1501): the full list for a world (and save), what the player sees right now, and a way
 * to have them made ahead of time. A generator, a Pictures page or a background queue works through this registry
 * without knowing the mods. None of it touches the world.
 */
export interface ArtDef {
  id: string;
  /** Every picture this mod would show in this world and save, in a stable order. */
  list(game: Game): ArtItem[];
  /** The keys of what the player sees right now (the place now, the people here): drawn first, counted by `--hybrid`. */
  seenNow?(game: Game): string[];
  /** The finished picture for a key, if it is ready in memory. */
  url?(key: string): string | undefined;
  /** Look in the stored pictures without drawing (by key, or the same look made elsewhere): the picture or undefined. */
  find?(item: ArtItem): Promise<string | undefined>;
  /** Pictures kept before looks were (T-1503): keep each of these that is stored under its look too. Resolves to how many. */
  remember?(items: ArtItem[]): Promise<number>;
  /** Keep a picture made elsewhere (an art pack, T-1505) for this item: under its key and its look. */
  put?(item: ArtItem, url: string): Promise<void>;
  /** Keep a picture that isn't on the list yet (a moment from an art pack), to be found by its look when it is wanted. */
  keep?(look: string, url: string): Promise<void>;
  /** Have these drawn, in this order (`first`: ahead of the rest). Already stored ones are skipped. */
  queue?(items: ArtItem[], first?: boolean): void;
  /** Draw this one again, differently (T-1504). Resolves once the new request replaces it in the list. */
  redo?(game: Game, key: string): Promise<void>;
  /** Stop or restart the queue (the picture being drawn finishes). */
  pause?(paused: boolean): void;
  status?(): ArtStatus;
  /** Resolves when nothing is waiting or being drawn. */
  idle?(): Promise<void>;
  onChange?(listener: () => void): () => void;
}

/**
 * A choice made when a world is created (difficulty, starting money, content toggles), stored in that world and read
 * with `game.option(id)`. Same shape as a mod setting; ids are global, so prefix them with the mod id.
 * With `anytime`, it can be changed later too (`game.setOption`), and the settings screen offers it.
 */
export type WorldOptionDef = SettingDef & { anytime?: boolean };

/** What a typed word may mean, for searching what you can do (T-1404). */
export interface WordsDef {
  id: string;
  means: string[];
}

export interface GateDef {
  id: string;
  /**
   * Things there is no question of just now (shopping, for somebody who is locked up): not offered at all, and not
   * shown with a reason either. Asked once for each action, before anything else about it, so keep it cheap.
   */
  hides?(game: Game, who: Id, option: { actionId: string; category: string }): boolean;
  check?(ctx: ActionCtx, option: { actionId: string; category: string }): true | string;
}

export interface ActionDef {
  id: string;
  label: string | ((ctx: ActionCtx) => string);
  /** Groups buttons in the UI: 'Needs', 'Social', 'Work', 'Travel', 'Shop'... */
  category: string;
  /** Optional branch inside this action’s local category. */
  menuGroup?: string;
  /** Lower numbers sort first within a category, place preview, or resident menu (default 50). */
  priority?: number;
  /** Marks the primary interaction with a present character (for example, starting a conversation). */
  primary?: boolean;
  /** Concise contextual note shown beside the action label (for example, item consumed). */
  note?: string | ((ctx: ActionCtx) => string | undefined);
  /** An alternate entry point available through action search and existing pins. */
  searchOnly?: boolean;
  description?: string;
  /** 'character': offered once per other character present. */
  target?: 'character';
  /** Also offered towards other players. Without this, only towards people nobody is playing. */
  players?: true;
  /**
   * Marks a relationship action as adults-only. The engine never offers it to or by anyone under 18 (also implied by category 'Romance').
   * The mark can't be removed by an override or patch.
   */
  romantic?: boolean;
  /** false: offered only through panels (a dialog), not in the main list of things to do. */
  listed?: boolean;
  /** A player must choose the companion; a free-text action resolver may not choose one implicitly. */
  explicitTarget?: boolean;
  /**
   * How much this matters right now, 0..1 (hungry and food is here, a shift starting): menus show the most urgent
   * first, under "Now". Only asked for enabled options. Default 0. Negative: something drastic and rarely wanted
   * (quitting a job) that a menu never puts first.
   */
  urgency?(ctx: ActionCtx): number;
  /** Stat gains this option can provide directly, before time-based drains. Used for contextual advice. */
  benefits?(ctx: ActionCtx): Record<string, number> | undefined;
  /**
   * The player's activity may end early when something happens (`game.interrupt(reason)`: someone arrives, comes
   * over, a scene begins): a wait. Time stops at the end of that tick; `perform` still runs.
   */
  interruptible?: boolean | ((ctx: ActionCtx) => boolean);
  /**
   * A follow-up step the UI runs by itself as soon as it is enabled (with `performAsync`, so its `prepare` runs):
   * a second model request after a line is shown, say. It must stop being enabled once performed, and `perform`
   * must work without `prepare` too, because headless runs never trigger it. Implies `listed: false`.
   */
  auto?: boolean;
  /**
   * The other person can suggest this (a conversation's action menu), worded from their side: "swap phone numbers".
   * Accepting their suggestion performs it with `ctx.invited`.
   */
  offer?: string | ((ctx: ActionCtx) => string);
  /** The action takes a line of typed text (`ctx.input`). */
  input?: ActionInput;
  /**
   * The one async step, and the only place I/O (a model call) may happen. It must not change the world: `perform`
   * gets its result in `ctx.prepared` and records what it uses as events, so replay never needs it. Only
   * `game.performAsync` runs it; plain `perform` skips it, so `perform` must work without (a written fallback).
   */
  prepare?(ctx: ActionCtx): Promise<Json | undefined>;
  /** Cheap filter before variants are built: false hides the action entirely. */
  visible?(ctx: ActionCtx): boolean;
  /** One action, several choices: destinations, items for sale, durations... */
  variants?(ctx: ActionCtx): ActionVariant[];
  /** true = can do; false = hidden; a string = shown, disabled, with this reason. */
  available?(ctx: ActionCtx): boolean | string;
  minutes: number | ((ctx: ActionCtx) => number);
  /** Total for a staged activity, including time charged by its later choices. */
  costs?: Record<string, number>;
  outcomes?: Record<string, number>;
  totalMinutes?: number;
  /** Qualifies the initial time quote for open-ended activities. */
  timeNote?: string;
  /** Right when the action starts, before time passes. */
  start?(ctx: ActionCtx): void;
  /** Continuous effects while time passes, called per step (≤ TICK minutes). */
  tick?(ctx: ActionCtx, minutes: number): void;
  /** When the action is done. */
  perform(ctx: ActionCtx): void;
}

export interface PlayerSpec {
  name: string;
  pronouns: Pronouns;
  age: number;
  traits?: string[];
  /** A starting background the setting offers (T-702), e.g. 'city.bookkeeper'. The scenario applies it. */
  background?: string;
  /** Looks, as keys a setting understands (e.g. { hair: 'long-red', look: 'glasses' }). */
  appearance?: Record<string, string>;
  /** Free-text appearance detail (used for portraits and AI scene cards). */
  appearanceNote?: string;
  /** Structured visual creator choices for procedural SVG portraits (skin, hairStyle, hairColor, eyes, etc.). */
  visualLook?: Record<string, string>;
  /** Optional speaking voice archetype ('auto' | 'warm' | 'shy' | 'witty' | 'outgoing' | 'direct' | 'thoughtful'). */
  voiceStyle?: string;
  /** Optional free-text speaking style note for player dialogue suggestions and AI rewrites. */
  voiceNote?: string;
  /** Player-written backstory/bio surfaced in Me and AI dialogue. */
  bio?: string;
  /** Short personality tags/quirks (e.g. 'night owl', 'always sketching'). */
  quirks?: string[];
  /** Starting skill/stat overrides from the Character Wizard (point-buy or sandbox). */
  startingStats?: Record<string, number>;
  /** Optional starting cash override (sandbox mode). */
  startingMoney?: number;
  /** Optional starter items/gear/wardrobe pieces. */
  startingItems?: Record<string, number>;
  /** Optional starter slot-based wardrobe (slotId -> garmentId). */
  worn?: Record<string, string>;
  /** Optional custom or curated portrait URL / data URL. */
  portrait?: string;
  /** Optional decoupled gender identity, pronoun display, anatomy & endocrine starter profile. */
  identityAnatomy?: Record<string, unknown>;
  /** Optional starting body hair preset id. */
  bodyHairPreset?: string;
  /** Optional toggle disabling continuous body hair growth. */
  bodyHairEnabled?: boolean;
  /** Optional list of starting chronic, mental, or neurodivergent condition IDs. */
  startingConditions?: string[];
  /** Optional interdimensional per-character figure and art/shading style override. */
  characterStyle?: { figure?: string; artStyle?: string };
  /** Optional physical scale tradition override ('chibi', 'standard', 'tall-giant', etc.). */
  scaleTradition?: string;
  /** Optional explicit physical height multiplier (0.55..2.5). */
  heightScale?: number;
  /** Optional explicit physical build/width multiplier (0.65..2.2). */
  buildScale?: number;
  /** Optional custom 2D chibi designer look carried on a Character Passport. */
  chibi2D?: { label: string; shape: Record<string, number> };
  /** Optional custom 2D regular character designer look carried on a Character Passport. */
  figure2D?: Record<string, unknown>;
  /** True when created with Sandbox mode unlocked. */
  sandbox?: boolean;
}

export interface ScenarioCtx {
  readonly game: Game;
  readonly rng: Rng;
  readonly player: PlayerSpec;
}

/** How a game pack wants to look, in three parts that mix freely. */
export interface ScenarioLook {
  artStyle?: string;
  bodyType?: string;
  faceType?: string;
}

/** A starting situation: a world (the city), who you are in it, and what happens first. */
export interface ScenarioDef {
  /** Optional shortcut to this starting situation on the title screen. */
  quickStart?: string;
  id: string;
  label: string;
  description: string;
  /** e.g. 'modern', 'city', 'realistic'. A setup wizard can filter by these. */
  tags?: string[];
  /**
   * The views this game is made for, as ids the front end knows ('side-2d', '3d', 'vn'…): the first is the one it opens
   * in, the rest can be switched to. Left out, every view is offered. Ids a front end doesn't know are skipped.
   */
  views?: readonly string[];
  /**
   * World options this story starts with, where they differ from their defaults: `{ 'combat.violence': 'training' }`
   * for one with no fighting in it. The player can still choose otherwise. Unknown ids are skipped.
   */
  options?: Readonly<Record<string, SettingValue>>;
  /**
   * How people and places look here until the player chooses otherwise, as ids the front end knows. Any part can be left
   * out, and unknown ids are skipped. `bodyType` and `faceType` name entries of core-life's `body-types` and `face-types`.
   */
  look?: ScenarioLook;
  setup(ctx: ScenarioCtx): void;
}

export type HookFn = (event: GameEvent, game: Game) => void;
