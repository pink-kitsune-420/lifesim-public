import * as THREE from 'three';
import { createFluidMeshPool, type FluidMeshPool } from './fluid-meshes';
import type { RigStyleProfile } from './style-profile';

export type FluidQualityMode = 'off' | 'sheen' | 'dynamic';

export interface FluidProfileSpec {
  id: string;
  colorHex: string;
  opacity: number;
  viscosity: number;
  evaporationSec?: number;
  emissiveHex?: string;
  emissiveStrength?: number;
  paletteSlot?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
}

export interface CirculatoryFluidProfile {
  id: string;
  label: string;
  colorHex: string;
  flushHex: string;
  emissiveHex?: string;
  emissiveStrength: number;
  viscosity: number;
  opacity: number;
  paletteSlot: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
}

export const CIRCULATORY_FLUID_PROFILES: Record<string, CirculatoryFluidProfile> = {
  'biological-blood': {
    id: 'biological-blood',
    label: 'Biological Blood',
    colorHex: '#b81d24',
    flushHex: '#d64550',
    emissiveStrength: 0,
    viscosity: 0.48,
    opacity: 0.88,
    paletteSlot: 4,
  },
  'cyan-synth-coolant': {
    id: 'cyan-synth-coolant',
    label: 'Synth Coolant (Cyan)',
    colorHex: '#18e0f5',
    flushHex: '#22d3ee',
    emissiveHex: '#18e0f5',
    emissiveStrength: 0.45,
    viscosity: 0.28,
    opacity: 0.72,
    paletteSlot: 5,
  },
  'gold-ichor': {
    id: 'gold-ichor',
    label: 'Celestial Ichor (Gold)',
    colorHex: '#f2c138',
    flushHex: '#fbbf24',
    emissiveHex: '#f59e0b',
    emissiveStrength: 0.55,
    viscosity: 0.54,
    opacity: 0.84,
    paletteSlot: 6,
  },
  'bioluminescent-mana': {
    id: 'bioluminescent-mana',
    label: 'Bioluminescent Mana',
    colorHex: '#7d5cff',
    flushHex: '#a78bfa',
    emissiveHex: '#7d5cff',
    emissiveStrength: 0.75,
    viscosity: 0.34,
    opacity: 0.76,
    paletteSlot: 3,
  },
  'translucent-slime-gel': {
    id: 'translucent-slime-gel',
    label: 'Translucent Slime Gel',
    colorHex: '#4ee8a8',
    flushHex: '#34d399',
    emissiveHex: '#4ee8a8',
    emissiveStrength: 0.25,
    viscosity: 0.68,
    opacity: 0.58,
    paletteSlot: 7,
  },
  'emerald-hemolymph': {
    id: 'emerald-hemolymph',
    label: 'Emerald Hemolymph',
    colorHex: '#24b85e',
    flushHex: '#22c55e',
    emissiveHex: '#10b981',
    emissiveStrength: 0.18,
    viscosity: 0.44,
    opacity: 0.82,
    paletteSlot: 7,
  },
  'black-oil': {
    id: 'black-oil',
    label: 'Synthetic Black Oil',
    colorHex: '#181b20',
    flushHex: '#475569',
    emissiveStrength: 0,
    viscosity: 0.78,
    opacity: 0.94,
    paletteSlot: 4,
  },
};

export function resolveCirculatoryFluid(id?: string, customHex?: string): CirculatoryFluidProfile {
  if (id === 'custom-hex' && customHex) {
    return {
      id: 'custom-hex',
      label: 'Custom Fluid',
      colorHex: customHex,
      flushHex: customHex,
      emissiveHex: customHex,
      emissiveStrength: 0.22,
      viscosity: 0.48,
      opacity: 0.84,
      paletteSlot: 4,
    };
  }
  return CIRCULATORY_FLUID_PROFILES[id || 'biological-blood'] ?? CIRCULATORY_FLUID_PROFILES['biological-blood']!;
}

export interface SurfaceFluidDepositSpec {
  /** World-space or model-space point (pass space: 'world' | 'model'). */
  point: THREE.Vector3;
  space?: 'world' | 'model';
  radiusMm?: number;
  wetness?: number;
  thickness?: number;
  profile?: FluidProfileSpec;
}

export interface SurfaceFluidBrushSpec {
  point: THREE.Vector3;
  space?: 'world' | 'model';
  radiusMm?: number;
  direction?: THREE.Vector3;
  strength?: number;
}

export interface PortFluidReservoirState {
  portId: string;
  volumeMl: number;
  capacityMl: number;
  fillRatio: number;
  viscosity: number;
  opacity: number;
  colorHex: string;
  leakRateMlPerSec: number;
  leakEnabled: boolean;
}

export interface FluidSystemPortTelemetry {
  id: string;
  openAreaMm2: number;
  diameterMm: number;
  gapeResidualMm: number;
  contractionPulse01: number;
  displacedVolumeMl?: number;
  rimWorld: THREE.Vector3;
  axisWorld: THREE.Vector3;
  gravityLowestRimWorld: THREE.Vector3;
}

