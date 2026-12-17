import type { RepairPlan } from '@lifesim/mod-core-life';
// Each mark fits an existing 48-character visualLook value. Keep slots stable
// so adding or removing one mark never restarts another mark's healing clock.
export const markSlots = ['skinMark1', 'skinMark2', 'skinMark3', 'skinMark4', 'skinMark5', 'skinMark6', 'skinMark7', 'skinMark8'] as const;
export type MarkSlot = (typeof markSlots)[number];
export type SkinLook = Partial<Record<MarkSlot, string>>;
export const markKinds = ['tattoo', 'scar', 'cut', 'laceration', 'puncture', 'piercing'] as const;
// Preserve the six original IDs, including for clients enumerating injury kinds.
export const conditionKinds = ['bruise', 'acne', 'eczema', 'infection', 'scuff', 'clouding'] as const;
export const pigmentKinds = ['freckles', 'mole', 'birthmark'] as const;
export const allMarkKinds = [...markKinds, ...conditionKinds, ...pigmentKinds, 'adhesive', 'gauze'] as const;
export function permanentMark(kind: SkinMark['kind']) {
  return kind === 'adhesive' || kind === 'gauze' || kind === 'tattoo' || kind === 'scar' || pigmentKinds.some((k) => k === kind);
}
export type SkinAnchor = { face: number; b: number; c: number } & ({ part: 'head' | 'torso' | 'plate' } | { part: 'extension'; host: number });
export type SkinPoint = { anchor?: SkinAnchor; point: [number, number, number]; normal: [number, number, number] };
export type SkinMark = SkinPoint & {
  kind: (typeof allMarkKinds)[number];
  /** Resolved per actor at render time, never serialized with the mark. */
  repair?: RepairPlan;
  color: string;
  size: number;
  angle: number;
  days: number;
  maintainedDays?: number;
};
export function encodeMark(m: SkinMark): string {
  // Existing IDs are one digit. A retired channel uses a two-character
  // base-36 ID (a0..ua), so even the largest anchored mark fits 48 bytes.
  const id =
    m.kind === 'puncture' && m.maintainedDays !== undefined
      ? (360 + Math.min(730, Math.max(0, Math.floor(m.maintainedDays)))).toString(36)
      : allMarkKinds.indexOf(m.kind).toString(36);
  const values = [...m.point.map((x) => Math.round(x * 10000)), ...m.normal.map((x) => Math.round(x * 100)), m.size, m.angle, m.days];
  if (m.anchor) {
    // Pack each signed coordinate with the corresponding normal component.
    // This keeps a fallback position and two barycentric weights in 48 chars.
    // Generated surfaces are refitted from their triangle. Store the
    // fallback in millimetres to make room for a stable two-digit host.
    const extension = m.anchor.part === 'extension';
    const xyz = values.slice(0, 3).map((v, i) => {
      const coordinate = extension ? Math.round(v / 10) + 4000 : v + 40000;
      return (coordinate * 201 + values[i + 3]! + 100).toString(36);
    });
    const { part, face, b, c } = m.anchor;
    const u = Math.round(b * 1023);
    const v = Math.min(1023 - u, Math.round(c * 1023));
    const prefix =
      m.anchor.part === 'extension' ? '^' + m.anchor.host.toString(36).padStart(2, '0') : part === 'head' ? '@' : part === 'plate' ? '~' : '!';
    xyz[0] = prefix + xyz[0];
    return [id, m.color.slice(1), ...xyz, ...[face, u, v, m.size, m.angle, m.days].map((x) => x.toString(36))].join('.');
  }
  return [id, m.color.slice(1), ...values.map((x) => x.toString(36))].join('.');
}
export function decodeMark(input: unknown): SkinMark | undefined {
  if (typeof input !== 'string' || input.length > 48) return;
  const [tag, hex, ...fields] = input.split('.');
  const maintainedDays = /^[a-u][0-9a-z]$/.test(tag!) ? parseInt(tag!, 36) - 360 : undefined;
  if (maintainedDays !== undefined && maintainedDays > 730) return;
  const id = maintainedDays !== undefined ? String(markKinds.indexOf('puncture')) : tag;
  let anchor: SkinAnchor | undefined;
  const extension = fields[0]?.startsWith('^');
  if (extension || fields[0]?.startsWith('~') || fields[0]?.startsWith('!') || fields[0]?.startsWith('@')) {
    const part = fields[0]![0] === '@' ? 'head' : fields[0]![0] === '~' ? 'plate' : 'torso';
    const host = extension ? fields[0]!.slice(1, 3) : '';
    if (extension && (!/^[a-z0-9]{2}$/.test(host) || host === '00')) return;
    fields[0] = fields[0]!.slice(extension ? 3 : 1);
    if (fields.length !== 9 || fields.some((f) => !/^[a-z0-9]{1,5}$/.test(f))) return;
    const [face, b, c] = fields.slice(3, 6).map((x) => parseInt(x, 36)) as [number, number, number];
    if (face >= 65536 || b + c > 1023) return;
    const location = { face, b: b / 1023, c: c / 1023 };
    anchor = extension ? { part: 'extension', host: parseInt(host, 36), ...location } : { part, ...location };
    for (let i = 0; i < 3; i++) {
      const packed = parseInt(fields[i]!, 36);
      const coordinate = Math.floor(packed / 201);
      fields[i] = (extension ? (coordinate - 4000) * 10 : coordinate - 40000).toString(36);
      fields[i + 3] = ((packed % 201) - 100).toString(36);
    }
  }
  if (
    !/^[0-9a-g]$/.test(id!) ||
    !/^[a-f0-9]{6}$/i.test(hex!) ||
    fields.length !== 9 ||
    fields.some((f) => !/^-[a-z0-9]{1,4}$|^[a-z0-9]{1,4}$/.test(f))
  )
    return;
  const v = fields.map((f) => parseInt(f, 36));
  const size = v[6]!,
    angle = v[7]!,
    days = v[8]!;
  const normal: [number, number, number] = [v[3]! / 100, v[4]! / 100, v[5]! / 100];
  if (
    v.slice(0, 3).some((x) => Math.abs(x) > 40000) ||
    Math.abs(Math.hypot(...normal) - 1) > 0.02 ||
    size < 2 ||
    size > 120 ||
    angle < 0 ||
    angle > 359 ||
    days < 0 ||
    days > 730
  )
    return;
  return {
    ...(anchor ? { anchor } : {}),
    ...(maintainedDays === undefined ? {} : { maintainedDays }),
    kind: allMarkKinds[parseInt(id!, 36)]!,
    color: '#' + hex,
    point: [v[0]! / 10000, v[1]! / 10000, v[2]! / 10000],
    normal,
    size,
    angle,
    days,
  };
}
export function savedMarks(look?: Record<string, unknown>): SkinLook {
  const result: SkinLook = {};
  for (const slot of markSlots) if (decodeMark(look?.[slot])) result[slot] = look![slot] as string;
  return result;
}
export function visibleMarks(look: SkinLook, now = 0, starts: unknown = {}): SkinMark[] {
  const marks: SkinMark[] = [];
  for (const slot of markSlots) {
    const mark = decodeMark(look[slot]);
    if (!mark) continue;
    const start = starts && typeof starts === 'object' ? (starts as Record<string, unknown>)[slot] : 0;
    if (!permanentMark(mark.kind)) mark.days += Math.max(0, now - (typeof start === 'number' && Number.isFinite(start) ? start : 0)) / 1440;
    marks.push(mark);
  }
  return marks;
}
const smooth = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};
// Visual timing for a game. The resolved surface, including overrides,
// determines whether the mark can close without a repair.
export function surfaceResponse(medium: string, plan?: RepairPlan) {
  if (medium === 'translucent-gel') return 'gel';
  if (medium === 'silicone' || medium === 'satin-polymer') return 'polymer';
  if (['synth-metal', 'ceramic', 'carbon', 'titanium', 'steel', 'bronze', 'gold'].includes(medium)) return 'rigid';
  if (plan?.tissue === 'gel') return 'gel';
  if (plan?.tissue === 'mechanical' || plan?.tissue === 'inert') return 'polymer';
  return 'living';
}

