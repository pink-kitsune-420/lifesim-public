// Who the station and the town belong to. Needs the governments mod.
import type { AreaDef } from '@lifesim/mod-governments';

export const AREAS: AreaDef[] = [
  {
    id: 'farlight.station',
    name: 'Farlight Station',
    level: 'station',
    about: 'Everything inside the field. The committee keeps the air on.',
    within: 'farlight.charter',
    districts: ['promenade', 'docks'],
    government: 'farlight.deck',
    chosen: 'vote',
    votes: 20,
    laws: { tax: 'fair', works: 'some' },
  },
  {
    id: 'farlight.tessel',
    name: 'Tessel',
    level: 'town',
    about: 'The town, the pool, and the landing field for as long as people wipe their feet.',
    within: 'farlight.oriel',
    districts: ['tessel', 'landing'],
    government: 'oriel.moot',
    chosen: 'vote',
    votes: 14,
    laws: { tax: 'none', works: 'some', relief: 'bread' },
  },
  { id: 'farlight.oriel', name: 'Oriel', level: 'planet', about: 'Two hundred towns, and no word for capital.', within: 'farlight.charter' },
  {
    id: 'farlight.lull',
    name: 'Lull',
    level: 'town',
    about: 'Whoever has kept a lamp here for a year may say what they think, and does.',
    within: 'farlight.nacre',
    districts: ['lull', 'shelf'],
    ruler: 'whoever is nearest, usually Sill',
  },
  { id: 'farlight.nacre', name: 'Nacre', level: 'planet', about: 'One long evening, from pole to pole.', within: 'farlight.charter' },
  {
    id: 'farlight.charter',
    name: 'The Near Charter',
    level: 'treaty',
    about: 'Nine pages, agreed by everyone and read by Odile.',
    ruler: 'a meeting, every fourth year, somewhere with good soup',
  },
];
