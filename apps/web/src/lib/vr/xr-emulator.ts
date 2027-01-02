// Clean-room zero-dependency WebXR emulator for unit tests and Playwright E2E.
// NOT based on IWER or any third-party WebXR polyfill; authored purely against the public WebXR specification.

import type {
  VRHandedness,
  VRQuat,
  VRVec3,
  XRFrameLike,
  XRInputSourceLike,
  XRReferenceSpaceLike,
  XRSessionLike,
  XRSystemLike,
  XRViewLike,
  XRWebGLLayerLike,
} from './xr-types';

export interface MockHandInput {
  grip?: number;
  trigger?: number;
  stickX?: number;
  stickY?: number;
  squeeze?: boolean;
}

export interface MockXRDriver {
  setHeadPose(pos: VRVec3, yawRad?: number, pitchRad?: number): void;
  setHandPose(hand: VRHandedness, pos: VRVec3, yawRad?: number, pitchRad?: number): void;
  setHandInput(hand: VRHandedness, input: MockHandInput): void;
  isActive(): boolean;
  getFrameCount(): number;
  endSession(): Promise<void>;
}

export interface MockXROptions {
  ipdM?: number;
  defaultHeadY?: number;
  /** Use setTimeout instead of window.requestAnimationFrame (useful in Node unit tests). */
  manualFrames?: boolean;
}

function quatFromYawPitch(yawRad: number, pitchRad: number): VRQuat {
  const cy = Math.cos(yawRad * 0.5);
  const sy = Math.sin(yawRad * 0.5);
  const cp = Math.cos(pitchRad * 0.5);
  const sp = Math.sin(pitchRad * 0.5);
  return {
    x: cy * sp,
    y: sy * cp,
    z: -sy * sp,
    w: cy * cp,
  };
}

function mat4FromPosQuat(pos: VRVec3, q: VRQuat): Float32Array {
  const { x, y, z, w } = q;
  const x2 = x + x;
  const y2 = y + y;
  const z2 = z + z;
  const xx = x * x2;
  const xy = x * y2;
  const xz = x * z2;
  const yy = y * y2;
  const yz = y * z2;
  const zz = z * z2;
  const wx = w * x2;
  const wy = w * y2;
  const wz = w * z2;
  return new Float32Array([
    1 - (yy + zz),
    xy + wz,
    xz - wy,
    0,
    xy - wz,
    1 - (xx + zz),
    yz + wx,
    0,
    xz + wy,
    yz - wx,
    1 - (xx + yy),
    0,
    pos.x,
    pos.y,
    pos.z,
    1,
  ]);
}

function inverseTransform(pos: VRVec3, q: VRQuat): { pos: VRVec3; quat: VRQuat; matrix: Float32Array } {
  const invQ: VRQuat = { x: -q.x, y: -q.y, z: -q.z, w: q.w };
  const ix = invQ.w * -pos.x + invQ.y * -pos.z - invQ.z * -pos.y;
  const iy = invQ.w * -pos.y + invQ.z * -pos.x - invQ.x * -pos.z;
  const iz = invQ.w * -pos.z + invQ.x * -pos.y - invQ.y * -pos.x;
  const iw = -invQ.x * -pos.x - invQ.y * -pos.y - invQ.z * -pos.z;
  const invP: VRVec3 = {
    x: ix * invQ.w + iw * -invQ.x + iy * -invQ.z - iz * -invQ.y,
    y: iy * invQ.w + iw * -invQ.y + iz * -invQ.x - ix * -invQ.z,
    z: iz * invQ.w + iw * -invQ.z + ix * -invQ.y - iy * -invQ.x,
  };
  return { pos: invP, quat: invQ, matrix: mat4FromPosQuat(invP, invQ) };
}

function makeRigidTransform(pos: VRVec3, quat: VRQuat) {
  const inv = inverseTransform(pos, quat);
  return {
    position: { x: pos.x, y: pos.y, z: pos.z, w: 1 },
    orientation: { x: quat.x, y: quat.y, z: quat.z, w: quat.w },
    matrix: mat4FromPosQuat(pos, quat),
    inverse: {
      position: { x: inv.pos.x, y: inv.pos.y, z: inv.pos.z, w: 1 },
      orientation: { x: inv.quat.x, y: inv.quat.y, z: inv.quat.z, w: inv.quat.w },
      matrix: inv.matrix,
    },
  };
}

function perspectiveMatrix(fovYRad: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan(fovYRad * 0.5);
  const nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}

