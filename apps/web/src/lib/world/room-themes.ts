import type { WorldKitId } from '@lifesim/bundled';
import type { Place, RoomDef } from '@lifesim/engine';
import { mix, shade } from './prop-parts';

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
  | 'sewer'
  | 'smithy'
  | 'hall'
  | 'chapel'
  | 'stable'
  | 'cellar'
  | 'dungeon'
  | 'loft'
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
  /** Walls of plaster between timbers, or of dressed stone, instead of painted panels. */
  finish?: 'timber' | 'stone';
  /** What is underfoot, where it isn't what this kind of room usually has. */
  floor?: FloorKind;
}
export type FloorKind = 'boards' | 'tiles' | 'mats' | 'rubber' | 'earth' | 'flags';
export function floorKind(theme: RoomThemePalette): FloorKind {
  if (theme.floor) return theme.floor;
  if (theme.bare) return 'earth';
  const k = theme.templateKind;
  if (k === 'kitchen' || k === 'bathroom' || k === 'clinic' || k === 'store') return 'tiles';
  return k === 'dojo' ? 'mats' : k === 'gym' ? 'rubber' : 'boards';
}
/** Flagstones over a patch of floor, counted in stones. Some are twice as wide. They repeat every four. */
export function flagstones(x0: number, x1: number, z0: number, z1: number): { x: number; z: number; w: number; tone: number }[] {
  const out: ReturnType<typeof flagstones> = [];
  const wrap = (n: number) => ((n % 4) + 4) % 4;
  for (let z = z0; z < z1; z++)
    for (let x = x0; x < x1; x++) {
      const [c, r] = [wrap(x), wrap(z)];
      const broad = (c + r * 2) % 4;
      const tone = (((c * 3 + r * 5) % 7) - 3) * 0.03;
      if (broad === 0) out.push({ x, z, w: 2, tone });
      else if (broad === 1) {
        // The stone beside covers this one, unless that is out of the patch.
        if (x === x0) out.push({ x: x - 1, z, w: 2, tone });
      } else out.push({ x, z, w: 1, tone });
    }
  return out;
}
/** Whether the lower wall is panelled. */
export const isPanelled = ({ bare, finish, templateKind: k }: RoomThemePalette): boolean =>
  !bare && !finish && k !== 'gym' && k !== 'store' && k !== 'office';

