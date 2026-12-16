import * as THREE from 'three';
import type { Rig3DPortBinding } from './body-ports';
import type { Rig3DPortContact, Rig3DPortContactMetric } from './contact-solver';
import type { Rig3DModFrameContext } from './mod-hooks';
import type { Rig3DSceneCollider } from './soft-tissue';
import {
  buildObjectProfileGeometry,
  getRig3DObjectProfile,
  objectProfileFromPropSpec,
  sectionDiameterMm,
  type Rig3DObjectProfile,
} from './object-profiles';
import type { BodyAnimationId, Rig3DCameraPreset } from './rig3d-types';

export type Rig3DOrificeCategory = 'oral' | 'pelvic' | 'custom';
export type Rig3DOrificePropKind = 'none' | 'cylinder' | 'dilator' | 'oval' | 'anatomical-probe';
export type Rig3DOrificeAction = 'rest' | 'breathe' | 'dilate-hold' | 'clench-pulse' | 'stroke-slow' | 'stroke-fast' | 'deep-insert' | 'wave-ripple';

export interface Rig3DOrificePropSpec {
  kind: Rig3DOrificePropKind;
  diameterMm: number;
  aspectRatio: number;
  lengthMm: number;
  insertionDepthMm: number;
  pitchDeg: number;
  yawDeg: number;
  taperTip: boolean;
  flareBase: boolean;
  animateMotion: boolean;
  handHeld: 'none' | 'left' | 'right';
  colorHex?: string;
  /** Use a registered object profile (object-profiles.ts) for the shape instead of `kind`'s parametric outline. */
  objectProfileId?: string;
}

export interface Rig3DOrificeInput {
  enabled?: boolean;
  /** Naturally part slightly with hip spread / flexion when true (default true for pelvic ports). */
  poseOpenEnabled?: boolean;
  openPct?: number;
  clenchPct?: number;
  wetness?: number;
  action?: Rig3DOrificeAction;
  actionSpeed?: number;
  actionIntensity?: number;
  phaseOffsetDeg?: number;
  prop?: Partial<Rig3DOrificePropSpec>;
  /** Finger and object contacts for the port's contact solver (used when the controller is bound to a port). */
  contacts?: Rig3DOrificeContactInput[];
}

/** Simple per-contact motion, so a scene can animate any object or finger without code. */
export interface Rig3DContactMotion {
  kind: 'hold' | 'stroke' | 'pulse' | 'twist' | 'circle';
  /** Stroke: travel (mm) out from the set depth. Pulse/circle: radial pull swing (mm). */
  amplitudeMm?: number;
  /** Twist: roll swing (deg). */
  amplitudeDeg?: number;
  hz?: number;
  phaseDeg?: number;
}

/** A contact as saved in orifice state: plain data, objects referenced by registered profile id. */
export type Rig3DOrificeContactInput = Omit<Rig3DPortContact, 'profile'> & { profileId?: string; motion?: Rig3DContactMotion };

/** Evaluate a contact's motion at time t (s). Depth never goes below the outside of the rim (−5 mm). */
export function applyContactMotion<T extends Rig3DOrificeContactInput | Rig3DPortContact>(
  c: T,
  motion: Rig3DContactMotion | undefined,
  timeSec: number,
): T {
  // On first solve or reload a held object has no depth history yet.
  if (!motion || motion.kind === 'hold' || (motion.kind === 'stroke' && c.grip === 'locked')) return c;
  const hz = clamp(motion.hz ?? 0.5, 0, 20);
  const ph = ((motion.phaseDeg ?? 0) * Math.PI) / 180;
  const w = Math.sin(Math.max(0, timeSec) * hz * Math.PI * 2 + ph);
  const out = { ...c };
  const amp = clamp(motion.amplitudeMm ?? 20, 0, 200);
  if (motion.kind === 'stroke') out.depthMm = Math.max(-5, c.depthMm - amp * (0.5 - 0.5 * w));
  else if (motion.kind === 'pulse') out.pullMm = Math.max(0, (c.pullMm ?? 0) + amp * (0.5 + 0.5 * w));
  else if (motion.kind === 'twist') out.rollDeg = (c.rollDeg ?? 0) + clamp(motion.amplitudeDeg ?? 30, 0, 360) * w;
  else if (motion.kind === 'circle') {
    out.angle = (c.angle ?? 0) + Math.max(0, timeSec) * hz * Math.PI * 2 + ph;
    out.pullMm = Math.max(c.pullMm ?? 0, Math.min(amp, 12));
  }
  return out;
}

export interface Rig3DOrificeBiomechanics {
  restDiameterMm: number;
  maxDiameterMm: number;
  canalDepthMm: number;
  elasticity: number;
  restingTone: number;
  rimDragFactor: number;
  pleatCount?: number;
  /** Weight (0..1) coupling leg-spread / hip-flexion pose signals to natural resting aperture. */
  poseApertureWeight?: number;
}

export interface Rig3DOrificeCouplingProfile {
  pelvisPitchScale?: number;
  pelvisThrustScale?: number;
  jawPartScale?: number;
  flushScale?: number;
  breathExertionScale?: number;
  eyeDroopScale?: number;
  browLiftScale?: number;
}

export interface Rig3DOrificeDefinition {
  id: string;
  label: string;
  category: Rig3DOrificeCategory;
  adultOnly?: boolean;
  defaultCameraPreset?: Rig3DCameraPreset;
  defaultPoseId?: BodyAnimationId;
  biomechanics: Rig3DOrificeBiomechanics;
  couplingProfile?: Rig3DOrificeCouplingProfile;
}

export interface Rig3DOrificeSocket {
  position: THREE.Vector3;
  axis: THREE.Vector3;
  up: THREE.Vector3;
}

