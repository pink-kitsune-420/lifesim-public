// A copy of a world that is run somewhere else. It takes in what happened there, shows it from its own player's seat,
// and lets that player's small changes show at once, before word comes back that they went through.
import type { Content } from './content';
import { Game, type SaveFile } from './game';
import { takeSeat } from './seats';
import type { GameEvent, Id, World } from './types';

/** What happened in the world, in one go. */
export interface Batch {
  events: GameEvent[];
  /** It includes, or refuses, this player's change with this number and all before it. */
  done?: { who: Id; n: number };
}
/** Something a player did in their own copy, to be done in the real world. */
export interface Change {
  n: number;
  /** Only what they did themselves; what that sets off is for the real world to say. */
  events: { type: string; data: unknown }[];
  /** How long it would have taken. */
  minutes?: number;
}

export class Replica {
  readonly game: Game;
  /** Whose seat the real world was in after the last batch. Our copy sits in our own between batches. */
  private active: Id;
  private sent = 0;
  /** The world and log as they really were, while there are changes of ours on top. */
  private real: { world: World; log: number; later: GameEvent[] } | null = null;
  private waiting: { n: number; events: GameEvent[] }[] = [];
  private changing = false;
  /** Told of everything done here, to pass it on. */
  onChange: ((change: Change) => void) | null = null;

  constructor(
    readonly content: Content,
    save: SaveFile,
    readonly me: Id,
  ) {
    this.game = Game.load(content, save).game;
    this.active = this.game.world.playerId;
    takeSeat(this.game.world, me, content.personal);
    // Whatever is done to the copy goes the same way, however it came about.
    const { game } = this;
    const emit = game.emit.bind(game);
    game.emit = (type, data) => (this.changing ? emit(type, data) : this.change(() => emit(type, data)).result);
  }

  /** Changes of ours that the real world hasn't answered yet. */
  get unanswered(): number {
    return this.waiting.length;
  }

  /** Do something here at once. Returns what to send, or null when it changed nothing. */
  change<T>(fn: (game: Game) => T): { result: T; change: Change | null } {
    const { game } = this;
    if (this.changing) return { result: fn(game), change: null };
    const all: GameEvent[] = [];
    const own: GameEvent[] = [];
    const before = this.real ? null : structuredClone(game.world);
    const mark = game.log.length;
    const stop = game.onEvent((event) => {
      all.push(event);
      if (!game.inHook) own.push(event);
    });
    let result: T;
    let minutes = 0;
    let change: Change | null = null;
    this.changing = true;
    try {
      // The clock is the real world's to move.
      ({ result, minutes } = game.hold(() => fn(game)));
    } finally {
      this.changing = false;
      stop();
      // Even if it failed halfway: what it did do has to go through or be taken back.
      if (all.length) {
        if (before) {
          takeSeat(before, this.active, this.content.personal);
          this.real = { world: before, log: mark, later: [] };
        }
        this.waiting.push({ n: ++this.sent, events: all });
        change = { n: this.sent, events: own.map(({ type, data }) => ({ type, data })), ...(minutes ? { minutes } : {}) };
        this.onChange?.(change);
      }
    }
    return { result, change };
  }

  /** Take in what happened. Throws when it can't be made sense of: then the world has to be fetched anew. */
  receive({ events, done }: Batch): void {
    const { game, content, me } = this;
    if (!this.real) {
      takeSeat(game.world, this.active, content.personal);
      game.apply(events);
      this.active = game.world.playerId;
      takeSeat(game.world, me, content.personal);
      return;
    }
    // Ours are on top: put what happened underneath, and on top again whatever is still waiting.
    const { real } = this;
    for (const event of structuredClone(events)) {
      real.world.time = event.t;
      content.events.get(event.type)?.reduce(real.world, event.data, content);
    }
    this.active = real.world.playerId;
    real.later.push(...events);
    if (done?.who === me) this.waiting = this.waiting.filter((w) => w.n > done.n);

    const world = this.waiting.length ? structuredClone(real.world) : real.world;
    takeSeat(world, me, content.personal);
    // The same object as before: others hold on to it.
    for (const key of Object.keys(game.world)) delete (game.world as unknown as Record<string, unknown>)[key];
    Object.assign(game.world, world);
    game.log.length = real.log;
    game.log.push(...real.later);
    if (!this.waiting.length) this.real = null;
    else for (const w of this.waiting) game.apply(structuredClone(w.events));
  }
}
