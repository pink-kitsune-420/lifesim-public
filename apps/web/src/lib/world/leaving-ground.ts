import { flightEffort, flightOf, FLIGHT_ENERGY, jumpOf } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { AFLOAT, UNDER } from './in-water';
import type { OpenWorld } from './open-world';

// Jumping, flying and standing on things. The controller moves the player along the ground; this looks after height.

const GRAVITY = 15;
/** Metres a second, up or down, while flying. */
const CLIMB = 5;
/** As high as anyone goes: beyond this there is nothing left to see below. */
export const CEILING = 45;
/** How near the ground counts as being there. */
const HOVER = 0.55;

export interface AirInput {
  /** Pressed just now: a jump, or from the air, spreading your wings. */
  jump?: boolean;
  /** Take off or come down. */
  fly?: boolean;
  /** While flying or in the water: 1 to climb, -1 to sink. */
  rise?: number;
  /** In open space: brake. */
  steady?: boolean;
}

export class Height {
  /** Height of the feet. */
  y = 0;
  private vy = 0;
  /** 'ground' is also the top of a rock or a roof, and floating on the water; 'dive' is under it. */
  state: 'ground' | 'leap' | 'fly' | 'dive' = 'ground';
  /** Something to tell the player, until it is read. */
  notice: string | null = null;
  private checked = 0;
  /** Peak height reached since leaving ground, and any hard fall (>= 2.2 m) waiting to be reported. */
  private peakY = 0;
  private fallenDrop: number | null = null;
  /** Whether the water is somewhere to come down. */
  swims = true;

  constructor(private readonly game: Game) {}

  get aloft(): boolean {
    return this.state === 'leap' || this.state === 'fly';
  }
  get diving(): boolean {
    return this.state === 'dive';
  }
  /** Metres a second, up or down. */
  get rising(): number {
    return this.vy;
  }
  get flying(): boolean {
    return this.state === 'fly';
  }

  /** Put down somewhere: on what lies there, or in the air at `up` metres. */
  place(ground: number, up = 0, flying = false): void {
    this.y = ground + up;
    this.vy = 0;
    this.peakY = this.y;
    this.fallenDrop = null;
    this.state = flying ? 'fly' : 'ground';
  }

  /** What the body looks like doing it, for the views and for other players. */
  motion(): 'flying' | 'gliding' | 'jumping' | null {
    if (!this.aloft) return null;
    if (this.state === 'leap') return 'jumping';
    return flightOf(this.game, this.game.player.id)?.source.motion ?? 'gliding';
  }

  command(input: AirInput, outdoors: boolean): void {
    const who = this.game.player.id;
    if (input.fly) {
      if (this.state === 'fly') this.comeDown();
      else this.takeOff(outdoors);
    } else if (input.jump && this.state === 'ground') {
      const jump = jumpOf(this.game, who);
      if (jump.reason) this.notice = jump.reason;
      else {
        this.state = 'leap';
        this.peakY = this.y;
        this.vy = Math.sqrt(2 * GRAVITY * jump.metres);
      }
    } else if (input.jump && this.state === 'leap' && flightOf(this.game, who)) this.takeOff(outdoors);
  }

  private takeOff(outdoors: boolean): void {
    const flight = flightOf(this.game, this.game.player.id);
    if (!flight) return;
    if (flight.reason) this.notice = flight.reason;
    else if (!outdoors) this.notice = 'Not enough room to fly in here.';
    else {
      this.state = 'fly';
      this.vy = Math.max(this.vy, 3);
    }
  }

  /** Under the water, to `y` when that is where they already were. */
  dive(y?: number): void {
    this.state = 'dive';
    this.vy = 0;
    if (y !== undefined) this.y = y;
  }

