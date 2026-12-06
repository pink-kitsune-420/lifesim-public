// Harrow Bay's own written lines (T-1803): waits, evenings, the TV, people at work in the café, the pub and the
// harbour, and the town's three jobs. A `coast` line context puts them in core-life's pools (context lines count
// twice), so the town reads like the town and a week here repeats itself less.
import type { ModApi } from '@lifesim/engine';
import type { LineContextDef } from '@lifesim/mod-core-life';

export const TOWN_LINES: Record<string, string[]> = {
  'core-life.wait.nothing.coast': [
    'Gulls wheel and complain somewhere overhead.',
    'The wind changes, and you can smell the sea again.',
    'A boat engine coughs into life down at the harbour.',
    'You watch the light change on the water for a while.',
    'Somewhere a halyard taps against a mast, over and over.',
    'A gust rattles the windows and moves on.',
  ],
  'core-life.evening.rest.coast': [
    'You sit by the window and watch the harbour lights come on.',
    'The wind picks up outside. Inside it is warm enough.',
    'You put your feet up and listen to the sea.',
  ],
  'core-life.evening.end.coast': [
    'Out on the bay a light blinks, and the evening is gone.',
    'The tide comes in while you are not looking. So does the night.',
    'The gulls go quiet at last. So do you.',
    'The lighthouse beam passes over the roofs, again and again, until you stop counting.',
  ],
  'core-life.tv.coast': [
    'The local news: a lifeboat callout, a planning row, the weather. Mostly the weather.',
    'The shipping forecast comes on. You leave it on, for the sound of it.',
    'A programme about lighthouses. You know which one it should have been about.',
    'The reception drops out every time the wind gusts. You watch half a quiz show.',
  ],
  'moment.beat.cafe.work.coast': [
    '{Name} wipes salt off the window with the sleeve of {their} jumper.',
    '{Name} sets a tray of scones to cool by the open door.',
    '{Name} chats to a fisherman about the weather while the kettle boils.',
    '{Name} props the door open with a stone and lets the sea air in.',
    '{Name} pours tea into a chipped mug for someone straight off a boat.',
    '{Name} sweeps sand off the step for the third time today.',
  ],
  'moment.beat.cafe.idle.coast': [
    '{Name} watches the boats through the steamed-up window, hands round a mug.',
    '{Name} reads the tide table pinned by the door.',
    '{Name} picks at a scone and looks out at the bay.',
  ],
  'moment.beat.bar.work.coast': [
    '{Name} pulls a pint for someone still in waterproofs.',
    '{Name} hangs a damp coat by the fire and gets back behind the bar.',
    '{Name} chalks the tide times on the board by the door.',
  ],
  'moment.beat.bar.idle.coast': [
    '{Name} argues about the weather with someone at the next table.',
    '{Name} dries off by the fire, steam rising from {their} sleeves.',
    '{Name} hums along to an old sea song nobody else is singing.',
  ],
  'moment.beat.library.work.coast': [
    '{Name} files the tide tables and the bus timetable next to each other, as always.',
    '{Name} sets out a box of donated paperbacks, most of them about the sea.',
    '{Name} puts a sign by the door: the boiler is off again, keep your coat on.',
  ],
  'moment.beat.any.work.coast': [
    '{Name} works with the radio on and one eye on the sky.',
    '{Name} stops to watch a boat come in, then gets back to it.',
    '{Name} blows on cold hands and carries on.',
  ],
  'moment.beat.any.idle.coast': [
    '{Name} stands with {their} collar up against the wind.',
    '{Name} watches the gulls fight over something on the quay.',
    '{Name} looks out at the bay as if checking it is still there.',
  ],
  'work.shift.town.cafe-hand': [
    'Tea, toast and scones for the early boats. Your apron smells of the sea.',
    'A busy morning of fry-ups and gossip. You learn who caught what.',
    'Rain all shift. Every customer drips on the floor you just mopped.',
    'A slow, bright shift. You wipe the window and watch the bay.',
    'You burn one batch of scones and save the next. Nobody complains.',
  ],
  'work.shift.town.porter': [
    'Crates of ice and fish, up and down the quay before the sun is properly up.',
    'Your hands are numb by seven. The market is loud and quick and over by ten.',
    'A good catch today: more boxes than trolleys. Your back will tell you about it.',
    'Gulls follow you every step. One steals a sprat off the top crate.',
    'A quiet market, half the boats still out. You hose down the floor and go home.',
  ],
  'work.shift.town.yard-hand': [
    'Scraping and painting a hull in the cold. The boat looks better than you feel.',
    'Ropes, rust and the smell of varnish. You learn a new knot and forget an old one.',
    'You help lift a boat out of the water. Everyone shouts; nobody gets wet.',
    'Rain on the shed roof all day. You sand a mast until your arms ache.',
    'You sort a tangle of old nets. It takes all shift and you are proud of it.',
  ],
};

export function registerTownLines(api: ModApi): void {
  api.registry<LineContextDef>('line-contexts').add({ id: 'town.coast', tags: () => ['coast'] });
  for (const [key, lines] of Object.entries(TOWN_LINES)) api.text(key, lines);
}
