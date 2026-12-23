import type { Game, ModApi, Place, RoomDef, RoomSpotDef } from '@lifesim/engine';
import { clinicalVisibility, feltSymptomsOf } from './clinical';
import { checkRecipe, ownedAppliances, recipesOf } from './cooking';
import { todaysScheduledRoutines } from './exercises';
import { vitalsReport } from './food-health';
import { chronicHealthReport } from './health-conditions';
import { placeVenueKind, trainingReport } from './training';

export type ActionCategoryGroup = 'purpose' | 'body' | 'living' | 'utility';

export interface ActionCategoryDef {
  id: string;
  label?: string;
  group: ActionCategoryGroup;
  order: number;
  chore?: boolean;
  description?: string;
}

/**
 * Canonical action categories ordered into four predictable life pillars:
 * 1. Purpose & Place (`Work`, `Learning`, `Order`, `Shop`)
 * 2. Body & Care (`Needs`, `Health`, `Fitness`, `Clothes`, `Grooming`, `Clinic & Salon`)
 * 3. Living & Fun (`Leisure`, `Games`, `Skills`, `Home`, `Items`, `Bank`, `Goals`)
 * 4. Utility (`Phone`, `Time`) — always separated cleanly at the end
 */
export const CANONICAL_ACTION_CATEGORIES: readonly ActionCategoryDef[] = [
  { id: 'Work', group: 'purpose', order: 10, description: 'Shifts, freelance work, and job applications' },
  { id: 'Learning', group: 'purpose', order: 20, description: 'Classes, courses, lessons, and exams' },
  { id: 'Order', group: 'purpose', order: 30, description: 'Served food and drinks at cafés, bars, and eateries' },
  { id: 'Shop', group: 'purpose', order: 40, chore: true, description: 'Groceries, gear, pharmacy items, and vehicles' },

  { id: 'Needs', group: 'body', order: 50, chore: true, description: 'Eating, hydrating, sleeping, and personal upkeep' },
  { id: 'Health', group: 'body', order: 60, description: 'Medications, GP visits, bloodwork, and clinical care' },
  { id: 'Fitness', group: 'body', order: 70, description: 'Workouts, routines, jogging, self-training, and dojo classes' },
  { id: 'Clothes', group: 'body', order: 80, chore: true, description: 'Outfits, grooming, hair, and laundry' },

  { id: 'Grooming', group: 'body', order: 82, chore: true, description: 'Shaving, trimming and waxing' },
  { id: 'Clinic & Salon', group: 'body', order: 84, description: 'Professional hair removal services' },

  { id: 'Leisure', group: 'living', order: 90, description: 'Relaxing, walking, hobbies, and everyday downtime' },
  { id: 'Games', group: 'living', order: 100, description: 'Board games, card tables, and solo games' },
  { id: 'Skills', group: 'living', order: 110, description: 'Independent study, practice, and focused desk work' },
  { id: 'Home', group: 'living', order: 120, chore: true, description: 'Dishes, home setup, and household upkeep' },
  { id: 'Items', group: 'living', order: 125, chore: true, description: 'Putting things down and picking them up' },
  { id: 'Bank', group: 'living', order: 130, description: 'Deposits, withdrawals, and loans' },
  { id: 'Goals', group: 'living', order: 140, description: 'Life aspirations and personal goals' },

  { id: 'Phone', group: 'utility', order: 200, description: 'Texts, rent, bills, and calls' },
  { id: 'Time', group: 'utility', order: 210, description: 'Waiting and passing the evening' },
] as const;

export const CANONICAL_MENU_ORDER: readonly string[] = CANONICAL_ACTION_CATEGORIES.map((c) => c.id);

export type LauncherGroup = 'venue' | 'place-tool';
export type LauncherSurface = 'rail' | 'act' | 'spot' | 'dock';

export type LauncherTargetKind = 'kitchen' | 'train' | 'health' | 'shop' | 'games' | 'storage' | 'furnish' | 'room-art';

export interface LauncherContext {
  game: Game;
  place: Place;
  room: RoomDef | null;
  spot: RoomSpotDef | null;
  surface: LauncherSurface;
  hasShop: boolean;
  shopCount: number;
  hasGames: boolean;
  gameCount: number;
}

