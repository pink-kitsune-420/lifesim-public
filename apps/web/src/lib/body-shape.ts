import {
  rigDimensions,
  rigDimensionKeys,
  type RigDimension,
  frameBlendOf,
  profileContour,
  type AnatomyModExtension as Extension,
  type CharacterVisualSpec,
  type RigPalette,
} from '@lifesim/bundled';

export type Fields = Record<string, string | number | boolean>;
export type Look = Partial<CharacterVisualSpec>;
export const frameFor = (frame: string) => (frame === 'feminine' ? '82' : frame === 'masculine' ? '-82' : '0');
export function independentLook<T extends Look>(look: T, pal: RigPalette) {
  return { ...look, frameBlendPct: String(frameBlendOf(pal)) };
}
export function preserveDefaults(exts: Extension[], values: Fields, pal: RigPalette) {
  const result = { ...values };
  for (const ext of exts) {
    if (!ext.preserveShapeDefaults) continue;
    const defaults = ext.preserveShapeDefaults({ ...values }, { chestStyle: pal.chestStyle, pronouns: pal.pronouns });
    for (const field of ext.fields) {
      const v = defaults[field.key];
      if (field.options?.some((o) => o.id === v)) result[ext.id + ':' + field.key] = v!;
    }
  }
  return result;
}

// The searchable panel and quick presets share a single edit path.
export function editFields(exts: Extension[], before: Fields, next: Fields, pal: RigPalette, look: Look) {
  for (const ext of exts) {
    const group = ext.shapeSteps;
    if (!group) continue;
    const prefix = ext.id + ':';
    // Preserve inferred defaults when changing a preset or category. Live
    // numeric edits must never introduce a new structural field mid-drag.
    if (!ext.fields.some((f) => f.kind !== 'slider' && group.fields.includes(f.key) && before[prefix + f.key] !== next[prefix + f.key])) continue;
    const key = prefix + group.key;
    const values = { ...preserveDefaults(exts, before, pal), ...Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== before[k])) };
    const step = group.choices.find((s) => s.id === next[key]);
    if (step && next[key] !== before[key]) {
      for (const field of ext.fields) {
        const value = step.values[field.key];
        if (value !== undefined && group.fields.includes(field.key)) values[prefix + field.key] = value;
      }
      return { values, look: { ...independentLook(look, pal), chestContourPct: String(step.contour) } };
    }
    return { values, look };
  }
  return { values: next, look };
}

const original = {
  frameBlendPct: [-100, 100],
  chestContourPct: [0, 100],
  pectoralPct: [0, 100],
  chestPct: [75, 135],
  shoulderPct: [78, 126],
  waistPct: [72, 135],
  hipPct: [78, 132],
  buildPct: [76, 132],
  bodyFatPct: [0, 100],
  muscleTonePct: [0, 100],
} as const;
export const limits = {
  ...original,
  ...(Object.fromEntries(rigDimensionKeys.map((k) => [k, [rigDimensions[k][1], rigDimensions[k][2]] as const])) as Record<
    RigDimension,
    readonly [number, number]
  >),
  heightPct: [82, 118],
  torsoLenPct: [84, 116],
  legLenPct: [84, 116],
  armPct: [76, 132],
  thighPct: [76, 134],
  headPct: [86, 114],
  jawWidthPct: [80, 120],
  chinLengthPct: [80, 120],
  eyeSizePct: [85, 118],
  ribWidthPct: [-100, 100],
  ribDepthPct: [-100, 100],
  abdominalPct: [0, 100],
  bellySoftnessPct: [0, 100],
} as const;
type Axis = keyof typeof limits;
export const trackLabels: Record<Axis, string> = {
  ...(Object.fromEntries(rigDimensionKeys.map((k) => [k, rigDimensions[k][0]])) as Record<RigDimension, string>),
  frameBlendPct: 'Frame blend',
  chestContourPct: 'Chest contour',
  pectoralPct: 'Pectoral definition',
  chestPct: 'Chest size',
  shoulderPct: 'Shoulders',
  waistPct: 'Waist',
  hipPct: 'Hips',
  buildPct: 'Build',
  bodyFatPct: 'Body fat',
  muscleTonePct: 'Muscle tone',
  heightPct: 'Height',
  torsoLenPct: 'Torso length',
  legLenPct: 'Leg length',
  armPct: 'Arms',
  thighPct: 'Thighs',
  headPct: 'Head',
  jawWidthPct: 'Jaw width',
  chinLengthPct: 'Chin length',
  eyeSizePct: 'Eye size',
  ribWidthPct: 'Rib cage width',
  ribDepthPct: 'Rib cage depth',
  abdominalPct: 'Abdominal definition',
  bellySoftnessPct: 'Abdominal softness',
};
export function timelineFields(exts: Extension[]) {
  return exts.flatMap((ext) =>
    ext.fields
      .filter((f) => f.kind !== 'text' && (f.progression || ext.shapeSteps?.fields.includes(f.key)))
      .map((field) => ({ name: ext.id + ':' + field.key, field, owner: ext })),
  );
}
import { curves, defaultPlayback, progress, type Playback } from './studio/timeline';
export { curves, defaultPlayback, progress, advancePosition, type Curve, type Playback } from './studio/timeline';
const axes = Object.keys(limits) as Axis[];
export interface Milestone {
  label: string;
  shape: Record<keyof typeof original, number> & Partial<Record<Axis, number>>;
  fields: Fields;
}

