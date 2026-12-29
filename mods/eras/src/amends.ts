// Two places that don't think much of locking people up.
import type { JailDef } from '@lifesim/mod-jail';

/** Sunreach: put it right, or if it was bad enough, a while in a quiet room with a garden. */
export const QUIET_HOUSE: JailDef = {
  id: 'sunreach.quiet-house',
  heard: (game) => !!game.world.districts.greenbelt,
  comes: 'two of the neighbours',
  place: {
    id: 'greenbelt.quiet-house',
    name: 'The Quiet House',
    district: 'greenbelt',
    kind: 'hall',
    viewpoint: 'interior',
    tags: ['civic', 'jail'],
    description: 'A low timber house at the edge of the orchard. The doors to two of the rooms only open from the hall.',
    rooms: [
      {
        id: 'hall',
        kind: 'hall',
        name: 'The hall',
        description: 'Coats, a kettle and a round table where people say what happened.',
        tags: ['social'],
      },
      {
        id: 'room',
        kind: 'bedroom',
        name: 'The garden room',
        description: 'A narrow bed, a shelf and a window on to bean rows. The door has no handle on this side.',
        tags: ['cells'],
      },
    ],
  },
  small: {
    as: 'work',
    upTo: 24,
    offer: 'Put it right',
    task: 'Work in the shared gardens',
    holds: 'work in the gardens',
    taken: 'You sit down with whoever it happened to. It is worse than a cell for about ten minutes. Then you agree what you will do about it.',
    over: 'You shake hands on it.',
  },
  long: {
    as: 'cell',
    room: 'room',
    offer: 'The Quiet House',
    holds: 'the Quiet House',
    taken: 'They show you the room, the bed and the kettle hours. Then they close the door, gently, and it stays closed.',
    over: 'The door is open. It has been for a minute, before you notice.',
  },
  keeper: {
    role: 'Host of the Quiet House',
    looks: 'someone in a green apron with earth on their knees',
    main: '#166534',
    trim: '#fde68a',
    doing: 'keeping the Quiet House',
  },
  meals: ['Oats, seeds and a pear', 'Flatbread and whatever is ripe', 'Lentils with too much coriander'],
  court: {
    who: 'the circle',
    room: 'hall',
    chore: 'Shell beans for the kitchen',
    weak: 'the window catch',
    judge: { role: 'Listener', looks: 'a listener with a clay mug in both hands', main: '#0f766e', trim: '#fde68a' },
  },
  kept: 'a basket with your name on a leaf',
  view: ['Bees, going about it properly.', 'Somebody is tying up beans, and waves.', 'The wind turbines turn, all of them a little out of step.'],
};

/** Stone & Hearth: no locks at all. What is broken is made good, and for the worst things nobody shares your fire. */
export const APART: JailDef = {
  id: 'stone-hearth.apart',
  heard: (game) => !!game.world.places['riverbend.hearth'],
  comes: 'two of the elders',
  at: 'riverbend.hearth',
  small: {
    as: 'work',
    upTo: 24,
    offer: 'Make it good in front of everybody',
    task: 'Carry water, wood and clay for the camp',
    holds: 'making it good',
    taken: 'You stand by the Great Hearth and say what you did. Then you say what you will do about it. Everybody has heard you now.',
    over: 'It is made good.',
  },
  long: {
    as: 'stay',
    offer: 'Kept away from the fire',
    holds: 'your own hut, with nobody at your fire',
    taken: 'Nobody takes hold of you. They turn round, one after another. You are to stay in your hut until somebody comes for you.',
    over: 'Somebody scratches at the hide over your door. “Come and eat,” they say.',
  },
  keeper: { role: 'Elder', looks: 'an elder with a clay cup', main: '#78350f', trim: '#e7e5e4', doing: 'by the hearth' },
  meals: ['Cold porridge of wild barley', 'Dried fish', 'Roots from the edge of the fire'],
  kept: 'a hide bag',
  view: ['Smoke from everybody else’s fires.'],
};
