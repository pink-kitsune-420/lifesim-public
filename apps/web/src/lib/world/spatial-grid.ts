export interface SpatialAABB {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

const KEY_OFFSET = 131072;
const KEY_STRIDE = 262144;

/**
 * Immutable uniform 2D spatial hash grid for fast, allocation-free AABB queries.
 * Uses monotonic stamp deduplication so items spanning multiple cells are visited at most once per query.
 */
export class SpatialGrid<T extends SpatialAABB> {
  private readonly items: readonly T[];
  private readonly invCell: number;
  private readonly cells = new Map<number, number[]>();
  private readonly stamps: Uint32Array;
  private stamp = 0;

  constructor(
    items: readonly T[],
    readonly cellSize = 16,
  ) {
    this.items = items;
    this.invCell = 1 / cellSize;
    this.stamps = new Uint32Array(items.length);

    for (let i = 0; i < items.length; i++) {
      const b = items[i]!;
      const cx0 = Math.floor(b.minX * this.invCell);
      const cx1 = Math.floor(b.maxX * this.invCell);
      const cz0 = Math.floor(b.minZ * this.invCell);
      const cz1 = Math.floor(b.maxZ * this.invCell);
      for (let cz = cz0; cz <= cz1; cz++) {
        const row = cz + KEY_OFFSET;
        for (let cx = cx0; cx <= cx1; cx++) {
          const k = (cx + KEY_OFFSET) * KEY_STRIDE + row;
          let bucket = this.cells.get(k);
          if (!bucket) {
            bucket = [];
            this.cells.set(k, bucket);
          }
          bucket.push(i);
        }
      }
    }
  }

  /**
   * Visits every unique item whose AABB overlaps (inclusively) `[minX, maxX] × [minZ, maxZ]`.
   * Stops early and returns `true` if `visitor(item)` returns `true`.
   */
  queryAABB(minX: number, maxX: number, minZ: number, maxZ: number, visitor: (item: T) => boolean | void): boolean {
    if (this.items.length === 0) return false;
    let s = ++this.stamp;
    if (s === 0xffffffff) {
      this.stamps.fill(0);
      this.stamp = 1;
      s = 1;
    }

    const cx0 = Math.floor(minX * this.invCell);
    const cx1 = Math.floor(maxX * this.invCell);
    const cz0 = Math.floor(minZ * this.invCell);
    const cz1 = Math.floor(maxZ * this.invCell);
    const items = this.items;
    const stamps = this.stamps;
    const cells = this.cells;

    for (let cz = cz0; cz <= cz1; cz++) {
      const row = cz + KEY_OFFSET;
      for (let cx = cx0; cx <= cx1; cx++) {
        const bucket = cells.get((cx + KEY_OFFSET) * KEY_STRIDE + row);
        if (!bucket) continue;
        for (let j = 0; j < bucket.length; j++) {
          const idx = bucket[j]!;
          if (stamps[idx] === s) continue;
          stamps[idx] = s;
          const b = items[idx]!;
          if (b.maxX < minX || b.minX > maxX || b.maxZ < minZ || b.minZ > maxZ) continue;
          if (visitor(b) === true) return true;
        }
      }
    }
    return false;
  }
}
