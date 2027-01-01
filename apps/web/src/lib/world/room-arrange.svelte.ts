import {
  arrangeBill,
  arrangeRoom,
  cleanTurn,
  currentRoomOf,
  freeKey,
  furnitureDefOf,
  groundPiles,
  keepable,
  ownedDesigns,
  roomTemplate,
  worldKitOf,
  type FurnitureDef,
  type RoomTemplate,
  ROOM_LIMITS,
  roomLayout,
  toPiece,
  fromPiece,
  whyNotArrange,
  type ArrangeBill,
  type FurnitureDesign,
  type MovedPile,
  type RoomArrangement,
  type RoomPiece,
} from '@lifesim/bundled';
import type { World } from '@lifesim/engine';
import { session } from '../session.svelte';
import { plainPiece, setDraft, type PileOn, type Pose, type RoomDraft, type StandingPiece } from './arranged-room';
import {
  atHeight,
  freeFor,
  keepInside,
  movedWith,
  pieceAt,
  snapTo,
  warningsOf,
  type ArrangeSpace,
  type ArrangeWarning,
  type Ray,
} from './room-arrange';
import { supplyFor } from './room-addables';
import { anotherOne, useRoomTemplate } from './room-template-use';
import { computeWalkMoveVector } from './walk-input';
import type { WorldController } from './world-controller';

const round = (v: number): number => Math.round(v * 1000) / 1000 || 0;

/** Something that can be added to the room. */
export interface Addable {
  id: string;
  label: string;
  w: number;
  d: number;
  h: number;
  /** Lies flat, or hangs on a wall. */
  flat?: boolean;
  hangs?: boolean;
  design?: FurnitureDesign;
}

/**
 * Arranging a room, in every view and on the floor plan alike. All of it happens in a draft that only the views see;
 * one event saves it when they are done, and nothing is left of it when they aren't.
 */
export class RoomArrangeState {
  active = $state(false);
  name = $state('');
  space = $state.raw<ArrangeSpace>({ w: 4, d: 4, inset: 0.02, doors: [] });
  pieces = $state.raw<readonly StandingPiece[]>([]);
  selected = $state<string | null>(null);
  /** Where the chosen piece is, for the numbers. */
  pose = $state.raw<Pose | null>(null);
  lines = $state.raw<readonly { x?: number; z?: number }[]>([]);
  snap = $state(true);
  plan = $state(false);
  adding = $state(false);
  choosing = $state(false);
  notice = $state<string | null>(null);
  warnings = $state.raw<readonly ArrangeWarning[]>([]);
  bill = $state.raw<ArrangeBill | null>(null);
  /** Somebody has arranged this room before. */
  arranged = $state(false);
  undos = $state(0);
  redos = $state(0);
  /** They are in the room that is being arranged, rather than gone next door for a moment. */
  here = $state(true);
  /** Which way the view looks, so that the arrow keys go the way they point. */
  heading = 0;
  /** There is a room here to arrange, and a view that can show it. */
  ready = $state(false);

  /** What kind of room it is. */
  kind = '';
  place = '';
  room = '';
  private world: World | null = null;
  private ctrl: WorldController | null = null;
  private draft: RoomDraft | null = null;
  private past: (readonly StandingPiece[])[] = [];
  private future: (readonly StandingPiece[])[] = [];
  private known = new Set<string>();
  private extra = new Map<string, FurnitureDesign>();
  private piles = new Map<string, PileOn>();
  private mid = { x: 0, y: 0, z: 0 };
  private held: { key: string; y: number; dx: number; dz: number; from: Pose; moved: boolean } | null = null;
  private first: readonly StandingPiece[] = [];

  get chosen(): StandingPiece | null {
    return this.pieces.find((p) => p.key === this.selected) ?? null;
  }
  get changed(): boolean {
    return this.undos > 0;
  }
  get away(): readonly StandingPiece[] {
    return this.pieces.filter((p) => p.hidden);
  }
  /** Why the room here can't be arranged, or null when it can. */
  whyNot(): string | null {
    const { game } = session;
    if (!game) return 'There is no life to arrange a room in.';
    if (!this.ctrl) return 'Open the world view to arrange this room.';
    const now = this.ctrl.getRoomNow();
    if (!now) return 'Go into a room first.';
    return whyNotArrange(game, game.player.id, now.place) ?? (this.ctrl.getPlayer().posture === 'stand' ? null : 'Stand up first.');
  }