export interface Rig3DOrificeCouplingOutput {
  pelvisPitchOffset?: number;
  pelvisThrustZ?: number;
  jawPartBoost?: number;
  flushBoost?: number;
  breathExertionBoost?: number;
  reactiveEyeDroop?: number;
  reactiveBrowLift?: number;
  leftHandIkTargetWorld?: THREE.Vector3 | null;
  rightHandIkTargetWorld?: THREE.Vector3 | null;
}

export interface Rig3DOrificeMetrics {
  id: string;
  diameterMm: number;
  depthMm: number;
  tensionPct: number;
  rimDragMm: number;
  strokeVelocityMmPerSec: number;
  activePropKind: Rig3DOrificePropKind;
  /** Port-bound controllers only (T-2519): opening width × height, contacts and canal-end contact. */
  apertureMm?: { w: number; h: number };
  contacts?: Rig3DPortContactMetric[];
  endContact?: boolean;
  endForce01?: number;
  canalLengthMm?: number;
  gapeResidualMm?: number;
  gapeRecoverySecRemaining?: number;
  fatigue01?: number;
  radialEversionMm?: number;
  openAreaMm2?: number;
  wetness01?: number;
}

/** Runtime input and feedback. Neither callback becomes part of a saved pose. */
export interface SurfaceObserver {
  coating01?: () => number;
  solved?: (metrics: Readonly<Rig3DOrificeMetrics>) => void;
}
export interface Rig3DOrificeController {
  observeSurface?: (observer: SurfaceObserver) => () => void;
  binding?: Rig3DPortBinding;
  definition: Rig3DOrificeDefinition;
  getSocketWorld: () => Rig3DOrificeSocket;
  getPropCollider?: () => Rig3DSceneCollider | null;
  setState: (next: Partial<Rig3DOrificeInput>) => void;
  getState: () => Rig3DOrificeInput;
  getMetrics: () => Rig3DOrificeMetrics;
  update: (frame: Rig3DModFrameContext) => Rig3DOrificeCouplingOutput | void;
  dispose?: () => void;
}

export interface Rig3DOrificeActionWave {
  dilationPct: number;
  clenchPct: number;
  stroke01: number;
  strokeVelocityMmPerSec: number;
  insertionDepthScale: number;
}

export interface Rig3DOrificePropUpdate {
  activeContactDiameterMm: number;
  tipDepthMm: number;
  rimVelocityMmS: number;
  gripLocalPos: THREE.Vector3;
}

export interface Rig3DOrificeProp {
  group: THREE.Group;
  update: (
    spec: Partial<Rig3DOrificePropSpec>,
    socketLocal: Rig3DOrificeSocket,
    strokeOffsetM?: number,
    dtSeconds?: number,
    canalCurve?: { port: Rig3DPortBinding; boneInverse?: THREE.Matrix4 } | null,
  ) => Rig3DOrificePropUpdate;
  getColliderWorld: () => { radiusMm: number; halfLengthMm: number; matrixWorld: THREE.Matrix4 } | null;
  dispose: () => void;
}

export interface Rig3DOrificeEvaluatedState {
  enabled: boolean;
  diameterMm: number;
  stretch01: number;
  clench01: number;
  wetness01: number;
  rimDragMm: number;
  depthMm: number;
  strokeVelocityMmPerSec: number;
  activePropKind: Rig3DOrificePropKind;
  wave: Rig3DOrificeActionWave;
}

export interface StandardOrificeControllerConfig {
  definition: Rig3DOrificeDefinition;
  initialState?: Partial<Rig3DOrificeInput>;
  parentGroup?: THREE.Object3D;
  mountBone?: THREE.Object3D;
  /** Inverse bind matrix of `mountBone` so curved canal points resolve into prop-local space. */
  boneInverse?: THREE.Matrix4;
  /** Transient coating supplied by an attachment. Never serialized into the authored state. */
  coating01?: () => number;
  withProp?: boolean;
  getSocketLocal: () => Rig3DOrificeSocket;
  onEvaluate?: (evaluated: Rig3DOrificeEvaluatedState, frame: Rig3DModFrameContext) => void;
  onDispose?: () => void;
  /** Bind a port (ctx.registerPort or the mouth adapter): the controller then drives its contact solver. */
  port?: Rig3DPortBinding | null;
  /** False for characters under 18: adult-only contacts and object profiles are ignored. Rigs set this. */
  allowAdult?: boolean;
}

export interface Rig3DOrificeRegistry {
  register: (controller: Rig3DOrificeController) => () => void;
  get: (id: string) => Rig3DOrificeController | undefined;
  getDefinitions: () => Rig3DOrificeDefinition[];
  setState: (id: string, state: Partial<Rig3DOrificeInput>) => void;
  setAll: (map: Record<string, Partial<Rig3DOrificeInput>>) => void;
  resetAll: () => void;
  getState: (id: string) => Rig3DOrificeInput | null;
  getMetrics: (id?: string) => Record<string, Rig3DOrificeMetrics>;
  getPropColliders: () => Rig3DSceneCollider[];
  serialize: () => Record<string, Rig3DOrificeInput>;
  deserialize: (map: Record<string, Partial<Rig3DOrificeInput>>) => void;
  update: (frame: Rig3DModFrameContext) => Rig3DOrificeCouplingOutput;
  dispose: () => void;
}

export const DEFAULT_ORIFICE_PROP_SPEC: Rig3DOrificePropSpec = {
  kind: 'none',
  diameterMm: 18,
  aspectRatio: 1,
  lengthMm: 120,
  insertionDepthMm: 0,
  pitchDeg: 0,
  yawDeg: 0,
  taperTip: true,
  flareBase: true,
  animateMotion: false,
  handHeld: 'none',
};

