/** Public handle descriptors and absolute-time motion, independent of the host and rig. */
export type GarmentHand = 'left' | 'right';
export interface GarmentHandle {
  key: string;
  label: string;
  styles: readonly string[];
  anchor: string;
  hand: GarmentHand;
  support?: GarmentHand;
  direction: 'up' | 'down';
  increase: string;
  decrease: string;
}
export type OuterwearPath = {
  style: string;
  item: string;
  name: string;
  closure: 'open' | 'zip';
  seconds: number;
  reach: number;
  fold: number;
  sleeve?: number;
  gripHeight?: number;
  gripDepth?: number;
  cut?: 'classic' | 'storm' | 'cropped';
};
export const outerwearPaths = [
  { style: 'jacket', item: 'denim-jacket', name: 'jacket', closure: 'zip', seconds: 2.55, reach: 0.1, fold: 1 },
  { style: 'blazer', item: 'wool-coat', name: 'coat', closure: 'open', seconds: 2.25, reach: 0.32, fold: 1.18 },
  {
    style: 'parka',
    item: 'waterproof-parka',
    name: 'parka',
    closure: 'zip',
    seconds: 2.85,
    reach: 0.16,
    fold: 1.25,
    cut: 'storm',
    gripHeight: 0.13,
    gripDepth: 0.54,
  },
] as const satisfies readonly OuterwearPath[];
outerwearPaths.forEach(Object.freeze);
Object.freeze(outerwearPaths);

export type OuterwearDefinition = OuterwearPath & { version: 1 };
const external = new Map<string, Readonly<OuterwearDefinition>>();
const listeners = new Set<() => void>();
export function onOuterwearChange(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function outerwearPathsOf(): readonly Readonly<OuterwearPath>[] {
  return [...outerwearPaths, ...[...external.keys()].sort().map((id) => external.get(id)!)];
}
export function outerwearPath(style?: string): Readonly<OuterwearPath> | undefined {
  return outerwearPaths.find((p) => p.style === style) ?? external.get(style ?? '');
}
export function isOuterwearId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-z][a-z0-9.-]{1,47}:[a-z][a-z0-9-]{0,31}$/.test(id) && !id.startsWith('lifesim:');
}
/** The host owns fitting, grips, animation and disposal. Providers supply data only.
 * The returned disposer can only remove this particular installation. */
