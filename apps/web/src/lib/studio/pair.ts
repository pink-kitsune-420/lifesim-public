import { roomStride } from '../garment-stride';
import { StudioDocument } from './document';
import { Registry, type Definition, type Values } from './registry';

export const pairMotions = [
  ['idle', 'Idle'],
  ['walk', 'Walk'],
  ['talking', 'Talk'],
  ['dance', 'Dance'],
  ['stretching', 'Stretch'],
  ['squat-stand', 'Stand'],
  ['squat-deep', 'Squat'],
  ['combat-guard', 'Guard'],
  ['pushup-low', 'Low push-up'],
  ['seated', 'Seated'],
  ['kneeling', 'Kneel'],
  ['leaning', 'Lean'],
  ['lying', 'Lie down'],
  ['lying-reclined', 'Recline'],
  ['standing-wide', 'Wide stance'],
  ['all-fours', 'All fours'],
  ['kneeling-spread', 'Wide kneel'],
] as const;

export const extraPairMotions = [
  ...pairMotions,
  ['jog', 'Jog'],
  ['turn', 'Pivot turn'],
  ['lounging', 'Lounging'],
  ['cooking', 'Cooking'],
  ['sleeping', 'Sleeping'],
  ['flirting', 'Flirting'],
  ['hugging', 'Hugging'],
] as const;

export type ActorSlot = string;

/** Canonical slot ID for a zero-based actor index (`0..25 -> 'A'..'Z'`, `26+ -> 'actor-27'`). */
export function slotForIndex(index: number): ActorSlot {
  const safe = Math.max(0, Math.floor(index));
  if (safe < 26) return String.fromCharCode(65 + safe);
  return `actor-${safe + 1}`;
}

/** Zero-based actor index for a canonical slot ID (or `-1` if unknown). */
export function indexForSlot(slot: ActorSlot): number {
  if (/^[A-Z]$/.test(slot)) return slot.charCodeAt(0) - 65;
  const match = /^actor-(\d+)$/.exec(slot);
  if (match) {
    const n = Number(match[1]);
    if (Number.isSafeInteger(n) && n >= 1) return n - 1;
  }
  return -1;
}

export interface ExtraActorSpec {
  id: ActorSlot;
  partner: 'Rowan' | 'Alex' | 'Match';
  x: number;
  y: number;
  z: number;
  turn: number;
  scale: number;
  motion: string;
  modAnimationId?: string;
  allow: boolean;
}

export interface PairTargetLink {
  id: string;
  from: ActorSlot;
  to: ActorSlot;
  actionId: string;
}

export interface GroupLayoutPreset {
  id: string;
  label: string;
  actorCount: number;
  values: Readonly<Values>;
  scaleA?: number;
  scaleB?: number;
  extras?: readonly ExtraActorSpec[];
}

export const DEFAULT_EXTRA_ACTORS: readonly ExtraActorSpec[] = [
  { id: 'C', partner: 'Alex', x: 0, y: 0, z: 760, turn: 180, scale: 1.0, motion: 'idle', allow: false },
  { id: 'D', partner: 'Rowan', x: -760, y: 0, z: 0, turn: 90, scale: 1.0, motion: 'idle', allow: false },
];

/** Generate a deterministic, uncluttered default extra actor on a staging arc around origin. */
export function createDefaultExtraActor(index: number): ExtraActorSpec {
  const safe = Math.max(2, Math.floor(index));
  const id = slotForIndex(safe);
  const existing = DEFAULT_EXTRA_ACTORS.find((a) => a.id === id);
  if (existing) return { ...existing };
  const partner: ExtraActorSpec['partner'] = safe % 2 === 0 ? 'Alex' : 'Rowan';
  const ring = Math.floor((safe - 2) / 6);
  const angle = Math.PI * 0.25 + ((safe - 2) * Math.PI * 2) / 6 + ring * 0.35;
  const radiusMm = 920 + ring * 520;
  const x = Math.round(Math.cos(angle) * radiusMm);
  const z = Math.round(Math.sin(angle) * radiusMm);
  const turn = Math.round((Math.atan2(-x, -z) * 180) / Math.PI);
  return { id, partner, x, y: 0, z, turn, scale: 1.0, motion: 'idle', allow: false };
}