export const DEFAULT_ORIFICE_INPUT: Rig3DOrificeInput = {
  enabled: true,
  poseOpenEnabled: true,
  openPct: 0,
  clenchPct: 0,
  wetness: 40,
  action: 'rest',
  actionSpeed: 1,
  actionIntensity: 0.75,
  phaseOffsetDeg: 0,
  prop: { ...DEFAULT_ORIFICE_PROP_SPEC },
};

const clamp = (value: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, Number.isFinite(value) ? value : lo));

export function cloneOrificeInput(state?: Partial<Rig3DOrificeInput>): Rig3DOrificeInput {
  return {
    ...DEFAULT_ORIFICE_INPUT,
    ...state,
    enabled: state?.enabled !== false,
    poseOpenEnabled: state?.poseOpenEnabled !== false,
    prop: {
      ...DEFAULT_ORIFICE_PROP_SPEC,
      ...(state?.prop ?? {}),
    },
    contacts: state?.contacts ? state.contacts.map((c) => ({ ...c })) : undefined,
  };
}

export function mergeOrificeInput(target: Rig3DOrificeInput, next?: Partial<Rig3DOrificeInput>): Rig3DOrificeInput {
  if (!next) return target;
  const previousProp = target.prop;
  const { prop, contacts, ...values } = next;
  Object.assign(target, values);
  if (prop) {
    target.prop = { ...(previousProp ?? DEFAULT_ORIFICE_PROP_SPEC), ...prop };
  }
  if (contacts !== undefined) target.contacts = contacts ? contacts.map((c) => ({ ...c })) : undefined;
  return target;
}

export function normalizeOrificePropSpec(spec?: Partial<Rig3DOrificePropSpec>): Rig3DOrificePropSpec {
  const merged = { ...DEFAULT_ORIFICE_PROP_SPEC, ...spec };
  return {
    ...merged,
    diameterMm: clamp(merged.diameterMm, 6, 58),
    aspectRatio: clamp(merged.aspectRatio, 0.55, 1.35),
    lengthMm: clamp(merged.lengthMm, 40, 240),
    insertionDepthMm: clamp(merged.insertionDepthMm, 0, 150),
    pitchDeg: clamp(merged.pitchDeg, -90, 90),
    yawDeg: clamp(merged.yawDeg, -90, 90),
  };
}

export function evaluateOrificeActionWave(input: Rig3DOrificeInput, timeSec: number): Rig3DOrificeActionWave {
  if (input.enabled === false) {
    return { dilationPct: 0, clenchPct: 0, stroke01: 0, strokeVelocityMmPerSec: 0, insertionDepthScale: 0 };
  }
  const action = input.action ?? 'rest';
  const speed = clamp(input.actionSpeed ?? 1, 0.25, 3);
  const intensity = clamp(input.actionIntensity ?? 0.75, 0, 1);
  const phase = ((input.phaseOffsetDeg ?? 0) * Math.PI) / 180;
  const baseOpen = clamp(input.openPct ?? 0, 0, 100);
  const baseClench = clamp(input.clenchPct ?? 0, 0, 100);
  const t = Math.max(0, timeSec) * speed + phase;
  const wave = Math.sin(t * Math.PI * 2);
  const positive = 0.5 + 0.5 * wave;
  let dilationPct = baseOpen;
  let clenchPct = baseClench;
  let stroke01 = 0;
  let strokeVelocityMmPerSec = 0;
  let insertionDepthScale = 1;

  if (action === 'breathe') {
    dilationPct += wave * 5 * intensity;
  } else if (action === 'dilate-hold') {
    dilationPct = Math.max(dilationPct, 65 * intensity);
  } else if (action === 'clench-pulse') {
    clenchPct = Math.max(clenchPct, positive * 100 * intensity);
  } else if (action === 'stroke-slow' || action === 'stroke-fast' || action === 'deep-insert') {
    const frequency = action === 'stroke-slow' ? 0.42 : action === 'stroke-fast' ? 0.9 : 0.3;
    const strokePhase = timeSec * speed * frequency + phase / (Math.PI * 2);
    stroke01 = 0.5 - 0.5 * Math.cos(strokePhase * Math.PI * 2);
    const travelMm = action === 'deep-insert' ? 72 : 42;
    strokeVelocityMmPerSec = Math.sin(strokePhase * Math.PI * 2) * Math.PI * frequency * speed * travelMm * intensity;
    insertionDepthScale = action === 'deep-insert' ? 0.55 + stroke01 * 0.45 : 0.45 + stroke01 * 0.55;
    dilationPct = Math.max(dilationPct, (action === 'deep-insert' ? 48 : 32) * intensity);
  } else if (action === 'wave-ripple') {
    dilationPct += wave * 14 * intensity;
    clenchPct = Math.max(clenchPct, (0.5 + 0.5 * Math.sin(t * Math.PI * 4 + 0.8)) * 42 * intensity);
  }

  if (
    input.prop?.animateMotion &&
    input.prop?.kind &&
    input.prop.kind !== 'none' &&
    action !== 'stroke-slow' &&
    action !== 'stroke-fast' &&
    action !== 'deep-insert'
  ) {
    const frequency = 0.48;
    const strokePhase = timeSec * speed * frequency + phase / (Math.PI * 2);
    stroke01 = 0.5 - 0.5 * Math.cos(strokePhase * Math.PI * 2);
    const travelMm = 38;
    strokeVelocityMmPerSec = Math.sin(strokePhase * Math.PI * 2) * Math.PI * frequency * speed * travelMm * Math.max(0.35, intensity);
    insertionDepthScale = 0.48 + stroke01 * 0.52;
  }

  return {
    dilationPct: clamp(dilationPct, 0, 100),
    clenchPct: clamp(clenchPct, 0, 100),
    stroke01,
    strokeVelocityMmPerSec,
    insertionDepthScale,
  };
}

