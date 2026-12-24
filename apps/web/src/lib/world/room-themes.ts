import type { Place, RoomDef } from '@lifesim/engine';

export type RoomTemplateKind =
  | 'bedroom'
  | 'living'
  | 'kitchen'
  | 'bathroom'
  | 'study'
  | 'cafe'
  | 'bar'
  | 'gym'
  | 'dojo'
  | 'clinic'
  | 'office'
  | 'library'
  | 'store'
  | 'cave'
  | 'outdoors';

export interface RoomThemePalette {
  templateKind: RoomTemplateKind;
  floorHex: string;
  floorAccentHex: string;
  wallHex: string;
  trimHex: string;
  ceilingHex: string;
  rugHex?: string;
  hasWindow: boolean;
  isOutdoor: boolean;
  /** No light of its own, day or night: only what you bring and what glows. */
  dark?: boolean;
  /** Bare rock: no boards, panels or skirting. */
  bare?: boolean;
}

export const ROOM_THEME_PRESETS: Record<RoomTemplateKind, RoomThemePalette> = {
  bedroom: {
    templateKind: 'bedroom',
    floorHex: '#b8946e',
    floorAccentHex: '#9a7753',
    wallHex: '#ebe3da',
    trimHex: '#f7f3ee',
    ceilingHex: '#f5f1eb',
    rugHex: '#8d6e82',
    hasWindow: true,
    isOutdoor: false,
  },
  living: {
    templateKind: 'living',
    floorHex: '#c4a27b',
    floorAccentHex: '#a5845d',
    wallHex: '#e7e2d8',
    trimHex: '#f4f0e8',
    ceilingHex: '#f4efe7',
    rugHex: '#5c7c89',
    hasWindow: true,
    isOutdoor: false,
  },
  kitchen: {
    templateKind: 'kitchen',
    floorHex: '#dfe5ea',
    floorAccentHex: '#b7c2cc',
    wallHex: '#edf2f4',
    trimHex: '#cbd5e1',
    ceilingHex: '#f8fafc',
    hasWindow: true,
    isOutdoor: false,
  },
  bathroom: {
    templateKind: 'bathroom',
    floorHex: '#cde3e8',
    floorAccentHex: '#95bac4',
    wallHex: '#e2eff2',
    trimHex: '#ffffff',
    ceilingHex: '#f3f9fb',
    rugHex: '#6fa4b2',
    hasWindow: false,
    isOutdoor: false,
  },
  study: {
    templateKind: 'study',
    floorHex: '#8b6345',
    floorAccentHex: '#6d4b32',
    wallHex: '#d9d2c5',
    trimHex: '#5c412d',
    ceilingHex: '#eae3d6',
    rugHex: '#6c3c44',
    hasWindow: true,
    isOutdoor: false,
  },
  cafe: {
    templateKind: 'cafe',
    floorHex: '#b88b62',
    floorAccentHex: '#8a6240',
    wallHex: '#d6a488',
    trimHex: '#5c3c2e',
    ceilingHex: '#efe5dc',
    rugHex: '#7d4f3c',
    hasWindow: true,
    isOutdoor: false,
  },
  bar: {
    templateKind: 'bar',
    floorHex: '#5c4334',
    floorAccentHex: '#3f2c21',
    wallHex: '#593b39',
    trimHex: '#2e1f1e',
    ceilingHex: '#3b2e32',
    hasWindow: false,
    isOutdoor: false,
  },
  gym: {
    templateKind: 'gym',
    floorHex: '#3c434f',
    floorAccentHex: '#252a33',
    wallHex: '#cfd6df',
    trimHex: '#334155',
    ceilingHex: '#e2e8f0',
    hasWindow: true,
    isOutdoor: false,
  },
  dojo: {
    templateKind: 'dojo',
    floorHex: '#c8be82',
    floorAccentHex: '#99925a',
    wallHex: '#eee7d5',
    trimHex: '#4f3825',
    ceilingHex: '#f2ece0',
    hasWindow: true,
    isOutdoor: false,
  },
  clinic: {
    templateKind: 'clinic',
    floorHex: '#e4edf1',
    floorAccentHex: '#c2d3dc',
    wallHex: '#f3f8fa',
    trimHex: '#94b8c8',
    ceilingHex: '#ffffff',
    hasWindow: true,
    isOutdoor: false,
  },
  office: {
    templateKind: 'office',
    floorHex: '#737d8c',
    floorAccentHex: '#5a6370',
    wallHex: '#e2e6ec',
    trimHex: '#475569',
    ceilingHex: '#f1f5f9',
    hasWindow: true,
    isOutdoor: false,
  },
  library: {
    templateKind: 'library',
    floorHex: '#916d4c',
    floorAccentHex: '#6c4d32',
    wallHex: '#e4dcca',
    trimHex: '#5e432b',
    ceilingHex: '#f2ece0',
    rugHex: '#426b69',
    hasWindow: true,
    isOutdoor: false,
  },
  store: {
    templateKind: 'store',
    floorHex: '#e4dfd7',
    floorAccentHex: '#c9c1b6',
    wallHex: '#f5f2ec',
    trimHex: '#64748b',
    ceilingHex: '#ffffff',
    hasWindow: true,
    isOutdoor: false,
  },
  cave: {
    templateKind: 'cave',
    floorHex: '#7d7468',
    floorAccentHex: '#665f57',
    wallHex: '#6a6469',
    trimHex: '#4d484f',
    ceilingHex: '#4a464d',
    hasWindow: false,
    isOutdoor: false,
    dark: true,
    bare: true,
  },
  outdoors: {
    templateKind: 'outdoors',
    floorHex: '#6f9b64',
    floorAccentHex: '#b8b2a4',
    wallHex: '#96b9d8',
    trimHex: '#7c6b56',
    ceilingHex: '#9bd0f5',
    hasWindow: false,
    isOutdoor: true,
  },
};

