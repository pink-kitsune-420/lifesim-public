// What the Row does with somebody who has gone too far. There are eight of them, so mostly it is work.
import type { JailDef } from '@lifesim/mod-jail';

/** Behind the butcher's. Everybody knows what it is for, and nobody likes it. */
export const COLD_STORE_PLACE = {
  id: 'row.cold-store',
  name: 'The cold store',
  district: 'the-row',
  kind: 'cold-store',
  viewpoint: 'interior',
  tags: ['jail'],
  description: 'The butcher’s old cold store. The cold went with the power. The door is as thick as it ever was, and opens from one side.',
  rooms: [
    {
      id: 'front',
      kind: 'office',
      name: 'The front',
      description: 'A chair, a lamp and a book about boats. Whoever is on watch sits here.',
      tags: ['work'],
    },
    {
      id: 'store',
      kind: 'dungeon',
      name: 'The store room',
      description: 'White tiles, a rail of hooks, and the cage the meat was kept in. Somebody has put a blanket in there, a good one.',
      tags: ['cells'],
    },
  ],
} satisfies JailDef['place'];

export const COLD_STORE: JailDef = {
  id: 'wrenfield.cold-store',
  heard: (game) => !!game.world.districts['the-row'],
  comes: 'two from the Row',
  place: COLD_STORE_PLACE,
  small: {
    as: 'work',
    upTo: 24,
    offer: 'Extra work for the Row',
    task: 'Haul, dig and mend for the Row',
    holds: 'extra work',
    taken: 'They talk it over at the Long Table, with you sitting there. Nobody shouts. There is always something that needs carrying.',
    over: 'That is that, then.',
  },
  long: {
    as: 'cell',
    room: 'store',
    offer: 'The cold store',
    holds: 'the cold store',
    taken: '“We can’t spare the food, and we can’t spare you,” somebody says. The door shuts like a fridge, because it is one.',
    over: 'The big handle turns. “Come on,” somebody says. “There’s work.”',
  },
  meals: ['Oats, with salt', 'Beans, the same as everybody', 'Soup, and nobody had seconds either'],
  court: {
    who: 'the Row',
    room: 'front',
    chore: 'Pick over the beans',
    weak: 'the rusted bolt at the bottom of the cage',
    judge: { role: 'Speaks for the Row', looks: 'somebody from the Row with rolled-up sleeves and a notebook', main: '#57534e', trim: '#d6d3d1' },
  },
  kept: 'a crate with your name on it in chalk',
  view: ['There is a vent. Through it you can see one leaf.', 'Somebody on the wall says “clear”, to nobody.', 'You hear the big pot being scraped.'],
};
