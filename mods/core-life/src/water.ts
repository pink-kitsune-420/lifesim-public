// In the water: who can swim, how fast, and what it takes out of them. Views draw it; the rules are here.

import type { ActionCtx, Game, Id, ModApi } from '@lifesim/engine';
import type { AirLimit } from './air';
import { bodyConditioningOf } from './body-conditioning';
import { carrySummary, travelEnergyRate } from './carry';
import type { TravelMode } from './index';
import { getSpeciesEntry } from './species-registry';
import { say } from './lines';
import { worldPositionOf } from './street';

/** Tag for places by water you can get into. */
export const SWIM_PLACE = 'swimming';
/** Below this nobody sets out, and out of their depth they are in trouble. */
export const SWIM_ENERGY = 4;
const ENERGY_PER_HOUR = 26;

/** Whether their body is made for water, such as a merfolk tail. */
export function bornSwimmer(game: Game, who: Id): boolean {
  const look = game.char(who).flags.visualLook as { speciesModel?: string; lowerBody?: string } | undefined;
  const own = look?.lowerBody;
  return (!own || own === 'auto' ? getSpeciesEntry(look?.speciesModel)?.bodyPlan.lowerBody : own) === 'aquatic-fin';
}

export type Swim = { speed: number; reason: null } | { speed: 0; reason: string };

/** How fast `who` swims in metres a second, or why they can't go out of their depth. */
export function swimOf(game: Game, who: Id): Swim {
  const no = (reason: string): Swim => ({ speed: 0, reason });
  for (const l of game.content.customRegistry<AirLimit>('air-limits')?.all() ?? []) {
    const why = l.stops(game, who, 'swim');
    if (why) return no(why);
  }
  if (carrySummary(game, who).loadLevel === 'overloaded') return no('You would sink with all you are carrying.');
  if (game.stat(who, 'need.energy') < SWIM_ENERGY) return no('Too tired to swim.');
  if (bornSwimmer(game, who)) return { speed: 3.2, reason: null };
  const strong = Math.max(0, (bodyConditioningOf(game, who).shoulders?.level ?? 10) - 10) / 90;
  return { speed: Math.round((0.8 + game.stat(who, 'skill.swimming') / 110 + strong * 0.25) * 100) / 100, reason: null };
}

/** Energy an hour of swimming costs: a beginner fights the water. */
export function swimEffort(game: Game, who: Id): number {
  if (bornSwimmer(game, who)) return 3;
  return travelEnergyRate(game, who, ENERGY_PER_HOUR, true) * (1.5 - game.stat(who, 'skill.swimming') / 110);
}

const practice = (game: Game, who: Id, m: number) =>
  game.addStats(who, {
    'skill.swimming': (Math.max(0.6, 4 - game.stat(who, 'skill.swimming') / 28) * m) / 60,
    'skill.fitness': (1.4 * m) / 60,
    'need.fun': (9 * m) / 60,
    'need.energy': (-swimEffort(game, who) * m) / 60,
    'need.hygiene': (4 * m) / 60,
  });

/** Fresh out of the water. */
export const drip = (game: Game, who: Id): void => void (bornSwimmer(game, who) || game.addCondition(who, 'soaked', 1));

/** Swimming in person, in the views with a world to move in. Never on a travel menu. */
export const swimMode: TravelMode = {
  id: 'swim',
  label: 'Swim',
  order: 2,
  exposed: true,
  minutes: (km) => Math.max(5, Math.round((km * 30) / 5) * 5),
  available: () => false,
  tick: (game, who, m) => {
    practice(game, who, m);
    drip(game, who);
  },
};

export function registerWater(api: ModApi): void {
  api.stat({
    id: 'skill.swimming',
    label: 'Swimming',
    kind: 'skill',
    skill: { category: 'Movement', scale: 'specialist', parent: 'skill.fitness' },
    min: 0,
    max: 100,
    initial: 12,
    format: 'level',
  });
  api.condition({ id: 'soaked', label: 'Soaking wet', description: 'Dripping from head to toe.', tone: 'neutral', mood: -1 });
  api.condition({
    id: 'half-drowned',
    label: 'Half-drowned',
    description: 'Swallowed a good deal of water. Coughing, shaking and worn out.',
    tone: 'bad',
    mood: -12,
  });

  const byWater = (ctx: ActionCtx) => {
    const pos = worldPositionOf(ctx.game.world);
    return ctx.place.tags.includes(SWIM_PLACE) || (pos?.room === null && !!pos.shore);
  };
  api.action({
    id: 'core-life.swim',
    label: 'Go for a swim',
    category: 'Leisure',
    description: 'Half an hour in the water.',
    visible: (ctx) => !!ctx.actor.isPlayer && byWater(ctx),
    available: (ctx) => {
      const { reason } = swimOf(ctx.game, ctx.actor.id);
      if (reason) return reason;
      return ctx.game.stat(ctx.actor.id, 'need.energy') < swimEffort(ctx.game, ctx.actor.id) / 2 + SWIM_ENERGY
        ? 'Too tired to swim that long.'
        : true;
    },
    minutes: 30,
    tick: (ctx, m) => practice(ctx.game, ctx.actor.id, m),
    perform(ctx) {
      const { game, actor } = ctx;
      drip(game, actor.id);
      const how = bornSwimmer(game, actor.id) ? 'born' : game.stat(actor.id, 'skill.swimming') < 30 ? 'learning' : 'able';
      game.narrate(say(game, `core-life.swim.${how}`, {}, { who: actor.id, at: ctx.place.id }), 'good');
    },
  });
  api.text('core-life.swim.learning', [
    'You splash about near the shore, and manage a few more strokes each time.',
    'You keep one foot close to the bottom. By the end you forget to.',
    'More water goes up your nose than you would like, but you are getting somewhere.',
    'You float on your back for a whole minute without sinking, and count that as a win.',
  ]);
  api.text('core-life.swim.able', [
    'You swim out with long, even strokes, turn over and float for a while looking at the sky.',
    'Out and back, out and back, until your thoughts have gone quiet.',
    'The cold is a shock and then it is the best thing about the day.',
    'You swim along the shore as far as the bend and let yourself drift home.',
  ]);
  api.text('core-life.swim.born', [
    'Below the surface everything is quiet, and you are quick as a fish.',
    'You roll, dive and come up laughing. On land you always feel a little slow.',
    'The water holds you up like an old friend.',
  ]);
  // Out of strength and out of their depth.
  api.action({
    id: 'core-life.washed-ashore',
    label: 'Get washed ashore',
    category: 'Leisure',
    listed: false,
    visible: (ctx) => !!ctx.actor.isPlayer && worldPositionOf(ctx.game.world)?.room === null,
    minutes: 30,
    perform({ game, actor }) {
      game.addCondition(actor.id, 'half-drowned', 6);
      drip(game, actor.id);
      const airless = worldPositionOf(game.world)?.breath === 0;
      game.narrate(
        airless
          ? 'There is no air left. You breathe in, and it is water. The next thing you know you are lying on the shore, coughing.'
          : 'Your arms give out and the water closes over you. The next thing you know you are lying on the shore, coughing.',
        'bad',
      );
      game.remember(actor.id, [], airless ? 'Stayed under too long, and nearly drowned.' : 'Swam out too far, and nearly drowned.', {
        kind: 'danger',
        salience: 6,
      });
    },
  });
}
