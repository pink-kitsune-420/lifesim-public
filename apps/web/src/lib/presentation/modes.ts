// Presentation modes (Phase M): how a game shows a character, independent of the art style it is drawn in.
// A mode picks a projection, a renderer and the camera angles a scene may use. Studio previews any mode; game
// modes and mods pick one. Angles are camera yaw/pitch around the character in degrees, as the Studio camera
// reports them (yaw 0 = front, 90 = side, 180 = back; positive pitch looks down from above).

export type PresentationModeId = '3d' | '2.5d' | 'flat-2d' | 'sprite' | (string & {});

export interface SetView {
  id: string;
  label: string;
  /** Tooltip for the view button. */
  title?: string;
  /** Camera yaw. Leave out for a view that only tilts (looking from below or above keeps the current turn). */
  yawDeg?: number;
  pitchDeg: number;
  /** How close the camera's yaw must be to count as this view. Default 12°. */
  toleranceDeg?: number;
  /** How close the camera's pitch must be to count as this view, so a low shot and the front view differ. Default 12°. */
  pitchToleranceDeg?: number;
  /** A tilt-only view counts as active past this pitch (below: pitch under it; above: pitch over it). */
  activePitchDeg?: number;
  /** Shown only in the flat (2.5D / 2D) views. */
  flatOnly?: boolean;
}

export interface AngleSet {
  id: string;
  label: string;
  description: string;
  views: readonly SetView[];
}

export interface PresentationMode {
  id: PresentationModeId;
  label: string;
  description: string;
  projection: 'perspective' | 'orthographic';
  /** What draws the character: the 3D rig, the 3D rig flattened into cel art, the 2D puppet, or baked sprite frames. */
  renderer: '3d-rig' | 'flat-from-3d' | 'puppet' | 'baked-sprite';
  /** In a game, whether the camera turns freely or stays on the angle set's views. Studio can always orbit to inspect. */
  freeCamera: boolean;
  /** Angle sets this mode offers, first is the default. */
  angleSets: readonly string[];
}

const view = (id: string, label: string, yawDeg: number | undefined, pitchDeg: number, extra: Partial<SetView> = {}): SetView => ({
  id,
  label,
  ...(yawDeg === undefined ? {} : { yawDeg }),
  pitchDeg,
  ...extra,
});

const topDownViews = [0, 45, 90, 135, 180, 225, 270, 315].map((yaw) => view(`dir-${yaw}`, `${yaw}°`, yaw, 50, { toleranceDeg: 22.5 }));

const builtinAngleSets: readonly AngleSet[] = [
  {
    id: 'studio',
    label: 'Studio',
    description: 'Inspection views for the character studio.',
    views: [
      view('front', 'Front', 0, 4),
      view('three-quarter', '3/4', -28, 4, { toleranceDeg: 15 }),
      view('side', 'Side', 90, 4),
      view('back-three-quarter', '3/4 Back', 145, 4, { flatOnly: true }),
      view('back', 'Back', 180, 4),
      view('below', 'Below', undefined, -70, { title: 'Look up from below', activePitchDeg: -55 }),
      view('above', 'Above', undefined, 60, { title: 'Look down from above', activePitchDeg: 50 }),
    ],
  },
  {
    id: 'cutscene',
    label: 'Cutscene',
    description: 'Front, 3/4, side and back at eye level, plus a low and a high shot.',
    views: [
      view('front', 'Front', 0, 4),
      view('three-quarter', '3/4', -28, 4, { toleranceDeg: 15 }),
      view('side', 'Side', 90, 4),
      view('back', 'Back', 180, 4),
      view('low', 'Low shot', 0, -20),
      view('high', 'High shot', 0, 35),
    ],
  },
  {
    id: 'side-scroller',
    label: 'Side-scroller',
    description: 'The two side views, at eye level.',
    views: [view('side', 'Side', 90, 0), view('side-mirrored', 'Other side', -90, 0)],
  },
  {
    id: 'top-down-8',
    label: 'Top-down, 8 directions',
    description: 'Eight turns, 45° apart, at one fixed downward tilt.',
    views: topDownViews,
  },
  {
    id: 'top-down-4',
    label: 'Top-down, 4 directions',
    description: 'The four cardinal views from the eight-way set.',
    views: topDownViews.filter((v) => v.yawDeg! % 90 === 0),
  },
];

