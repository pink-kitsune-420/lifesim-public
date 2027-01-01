// Live in-world Home Living, Grooming, Wardrobe, Laundry & Domestic Chores engine (`home-live`).
// Drives bed/rest+alarm, bathroom mirror/shower/bath/toilet, openable wardrobe doors & outfit picking,
// laundry hamper->wash->fold, room clutter sweeping, and couch lounging (TV/mug/book/phone) across
// 2D Side, 2.5D, and 3D simultaneously.
// Setting-free, zero cross-mod imports, sparse/pruned flags, and zero `game.rng` mutation.

import type { Game, Id, Json, ModApi, World } from '@lifesim/engine';
import { containerContents, homeContainerId } from './carry';
import { cancelLiveInteraction, liveInteractionOf, startLiveInteraction, type LiveInteractionStep } from './live-interactions';
import { occupantProfileForCharacter } from './occupant-scale';
import { useWater } from './taps';
import { resolveWorldProfile } from './world-profile';

export const HOME_LIVE_FLAG = 'homeLive';
export const ROOM_CLUTTER_FLAG = 'roomClutter';

export type HomeDomain = 'bed' | 'grooming' | 'wardrobe' | 'laundry' | 'tidy' | 'couch';
export type BedMode = 'nap' | 'sleep' | 'breathe';
export type BedAttireMode = 'outfit' | 'pajamas' | 'underwear';
export type SeatFurnitureKind = 'chair' | 'armchair' | 'sofa' | 'bench' | 'stool' | 'bed' | 'shower' | 'bath' | 'toilet';
export type SeatLegStyle = 'relaxed' | 'crossed' | 'tucked';
export type LieStyle = 'curled-side' | 'supine-sprawl';
export type RestPoseId =
  | 'idle'
  | 'seated'
  | 'seated-lean'
  | 'lounging'
  | 'leaning'
  | 'lying'
  | 'lying-reclined'
  | 'couch-side'
  | 'couch-sprawl'
  | 'sleeping'
  | 'kneeling'
  | 'kneel-back'
  | 'cross-legged'
  | 'stretching'
  | 'reaching';
export type GroomingActivity = 'sink' | 'mirror' | 'shower' | 'bath' | 'toilet';
export type SinkCareAction =
  'wash-hands' | 'wash-face' | 'brush-teeth' | 'floss' | 'mouthwash' | 'full-oral' | 'cleanser' | 'acne-spot' | 'moisturizer' | 'rag-wash';
export type SinkAttireMode = 'clothed' | 'basewear' | 'uncensored';
export interface SelfCareState {
  lastHandsAt?: number;
  lastFaceAt?: number;
  lastBrushAt?: number;
  lastFlossAt?: number;
  lastMouthwashAt?: number;
  lastSkincareAt?: number;
  oralDay?: number;
  oralDone?: ('brush' | 'floss' | 'mouthwash')[];
  skinDay?: number;
  skinDone?: ('cleanser' | 'acne-spot' | 'moisturizer')[];
  acneCareStreak?: number;
}
export interface ToiletryItemDef {
  id: string;
  label: string;
  price: number;
  weightKg: number;
  description: string;
  /** The age it was first made in, when it hasn't always been about. */
  from?: string;
}
export const TOILETRY_ITEMS: readonly ToiletryItemDef[] = [
  { id: 'care.hand-soap', label: 'Hand Soap', price: 3, weightKg: 0.25, description: 'Everyday soap for clean hands and a quick sink wash.' },
  {
    id: 'care.toothbrush',
    label: 'Toothbrush & Paste',
    price: 4,
    weightKg: 0.15,
    description: 'Soft-bristle brush and mint toothpaste for daily oral care.',
  },
  {
    id: 'care.dental-floss',
    from: 'electric',
    label: 'Dental Floss',
    price: 4,
    weightKg: 0.05,
    description: 'Helps prevent cavities and toothaches between meals.',
  },
  {
    id: 'care.mouthwash',
    from: 'electric',
    label: 'Mint Mouthwash',
    price: 6,
    weightKg: 0.5,
    description: 'Freshens breath and boosts daily oral hygiene.',
  },
  {
    id: 'care.face-cleanser',
    label: 'Gentle Face Cleanser',
    price: 9,
    weightKg: 0.25,
    description: 'Foaming cleanser that clears oil and softens acne blemishes.',
  },
  {
    id: 'care.acne-gel',
    from: 'digital',
    label: 'Acne Spot Gel',
    price: 12,
    weightKg: 0.08,
    description: 'Targeted blemish gel that visibly fades active acne marks.',
  },
  {
    id: 'care.moisturizer',
    label: 'Daily Moisturizer',
    price: 11,
    weightKg: 0.2,
    description: 'Calming daily cream that leaves skin hydrated and glowing.',
  },
  {
    id: 'care.washcloth',
    label: 'Soft Washcloth',
    price: 5,
    weightKg: 0.12,
    description: 'Plush cotton rag for a thorough warm wash right at the sink.',
  },
];
export type LaundryStage = 'hamper' | 'wash' | 'fold';
export type CouchPropKind = 'none' | 'tv' | 'mug' | 'book' | 'phone';

export const BED_REST_POSES: readonly { id: RestPoseId; label: string }[] = [
  { id: 'seated', label: 'Sit on Edge' },
  { id: 'lying-reclined', label: 'Recline' },
  { id: 'lying', label: 'Lie Flat' },
  { id: 'sleeping', label: 'Sleep' },
  { id: 'stretching', label: 'Stretch' },
];

export const COUCH_REST_POSES: readonly { id: RestPoseId; label: string }[] = [
  { id: 'seated', label: 'Sit Upright' },
  { id: 'lounging', label: 'Lounge Back' },
  { id: 'seated-lean', label: 'Lean In' },
  { id: 'lying-reclined', label: 'Lie Across' },
];

export const COUCH_ROLEPLAY_POSES: readonly { id: RestPoseId; label: string }[] = [
  { id: 'kneeling', label: 'Kneel Forward' },
  { id: 'kneel-back', label: 'Kneel Back' },
  { id: 'cross-legged', label: 'Cross-Legged' },
];

export const SHOWER_REST_POSES: readonly { id: RestPoseId; label: string }[] = [
  { id: 'idle', label: 'Stand' },
  { id: 'stretching', label: 'Rinse' },
  { id: 'reaching', label: 'Scrub' },
  { id: 'leaning', label: 'Relax' },
  { id: 'lying-reclined', label: 'Soak' },
];

export interface HomeEraLabels {
  bed: string;
  alarm: string;
  sink: string;
  shower: string;
  bath: string;
  mirror: string;
  wardrobe: string;
  laundry: string;
  tidy: string;
  couch: string;
  tv: string;
  mug: string;
  book: string;
  phone: string;
}

export interface ClosetGarmentEntry {
  id: Id;
  label: string;
  slot: string;
  worn: boolean;
  colorHex: string;
  accentHex: string;
  source: 'outfit' | 'garment';
}

export interface HomeSpeciesFit {
  tradition: string;
  note: string;
  scaleFactor: number;
}

export interface HomeLiveState {
  actorId: Id;
  placeId: Id;
  roomId?: Id;
  domain: HomeDomain;
  startedAt: number;
  step: number;
  bedMode?: BedMode;
  blanketOn?: boolean;
  bedAttire?: BedAttireMode;
  bedComfortMul?: number;
  restPose?: RestPoseId;
  seatLegs?: SeatLegStyle;
  lieStyle?: LieStyle;
  seatKind?: SeatFurnitureKind;
  seatSlot?: number;
  nudgeX?: number;
  nudgeZ?: number;
  yawOffsetDeg?: number;
  targetX?: number;
  targetZ?: number;
  availableProps?: CouchPropKind[];
  alarmHour?: number;
  groomingActivity?: GroomingActivity;
  sinkAttire?: SinkAttireMode;
  doorOpen?: boolean;
  heldGarmentId?: Id;
  laundryStage?: LaundryStage;
  couchProp?: CouchPropKind;
}

export interface HomeStartCoords {
  x?: number;
  y?: number;
  z?: number;
  yaw?: number;
  roomId?: Id;
}

export interface HomeStepResult {
  done: boolean;
  state: HomeLiveState | null;
  message: string;
}

interface RoomClutterEntry {
  level: number;
  day: number;
}

const GARMENT_PALETTE: readonly [string, string][] = [
  ['#3b82f6', '#93c5fd'],
  ['#ef4444', '#fca5a5'],
  ['#10b981', '#6ee7b7'],
  ['#f59e0b', '#fde68a'],
  ['#8b5cf6', '#c4b5fd'],
  ['#ec4899', '#f9a8d4'],
  ['#64748b', '#cbd5e1'],
  ['#14b8a6', '#99f6e4'],
];

