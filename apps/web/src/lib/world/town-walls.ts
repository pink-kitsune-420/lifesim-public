// Where on the walls of a town its own people's drawings are. The rules only name the place. The spot follows from the
// drawing's number and from what was up before it, so everyone who looks finds it in the same place.
import { drawingNow, drawingsOf, METRES_PER_UNIT, unpackStrokes, worldMapChunkDb, type Drawing, type Found } from '@lifesim/bundled';
import type { World } from '@lifesim/engine';
import { partOf, roomsOnWall, SIDES, type Room } from './drawn-walls';
import type { OpenWorld, OutdoorObject } from './open-world';

type Placed = Room & { w: number; h: number };
/** How far from the place itself "a house near it" is. */
const BESIDE_M = 42;
const ARM_M = 0.42;
/** Too large for every wall there: drawn smaller, down to this. */
const SMALLER = [1, 0.8, 0.65, 0.5, 0.4] as const;

const overlaps = (a: Placed, b: Placed): boolean =>
  a.face === b.face && Math.hypot(a.x - b.x, a.z - b.z) < (a.w + b.w) / 2 + 0.12 && a.y < b.y + b.h && b.y < a.y + a.h;

export class TownWalls {
  private from: readonly Drawing[] | null = null;
  private open: OpenWorld | null = null;
  private version = -1;
  private readonly at = new Map<number, { d: Drawing; spot: Placed | null }>();

  constructor(private readonly world: () => World) {}

  /** Whether it is worth looking for from here: finding a wall builds the streets round it. */
  near(d: Drawing, me: { x: number; z: number }, metres: number): boolean {
    if (d.found) return Math.hypot(d.x - me.x, d.z - me.z) < metres;
    const at = this.whereIs(d);
    return !!at && Math.hypot(at.x - me.x, at.z - me.z) < metres + (d.beside ? BESIDE_M : 0) + 40;
  }
  /** Metres, without building anything. */
  private whereIs(d: Drawing): { x: number; z: number } | null {
    const at = d.place ? worldMapChunkDb.placeWorldCoords(this.world(), d.place) : null;
    return at ? { x: at.x * METRES_PER_UNIT, z: at.y * METRES_PER_UNIT } : null;
  }

  /** The spot of one, or null when there is no wall for it. */
  of(open: OpenWorld, d: Drawing): Placed | null {
    if (d.found) return d;
    const all = drawingsOf(this.world());
    // Another town, or it has been built on.
    if (open !== this.open || open.version !== this.version) this.at.clear();
    this.version = open.version;
    if (open !== this.open || all !== this.from) {
      [this.open, this.from] = [open, all];
      const still = new Set(all.map((k) => k.n));
      for (const n of this.at.keys()) if (!still.has(n)) this.at.delete(n);
    }
    let found = this.at.get(d.n);
    if (!found) this.at.set(d.n, (found = { d, spot: this.find(open, d) }));
    return found.spot;
  }

