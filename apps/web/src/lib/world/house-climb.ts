// Climbing ladders and scaffolds on houses being built (mirrors `in-a-tree.ts`).
export interface LadderSpec {
  id: string;
  houseId: string;
  kind: 'ladder' | 'scaffold';
  /** World position of the bottom rung centre. */
  x: number;
  z: number;
  /** Direction the climber faces while holding on (toward the wall / scaffold). */
  faceYaw: number;
  y0: number;
  y1: number;
  /** Optional intermediate platform heights (scaffold planks) where you can step off sideways. */
  decks?: readonly number[];
  /** Where to step off when reaching the top or bottom of the climb. */
  topAt: { x: number; z: number; y: number };
  bottomAt: { x: number; z: number; y: number };
}

const GOES_UP = 1.5;
const GOES_DOWN = 1.9;
const STAND_BACK = 0.24;

export class FrameClimb {
  /** Height of feet above `spec.y0`. */
  up: number;
  readonly top: number;
  going = false;

  private constructor(
    readonly spec: LadderSpec,
    up: number,
  ) {
    this.top = Math.max(0.2, spec.y1 - spec.y0);
    this.up = Math.max(0, Math.min(this.top, up));
  }

  /** Grab hold of a ladder or scaffold from the player's current foot height. */
  static on(spec: LadderSpec, feetY: number): FrameClimb {
    const top = Math.max(0.2, spec.y1 - spec.y0);
    const rel = feetY - spec.y0;
    const start = rel >= top - 0.5 ? Math.max(0.08, top - 0.08) : Math.max(0.08, Math.min(top - 0.08, rel));
    return new FrameClimb(spec, start);
  }

  /** Advance climbing by `dt` seconds with `go` in [-1, 1]. Returns 'top' or 'bottom' when stepping off an end. */
  step(dt: number, go: number): 'bottom' | 'top' | null {
    const was = this.up;
    this.up = Math.max(0, Math.min(this.top, was + go * dt * (go > 0 ? GOES_UP : GOES_DOWN)));
    this.going = Math.abs(this.up - was) > 1e-5;
    if (go < 0 && this.up <= 0.01) return 'bottom';
    if (go > 0 && this.up >= this.top - 0.01) return 'top';
    return null;
  }

  /** World body position and facing while on the rungs. */
  body(): { x: number; y: number; z: number; yawRad: number } {
    return {
      x: this.spec.x - Math.sin(this.spec.faceYaw) * STAND_BACK,
      y: this.spec.y0 + this.up,
      z: this.spec.z - Math.cos(this.spec.faceYaw) * STAND_BACK,
      yawRad: this.spec.faceYaw,
    };
  }

  /** If beside a scaffold plank deck, returns the world point to step off onto it. */
  deckNear(): { x: number; z: number; y: number } | null {
    const { spec } = this;
    if (!spec.decks?.length) return null;
    const curY = spec.y0 + this.up;
    const match = spec.decks.find((dy) => Math.abs(dy - curY) <= 0.48);
    if (match === undefined) return null;
    return {
      x: spec.x + Math.sin(spec.faceYaw) * 0.45,
      z: spec.z + Math.cos(spec.faceYaw) * 0.45,
      y: match,
    };
  }
}