export function registerOuterwearPath(def: OuterwearDefinition) {
  if (!def || def.version !== 1) throw Error('Expected outerwear profile version 1.');
  const {
    style,
    item,
    name,
    closure,
    seconds,
    reach,
    fold,
    sleeve = 1,
    gripHeight = closure === 'zip' ? 0.08 : -0.12,
    gripDepth = 0.49,
    cut = 'classic',
  } = def;
  const within = (v: number, min: number, max: number) => Number.isFinite(v) && v >= min && v <= max;
  if (
    !isOuterwearId(style) ||
    typeof item !== 'string' ||
    !/^[a-z][a-z0-9.:-]{0,79}$/.test(item) ||
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 40 ||
    /[\p{C}<>]/u.test(name) ||
    (closure !== 'zip' && closure !== 'open') ||
    !['classic', 'storm', 'cropped'].includes(cut) ||
    !within(seconds, 1.5, 5) ||
    !within(reach, 0.06, 0.4) ||
    !within(sleeve, 0.4, 1) ||
    !within(gripHeight, -0.32, 0.2) ||
    !within(gripDepth, 0.38, 0.62) ||
    !within(fold, 0.65, 1.4)
  )
    throw Error('Invalid outerwear profile.');
  if (external.has(style) || handlingIds.has(style) || handlingProfile(item)) throw Error('Duplicate outerwear profile ' + style);
  const path: OuterwearDefinition = Object.freeze({
    version: 1,
    style,
    item,
    name: name.trim(),
    closure,
    seconds,
    reach,
    fold,
    sleeve,
    gripHeight,
    gripDepth,
    cut,
  });
  external.set(style, path);
  for (const fn of listeners) fn();
  return () => {
    if (external.get(style) !== path) return false;
    external.delete(style);
    for (const fn of listeners) fn();
    return true;
  };
}
const sleeves = ['jacket', 'blazer', 'hoodie', 'sweater'];
export const garmentHandles = [
  {
    key: 'jacketOpenPct',
    label: 'Jacket opening',
    styles: ['jacket'],
    anchor: 'zipper',
    hand: 'right',
    direction: 'down',
    increase: 'Unzip',
    decrease: 'Zip up',
  },
  {
    key: 'leftCuffPct',
    label: 'Left cuff',
    styles: sleeves,
    anchor: 'leftCuff',
    hand: 'right',
    support: 'left',
    direction: 'up',
    increase: 'Roll up',
    decrease: 'Roll down',
  },
  {
    key: 'rightCuffPct',
    label: 'Right cuff',
    styles: sleeves,
    anchor: 'rightCuff',
    hand: 'left',
    support: 'right',
    direction: 'up',
    increase: 'Roll up',
    decrease: 'Roll down',
  },
] as const satisfies readonly GarmentHandle[];
export type HandleKey = (typeof garmentHandles)[number]['key'];
export type HandleValues = Partial<Record<HandleKey, number>>;
export const handleValue = (raw: unknown) => (typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 0);
export function handleSupported(key: HandleKey, style: string | undefined) {
  const path = outerwearPath(style);
  if (path) return key !== 'jacketOpenPct' || path.closure === 'zip';
  return garmentHandles.some((d) => d.key === key && d.styles.some((s) => s === style));
}
export function planGarmentAction(handle: GarmentHandle, from: number, to: number, occupied: readonly GarmentHand[] = [], instant = false) {
  if (![from, to].every((n) => Number.isFinite(n) && n >= 0 && n <= 100)) throw Error('Choose a value from 0 to 100.');
  const hand = occupied.includes(handle.hand) ? (handle.hand === 'right' ? 'left' : 'right') : handle.hand;
  if (!instant && (occupied.includes(hand) || (handle.support && (occupied.includes(handle.support) || hand === handle.support))))
    throw Error(
      handle.support ? 'Both hands must be free. Use Instant to adjust directly.' : 'A free hand is needed. Use Instant to adjust directly.',
    );
  const duration = instant || from === to ? 0 : 1.65;
  const smooth = (t: number) => {
    const x = Math.min(1, Math.max(0, t));
    return x * x * (3 - 2 * x);
  };
  return {
    hand,
    support: handle.support,
    duration,
    sample(seconds: number) {
      if (!Number.isFinite(seconds)) throw Error('Invalid action time');
      const t = duration ? Math.max(0, Math.min(1, seconds / duration)) : 1;
      const phase = t < 0.27 ? 'Reach' : t < 0.36 ? 'Grasp' : t < 0.78 ? 'Move' : t < 1 ? 'Release' : 'Done';
      return {
        phase,
        weight: smooth(t / 0.27) * smooth((1 - t) / 0.22),
        supportWeight: smooth(t / 0.18) * smooth((1 - t) / 0.15),
        value: t >= 0.78 ? to : from + (to - from) * smooth((t - 0.36) / 0.42),
        done: t === 1,
      };
    },
  };
}

/** Reversible outerwear path. At 1 both hands hold the garment until an
 * explicit decision. Only the optional placement leg runs past that point. */
export function sampleJacketPath(progress: number, reverse = false) {
  return sampleOuterwear(outerwearPaths[0], progress, reverse);
}
export function sampleOuterwear(path: OuterwearPath, progress: number, reverse = false) {
  if (!Number.isFinite(progress)) throw Error('Invalid dressing progress');
  const t = Math.max(0, Math.min(1.5, progress));
  function blend(a: number, b: number) {
    const x = Math.max(0, Math.min(1, (t - a) / (b - a)));
    return x * x * (3 - 2 * x);
  }
  return {
    phase:
      t > 1
        ? reverse
          ? 'Retrieve ' + path.name
          : 'Place ' + path.name
        : t === 1
          ? 'Holding ' + path.name
          : t >= 0.62
            ? reverse
              ? 'Thread sleeves'
              : 'Slide sleeves'
            : t >= 0.4
              ? reverse
                ? 'Fit shoulders'
                : 'Slip shoulders'
              : t >= 0.18
                ? reverse
                  ? path.closure === 'open'
                    ? 'Smooth lapels'
                    : 'Restore closure'
                  : path.closure === 'open'
                    ? 'Grip lapels'
                    : 'Open ' + path.name
                : reverse
                  ? 'Release'
                  : 'Reach',
    grip: blend(0, 0.18) * (1 - blend(1, 1.28)),
    unzip: path.closure === 'open' ? 0 : blend(0.18, 0.4),
    spread: blend(0.4, 0.62),
    slide: blend(0.5, 0.95),
    gather: blend(0.68, 1),
    drop: blend(1, 1.5),
  };
}

