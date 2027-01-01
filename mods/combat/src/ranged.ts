// Weapons that reach across a field. How likely a shot is to hit and what it does is worked out from numbers alone;
// `shots.ts` puts it into a fight.
import type { Game, Id, ItemDef } from '@lifesim/engine';
import type { Armour, Harm, Stroke, Weapon } from './arms';
import { covers, throughArmour, woundOf, type BlowOut, type Guard } from './blows';

/** What makes a weapon one that shoots. */
export interface Launcher {
  /** Harm at a few paces, loosed properly. */
  harm: Harm;
  /** What it shoots, in the `ammunition` registry. */
  ammo: Id;
  /** Seconds to draw or take aim. */
  draw: number;
  /** Seconds to get the next one ready. */
  load: number;
  /** Stays ready by itself, and takes both hands and a while to make ready again: a crossbow. */
  spans?: boolean;
  /** Metres a second. */
  speed: number;
  /** Metres at which a trained archer hits a standing man about half the time. */
  good: number;
  /** Metres from tip to tip, for drawing it. */
  size: number;
  /** Breath a shot takes, or for one that spans, making it ready. */
  tires: number;
  /** Shots it holds before `load` seconds have to be spent on it. Left out, they go on one at a time. */
  holds?: number;
  /** Seconds before it can be shot again, for one that goes on shooting. */
  between?: number;
  /** 0 to 1: how much hotter each shot makes it. At 1 it stops, and `load` seconds are spent letting the heat out. */
  heats?: number;
  /** How much of that it loses in a second by itself. */
  cools?: number;
  /** 0 to 1: how much of a steady hand each shot costs. It comes back within a second. */
  kicks?: number;
  /** Everyone for streets around hears it. */
  loud?: boolean;
  /** 0 to 1: how little armour and shields that were not made for it matter. */
  bores?: number;
  /** Metres at which half its force has gone, for shot that scatters. */
  spreads?: number;
  /** What making it ready looks like: "You ...", "They ...". */
  loads?: { you: string; them: string };
}
export interface Ammunition {
  /** The item it is. */
  id: Id;
  label: string;
  /** How it is sold: an item that comes apart into so many. */
  bundle?: { item: Id; n: number };
  /** How a view draws one. `flash`: too quick to see, only the flash it leaves with and the line it draws in the air.
   * `glow`: a streak of light, seen all the way. */
  look: { length: number; shaft: string; feathers: string; flash?: string; glow?: string };
  /** Nothing is left of it to pick up. */
  once?: boolean;
}

/** Closer than this there is no room to shoot: all that is left is to hit out with it. */
export const TOO_CLOSE = 1.6;

const AIMS: Record<Stroke, { chance: number; zones: readonly (readonly [zone: string, share: number])[] }> = {
  high: { chance: 0.5, zones: [['head', 0.7], ['shoulders', 0.3]] }, // prettier-ignore
  side: { chance: 0.66, zones: [['biceps', 0.5], ['forearms', 0.3], ['shoulders', 0.2]] }, // prettier-ignore
  low: { chance: 0.74, zones: [['quads', 0.7], ['calves', 0.3]] }, // prettier-ignore
  thrust: { chance: 1, zones: [['chest', 0.5], ['abs', 0.32], ['shoulders', 0.18]] }, // prettier-ignore
};
/** What each of the four strokes means with something that shoots. */
export const AIM_NAMES: Record<Stroke, string> = { high: 'Head', side: 'Arms', low: 'Legs', thrust: 'Body' };

const clamp = (n: number) => Math.max(0, Math.min(1, n));

export interface ShotIn {
  launcher: Launcher;
  aim: Stroke;
  /** Metres. */
  gap: number;
  /** 0 to 100. */
  skill: number;
  /** 0 to 1: how far it was drawn, or how long it was aimed. */
  draw: number;
  /** 0 to 1: a steady hand. Being out of breath, dazed or hurt spoils it. */
  steady: number;
  /** 0 to 1: how much can be seen. */
  light: number;
  /** 0 to 1: how fast the one shot at is moving across. */
  moving: number;
  /** 0 to 1: how much of them is behind something. */
  cover: number;
  practice?: boolean;
  guard: Guard;
  timing: number;
  legs: number;
  /** Only a real shield stops an arrow. */
  shield: Armour | null;
  worn: readonly Armour[];
  /** Whether it goes where it should, whether they get out of the way, where it lands, how cleanly. */
  rolls: readonly [number, number, number, number];
}

