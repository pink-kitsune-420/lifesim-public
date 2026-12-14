import * as T from 'three';
import { timed } from '../studio/profile';
import { samplePlacement, type GarmentHand } from '@lifesim/bundled';
export type DressingFinish = (outcome: 'worn' | 'stowed' | 'placed' | 'cancel', message: string) => void;
import type { RoomStride } from '../garment-stride';
type Action = {
  stride?: RoomStride;
  approach?: number;
  support?: number;
  t: number;
  direction: -1 | 0 | 1;
  finish: DressingFinish;
  fromFloor: boolean;
};
const busy = 'Both hands must be free. Use Instant to change directly.';

type HandlingHooks = {
  readonly cloth: T.Mesh | undefined;
  hand?: GarmentHand;
  label: string;
  seconds: number;
  contactWidth: number;
  contactHeight: number;
  /** A rigid case can need clearance after opening the fingers.
   * Offsets in rig metres. A zero release keeps the arm engaged. */
  withdraw?(progress: number): { back: number; lift: number; side: number; release: number };
  targets(t: number, placing: boolean): { left: T.Vector3; right: T.Vector3; grip: number };
  phase(t: number, reverse: boolean): string;
  prepare?(): void;
  restore?(): void;
  invalidate?(): void;
  rename?(stowed: boolean): void;
  visible(worn: boolean): void;
  render(t: number, height?: number, approach?: number): void;
  dispose(): void;
};

/** One reversible clock, decision point, support reach and approach for all families.
 * The adapter owns fitting, grip targets and the private display surface. */
