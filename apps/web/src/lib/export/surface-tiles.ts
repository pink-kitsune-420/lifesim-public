import * as THREE from 'three';
import type { WallFinish } from '../world/prop-parts';

// The brick, wood, tile and cloth of the game as pictures that other programs can show. In the game they are worked out on
// the graphics card for every spot (see world/finish-3d.ts) and there is nothing to copy; here the same patterns are
// written into tiles that join on all sides, as large as they say in metres. A tile is grey: it makes the colour of a
// material lighter and darker, so one picture of brick does for every brick wall there is.

/** How smooth a surface is, how much of a metal, and how far its relief stands out, for programs that light things physically. */
export interface SurfaceFeel {
  roughness: number;
  metalness: number;
}
export const PLAIN_FEEL: SurfaceFeel = { roughness: 0.82, metalness: 0 };
const FEEL: Partial<Record<WallFinish, SurfaceFeel>> = {
  plaster: { roughness: 0.95, metalness: 0 },
  thatch: { roughness: 1, metalness: 0 },
  slate: { roughness: 0.62, metalness: 0 },
  seamed: { roughness: 0.45, metalness: 0.6 },
  grain: { roughness: 0.62, metalness: 0 },
  weave: { roughness: 0.95, metalness: 0 },
  leather: { roughness: 0.48, metalness: 0 },
  metal: { roughness: 0.32, metalness: 1 },
  iron: { roughness: 0.58, metalness: 1 },
  glaze: { roughness: 0.18, metalness: 0 },
  marble: { roughness: 0.3, metalness: 0 },
};
export const feelOf = (finish: WallFinish | null): SurfaceFeel =>
  (finish && FEEL[finish]) || (finish ? { roughness: 0.88, metalness: 0 } : PLAIN_FEEL);

/** One spot of a surface: how light it is against the plain colour, and how far it stands out, in metres. */
interface Spot {
  tone: number;
  high: number;
}
interface TileDef {
  /** Metres. */
  w: number;
  h: number;
  /** Pixels. */
  px: number;
  py: number;
  relief?: true;
  /** `u` along and `v` up, in metres; `dark`: how light the plain colour is, 0 to 1, where that matters. */
  at(u: number, v: number, light: number): Spot;
}

