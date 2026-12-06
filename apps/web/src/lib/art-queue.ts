// The background picture queue during play (T-1506): with a picture server set up, every picture the world needs is
// made while you play, what you're about to see first; each move puts what's on screen at the front. It takes turns
// with the chat model (a reply holds the GPU). A preference of this browser, on by default (Settings › Pictures).
import { queueArt } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';

const KEY = 'lifesim.pictures.background.v1';

export function backgroundOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setBackground(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    /* private mode */
  }
}

let last: { game: Game; place: string } | null = null;

/** Call after anything happens: queues the world's pictures when the game or the place changes. */
export function artTick(game: Game | null, force = false): void {
  if (!game || !backgroundOn()) return;
  if (!game.content.art.all().some((d) => d.status?.().canDraw)) return;
  const place = game.player.location;
  if (!force && last?.game === game && last.place === place) return;
  last = { game, place };
  queueArt(game);
}
