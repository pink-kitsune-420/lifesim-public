// Two cities of works and smoke that have outgrown the cells behind their courthouses.
import { jailApart } from '@lifesim/mod-jail';

export const AIRDOCK_GAOL = jailApart({
  id: 'brassworks.gaol',
  like: 'jail.industrial',
  heard: (game) => !!game.world.districts.clockward && !!game.world.districts.airdock,
  offer: 'Airdock Gaol',
  place: {
    id: 'airdock.gaol',
    name: 'Airdock Gaol',
    district: 'airdock',
    description: 'Three brick wings under copper roofs, and a gate that opens by itself, slowly, with a great deal of steam.',
    rooms: [
      'A counter with brass rails, a wall of numbered hooks, and little tables where two people can sit across from each other.',
      'Four riveted doors in a row, and a speaking tube that nobody answers.',
      'Pipes run the whole length of the ceiling, and tick as they cool.',
      'The last wing. Through the bars you can hear the mooring chains out on the masts.',
    ],
  },
  courthouse: {
    district: 'clockward',
    name: 'Clockward Assizes',
    description: 'Red brick, brass and soot, with two small cells for whoever is up next.',
  },
  small: { holds: 'a cell at Airdock Gaol' },
  long: { holds: 'Airdock Gaol' },
  view: [
    'The belly of an airship goes over, and takes its time.',
    'Steam from somewhere. When it clears, there is the wall again.',
    'A lamplighter on a very long ladder.',
  ],
});
export const STEELWORKS_GAOL = jailApart({
  id: 'new-foundry.gaol',
  like: 'jail.industrial',
  heard: (game) => !!game.world.districts.exchange && !!game.world.districts.steelworks,
  offer: 'The County Gaol',
  place: {
    id: 'steelworks.gaol',
    name: 'County Gaol',
    district: 'steelworks',
    description: 'Soot-dark brick between the sidings and the river, with electric lamps along the wall that are never put out.',
    rooms: [
      'A high desk, steel lockers, and small tables with a chair on either side.',
      'A row of doors and a bare bulb over each of them.',
      'Everything in here is painted the same green, up to the height of a shoulder.',
      'At night the furnaces light up the ceiling of this wing, and nobody needs a lamp.',
    ],
  },
  courthouse: { district: 'exchange', name: 'Exchange Square Courthouse' },
  small: { holds: 'a cell at the County Gaol' },
  long: { holds: 'the County Gaol' },
  view: [
    'The sky over the converters goes orange, and then dark again.',
    'A goods train. You count the wagons, and lose count at forty.',
    'Somebody across the yard is sweeping soot from one side to the other.',
  ],
});
