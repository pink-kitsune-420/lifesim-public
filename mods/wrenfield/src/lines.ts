// Wrenfield's own written lines, put in core-life's pools through a line context, so the Row reads like itself.
import type { ModApi } from '@lifesim/engine';
import type { LineContextDef } from '@lifesim/mod-core-life';

export const WRENFIELD_LINES: Record<string, string[]> = {
  'core-life.wait.nothing.wren': [
    'The wind moves a carrier bag from one side of the road to the other.',
    'Somewhere past the wall a car alarm tries, and gives up.',
    'You count the lamps along the wall. All lit.',
    'A crow walks down the white line as if it had right of way. It does.',
    'Rain on tin. Then only tin.',
    'Someone laughs in the kitchen, and someone else says shush, and then laughs too.',
  ],
  'core-life.evening.rest.wren': [
    'You feed the stove a chair leg and watch the varnish go blue.',
    'The boards are up, the bolt is across, and the street is quiet in the good way.',
    'You sit with your boots off. It still feels like a luxury.',
  ],
  'core-life.evening.end.wren': [
    'From the wall, faintly: “Clear.”',
    'You check the bolt, and get into bed, and get up and check the bolt.',
    'No engines, no sirens, more stars than you were ever told about.',
    'One more day. Somebody ought to carve it into the table.',
  ],
  'core-life.showered.wren': [
    'Two minutes of warm, and then the tank remembers the time of year.',
    'The water runs brown, and then grey, and then you.',
    'You use the soap like it’s the last one. It might be.',
    'Clean hair. You could run for office.',
  ],
  'moment.beat.bar.work.wren': [
    '{Name} evens up eight bowls by eye, and then by spoonful.',
    '{Name} tastes the pot, looks at the ceiling, and adds water.',
    '{Name} wipes the table down in long strokes, round the carved tally and never over it.',
  ],
  'moment.beat.bar.idle.wren': [
    '{Name} turns {their} spoon over to look at whose initials it has.',
    '{Name} listens to the gate until it shuts, and goes back to {their} bowl.',
    '{Name} saves the crust for last.',
  ],
  'moment.beat.library.work.wren': [
    '{Name} irons a page flat with the side of {their} hand.',
    '{Name} writes a date in a book, and has to stop and work out what it is.',
    '{Name} puts a love story back under Agriculture, where people will find it.',
  ],
  'core-life.walk.day.park.wren': [
    'Poppies all through the long grass. Nobody planned it.',
    'You walk the length of the gardens with your back to nothing, the way Marek showed you.',
    'A fox on the bowling green looks at you, and carries on with its day.',
    'It is so quiet that you can hear the church clock not working.',
  ],
};

export function registerWrenfieldLines(api: ModApi): void {
  for (const [id, variants] of Object.entries(WRENFIELD_LINES)) api.text(id, variants);
  api.registry<LineContextDef>('line-contexts').add({ id: 'wrenfield.wren', tags: () => ['wren'] });
}