  /** Called by whichever view is open, every frame. */
  update(ctrl: WorldController): void {
    this.ctrl = ctrl;
    const { game } = session;
    if (this.active && game?.world !== this.world) this.forget();
    if (this.active) {
      const now = ctrl.getRoomNow();
      const here = now?.place === this.place && now.room === this.room;
      if (here === this.here) return;
      if (!here) {
        this.drop();
        this.select(null);
      }
      this.here = here;
      this.notice = here ? null : `Go back into ${this.name} to go on, or press Done.`;
    } else {
      const ready = !!ctrl.getRoomNow();
      if (this.ready !== ready) this.ready = ready;
    }
  }
  /** That view has gone. What was being arranged isn't saved. */
  leave(ctrl: WorldController | null): void {
    if (ctrl && this.ctrl !== ctrl) return;
    this.cancel();
    this.ctrl = null;
    this.ready = false;
  }

  start(): string | null {
    const no = this.whyNot();
    const { game } = session;
    const now = this.ctrl?.getRoomNow();
    if (no || !game || !now) return (this.notice = no);
    this.world = game.world;
    [this.place, this.room, this.name] = [now.place, now.room, now.name];
    this.kind = now.kind;
    this.mid = now.mid;
    this.here = true;
    this.space = { w: now.w, d: now.d, inset: now.inset, doors: now.doors };
    this.arranged = !!roomLayout(game.world, now.place, now.room);
    this.pieces = this.first = now.standing;
    this.past = [];
    this.future = [];
    this.extra = new Map();
    this.held = null;
    this.known = new Set(warningsOf(now.standing, this.space).map((w) => w.id));
    this.piles = new Map();
    const inRoom = (room: string | null | undefined) => (room ?? currentRoomOf(game, now.place)?.id) === now.room;
    for (const pile of groundPiles(game)) {
      if (pile.x === undefined || pile.z === undefined || !pile.up || pile.place !== now.place || !inRoom(pile.room)) continue;
      const [x, z] = [pile.x - now.mid.x, pile.z - now.mid.z];
      const under = now.standing
        .filter((p) => !p.hidden && !p.wall)
        .filter((p) => {
          const at = toPiece(p, x, z);
          return Math.abs(at.x) <= p.w / 2 + 0.02 && Math.abs(at.z) <= p.d / 2 + 0.02;
        })
        .sort((a, b) => (b.y ?? 0) + b.h - (a.y ?? 0) - a.h)[0];
      const thing = this.ctrl!.getLooseThings().find((t) => t.kind === 'item' && t.id === pile.id);
      if (!under || !thing) continue;
      this.piles.set(pile.id, { piece: under.key, ...toPiece(under, x, z), turn: (thing.yawRad * 180) / Math.PI - under.turn, y: thing.y });
    }
    this.active = true;
    this.adding = this.choosing = this.plan = false;
    this.selected = null;
    this.pose = null;
    this.notice = null;
    this.show();
    return null;
  }

  private layout(pieces: readonly StandingPiece[] = this.pieces): RoomArrangement {
    return { w: this.space.w, d: this.space.d, pieces: pieces.map(plainPiece) };
  }
  /** Draw the room as it is now, with what is chosen in hand. */
  private show(): void {
    const { game } = session;
    if (!game) return;
    const it = this.chosen;
    const lifted = it && !it.hidden ? movedWith(it, { x: it.x, z: it.z, turn: it.turn }, this.pieces) : new Map<string, Pose>();
    this.draft = { place: this.place, room: this.room, arrangement: this.layout(), lifted, extra: this.extra, piles: this.piles, mid: this.mid };
    this.pose = it ? { x: it.x, z: it.z, turn: it.turn } : null;
    this.lines = [];
    setDraft(game.world, this.draft);
    this.weigh();
  }
  /** What it costs, and what is worth a word about it. */
  private weigh(): void {
    const { game } = session;
    if (!game) return;
    this.bill = arrangeBill(game, game.player.id, this.place, this.room, this.layout(), Object.fromEntries(this.extra));
    this.warnings = warningsOf(this.pieces, this.space).filter((w) => !this.known.has(w.id));
    this.undos = this.past.length;
    this.redos = this.future.length;
  }
  private change(next: readonly StandingPiece[], select: string | null = this.selected): void {
    this.past = [...this.past.slice(-49), this.pieces];
    this.future = [];
    this.pieces = next;
    this.selected = select;
    this.show();
  }

