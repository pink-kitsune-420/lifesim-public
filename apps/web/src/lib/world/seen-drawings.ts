import { drawingsOf, hiddenFrom, packStrokes, toolOf, unpackStrokes, type Drawing } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { partOf, type ShownDrawing } from './drawn-walls';
import type { OpenWorld } from './open-world';
import type { TownWalls } from './town-walls';

/** Metres round the player, and how many of the nearest. */
const SEEN = 48;
const MOST_SHOWN = 40;

/** The drawings to show round the player. The same list until one of them changes, so a view can keep what it made of it. */
export class SeenDrawings {
  private from: readonly Drawing[] | null = null;
  private hidden: readonly number[] | null = null;
  private draft: ShownDrawing | null = null;
  private block = '';
  /** The minute it was looked at, while something is still being drawn. */
  private minute = -1;
  private version = -1;
  private seen: readonly ShownDrawing[] = [];

  constructor(private readonly walls: TownWalls) {}

  of(game: Game, open: OpenWorld, me: { x: number; z: number }, draft: ShownDrawing | null): readonly ShownDrawing[] {
    const all = drawingsOf(game.world);
    if (!all.length && !draft && !this.seen.length) return this.seen;
    const hidden = hiddenFrom(game, game.player.id);
    const block = `${Math.round(me.x / 8)},${Math.round(me.z / 8)}`;
    const now = game.world.time;
    const { version } = open;
    const same = all === this.from && draft === this.draft && block === this.block && hidden === this.hidden && version === this.version;
    if (same && (this.minute < 0 || this.minute === now)) return this.seen;
    [this.from, this.hidden, this.draft, this.block, this.version, this.minute] = [all, hidden, draft, block, version, -1];
    const far = (d: Drawing) => Math.hypot(d.x - me.x, d.z - me.z);
    this.seen = [
      ...all
        .filter((d) => !hidden.includes(d.n))
        .flatMap((d) => (d.town ? this.onTown(open, d, me, now) : [d]))
        .filter((d) => far(d) < SEEN && !(draft?.sign && d.sign && d.place === draft.place))
        .sort((a, b) => far(a) - far(b))
        .slice(0, MOST_SHOWN)
        .map((d) => ({ ...d, look: toolOf(game, d.tool)?.look ?? ('brush' as const) })),
      ...(draft ? [draft] : []),
    ];
    return this.seen;
  }
  /** One of the town's own with a wall to be on, as far as it has got. */
  private onTown(open: OpenWorld, d: Drawing, me: { x: number; z: number }, now: number): Drawing[] {
    if (!this.walls.near(d, me, SEEN)) return [];
    if (d.sign) {
      const o = open.buildingOf(d.place!);
      return o ? [{ ...d, x: o.x, z: o.z }] : [];
    }
    const spot = this.walls.of(open, d);
    if (!spot) return [];
    // Its place says whose sign it is, or where it was begun: the wall can be next door.
    const on = { ...d, x: spot.x, y: spot.y, z: spot.z, face: spot.face, w: spot.w, h: spot.h, place: undefined };
    if (d.until === undefined || d.until <= now) return [on];
    this.minute = now;
    const part = partOf(unpackStrokes(d.strokes), (now - d.at) / Math.max(1, d.until - d.at));
    return part.length ? [{ ...on, strokes: packStrokes(part) }] : [];
  }
}