/** Seconds of active motion. Pause at the shared grip for confirmation. */
export const handoffTiming = Object.freeze({ meet: 1.35, release: 1.86, end: 3.1 });
export function sampleHandoff(seconds: number) {
  if (!Number.isFinite(seconds)) throw Error('Invalid handoff time');
  const { meet, release, end } = handoffTiming;
  const t = Math.max(0, Math.min(end, seconds));
  const ramp = (a: number, b: number) => {
    const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return x * x * (3 - 2 * x);
  };
  return {
    offer: ramp(0, meet),
    receive: ramp(0.32, meet),
    share: ramp(meet, release),
    withdraw: ramp(release, end),
    phase: t < meet ? 'offer' : t < release ? 'together' : t < end ? 'receive' : 'complete',
  } as const;
}
/** A zero roll leaves the authored sleeve length intact. */
export function sleeveRoll(path: OuterwearPath | undefined, roll: number) {
  const base = path?.sleeve ?? 1;
  return 1 - base + (base * handleValue(roll)) / 100;
}

/** Reversible hold-to-support leg. Both directions visit the same contact pose.
 * The jacket settles before fingers release, then the actor straightens. */
export function samplePlacement(progress: number, height: number) {
  if (!Number.isFinite(progress) || !Number.isFinite(height) || (height !== 0 && (height < 0.7 || height > 1)))
    throw Error('Invalid garment placement.');
  const smooth = (a: number, b: number) => {
    const v = Math.max(0, Math.min(1, (progress - a) / (b - a)));
    return v * v * (3 - 2 * v);
  };
  const reach = smooth(0, 0.6);
  const release = smooth(0.66, 0.83);
  const bend = reach * (1 - smooth(0.7, 1));
  return { reach, release, bend: bend * (height === 0 ? 1 : 0.36), fold: smooth(0.08, 0.61), depth: height === 0 ? 0.55 : 0.69 };
}