const fract = (n: number) => n - Math.floor(n);
const mod = (n: number, by: number) => ((n % by) + by) % by;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (a: number, b: number, n: number) => {
  const t = clamp01((n - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** The same number for the same two, 0 to 1. */
function hash(x: number, y: number): number {
  let [a, b, c] = [fract(x * 0.1031), fract(y * 0.1031), fract(x * 0.1031)];
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d;
  b += d;
  c += d;
  return fract((a + b) * c);
}

/** Smooth noise over a tile of `w` by `h` metres that joins on all sides, about `fu` by `fv` lumps to the metre. */
function noise(w: number, h: number, fu: number, fv: number, seed = 0): (u: number, v: number) => number {
  const [nu, nv] = [Math.max(1, Math.round(w * fu)), Math.max(1, Math.round(h * fv))];
  const table = new Float32Array(nu * nv);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) table[j * nu + i] = hash(i + seed, j + seed * 1.7);
  return (u, v) => {
    const x = (u / w) * nu;
    const y = (v / h) * nv;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    let fx = x - ix;
    let fy = y - iy;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const i0 = mod(ix, nu);
    const i1 = i0 + 1 === nu ? 0 : i0 + 1;
    const r0 = mod(iy, nv) * nu;
    const r1 = r0 + nu === nu * nv ? 0 : r0 + nu;
    return mix(mix(table[r0 + i0]!, table[r0 + i1]!, fx), mix(table[r1 + i0]!, table[r1 + i1]!, fx), fy);
  };
}

/** Pieces laid in courses: how much of a joint is here, this piece's own tone from -0.5 to 0.5, and where in it this is. */
function laid(w: number, h: number, across: number, up: number, joint: number, shift: number, uneven = 0, seed = 0) {
  const [cols, rows] = [Math.round(w / across), Math.round(h / up)];
  const [pw, ph] = [w / cols, h / rows];
  const starts = Array.from({ length: rows }, (_, row) => shift * row + uneven * (hash(row + seed, 7) - 0.5));
  const tones = Array.from({ length: rows * cols }, (_, i) => hash((i % cols) + seed, Math.floor(i / cols) + seed) - 0.5);
  const edge = (at: number, size: number, soft: number) => 1 - smooth(joint / 2, joint / 2 + soft, Math.min(at, size - at));
  return (u: number, v: number, soft: number) => {
    const row = mod(Math.floor(v / ph), rows);
    const along = u / pw + starts[row]!;
    const fy = fract(v / ph) * ph;
    return {
      line: Math.max(edge(fract(along) * pw, pw, soft), edge(fy, ph, soft)),
      own: tones[row * cols + mod(Math.floor(along), cols)]!,
      up: fy / ph,
    };
  };
}

/** What light a joint of mortar is against its brick: on a dark brick it stands out, on a pale one it sinks in. */
const mortar = (light: number) => 0.72 + 0.055 / Math.max(0.04, light);

function defs(): Partial<Record<WallFinish, TileDef>> {
  const courses = (
    o: { w: number; h: number; px: number; py: number; across: number; up: number; joint: number; shift: number; uneven?: number },
    tone: { own: number; patchy: number; line: number },
    deep: number,
  ): TileDef => {
    const [l, patchy, rough] = [
      laid(o.w, o.h, o.across, o.up, o.joint, o.shift, o.uneven),
      noise(o.w, o.h, 0.7, 0.7, 3),
      noise(o.w, o.h, 30, 30, 11),
    ];
    const soft = (1.5 * o.w) / o.px;
    return {
      ...o,
      relief: true,
      at(u, v) {
        const s = l(u, v, soft);
        return {
          tone: (1 + s.own * tone.own + (patchy(u, v) - 0.5) * tone.patchy) * (1 - s.line * tone.line),
          high: (1 - s.line) * deep * (1 + s.own * 0.5) + rough(u, v) * deep * 0.12,
        };
      },
    };
  };
  const roof = (across: number, up: number, shift: number, px: number, deep: number): TileDef => {
    const [w, h] = [across * 8, up * 8];
    const [l, patchy] = [laid(w, h, across, up, 0.014, shift), noise(w, h, 0.7, 0.7, 5)];
    return {
      w,
      h,
      px,
      py: px,
      relief: true,
      at(u, v) {
        const s = l(u, v, (1.5 * w) / px);
        // Each course lies over the next one down and throws a little shade on it.
        return {
          tone: (1 + s.own * 0.2 + (patchy(u, v) - 0.5) * 0.12 - smooth(0.72, 1, s.up) * 0.2) * (1 - s.line * 0.2),
          high: (1 - s.up) * deep + (1 - s.line) * deep * 0.4,
        };
      },
    };
  };
  const speckled = (
    w: number,
    px: number,
    tone: (u: number, v: number) => number,
    high?: (u: number, v: number) => number,
    h = w,
    py = px,
  ): TileDef => ({
    w,
    h,
    px,
    py,
    ...(high ? { relief: true as const } : {}),
    at: (u, v) => ({ tone: tone(u, v), high: high?.(u, v) ?? 0 }),
  });

  const brick = (() => {
    const [w, h, px, py] = [1.92, 1.28, 768, 512];
    const [l, patchy, rough] = [laid(w, h, 0.24, 0.08, 0.012, 0.5), noise(w, h, 0.7, 0.7, 3), noise(w, h, 60, 60, 11)];
    return {
      w,
      h,
      px,
      py,
      relief: true as const,
      at(u: number, v: number, light: number) {
        const s = l(u, v, 0.004);
        const c = 1 + s.own * 0.26 + (patchy(u, v) - 0.5) * 0.12;
        return { tone: mix(c, c * mortar(light), s.line * 0.62), high: (1 - s.line) * 0.006 + rough(u, v) * 0.0012 + s.own * 0.0015 };
      },
    };
  })();

  // Walls
  const plaster = [noise(4, 4, 0.7, 0.7, 2), noise(4, 4, 2.4, 0.5, 6), noise(4, 4, 28, 28, 9)] as const;
  const thatch = [noise(2, 2.5, 14, 1.6, 4), noise(2, 2.5, 0.7, 0.7, 8), noise(2, 2.5, 60, 4, 12)] as const;
  const road = [noise(4, 4, 0.35, 0.35, 3), noise(4, 4, 9, 9, 5), noise(4, 4, 60, 60, 7)] as const;
  const earth = [noise(4, 4, 0.7, 0.7, 2), noise(4, 4, 3, 3, 4), noise(4, 4, 24, 24, 6)] as const;
  const seams = laid(4, 2, 0.5, 2, 0.03, 0);
  const seamPatch = noise(4, 2, 0.7, 0.7, 4);
  // Furniture. Wood runs along `u`.
  const wood = [noise(4, 1, 1.3, 5, 2), noise(4, 1, 1.1, 46, 4), noise(4, 1, 5, 170, 6), noise(4, 1, 0.7, 0.7, 8)] as const;
  const THREAD = 0.012;
  const clothPatch = noise(THREAD * 32, THREAD * 32, 2.6, 2.6, 3);
  const hide = [noise(1, 1, 42, 42, 3), noise(1, 1, 1, 1, 5)] as const;
  const brushed = noise(2, 0.5, 3, 190, 2);
  const cast = [noise(1, 1, 34, 34, 2), noise(1, 1, 1, 1, 4)] as const;
  const vein = [noise(2.5, 2.5, 7, 7, 2), noise(2.5, 2.5, 3.2, 3.2, 4), noise(2.5, 2.5, 0.7, 0.7, 6), noise(2.5, 2.5, 60, 60, 8)] as const;
  const weave = (u: number, v: number) => {
    const [x, y] = [u / THREAD, v / THREAD];
    return { over: mod(Math.floor(x) + Math.floor(y), 2), off: Math.max(Math.abs(fract(x) - 0.5), Math.abs(fract(y) - 0.5)) };
  };
  return {
    brick,
    ashlar: courses({ w: 2.96, h: 2.16, px: 512, py: 384, across: 0.74, up: 0.36, joint: 0.016, shift: 0.5 }, { own: 0.1, patchy: 0.07, line: 0.26 }, 0.005),
    rubble: courses({ w: 3.36, h: 1.92, px: 768, py: 448, across: 0.42, up: 0.24, joint: 0.03, shift: 0.37, uneven: 0.8 }, { own: 0.24, patchy: 0.1, line: 0.3 }, 0.014),
    plaster: speckled(4, 256, (u, v) => 1 + (plaster[0](u, v) - 0.5) * 0.09 + (plaster[1](u, v) - 0.5) * 0.05, (u, v) => plaster[2](u, v) * 0.0015),
    boards: (() => {
      const [w, h] = [6.4, 1.52];
      const [l, grain, patchy] = [laid(w, h, 3.2, 0.19, 0.014, 0.37, 0.4), noise(w, h, 1.2, 26, 5), noise(w, h, 3, 90, 7)];
      return {
        w,
        h,
        px: 768,
        py: 512,
        relief: true as const,
        at(u: number, v: number) {
          const s = l(u, v, 0.005);
          return {
            tone: (1 + s.own * 0.12 + (grain(u, v) - 0.5) * 0.1 + (patchy(u, v) - 0.5) * 0.05) * (1 - s.line * 0.34),
            high: (1 - s.line) * 0.005 + grain(u, v) * 0.0008,
          };
        },
      };
    })(),
    tiles: roof(0.26, 0.3, 0, 512, 0.018),
    slate: roof(0.34, 0.26, 0.5, 512, 0.008),
    thatch: speckled(
      2,
      512,
      (u, v) => 1 + (thatch[0](u, v) - 0.5) * 0.24 + (thatch[1](u, v) - 0.5) * 0.14,
      (u, v) => thatch[0](u, v) * 0.012 + thatch[2](u, v) * 0.006,
      2.5,
    ),
    setts: courses({ w: 1.92, h: 1.28, px: 512, py: 384, across: 0.24, up: 0.16, joint: 0.024, shift: 0.5, uneven: 0.35 }, { own: 0.24, patchy: 0.16, line: 0.3 }, 0.01),
    flags: courses({ w: 3.6, h: 2.4, px: 512, py: 384, across: 0.9, up: 0.6, joint: 0.016, shift: 0.5 }, { own: 0.09, patchy: 0.07, line: 0.17 }, 0.005),
    asphalt: speckled(4, 512, (u, v) => 1 + (road[0](u, v) - 0.5) * 0.14 + (road[1](u, v) - 0.5) * 0.05, (u, v) => road[2](u, v) * 0.004),
    seamed: speckled(
      4,
      512,
      (u, v) => (1 + (seamPatch(u, v) - 0.5) * 0.16) * (1 - seams(u, 1, 0.01).line * 0.24),
      (u) => seams(u, 1, 0.012).line * 0.02,
      2,
      128,
    ),
    earth: speckled(4, 256, (u, v) => 1 + (earth[0](u, v) - 0.5) * 0.16 + (earth[1](u, v) - 0.5) * 0.1, (u, v) => earth[1](u, v) * 0.02 + earth[2](u, v) * 0.006),
    grain: speckled(
      4,
      512,
      (u, v) => {
        const bend = wood[0](u, v) * 0.05;
        return 1 + (wood[3](u, v) - 0.5) * 0.1 + (wood[1](u, v + bend) - 0.5) * 0.26 + (wood[2](u, v) - 0.5) * 0.12;
      },
      undefined,
      1,
      1024,
    ),
    weave: speckled(
      THREAD * 32,
      512,
      (u, v) => {
        const s = weave(u, v);
        return 1 + (clothPatch(u, v) - 0.5) * 0.08 + ((s.over - 0.5) * 0.09 - s.off * 0.14 + 0.05);
      },
      (u, v) => {
        const s = weave(u, v);
        return (0.5 - s.off) * 0.0016 + s.over * 0.0004;
      },
    ),
    leather: speckled(
      1,
      512,
      (u, v) => {
        const n = hide[0](u, v);
        return 1 + (hide[1](u, v) - 0.5) * 0.18 - (smooth(0.42, 0.5, n) - smooth(0.5, 0.58, n)) * 0.16;
      },
      (u, v) => {
        const n = hide[0](u, v);
        return -(smooth(0.42, 0.5, n) - smooth(0.5, 0.58, n)) * 0.0016;
      },
    ),
    metal: speckled(2, 256, (u, v) => 1 + (brushed(u, v) - 0.5) * 0.07, undefined, 0.5, 512),
    iron: speckled(1, 512, (u, v) => 1 + (cast[0](u, v) - 0.5) * 0.22 + (cast[1](u, v) - 0.5) * 0.1, (u, v) => cast[0](u, v) * 0.0012),
    marble: speckled(2.5, 512, (u, v) => {
      const bend = vein[0](u, v) * 0.42;
      const line = Math.abs(vein[1](u + bend, v + bend) - 0.5);
      return 1 + (vein[2](u, v) - 0.5) * 0.08 - (1 - smooth(0, 0.05, line)) * 0.16 + (vein[3](u, v) - 0.5) * 0.04;
    }),
  }; // prettier-ignore
}
let all: Partial<Record<WallFinish, TileDef>> | null = null;
const defOf = (f: WallFinish): TileDef | undefined => (all ??= defs())[f];

/** How large one tile of this surface is, in metres, or null where it is one plain colour. */
export function tileSize(finish: WallFinish | null): { w: number; h: number } | null {
  const d = finish ? defOf(finish) : undefined;
  return d ? { w: d.w, h: d.h } : null;
}

export interface SurfaceTile {
  width: number;
  height: number;
  /** Red, green, blue and alpha, the top row first. */
  colour: Uint8Array;
  relief: Uint8Array | null;
  /** How much lighter than the plain colour the lightest spot is: the picture is darker by this much, the material lighter. */
  gain: number;
}

const toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** Draws one tile. `light` (0 to 1) is how light the colour under it is. */
export function bakeTile(finish: WallFinish, light = 0.3): SurfaceTile | null {
  const def = defOf(finish);
  if (!def) return null;
  const { px, py, w, h } = def;
  const tones = new Float32Array(px * py);
  const highs = new Float32Array(def.relief ? px * py : 0);
  let gain = 1;
  for (let y = 0; y < py; y++)
    for (let x = 0; x < px; x++) {
      const s = def.at(((x + 0.5) / px) * w, (1 - (y + 0.5) / py) * h, light);
      tones[y * px + x] = s.tone;
      if (def.relief) highs[y * px + x] = s.high;
      if (s.tone > gain) gain = s.tone;
    }
  const colour = new Uint8Array(px * py * 4);
  for (let i = 0; i < tones.length; i++) {
    const c = Math.round(toSrgb(clamp01(tones[i]! / gain)) * 255);
    colour[i * 4] = colour[i * 4 + 1] = colour[i * 4 + 2] = c;
    colour[i * 4 + 3] = 255;
  }
  let relief: Uint8Array | null = null;
  if (def.relief) {
    relief = new Uint8Array(px * py * 4);
    const [dx, dy] = [(2 * w) / px, (2 * h) / py];
    for (let y = 0; y < py; y++) {
      const [above, here, below] = [mod(y - 1, py) * px, y * px, mod(y + 1, py) * px];
      for (let x = 0; x < px; x++) {
        // Leaning away from what is higher; the second number runs up the picture, as glTF has it.
        const nx = (highs[here + (x ? x - 1 : px - 1)]! - highs[here + (x + 1 === px ? 0 : x + 1)]!) / dx;
        const ny = (highs[below + x]! - highs[above + x]!) / dy;
        const half = 127.5 / Math.hypot(nx, ny, 1);
        const at = (here + x) * 4;
        relief[at] = Math.round(nx * half + 127.5);
        relief[at + 1] = Math.round(ny * half + 127.5);
        relief[at + 2] = Math.round(half + 127.5);
        relief[at + 3] = 255;
      }
    }
  }
  return { width: px, height: py, colour, relief, gain };
}

const picture = (data: Uint8Array, t: SurfaceTile, name: string, srgb: boolean): THREE.DataTexture => {
  const map = new THREE.DataTexture(data, t.width, t.height, THREE.RGBAFormat);
  map.name = name;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  map.userData.mimeType = 'image/jpeg';
  map.needsUpdate = true;
  return map;
};

/** The pictures one export needs, each made once. */
export class TileBox {
  private readonly made = new Map<string, { map: THREE.DataTexture; normalMap: THREE.DataTexture | null; gain: number } | null>();

  /** For a surface of this colour (linear). Only brick looks different on a dark colour and on a pale one. */
  of(finish: WallFinish | null, color: THREE.Color): { map: THREE.DataTexture; normalMap: THREE.DataTexture | null; gain: number } | null {
    if (!finish) return null;
    const light = color.r * 0.3 + color.g * 0.59 + color.b * 0.11;
    const shade = finish !== 'brick' ? 0 : light < 0.09 ? 1 : light < 0.22 ? 2 : light < 0.45 ? 3 : 4;
    const key = `${finish}${shade || ''}`;
    let it = this.made.get(key);
    if (it === undefined) {
      const tile = bakeTile(finish, [0.3, 0.06, 0.15, 0.32, 0.6][shade]);
      const relief = shade && this.made.get('brick')?.normalMap;
      it = tile && {
        map: picture(tile.colour, tile, `LifeSim ${key}`, true),
        normalMap: relief || (tile.relief ? picture(tile.relief, tile, `LifeSim ${finish} relief`, false) : null),
        gain: tile.gain,
      };
      this.made.set(key, it);
      if (shade && it && !this.made.has('brick')) this.made.set('brick', it);
    }
    return it;
  }

  dispose(): void {
    for (const it of this.made.values()) {
      it?.map.dispose();
      it?.normalMap?.dispose();
    }
    this.made.clear();
  }
}
