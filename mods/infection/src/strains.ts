// Diseases that pass from one body to another, as data. Others add their own through the `strains` registry.
import type { Game, Id } from '@lifesim/engine';
import type { Footing } from '@lifesim/mod-combat';

/** How it gets in. */
export type Way = 'bite' | 'scratch' | 'air';

export interface StrainStage {
  id: Id;
  label: string;
  /** How long it lasts at the ordinary pace. */
  hours: number;
  /** What whoever has it notices when it begins. */
  feels: string;
  /** What others see. Without it nobody can tell. */
  shows?: string;
  mood?: number;
  /** Lost each hour. */
  drains?: Record<Id, number>;
  /** What it leaves of someone in a fight. */
  fight?: Partial<Footing>;
  /** 0 to 1: how grey they look. */
  pallor?: number;
}

export interface Strain {
  id: Id;
  label: string;
  description: string;
  /** The chance that one of these gives it to somebody; for `air`, of an hour in the same room. */
  catches: Partial<Record<Way, number>>;
  /** The first is before anybody can be sure. */
  stages: readonly StrainStage[];
  /** What comes after the last stage: they are no longer themselves, or they get better. */
  ends: 'turns' | 'passes';
  /** The medicine that works on it, and what that does: puts it off, or sends it away sooner. */
  medicine: { item: Id; does: 'holds' | 'shortens' };
  /** How much faster everything else they have goes meanwhile. */
  hastens?: number;
}

export const GRAVE_FEVER = 'grave-fever';
export const ASH_COUGH = 'ash-cough';

export const STRAINS: readonly Strain[] = [
  {
    id: GRAVE_FEVER,
    label: 'Grave fever',
    description: 'Passed on by a bite. After a day or two there is nobody home behind the eyes.',
    catches: { bite: 0.7, scratch: 0.12 },
    stages: [
      {
        id: 'waiting',
        label: 'Waiting to see',
        hours: 10,
        feels: 'It broke the skin. Now all you can do is clean it, and wait to see whether it was enough.',
      },
      {
        id: 'fever',
        label: 'Feverish',
        hours: 22,
        feels: 'You are shivering, and the skin around it has gone grey. It took.',
        shows: 'shivering, and grey around the mouth',
        mood: -14,
        drains: { 'need.energy': 2, 'need.food': 1 },
        fight: { breath: 0.8, skill: 0.9 },
        pallor: 0.22,
      },
      {
        id: 'failing',
        label: 'Failing',
        hours: 16,
        feels: 'You lose a minute here and there. Somebody says your name twice before you know it is yours. There is not much time.',
        shows: 'grey, slow to answer, and looking at nothing',
        mood: -26,
        drains: { 'need.energy': 3, 'need.fun': 4 },
        fight: { breath: 0.6, skill: 0.7, legs: 0.75, power: 0.85 },
        pallor: 0.42,
      },
    ],
    ends: 'turns',
    medicine: { item: 'suppressant', does: 'holds' },
  },
  {
    id: ASH_COUGH,
    label: 'Ash cough',
    description: 'Hangs in closed rooms where the lost have been. It passes, and leaves people too weak to run.',
    catches: { air: 0.05 },
    stages: [
      { id: 'catching', label: 'A tickle', hours: 18, feels: 'There is a tickle at the back of your throat.' },
      {
        id: 'coughing',
        label: 'Coughing',
        hours: 96,
        feels: 'The cough settles in, dry and grey as its name.',
        shows: 'coughing into a sleeve',
        mood: -8,
        drains: { 'need.energy': 1.5 },
        fight: { breath: 0.7 },
        pallor: 0.1,
      },
    ],
    ends: 'passes',
    medicine: { item: 'antibiotics', does: 'shortens' },
    hastens: 1.35,
  },
];

export const strains = (game: Game): readonly Strain[] => game.content.customRegistry<Strain>('strains')?.all() ?? [];
export const strainOf = (game: Game, id: Id): Strain | undefined => game.content.customRegistry<Strain>('strains')?.get(id);
export const conditionOf = (strain: Id, stage: Id): Id => `strain.${strain}.${stage}`;
