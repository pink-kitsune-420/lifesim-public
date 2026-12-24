/** Tracks two fingers on a surface and reports how much further apart they moved. */
export class PinchTracker {
  private readonly touches = new Map<number, { x: number; y: number }>();
  private gap = 0;
  private angle: number | null = null;
  private turned = 0;
  /** How far the fingers turned round each other in the last move, in radians. Nothing until they clearly mean to. */
  twist = 0;
  /** Whether this gesture became a pinch, so lifting the fingers isn't taken for a tap. */
  pinched = false;

  down(e: PointerEvent): void {
    if (this.touches.size === 0) this.pinched = false;
    this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.gap = 0;
    this.angle = null;
    this.turned = 0;
    this.twist = 0;
  }

  up(e: PointerEvent): void {
    this.touches.delete(e.pointerId);
    this.gap = 0;
    this.angle = null;
    this.turned = 0;
    this.twist = 0;
  }

  /** Ratio of this move to the last while two fingers are down; null when this isn't a pinch. */
  move(e: PointerEvent): number | null {
    if (!this.touches.has(e.pointerId)) return null;
    this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.touches.size !== 2) return null;
    const [a, b] = [...this.touches.values()] as [{ x: number; y: number }, { x: number; y: number }];
    const gap = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    const ratio = this.gap > 0 ? gap / this.gap : 1;
    this.gap = gap;
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const by = this.angle === null ? 0 : Math.atan2(Math.sin(angle - this.angle), Math.cos(angle - this.angle));
    this.angle = angle;
    this.twist = Math.abs(this.turned) > 0.14 ? by : 0;
    this.turned += by;
    this.pinched = true;
    return ratio;
  }
}