/** The object profile a prop spec resolves to: a registered profile by id, else the legacy parametric outline. */
export function resolveOrificePropProfile(spec: Partial<Rig3DOrificePropSpec>, opts: { allowAdult?: boolean } = {}): Rig3DObjectProfile {
  const n = normalizeOrificePropSpec(spec);
  const registered = getRig3DObjectProfile(n.objectProfileId, { includeAdult: opts.allowAdult ?? false });
  return registered ?? objectProfileFromPropSpec(n);
}

export function createParametricOrificeProp(THREE_NS: typeof THREE, opts: { allowAdult?: boolean } = {}): Rig3DOrificeProp {
  const group = new THREE_NS.Group();
  group.name = 'universal_orifice_prop';
  const material = new THREE_NS.MeshPhysicalMaterial({
    color: '#b8c4d4',
    roughness: 0.28,
    metalness: 0.04,
    clearcoat: 0.52,
    clearcoatRoughness: 0.18,
  });
  const radialSegs = 32;
  let geometry: THREE.BufferGeometry = new THREE_NS.BufferGeometry();
  const mesh = new THREE_NS.Mesh(geometry, material);
  // Profile geometry runs tip → base along +Z in metres; the group's +Y points into the body (see basis below).
  mesh.rotation.x = Math.PI / 2;
  group.userData.isOrificeProp = true;
  group.visible = false;
  let shapeKey = '';
  let profile: Rig3DObjectProfile | null = null;
  let restPositions: Float32Array | null = null;
  let bentActive = false;
  let activeColliderRadiusMm = 0;
  let activeColliderHalfLenMm = 0;
  let activeColliderYGroup = 0;
  let previousDepthMm = 0;
  let previousKind: Rig3DOrificePropKind = 'none';
  const basisX = new THREE_NS.Vector3();
  const basisY = new THREE_NS.Vector3();
  const basisZ = new THREE_NS.Vector3();
  const basisMat = new THREE_NS.Matrix4();
  const tmpEuler = new THREE_NS.Euler();
  const canalRel = new THREE_NS.Vector3();
  const canalSampleX = new Float32Array(12);
  const canalSampleY = new Float32Array(12);
  const colliderPos = new THREE_NS.Vector3();
  const colliderQuat = new THREE_NS.Quaternion();
  const colliderScale = new THREE_NS.Vector3();

  const rebuild = (spec: Rig3DOrificePropSpec) => {
    const p = resolveOrificePropProfile(spec, opts);
    const nextKey = p.id;
    if (nextKey === shapeKey && profile) return;
    shapeKey = nextKey;
    profile = p;
    geometry.dispose();
    // Lofted from the same section() the contact solver reads, so the visible prop always matches the physics.
    geometry = buildObjectProfileGeometry(p, { radial: radialSegs });
    const pos = geometry.getAttribute('position');
    restPositions = pos ? new Float32Array(pos.array as Float32Array) : null;
    bentActive = false;
    mesh.geometry = geometry;
  };

  return {
    group,
    update(specInput, socketLocal, strokeOffsetM = 0, dtSeconds = 1 / 60, canalCurve = null) {
      const spec = normalizeOrificePropSpec(specInput);
      const isVisible = spec.kind !== 'none';
      if (isVisible && mesh.parent !== group) group.add(mesh);
      else if (!isVisible && mesh.parent === group) group.remove(mesh);
      group.visible = isVisible;
      if (!isVisible) {
        previousKind = 'none';
        activeColliderRadiusMm = 0;
        return {
          activeContactDiameterMm: 0,
          tipDepthMm: 0,
          rimVelocityMmS: 0,
          gripLocalPos: socketLocal.position.clone(),
        };
      }
      rebuild(spec);
      const p = profile!;
      material.color.set(spec.colorHex ?? p.colorHex ?? '#b8c4d4');
      const lengthMm = p.lengthMm;
      const depthMm = clamp(spec.insertionDepthMm + strokeOffsetM * 1000, 0, Math.min(150, lengthMm));
      const lengthM = lengthMm / 1000;
      const depthM = depthMm / 1000;
      const axis = socketLocal.axis.clone().normalize();
      tmpEuler.set((spec.pitchDeg * Math.PI) / 180, (spec.yawDeg * Math.PI) / 180, 0);
      axis.applyEuler(tmpEuler).normalize();

      basisY.copy(axis).negate();
      basisZ.copy(socketLocal.up).normalize();
      if (Math.abs(basisY.dot(basisZ)) > 0.96) {
        basisZ.set(0, 0, 1);
        if (Math.abs(basisY.dot(basisZ)) > 0.96) basisZ.set(1, 0, 0);
      }
      basisX.crossVectors(basisY, basisZ).normalize();
      basisZ.crossVectors(basisX, basisY).normalize();
      basisMat.makeBasis(basisX, basisY, basisZ);
      group.quaternion.setFromRotationMatrix(basisMat);

      group.position.copy(socketLocal.position).addScaledVector(axis, lengthM * 0.5 - depthM);
      // Tip at the inner end of the group (+Y), body running back out along the axis.
      mesh.position.set(0, lengthM * 0.5, 0);

      // Conform inserted vertices smoothly to curved canal centerlines so shafts fit without wall clipping.
      const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (posAttr && restPositions && posAttr.count * 3 === restPositions.length) {
        const arr = posAttr.array as Float32Array;
        const canBend = !!canalCurve?.port?.centerAtLocal && depthMm > 2 && Math.abs(spec.pitchDeg) < 25 && Math.abs(spec.yawDeg) < 25;
        if (canBend) {
          const canalLenMm = Math.max(20, canalCurve!.port.canalLengthMm?.() ?? lengthMm);
          const N = 11;
          for (let k = 0; k <= N; k++) {
            canalCurve!.port.centerAtLocal!(k / N, canalCurve!.boneInverse, canalRel);
            canalRel.sub(socketLocal.position);
            canalSampleX[k] = canalRel.dot(basisX);
            canalSampleY[k] = canalRel.dot(basisZ);
          }
          const canalLenM = canalLenMm / 1000;
          const flex = 1 - clamp(p.rigidity ?? 0.5, 0, 1) * 0.28;
          for (let i = 0; i < posAttr.count; i++) {
            const baseX = restPositions[i * 3]!;
            const baseY = restPositions[i * 3 + 1]!;
            const sFromTipM = restPositions[i * 3 + 2]!;
            const intoM = depthM - sFromTipM;
            if (intoM > 0.0005) {
              const sFrac = clamp(intoM / canalLenM, 0, 1) * N;
              const k0 = Math.min(N - 1, Math.floor(sFrac));
              const f = sFrac - k0;
              const tEntry = clamp(intoM / 0.012, 0, 1);
              const ramp = tEntry * tEntry * (3 - 2 * tEntry) * flex;
              arr[i * 3] = baseX + (canalSampleX[k0]! * (1 - f) + canalSampleX[k0 + 1]! * f) * ramp;
              arr[i * 3 + 1] = baseY + (canalSampleY[k0]! * (1 - f) + canalSampleY[k0 + 1]! * f) * ramp;
              arr[i * 3 + 2] = sFromTipM;
            } else {
              arr[i * 3] = baseX;
              arr[i * 3 + 1] = baseY;
              arr[i * 3 + 2] = sFromTipM;
            }
          }
          posAttr.needsUpdate = true;
          geometry.computeVertexNormals();
          bentActive = true;
        } else if (bentActive) {
          arr.set(restPositions);
          posAttr.needsUpdate = true;
          geometry.computeVertexNormals();
          bentActive = false;
        }
      }

      const gripLocalPos = socketLocal.position.clone().addScaledVector(axis, Math.max(0.015, lengthM - depthM - 0.018));
      const dt = Math.max(1 / 240, dtSeconds);
      const rimVelocityMmS = previousKind === spec.kind && spec.kind !== 'none' ? (depthMm - previousDepthMm) / dt : 0;
      previousDepthMm = depthMm;
      previousKind = spec.kind;

      // The section at the rim: depthMm from the tip, never at the very tip or base cap.
      const rimS = clamp(depthMm, lengthMm * 0.04, lengthMm * 0.82);
      const rimSec = p.section(rimS);
      const rimDiam = sectionDiameterMm(rimSec);
      const capStartM = Math.max(0, depthM - 0.014);
      const capEndM = Math.min(lengthM, Math.max(depthM + 0.036, lengthM * 0.82));
      const midSec = p.section(clamp(depthMm + 8, lengthMm * 0.04, lengthMm * 0.82));
      activeColliderRadiusMm = clamp(Math.max(rimSec.a, rimSec.b, midSec.a, midSec.b), 4, 34);
      activeColliderHalfLenMm = Math.max(6, (capEndM - capStartM) * 500);
      activeColliderYGroup = lengthM * 0.5 - (capStartM + capEndM) * 0.5;
      // Legacy outlines keep their old 1.15× swell cap; registered profiles report their true section.
      const legacyCap = p.id.startsWith('prop:') ? spec.diameterMm * Math.sqrt(spec.aspectRatio) * 1.15 : Infinity;
      const activeContactDiameterMm = depthMm > 0 ? Math.min(rimDiam, legacyCap) : 0;
      return {
        activeContactDiameterMm,
        tipDepthMm: depthMm,
        rimVelocityMmS,
        gripLocalPos,
      };
    },
    getColliderWorld() {
      if (!group.visible || !(activeColliderRadiusMm > 0)) return null;
      group.updateWorldMatrix(true, false);
      group.matrixWorld.decompose(colliderPos, colliderQuat, colliderScale);
      const worldCenter = new THREE_NS.Vector3(0, activeColliderYGroup, 0).applyMatrix4(group.matrixWorld);
      const matrixWorld = new THREE_NS.Matrix4().compose(worldCenter, colliderQuat, new THREE_NS.Vector3(1, 1, 1));
      return {
        radiusMm: activeColliderRadiusMm,
        halfLengthMm: activeColliderHalfLenMm,
        matrixWorld,
      };
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      group.removeFromParent();
    },
  };
}

