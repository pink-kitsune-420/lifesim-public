import type { AirInput } from './leaving-ground';

/** Two presses within this long are a double press. */
const DOUBLE_MS = 320;

// Space normally presses the focused button. After a click that button still has focus, but Space should then jump:
// it only belongs to the button for someone getting about with Tab.
let tabbed = false;
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => e.key === 'Tab' && (tabbed = true), true);
  window.addEventListener('pointerdown', () => (tabbed = false), true);
}

/** Space, C and the on-screen buttons, turned into what the character should do. The same in every walkable view. */
export class AirKeys {
  private up = false;
  private down = false;
  private jump = false;
  private fly = false;
  private last = -Infinity;
  /** Holding still, where nothing else would stop them. */
  steady = false;

  /** True when the key was one of ours. */
  press(e: KeyboardEvent, flying: boolean): boolean {
    if (e.key.toLowerCase() === 'c') {
      this.down = true;
      return true;
    }
    if (e.key !== ' ') return false;
    if (tabbed && (e.target as Element | null)?.closest?.('button, a, summary, [role="button"]')) return false;
    e.preventDefault();
    if (!e.repeat) this.space(flying, e.timeStamp);
    return true;
  }

  private space(flying: boolean, at: number): void {
    this.up = true;
    // On the ground the first press jumps and the second, in the air, takes off. Flying, a double press comes down.
    if (!flying) this.jump = true;
    else if (at - this.last < DOUBLE_MS) this.fly = true;
    this.last = flying ? at : -Infinity;
  }

  release(e: KeyboardEvent): void {
    if (e.key === ' ') {
      // Some browsers click the focused button when Space comes up.
      if (this.up) e.preventDefault();
      this.up = false;
    } else if (e.key.toLowerCase() === 'c') this.down = false;
  }

  /** From the on-screen buttons. */
  tapJump(): void {
    this.jump = true;
  }
  tapFly(): void {
    this.fly = true;
  }
  hold(way: 1 | -1, on: boolean): void {
    if (way > 0) this.up = on;
    else this.down = on;
  }

  letGo(): void {
    this.up = this.down = this.jump = this.fly = this.steady = false;
  }

  /** What to do this frame. Presses count once. */
  read(): AirInput {
    const { jump, fly } = this;
    this.jump = this.fly = false;
    return { jump, fly, rise: (this.up ? 1 : 0) - (this.down ? 1 : 0), ...(this.steady ? { steady: true } : {}) };
  }
}