export const groupLayouts: readonly GroupLayoutPreset[] = [
  {
    id: 'duo-face',
    label: 'Duo · Face to face',
    actorCount: 2,
    values: { 'pair.y': 0, 'pair.x': 720, 'pair.z': 0, 'pair.turnA': 90, 'pair.turnB': -90, 'pair.motionA': 'idle', 'pair.motionB': 'idle' },
  },
  {
    id: 'duo-dance',
    label: 'Duo · Dance',
    actorCount: 2,
    values: { 'pair.y': 0, 'pair.x': 1000, 'pair.z': 180, 'pair.turnA': 15, 'pair.turnB': -15, 'pair.motionA': 'dance', 'pair.motionB': 'dance' },
  },
  {
    id: 'trio-circle',
    label: 'Trio · Triangle staging',
    actorCount: 3,
    values: {
      'pair.y': 0,
      'pair.x': 1120,
      'pair.z': 0,
      'pair.turnA': 90,
      'pair.turnB': -90,
      'pair.motionA': 'kneeling-spread',
      'pair.motionB': 'lying-reclined',
    },
    extras: [
      { id: 'C', partner: 'Alex', x: 390, y: 0, z: -720, turn: 0, scale: 1.0, motion: 'standing-wide', allow: false },
      DEFAULT_EXTRA_ACTORS[1]!,
    ],
  },
  {
    id: 'trio-shared',
    label: 'Trio · Shared centerpiece',
    actorCount: 3,
    values: {
      'pair.y': 0,
      'pair.x': 1240,
      'pair.z': 0,
      'pair.turnA': 90,
      'pair.turnB': -90,
      'pair.motionA': 'standing-wide',
      'pair.motionB': 'all-fours',
    },
    extras: [{ id: 'C', partner: 'Rowan', x: 760, y: 0, z: -820, turn: -32, scale: 1.0, motion: 'kneeling', allow: false }, DEFAULT_EXTRA_ACTORS[1]!],
  },
  {
    id: 'quartet-ensemble',
    label: 'Quartet · 4-actor ensemble',
    actorCount: 4,
    values: {
      'pair.y': 0,
      'pair.x': 1120,
      'pair.z': 0,
      'pair.turnA': 90,
      'pair.turnB': -90,
      'pair.motionA': 'standing-wide',
      'pair.motionB': 'lying-reclined',
    },
    extras: [
      { id: 'C', partner: 'Alex', x: 410, y: 0, z: -760, turn: 0, scale: 1.0, motion: 'kneeling', allow: false },
      { id: 'D', partner: 'Match', x: 410, y: 0, z: 760, turn: 180, scale: 1.0, motion: 'flirting', allow: false },
    ],
  },
  {
    id: 'sextet-circle',
    label: 'Sextet · 6-actor circle',
    actorCount: 6,
    values: {
      'pair.y': 0,
      'pair.x': 1800,
      'pair.z': 0,
      'pair.turnA': 90,
      'pair.turnB': -90,
      'pair.motionA': 'idle',
      'pair.motionB': 'talking',
    },
    extras: [
      { id: 'C', partner: 'Alex', x: 520, y: 0, z: -920, turn: -25, scale: 1.0, motion: 'idle', allow: false },
      { id: 'D', partner: 'Rowan', x: -520, y: 0, z: -920, turn: 25, scale: 1.0, motion: 'talking', allow: false },
      { id: 'E', partner: 'Alex', x: -520, y: 0, z: 920, turn: 155, scale: 1.0, motion: 'idle', allow: false },
      { id: 'F', partner: 'Rowan', x: 520, y: 0, z: 920, turn: -155, scale: 1.0, motion: 'talking', allow: false },
    ],
  },
];
const common = { owner: 'pair', category: 'Pair', affects: ['transform'] } as const;
function distance(id: string, label: string, initial: number, limit: number, unit: string, step: number): Definition {
  return {
    ...common,
    id: 'pair.' + id,
    label,
    type: 'number',
    control: 'slider',
    default: initial,
    min: -limit,
    max: limit,
    step,
    unit,
    validate: (v) => (Number(v) % step === 0 ? undefined : 'Choose a multiple of ' + step + ' ' + unit),
  };
}
export const placementControls = [
  distance('x', 'Sideways offset', 900, 1800, 'mm', 1),
  distance('z', 'Depth offset', 0, 1500, 'mm', 1),
  distance('turnA', 'Turn A', 35, 180, '°', 1),
  distance('turnB', 'Turn B', -35, 180, '°', 1),
  distance('y', 'Lift B', 0, 1500, 'mm', 1),
];
export const pairLayouts = [
  { label: 'Conversation', values: layout(900, 0, 60, -60, 'talking', 'idle') },
  { label: 'Side by side', values: layout(760, 0, 0, 0, 'walk', 'walk') },
  { label: 'Face to face', values: layout(720, 0, 90, -90, 'idle', 'idle') },
  { label: 'Dance', values: layout(1000, 180, 15, -15, 'dance', 'dance') },
  { label: 'Supported lean', values: { ...layout(0, 860, 0, 0, 'squat-stand', 'all-fours'), 'pair.y': 300 } },
];
function layout(x: number, z: number, a: number, b: number, first: string, second: string) {
  return { 'pair.y': 0, 'pair.x': x, 'pair.z': z, 'pair.turnA': a, 'pair.turnB': b, 'pair.motionA': first, 'pair.motionB': second };
}