const MINUTES_PER_DAY = 24 * 60;
const DEFAULT_HOME_CLUTTER = 35;

function hashIndex(s: string, mod: number): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % mod;
}

export function garmentSwatch(id: Id): { colorHex: string; accentHex: string } {
  const [colorHex, accentHex] = GARMENT_PALETTE[hashIndex(id, GARMENT_PALETTE.length)]!;
  return { colorHex, accentHex };
}

function dayOf(world: World): number {
  return Math.floor(Math.max(0, world.time) / MINUTES_PER_DAY);
}

function homeMapOf(world: World): Record<Id, HomeLiveState> {
  const raw = world.flags[HOME_LIVE_FLAG];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as unknown as Record<Id, HomeLiveState>;
}

function clutterMapOf(world: World): Record<string, RoomClutterEntry> {
  const raw = world.flags[ROOM_CLUTTER_FLAG];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as unknown as Record<string, RoomClutterEntry>;
}

function writeState(game: Game, state: HomeLiveState): void {
  game.emit('home.live.update', { state: { ...state } });
}

function clearState(game: Game, actorId: Id): void {
  if (homeLiveOf(game.world, actorId)) game.emit('home.live.clear', { actorId });
}

function keepFpv(game: Game, actorId: Id): boolean {
  return Boolean(liveInteractionOf(game.world, actorId)?.firstPerson);
}

function currentRoomIdOf(game: Game, actorId: Id, explicit?: Id): Id | undefined {
  return explicit ?? homeLiveOf(game.world, actorId)?.roomId ?? liveInteractionOf(game.world, actorId)?.roomId;
}

/** Era-adapted labels for home living, grooming, wardrobe, laundry & chores across all 13 built-in packs. */
export function homeEraLabelsOf(world: World): HomeEraLabels {
  const kit = String(world.flags.worldKit ?? '');
  const era = resolveWorldProfile(world).eraFamily;
  if (kit === 'primitive' || era === 'medieval' || era === 'arcane') {
    return {
      bed: 'Straw Mattress & Bed',
      alarm: 'Cockcrow Bell',
      sink: era === 'arcane' ? 'Purification Basin' : kit === 'primitive' ? 'Pitcher & Bowl' : 'Wash Basin',
      shower: 'Washbasin & Pitcher',
      bath: 'Wooden Washtub',
      mirror: 'Polished Glass',
      wardrobe: 'Clothes Chest & Press',
      laundry: 'Washtub & Line',
      tidy: 'Sweep Hearth & Floor',
      couch: 'Hearthside Bench',
      tv: 'Crackling Hearth',
      mug: 'Warm Brew',
      book: 'Bound Tome',
      phone: 'Wax Ledger',
    };
  }
  if (era === 'industrial' || kit === 'steampunk' || kit === 'industrial') {
    return {
      bed: 'Iron-Frame Bed',
      alarm: 'Brass Alarm Clock',
      sink: 'Washstand Basin',
      shower: 'Brass Shower Stall',
      bath: 'Clawfoot Tub',
      mirror: 'Vanity Glass',
      wardrobe: 'Oak Wardrobe',
      laundry: 'Washboard & Mangle',
      tidy: 'Sweep & Dust',
      couch: 'Parlour Settee',
      tv: 'Radio Cabinet',
      mug: 'Hot Tea',
      book: 'Paperback',
      phone: 'Pocket Notebook',
    };
  }
  if (era === 'scifi' || kit === 'station' || kit === 'sci-fi') {
    return {
      bed: 'Sleep Pod & Bunk',
      alarm: 'Wake Chime',
      sink: 'Sanitation Basin',
      shower: 'Sonic Shower',
      bath: 'Thermal Hydro-Tub',
      mirror: 'Smart Mirror',
      wardrobe: 'Garment Locker',
      laundry: 'Fabric Recycler',
      tidy: 'Tidy Bay',
      couch: 'Lounge Sofa',
      tv: 'Holo-Screen',
      mug: 'Synth-Mug',
      book: 'Data-Pad',
      phone: 'Comms Slate',
    };
  }
  return {
    bed: 'Bed & Alarm',
    alarm: 'Alarm Clock',
    sink: 'Bathroom Sink',
    shower: 'Hot Shower',
    bath: 'Warm Bath',
    mirror: 'Bathroom Mirror',
    wardrobe: 'Wardrobe & Closet',
    laundry: 'Laundry Station',
    tidy: 'Tidy & Sweep',
    couch: 'Living Room Couch',
    tv: 'TV',
    mug: 'Warm Mug',
    book: 'Book',
    phone: 'Phone',
  };
}

/** Ergonomic body-plan & stature fit readout for home furniture. Zero RNG. */
export function homeSpeciesFitOf(game: Game, actorId: Id, domain: HomeDomain): HomeSpeciesFit {
  const profile = occupantProfileForCharacter(game, actorId);
  const scaleFactor = Math.round((profile.heightM / 1.7) * 100) / 100;
  if (profile.bodyPlan === 'quadruped') {
    return {
      tradition: 'quadruped',
      scaleFactor,
      note: domain === 'bed' ? 'Wide resting stall cleared' : 'Generous flank clearance',
    };
  }
  if (profile.bodyPlan === 'serpentine') {
    return {
      tradition: 'serpentine',
      scaleFactor,
      note: domain === 'bed' ? 'Coiled cushion posture fit' : 'Low-threshold reach fit',
    };
  }
  if (profile.bodyPlan === 'arachnid') {
    return {
      tradition: 'arachnid',
      scaleFactor,
      note: 'Wide multi-limb floor clearance',
    };
  }
  if (profile.bodyPlan === 'aquatic-fin' || profile.needs.includes('aquatic')) {
    return {
      tradition: 'aquatic',
      scaleFactor,
      note: domain === 'grooming' ? 'Hydro-basin soak ideal' : 'Moisture-safe perch fit',
    };
  }
  if (profile.needs.includes('winged')) {
    return {
      tradition: 'winged',
      scaleFactor,
      note: domain === 'couch' || domain === 'bed' ? 'Backless wingspan clearance' : 'Open shoulder room',
    };
  }
  if (profile.heightM >= 2.0) {
    return { tradition: 'tall', scaleFactor, note: `Extended ${profile.heightM.toFixed(2)} m frame clearance` };
  }
  if (profile.heightM <= 1.35) {
    return { tradition: 'petite', scaleFactor, note: `Compact ${profile.heightM.toFixed(2)} m reach fit` };
  }
  return { tradition: 'standard', scaleFactor, note: 'Standard home fit' };
}

/** Read an actor's active live home state, or `null` when idle. */
export function homeLiveOf(world: World, actorId: Id): HomeLiveState | null {
  const s = homeMapOf(world)[actorId];
  return s && typeof s === 'object' ? s : null;
}

/** Read current clutter `0..100` for a room (defaults to 35 for untouched home rooms each day). */
export function roomClutterOf(world: World, placeId: Id, roomId = 'living'): number {
  const key = `${placeId}:${roomId}`;
  const entry = clutterMapOf(world)[key];
  if (entry && entry.day === dayOf(world)) return Math.max(0, Math.min(100, entry.level));
  const place = world.places[placeId];
  if (!place) return 0;
  return place.tags.includes('home') || place.kind === 'home' ? DEFAULT_HOME_CLUTTER : 0;
}

/** List outfits & modular garments visible inside the open closet/wardrobe. Zero RNG. */
export function closetGarmentsOf(game: Game, actorId: Id = game.player.id): ClosetGarmentEntry[] {
  const ch = game.world.characters[actorId];
  if (!ch) return [];
  const entries: ClosetGarmentEntry[] = [];
  const seen = new Set<string>();
  const wearingOutfit = (ch.flags.wearing as string | undefined) ?? 'casual-clothes';
  const wornSlots = (ch.flags.worn as Record<string, string> | undefined) ?? {};
  const wornSet = new Set(Object.values(wornSlots));

  const outfitReg = game.content.customRegistry<{ id: string; wear?: string; label?: string }>('outfits');
  if (outfitReg) {
    for (const o of outfitReg.all()) {
      const owned = o.id === 'casual-clothes' || (ch.inventory[o.id] ?? 0) > 0 || wearingOutfit === o.id;
      if (!owned || seen.has(`outfit:${o.id}`)) continue;
      seen.add(`outfit:${o.id}`);
      const swatch = garmentSwatch(o.id);
      entries.push({
        id: o.id,
        label: o.label ?? (o.wear ? o.wear.charAt(0).toUpperCase() + o.wear.slice(1) : o.id),
        slot: 'outfit',
        worn: wearingOutfit === o.id,
        ...swatch,
        source: 'outfit',
      });
    }
  }

  const garmentReg = game.content.customRegistry<{ id: string; slot: string; label: string; wear?: string }>('garments');
  const closetId = ch.homeId && ch.location === ch.homeId ? homeContainerId(ch.homeId, 'closet') : undefined;
  const closetContents = closetId ? containerContents(game, closetId) : {};
  if (garmentReg) {
    for (const g of garmentReg.all()) {
      const owned = (ch.inventory[g.id] ?? 0) > 0 || wornSet.has(g.id) || (closetContents[g.id] ?? 0) > 0;
      if (!owned || seen.has(`garment:${g.id}`)) continue;
      seen.add(`garment:${g.id}`);
      const swatch = garmentSwatch(g.id);
      entries.push({
        id: g.id,
        label: g.label,
        slot: g.slot,
        worn: wornSlots[g.slot] === g.id,
        ...swatch,
        source: 'garment',
      });
    }
  }

  if (entries.length === 0) {
    entries.push({
      id: 'casual-clothes',
      label: 'Everyday clothes',
      slot: 'outfit',
      worn: true,
      ...garmentSwatch('casual-clothes'),
      source: 'outfit',
    });
  }
  return entries;
}

