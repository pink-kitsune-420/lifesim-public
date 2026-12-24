/** How many bodies are kept for people who just left, in case they come back. */
const KEPT = 6;

export interface Pooled {
  key: string;
  rig: { dispose(): void };
}

/** Bodies take a while to make. They are made one at a time, and kept for a little when somebody leaves. */
export class FigurePool<T extends Pooled> {
  private readonly resting = new Map<string, T>();
  private notBefore = 0;

  constructor(private readonly now: () => number = () => performance.now()) {}

  /** The body somebody had when they were last here, if they still look the same. */
  back(id: string, key: string): T | null {
    const it = this.resting.get(id);
    if (!it) return null;
    this.resting.delete(id);
    if (it.key === key) return it;
    it.rig.dispose();
    return null;
  }

  /** Make another, unless one was only just made: the game gets twice as long as that took to itself first. */
  make(build: () => T): T | null {
    const from = this.now();
    if (from < this.notBefore) return null;
    const it = build();
    const to = this.now();
    this.notBefore = to + Math.min(400, (to - from) * 2);
    return it;
  }

  leave(id: string, it: T): void {
    this.resting.get(id)?.rig.dispose();
    this.resting.delete(id);
    this.resting.set(id, it);
    for (const [old, was] of this.resting) {
      if (this.resting.size <= KEPT) break;
      was.rig.dispose();
      this.resting.delete(old);
    }
  }

  dispose(): void {
    for (const it of this.resting.values()) it.rig.dispose();
    this.resting.clear();
  }
}