export class MockXRWebGLLayer implements XRWebGLLayerLike {
  framebuffer: WebGLFramebuffer | null = null;
  framebufferWidth: number;
  framebufferHeight: number;
  antialias = false;
  ignoreDepthValues = false;

  constructor(gl?: { canvas?: { width?: number; height?: number } }) {
    this.framebufferWidth = Math.max(2, gl?.canvas?.width ?? 1280);
    this.framebufferHeight = Math.max(2, gl?.canvas?.height ?? 720);
  }

  getViewport(view: XRViewLike): { x: number; y: number; width: number; height: number } {
    const half = Math.max(1, Math.floor(this.framebufferWidth * 0.5));
    if (view.eye === 'right') return { x: half, y: 0, width: this.framebufferWidth - half, height: this.framebufferHeight };
    return { x: 0, y: 0, width: half, height: this.framebufferHeight };
  }
}

export function createMockXRSystem(opts: MockXROptions = {}): {
  xr: XRSystemLike;
  driver: MockXRDriver;
  stepFrame: (timeMs?: number) => void;
} {
  const ipdHalf = (opts.ipdM ?? 0.064) * 0.5;
  const head = { pos: { x: 0, y: opts.defaultHeadY ?? 1.62, z: 0 }, yaw: 0, pitch: 0 };
  const hands: Record<
    VRHandedness,
    {
      pos: VRVec3;
      yaw: number;
      pitch: number;
      grip: number;
      trigger: number;
      stickX: number;
      stickY: number;
      squeeze: boolean;
      targetSpace: object;
      gripSpace: object;
    }
  > = {
    left: {
      pos: { x: -0.25, y: 1.15, z: -0.4 },
      yaw: 0,
      pitch: 0,
      grip: 0,
      trigger: 0,
      stickX: 0,
      stickY: 0,
      squeeze: false,
      targetSpace: { id: 'left-target' },
      gripSpace: { id: 'left-grip' },
    },
    right: {
      pos: { x: 0.25, y: 1.15, z: -0.4 },
      yaw: 0,
      pitch: 0,
      grip: 0,
      trigger: 0,
      stickX: 0,
      stickY: 0,
      squeeze: false,
      targetSpace: { id: 'right-target' },
      gripSpace: { id: 'right-grip' },
    },
  };

  let activeSession: XRSessionLike | null = null;
  let frameCount = 0;
  let nextCbId = 1;
  let pendingCallbacks = new Map<number, (time: number, frame: XRFrameLike) => void>();

  const makeInputSource = (side: VRHandedness): XRInputSourceLike => ({
    handedness: side,
    targetRayMode: 'tracked-pointer',
    targetRaySpace: hands[side].targetSpace,
    gripSpace: hands[side].gripSpace,
    profiles: ['generic-trigger-squeeze-thumbstick'],
    get gamepad() {
      const h = hands[side];
      return {
        axes: [0, 0, h.stickX, h.stickY],
        buttons: [
          { pressed: h.trigger > 0.5, touched: h.trigger > 0.05, value: h.trigger },
          { pressed: h.squeeze || h.grip > 0.5, touched: h.grip > 0.05, value: h.squeeze ? 1 : h.grip },
        ],
      };
    },
  });

  const makeFrame = (session: XRSessionLike): XRFrameLike => ({
    session,
    getViewerPose() {
      const hq = quatFromYawPitch(head.yaw, head.pitch);
      const cy = Math.cos(head.yaw);
      const sy = Math.sin(head.yaw);
      const layer = session.renderState?.baseLayer;
      const w = layer?.framebufferWidth ?? 1280;
      const h = layer?.framebufferHeight ?? 720;
      const proj = perspectiveMatrix((70 * Math.PI) / 180, Math.max(0.5, (w * 0.5) / Math.max(1, h)), 0.04, 100);
      const leftPos: VRVec3 = { x: head.pos.x - cy * ipdHalf, y: head.pos.y, z: head.pos.z + sy * ipdHalf };
      const rightPos: VRVec3 = { x: head.pos.x + cy * ipdHalf, y: head.pos.y, z: head.pos.z - sy * ipdHalf };
      return {
        transform: makeRigidTransform(head.pos, hq),
        views: [
          { eye: 'left', projectionMatrix: proj, transform: makeRigidTransform(leftPos, hq) },
          { eye: 'right', projectionMatrix: proj, transform: makeRigidTransform(rightPos, hq) },
        ],
      };
    },
    getPose(space: object) {
      for (const side of ['left', 'right'] as const) {
        const h = hands[side];
        if (space === h.gripSpace || space === h.targetSpace) {
          return { transform: makeRigidTransform(h.pos, quatFromYawPitch(h.yaw, h.pitch)) };
        }
      }
      return null;
    },
  });

  const stepFrame = (timeMs = typeof performance !== 'undefined' ? performance.now() : Date.now()) => {
    if (!activeSession || pendingCallbacks.size === 0) return;
    frameCount++;
    const cbs = [...pendingCallbacks.values()];
    pendingCallbacks.clear();
    const frame = makeFrame(activeSession);
    for (const cb of cbs) cb(timeMs, frame);
  };

  const xr: XRSystemLike = {
    async isSessionSupported(mode: string) {
      return mode === 'immersive-vr';
    },
    async requestSession(mode: string) {
      if (mode !== 'immersive-vr') throw new Error(`Unsupported mock XR mode: ${mode}`);
      const listeners = new Map<string, Set<(evt: unknown) => void>>();
      const inputSources: XRInputSourceLike[] = [makeInputSource('left'), makeInputSource('right')];
      const refSpace: XRReferenceSpaceLike = {
        getOffsetReferenceSpace: () => refSpace,
      };
      const renderState: { baseLayer?: XRWebGLLayerLike | null } = { baseLayer: null };
      let ended = false;
      const session: XRSessionLike = {
        visibilityState: 'visible',
        environmentBlendMode: 'opaque',
        renderState,
        inputSources,
        addEventListener(type, fn) {
          let set = listeners.get(type);
          if (!set) listeners.set(type, (set = new Set()));
          set.add(fn);
        },
        removeEventListener(type, fn) {
          listeners.get(type)?.delete(fn);
        },
        async requestReferenceSpace() {
          return refSpace;
        },
        updateRenderState(state) {
          if (state.baseLayer !== undefined) renderState.baseLayer = state.baseLayer;
        },
        requestAnimationFrame(cb) {
          const id = nextCbId++;
          pendingCallbacks.set(id, cb);
          if (!opts.manualFrames && typeof globalThis.requestAnimationFrame === 'function') {
            globalThis.requestAnimationFrame((t) => {
              if (!ended && pendingCallbacks.has(id)) stepFrame(t);
            });
          }
          return id;
        },
        cancelAnimationFrame(id) {
          pendingCallbacks.delete(id);
        },
        async end() {
          if (ended) return;
          ended = true;
          pendingCallbacks.clear();
          activeSession = null;
          for (const fn of listeners.get('end') ?? []) fn({ session });
        },
      };
      activeSession = session;
      return session;
    },
  };

  const driver: MockXRDriver = {
    setHeadPose(pos, yawRad = head.yaw, pitchRad = head.pitch) {
      head.pos = { ...pos };
      head.yaw = yawRad;
      head.pitch = pitchRad;
    },
    setHandPose(hand, pos, yawRad = hands[hand].yaw, pitchRad = hands[hand].pitch) {
      hands[hand].pos = { ...pos };
      hands[hand].yaw = yawRad;
      hands[hand].pitch = pitchRad;
    },
    setHandInput(hand, input) {
      const h = hands[hand];
      if (input.grip !== undefined) h.grip = input.grip;
      if (input.trigger !== undefined) h.trigger = input.trigger;
      if (input.stickX !== undefined) h.stickX = input.stickX;
      if (input.stickY !== undefined) h.stickY = input.stickY;
      if (input.squeeze !== undefined) h.squeeze = input.squeeze;
    },
    isActive: () => activeSession !== null,
    getFrameCount: () => frameCount,
    async endSession() {
      await activeSession?.end();
    },
  };

  return { xr, driver, stepFrame };
}

