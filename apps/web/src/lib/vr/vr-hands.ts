// Two-hand Step 4 physics bridge for experimental WebXR VR.
// Connects left/right controller poses, grip/squeeze, and trigger inputs directly onto
// hands-on.ts, thing-physics.ts, room-pushing.ts, fallen-pieces.ts, and hand-body.ts IK.

import type { V3 } from '../world/fight-body';
import type { HandsAt } from '../world/hand-body';
import { IN_HAND, REACH_M, thingOnRay, type Holder } from '../world/hands-on';
import type { LooseThing } from '../world/street-things';
import type { WorldController } from '../world/world-controller';
import type { VRControllerState, VRHandedness } from './xr-types';

const GRIP_ON = 0.65;
const GRIP_OFF = 0.35;
const TRIGGER_ON = 0.65;
const NEAR_GRAB_M = 0.36;
const THROW_MIN_MPS = 1.2;
const SWIPE_SHOVE_MPS = 1.4;
const FURNITURE_TIP_MPS = 1.1;
const TWO_HAND_LIFT_M = 0.12;

export interface VRHandsDeps {
  ctrl: WorldController;
  mutate: (fn: () => void) => void;
  say?: (text: string) => void;
  /** Skip controller grab/trigger if that hand is clicking the floating VR HUD. */
  hudConsumed?: Partial<Record<VRHandedness, boolean>>;
}

interface HandGrabState {
  active: boolean;
  kind: 'none' | 'item' | 'furniture';
  pileId: string | null;
  startY: number;
  lastShoveMs: number;
}

const emptyState = (): HandGrabState => ({ active: false, kind: 'none', pileId: null, startY: 0, lastShoveMs: -Infinity });

function findNearestThing(things: readonly LooseThing[], pos: V3, maxDist: number): LooseThing | null {
  let best: { thing: LooseThing; dist: number } | null = null;
  for (const t of things) {
    if (t.kind !== 'item' && t.id !== IN_HAND) continue;
    const cy = t.y + t.h * 0.5;
    const d = Math.hypot(t.x - pos.x, cy - pos.y, t.z - pos.z) - Math.max(t.w, t.d) * 0.4;
    if (d <= maxDist && (!best || d < best.dist)) best = { thing: t, dist: d };
  }
  return best?.thing ?? null;
}

export class VRHandsBridge {
  private states: Record<VRHandedness, HandGrabState> = {
    left: emptyState(),
    right: emptyState(),
  };
  private liftedTwoHands = false;
  private tippedThisHold = false;
  private lastControllers: Record<VRHandedness, VRControllerState> | null = null;

  get heldSummary(): string | null {
    const anyItem = this.states.left.kind === 'item' || this.states.right.kind === 'item';
    if (anyItem) return this.states.right.pileId ?? this.states.left.pileId ?? 'item';
    if (this.states.left.kind === 'furniture' || this.states.right.kind === 'furniture') return 'furniture';
    return null;
  }

  get twoHandFurnitureHold(): boolean {
    return this.states.left.kind === 'furniture' && this.states.right.kind === 'furniture';
  }

  step(dtSeconds: number, controllers: Record<VRHandedness, VRControllerState>, deps: VRHandsDeps): void {
    this.lastControllers = controllers;
    const { ctrl, mutate, say, hudConsumed } = deps;
    const hands = ctrl.getHands();
    const me = ctrl.getPlayer();
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const holder: Holder = { x: me.x, y: me.y, z: me.z, yawRad: me.yawRad, size: (me.physicalHeightM ?? 1.7) / 1.7 };

    for (const side of ['left', 'right'] as const) {
      const c = controllers[side];
      const st = this.states[side];
      if (!c.connected || hudConsumed?.[side]) continue;

      const pressed = c.grip >= GRIP_ON;
      const released = c.grip <= GRIP_OFF;

      if (!st.active && pressed) {
        this.tryGrab(side, c, holder, deps);
      } else if (st.active && released) {
        this.releaseHand(side, c, deps);
      } else if (st.active && st.kind === 'item') {
        const yaw = Math.atan2(-c.pose.forward.x, -c.pose.forward.z);
        hands.moveTo(c.pose.position, yaw);
      } else if (!st.active && c.speed >= SWIPE_SHOVE_MPS && nowMs - st.lastShoveMs > 240) {
        const hit = findNearestThing(ctrl.getThingsAbout(), c.pose.position, NEAR_GRAB_M);
        if (hit) {
          hands.shove(hit, ctrl.getHandsEnv(), { x: c.velocity.x, z: c.velocity.z });
          st.lastShoveMs = nowMs;
        }
      }
    }

    // Two-handed heavy lift & furniture tip
    const leftFurn = this.states.left.kind === 'furniture';
    const rightFurn = this.states.right.kind === 'furniture';
    if (leftFurn || rightFurn) {
      const holding = ctrl.getPushing().hold;
      if (!holding) {
        if (leftFurn) Object.assign(this.states.left, emptyState());
        if (rightFurn) Object.assign(this.states.right, emptyState());
        this.liftedTwoHands = false;
        this.tippedThisHold = false;
      } else {
        const avgDeltaY =
          leftFurn && rightFurn
            ? (controllers.left.pose.position.y - this.states.left.startY + (controllers.right.pose.position.y - this.states.right.startY)) * 0.5
            : (leftFurn ? controllers.left : controllers.right).pose.position.y - (leftFurn ? this.states.left : this.states.right).startY;
        const triggerHeld = (leftFurn && controllers.left.trigger >= TRIGGER_ON) || (rightFurn && controllers.right.trigger >= TRIGGER_ON);
        if (!this.liftedTwoHands && ((leftFurn && rightFurn && avgDeltaY > TWO_HAND_LIFT_M) || (leftFurn && rightFurn && triggerHeld))) {
          const why = ctrl.liftPiece();
          if (why) say?.(why);
          else this.liftedTwoHands = true;
        }

        const lead = rightFurn ? controllers.right : controllers.left;
        const horizSpeed = Math.hypot(lead.velocity.x, lead.velocity.z);
        if (!this.tippedThisHold && horizSpeed >= FURNITURE_TIP_MPS && (lead.trigger >= TRIGGER_ON || dtSeconds > 0)) {
          const fwdDot = lead.velocity.x * Math.sin(me.yawRad) + lead.velocity.z * Math.cos(me.yawRad);
          if (fwdDot >= FURNITURE_TIP_MPS * 0.65 && (lead.trigger >= TRIGGER_ON || horizSpeed >= FURNITURE_TIP_MPS * 1.4)) {
            const why = ctrl.pushOverPiece();
            if (why) say?.(why);
            else this.tippedThisHold = true;
          }
        }
      }
    }

    void mutate;
  }

