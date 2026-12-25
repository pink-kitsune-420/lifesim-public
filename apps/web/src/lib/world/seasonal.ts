import { seasonOf, snowOn, waterOnGround, weatherOver, type Season } from '@lifesim/bundled';
import type { World } from '@lifesim/engine';
import { flowerAt, flowerPatch, limb, speck, type Habitat } from './plants';
import type { PropPart } from './prop-parts';

// What the time of year does to the land. Streets are laid out the same all year round; only the colours change, what
// is on the branches, and whether snow is lying. Every view draws these parts, so they all change together.

export interface Look {
  season: Season;
  snow: boolean;
  /** Roads and paving dark with rain. */
  wet?: boolean;
}
/** Null where there are no seasons. */
export function lookOf(world: World): Look | null {
  const season = seasonOf(world);
  if (!season) return null;
  const snow = snowOn(world);
  return { season, snow, wet: !snow && waterOnGround(world) > 0.05 };
}
export const lookKey = (l: Look | null): string => (l ? `${l.season}${l.snow ? '*' : ''}${l.wet ? '~' : ''}` : '');

/** How hard it blows: 0 is still, 1 a fresh breeze. */
const BLOWS: Record<string, number> = { sunny: 0.55, cloudy: 0.8, rain: 1.15, cold: 1.2, snow: 0.45, hot: 0.2 };
export const breezeOver = (world: World): number => BLOWS[(weatherOver(world) as { id?: string } | undefined)?.id ?? ''] ?? 0.55;

