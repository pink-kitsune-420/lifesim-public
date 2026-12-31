import { spotsOfRoom, type SkeletonPose } from '@lifesim/bundled';
import type { RoomDef } from '@lifesim/engine';
import type { Side } from './perches';
import type { PropKind } from './prop-parts';

/** What an activity is done with or at. */
export type RigPropKind =
  | 'none'
  | 'barbell'
  | 'pullup-bar'
  | 'mat'
  | 'heavy-bag'
  | 'track'
  | 'yoga-aura'
  | 'skillet'
  | 'oven'
  | 'board'
  | 'mixing-whisk'
  | 'spatula-pan'
  | 'oven-mitts'
  | 'rinse-hands'
  | 'simmer'
  | 'sink'
  | 'cafe-bar'
  | 'cafe-table'
  | 'shower-booth'
  | 'desk'
  | 'desk-study'
  | 'couch-lounge'
  | 'laundry-station'
  | 'broom'
  | 'selfcare-aura'
  | 'creative-stage'
  | 'creative-easel'
  | 'fridge-door'
  | 'tabletop-board'
  | 'plate-utensil'
  | 'bed-blanket'
  | 'mirror-vanity'
  | 'wardrobe-doors'
  | 'lounge-mug'
  | 'lounge-phone'
  | 'lounge-tv'
  | 'workstation-forge'
  | 'espresso-bar'
  | 'desk-terminal';

/** Something being prepared: its colours, and whether it's done. */
export interface ActItem {
  color: string;
  accent: string;
  done: boolean;
}

/** The hands-on activity the player is in the middle of, as their body and hands show it. */
export interface PlayerAct {
  pose: SkeletonPose;
  prop: RigPropKind;
  /** How far along the movement is, 0 to 1; what it means depends on the prop. */
  value: number;
  /** Going well right now. */
  active: boolean;
  items: readonly ActItem[];
}

/** Where an activity happens: which spots are meant for it, which furniture it uses, and from which side. */
export interface ActPlace {
  tags: string[];
  kinds: PropKind[];
  side: Side;
  posture: 'stand' | 'sit' | 'lie';
  /** Without the furniture, face across the view instead of toward it, for movements that only read from the side. */
  sideways?: boolean;
  /** Shown as others see it. */
  motion: string;
}

const KITCHEN: ActPlace = { tags: ['cook'], kinds: ['stove', 'kitchen-unit'], side: 'front', posture: 'stand', motion: 'cooking' };
const BOARD: ActPlace = { ...KITCHEN, kinds: ['kitchen-unit', 'stove'] };
const FLOOR: ActPlace = { tags: ['workout', 'fitness'], kinds: [], side: 'on', posture: 'stand', motion: 'exercise' };
const DESK: ActPlace = { tags: ['desk', 'study'], kinds: ['chair', 'stool'], side: 'on', posture: 'sit', motion: 'working' };
const ANYWHERE: ActPlace = { tags: [], kinds: [], side: 'on', posture: 'stand', motion: 'idle' };

const PLACES: Partial<Record<RigPropKind, ActPlace>> = {
  skillet: KITCHEN,
  'spatula-pan': KITCHEN,
  'oven-mitts': KITCHEN,
  simmer: KITCHEN,
  oven: KITCHEN,
  board: BOARD,
  'mixing-whisk': BOARD,
  'rinse-hands': { tags: ['dishes', 'cook'], kinds: ['sink', 'kitchen-unit'], side: 'front', posture: 'stand', motion: 'working' },
  sink: { tags: ['dishes'], kinds: ['sink'], side: 'front', posture: 'stand', motion: 'working' },
  barbell: FLOOR,
  'pullup-bar': FLOOR,
  mat: { ...FLOOR, kinds: ['mat'], sideways: true },
  'heavy-bag': { ...FLOOR, sideways: true },
  track: { ...FLOOR, kinds: ['treadmill'], sideways: true, motion: 'running' },
  'yoga-aura': { ...FLOOR, kinds: ['mat'], motion: 'stretching' },
  desk: DESK,
  'desk-study': DESK,
  'cafe-table': { ...DESK, tags: ['sit'], motion: 'eating-drinking' },
  'cafe-bar': { tags: ['work'], kinds: ['cafe-counter', 'bar-counter'], side: 'behind', posture: 'stand', motion: 'working' },
  'couch-lounge': { tags: ['sofa', 'sit'], kinds: ['sofa', 'armchair', 'bench', 'chair'], side: 'on', posture: 'sit', motion: 'lounging' },
  'laundry-station': { tags: ['laundry'], kinds: ['washer'], side: 'front', posture: 'stand', motion: 'folding' },
  'shower-booth': { tags: ['shower'], kinds: ['shower', 'bath'], side: 'on', posture: 'stand', motion: 'reaching' },
  'fridge-door': { tags: ['cook', 'fridge'], kinds: ['fridge', 'kitchen-unit'], side: 'front', posture: 'stand', motion: 'reaching' },
  'tabletop-board': { ...DESK, tags: ['sit', 'table'], motion: 'working' },
  'plate-utensil': { ...DESK, tags: ['sit', 'cook'], motion: 'eating-drinking' },
  'bed-blanket': { tags: ['bed', 'sleep'], kinds: ['bed'], side: 'on', posture: 'lie', motion: 'sleeping' },
  'mirror-vanity': { tags: ['vanity', 'groom', 'hygiene', 'shower'], kinds: ['sink'], side: 'front', posture: 'stand', motion: 'reaching' },
  'wardrobe-doors': { tags: ['clothes', 'wardrobe'], kinds: ['wardrobe'], side: 'front', posture: 'stand', motion: 'reaching' },
  'lounge-mug': { tags: ['sofa', 'sit'], kinds: ['sofa', 'armchair', 'bench', 'chair'], side: 'on', posture: 'sit', motion: 'eating-drinking' },
  'lounge-phone': { tags: ['sofa', 'sit'], kinds: ['sofa', 'armchair', 'bench', 'chair'], side: 'on', posture: 'sit', motion: 'lounging' },
  'lounge-tv': { tags: ['sofa', 'tv', 'sit'], kinds: ['sofa', 'armchair', 'bench', 'chair'], side: 'on', posture: 'sit', motion: 'lounging' },
  'workstation-forge': { tags: ['work', 'craft'], kinds: ['table', 'desk'], side: 'front', posture: 'stand', motion: 'working' },
  'espresso-bar': { tags: ['work', 'cafe'], kinds: ['cafe-counter', 'bar-counter'], side: 'behind', posture: 'stand', motion: 'working' },
  'desk-terminal': { ...DESK, tags: ['desk', 'study', 'work'], motion: 'working' },
};

export const actPlaceFor = (prop: RigPropKind): ActPlace => PLACES[prop] ?? ANYWHERE;

/** The first room here with a spot meant for this, starting with the one you're in. */
export function roomForAct(place: ActPlace, rooms: readonly RoomDef[], here: string): RoomDef | null {
  if (!place.tags.length) return null;
  const has = (r: RoomDef) => spotsOfRoom(r).some((s) => s.tags?.some((t) => place.tags.includes(t)));
  return [...rooms].sort((a, b) => Number(b.id === here) - Number(a.id === here)).find(has) ?? null;
}

let current: PlayerAct | null = null;

/** Set many times a second while playing, so it isn't reactive: the world reads it as it draws. */
export const playerAct = {
  get now(): PlayerAct | null {
    return current;
  },
  show(act: PlayerAct): void {
    current = act;
  },
  end(): void {
    current = null;
  },
};
