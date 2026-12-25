// The guns themselves, what they shoot, and what stops it. How they behave in a fight is up to the combat mod; these are
// numbers for it.
import type { Id, ItemDef } from '@lifesim/engine';
import { AIM_NAMES, type Ammunition, type Armour, type ArmourLook, type FightingStyle, type Weapon } from '@lifesim/mod-combat';

/** The tag of a place with targets and guns to lend, and of one that sells them. */
export const RANGE = 'shooting-range';
export const SELLS = 'guns-for-sale';
export const MARKSMANSHIP = 'skill.marksmanship';

const gun = (id: Id, label: string, shoots: Weapon['shoots'], heft: number): Weapon => ({
  id,
  label,
  // Out of rounds or too close to use one, it is a lump of metal.
  swing: { cut: 0, pierce: 0, blunt: heft > 1 ? 24 : 17 },
  thrust: { cut: 0, pierce: 0, blunt: heft > 1 ? 22 : 13 },
  reach: heft > 1 ? 0.7 : 0.45,
  heft,
  look: 'steel',
  shoots,
});

export const GUNS: readonly Weapon[] = [
  gun(
    'pistol',
    'Pistol',
    {
      harm: { cut: 0, pierce: 48, blunt: 6 },
      ammo: 'pistol-round',
      size: 0.2,
      draw: 0.35,
      load: 1.7,
      holds: 12,
      between: 0.4,
      kicks: 0.4,
      speed: 360,
      good: 15,
      tires: 0,
      loud: true,
      bores: 0.75,
      loads: { you: 'drop the magazine and push in a full one', them: 'is changing magazines' },
    },
    0.7,
  ),
  gun(
    'shotgun',
    'Shotgun',
    {
      harm: { cut: 0, pierce: 80, blunt: 22 },
      ammo: 'shell',
      size: 1.12,
      draw: 0.55,
      load: 2.8,
      holds: 2,
      between: 0.6,
      kicks: 0.6,
      speed: 380,
      good: 24,
      tires: 0,
      loud: true,
      bores: 0.4,
      spreads: 17,
      loads: { you: 'break it open and thumb in two shells', them: 'breaks the shotgun open to load it' },
    },
    1.4,
  ),
  gun(
    'rifle',
    'Hunting rifle',
    {
      harm: { cut: 0, pierce: 84, blunt: 10 },
      ammo: 'rifle-round',
      size: 1.08,
      draw: 0.85,
      load: 3.4,
      holds: 5,
      between: 1.3,
      kicks: 0.7,
      speed: 780,
      good: 95,
      tires: 0,
      loud: true,
      bores: 0.92,
      loads: { you: 'open the bolt and press in fresh rounds', them: 'is pressing rounds into the rifle' },
    },
    1.4,
  ),
];

export const ROUNDS: readonly Ammunition[] = [
  { id: 'pistol-round', label: 'bullet', bundle: { item: 'box-of-pistol-rounds', n: 50 }, once: true, look: { length: 0.03, shaft: '#c8a24e', feathers: '#c8a24e', flash: '#ffd79a' } }, // prettier-ignore
  { id: 'shell', label: 'shot', bundle: { item: 'box-of-shells', n: 25 }, once: true, look: { length: 0.06, shaft: '#b5503c', feathers: '#c8a24e', flash: '#ffc07a' } }, // prettier-ignore
  { id: 'rifle-round', label: 'bullet', bundle: { item: 'box-of-rifle-rounds', n: 20 }, once: true, look: { length: 0.05, shaft: '#c8a24e', feathers: '#c8a24e', flash: '#ffe0ae' } }, // prettier-ignore
];

/** Stops most of what a pistol does, and little of what a rifle does to whatever it doesn't cover. */
export const VEST: Armour = {
  id: 'ballistic-vest',
  label: 'Ballistic vest',
  layer: 'padding',
  covers: ['chest', 'abs', 'upper-back', 'lower-back'],
  stops: { cut: 0.5, pierce: 0.4, blunt: 0.3 },
  bullets: 0.66,
};
export const VEST_LOOK: ArmourLook = { id: VEST.id, layer: { cloth: 'quilted', color: '#39414b', trim: '#262c34', sleeve: 0, hem: 0.92 } };

const item = (id: Id, label: string, price: number, size: ItemDef['size'], description: string, ...tags: string[]): ItemDef => ({
  id,
  label,
  price,
  size,
  tags: ['arms', ...tags],
  description,
});
const loose = (id: Id, label: string): ItemDef => ({
  id,
  label,
  size: 'tiny',
  tags: ['arms', 'carry:150'],
  description: 'Brass, and heavier than it looks.',
});
export const GUN_ITEMS: readonly ItemDef[] = [
  item('pistol', 'Pistol', 640, 'small', 'Twelve in the magazine, and no use to anyone much past the end of a room.', 'firearm', 'scavenge:arms'),
  item(
    'shotgun',
    'Shotgun',
    780,
    'large',
    'Two barrels, two shells. Hard to miss with up close, and hard on the shoulder.',
    'firearm',
    'scavenge:arms',
  ),
  item('rifle', 'Hunting rifle', 1150, 'large', 'Made for deer on the far side of a valley. Slow, and very exact.', 'firearm'),
  item('box-of-pistol-rounds', 'Box of pistol rounds', 22, 'small', 'Fifty, in a plastic tray.', 'ammunition', 'scavenge:arms'),
  item('box-of-shells', 'Box of shotgun shells', 14, 'small', 'Twenty-five, red, in waxed card.', 'ammunition', 'scavenge:arms'),
  item('box-of-rifle-rounds', 'Box of rifle rounds', 32, 'small', 'Twenty, as long as a finger.', 'ammunition', 'scavenge:arms'),
  item(VEST.id, VEST.label, 420, 'medium', 'Heavy, hot, and a good deal better than nothing.', 'scavenge:arms'),
  loose('pistol-round', 'Pistol round'),
  loose('shell', 'Shotgun shell'),
  loose('rifle-round', 'Rifle round'),
];

/** `barred`: why nobody in this world has one, or null. */
export const gunStyles = (barred: FightingStyle['barred']): FightingStyle[] => {
  const style = (id: Id, label: string, description: string, hold: 'pistol' | 'rifle'): FightingStyle => ({
    id,
    label,
    description,
    weapons: [id],
    practice: id,
    hands: hold === 'rifle' ? 2 : 1,
    guard: 'parry-arms',
    hold,
    strokes: AIM_NAMES,
    guards: ['Cover up', 'Cover low'],
    pace: 1,
    skill: MARKSMANSHIP,
    grounds: RANGE,
    barred,
  });
  return [
    style('pistol', 'Pistol', 'Quick, and only sure at a few paces. Everyone hears it.', 'pistol'),
    style('shotgun', 'Shotgun', 'Two shots that hardly miss up close, and then a long moment with nothing.', 'rifle'),
    style('rifle', 'Rifle', 'Reaches further than anyone can run. Slow between shots.', 'rifle'),
  ];
};
