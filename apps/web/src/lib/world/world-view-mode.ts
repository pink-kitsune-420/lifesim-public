// Pure, display-layer WorldViewMode definitions and persistence helpers.
// Kept rune-free so both Svelte components and Node/Vitest tests share one source of truth.

export type WorldViewMode = 'text' | '3d' | '2.5d' | 'side-2d' | 'angled-2d' | 'top-down' | 'vn';

export interface WorldViewModeOption {
  id: WorldViewMode;
  label: string;
  shortLabel: string;
  turnFriendly: boolean;
  walkable: boolean;
  /** What the player can do in this view, so a game can offer only the views that suit it. */
  capabilities: WorldViewCapabilities;
}

export interface WorldViewCapabilities {
  /** Leaves the building: streets, other venues' doors, the streamed city. */
  openWorld: boolean;
  /** Bikes, scooters and cars on those streets. */
  ride: boolean;
  zoom: boolean;
}

const STILL: WorldViewCapabilities = { openWorld: false, ride: false, zoom: false };
const ROAM: WorldViewCapabilities = { openWorld: true, ride: true, zoom: true };

export const WORLD_VIEW_MODE_STORAGE_KEY = 'lifesim.worldViewMode.v1';

export const WORLD_VIEW_MODES: readonly WorldViewModeOption[] = [
  { id: 'text', label: 'Text', shortLabel: 'Text', turnFriendly: true, walkable: false, capabilities: STILL },
  { id: '3d', label: '3D World', shortLabel: '3D', turnFriendly: false, walkable: true, capabilities: ROAM },
  { id: '2.5d', label: '2.5D World', shortLabel: '2.5D', turnFriendly: false, walkable: true, capabilities: ROAM },
  { id: 'side-2d', label: '2D Side', shortLabel: 'Side', turnFriendly: false, walkable: true, capabilities: ROAM },
  { id: 'angled-2d', label: 'Angled 2D', shortLabel: 'Angled', turnFriendly: false, walkable: true, capabilities: ROAM },
  { id: 'top-down', label: 'Top-Down', shortLabel: 'Top', turnFriendly: false, walkable: true, capabilities: ROAM },
  { id: 'vn', label: 'VN', shortLabel: 'VN', turnFriendly: true, walkable: false, capabilities: STILL },
];

export function isWorldViewMode(value: unknown): value is WorldViewMode {
  return typeof value === 'string' && WORLD_VIEW_MODES.some((m) => m.id === value);
}

/** The views a game offers, its main one first; all of them when it names none that exist here. */
export function viewsOfGame(named: readonly string[] | undefined): readonly WorldViewMode[] {
  const known = [...new Set(named ?? [])].filter(isWorldViewMode);
  return known.length ? known : WORLD_VIEW_MODES.map((m) => m.id);
}

export function worldViewCapabilities(mode: WorldViewMode): WorldViewCapabilities {
  return WORLD_VIEW_MODES.find((m) => m.id === mode)?.capabilities ?? STILL;
}

export function isTurnFriendlyWorldMode(mode: WorldViewMode): boolean {
  return mode === 'text' || mode === 'vn';
}

export function isWalkableWorldMode(mode: WorldViewMode): boolean {
  return mode === '3d' || mode === '2.5d' || mode === 'side-2d' || mode === 'angled-2d' || mode === 'top-down';
}

/** Shared live multiplayer is only supported in real-time walkable modes. */
export function isMultiplayerSupportedMode(mode: WorldViewMode): boolean {
  return isWalkableWorldMode(mode);
}

export function readStoredWorldViewMode(storage?: Pick<Storage, 'getItem'> | null): WorldViewMode {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return 'text';
  try {
    const raw = store.getItem(WORLD_VIEW_MODE_STORAGE_KEY);
    if (raw === 'hybrid') return '3d';
    return isWorldViewMode(raw) ? raw : 'text';
  } catch {
    return 'text';
  }
}

export function persistWorldViewMode(mode: WorldViewMode, storage?: Pick<Storage, 'setItem'> | null): void {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return;
  try {
    store.setItem(WORLD_VIEW_MODE_STORAGE_KEY, mode);
  } catch {
    /* private mode / quota: session only */
  }
}