/** How far apart the posts of a timbered wall stand. Half a wall's height, so a square of texture repeats. */
const POSTS = 1.375;
/** The timbers or stones that show in a wall, along it from `lo` to `hi`. The same for every view. */
export function wallMarks(
  theme: RoomThemePalette,
  lo: number,
  hi: number,
  height: number,
): { a0: number; a1: number; y0: number; y1: number; c: string }[] {
  const out: ReturnType<typeof wallMarks> = [];
  const add = (a0: number, a1: number, y0: number, y1: number, c: string) => {
    if (a1 > lo && a0 < hi) out.push({ a0: Math.max(lo, a0), a1: Math.min(hi, a1), y0, y1, c });
  };
  if (theme.finish === 'timber') {
    add(lo, hi, 0, 0.36, shade(theme.wallHex, -0.34));
    add(lo, hi, 1.02, 1.13, theme.trimHex);
    for (let a = lo; a < hi + 0.1; a += POSTS) add(a - 0.09, a + 0.09, 0, height, theme.trimHex);
  } else if (theme.finish === 'stone') {
    const course = height / 7;
    for (let r = 0; r < 7; r++) {
      const long = POSTS / 2;
      for (let i = -1; lo + i * long < hi; i++) {
        const a = lo + (i + (r % 2) / 2) * long;
        add(
          a + 0.02,
          a + long - 0.02,
          r * course + 0.02,
          (r + 1) * course - 0.02,
          shade(theme.wallHex, (((r * 5 + (((i % 2) + 2) % 2) * 3) % 7) - 3) * 0.022),
        );
      }
    }
  }
  return out;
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
  sewer: {
    templateKind: 'sewer',
    floorHex: '#77705f',
    floorAccentHex: '#625c4f',
    wallHex: '#8a6656',
    trimHex: '#5e463c',
    ceilingHex: '#5a473f',
    hasWindow: false,
    isOutdoor: false,
    dark: true,
    bare: true,
    finish: 'stone',
    floor: 'flags',
  },
  smithy: {
    templateKind: 'smithy',
    floorHex: '#a39c90',
    floorAccentHex: '#8b8478',
    wallHex: '#958d84',
    trimHex: '#6b5a48',
    ceilingHex: '#7a6248',
    hasWindow: false,
    isOutdoor: false,
    finish: 'stone',
    floor: 'earth',
  },
  hall: {
    templateKind: 'hall',
    floorHex: '#a39c90',
    floorAccentHex: '#8b8478',
    wallHex: '#b3aca0',
    trimHex: '#6b5a48',
    ceilingHex: '#7a6248',
    hasWindow: true,
    isOutdoor: false,
    finish: 'stone',
    floor: 'flags',
  },
  chapel: {
    templateKind: 'chapel',
    floorHex: '#a39c90',
    floorAccentHex: '#8b8478',
    wallHex: '#cfc9bb',
    trimHex: '#6b5a48',
    ceilingHex: '#7a6248',
    hasWindow: false,
    isOutdoor: false,
    finish: 'stone',
    floor: 'flags',
  },
  stable: {
    templateKind: 'stable',
    floorHex: '#a39c90',
    floorAccentHex: '#8b8478',
    wallHex: '#b9966c',
    trimHex: '#6b5a48',
    ceilingHex: '#7a6248',
    hasWindow: true,
    isOutdoor: false,
    finish: 'timber',
    floor: 'earth',
  },
  cellar: {
    templateKind: 'cellar',
    floorHex: '#8d8880',
    floorAccentHex: '#77726b',
    wallHex: '#9c7a68',
    trimHex: '#6b5145',
    ceilingHex: '#5d4a40',
    hasWindow: false,
    isOutdoor: false,
    dark: true,
    finish: 'stone',
    floor: 'flags',
  },
  dungeon: {
    templateKind: 'dungeon',
    floorHex: '#807a72',
    floorAccentHex: '#6b665f',
    wallHex: '#8b857c',
    trimHex: '#5f5a53',
    ceilingHex: '#4c4843',
    hasWindow: false,
    isOutdoor: false,
    dark: true,
    finish: 'stone',
    floor: 'flags',
  },
  loft: {
    templateKind: 'loft',
    floorHex: '#94714f',
    floorAccentHex: '#775839',
    wallHex: '#cbbfa6',
    trimHex: '#6b5138',
    ceilingHex: '#7a6248',
    hasWindow: false,
    isOutdoor: false,
    finish: 'stone',
    floor: 'boards',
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

type Look = Partial<RoomThemePalette>;
const COTTAGE: Look = {
  wallHex: '#e9dcc0',
  trimHex: '#5a3f2b',
  ceilingHex: '#8a6a49',
  floorHex: '#94714f',
  floorAccentHex: '#775839',
  finish: 'timber',
  floor: 'boards',
};
const MASONRY: Look = {
  wallHex: '#b3aca0',
  trimHex: '#837b70',
  ceilingHex: '#6f5a45',
  floorHex: '#a39c90',
  floorAccentHex: '#8b8478',
  finish: 'stone',
  floor: 'flags',
};
const MEDIEVAL: Partial<Record<RoomTemplateKind, Look>> = {
  living: { ...COTTAGE, rugHex: '#8a5a48' },
  bedroom: { ...COTTAGE, rugHex: '#7d6a86' },
  kitchen: { ...COTTAGE, wallHex: '#dfcfae', floor: 'flags', floorHex: '#a2978a', floorAccentHex: '#8b8175' },
  bathroom: { ...MASONRY, wallHex: '#c2baab' },
  bar: { ...COTTAGE, wallHex: '#d9c094', trimHex: '#46301f', floorHex: '#7d5d41', floorAccentHex: '#5f4530' },
  study: { ...MASONRY, wallHex: '#cdc5b2', floor: 'boards', floorHex: '#8a6848', rugHex: '#6d4a4a' },
  library: { ...MASONRY, wallHex: '#c6bda9', floor: 'boards', floorHex: '#8a6848', rugHex: '#4f6a5c' },
  clinic: { ...COTTAGE, wallHex: '#e2e2c8' },
  store: { ...COTTAGE, wallHex: '#e4d3ac' },
  smithy: { ...MASONRY, wallHex: '#958d84', floor: 'earth', floorHex: '#7d6f60', floorAccentHex: '#6d6054' },
  stable: { ...COTTAGE, wallHex: '#b9966c', floor: 'earth', floorHex: '#b0935f', floorAccentHex: '#c9ac6c' },
  hall: MASONRY,
  cellar: { ...MASONRY, wallHex: '#a59d90' },
  dungeon: { ...MASONRY, wallHex: '#8d877e', floorHex: '#827c73', floorAccentHex: '#6e6961' },
  loft: { ...MASONRY, wallHex: '#bdb4a2', floor: 'boards', floorHex: '#8a6848' },
  chapel: { ...MASONRY, wallHex: '#cfc9bb', trimHex: '#a09786' },
};

/** Pale panels, dark trim and a hard floor. */
const PANELS: Look = {
  wallHex: '#c6d0d9',
  trimHex: '#46566b',
  ceilingHex: '#8794a2',
  floorHex: '#818d99',
  floorAccentHex: '#6a7784',
  floor: 'tiles',
};
const SCI_FI: Partial<Record<RoomTemplateKind, Look>> = {
  living: { ...PANELS, rugHex: '#3f6f80' },
  bedroom: { ...PANELS, wallHex: '#cdc9d8', rugHex: '#6a5f8c' },
  cafe: { ...PANELS, wallHex: '#5b6680', trimHex: '#2c3446', floorHex: '#59636f', floorAccentHex: '#4a535f' },
  bar: { ...PANELS, wallHex: '#4a5068', trimHex: '#262b3a', floorHex: '#4b5360', floorAccentHex: '#3d4450' },
  study: { ...PANELS, wallHex: '#b9c3cf', rugHex: '#4c5f86' },
  library: { ...PANELS, wallHex: '#b9c3cf', rugHex: '#4c5f86' },
  gym: { ...PANELS, floor: 'rubber' },
  dojo: { ...PANELS, floor: 'mats' },
};
/** Old rooms, patched: worn boards, faded paint, whatever wood came to hand. */
const PATCHED: Look = {
  wallHex: '#cbbfa4',
  trimHex: '#6f5a45',
  ceilingHex: '#a89c86',
  floorHex: '#8f7559',
  floorAccentHex: '#755d45',
  floor: 'boards',
};
const RUINED: Partial<Record<RoomTemplateKind, Look>> = {
  living: { ...PATCHED, rugHex: '#7d5a4c' },
  bedroom: { ...PATCHED, wallHex: '#bfb8a8', rugHex: '#5f6f73' },
  kitchen: { ...PATCHED, wallHex: '#c6c3a4', floor: 'tiles', floorHex: '#a59c8b', floorAccentHex: '#8a8172' },
  bathroom: { ...PATCHED, wallHex: '#b4bfb8', floor: 'tiles', floorHex: '#9da29c', floorAccentHex: '#858a84' },
  clinic: { ...PATCHED, wallHex: '#c5cfc4', trimHex: '#6d7d78', floor: 'tiles', floorHex: '#aeb0a4', floorAccentHex: '#96988c' },
  store: { ...PATCHED, wallHex: '#c4b48e', floor: 'tiles', floorHex: '#a09684', floorAccentHex: '#898070' },
  bar: { ...PATCHED, wallHex: '#a98c66', trimHex: '#4b3a2c' },
  cafe: { ...PATCHED, wallHex: '#b99f78' },
  library: { ...PATCHED, wallHex: '#b5b094', rugHex: '#56685f' },
  office: { ...PATCHED, wallHex: '#b7b5a6' },
};
/** Pale shell and woven floors, warm where a station is cold. */
const GROWN: Look = {
  wallHex: '#e2d3c4',
  trimHex: '#7d5f78',
  ceilingHex: '#b7a3b0',
  floorHex: '#a98f9a',
  floorAccentHex: '#8f7784',
  floor: 'boards',
};
const GROWN_ROOMS: Partial<Record<RoomTemplateKind, Look>> = {
  living: { ...GROWN, rugHex: '#3f8f8c' },
  bedroom: { ...GROWN, wallHex: '#d6c6d8', rugHex: '#c98352' },
  cafe: { ...GROWN, wallHex: '#d9bfa2' },
  bar: { ...GROWN, wallHex: '#8f7390', trimHex: '#5a4060' },
  clinic: { ...GROWN, wallHex: '#cfdcd2', trimHex: '#4c8d85', floor: 'tiles', floorHex: '#a9bcb4', floorAccentHex: '#8fa59c' },
  library: { ...GROWN, wallHex: '#cdbfd6', rugHex: '#4c7f9c' },
};
const LUNAR_LOOK: Look = {
  wallHex: '#c6cdd6',
  trimHex: '#4f5a68',
  ceilingHex: '#9aa4b2',
  floorHex: '#6c7480',
  floorAccentHex: '#565d68',
  floor: 'tiles',
};
const MARTIAN_LOOK: Look = {
  wallHex: '#d4b4a2',
  trimHex: '#6e4535',
  ceilingHex: '#ab8774',
  floorHex: '#7d5240',
  floorAccentHex: '#634032',
  floor: 'tiles',
};
const FEY_LOOK: Look = {
  wallHex: '#c6d6dc',
  trimHex: '#3f5a68',
  ceilingHex: '#6c8596',
  floorHex: '#4b6666',
  floorAccentHex: '#395050',
  floor: 'boards',
};
const PRIMITIVE_LOOK: Look = {
  wallHex: '#bda07e',
  trimHex: '#4f3822',
  ceilingHex: '#634930',
  floorHex: '#7c6244',
  floorAccentHex: '#6a5237',
  finish: 'stone',
  floor: 'mats',
};
const INDUSTRIAL_LOOK: Look = {
  wallHex: '#8d6452',
  trimHex: '#2f2926',
  ceilingHex: '#433833',
  floorHex: '#5b4e44',
  floorAccentHex: '#4a3f37',
  finish: 'stone',
  floor: 'boards',
};
const STEAMPUNK_LOOK: Look = {
  wallHex: '#a38060',
  trimHex: '#854d0e',
  ceilingHex: '#4a3525',
  floorHex: '#624833',
  floorAccentHex: '#4f3a29',
  finish: 'stone',
  floor: 'boards',
};
const SOLARPUNK_LOOK: Look = {
  wallHex: '#ecfdf5',
  trimHex: '#047857',
  ceilingHex: '#f0fdf4',
  floorHex: '#c7d9b7',
  floorAccentHex: '#a7c499',
  floor: 'tiles',
};
const ARCANE_LOOK: Look = {
  wallHex: '#3b3766',
  trimHex: '#ca8a04',
  ceilingHex: '#2e2b52',
  floorHex: '#4b4e6d',
  floorAccentHex: '#393b55',
  finish: 'stone',
  floor: 'flags',
};

const KIT_LOOKS: Record<WorldKitId, { rooms: Partial<Record<RoomTemplateKind, Look>>; usual: Look }> = {
  medieval: { rooms: MEDIEVAL, usual: COTTAGE },
  primitive: { rooms: {}, usual: PRIMITIVE_LOOK },
  industrial: { rooms: {}, usual: INDUSTRIAL_LOOK },
  steampunk: { rooms: {}, usual: STEAMPUNK_LOOK },
  solarpunk: { rooms: {}, usual: SOLARPUNK_LOOK },
  arcane: { rooms: {}, usual: ARCANE_LOOK },
  'sci-fi': { rooms: SCI_FI, usual: PANELS },
  ruined: { rooms: RUINED, usual: PATCHED },
  station: { rooms: SCI_FI, usual: PANELS },
  otherworld: { rooms: GROWN_ROOMS, usual: GROWN },
  lunar: { rooms: SCI_FI, usual: LUNAR_LOOK },
  martian: { rooms: GROWN_ROOMS, usual: MARTIAN_LOOK },
  fey: { rooms: GROWN_ROOMS, usual: FEY_LOOK },
};

/** The colours and surfaces of a kind of room, as the world it is in would build it. */
export function roomTheme(kind: RoomTemplateKind, kit?: WorldKitId | null): RoomThemePalette {
  const usual = ROOM_THEME_PRESETS[kind] ?? ROOM_THEME_PRESETS.living;
  if (!kit || usual.isOutdoor || usual.bare) return usual;
  const key = `${kit}:${kind}`;
  let made = kitRooms.get(key);
  if (!made) {
    const { rugHex: _rug, ...rest } = usual;
    kitRooms.set(key, (made = { ...rest, ...(KIT_LOOKS[kit].rooms[kind] ?? KIT_LOOKS[kit].usual) }));
  }
  return made;
}
/** The same room after nobody has been in to clean, or mend the roof, for a long while. */
export function derelictTheme(theme: RoomThemePalette): RoomThemePalette {
  if (theme.isOutdoor || theme.bare) return theme;
  const { rugHex: _rug, ...rest } = theme;
  return {
    ...rest,
    wallHex: mix(theme.wallHex, '#6f6c5e', 0.45),
    trimHex: mix(theme.trimHex, '#4d4a42', 0.5),
    ceilingHex: mix(theme.ceilingHex, '#5a574e', 0.5),
    floorHex: mix(theme.floorHex, '#6b6558', 0.45),
    floorAccentHex: mix(theme.floorAccentHex, '#565146', 0.45),
  };
}
const kitRooms = new Map<string, RoomThemePalette>();

export function resolveRoomThemePalette(place: Place | undefined, room: RoomDef, kit?: WorldKitId | null): RoomThemePalette {
  return { ...roomTheme(resolveRoomTemplateKind(place, room), kit) };
}

export function resolveRoomTemplateKind(place: Place | undefined, room: RoomDef): RoomTemplateKind {
  // Explicit underground/special room kinds win before place/tag regexes (e.g. street-mapped sewers carry `street:*` tags).
  if (room.kind === 'cave' || room.kind === 'smithy' || room.kind === 'hall' || room.kind === 'chapel' || room.kind === 'stable') return room.kind;
  if (room.kind === 'sewer' || room.kind === 'cellar' || room.kind === 'dungeon' || room.kind === 'loft') return room.kind;
  if (room.kind === 'crypt') return 'cellar';
  const token = `${room.id} ${room.kind} ${(room.tags ?? []).join(' ')} ${place?.kind ?? ''} ${place?.name ?? ''}`.toLowerCase();
  if (place?.viewpoint === 'exterior' || /\b(park|plaza|outdoor|street|garden)\b/.test(token)) return 'outdoors';
  // The room's own kind wins over the place name: the kitchen of a "Two-bed flat" is still a kitchen.
  const own = `${room.id} ${room.kind}`.toLowerCase();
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
