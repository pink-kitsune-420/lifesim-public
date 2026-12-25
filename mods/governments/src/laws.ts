// Laws most worlds can have. Each says in its `value` what it comes to; see index.ts for what that does.
import type { LawDef } from './areas';

export const LAWS: readonly LawDef[] = [
  {
    id: 'tax',
    label: 'Taxes',
    about: 'The share taken from wages. It pays for everything else.',
    usual: 'fair',
    choices: [
      { id: 'none', label: 'No taxes', value: 0, liked: 5, minds: { company: 8, guild: 6, council: -4 }, says: 'there are no taxes any more' },
      {
        id: 'light',
        label: 'A twentieth',
        value: 0.05,
        liked: 2,
        minds: { company: 3, guild: 3 },
        says: 'a twentieth of what people earn is taken in tax',
      },
      { id: 'fair', label: 'A tenth', value: 0.1, liked: 0, says: 'a tenth of what people earn is taken in tax' },
      {
        id: 'heavy',
        label: 'A fifth',
        value: 0.2,
        liked: -7,
        minds: { company: -10, guild: -8, neighbours: -5 },
        says: 'a fifth of what people earn is taken in tax',
      },
    ],
  },
  {
    id: 'relief',
    label: 'Help for those with nothing',
    about: 'What someone gets who can’t get by.',
    usual: 'none',
    choices: [
      { id: 'none', label: 'None', liked: -1, says: 'there is no help any more for people with nothing' },
      { id: 'bread', label: 'A meal', costs: 15, liked: 3, minds: { faith: 6, neighbours: 4 }, says: 'anyone with nothing gets a meal' },
      {
        id: 'allowance',
        label: 'A weekly sum',
        value: 40,
        costs: 45,
        liked: 5,
        minds: { faith: 8, neighbours: 6, company: -4 },
        says: 'anyone with next to nothing gets a little money each week',
      },
    ],
  },
  {
    id: 'works',
    label: 'Streets and lamps',
    about: 'Whether anybody mends what breaks.',
    usual: 'some',
    choices: [
      { id: 'none', label: 'Left as they are', liked: -4, minds: { neighbours: -5 }, says: 'nobody is paid to mend the streets any more' },
      { id: 'some', label: 'Mended now and then', costs: 20, liked: 0, says: 'the streets are mended now and then' },
      { id: 'well', label: 'Kept well', costs: 55, liked: 5, minds: { neighbours: 6, guild: 4 }, says: 'the streets and the lamps are kept well' },
    ],
  },
  {
    id: 'order',
    label: 'Fines and cells',
    about: 'How hard people are dealt with when they have done something.',
    usual: 'fair',
    choices: [
      {
        id: 'mild',
        label: 'Mild',
        value: 0.5,
        liked: 0,
        minds: { watch: -6, crew: 6, faith: 4 },
        says: 'fines are halved, and the cells mostly stand empty',
      },
      { id: 'fair', label: 'Usual', value: 1, liked: 0, says: 'fines are what they always were' },
      { id: 'strict', label: 'Strict', value: 2, liked: -2, minds: { watch: 8, crew: -12 }, says: 'fines are doubled, and so is the time in a cell' },
    ],
  },
  {
    id: 'arms',
    label: 'Weapons',
    about: 'What it means to have drawn one on somebody.',
    usual: 'fair',
    choices: [
      { id: 'free', label: 'Nobody asks', value: 0.5, liked: -1, minds: { crew: 5, watch: -4 }, says: 'nobody asks what people carry any more' },
      { id: 'fair', label: 'Better left at home', value: 1, liked: 0, says: 'drawing a weapon on someone is a serious matter again' },
      {
        id: 'banned',
        label: 'Not in public',
        value: 3,
        liked: 1,
        minds: { watch: 5, crew: -9 },
        says: 'drawing a weapon on someone costs three times what it used to',
      },
    ],
  },
  {
    id: 'curfew',
    label: 'Curfew',
    about: 'Whether people may be out at night.',
    usual: 'none',
    choices: [
      { id: 'none', label: 'None', liked: 0, minds: { club: 3, crew: 3 }, says: 'people may be out as late as they like' },
      {
        id: 'night',
        label: 'Indoors from eleven to five',
        value: 20,
        liked: -6,
        minds: { watch: 5, club: -8, crew: -10 },
        says: 'everyone has to be indoors from eleven at night until five',
      },
    ],
  },
];