export interface ResolvedLauncher {
  id: string;
  group: LauncherGroup;
  priority: number;
  label: string;
  compactLabel?: string;
  subtitle?: string;
  badge?: string;
  tone?: 'accent' | 'warn' | 'good' | 'muted';
  target: {
    kind: LauncherTargetKind | (string & {});
    id?: string;
  };
}

export interface ActionLauncherDef {
  id: string;
  group: LauncherGroup;
  priority: number;
  surfaces?: readonly LauncherSurface[];
  resolve(ctx: LauncherContext): Omit<ResolvedLauncher, 'id' | 'group' | 'priority'> | null;
}

const KITCHEN_SPOTS = new Set(['stove', 'counter', 'kitchen', 'dining', 'table', 'sink']);
const STORAGE_SPOTS = new Set(['fridge', 'freezer', 'pantry', 'closet', 'wardrobe', 'dresser', 'shelf', 'storage', 'entryway']);
const TRAIN_SPOTS = new Set(['workout', 'mats', 'ring', 'weights', 'bag', 'cardio', 'studio', 'equipment', 'floor', 'yard', 'living', 'rug']);
const HEALTH_SPOTS = new Set(['exam', 'counter', 'desk', 'reception', 'pharmacy', 'vanity', 'mirror', 'sink', 'bathroom']);
const SHOP_SPOTS = new Set(['counter', 'register', 'shelves', 'display', 'till', 'bar']);
const GAME_SPOTS = new Set(['table', 'board', 'couch', 'lounge', 'arcade', 'booth']);
const CLINIC_TAGS = new Set(['clinic', 'health', 'hospital', 'pharmacy', 'medical', 'doctor']);

function isPlayerHome(game: Game, place: Place): boolean {
  return place.id === game.player.homeId;
}

function hasKitchenHere(game: Game, place: Place): boolean {
  if (isPlayerHome(game, place)) return true;
  if (place.tags.includes('kitchen')) return true;
  return ownedAppliances(game, game.player.id, place.id).size > 0;
}

function spotMatches(spot: RoomSpotDef | null, set: Set<string>): boolean {
  if (!spot) return false;
  const id = spot.id.toLowerCase();
  const name = spot.name.toLowerCase();
  for (const key of set) {
    if (id.includes(key) || name.includes(key)) return true;
  }
  return false;
}