const builtinModes: readonly PresentationMode[] = [
  {
    id: '3d',
    label: '3D',
    description: 'Interactive 3D with a free camera.',
    projection: 'perspective',
    renderer: '3d-rig',
    freeCamera: true,
    angleSets: ['studio', 'cutscene'],
  },
  {
    id: '2.5d',
    label: '2.5D',
    description: 'The 3D rig drawn as flat cel art through a fixed orthographic camera: isometric, top-down or side-on.',
    projection: 'orthographic',
    renderer: 'flat-from-3d',
    freeCamera: false,
    angleSets: ['top-down-8', 'side-scroller', 'studio'],
  },
  {
    id: 'flat-2d',
    label: '2D',
    description: 'The illustrated 2D puppet at set angles, for cutscenes, visual-novel scenes and 2D play.',
    projection: 'orthographic',
    renderer: 'puppet',
    freeCamera: false,
    angleSets: ['cutscene', 'side-scroller', 'studio'],
  },
  {
    id: 'sprite',
    label: 'Sprites',
    description: 'Frames baked from either renderer, one per direction, for sprite-based games.',
    projection: 'orthographic',
    renderer: 'baked-sprite',
    freeCamera: false,
    angleSets: ['top-down-8', 'top-down-4', 'side-scroller', 'cutscene', 'studio'],
  },
];

const angleSets = new Map<string, AngleSet>(builtinAngleSets.map((s) => [s.id, s]));
const modes = new Map<string, PresentationMode>(builtinModes.map((m) => [m.id, m]));

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

function checkAngleSet(set: AngleSet) {
  if (!set.id || !set.label || !set.views.length) throw new Error(`Angle set "${set.id}" needs an id, a label and at least one view.`);
  const ids = new Set<string>();
  for (const v of set.views) {
    if (!v.id || !v.label || ids.has(v.id)) throw new Error(`Angle set "${set.id}": every view needs a unique id and a label.`);
    ids.add(v.id);
    if (!finite(v.pitchDeg) || Math.abs(v.pitchDeg) >= 90)
      throw new Error(`Angle set "${set.id}", view "${v.id}": pitch must be between -90° and 90°.`);
    if (v.yawDeg !== undefined && !finite(v.yawDeg)) throw new Error(`Angle set "${set.id}", view "${v.id}": yaw must be a number.`);
  }
}

/** Add an angle set (for a mod's game mode). Returns a function that removes it again. Built-in sets can't be replaced. */
export function registerAngleSet(set: AngleSet): () => void {
  if (builtinAngleSets.some((s) => s.id === set.id)) throw new Error(`Angle set "${set.id}" is built in.`);
  checkAngleSet(set);
  angleSets.set(set.id, set);
  return () => {
    if (angleSets.get(set.id) === set) angleSets.delete(set.id);
  };
}

/** Add a presentation mode. Its angle sets must already be registered. Returns a function that removes it again. */
export function registerPresentationMode(mode: PresentationMode): () => void {
  if (builtinModes.some((m) => m.id === mode.id)) throw new Error(`Presentation mode "${mode.id}" is built in.`);
  if (!mode.id || !mode.label || !mode.angleSets.length) throw new Error(`Presentation mode "${mode.id}" needs an id, a label and an angle set.`);
  for (const id of mode.angleSets) if (!angleSets.has(id)) throw new Error(`Presentation mode "${mode.id}": unknown angle set "${id}".`);
  modes.set(mode.id, mode);
  return () => {
    if (modes.get(mode.id) === mode) modes.delete(mode.id);
  };
}

export const presentationModes = (): PresentationMode[] => [...modes.values()];
export const presentationMode = (id: PresentationModeId): PresentationMode | undefined => modes.get(id);
export const angleSet = (id: string): AngleSet | undefined => angleSets.get(id);

/** The angle sets a mode offers, in its order. */
export const angleSetsFor = (mode: PresentationModeId): AngleSet[] =>
  (modes.get(mode)?.angleSets ?? []).map((id) => angleSets.get(id)).filter((s): s is AngleSet => !!s);