  select(key: string | null): void {
    if (!this.here) return;
    const it = this.pieces.find((p) => p.key === key);
    if (it?.fixed) {
      this.notice = `${it.label} belongs to the building and stays where it is.`;
      key = null;
    } else this.notice = null;
    if (key === this.selected) return;
    this.selected = key;
    this.show();
  }
  /** Move the chosen piece without drawing the room again. `settled`: it has been let go there. */
  private place_(to: Pose, settled: boolean): void {
    const it = this.chosen;
    if (!it || !this.draft) return;
    const poses = movedWith(it, to, this.pieces);
    for (const [key, pose] of poses) (this.draft.lifted as Map<string, Pose>).set(key, pose);
    this.pose = to;
    if (!settled) return;
    if (to.x === it.x && to.z === it.z && to.turn === it.turn) return;
    this.past = [...this.past.slice(-49), this.pieces];
    this.future = [];
    this.pieces = this.pieces.map((p) => (poses.has(p.key) ? { ...p, ...poses.get(p.key)! } : p));
    // The room itself is the same until something else is picked up.
    this.draft.arrangement.pieces.splice(0, Infinity, ...this.pieces.map(plainPiece));
    this.weigh();
  }

  // ---------------------------------------------------------------------------------------------- with a pointer

  /** `ray` in world metres. True when something was picked up, and the view should keep still. */
  down(ray: Ray): boolean {
    const { mid } = this;
    if (!this.active || !this.here) return false;
    const local: Ray = { from: { x: ray.from.x - mid.x, y: ray.from.y - mid.y, z: ray.from.z - mid.z }, to: ray.to };
    const hit = pieceAt(this.pieces, local);
    if (!hit) return false;
    if (hit.piece.fixed) {
      this.select(hit.piece.key);
      return false;
    }
    this.select(hit.piece.key);
    const grip = atHeight(local, hit.at.y) ?? hit.at;
    this.grab(hit.at.y, grip);
    return true;
  }
  move(ray: Ray): void {
    const { mid } = this;
    if (!this.held) return;
    const at = atHeight({ from: { x: ray.from.x - mid.x, y: ray.from.y - mid.y, z: ray.from.z - mid.z }, to: ray.to }, this.held.y);
    if (at) this.drag(at);
  }
  /** Nothing in a click on the floor or the wall: what was chosen is put down. */
  miss(): void {
    if (!this.held) this.select(null);
  }
  /** The same on the floor plan, in metres from the middle of the room. */
  grab(y: number, at: { x: number; z: number }): void {
    const it = this.chosen;
    if (it) this.held = { key: it.key, y, dx: it.x - at.x, dz: it.z - at.z, from: { x: it.x, z: it.z, turn: it.turn }, moved: false };
  }
  drag(at: { x: number; z: number }): void {
    const it = this.chosen;
    if (!this.held || !it) return;
    const want = { x: at.x + this.held.dx, z: at.z + this.held.dz };
    // A tap isn't a move.
    if (!this.held.moved && Math.hypot(want.x - it.x, want.z - it.z) < 0.03) return;
    this.held.moved = true;
    const p = { ...it, ...want, ...(it.wall === 'back' || it.wall === 'front' ? { z: it.z } : it.wall ? { x: it.x } : {}) };
    const riders = new Set(movedWith(it, it, this.pieces).keys());
    const to = this.snap
      ? snapTo(
          p,
          this.pieces.filter((q) => !riders.has(q.key)),
          this.space,
        )
      : { ...keepInside(p, this.space), lines: [] };
    this.lines = to.lines;
    this.place_({ x: to.x, z: to.z, turn: it.turn }, false);
  }
  drop(): void {
    const { held } = this;
    this.held = null;
    this.lines = [];
    if (held?.moved && this.pose) this.place_(this.pose, true);
  }
  get dragging(): boolean {
    return !!this.held;
  }

  // ---------------------------------------------------------------------------------------------- by number and key

