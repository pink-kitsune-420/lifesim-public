import { cutTrees, isWholeTree, topOfTree, type CutTree } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { trunkAt } from './boughs';
import { grownParts } from './cut-trees';
import type { OpenWorld } from './open-world';
import type { PropPart } from './prop-parts';

/** Metres a second, hand over hand, and letting themselves down. */
const [GOES_UP, GOES_DOWN] = [0.85, 1.1];
/** From the bark to the middle of whoever holds on to it. */
const HOLDS_AT = 0.24;
/** Seconds hanging from a rope before there is a foot on the trunk again. */
const DANGLES = 1.3;

/** Somebody up in a tree: which one, on which side of the trunk, and how high. */
export class TreeClimb {
  /** Height of the feet above its foot. */
  up: number;
  readonly top: number;
  /** Since the last time anybody asked. */
  private metres = 0;
  private hanging = 0;
  going = false;

  private constructor(
    readonly tree: { id: string; kind: string; x: number; z: number },
    private readonly parts: readonly PropPart[],
    private readonly ground: number,
    /** From the trunk to them, as an angle like a walker's. */
    readonly side: number,
    up: number,
  ) {
    this.top = topOfTree({ h: parts.reduce((m, p) => Math.max(m, p.y + p.h), 0) });
    this.up = Math.max(0, Math.min(this.top, up));
  }

  /** Take hold of a tree, from where they stand; null when it isn't there to climb any more. */
  static on(game: Game, open: OpenWorld, id: string, from: { x: number; z: number }, up = 0): TreeClimb | null {
    const cut: CutTree | undefined = cutTrees(game.world)[id];
    const was = open.untouched(id);
    const at = cut ?? was;
    if (!at || !isWholeTree(game.world, { cut })) return null;
    const tree = { id, kind: at.kind, x: at.x, z: at.z };
    const parts = grownParts(game, open, { id, kind: at.kind, ...(cut ? { cut } : {}) });
    if (!parts.length) return null;
    return new TreeClimb(tree, parts, open.groundAt(at.x, at.z), Math.atan2(from.x - at.x, from.z - at.z), up);
  }

  /** `go` from -1 (down) to 1 (up). Returns whether they are back on the ground. */
  step(dt: number, go: number): boolean {
    if (this.hanging > 0) {
      this.hanging -= dt;
      this.going = false;
      return false;
    }
    const was = this.up;
    this.up = Math.max(0, Math.min(this.top, was + go * dt * (go > 0 ? GOES_UP : GOES_DOWN)));
    this.metres += Math.abs(this.up - was);
    this.going = Math.abs(this.up - was) > 1e-5;
    return go < 0 && this.up <= 0;
  }
  /** Whether another metre has gone by, to be asked about their hold. */
  takeMetre(): boolean {
    if (this.metres < 1) return false;
    this.metres -= 1;
    return true;
  }
  /** The rope has caught them a little further down. */
  dangle(): void {
    this.up = Math.max(0, this.up - 0.55);
    this.hanging = DANGLES;
  }
  get dangling(): boolean {
    return this.hanging > 0;
  }

  /** Where that puts them. */
  body(): { x: number; y: number; z: number; yawRad: number } {
    // The part of the trunk their chest is at.
    const t = trunkAt(this.parts, this.up + 1.1);
    const out = t.r + HOLDS_AT + (this.dangling ? 0.18 : 0);
    return {
      x: this.tree.x + t.x + Math.sin(this.side) * out,
      y: this.ground + this.up,
      z: this.tree.z + t.z + Math.cos(this.side) * out,
      yawRad: this.side + Math.PI,
    };
  }
}
