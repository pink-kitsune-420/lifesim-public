// People who run into things, trip over them or have them fall on them: what is said about it, and the bruise it may
// leave. How they fall is worked out by whoever draws them; the game only hears what came of it, in one event.

import type { Game, Id, ModApi } from '@lifesim/engine';
import { diceFor, say } from './lines';
import { inflictLocalizedInjury } from './medical-sim';
import { physicsRulesOf } from './physics-rules';

export interface Knock {
  /** What it was, as it is called: "Bookcase". */
  by?: string;
  /** They ran into it, or it came down on them. */
  how: 'ran' | 'hit';
  /** They went down. */
  fell: boolean;
  /** By how much it changed their speed, in m/s: 0.2 is a bump, 1 a hard knock. */
  jolt: number;
  /** Where it got them. */
  where: 'low' | 'middle' | 'high';
  /** From behind, or they fell on their back. */
  behind?: boolean;
}

/** Gentler than this leaves nothing behind. */
const BRUISES_FROM = 0.5;
const BAD_FROM = 1.7;
const ZONES: Record<Knock['where'], readonly [front: string, behind: string]> = {
  low: ['calves', 'calves'],
  middle: ['quads', 'lower-back'],
  high: ['forearms', 'shoulders'],
};
const clean = (k: Knock): Knock => ({
  how: k.how === 'hit' ? 'hit' : 'ran',
  fell: !!k.fell,
  jolt: Number.isFinite(k.jolt) ? Math.max(0, Math.min(12, k.jolt)) : 0,
  where: Object.hasOwn(ZONES, k.where) ? k.where : 'middle',
  ...(k.behind ? { behind: true } : {}),
  ...(typeof k.by === 'string' && k.by ? { by: k.by.slice(0, 60) } : {}),
});

/** Somebody was knocked about. Returns whether it left a bruise, which only some worlds have. */
export function knocked(game: Game, who: Id, given: Knock): boolean {
  const c = game.world.characters[who];
  if (!c) return false;
  const k = clean(given);
  const dice = diceFor(game, `knock|${who}|${game.world.time}|${k.jolt.toFixed(2)}`);
  const hard = k.jolt + (k.fell ? 0.15 : 0);
  const marks = physicsRulesOf(game).hurts && hard >= BRUISES_FROM && dice.next() < Math.min(0.95, 0.25 + hard * 0.45);
  const zone = ZONES[k.where][k.behind ? 1 : 0];
  const cause = k.by ? (k.how === 'hit' ? `${k.by}, falling` : `running into something: ${k.by}`) : 'a fall';
  const bruised = marks && inflictLocalizedInjury(game, who, `inj.bruise-${zone}`, { severity: hard >= BAD_FROM ? 2 : 1, cause, silent: true }).ok;
  game.emit('body.knocked', { who, fell: k.fell, bruised });
  if (!c.isPlayer) {
    if (bruised && game.player.location === c.location)
      game.narrate(`${game.displayName(game.player.id, who)} will have a bruise from that.`, 'warn');
    return bruised;
  }
  const thing = k.by?.toLowerCase() ?? '';
  if (k.fell) game.narrate(say(game, k.by ? `core-life.knock.${k.how}` : 'core-life.knock.down', { thing }, { who }), 'warn');
  if (bruised) game.narrate(say(game, 'core-life.knock.bruise', {}, { who }), 'warn');
  return bruised;
}

export function registerKnocks(api: ModApi): void {
  api.event<{ who: Id; fell: boolean; bruised: boolean }>({ id: 'body.knocked', noise: true, reduce() {} });
  api.text('core-life.knock.ran', [
    'You run into the {thing}, and the {thing} wins. You pick yourself up.',
    'The {thing} was there the whole time. You find the floor, and then your feet.',
    'You go down over the {thing}, and get up again.',
  ]);
  api.text('core-life.knock.hit', ['The {thing} knocks you off your feet.', 'The {thing} comes down, and takes you along.']);
  api.text('core-life.knock.down', ['You lose your footing and go down.', 'Down you go, and up again.']);
  api.text('core-life.knock.bruise', ['That will be a bruise tomorrow.', 'It smarts. There will be a blue mark.']);
}