/** Turn saved contacts into solver contacts: object profile ids resolve through the registry (age-gated). */
export function resolveOrificeContacts(
  contacts: readonly Rig3DOrificeContactInput[] | undefined,
  allowAdult: boolean,
  timeSec = 0,
): Rig3DPortContact[] {
  const out: Rig3DPortContact[] = [];
  for (const raw of contacts ?? []) {
    if (!raw || (raw.adultOnly && !allowAdult)) continue;
    const { profileId, motion, ...rest0 } = raw;
    const rest = applyContactMotion(rest0, motion, timeSec);
    if (raw.kind === 'object') {
      const profile = getRig3DObjectProfile(profileId, { includeAdult: allowAdult });
      if (!profile) continue;
      out.push({ ...rest, profile });
    } else out.push(rest);
  }
  return out;
}

/** Existing actions drive port contacts: strokes move contact depth, dilate-hold widens finger pulls. */
export function applyOrificeActionToContacts(
  contacts: readonly Rig3DPortContact[],
  input: Rig3DOrificeInput,
  wave: Rig3DOrificeActionWave,
): Rig3DPortContact[] {
  const action = input.action ?? 'rest';
  const intensity = clamp(input.actionIntensity ?? 0.75, 0, 1);
  const stroking = action === 'stroke-slow' || action === 'stroke-fast' || action === 'deep-insert';
  return contacts.map((c) => {
    const out: Rig3DPortContact = { ...c };
    if (stroking && c.grip !== 'locked' && c.depthMm > 0) out.depthMm = c.depthMm * wave.insertionDepthScale;
    if (c.kind === 'finger') {
      if (action === 'dilate-hold') out.pullMm = (c.pullMm ?? 0) * (1 + 0.5 * intensity) + 2 * intensity;
      else if (action === 'wave-ripple') out.pullMm = Math.max(0, (c.pullMm ?? 0) * (1 + (wave.dilationPct - (input.openPct ?? 0)) / 100));
      else if (action === 'clench-pulse') out.pullMm = (c.pullMm ?? 0) * (1 - (wave.clenchPct / 100) * 0.3);
    }
    return out;
  });
}

