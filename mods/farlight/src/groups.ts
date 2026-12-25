// Who runs what on Farlight and Oriel. Needs the factions mod.
import type { FactionDef } from '@lifesim/mod-factions';

export const GROUPS: FactionDef[] = [
  {
    id: 'farlight.deck',
    name: 'The Deck Committee',
    called: 'the deck committee',
    kind: 'council',
    about: 'Air, water, rent and arguments. They meet in the Harbour Office because it has the bell.',
    colors: { main: '#2f5f86', trim: '#bfeaff' },
    seat: 'docks.office',
    members: { odile: 'chair', juno: 'member', brannock: 'member' },
    ranks: [
      { id: 'resident', label: 'Resident' },
      { id: 'member', label: 'On the committee', at: 40, admits: true },
      { id: 'chair', label: 'Chair', at: 70, leads: true },
    ],
    toward: { 'oriel.moot': 45 },
    purse: 340,
    joins: 'open',
    tasks: [
      {
        id: 'filters',
        label: 'Clean the air filters',
        minutes: 60,
        standing: 5,
        says: 'Four hundred people’s dust. You find a button, a feather and somebody’s ring.',
      },
      {
        id: 'rail',
        label: 'Walk the rail',
        minutes: 45,
        standing: 4,
        says: 'All the way round, one hand on it, counting the lamps. You try not to look over. You look over.',
      },
    ],
  },
  {
    id: 'oriel.moot',
    name: 'The Tessel Moot',
    called: 'the moot',
    kind: 'council',
    about: 'Everyone in Tessel, in a ring, one at a time.',
    colors: { main: '#3f8f8c', trim: '#ffd58a' },
    seat: 'tessel.moot',
    members: { ashka: 'stone', moss: 'elder', renn: 'neighbour', quill: 'neighbour' },
    ranks: [
      { id: 'neighbour', label: 'Neighbour' },
      { id: 'elder', label: 'Elder', at: 50, admits: true },
      { id: 'stone', label: 'Holds the stone', at: 70, leads: true },
    ],
    toward: { 'farlight.deck': 25 },
    purse: 90,
    joins: 'asked',
    wants: 12,
    tasks: [
      {
        id: 'lamps',
        label: 'Light the lamps',
        minutes: 45,
        standing: 5,
        says: 'Lowest first. By the time you reach the pool there are two moons, and you were just in time for them.',
      },
      {
        id: 'pool',
        label: 'Skim the Moon Pool',
        minutes: 60,
        standing: 5,
        says: 'Leaves, mostly. Something under the water watches you do it and seems to approve.',
      },
    ],
  },
];