  private find(open: OpenWorld, d: Drawing): Placed | null {
    const own = d.place ? open.buildingOf(d.place) : null;
    const door = d.place ? open.doorOf(d.place) : null;
    if (!own) return null;
    const near = open
      .near(own.x, own.z, BESIDE_M)
      .flatMap((c) => c.objects)
      .filter((o) => o.kind === 'building' && !o.afloat && !o.placeId && Math.hypot(o.x - own.x, o.z - own.z) < BESIDE_M)
      .sort((a, b) => a.x - b.x || a.z - b.z);
    const first = near.length ? d.n % near.length : 0;
    const beside = [...near.slice(first), ...near.slice(0, first)].slice(0, 6);
    // The street side first, if need be next door or smaller: that is where people walk. Round the corner after that.
    const front = door && door.z < own.z ? '-z' : 'z';
    const round = ['x', '-x', front === 'z' ? '-z' : 'z'] as const;
    const [mine, others] = d.beside ? [beside, [own]] : [[own], beside];
    const taken = this.before(d);
    const things = open.near(own.x, own.z, BESIDE_M + 12).flatMap((c) => [
      ...c.objects.filter((o) => o.kind !== 'building' && o.kind !== 'car'),
      // Drawn on their own, not as a thing in the street.
      ...(c.gasValves ?? []).map((v) => ({ x: v.x, z: v.z, w: 0.7, d: 0.5, parts: [] })),
    ]);
    // With a hedge or a crate before it: only when there is nowhere else.
    let hemmed: Placed | null = null;
    for (const [houses, faces] of [
      [mine, [front]],
      [others, [front]],
      [mine, round],
      [others, round],
    ] as const)
      for (const k of SMALLER)
        for (const o of houses)
          for (const face of faces) {
            const [w, h] = [d.w * k, d.h * k];
            const rooms = roomsOnWall(o, face, w, h);
            // Its own spot whatever else comes and goes; only moved along when something is there already.
            for (let i = 0; i < rooms.length; i++) {
              const spot = { ...rooms[(d.n * 7919 + i * 5) % rooms.length]!, w, h };
              if (taken.some((t) => overlaps(t, spot))) continue;
              const at = this.standAt(spot);
              if (!open.blocked(at.x, at.z, 0.25) && !this.hidden(things, spot)) return spot;
              hemmed ??= spot;
            }
          }
    return hemmed;
  }
  /** Something stands or hangs before it: a meter, a barrel, a bush. */
  private hidden(things: readonly Pick<OutdoorObject, 'x' | 'z' | 'w' | 'd' | 'parts'>[], { x, z, y, w, face }: Placed): boolean {
    const { right, out } = SIDES[face];
    return things.some((o) => {
      const [dx, dz] = [o.x - x, o.z - z];
      const [along, off] = [Math.abs(dx * right[0] + dz * right[1]), dx * out[0] + dz * out[1]];
      const [half, deep] = out[0] ? [o.d / 2, o.w / 2] : [o.w / 2, o.d / 2];
      return along < w / 2 + half && off + deep > 0 && off - deep < 0.9 && (o.parts.some((p) => p.y + p.h > y) || !o.parts.length);
    });
  }
  /** What was up before it, wherever that is. */
  private before(d: Drawing): Placed[] {
    return drawingsOf(this.world()).flatMap((k) => {
      if (k.n >= d.n || k.sign) return [];
      if (!k.town) return [k];
      const spot = k.place === d.place || ((k.beside || d.beside) && this.close(k, d)) ? this.of(this.open!, k) : null;
      return spot ? [spot] : [];
    });
  }

  private close(a: Drawing, b: Drawing): boolean {
    const at = this.whereIs(a);
    return !!at && this.near(b, at, BESIDE_M);
  }

  /** Those round `me` that have a spot now and didn't: to be saved with them, so that they stay there. */
  settled(open: OpenWorld, me: { x: number; z: number }, metres: number): Found[] {
    return drawingsOf(this.world()).flatMap((d) => {
      if (!d.town || d.found || !this.near(d, me, metres)) return [];
      const o = d.sign ? open.buildingOf(d.place!) : null;
      const spot = d.sign ? o && { x: o.x, y: 0, z: o.z, face: 'z' as const, w: d.w, h: d.h } : this.of(open, d);
      if (!spot || Math.hypot(spot.x - me.x, spot.z - me.z) > metres) return [];
      const { x, y, z, face, w, h } = spot;
      return [{ n: d.n, x, y, z, face, w, h }];
    });
  }

  /** What somebody is drawing right now, and where they stand for it. */
  drawer(open: OpenWorld, who: string): { d: Drawing; x: number; z: number; yaw: number } | null {
    const world = this.world();
    const d = drawingNow(world, who);
    const spot = d && this.of(open, d);
    if (!spot) return null;
    // Where the pen is, at arm's length to the right of them: so they move along, and don't hide what they do.
    const done = partOf(unpackStrokes(d.strokes), (world.time - d.at) / Math.max(1, d.until! - d.at));
    const u = done.at(-1)?.points.at(-1)?.[0] ?? 0;
    const { right } = SIDES[spot.face];
    const at = this.standAt(spot);
    const along = (u - 0.5) * spot.w - ARM_M;
    const by = { x: at.x + right[0] * along, z: at.z + right[1] * along };
    return { d, ...at, ...(open.blocked(by.x, by.z, 0.2) ? {} : by) };
  }
  /** Where somebody stands to draw it, and which way they look. */
  standAt(spot: Room): { x: number; z: number; yaw: number } {
    const { out } = SIDES[spot.face];
    return { x: spot.x + out[0] * 0.62, z: spot.z + out[1] * 0.62, yaw: Math.atan2(-out[0], -out[1]) };
  }
}