export function createStandardOrificeController(THREE_NS: typeof THREE, config: StandardOrificeControllerConfig): Rig3DOrificeController {
  const bio = config.definition.biomechanics;
  const couplingProfile = config.definition.couplingProfile ?? {};
  const state = cloneOrificeInput(config.initialState);
  const metrics: Rig3DOrificeMetrics = {
    id: config.definition.id,
    diameterMm: bio.restDiameterMm,
    depthMm: 0,
    tensionPct: bio.restingTone * 100,
    rimDragMm: 0,
    strokeVelocityMmPerSec: 0,
    activePropKind: state.prop?.kind ?? 'none',
  };
  const allowAdult = config.allowAdult ?? false;
  const prop = config.withProp !== false ? createParametricOrificeProp(THREE_NS, { allowAdult }) : null;
  if (prop && config.parentGroup) config.parentGroup.add(prop.group);
  const port = config.port ?? null;
  const observers = new Set<SurfaceObserver>();
  let disposed = false;

  const getSocketWorld = (): Rig3DOrificeSocket => {
    const local = config.getSocketLocal();
    const bone = config.mountBone;
    if (!bone) {
      return {
        position: local.position.clone(),
        axis: local.axis.clone().normalize(),
        up: local.up.clone().normalize(),
      };
    }
    bone.updateWorldMatrix(true, false);
    return {
      position: bone.localToWorld(local.position.clone()),
      axis: local.axis.clone().transformDirection(bone.matrixWorld).normalize(),
      up: local.up.clone().transformDirection(bone.matrixWorld).normalize(),
    };
  };

  return {
    observeSurface(observer) {
      if (!disposed) observers.add(observer);
      return () => observers.delete(observer);
    },
    definition: config.definition,
    binding: port ?? undefined,
    getSocketWorld,
    getPropCollider() {
      if (disposed || state.enabled === false || !prop) return null;
      const cw = prop.getColliderWorld();
      if (!cw) return null;
      return {
        id: `orifice:${config.definition.id}`,
        shape: { kind: 'capsule', radiusMm: cw.radiusMm, halfLengthMm: cw.halfLengthMm },
        matrixWorld: cw.matrixWorld,
        adultOnly: config.definition.adultOnly,
      };
    },
    setState(next) {
      mergeOrificeInput(state, next);
    },
    getState: () => cloneOrificeInput(state),
    getMetrics: () => ({ ...metrics }),
    update(frame) {
      if (disposed) return;
      const enabled = state.enabled !== false;
      let coating = enabled ? (config.coating01?.() ?? 0) : 0;
      if (enabled && observers.size)
        for (const observer of observers) {
          try {
            const layer = observer.coating01?.() ?? 0;
            if (Number.isFinite(layer)) coating = Math.max(coating, layer);
          } catch {
            // A failed provider must not interrupt the other ports.
            observers.delete(observer);
          }
        }
      const authored = clamp((state.wetness ?? 40) / 100, 0, 1);
      const wetness01 = authored + (1 - authored) * (Number.isFinite(coating) ? clamp(coating, 0, 1) : 0);
      const socketLocal = config.getSocketLocal();
      const wave = evaluateOrificeActionWave(state, frame?.elapsedSeconds ?? 0);
      const rawProp = enabled ? (state.prop ?? { kind: 'none' }) : { kind: 'none' as const, insertionDepthMm: 0 };
      const propSpec: Partial<Rig3DOrificePropSpec> = {
        ...rawProp,
        kind: enabled ? (rawProp.kind ?? 'none') : 'none',
        insertionDepthMm: enabled ? (rawProp.insertionDepthMm ?? 0) * wave.insertionDepthScale : 0,
      };

      const canalCurve = port?.centerAtLocal ? { port, boneInverse: config.boneInverse } : null;
      const propUpdate: Rig3DOrificePropUpdate = prop
        ? prop.update(propSpec, socketLocal, 0, frame?.dtSeconds ?? 1 / 60, canalCurve)
        : {
            activeContactDiameterMm: 0,
            tipDepthMm: propSpec.kind !== 'none' ? (propSpec.insertionDepthMm ?? 0) : 0,
            rimVelocityMmS: wave.strokeVelocityMmPerSec,
            gripLocalPos: socketLocal.position.clone(),
          };

      const restingTonePct = clamp(bio.restingTone * 100, 0, 100);
      const effectiveClenchPct = enabled ? Math.max(wave.clenchPct, restingTonePct) : restingTonePct;
      let poseNaturalOpen01 = 0;
      if (enabled && state.poseOpenEnabled !== false && frame?.poseSignals) {
        const sig = frame.poseSignals;
        const defaultWeight = config.definition.category === 'pelvic' ? 0.24 : 0;
        const poseWeight = bio.poseApertureWeight ?? defaultWeight;
        if (poseWeight > 0) {
          const spread01 = clamp((sig.thighGap01 - 0.22) / 0.55, 0, 1);
          const flex01 = clamp(((sig.hipFlexL + sig.hipFlexR) * 0.5 - 0.35) / 0.95, 0, 1);
          const clench01 = clamp(effectiveClenchPct / 100, 0, 1);
          poseNaturalOpen01 = clamp(
            (spread01 * 0.72 + flex01 * 0.28) * poseWeight * (1 - clench01 * 0.85) * (1 - clamp(bio.restingTone, 0, 1) * 0.45),
            0,
            0.55,
          );
        }
      }
      const effectiveOpen01 = enabled ? Math.max(wave.dilationPct / 100, poseNaturalOpen01) : 0;
      const elasticity = clamp(bio.elasticity ?? 0.85, 0.2, 1);
      const strokeVel = propUpdate.rimVelocityMmS || wave.strokeVelocityMmPerSec;
      let diameterMm: number;
      let rimDragMm: number;
      let stretch01: number;
      let depthMm = propUpdate.tipDepthMm;

      if (port) {
        // Bound to a port: contacts (state + the prop as an object) go through the contact solver.
        const contacts: Rig3DPortContact[] = enabled
          ? applyOrificeActionToContacts(resolveOrificeContacts(state.contacts, allowAdult, frame?.elapsedSeconds ?? 0), state, wave)
          : [];
        if (enabled && propSpec.kind !== 'none' && propUpdate.tipDepthMm > 0) {
          const profile = resolveOrificePropProfile(propSpec, { allowAdult });
          contacts.push({
            id: 'prop',
            kind: 'object',
            source: 'prop',
            depthMm: propUpdate.tipDepthMm,
            profile,
            adultOnly: profile.adultOnly,
            axisOffset: { pitchDeg: propSpec.pitchDeg ?? 0, yawDeg: propSpec.yawDeg ?? 0 },
          });
        }
        port.setContacts(contacts, 'controller');
        port.setTone({
          open01: effectiveOpen01,
          clench01: enabled ? wave.clenchPct / 100 : 0,
          wetness01,
          strokeVelocityMmS: propUpdate.tipDepthMm > 0 ? propUpdate.rimVelocityMmS : undefined,
          contractionPulse01: enabled && state.action === 'clench-pulse' ? clamp(wave.clenchPct / 100, 0, 1) : 0,
        });
        const pm = port.solve(frame?.dtSeconds ?? 1 / 60);
        diameterMm = pm.diameterMm;
        rimDragMm = enabled ? pm.rimDragMm : 0;
        stretch01 = pm.stretch01;
        depthMm = pm.depthMm;
        metrics.tensionPct = pm.tensionPct;
        metrics.apertureMm = { ...pm.apertureMm };
        metrics.contacts = pm.contacts.map((c) => ({ ...c }));
        metrics.endContact = pm.endContact;
        metrics.endForce01 = pm.endForce01;
        metrics.canalLengthMm = pm.lengthMm;
        metrics.gapeResidualMm = pm.gapeResidualMm;
        metrics.gapeRecoverySecRemaining = pm.gapeRecoverySecRemaining;
        metrics.fatigue01 = pm.fatigue01;
        metrics.radialEversionMm = pm.radialEversionMm;
        metrics.openAreaMm2 = pm.openAreaMm2;
      } else {
        const targetWaveDiam = bio.restDiameterMm + (bio.maxDiameterMm - bio.restDiameterMm) * effectiveOpen01;
        const requestedDiam = enabled ? Math.max(targetWaveDiam, propUpdate.activeContactDiameterMm) : bio.restDiameterMm;
        const toneResistance = 1 - (effectiveClenchPct / 100) * (1 - elasticity * 0.72) * 0.32;
        diameterMm = enabled ? clamp(requestedDiam * toneResistance, bio.restDiameterMm, bio.maxDiameterMm) : bio.restDiameterMm;
        rimDragMm = enabled ? clamp(-strokeVel * bio.rimDragFactor * 0.042, -3.5, 3.5) : 0;
        stretch01 =
          bio.maxDiameterMm > bio.restDiameterMm ? clamp((diameterMm - bio.restDiameterMm) / (bio.maxDiameterMm - bio.restDiameterMm), 0, 1) : 0;
        metrics.tensionPct = enabled ? clamp(effectiveClenchPct + propUpdate.activeContactDiameterMm * 0.68, 0, 100) : restingTonePct;
      }

      metrics.diameterMm = diameterMm;
      metrics.depthMm = depthMm;
      metrics.rimDragMm = rimDragMm;
      metrics.strokeVelocityMmPerSec = strokeVel;
      metrics.activePropKind = enabled ? (state.prop?.kind ?? 'none') : 'none';
      metrics.wetness01 = wetness01;

      if (observers.size)
        for (const observer of observers) {
          try {
            observer.solved?.(metrics);
          } catch {
            observers.delete(observer);
          }
        }
      config.onEvaluate?.(
        {
          enabled,
          diameterMm,
          stretch01,
          clench01: effectiveClenchPct / 100,
          wetness01,
          rimDragMm,
          depthMm,
          strokeVelocityMmPerSec: strokeVel,
          activePropKind: metrics.activePropKind,
          wave,
        },
        frame,
      );

      if (!enabled) return;

      const hasProp = metrics.activePropKind !== 'none' || (port !== null && (metrics.contacts?.length ?? 0) > 0);
      // Past 85 % stretch the solver's tension climbs steeply; let it drive breath, flush and brows too.
      const tensionFactor = port ? clamp((metrics.tensionPct - 60) / 40, 0, 1) : 0;
      const activeFactor = Math.max(stretch01, hasProp ? 0.35 : 0, tensionFactor);
      const coupling: Rig3DOrificeCouplingOutput = {
        pelvisPitchOffset: (couplingProfile.pelvisPitchScale ?? 0) * stretch01,
        pelvisThrustZ: (couplingProfile.pelvisThrustScale ?? 0) * (strokeVel / 1000),
        jawPartBoost: (couplingProfile.jawPartScale ?? 0) * (wave.dilationPct / 100),
        flushBoost: (couplingProfile.flushScale ?? 0.1) * activeFactor,
        breathExertionBoost: (couplingProfile.breathExertionScale ?? 0.12) * activeFactor,
        reactiveEyeDroop: (couplingProfile.eyeDroopScale ?? 0) * activeFactor,
        reactiveBrowLift: (couplingProfile.browLiftScale ?? 0) * activeFactor,
      };
      if (propUpdate.tipDepthMm > 0 && state.prop?.handHeld && state.prop.handHeld !== 'none') {
        const bone = config.mountBone;
        const gripWorld = bone ? bone.localToWorld(propUpdate.gripLocalPos.clone()) : propUpdate.gripLocalPos.clone();
        if (state.prop.handHeld === 'left') coupling.leftHandIkTargetWorld = gripWorld;
        else coupling.rightHandIkTargetWorld = gripWorld;
      }
      return coupling;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      observers.clear();
      prop?.dispose();
      config.onDispose?.();
    },
  };
}