export function captureShape(label: string, pal: RigPalette, exts: Extension[], values: Fields, look: Look): Milestone {
  const pct = (n?: number) => Math.round(100 * (n ?? 1));
  const fields: Fields = {};
  for (const { name, field, owner } of timelineFields(exts)) {
    const group = owner.shapeSteps;
    const selected = group && (values[owner.id + ':' + group.key] ?? values[group.key]);
    const implied = group?.choices.find((s) => s.id === selected)?.values[field.key];
    const v = values[name] ?? values[field.key] ?? implied ?? (field.kind === 'slider' && !field.bodyMorph ? field.defaultValue : undefined);
    if (field.kind === 'slider' && typeof v === 'number' && Number.isFinite(v)) fields[name] = v;
    else if (field.kind === 'toggle' && typeof v === 'boolean') fields[name] = v;
    else if (typeof v === 'string' && field.options?.some((o) => o.id === v)) fields[name] = v;
  }
  return {
    label,
    fields,
    shape: {
      ...Object.fromEntries(rigDimensionKeys.map((k) => [k, pal[k] ?? rigDimensions[k][3]])),
      frameBlendPct: frameBlendOf(pal),
      chestContourPct: pal.chestContourPct ?? profileContour(pal.chestStyle),
      pectoralPct: pal.pectoralPct ?? 0,
      chestPct: pct(pal.chestScale),
      shoulderPct: Number(look.shoulderPct ?? pct(pal.shoulderScale)),
      heightPct: pct(pal.heightScale),
      torsoLenPct: pct(pal.torsoLenScale),
      legLenPct: pct(pal.legLenScale),
      armPct: pct(pal.armScale),
      thighPct: pct(pal.thighScale),
      headPct: pct(pal.headScale),
      jawWidthPct: pct(pal.jawWidthScale),
      chinLengthPct: pct(pal.chinLengthScale),
      eyeSizePct: pal.eyeSizePct ?? 100,
      ribWidthPct: pal.ribWidthPct ?? 0,
      ribDepthPct: pal.ribDepthPct ?? 0,
      abdominalPct: pal.abdominalPct ?? 0,
      bellySoftnessPct: pal.bellySoftnessPct ?? 0,
      waistPct: pct(pal.waistScale),
      hipPct: pct(pal.hipScale),
      buildPct: pct(pal.buildScale),
      bodyFatPct: Number(look.bodyFatPct ?? pal.bodyFatPct ?? 24),
      muscleTonePct: pal.muscleTonePct ?? 42,
    },
  };
}

