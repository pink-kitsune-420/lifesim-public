// WebXR session lifecycle manager & controller/head pose extractor.
// Zero runtime cost when VR is inactive; graceful fallback when WebXR is unavailable.

import type {
  VRControllerState,
  VRHandedness,
  VRHandPose,
  VRHeadPose,
  VRQuat,
  VRStatus,
  VRVec3,
  XRFrameLike,
  XRReferenceSpaceLike,
  XRRendererLike,
  XRSessionLike,
  XRSystemLike,
} from './xr-types';

const VEL_EMA = 0.35;

export function getXRSystem(nav?: { xr?: XRSystemLike }): XRSystemLike | null {
  const host = nav ?? (typeof navigator !== 'undefined' ? (navigator as unknown as { xr?: XRSystemLike }) : undefined);
  return host?.xr && typeof host.xr.isSessionSupported === 'function' ? host.xr : null;
}

export async function checkVRSupport(nav?: { xr?: XRSystemLike }): Promise<boolean> {
  const xr = getXRSystem(nav);
  if (!xr) return false;
  try {
    return Boolean(await xr.isSessionSupported('immersive-vr'));
  } catch {
    return false;
  }
}

function rotateVecByQuat(v: VRVec3, q: VRQuat): VRVec3 {
  const ix = q.w * v.x + q.y * v.z - q.z * v.y;
  const iy = q.w * v.y + q.z * v.x - q.x * v.z;
  const iz = q.w * v.z + q.x * v.y - q.y * v.x;
  const iw = -q.x * v.x - q.y * v.y - q.z * v.z;
  return {
    x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
  };
}

function multiplyQuat(a: VRQuat, b: VRQuat): VRQuat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

export function quatFromYaw(yawRad: number): VRQuat {
  const h = yawRad * 0.5;
  return { x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) };
}

function toWorldPose(localPos: VRVec3, localQuat: VRQuat, rigOrigin: VRVec3, rigYawRad: number): VRHandPose {
  const rigQ = quatFromYaw(rigYawRad);
  const rotated = rotateVecByQuat(localPos, rigQ);
  const quaternion = multiplyQuat(rigQ, localQuat);
  const forward = rotateVecByQuat({ x: 0, y: 0, z: -1 }, quaternion);
  const up = rotateVecByQuat({ x: 0, y: 1, z: 0 }, quaternion);
  return {
    position: {
      x: rigOrigin.x + rotated.x,
      y: rigOrigin.y + rotated.y,
      z: rigOrigin.z + rotated.z,
    },
    quaternion,
    forward,
    up,
  };
}

function emptyHand(handedness: VRHandedness): VRControllerState {
  return {
    handedness,
    connected: false,
    pose: {
      position: { x: 0, y: 0, z: 0 },
      quaternion: { x: 0, y: 0, z: 0, w: 1 },
      forward: { x: 0, y: 0, z: -1 },
      up: { x: 0, y: 1, z: 0 },
    },
    grip: 0,
    trigger: 0,
    stickX: 0,
    stickY: 0,
    velocity: { x: 0, y: 0, z: 0 },
    speed: 0,
  };
}

export class VRSessionManager {
  status: VRStatus = 'idle';
  supported = false;
  error: string | null = null;
  session: XRSessionLike | null = null;
  refSpace: XRReferenceSpaceLike | null = null;

  private renderer: XRRendererLike | null = null;
  private onEndBound: (() => void) | null = null;
  private onEndCallback: (() => void) | null = null;
  private listeners = new Set<() => void>();
  private prevPos: Record<VRHandedness, VRVec3 | null> = { left: null, right: null };
  private smoothVel: Record<VRHandedness, VRVec3> = {
    left: { x: 0, y: 0, z: 0 },
    right: { x: 0, y: 0, z: 0 },
  };
  private hands: Record<VRHandedness, VRControllerState> = {
    left: emptyHand('left'),
    right: emptyHand('right'),
  };

