// Climbing street utility poles, telegraph poles, and overhead wire spans (insulated cable, telegraph, or power lines).
import { wirePointAt, type WirePoint } from './power-props';

export interface PoleSpec {
  id: string;
  x: number;
  y: number;
  z: number;
  topY: number;
  commY?: number;
  powerY?: number;
  kind: 'power' | 'telegraph';
  district: string;
  alongX: boolean;
  down?: boolean;
}

export interface WireSpanSpec {
  id: string;
  line: string;
  kind: 'power' | 'cable' | 'telegraph';
  poleAId: string;
  poleBId: string;
  a: WirePoint;
  b: WirePoint;
  sag: number;
  district: string;
  down?: boolean;
}

const UP_SPEED = 1.45;
const DOWN_SPEED = 1.85;
const WIRE_SPEED = 1.8;
const POLE_BACK = 0.24;

export class LineClimb {
  mode: 'pole' | 'wire' = 'pole';
  pole: PoleSpec;
  span: WireSpanSpec | null = null;
  /** Height of feet above `pole.y`. */
  up: number;
  /** Normalized progress in [0, 1] along `span`. */
  t = 0;
  going = false;

  private constructor(pole: PoleSpec, up: number) {
    this.pole = pole;
    const top = Math.max(0.4, pole.topY - pole.y);
    this.up = Math.max(0, Math.min(top, up));
  }

  get top(): number {
    return Math.max(0.4, this.pole.topY - this.pole.y);
  }

  static onPole(pole: PoleSpec, feetY: number): LineClimb {
    const top = Math.max(0.4, pole.topY - pole.y);
    const rel = feetY - pole.y;
    const start = Math.max(0.08, Math.min(top - 0.08, rel > 0.2 ? rel : 0.12));
    return new LineClimb(pole, start);
  }

  /** Advance climbing up/down the pole pegs. Returns `'bottom'` when stepping off onto the ground. */
  stepPole(dt: number, go: number): 'bottom' | null {
    const was = this.up;
    this.up = Math.max(0, Math.min(this.top, was + go * dt * (go > 0 ? UP_SPEED : DOWN_SPEED)));
    this.going = Math.abs(this.up - was) > 1e-5;
    if (go < 0 && this.up <= 0.01) return 'bottom';
    return null;
  }

  /** Transfer from the current pole onto a connected overhead wire span. */
  enterSpan(span: WireSpanSpec, fromPoleId: string): void {
    this.mode = 'wire';
    this.span = span;
    this.t = fromPoleId === span.poleAId ? 0.03 : 0.97;
    this.going = false;
  }

  /** Traverse along the connected wire span. Returns `{ arrivedPoleId }` when reaching either pole. */
  stepWire(dt: number, along: number): { arrivedPoleId: string } | null {
    const s = this.span;
    if (!s) return null;
    const len = Math.max(1, Math.hypot(s.b.x - s.a.x, s.b.z - s.a.z));
    const was = this.t;
    this.t = Math.max(0, Math.min(1, was + (along * WIRE_SPEED * dt) / len));
    this.going = Math.abs(this.t - was) > 1e-6;
    if (along < 0 && this.t <= 0.02) return { arrivedPoleId: s.poleAId };
    if (along > 0 && this.t >= 0.98) return { arrivedPoleId: s.poleBId };
    return null;
  }

  /** Return to pole climbing mode at the given pole (after finishing a wire crossing). */
  arriveAtPole(pole: PoleSpec): void {
    const y = this.span ? (pole.id === this.span.poleAId ? this.span.a.y : this.span.b.y) : pole.y + this.up;
    this.pole = pole;
    this.span = null;
    this.mode = 'pole';
    this.t = 0;
    this.up = Math.max(0.08, Math.min(this.top, y - pole.y));
    this.going = false;
  }

  /** World body position and facing while climbing a pole or crossing an overhead wire. */
  body(): { x: number; y: number; z: number; yawRad: number } {
    if (this.mode === 'wire' && this.span) {
      const s = this.span;
      const p = wirePointAt(s.a, s.b, s.sag, this.t);
      const yawRad = Math.atan2(s.b.x - s.a.x, s.b.z - s.a.z);
      return { x: p.x, y: p.y, z: p.z, yawRad };
    }
    const faceYaw = this.pole.alongX ? 0 : Math.PI / 2;
    return {
      x: this.pole.x - Math.sin(faceYaw) * POLE_BACK,
      y: this.pole.y + this.up,
      z: this.pole.z - Math.cos(faceYaw) * POLE_BACK,
      yawRad: faceYaw,
    };
  }
}
