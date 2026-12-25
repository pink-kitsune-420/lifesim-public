// Where Harrow Bay is, and who runs it. Needs the governments mod.
import type { AreaDef } from '@lifesim/mod-governments';

export const AREAS: AreaDef[] = [
  {
    id: 'town.bay',
    name: 'Harrow Bay',
    level: 'town',
    about: 'A harbour, a high street and the cliffs. The Harbour Committee ended up running all of it, because it was the only one that turned up.',
    within: 'town.county',
    districts: ['harbour', 'hightown', 'cliffs'],
    government: 'town.committee',
    chosen: 'vote',
    votes: 16,
    laws: { tax: 'fair', works: 'some' },
  },
  {
    id: 'town.county',
    name: 'Harrow County',
    level: 'county',
    about: 'Mostly weather, with sheep in it.',
    within: 'town.esterline',
    ruler: 'the county board in Pellin, two buses away',
  },
  {
    id: 'town.esterline',
    name: 'Esterline',
    level: 'state',
    about: 'Hills at one end, sea at the other. Harrow Bay is the other.',
    within: 'town.coast',
    ruler: 'Governor Inés Halloran',
    laws: { order: 'fair' },
    keeps: ['order'],
  },
  {
    id: 'town.coast',
    name: 'The Federated Coast',
    level: 'country',
    about: 'Nine states and one anthem, which nobody knows the second verse of.',
    ruler: 'an assembly a long way off',
    laws: { arms: 'fair' },
    keeps: ['arms'],
  },
];
