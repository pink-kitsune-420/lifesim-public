// Farlight's own written lines, put in core-life's pools through a line context.
import type { ModApi } from '@lifesim/engine';
import { groundAt, type LineContextDef } from '@lifesim/mod-core-life';

const LINES: Record<string, string[]> = {
  'core-life.wait.nothing.farlight': [
    'A small ship comes in crooked, and is talked straight.',
    'The deck hums one note. When it stops, that’s when you worry.',
    'Somebody’s laundry goes by on a trolley.',
    'You look over the rail. It’s still there. All of it.',
    'A lamp flickers, thinks about it, and carries on.',
  ],
  'core-life.wait.nothing.oriel': [
    'The violet grass leans over, all at once, and stands up again.',
    'Something with too many wings lands on your sleeve and leaves.',
    'The small moon passes the big one. It isn’t in any hurry.',
    'Copper leaves come down, ringing a little.',
    'A bell, a long way off, and then a different bell answers it.',
  ],
  'core-life.wait.nothing.passage': [
    'Nothing goes past the window, at enormous speed.',
    'Pip sorts the cutlery by weight.',
    'The engines murmur. You catch yourself murmuring back.',
    'You find the planet with your thumb, and cover it, and uncover it.',
  ],
  'core-life.wait.nothing.nacre': [
    'The sun sits on the edge of the world. It hasn’t moved. You check again.',
    'A shellback crosses the path. It takes a while, and you both see it through.',
    'Something soft and winged settles on the lamp, and the light goes pink.',
    'The glass sings one note, a long way up, and lets it go.',
    'Your breath comes out as a small cloud, and thinks about falling as snow.',
  ],
  'core-life.evening.rest.farlight': [
    'You put your feet up on the bolted bench. The rug has moved again.',
    'The kettle clicks off. Pip looks pleased.',
    'You turn the lamp down until there are more stars than cabin.',
  ],
  'core-life.showered.farlight': [
    '“Four minutes,” says the wash, and means it.',
    'Hot water, for exactly as long as you were promised.',
    'You come out pink, dry, and slightly blown about.',
    'The wash wishes you a pleasant day in a voice from thirty years ago.',
  ],
  'core-life.walk.day.park.farlight': [
    'Eleven trees. You go round them twice.',
    'Real grass, in a real square. People step over it with care.',
    'A child tells you which tree is theirs, and lets you touch it.',
  ],
  'core-life.walk.day.park.oriel': [
    'The path is warm through your boots. You take them off, like everyone else.',
    'You’re a little light here. Every step goes slightly further than you meant.',
    'Both moons are up, thin as nail parings, in broad daylight.',
    'Something sings from the copper trees, stops when you do, and starts again when you go.',
  ],
  'core-life.walk.day.park.nacre': [
    'You walk between blades of glass, and see yourself in every one, going the other way.',
    'You weigh about half what you’re used to. You try one long step, and then a longer one.',
    'A drift goes by at head height, lit up like a paper lantern, on no particular errand.',
    'You hum to see what happens. The field gives it back a third higher.',
  ],
};

export function registerFarlightLines(api: ModApi): void {
  for (const [id, variants] of Object.entries(LINES)) api.text(id, variants);
  api.registry<LineContextDef>('line-contexts').add({ id: 'farlight.ground', tags: (game) => [groundAt(game.world)?.id ?? 'farlight'] });
}
