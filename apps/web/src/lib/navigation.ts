import type { Game, RoomDef, RoomSpotDef } from '@lifesim/engine';
import {
  currentRoomOf,
  currentSpotOf,
  isUtilityCategory,
  resolveActionLaunchers,
  roomsOfPlace,
  type LauncherSurface,
  type ResolvedLauncher,
} from '@lifesim/bundled';
import type { ActionView } from './shortcuts';
import { ui, type PopKind } from './ui.svelte';

export interface LauncherBuckets {
  all: ResolvedLauncher[];
  venue: ResolvedLauncher[];
  placeTools: ResolvedLauncher[];
}

export function launchersForView(
  game: Game,
  view: ActionView,
  surface: LauncherSurface,
  opts: { room?: RoomDef | null; spot?: RoomSpotDef | null } = {},
): LauncherBuckets {
  const place = game.place(game.player.location);
  const rooms = roomsOfPlace(place);
  const room = opts.room !== undefined ? opts.room : rooms.length > 1 ? (currentRoomOf(game, place.id) ?? null) : null;
  const spot = opts.spot !== undefined ? opts.spot : rooms.length > 1 ? (currentSpotOf(game, place.id) ?? null) : null;
  const shopCat = view.localCategories.find((c) => c.label === 'Shop' && c.totalCount > 0);
  const gamesCat = view.localCategories.find((c) => c.label === 'Games' && c.enabledCount > 0);

  const all = resolveActionLaunchers({
    game,
    place,
    room,
    spot,
    surface,
    hasShop: !!shopCat,
    shopCount: shopCat?.totalCount ?? 0,
    hasGames: !!gamesCat,
    gameCount: gamesCat?.enabledCount ?? 0,
  });

  // Only show Room Art in places with multiple rooms (keeps single-room venues crisp)
  const filtered = all.filter((l) => l.id !== 'core.room-art' || rooms.length > 1);

  return {
    all: filtered,
    venue: filtered.filter((l) => l.group === 'venue'),
    placeTools: filtered.filter((l) => l.group === 'place-tool'),
  };
}

const CATEGORY_LAUNCHER_IDS: Record<string, readonly string[]> = {
  Needs: ['core.kitchen'],
  Home: ['core.kitchen', 'core.storage'],
  Shop: ['core.shop'],
  Games: ['core.games'],
  Fitness: ['core.train'],
  Health: ['core.health'],
  Building: ['building.board'],
};

/** Contextual launcher(s) to surface at the top of a drilled-in category branch in ActPop. */
export function launchersForCategory(game: Game, view: ActionView, categoryLabel: string | undefined): ResolvedLauncher[] {
  if (!categoryLabel) return [];
  const ids = CATEGORY_LAUNCHER_IDS[categoryLabel];
  if (!ids?.length) return [];
  const { all } = launchersForView(game, view, 'act');
  return all.filter((l) => ids.includes(l.id));
}

export function splitLocalCategories(game: Game, view: ActionView) {
  const main = view.localCategories.filter((c) => !isUtilityCategory(game, c.label));
  const utility = view.localCategories.filter((c) => isUtilityCategory(game, c.label));
  return { main, utility };
}

const CATEGORY_ICONS: Record<string, string> = {
  Work: '💼',
  Learning: '📚',
  Order: '☕',
  Shop: '🛒',
  Needs: '✨',
  Health: '🩺',
  Fitness: '💪',
  Clothes: '👕',
  Leisure: '🌿',
  Games: '🎲',
  Skills: '🧠',
  Home: '🏠',
  Bank: '🏦',
  Goals: '🎯',
  Phone: '📱',
  Time: '⏳',
};

const LAUNCHER_ICONS: Record<string, string> = {
  'core.kitchen': '🍳',
  'core.train': '💪',
  'core.health': '🩺',
  'core.shop': '🛒',
  'core.games': '🎲',
  'core.storage': '📦',
  'core.furnish': '🛋️',
  'core.room-art': '🎨',
  'building.board': '📐',
};

const TOOL_SUBTITLES: Record<string, string> = {
  'core.storage': 'Fridge, pantry & closets',
  'core.furnish': 'Place & arrange furniture',
  'core.room-art': 'Generate room visuals',
};

export function categoryIcon(label: string): string {
  return CATEGORY_ICONS[label] ?? '•';
}

export function launcherIcon(id: string): string {
  return LAUNCHER_ICONS[id] ?? '✦';
}

export function toolSubtitle(tool: ResolvedLauncher): string {
  return tool.subtitle || TOOL_SUBTITLES[tool.id] || 'Open tool';
}

/** Honest count text for a category tile — includes openable hub launchers so usable hubs never look dead. */
export function categoryReadyMeta(
  game: Game,
  view: ActionView,
  cat: { label: string; enabledCount: number; blockedCount: number },
): { readyCount: number; text: string; allLocked: boolean } {
  const hubCount = launchersForCategory(game, view, cat.label).length;
  const readyCount = cat.enabledCount + hubCount;
  if (readyCount > 0) {
    return {
      readyCount,
      text: cat.enabledCount > 0 ? String(readyCount) : 'Open',
      allLocked: false,
    };
  }
  return {
    readyCount: 0,
    text: cat.blockedCount ? `${cat.blockedCount} locked` : '0',
    allLocked: cat.blockedCount > 0,
  };
}

export function openLauncher(launcher: ResolvedLauncher, fromEl?: HTMLElement | null): void {
  if (launcher.target.kind === 'room-art') {
    ui.openPictures('room');
    return;
  }
  ui.open(launcher.target.kind as PopKind, fromEl ?? null, launcher.target.id ? { id: launcher.target.id } : {});
}

export interface DynamicHubTool {
  id: string;
  label: string;
  summary: string;
  icon: string;
  group: 'character' | 'world';
  open: (fromEl?: HTMLElement | null) => void;
}

const HUB_ICON_MAP: Record<string, string> = {
  me: '👤',
  health: '🩺',
  director: '🎬',
  journal: '📖',
  people: '👥',
  money: '💳',
  jobs: '💼',
  goals: '🎯',
  web: '🌐',
  settings: '⚙️',
};

/** Derive dynamic Life & World tool tiles from `game.hubSections()` plus core modal hubs. */
export function hubToolsFor(game: Game): DynamicHubTool[] {
  const sections = game.hubSections();
  const out: DynamicHubTool[] = [
    {
      id: 'health',
      label: 'Health & Mind',
      summary: 'Vitals, meds, traits & identity',
      icon: '🩺',
      group: 'character',
      open: (el) => ui.open('health', el ?? null),
    },
    {
      id: 'director',
      label: 'Story Director',
      summary: 'Tone, custom scenes & calendar',
      icon: '🎬',
      group: 'world',
      open: (el) => ui.openPause('director', el ?? undefined),
    },
  ];
  const seen = new Set<string>(['health', 'director']);
  for (const s of sections) {
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    const label = s.id === 'me' ? 'Profile & Skills' : s.id === 'settings' ? 'Settings & Mods' : s.id === 'journal' ? 'Journal & Calendar' : s.label;
    const summary = s.summary || (s.id === 'me' ? 'Stats, skills & habits' : s.id === 'settings' ? 'Activity mode, density & saves' : 'Open section');
    const group: 'character' | 'world' = s.id === 'me' || s.id === 'goals' ? 'character' : 'world';
    out.push({
      id: s.id,
      label,
      summary,
      icon: HUB_ICON_MAP[s.id] ?? '✦',
      group,
      open: (el) => ui.openPause(s.id, el ?? undefined),
    });
  }
  return out;
}