function addConditionIfRegistered(game: Game, actorId: Id, conditionId: string, hours: number): void {
  if (game.content.conditions.get(conditionId)) {
    game.addCondition(actorId, conditionId, hours);
  }
}

function finishDomain(game: Game, actorId: Id): void {
  clearState(game, actorId);
  if (actorId === game.player.id) cancelLiveInteraction(game, actorId);
}

// ---- Bed & Rest -------------------------------------------------------------------------------

function bedStepsFor(mode: BedMode, labels: HomeEraLabels): LiveInteractionStep[] {
  if (mode === 'breathe') {
    return [
      { id: 'settle', label: 'Settle on bed', clip: 'lie-down', propKind: 'bed-blanket', vfx: 'none', minutes: 5 },
      { id: 'breathe', label: 'Calm breathing', clip: 'lie-down', propKind: 'bed-blanket', foley: 'complete', vfx: 'shimmer', minutes: 10 },
    ];
  }
  const restMinutes = mode === 'nap' ? 50 : 410;
  return [
    { id: 'climb-in', label: 'Climb in & pull blanket', clip: 'lie-down', propKind: 'bed-blanket', vfx: 'none', minutes: 5 },
    { id: 'rest', label: mode === 'nap' ? 'Nap gently' : 'Deep sleep', clip: 'lie-down', propKind: 'bed-blanket', vfx: 'none', minutes: restMinutes },
    {
      id: 'alarm',
      label: `${labels.alarm} wake`,
      clip: 'sit-lean',
      propKind: 'bed-blanket',
      foley: 'alarm-chime',
      vfx: 'shimmer',
      minutes: 5,
    },
  ];
}

export function startBedLive(
  game: Game,
  actorId: Id = game.player.id,
  opts: HomeStartCoords & { mode?: BedMode; alarmHour?: number; seatKind?: SeatFurnitureKind } = {},
): HomeLiveState {
  const actor = game.world.characters[actorId];
  const placeId = actor?.location ?? game.player.location;
  const labels = homeEraLabelsOf(game.world);
  const mode: BedMode = opts.mode ?? 'nap';
  const alarmHour = Math.max(5, Math.min(10, Math.round(opts.alarmHour ?? 7)));
  const roomId = currentRoomIdOf(game, actorId, opts.roomId);
  const state: HomeLiveState = {
    actorId,
    placeId,
    ...(roomId ? { roomId } : {}),
    domain: 'bed',
    startedAt: game.world.time,
    step: 0,
    bedMode: mode,
    blanketOn: false,
    bedAttire: 'outfit',
    bedComfortMul: 1.0,
    restPose: mode === 'sleep' ? 'sleeping' : 'lying-reclined',
    seatKind: opts.seatKind ?? 'bed',
    seatSlot: 0,
    nudgeX: 0,
    nudgeZ: 0,
    yawOffsetDeg: 0,
    ...(opts.x !== undefined ? { targetX: opts.x } : {}),
    ...(opts.z !== undefined ? { targetZ: opts.z } : {}),
    alarmHour,
  };
  writeState(game, state);
  if (actorId === game.player.id) {
    startLiveInteraction(game, {
      actorId,
      stationKind: 'bed',
      stationId: `${placeId}:bed`,
      label: labels.bed,
      placeId,
      ...(roomId ? { roomId } : {}),
      focusCamera: false,
      firstPerson: keepFpv(game, actorId),
      ...(opts.x !== undefined ? { x: opts.x } : {}),
      ...(opts.y !== undefined ? { y: opts.y } : {}),
      ...(opts.z !== undefined ? { z: opts.z } : {}),
      ...(opts.yaw !== undefined ? { yaw: opts.yaw } : {}),
      steps: bedStepsFor(mode, labels),
    });
  }
  return state;
}

export function setBedMode(game: Game, actorId: Id, mode: BedMode): HomeLiveState | null {
  const cur = homeLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'bed') return null;
  const next: HomeLiveState = { ...cur, bedMode: mode };
  writeState(game, next);
  if (actorId === game.player.id) {
    const labels = homeEraLabelsOf(game.world);
    const live = liveInteractionOf(game.world, actorId);
    startLiveInteraction(game, {
      actorId,
      stationKind: 'bed',
      stationId: live?.stationId ?? `${cur.placeId}:bed`,
      label: labels.bed,
      placeId: cur.placeId,
      ...(cur.roomId ? { roomId: cur.roomId } : {}),
      focusCamera: false,
      firstPerson: Boolean(live?.firstPerson),
      x: live?.x ?? 0,
      y: live?.y ?? 0,
      z: live?.z ?? 0,
      ...(live?.yaw !== undefined ? { yaw: live.yaw } : {}),
      steps: bedStepsFor(mode, labels),
    });
  }
  return next;
}

export function setBedAlarm(game: Game, actorId: Id, alarmHour: number): HomeLiveState | null {
  const cur = homeLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'bed') return null;
  const clamped = Math.max(5, Math.min(10, Math.round(alarmHour)));
  const next: HomeLiveState = { ...cur, alarmHour: clamped };
  writeState(game, next);
  return next;
}

/** Toggle the optional soft blanket draped over the character on the real bed (zero RNG mutation). */
export function toggleBedBlanket(game: Game, actorId: Id, on?: boolean): HomeLiveState | null {
  const cur = homeLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'bed') return null;
  const next: HomeLiveState = { ...cur, blanketOn: on ?? !cur.blanketOn };
  writeState(game, next);
  return next;
}

const BED_ATTIRE_COMFORT: Readonly<Record<BedAttireMode, number>> = {
  outfit: 1.0,
  underwear: 1.12,
  pajamas: 1.18,
};

/** Switch bedtime attire (`outfit` | `pajamas` | `underwear`) and apply fabric comfort bonus (zero RNG mutation). */
export function setBedAttire(game: Game, actorId: Id, attire: BedAttireMode): HomeLiveState | null {
  const cur = homeLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'bed') return null;
  const next: HomeLiveState = { ...cur, bedAttire: attire, bedComfortMul: BED_ATTIRE_COMFORT[attire] ?? 1.0 };
  writeState(game, next);
  return next;
}

export function stepBedLive(game: Game, actorId: Id = game.player.id, opts?: { finish?: boolean }): HomeStepResult {
  const cur = homeLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'bed') return { done: true, state: null, message: '' };
  const mode: BedMode = cur.bedMode ?? 'sleep';
  const totalSteps = mode === 'breathe' ? 2 : 3;
  const nextStep = opts?.finish ? totalSteps : cur.step + 1;

  if (nextStep < totalSteps) {
    const updated: HomeLiveState = { ...cur, step: nextStep };
    writeState(game, updated);
    if (actorId === game.player.id && liveInteractionOf(game.world, actorId)) {
      game.emit('world.interact.step', { actorId, stepIndex: nextStep, progress: Math.round((nextStep / totalSteps) * 100) / 100 });
    }
    return { done: false, state: updated, message: nextStep === 1 ? 'Pulled the blanket up and breathing slowly.' : 'Alarm chiming softly.' };
  }

  const mins = mode === 'nap' ? 60 : mode === 'breathe' ? 15 : 420;
  if (mode === 'nap') {
    game.addStats(actorId, { 'need.energy': 32 });
  } else if (mode === 'breathe') {
    game.addStats(actorId, { 'need.energy': 12, 'need.fun': 10 });
  } else {
    game.addStats(actorId, { 'need.energy': 75 });
    addConditionIfRegistered(game, actorId, 'well-rested', 10);
  }
  game.advance(mins);
  const alarmStr = `${String(cur.alarmHour ?? 7).padStart(2, '0')}:00`;
  const message =
    mode === 'nap'
      ? 'You wake from a restful nap feeling refreshed.'
      : mode === 'breathe'
        ? 'Calm breathing eased the tension from your shoulders.'
        : `You wake rested to your ${alarmStr} alarm.`;
  game.narrate(message, 'info');
  finishDomain(game, actorId);
  return { done: true, state: null, message };
}