  /**
   * One step under the water, at up to `speed` metres a second and no deeper than `metres`. Returns 'up' on coming back
   * to the surface, and 'deepest' when they try to go further down than they can.
   */
  stepUnder(dt: number, open: OpenWorld, x: number, z: number, rise: number, speed: number, metres: number): 'up' | 'deepest' | null {
    const afloat = open.groundAt(x, z) - AFLOAT;
    const bed = open.bedAt(x, z, this.y) + 0.12;
    const least = Math.max(bed, afloat - metres);
    this.vy += (rise * speed - this.vy) * Math.min(1, dt * 3.5);
    const to = this.y + this.vy * dt;
    // Where the bottom comes up toward the shore, so do they.
    this.y = to < least ? Math.min(least, this.y + dt * 3) : to;
    if (to < least) this.vy = Math.max(0, this.vy);
    if (this.y >= afloat - UNDER && (rise >= 0 || bed > afloat - UNDER * 2)) {
      this.state = 'ground';
      this.vy = 0;
      this.y = Math.max(bed - 0.12, afloat);
      return 'up';
    }
    return rise < 0 && to < least && least > bed ? 'deepest' : null;
  }

  /** Glide to whatever is below. */
  comeDown(why?: string): void {
    this.state = 'leap';
    this.vy = Math.min(this.vy, 0);
    if (why) this.notice = why;
  }

  /** Returns and clears the drop height (in metres) from the most recent hard landing (>= 2.2 m). */
  takeFall(): number | null {
    const drop = this.fallenDrop;
    this.fallenDrop = null;
    return drop;
  }

  /**
   * One step at (x, z), after moving there. `open` is null indoors. `flown` is the game minutes in the air not yet
   * charged, and `indoors` how high the floor of a room is there. Returns true when they have come down in water.
   */
  step(dt: number, open: OpenWorld | null, x: number, z: number, rise: number, flown: number, indoors = 0): boolean {
    const ground = open?.groundAt(x, z) ?? 0;
    const floor = open?.floorAt(x, z, this.y) ?? indoors;
    if (this.state === 'ground') {
      // Down a slope or a kerb you walk; off an edge you drop.
      if (this.y - floor > 0.5) {
        this.state = 'leap';
        this.peakY = this.y;
        this.vy = 0;
      } else if (floor - this.y > 0.35 && open) {
        // Hauling yourself out onto a jetty takes a moment.
        this.y += Math.min(floor - this.y, dt * 3.4);
      } else this.y = floor;
      return false;
    }
    if (this.state === 'leap') this.peakY = Math.max(this.peakY, this.y);
    const wet = floor < ground && (open?.depthAt(x, z) ?? 0) > 0.04;
    // Nobody who can't swim comes down in the water.
    const barred = wet && !this.swims;
    const surface = Math.max(ground, floor);
    if (this.state === 'fly') {
      this.vy += (rise * CLIMB - this.vy) * Math.min(1, dt * 5);
      this.y = Math.min(ground + CEILING, this.y + this.vy * dt);
      if (this.y < surface + HOVER) {
        // Sinking all the way is landing.
        if (rise < 0 && !barred) this.state = 'leap';
        else this.y += (surface + HOVER - this.y) * Math.min(1, dt * 8);
        if (this.y < surface) this.y = surface;
      }
      this.checked += dt;
      if (this.checked > 1) {
        this.checked = 0;
        const who = this.game.player.id;
        const left = this.game.stat(who, 'need.energy') - (flightEffort(this.game, who) * flown) / 60;
        if (left < FLIGHT_ENERGY) this.comeDown('You are too tired to stay up.');
        else if (flightOf(this.game, who)?.reason) this.comeDown(flightOf(this.game, who)!.reason!);
      }
      return false;
    }
    // Whoever can fly drifts down; anyone else falls.
    const soft = !!flightOf(this.game, this.game.player.id);
    this.vy = Math.max(soft ? -4 : -16, this.vy - GRAVITY * dt);
    this.y += this.vy * dt;
    if (this.vy > 0 || this.y > floor) return false;
    const drop = this.peakY - floor;
    if (!wet && !soft && drop >= 2.2) this.fallenDrop = drop;
    this.y = floor;
    this.peakY = floor;
    this.vy = 0;
    this.state = 'ground';
    return wet;
  }
}