/**
 * Self-contained browser init script string for Playwright `page.addInitScript`.
 * Exposes `globalThis.__lifesimMockXR` driver without any external dependencies.
 */
export const MOCK_XR_INIT_SCRIPT = `(() => {
  const quatFromYawPitch = (yaw, pitch) => {
    const cy = Math.cos(yaw * 0.5), sy = Math.sin(yaw * 0.5);
    const cp = Math.cos(pitch * 0.5), sp = Math.sin(pitch * 0.5);
    return { x: cy * sp, y: sy * cp, z: -sy * sp, w: cy * cp };
  };
  const mat4FromPosQuat = (p, q) => {
    const x2=q.x+q.x, y2=q.y+q.y, z2=q.z+q.z;
    const xx=q.x*x2, xy=q.x*y2, xz=q.x*z2, yy=q.y*y2, yz=q.y*z2, zz=q.z*z2;
    const wx=q.w*x2, wy=q.w*y2, wz=q.w*z2;
    return new Float32Array([
      1-(yy+zz), xy+wz, xz-wy, 0,
      xy-wz, 1-(xx+zz), yz+wx, 0,
      xz+wy, yz-wx, 1-(xx+yy), 0,
      p.x, p.y, p.z, 1,
    ]);
  };
  const mkTransform = (pos, q) => {
    const invQ = { x: -q.x, y: -q.y, z: -q.z, w: q.w };
    const ix = invQ.w*-pos.x + invQ.y*-pos.z - invQ.z*-pos.y;
    const iy = invQ.w*-pos.y + invQ.z*-pos.x - invQ.x*-pos.z;
    const iz = invQ.w*-pos.z + invQ.x*-pos.y - invQ.y*-pos.x;
    const iw = -invQ.x*-pos.x - invQ.y*-pos.y - invQ.z*-pos.z;
    const invP = {
      x: ix*invQ.w + iw*-invQ.x + iy*-invQ.z - iz*-invQ.y,
      y: iy*invQ.w + iw*-invQ.y + iz*-invQ.x - ix*-invQ.z,
      z: iz*invQ.w + iw*-invQ.z + ix*-invQ.y - iy*-invQ.x,
    };
    return {
      position: { x: pos.x, y: pos.y, z: pos.z, w: 1 },
      orientation: { x: q.x, y: q.y, z: q.z, w: q.w },
      matrix: mat4FromPosQuat(pos, q),
      inverse: {
        position: { x: invP.x, y: invP.y, z: invP.z, w: 1 },
        orientation: { x: invQ.x, y: invQ.y, z: invQ.z, w: invQ.w },
        matrix: mat4FromPosQuat(invP, invQ),
      },
    };
  };
  const persp = (fovY, aspect, near, far) => {
    const f = 1 / Math.tan(fovY * 0.5), nf = 1 / (near - far);
    return new Float32Array([f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)*nf,-1, 0,0,2*far*near*nf,0]);
  };
  class MockXRRigidTransform {
    constructor(p = {}, o = {}) {
      const t = mkTransform({ x: p.x||0, y: p.y||0, z: p.z||0 }, { x: o.x||0, y: o.y||0, z: o.z||0, w: o.w ?? 1 });
      Object.assign(this, t);
    }
  }
  class MockXRWebGLLayer {
    constructor(_session, gl) {
      this.framebuffer = null;
      this.framebufferWidth = Math.max(2, gl?.canvas?.width || 1280);
      this.framebufferHeight = Math.max(2, gl?.canvas?.height || 720);
      this.antialias = false;
      this.ignoreDepthValues = false;
    }
    getViewport(view) {
      const half = Math.max(1, Math.floor(this.framebufferWidth * 0.5));
      return view.eye === 'right'
        ? { x: half, y: 0, width: this.framebufferWidth - half, height: this.framebufferHeight }
        : { x: 0, y: 0, width: half, height: this.framebufferHeight };
    }
  }
  if (!globalThis.XRRigidTransform) globalThis.XRRigidTransform = MockXRRigidTransform;
  if (!globalThis.XRWebGLLayer) globalThis.XRWebGLLayer = MockXRWebGLLayer;
  if (typeof WebGL2RenderingContext !== 'undefined' && !WebGL2RenderingContext.prototype.makeXRCompatible) {
    WebGL2RenderingContext.prototype.makeXRCompatible = function() { return Promise.resolve(); };
  }
  if (typeof WebGLRenderingContext !== 'undefined' && !WebGLRenderingContext.prototype.makeXRCompatible) {
    WebGLRenderingContext.prototype.makeXRCompatible = function() { return Promise.resolve(); };
  }
  const head = { pos: { x: 0, y: 1.62, z: 0 }, yaw: 0, pitch: 0 };
  const hands = {
    left: { pos: { x: -0.25, y: 1.15, z: -0.4 }, yaw: 0, pitch: 0, grip: 0, trigger: 0, stickX: 0, stickY: 0, squeeze: false, targetSpace: { id: 'lt' }, gripSpace: { id: 'lg' } },
    right: { pos: { x: 0.25, y: 1.15, z: -0.4 }, yaw: 0, pitch: 0, grip: 0, trigger: 0, stickX: 0, stickY: 0, squeeze: false, targetSpace: { id: 'rt' }, gripSpace: { id: 'rg' } },
  };
  let activeSession = null;
  let frameCount = 0;
  let listeners = new Map();
  let nextId = 1;
  let pending = new Map();
  const mkSource = (side) => ({
    handedness: side,
    targetRayMode: 'tracked-pointer',
    targetRaySpace: hands[side].targetSpace,
    gripSpace: hands[side].gripSpace,
    profiles: ['generic-trigger-squeeze-thumbstick'],
    get gamepad() {
      const h = hands[side];
      return {
        axes: [0, 0, h.stickX, h.stickY],
        buttons: [
          { pressed: h.trigger > 0.5, touched: h.trigger > 0.05, value: h.trigger },
          { pressed: h.squeeze || h.grip > 0.5, touched: h.grip > 0.05, value: h.squeeze ? 1 : h.grip },
        ],
      };
    },
  });
  const mkFrame = (session) => ({
    session,
    getViewerPose() {
      const hq = quatFromYawPitch(head.yaw, head.pitch);
      const cy = Math.cos(head.yaw), sy = Math.sin(head.yaw);
      const layer = session.renderState?.baseLayer;
      const w = layer?.framebufferWidth || 1280;
      const h = layer?.framebufferHeight || 720;
      const proj = persp(70 * Math.PI / 180, Math.max(0.5, (w * 0.5) / Math.max(1, h)), 0.04, 100);
      return {
        transform: mkTransform(head.pos, hq),
        views: [
          { eye: 'left', projectionMatrix: proj, transform: mkTransform({ x: head.pos.x - cy * 0.032, y: head.pos.y, z: head.pos.z + sy * 0.032 }, hq) },
          { eye: 'right', projectionMatrix: proj, transform: mkTransform({ x: head.pos.x + cy * 0.032, y: head.pos.y, z: head.pos.z - sy * 0.032 }, hq) },
        ],
      };
    },
    getPose(space) {
      for (const side of ['left', 'right']) {
        const h = hands[side];
        if (space === h.gripSpace || space === h.targetSpace) {
          return { transform: mkTransform(h.pos, quatFromYawPitch(h.yaw, h.pitch)) };
        }
      }
      return null;
    },
  });
  const xr = {
    isSessionSupported: async (mode) => mode === 'immersive-vr',
    addEventListener: () => {},
    removeEventListener: () => {},
    async requestSession(mode) {
      if (mode !== 'immersive-vr') throw new Error('Unsupported mode');
      listeners = new Map();
      pending = new Map();
      let ended = false;
      const refSpace = { getOffsetReferenceSpace: () => refSpace };
      const renderState = { baseLayer: null };
      const session = {
        visibilityState: 'visible',
        environmentBlendMode: 'opaque',
        renderState,
        inputSources: [mkSource('left'), mkSource('right')],
        addEventListener(t, fn) {
          let s = listeners.get(t);
          if (!s) listeners.set(t, (s = new Set()));
          s.add(fn);
        },
        removeEventListener(t, fn) { listeners.get(t)?.delete(fn); },
        async requestReferenceSpace() { return refSpace; },
        updateRenderState(st) { if (st.baseLayer !== undefined) renderState.baseLayer = st.baseLayer; },
        requestAnimationFrame(cb) {
          const id = nextId++;
          pending.set(id, cb);
          requestAnimationFrame((t) => {
            if (ended || !pending.has(id)) return;
            const list = [...pending.values()];
            pending.clear();
            frameCount++;
            const f = mkFrame(session);
            for (const c of list) c(t, f);
          });
          return id;
        },
        cancelAnimationFrame(id) { pending.delete(id); },
        async end() {
          if (ended) return;
          ended = true;
          pending.clear();
          activeSession = null;
          for (const fn of listeners.get('end') || []) fn({ session });
        },
      };
      activeSession = session;
      return session;
    },
  };
  Object.defineProperty(navigator, 'xr', { value: xr, configurable: true });
  globalThis.__lifesimMockXR = {
    setHeadPose(pos, yaw = head.yaw, pitch = head.pitch) { head.pos = { ...pos }; head.yaw = yaw; head.pitch = pitch; },
    setHandPose(hand, pos, yaw = hands[hand].yaw, pitch = hands[hand].pitch) { hands[hand].pos = { ...pos }; hands[hand].yaw = yaw; hands[hand].pitch = pitch; },
    setHandInput(hand, inp) { Object.assign(hands[hand], inp); },
    isActive: () => activeSession !== null,
    getFrameCount: () => frameCount,
    endSession: () => activeSession ? activeSession.end() : Promise.resolve(),
  };
})();`;