export interface Rig3DFluidSystem {
  readonly texture: THREE.DataTexture;
  readonly paletteUniform: THREE.Vector4[];
  readonly enabledUniform: { value: number };
  readonly meshGroup: THREE.Group;
  setQualityMode(mode: FluidQualityMode): void;
  getQualityMode(): FluidQualityMode;
  rebuildMeshLUT(geometry: THREE.BufferGeometry, skeleton?: THREE.Skeleton): void;
  depositSurfaceFluid(spec: SurfaceFluidDepositSpec): number;
  depositPortFluid(portId: string, volumeMl: number, profile?: FluidProfileSpec, capacityMl?: number): void;
  setPortLeakEnabled(portId: string, enabled: boolean): void;
  drainPort(portId: string): void;
  getPortReservoir(portId: string): PortFluidReservoirState | null;
  listPortReservoirs(): PortFluidReservoirState[];
  lickSurface(spec: SurfaceFluidBrushSpec): { removedThickness: number; salivaDeposited: boolean };
  wipeSurface(spec: SurfaceFluidBrushSpec): { removedWetness: number; removedThickness: number; pickedUp?: FluidProfileSpec };
  transferOnContact(opts: {
    fromPoint?: THREE.Vector3;
    fromPortId?: string;
    toPoint?: THREE.Vector3;
    toPortId?: string;
    amount01?: number;
    radiusMm?: number;
    profile?: FluidProfileSpec;
  }): number;
  emitBallisticStream(opts: {
    originWorld: THREE.Vector3;
    velocityWorld: THREE.Vector3;
    count?: number;
    /** Time already airborne on the frame of emission. */
    firstStepSeconds?: number;
    radiusMm?: number;
    profile?: FluidProfileSpec;
  }): void;
  upsertStrand(opts: {
    id: string;
    anchorA: THREE.Vector3;
    anchorB: THREE.Vector3;
    radiusMm?: number;
    maxLengthMm?: number;
    profile?: FluidProfileSpec;
  }): void;
  sampleSurfaceFluid(point: THREE.Vector3, space?: 'world' | 'model'): { wetness: number; thickness: number; opacity: number; paletteSlot: number };
  step(dtSeconds: number, portTelemetry?: readonly FluidSystemPortTelemetry[], hitTest?: (worldPos: THREE.Vector3) => boolean): void;
  activeTexelCount(): number;
  cleanAll(): void;
  dispose(): void;
}

const DEFAULT_CLEAR_PROFILE: FluidProfileSpec = {
  id: 'clear',
  colorHex: '#f2f6fb',
  opacity: 0.12,
  viscosity: 0.35,
  evaporationSec: 45,
  paletteSlot: 0,
};

export const SALIVA_PROFILE: FluidProfileSpec = {
  id: 'saliva',
  colorHex: '#f5f8fc',
  opacity: 0.1,
  viscosity: 0.42,
  evaporationSec: 38,
  paletteSlot: 0,
};

interface LutSample {
  valid: boolean;
  mx: number;
  my: number;
  mz: number;
  nx: number;
  ny: number;
  nz: number;
  /** Model-space tangent per UV step */
  ux: number;
  uy: number;
  uz: number;
  vx: number;
  vy: number;
  vz: number;
  boneIdx: number;
}

interface InternalReservoir {
  portId: string;
  volumeMl: number;
  capacityMl: number;
  viscosity: number;
  opacity: number;
  colorHex: string;
  emissiveHex: string;
  emissiveStrength: number;
  paletteSlot: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
  leakRateMlPerSec: number;
  leakEnabled: boolean;
  dripAccum: number;
}

const MM = 0.001;
const LUT_RES = 96;