export const BUILTIN_ACTION_LAUNCHERS: readonly ActionLauncherDef[] = [
  {
    id: 'core.kitchen',
    group: 'venue',
    priority: 10,
    surfaces: ['rail', 'act', 'spot', 'dock'],
    resolve(ctx) {
      if (!hasKitchenHere(ctx.game, ctx.place)) return null;
      if (ctx.surface === 'spot') {
        const atKitchenSpot = spotMatches(ctx.spot, KITCHEN_SPOTS) || (ctx.room?.id === 'kitchen' && !spotMatches(ctx.spot, STORAGE_SPOTS));
        if (!atKitchenSpot) return null;
      }
      const readyCount = recipesOf(ctx.game).filter((r) => checkRecipe(ctx.game, ctx.game.player.id, r).ok).length;
      return {
        label: 'Open Kitchen…',
        compactLabel: 'Open Kitchen…',
        subtitle: readyCount > 0 ? `${readyCount} recipe${readyCount === 1 ? '' : 's'} ready to cook` : 'Cook, meal prep & fridge',
        target: { kind: 'kitchen' },
      };
    },
  },
  {
    id: 'core.train',
    group: 'venue',
    priority: 20,
    surfaces: ['rail', 'act', 'spot', 'dock'],
    resolve(ctx) {
      const venue = placeVenueKind(ctx.place, ctx.game.player.id);
      if (!venue) return null;
      if (ctx.surface === 'spot') {
        const atTrainRoom = ctx.room?.id === 'studio' || ctx.room?.id === 'gym' || ctx.room?.id === 'dojo' || ctx.room?.id === 'living';
        if (!spotMatches(ctx.spot, TRAIN_SPOTS) && !atTrainRoom) return null;
      }
      const report = trainingReport(ctx.game, ctx.game.player.id);
      const liveClass = report.classesNow.find((c) => c.canJoinNow);
      const todayRoutine = todaysScheduledRoutines(ctx.game, ctx.game.player.id)[0];
      const label = venue === 'dojo' ? 'Dojo Training & Classes…' : venue === 'gym' ? 'Gym Training & Classes…' : 'Open Training & Routines…';
      const subtitle = liveClass
        ? `Live now: ${liveClass.label}`
        : todayRoutine
          ? `Today: ${todayRoutine.name}`
          : venue === 'dojo'
            ? 'Classes, belts & sparring'
            : 'Routines, exercises & styles';
      return {
        label,
        compactLabel: 'Routines & Training…',
        subtitle,
        badge: liveClass ? 'Live' : undefined,
        tone: liveClass ? 'good' : 'accent',
        target: { kind: 'train' },
      };
    },
  },
  {
    id: 'core.health',
    group: 'venue',
    priority: 25,
    surfaces: ['rail', 'act', 'spot', 'dock'],
    resolve(ctx) {
      const atMedicalVenue = ctx.place.tags.some((t) => CLINIC_TAGS.has(t));
      const v = vitalsReport(ctx.game, ctx.game.player.id);
      const vis = clinicalVisibility(ctx.game, ctx.game.player.id);
      const chronic = chronicHealthReport(ctx.game, ctx.game.player.id).filter((c) => c.active);
      const flaring = chronic.find((c) => c.status === 'flaring');
      const syms = feltSymptomsOf(ctx.game, ctx.game.player.id).filter((s) => s.severity !== 'positive');
      const urgent = !!flaring || v.cycle.doseDue || syms.length > 0;
      if (!atMedicalVenue && !urgent) return null;
      if (ctx.surface === 'spot' && !spotMatches(ctx.spot, HEALTH_SPOTS)) return null;

      let subtitle = 'Checkups, labs & vitals';
      let badge: string | undefined;
      let tone: ResolvedLauncher['tone'] = 'accent';
      if (flaring) {
        subtitle = `${flaring.def.label} flare${syms.length > 1 ? ` · ${syms.length} symptoms` : ''}`;
        badge = 'Flare';
        tone = 'warn';
      } else if (v.cycle.doseDue) {
        subtitle = 'HRT dose due';
        badge = 'Due';
        tone = 'warn';
      } else if (syms.length > 0) {
        subtitle = `${syms.length} active symptom${syms.length === 1 ? '' : 's'}${vis.realisticLabs && !vis.labsKnown ? ' · See GP' : ''}`;
        tone = 'warn';
      } else if (vis.realisticLabs && !vis.labsKnown) {
        subtitle = 'Book GP checkup & bloodwork';
      }
      return {
        label: atMedicalVenue ? 'Open Health & Clinic…' : 'Open Health & Vitals…',
        compactLabel: atMedicalVenue ? 'Health & Clinic…' : 'Health & Vitals…',
        subtitle,
        badge,
        tone,
        target: { kind: 'health' },
      };
    },
  },
  {
    id: 'core.shop',
    group: 'venue',
    priority: 30,
    surfaces: ['rail', 'act', 'spot', 'dock'],
    resolve(ctx) {
      if (!ctx.hasShop) return null;
      if (ctx.surface === 'spot' && !spotMatches(ctx.spot, SHOP_SPOTS)) return null;
      return {
        label: 'Browse shop…',
        compactLabel: 'Browse shop…',
        subtitle: ctx.shopCount > 0 ? `${ctx.shopCount} item${ctx.shopCount === 1 ? '' : 's'} available` : 'Browse items & orders',
        target: { kind: 'shop' },
      };
    },
  },
  {
    id: 'core.games',
    group: 'venue',
    priority: 40,
    surfaces: ['rail', 'act', 'spot', 'dock'],
    resolve(ctx) {
      if (!ctx.hasGames) return null;
      if (ctx.surface === 'spot' && !spotMatches(ctx.spot, GAME_SPOTS)) return null;
      return {
        label: 'Play a game…',
        compactLabel: 'Play a game…',
        subtitle: ctx.gameCount > 0 ? `${ctx.gameCount} game${ctx.gameCount === 1 ? '' : 's'} here` : 'Table & solo games',
        target: { kind: 'games' },
      };
    },
  },
  {
    id: 'core.storage',
    group: 'place-tool',
    priority: 50,
    surfaces: ['rail', 'act', 'spot'],
    resolve(ctx) {
      if (!isPlayerHome(ctx.game, ctx.place)) return null;
      if (ctx.surface === 'spot' && !spotMatches(ctx.spot, STORAGE_SPOTS)) return null;
      const spotId = ctx.spot?.id.toLowerCase() ?? '';
      const roomId = ctx.room?.id.toLowerCase() ?? '';
      if (spotId.includes('freezer')) {
        return {
          label: 'Storage & Freezer…',
          compactLabel: 'Fridge & Freezer…',
          subtitle: 'Frozen meals & long-term stock',
          target: { kind: 'storage', id: 'freezer' },
        };
      }
      if (spotId.includes('fridge') || spotId.includes('pantry') || roomId === 'kitchen') {
        return {
          label: 'Storage & Fridge…',
          compactLabel: 'Fridge & Pantry…',
          subtitle: 'Fridge, freezer & pantry stock',
          target: { kind: 'storage', id: spotId.includes('pantry') ? 'pantry' : 'fridge' },
        };
      }
      if (spotId.includes('closet') || spotId.includes('wardrobe') || spotId.includes('dresser') || roomId === 'bedroom') {
        return {
          label: 'Wardrobe & Storage…',
          compactLabel: 'Wardrobe & Outfits…',
          subtitle: 'Outfits, clothes & bedroom stash',
          target: { kind: 'storage', id: 'closet' },
        };
      }
      return {
        label: 'Storage & Stash…',
        compactLabel: 'Storage & Stash…',
        subtitle: 'Fridge, closet & home containers',
        target: { kind: 'storage', id: 'general' },
      };
    },
  },
  {
    id: 'core.furnish',
    group: 'place-tool',
    priority: 60,
    surfaces: ['rail', 'act', 'spot'],
    resolve(ctx) {
      if (!isPlayerHome(ctx.game, ctx.place) || ctx.place.tags.includes('dorm')) return null;
      return {
        label: 'Furnish Home…',
        compactLabel: 'Furnish…',
        subtitle: 'Place furniture & gym gear',
        target: { kind: 'furnish' },
      };
    },
  },
  {
    id: 'core.room-art',
    group: 'place-tool',
    priority: 70,
    surfaces: ['rail', 'act'],
    resolve() {
      return {
        label: 'Room Art…',
        compactLabel: 'Room Art…',
        subtitle: 'Backdrops & room pictures',
        target: { kind: 'room-art' },
      };
    },
  },
];

