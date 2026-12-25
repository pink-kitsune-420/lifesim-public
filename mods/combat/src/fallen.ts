// Being out of it: knocked out for a while, or dead. Both are saved on the character, so every view and every system
// that asks can leave them be.
import type { Character, Game, Id } from '@lifesim/engine';

export interface Fallen {
  how: 'out' | 'dead';
  at: number;
  /** When someone knocked out comes round. */
  until?: number;
  cause: string;
  /** It was not dying, but it was the end of them. */
  turned?: boolean;
}
export const fallenOf = (c: Character | undefined): Fallen | null => (c?.flags.fallen as unknown as Fallen | undefined) ?? null;
export const isDead = (c: Character | undefined): boolean => fallenOf(c)?.how === 'dead';

/** Up and about but not themselves: they know nobody, keep no hours and can't be talked to. Another module says why. */
export const isLost = (c: Character | undefined): boolean => !!c?.flags.lost;

/** Where the dead are taken. Not a place anyone can go. */
export const AT_REST: Id = 'at-rest';
const LIES_FOR = 6 * 60;

export function knockOut(game: Game, who: Id, minutes: number, cause: string): void {
  game.setFlag(who, 'fallen', { how: 'out', at: game.world.time, until: game.world.time + minutes, cause } as never);
}

/** Only ever called where the world allows it. */
export function die(game: Game, who: Id, cause: string, turned = false): void {
  const c = game.char(who);
  if (isDead(c)) return;
  game.setFlag(who, 'fallen', { how: 'dead', at: game.world.time, cause, ...(turned ? { turned } : {}) } as never);
  if (c.isPlayer) {
    if (!turned) game.narrate(`You die of ${cause}.`, 'bad');
    game.interrupt('Your life ends here.');
    return;
  }
  const player = game.player;
  const near = c.location === player.location;
  if (near || game.rel(player.id, who).flags.knowsName) {
    const name = game.displayName(player.id, who);
    game.narrate(near ? `${cap(name)} does not get up again.` : `Word reaches you: ${name} is dead.`, 'bad');
    game.remember(player.id, [who], `${cap(name)} died of ${cause}.`, { kind: 'life', salience: 9 });
  }
}

/** People come round, and the dead are carried away. */
export function stepFallen(game: Game): void {
  for (const c of Object.values(game.world.characters)) {
    const f = fallenOf(c);
    if (!f) continue;
    if (f.how === 'out' && game.world.time >= (f.until ?? 0)) game.setFlag(c.id, 'fallen', null);
    else if (f.how === 'dead' && !c.isPlayer && c.location !== AT_REST && game.world.time - f.at >= LIES_FOR)
      game.emit('move', { who: c.id, to: AT_REST });
  }
}

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
