// Where Linden City keeps people: a prison of its own out by the ring road. Cases are heard at the courthouse in town.
import { jailApart } from '@lifesim/mod-jail';

export const EASTFIELD_PRISON = jailApart({
  id: 'city.prison',
  like: 'jail.modern',
  heard: (game) => !!game.world.districts.eastfield && !!game.world.districts.oldtown,
  offer: 'Eastfield Prison',
  place: {
    id: 'eastfield.prison',
    name: 'Eastfield Prison',
    district: 'eastfield',
    description: 'Long low wings of pale brick behind a fence, and a gatehouse with a bell that takes a while to be answered.',
    rooms: [
      'A desk, a row of lockers, and small tables with two chairs each. Somebody has put a plant on the windowsill.',
      'Four doors that are mostly bars, side by side. This is where people come in.',
      'The longest corridor of the three. Voices carry in here, and so does somebody’s radio.',
      'It is quieter at this end. One of the doors goes out to the yard.',
    ],
  },
  courthouse: {
    district: 'oldtown',
    name: 'Linden City Courthouse',
    description: 'Stone steps, a flag, and two cells round the side for whoever is up next.',
  },
  small: { holds: 'a cell at Eastfield Prison' },
  long: { holds: 'Eastfield Prison' },
  view: [
    'The ring road, and every so often a lorry with its lights on.',
    'A strip of grass, a fence, and a gull that owns both.',
    'The post on the corner. Whoever is up there is eating a sandwich.',
  ],
});