type Response = ReturnType<typeof surfaceResponse>;
export function acceptsMark(kind: SkinMark['kind'], medium: string, plan?: RepairPlan) {
  const response = surfaceResponse(medium, plan);
  switch (kind) {
    case 'scuff':
      return response === 'rigid' || response === 'polymer';
    case 'clouding':
      return response === 'gel';
    case 'infection':
      return response === 'living';
    case 'bruise':
      return response === 'living' && (plan?.vascular ?? true) && medium !== 'chitin';
    case 'freckles':
    case 'birthmark':
    case 'mole':
    case 'acne':
    case 'eczema':
      return response === 'living' && (!plan || plan.tissue === 'living') && (medium === 'skin' || medium === 'fur');
    default:
      return true;
  }
}

type Phase = { opening: number; redness: number; pigment: number };
export function healing(m: SkinMark, response: Response = surfaceResponse('skin', m.repair), medium = 'skin'): Phase {
  const plan = m.repair;
  const hard = response === 'rigid' || response === 'polymer';
  const gel = response === 'gel';
  const speed = hard ? (plan?.selfRepair ? 1 : 0) : gel && plan?.tissue === 'gel' ? plan.rate / 4 : (plan?.rate ?? 1);
  const days = m.days * speed;
  if (m.kind === 'adhesive' || m.kind === 'gauze') return { opening: 0, redness: 0, pigment: 1 };
  if (pigmentKinds.some((k) => k === m.kind))
    return { opening: 0, redness: 0, pigment: response === 'living' && acceptsMark(m.kind, medium, plan) ? 1 : 0 };
  if (conditionKinds.some((k) => k === m.kind)) {
    // Closed-surface effects. A persistent patch has a residual level after a flare.
    // These are art controls, with no random onset, diagnoses or stat effects.
    const clear = { opening: 0, redness: 0, pigment: 0 };
    if (!acceptsMark(m.kind, hard ? 'steel' : gel ? 'translucent-gel' : medium, plan)) return clear;
    const fade = (start: number, end: number) => 1 - smooth((days - start) / (end - start));
    switch (m.kind) {
      case 'bruise':
        return { ...clear, redness: smooth(days / 10), pigment: fade(2, 16) };
      case 'acne':
        return { ...clear, redness: fade(1, 7), pigment: fade(3, 12) };
      case 'eczema':
        return { ...clear, redness: fade(2, 14), pigment: 0.28 + 0.72 * fade(3, 17) };
      case 'infection':
        return { ...clear, redness: 0.5 + 0.5 * smooth(days / 3), pigment: 1 };
      case 'scuff':
        return { ...clear, pigment: fade(0, 4) };
      case 'clouding':
        return { ...clear, pigment: fade(0, 3) };
    }
  }
  if (hard && plan?.selfRepair && !['scar', 'tattoo', 'piercing'].includes(m.kind)) {
    const t = days / ((m.kind === 'laceration' ? 6 : 3) * (0.8 + m.size / 200));
    return { opening: 1 - smooth(t), redness: 0, pigment: 1 - smooth(t * 0.8) };
  }
  const phase = tissuePhase({ ...m, days }, response);
  if (plan && !plan.vascular) phase.redness = 0;
  return phase;
}

