import { isFrozen, isSlippery, liquidOf, snowOn, soleGrip, stainsOf, waterOnGround, type Mark } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import type { OpenWorld } from './open-world';
import { edgeOf, puddleNow, within, type Puddle } from './puddles';
import { ON_FLOOR, type ShownStain } from './stain-shapes';

// How well feet and wheels hold where they are: what the ground is, how wet, whether that has frozen, and what was spilled.

export interface Footing {
  /** 1 is dry ground, 0 is no hold at all. */
  grip: number;
  /** What makes it slippery: 'ice', 'snow' or a liquid; null when nothing does. */
  on: string | null;
  /** Standing in a puddle that isn't frozen. */
  puddle: boolean;
}
export const FIRM: Footing = { grip: 1, on: null, puddle: false };

/** Ground with nothing lying on it, by how wet it is. */
const WET_ROAD = 0.26;
const WET_GRASS = 0.34;
const SNOW_ROAD = 0.52;
const SNOW_GRASS = 0.66;
const FROSTY = 0.6;
const PUDDLE = 0.5;
const ICE = 0.1;
/** Drops leave dry floor between them. */
const COVERS: Record<Mark['shape'], number> = { pool: 1, spray: 0.45, drops: 0.35 };

const puddleAt = (list: readonly Puddle[], x: number, z: number, water: number) =>
  list.find((p) => {
    const r = puddleNow(p, water);
    return r > 0.12 && within(p, x, z, r) < 0.95;
  });

/** The footing at a point of the street, or of a room of the place the player is in when `open` is null. */
export function footingAt(game: Game, open: OpenWorld | null, x: number, z: number, room: string | null = null): Footing {
  if (!isSlippery(game)) return open && !isFrozen(game.world) && puddleAt(open.chunkAt(x, z).puddles, x, z, waterOnGround(game.world)) ? { ...FIRM, puddle: true } : FIRM; // prettier-ignore
  let out: Footing = FIRM;
  const worse = (grip: number, on: string, puddle = false) => {
    if (grip < out.grip) out = { grip, on, puddle: puddle || out.puddle };
    else if (puddle) out = { ...out, puddle };
  };
  const frozen = !!open && isFrozen(game.world);
  if (open) {
    const chunk = open.chunkAt(x, z);
    const water = waterOnGround(game.world);
    const paved = chunk.onWay(x, z, 0);
    if (snowOn(game.world)) worse(paved ? SNOW_ROAD : SNOW_GRASS, 'snow');
    else if (frozen && water >= 0.15) worse(paved ? FROSTY : 0.8, 'ice');
    else if (water) worse(1 - water * (paved ? WET_ROAD : WET_GRASS), 'water');
    if (water && puddleAt(chunk.puddles, x, z, water)) worse(frozen ? ICE : PUDDLE, frozen ? 'ice' : 'water', !frozen);
  }
  for (const s of stainsOf(game.world)) {
    if (open ? s.room !== null : s.room !== room || s.place !== game.player.location) continue;
    if (s.face || Math.hypot(s.x - x, s.z - z) > s.r) continue;
    const l = liquidOf(game, s.liquid);
    // Dried on, it is only a mark.
    if (!l?.slick || (!l.oily && game.world.time - s.at > l.dries)) continue;
    if (frozen && !l.oily) worse(1 - (1 - ICE) * COVERS[s.shape], 'ice');
    else worse(1 - l.slick * COVERS[s.shape], s.liquid);
  }
  return out;
}

/** The same ground under a pair of shoes with something of a tread. */
export const underfoot = (game: Game, who: string, f: Footing): number => f.grip + (1 - f.grip) * 0.6 * soleGrip(game, who);

/** Faster than this, there is no catching yourself. */
const HASTE = 2.6;
const SURE = 0.46;
/** How a run over slippery ground adds up to a fall. Walking it is always safe. */
export class Balance {
  private risk = 0;
  private falls = 0;

  /** Whether they go down on this step. */
  step(grip: number, speed: number, metres: number): boolean {
    if (speed < HASTE || grip >= SURE) {
      this.risk = Math.max(0, this.risk - metres * 0.03);
      return false;
    }
    this.risk += (SURE - grip) * metres * 0.9;
    const lot = Math.sin((this.falls + 1) * 78.233) * 43758.5453;
    if (this.risk < 0.3 + (lot - Math.floor(lot)) * 0.6) return false;
    this.risk = 0;
    this.falls++;
    return true;
  }
}

/** How far round the player puddles are looked for. */
const SEEN = 60;
/** The puddles there are to draw, as flat marks. The same list until one of them changes. */
export class SeenPuddles {
  private key = '';
  private seen: ShownStain[] = [];

  of(game: Game, open: OpenWorld, at: { x: number; z: number }): readonly ShownStain[] {
    const water = waterOnGround(game.world);
    if (!water) return this.seen.length ? (this.seen = []) : this.seen;
    const [frozen, snow] = [isFrozen(game.world), snowOn(game.world)];
    const key = `${water}|${frozen}|${snow}|${open.version}|${Math.round(at.x / 15)},${Math.round(at.z / 15)}`;
    if (key === this.key) return this.seen;
    this.key = key;
    this.seen = open.near(at.x, at.z, SEEN).flatMap((c) =>
      c.puddles.flatMap((p): ShownStain[] => {
        const r = puddleNow(p, water);
        if (r < 0.12 || Math.hypot(p.x - at.x, p.z - at.z) > SEEN + p.r) return [];
        const piece = (c: string, a: number, ...edges: { x: number; z: number }[][]): ShownStain => ({
          n: p.n,
          x: p.x,
          z: p.z,
          r: r * p.long,
          c,
          a,
          list: edges.map((e) => ({ pts: e.map((q) => ({ ...q, y: ON_FLOOR })) })),
        });
        /** A narrow streak across it, `at` from the middle. */
        const glint = (at: number, long: number, thin: number) => {
          const [k, sn] = [Math.cos(p.dir), Math.sin(p.dir)];
          const off = 0.12 * Math.sin(p.n + at * 9);
          return Array.from({ length: 16 }, (_, i) => {
            const t = (i / 16) * Math.PI * 2;
            const [u, v] = [(off + Math.cos(t) * long) * r * p.long, (at + Math.sin(t) * thin) * r];
            return { x: p.x + u * k - v * sn, z: p.z + u * sn + v * k };
          });
        };
        if (frozen) return [piece(snow ? '#c9dfe9' : '#b4d0dd', 0.8, edgeOf(p, r)), piece('#f1fafd', 0.7, glint(-0.35, 0.42, 0.05), glint(0.05, 0.6, 0.035), glint(0.42, 0.28, 0.05))]; // prettier-ignore
        // A dark rim, the sky in it, and a glint or two.
        return [
          piece('#26303a', 0.3, edgeOf(p, r, 1.05)),
          piece(p.muddy ? '#8d8068' : '#7f9bad', 0.62, edgeOf(p, r, 0.97)),
          piece(p.muddy ? '#c4baa2' : '#c6dae6', 0.55, glint(-0.42, 0.4, 0.045), glint(0.3, 0.3, 0.035)),
        ];
      }),
    );
    return this.seen;
  }
}