/** How likely a shot is to go where it was meant to, before anyone does anything about it. */
export function chanceOf(s: Pick<ShotIn, 'launcher' | 'aim' | 'gap' | 'skill' | 'draw' | 'steady' | 'light' | 'moving' | 'cover'>): number {
  const good = s.launcher.good * (0.17 + s.skill * 0.0105) * (0.35 + 0.65 * clamp(s.steady)) * (0.45 + 0.55 * clamp(s.draw)) * clamp(s.light);
  const far = 1 / (1 + (Math.max(0, s.gap - 1) / Math.max(0.5, good)) ** 2);
  return clamp(far * AIMS[s.aim].chance * (1 - 0.38 * clamp(s.moving)) * (1 - 0.85 * clamp(s.cover)));
}

/** How much of a steady hand is left so many seconds after the last shot. */
export const settled = (launcher: Launcher, rested: number): number => 1 - (launcher.kicks ?? 0) * Math.max(0, 1 - rested / 0.9);
/** How hot it is so many seconds after it was last this hot. */
export const heatAfter = (launcher: Launcher, heat: number, seconds: number): number => clamp(heat - (launcher.cools ?? 0) * Math.max(0, seconds));
/** What a piece of armour is worth against what this shoots. */
const against = (launcher: Launcher, a: Armour): Armour =>
  launcher.bores ? { ...a, stops: { ...a.stops, pierce: a.bullets ?? a.stops.pierce * (1 - launcher.bores) } } : a;

export function resolveShot(s: ShotIn): BlowOut {
  const { launcher, aim, rolls } = s;
  let left = rolls[2];
  const { zones } = AIMS[aim];
  const zone = (zones.find(([, share]) => (left -= share) < 0) ?? zones[0]!)[0];
  const none = { zone, through: 0, kind: 'pierce' as const, severity: 0 as const, shock: 0, opened: false };
  if (rolls[0] >= chanceOf(s)) return { ...none, outcome: 'missed' };
  // Far enough off, there is time to see it come and be somewhere else.
  if (s.guard === 'step') {
    const seen = clamp(s.gap / launcher.speed / 0.42);
    if (rolls[1] < (0.2 + 0.65 * s.timing) * (0.3 + 0.7 * seen) * (0.4 + 0.6 * s.legs)) return { ...none, outcome: 'missed' };
  }
  const carries = (1 - Math.min(0.35, s.gap / 220)) / (1 + (launcher.spreads ? (s.gap / launcher.spreads) ** 2 : 0));
  const force = (0.3 + 0.7 * clamp(s.draw)) * carries * (0.82 + 0.36 * rolls[3]) * (0.92 + s.skill * 0.0016);
  const { harm } = launcher;
  const hit: Harm = { cut: harm.cut * force, pierce: harm.pierce * force, blunt: harm.blunt * force, burn: (harm.burn ?? 0) * force };
  const full = hit.cut + hit.pierce + hit.blunt + hit.burn!;
  const stops = s.shield && launcher.bores ? (s.shield.bullets ?? 1 - launcher.bores) : 1;
  if (s.shield && rolls[1] < covers(s.guard, aim) * (0.8 + 0.2 * s.timing) * stops)
    return { ...none, outcome: 'blocked', shock: Math.round(full * 0.07) };
  const wound = woundOf(
    throughArmour(
      hit,
      zone,
      s.worn.map((a) => against(launcher, a)),
    ),
    s.practice,
  );
  return { ...wound, zone, outcome: wound.severity ? 'landed' : 'turned', shock: Math.round(Math.min(24, full * 0.24)), opened: false };
}

/** How likely one is worth picking up again. */
export const SURVIVES: Record<BlowOut['outcome'], number> = { missed: 0.75, blocked: 0.6, turned: 0.5, landed: 0.4 };

// ---- What there is

