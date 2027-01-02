// Runs one world for several players: whoever connects them (a server, a test) says who does what and when time passes,
// and passes on what comes out. Knows nothing of sockets or files.
import type { Content } from './content';
import type { PlayerSpec } from './defs';
import { Game, type SaveFile, type TimedActivityHandle } from './game';
import { fingerprint, type Batch, type Change } from './replica';
import { isAway, playerIds } from './seats';
import { TICK } from './time';
import type { GameEvent, Id, Json } from './types';

/** Something chosen from the options a player has. */
export interface Deed {
  key: string;
  input?: string;
  invited?: boolean;
  /** What its `prepare` step came to in the player's own browser. */
  prepared?: Json;
}
export interface DeedResult {
  ok: boolean;
  reason?: string;
  /** It takes a while: they are busy until then. */
  until?: number;
}

/** What only the world itself may do: who plays whom, the clock, who there is, and its rules. */
const RESERVED = /^(seat\..*|world\.(start|checkpoint)|player\.set|time\.advance|option\.set)$/;
/** Where events name the people they are about. */
const PEOPLE = ['who', 'from', 'to', 'by', 'a', 'b', 'id', 'foe', 'target'];
/** Shorter than this is done on the spot. */
const AT_ONCE = 5;

export class WorldHost {
  /** What each player is in the middle of. */
  private readonly busy = new Map<Id, { until: number; handle?: TimedActivityHandle; stop?: string }>();
  private out: GameEvent[] = [];
  private batches: Batch[] = [];

  constructor(readonly game: Game) {
    game.onEvent((event) => this.out.push(event));
    game.onInterrupt = (who, reason) => {
      const now = this.busy.get(who);
      if (now?.handle?.stoppable) now.stop ??= reason;
    };
    // Nobody is here until they say so, and whatever they were in the middle of was cut short.
    for (const who of playerIds(game.world)) {
      if (game.char(who).activity) game.emit('activity.set', { who, activity: null });
      if (!isAway(game.world, who)) game.emit('seat.away', { who, away: true });
    }
  }

  /** A new world, begun by its first player. */
  static begin(content: Content, scenario: string, player: PlayerSpec, opts: { seed?: number; options?: Record<string, Json> } = {}): WorldHost {
    return new WorldHost(Game.create(content, scenario, { ...opts, player } as never));
  }
  static load(content: Content, save: SaveFile): WorldHost {
    return new WorldHost(Game.load(content, save).game);
  }

  /** Someone new. They still have to `enter`. */
  join(player: PlayerSpec): Id {
    const id = this.game.welcome(player);
    this.game.emit('seat.away', { who: id, away: true });
    return id;
  }
  isPlayer(who: Id): boolean {
    return playerIds(this.game.world).includes(who);
  }
  isHere(who: Id): boolean {
    return this.isPlayer(who) && !isAway(this.game.world, who);
  }
  enter(who: Id): void {
    if (this.isPlayer(who) && !this.isHere(who)) this.game.emit('seat.away', { who, away: false });
  }
  leave(who: Id): void {
    if (!this.isHere(who)) return;
    this.stop(who);
    this.game.emit('seat.away', { who, away: true });
    // Somebody who is here sits in the player's seat, so that nothing happens to the one who left.
    const next = this.game.players()[0];
    if (next && this.game.world.playerId === who) this.game.sit(next);
  }

  /** Do one of the things `who` could do. */
  act(who: Id, deed: Deed): DeedResult {
    const { game } = this;
    if (!this.isHere(who)) return { ok: false, reason: 'You are not in this world.' };
    if (this.busy.has(who)) return { ok: false, reason: 'You are in the middle of something.' };
    game.sit(who);
    const option = game.options(who, { action: deed.key.split('|')[0] }).find((o) => o.key === deed.key);
    if (!option) return { ok: false, reason: "That's no longer possible." };
    if (option.minutes < AT_ONCE) {
      const { result, minutes } = game.hold(() => game.perform(deed.key, who, deed));
      if (!result.ok) return { ok: false, reason: result.reason };
      return { ok: true, ...this.occupy(who, minutes) };
    }
    const handle = game.begin(deed.key, who, deed);
    if (!('finish' in handle)) return { ok: false, reason: handle.reason };
    this.busy.set(who, { until: handle.endsAt, handle });
    return { ok: true, until: handle.endsAt };
  }

  /** Something `who` already did in their own copy. False: it was not theirs to do, and nothing of it happened. */
  change(who: Id, change: Change): boolean {
    this.flush();
    const ok =
      this.isHere(who) && Array.isArray(change.events) && change.events.every((e) => this.allowed(who, e.type, e.data)) && this.fits(who, change);
    this.close({ who, n: change.n, ...(ok ? {} : { refused: true }) });
    return ok;
  }

