// Ways of fighting. A style says what is held, how it guards and what its strokes are called; the blows themselves
// follow the same rules for everyone. Other mods add their own through the `fighting-styles` registry.
import type { Game, Id } from '@lifesim/engine';
import { LENT_SHIELD, WASTER, type Armour, type Stroke, type Weapon } from './arms';
import { handsOf } from './limbs';
import { AIM_NAMES, ammoLeft, PRACTICE_BOW, PRACTICE_CROSSBOW } from './ranged';

export interface FightingStyle {
  id: Id;
  label: string;
  description: string;
  /** Weapons it is fought with, best first. Empty: with bare hands. */
  weapons: readonly Id[];
  /** What is lent for it in a training yard. */
  practice: Id;
  /** Hands it takes, the shield hand included. */
  hands: 1 | 2;
  /** Carries a shield. Without one, `guard` is the piece in the `armour` registry a guard counts as. */
  shield?: boolean;
  guard: Id;
  /** How a view shows it held. */
  hold: 'shield' | 'two' | 'staff' | 'fists' | 'clutch' | 'bow' | 'crossbow' | 'pistol' | 'rifle';
  /** What the four strokes are called. */
  strokes: Record<Stroke, string>;
  /** What the guards are called: high and low. */
  guards: readonly [high: string, low: string];
  /** How quick its strokes are: 1 for a sword and shield, less is quicker. */
  pace: number;
  /** The skill it takes, if not the usual one for fighting. */
  skill?: Id;
  /** The tag of the only places that lend what it takes. Never used on each other there, and not spoken of by people who have none. */
  grounds?: string;
  /** Why nobody fights this way in this world, or null: a setting that has been switched off. */
  barred?(game: Game): string | null;
  /** This world has never heard of it, so nobody is told about it either. */
  unheard?(game: Game): boolean;
}

export const SWORD_AND_SHIELD = 'sword-and-shield';
export const BARE_HANDS = 'bare-hands';
export const FISTS = 'fists';
export const ARCHERY = 'skill.archery';

export const STYLES: readonly FightingStyle[] = [
  {
    id: SWORD_AND_SHIELD,
    label: 'Sword and shield',
    description: 'Steady and well covered. The shield does most of the work.',
    weapons: ['arming-sword', WASTER],
    practice: WASTER,
    hands: 2,
    shield: true,
    guard: LENT_SHIELD,
    hold: 'shield',
    strokes: { high: 'High', side: 'Side', low: 'Low', thrust: 'Thrust' },
    guards: ['Shield up', 'Shield low'],
    pace: 1,
  },
  {
    id: 'longsword',
    label: 'Longsword',
    description: 'Both hands on one long blade. More reach and harder blows, and only the blade to guard with.',
    weapons: ['longsword', 'wooden-longsword'],
    practice: 'wooden-longsword',
    hands: 2,
    guard: 'parry-blade',
    hold: 'two',
    strokes: { high: 'High', side: 'Side', low: 'Low', thrust: 'Thrust' },
    guards: ['Parry high', 'Parry low'],
    pace: 1.12,
  },
  {
    id: 'staff',
    label: 'Quarterstaff',
    description: 'Long reach and quick ends. It breaks more than it cuts, and anyone can afford one.',
    weapons: ['quarterstaff'],
    practice: 'quarterstaff',
    hands: 2,
    guard: 'parry-staff',
    hold: 'staff',
    strokes: { high: 'High', side: 'Side', low: 'Sweep', thrust: 'Jab' },
    guards: ['Block high', 'Block low'],
    pace: 1,
  },
  {
    id: 'bow',
    label: 'Bow',
    description: 'Hurts them before they reach you. Quick to loose, tiring to draw, and no use at arm’s length.',
    weapons: ['longbow', 'hunting-bow', PRACTICE_BOW],
    practice: PRACTICE_BOW,
    hands: 2,
    guard: 'parry-arms',
    hold: 'bow',
    strokes: AIM_NAMES,
    guards: ['Cover up', 'Cover low'],
    pace: 1,
    skill: ARCHERY,
  },
  {
    id: 'crossbow',
    label: 'Crossbow',
    description: 'Easy to aim and hits like a hammer. Each shot takes a while to make ready.',
    weapons: ['crossbow', PRACTICE_CROSSBOW],
    practice: PRACTICE_CROSSBOW,
    hands: 2,
    guard: 'parry-arms',
    hold: 'crossbow',
    strokes: AIM_NAMES,
    guards: ['Cover up', 'Cover low'],
    pace: 1,
    skill: ARCHERY,
  },
  {
    id: BARE_HANDS,
    label: 'Bare hands',
    description: 'Fists, elbows and good footwork. Quick, close and always with you.',
    weapons: [],
    practice: FISTS,
    hands: 1,
    guard: 'parry-arms',
    hold: 'fists',
    strokes: { high: 'Cross', side: 'Hook', low: 'Low kick', thrust: 'Jab' },
    guards: ['Cover up', 'Cover low'],
    pace: 0.78,
  },
];