export function registerActionCategory(api: ModApi, def: ActionCategoryDef): void {
  api.registry<ActionCategoryDef>('action-categories').add(def);
}

export function registerActionLauncher(api: ModApi, def: ActionLauncherDef): void {
  api.registry<ActionLauncherDef>('action-launchers').add(def);
}

export function actionCategoriesOf(game: Game): ActionCategoryDef[] {
  const reg = game.content.customRegistry<ActionCategoryDef>('action-categories');
  const defs = reg?.all().length ? reg.all() : [...CANONICAL_ACTION_CATEGORIES];
  return [...defs].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

export function resolveActionCategoryOrder(game: Game): string[] {
  return actionCategoriesOf(game).map((c) => c.id);
}

export function actionCategoryMeta(game: Game, categoryId: string): ActionCategoryDef | undefined {
  return (
    game.content.customRegistry<ActionCategoryDef>('action-categories')?.get(categoryId) ??
    CANONICAL_ACTION_CATEGORIES.find((c) => c.id === categoryId)
  );
}

export function isUtilityCategory(game: Game, categoryId: string): boolean {
  return actionCategoryMeta(game, categoryId)?.group === 'utility';
}

export function resolveActionLaunchers(ctx: LauncherContext): ResolvedLauncher[] {
  const reg = ctx.game.content.customRegistry<ActionLauncherDef>('action-launchers');
  const defs = reg?.all().length ? reg.all() : [...BUILTIN_ACTION_LAUNCHERS];
  const out: ResolvedLauncher[] = [];
  for (const def of defs) {
    if (def.surfaces && !def.surfaces.includes(ctx.surface)) continue;
    const resolved = def.resolve(ctx);
    if (!resolved) continue;
    out.push({
      id: def.id,
      group: def.group,
      priority: def.priority,
      ...resolved,
    });
  }
  return out.sort((a, b) => a.priority - b.priority || a.label.localeCompare(b.label));
}

export function registerNavigationSystem(api: ModApi): void {
  const categories = api.defineRegistry<ActionCategoryDef>('action-categories');
  for (const def of CANONICAL_ACTION_CATEGORIES) categories.add(def);

  const launchers = api.defineRegistry<ActionLauncherDef>('action-launchers');
  for (const def of BUILTIN_ACTION_LAUNCHERS) launchers.add(def);
}