// ---- Grooming (Mirror / Shower / Bath / Toilet) -----------------------------------------------

function groomingStepsFor(activity: GroomingActivity, labels: HomeEraLabels): LiveInteractionStep[] {
  if (activity === 'sink') {
    return [
      { id: 'wash', label: labels.sink, clip: 'wash-scrub', propKind: 'mirror-vanity', foley: 'splash', vfx: 'suds', minutes: 3 },
      { id: 'rinse', label: 'Rinse & pat dry', clip: 'shower-wash', propKind: 'mirror-vanity', foley: 'complete', vfx: 'shimmer', minutes: 2 },
    ];
  }
  if (activity === 'mirror') {
    return [
      { id: 'face', label: 'Splash face & rinse', clip: 'shower-wash', propKind: 'mirror-vanity', foley: 'splash', vfx: 'droplets', minutes: 4 },
      {
        id: 'brush',
        label: 'Brush teeth & tidy',
        clip: 'shower-wash',
        propKind: 'mirror-vanity',
        foley: 'complete',
        vfx: 'shimmer',
        minutes: 6,
      },
    ];
  }
  if (activity === 'bath') {
    return [
      {
        id: 'soak',
        label: `Warm ${labels.bath.toLowerCase()} soak`,
        clip: 'lie-down',
        propKind: 'shower-booth',
        foley: 'shower-water',
        vfx: 'steam',
        minutes: 18,
      },
      { id: 'dry', label: 'Towel dry', clip: 'fold-laundry', propKind: 'shower-booth', foley: 'complete', vfx: 'shimmer', minutes: 4 },
    ];
  }
  if (activity === 'toilet') {
    return [
      { id: 'use', label: 'Use restroom', clip: 'sit-lean', propKind: 'toilet-seat', foley: 'splash', vfx: 'none', minutes: 3 },
      { id: 'hands', label: 'Wash hands', clip: 'wash-scrub', propKind: 'sink', foley: 'splash', vfx: 'suds', minutes: 2 },
    ];
  }
  return [
    { id: 'lather', label: 'Lather & rinse', clip: 'shower-wash', propKind: 'shower-booth', foley: 'shower-water', vfx: 'steam', minutes: 10 },
    { id: 'dry', label: 'Towel dry', clip: 'fold-laundry', propKind: 'shower-booth', foley: 'complete', vfx: 'shimmer', minutes: 4 },
  ];
}

export function ensureStarterToiletries(game: Game, actorId: Id = game.player.id): void {
  const actor = game.world.characters[actorId];
  if (!actor || actor.flags.starterToiletriesSeeded) return;
  if (!game.has(actorId, 'care.hand-soap')) game.give(actorId, 'care.hand-soap', 1);
  if (!game.has(actorId, 'care.toothbrush')) game.give(actorId, 'care.toothbrush', 1);
  game.setFlag(actorId, 'starterToiletriesSeeded', true);
}

export function selfCareOf(world: World, actorId: Id): SelfCareState {
  const raw = world.characters[actorId]?.flags.selfCare as Partial<SelfCareState> | undefined;
  const today = dayOf(world);
  if (!raw || typeof raw !== 'object') return { oralDay: today, oralDone: [], skinDay: today, skinDone: [], acneCareStreak: 0 };
  return {
    ...raw,
    oralDay: today,
    oralDone: raw.oralDay === today && Array.isArray(raw.oralDone) ? [...raw.oralDone] : [],
    skinDay: today,
    skinDone: raw.skinDay === today && Array.isArray(raw.skinDone) ? [...raw.skinDone] : [],
    acneCareStreak: typeof raw.acneCareStreak === 'number' ? raw.acneCareStreak : 0,
  };
}

function reduceAcneMarks(game: Game, actorId: Id, delta: number): number {
  const ch = game.world.characters[actorId];
  const vl = ch?.flags.visualLook as Record<string, unknown> | undefined;
  if (!ch || !vl || typeof vl !== 'object') return 0;
  const nextLook: Record<string, unknown> = { ...vl };
  let changed = 0;
  const dayBump = Math.max(1, Math.round(delta * 6));
  for (let i = 1; i <= 8; i++) {
    const slot = `skinMark${i}`;
    const raw = nextLook[slot];
    if (typeof raw !== 'string' || !raw.startsWith('7.')) continue;
    const parts = raw.split('.');
    const daysIdx = parts.length - 1;
    const curDays = parseInt(parts[daysIdx] ?? '0', 36);
    const nextDays = Number.isFinite(curDays) ? curDays + dayBump : dayBump;
    if (nextDays >= 7) {
      delete nextLook[slot];
    } else {
      parts[daysIdx] = Math.min(730, nextDays).toString(36);
      nextLook[slot] = parts.join('.');
    }
    changed++;
  }
  if (changed > 0) game.setFlag(actorId, 'visualLook', nextLook as Json);
  return changed;
}

function easeToothache(game: Game, actorId: Id, hoursReduced: number): boolean {
  const ch = game.world.characters[actorId];
  const med = ch?.flags.medicalState as { ailments?: Record<string, { defId: string; hoursLeft: number }> } | undefined;
  if (!ch || !med?.ailments) return false;
  let changed = false;
  const nextAilments = { ...med.ailments };
  for (const [k, a] of Object.entries(nextAilments)) {
    if (a?.defId !== 'ail.dental-toothache') continue;
    const left = (a.hoursLeft ?? 0) - hoursReduced;
    if (left <= 0) delete nextAilments[k];
    else nextAilments[k] = { ...a, hoursLeft: left };
    changed = true;
  }
  if (changed) game.setFlag(actorId, 'medicalState', { ...med, ailments: nextAilments } as unknown as Json);
  return changed;
}

export function setSinkAttire(game: Game, actorId: Id, attire: SinkAttireMode): HomeLiveState | null {
  const cur = homeLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'grooming') return null;
  const age = game.world.characters[actorId]?.age ?? 0;
  const safeAttire: SinkAttireMode = attire === 'uncensored' && age < 18 ? 'basewear' : attire;
  const next: HomeLiveState = { ...cur, sinkAttire: safeAttire };
  writeState(game, next);
  return next;
}