/** What a guard is worth without a shield. Never worn, sold or listed. */
export const PARRIES: readonly Armour[] = [
  { id: 'parry-blade', label: 'Parry', layer: 'shield', covers: [], stops: { cut: 0.92, pierce: 0.86, blunt: 0.72 } },
  { id: 'parry-staff', label: 'Parry', layer: 'shield', covers: [], stops: { cut: 0.88, pierce: 0.82, blunt: 0.76 } },
  { id: 'parry-arms', label: 'Cover', layer: 'shield', covers: [], stops: { cut: 0.15, pierce: 0.1, blunt: 0.58 } },
];

const registry = (game: Game) => game.content.customRegistry<FightingStyle>('fighting-styles');
export const styles = (game: Game): FightingStyle[] => registry(game)?.all() ?? [];
export const styleById = (game: Game, id: Id | undefined): FightingStyle =>
  (id ? registry(game)?.get(id) : undefined) ?? registry(game)?.get(SWORD_AND_SHIELD) ?? STYLES[0]!;

const has = (game: Game, who: Id, item: Id) => (game.world.characters[who]?.inventory[item] ?? 0) > 0;
const weapons = (game: Game) => game.content.customRegistry<Weapon>('weapons');
/** Has it, and something to shoot with it if it shoots. */
const ready = (game: Game, who: Id, weapon: Id) => {
  const shoots = weapons(game)?.get(weapon)?.shoots;
  return has(game, who, weapon) && (!shoots || ammoLeft(game, who, shoots.ammo) > 0);
};
/** The style someone has chosen to fight in. */
export const chosenStyle = (game: Game, who: Id): FightingStyle => styleById(game, game.world.characters[who]?.flags.fightingStyle as Id | undefined);

const hereIs = (game: Game, who: Id, tag: string) => !!game.world.places[game.char(who).location]?.tags.includes(tag);
/** The ways of fighting there are to choose from where someone is: at a place that lends only one kind, that kind. */
export function stylesFor(game: Game, who: Id, how: 'any' | 'target' | 'spar' | 'real' = 'any'): FightingStyle[] {
  const all = styles(game).filter((s) => !s.unheard?.(game));
  if (how === 'target' && !hereIs(game, who, 'training')) return all.filter((s) => s.grounds && hereIs(game, who, s.grounds));
  return all.filter((s) => {
    if (!s.grounds) return true;
    if (how === 'spar') return false;
    return s.weapons.some((w) => has(game, who, w)) || (how !== 'real' && hereIs(game, who, s.grounds));
  });
}

/** The way someone practises where they are: their own if it is done there, or the usual one of the place. */
export function practiceStyle(game: Game, who: Id, how: 'target' | 'spar', wanted = chosenStyle(game, who)): FightingStyle {
  const there = stylesFor(game, who, how);
  if (there.includes(wanted) && !wanted.barred?.(game)) return wanted;
  return there.find((s) => s.id === SWORD_AND_SHIELD) ?? there.find((s) => !s.barred?.(game)) ?? there[0] ?? wanted;
}

/** Why someone can't fight that way, or null. In a yard the gear is lent; in earnest you need your own. */
export function styleTrouble(game: Game, who: Id, s: FightingStyle, real: boolean): string | null {
  const barred = s.barred?.(game);
  if (barred) return barred;
  if (handsOf(game, who) < s.hands) return 'That takes both hands.';
  if (!real && s.grounds && !hereIs(game, who, s.grounds)) return 'Nobody lends that here.';
  if (!real || !s.weapons.length || s.weapons.some((w) => ready(game, who, w))) return null;
  if (!s.weapons.some((w) => has(game, who, w))) return 'You have nothing to fight that way with.';
  return 'You have nothing left to shoot.';
}

/** The style they will really fight in, and what they hold for it. */
export function readyStyle(game: Game, who: Id, real: boolean, wanted = chosenStyle(game, who)): { style: FightingStyle; weapon: Id } {
  const fallback = styleById(game, BARE_HANDS);
  const style = styleTrouble(game, who, wanted, real) ? fallback : wanted;
  const weapon = real ? (style.weapons.find((w) => ready(game, who, w)) ?? style.practice) : style.practice;
  return { style, weapon: style.weapons.length ? weapon : FISTS };
}
