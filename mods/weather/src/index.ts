import { hm, type Game, type ModDefinition } from '@lifesim/engine';
import {
  diceFor,
  groundUnder,
  hasWeatherProtection,
  isIcy,
  isSlippery,
  isRainedOn,
  say,
  seasonOf,
  type Season,
  type ChatTopicDef,
  type LineContextDef,
  type TravelData,
  slipped,
  snowOn,
  type TravelMode,
  weatherOver,
} from '@lifesim/mod-core-life';

export interface Weather {
  id: 'sunny' | 'cloudy' | 'rain' | 'cold' | 'snow' | 'hot';
  label: string;
  line: string;
}

export const WEATHER: (Weather & { weight: number })[] = [
  { id: 'sunny', label: 'Sunny', line: 'Clear skies.', weight: 3 },
  { id: 'cloudy', label: 'Cloudy', line: 'A flat grey sky.', weight: 4 },
  { id: 'rain', label: 'Rain', line: 'Steady rain.', weight: 3 },
  { id: 'cold', label: 'Cold', line: 'A sharp, bitter cold.', weight: 1 },
  // Only in their seasons.
  { id: 'snow', label: 'Snow', line: 'Snow, coming down thick and quiet.', weight: 0 },
  { id: 'hot', label: 'Hot', line: 'Still, heavy heat.', weight: 0 },
];

export const weatherNow = (game: Game): Weather | null => (weatherOver(game.world) as unknown as Weather | undefined) ?? null;

/** Weight multipliers per climate setting. */
const CLIMATES: Record<string, Partial<Record<Weather['id'], number>>> = {
  mild: {},
  wet: { rain: 2, snow: 1.5, sunny: 0.5 },
  dry: { rain: 0.3, snow: 0.3, sunny: 1.5 },
};

/** The odds in each season. Spring, and ground without seasons, goes by the weights above. */
const BY_SEASON: Record<Exclude<Season, 'spring'>, Record<Weather['id'], number>> = {
  summer: { sunny: 5, cloudy: 2, rain: 1.5, cold: 0, snow: 0, hot: 2 },
  autumn: { sunny: 2, cloudy: 4, rain: 4, cold: 1.5, snow: 0, hot: 0 },
  winter: { sunny: 1.5, cloudy: 3, rain: 1.5, cold: 2.5, snow: 3, hot: 0 },
};

/** Whether there is snow on the ground: from the day it falls until something melts it. */
export const snowLies = (game: Game): boolean => snowOn(game.world);

function roll(game: Game, climate = 'mild'): void {
  const season = seasonOf(game.world) ?? 'spring';
  const weights = WEATHER.map((w) => (season === 'spring' ? w.weight : BY_SEASON[season][w.id]) * (CLIMATES[climate]?.[w.id] ?? 1));
  const total = weights.reduce((s, w) => s + w, 0);
  let r = game.rng.next() * total;
  const pick = WEATHER.find((_w, i) => (r -= weights[i]!) < 0) ?? WEATHER[0]!;
  // Now and then it means it: more often late in the year, and in the heat of summer.
  const storm =
    (pick.id === 'rain' || pick.id === 'snow') &&
    diceFor(game, `storm|${game.world.time}`).next() < { spring: 0.12, summer: 0.2, autumn: 0.24, winter: 0.2 }[season];
  const lying = pick.id === 'snow' || (season === 'winter' && snowOn(game.world) && (pick.id === 'cold' || pick.id === 'cloudy'));
  game.setFlag(undefined, 'weather', {
    id: pick.id,
    label: storm ? (pick.id === 'snow' ? 'Blizzard' : 'Storm') : pick.label,
    line: storm ? 'A gale, and everything it can carry.' : pick.line,
    ...(storm ? { storm } : {}),
    ...(lying ? { lying } : {}),
    ...groundUnder(game.world, lying),
  });
}

/**
 * Optional mod: daily weather. Shows the patch API: it wraps core-life's travel and park-walk
 * actions instead of editing them, so removing this mod leaves them exactly as they were.
 */
