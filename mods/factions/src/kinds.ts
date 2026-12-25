// Sorts of group most worlds have. A world can add its own, or give one group ranks and work of its own.
import type { FactionKind, FactionTask } from './groups';

const HAND: FactionTask = {
  id: 'hand',
  label: 'Lend a hand with whatever there is',
  minutes: 60,
  standing: 4,
  says: 'You carry, hold and fetch until somebody says that will do. It is noticed.',
};

export const KINDS: readonly FactionKind[] = [
  {
    id: 'guild',
    label: 'Guild',
    ranks: [
      { id: 'apprentice', label: 'Apprentice' },
      { id: 'journeyman', label: 'Journeyman', at: 35 },
      { id: 'warden', label: 'Warden', at: 60, admits: true, pay: 8 },
      { id: 'master', label: 'Guild master', at: 70, leads: true, pay: 15 },
    ],
    tasks: [
      HAND,
      {
        id: 'ledger',
        label: 'Go through the accounts',
        minutes: 90,
        standing: 5,
        says: 'Three sums don’t come out, and two of them were your fault. The third wasn’t.',
      },
    ],
  },
  {
    id: 'watch',
    label: 'Watch',
    ranks: [
      { id: 'recruit', label: 'Recruit' },
      { id: 'guard', label: 'Guard', at: 30, pay: 12 },
      { id: 'sergeant', label: 'Sergeant', at: 55, admits: true, pay: 18 },
      { id: 'captain', label: 'Captain', at: 75, leads: true, pay: 30 },
    ],
    tasks: [
      {
        id: 'round',
        label: 'Walk a round with them',
        minutes: 90,
        standing: 5,
        skill: 'skill.fitness',
        says: 'You walk the whole round and try every door. All of them are shut, which is the idea.',
      },
      { ...HAND, label: 'Clean what needs cleaning' },
    ],
  },
  {
    id: 'council',
    label: 'Council',
    ranks: [
      { id: 'member', label: 'Member' },
      { id: 'councillor', label: 'Councillor', at: 45, admits: true },
      { id: 'chair', label: 'Chair', at: 65, leads: true },
    ],
    tasks: [
      {
        id: 'meeting',
        label: 'Sit through a meeting',
        minutes: 90,
        standing: 4,
        says: 'It takes ninety minutes to agree on the date of the next one. You are thanked for coming.',
      },
      {
        id: 'leaflets',
        label: 'Go door to door',
        minutes: 75,
        standing: 5,
        skill: 'skill.charisma',
        says: 'Eleven doors, four conversations, one dog. Someone writes it all down.',
      },
    ],
  },
  {
    id: 'club',
    label: 'Club',
    startable: true,
    ranks: [
      { id: 'member', label: 'Member' },
      { id: 'regular', label: 'Regular', at: 35, admits: true },
      { id: 'organiser', label: 'Organiser', at: 60, leads: true },
    ],
    tasks: [HAND],
  },
  {
    id: 'company',
    label: 'Company',
    startable: true,
    ranks: [
      { id: 'hand', label: 'Hand' },
      { id: 'partner', label: 'Partner', at: 55, admits: true, pay: 20 },
      { id: 'head', label: 'Head', at: 75, leads: true, pay: 30 },
    ],
    tasks: [HAND],
  },
  {
    id: 'crew',
    label: 'Crew',
    startable: true,
    ranks: [
      { id: 'new', label: 'New face' },
      { id: 'crew', label: 'One of the crew', at: 35 },
      { id: 'second', label: 'Second', at: 60, admits: true },
      { id: 'boss', label: 'Boss', at: 75, leads: true },
    ],
    tasks: [{ ...HAND, label: 'Keep watch while they talk', says: 'Nobody comes. That was the job.' }],
  },
  {
    id: 'faith',
    label: 'Congregation',
    startable: true,
    ranks: [
      { id: 'friend', label: 'Friend of the house' },
      { id: 'keeper', label: 'Keeper', at: 45, admits: true },
      { id: 'elder', label: 'Elder', at: 70, leads: true },
    ],
    tasks: [{ ...HAND, label: 'Sweep, and set out the candles', says: 'It is quiet work, and you find you don’t mind.' }],
  },
  {
    id: 'neighbours',
    label: 'Neighbours',
    startable: true,
    ranks: [
      { id: 'neighbour', label: 'Neighbour' },
      { id: 'organiser', label: 'Organiser', at: 50, admits: true, leads: true },
    ],
    tasks: [HAND],
  },
];