/** Signed yaw difference in (-180, 180]. */
export function yawDelta(a: number, b: number): number {
  const d = ((((a - b) % 360) + 540) % 360) - 180;
  return d === -180 ? 180 : d;
}

/** Whether the camera is at this view: within its yaw and pitch tolerances, or past its pitch for a tilt-only view. */
export function atView(v: SetView, yawDeg: number, pitchDeg: number): boolean {
  if (v.yawDeg === undefined) {
    const edge = v.activePitchDeg ?? v.pitchDeg;
    return v.pitchDeg < 0 ? pitchDeg < edge : pitchDeg > edge;
  }
  return Math.abs(yawDelta(yawDeg, v.yawDeg)) < (v.toleranceDeg ?? 12) && Math.abs(pitchDeg - v.pitchDeg) < (v.pitchToleranceDeg ?? 12);
}

/** The view of a set closest to a camera angle (yaw and pitch weighted equally; tilt-only views keep the yaw). */
export function nearestView(set: AngleSet, yawDeg: number, pitchDeg: number): SetView {
  let best = set.views[0]!,
    bestDistance = Infinity;
  for (const v of set.views) {
    const yaw = v.yawDeg === undefined ? 0 : yawDelta(yawDeg, v.yawDeg);
    const distance = Math.hypot(yaw, pitchDeg - v.pitchDeg);
    if (distance < bestDistance) {
      best = v;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Snap a free camera yaw to the nearest turn of a set, keeping whole turns so the camera takes the short way round
 * (e.g. 350° snaps to 360°, not back to 0°). Tilt-only views are ignored; with none left the yaw is unchanged.
 */
export function snapYawToSet(set: AngleSet, yawDeg: number): number {
  const turns = set.views.filter((v) => v.yawDeg !== undefined);
  if (!turns.length) return yawDeg;
  let best = yawDeg,
    bestDelta = Infinity;
  for (const v of turns) {
    const d = yawDelta(v.yawDeg!, yawDeg);
    if (Math.abs(d) < Math.abs(bestDelta)) {
      bestDelta = d;
      best = yawDeg + d;
    }
  }
  return best;
}

/** The continuous cutscene interval. Steeper Studio views use flat-from-3D. */
export const PUPPET_TILT_RANGE_DEG = { min: -20, max: 35 } as const;

export const puppetDrawsTilt = (pitchDeg: number): boolean => pitchDeg >= PUPPET_TILT_RANGE_DEG.min && pitchDeg <= PUPPET_TILT_RANGE_DEG.max;

/**
 * Whether the 2D puppet can draw a pose: it is built for an upright trunk (standing, sitting, kneeling, leaning).
 * A trunk more than about 50° from vertical (lying, sleeping) falls back to the 3D rig drawn flat. Takes the hips
 * and neck in world space (y up); without them the puppet draws.
 */
export function puppetDrawsTrunk(hips?: { x: number; y: number; z: number }, neck?: { x: number; y: number; z: number }): boolean {
  if (!hips || !neck) return true;
  const dx = neck.x - hips.x,
    dy = neck.y - hips.y,
    dz = neck.z - hips.z;
  const length = Math.hypot(dx, dy, dz);
  return length < 1e-6 || dy / length >= Math.cos((50 * Math.PI) / 180);
}

/** The Studio's 3D / 2.5D / 2D switch as a presentation mode. */
export const presentationOfStudioRenderer = (kind: '3d' | '2d' | 'drawing'): PresentationModeId =>
  kind === '3d' ? '3d' : kind === '2d' ? '2.5d' : 'flat-2d';

/** The world view switch as a presentation mode. Text play shows no character view. Accepts legacy 'hybrid' → '3d'. */
export const presentationOfWorldView = (
  mode: 'text' | 'hybrid' | '3d' | '2.5d' | 'side-2d' | 'angled-2d' | 'top-down' | 'vn',
): PresentationModeId | null =>
  mode === 'text'
    ? null
    : mode === '2.5d'
      ? '2.5d'
      : mode === 'side-2d' || mode === 'angled-2d' || mode === 'top-down' || mode === 'vn'
        ? 'flat-2d'
        : '3d';
