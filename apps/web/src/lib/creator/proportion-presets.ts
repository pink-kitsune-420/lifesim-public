// Pure, rune-free unified body proportion presets & alternate rig helpers shared across 3D and 2D previews/exports.
import type { RigPalette } from '@lifesim/bundled';

export type ProportionPresetId = 'anime-standard' | 'realistic' | 'chibi-rounded' | 'chibi-compact' | 'heroic-tall' | 'custom';

export interface ProportionConfig {
  preset: ProportionPresetId;
  headScale: number;
  heightScale: number;
  limbRatio: number;
}

export interface ProportionPresetMeta {
  id: ProportionPresetId;
  label: string;
  headScale: number;
  heightScale: number;
  limbRatio: number;
  chibiMode: boolean;
}

export const PROPORTION_PRESETS: readonly ProportionPresetMeta[] = [
  { id: 'anime-standard', label: 'Standard Anime', headScale: 1.0, heightScale: 1.0, limbRatio: 1.0, chibiMode: false },
  { id: 'realistic', label: 'Realistic / Editorial', headScale: 0.9, heightScale: 1.04, limbRatio: 1.03, chibiMode: false },
  { id: 'chibi-rounded', label: 'Chibi · Rounded', headScale: 1.38, heightScale: 0.72, limbRatio: 0.82, chibiMode: true },
  { id: 'chibi-compact', label: 'Chibi · Compact', headScale: 1.48, heightScale: 0.66, limbRatio: 0.76, chibiMode: true },
  { id: 'heroic-tall', label: 'Stylized / Tall', headScale: 0.93, heightScale: 1.12, limbRatio: 1.08, chibiMode: false },
  { id: 'custom', label: 'Custom Sliders', headScale: 1.0, heightScale: 1.0, limbRatio: 1.0, chibiMode: false },
];

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export function defaultProportionConfig(): ProportionConfig {
  return { preset: 'anime-standard', headScale: 1.0, heightScale: 1.0, limbRatio: 1.0 };
}

export function presetDefaults(id: ProportionPresetId): ProportionConfig {
  const found = PROPORTION_PRESETS.find((p) => p.id === id) ?? PROPORTION_PRESETS[0]!;
  return {
    preset: found.id,
    headScale: found.headScale,
    heightScale: found.heightScale,
    limbRatio: found.limbRatio,
  };
}

export function isChibiProportion(cfg: ProportionConfig): boolean {
  if (cfg.preset === 'chibi-rounded' || cfg.preset === 'chibi-compact') return true;
  if (cfg.preset === 'custom') return cfg.headScale >= 1.3 && cfg.heightScale <= 0.78;
  return false;
}

/** Maps a unified proportion config to LifeSim's real chibi preset id ('rounded' | 'compact'), or null for standard proportions. */
export function chibiPresetIdForProportion(cfg: ProportionConfig): 'rounded' | 'compact' | null {
  if (cfg.preset === 'chibi-compact') return 'compact';
  if (cfg.preset === 'chibi-rounded' || isChibiProportion(cfg)) return 'rounded';
  return null;
}

export function normalizeProportionConfig(raw: unknown): ProportionConfig {
  if (!raw || typeof raw !== 'object') return defaultProportionConfig();
  const o = raw as Partial<ProportionConfig>;
  const validIds = new Set<string>(PROPORTION_PRESETS.map((p) => p.id));
  const preset: ProportionPresetId = typeof o.preset === 'string' && validIds.has(o.preset) ? (o.preset as ProportionPresetId) : 'anime-standard';
  const base = presetDefaults(preset);
  return {
    preset,
    headScale: typeof o.headScale === 'number' && Number.isFinite(o.headScale) ? clamp(o.headScale, 0.75, 1.75) : base.headScale,
    heightScale: typeof o.heightScale === 'number' && Number.isFinite(o.heightScale) ? clamp(o.heightScale, 0.55, 1.35) : base.heightScale,
    limbRatio: typeof o.limbRatio === 'number' && Number.isFinite(o.limbRatio) ? clamp(o.limbRatio, 0.65, 1.3) : base.limbRatio,
  };
}

/** Applies unified body proportion preset/sliders cleanly to a RigPalette so 3D and 2D rigs match. */
export function applyProportionToPalette(palette: RigPalette, cfg: ProportionConfig): RigPalette {
  const hs = clamp(cfg.headScale, 0.75, 1.75);
  const ht = clamp(cfg.heightScale, 0.55, 1.35);
  const lr = clamp(cfg.limbRatio, 0.65, 1.3);
  return {
    ...palette,
    headScale: clamp((palette.headScale ?? 1) * hs, 0.75, 1.85),
    heightScale: clamp((palette.heightScale ?? 1) * ht, 0.55, 1.45),
    armScale: clamp((palette.armScale ?? 1) * lr, 0.65, 1.35),
    legLenScale: clamp((palette.legLenScale ?? 1) * lr, 0.65, 1.35),
  };
}

/** Human-readable proportion summary pill text shared across Creator Hub previews & cards. */
export function formatProportionSummary(cfg: ProportionConfig): string {
  const norm = normalizeProportionConfig(cfg);
  const meta = PROPORTION_PRESETS.find((p) => p.id === norm.preset) ?? PROPORTION_PRESETS[0]!;
  return `${meta.label} · Head ${norm.headScale.toFixed(2)}× · Height ${norm.heightScale.toFixed(2)}× · Limbs ${norm.limbRatio.toFixed(2)}×`;
}

/** Safely read normalized proportion settings from a passport or Creator Hub record payload. */
export function proportionFromPassportMeta(raw: unknown): ProportionConfig {
  if (!raw || typeof raw !== 'object') return defaultProportionConfig();
  const obj = raw as { proportion?: unknown; creatorMeta?: { proportion?: unknown } };
  return normalizeProportionConfig(obj.creatorMeta?.proportion ?? obj.proportion);
}

/** Non-destructively attach normalized proportion metadata onto an exported passport/card object. */
export function attachProportionToPassport<T extends Record<string, unknown>>(card: T, cfg: ProportionConfig): T & { proportion: ProportionConfig } {
  return {
    ...card,
    proportion: normalizeProportionConfig(cfg),
  };
}
