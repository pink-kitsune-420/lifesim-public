import {
  ASKS,
  drawingsNear,
  drawingsOf,
  drawKey,
  metresOf,
  MOST_POINTS,
  MOST_STROKES,
  packStrokes,
  pointsIn,
  readyWork,
  SCRUBBER,
  SPELLS,
  spellOf,
  thinOut,
  toolOf,
  toolsHeld,
  whyNot,
  type DrawingTool,
  type PenStroke,
  type Work,
} from '@lifesim/bundled';
import { owns, type Game } from '@lifesim/engine';
import { session } from '../session.svelte';
import { drawnFor, pictureServer } from './asked-picture';
import { DRAWS, partOf, SIDES, wallBeside, type WallSpot } from './drawn-walls';
import { signSpot } from './street-scene';
import { recordWorldPosition, type WorldController } from './world-controller';

/** What can be done at the wall in reach: something to draw with, or a drawing to take off (its number). */
export interface WallOffer {
  tool: DrawingTool | null;
  scrub: number | null;
}
/** The board over the door, to be painted by whoever lives or works there. */
interface SignPlace {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
}
/** What is being drawn on now. */
export interface AtWall {
  spot: WallSpot;
  sign: SignPlace | null;
  tools: DrawingTool[];
}

/** Seconds in which it goes up on the wall: they have already taken the time to draw it. */
const SHOWN_S = 6;
/** The number of the newest drawing in the world. */
const lastOf = (game: Game): number => drawingsOf(game.world).reduce((n, d) => Math.max(n, d.n), 0);
const serverNow = () => (session.game ? pictureServer(session.game.content, session.modSettings.scenes) : null);

/** Standing at a wall with something to draw with, from picking it up to stepping back. */
export class WallState {
  offer = $state.raw<WallOffer | null>(null);
  at = $state.raw<AtWall | null>(null);
  tool = $state.raw<DrawingTool | null>(null);
  color = $state(0);
  width = $state(1);
  strokes = $state.raw<PenStroke[]>([]);
  /** Painting the sign over the door instead of the wall beside it. */
  onSign = $state(false);
  /** The old name stays on it. */
  keepName = $state(true);
  notice = $state<string | null>(null);
  /** The game is letting the time pass that it took. */
  busy = $state(false);

  /** Where a picture model would be asked, if the player has one and wants that. */
  asks = $state.raw<{ host: string; own: boolean } | null>(null);
  asking = $state(false);
  private asked: PenStroke[] | null = null;
  private stop: AbortController | null = null;
  private before: PenStroke[][] = [];

  private ctrl: WorldController | null = null;
  private lookedFor = '';
  private spot: WallSpot | null = null;
  private lastTool: string | null = null;
  /** Being put on the wall, line by line, while the time it takes goes by. */
  private going: { at: AtWall; work: Omit<Work, 'by'>; strokes: PenStroke[]; made: number; shown: number } | null = null;
  /** Put away unfinished: still there when they come back to the same wall. */
  private kept: { x: number; z: number; sign: boolean; tool: string; strokes: PenStroke[] } | null = null;

  update(ctrl: WorldController): void {
    this.ctrl = ctrl;
    const game = session.game;
    if (!game) return;
    if (this.at && ctrl.atWall?.left && !this.busy) this.putAway();
    if (this.going) this.watch(ctrl);
    const me = ctrl.getPlayer();
    const free = ctrl.isOutside && !ctrl.getRide() && !ctrl.swimming && !ctrl.aloft && !ctrl.weightless && !ctrl.angling && me.posture === 'stand';
    const key = free ? `${me.x.toFixed(1)}|${me.z.toFixed(1)}|${session.version}` : '';
    if (key === this.lookedFor) return;
    this.lookedFor = key;
    const who = game.player.id;
    const tools = free ? toolsHeld(game, who) : [];
    const any = free && drawingsOf(game.world).length > 0;
    const found = any ? ctrl.townWalls.settled(ctrl.getOpenWorld(), me, 14) : [];
    if (found.length) session.mutateLive((g) => found.forEach((f) => g.emit('drawing.found', f)));
    let scrub: number | null = null;
    if (any)
      for (const d of drawingsNear(game, who, 60)) {
        if (d.sign || Math.hypot(d.x - me.x, d.z - me.z) > 2.6) continue;
        if (toolOf(game, d.tool)?.washes || game.has(who, SCRUBBER)) scrub ??= d.n;
      }
    this.spot = tools.length ? wallBeside(this.houses(ctrl), me) : null;
    const tool = this.spot ? (tools.find((t) => t.id === this.lastTool) ?? tools.at(-1)!) : null;
    if (tool?.id !== this.offer?.tool?.id || scrub !== (this.offer?.scrub ?? null)) this.offer = tool || scrub !== null ? { tool, scrub } : null;
  }
  private houses(ctrl: WorldController) {
    const me = ctrl.getPlayer();
    return ctrl
      .getOpenWorld()
      .near(me.x, me.z, 6)
      .flatMap((c) => c.objects);
  }

