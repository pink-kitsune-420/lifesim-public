// What a good camera operator would do, the same for every view: look where you're going, come in close in a small
// room, step back when it's big or busy, and widen out at speed. Views decide how to show it.

/** Smart: frames things for you. Follow: also turns with you when riding. Steady: only what you set yourself. */
export type CameraHelp = 'smart' | 'follow' | 'steady';
export const CAMERA_HELP: readonly { id: CameraHelp; label: string; about: string }[] = [
  { id: 'smart', label: 'Smart camera', about: 'Looks ahead, and moves in or out to suit the room, the crowd and your speed' },
  { id: 'follow', label: 'Follow camera', about: 'As Smart, and turns with you when you ride' },
  { id: 'steady', label: 'Steady camera', about: 'Only moves when you do' },
];
const KEY = 'lifesim.world.camera.v1';
export function savedCameraHelp(): CameraHelp {
  try {
    const v = localStorage.getItem(KEY);
    return CAMERA_HELP.find((h) => h.id === v)?.id ?? 'smart';
  } catch {
    return 'smart';
  }
}
export function saveCameraHelp(v: CameraHelp): void {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    // Private browsing: it lasts for this visit.
  }
}

export interface Around {
  x: number;
  z: number;
  /** The way they move, in metres per second. */
  vx: number;
  vz: number;
  /** Length of what they ride, or 0 on foot. */
  rideM: number;
  /** Metres above the ground. */
  up?: number;
  /** The room they're in; null outdoors. */
  room: { w: number; d: number } | null;
  people: readonly { x: number; z: number }[];
}

const smooth = (from: number, to: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** How wide to frame, where 1 is the view's own framing. */
export function framingFor(a: Around): number {
  const speed = Math.hypot(a.vx, a.vz);
  // A box room fills the picture from close by; a hall needs a step back.
  const size = a.room ? Math.sqrt(a.room.w * a.room.d) : 0;
  let wide = a.room ? 0.84 + 0.16 * smooth(2.6, 5, size) + 0.28 * smooth(6, 11, size) : 1;
  const near = a.people.map((p) => Math.hypot(p.x - a.x, p.z - a.z)).filter((d) => d < 7);
  // One other person needs no more room than you do; a group does, as far out as it stands.
  const crowd = smooth(1, 5, near.length);
  if (crowd) wide *= 1 + crowd * Math.min(0.3, 0.06 * Math.max(...near));
  if (a.rideM) wide *= 1 + 0.6 * Math.min(1, speed / 15) + Math.max(0, a.rideM - 1.8) * 0.12;
  else wide *= 1 + 0.1 * smooth(2.2, 4.5, speed);
  // The higher up, the more there is to see below.
  if (a.up) wide *= 1 + 0.95 * smooth(3, 26, a.up);
  return wide;
}

/** How far ahead to look, in metres. */
export function leadFor(a: Around): { x: number; z: number } {
  const speed = Math.hypot(a.vx, a.vz);
  if (speed < 0.3) return { x: 0, z: 0 };
  const far = a.rideM ? Math.min(9, speed * 0.8) : a.room ? Math.min(0.5, speed * 0.25) : Math.min(2, speed * 0.55);
  return { x: (a.vx / speed) * far, z: (a.vz / speed) * far };
}

/** Eases toward good framing, so the picture never jumps and small wobbles don't show. */
export class CameraSense {
  wide = 1;
  lead = { x: 0, z: 0 };
  private wideV = 0;
  private leadV = { x: 0, z: 0 };
  private last: { x: number; z: number } | null = null;
  private v = { x: 0, z: 0 };

  /** True while the framing is still moving. */
  step(a: Omit<Around, 'vx' | 'vz'>, dt: number, help: CameraHelp): boolean {
    const was = this.last ?? a;
    this.last = { x: a.x, z: a.z };
    // Stepping through a door or being set down elsewhere isn't travel.
    const jumped = Math.hypot(a.x - was.x, a.z - was.z) > 3;
    const soon = 1 - Math.exp(-dt * 6);
    if (jumped) this.v = { x: 0, z: 0 };
    else if (dt > 0) {
      this.v.x += ((a.x - was.x) / dt - this.v.x) * soon;
      this.v.z += ((a.z - was.z) / dt - this.v.z) * soon;
    }
    const around = { ...a, vx: this.v.x, vz: this.v.z };
    // Riding widens the view whatever the setting: at speed you'd otherwise be driving blind.
    const wide = help === 'steady' ? (a.rideM ? framingFor({ ...around, people: [] }) : 1) : framingFor(around);
    const lead = help === 'steady' && !a.rideM ? { x: 0, z: 0 } : leadFor(around);
    if (jumped) {
      [this.wide, this.wideV, this.lead, this.leadV] = [wide, 0, { x: 0, z: 0 }, { x: 0, z: 0 }];
      return true;
    }
    const ease = (at: number, to: number, v: number, quick: number): [number, number] => {
      const e = Math.exp(-quick * dt);
      const off = at - to;
      const pull = (v + quick * off) * dt;
      return [to + (off + pull) * e, (v - quick * pull) * e];
    };
    [this.wide, this.wideV] = ease(this.wide, wide, this.wideV, 2.4);
    [this.lead.x, this.leadV.x] = ease(this.lead.x, lead.x, this.leadV.x, 3);
    [this.lead.z, this.leadV.z] = ease(this.lead.z, lead.z, this.leadV.z, 3);
    return Math.abs(this.wideV) > 0.004 || Math.hypot(this.leadV.x, this.leadV.z) > 0.02;
  }
}

/**
 * Whether the Side view should swing round: someone who keeps going into or out of the picture is following a street
 * the view can't show. Reports a quarter turn once they have gone `after` metres that way.
 */
export class CornerSense {
  private into = 0;
  /** `right` and `near` are this frame's step as seen on screen. Returns the way to turn, or 0. */
  step(right: number, near: number, after: number): 1 | -1 | 0 {
    const [r, n] = [Math.abs(right), Math.abs(near)];
    if (r + n < 1e-4) return 0;
    if (r > n * 0.6) {
      this.into = 0;
      return 0;
    }
    if (Math.sign(near) !== Math.sign(this.into)) this.into = 0;
    this.into += near;
    if (Math.abs(this.into) < after) return 0;
    this.into = 0;
    // Turning so that they go on to the right.
    return near < 0 ? -1 : 1;
  }
  reset(): void {
    this.into = 0;
  }
}