export const weather: ModDefinition = {
  id: 'weather',
  name: 'Weather',
  version: '0.2.1',
  description: 'Daily weather that follows the season. Walking in the rain gets you wet; parks are less fun in a downpour.',
  requires: { 'core-life': '^0.3.0' },
  settings: [
    {
      id: 'climate',
      label: 'Climate',
      type: 'select',
      default: 'mild',
      description: 'How often it rains. Applies from the next weather change.',
      options: [
        { value: 'mild', label: 'Mild (mixed)' },
        { value: 'wet', label: 'Wet (rain twice as often)' },
        { value: 'dry', label: 'Dry (mostly sun)' },
      ],
    },
  ],
  setup(api) {
    const climate = api.setting<string>('climate');
    api.system({ id: 'weather.daily', every: 1440, offset: hm(5), run: (game) => roll(game, climate) });
    api.on('player.set', (_ev, game) => {
      if (!game.world.flags.weather) roll(game, climate);
    });

    // Out in it in person, in the views with a street to walk down.
    api.system({
      id: 'weather.caught-out',
      each: 'player',
      every: 15,
      run(game) {
        const { id, flags } = game.player;
        if (!flags.hasActed || !isRainedOn(game, id)) return;
        const left = ((game.player.conditions['rain-soaked'] ?? 0) - game.world.time) / 60;
        if (left > 1.5) return;
        const already = left > 0;
        game.addCondition(id, 'rain-soaked', already ? 2 : 1);
        if (already) return;
        const last = flags.soakedAt as number | undefined;
        if (last === undefined || game.world.time - last >= 180) game.narrate(say(game, 'weather.soaked.out', {}, { who: id }), 'warn');
        game.setFlag(id, 'soakedAt', game.world.time);
      },
    });
    api.text('weather.soaked.out', [
      'The rain is through your sleeves already.',
      'Your hair is flat to your head and there is water in your collar.',
      'You are getting properly wet out here.',
      'Your clothes have gone dark and heavy with rain.',
      'There is no use hurrying now. You are as wet as you are going to get.',
    ]);

    // Written lines in the weather (T-903): "rain" indoors (coming in out of it), "rain-out" in the open.
    api.registry<LineContextDef>('line-contexts').add({
      id: 'weather.today',
      tags(game, about) {
        const w = weatherNow(game);
        if (!w) return [];
        const at = about.at ?? (about.who ? game.world.characters[about.who]?.location : undefined);
        const out = !!at && !!game.world.places[at]?.tags.includes('outdoors');
        return [out ? `${w.id}-out` : w.id];
      },
    });
    api.text('core-life.arrives.rain', [
      '{Name} comes in out of the rain, shaking {their} umbrella.',
      '{Name} arrives soaked to the knees and laughing about it.',
      '{Name} hurries in, rain dripping from {their} hood.',
      '{Name} stamps the wet off {their} shoes in the doorway.',
    ]);
    api.text('core-life.leaves.rain', [
      '{Name} pulls up {their} hood and heads out into the rain.',
      '{Name} looks at the rain, sighs, and goes anyway.',
      '{Name} makes a run for it through the rain.',
    ]);
    api.text('core-life.arrives.cold', [
      '{Name} comes in red-cheeked from the cold, rubbing {their} hands.',
      '{Name} arrives wrapped in a scarf up to the eyes.',
      '{Name} hurries in out of the cold and stands by the radiator.',
    ]);
    api.text('core-life.leaves.cold', ['{Name} zips up {their} coat to the chin and goes.', '{Name} braces for the cold and steps out.']);
    api.text('core-life.arrives.snow', [
      '{Name} comes in with snow on {their} shoulders.',
      '{Name} stamps the snow off {their} boots in the doorway.',
      '{Name} arrives pink-nosed, brushing snowflakes out of {their} hair.',
    ]);
    api.text('core-life.leaves.snow', [
      '{Name} winds a scarf round twice and goes out into the snow.',
      '{Name} heads out, and the snow takes the sound of {their} steps.',
    ]);
    api.text('core-life.arrives.snow-out', [
      '{Name} comes crunching along through the snow.',
      '{Name} walks up with {their} hands deep in {their} pockets.',
    ]);
    api.text('core-life.arrives.hot', ['{Name} comes in out of the heat and stands in the shade a moment.', '{Name} arrives fanning {themself}.']);
    api.text('core-life.arrives.hot-out', ['{Name} strolls up slowly. Nobody is hurrying in this heat.', '{Name} comes along keeping to the shade.']);
    api.text('core-life.arrives.sunny', [
      '{Name} comes in squinting from the sunshine.',
      '{Name} arrives with sunglasses pushed up on {their} head.',
    ]);
    api.text('core-life.arrives.rain-out', ['{Name} trudges along the wet path, hood up.', '{Name} comes through the rain under a big umbrella.']);
    api.text('core-life.arrives.sunny-out', ['{Name} strolls up, enjoying the sun.', '{Name} wanders over, face turned to the sun.']);
    api.text('core-life.arrives.cold-out', ['{Name} comes along stamping {their} feet against the cold.', '{Name} arrives, breath steaming.']);

    // Everyone talks about the weather (T-1003), more so when there's something to say.
    const TALK: Record<Weather['id'], [string, number]> = {
      rain: ['the rain', 2],
      cold: ['the cold snap', 2],
      snow: ['the snow', 2.5],
      hot: ['the heat', 2],
      sunny: ['the sunshine', 1.5],
      cloudy: ['the grey sky', 0.6],
    };
    api.registry<ChatTopicDef>('chat-topics').add({
      id: 'weather.topics',
      topics: (game) => {
        const w = weatherNow(game);
        return w ? [{ text: TALK[w.id][0], weight: TALK[w.id][1] }] : [];
      },
    });
    api.text('weather.soaked.walk', [
      'You arrive soaked, hair plastered to your forehead.',
      'You arrive dripping. Your shoes squelch.',
      'The rain found every gap in your coat. You arrive wet through.',
      'You arrive soaked to the knees, shaking water off your sleeves.',
      'Rain down your collar, rain in your socks. You arrive drenched.',
      'You arrive with rain running off your nose and a puddle forming at your feet.',
      'By the time you get there your coat is twice as heavy.',
      'You arrive wet through and steaming slightly.',
      'Your umbrella gave up halfway. You arrive soaked.',
      'You squelch in, wringing out your sleeves.',
    ]);
    api.text('weather.soaked.ride', [
      'You arrive soaked, with a stripe of road spray up your back.',
      'You arrive wet through, every puddle on the way splashed up your legs.',
      'The rain stung your face the whole way. You arrive drenched.',
      'You arrive dripping, fingers numb with wet and cold.',
      'Soaked from the ride, you peel off your wet jacket.',
    ]);
    // Any way of travelling that is out in the open (walking, cycling, skating...) gets rained on.
    const modes = api.registry<TravelMode>('travel-modes');
    api.patch('action', 'core-life.travel', (def) => {
      const perform = def.perform;
      def.perform = (ctx) => {
        perform(ctx);
        const w = weatherNow(ctx.game);
        const d = ctx.variant?.data as unknown as TravelData | undefined;
        const mode = d && modes.get(d.mode);
        if (!mode?.exposed || !w) return;
        // On ice, one trip in eight or so ends on the ground.
        if (ctx.actor.isPlayer && isSlippery(ctx.game) && isIcy(ctx.game.world) && diceFor(ctx.game, `ice|${ctx.game.world.time}`).next() < 0.12)
          slipped(ctx.game, ctx.actor.id, { on: 'ice', riding: mode.id !== 'walk' });
        if (w.id === 'rain') {
          if (hasWeatherProtection(ctx.game, ctx.actor.id, 'rain')) {
            const lastDry = ctx.actor.flags.dryArrivedAt as number | undefined;
            if (lastDry === undefined || ctx.game.world.time - lastDry >= 240)
              ctx.game.narrate('Rain patters off your gear, but you make it there dry.', 'scene');
            ctx.game.setFlag(ctx.actor.id, 'dryArrivedAt', ctx.game.world.time);
            return;
          }
          const wet = mode.id === 'walk' ? 6 : 9;
          ctx.game.addStats(ctx.actor.id, { 'need.hygiene': -wet, 'need.fun': -3 });
          if (ctx.game.content.conditions.has('rain-soaked')) ctx.game.addCondition(ctx.actor.id, 'rain-soaked', 2);
          // Said once per wet spell: three more soaked arrivals in an afternoon would be noise (T-1002).
          const last = ctx.actor.flags.soakedAt as number | undefined;
          if (last === undefined || ctx.game.world.time - last >= 180)
            ctx.game.narrate(say(ctx.game, mode.id === 'walk' ? 'weather.soaked.walk' : 'weather.soaked.ride', {}, { who: ctx.actor.id }), 'warn');
          ctx.game.setFlag(ctx.actor.id, 'soakedAt', ctx.game.world.time);
        } else if (w.id === 'cold' || w.id === 'snow') {
          if (!hasWeatherProtection(ctx.game, ctx.actor.id, 'cold')) ctx.game.addStats(ctx.actor.id, { 'need.energy': -3 });
        }
      };
    });

    api.patch('action', 'core-life.walk', (def) => {
      const tick = def.tick;
      def.tick = (ctx, m) => {
        tick?.(ctx, m);
        const w = weatherNow(ctx.game)?.id;
        if (w === 'rain') ctx.game.addStats(ctx.actor.id, { 'need.fun': (-5 * m) / 60, 'need.hygiene': (-6 * m) / 60 });
        if (w === 'sunny' || w === 'snow') ctx.game.addStats(ctx.actor.id, { 'need.fun': (3 * m) / 60 });
      };
    });
  },
};
