import type { CharacterVisualSpec } from './procedural-art';

export type ToothCondition = 'healthy' | 'chipped' | 'cracked' | 'filled' | 'crowned' | 'gold-crown' | 'missing' | 'implant';
export type DentalAlignment = 'natural' | 'straight' | 'slight-gap' | 'subtle-crowding' | 'prominent-canines';
export type EnamelCareId = 'bright' | 'natural' | 'warm-ivory' | 'stained';
export type OrthodonticStyle = 'none' | 'metal-braces' | 'ceramic-braces' | 'clear-aligner';
export type ToothKind = 'incisor-central' | 'incisor-lateral' | 'canine' | 'premolar' | 'molar' | 'wisdom';

export interface ToothOverride {
  condition?: ToothCondition;
  shadeOffset?: number;
}

export interface DentalProfile {
  alignment: DentalAlignment;
  enamelCare: EnamelCareId;
  orthodontics: OrthodonticStyle;
  teeth?: Record<number, ToothOverride>;
}

export interface DentalContextInput {
  actorId?: string;
  age?: number;
  hygienePct?: number;
  hydrationPct?: number;
  vitCPct?: number;
  caffeinated?: boolean;
  hasToothache?: boolean;
}

export interface ResolvedTooth {
  number: number;
  arch: 'upper' | 'lower';
  /** Slot index 0..13 from anatomical right (-X) to anatomical left (+X); -1 for non-rendered wisdom teeth. */
  slotIndex: number;
  kind: ToothKind;
  label: string;
  condition: ToothCondition;
  /** Subtle normalized shade warmth/darkness offset (-0.25..+0.45). */
  shade: number;
  /** Subtle labial rotation in degrees for natural/crowded variation. */
  rotDeg: number;
  /** Subtle lateral gap offset in millimeters. */
  gapMm: number;
  /** True when linked to active dental ailment or localized sensitivity. */
  sensitive?: boolean;
}

export interface ResolvedDentalChart {
  profile: DentalProfile;
  teeth: ResolvedTooth[];
  /** 0..1 overall enamel brightness (higher = brighter ivory/porcelain). */
  enamelBrightness: number;
  /** 0..1 overall warm/yellow ivory undertone. */
  enamelWarmth: number;
  /** 0..1 gingival health/hydration vitality. */
  gumVitality: number;
  intactCount: number;
  missingCount: number;
  chippedCount: number;
}