export function createFluidSystem(opts: {
  root: THREE.Object3D;
  resolution?: 256 | 512;
  profile?: RigStyleProfile;
  onPaletteChanged?: () => void;
}): Rig3DFluidSystem {
  const res = opts.resolution ?? 256;
  const totalTexels = res * res;
  const wetness = new Float32Array(totalTexels);
  const thickness = new Float32Array(totalTexels);
  const opacity = new Float32Array(totalTexels);
  const paletteIdx = new Uint8Array(totalTexels);
  const rgba = new Uint8Array(totalTexels * 4);

  const texture = new THREE.DataTexture(rgba, res, res, THREE.RGBAFormat);
  texture.colorSpace = THREE.NoColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;

  const paletteUniform = [
    new THREE.Vector4(0.95, 0.96, 0.98, 0.0),
    new THREE.Vector4(0.96, 0.94, 0.89, 0.0),
    new THREE.Vector4(0.92, 0.95, 0.99, 0.0),
    new THREE.Vector4(0.32, 0.88, 0.98, 0.85),
    new THREE.Vector4(0.72, 0.11, 0.14, 0.0),
    new THREE.Vector4(0.09, 0.88, 0.96, 0.45),
    new THREE.Vector4(0.95, 0.76, 0.22, 0.55),
    new THREE.Vector4(0.14, 0.72, 0.37, 0.18),
  ];
  const enabledUniform = { value: 1 };
  let qualityMode: FluidQualityMode = 'dynamic';

  const activeSet = new Set<number>();
  const activeArr: number[] = [];
  let dirtyTex = false;
  let simAccum = 0;

  const lut: LutSample[] = Array.from({ length: LUT_RES * LUT_RES }, () => ({
    valid: false,
    mx: 0,
    my: 0,
    mz: 0,
    nx: 0,
    ny: 0,
    nz: 1,
    ux: 1,
    uy: 0,
    uz: 0,
    vx: 0,
    vy: 1,
    vz: 0,
    boneIdx: 0,
  }));
  let meshRef: { geometry: THREE.BufferGeometry; skeleton?: THREE.Skeleton } | null = null;
  const reservoirs = new Map<string, InternalReservoir>();
  const pools: FluidMeshPool = createFluidMeshPool(opts.profile);
  const tmpColor = new THREE.Color();
  const invRoot = new THREE.Matrix4();
  const mVec = new THREE.Vector3();
  const wVec = new THREE.Vector3();
  const boneInvRot = new THREE.Matrix3();
  const localGrav = new THREE.Vector3();

  const applyProfileToPalette = (p: FluidProfileSpec): 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 => {
    const slot = p.paletteSlot ?? (p.emissiveStrength && p.emissiveStrength > 0.05 ? 3 : p.opacity > 0.45 ? 1 : 0);
    tmpColor.set(p.emissiveStrength && p.emissiveStrength > 0.05 && p.emissiveHex ? p.emissiveHex : p.colorHex);
    paletteUniform[slot]!.set(tmpColor.r, tmpColor.g, tmpColor.b, p.emissiveStrength ?? 0);
    return slot;
  };

  const syncTexelByte = (idx: number) => {
    const o4 = idx * 4;
    const w = wetness[idx]!;
    const t = thickness[idx]!;
    if (w <= 0.002 && t <= 0.002) {
      wetness[idx] = 0;
      thickness[idx] = 0;
      opacity[idx] = 0;
      rgba[o4] = 0;
      rgba[o4 + 1] = 0;
      rgba[o4 + 2] = 0;
      rgba[o4 + 3] = 0;
      activeSet.delete(idx);
    } else {
      rgba[o4] = Math.min(255, Math.round(w * 255));
      rgba[o4 + 1] = Math.min(255, Math.round(t * 255));
      rgba[o4 + 2] = Math.min(255, Math.round(opacity[idx]! * 255));
      rgba[o4 + 3] = Math.min(255, Math.round((paletteIdx[idx]! / 7) * 255));
      activeSet.add(idx);
    }
    dirtyTex = true;
  };

  const toModelPoint = (point: THREE.Vector3, space: 'world' | 'model' = 'world') => {
    if (space === 'model') return mVec.copy(point);
    opts.root.updateMatrixWorld(true);
    invRoot.copy(opts.root.matrixWorld).invert();
    return mVec.copy(point).applyMatrix4(invRoot);
  };

  const findNearestUV = (modelPoint: THREE.Vector3): { u: number; v: number; lutSample: LutSample | null } => {
    let bestD2 = Infinity;
    let bestU = 0.5;
    let bestV = 0.5;
    let bestCell: LutSample | null = null;
    for (let lv = 0; lv < LUT_RES; lv++) {
      for (let lu = 0; lu < LUT_RES; lu++) {
        const c = lut[lv * LUT_RES + lu]!;
        if (!c.valid) continue;
        const dx = c.mx - modelPoint.x;
        const dy = c.my - modelPoint.y;
        const dz = c.mz - modelPoint.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestU = (lu + 0.5) / LUT_RES;
          bestV = (lv + 0.5) / LUT_RES;
          bestCell = c;
        }
      }
    }
    return { u: bestU, v: bestV, lutSample: bestCell };
  };

  const paintUVDisk = (uCenter: number, vCenter: number, radiusMm: number, fn: (idx: number, falloff01: number, du: number, dv: number) => void) => {
    // Convert mm radius roughly to UV texels (~1.3m torso height across UV space).
    const uvRadius = Math.max(0.008, Math.min(0.16, (radiusMm * MM) / 0.85));
    const pxR = Math.max(1, Math.ceil(uvRadius * res));
    const cx = Math.floor(uCenter * res);
    const cy = Math.floor(vCenter * res);
    for (let dy = -pxR; dy <= pxR; dy++) {
      const ty = cy + dy;
      if (ty < 0 || ty >= res) continue;
      for (let dx = -pxR; dx <= pxR; dx++) {
        const tx = cx + dx;
        if (tx < 0 || tx >= res) continue;
        const rNorm = Math.hypot(dx, dy) / pxR;
        if (rNorm > 1) continue;
        const fall = 1 - rNorm * rNorm;
        const idx = ty * res + tx;
        fn(idx, fall, dx / Math.max(1, pxR), dy / Math.max(1, pxR));
      }
    }
  };

  return {
    texture,
    paletteUniform,
    enabledUniform,
    meshGroup: pools.group,
    setQualityMode(mode) {
      qualityMode = mode;
      enabledUniform.value = mode === 'off' ? 0 : 1;
      if (mode !== 'dynamic') pools.clear();
    },
    getQualityMode: () => qualityMode,
    rebuildMeshLUT(geometry, skeleton) {
      meshRef = { geometry, skeleton };
      for (const cell of lut) cell.valid = false;
      const pos = geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
      const nrm = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
      const uv = geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
      const si = geometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
      const index = geometry.getIndex();
      if (!pos || !uv) return;
      const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
      for (let t = 0; t < triCount; t++) {
        const ia = index ? index.getX(t * 3) : t * 3;
        const ib = index ? index.getX(t * 3 + 1) : t * 3 + 1;
        const ic = index ? index.getX(t * 3 + 2) : t * 3 + 2;
        const ua = uv.getX(ia),
          va = uv.getY(ia);
        const ub = uv.getX(ib),
          vb = uv.getY(ib);
        const uc = uv.getX(ic),
          vc = uv.getY(ic);
        const minU = Math.max(0, Math.floor(Math.min(ua, ub, uc) * LUT_RES));
        const maxU = Math.min(LUT_RES - 1, Math.ceil(Math.max(ua, ub, uc) * LUT_RES));
        const minV = Math.max(0, Math.floor(Math.min(va, vb, vc) * LUT_RES));
        const maxV = Math.min(LUT_RES - 1, Math.ceil(Math.max(va, vb, vc) * LUT_RES));
        const area = (ub - ua) * (vc - va) - (uc - ua) * (vb - va);
        if (Math.abs(area) < 1e-10) continue;
        // UV tangent directions in model space
        const e1x = pos.getX(ib) - pos.getX(ia),
          e1y = pos.getY(ib) - pos.getY(ia),
          e1z = pos.getZ(ib) - pos.getZ(ia);
        const e2x = pos.getX(ic) - pos.getX(ia),
          e2y = pos.getY(ic) - pos.getY(ia),
          e2z = pos.getZ(ic) - pos.getZ(ia);
        const du1 = ub - ua,
          dv1 = vb - va,
          du2 = uc - ua,
          dv2 = vc - va;
        const invDet = 1 / area;
        const ux = (e1x * dv2 - e2x * dv1) * invDet;
        const uy = (e1y * dv2 - e2y * dv1) * invDet;
        const uz = (e1z * dv2 - e2z * dv1) * invDet;
        const vx = (-e1x * du2 + e2x * du1) * invDet;
        const vy = (-e1y * du2 + e2y * du1) * invDet;
        const vz = (-e1z * du2 + e2z * du1) * invDet;
        const uLen = Math.hypot(ux, uy, uz) || 1;
        const vLen = Math.hypot(vx, vy, vz) || 1;

        for (let lv = minV; lv <= maxV; lv++) {
          const pv = (lv + 0.5) / LUT_RES;
          for (let lu = minU; lu <= maxU; lu++) {
            const pu = (lu + 0.5) / LUT_RES;
            const b1 = ((ub - pu) * (vc - pv) - (uc - pu) * (vb - pv)) * invDet;
            const b2 = ((uc - pu) * (va - pv) - (ua - pu) * (vc - pv)) * invDet;
            const b3 = 1 - b1 - b2;
            if (b1 < -0.05 || b2 < -0.05 || b3 < -0.05) continue;
            const cell = lut[lv * LUT_RES + lu]!;
            cell.valid = true;
            cell.mx = pos.getX(ia) * b1 + pos.getX(ib) * b2 + pos.getX(ic) * b3;
            cell.my = pos.getY(ia) * b1 + pos.getY(ib) * b2 + pos.getY(ic) * b3;
            cell.mz = pos.getZ(ia) * b1 + pos.getZ(ib) * b2 + pos.getZ(ic) * b3;
            if (nrm) {
              cell.nx = nrm.getX(ia) * b1 + nrm.getX(ib) * b2 + nrm.getX(ic) * b3;
              cell.ny = nrm.getY(ia) * b1 + nrm.getY(ib) * b2 + nrm.getY(ic) * b3;
              cell.nz = nrm.getZ(ia) * b1 + nrm.getZ(ib) * b2 + nrm.getZ(ic) * b3;
            }
            cell.ux = ux / uLen;
            cell.uy = uy / uLen;
            cell.uz = uz / uLen;
            cell.vx = vx / vLen;
            cell.vy = vy / vLen;
            cell.vz = vz / vLen;
            cell.boneIdx = si ? si.getX(ia) : 0;
          }
        }
      }
    },
    depositSurfaceFluid(spec) {
      if (qualityMode === 'off') return 0;
      const pModel = toModelPoint(spec.point, spec.space ?? 'world');
      const { u, v } = findNearestUV(pModel);
      const prof = spec.profile ?? DEFAULT_CLEAR_PROFILE;
      const slot = applyProfileToPalette(prof);
      const addWet = Math.max(0, Math.min(1, spec.wetness ?? 0.65));
      const addThick = qualityMode === 'sheen' ? 0 : Math.max(0, Math.min(1, spec.thickness ?? 0.5));
      let touched = 0;
      paintUVDisk(u, v, spec.radiusMm ?? 18, (idx, fall) => {
        const wNew = Math.min(1, wetness[idx]! + addWet * fall);
        const tNew = Math.min(1, thickness[idx]! + addThick * fall);
        const blend = tNew > 0.001 ? Math.min(1, (addThick * fall) / tNew) : 1;
        wetness[idx] = wNew;
        thickness[idx] = tNew;
        opacity[idx] = opacity[idx]! * (1 - blend) + prof.opacity * blend;
        if (blend > 0.35 || tNew < 0.05) paletteIdx[idx] = slot;
        syncTexelByte(idx);
        touched++;
      });
      return touched;
    },
    depositPortFluid(portId, volumeMl, profile = DEFAULT_CLEAR_PROFILE, capacityMl = 28) {
      if (qualityMode === 'off' || volumeMl <= 0) return;
      const slot = applyProfileToPalette(profile);
      let r = reservoirs.get(portId);
      if (!r) {
        r = {
          portId,
          volumeMl: 0,
          capacityMl,
          viscosity: profile.viscosity,
          opacity: profile.opacity,
          colorHex: profile.colorHex,
          emissiveHex: profile.emissiveHex ?? '#38e8ff',
          emissiveStrength: profile.emissiveStrength ?? 0,
          paletteSlot: slot,
          leakRateMlPerSec: 0,
          leakEnabled: true,
          dripAccum: 0,
        };
        reservoirs.set(portId, r);
      }
      const nextVol = Math.min(r.capacityMl * 1.4, r.volumeMl + volumeMl);
      const mix = volumeMl / Math.max(0.01, r.volumeMl + volumeMl);
      r.viscosity = r.viscosity * (1 - mix) + profile.viscosity * mix;
      r.opacity = r.opacity * (1 - mix) + profile.opacity * mix;
      if (mix > 0.3) {
        r.colorHex = profile.colorHex;
        r.paletteSlot = slot;
        if (profile.emissiveHex) r.emissiveHex = profile.emissiveHex;
        r.emissiveStrength = profile.emissiveStrength ?? r.emissiveStrength;
      }
      r.volumeMl = nextVol;
    },
    setPortLeakEnabled(portId, enabled) {
      const r = reservoirs.get(portId);
      if (r) r.leakEnabled = enabled;
    },
    drainPort(portId) {
      const r = reservoirs.get(portId);
      if (!r) return;
      r.volumeMl = 0;
      r.leakRateMlPerSec = 0;
      r.dripAccum = 0;
    },
    getPortReservoir(portId) {
      const r = reservoirs.get(portId);
      if (!r) return null;
      return {
        portId: r.portId,
        volumeMl: r.volumeMl,
        capacityMl: r.capacityMl,
        fillRatio: Math.min(1, r.volumeMl / Math.max(1, r.capacityMl)),
        viscosity: r.viscosity,
        opacity: r.opacity,
        colorHex: r.colorHex,
        leakRateMlPerSec: r.leakRateMlPerSec,
        leakEnabled: r.leakEnabled,
      };
    },
    listPortReservoirs() {
      return Array.from(reservoirs.values()).map((r) => ({
        portId: r.portId,
        volumeMl: r.volumeMl,
        capacityMl: r.capacityMl,
        fillRatio: Math.min(1, r.volumeMl / Math.max(1, r.capacityMl)),
        viscosity: r.viscosity,
        opacity: r.opacity,
        colorHex: r.colorHex,
        leakRateMlPerSec: r.leakRateMlPerSec,
        leakEnabled: r.leakEnabled,
      }));
    },
    lickSurface(spec) {
      if (qualityMode === 'off') return { removedThickness: 0, salivaDeposited: false };
      const pModel = toModelPoint(spec.point, spec.space ?? 'world');
      const { u, v } = findNearestUV(pModel);
      const slot = applyProfileToPalette(SALIVA_PROFILE);
      const strength = Math.max(0.1, Math.min(1, spec.strength ?? 0.72));
      let removed = 0;
      paintUVDisk(u, v, spec.radiusMm ?? 16, (idx, fall) => {
        const prevT = thickness[idx]!;
        const take = prevT * strength * fall;
        removed += take;
        thickness[idx] = Math.max(0, prevT - take);
        // Leaves a thin glossy clear saliva glaze while clearing thick opaque pooling.
        wetness[idx] = Math.max(wetness[idx]!, 0.68 * fall);
        opacity[idx] = opacity[idx]! * (1 - 0.7 * strength * fall) + SALIVA_PROFILE.opacity * 0.7 * strength * fall;
        if (thickness[idx]! < 0.08) paletteIdx[idx] = slot;
        syncTexelByte(idx);
      });
      return { removedThickness: removed, salivaDeposited: true };
    },
    wipeSurface(spec) {
      if (qualityMode === 'off') return { removedWetness: 0, removedThickness: 0 };
      const pModel = toModelPoint(spec.point, spec.space ?? 'world');
      const { u, v } = findNearestUV(pModel);
      const strength = Math.max(0.1, Math.min(1, spec.strength ?? 0.85));
      let rmWet = 0;
      let rmThick = 0;
      let domSlot = 0;
      let maxFound = 0;
      paintUVDisk(u, v, spec.radiusMm ?? 24, (idx, fall) => {
        const w = wetness[idx]!;
        const t = thickness[idx]!;
        if (t > maxFound) {
          maxFound = t;
          domSlot = paletteIdx[idx]!;
        }
        const dw = w * strength * fall;
        const dt = t * Math.min(1, strength * 1.15) * fall;
        rmWet += dw;
        rmThick += dt;
        wetness[idx] = Math.max(0, w - dw);
        thickness[idx] = Math.max(0, t - dt);
        syncTexelByte(idx);
      });
      const pal = paletteUniform[domSlot]!;
      return {
        removedWetness: rmWet,
        removedThickness: rmThick,
        pickedUp:
          rmThick > 0.05
            ? {
                id: 'wiped',
                colorHex: `#${tmpColor.setRGB(pal.x, pal.y, pal.z).getHexString()}`,
                opacity: domSlot === 1 ? 0.75 : 0.15,
                viscosity: domSlot === 1 ? 0.6 : 0.35,
                paletteSlot: domSlot as 0 | 1 | 2 | 3,
              }
            : undefined,
      };
    },
    transferOnContact({ fromPoint, fromPortId, toPoint, toPortId, amount01 = 0.25, radiusMm = 18, profile }) {
      if (qualityMode === 'off') return 0;
      let moved = 0;
      if (fromPoint && toPortId) {
        // Inward push carries surface fluid into the port's internal reservoir!
        const sample = this.sampleSurfaceFluid(fromPoint, 'world');
        const take = (sample.thickness + sample.wetness * 0.35) * amount01;
        if (take > 0.02) {
          const wiped = this.wipeSurface({ point: fromPoint, space: 'world', radiusMm, strength: amount01 * 0.6 });
          this.depositPortFluid(toPortId, Math.max(0.25, wiped.removedThickness * 0.18), wiped.pickedUp ?? profile);
          moved = take;
        }
      } else if (fromPortId && toPoint) {
        const r = reservoirs.get(fromPortId);
        if (r && r.volumeMl > 0.05) {
          const pull = Math.min(r.volumeMl, 1.4 * amount01);
          r.volumeMl -= pull;
          this.depositSurfaceFluid({
            point: toPoint,
            space: 'world',
            radiusMm,
            wetness: 0.75,
            thickness: Math.min(0.85, pull * 0.55),
            profile: {
              id: fromPortId,
              colorHex: r.colorHex,
              opacity: r.opacity,
              viscosity: r.viscosity,
              paletteSlot: r.paletteSlot,
              emissiveHex: r.emissiveHex,
              emissiveStrength: r.emissiveStrength,
            },
          });
          moved = pull;
        }
      } else if (fromPoint && toPoint) {
        const sample = this.sampleSurfaceFluid(fromPoint, 'world');
        if (sample.wetness > 0.05 || sample.thickness > 0.05) {
          const pal = paletteUniform[sample.paletteSlot]!;
          this.depositSurfaceFluid({
            point: toPoint,
            space: 'world',
            radiusMm,
            wetness: sample.wetness * amount01,
            thickness: sample.thickness * amount01,
            profile: profile ?? {
              id: 'transfer',
              colorHex: `#${tmpColor.setRGB(pal.x, pal.y, pal.z).getHexString()}`,
              opacity: sample.opacity,
              viscosity: 0.45,
              paletteSlot: sample.paletteSlot as 0 | 1 | 2 | 3,
            },
          });
          moved = (sample.wetness + sample.thickness) * amount01;
        }
      }
      return moved;
    },
    emitBallisticStream({ originWorld, velocityWorld, count = 4, firstStepSeconds, radiusMm = 2.4, profile = DEFAULT_CLEAR_PROFILE }) {
      if (qualityMode !== 'dynamic') return;
      const slot = applyProfileToPalette(profile);
      for (let i = 0; i < count; i++) {
        const jitter = (i - (count - 1) * 0.5) * 0.06;
        const vel = velocityWorld.clone().multiplyScalar(0.82 + i * 0.12);
        vel.x += jitter;
        vel.y += Math.abs(jitter) * 0.5;
        pools.emitDroplet({
          position: originWorld.clone(),
          firstStepSeconds,
          velocity: vel,
          radiusMm: radiusMm * (0.85 + 0.3 * (i / Math.max(1, count))),
          colorHex: profile.colorHex,
          opacity: profile.opacity,
          viscosity: profile.viscosity,
          emissiveHex: profile.emissiveHex,
          emissiveStrength: profile.emissiveStrength,
          onLand: (worldPos, radMm, colorHex, opac, visc) => {
            this.depositSurfaceFluid({
              point: worldPos,
              space: 'world',
              radiusMm: radMm * 5.5,
              wetness: 0.85,
              thickness: Math.min(0.9, 0.35 + opac * 0.55),
              profile: { id: profile.id, colorHex, opacity: opac, viscosity: visc, paletteSlot: slot },
            });
          },
        });
      }
    },
    upsertStrand({ id, anchorA, anchorB, radiusMm, maxLengthMm, profile = DEFAULT_CLEAR_PROFILE }) {
      if (qualityMode !== 'dynamic') return;
      applyProfileToPalette(profile);
      pools.upsertStrand({
        id,
        anchorA,
        anchorB,
        radiusMm,
        maxLengthMm,
        colorHex: profile.colorHex,
        opacity: profile.opacity,
        viscosity: profile.viscosity,
        emissiveHex: profile.emissiveHex,
        emissiveStrength: profile.emissiveStrength,
      });
    },
    sampleSurfaceFluid(point, space = 'world') {
      const pModel = toModelPoint(point, space);
      const { u, v } = findNearestUV(pModel);
      const tx = Math.max(0, Math.min(res - 1, Math.floor(u * res)));
      const ty = Math.max(0, Math.min(res - 1, Math.floor(v * res)));
      const idx = ty * res + tx;
      return {
        wetness: wetness[idx]!,
        thickness: thickness[idx]!,
        opacity: opacity[idx]!,
        paletteSlot: paletteIdx[idx]!,
      };
    },
    step(dtSeconds, portTelemetry, hitTest) {
      if (qualityMode === 'off') return;
      const dt = Math.min(0.05, Math.max(0, dtSeconds));

      // 1. Port internal fluid reservoir & gravity-driven leakage
      if (portTelemetry?.length) {
        for (const pt of portTelemetry) {
          const r = reservoirs.get(pt.id);
          if (!r || r.volumeMl <= 0.001) {
            if (r) r.leakRateMlPerSec = 0;
            continue;
          }
          if (!r.leakEnabled) {
            r.leakRateMlPerSec = 0;
            continue;
          }
          const fillRatio = Math.min(1.4, r.volumeMl / Math.max(1, r.capacityMl));
          // Gravity alignment: 1 when port opens downward (axis.y < 0), 0.15 when horizontal/upward (still overflows under squeeze/displacement)
          const gravAlign = Math.max(0.12, Math.min(1, 0.45 - pt.axisWorld.y * 0.65));
          // Closed resting opening holds fluid; dilated or lingering-gaped opening leaks smoothly.
          const gapeOpen = Math.min(1, Math.max(0, (pt.diameterMm - 3.5) / 14) + pt.gapeResidualMm / 6);
          const overflow = Math.max(0, (pt.displacedVolumeMl ?? 0) * 0.35 + (fillRatio - 1) * 1.8);
          const pulse = pt.contractionPulse01 * fillRatio * 1.4;
          const rate = Math.max(0, fillRatio * gapeOpen * gravAlign * (1 - 0.72 * r.viscosity) * 1.85 + overflow + pulse) * Math.min(1, r.volumeMl);
          r.leakRateMlPerSec = rate;
          const leaked = Math.min(r.volumeMl, rate * dt);
          if (leaked > 0.0005) {
            r.volumeMl -= leaked;
            r.dripAccum += leaked;
            // Deposit trail at gravity-lowest rim point onto UV fluid map
            this.depositSurfaceFluid({
              point: pt.gravityLowestRimWorld,
              space: 'world',
              radiusMm: 10 + Math.min(10, pt.diameterMm * 0.35),
              wetness: Math.min(1, 0.5 + leaked * 4),
              thickness: Math.min(0.9, 0.35 + leaked * 5),
              profile: {
                id: `leak-${pt.id}`,
                colorHex: r.colorHex,
                opacity: r.opacity,
                viscosity: r.viscosity,
                paletteSlot: r.paletteSlot,
                emissiveHex: r.emissiveHex,
                emissiveStrength: r.emissiveStrength,
              },
            });
            // Spawn hanging/falling 3D droplet when accumulated volume exceeds bead threshold
            if (qualityMode === 'dynamic' && r.dripAccum >= 0.28) {
              r.dripAccum = 0;
              pools.emitDroplet({
                position: pt.gravityLowestRimWorld.clone(),
                velocity: wVec.set(pt.axisWorld.x * 0.04, -0.05, pt.axisWorld.z * 0.04).clone(),
                radiusMm: 1.7 + r.viscosity * 0.9,
                colorHex: r.colorHex,
                opacity: r.opacity,
                viscosity: r.viscosity,
                emissiveHex: r.emissiveHex,
                emissiveStrength: r.emissiveStrength,
                onLand: (landPos, radMm, cHex, opac, visc) => {
                  this.depositSurfaceFluid({
                    point: landPos,
                    space: 'world',
                    radiusMm: radMm * 5,
                    wetness: 0.75,
                    thickness: 0.45,
                    profile: { id: `drip-${pt.id}`, colorHex: cHex, opacity: opac, viscosity: visc, paletteSlot: r.paletteSlot },
                  });
                },
              });
            }
          }
        }
      }

      // 2. Step dynamic 3D strands & droplets
      if (qualityMode === 'dynamic') pools.step(dt, hitTest);

      // 3. Sparse active-texel UV gravity advection & evaporation (throttled ~25 Hz)
      simAccum += dt;
      if (activeSet.size > 0 && simAccum >= 0.04) {
        const simDt = Math.min(0.12, simAccum);
        simAccum = 0;
        activeArr.length = 0;
        for (const id of activeSet) activeArr.push(id);

        // World gravity (0,-1,0) in root-local space
        opts.root.updateMatrixWorld(true);
        invRoot.copy(opts.root.matrixWorld).invert();
        localGrav.set(0, -1, 0).transformDirection(invRoot).normalize();

        const evapWet = Math.exp(-simDt / 48);
        const evapThick = Math.exp(-simDt / 65);
        for (let a = 0; a < activeArr.length; a++) {
          const idx = activeArr[a]!;
          const w0 = wetness[idx]! * evapWet;
          const t0 = thickness[idx]! * evapThick;
          wetness[idx] = w0;
          thickness[idx] = t0;
          if (t0 > 0.05) {
            const tx = idx % res;
            const ty = (idx / res) | 0;
            const lu = Math.min(LUT_RES - 1, Math.floor((tx / res) * LUT_RES));
            const lv = Math.min(LUT_RES - 1, Math.floor((ty / res) * LUT_RES));
            const cell = lut[lv * LUT_RES + lu]!;
            if (cell.valid) {
              // Transform localGrav into bone bind-space if skeleton available
              let gx = localGrav.x,
                gy = localGrav.y,
                gz = localGrav.z;
              const bone = meshRef?.skeleton?.bones?.[cell.boneIdx];
              if (bone) {
                boneInvRot.setFromMatrix4(bone.matrixWorld).transpose();
                wVec.copy(localGrav).applyMatrix3(boneInvRot).normalize();
                gx = wVec.x;
                gy = wVec.y;
                gz = wVec.z;
              }
              const gu = gx * cell.ux + gy * cell.uy + gz * cell.uz;
              const gv = gx * cell.vx + gy * cell.vy + gz * cell.vz;
              const stepU = Math.round(Math.sign(gu) * (Math.abs(gu) > 0.25 ? 1 : 0));
              const stepV = Math.round(Math.sign(gv) * (Math.abs(gv) > 0.25 ? 1 : 0));
              if (stepU !== 0 || stepV !== 0) {
                const nx = Math.max(0, Math.min(res - 1, tx + stepU));
                const ny = Math.max(0, Math.min(res - 1, ty + stepV));
                const nIdx = ny * res + nx;
                if (nIdx !== idx) {
                  // Advect fraction downward based on thickness and inverse viscosity
                  const flow = Math.min(0.42, t0 * 0.48 * simDt * 12);
                  thickness[idx] = Math.max(0, t0 - flow);
                  thickness[nIdx] = Math.min(1, thickness[nIdx]! + flow * 0.94);
                  wetness[nIdx] = Math.max(wetness[nIdx]!, Math.min(1, w0 * 0.96));
                  opacity[nIdx] = Math.max(opacity[nIdx]!, opacity[idx]!);
                  if (thickness[nIdx]! > 0.04) paletteIdx[nIdx] = paletteIdx[idx]!;
                  syncTexelByte(nIdx);
                }
              }
            }
          }
          syncTexelByte(idx);
        }
      }
      if (dirtyTex) {
        texture.needsUpdate = true;
        dirtyTex = false;
      }
    },
    activeTexelCount: () => activeSet.size,
    cleanAll() {
      wetness.fill(0);
      thickness.fill(0);
      opacity.fill(0);
      paletteIdx.fill(0);
      rgba.fill(0);
      activeSet.clear();
      for (const r of reservoirs.values()) {
        r.volumeMl = 0;
        r.leakRateMlPerSec = 0;
        r.dripAccum = 0;
      }
      pools.clear();
      texture.needsUpdate = true;
      dirtyTex = false;
    },
    dispose() {
      this.cleanAll();
      texture.dispose();
      pools.dispose();
    },
  };
}
