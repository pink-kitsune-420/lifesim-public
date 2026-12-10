import type * as THREE from 'three';
import type { Rig3DModFrameContext } from './mod-hooks';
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
}

export interface Rig3DOrificeInput {
  enabled?: boolean;
  openPct?: number;
  clenchPct?: number;
  wetness?: number;
  action?: Rig3DOrificeAction;
  actionSpeed?: number;
  actionIntensity?: number;
  phaseOffsetDeg?: number;
  prop?: Partial<Rig3DOrificePropSpec>;
}

export interface Rig3DOrificeBiomechanics {
  restDiameterMm: number;
  maxDiameterMm: number;
  canalDepthMm: number;
  elasticity: number;
  restingTone: number;
  rimDragFactor: number;
  pleatCount?: number;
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
}

export interface Rig3DOrificeController {
  definition: Rig3DOrificeDefinition;
  getSocketWorld: () => Rig3DOrificeSocket;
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
  ) => Rig3DOrificePropUpdate;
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
  withProp?: boolean;
  getSocketLocal: () => Rig3DOrificeSocket;
  onEvaluate?: (evaluated: Rig3DOrificeEvaluatedState, frame: Rig3DModFrameContext) => void;
  onDispose?: () => void;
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
    prop: {
      ...DEFAULT_ORIFICE_PROP_SPEC,
      ...(state?.prop ?? {}),
    },
  };
}