export function createOrificeRegistry(): Rig3DOrificeRegistry {
  const controllers = new Map<string, Rig3DOrificeController>();
  const copyState = (state: Rig3DOrificeInput): Rig3DOrificeInput => ({
    ...state,
    prop: state.prop ? { ...state.prop } : undefined,
  });

  return {
    register(controller) {
      const id = controller.definition.id;
      controllers.get(id)?.dispose?.();
      controllers.set(id, controller);
      return () => {
        if (controllers.get(id) !== controller) return;
        controllers.delete(id);
        controller.dispose?.();
      };
    },
    get: (id) => controllers.get(id),
    getDefinitions: () => [...controllers.values()].map((controller) => controller.definition),
    setState(id, state) {
      controllers.get(id)?.setState(state);
    },
    setAll(map) {
      for (const [id, state] of Object.entries(map)) controllers.get(id)?.setState(state);
    },
    resetAll() {
      for (const controller of controllers.values()) {
        controller.setState(cloneOrificeInput());
      }
    },
    getState(id) {
      const state = controllers.get(id)?.getState();
      return state ? copyState(state) : null;
    },
    getMetrics(id) {
      const selected = id ? [controllers.get(id)] : [...controllers.values()];
      const out: Record<string, Rig3DOrificeMetrics> = {};
      for (const controller of selected) {
        if (!controller) continue;
        out[controller.definition.id] = { ...controller.getMetrics() };
      }
      return out;
    },
    getPropColliders() {
      const out: Rig3DSceneCollider[] = [];
      for (const controller of controllers.values()) {
        const col = controller.getPropCollider?.();
        if (col) out.push(col);
      }
      return out;
    },
    serialize() {
      const out: Record<string, Rig3DOrificeInput> = {};
      for (const [id, controller] of controllers) out[id] = copyState(controller.getState());
      return out;
    },
    deserialize(map) {
      for (const [id, state] of Object.entries(map)) controllers.get(id)?.setState(state);
    },
    update(frame) {
      const merged: Rig3DOrificeCouplingOutput = {};
      for (const controller of controllers.values()) {
        const next = controller.update(frame);
        if (!next) continue;
        merged.pelvisPitchOffset = (merged.pelvisPitchOffset ?? 0) + (next.pelvisPitchOffset ?? 0);
        merged.pelvisThrustZ = (merged.pelvisThrustZ ?? 0) + (next.pelvisThrustZ ?? 0);
        merged.jawPartBoost = Math.max(merged.jawPartBoost ?? 0, next.jawPartBoost ?? 0);
        merged.flushBoost = Math.max(merged.flushBoost ?? 0, next.flushBoost ?? 0);
        merged.breathExertionBoost = Math.max(merged.breathExertionBoost ?? 0, next.breathExertionBoost ?? 0);
        merged.reactiveEyeDroop = Math.max(merged.reactiveEyeDroop ?? 0, next.reactiveEyeDroop ?? 0);
        merged.reactiveBrowLift = Math.max(merged.reactiveBrowLift ?? 0, next.reactiveBrowLift ?? 0);
        if (next.leftHandIkTargetWorld) merged.leftHandIkTargetWorld = next.leftHandIkTargetWorld;
        if (next.rightHandIkTargetWorld) merged.rightHandIkTargetWorld = next.rightHandIkTargetWorld;
      }
      merged.pelvisPitchOffset = clamp(merged.pelvisPitchOffset ?? 0, -0.5, 0.5);
      merged.pelvisThrustZ = clamp(merged.pelvisThrustZ ?? 0, -0.06, 0.06);
      merged.flushBoost = clamp(merged.flushBoost ?? 0, 0, 1);
      merged.breathExertionBoost = clamp(merged.breathExertionBoost ?? 0, 0, 1);
      return merged;
    },
    dispose() {
      for (const controller of controllers.values()) controller.dispose?.();
      controllers.clear();
    },
  };
}