export function createPairDocument() {
  const registry = new Registry();
  registry.register(
    ...placementControls,
    ...['A', 'B'].map((actor): Definition => ({
      ...common,
      id: 'pair.motion' + actor,
      label: 'Motion ' + actor,
      type: 'string',
      control: 'select',
      default: 'idle',
      options: pairMotions.map(([id, label]) => ({ id, label })),
    })),
  );
  return new StudioDocument(registry, Object.fromEntries(registry.list().map((d) => [d.id, d.default])), { maxEntries: 80 });
}

// Pair files contain only staging values. Permissions, identities, animation
// time and private character data never cross the document boundary.
export function writePair(doc: StudioDocument) {
  const placement = { ...doc.current };
  const version = placement['pair.y'] || Number(placement['pair.x']) % 10 || Number(placement['pair.z']) % 10 ? 2 : 1;
  if (version === 1) delete placement['pair.y'];
  return JSON.stringify({ version, placement }, null, 2);
}
export function loadPair(doc: StudioDocument, text: string) {
  if (text.length > 4096) throw Error('Placement is too large.');
  const data = JSON.parse(text);
  const p: Values = data?.placement;
  if (![1, 2].includes(data?.version) || Object.keys(data).length !== 2 || !p || typeof p !== 'object' || Array.isArray(p))
    throw Error('Invalid pair placement.');
  const fields = doc.registry.list().filter((d) => data.version === 2 || d.id !== 'pair.y');
  if (Object.keys(p).length !== fields.length || fields.some((d) => !Object.hasOwn(p, d.id))) throw Error('Invalid placement fields.');
  if (data.version === 1 && (Number(p['pair.x']) % 10 || Number(p['pair.z']) % 10)) throw Error('Invalid legacy placement grid.');
  doc.setMany({ 'pair.y': 0, ...p }, 'Load pair placement');
}

// Remove permissions before sampling this view-only motion. Use the actors'
// authored horizontal axis, even for reversed roles, and never draw them closer.
export const separationSeconds = 0.96;
export function sampleSeparation(
  v: Readonly<Values>,
  seconds: number,
): {
  placement: Readonly<Values>;
  retreat: { dx: number; dz: number; stride: ReturnType<typeof roomStride> } | null;
} {
  const x = Number(v['pair.x']),
    z = Number(v['pair.z']),
    length = Math.hypot(x, z);
  if (length >= 900) return { placement: v, retreat: null };
  const f = Math.max(0, Math.min(1, seconds / separationSeconds));
  const stride = roomStride((900 - length) / 1000, 0, f, 0.33);
  const dx = Math.round((900 - length) * stride.progress * (length ? x / length : 1));
  const dz = Math.round((900 - length) * stride.progress * (length ? z / length : 0));
  return { placement: { ...v, 'pair.x': x + dx, 'pair.z': z + dz }, retreat: { dx: dx / 1000, dz: dz / 1000, stride } };
}

export interface PairCue {
  durationMs: number;
  placement: Readonly<Values>;
}
export const cueLimit = 32;
export function readCues(text: string): PairCue[] {
  if (text.length > 64000) throw Error('Sequence too large.');
  const data = JSON.parse(text);
  if (
    data?.format !== 'lifesim.pair.sequence' ||
    data.version !== 1 ||
    Object.keys(data).length !== 3 ||
    !Array.isArray(data.cues) ||
    !data.cues.length ||
    data.cues.length > cueLimit
  )
    throw Error('Invalid pair sequence.');
  const doc = createPairDocument();
  try {
    return data.cues.map((cue: PairCue) => {
      if (!cue || Object.keys(cue).length !== 2 || !Number.isSafeInteger(cue.durationMs) || cue.durationMs < 250 || cue.durationMs > 30000)
        throw Error('Invalid cue duration.');
      loadPair(doc, JSON.stringify({ version: 2, placement: cue.placement }));
      return { durationMs: cue.durationMs, placement: doc.current };
    });
  } finally {
    doc.dispose();
  }
}
export function writeCues(cues: readonly PairCue[]) {
  const text = JSON.stringify({ format: 'lifesim.pair.sequence', version: 1, cues }, null, 2);
  readCues(text);
  return text;
}
// A cue holds the selected motion and eases into the next root transform.
// Keep authored turns and lengths intact. Only the transient sample is fractional.
export function sampleCues(cues: readonly PairCue[], ms: number) {
  if (!Number.isFinite(ms) || ms < 0 || !cues.length) throw Error('Invalid scene time.');
  for (const [index, cue] of cues.entries()) {
    if (ms >= cue.durationMs) {
      ms -= cue.durationMs;
      continue;
    }
    const next = cues[index + 1];
    const placement = { ...cue.placement };
    const t = ms / cue.durationMs,
      weight = t * t * (3 - 2 * t);
    if (next)
      for (const { id } of placementControls) {
        const from = Number(placement[id]),
          delta = Number(next.placement[id]) - from;
        placement[id] = from + weight * (id.startsWith('pair.turn') ? ((delta + 540) % 360) - 180 : delta);
      }
    return { index, placement, done: false };
  }
  return { index: cues.length - 1, placement: cues[cues.length - 1]!.placement, done: true };
}
