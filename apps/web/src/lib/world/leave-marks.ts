import { bleeding, bodyLiquid, liquidColor, liquidOf, liquidShown, spill, stainsOf, wetnessOf, type Mark, type Stain } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { sideAhead, splotchesOf, type ShownStain } from './stain-shapes';
import type { WorldAABB } from './world-interfaces';
import type { WorldController } from './world-controller';

// Where marks end up: under whoever is hurt, on the wall behind them, and in a trail after them. And which of the saved
// ones there are to draw.

type V3 = { x: number; y: number; z: number };
/** Metres of street that are looked over for marks. */
const SEEN = 45;
/** How far a spray carries. */
const CARRIES = 2.6;

const modularRoomOf = (ctrl: WorldController, at?: V3) => {
  if (!ctrl.isOutside) return null;
  const p = at ?? ctrl.getPlayer();
  return ctrl.getOpenWorld().houseAt(p.x, p.z, p.y);
};
const whereOf = (ctrl: WorldController, game: Game, at?: V3) => {
  const modRoom = modularRoomOf(ctrl, at);
  if (modRoom) return { place: modRoom.placeId ?? game.player.location, room: modRoom.roomId };
  return { place: game.player.location, room: ctrl.isOutside ? null : ctrl.getPlayer().roomId };
};
/** Whether anything spilled here would lie where it fell. */
const lies = (ctrl: WorldController) => !ctrl.swimming && !ctrl.diving && !ctrl.weightless && !ctrl.flying && !ctrl.getRide();

/** What a spray can hit: walls and big things, not the legs of a chair. */
function inTheWay(ctrl: WorldController, at: V3): { boxes: WorldAABB[]; room: WorldAABB | null } {
  const big = (b: WorldAABB) => (b.heightM ?? 1) > 0.8 && Math.max(b.maxX - b.minX, b.maxZ - b.minZ) > 0.9;
  if (ctrl.isOutside) {
    const modRoom = ctrl.getOpenWorld().houseAt(at.x, at.z, at.y);
    if (modRoom) {
      return {
        boxes: ctrl
          .getOpenWorld()
          .near(at.x, at.z, CARRIES)
          .flatMap((c) => c.solids.filter(big)),
        room: { minX: modRoom.minX, maxX: modRoom.maxX, minZ: modRoom.minZ, maxZ: modRoom.maxZ, heightM: 3 },
      };
    }
    return { boxes: ctrl.getOpenWorld().near(at.x, at.z, CARRIES).flatMap((c) => c.solids.filter(big)), room: null }; // prettier-ignore
  }
  const zone = ctrl.getZone();
  return { boxes: (zone.plan?.colliders ?? []).filter(big), room: zone.bounds };
}

/** Someone is cut or shot at `at`, by something going `dir` (0 is along x, a quarter turn is along z). */
export function bleedFrom(game: Game, ctrl: WorldController, who: string, at: V3, dir: number, severity: number, shot: boolean): void {
  const liquid = bodyLiquid(game, who);
  if (!liquid || !severity || !lies(ctrl)) return;
  const marks: Mark[] = [{ x: at.x, z: at.z, r: 0.12 + severity * 0.07, shape: 'drops' }];
  if (shot || severity > 1) {
    const { boxes, room } = inTheWay(ctrl, at);
    const side = sideAhead(boxes, room, at, dir, CARRIES);
    const r = (shot ? 0.16 : 0.11) + severity * 0.05;
    marks.push(
      side ? { ...side, r, shape: 'spray' } : { x: at.x + Math.cos(dir) * 0.4, z: at.z + Math.sin(dir) * 0.4, r: r * 1.3, dir, shape: 'spray' },
    );
  }
  spill(game, liquid, whereOf(ctrl, game, at), marks);
}

/** Somebody badly hurt has gone down at `at`. */
export function poolUnder(game: Game, ctrl: WorldController, who: string, at: { x: number; z: number }): void {
  const worst = Math.max(0, ...bleeding(game, who).map((i) => i.severity));
  const liquid = bodyLiquid(game, who);
  if (worst < 2 || !liquid || !lies(ctrl)) return;
  spill(game, liquid, whereOf(ctrl, game), [{ x: at.x, z: at.z, r: worst === 3 ? 0.42 : 0.26, shape: 'pool' }]);
}

/** Drops left behind while walking about, bleeding or dripping wet. */
export class Trail {
  private last: { x: number; z: number; zone: string } | null = null;

  /** Metres between one and the next. */
  private static readonly EVERY = 1.7;

  /** What to leave here, or null. */
  due(game: Game, ctrl: WorldController): (() => void) | null {
    const me = ctrl.getPlayer();
    const modRoom = modularRoomOf(ctrl);
    const zone = ctrl.isOutside ? (modRoom?.roomId ?? '') : me.roomId;
    const { last } = this;
    if (!last || last.zone !== zone) {
      this.last = { x: me.x, z: me.z, zone };
      return null;
    }
    if (Math.hypot(me.x - last.x, me.z - last.z) < Trail.EVERY || !lies(ctrl)) return null;
    this.last = { x: me.x, z: me.z, zone };
    const worst = Math.max(0, ...bleeding(game, me.id).map((i) => i.severity));
    const liquid = worst > 1 ? bodyLiquid(game, me.id) : zone && wetnessOf(game, me.id) > 0.55 ? 'water' : null;
    if (!liquid) return null;
    const at = { x: me.x - Math.sin(me.yawRad) * 0.2, z: me.z - Math.cos(me.yawRad) * 0.2 };
    return () => spill(game, liquid, whereOf(ctrl, game), [{ ...at, r: worst > 2 ? 0.16 : 0.1, shape: 'drops' }]);
  }
}

/** The marks to draw round the player. The same list until one of them changes, so a view can keep what it made of it. */
export class SeenStains {
  private key = '';
  private from: readonly Stain[] | null = null;
  private seen: ShownStain[] = [];

  of(game: Game, ctrl: WorldController): readonly ShownStain[] {
    const all = stainsOf(game.world);
    const me = ctrl.getPlayer();
    const modRoom = modularRoomOf(ctrl);
    const out = ctrl.isOutside && !modRoom;
    const activePlace = modRoom?.placeId ?? game.player.location;
    const activeRoom = modRoom?.roomId ?? me.roomId;
    const block = out ? `${Math.round(me.x / 12)},${Math.round(me.z / 12)}` : `${activePlace}:${activeRoom}`;
    const hidden = all.length ? game.content.customRegistry('liquids')!.all().map((l) => (liquidShown(game, (l as { id: string }).id) ? 1 : 0)).join('') : ''; // prettier-ignore
    const key = `${activePlace}|${block}|${Math.floor(game.world.time / 15)}|${hidden}`;
    if (all === this.from && key === this.key) return this.seen;
    this.key = key;
    this.from = all;
    const next = all.flatMap((s): ShownStain[] => {
      const here = out ? s.room === null && Math.hypot(s.x - me.x, s.z - me.z) < SEEN : s.room === activeRoom && s.place === activePlace;
      const l = here && liquidShown(game, s.liquid) && liquidOf(game, s.liquid);
      if (!l) return [];
      const age = game.world.time - s.at;
      // What dries to nothing thins out as it goes.
      const a = l.lasts === undefined ? 0.88 : 0.42 * Math.max(0, 1 - age / (l.lasts * 60));
      return a > 0.02 ? [{ n: s.n, x: s.x, z: s.z, r: s.r, on: s.face, c: liquidColor(l, age), a, list: splotchesOf(s) }] : [];
    });
    if (next.length || this.seen.length) this.seen = next;
    return this.seen;
  }
}