export function performSinkCare(
  game: Game,
  actorId: Id,
  action: SinkCareAction,
): { ok: boolean; message: string; acneCleared?: number; usedProduct?: string } {
  const ch = game.world.characters[actorId];
  if (!ch) return { ok: false, message: 'Character not found.' };
  ensureStarterToiletries(game, actorId);
  const placeId = ch.location ?? game.player.location;
  const has = (id: string) => game.has(actorId, id);
  const cur = selfCareOf(game.world, actorId);
  const oralDone = new Set(cur.oralDone ?? []);
  const skinDone = new Set(cur.skinDone ?? []);
  const now = game.world.time;
  let message = 'Fresh and clean.';
  let acneCleared = 0;
  let usedProduct: string | undefined;

  if (action === 'wash-hands') {
    const soap = has('care.hand-soap');
    usedProduct = soap ? 'Hand Soap' : undefined;
    game.addStats(actorId, { 'need.hygiene': soap ? 16 : 12 });
    useWater(game, placeId, 1);
    game.advance(2);
    cur.lastHandsAt = now;
    message = soap ? 'Washed hands thoroughly with soap and warm water.' : 'Rinsed hands clean under warm water.';
  } else if (action === 'wash-face') {
    const cleanser = has('care.face-cleanser');
    usedProduct = cleanser ? 'Gentle Face Cleanser' : undefined;
    acneCleared = reduceAcneMarks(game, actorId, cleanser ? 0.2 : 0.12);
    game.addStats(actorId, { 'need.hygiene': cleanser ? 18 : 14, 'need.fun': 3 });
    useWater(game, placeId, 2);
    game.advance(3);
    cur.lastFaceAt = now;
    message =
      acneCleared > 0
        ? `Washed face cleanly — ${acneCleared} blemish${acneCleared === 1 ? '' : 'es'} calmed.`
        : 'Splashed cool water over your face — feeling awake.';
  } else if (action === 'brush-teeth') {
    const brush = has('care.toothbrush');
    usedProduct = brush ? 'Toothbrush & Paste' : undefined;
    oralDone.add('brush');
    easeToothache(game, actorId, brush ? 12 : 6);
    game.addStats(actorId, { 'need.hygiene': brush ? 8 : 5, 'need.fun': 4 });
    useWater(game, placeId, 1);
    game.advance(3);
    cur.lastBrushAt = now;
    message = brush ? 'Brushed teeth thoroughly — minty clean.' : 'Quick rinse and brush.';
  } else if (action === 'floss') {
    const floss = has('care.dental-floss');
    usedProduct = floss ? 'Dental Floss' : undefined;
    oralDone.add('floss');
    easeToothache(game, actorId, floss ? 10 : 4);
    game.addStats(actorId, { 'need.hygiene': floss ? 6 : 3 });
    game.advance(2);
    cur.lastFlossAt = now;
    message = floss ? 'Flossed carefully — gums feel fresh.' : 'Cleared between teeth with a careful rinse.';
  } else if (action === 'mouthwash') {
    const wash = has('care.mouthwash');
    usedProduct = wash ? 'Mint Mouthwash' : undefined;
    oralDone.add('mouthwash');
    easeToothache(game, actorId, wash ? 8 : 3);
    game.addStats(actorId, { 'need.hygiene': wash ? 5 : 2, 'need.fun': wash ? 4 : 1 });
    game.advance(1);
    cur.lastMouthwashAt = now;
    message = wash ? 'Swished mint mouthwash — fresh breath!' : 'Swished cool water — feeling fresher.';
  } else if (action === 'full-oral') {
    oralDone.add('brush');
    oralDone.add('floss');
    oralDone.add('mouthwash');
    easeToothache(game, actorId, 24);
    addConditionIfRegistered(game, actorId, 'groomed', 8);
    game.addStats(actorId, { 'need.hygiene': 16, 'need.fun': 7 });
    useWater(game, placeId, 2);
    game.advance(5);
    cur.lastBrushAt = now;
    cur.lastFlossAt = now;
    cur.lastMouthwashAt = now;
    message = 'Full oral care complete — brushed, flossed & rinsed!';
  } else if (action === 'cleanser') {
    const prod = has('care.face-cleanser');
    usedProduct = prod ? 'Gentle Face Cleanser' : undefined;
    skinDone.add('cleanser');
    acneCleared = reduceAcneMarks(game, actorId, prod ? 0.25 : 0.1);
    game.addStats(actorId, { 'need.hygiene': prod ? 12 : 8, 'need.fun': 3 });
    useWater(game, placeId, 2);
    game.advance(3);
    cur.lastSkincareAt = now;
    message = prod ? 'Cleansed pores gently with face cleanser.' : 'Washed face thoroughly with warm water.';
  } else if (action === 'acne-spot') {
    const prod = has('care.acne-gel');
    usedProduct = prod ? 'Acne Spot Gel' : undefined;
    skinDone.add('acne-spot');
    acneCleared = reduceAcneMarks(game, actorId, prod ? 0.35 : 0.15);
    cur.acneCareStreak = (cur.acneCareStreak ?? 0) + 1;
    game.addStats(actorId, { 'need.fun': 4 });
    game.advance(2);
    cur.lastSkincareAt = now;
    message =
      acneCleared > 0
        ? `Applied ${prod ? 'Acne Spot Gel' : 'cool compress'} — ${acneCleared} blemish${acneCleared === 1 ? '' : 'es'} improved.`
        : `Completed targeted skin care (${prod ? 'Acne Spot Gel' : 'warm/cool compress'}).`;
  } else if (action === 'moisturizer') {
    const prod = has('care.moisturizer');
    usedProduct = prod ? 'Daily Moisturizer' : undefined;
    skinDone.add('moisturizer');
    addConditionIfRegistered(game, actorId, 'groomed', prod ? 12 : 6);
    game.addStats(actorId, { 'need.hygiene': 5, 'need.fun': prod ? 6 : 3 });
    game.advance(2);
    cur.lastSkincareAt = now;
    message = prod ? 'Applied Daily Moisturizer — soft, calm skin!' : 'Patted face dry gently.';
  } else if (action === 'rag-wash') {
    const cloth = has('care.washcloth');
    usedProduct = cloth ? 'Soft Washcloth' : undefined;
    game.addStats(actorId, { 'need.hygiene': cloth ? 54 : 42, 'need.fun': 6 });
    useWater(game, placeId, 4);
    game.advance(8);
    cur.lastHandsAt = now;
    cur.lastFaceAt = now;
    message = cloth ? 'Warm washcloth sink bath — completely freshened up.' : 'Freshened up thoroughly at the sink with a damp rag.';
  }

  const nextState: SelfCareState = {
    ...cur,
    oralDay: dayOf(game.world),
    oralDone: [...oralDone],
    skinDay: dayOf(game.world),
    skinDone: [...skinDone],
  };
  game.setFlag(actorId, 'selfCare', nextState as unknown as Json);
  game.narrate(message, 'info');
  return { ok: true, message, ...(acneCleared > 0 ? { acneCleared } : {}), ...(usedProduct ? { usedProduct } : {}) };
}

export function startGroomingLive(
  game: Game,
  actorId: Id = game.player.id,
  opts: HomeStartCoords & { activity?: GroomingActivity; seatKind?: SeatFurnitureKind } = {},
): HomeLiveState {
  const actor = game.world.characters[actorId];
  const placeId = actor?.location ?? game.player.location;
  const labels = homeEraLabelsOf(game.world);
  const activity: GroomingActivity = opts.activity ?? 'mirror';
  const roomId = currentRoomIdOf(game, actorId, opts.roomId);
  const inStall = activity === 'shower' || activity === 'bath' || activity === 'toilet';
  if (activity === 'sink') ensureStarterToiletries(game, actorId);
  const state: HomeLiveState = {
    actorId,
    placeId,
    ...(roomId ? { roomId } : {}),
    domain: 'grooming',
    startedAt: game.world.time,
    step: 0,
    groomingActivity: activity,
    ...(activity === 'sink' ? { sinkAttire: 'clothed' as SinkAttireMode } : {}),
    ...(opts.x !== undefined ? { targetX: opts.x } : {}),
    ...(opts.z !== undefined ? { targetZ: opts.z } : {}),
    ...(inStall
      ? {
          restPose: activity === 'bath' ? 'lying-reclined' : activity === 'toilet' ? 'seated' : 'idle',
          seatKind: opts.seatKind ?? activity,
          seatSlot: 0,
          nudgeX: 0,
          nudgeZ: 0,
          yawOffsetDeg: 0,
        }
      : {}),
  };
  writeState(game, state);
  const label =
    activity === 'sink'
      ? labels.sink
      : activity === 'mirror'
        ? labels.mirror
        : activity === 'bath'
          ? labels.bath
          : activity === 'toilet'
            ? 'Restroom'
            : labels.shower;
  if (actorId === game.player.id) {
    startLiveInteraction(game, {
      actorId,
      stationKind: 'grooming',
      stationId: `${placeId}:grooming`,
      label,
      placeId,
      ...(roomId ? { roomId } : {}),
      focusCamera: true,
      firstPerson: keepFpv(game, actorId),
      ...(opts.x !== undefined ? { x: opts.x } : {}),
      ...(opts.y !== undefined ? { y: opts.y } : {}),
      ...(opts.z !== undefined ? { z: opts.z } : {}),
      ...(opts.yaw !== undefined ? { yaw: opts.yaw } : {}),
      steps: groomingStepsFor(activity, labels),
    });
  }
  return state;
}

export function setGroomingActivity(game: Game, actorId: Id, activity: GroomingActivity): HomeLiveState | null {
  const cur = homeLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'grooming') return null;
  if (activity === 'sink') ensureStarterToiletries(game, actorId);
  const next: HomeLiveState = {
    ...cur,
    groomingActivity: activity,
    step: 0,
    ...(activity === 'sink' && !cur.sinkAttire ? { sinkAttire: 'clothed' as SinkAttireMode } : {}),
  };
  writeState(game, next);
  if (actorId === game.player.id) {
    const labels = homeEraLabelsOf(game.world);
    const live = liveInteractionOf(game.world, actorId);
    const label =
      activity === 'sink'
        ? labels.sink
        : activity === 'mirror'
          ? labels.mirror
          : activity === 'bath'
            ? labels.bath
            : activity === 'toilet'
              ? 'Restroom'
              : labels.shower;
    startLiveInteraction(game, {
      actorId,
      stationKind: 'grooming',
      stationId: live?.stationId ?? `${cur.placeId}:grooming`,
      label,
      placeId: cur.placeId,
      ...(cur.roomId ? { roomId: cur.roomId } : {}),
      focusCamera: true,
      firstPerson: Boolean(live?.firstPerson),
      x: live?.x ?? 0,
      y: live?.y ?? 0,
      z: live?.z ?? 0,
      ...(live?.yaw !== undefined ? { yaw: live.yaw } : {}),
      steps: groomingStepsFor(activity, labels),
    });
  }
  return next;
}

