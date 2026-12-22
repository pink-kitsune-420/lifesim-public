// Temporary movement belongs to the preview. Placement edits, history and
// serialised marks always refer to the document's unshifted value.
export class PairCycle {
  private phase = 0;
  constructor(
    readonly action: string,
    private readonly direction: -1 | 1,
  ) {}

  sample(base: number, dt: number, speed: number, travel: number) {
    if (dt > 0 && Number.isFinite(dt) && Number.isFinite(speed) && speed > 0) {
      this.phase = (this.phase + dt * 0.45 * speed) % 1;
    }
    const wave = (1 - Math.cos(this.phase * Math.PI * 2)) / 2;
    const next = base + this.direction * Math.round(travel * wave);
    return Math.max(-1500, Math.min(1500, next));
  }
}
