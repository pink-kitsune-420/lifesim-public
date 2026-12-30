// Pure view-model helpers for the Illustrated 2D First-Person Station View (`LiveFirstPerson2D`).
// Adapts room backdrops, table surfaces, and warm/night lighting across all 13 packs without touching `game.rng`.

import { resolveWorldProfile } from '@lifesim/bundled';
import { partOfDay, type Game, type Id, type World } from '@lifesim/engine';

export interface Fpv2DTheme {
  backdropTop: string;
  backdropBottom: string;
  wallAccent: string;
  windowGlow: string;
  tableTop: string;
  tableEdge: string;
  lampGlow: string;
  eraLabel: string;
  isNight: boolean;
}

export interface Fpv2DHandPalette {
  skin: string;
  skinShade: string;
  sleeve: string;
  sleeveEdge: string;
  cuff: string;
}

const SKIN_PRESETS: Record<string, [string, string]> = {
  porcelain: ['#f4dfd2', '#d9b5a0'],
  fair: ['#efd0bc', '#cfa58d'],
  light: ['#e8c1a0', '#c49674'],
  warm: ['#d9a882', '#b37d57'],
  olive: ['#c99e75', '#9e754d'],
  tan: ['#ba8458', '#8f5e39'],
  brown: ['#8d5a3b', '#663c24'],
  deep: ['#5e3824', '#402415'],
};

const SLEEVE_PRESETS: Record<string, [string, string, string]> = {
  denim: ['#3b5f8a', '#243c59', '#6489b5'],
  hoodie: ['#475569', '#2b3441', '#94a3b8'],
  coat: ['#5c4b3b', '#382c22', '#8c745e'],
  red: ['#9b3b3b', '#632222', '#c86464'],
  green: ['#3b6b56', '#214233', '#6da188'],
};

function isHexColor(v: unknown): v is string {
  return typeof v === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(v.trim());
}

function darkenHex(hex: string, factor = 0.78): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.slice(0, 6);
  const r = Math.max(0, Math.min(255, Math.round(parseInt(full.slice(0, 2), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(full.slice(2, 4), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(full.slice(4, 6), 16) * factor)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

/** Resolve era- and time-of-day-matched backdrop and table colors for the 2D First-Person Station View. */
export function resolveFpv2DTheme(world: World): Fpv2DTheme {
  const kit = String(world.flags.worldKit ?? '');
  const era = resolveWorldProfile(world).eraFamily;
  const pod = partOfDay(world.time);
  const isNight = pod === 'night' || pod === 'evening';

  if (kit === 'station' || era === 'scifi') {
    return {
      backdropTop: isNight ? '#0a1220' : '#16243b',
      backdropBottom: isNight ? '#111d30' : '#1e3352',
      wallAccent: '#334155',
      windowGlow: isNight ? 'rgba(56, 189, 248, 0.16)' : 'rgba(125, 211, 252, 0.28)',
      tableTop: '#243447',
      tableEdge: '#0f172a',
      lampGlow: 'rgba(56, 189, 248, 0.22)',
      eraLabel: 'Orbital Deck',
      isNight,
    };
  }
  if (kit === 'primitive' || kit === 'medieval' || kit === 'ruined' || era === 'medieval' || era === 'arcane') {
    return {
      backdropTop: isNight ? '#1c120b' : '#312116',
      backdropBottom: isNight ? '#2c1b10' : '#4a3120',
      wallAccent: '#5a3a24',
      windowGlow: isNight ? 'rgba(251, 146, 60, 0.18)' : 'rgba(253, 224, 71, 0.22)',
      tableTop: '#6b4226',
      tableEdge: '#3e2414',
      lampGlow: 'rgba(251, 146, 60, 0.30)',
      eraLabel: era === 'arcane' ? 'Hearth & Sanctum' : 'Timber Hearth',
      isNight,
    };
  }
  if (era === 'industrial' || kit === 'industrial' || kit === 'steampunk') {
    return {
      backdropTop: isNight ? '#171412' : '#2a221d',
      backdropBottom: isNight ? '#261f1a' : '#3d3028',
      wallAccent: '#6b4f35',
      windowGlow: isNight ? 'rgba(245, 158, 11, 0.18)' : 'rgba(253, 230, 138, 0.24)',
      tableTop: '#5b3c25',
      tableEdge: '#2e1d11',
      lampGlow: 'rgba(245, 158, 11, 0.28)',
      eraLabel: 'Brass & Brick',
      isNight,
    };
  }
  return {
    backdropTop: isNight ? '#131826' : '#2c2520',
    backdropBottom: isNight ? '#1f2638' : '#43352b',
    wallAccent: '#5c4b3d',
    windowGlow: isNight ? 'rgba(148, 163, 184, 0.16)' : 'rgba(253, 230, 138, 0.28)',
    tableTop: '#7a5233',
    tableEdge: '#472d1a',
    lampGlow: isNight ? 'rgba(245, 185, 92, 0.26)' : 'rgba(254, 240, 138, 0.24)',
    eraLabel: 'Cozy Room',
    isNight,
  };
}

/** Resolve foreground 2D hand & sleeve colors from the character's actual visualLook/appearance. */
export function resolveFpv2DHandPalette(game: Game | null | undefined, actorId?: Id): Fpv2DHandPalette {
  const c = game && actorId ? game.world.characters[actorId] : game?.player;
  const vl = (c?.flags?.visualLook ?? {}) as Record<string, unknown>;
  const app = (c?.flags?.appearance ?? {}) as Record<string, unknown>;

  let skin = '#e8c1a0';
  let skinShade = '#c49674';
  const rawSkin = vl.skinTone ?? vl.skin ?? app.skin;
  if (isHexColor(rawSkin)) {
    skin = rawSkin;
    skinShade = darkenHex(rawSkin, 0.78);
  } else if (typeof rawSkin === 'string' && rawSkin.toLowerCase() in SKIN_PRESETS) {
    [skin, skinShade] = SKIN_PRESETS[rawSkin.toLowerCase()]!;
  }

  let sleeve = '#3b5f8a';
  let sleeveEdge = '#243c59';
  let cuff = '#6489b5';
  const rawShirt = vl.topColor ?? vl.shirtColor ?? app.topColor;
  const lookKey = typeof app.look === 'string' ? app.look.toLowerCase() : '';
  if (isHexColor(rawShirt)) {
    sleeve = rawShirt;
    sleeveEdge = darkenHex(rawShirt, 0.68);
    cuff = darkenHex(rawShirt, 1.12);
  } else if (lookKey in SLEEVE_PRESETS) {
    [sleeve, sleeveEdge, cuff] = SLEEVE_PRESETS[lookKey]!;
  }

  return { skin, skinShade, sleeve, sleeveEdge, cuff };
}