/** 14 visible upper crowns ordered anatomical right (-X) to left (+X): Universal #2..#15. */
export const VISIBLE_UPPER_TEETH: readonly number[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

/** 14 visible lower crowns ordered anatomical right (-X) to left (+X): Universal #31..#18. */
export const VISIBLE_LOWER_TEETH: readonly number[] = [31, 30, 29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18];

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function stableHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function toothKind(num: number): ToothKind {
  switch (num) {
    case 8:
    case 9:
    case 24:
    case 25:
      return 'incisor-central';
    case 7:
    case 10:
    case 23:
    case 26:
      return 'incisor-lateral';
    case 6:
    case 11:
    case 22:
    case 27:
      return 'canine';
    case 4:
    case 5:
    case 12:
    case 13:
    case 20:
    case 21:
    case 28:
    case 29:
      return 'premolar';
    case 1:
    case 16:
    case 17:
    case 32:
      return 'wisdom';
    default:
      return 'molar';
  }
}

export function toothLabel(num: number): string {
  const arch = num <= 16 ? 'Upper' : 'Lower';
  const side = (num >= 1 && num <= 8) || (num >= 25 && num <= 32) ? 'Right' : 'Left';
  const kind = toothKind(num);
  const name =
    kind === 'incisor-central'
      ? 'Central Incisor'
      : kind === 'incisor-lateral'
        ? 'Lateral Incisor'
        : kind === 'canine'
          ? 'Canine'
          : kind === 'premolar'
            ? 'Premolar'
            : kind === 'wisdom'
              ? 'Wisdom Tooth'
              : 'Molar';
  return `${arch} ${side} ${name} (#${num})`;
}

const VALID_CONDITIONS = new Set<ToothCondition>(['healthy', 'chipped', 'cracked', 'filled', 'crowned', 'gold-crown', 'missing', 'implant']);
const VALID_ALIGNMENTS = new Set<DentalAlignment>(['natural', 'straight', 'slight-gap', 'subtle-crowding', 'prominent-canines']);
const VALID_ENAMEL = new Set<EnamelCareId>(['bright', 'natural', 'warm-ivory', 'stained']);
const VALID_ORTHO = new Set<OrthodonticStyle>(['none', 'metal-braces', 'ceramic-braces', 'clear-aligner']);

/** Parse compact `"8:chipped,14:gold-crown"` (or legacy record) into `{ [toothNumber]: ToothCondition }`. */
export function parseDentalTeethMap(raw?: string | Record<string, ToothCondition>): Record<number, ToothCondition> {
  const out: Record<number, ToothCondition> = {};
  if (!raw) return out;
  if (typeof raw === 'string') {
    for (const token of raw.split(',')) {
      const [k, cond] = token.trim().split(':');
      const num = Number(k);
      if (Number.isInteger(num) && num >= 1 && num <= 32 && VALID_CONDITIONS.has(cond as ToothCondition) && cond !== 'healthy') {
        out[num] = cond as ToothCondition;
      }
    }
    return out;
  }
  for (const [k, cond] of Object.entries(raw)) {
    const num = Number(k);
    if (Number.isInteger(num) && num >= 1 && num <= 32 && VALID_CONDITIONS.has(cond as ToothCondition) && cond !== 'healthy') {
      out[num] = cond as ToothCondition;
    }
  }
  return out;
}

/** Serialize non-healthy tooth overrides into a compact string for `CharacterVisualSpec.dentalTeeth`. */
export function serializeDentalTeethMap(map: Record<number, ToothCondition>): string | undefined {
  const entries = Object.entries(map)
    .map(([k, v]) => [Number(k), v] as const)
    .filter(([n, v]) => Number.isInteger(n) && n >= 1 && n <= 32 && VALID_CONDITIONS.has(v) && v !== 'healthy')
    .sort((a, b) => a[0] - b[0])
    .map(([n, v]) => `${n}:${v}`);
  return entries.length ? entries.join(',') : undefined;
}

export function resolveDentalChart(spec: Partial<CharacterVisualSpec> = {}, ctx: DentalContextInput = {}): ResolvedDentalChart {
  const alignment: DentalAlignment = VALID_ALIGNMENTS.has(spec.dentalAlignment as DentalAlignment)
    ? (spec.dentalAlignment as DentalAlignment)
    : 'natural';
  const enamelCare: EnamelCareId = VALID_ENAMEL.has(spec.enamelCare as EnamelCareId) ? (spec.enamelCare as EnamelCareId) : 'natural';
  const orthodontics: OrthodonticStyle = VALID_ORTHO.has(spec.orthodontics as OrthodonticStyle) ? (spec.orthodontics as OrthodonticStyle) : 'none';

  const overrides: Record<number, ToothOverride> = {};
  for (const [num, cond] of Object.entries(parseDentalTeethMap(spec.dentalTeeth as string | Record<string, ToothCondition> | undefined))) {
    overrides[Number(num)] = { condition: cond };
  }

  const age = ctx.age ?? 26;
  const hygiene = clamp(ctx.hygienePct ?? 80, 0, 100);
  const hydration = clamp(ctx.hydrationPct ?? 78, 0, 100);
  const vitC = clamp(ctx.vitCPct ?? 70, 0, 100);

  const baseBright = enamelCare === 'bright' ? 0.94 : enamelCare === 'warm-ivory' ? 0.78 : enamelCare === 'stained' ? 0.68 : 0.86;
  const baseWarm = enamelCare === 'bright' ? 0.14 : enamelCare === 'warm-ivory' ? 0.36 : enamelCare === 'stained' ? 0.52 : 0.24;

  const ageWarm = clamp((age - 30) / 55, 0, 0.22);
  const hygieneBrightDelta = ((hygiene - 75) / 100) * 0.08;
  const caffeineWarm = ctx.caffeinated ? 0.045 : 0;
  const enamelBrightness = clamp(baseBright + hygieneBrightDelta - ageWarm * 0.28, 0.55, 0.98);
  const enamelWarmth = clamp(baseWarm + ageWarm + caffeineWarm - hygieneBrightDelta * 0.6, 0.08, 0.72);
  const gumVitality = clamp(
    0.62 + (hygiene / 100) * 0.18 + (hydration / 100) * 0.12 + (vitC / 100) * 0.12 - (ctx.hasToothache ? 0.14 : 0),
    0.35,
    1.0,
  );

  const actorKey = ctx.actorId ?? 'player';
  const teeth: ResolvedTooth[] = [];
  let intactCount = 0;
  let missingCount = 0;
  let chippedCount = 0;

  for (let num = 1; num <= 32; num++) {
    const arch: 'upper' | 'lower' = num <= 16 ? 'upper' : 'lower';
    const slotIndex = arch === 'upper' ? VISIBLE_UPPER_TEETH.indexOf(num) : VISIBLE_LOWER_TEETH.indexOf(num);
    const kind = toothKind(num);
    const seed = stableHash(`${actorKey}|tooth|${num}`);
    const jitter = ((seed % 200) / 199) * 2 - 1; // -1..+1

    const ov = overrides[num];
    const condition: ToothCondition = ov?.condition ?? 'healthy';
    if (condition === 'missing') missingCount++;
    else intactCount++;
    if (condition === 'chipped' || condition === 'cracked') chippedCount++;

    // Natural canines are slightly warmer/denser ivory; molars sit deeper in mouth shadow
    let shade = kind === 'canine' ? 0.06 : kind === 'molar' ? 0.05 : 0;
    shade += jitter * 0.025 + (ov?.shadeOffset ?? 0);
    if (condition === 'crowned' || condition === 'implant') shade -= 0.14;
    else if (condition === 'filled') shade += 0.08;

    let rotDeg = 0;
    if (alignment === 'natural') {
      rotDeg = jitter * (kind === 'incisor-lateral' || kind === 'canine' ? 2.2 : 1.1);
    } else if (alignment === 'subtle-crowding') {
      const crowdSign = num % 2 === 0 ? 1 : -1;
      rotDeg = crowdSign * (kind === 'incisor-lateral' || kind === 'incisor-central' ? 4.4 : 2.6) + jitter * 1.4;
    } else if (alignment === 'prominent-canines' && kind === 'canine') {
      rotDeg = (num === 6 || num === 27 ? -1 : 1) * 3.2;
    }

    let gapMm = 0;
    if (alignment === 'slight-gap') {
      if (num === 8) gapMm = -0.75;
      else if (num === 9) gapMm = 0.75;
    }

    const sensitive = !!ctx.hasToothache && (num === 14 || num === 19);

    teeth.push({
      number: num,
      arch,
      slotIndex,
      kind,
      label: toothLabel(num),
      condition,
      shade: clamp(shade, -0.25, 0.45),
      rotDeg,
      gapMm,
      ...(sensitive ? { sensitive: true } : {}),
    });
  }

  return {
    profile: {
      alignment,
      enamelCare,
      orthodontics,
      ...(Object.keys(overrides).length ? { teeth: overrides } : {}),
    },
    teeth,
    enamelBrightness,
    enamelWarmth,
    gumVitality,
    intactCount,
    missingCount,
    chippedCount,
  };
}

/** Concise descriptor for visual-bible / AI image continuity prompts (empty for unremarkable default). */
export function describeDentalSummary(chart: ResolvedDentalChart): string {
  const notes: string[] = [];
  const { orthodontics, alignment } = chart.profile;
  if (orthodontics === 'metal-braces') notes.push('wearing metal dental braces');
  else if (orthodontics === 'ceramic-braces') notes.push('wearing ceramic braces');
  else if (orthodontics === 'clear-aligner') notes.push('wearing clear dental aligners');

  if (alignment === 'slight-gap') notes.push('slight gap between front teeth');
  else if (alignment === 'prominent-canines') notes.push('prominent pointed canines');

  const frontChipped = chart.teeth.some((t) => (t.number === 8 || t.number === 9) && (t.condition === 'chipped' || t.condition === 'cracked'));
  if (frontChipped) notes.push('chipped front tooth');
  else if (chart.chippedCount > 0) notes.push('chipped tooth');

  if (chart.teeth.some((t) => t.condition === 'gold-crown')) notes.push('gold tooth crown');
  const visibleMissing = chart.teeth.filter((t) => t.slotIndex >= 0 && t.condition === 'missing').length;
  if (visibleMissing > 0) notes.push(visibleMissing === 1 ? 'missing tooth gap' : 'missing teeth');

  return notes.join(', ');
}
