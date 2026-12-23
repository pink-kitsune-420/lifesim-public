// Pure, display-layer WorldViewMode definitions and persistence helpers.
// Kept rune-free so both Svelte components and Node/Vitest tests share one source of truth.

export type WorldViewMode = 'text' | '3d' | '2.5d' | 'side-2d' | 'top-down' | 'vn';

export interface WorldViewModeOption {
  id: WorldViewMode;
  label: string;
  shortLabel: string;
  turnFriendly: boolean;
  walkable: boolean;
}

export const WORLD_VIEW_MODE_STORAGE_KEY = 'lifesim.worldViewMode.v1';

export const WORLD_VIEW_MODES: readonly WorldViewModeOption[] = [
  { id: 'text', label: 'Text', shortLabel: 'Text', turnFriendly: true, walkable: false },
  { id: '3d', label: '3D World', shortLabel: '3D', turnFriendly: false, walkable: true },
  { id: '2.5d', label: '2.5D World', shortLabel: '2.5D', turnFriendly: false, walkable: true },
  { id: 'side-2d', label: '2D Side', shortLabel: 'Side', turnFriendly: false, walkable: true },
  { id: 'top-down', label: 'Top-Down', shortLabel: 'Top', turnFriendly: false, walkable: true },
  { id: 'vn', label: 'VN', shortLabel: 'VN', turnFriendly: true, walkable: false },
];

export function isWorldViewMode(value: unknown): value is WorldViewMode {
  return typeof value === 'string' && WORLD_VIEW_MODES.some((m) => m.id === value);
}

export function isTurnFriendlyWorldMode(mode: WorldViewMode): boolean {
  return mode === 'text' || mode === 'vn';
}

export function isWalkableWorldMode(mode: WorldViewMode): boolean {
  return mode === '3d' || mode === '2.5d' || mode === 'side-2d' || mode === 'top-down';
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