function tissuePhase(m: SkinMark, response: Response): Phase {
  if (m.kind === 'scar' || m.kind === 'tattoo') return { redness: 0, opening: 0, pigment: 1 };
  const deep = m.kind === 'laceration';
  const maintained = m.kind === 'piercing';
  const scale = 0.8 + Math.min(1, m.size / 80) * 0.5;
  if (response === 'polymer' || response === 'rigid') return { redness: 0, opening: 1, pigment: 1 };
  if (response === 'gel') {
    const t = maintained ? 0 : m.days / ((deep ? 6 : 2) * scale);
    return { redness: 0, opening: 1 - smooth(t), pigment: 1 - smooth(t * 0.65) };
  }
  // Surface closure and later fading overlap. Preserve a pink trace during
  // remodeling, especially after a deep tear. The constants are art tuning.
  if (m.kind === 'puncture' && m.maintainedDays !== undefined) {
    // A retired channel can contract quickly, then leave a smaller opening.
    // These are visual curves. Wear duration and the original footprint
    // affect persistence without triggering a new injury on removal.
    const wear = m.maintainedDays;
    const mature = smooth(wear / 120);
    const stretch = smooth((m.size - 4) / 12);
    const remaining = mature * stretch * 0.48;
    const initial = 1 - smooth(m.days / (4 * scale));
    const later = 1 - smooth(m.days / ((12 + 35 * mature) * scale));
    const opening = remaining + (1 - remaining) * later * (0.54 + 0.46 * initial);
    const redness = tissuePhase({ ...m, kind: 'piercing', days: wear + m.days }, response).redness;
    const trace = 0.06 + mature * (0.24 + stretch * 0.4);
    const pigment = 1 - (1 - trace) * smooth((m.days - 14) / (100 + 120 * mature));
    return { opening, redness, pigment };
  }
  const close = (deep ? 28 : m.kind === 'puncture' ? 12 : 9) * scale;
  const early = (0.68 + 0.32 * smooth(m.days / 1.5)) * (1 - smooth(m.days / (close * 0.9)));
  const trace = (deep ? 0.42 : 0.2) * (1 - smooth((m.days - close) / (deep ? 140 : 45)));
  return {
    redness: early + (1 - early) * trace,
    opening: maintained ? 1 : 1 - smooth((m.days - 1) / (close - 1)),
    pigment: maintained ? 1 : 1 - (deep ? 0.55 : 0.94) * smooth((m.days - Math.max(21, close)) / (deep ? 300 : 120)),
  };
}
