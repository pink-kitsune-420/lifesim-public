// Animated surface channels (T-2527): GPU uniforms that scale shader micro-relief (`regionDetail`) and blend dynamic
// colour (`regionTintDyn`) per channel, so attachments animate puckering, flush or pigment without a torso rebuild.
// Channel 0 is reserved: detail channel 0 is constant 1 (static relief), tint channel 0 is "none". Anatomy-neutral.
import * as THREE from 'three';

export const SURFACE_CHANNEL_COUNT = 8;

/** Micro-relief patterns the skin shader draws per pixel (ids are part of the `regionDetail` attribute). */
export type Rig3DSurfaceDetailPattern = 'bumps' | 'radial-folds' | 'ridges' | 'pores';
export const SURFACE_DETAIL_PATTERN_IDS: Readonly<Record<Rig3DSurfaceDetailPattern, number>> = Object.freeze({
  bumps: 1,
  'radial-folds': 2,
  ridges: 3,
  pores: 4,
});
/** `regionDetail.z` packs pattern + 8 × channel. */
export const SURFACE_DETAIL_CODE_STRIDE = 8;

export interface SurfaceChannelUniforms {
  uDetailChannels: { value: number[] };
  uTintChannels: { value: THREE.Vector4[] };
  /** Per-region surface wetness/gloss multiplier (0..1) per channel, mirroring detail channels. */
  uWetnessChannels: { value: number[] };
  /** Relief slots the skin samples (T-2531): 1 = slot A only (Low), 2 = both. A uniform, so presets switch live. */
  uReliefSlots: { value: number };
  /** 1 = two-tap antialiased relief (Ultra). */
  uReliefAA: { value: number };
}

export interface SurfaceChannels {
  readonly uniforms: SurfaceChannelUniforms;
  /** Index for a detail channel id (allocating it); 0 for none/undefined; -1 when all channels are taken. */
  detailIndex(id: string | undefined): number;
  /** Index for a tint channel id (allocating it, with an initial colour); -1 when all channels are taken. */
  tintIndex(id: string | undefined, colorHex?: string): number;
  /** Index for a wetness channel id (allocating it); 0 for none/undefined; -1 when full. */
  wetnessIndex(id: string | undefined): number;
  /** Strength multiplier of a detail channel (0 hides it, 1 = as authored, up to 3). False when unknown/full. */
  setDetail(id: string, value: number): boolean;
  /** Colour and 0..1 strength of a tint channel. False when full. */
  setTint(id: string, colorHex: string | null, strength: number): boolean;
  /** Wetness/gloss (0..1) of a wetness channel. False when unknown/full. */
  setWetness(id: string, value01: number): boolean;
  detailValue(id: string): number | null;
  tintValue(id: string): { color: string; strength: number } | null;
  wetnessValue(id: string): number | null;
}

export function createSurfaceChannelUniforms(): SurfaceChannelUniforms {
  const detail = new Array<number>(SURFACE_CHANNEL_COUNT).fill(1);
  const wetness = new Array<number>(SURFACE_CHANNEL_COUNT).fill(0);
  return {
    uDetailChannels: { value: detail },
    uTintChannels: { value: Array.from({ length: SURFACE_CHANNEL_COUNT }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uWetnessChannels: { value: wetness },
    uReliefSlots: { value: 2 },
    uReliefAA: { value: 0 },
  };
}

export function createSurfaceChannels(uniforms: SurfaceChannelUniforms = createSurfaceChannelUniforms()): SurfaceChannels {
  const detailIds = new Map<string, number>();
  const tintIds = new Map<string, number>();
  const wetnessIds = new Map<string, number>();
  const color = new THREE.Color();
  const alloc = (map: Map<string, number>, id: string) => {
    const have = map.get(id);
    if (have !== undefined) return have;
    if (map.size >= SURFACE_CHANNEL_COUNT - 1) return -1;
    const index = map.size + 1;
    map.set(id, index);
    return index;
  };
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
  return {
    uniforms,
    detailIndex(id) {
      if (!id) return 0;
      return alloc(detailIds, id);
    },
    tintIndex(id, colorHex) {
      if (!id) return 0;
      const fresh = !tintIds.has(id);
      const index = alloc(tintIds, id);
      if (index > 0 && fresh && colorHex) {
        color.set(colorHex);
        uniforms.uTintChannels.value[index]!.set(color.r, color.g, color.b, 0);
      }
      return index;
    },
    wetnessIndex(id) {
      if (!id) return 0;
      return alloc(wetnessIds, id);
    },
    setDetail(id, value) {
      const index = alloc(detailIds, id);
      if (index <= 0) return false;
      uniforms.uDetailChannels.value[index] = clamp(value, 0, 3);
      return true;
    },
    setTint(id, colorHex, strength) {
      const index = alloc(tintIds, id);
      if (index <= 0) return false;
      const v = uniforms.uTintChannels.value[index]!;
      if (colorHex) {
        color.set(colorHex);
        v.x = color.r;
        v.y = color.g;
        v.z = color.b;
      }
      v.w = clamp(strength, 0, 1);
      return true;
    },
    setWetness(id, value01) {
      const index = alloc(wetnessIds, id);
      if (index <= 0) return false;
      uniforms.uWetnessChannels.value[index] = clamp(value01, 0, 1);
      return true;
    },
    detailValue(id) {
      const index = detailIds.get(id);
      return index === undefined ? null : uniforms.uDetailChannels.value[index]!;
    },
    tintValue(id) {
      const index = tintIds.get(id);
      if (index === undefined) return null;
      const v = uniforms.uTintChannels.value[index]!;
      return { color: `#${color.setRGB(v.x, v.y, v.z).getHexString()}`, strength: v.w };
    },
    wetnessValue(id) {
      const index = wetnessIds.get(id);
      return index === undefined ? null : uniforms.uWetnessChannels.value[index]!;
    },
  };
}
