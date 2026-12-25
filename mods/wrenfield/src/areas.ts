// What is left of the map. Needs the governments mod.
import type { AreaDef } from '@lifesim/mod-governments';

export const AREAS: AreaDef[] = [
  {
    id: 'wrenfield.kestrel-row',
    name: 'Kestrel Row',
    level: 'street',
    about: 'One street, two gates, and whatever everyone agreed at supper.',
    within: 'wrenfield.town',
    districts: ['the-row'],
    government: 'wrenfield.row',
    chosen: 'vote',
    votes: 18,
    laws: { tax: 'none', works: 'none', relief: 'bread' },
  },
  {
    id: 'wrenfield.town',
    name: 'Wrenfield',
    level: 'town, once',
    about: '',
    within: 'wrenfield.county',
    districts: ['old-town', 'hollow-road'],
    silent: 'The council’s last notice is still on the door of the clinic. It says that there is no cause for alarm.',
  },
  {
    id: 'wrenfield.county',
    name: 'Wren County',
    level: 'county, once',
    about: '',
    silent: 'Nobody has answered since the second week.',
  },
];