  private allowed(who: Id, type: unknown, data: unknown): boolean {
    if (typeof type !== 'string' || RESERVED.test(type) || !this.game.content.events.has(type)) return false;
    if (data === null) return true;
    if (typeof data !== 'object' || Array.isArray(data)) return false;
    const obj = data as Record<string, unknown>;
    if (type === 'home.arrange') {
      const lay = obj.layout as { pieces?: unknown } | undefined;
      if (!lay || typeof lay !== 'object' || !Array.isArray(lay.pieces) || lay.pieces.length > 128) return false;
      for (const p of lay.pieces) {
        if (!p || typeof p !== 'object') return false;
        const pp = p as { x?: unknown; z?: unknown };
        if (!Number.isFinite(Number(pp.x)) || !Number.isFinite(Number(pp.z))) return false;
      }
    } else if (type === 'home.nudge') {
      for (const k of ['x', 'z'] as const) {
        if (obj[k] !== undefined && (!Number.isFinite(Number(obj[k])) || Math.abs(Number(obj[k])) > 100)) return false;
      }
    } else if (type.startsWith('world.thing.')) {
      for (const k of ['x', 'y', 'z'] as const) {
        if (obj[k] !== undefined && !Number.isFinite(Number(obj[k]))) return false;
      }
      for (const k of ['vx', 'vy', 'vz'] as const) {
        if (obj[k] !== undefined && (!Number.isFinite(Number(obj[k])) || Math.abs(Number(obj[k])) > 30)) return false;
      }
    }
    // Someone new may turn up in the world, but not take the place of anyone who is there, or be played.
    const { character } = data as { character?: { id?: unknown; isPlayer?: unknown } };
    if (type === 'character.add' && (!character || character.isPlayer || this.game.world.characters[String(character.id)])) return false;
    // Nobody decides what another player does or feels.
    return PEOPLE.every((key) => {
      const about = obj[key];
      return typeof about !== 'string' || about === who || !this.isPlayer(about);
    });
  }
  private fits(who: Id, change: Change): boolean {
    const { game } = this;
    game.sit(who);
    const { minutes } = game.hold(() => {
      for (const e of change.events) game.emit(e.type, e.data);
    });
    this.occupy(who, Math.max(minutes, Math.min(24 * 60, Number(change.minutes) || 0)));
    return true;
  }

  /** What they did would have taken this long: they are busy for as long as that. */
  private occupy(who: Id, minutes: number): { until?: number } {
    if (minutes < AT_ONCE || this.busy.has(who)) return {};
    const from = this.game.world.time;
    const until = from + Math.round(minutes);
    this.busy.set(who, { until });
    this.game.emit('activity.set', { who, activity: { action: 'busy', label: 'Busy', from, until } });
    return { until };
  }

  /** Break off what `who` is in the middle of. */
  stop(who: Id): void {
    const now = this.busy.get(who);
    if (!now) return;
    this.end(who, 'You stop.');
  }
  private end(who: Id, stopped?: string): void {
    const { handle } = this.busy.get(who)!;
    this.busy.delete(who);
    this.game.as(who, () => {
      if (!handle) this.game.emit('activity.set', { who, activity: null });
      else {
        const { minutes } = this.game.hold(() => handle.finish(stopped));
        this.occupy(who, minutes);
      }
    });
  }

  /** Whether everyone who is here is waiting for time to pass. */
  get waiting(): boolean {
    const here = this.game.players();
    return here.length > 0 && here.every((id) => this.busy.has(id));
  }

  /** Let time pass for everyone. Nothing happens in a world with nobody in it. */
  advance(minutes: number): void {
    const { game, busy } = this;
    let left = Math.round(minutes);
    while (left > 0 && game.players().length) {
      const now = game.world.time;
      const ends = Math.min(...[...busy.values()].map((b) => b.until - now), left, TICK - (now % TICK));
      const step = Math.max(1, ends);
      // The clock runs in everyone's name; whoever sits in the player's seat must be here.
      if (isAway(game.world, game.world.playerId)) game.sit(game.players()[0]!);
      game.advance(step, (m) => {
        for (const [who, b] of busy) if (b.handle) game.as(who, () => b.handle!.tick(m));
      });
      left -= step;
      for (const [who, b] of [...busy]) if (b.stop || b.until <= game.world.time) this.end(who, b.stop);
    }
  }

  private flush(): void {
    if (this.out.length) this.close();
  }
  private close(done?: Batch['done']): void {
    this.batches.push({ events: this.out, ...(done ? { done } : {}) });
    this.out = [];
  }
  /** What has happened since this was last asked, in order, for every copy of the world. */
  take(): Batch[] {
    this.flush();
    const all = this.batches;
    this.batches = [];
    if (all.length) all.at(-1)!.mark = fingerprint(this.game.world);
    return all;
  }
}