  /** Go up to it. */
  begin(): void {
    const { ctrl, spot } = this;
    const game = session.game;
    if (!ctrl || !game || !spot || this.at || this.going || session.timedActivity) return;
    const who = game.player.id;
    const tools = toolsHeld(game, who);
    const place = spot.place ? game.world.places[spot.place] : undefined;
    const sign = place && owns(place, who) && !whyNot(game.world, who, place.id, true) ? this.signOf(ctrl, spot) : null;
    const no = whyNot(game.world, who, spot.place);
    this.at = { spot, sign, tools };
    this.onSign = !!no && !!sign;
    this.notice = no && !sign ? no : null;
    const { kept } = this;
    const same = kept && Math.hypot(kept.x - spot.x, kept.z - spot.z) < 1.5 && tools.some((t) => t.id === kept.tool) && (!kept.sign || sign);
    if (same) this.onSign = kept.sign;
    this.pick((same && kept.tool) || this.offer?.tool?.id || tools[0]!.id);
    this.strokes = same ? kept.strokes : [];
    this.before = [];
    this.asked = null;
    const server = session.modSettings.drawing?.[ASKS] ? serverNow() : null;
    this.asks = server && { host: server.host, own: server.own };
    const me = ctrl.getPlayer();
    const { out } = SIDES[spot.face];
    ctrl.atWall = { yaw: Math.atan2(-out[0], -out[1]), x: me.x, z: me.z, motion: DRAWS[this.tool!.look] };
    this.showDraft();
  }
  private signOf(ctrl: WorldController, spot: WallSpot): SignPlace | null {
    const { o } = spot;
    if (!o.label) return null;
    const door = ctrl
      .getOpenWorld()
      .near(o.x, o.z, 6)
      .flatMap((c) => c.doors)
      .find((d) => d.placeId === o.placeId);
    const at = signSpot(o, door && door.z < o.z ? -1 : 1);
    return { x: o.x + at.x, y: at.y - at.h / 2, z: o.z + at.z, w: at.w, h: at.h };
  }

  /** Take up something else. Only before the first line: nobody can chalk half of what they spray. */
  pick(id: string): void {
    const tool = this.at?.tools.find((t) => t.id === id);
    if (!tool) return;
    this.tool = tool;
    if (this.ctrl?.atWall) this.ctrl.atWall.motion = DRAWS[tool.look];
    this.lastTool = id;
    if (!tool.colors.includes(this.color)) this.color = tool.colors[Math.min(4, tool.colors.length - 1)]!;
    if (!tool.widths.includes(this.width)) this.width = tool.widths[Math.min(1, tool.widths.length - 1)]!;
  }
  surface(sign: boolean): void {
    if (this.strokes.length || sign === this.onSign) return;
    this.onSign = sign;
    this.showDraft();
  }

  /** Metres of what is being drawn on. */
  get size(): { w: number; h: number } {
    const on = (this.onSign && this.at?.sign) || this.at?.spot;
    return on ? { w: on.w, h: on.h } : { w: 1, h: 1 };
  }
  get full(): boolean {
    return this.strokes.length >= MOST_STROKES || this.points >= MOST_POINTS - 40;
  }
  private get points(): number {
    return this.strokes.length ? pointsIn(packStrokes(this.strokes)) : 0;
  }
  /** Roughly how long this will have taken them. */
  get minutes(): number {
    const { w, h } = this.size;
    return this.strokes.length ? SPELLS[spellOf(metresOf(packStrokes(this.strokes), w, h))] : 0;
  }

  /** A line has been drawn from end to end. */
  add(points: readonly (readonly [number, number])[]): void {
    if (!points.length || this.full) return;
    const room = MOST_POINTS - this.points;
    this.before.push(this.strokes);
    this.strokes = [...this.strokes, { color: this.color, width: this.width, points: thinOut(points).slice(0, room) }];
    this.showDraft();
  }
  undo(): void {
    // A picture that was thought up came all at once, and goes all at once.
    this.strokes = this.before.pop() ?? this.strokes.slice(0, -1);
    this.showDraft();
  }
  clear(): void {
    this.before = [];
    this.strokes = [];
    this.showDraft();
  }
  setKeepName(keep: boolean): void {
    this.keepName = keep;
    this.showDraft();
  }