  moveTo(to: Partial<Pose>): void {
    const it = this.chosen;
    if (!it || it.hidden) return;
    const turn = it.wall ? it.turn : cleanTurn(to.turn ?? it.turn);
    this.place_({ ...keepInside({ ...it, ...to, turn }, this.space), turn }, true);
  }
  nudge(dx: number, dz: number): void {
    const it = this.chosen;
    if (it) this.moveTo({ x: round(it.x + dx), z: round(it.z + dz) });
  }
  turn(by: number): void {
    const it = this.chosen;
    if (!it) return;
    if (it.wall) this.notice = `${it.label} hangs on the wall.`;
    else this.moveTo({ turn: it.turn + by });
  }
  copy(): void {
    const it = this.chosen;
    if (!it || it.hidden) return;
    if (this.pieces.length >= ROOM_LIMITS.pieces) return void (this.notice = 'This room is full.');
    const one = anotherOne(it, this.pieces, this.space, supplyFor(session.game!, this.place));
    this.change([...this.pieces, one], one.key);
  }
  /** Out of the room. What is the room's own can be put back; one's own goes back into storage. */
  remove(): void {
    const it = this.chosen;
    if (!it) return;
    this.change(
      this.pieces.map((p) => (p.key === it.key ? { ...p, hidden: true as const } : p)),
      null,
    );
  }
  putBack(key: string): void {
    const it = this.pieces.find((p) => p.key === key && p.hidden);
    if (!it) return;
    const { hidden: _, ...up } = it;
    const others = this.pieces.filter((p) => p !== it);
    const size = it.h || 0.8;
    const at = it.wall ? keepInside(up, this.space) : freeFor({ w: it.w, d: it.d }, others, this.space, it);
    this.change([...others, { ...up, ...at, h: size }], key);
  }
  // ---------------------------------------------------------------------------------------------- whole rooms

  /** This room as it stands now, to keep. Null when there is nothing in it. */
  template(id: string, name: string): RoomTemplate | null {
    const { game } = session;
    if (!game || !keepable(this.pieces).length) return null;
    const supply = supplyFor(game, this.place);
    const own = this.pieces.filter((p) => p.own && !p.hidden);
    return roomTemplate(id, name, this.layout(), {
      ...(this.kind ? { use: this.kind } : {}),
      kits: [worldKitOf(game.world)?.id ?? 'modern'],
      shapes: Object.fromEntries(
        own.flatMap((p) => (supply.thing(p.of) ? [[p.of, supply.thing(p.of)!.shape]] : [])).filter(([, s]) => s !== 'design'),
      ),
      designs: own.flatMap(
        (p) => this.extra.get(p.of) ?? ownedDesigns(game.world)[p.of]?.design ?? furnitureDefOf<FurnitureDef>(game, p.of)?.design ?? [],
      ),
    });
  }
  /** Put a saved room in this one. Nothing is bought until they are done. */
  use(t: RoomTemplate): void {
    const { game } = session;
    if (!game) return;
    const used = useRoomTemplate(t, this.pieces, this.space, supplyFor(game, this.place));
    for (const d of used.designs) if (!furnitureDefOf(game, d.id)) this.extra.set(d.id, d);
    this.change(used.pieces, null);
    const say = (why: 'room' | 'world') => {
      const names = [...new Set(used.left.filter((l) => l.why === why).map((l) => l.name))];
      return names.length > 5 ? `${names.slice(0, 5).join(', ')} and ${names.length - 5} more` : names.join(', ');
    };
    const [tight, strange] = [say('room'), say('world')];
    this.notice = [`${t.name} is set up.`, tight && `No room for: ${tight}.`, strange && `Not known in this world: ${strange}.`]
      .filter(Boolean)
      .join(' ');
  }
  /** Leave a gap wherever something would have to be paid for. */
  leaveGaps(): void {
    const over = new Map((this.bill?.lines ?? []).filter((l) => l.each > 0 && l.more > l.fetched).map((l) => [l.id, l.more - l.fetched]));
    if (!over.size) return;
    const was = new Set(this.first.map((p) => p.key));
    const gone = new Set<string>();
    // What has just come in first, and the last of it.
    for (const p of [...this.pieces].reverse().sort((a, b) => Number(was.has(a.key)) - Number(was.has(b.key)))) {
      const n = over.get(p.of) ?? 0;
      if (!p.own || p.hidden || n <= 0) continue;
      over.set(p.of, n - 1);
      gone.add(p.key);
    }
    this.change(
      this.pieces.filter((p) => !gone.has(p.key)),
      null,
    );
  }