/** A handling profile decorates existing inventory, never creates it. */
export type HeadwearProfile = Readonly<{
  version: 1;
  family: 'headwear';
  id: string;
  item: string;
  color: string;
  trim: string;
  seconds: number;
  grip: number;
  lift: number;
  crown: number;
  fold: number;
}>;
const knit: HeadwearProfile = Object.freeze({
  version: 1,
  family: 'headwear',
  id: 'lifesim:knit',
  item: 'knit-beanie',
  color: '#98402e',
  trim: '#ffcb78',
  seconds: 2.35,
  grip: 1,
  lift: 0.135,
  crown: 1,
  fold: 0.38,
});
export type ShoulderBagProfile = Readonly<{
  version: 1;
  family: 'shoulder-bag';
  id: string;
  item: string;
  hand: GarmentHand;
  color: string;
  trim: string;
  seconds: number;
  strap: number;
  width: number;
  height: number;
  cut: 'tote' | 'flap';
}>;
export type HandlingProfile = HeadwearProfile | ShoulderBagProfile;
const tote: ShoulderBagProfile = Object.freeze({
  version: 1,
  family: 'shoulder-bag',
  id: 'lifesim:tote',
  item: 'canvas-tote',
  hand: 'left',
  cut: 'tote',
  color: '#d9a448',
  trim: '#185450',
  seconds: 2.2,
  strap: 0.275,
  width: 0.295,
  height: 0.255,
});
const messenger: ShoulderBagProfile = Object.freeze({
  version: 1,
  family: 'shoulder-bag',
  id: 'lifesim:messenger',
  item: 'messenger-bag',
  hand: 'right',
  cut: 'flap',
  color: '#36637f',
  trim: '#6d3722',
  seconds: 2.55,
  strap: 0.32,
  width: 0.315,
  height: 0.213,
});
const standard = new Map<string, HandlingProfile>([knit, tote, messenger].map((p) => [p.item, p]));
const installedProfiles = new Map<string, HandlingProfile>();
const handlingIds = new Set<string>();
export function handlingProfile(item: 'knit-beanie'): HeadwearProfile;
export function handlingProfile(item: 'canvas-tote' | 'messenger-bag'): ShoulderBagProfile;
export function handlingProfile(item: string): HandlingProfile | undefined;
export function handlingProfile(item: string): HandlingProfile | undefined {
  return installedProfiles.get(item) ?? standard.get(item);
}
function validateProfile(def: HandlingProfile): HandlingProfile {
  if (!def || def.version !== 1 || !['headwear', 'shoulder-bag'].includes(def.family)) throw Error('Expected handling profile version 1.');
  const { id, item, color, trim, seconds } = def;
  const within = (v: number, min: number, max: number) => Number.isFinite(v) && v >= min && v <= max;
  if (
    !isOuterwearId(id) ||
    typeof item !== 'string' ||
    !/^[a-z][a-z0-9.:-]{0,79}$/.test(item) ||
    ![color, trim].every((c) => typeof c === 'string' && /^#[a-f0-9]{6}$/i.test(c)) ||
    !within(seconds, 1.5, 5) ||
    (standard.has(item) && standard.get(item)!.family !== def.family)
  )
    throw Error('Invalid handling profile.');
  const common = { id, item, color, trim, seconds };
  if (def.family === 'headwear') {
    const { grip, lift, crown, fold } = def;
    if (!within(grip, 0.9, 1.15) || !within(lift, 0.12, 0.19) || !within(crown, 0.95, 1.24) || !within(fold, 0.25, 0.5))
      throw Error('Invalid headwear profile.');
    return Object.freeze({ ...common, version: 1, family: 'headwear', grip, lift, crown, fold });
  }
  const { hand, cut, strap, width, height } = def;
  if (
    (hand !== 'left' && hand !== 'right') ||
    (cut !== 'tote' && cut !== 'flap') ||
    !within(strap, 0.22, 0.34) ||
    !within(width, 0.23, 0.33) ||
    !within(height, 0.17, 0.27)
  )
    throw Error('Invalid shoulder bag profile.');
  return Object.freeze({ ...common, version: 1, family: 'shoulder-bag', hand, cut, strap, width, height });
}
export function registerHandlingProfile(def: HandlingProfile) {
  const installed = validateProfile(def);
  const { item, id } = installed;
  if (installedProfiles.has(item) || handlingIds.has(id) || outerwearPathsOf().some((p) => p.item === item || p.style === id))
    throw Error('Duplicate garment profile.');
  installedProfiles.set(item, installed);
  handlingIds.add(id);
  listeners.forEach((fn) => fn());
  return () => {
    if (installedProfiles.get(item) !== installed) return false;
    installedProfiles.delete(item);
    handlingIds.delete(id);
    listeners.forEach((fn) => fn());
    return true;
  };
}

/** Clear the shoulder seam before lowering. The same path runs in reverse. */
export function sampleShoulderBag(progress: number, reverse = false) {
  if (!Number.isFinite(progress)) throw Error('Invalid dressing progress');
  const t = Math.max(0, Math.min(1.5, progress));
  const ramp = (a: number, b: number) => {
    const v = Math.max(0, Math.min(1, (t - a) / (b - a)));
    return v * v * (3 - 2 * v);
  };
  return {
    phase:
      t > 1
        ? reverse
          ? 'Pick up bag'
          : 'Lower bag'
        : t === 1
          ? 'Holding bag'
          : t >= 0.55
            ? reverse
              ? 'Raise strap'
              : 'Lower to hand'
            : t >= 0.32
              ? reverse
                ? 'Align strap'
                : 'Clear shoulder'
              : reverse
                ? 'Settle strap'
                : 'Reach for strap',
    grip: ramp(0, 0.25) * (1 - ramp(1, 1.28)),
    lift: ramp(0.25, 0.45),
    out: ramp(0.38, 0.65),
    carry: ramp(0.53, 1),
    drop: ramp(1, 1.5),
  };
}

/** Grip the rim, clear the crown, move forward, then lower to the carry pose. */
export function sampleHeadwear(progress: number, reverse = false) {
  if (!Number.isFinite(progress)) throw Error('Invalid dressing progress');
  const t = Math.max(0, Math.min(1.5, progress));
  function ramp(a: number, b: number) {
    const x = Math.max(0, Math.min(1, (t - a) / (b - a)));
    return x * x * (3 - 2 * x);
  }
  return {
    phase:
      t > 1
        ? reverse
          ? 'Retrieve hat'
          : 'Place hat'
        : t === 1
          ? 'Holding hat'
          : t >= 0.62
            ? reverse
              ? 'Raise hat'
              : 'Lower hat'
            : t >= 0.43
              ? reverse
                ? 'Align over head'
                : 'Clear forehead'
              : t >= 0.2
                ? reverse
                  ? 'Fit rim'
                  : 'Lift rim'
                : reverse
                  ? 'Release'
                  : 'Reach',
    grip: ramp(0, 0.2) * (1 - ramp(1, 1.28)),
    lift: ramp(0.2, 0.46),
    forward: ramp(0.43, 0.68),
    carry: ramp(0.62, 1),
    drop: ramp(1, 1.5),
  };
}
