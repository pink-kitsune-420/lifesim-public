// Aldermere's own written lines, put in core-life's pools through a line context, so the town reads like itself.
import type { ModApi } from '@lifesim/engine';
import type { LineContextDef } from '@lifesim/mod-core-life';

export const ALDERMERE_LINES: Record<string, string[]> = {
  'core-life.wait.nothing.alder': [
    'Somewhere a cart goes by, one wheel complaining.',
    'Smoke drifts over the roofs and thins out.',
    'A dog barks twice, thinks better of it, and lies down.',
    'You watch the light move a finger’s width along the wall.',
    'The bell rings the hour. Near enough.',
    'Two sparrows fight over a straw. Neither wins.',
  ],
  'core-life.evening.rest.alder': [
    'You bank the fire and watch the last of it glow.',
    'The shutters are closed, the candle is lit, and nobody wants anything from you.',
    'You put your feet to the hearth and listen to the thatch settle.',
  ],
  'core-life.evening.end.alder': [
    'The candle gutters. That is the day, then.',
    'An owl calls from the oak on the green, and another answers from the hill.',
    'The watch goes past calling the hour. All’s well, apparently.',
    'You cover the embers for the morning.',
  ],
  'core-life.showered.alder': [
    'Two kettles of hot water and a hard brush. You come out pink.',
    'You sit in the tub until the water is only warm, then only wet.',
    'Clean, dry and smelling faintly of tallow soap. Better.',
    'You pour the last bucket over your head and gasp. Awake now.',
  ],
  'moment.beat.bar.work.alder': [
    '{Name} rolls a fresh barrel into place with one hip.',
    '{Name} wipes down the board and sets out six mugs without looking.',
    '{Name} swats someone’s boots off the bench in passing.',
  ],
  'moment.beat.bar.idle.alder': [
    '{Name} turns a mug round by its handle, listening to the next table.',
    '{Name} leans toward the fire until {their} sleeves steam.',
    '{Name} hums the drum’s part of a tune with no drum in it.',
  ],
  'moment.beat.library.work.alder': [
    '{Name} sharpens a quill, tries it, and sharpens it again.',
    '{Name} blows gently on a wet line of ink.',
    '{Name} checks the chain on the big herbal, out of habit.',
  ],
  'core-life.walk.day.park.alder': [
    'You walk the green, touch the old oak for luck, and come back lighter.',
    'Larks go up out of the barley as you pass.',
    'The path runs along the brook. You let it do the thinking.',
    'From the rise you can see the whole town, small enough to put in a pocket.',
  ],
};

export function registerAldermereLines(api: ModApi): void {
  for (const [id, variants] of Object.entries(ALDERMERE_LINES)) api.text(id, variants);
  api.registry<LineContextDef>('line-contexts').add({ id: 'aldermere.alder', tags: () => ['alder'] });
}
