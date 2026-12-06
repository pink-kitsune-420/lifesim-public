// Generate the second-visit playtest life using the same game actions as the player.
import { writeFileSync } from 'node:fs';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { Game, hm, loadMods, MINUTES_PER_DAY } from '@lifesim/engine';

const path = process.argv[2];
if (!path) throw Error('Supply the output path for the next-morning JSON save.');
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const game = Game.create(content, 'city.cafe-visit', { seed: 7, player: { name: 'Robin', pronouns: 'they', age: 24 } });
function perform(key: string) {
  const result = game.perform(key);
  if (!result.ok) throw Error(key + ': ' + result.reason);
}
function board(prefix: string) {
  const option = game.options('player', { action: 'activities.checkers' }).find((o) => o.enabled && o.variant?.startsWith(prefix));
  if (!option) throw Error('No legal board action for ' + prefix);
  perform(option.key);
}
perform('scene.chess|mara|');
board('move-52-36-');
board('reply-');
board('forfeit-');
perform('core-life.travel||walk:riverside.flat');
game.advance(MINUTES_PER_DAY + hm(7, 30) - game.world.time);
perform('core-life.travel||walk:oldtown.cafe');
if (game.char('mara').location !== game.player.location || !game.options().some((o) => o.key === 'talk.start|mara|' && o.enabled))
  throw Error('Mara is unavailable on return.');
writeFileSync(path, JSON.stringify(game.save()));
