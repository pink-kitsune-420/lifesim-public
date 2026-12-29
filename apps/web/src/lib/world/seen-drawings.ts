import { drawingsOf, hiddenFrom, toolOf, type Drawing } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import type { ShownDrawing } from './drawn-walls';

/** Metres round the player, and how many of the nearest. */
const SEEN = 48;
const MOST_SHOWN = 40;

/** The drawings to show round the player. The same list until one of them changes, so a view can keep what it made of it. */
export class SeenDrawings {
  private from: readonly Drawing[] | null = null;
  private hidden: readonly number[] | null = null;
  private draft: ShownDrawing | null = null;
  private block = '';
  private seen: readonly ShownDrawing[] = [];

  of(game: Game, me: { x: number; z: number }, draft: ShownDrawing | null): readonly ShownDrawing[] {
    const all = drawingsOf(game.world);
    if (!all.length && !draft && !this.seen.length) return this.seen;
    const hidden = hiddenFrom(game, game.player.id);
    const block = `${Math.round(me.x / 8)},${Math.round(me.z / 8)}`;
    if (all === this.from && draft === this.draft && block === this.block && hidden === this.hidden) return this.seen;
    [this.from, this.hidden, this.draft, this.block] = [all, hidden, draft, block];
    const far = (d: Drawing) => Math.hypot(d.x - me.x, d.z - me.z);
    this.seen = [
      ...all
        .filter((d) => far(d) < SEEN && !hidden.includes(d.n) && !(draft?.sign && d.sign && d.place === draft.place))
        .sort((a, b) => far(a) - far(b))
        .slice(0, MOST_SHOWN)
        .map((d) => ({ ...d, look: toolOf(game, d.tool)?.look ?? ('brush' as const) })),
      ...(draft ? [draft] : []),
    ];
    return this.seen;
  }
}