const bow = (id: Id, label: string, shoots: Launcher, practice = false): Weapon => ({
  id,
  label,
  // Swung in a pinch, it is a stick.
  swing: { cut: 0, pierce: 0, blunt: practice ? 9 : 15 },
  thrust: { cut: 0, pierce: 0, blunt: practice ? 8 : 12 },
  reach: 0.7,
  heft: 0.9,
  ...(practice ? { practice } : {}),
  look: 'wood',
  shoots,
});
export const PRACTICE_BOW = 'practice-bow';
export const PRACTICE_CROSSBOW = 'practice-crossbow';
export const LAUNCHERS: readonly Weapon[] = [
  bow('longbow', 'Longbow', {
    harm: { cut: 0, pierce: 55, blunt: 6 },
    ammo: 'arrow',
    size: 1.75,
    draw: 1.05,
    load: 0.75,
    speed: 52,
    good: 34,
    tires: 15,
  }),
  bow('hunting-bow', 'Hunting bow', {
    harm: { cut: 0, pierce: 42, blunt: 4 },
    ammo: 'arrow',
    size: 1.25,
    draw: 0.75,
    load: 0.6,
    speed: 46,
    good: 27,
    tires: 9,
  }),
  bow(PRACTICE_BOW, 'Practice bow', { harm: { cut: 0, pierce: 0, blunt: 22 }, ammo: 'blunt', size: 1.45, draw: 0.7, load: 0.55, speed: 40, good: 25, tires: 7 }, true), // prettier-ignore
  {
    ...bow('crossbow', 'Crossbow', { harm: { cut: 0, pierce: 63, blunt: 10 }, ammo: 'bolt', size: 0.72, draw: 0.4, load: 4.2, spans: true, speed: 58, good: 32, tires: 13 }), // prettier-ignore
    heft: 1.3,
  },
  {
    ...bow(PRACTICE_CROSSBOW, 'Practice crossbow', { harm: { cut: 0, pierce: 0, blunt: 26 }, ammo: 'blunt', size: 0.72, draw: 0.4, load: 3.2, spans: true, speed: 44, good: 30, tires: 9 }, true), // prettier-ignore
    heft: 1.3,
  },
];

export const AMMUNITION: readonly Ammunition[] = [
  { id: 'arrow', label: 'arrow', bundle: { item: 'sheaf-of-arrows', n: 12 }, look: { length: 0.74, shaft: '#d8c08c', feathers: '#e9e4d4' } },
  { id: 'bolt', label: 'bolt', bundle: { item: 'case-of-bolts', n: 12 }, look: { length: 0.36, shaft: '#9a7446', feathers: '#b5503c' } },
  // Lent with a practice bow, never owned.
  { id: 'blunt', label: 'blunt', look: { length: 0.72, shaft: '#d8c08c', feathers: '#8fb0c8' } },
];

const sold = (id: Id, label: string, price: number, description: string, ...tags: string[]): ItemDef => ({
  id,
  label,
  price,
  tags: ['arms', 'sold:smith', ...tags],
  description,
});
export const RANGED_ITEMS: readonly ItemDef[] = [
  sold('hunting-bow', 'Hunting bow', 60, 'Short enough for the woods. Quick to draw, and kind to the arms.'),
  sold('longbow', 'Longbow', 150, 'Yew, and as tall as you are. It takes a strong back and goes through most coats.'),
  sold('crossbow', 'Crossbow', 230, 'Anyone can hit with it. Then comes the slow part.', 'from:ancient'),
  sold('sheaf-of-arrows', 'Sheaf of arrows', 10, 'Twelve, goose-feathered, tied with a cord.'),
  sold('case-of-bolts', 'Case of bolts', 12, 'Twelve short, heavy bolts for a crossbow.', 'from:ancient'),
  { id: 'arrow', label: 'Arrow', tags: ['arms', 'carry:72'], description: 'Ash and goose feather.' },
  { id: 'bolt', label: 'Crossbow bolt', tags: ['arms', 'carry:72'], description: 'Short, thick and heavier than it looks.' },
];

export const ammunitionOf = (game: Game, id: Id): Ammunition | undefined => game.content.customRegistry<Ammunition>('ammunition')?.get(id);
/** What somebody has to shoot with, bundles counted. */
export function ammoLeft(game: Game, who: Id, ammo: Id): number {
  const held = game.world.characters[who]?.inventory ?? {};
  const { bundle } = ammunitionOf(game, ammo) ?? {};
  return (held[ammo] ?? 0) + (bundle ? (held[bundle.item] ?? 0) * bundle.n : 0);
}
/** Cut the cord on every bundle: loose ones are what gets shot. */
export function unbundle(game: Game, who: Id, ammo: Id): void {
  const { bundle } = ammunitionOf(game, ammo) ?? {};
  const n = bundle ? (game.world.characters[who]?.inventory[bundle.item] ?? 0) : 0;
  if (!bundle || !n) return;
  game.give(who, bundle.item, -n);
  game.give(who, ammo, n * bundle.n);
}