export function stepGroomingLive(game: Game, actorId: Id = game.player.id, opts?: { finish?: boolean }): HomeStepResult {
  const cur = homeLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'grooming') return { done: true, state: null, message: '' };
  const activity: GroomingActivity = cur.groomingActivity ?? 'mirror';
  const totalSteps = 2;
  const nextStep = opts?.finish ? totalSteps : cur.step + 1;

  if (nextStep < totalSteps) {
    const updated: HomeLiveState = { ...cur, step: nextStep };
    writeState(game, updated);
    if (actorId === game.player.id && liveInteractionOf(game.world, actorId)) {
      game.emit('world.interact.step', { actorId, stepIndex: nextStep, progress: 0.5 });
    }
    return {
      done: false,
      state: updated,
      message: activity === 'mirror' ? 'Brushing teeth and tidying up.' : 'Rinsing off and grabbing a clean towel.',
    };
  }

  let message = 'Fresh and ready.';
  if (activity === 'mirror') {
    game.addStats(actorId, { 'need.hygiene': 35, 'need.fun': 6 });
    addConditionIfRegistered(game, actorId, 'groomed', 10);
    game.advance(10);
    message = 'Face washed, teeth brushed, hair neat — looking sharp.';
  } else if (activity === 'bath') {
    game.addStats(actorId, { 'need.hygiene': 80, 'need.fun': 12, 'need.energy': 8 });
    useWater(game, cur.placeId, 16);
    game.advance(22);
    message = 'A warm, steaming soak leaves you deeply relaxed and spotless.';
  } else if (activity === 'toilet') {
    game.addStats(actorId, { 'need.hygiene': 20 });
    useWater(game, cur.placeId, 3);
    game.advance(5);
    message = 'All set, hands washed cleanly.';
  } else {
    game.addStats(actorId, { 'need.hygiene': 100, 'need.fun': 4 });
    useWater(game, cur.placeId, 12);
    game.advance(14);
    message = 'Hot water and a clean towel — completely refreshed.';
  }
  game.narrate(message, 'info');
  finishDomain(game, actorId);
  return { done: true, state: null, message };
}

// ---- Wardrobe & Dressing ----------------------------------------------------------------------

export function startWardrobeLive(game: Game, actorId: Id = game.player.id, opts: HomeStartCoords = {}): HomeLiveState {
  const actor = game.world.characters[actorId];
  const placeId = actor?.location ?? game.player.location;
  const labels = homeEraLabelsOf(game.world);
  const roomId = currentRoomIdOf(game, actorId, opts.roomId);
  const state: HomeLiveState = {
    actorId,
    placeId,
    ...(roomId ? { roomId } : {}),
    domain: 'wardrobe',
    startedAt: game.world.time,
    step: 0,
    doorOpen: true,
  };
  writeState(game, state);
  if (actorId === game.player.id) {
    startLiveInteraction(game, {
      actorId,
      stationKind: 'wardrobe',
      stationId: `${placeId}:wardrobe`,
      label: labels.wardrobe,
      placeId,
      ...(roomId ? { roomId } : {}),
      focusCamera: true,
      firstPerson: keepFpv(game, actorId),
      ...(opts.x !== undefined ? { x: opts.x } : {}),
      ...(opts.y !== undefined ? { y: opts.y } : {}),
      ...(opts.z !== undefined ? { z: opts.z } : {}),
      ...(opts.yaw !== undefined ? { yaw: opts.yaw } : {}),
      steps: [
        { id: 'open', label: 'Open doors', clip: 'open-door', propKind: 'wardrobe-doors', foley: 'door-creak', vfx: 'none', minutes: 1 },
        {
          id: 'change',
          label: 'Pick & wear outfit',
          clip: 'fold-laundry',
          propKind: 'wardrobe-doors',
          foley: 'complete',
          vfx: 'shimmer',
          minutes: 3,
        },
      ],
    });
  }
  return state;
}

export function toggleWardrobeDoors(game: Game, actorId: Id = game.player.id): HomeLiveState | null {
  const cur = homeLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'wardrobe') return null;
  const next: HomeLiveState = { ...cur, doorOpen: !cur.doorOpen };
  writeState(game, next);
  return next;
}

export function wearClosetItem(game: Game, actorId: Id, itemId: Id, slot: string): HomeStepResult {
  if (slot === 'outfit') {
    if (game.content.events.get('style.wear')) {
      game.emit('style.wear', { who: actorId, outfit: itemId });
    } else {
      game.emit('home.outfit.fallback', { who: actorId, itemId, slot });
    }
  } else if (game.content.events.get('style.equip')) {
    game.emit('style.equip', { who: actorId, slot, garment: itemId });
  } else {
    game.emit('home.outfit.fallback', { who: actorId, itemId, slot });
  }
  const cur = homeLiveOf(game.world, actorId);
  const updated: HomeLiveState | null = cur && cur.domain === 'wardrobe' ? { ...cur, heldGarmentId: itemId, doorOpen: true, step: 1 } : cur;
  if (updated) writeState(game, updated);
  const message = `Changed into ${itemId.replace(/-/g, ' ')}.`;
  game.narrate(message, 'info');
  return { done: false, state: updated, message };
}

// ---- Laundry ----------------------------------------------------------------------------------

const LAUNDRY_ORDER: readonly LaundryStage[] = ['hamper', 'wash', 'fold'];

export function startLaundryLive(game: Game, actorId: Id = game.player.id, opts: HomeStartCoords = {}): HomeLiveState {
  const actor = game.world.characters[actorId];
  const placeId = actor?.location ?? game.player.location;
  const labels = homeEraLabelsOf(game.world);
  const roomId = currentRoomIdOf(game, actorId, opts.roomId);
  const state: HomeLiveState = {
    actorId,
    placeId,
    ...(roomId ? { roomId } : {}),
    domain: 'laundry',
    startedAt: game.world.time,
    step: 0,
    laundryStage: 'hamper',
  };
  writeState(game, state);
  if (actorId === game.player.id) {
    startLiveInteraction(game, {
      actorId,
      stationKind: 'laundry',
      stationId: `${placeId}:laundry`,
      label: labels.laundry,
      placeId,
      ...(roomId ? { roomId } : {}),
      focusCamera: false,
      firstPerson: keepFpv(game, actorId),
      ...(opts.x !== undefined ? { x: opts.x } : {}),
      ...(opts.y !== undefined ? { y: opts.y } : {}),
      ...(opts.z !== undefined ? { z: opts.z } : {}),
      ...(opts.yaw !== undefined ? { yaw: opts.yaw } : {}),
      steps: [
        { id: 'hamper', label: 'Gather from hamper', clip: 'carry-tray', propKind: 'laundry-station', foley: 'clink', vfx: 'none', minutes: 3 },
        { id: 'wash', label: 'Wash & scrub', clip: 'wash-scrub', propKind: 'laundry-station', foley: 'splash', vfx: 'suds', minutes: 10 },
        { id: 'fold', label: 'Hang & fold neatly', clip: 'fold-laundry', propKind: 'laundry-station', foley: 'complete', vfx: 'shimmer', minutes: 5 },
      ],
    });
  }
  return state;
}

export function stepLaundryLive(game: Game, actorId: Id = game.player.id, opts?: { finish?: boolean }): HomeStepResult {
  const cur = homeLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'laundry') return { done: true, state: null, message: '' };
  const idx = Math.max(0, LAUNDRY_ORDER.indexOf(cur.laundryStage ?? 'hamper'));
  const nextIdx = opts?.finish ? LAUNDRY_ORDER.length : idx + 1;

  if (nextIdx < LAUNDRY_ORDER.length) {
    const nextStage = LAUNDRY_ORDER[nextIdx]!;
    const updated: HomeLiveState = { ...cur, laundryStage: nextStage, step: nextIdx };
    writeState(game, updated);
    if (actorId === game.player.id && liveInteractionOf(game.world, actorId)) {
      game.emit('world.interact.step', { actorId, stepIndex: nextIdx, progress: Math.round((nextIdx / LAUNDRY_ORDER.length) * 100) / 100 });
    }
    return {
      done: false,
      state: updated,
      message: nextStage === 'wash' ? 'Clothes loaded into the wash.' : 'Warm and fresh — folding neatly.',
    };
  }

  if (game.content.events.get('style.washed')) {
    game.emit('style.washed', { who: actorId });
  }
  useWater(game, cur.placeId, 20);
  game.addStats(actorId, { 'need.fun': 8 });
  game.advance(18);
  const message = 'Laundry washed, dried, and folded cleanly.';
  game.narrate(message, 'info');
  finishDomain(game, actorId);
  return { done: true, state: null, message };
}

// ---- Tidy & Sweep -----------------------------------------------------------------------------