const SNOW = '#eef3f7';
const read = (c: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number];
const mix = (a: string, b: string, t: number): string => {
  const [p, q] = [read(a), read(b)];
  return `#${p
    .map((v, i) =>
      Math.round(v + (q[i]! - v) * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
};
const plain = (c: string) => /^#[0-9a-f]{6}$/i.test(c);
/** Anything that grows is greener than it is anything else. */
export function growing(c: string): boolean {
  if (!plain(c)) return false;
  const [r, g, b] = read(c);
  return g > r * 1.02 && g > b * 1.06;
}
const light = (c: string) => read(c).reduce((a, b) => a + b, 0) / 765;

/** Trees that drop their leaves, and what colour those are once they lie about. */
export const shedsAt = (kind: string, parts: readonly PropPart[], look: Look | null): string | undefined =>
  look?.season === 'autumn' && !look.snow && BARK[kind] ? parts.find((p) => p.s === 'leaves')?.c : undefined;

/** Grass through the year. Spring is as the land was painted. */
const TURF: Record<Season, [string, number]> = {
  spring: ['#86ae70', 0],
  summer: ['#a3ac5e', 0.38],
  autumn: ['#a8955a', 0.52],
  winter: ['#9b9a82', 0.62],
};
/** Leaves on their way down. */
const TURNING = ['#c9762f', '#d8a036', '#b4502e', '#a8842f', '#c98d2c'];
const BLOSSOM = ['#f0c6d2', '#f6e4e6', '#e9b3c6'];
const TWIGS = '#8d7b6c';
const BARK: Record<string, string> = { tree: '#6e4c34', oak: '#64482f', birch: '#cfc9bd' };

/** What a tree is without its leaves: a spray of twigs where each clump hung. */
function bareCrown(kind: string, crown: PropPart[], snow: boolean): PropPart[] {
  const c = BARK[kind] ?? TWIGS;
  const tips = snow ? mix(c, SNOW, 0.7) : mix(c, TWIGS, 0.5);
  return crown.flatMap((p) => {
    const [n, seed] = [kind === 'birch' ? 4 : 5, p.seed ?? 1];
    const out = Math.hypot(p.x, p.z) || 1;
    return Array.from({ length: n }, (_, i) => {
      // Up and outward from the end of the bough.
      const a = (i / n) * Math.PI * 2 + speck(seed, i) * 0.9;
      const [dx, dz] = [Math.cos(a) * p.w * 0.36 + (p.x / out) * p.w * 0.16, Math.sin(a) * p.w * 0.36 + (p.z / out) * p.w * 0.16];
      return limb(p.x * 0.94, p.y + p.h * 0.38, p.z * 0.94, dx, p.h * (0.34 + speck(seed, i + 9) * 0.3), dz, 0.055, tips, 0.25);
    });
  });
}

const hashed = (id: string) => {
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h;
};

export function seasonalGround(ground: PropPart[], look: Look): void {
  const [to, much] = TURF[look.season];
  for (const p of ground) {
    if (!plain(p.c)) continue;
    const green = growing(p.c);
    if (green && much) p.c = mix(p.c, to, much);
    if (look.wet && !green) {
      const [r, , b] = read(p.c);
      // Pale paint stays pale.
      if (b <= r * 1.35) p.c = mix(p.c, '#1f2833', light(p.c) > 0.85 ? 0.06 : 0.2);
    }
    if (!look.snow) continue;
    // Deep on the grass, trodden and driven to slush where people go. Water is left as it is.
    const [r, , b] = read(p.c);
    if (green) p.c = mix(p.c, SNOW, 0.86);
    else if (b <= r * 1.35) p.c = mix(p.c, SNOW, light(p.c) > 0.55 ? 0.5 : 0.36);
  }
}

const LEAFY = new Set(['tree', 'oak', 'birch', 'bush', 'hedge']);
const LOW = new Set(['grass', 'fern', 'reeds']);
/** Things snow settles on, and how much of it shows on top. */
const SETTLES: Record<string, number> = {
  rock: 0.7,
  crag: 0.6,
  bench: 0.55,
  car: 0.5,
  log: 0.7,
  stump: 0.7,
  hay: 0.6,
  crates: 0.45,
  cart: 0.4,
  'old-stone': 0.55,
  well: 0.4,
};

/** The same thing at this time of year. `id` settles which colour it turns, so it stays that one. */
export function seasonalParts(kind: string, id: string, parts: PropPart[], look: Look, habitat?: Habitat): PropPart[] {
  const { season, snow } = look;
  const h = hashed(id);
  if (kind === 'flowers' && habitat) {
    const which = snow ? null : flowerAt(habitat, season, h);
    if (which) return flowerPatch(which, 0.8, 0.7, h % 100000);
  }
  if (LEAFY.has(kind)) {
    const evergreen = kind === 'hedge';
    const hue =
      season === 'autumn' && !evergreen
        ? TURNING[h % TURNING.length]
        : season === 'spring' && kind === 'tree' && h % 4 === 0
          ? BLOSSOM[h % BLOSSOM.length]
          : undefined;
    const crown = parts.filter((p) => growing(p.c));
    const top = Math.max(0, ...crown.map((p) => p.y + p.h));
    if (season === 'winter' && BARK[kind] && crown.length) return [...parts.filter((p) => !growing(p.c)), ...bareCrown(kind, crown, snow)];
    return parts.flatMap((p) => {
      if (!growing(p.c)) return [p];
      let c = p.c;
      let shape = {};
      // Bare: what is left of the crown is a haze of twigs.
      if (season === 'winter' && !evergreen) {
        c = mix(p.c, TWIGS, 0.92);
        shape = { w: p.w * 0.72, d: p.d * 0.72, h: p.h * 0.72, y: p.y + p.h * 0.12 };
      } else if (hue) c = mix(mix(hue, TURNING[(p.seed ?? h) % TURNING.length]!, season === 'autumn' ? 0.35 : 0), p.c, 0.18);
      else if (season === 'summer') c = mix(p.c, '#3f7a3c', 0.22);
      if (snow) c = mix(c, SNOW, p.y + p.h >= top - 0.3 ? 0.78 : 0.4);
      return [{ ...p, ...shape, c }];
    });
  }
  if (kind === 'flowers') {
    if (season === 'autumn' || season === 'winter')
      return snow ? [] : parts.filter((p) => p.s !== 'ball' && p.s !== 'bloom').map((p) => ({ ...p, c: mix(p.c, '#a08f5c', 0.7), ...(p.cap ? { cap: mix(p.cap, '#a08f5c', 0.7) } : {}) })); // prettier-ignore
    return parts;
  }
  if (LOW.has(kind)) {
    const [to, much] = TURF[season];
    // Only the tips stand out of the snow.
    const turned = (c: string) => mix(mix(c, to, Math.min(1, much * 1.3)), SNOW, snow ? 0.45 : 0);
    return parts.map((p) => ({ ...p, c: turned(p.c), ...(p.cap ? { cap: turned(p.cap) } : {}), h: snow ? p.h * 0.7 : p.h }));
  }
  if (!snow) return parts;
  if (kind === 'pine') return parts.map((p) => (growing(p.c) ? { ...p, c: mix(p.c, SNOW, 0.45) } : p));
  const top = Math.max(0, ...parts.map((p) => p.y + p.h));
  if (kind === 'building')
    return parts.map((p) =>
      // Pitched roofs, and whatever lies flat and wide above head height.
      plain(p.c) && !p.glow && (p.s === 'gable' || (p.s === 'box' && p.y > 2.4 && p.h <= 0.4 && p.w > 2 && p.d > 2))
        ? { ...p, c: mix(p.c, SNOW, 0.84) }
        : p,
    );
  const settles = SETTLES[kind];
  if (!settles) return parts;
  return parts.map((p) => {
    if (!plain(p.c) || p.glow) return p;
    if (p.s === 'rock') return { ...p, cap: mix(p.cap ?? p.c, SNOW, 0.85) };
    return p.y + p.h >= top - 0.12 ? { ...p, c: mix(p.c, SNOW, settles) } : p;
  });
}
