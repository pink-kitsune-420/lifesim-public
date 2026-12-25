// Going up a tree, and coming down again one way or the other. A view moves the body up the trunk and asks here, metre by
// metre, whether it still has hold; a view without a wood to walk into goes up and down in one go.
import { type Game, type Id, type ItemDef, type ModApi } from '@lifesim/engine';
import { diceFor, inflictLocalizedInjury, isFrozen, say, waterOnGround, wetnessOf } from '@lifesim/mod-core-life';
import { isWhole, type TreeHere } from './trees';

export const CLIMBING = 'skill.climbing';
const FALLS = 'timber.falls';

export const CLIMBING_GEAR: readonly ItemDef[] = [
  { id: 'rope', label: 'Rope', price: 14, size: 'medium', weightKg: 2.2, tags: ['tool', 'tool:rope', 'sold:gear', 'sold:smith', 'scavenge:tools'], description: 'Twenty metres. Over a bough and round you, it is the difference between a slip and a fall.' },
  { id: 'climbing-spikes', label: 'Climbing spikes', price: 38, size: 'small', weightKg: 1.3, tags: ['tool', 'tool:spikes', 'sold:gear', 'sold:smith'], description: 'Iron points that strap to your boots, for trunks with nothing to hold on to.' },
]; // prettier-ignore

/** How far up somebody standing on the ground can get a hand round a bough. */
export const REACH_UP = 2.35;
/** As far up as a rope can be thrown over something. */
const THROW = 7;
/** How far up the wood still holds somebody. */
export const topOf = (t: { h: number }): number => Math.round(t.h * 0.62 * 10) / 10;

export const carries = (game: Game, who: Id, tag: string): boolean =>
  Object.entries(game.char(who).inventory).some(([id, n]) => n > 0 && !!game.content.items.get(id)?.tags.includes(tag));
/** Tied in: they may slip, but they don't fall. */
export const isRoped = (game: Game, who: Id): boolean => carries(game, who, 'tool:rope');

/** Tall enough to be worth it. */
export const climbable = (game: Game, t: TreeHere): boolean => t.h >= 3.4 && isWhole(game.world, t);
/** Why somebody can't get up this one, or null. */
export function climbReason(game: Game, who: Id, t: TreeHere): string | null {
  if (game.hasCondition(who, 'tipsy')) return 'Not after drinks.';
  if (game.stat(who, 'need.energy') < 15) return 'You are too tired to trust your arms.';
  const low = t.boughs.reduce((m, b) => Math.min(m, b.y), Infinity);
  if (low <= REACH_UP || carries(game, who, 'tool:spikes') || (low <= THROW && isRoped(game, who))) return null;
  return low === Infinity
    ? 'There is nothing to hold on to. Climbing spikes would do it.'
    : 'The lowest bough is out of reach. A rope or climbing spikes would get you up.';
}

/** How likely somebody is to lose their hold in the next metre. */
export function slipChance(game: Game, who: Id, t: { kind: string }): number {
  if (game.option<boolean>(FALLS) === false) return 0;
  const wet = Math.max(waterOnGround(game.world), wetnessOf(game, who));
  const slick = isFrozen(game.world) && waterOnGround(game.world) > 0.1 ? 3 : 1 + 1.4 * wet;
  const worn = game.stat(who, 'need.energy') < 30 ? 1.8 : 1;
  const rotten = t.kind === 'dead-tree' ? 2.2 : 1;
  const shod = carries(game, who, 'tool:spikes') ? 0.5 : 1;
  return Math.min(0.4, 0.016 * (1.15 - Math.min(100, game.stat(who, CLIMBING)) / 100) * slick * worn * rotten * shod);
}
/** Another metre up or down. True when they lose their hold. */
export function climbed(game: Game, who: Id, t: { id: string; kind: string }): boolean {
  const skill = game.stat(who, CLIMBING);
  const lost =
    diceFor(game, `climb|${who}|${t.id}|${skill.toFixed(3)}|${game.stat(who, 'need.energy').toFixed(3)}`).next() < slipChance(game, who, t);
  game.addStats(who, { [CLIMBING]: Math.max(0.05, 0.45 - skill / 250), 'need.energy': -0.7, 'need.hygiene': -0.4, 'need.fun': 0.6 });
  return lost;
}
/** They have lost their hold, `metres` above the ground. */
export function fellFrom(game: Game, who: Id, metres: number): 'held' | 'landed' | 'hurt' {
  if (isRoped(game, who)) {
    game.narrate(say(game, 'timber.fall.roped', {}, { who }), 'warn');
    return 'held';
  }
  const dice = diceFor(game, `fall|${who}|${metres.toFixed(2)}`);
  const cause = 'a fall from a tree';
  const bad = metres > 3.4 ? 3 : metres > 2 ? 2 : 1;
  // A short drop is mostly a fright.
  const hurt = dice.next() < Math.min(0.95, 0.15 + metres * 0.24);
  const parts = ['inj.ankle-sprain', 'inj.wrist-sprain'];
  if (dice.next() < 0.5) parts.reverse();
  if (bad === 3) parts.push('inj.lower-back-strain');
  const did = hurt ? parts.slice(0, bad).filter((p) => inflictLocalizedInjury(game, who, p, { severity: bad, cause, silent: true }).ok) : [];
  game.addStats(who, { 'need.energy': -4 * bad, 'need.fun': -6 });
  game.narrate(say(game, did.length ? 'timber.fall.hurt' : 'timber.fall.soft', {}, { who }), did.length ? 'bad' : 'warn');
  if (did.length) game.remember(who, [], 'Fell out of a tree.', { kind: 'life', salience: 4 });
  return did.length ? 'hurt' : 'landed';
}

export function registerClimbing(api: ModApi): void {
  for (const i of CLIMBING_GEAR) if (!api.content.items.has(i.id)) api.item(i);
  api.worldOption({
    id: FALLS,
    label: 'Falling out of trees',
    type: 'boolean',
    default: true,
    anytime: true,
    description: 'A climber can lose their hold and be hurt. A rope prevents it.',
  });
  api.stat({
    id: CLIMBING,
    label: 'Climbing',
    kind: 'skill',
    skill: { category: 'Movement', scale: 'specialist', parent: 'skill.fitness' },
    min: 0,
    max: 100,
    initial: 5,
    format: 'level',
  });
  api.text('timber.fall.roped', [
    'Your foot goes, and the rope takes you with a jerk. You hang there a moment, turning, very fond of whoever made it.',
    'You come off, drop a metre, and stop. The knot holds. So, eventually, does your breath.',
  ]);
  api.text('timber.fall.soft', [
    'You lose your hold and come down through the leaves faster than you went up. Nothing broken, somehow.',
    'The bough you trusted wasn’t. You land in a heap and lie there taking stock.',
  ]);
  api.text('timber.fall.hurt', [
    'There is nothing under your foot, and then there is the ground. Something in you did not enjoy that.',
    'You come down hard, all at once, and know before you move that it is going to hurt.',
  ]);
  api.text('timber.climb', [
    'You go up until the trunk sways with you, sit a while with the whole country underneath, and come down again.',
    'Bark under your nails, a bird that thinks you have a nerve, and a view that nobody else has today.',
  ]);
}