  add(a: Addable): void {
    if (this.pieces.length >= ROOM_LIMITS.pieces) return void (this.notice = 'This room is full.');
    if (a.design) this.extra.set(a.id, a.design);
    const key = freeKey(a.id, new Set(this.pieces.map((p) => p.key)));
    const base: RoomPiece = { key, of: a.id, own: true, x: 0, z: 0, turn: 0, w: a.w, d: a.d };
    const me = this.ctrl?.getPlayer();
    const near = me ? { x: me.x - this.mid.x + Math.sin(me.yawRad) * 1.2, z: me.z - this.mid.z + Math.cos(me.yawRad) * 1.2 } : { x: 0, z: 0 };
    const at: Partial<RoomPiece> = a.hangs ? { z: -this.space.d / 2, y: 1.55, wall: 'back' } : freeFor(a, this.pieces, this.space, near);
    this.change([...this.pieces, { ...base, ...at, h: a.h, label: a.label }], key);
  }
  undo(): void {
    const was = this.past.pop();
    if (!was) return;
    this.future.push(this.pieces);
    this.back(was);
  }
  redo(): void {
    const next = this.future.pop();
    if (!next) return;
    this.past.push(this.pieces);
    this.back(next);
  }
  private back(pieces: readonly StandingPiece[]): void {
    this.pieces = pieces;
    if (!pieces.some((p) => p.key === this.selected && !p.hidden)) this.selected = null;
    this.show();
  }
  // ---------------------------------------------------------------------------------------------- the end of it

  private movedPiles(): MovedPile[] {
    const { mid } = this;
    return [...this.piles].flatMap(([id, on]): MovedPile[] => {
      const [was, now] = [this.first, this.pieces].map((l) => l.find((p) => p.key === on.piece && !p.hidden));
      if (!now || (was && was.x === now.x && was.z === now.z && was.turn === now.turn)) return [];
      const at = fromPiece(now, on.x, on.z);
      return [{ id, x: mid.x + at.x, z: mid.z + at.z, turns: ((Math.round((now.turn + on.turn) / 90) % 4) + 4) % 4 }];
    });
  }
  done(): boolean {
    if (!this.active) return true;
    if (!this.changed) {
      this.cancel();
      return true;
    }
    let res: { ok: boolean; message: string } = { ok: false, message: '' };
    const piles = this.movedPiles();
    session.mutate((g) => {
      res = arrangeRoom(g, g.player.id, this.place, this.room, this.layout(), piles, Object.fromEntries(this.extra));
      if (res.ok) setDraft(g.world, null);
    });
    if (res.ok) {
      this.forget();
      this.ctrl?.syncFromGame(false);
      this.ctrl?.standClear();
    }
    this.notice = res.message;
    return res.ok;
  }
  /** Let the room arrange itself again. */
  reset(): void {
    let message = '';
    session.mutate((g) => {
      message = arrangeRoom(g, g.player.id, this.place, this.room, null).message;
      setDraft(g.world, null);
    });
    this.forget();
    this.ctrl?.syncFromGame(false);
    this.ctrl?.standClear();
    this.notice = message;
  }
  cancel(): void {
    if (this.active) this.forget();
  }
  private forget(): void {
    if (this.world) setDraft(this.world, null);
    this.active = false;
    this.draft = this.world = this.held = null;
    this.selected = null;
    this.pose = null;
    this.pieces = this.first = [];
    this.past = [];
    this.future = [];
    this.undos = this.redos = 0;
    this.warnings = [];
    this.lines = [];
    this.bill = null;
    this.notice = null;
  }

  /** The keys while arranging. True when it was one of them. `plan`: on the floor plan, where up is the back of the room. */
  press(e: KeyboardEvent, plan = false): boolean {
    if (!this.active) return false;
    // Whoever heard it first has dealt with it.
    if (e.defaultPrevented) return true;
    const k = e.key.toLowerCase();
    const step = e.shiftKey ? 0.01 : 0.1;
    const quarter = plan ? 0 : Math.round(this.heading / (Math.PI / 2)) * (Math.PI / 2);
    const go = (key: 'left' | 'right' | 'forward' | 'backward') => () => {
      const v = computeWalkMoveVector({ [key]: true }, null, quarter);
      this.nudge(v.moveX * step, v.moveZ * step);
    };
    const keys: Record<string, () => void> = {
      escape: () => (this.selected ? this.select(null) : this.cancel()),
      enter: () => (this.selected ? this.select(null) : this.done()),
      r: () => this.turn(e.shiftKey ? 15 : 90),
      delete: () => this.remove(),
      backspace: () => this.remove(),
      c: () => this.copy(),
      z: () => (e.shiftKey ? this.redo() : this.undo()),
      ...(this.selected
        ? {
            arrowleft: go('left'),
            arrowright: go('right'),
            arrowup: go('forward'),
            arrowdown: go('backward'),
          }
        : {}),
    };
    const act = keys[k];
    // Enter on a button presses that button.
    if (!act || (k === 'enter' && (e.target as HTMLElement | null)?.closest?.('button, a, [role="button"]'))) return false;
    e.preventDefault();
    act();
    return true;
  }
}

/** The one there is: only one view is open at a time, and the screens reach it from here. */
export const arranger = new RoomArrangeState();