  private tryGrab(side: VRHandedness, c: VRControllerState, holder: Holder, deps: VRHandsDeps): void {
    const { ctrl, mutate, say } = deps;
    const hands = ctrl.getHands();
    const otherSide: VRHandedness = side === 'left' ? 'right' : 'left';
    const other = this.states[otherSide];
    const st = this.states[side];

    // If the other hand is already gripping furniture, join for a two-handed heavy lift.
    if (other.kind === 'furniture') {
      st.active = true;
      st.kind = 'furniture';
      st.startY = c.pose.position.y;
      return;
    }

    // 1. Try grabbing a loose thing near hand, then along controller ray within REACH_M.
    const things = ctrl.getThingsAbout();
    const near = findNearestThing(things, c.pose.position, NEAR_GRAB_M);
    const ray = { from: c.pose.position, to: c.pose.forward };
    const picked = near ?? (other.kind === 'item' ? null : thingOnRay(things, ray, holder, 0.08));
    if (picked && other.pileId !== picked.id && !hands.byHand) {
      let took = false;
      const run = () => {
        const own = ctrl.loosen(picked);
        if (!own) return;
        took = hands.grab(own, ctrl.getHandsEnv(), ray);
      };
      if (picked.id === IN_HAND || picked.small) mutate(run);
      else run();
      if (took) {
        st.active = true;
        st.kind = 'item';
        st.pileId = hands.heldPileId ?? picked.id;
        st.startY = c.pose.position.y;
        return;
      }
    }

    // 2. Fall back to grabbing nearby room furniture (or standing up fallen furniture).
    const piece = ctrl.pieceInReach();
    if (piece) {
      if (piece.fallen) {
        const why = ctrl.standUpPiece();
        if (why) say?.(why);
        return;
      }
      if (ctrl.grabPiece()) {
        st.active = true;
        st.kind = 'furniture';
        st.pileId = piece.key;
        st.startY = c.pose.position.y;
        this.liftedTwoHands = false;
        this.tippedThisHold = false;
      }
    } else if (picked && Math.hypot(picked.x - holder.x, picked.z - holder.z) > REACH_M) {
      say?.("You can't reach that from here.");
    }
  }

  private releaseHand(side: VRHandedness, c: VRControllerState, deps: VRHandsDeps): void {
    const { ctrl } = deps;
    const hands = ctrl.getHands();
    const st = this.states[side];
    const otherSide: VRHandedness = side === 'left' ? 'right' : 'left';
    const other = this.states[otherSide];

    if (st.kind === 'item') {
      if (c.speed >= THROW_MIN_MPS) {
        const v = hands.clampReleaseVelocity(c.velocity);
        hands.release(v);
      } else {
        hands.release();
      }
    } else if (st.kind === 'furniture') {
      if (other.kind !== 'furniture') {
        ctrl.getPushing().letGo();
        this.liftedTwoHands = false;
        this.tippedThisHold = false;
      }
    }

    Object.assign(st, emptyState());
  }

  /** Convert current VR hand world positions into body-local `HandsAt` for `hand-body.ts` IK. */
  getHandsAt(player: { x: number; y: number; z: number; yawRad: number; physicalHeightM?: number }): HandsAt | null {
    const cs = this.lastControllers;
    if (!cs || (!cs.left.connected && !cs.right.connected)) return null;
    const c = Math.cos(player.yawRad);
    const s = Math.sin(player.yawRad);
    const k = (player.physicalHeightM ?? 1.7) / 1.7;
    const toLocal = (p: V3): V3 => {
      const dx = p.x - player.x;
      const dz = p.z - player.z;
      return {
        x: (dx * c - dz * s) / k,
        y: (p.y - player.y) / k,
        z: (dz * c + dx * s) / k,
      };
    };
    const out: HandsAt = {};
    if (cs.left.connected) out.left = toLocal(cs.left.pose.position);
    if (cs.right.connected) out.right = toLocal(cs.right.pose.position);
    return out;
  }

  /** Cleanly release everything on VR exit so nothing remains locked in hand. */
  releaseAll(ctrl: WorldController | null): void {
    if (ctrl) {
      if (this.states.left.kind === 'item' || this.states.right.kind === 'item') {
        ctrl.getHands().release();
      }
      if (this.states.left.kind === 'furniture' || this.states.right.kind === 'furniture') {
        ctrl.getPushing().letGo();
      }
    }
    this.states.left = emptyState();
    this.states.right = emptyState();
    this.liftedTwoHands = false;
    this.tippedThisHold = false;
    this.lastControllers = null;
  }
}
