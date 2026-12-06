// The GPU is shared (T-1506): one picture at a time across every store, and pictures give way to the chat model. A
// reply or a narration holds a turn while it is generated; no picture starts until every hold is released, and a
// picture that finishes while a hold waits asks its server to free memory so the model gets the GPU back.

export class Turns {
  private holds = 0;
  private waiters: (() => void)[] = [];
  /** Times a picture server was asked to free memory for the model. */
  freed = 0;
  /** Holds taken so far: a picture compares before and after to know whether the model ran alongside it. */
  taken = 0;

  /** Hold the GPU for something that must not wait (a reply). Call the returned function when done. */
  hold(): () => void {
    this.holds++;
    this.taken++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.holds--;
      if (this.holds === 0) {
        const w = this.waiters;
        this.waiters = [];
        for (const fn of w) fn();
      }
    };
  }

  get held(): boolean {
    return this.holds > 0;
  }

  /** Resolves once nothing holds the GPU. */
  free(): Promise<void> {
    return this.holds === 0 ? Promise.resolve() : new Promise((res) => this.waiters.push(res));
  }

  private waiting: { rank: number; seq: number; grant: () => void }[] = [];
  private seq = 0;
  private drawing = false;
  private choosing = false;
  /** Stores say whether they are between pictures (about to ask for a turn): the next turn waits a moment for them. */
  readonly preparing = new Set<() => boolean>();

  /**
   * Run `draw` when it is a picture's turn: one at a time, never while something holds the GPU, best `rank` first
   * (lower; the order a world's pictures are wanted in), then first come.
   */
  async picture<T>(draw: () => Promise<T>, rank = Infinity): Promise<T> {
    await new Promise<void>((grant) => {
      this.waiting.push({ rank, seq: this.seq++, grant });
      void this.next();
    });
    try {
      return await draw();
    } finally {
      this.drawing = false;
      void this.next();
    }
  }

  private async next(): Promise<void> {
    if (this.drawing || this.choosing || !this.waiting.length) return;
    this.choosing = true;
    try {
      await this.free();
      // A store that has just finished a picture may want a better-ranked one next: give it a moment to ask.
      for (let i = 0; i < 40 && [...this.preparing].some((p) => p()); i++) await new Promise((r) => setTimeout(r, 5));
    } finally {
      this.choosing = false;
    }
    if (this.drawing || !this.waiting.length) return;
    this.waiting.sort((a, b) => a.rank - b.rank || a.seq - b.seq);
    this.drawing = true;
    this.waiting.shift()!.grant();
  }
}

/** The one GPU every picture store and the chat model share. */
export const gpu = new Turns();
