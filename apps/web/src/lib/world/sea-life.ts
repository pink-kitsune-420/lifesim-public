import { hashText } from './prop-parts';
import { offShore } from './in-water';
import type { OpenWorld } from './open-world';
import { smallShape, type SmallCreature } from './small-creatures';
import type { Creature } from './wildlife';

const NEAR = 24;
const MOST = 34;
/** One shoal to a square of water this wide. */
const CELL = 13;

interface Kind {
  what: SmallCreature;
  /** How many keep together, how far apart, and how fast they go round. */
  n: number;
  apart: number;
  pace: number;
  /** Metres above the bottom, at the most. */
  high: number;
  /** The depths they live at. */
  from: number;
  to: number;
}
const SEA: readonly Kind[] = [
  { what: 'sardine', n: 9, apart: 0.55, pace: 1.1, high: 5, from: 2, to: 30 },
  { what: 'clownfish', n: 4, apart: 0.5, pace: 0.35, high: 1.1, from: 2.5, to: 16 },
  { what: 'angelfish', n: 5, apart: 0.7, pace: 0.5, high: 2.2, from: 3, to: 20 },
  { what: 'turtle', n: 1, apart: 0, pace: 0.6, high: 4, from: 4, to: 30 },
  { what: 'lanternfish', n: 6, apart: 0.8, pace: 0.4, high: 3, from: 13, to: 40 },
];
const FRESH: readonly Kind[] = [
  { what: 'perch', n: 6, apart: 0.6, pace: 0.6, high: 1.8, from: 1.4, to: 9 },
  { what: 'carp', n: 2, apart: 1.1, pace: 0.3, high: 0.8, from: 1.8, to: 9 },
];

/**
 * Fish. Like the birds they belong to nobody and aren't saved. Where a shoal is follows from the time alone, so there is
 * nothing to keep; they only lean away from whoever comes close.
 */
export class SeaLife {
  private t = 0;
  private seen: Creature[] = [];

  /** `me` is where the diver is, in the world. */
  step(dt: number, open: OpenWorld, me: { x: number; y: number; z: number } | null): void {
    this.t += dt;
    this.seen = [];
    if (!me) return;
    const shoals: { x: number; z: number; id: string; d: number }[] = [];
    const [cx, cz] = [Math.round(me.x / CELL), Math.round(me.z / CELL)];
    for (let j = cz - 2; j <= cz + 2; j++)
      for (let i = cx - 2; i <= cx + 2; i++) {
        const id = `fish:${i}:${j}`;
        const h = hashText(id);
        if (h % 10 > 6) continue;
        const [x, z] = [(i + ((h >>> 4) % 50) / 100 - 0.25) * CELL, (j + ((h >>> 11) % 50) / 100 - 0.25) * CELL];
        const d = Math.hypot(x - me.x, z - me.z);
        if (d < NEAR) shoals.push({ x, z, id, d });
      }
    for (const s of shoals.sort((a, b) => a.d - b.d)) this.shoal(open, me, s);
  }

  private shoal(open: OpenWorld, me: { x: number; y: number; z: number }, s: { x: number; z: number; id: string }): void {
    const deep = open.depthAt(s.x, s.z);
    const h = hashText(`${s.id}:kind`);
    const kinds = (offShore(open.chunkAt(s.x, s.z).water, s.x, s.z).of === 'sea' ? SEA : FRESH).filter((k) => deep > k.from && deep < k.to);
    const kind = kinds[h % Math.max(1, kinds.length)];
    if (!kind) return;
    const seed = (h % 628) / 100;
    const r = 2.2 + ((h >>> 5) % 20) / 10;
    const way = h % 2 ? 1 : -1;
    for (let i = 0; i < kind.n && this.seen.length < MOST; i++) {
      const q = hashText(`${s.id}:${i}`);
      const off = [(q % 97) / 97 - 0.5, ((q >>> 7) % 89) / 89 - 0.5, ((q >>> 14) % 83) / 83 - 0.5] as const;
      const a = seed + ((this.t * kind.pace) / r) * way + off[0] * 0.5;
      let x = s.x + Math.sin(a) * r + off[1] * kind.apart * 2.4;
      let z = s.z + Math.cos(a) * r * 0.75 + off[2] * kind.apart * 2.4;
      const floor = -open.depthAt(x, z);
      if (floor > -1.1) continue;
      const mid = Math.min(kind.high, -floor - 0.8) * (0.25 + ((h >>> 9) % 60) / 100);
      let y = Math.min(-0.45, floor + 0.35 + mid + off[1] * kind.apart * 1.6 + Math.sin(this.t * 0.7 + i) * 0.12);
      // Out of the way of a swimmer.
      const [dx, dy, dz] = [x - me.x, y - (me.y + 0.7), z - me.z];
      const gap = Math.hypot(dx, dy, dz);
      const room = kind.what === 'turtle' ? 1 : 1.9;
      if (gap < room && gap > 1e-3) {
        const k = (room - gap) / gap;
        x += dx * k;
        z += dz * k;
        y = Math.max(floor + 0.25, Math.min(-0.45, y + dy * k * 0.6));
      }
      this.seen.push({
        id: `${s.id}:${i}`,
        x,
        up: y,
        z,
        yawRad: a + (Math.PI / 2) * way + Math.sin(this.t * 1.3 + i * 2) * 0.12,
        shape: smallShape(kind.what, { up: 1, t: this.t * (0.6 + kind.pace) + i * 1.7, peck: 0 }),
      });
    }
  }

  list(): Creature[] {
    return this.seen;
  }
}