  get active(): boolean {
    return this.status === 'active' && this.session !== null;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  async checkSupport(nav?: { xr?: XRSystemLike }): Promise<boolean> {
    this.supported = await checkVRSupport(nav);
    if (!this.supported && this.status === 'idle') this.status = 'unsupported';
    else if (this.supported && this.status === 'unsupported') this.status = 'idle';
    this.emit();
    return this.supported;
  }

  async enter(renderer: XRRendererLike, opts?: { nav?: { xr?: XRSystemLike }; onSessionEnd?: () => void }): Promise<boolean> {
    if (this.active || this.status === 'entering') return this.active;
    const xr = getXRSystem(opts?.nav);
    if (!xr) {
      this.supported = false;
      this.status = 'unsupported';
      this.error = 'WebXR is not available in this browser.';
      this.emit();
      return false;
    }

    this.status = 'entering';
    this.error = null;
    this.renderer = renderer;
    this.onEndCallback = opts?.onSessionEnd ?? null;
    this.emit();

    try {
      const session = await xr.requestSession('immersive-vr', {
        optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'],
      });
      this.session = session;
      this.onEndBound = () => this.cleanupAfterEnd();
      session.addEventListener('end', this.onEndBound);

      if (renderer.xr) {
        renderer.xr.enabled = true;
        renderer.xr.setReferenceSpaceType?.('local-floor');
        if (renderer.xr.setSession) {
          await renderer.xr.setSession(session as never);
        }
        const xrRef = renderer.xr.getReferenceSpace?.() as XRReferenceSpaceLike | null | undefined;
        this.refSpace = xrRef ?? (await session.requestReferenceSpace('local-floor'));
      } else {
        this.refSpace = await session.requestReferenceSpace('local-floor');
      }

      this.prevPos.left = null;
      this.prevPos.right = null;
      this.smoothVel.left = { x: 0, y: 0, z: 0 };
      this.smoothVel.right = { x: 0, y: 0, z: 0 };
      this.status = 'active';
      this.emit();
      return true;
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
      this.cleanupAfterEnd('error');
      return false;
    }
  }

  async exit(): Promise<void> {
    const session = this.session;
    if (!session) {
      this.cleanupAfterEnd();
      return;
    }
    this.status = 'exiting';
    this.emit();
    try {
      await session.end();
    } catch {
      /* session may already be ended */
    } finally {
      this.cleanupAfterEnd();
    }
  }

  private cleanupAfterEnd(nextStatus: VRStatus = this.supported ? 'idle' : 'unsupported'): void {
    const session = this.session;
    if (session && this.onEndBound) {
      try {
        session.removeEventListener('end', this.onEndBound);
      } catch {
        /* ignore */
      }
    }
    if (this.renderer?.xr) {
      this.renderer.xr.enabled = false;
    }
    const cb = this.onEndCallback;
    this.session = null;
    this.refSpace = null;
    this.onEndBound = null;
    this.onEndCallback = null;
    this.prevPos.left = null;
    this.prevPos.right = null;
    this.hands.left.connected = false;
    this.hands.right.connected = false;
    this.status = nextStatus;
    this.emit();
    cb?.();
  }

  readHeadPose(frame: XRFrameLike, refSpace: XRReferenceSpaceLike, rigOrigin: VRVec3, rigYawRad: number): VRHeadPose | null {
    const viewer = frame.getViewerPose(refSpace);
    if (!viewer) return null;
    const p = viewer.transform.position;
    const o = viewer.transform.orientation;
    const world = toWorldPose({ x: p.x, y: p.y, z: p.z }, { x: o.x, y: o.y, z: o.z, w: o.w }, rigOrigin, rigYawRad);
    const f = world.forward;
    const yawRad = Math.atan2(-f.x, -f.z);
    const pitchRad = Math.asin(Math.max(-1, Math.min(1, f.y)));
    return {
      position: world.position,
      quaternion: world.quaternion,
      yawRad,
      pitchRad,
      forward: f,
    };
  }

  readControllers(
    frame: XRFrameLike,
    refSpace: XRReferenceSpaceLike,
    rigOrigin: VRVec3,
    rigYawRad: number,
    dtSeconds: number,
  ): Record<VRHandedness, VRControllerState> {
    this.hands.left.connected = false;
    this.hands.right.connected = false;
    const session = this.session ?? frame.session;
    const dt = Math.max(1 / 240, Math.min(0.1, dtSeconds));

    for (const source of session.inputSources) {
      if (source.handedness !== 'left' && source.handedness !== 'right') continue;
      const side = source.handedness;
      const poseSpace = source.gripSpace ?? source.targetRaySpace;
      const xrPose = frame.getPose(poseSpace, refSpace);
      if (!xrPose) continue;

      const p = xrPose.transform.position;
      const o = xrPose.transform.orientation;
      const pose = toWorldPose({ x: p.x, y: p.y, z: p.z }, { x: o.x, y: o.y, z: o.z, w: o.w }, rigOrigin, rigYawRad);

      const prev = this.prevPos[side];
      const vel = this.smoothVel[side];
      if (prev) {
        const vx = (pose.position.x - prev.x) / dt;
        const vy = (pose.position.y - prev.y) / dt;
        const vz = (pose.position.z - prev.z) / dt;
        vel.x += (vx - vel.x) * VEL_EMA;
        vel.y += (vy - vel.y) * VEL_EMA;
        vel.z += (vz - vel.z) * VEL_EMA;
      } else {
        vel.x = vel.y = vel.z = 0;
      }
      this.prevPos[side] = { ...pose.position };

      const gp = source.gamepad;
      const trigger = gp?.buttons[0]?.value ?? (gp?.buttons[0]?.pressed ? 1 : 0);
      const grip = gp?.buttons[1]?.value ?? (gp?.buttons[1]?.pressed ? 1 : 0);
      const stickX = gp?.axes[2] ?? gp?.axes[0] ?? 0;
      const stickY = gp?.axes[3] ?? gp?.axes[1] ?? 0;

      const hand = this.hands[side];
      hand.connected = true;
      hand.pose = pose;
      hand.grip = Math.max(0, Math.min(1, grip));
      hand.trigger = Math.max(0, Math.min(1, trigger));
      hand.stickX = Math.max(-1, Math.min(1, stickX));
      hand.stickY = Math.max(-1, Math.min(1, stickY));
      hand.velocity = { ...vel };
      hand.speed = Math.hypot(vel.x, vel.y, vel.z);
    }

    return this.hands;
  }
}
