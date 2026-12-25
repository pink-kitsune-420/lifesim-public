// Where Linden City is, and who runs it. Needs the governments mod.
import type { AreaDef } from '@lifesim/mod-governments';

export const AREAS: AreaDef[] = [
  {
    id: 'city.linden',
    name: 'Linden City',
    level: 'city',
    about: 'Four districts and a river. The council settles taxes, streets and most of what people complain about.',
    within: 'city.county',
    districts: ['oldtown', 'riverside', 'northgate', 'eastfield'],
    government: 'city.council',
    chosen: 'vote',
    votes: 13,
    laws: { tax: 'fair', works: 'some' },
  },
  {
    id: 'city.county',
    name: 'Linden County',
    level: 'county',
    about: 'The city, eleven villages, and a long argument about who pays for the bridge.',
    within: 'city.esterline',
    ruler: 'a county board that meets on alternate Thursdays',
  },
  {
    id: 'city.esterline',
    name: 'Esterline',
    level: 'state',
    about: 'Hills at one end, sea at the other, and trains between them, mostly.',
    within: 'city.coast',
    ruler: 'Governor Inés Halloran',
    laws: { order: 'fair' },
    keeps: ['order'],
  },
  {
    id: 'city.coast',
    name: 'The Federated Coast',
    level: 'country',
    about: 'Nine states and one anthem, which nobody knows the second verse of.',
    ruler: 'an assembly in a city you have only seen on the news',
    laws: { arms: 'fair' },
    keeps: ['arms'],
  },
];
