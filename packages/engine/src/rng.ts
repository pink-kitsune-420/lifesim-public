// Seeded, serializable RNG (sfc32). Kept outside the World so replaying the event log reproduces the
// world exactly; the RNG state is saved next to it.

export type RngState = [number, number, number, number];

export class Rng {
  constructor(public state: RngState) {}

  static fromSeed(seed: number): Rng {
    let s = seed >>> 0;
    const st: number[] = [];
    for (let i = 0; i < 4; i++) {
      s = (s + 0x9e3779b9) >>> 0;
      let z = s;
      z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
      z ^= z >>> 16;
      st.push(z >>> 0);
    }
    const rng = new Rng(st as RngState);
    for (let i = 0; i < 12; i++) rng.next();
    return rng;
  }

  /** Uniform in [0, 1). */
  next(): number {
    let [a, b, c, d] = this.state;
    const t = (((a + b) >>> 0) + d) >>> 0;
    d = (d + 1) >>> 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) >>> 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) >>> 0;
    this.state = [a >>> 0, b, c, d];
    return t / 4294967296;
  }

  /** Integer in [min, max], inclusive. */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Rng.pick on an empty list');
    return items[Math.floor(this.next() * items.length)]!;
  }

  /** A shuffled copy (Fisher–Yates). */
  shuffle<T>(items: readonly T[]): T[] {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [out[i], out[j]] = [out[j]!, out[i]!];
    }
    return out;
  }

  snapshot(): RngState {
    return [...this.state] as RngState;
  }
}
