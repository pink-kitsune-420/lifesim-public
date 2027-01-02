// Clean-room WebXR interfaces and VR shared types.
// Zero extra @types dependencies: safe in Node/Vitest and strict ES2022 + DOM builds.

export const VR_EXPERIMENTAL_NOTICE = 'Experimental — not tried on a real headset';

export type VRHandedness = 'left' | 'right';
export type VRStatus = 'unsupported' | 'idle' | 'entering' | 'active' | 'exiting' | 'error';

export interface VRVec3 {
  x: number;
  y: number;
  z: number;
}

export interface VRQuat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface VRHandPose {
  position: VRVec3;
  quaternion: VRQuat;
  forward: VRVec3;
  up: VRVec3;
}

export interface VRControllerState {
  handedness: VRHandedness;
  connected: boolean;
  pose: VRHandPose;
  /** Grip/squeeze analog value [0..1]. */
  grip: number;
  /** Trigger/select analog value [0..1]. */
  trigger: number;
  /** Primary thumbstick axes [-1..1]. */
  stickX: number;
  stickY: number;
  /** Smoothed linear velocity in world m/s. */
  velocity: VRVec3;
  /** Linear speed magnitude in m/s. */
  speed: number;
}

export interface VRHeadPose {
  position: VRVec3;
  quaternion: VRQuat;
  yawRad: number;
  pitchRad: number;
  forward: VRVec3;
}

export interface VRHudSnapshot {
  notice: string;
  location: string;
  heldLabel: string | null;
  bagCount: number;
  locomotion: string;
  turnLabel: string;
  vignette: string;
  playStyle: string;
  hoveredButton: string | null;
}

export interface XRGamepadLike {
  axes: readonly number[];
  buttons: readonly { pressed: boolean; touched?: boolean; value: number }[];
}

export interface XRRigidTransformLike {
  position: { x: number; y: number; z: number; w?: number };
  orientation: { x: number; y: number; z: number; w: number };
  matrix: Float32Array;
  inverse: {
    position: { x: number; y: number; z: number; w?: number };
    orientation: { x: number; y: number; z: number; w: number };
    matrix: Float32Array;
  };
}

export interface XRViewLike {
  eye: 'left' | 'right' | 'none';
  projectionMatrix: Float32Array;
  transform: XRRigidTransformLike;
  isFirstPersonObserver?: boolean;
}

export interface XRPoseLike {
  transform: XRRigidTransformLike;
  emulatedPosition?: boolean;
}

export interface XRViewerPoseLike extends XRPoseLike {
  views: readonly XRViewLike[];
}

export interface XRReferenceSpaceLike {
  getOffsetReferenceSpace?: (originOffset: XRRigidTransformLike) => XRReferenceSpaceLike;
}

export interface XRInputSourceLike {
  handedness: 'left' | 'right' | 'none';
  targetRayMode: 'gaze' | 'tracked-pointer' | 'screen' | 'transient-pointer';
  targetRaySpace: object;
  gripSpace?: object | null;
  profiles: readonly string[];
  gamepad?: XRGamepadLike | null;
}

export interface XRWebGLLayerLike {
  framebuffer: WebGLFramebuffer | null;
  framebufferWidth: number;
  framebufferHeight: number;
  antialias?: boolean;
  ignoreDepthValues?: boolean;
  getViewport: (view: XRViewLike) => { x: number; y: number; width: number; height: number };
}

export interface XRFrameLike {
  session: XRSessionLike;
  getViewerPose: (referenceSpace: XRReferenceSpaceLike) => XRViewerPoseLike | null;
  getPose: (space: object, baseSpace: XRReferenceSpaceLike) => XRPoseLike | null;
}

export interface XRSessionLike {
  visibilityState?: 'visible' | 'visible-blurred' | 'hidden';
  environmentBlendMode?: 'opaque' | 'additive' | 'alpha-blend';
  renderState?: { baseLayer?: XRWebGLLayerLike | null };
  inputSources: readonly XRInputSourceLike[];
  addEventListener: (type: string, listener: (evt: unknown) => void) => void;
  removeEventListener: (type: string, listener: (evt: unknown) => void) => void;
  requestReferenceSpace: (type: string) => Promise<XRReferenceSpaceLike>;
  updateRenderState: (state: { baseLayer?: XRWebGLLayerLike; depthNear?: number; depthFar?: number }) => void;
  requestAnimationFrame: (callback: (time: number, frame: XRFrameLike) => void) => number;
  cancelAnimationFrame?: (handle: number) => void;
  end: () => Promise<void>;
}

export interface XRSystemLike {
  isSessionSupported: (mode: string) => Promise<boolean>;
  requestSession: (mode: string, options?: { optionalFeatures?: string[]; requiredFeatures?: string[] }) => Promise<XRSessionLike>;
  addEventListener?: (type: string, listener: (evt: unknown) => void) => void;
  removeEventListener?: (type: string, listener: (evt: unknown) => void) => void;
}

export interface XRRendererLike {
  getPixelRatio(): number;
  setPixelRatio(value: number): void;
  xr?: {
    enabled: boolean;
    isPresenting?: boolean;
    setReferenceSpaceType?: (type: 'local-floor') => void;
    setFoveation?: (value: number) => void;
    setSession?: (session: never) => Promise<void>;
    getSession?: () => unknown;
    getReferenceSpace?: () => unknown;
  };
}
