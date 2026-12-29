// Drawing on what isn't yours: who sees it, and what comes of it. Only where there is a law about it.
import { minuteOfDay, owns, type Game, type Id } from '@lifesim/engine';
import { chargeOf, isDead, keeperOf, layCharge } from '@lifesim/mod-combat';
import { diceFor, isStormy, say } from '@lifesim/mod-core-life';
import { lawAt, patrolGuardsAt, type LawDef } from '@lifesim/mod-governments';
import { TROUBLE, type Drawing } from './drawings';
import { toolOf } from './tools';

export const WALLS_LAW: LawDef = {
  id: 'walls',
  label: 'Drawing on walls',
  about: 'What it means to draw on a wall that isn’t yours.',
  usual: 'fined',
  choices: [
    { id: 'free', label: 'Anybody may', value: 0, liked: 0, minds: { club: 4, crew: 3, company: -4 }, says: 'anybody may draw on the walls' },
    { id: 'fined', label: 'It is fined', value: 40, liked: 0, says: 'drawing on other people’s walls is fined' },
    { id: 'cells', label: 'It is a crime', value: 120, liked: -2, minds: { watch: 4, company: 3, crew: -8, club: -5 }, says: 'people who draw on walls end up in a cell' },
  ],
}; // prettier-ignore

/** How likely it is that somebody comes by and looks, from 0 to 1. Fewer people are about at night and in a storm. */
export function eyesAbout(game: Game, place: Id, who: Id): number {
  const at = minuteOfDay(game.world.time);
  const hour = at < 300 ? 0.1 : at < 420 ? 0.25 : at < 1200 ? 0.6 : at < 1380 ? 0.35 : 0.18;
  const here = game.presentAt(place, who).filter((c) => !c.isPlayer).length;
  return Math.min(0.95, (hour + Math.min(0.3, here * 0.1)) * (isStormy(game.world) ? 0.4 : 1));
}

export type Outcome = 'lawful' | 'unseen' | 'seen' | 'stopped';
/** What comes of a drawing somebody has just finished. */
export function answerFor(game: Game, who: Id, d: Drawing, minutes: number): Outcome {
  const place = d.place ? game.world.places[d.place] : undefined;
  // A house that is nobody's in particular lies under the laws of where you are.
  const at = place?.id ?? game.char(who).location;
  if (owns(place, who) || !game.option<boolean>(TROUBLE)) return 'lawful';
  const law = lawAt(game, at, 'walls');
  if (!law?.value) return 'lawful';
  const dice = diceFor(game, `drawing|${who}|${d.n}`);
  const watch = patrolGuardsAt(game.world, at)[0];
  // The longer it takes, the more people pass.
  const eyes = 1 - (1 - eyesAbout(game, at, who)) ** (0.4 + minutes / 30);
  if (dice.next() > (watch ? Math.max(0.5, eyes) : eyes)) {
    game.narrate(say(game, 'drawing.unseen', {}, { who }), 'info');
    return 'unseen';
  }
  const owner = place?.owner ? game.world.characters[place.owner] : undefined;
  if (owner && !owner.isPlayer && !isDead(owner)) game.relate(owner.id, who, { 'rel.affection': -4, 'rel.trust': -5 });
  const keeper = keeperOf(game, at);
  const order = lawAt(game, at, 'order')?.value ?? 1;
  const light = toolOf(game, d.tool)?.washes ? 0.25 : 1;
  const charge = {
    what: light < 1 ? 'chalking on somebody’s wall' : 'painting on somebody’s wall',
    fine: Math.max(5, Math.round((law.value * light * order * (keeper.fines ?? 1)) / 5) * 5),
    hours: Math.max(1, Math.round((law.id === 'cells' ? 24 : 3) * light * order)),
  };
  if (!chargeOf(game, who)?.caught && dice.next() < (watch ? 0.75 : 0.3)) {
    layCharge(
      game,
      who,
      charge,
      watch ? `“That isn’t your wall.” ${watch.name} has been standing there for a while.` : 'Somebody has shouted for help.',
    );
    return 'stopped';
  }
  layCharge(game, who, charge);
  game.narrate(say(game, 'drawing.seen', {}, { who }), 'warn');
  return 'seen';
}

export const TROUBLE_LINES = {
  'drawing.unseen': ['Nobody came by. It is just you and the wall.', 'A door closes somewhere, but nobody looks round the corner.', 'You step back, look at it, and look both ways. Nobody.'],
  'drawing.seen': ['Somebody saw you. They didn’t say anything, and that is worse.', 'A curtain moves across the street. Somebody has had a good look at you.', 'Someone passing slows down, looks at the wall, looks at you, and walks on faster.'],
}; // prettier-ignore
