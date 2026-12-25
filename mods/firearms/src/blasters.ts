// The same for worlds set in the future: weapons that shoot light. No magazine to change, but each shot heats them, and
// one that is run too hot stops until the heat is let out. What they do is burn.
import type { Id, ItemDef } from '@lifesim/engine';
import { AIM_NAMES, type Ammunition, type Armour, type ArmourLook, type FightingStyle, type Weapon } from '@lifesim/mod-combat';
import { MARKSMANSHIP, RANGE } from './guns';

export const CELL = 'power-cell';
export const CHARGE = 'cell-charge';
/** Shots in a full cell. */
export const CELL_SHOTS = 60;

const blaster = (id: Id, label: string, shoots: Weapon['shoots'], heft: number): Weapon => ({
  id,
  label,
  swing: { cut: 0, pierce: 0, blunt: heft > 1 ? 21 : 14 },
  thrust: { cut: 0, pierce: 0, blunt: heft > 1 ? 19 : 11 },
  reach: heft > 1 ? 0.7 : 0.45,
  heft,
  look: 'steel',
  shoots,
});

export const BLASTERS: readonly Weapon[] = [
  blaster(
    'blaster',
    'Blaster',
    {
      harm: { cut: 0, pierce: 0, blunt: 4, burn: 48 },
      ammo: CHARGE,
      size: 0.24,
      draw: 0.35,
      load: 2.2,
      between: 0.3,
      heats: 0.17,
      cools: 0.16,
      kicks: 0.15,
      speed: 85,
      good: 17,
      tires: 0,
      loud: true,
      bores: 0.5,
      loads: { you: 'thumb the vent open and let the heat pour out of it', them: 'is venting a blaster that has run too hot' },
    },
    0.6,
  ),
  blaster(
    'blast-rifle',
    'Blast rifle',
    {
      harm: { cut: 0, pierce: 0, blunt: 8, burn: 82 },
      ammo: CHARGE,
      size: 0.96,
      draw: 0.7,
      load: 3,
      between: 0.7,
      heats: 0.3,
      cools: 0.13,
      kicks: 0.25,
      speed: 110,
      good: 60,
      tires: 0,
      loud: true,
      bores: 0.65,
      loads: { you: 'drop the shroud and let the heat pour out of it', them: 'is venting a rifle that has run too hot' },
    },
    1.2,
  ),
];

export const CHARGES: readonly Ammunition[] = [
  {
    id: CHARGE,
    label: 'bolt',
    bundle: { item: CELL, n: CELL_SHOTS },
    once: true,
    look: { length: 0.9, shaft: '#eafcff', feathers: '#46d3ff', glow: '#46d3ff' },
  },
];

/** Throws most of the heat back. A bullet hardly notices it. */
export const MIRROR_VEST: Armour = {
  id: 'mirror-vest',
  label: 'Mirrorweave vest',
  layer: 'padding',
  covers: ['chest', 'abs', 'upper-back', 'lower-back'],
  stops: { cut: 0.4, pierce: 0.25, blunt: 0.2, burn: 0.66 },
  bullets: 0.2,
};
export const MIRROR_LOOK: ArmourLook = {
  id: MIRROR_VEST.id,
  layer: { cloth: 'quilted', color: '#b9c6d2', trim: '#46d3ff', sleeve: 0, hem: 0.92 },
};

export const BLASTER_ITEMS: readonly ItemDef[] = [
  {
    id: 'blaster',
    label: 'Blaster',
    price: 720,
    size: 'small',
    tags: ['arms', 'firearm'],
    description: 'Light in the hand, and quick, until it is too hot to hold.',
  },
  {
    id: 'blast-rifle',
    label: 'Blast rifle',
    price: 1300,
    size: 'large',
    tags: ['arms', 'firearm'],
    description: 'Three good shots in a row. Then it wants a rest, and so will whoever you were aiming at.',
  },
  {
    id: CELL,
    label: 'Power cell',
    price: 30,
    size: 'small',
    tags: ['arms', 'ammunition'],
    description: `Good for ${CELL_SHOTS} shots. A blaster can be charged at home as well.`,
  },
  {
    id: MIRROR_VEST.id,
    label: MIRROR_VEST.label,
    price: 460,
    size: 'medium',
    tags: ['arms'],
    description: 'It throws light back where it came from. Most of it, anyway.',
  },
  { id: CHARGE, label: 'Blaster charge', size: 'tiny', tags: ['arms', 'carry:240'], description: 'What is left in the cell, one shot at a time.' },
];

export const blasterStyles = (barred: FightingStyle['barred'], unheard: FightingStyle['unheard']): FightingStyle[] => {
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
    unheard,
  });
  return [
    style('blaster', 'Blaster', 'Shot after shot, as long as you give it time to cool.', 'pistol'),
    style('blast-rifle', 'Blast rifle', 'Reaches far and burns deep. Three in a row and it is glowing.', 'rifle'),
  ];
};