export function createGarmentHandling(root: T.Group, rest: T.Vector3[], stowed: boolean, hooks: HandlingHooks) {
  const { render, visible, hand } = hooks;
  const unavailable = (occupied: GarmentHand[]) => (hand ? occupied.includes(hand) : occupied.length > 0);
  const reason = hand ? 'Free the ' + hand + ' hand or use Instant.' : busy;
  visible(!stowed);
  let action: Action | undefined,
    disposed = false,
    floor = false;
  function setFloor(show: boolean) {
    if (disposed || action || floor === show || !stowed) return;
    floor = show;
    if (show) render(1.5);
    else if (hooks.cloth) hooks.cloth.visible = false;
  }
  function end(result: Parameters<DressingFinish>[0], message = '') {
    const a = action;
    if (!a) return;
    action = undefined;
    if (hooks.cloth) hooks.cloth.position.z = 0;
    hooks.restore?.();
    floor = false;
    if (hooks.cloth && result !== 'placed') hooks.cloth.visible = false;
    visible(result === 'worn' || (result === 'cancel' && !stowed));
    if (result === 'cancel' && a.fromFloor) setFloor(true);
    if (result === 'placed') render(1.5, a.support);
    a.finish(result, message);
  }
  function cancel(message = 'Dressing cancelled') {
    end('cancel', message);
  }
  function start(occupied: GarmentHand[], fromFloor: boolean, finish: DressingFinish) {
    if (disposed || action) throw Error('Dressing unavailable.');
    if (unavailable(occupied)) throw Error(reason);
    hooks.prepare?.();
    action = { t: stowed ? (fromFloor ? 1.5 : 1) : 0, direction: stowed ? -1 : 1, finish, fromFloor: stowed && fromFloor };
  }
  function handle(origin: 'worn' | 'carried' | 'surface', height: number, finish: DressingFinish) {
    samplePlacement(0, height);
    if ((origin === 'worn') === stowed) throw Error('Incompatible garment pose.');
    start([], false, finish);
    const a = action!;
    a.support = height;
    if (origin === 'surface') a.t = 1.5;
    if (origin === 'carried') a.direction = 0;
  }
  function decide(choice: 'stow' | 'place' | 'return') {
    if (!action || action.approach || action.direction !== 0) return;
    if (choice === 'stow') end('stowed');
    else action.direction = choice === 'place' ? 1 : -1;
  }
  function step(dt: number, occupied: GarmentHand[], blocked?: (point: T.Vector3) => boolean) {
    const a = action;
    if (!a) return;
    if (unavailable(occupied)) {
      cancel(reason);
      return;
    }
    if (!Number.isFinite(dt) || dt < 0) {
      cancel();
      return;
    }
    // Walk with a carried copy in the hands. A worn or placed copy
    // waits in its starting pose until the actor reaches the support.
    if (a.approach && a.t !== 1) return;
    const next =
      a.t + (a.direction * Math.min(0.1, dt)) / (a.support !== undefined && (a.t > 1 || (a.t === 1 && a.direction > 0)) ? 3.6 : hooks.seconds);
    if ((a.direction === 1 && a.t < 1 && next >= 1) || (a.support !== undefined && a.t > 1 && next <= 1)) {
      a.t = 1;
      a.direction = 0;
    } else a.t = next;
    if (a.t <= 0 && a.direction < 0) {
      end(stowed ? 'worn' : 'cancel', stowed ? '' : 'Back on');
      return;
    }
    if (a.t >= 1.5 && a.direction > 0) {
      end('placed');
      return;
    }
    const { left, right, grip } = hooks.targets(a.t, a.support !== undefined);
    let weight = grip;
    if (a.support !== undefined && a.t > 1) {
      const p = samplePlacement(2 * (a.t - 1), a.support);
      const retreat = hooks.withdraw?.(2 * (a.t - 1));
      weight = 1 - (retreat?.release ?? p.release);
      for (const [target, sign] of [
        [left, 1],
        [right, -1],
      ] as const) {
        const contact = root.localToWorld(
          new T.Vector3(
            sign * (hooks.contactWidth + (retreat?.side ?? 0)),
            a.support + hooks.contactHeight + (retreat?.lift ?? 0),
            p.depth - 0.065 - (retreat?.back ?? 0),
          ),
        );
        if (retreat) {
          // Reach high supports in two stages. Move up before
          // crossing the edge, with offsets in the actor's frame.
          root.worldToLocal(target);
          root.worldToLocal(contact);
          const delta = contact.y - target.y;
          const prep = T.MathUtils.smoothstep(delta, 0.04, 0.19);
          const progress = 2 * (a.t - 1);
          const advance = T.MathUtils.smoothstep(progress, 0.22 * prep, 0.6);
          target.lerp(contact, advance);
          target.y += delta * prep * (T.MathUtils.smoothstep(progress, 0, 0.21) - advance);
          root.localToWorld(target);
        } else target.lerp(contact, p.reach);
      }
    }
    if (weight && ((hand !== 'right' && blocked?.(left)) || (hand !== 'left' && blocked?.(right)))) {
      cancel('Path blocked. Clear space or use Instant.');
      return;
    }
    return {
      left: hand === 'right' ? undefined : left,
      right: hand === 'left' ? undefined : right,
      leftWeight: hand === 'right' ? 0 : weight,
      rightWeight: hand === 'left' ? 0 : weight,
    };
  }
  return {
    hand,
    get movingMesh() {
      return hooks.cloth;
    },
    start,
    handle,
    get bend() {
      return action?.support !== undefined && action.t > 1 ? samplePlacement(2 * (action.t - 1), action.support).bend : 0;
    },
    step,
    decide,
    cancel,
    setFloor,
    get stowed() {
      return stowed;
    },
    setStowed(next: boolean) {
      cancel();
      if (hooks.cloth) hooks.cloth.visible = false;
      floor = false;
      stowed = next;
      hooks.rename?.(next);
      visible(!next);
    },
    approach(distance: number) {
      if (!action || action.support === undefined || !Number.isFinite(distance) || distance < 0) throw Error('Invalid garment approach');
      action.approach = distance;
    },
    draw() {
      const a = action;
      if (a) {
        timed(hooks.label, () => render(a.t, a.support, a.approach));
        // The cloth is parented to the actor. Counter its approach translation
        // while the fitted fold is resting in room coordinates.
        if (hooks.cloth && a.t === 1.5) hooks.cloth.position.z += a.approach ?? 0;
      }
    },
    get stepLength() {
      const leg = rest[13]!.distanceTo(rest[14]!) + rest[14]!.distanceTo(rest[15]!);
      return T.MathUtils.clamp(leg * 0.44, 0.26, 0.45);
    },
    setStride(next?: RoomStride) {
      if (action?.support !== undefined) action.stride = next;
    },
    get stride() {
      return action?.stride;
    },
    get placing() {
      return action?.support !== undefined;
    },
    get active() {
      return !!action;
    },
    retarget(height: number) {
      samplePlacement(0, height);
      if (!action || action.approach || action.t !== 1 || action.direction !== 0 || action.support === undefined)
        throw Error('Hold the garment before moving it');
      action.support = height;
      hooks.invalidate?.();
    },
    get held() {
      return action?.direction === 0 && !action.approach;
    },
    get phase() {
      return action ? hooks.phase(action.t, action.direction < 0) : '';
    },
    dispose() {
      cancel();
      disposed = true;
      hooks.dispose();
    },
  };
}
