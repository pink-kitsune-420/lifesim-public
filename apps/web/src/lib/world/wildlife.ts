import { smallShape, type SmallCreature } from './small-creatures';
import type { AnimalShape } from './animal-body';
import { hashText } from './prop-parts';
import type { OpenWorld, OutdoorChunk } from './open-world';

type Point = { x: number; z: number };

/** Something small and wild, ready to draw. */
export interface Creature {
  id: string;
  x: number;
  /** Above the ground there. */
  up: number;
  z: number;
  yawRad: number;
  shape: AnimalShape;
}

interface Small {
  id: string;
  kind: SmallCreature;
  x: number;
  z: number;
  up: number;
  yaw: number;
  /** What it does now, and for how much longer. */
  doing: 'still' | 'peck' | 'hop' | 'flee' | 'climb' | 'land' | 'gone';
  left: number;
  to: Point;
  t: number;
  home: Point;
  tree?: Point;
}

const flockOf = (s: Small) => s.id.replace(/#.*/, '');
const NEAR = 42;
const MOST = 20;

/**
 * Birds on the ground and squirrels under the trees. They belong to nobody, aren't saved and don't matter to the
 * game: they are here so that a street feels lived in, and they leave when you come too close.
 */
export class Wildlife {
  private readonly small = new Map<string, Small>();
  private readonly spots = new Map<string, { flocks: Point[]; trees: Point[] }>();
  private version = -1;
  private t = 0;
  private look = 0;
  /** Just arrived here: whoever is about has been here all along. */
  private first = true;
  /** Frightened off, and not back for a while. */
  private readonly away = new Map<string, number>();

  constructor(private readonly random: () => number = Math.random) {}

  private spotsOf(c: OutdoorChunk): { flocks: Point[]; trees: Point[] } {
    let s = this.spots.get(c.key);
    if (s) return s;
    const at = (kinds: string[]) => c.objects.filter((o) => kinds.includes(o.kind)).map((o) => ({ x: o.x, z: o.z }));
    const pickSome = (list: Point[], n: number, salt: string) =>
      list
        .map((p, i) => ({ p, h: hashText(`${c.key}:${salt}:${i}`) }))
        .sort((a, b) => a.h - b.h)
        .slice(0, n)
        .map((q) => q.p);
    const trees = at(['tree']);
    // Lawns and squares first: that is where the crumbs are.
    const lawns = c.doors.flatMap(({ area, placeId }) =>
      area
        ? Array.from({ length: 5 }, (_, i) => {
            const h = hashText(`${placeId}:lawn:${i}`);
            const at = (from: number, to: number, r: number) => from + (to - from) * (0.1 + 0.8 * r);
            return { x: at(area.minX, area.maxX, (h % 997) / 997), z: at(area.minZ, area.maxZ, ((h >>> 10) % 991) / 991) };
          })
        : [],
    );
    const perches = c.town ? [...at(['bench', 'well', 'market-stall', 'hay-rick']), ...pickSome(trees, 14, 'by')] : trees;
    s = { flocks: [...lawns, ...pickSome(perches, c.town ? 18 : 5, 'flock')], trees: pickSome(trees, 8, 'squirrel') };
    if (this.spots.size > 40) this.spots.clear();
    this.spots.set(c.key, s);
    return s;
  }

  private settle(open: OpenWorld, me: Point, hour: number): void {
    if (open.version !== this.version) {
      this.version = open.version;
      this.spots.clear();
      this.small.clear();
      this.away.clear();
      this.first = true;
    }
    for (const [id, s] of this.small)
      if (s.doing === 'gone' || Math.hypot(s.x - me.x, s.z - me.z) > NEAR + 14) {
        this.small.delete(id);
        if (s.doing === 'gone') this.away.set(id.replace(/#.*/, ''), this.t + 45);
      }
    // Asleep somewhere out of sight.
    if (hour < 6 || hour >= 20) return;
    for (const c of open.near(me.x, me.z, NEAR)) {
      const { flocks, trees } = this.spotsOf(c);
      const kind: SmallCreature = c.old ? 'sparrow' : c.town ? 'pigeon' : 'crow';
      const add = (group: string, i: number, what: SmallCreature, at: Point, spread: number, tree?: Point) => {
        const id = `${group}#${i}`;
        if (this.small.size >= MOST || this.small.has(id)) return;
        const h = hashText(id);
        const a = ((h % 360) * Math.PI) / 180;
        const r = 0.5 + (((h >>> 9) % 100) / 100) * spread;
        const p = { x: at.x + Math.sin(a) * r, z: at.z + Math.cos(a) * r };
        if (open.blocked(p.x, p.z, 0.12)) return;
        const bird: Small = {
          id,
          kind: what,
          ...p,
          up: 0,
          yaw: a * 3,
          doing: 'still',
          left: (h % 20) / 10,
          to: p,
          t: h % 60,
          home: at,
          ...(tree ? { tree } : {}),
        };
        if (!this.first && !tree) {
          // Coming in from over the rooftops.
          const from = a * 0.2 + (hashText(id.replace(/#.*/, '')) % 6);
          Object.assign(bird, { doing: 'land', up: 6 + (h % 3), x: p.x + Math.sin(from) * 7, z: p.z + Math.cos(from) * 7, yaw: from + Math.PI });
        }
        this.small.set(id, bird);
      };
      const here = (group: string, p: Point) => {
        const d = Math.hypot(p.x - me.x, p.z - me.z);
        return d < NEAR && d > 4.5 && (this.away.get(group) ?? 0) < this.t;
      };
      flocks.forEach((p, n) => {
        const group = `b:${c.key}:${n}`;
        if (here(group, p)) for (let i = 0; i < 3 + (hashText(group) % 4) - (kind === 'crow' ? 2 : 0); i++) add(group, i, kind, p, 1.2);
      });
      trees.forEach((p, n) => {
        const group = `s:${c.key}:${n}`;
        // Out of sight, or there from the start: a squirrel can't drop from the sky.
        if (here(group, p) && (this.first || Math.hypot(p.x - me.x, p.z - me.z) > 16)) add(group, 0, 'squirrel', p, 1.6, p);
      });
    }
    this.first = false;
  }

  /** A bang: everything on the ground within so many metres goes up at once, away from it. */
  startle(at: Point, within: number): void {
    for (const s of this.small.values()) {
      if (s.doing === 'flee' || s.doing === 'climb' || s.doing === 'gone' || Math.hypot(s.x - at.x, s.z - at.z) > within) continue;
      const off = Math.atan2(s.x - at.x, s.z - at.z) + (this.random() - 0.5) * 1.2;
      Object.assign(s, { doing: 'flee', left: 4, yaw: off });
      if (s.tree) s.to = { x: s.tree.x + Math.sin(off) * 0.24, z: s.tree.z + Math.cos(off) * 0.24 };
    }
  }

  step(dt: number, open: OpenWorld, me: Point & { speed: number }, others: readonly (Point & { r?: number })[], hour: number): void {
    this.t += dt;
    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.6;
      this.settle(open, me, hour);
    }
    for (const s of this.small.values()) {
      s.t += dt;
      s.left -= dt;
      const bold = s.kind === 'squirrel' ? 3.6 : 2.3;
      if (s.doing !== 'flee' && s.doing !== 'climb' && s.doing !== 'gone') {
        const scare = [{ ...me, r: bold + Math.min(3, me.speed * 0.6) }, ...others.map((o) => ({ ...o, r: o.r ?? bold * 0.6 }))].find(
          (o) => Math.hypot(o.x - s.x, o.z - s.z) < o.r,
        );
        if (scare) {
          const off = Math.atan2(s.x - scare.x, s.z - scare.z) + (this.random() - 0.5) * 1.2;
          s.doing = 'flee';
          s.left = 4;
          s.yaw = off;
          if (s.tree) s.to = { x: s.tree.x + Math.sin(off) * 0.24, z: s.tree.z + Math.cos(off) * 0.24 };
          // One goes, they all go.
          else
            for (const o of this.small.values())
              if (o.doing !== 'flee' && flockOf(o) === flockOf(s)) Object.assign(o, { doing: 'flee', left: 4, yaw: off + (this.random() - 0.5) });
        }
      }
      if (s.doing === 'land') {
        // Down in a slant, slower toward the ground.
        const go = Math.min(1, dt * (1.1 + 2 / (0.6 + s.up)));
        s.up = Math.max(0, s.up - dt * (0.7 + s.up * 0.8));
        s.x += (s.to.x - s.x) * go;
        s.z += (s.to.z - s.z) * go;
        if (s.up <= 0.02) Object.assign(s, { doing: 'still', up: 0, left: 0.4 + this.random() });
        continue;
      }
      if (s.doing === 'flee' && !s.tree) {
        s.up += dt * (2.6 + s.up * 0.4);
        const v = 5 + s.up * 0.6;
        s.x += Math.sin(s.yaw) * v * dt;
        s.z += Math.cos(s.yaw) * v * dt;
        if (s.up > 15 || s.left <= 0) s.doing = 'gone';
        continue;
      }
      if (s.doing === 'flee' || s.doing === 'hop') {
        const [dx, dz] = [s.to.x - s.x, s.to.z - s.z];
        const d = Math.hypot(dx, dz);
        const v = s.doing === 'flee' ? 5.4 : s.kind === 'squirrel' ? 1.7 : 0.75;
        if (d > 0.04) s.yaw = Math.atan2(dx, dz);
        const go = Math.min(d, v * dt);
        if (d > 1e-4) {
          s.x += (dx / d) * go;
          s.z += (dz / d) * go;
        }
        if (d <= go + 0.02) {
          if (s.doing === 'flee') Object.assign(s, { doing: 'climb', left: 3, yaw: Math.atan2(s.tree!.x - s.x, s.tree!.z - s.z) });
          else Object.assign(s, { doing: 'still', left: 0.3 + this.random() * 1.2 });
        }
        continue;
      }
      if (s.doing === 'climb') {
        s.up += dt * 2.4;
        if (s.up > 3) s.doing = 'gone';
        continue;
      }
      if (s.left > 0 || s.doing === 'gone') continue;
      const roll = this.random();
      if (roll < 0.5) Object.assign(s, { doing: 'peck', left: 0.4 + this.random() * 1.4 });
      else if (roll < 0.8) {
        const a = this.random() * Math.PI * 2;
        const r = 0.4 + this.random() * 1.9;
        const to = { x: s.home.x + Math.sin(a) * r, z: s.home.z + Math.cos(a) * r };
        if (!open.blocked(to.x, to.z, 0.12)) Object.assign(s, { doing: 'hop', left: 3, to });
      } else Object.assign(s, { doing: 'still', left: 0.5 + this.random() * 2, yaw: s.yaw + (this.random() - 0.5) * 1.6 });
    }
  }

  list(): Creature[] {
    const out: Creature[] = [];
    for (const s of this.small.values()) {
      if (s.doing === 'gone') continue;
      const moving = s.doing === 'hop' || (s.doing === 'flee' && !!s.tree);
      const flying = !s.tree && (s.doing === 'flee' || s.doing === 'land');
      const peck = s.doing === 'peck' ? Math.max(0, Math.sin(s.t * 9)) : 0;
      out.push({
        id: s.id,
        x: s.x,
        up: s.up + (moving ? Math.abs(Math.sin(s.t * (s.tree ? 13 : 11))) * (s.tree ? 0.05 : 0.03) : 0),
        z: s.z,
        yawRad: s.yaw,
        shape: smallShape(s.kind, { up: flying || s.doing === 'climb' || (moving && s.tree) ? 1 : 0, t: s.t, peck }),
      });
    }
    return out;
  }
}