export function shapeAt(points: Milestone[], position: number, exts: Extension[], values: Fields, pal: RigPalette, tracks: Playback['tracks'] = {}) {
  if (!points.length || !Number.isFinite(position)) throw Error('Choose a saved look.');
  const at = Math.max(0, Math.min(points.length - 1, position));
  const left = points[Math.floor(at)]!,
    right = points[Math.ceil(at)]!,
    t = at - Math.floor(at);
  const mix = (k: string, a: number, b: number) => Math.round(a + (b - a) * progress(t, tracks[k]));
  const look: Look = {};
  for (const k of axes) {
    if (tracks[k] === 'off') continue;
    const a = left.shape[k],
      b = right.shape[k];
    // Old files have no newer axes. Never guess the user's dimensions.
    if (a !== undefined && b !== undefined) look[k] = String(mix(k, a, b));
  }
  const custom = preserveDefaults(exts, values, pal);
  for (const { name, field } of timelineFields(exts)) {
    if (tracks[name] === 'off') continue;
    const a = left.fields[name],
      b = right.fields[name];
    const v = typeof a === 'number' && typeof b === 'number' ? mix(name, a, b) : progress(t, tracks[name]) < 0.5 ? a : b;
    if (v === undefined) {
      if (field.progression && !(name in left.fields || name in right.fields)) continue;
      delete custom[name];
      delete custom[field.key];
    } else custom[name] = v;
  }
  return { look, values: custom };
}

export function readProgression(data: unknown, exts: Extension[]) {
  const d = data as { version: number; points: Milestone[]; playback?: Playback };
  const bad = (): never => {
    throw Error('Choose a compatible timeline and enable the same body mods.');
  };
  if (![1, 2].includes(d?.version) || !Array.isArray(d.points) || !d.points.length || d.points.length > 32) return bad();
  const fieldsByName = new Map(timelineFields(exts).map(({ name, field }) => [name, field]));
  const playback = defaultPlayback();
  if (d.version === 2) {
    const p = d.playback;
    if (
      !p ||
      !Number.isFinite(p.seconds) ||
      p.seconds < 0.5 ||
      p.seconds > 60 ||
      typeof p.loop !== 'boolean' ||
      !p.tracks ||
      typeof p.tracks !== 'object' ||
      Array.isArray(p.tracks)
    )
      return bad();
    playback.seconds = p.seconds;
    playback.loop = p.loop;
    for (const [k, c] of Object.entries(p.tracks)) {
      if (!(Object.hasOwn(limits, k) || fieldsByName.has(k)) || typeof c !== 'string' || !Object.hasOwn(curves, c)) return bad();
      playback.tracks[k] = c;
    }
  }
  const points = d.points.map((p) => {
    if (typeof p?.label !== 'string' || p.label.length > 48 || !p.shape || !p.fields || typeof p.fields !== 'object' || Array.isArray(p.fields))
      return bad();
    const shape = {} as Milestone['shape'];
    for (const k of axes) {
      const v = p.shape[k];
      if (v === undefined && !Object.hasOwn(original, k)) continue;
      if (typeof v !== 'number' || !Number.isFinite(v) || v < limits[k][0] || v > limits[k][1]) return bad();
      shape[k] = v;
    }
    const fields: Fields = {};
    for (const [name, v] of Object.entries(p.fields)) {
      const f = fieldsByName.get(name);
      if (!f) return bad();
      if (
        f.kind === 'slider'
          ? typeof v !== 'number' || !Number.isFinite(v) || v < (f.min ?? 0) || v > (f.max ?? 100)
          : f.kind === 'toggle'
            ? typeof v !== 'boolean'
            : !f.options?.some((o) => o.id === v)
      )
        return bad();
      fields[name] = v;
    }
    return { label: p.label, shape, fields };
  });
  return { points, playback };
}

export function readTimeline(data: unknown, exts: Extension[]) {
  return readProgression(data, exts).points;
}
