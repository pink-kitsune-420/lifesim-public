// How the Row runs itself. Needs the factions mod.
import type { FactionDef } from '@lifesim/mod-factions';

export const GROUPS: FactionDef[] = [
  {
    id: 'wrenfield.row',
    name: 'The Row',
    called: 'the Row',
    kind: 'council',
    about: 'Everyone who lives behind the wall. They talk things over at supper, and whoever is loudest washes up.',
    colors: { main: '#c78a3b', trim: '#3b2e22' },
    seat: 'row.kitchen',
    ranks: [
      { id: 'neighbour', label: 'Neighbour' },
      { id: 'voice', label: 'A voice at the table', at: 40, admits: true },
      { id: 'speaker', label: 'Speaks for the Row', at: 65, leads: true },
    ],
    members: { imani: 'speaker', priya: 'voice', bea: 'voice', rafi: 'neighbour', wes: 'neighbour', sunny: 'neighbour' },
    toward: { 'wrenfield.watch': 75 },
    purse: 30,
    joins: 'open',
    vote: { never: 'Everyone on the Row has a say in that.' },
    tasks: [
      {
        id: 'pot',
        label: 'Peel, stir and wash up',
        minutes: 60,
        standing: 4,
        says: 'Rafi talks the whole time. You learn eleven things about lentils.',
      },
      {
        id: 'water',
        label: 'Carry water',
        minutes: 45,
        standing: 4,
        skill: 'skill.fitness',
        says: 'Up the street and back, six times. Your arms are longer than they were.',
      },
      {
        id: 'tins',
        label: 'Bring something for the pot',
        minutes: 15,
        needs: { tag: 'ration', label: 'food that keeps' },
        standing: 7,
        says: 'It goes on the shelf with the label facing out, and people walk past to look at it.',
      },
    ],
  },
  {
    id: 'wrenfield.watch',
    name: 'The Watch',
    called: 'the watch',
    kind: 'watch',
    about: 'Two gates, one bell, and somebody awake all night.',
    colors: { main: '#4d5d4a', trim: '#c7b48c' },
    seat: 'row.yard',
    members: { marek: 'captain', jonah: 'guard' },
    ranks: [
      { id: 'hand', label: 'Spare pair of eyes' },
      { id: 'guard', label: 'On the gate', at: 30 },
      { id: 'captain', label: 'Runs the watch', at: 70, leads: true },
    ],
    purse: 12,
    joins: 'asked',
    wants: 6,
    tasks: [
      {
        id: 'wall',
        label: 'Walk the wall',
        minutes: 60,
        standing: 5,
        says: 'You check every sheet and every bolt. One of them is a road sign that says WELCOME.',
      },
      {
        id: 'mend',
        label: 'Mend a gap',
        minutes: 75,
        needs: { tag: 'material:wood', n: 2, label: 'wood' },
        standing: 8,
        says: 'It isn’t pretty. Marek leans his whole weight on it, and nods.',
      },
    ],
  },
];