export function startTidyLive(game: Game, actorId: Id = game.player.id, opts: HomeStartCoords = {}): HomeLiveState {
  const actor = game.world.characters[actorId];
  const placeId = actor?.location ?? game.player.location;
  const labels = homeEraLabelsOf(game.world);
  const roomId = currentRoomIdOf(game, actorId, opts.roomId) ?? 'living';
  const state: HomeLiveState = {
    actorId,
    placeId,
    roomId,
    domain: 'tidy',
    startedAt: game.world.time,
    step: 0,
  };
  writeState(game, state);
  if (actorId === game.player.id) {
    startLiveInteraction(game, {
      actorId,
      stationKind: 'tidy',
      stationId: `${placeId}:tidy`,
      label: labels.tidy,
      placeId,
      roomId,
      focusCamera: false,
      firstPerson: keepFpv(game, actorId),
      ...(opts.x !== undefined ? { x: opts.x } : {}),
      ...(opts.y !== undefined ? { y: opts.y } : {}),
      ...(opts.z !== undefined ? { z: opts.z } : {}),
      ...(opts.yaw !== undefined ? { yaw: opts.yaw } : {}),
    });
  }
  return state;
}

export function stepTidyLive(game: Game, actorId: Id = game.player.id, opts?: { finish?: boolean }): HomeStepResult {
  const cur = homeLiveOf(game.world, actorId);
  const placeId = cur?.placeId ?? game.world.characters[actorId]?.location ?? game.player.location;
  const roomId = cur?.roomId ?? 'living';
  const before = roomClutterOf(game.world, placeId, roomId);
  const after = opts?.finish ? 0 : Math.max(0, before - 20);
  game.emit('home.clutter.set', { placeId, roomId, level: after });
  if (after > 0) {
    const updated: HomeLiveState | null = cur && cur.domain === 'tidy' ? { ...cur, step: Math.min(1, cur.step + 1) } : cur;
    if (updated) writeState(game, updated);
    if (actorId === game.player.id && liveInteractionOf(game.world, actorId)) {
      game.emit('world.interact.step', { actorId, stepIndex: 1, progress: Math.round(((100 - after) / 100) * 100) / 100 });
    }
    return { done: false, state: updated, message: `Swept up — clutter down to ${after}%.` };
  }
  game.addStats(actorId, { 'need.fun': 6 });
  game.advance(10);
  const message = 'The room is swept spotless and tidy.';
  game.narrate(message, 'info');
  finishDomain(game, actorId);
  return { done: true, state: null, message };
}

// ---- Couch Lounging ---------------------------------------------------------------------------

function couchStepsFor(prop: CouchPropKind, labels: HomeEraLabels): LiveInteractionStep[] {
  const label =
    prop === 'none'
      ? `Sit & rest on ${labels.couch.toLowerCase()}`
      : prop === 'tv'
        ? `Watch ${labels.tv}`
        : prop === 'mug'
          ? `Sip ${labels.mug.toLowerCase()}`
          : prop === 'book'
            ? `Read ${labels.book.toLowerCase()}`
            : `Check ${labels.phone.toLowerCase()}`;
  const clip = prop === 'mug' ? 'lounge-sip' : prop === 'phone' ? 'type-desk' : 'sit-lean';
  const propKind = prop === 'tv' ? 'lounge-tv' : prop === 'mug' ? 'lounge-mug' : prop === 'phone' ? 'lounge-phone' : 'couch-lounge';
  return [
    {
      id: 'relax',
      label,
      clip,
      propKind,
      ...(prop === 'mug' ? { foley: 'clink' as const, vfx: 'steam' as const } : { vfx: 'none' as const }),
      minutes: 15,
    },
  ];
}

export function startCouchLive(
  game: Game,
  actorId: Id = game.player.id,
  opts: HomeStartCoords & { prop?: CouchPropKind; companionIds?: readonly Id[]; seatKind?: SeatFurnitureKind; availableProps?: CouchPropKind[] } = {},
): HomeLiveState {
  const actor = game.world.characters[actorId];
  const placeId = actor?.location ?? game.player.location;
  const labels = homeEraLabelsOf(game.world);
  const prop: CouchPropKind = opts.prop ?? 'none';
  const roomId = currentRoomIdOf(game, actorId, opts.roomId);
  const state: HomeLiveState = {
    actorId,
    placeId,
    ...(roomId ? { roomId } : {}),
    domain: 'couch',
    startedAt: game.world.time,
    step: 0,
    restPose: 'seated',
    seatKind: opts.seatKind ?? 'sofa',
    seatSlot: 0,
    nudgeX: 0,
    nudgeZ: 0,
    yawOffsetDeg: 0,
    ...(opts.x !== undefined ? { targetX: opts.x } : {}),
    ...(opts.z !== undefined ? { targetZ: opts.z } : {}),
    ...(opts.availableProps ? { availableProps: [...opts.availableProps] } : {}),
    couchProp: prop,
  };
  writeState(game, state);
  if (actorId === game.player.id) {
    startLiveInteraction(game, {
      actorId,
      stationKind: 'couch',
      stationId: `${placeId}:couch`,
      label: labels.couch,
      placeId,
      ...(roomId ? { roomId } : {}),
      focusCamera: false,
      firstPerson: keepFpv(game, actorId),
      ...(opts.companionIds?.length ? { companionIds: opts.companionIds } : {}),
      ...(opts.x !== undefined ? { x: opts.x } : {}),
      ...(opts.y !== undefined ? { y: opts.y } : {}),
      ...(opts.z !== undefined ? { z: opts.z } : {}),
      ...(opts.yaw !== undefined ? { yaw: opts.yaw } : {}),
      steps: couchStepsFor(prop, labels),
    });
  }
  return state;
}

export function setCouchProp(game: Game, actorId: Id, prop: CouchPropKind): HomeLiveState | null {
  const cur = homeLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'couch') return null;
  const next: HomeLiveState = { ...cur, couchProp: prop };
  writeState(game, next);
  if (actorId === game.player.id) {
    const labels = homeEraLabelsOf(game.world);
    const live = liveInteractionOf(game.world, actorId);
    startLiveInteraction(game, {
      actorId,
      stationKind: 'couch',
      stationId: live?.stationId ?? `${cur.placeId}:couch`,
      label: labels.couch,
      placeId: cur.placeId,
      ...(cur.roomId ? { roomId: cur.roomId } : {}),
      focusCamera: false,
      firstPerson: Boolean(live?.firstPerson),
      x: live?.x ?? 0,
      y: live?.y ?? 0,
      z: live?.z ?? 0,
      ...(live?.yaw !== undefined ? { yaw: live.yaw } : {}),
      steps: couchStepsFor(prop, labels),
    });
  }
  return next;
}

export function stepCouchLive(game: Game, actorId: Id = game.player.id, _opts?: { finish?: boolean }): HomeStepResult {
  const cur = homeLiveOf(game.world, actorId);
  if (!cur || cur.domain !== 'couch') return { done: true, state: null, message: '' };
  const live = liveInteractionOf(game.world, actorId);
  const prop = cur.couchProp ?? 'tv';
  const hasCompany = Boolean(live?.companionIds?.length);
  game.addStats(actorId, {
    'need.fun': 14,
    'need.energy': 8,
    ...(hasCompany ? { 'need.social': 6 } : {}),
  });
  game.advance(15);
  const message =
    prop === 'mug'
      ? 'A slow, warm mug on the couch helps you unwind.'
      : prop === 'book'
        ? 'A quiet chapter on the couch clears your head.'
        : prop === 'phone'
          ? 'You catch up on messages and relax for a bit.'
          : 'You kick back on the couch and unwind.';
  game.narrate(message, 'info');
  finishDomain(game, actorId);
  return { done: true, state: null, message };
}

/** Switch the actor's live sitting/resting/showering animation pose without restarting or forcing a minigame. */
export function setHomeRestPose(game: Game, actorId: Id, pose: RestPoseId): HomeLiveState | null {
  const cur = homeLiveOf(game.world, actorId);
  if (!cur) return null;
  const isStall = cur.domain === 'grooming' && (cur.groomingActivity === 'shower' || cur.groomingActivity === 'bath');
  if (cur.domain !== 'bed' && cur.domain !== 'couch' && !isStall) return null;
  const next: HomeLiveState = { ...cur, restPose: pose };
  writeState(game, next);
  return next;
}

/** Set the seated leg style sparsely (deleted when 'relaxed'); zero `game.rng` mutation. */
export function setSeatLegStyle(game: Game, actorId: Id, style: SeatLegStyle): HomeLiveState | null {
  const cur = homeLiveOf(game.world, actorId);
  if (!cur || (cur.domain !== 'couch' && cur.domain !== 'bed')) return null;
  const next: HomeLiveState = { ...cur };
  if (style === 'relaxed') delete next.seatLegs;
  else next.seatLegs = style;
  writeState(game, next);
  return next;
}

/** Set the sofa/bed Lie Across style sparsely (deleted when 'supine-sprawl'); zero `game.rng` mutation. */
export function setLieStyle(game: Game, actorId: Id, style: LieStyle): HomeLiveState | null {
  const cur = homeLiveOf(game.world, actorId);
  if (!cur || (cur.domain !== 'couch' && cur.domain !== 'bed')) return null;
  const next: HomeLiveState = { ...cur };
  if (style === 'supine-sprawl') delete next.lieStyle;
  else next.lieStyle = style;
  writeState(game, next);
  return next;
}