export function resolveRoomThemePalette(place: Place | undefined, room: RoomDef): RoomThemePalette {
  return { ...ROOM_THEME_PRESETS[resolveRoomTemplateKind(place, room)] };
}

export function resolveRoomTemplateKind(place: Place | undefined, room: RoomDef): RoomTemplateKind {
  const token = `${room.id} ${room.kind} ${(room.tags ?? []).join(' ')} ${place?.kind ?? ''} ${place?.name ?? ''}`.toLowerCase();
  if (place?.viewpoint === 'exterior' || /\b(park|plaza|outdoor|street|garden)\b/.test(token)) return 'outdoors';
  // The room's own kind wins over the place name: the kitchen of a "Two-bed flat" is still a kitchen.
  const own = `${room.id} ${room.kind}`.toLowerCase();
  if (room.kind === 'cave') return 'cave';
  if (/\bkitchen\b/.test(own)) return 'kitchen';
  if (/\b(bathroom|locker)\b/.test(own)) return 'bathroom';
  if (/\bstudy\b/.test(own)) return 'study';
  if (/\b(living|cottage)\b/.test(own)) return 'living';
  if (/\b(bed|bedroom)\b/.test(token)) return 'bedroom';
  if (/\b(kitchen|cook|pantry)\b/.test(token)) return 'kitchen';
  if (/\b(bath|bathroom|shower|locker)\b/.test(token)) return 'bathroom';
  if (/\b(study|desk)\b/.test(token)) return 'study';
  if (/\b(dojo|tatami|martial)\b/.test(token)) return 'dojo';
  if (/\b(gym|weights|cardio|fitness)\b/.test(token)) return 'gym';
  if (/\b(cafe|coffee|espresso|patio|bakery)\b/.test(token)) return 'cafe';
  if (/\b(bar|pub|tavern|lounge)\b/.test(token) && !/\bliving\b/.test(token)) return 'bar';
  if (/\b(clinic|hospital|medical|pharmacy)\b/.test(token)) return 'clinic';
  if (/\b(library|stacks|books)\b/.test(token)) return 'library';
  if (/\b(store|shop|aisles|fitting|showroom|market)\b/.test(token)) return 'store';
  if (/\b(office|bank|work)\b/.test(token)) return 'office';
  return 'living';
}