  /** Something of their own is up there, which nobody else's idea may take the place of. */
  get begun(): boolean {
    return this.strokes.length > 0 && this.strokes !== this.asked;
  }
  /** Have something thought up, as strokes to go on with. */
  async ask(words: string): Promise<void> {
    const { at, tool } = this;
    const server = serverNow();
    if (!at || !tool || !server || this.asking || this.begun) return;
    const stop = (this.stop = new AbortController());
    this.asking = true;
    this.notice = null;
    const { onSign, size } = this;
    try {
      const strokes = await drawnFor(words, server.source, { tool, ...size }, stop.signal);
      // Meanwhile they may have walked off, taken up something else or begun by themselves.
      if (stop.signal.aborted || this.at !== at || this.tool !== tool || this.onSign !== onSign || this.begun) return;
      this.before.push([]);
      this.strokes = this.asked = strokes;
      this.showDraft();
    } catch (err) {
      if (!stop.signal.aborted && this.at === at) this.notice = (err as Error).message;
    } finally {
      if (this.stop === stop) {
        this.stop = null;
        this.asking = false;
      }
    }
  }
  stopAsking(): void {
    this.stop?.abort();
    this.stop = null;
    this.asking = false;
  }

  private work() {
    const { at, tool } = this;
    if (!at || !tool || !this.strokes.length) return null;
    const sign = this.onSign ? at.sign : null;
    const { place, face } = at.spot;
    const { x, y, z, w, h } = sign ?? at.spot;
    return {
      tool: tool.id,
      ...(place ? { place } : {}),
      ...(sign ? { sign: true as const, ...(this.keepName ? { name: true as const } : {}) } : {}),
      x,
      y,
      z,
      face,
      w,
      h,
      strokes: packStrokes(this.strokes),
    };
  }
  /** The wall in the street shows it as it grows. */
  private showDraft(): void {
    const work = this.work();
    if (this.ctrl) this.ctrl.draft = work && this.tool ? { ...work, n: 0, look: this.tool.look } : null;
  }

  /** Step back: it is done, and up there for everyone. */
  async finish(): Promise<void> {
    const { ctrl } = this;
    const work = this.work();
    const game = session.game;
    if (!ctrl || !work || !game || this.busy) return;
    const no = whyNot(game.world, game.player.id, work.place, work.sign);
    if (no) return void (this.notice = no);
    this.stopAsking();
    this.busy = true;
    const was = this.at!;
    const { strokes, minutes } = this;
    const made = lastOf(game);
    this.at = null;
    try {
      session.mutate((g) => recordWorldPosition(g));
      readyWork(work);
      const res = await session.perform(drawKey(work));
      if (res.ok) {
        this.kept = null;
        session.brisk = minutes / SHOWN_S;
        this.going = { at: was, work, strokes, made, shown: -1 };
        this.watch(ctrl);
      } else {
        this.at = was;
        this.notice = res.reason ?? 'That did not work.';
      }
    } finally {
      readyWork(null);
      this.busy = false;
      this.lookedFor = '';
    }
  }
  /** It grows on the wall as the time goes by. Whoever walks off leaves it, and can go on with it later. */
  private watch(ctrl: WorldController): void {
    const go = this.going!;
    const running = session.timedActivity;
    if (running && ctrl.atWall?.left) return session.cancelTimedActivity();
    if (running) {
      const part = partOf(go.strokes, running.elapsedMinutes / Math.max(1, running.totalMinutes));
      const shown = part.reduce((n, s) => n + s.points.length, 0);
      if (shown === go.shown) return;
      go.shown = shown;
      ctrl.draft = part.length ? { ...go.work, strokes: packStrokes(part), n: 0, look: this.tool?.look ?? 'brush' } : null;
      return;
    }
    this.going = null;
    // Stopped halfway: nothing went up, and it is still in their head.
    if (lastOf(session.game!) === go.made) {
      const { x, z } = go.at.spot;
      this.kept = { x, z, sign: !!go.work.sign, tool: go.work.tool, strokes: go.strokes };
    }
    this.strokes = [];
    this.lookedFor = '';
    ctrl.leaveWall();
  }
  /** Leave it for now. */
  putAway(): void {
    this.stopAsking();
    const { at, tool } = this;
    if (at && tool && this.strokes.length) this.kept = { x: at.spot.x, z: at.spot.z, sign: this.onSign, tool: tool.id, strokes: this.strokes };
    this.at = null;
    this.strokes = [];
    this.notice = null;
    this.ctrl?.leaveWall();
  }

  async scrub(): Promise<void> {
    const n = this.offer?.scrub;
    if (n === null || n === undefined || this.busy) return;
    this.busy = true;
    try {
      session.mutate((g) => recordWorldPosition(g));
      const res = await session.perform(`drawing.clean||${n}`);
      if (!res.ok) this.notice = res.reason ?? 'That did not work.';
    } finally {
      this.busy = false;
      this.lookedFor = '';
    }
  }
}