export function mergeOrificeInput(target: Rig3DOrificeInput, next?: Partial<Rig3DOrificeInput>): Rig3DOrificeInput {
  if (!next) return target;
  const previousProp = target.prop;
  const { prop, ...values } = next;
  Object.assign(target, values);
  if (prop) {
    target.prop = { ...(previousProp ?? DEFAULT_ORIFICE_PROP_SPEC), ...prop };
  }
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

function samplePropProfileRadius(t: number, spec: Rig3DOrificePropSpec): number {
  if (t <= 0.002 || t >= 0.998) return 0;
  let radiusScale = 1;
  if (t < 0.03) {
    radiusScale *= Math.sin((t / 0.03) * Math.PI * 0.5);
  }
  if (spec.flareBase || spec.kind === 'dilator') {
    const baseT = clamp((0.18 - t) / 0.16, 0, 1);
    radiusScale *= 1 + baseT * baseT * 0.65;
  }
  if (spec.kind === 'dilator' || spec.taperTip) {
    const taperT = clamp((t - 0.56) / 0.3, 0, 1);
    radiusScale *= 1 - 0.42 * taperT * taperT;
  }
  if (spec.kind === 'anatomical-probe') {
    const swell = Math.sin(t * Math.PI) * 0.08;
    const ridge = Math.exp(-Math.pow((t - 0.78) * 14, 2)) * 0.14;
    radiusScale *= 0.92 + swell + ridge;
  }
  if (t > 0.84) {
    const capT = (t - 0.84) / 0.16;
    radiusScale *= Math.sqrt(Math.max(0, 1 - capT * capT));
  }
  return radiusScale;
}

export function createParametricOrificeProp(THREE_NS: typeof THREE): Rig3DOrificeProp {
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
  const heightSegs = 28;
  let geometry = new THREE_NS.CylinderGeometry(0.5, 0.5, 1, radialSegs, heightSegs, false);
  const mesh = new THREE_NS.Mesh(geometry, material);
  mesh.scale.set(0.001, 0.001, 0.001);
  group.userData.isOrificeProp = true;
  group.visible = false;
  let shapeKey = '';
  let previousDepthMm = 0;
  let previousKind: Rig3DOrificePropKind = 'none';
  const basisX = new THREE_NS.Vector3();
  const basisY = new THREE_NS.Vector3();
  const basisZ = new THREE_NS.Vector3();
  const basisMat = new THREE_NS.Matrix4();
  const tmpEuler = new THREE_NS.Euler();

  const rebuild = (spec: Rig3DOrificePropSpec) => {
    const nextKey = `${spec.kind}:${spec.taperTip}:${spec.flareBase}`;
    if (nextKey === shapeKey) return;
    shapeKey = nextKey;
    geometry.dispose();
    geometry = new THREE_NS.CylinderGeometry(0.5, 0.5, 1, radialSegs, heightSegs, false);
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i);
      const t = clamp(y + 0.5, 0, 1);
      const radiusScale = samplePropProfileRadius(t, spec);
      let x = position.getX(i) * radiusScale;
      const z = position.getZ(i) * radiusScale;
      if (spec.kind === 'anatomical-probe') {
        x += Math.sin(t * Math.PI) * 0.065;
      }
      position.setX(i, x);
      position.setZ(i, z);
    }
    geometry.computeVertexNormals();
    mesh.geometry = geometry;
  };

  return {
    group,
    update(specInput, socketLocal, strokeOffsetM = 0, dtSeconds = 1 / 60) {
      const spec = normalizeOrificePropSpec(specInput);
      const isVisible = spec.kind !== 'none';
      if (isVisible && mesh.parent !== group) group.add(mesh);
      else if (!isVisible && mesh.parent === group) group.remove(mesh);
      group.visible = isVisible;
      if (!isVisible) {
        previousKind = 'none';
        return {
          activeContactDiameterMm: 0,
          tipDepthMm: 0,
          rimVelocityMmS: 0,
          gripLocalPos: socketLocal.position.clone(),
        };
      }
      rebuild(spec);
      material.color.set(spec.colorHex ?? '#b8c4d4');
      const depthMm = clamp(spec.insertionDepthMm + strokeOffsetM * 1000, 0, Math.min(150, spec.lengthMm));
      const lengthM = spec.lengthMm / 1000;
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
      mesh.scale.set(spec.diameterMm / 1000, lengthM, (spec.diameterMm * spec.aspectRatio) / 1000);

      const gripLocalPos = socketLocal.position.clone().addScaledVector(axis, Math.max(0.015, lengthM - depthM - 0.018));
      const dt = Math.max(1 / 240, dtSeconds);
      const rimVelocityMmS = previousKind === spec.kind && spec.kind !== 'none' ? (depthMm - previousDepthMm) / dt : 0;
      previousDepthMm = depthMm;
      previousKind = spec.kind;

      const rimProfileT = clamp(1 - depthMm / Math.max(1, spec.lengthMm), 0.18, 0.96);
      const profileScale = spec.kind === 'none' || depthMm <= 0 ? 0 : Math.min(1.15, samplePropProfileRadius(rimProfileT, spec));
      const effectiveDiam = spec.diameterMm * Math.sqrt(spec.aspectRatio);
      return {
        activeContactDiameterMm: depthMm > 0 ? effectiveDiam * profileScale : 0,
        tipDepthMm: depthMm,
        rimVelocityMmS,
        gripLocalPos,
      };
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      group.removeFromParent();
    },
  };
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
  const prop = config.withProp !== false ? createParametricOrificeProp(THREE_NS) : null;
  if (prop && config.parentGroup) config.parentGroup.add(prop.group);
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
    definition: config.definition,
    getSocketWorld,
    setState(next) {
      mergeOrificeInput(state, next);
    },
    getState: () => cloneOrificeInput(state),
    getMetrics: () => ({ ...metrics }),
    update(frame) {
      if (disposed) return;
      const enabled = state.enabled !== false;
      const socketLocal = config.getSocketLocal();
      const wave = evaluateOrificeActionWave(state, frame?.elapsedSeconds ?? 0);
      const rawProp = enabled ? (state.prop ?? { kind: 'none' }) : { kind: 'none' as const, insertionDepthMm: 0 };
      const propSpec: Partial<Rig3DOrificePropSpec> = {
        ...rawProp,
        kind: enabled ? (rawProp.kind ?? 'none') : 'none',
        insertionDepthMm: enabled ? (rawProp.insertionDepthMm ?? 0) * wave.insertionDepthScale : 0,
      };

      const propUpdate: Rig3DOrificePropUpdate = prop
        ? prop.update(propSpec, socketLocal, 0, frame?.dtSeconds ?? 1 / 60)
        : {
            activeContactDiameterMm: 0,
            tipDepthMm: propSpec.kind !== 'none' ? (propSpec.insertionDepthMm ?? 0) : 0,
            rimVelocityMmS: wave.strokeVelocityMmPerSec,
            gripLocalPos: socketLocal.position.clone(),
          };

      const restingTonePct = clamp(bio.restingTone * 100, 0, 100);
      const effectiveClenchPct = enabled ? Math.max(wave.clenchPct, restingTonePct) : restingTonePct;
      const elasticity = clamp(bio.elasticity ?? 0.85, 0.2, 1);
      const targetWaveDiam = bio.restDiameterMm + (bio.maxDiameterMm - bio.restDiameterMm) * (wave.dilationPct / 100);
      const requestedDiam = enabled ? Math.max(targetWaveDiam, propUpdate.activeContactDiameterMm) : bio.restDiameterMm;
      const toneResistance = 1 - (effectiveClenchPct / 100) * (1 - elasticity * 0.72) * 0.32;
      const diameterMm = enabled ? clamp(requestedDiam * toneResistance, bio.restDiameterMm, bio.maxDiameterMm) : bio.restDiameterMm;

      const strokeVel = propUpdate.rimVelocityMmS || wave.strokeVelocityMmPerSec;
      const rimDragMm = enabled ? clamp(-strokeVel * bio.rimDragFactor * 0.042, -3.5, 3.5) : 0;
      const stretch01 =
        bio.maxDiameterMm > bio.restDiameterMm ? clamp((diameterMm - bio.restDiameterMm) / (bio.maxDiameterMm - bio.restDiameterMm), 0, 1) : 0;

      metrics.diameterMm = diameterMm;
      metrics.depthMm = propUpdate.tipDepthMm;
      metrics.tensionPct = enabled ? clamp(effectiveClenchPct + propUpdate.activeContactDiameterMm * 0.68, 0, 100) : restingTonePct;
      metrics.rimDragMm = rimDragMm;
      metrics.strokeVelocityMmPerSec = strokeVel;
      metrics.activePropKind = enabled ? (state.prop?.kind ?? 'none') : 'none';

      config.onEvaluate?.(
        {
          enabled,
          diameterMm,
          stretch01,
          clench01: effectiveClenchPct / 100,
          wetness01: clamp((state.wetness ?? 40) / 100, 0, 1),
          rimDragMm,
          depthMm: propUpdate.tipDepthMm,
          strokeVelocityMmPerSec: strokeVel,
          activePropKind: metrics.activePropKind,
          wave,
        },
        frame,
      );

      if (!enabled) return;

      const hasProp = metrics.activePropKind !== 'none';
      const activeFactor = Math.max(stretch01, hasProp ? 0.35 : 0);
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