/** Fine-adjust seat cushion/side of bed, nudge offset (±0.45m), or yaw facing while resting/showering. */
export function adjustHomeRestPosition(
  game: Game,
  actorId: Id,
  patch: { seatSlot?: number; nudgeDx?: number; nudgeDz?: number; yawDeltaDeg?: number; reset?: boolean },
): HomeLiveState | null {
  const cur = homeLiveOf(game.world, actorId);
  if (!cur) return null;
  const isStall = cur.domain === 'grooming' && (cur.groomingActivity === 'shower' || cur.groomingActivity === 'bath');
  if (cur.domain !== 'bed' && cur.domain !== 'couch' && !isStall) return null;
  const clampN = (v: number) => Math.max(-0.45, Math.min(0.45, Math.round(v * 100) / 100));
  const next: HomeLiveState = patch.reset
    ? { ...cur, nudgeX: 0, nudgeZ: 0, yawOffsetDeg: 0 }
    : {
        ...cur,
        ...(patch.seatSlot !== undefined ? { seatSlot: Math.max(0, Math.floor(patch.seatSlot)) } : {}),
        nudgeX: clampN((cur.nudgeX ?? 0) + (patch.nudgeDx ?? 0)),
        nudgeZ: clampN((cur.nudgeZ ?? 0) + (patch.nudgeDz ?? 0)),
        yawOffsetDeg: ((((cur.yawOffsetDeg ?? 0) + (patch.yawDeltaDeg ?? 0)) % 360) + 360) % 360,
      };
  writeState(game, next);
  return next;
}

/** Gentle real-time need regeneration while relaxing on a seat/sofa, resting in bed, or standing in a warm shower/tub. */
export function tickPassiveHomeRest(game: Game, actorId: Id, dtSec = 2.5): boolean {
  const cur = homeLiveOf(game.world, actorId);
  if (!cur || dtSec <= 0) return false;
  const scale = Math.min(4, dtSec / 2.5);
  if (cur.domain === 'bed') {
    const mul = cur.bedComfortMul ?? 1.0;
    game.addStats(actorId, { 'need.energy': round1Home(0.8 * scale * mul), 'need.fun': round1Home(0.2 * scale) });
    return true;
  }
  if (cur.domain === 'couch') {
    game.addStats(actorId, { 'need.energy': round1Home(0.4 * scale), 'need.fun': round1Home(0.7 * scale) });
    return true;
  }
  if (cur.domain === 'grooming' && (cur.groomingActivity === 'shower' || cur.groomingActivity === 'bath')) {
    game.addStats(actorId, {
      'need.hygiene': round1Home(1.8 * scale),
      'need.energy': round1Home(0.3 * scale),
      'need.fun': round1Home(0.3 * scale),
    });
    return true;
  }
  return false;
}

const round1Home = (n: number) => Math.round(n * 10) / 10;

/** Pass restful or wash time on a bed, couch, or shower/tub while staying comfortably in place until standing/stepping out. */
export function passTimeResting(
  game: Game,
  actorId: Id,
  kind: 'rest-15m' | 'nap-1h' | 'sleep-alarm' | 'unwind-15m' | 'quick-wash',
): { ok: boolean; message: string } {
  const cur = homeLiveOf(game.world, actorId);
  const isStall = Boolean(cur && cur.domain === 'grooming' && (cur.groomingActivity === 'shower' || cur.groomingActivity === 'bath'));
  if (!cur || (cur.domain !== 'bed' && cur.domain !== 'couch' && !isStall))
    return { ok: false, message: 'Sit, lie down, or step in the shower first.' };
  const live = liveInteractionOf(game.world, actorId);
  const hasCompany = Boolean(live?.companionIds?.length);
  if (kind === 'quick-wash') {
    game.advance(10);
    game.addStats(actorId, { 'need.hygiene': 45, 'need.fun': 6 });
    return { ok: true, message: cur.groomingActivity === 'bath' ? 'Soaked clean and refreshed.' : 'Showered clean and refreshed.' };
  }
  if (kind === 'nap-1h') {
    const mul = cur.domain === 'bed' ? (cur.bedComfortMul ?? 1.0) : 1.0;
    const bonusNote = cur.bedAttire === 'pajamas' ? ' (cozy pajamas +18%)' : cur.bedAttire === 'underwear' ? ' (breathable +12%)' : '';
    game.advance(60);
    game.addStats(actorId, { 'need.energy': Math.round(32 * mul) });
    writeState(game, { ...cur, restPose: 'seated' });
    return { ok: true, message: `Rested for an hour and sat up refreshed${bonusNote}.` };
  }
  if (kind === 'sleep-alarm') {
    const mul = cur.domain === 'bed' ? (cur.bedComfortMul ?? 1.0) : 1.0;
    const bonusNote = cur.bedAttire === 'pajamas' ? ' (cozy pajamas +18%)' : cur.bedAttire === 'underwear' ? ' (breathable +12%)' : '';
    const alarmMin = (cur.alarmHour ?? 7) * 60;
    const curMod = game.world.time % 1440;
    let sleepMin = 420;
    if (curMod >= 1080 || curMod < alarmMin) {
      let delta = alarmMin - curMod;
      if (delta <= 0) delta += 1440;
      sleepMin = Math.max(360, Math.min(570, delta));
    }
    game.advance(sleepMin);
    game.addStats(actorId, { 'need.energy': Math.round(75 * mul) });
    addConditionIfRegistered(game, actorId, 'well-rested', 10);
    writeState(game, { ...cur, restPose: 'seated' });
    const alarmStr = `${String(cur.alarmHour ?? 7).padStart(2, '0')}:00`;
    return { ok: true, message: `Slept soundly until your ${alarmStr} alarm${bonusNote}.` };
  }
  const restMul = cur.domain === 'bed' ? (cur.bedComfortMul ?? 1.0) : 1.0;
  game.advance(15);
  game.addStats(actorId, {
    'need.energy': Math.round(10 * restMul),
    'need.fun': 12,
    ...(hasCompany ? { 'need.social': 6 } : {}),
  });
  return { ok: true, message: kind === 'rest-15m' ? 'Wound down peacefully for 15 minutes.' : 'Relaxed comfortably for 15 minutes.' };
}

/** Cancel and prune an actor's active live home state cleanly. */
export function cancelHomeLive(game: Game, actorId: Id = game.player.id): void {
  clearState(game, actorId);
}

export function registerHomeLive(api: ModApi): void {
  for (const item of TOILETRY_ITEMS) {
    api.item({
      id: item.id,
      label: item.label,
      price: item.price,
      size: 'small',
      weightKg: item.weightKg,
      tags: ['personal-care', 'sold:market', ...(item.from ? [`from:${item.from}`] : [])],
      description: item.description,
    });
  }

  api.event<{ state: HomeLiveState }>({
    id: 'home.live.update',
    reduce(world, d) {
      const next = { ...homeMapOf(world), [d.state.actorId]: { ...d.state } };
      world.flags[HOME_LIVE_FLAG] = next as unknown as Json;
    },
  });

  api.event<{ actorId: Id }>({
    id: 'home.live.clear',
    reduce(world, d) {
      const prev = homeMapOf(world);
      if (!(d.actorId in prev)) return;
      const next = { ...prev };
      delete next[d.actorId];
      if (Object.keys(next).length === 0) delete world.flags[HOME_LIVE_FLAG];
      else world.flags[HOME_LIVE_FLAG] = next as unknown as Json;
    },
  });

  api.event<{ placeId: Id; roomId: Id; level: number }>({
    id: 'home.clutter.set',
    reduce(world, d) {
      const today = dayOf(world);
      const next: Record<string, RoomClutterEntry> = {};
      for (const [k, v] of Object.entries(clutterMapOf(world))) {
        if (v && v.day === today) next[k] = v;
      }
      next[`${d.placeId}:${d.roomId}`] = { level: Math.max(0, Math.min(100, Math.round(d.level))), day: today };
      if (Object.keys(next).length === 0) delete world.flags[ROOM_CLUTTER_FLAG];
      else world.flags[ROOM_CLUTTER_FLAG] = next as unknown as Json;
    },
  });

  api.event<{ who: Id; itemId: Id; slot: string }>({
    id: 'home.outfit.fallback',
    reduce(world, d) {
      const ch = world.characters[d.who];
      if (!ch) return;
      if (d.slot === 'outfit') {
        ch.flags.wearing = d.itemId;
      } else {
        const worn = { ...((ch.flags.worn as Record<string, string> | undefined) ?? {}) };
        worn[d.slot] = d.itemId;
        ch.flags.worn = worn as Json;
      }
    },
  });
}
