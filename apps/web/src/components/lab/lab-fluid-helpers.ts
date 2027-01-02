// Pure fluid profile definitions & resolvers extracted from AnimationLab.svelte.
import type { FluidProfileSpec } from '../../lib/rig3d/fluid-system';

export interface FluidProfileOption {
  id: string;
  label: string;
  colorHex: string;
  opacity: number;
  viscosity: number;
}

export const LAB_BASE_FLUID_PROFILES: readonly FluidProfileOption[] = [
  { id: 'clear', label: 'Clear Moisture / Saliva', colorHex: '#edf6fb', opacity: 0.16, viscosity: 0.3 },
  { id: 'gloss-gel', label: 'Gloss Gel / Lubricant', colorHex: '#e6f3fa', opacity: 0.24, viscosity: 0.56 },
  { id: 'creamy', label: 'Opaque Emulsion', colorHex: '#f5f2e8', opacity: 0.78, viscosity: 0.62 },
  { id: 'synth-glow', label: 'Bioluminescent Synth', colorHex: '#38e8ff', opacity: 0.68, viscosity: 0.45 },
];

export const LAB_VISCOSITY_PRESETS: Record<string, number> = {
  watery: 0.22,
  lubricant: 0.52,
  thick: 0.78,
  viscous: 0.92,
};

/** Resolve a fluid profile id with an optional viscosity preset override. */
export function resolveLabFluidSpec(id: string, viscosityOverride = 'auto'): FluidProfileSpec {
  const opt = LAB_BASE_FLUID_PROFILES.find((o) => o.id === id) ?? LAB_BASE_FLUID_PROFILES[0]!;
  const viscosity = viscosityOverride !== 'auto' ? (LAB_VISCOSITY_PRESETS[viscosityOverride] ?? opt.viscosity) : opt.viscosity;
  return {
    id: opt.id,
    colorHex: opt.colorHex,
    opacity: opt.opacity,
    viscosity,
    ...(opt.id === 'synth-glow' ? { emissiveHex: opt.colorHex, emissiveStrength: 0.85, paletteSlot: 3 as const } : {}),
  };
}
