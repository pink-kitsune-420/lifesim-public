import { relationOf, type NarrateData } from './builtins';
import type { Content } from './content';
import type { ActionCtx, ActionDef, ActionInput, ActionVariant, ActiveSimModifier, Backdrop, BackdropMenuItem, PlayerSpec, SystemDef } from './defs';
import { isAway, playerIds, type Newcomer } from './seats';
import { Rng, type RngState } from './rng';
import { checkSetting, type SettingValue } from './settings';
import { compareVersions } from './semver';
import { assertAdultWorld, isMinor, isRomanticAction, romanceAllowed } from './safety';
import { fill, freshPick, pronounVars, RECENT_LINE_MINUTES } from './text';
import { isOpen, TICK } from './time';
import { pauseLook, resolveHubSections, type PanelCtx, type RenderedPanel, type ResolvedHubSection } from './ui';
import { emptyWorld, type Character, type GameEvent, type Id, type Json, type Memory, type Place, type Relation, type World } from './types';

export interface ActionOption {
  /** Stable for the current situation: actionId|targetId|variantKey. */
  key: string;
  actionId: string;
  label: string;
  category: string;
  description?: string;
  minutes: number;
  costs?: Record<string, number>;
  outcomes?: Record<string, number>;
  totalMinutes?: number;
  timeNote?: string;
  enabled: boolean;
  reason?: string;
  target?: Id;
  variant?: string;
  /** The variant's data, for UIs that lay options out specially (travel). */
  data?: Json;
  /** false: only offered through a panel (a dialog), not in the main list. */
  listed: boolean;
  /** The UI performs it by itself as soon as it is enabled (see `ActionDef.auto`). */
  auto?: boolean;
  /** Set when the action takes a line of typed text. */
  input?: ActionInput;
  /** Set when the other person could suggest it: how they'd put it. */
  offer?: string;
  /** How much it matters right now, 0..1 (enabled options of actions with `urgency` only): menus put it first. */
  urgency?: number;
  benefits?: Record<string, number>;
  /** Lower numbers sort first within a category, place preview, or resident menu (default 50). */
  priority?: number;
  /** Marks the primary interaction with a present character (for example, starting a conversation). */
  primary?: boolean;
  /** Concise contextual note shown beside the action label. */
  note?: string;
  /** It may stop early (an interruptible wait): `minutes` is the most it takes, so UIs say "up to". */
  upTo?: true;
}

/** A mod's urgency, clamped to -1..1; nothing for 0 (or a non-number). Negative: never put first (quitting a job). */
function urgencyOf(u: number): { urgency?: number } {
  return Number.isFinite(u) && u !== 0 ? { urgency: Math.max(-1, Math.min(1, u)) } : {};
}

export interface PerformOptions {
  /** The typed line, for actions with `input`. */
  input?: string;
  /** Accepting someone's offer (`ctx.invited`). */
  invited?: boolean;
  /** What the action's `prepare` step came to, when it was run elsewhere (in the player's own browser). */
  prepared?: Json;
}

export interface PerformResult {
  ok: boolean;
  reason?: string;
  minutes: number;
  events: GameEvent[];
  /** An interruptible activity stopped early: why ("Mara Kovač comes over."). */
  interrupted?: string;
}

export interface SaveFile {
  format: 'lifesim-save';
  version: 1;
  savedAt: string;
  mods: { id: string; version: string }[];
  rng: RngState;
  world: World;
  log: GameEvent[];
}

export interface RuntimeProblem {
  t: number;
  where: string;
  message: string;
}

const MAX_HOOK_DEPTH = 8;
const EMPTY_RELATION: Relation = Object.freeze({ axes: Object.freeze({}), flags: Object.freeze({}) }) as Relation;

/**
 * A running game: one World, the event log that built it, and the Content (mods) that give it meaning.
 * Every change goes through emit(), so the log can rebuild the world (see replay()).
 */
export interface TimedActivityHandle {
  ok: true;
  actionId: string;
  key: string;
  label: string;
  minutes: number;
  /** Something worth stopping for ends it early. */
  stoppable: boolean;
  startTime: number;
  endsAt: number;
  tick: (stepMinutes: number) => void;
  finish: (interrupted?: string) => PerformResult;
  cancel: (reason?: string) => PerformResult;
}

/** Words that only make sense in some worlds: nobody mentions a phone where there are none. An entry in `line-guards`. */
export interface LineGuard {
  id: Id;
  /** Not a global (`g`) pattern. */
  words: RegExp;
  here(game: Game): boolean;
}

export class Game {
  readonly log: GameEvent[];
  /** Errors thrown by mod code at runtime. The game keeps going; the UI can show these. */
  readonly runtimeProblems: RuntimeProblem[] = [];
  private eventListeners = new Set<(event: GameEvent) => void>();

  // ---- several players ------------------------------------------------------------------------

  /** Everyone playing who is here now. Alone: the player. */
  players(): Id[] {
    return playerIds(this.world).filter((id) => !isAway(this.world, id));
  }

  /** Everyone there is, except players who aren't playing at the moment. */
  people(): Character[] {
    const all = Object.values(this.world.characters);
    return this.world.away ? all.filter((c) => !isAway(this.world, c.id)) : all;
  }

  /** Whether something in the log is the player's: they did it, or it happened to them. Alone, everything is. */
  mine(event: GameEvent): boolean {
    return !this.world.seats || (event.seat ?? this.world.founder) === this.world.playerId;
  }

  /** From here on `who` is the player. */
  sit(who: Id): void {
    if (who !== this.world.playerId) this.emit('seat.take', { who });
  }

  /** Do something as `who`, where that is someone who is played, and then be who we were. */
  as<T>(who: Id, fn: () => T): T {
    const was = this.world.playerId;
    if (who === was || !this.world.seats?.[who]) return fn();
    this.sit(who);
    try {
      return fn();
    } finally {
      this.sit(was);
    }
  }

  /** Do something once as each player who is here. */
  each(fn: (who: Id) => void): void {
    for (const who of this.players()) this.as(who, () => fn(who));
  }

  /**
   * Let someone new join a world that is already going: they get the start this scenario gives a new life, with the
   * same home, and everyone else's lives stay as they are. Returns their id.
   */
  welcome(spec: PlayerSpec): Id {
    const { world } = this;
    let n = 2;
    while (world.characters[`player-${n}`]) n++;
    const id = `player-${n}`;
    // The start of a life is the scenario's to say, so begin one on the side and take only the person from it.
    const seed = (world.seed + n * 7919) >>> 0;
    const own = Game.create(this.content, world.scenario, { seed, player: spec, options: world.options }).world;
    const old = own.playerId;
    const later = world.time - own.time;
    const renamed = <T>(value: T): T =>
      (value === old
        ? id
        : Array.isArray(value)
          ? value.map(renamed)
          : value && typeof value === 'object'
            ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k === old ? id : k, renamed(v)]))
            : value) as T;
    const character = renamed(own.characters[old]!);
    for (const [cond, until] of Object.entries(character.conditions)) character.conditions[cond] = until + later;
    if (!world.places[character.location]) character.location = this.player.homeId ?? this.player.location;
    const relations = Object.fromEntries(
      Object.entries(own.relations).flatMap(([from, row]) => {
        const kept = from === old ? row : row[old] && { [old]: row[old] };
        return kept ? [[from === old ? id : from, renamed(kept)]] : [];
      }),
    );
    this.emit<Newcomer>('seat.join', {
      character,
      flags: renamed(Object.fromEntries(Object.entries(own.flags).filter(([key]) => this.content.personal.has(key)))),
      relations,
      memories: own.memories.filter((m) => m.who === old).map((m) => ({ ...renamed(m), t: world.time })),
    });
    return id;
  }

  private held: { minutes: number } | null = null;
  /**
   * Do something without moving the clock, which is everyone's. `minutes`: how long it would have taken, for whoever
   * runs the world to keep them busy with.
   */
  hold<T>(fn: () => T): { result: T; minutes: number } {
    const outer = this.held;
    const mine = (this.held = { minutes: 0 });
    try {
      return { result: fn(), minutes: mine.minutes };
    } finally {
      this.held = outer;
      if (outer) outer.minutes += mine.minutes;
    }
  }

  /** Observe newly reduced events in sequence, including events emitted by hooks. */
  onEvent(listener: (event: GameEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  private hookDepth = 0;
  /** Whether an event being observed was caused by another one, by a hook. */
  get inHook(): boolean {
    return this.hookDepth > 0;
  }

  /**
   * Take in what happened in the same world elsewhere: the events are only written down and applied, since whatever
   * they set off is among them already.
   */
  apply(events: readonly GameEvent[]): void {
    for (const event of events) {
      this.world.time = event.t;
      this.content.events.get(event.type)?.reduce(this.world, event.data, this.content);
      this.log.push(event);
      for (const listener of this.eventListeners) {
        try {
          listener(event);
        } catch {
          /* As in emit. */
        }
      }
    }
  }

  /** Lines shown recently, read from the log (see recentLines). */
  private recent: { count: number; lastSeq: number; lines: { t: number; text: string }[]; last: Map<string, number> } | null = null;

  constructor(
    readonly content: Content,
    public world: World,
    public rng: Rng,
    log: GameEvent[] = [],
  ) {
    this.log = log;
  }

  // ---- creation, saving, replay -------------------------------------------------------------

  static create(content: Content, scenarioId: string, options: { seed?: number; player: PlayerSpec; options?: Record<string, SettingValue> }): Game {
    const scenario = content.scenarios.require(scenarioId);
    const seed = (options.seed ?? Math.floor(Math.random() * 2 ** 32)) >>> 0;
    const game = new Game(content, emptyWorld(scenarioId), Rng.fromSeed(seed));
    // World options (T-701): only known ids with valid values are kept; the rest fall back to what
    // the scenario starts with, and then to their defaults.
    const chosen: Record<string, SettingValue> = {};
    for (const [id, raw] of [...Object.entries(scenario.options ?? {}), ...Object.entries(options.options ?? {})]) {
      const def = content.worldOptions.get(id);
      const check = def ? checkSetting(def, raw) : undefined;
      if (check?.ok) chosen[id] = check.value;
    }
    game.emit('world.start', {
      scenario: scenarioId,
      seed,
      mods: content.mods.map((m) => ({ id: m.id, version: m.version })),
      options: chosen,
    });
    scenario.setup({ game, rng: game.rng, player: options.player });
    if (!game.world.characters[game.world.playerId]) throw new Error(`Scenario "${scenarioId}" did not create a player (emit 'player.set').`);
    return game;
  }

  /** The full save: world, rng and the whole event log (old noise is folded into checkpoints by compaction). */
  save(maxLog = Infinity): SaveFile {
    return structuredClone({
      format: 'lifesim-save' as const,
      version: 1 as const,
      savedAt: new Date().toISOString(),
      mods: this.content.mods.map((m) => ({ id: m.id, version: m.version })),
      rng: this.rng.snapshot(),
      world: this.world,
      log: this.log.length > maxLog ? this.log.slice(-maxLog) : this.log,
    });
  }

  /**
   * Load a save against the installed mods. Mods newer than the save run their migration steps (see
   * ModManifest.migrations); the result is recorded as a checkpoint event so the log still replays exactly.
   * Throws if the file isn't a save or a migration step fails (nothing is half-migrated).
   */
  static load(content: Content, save: SaveFile): { game: Game; warnings: string[]; migrated: string[] } {
    if (save.format !== 'lifesim-save') throw new Error('Not a lifesim save file');
    const warnings: string[] = [];
    const migrated: string[] = [];
    const world = structuredClone(save.world);
    for (const m of save.mods) {
      const now = content.mods.find((x) => x.id === m.id);
      if (!now) {
        warnings.push(`This save used the mod "${m.id}" ${m.version}, which is not loaded. Its data stays in the save but does nothing.`);
        continue;
      }
      const order = compareVersions(m.version, now.version);
      if (order > 0) {
        warnings.push(`"${now.name}" is ${now.version} here, but the save was made with a newer ${m.version}. Some things may not work.`);
        continue;
      }
      if (order === 0) continue;
      const steps = now.migrations
        .filter((s) => compareVersions(s.to, m.version) > 0 && compareVersions(s.to, now.version) <= 0)
        .sort((a, b) => compareVersions(a.to, b.to));
      let from = m.version;
      for (const step of steps) {
        try {
          step.run(world, { from, content });
        } catch (err) {
          throw new Error(`Can't load this save: updating "${now.name}" from ${from} to ${step.to} failed (${(err as Error).message}).`);
        }
        migrated.push(`${now.name} ${from} → ${step.to}: ${step.describe}`);
        from = step.to;
      }
    }
    try {
      assertAdultWorld(world);
    } catch (err) {
      throw new Error(`Can't load this save: ${(err as Error).message}`);
    }
    for (const m of content.mods) {
      if (!save.mods.some((x) => x.id === m.id)) warnings.push(`"${m.name}" is new to this save; it may need a new game to show everything.`);
    }
    // Events are immutable records (reducers copy what they keep; emit and compact only make new events), so the
    // list is copied but the events are shared: cloning tens of thousands of them was most of a long save's load.
    const game = new Game(content, world, new Rng([...save.rng] as RngState), [...save.log]);
    const upgraded = save.mods.some((m) => {
      const now = content.mods.find((x) => x.id === m.id);
      return now && compareVersions(m.version, now.version) < 0;
    });
    if (upgraded) {
      // Record the installed versions; the checkpoint makes replay start from the migrated world.
      game.world.mods = save.mods.map((m) => {
        const now = content.mods.find((x) => x.id === m.id);
        return now && compareVersions(m.version, now.version) < 0 ? { id: m.id, version: now.version } : m;
      });
      game.emit('world.checkpoint', { world: game.world, reason: migrated.length ? `migrated: ${migrated.join('; ')}` : 'mods updated' });
    }
    return { game, warnings, migrated };
  }

  /** Rebuild a world from an event log alone (reducers only; hooks don't run, their effects are already in the log). */
  static replay(content: Content, events: GameEvent[]): { world: World; unknown: string[] } {
    const world = emptyWorld();
    const unknown = new Set<string>();
    // Everything before the last checkpoint is folded into it.
    let from = 0;
    for (let i = events.length - 1; i >= 0; i--) {
      if (events[i]!.type === 'world.checkpoint') {
        from = i;
        break;
      }
    }
    for (const ev of events.slice(from)) {
      world.time = ev.t;
      const def = content.events.get(ev.type);
      if (def) def.reduce(world, ev.data, content);
      else unknown.add(ev.type);
    }
    return { world, unknown: [...unknown] };
  }

  /**
   * Fold old bookkeeping into a checkpoint. Everything before `now - keepMinutes` becomes one `world.checkpoint`
   * holding the world as it was at that moment; story events (not `noise`) before it stay in the log for history
   * views; the recent window stays whole. The result is checked by replay before it replaces the log: on any
   * mismatch nothing changes and a runtime problem says why. Returns null when there was nothing (or too little)
   * to fold.
   */
  compact(options: { keepMinutes?: number; minFold?: number } = {}): { folded: number; kept: number } | null {
    const keepMinutes = options.keepMinutes ?? 2 * 1440;
    const minFold = options.minFold ?? 1000;
    const log = this.log;
    let lastCp = -1;
    for (let i = log.length - 1; i >= 0; i--) {
      if (log[i]!.type === 'world.checkpoint') {
        lastCp = i;
        break;
      }
    }
    const cutoffT = this.world.time - keepMinutes;
    let cut = Math.max(lastCp + 1, 0);
    while (cut < log.length && log[cut]!.t < cutoffT) cut++;
    let foldable = 0;
    for (let i = Math.max(lastCp, 0); i < cut; i++) if (this.isNoise(log[i]!)) foldable++;
    if (cut <= lastCp + 1 || foldable < minFold) return null;

    const base = Game.replay(this.content, log.slice(Math.max(lastCp, 0), cut)).world;
    const checkpoint: GameEvent = {
      seq: log[cut - 1]!.seq + 0.5,
      t: base.time,
      type: 'world.checkpoint',
      data: { world: base, reason: 'compacted' },
    };
    const next = [...log.slice(0, cut).filter((e) => !this.isNoise(e)), checkpoint, ...log.slice(cut)];
    const { world, unknown } = Game.replay(this.content, next);
    if (unknown.length || !sameJson(world, this.world)) {
      this.problem(
        'compaction',
        unknown.length
          ? `skipped: the log has events no loaded mod understands (${unknown.join(', ')})`
          : 'skipped: replaying the compacted log would not rebuild the current world',
      );
      return null;
    }
    const folded = log.length - next.length + 1;
    log.splice(0, log.length, ...next);
    return { folded, kept: next.length };
  }

  // ---- events ---------------------------------------------------------------------------------

  emit<T>(type: string, data: T): GameEvent<T> {
    const def = this.content.events.get(type);
    if (!def) throw new Error(`Unknown event type "${type}" (register it with api.event)`);
    const last = this.log[this.log.length - 1];
    const event: GameEvent<T> = { seq: last ? last.seq + 1 : 1, t: this.world.time, type, data: structuredClone(data) };
    if (this.world.seats) event.seat = this.world.playerId;
    def.reduce(this.world, event.data, this.content);
    this.log.push(event);
    for (const listener of this.eventListeners) {
      try {
        listener(event);
      } catch {
        /* Observation must never interrupt simulation. */
      }
    }

    const hooks = [...(this.content.hooks.get(type) ?? []), ...(this.content.hooks.get('*') ?? [])];
    if (hooks.length) {
      if (this.hookDepth >= MAX_HOOK_DEPTH) {
        this.problem('hooks', `hook chain deeper than ${MAX_HOOK_DEPTH} at "${type}"; stopped`);
        return event;
      }
      this.hookDepth++;
      try {
        for (const hook of hooks) {
          try {
            hook.fn(event, this);
          } catch (err) {
            this.problem(`hook ${hook.mod}:${type}`, (err as Error).message);
          }
        }
      } finally {
        this.hookDepth--;
      }
    }
    return event;
  }

  describe(event: GameEvent): string | null {
    return this.content.events.get(event.type)?.describe?.(event.data, this.world) ?? null;
  }

  isNoise(event: GameEvent): boolean {
    return this.content.events.get(event.type)?.noise ?? false;
  }

  private problem(where: string, message: string): void {
    this.runtimeProblems.push({ t: this.world.time, where, message });
    if (this.runtimeProblems.length > 200) this.runtimeProblems.shift();
    console.error(`[lifesim] ${where}: ${message}`);
  }

  // ---- reading the world ----------------------------------------------------------------------

  get player(): Character {
    return this.char(this.world.playerId);
  }

  char(id: Id): Character {
    const c = this.world.characters[id];
    if (!c) throw new Error(`No character "${id}"`);
    return c;
  }

  place(id: Id): Place {
    const p = this.world.places[id];
    if (!p) throw new Error(`No place "${id}"`);
    return p;
  }

  /** A picture of `who` from an avatar mod, if one is ready (T-703). The UI shows initials otherwise. */
  avatarOf(who: Id): string | undefined {
    for (const a of this.content.avatars.all()) {
      try {
        const src = a.src(this, who);
        if (src) return src;
      } catch {
        // A broken picture source never breaks the game: initials it is.
      }
    }
    return undefined;
  }

  /** A picture of a place from a backdrop mod, if one is ready (T-806). A broken source never breaks the game. */
  backdropOf(place: Id): (Backdrop & { by: string }) | undefined {
    for (const b of this.content.backdrops.all()) {
      try {
        const got = b.src(this, place);
        if (got) return { ...got, by: b.id };
      } catch {
        // No picture, then.
      }
    }
    return undefined;
  }

  /** What the player can do with a place's picture, from every backdrop mod. */
  backdropMenu(place: Id): (BackdropMenuItem & { by: string })[] {
    return this.content.backdrops.all().flatMap((b) => {
      try {
        return (b.menu?.(this, place) ?? []).map((m) => ({ ...m, by: b.id }));
      } catch {
        return [];
      }
    });
  }

  /** Do something with a place's picture (an item from `backdropMenu`). Errors are returned, not thrown. */
  async chooseBackdrop(place: Id, by: string, item: string, file?: string): Promise<string | null> {
    const b = this.content.backdrops.all().find((d) => d.id === by);
    if (!b?.choose) return 'Nothing to do.';
    try {
      await b.choose(this, place, item, file);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : String(err);
    }
  }

  /** A world option chosen when this world was created, or its default (T-701). Throws for an unknown id. */
  option<T extends SettingValue = SettingValue>(id: string): T {
    const def = this.content.worldOptions.get(id);
    if (!def) throw new Error(`Unknown world option "${id}"`);
    const v = this.world.options?.[id];
    return (v !== undefined ? v : def.default) as T;
  }

  /** Change a world option later on, where it says that it can be (`anytime`). Returns why not, or null. */
  setOption(id: string, value: SettingValue): string | null {
    const def = this.content.worldOptions.get(id);
    if (!def?.anytime) return 'That is settled when a world is made.';
    const check = checkSetting(def, value);
    if (!check.ok) return check.reason;
    if (this.option(id) !== check.value) this.emit('option.set', { id, value: check.value });
    return null;
  }

  stat(who: Id, id: string): number {
    return this.char(who).stats[id] ?? this.content.stats.get(id)?.initial ?? 0;
  }

  derived(who: Id, id: string): number {
    const def = this.content.derived.get(id);
    return def ? def.compute(this, who) : 0;
  }

  has(who: Id, item: Id): number {
    return this.char(who).inventory[item] ?? 0;
  }

  hasCondition(who: Id, id: string): boolean {
    return (this.char(who).conditions[id] ?? 0) > this.world.time;
  }

  /** Both are adults (the engine's age guard). */
  romanceAllowed(a: Id, b: Id): boolean {
    return romanceAllowed(this.world, a, b);
  }

  /** How `from` sees `to`. Never creates a record. */
  rel(from: Id, to: Id): Relation {
    return this.world.relations[from]?.[to] ?? EMPTY_RELATION;
  }

  axis(from: Id, to: Id, axis: string): number {
    return this.rel(from, to).axes[axis] ?? this.content.stats.get(axis)?.initial ?? 0;
  }

  /** The name `viewer` knows `id` by: the real name once introduced, otherwise how they look. */
  displayName(viewer: Id, id: Id): string {
    if (viewer === id) return this.char(id).name;
    const c = this.char(id);
    return this.rel(viewer, id).flags.knowsName ? c.name : c.descriptor;
  }

  /** Characters at a place who can take part in things: not off elsewhere, lying there out of it (`fallen`), or not themselves (`lost`). */
  presentAt(placeId: Id, exclude?: Id): Character[] {
    return Object.values(this.world.characters).filter(
      (c) => c.location === placeId && c.id !== exclude && !c.flags.fallen && !c.flags.lost && !this.world.away?.includes(c.id),
    );
  }

  isOpen(place: Place | Id, t = this.world.time): boolean {
    const p = typeof place === 'string' ? this.place(place) : place;
    return isOpen(p.hours, t);
  }

  /** Placeholders for a character as the player sees them: {name} {Name} {they} {them} {their} {They} {s} {is}... */
  vars(id: Id, viewer = this.world.playerId): Record<string, string> {
    const c = this.char(id);
    const name = this.displayName(viewer, id);
    return { name, Name: name.charAt(0).toUpperCase() + name.slice(1), ...pronounVars(c.pronouns) };
  }

  text(id: string, vars: Record<string, string> = {}): string {
    const def = this.content.texts.get(id);
    if (!def || def.variants.length === 0) return `[missing text: ${id}]`;
    // Not a line the player saw in the last two days, while others remain (T-1002); one draw as before.
    return freshPick(this.fitting(def.variants), vars, this.recentLines(), this.rng.next());
  }

  /** Lines without the ones that speak of something this world hasn't got (see LineGuard). All of them if none is left. */
  fitting(lines: readonly string[]): string[] {
    const out = (this.content.customRegistry<LineGuard>('line-guards')?.all() ?? [])
      .filter((g) => !g.here(this))
      .reduce((left, g) => left.filter((l) => !g.words.test(l)), [...lines]);
    return out.length ? out : [...lines];
  }

  /**
   * Every line shown to the player in the last RECENT_LINE_MINUTES (from events whose definition has `lines`), with
   * the last time each was shown. Read from the log, so it is the same after a save and load.
   */
  recentLines(): ReadonlyMap<string, number> {
    const log = this.log;
    const cutoff = this.world.time - RECENT_LINE_MINUTES;
    let r = this.recent;
    if (!r || r.count > log.length || (r.count > 0 && log[r.count - 1]!.seq !== r.lastSeq)) {
      // First use, or the log was replaced (load, compaction): start from the first event in the window.
      let from = log.length;
      while (from > 0 && log[from - 1]!.t >= cutoff) from--;
      r = this.recent = { count: from, lastSeq: from > 0 ? log[from - 1]!.seq : 0, lines: [], last: new Map() };
    }
    for (let i = r.count; i < log.length; i++) {
      const e = log[i]!;
      const def = this.content.events.get(e.type);
      if (!def?.lines) continue;
      try {
        for (const text of def.lines(e.data)) {
          r.lines.push({ t: e.t, text });
          r.last.set(text, e.t);
        }
      } catch {
        // A broken `lines` never breaks the game.
      }
    }
    r.count = log.length;
    r.lastSeq = log.length ? log[log.length - 1]!.seq : 0;
    let drop = 0;
    while (drop < r.lines.length && r.lines[drop]!.t < cutoff) {
      const old = r.lines[drop++]!;
      if (r.last.get(old.text)! < cutoff) r.last.delete(old.text);
    }
    if (drop) r.lines.splice(0, drop);
    return r.last;
  }

  /** The panels mods put in a UI slot right now, in order. A panel that throws is skipped and reported. */
  /** The pause screen's look and section names, from the setting (T-1406). */
  look(): ReturnType<typeof pauseLook> {
    return pauseLook(this.content.looks.all().at(-1));
  }

  /** Resolved Life Hub sections (built-in plus mod-registered), renamed by the active setting look. */
  hubSections(): ResolvedHubSection[] {
    return resolveHubSections(this.content.looks.all().at(-1), this.content.hubSections.all());
  }

  /** The ids of the panels in a slot that would show something now, asked without rendering where a panel can say (B-016). */
  openPanels(slot: string, ctx: PanelCtx): string[] {
    const out: string[] = [];
    for (const def of this.content.panels.all().filter((d) => d.slot === slot)) {
      try {
        if (def.open ? def.open(this, ctx) : def.render(this, ctx)) out.push(def.id);
      } catch (err) {
        this.problem(`panel ${def.id}`, (err as Error).message);
      }
    }
    return out;
  }

  panels(slot: string, ctx: PanelCtx): RenderedPanel[] {
    const defs = this.content.panels
      .all()
      .filter((d) => d.slot === slot)
      .sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
    const out: RenderedPanel[] = [];
    for (const def of defs) {
      try {
        const panel = def.render(this, ctx);
        if (panel) out.push({ ...panel, id: def.id, mod: this.content.panels.ownerOf(def.id) ?? '' });
      } catch (err) {
        this.problem(`panel ${def.id}`, (err as Error).message);
      }
    }
    return out;
  }

  // ---- changing the world (thin wrappers over emit) -------------------------------------------

  narrate(text: string, kind: NarrateData['kind'] = 'scene', at?: Id, extra: Pick<NarrateData, 'tag' | 'who'> = {}): void {
    this.emit<NarrateData>('narrate', {
      text,
      kind,
      at: at ?? this.player.location,
      ...extra,
    });
  }

  private multiplier(table: Record<string, number> | undefined, key: string): number {
    const prefix = key.indexOf('.');
    const value = table?.[key] ?? (prefix >= 0 ? table?.[key.slice(0, prefix) + '.*'] : undefined) ?? table?.['*'] ?? 1;
    return Number.isFinite(value) && value >= 0 ? value : 1;
  }

  modifierFor(who: Id, kind: 'mood' | 'gains' | 'drains' | 'impressions' | 'actionMinutes' | 'actionCosts' | 'actionOutcomes', key = '*'): number {
    if (kind === 'actionMinutes') return this.timeFactor(who, key);
    const modifiers = this.modifiersOf(who);
    if (kind === 'mood') return modifiers.reduce((sum, m) => sum + (m.mood ?? 0), 0);
    if (kind === 'impressions') return modifiers.reduce((sum, m) => sum + (m.impressions?.[key] ?? 0), 0);
    const factor = modifiers.reduce((v, m) => v * this.multiplier(m[kind], key), 1);
    return kind === 'actionCosts' ? Math.min(2, Math.max(0.5, factor)) : factor;
  }

  addStats(who: Id, deltas: Record<string, number>): void {
    const clean = Object.fromEntries(Object.entries(deltas).filter(([, v]) => v !== 0 && Number.isFinite(v)));
    // Traits scale gains and losses (T-702). Applied before the event, so the log holds the final numbers.
    const actor = this.world.characters[who];
    const traits = actor?.traits;
    if (traits?.length) {
      for (const t of traits) {
        const def = this.content.traits.get(t);
        if (!def || (!def.gains && !def.drains)) continue;
        for (const [stat, v] of Object.entries(clean)) {
          const m = v > 0 ? def.gains?.[stat] : def.drains?.[stat];
          if (m !== undefined) clean[stat] = v * m;
        }
      }
    }
    // Active conditions scale gains and losses declaratively before emitting stats.add.
    if (actor) {
      for (const [cid, until] of Object.entries(actor.conditions)) {
        if (until <= this.world.time) continue;
        const def = this.content.conditions.get(cid);
        if (!def || (!def.gains && !def.drains)) continue;
        for (const [stat, v] of Object.entries(clean)) {
          const m = v > 0 ? def.gains?.[stat] : def.drains?.[stat];
          if (m !== undefined) clean[stat] = v * m;
        }
      }
      // Live modifiers (micro-needs, weather, custom condition flares) scale the same way.
      for (const mod of this.modifiersOf(who)) {
        if (!mod.gains && !mod.drains) continue;
        for (const [stat, v] of Object.entries(clean)) {
          const m = this.multiplier(v > 0 ? mod.gains : mod.drains, stat);
          if (m !== undefined && Number.isFinite(m)) clean[stat] = v * Math.max(0, m);
        }
      }
      // Attributes gently boost matching skill gains (neutral 50 = 1.0x, 0 = 0.8x, 100 = 1.2x).
      const attrDefs = this.content.stats.all().filter((s) => s.kind === 'attribute' && s.attribute?.boostsSkills?.length);
      if (attrDefs.length) {
        for (const [stat, v] of Object.entries(clean)) {
          if (v <= 0) continue;
          const sdef = this.content.stats.get(stat);
          if (sdef?.kind !== 'skill') continue;
          let factor = 1;
          for (const adef of attrDefs) {
            const list = adef.attribute!.boostsSkills!;
            if (!list.includes('*') && !list.includes(stat)) continue;
            const val = this.stat(who, adef.id);
            const mid = ((adef.min ?? 0) + (adef.max ?? 100)) / 2;
            const half = Math.max(1, ((adef.max ?? 100) - (adef.min ?? 0)) / 2);
            factor *= 1 + ((val - mid) / half) * 0.2;
          }
          if (factor !== 1) clean[stat] = v * factor;
        }
      }
    }
    // Transfer half of earned specialty practice to its immediate parent once.
    for (const [id, points] of Object.entries(clean)) {
      if (points <= 0) continue;
      const def = this.content.stats.get(id);
      const parent = def?.skill?.parent;
      if (def?.kind !== 'skill' || !parent || parent === id || this.content.stats.get(parent)?.kind !== 'skill') continue;
      const earned = Math.min(points, Math.max(0, (def.max ?? Infinity) - this.stat(who, id)));
      if (earned > 0) clean[parent] = (clean[parent] ?? 0) + earned / 2;
    }
    if (Object.keys(clean).length) this.emit('stats.add', { who, deltas: clean });
  }

  setStats(who: Id, values: Record<string, number>): void {
    this.emit('stats.set', { who, values });
  }

  give(who: Id, item: Id, qty = 1): void {
    if (qty !== 0) this.emit('item.add', { who, item, qty });
  }

  /**
   * Live effects on `who` from every registered SimModifierDef. Computed on demand from the world, never stored, so
   * they need no events and replay is unaffected. A def that throws is reported and skipped.
   */
  modifiersOf(who: Id): ActiveSimModifier[] {
    const out: ActiveSimModifier[] = [];
    if (!this.world.characters[who]) return out;
    for (const def of this.content.modifiers.all()) {
      try {
        if (def.trait && !this.char(who).traits.includes(def.trait)) continue;
        if (def.condition && !this.hasCondition(who, def.condition)) continue;
        if (def.resolve) {
          for (const m of def.resolve(this, who) ?? []) out.push({ ...m, source: def.id });
        } else {
          const { id, trait, condition, resolve, ...effect } = def;
          out.push({ ...effect, label: def.label ?? id, source: id });
        }
      } catch (err) {
        this.problem(`modifier ${def.id}`, (err as Error).message);
      }
    }
    return out;
  }

  /** How much longer (>1) or shorter (<1) an option in `category` takes for `who` right now (0.5..2). */
  timeFactor(who: Id, category: string): number {
    const c = this.world.characters[who];
    if (!c) return 1;
    let f = 1;
    const apply = (m?: Record<string, number>) => {
      if (!m) return;
      const v = m[category] ?? m['*'];
      if (v !== undefined && Number.isFinite(v) && v > 0) f *= v;
    };
    for (const [cid, until] of Object.entries(c.conditions)) {
      if (until > this.world.time) apply(this.content.conditions.get(cid)?.minutes);
    }
    for (const m of this.modifiersOf(who)) apply(m.actionMinutes ?? m.minutes);
    return Math.max(0.5, Math.min(2, f));
  }

  addCondition(who: Id, id: string, hours: number): void {
    this.emit('condition.add', { who, id, until: this.world.time + Math.round(hours * 60) });
  }

  removeCondition(who: Id, id: string): void {
    if (this.hasCondition(who, id)) this.emit('condition.remove', { who, id });
  }

  addTrait(who: Id, id: string): void {
    const c = this.world.characters[who];
    if (!c || c.traits.includes(id)) return;
    this.emit('trait.add', { who, id });
  }

  removeTrait(who: Id, id: string): void {
    const c = this.world.characters[who];
    if (!c || !c.traits.includes(id)) return;
    this.emit('trait.remove', { who, id });
  }

  relate(from: Id, to: Id, deltas: Record<string, number>): void {
    const clean = Object.fromEntries(Object.entries(deltas).filter(([, v]) => v !== 0 && Number.isFinite(v)));
    if (Object.keys(clean).length) this.emit('relation.add', { from, to, deltas: clean });
  }

  setRelFlag(from: Id, to: Id, key: string, value: Json): void {
    this.emit('relation.flag', { from, to, key, value });
  }

  setFlag(who: Id | undefined, key: string, value: Json): void {
    this.emit('flag.set', { who, key, value });
  }

  remember(who: Id, about: Id[], text: string, options: { kind?: string; salience?: number } = {}): void {
    const memory: Memory = {
      t: this.world.time,
      who,
      about,
      text,
      kind: options.kind ?? 'event',
      salience: options.salience ?? 3,
      place: this.char(who).location,
    };
    this.emit('memory.add', { memory });
  }

  memoriesOf(who: Id, about?: Id): Memory[] {
    return this.world.memories.filter((m) => m.who === who && (!about || m.about.includes(about)));
  }

  // ---- actions --------------------------------------------------------------------------------

  private makeCtx(actor: Character, place: Place, target?: Character, variant?: ActionVariant): ActionCtx {
    return { game: this, world: this.world, rng: this.rng, actor, place, target, variant };
  }

  /** The action `performAsync` is waiting on (its `prepare` step), or null. Not saved. */
  pending: { actionId: string; key: string; label: string; actor: Id; target?: Id } | null = null;
  /** While an interruptible activity of the player's runs: why it stopped early, once something does. */
  private stopping: { reason: string | null } | null = null;

  /**
   * Something happened the player would want to stop for (someone arrived, came over, a scene began): an
   * interruptible activity of theirs (a wait) ends at the end of this tick. Does nothing otherwise.
   */
  interrupt(reason: string): void {
    if (this.stopping && !this.stopping.reason) this.stopping.reason = reason;
    this.onInterrupt?.(this.world.playerId, reason);
  }
  /** Told whenever a player would want to stop, for whoever runs their activities beside the clock. */
  onInterrupt: ((who: Id, reason: string) => void) | null = null;

  private build(actorId: Id, only?: string): { def: ActionDef; ctx: ActionCtx; option: ActionOption }[] {
    const actor = this.char(actorId);
    const place = this.place(actor.location);
    const others = this.presentAt(place.id, actorId);
    const residents = this.world.seats ? others.filter((c) => !c.isPlayer) : others;
    const out: { def: ActionDef; ctx: ActionCtx; option: ActionOption }[] = [];

    const actorMinor = isMinor(this.world, actorId);
    const hiding = this.content.gates.all().filter((g) => g.hides);
    const timeFactors = new Map<string, number>();
    const timeFactor = (category: string) => {
      let f = timeFactors.get(category);
      if (f === undefined) timeFactors.set(category, (f = this.timeFactor(actorId, category)));
      return f;
    };
    for (const def of only !== undefined ? [this.content.actions.get(only)].filter((d): d is ActionDef => !!d) : this.content.actions.all()) {
      const romantic = isRomanticAction(def);
      if (romantic && actorMinor) continue;
      if (hiding.some((g) => g.hides!(this, actorId, { actionId: def.id, category: def.category }))) continue;
      const targets: (Character | undefined)[] = def.target === 'character' ? (def.players ? others : residents) : [undefined];
      for (const target of targets) {
        // Age guard: never offered with someone under 18. Hidden, not disabled: there is nothing to explain.
        if (romantic && target && isMinor(this.world, target.id)) continue;
        try {
          const base = this.makeCtx(actor, place, target);
          if (def.visible && !def.visible(base)) continue;
          const variants: (ActionVariant | undefined)[] = def.variants ? def.variants(base) : [undefined];
          for (const variant of variants) {
            const ctx = variant ? this.makeCtx(actor, place, target, variant) : base;
            let available = def.available ? def.available(ctx) : true;
            if (available === false) continue;
            const category = variant?.category ?? def.category;
            if (available === true)
              for (const gate of this.content.gates.all()) {
                const r = gate.check?.(ctx, { actionId: def.id, category }) ?? true;
                if (r !== true) {
                  available = r;
                  break;
                }
              }
            const baseMinutes = typeof def.minutes === 'function' ? def.minutes(ctx) : def.minutes;
            const minutes = Math.max(0, Math.round(baseMinutes > 0 ? baseMinutes * timeFactor(category) : baseMinutes));
            const costs =
              def.costs &&
              Object.fromEntries(
                Object.entries(def.costs)
                  .filter(([, amount]) => Number.isFinite(amount) && amount > 0)
                  .map(([stat, n]) => [stat, Math.max(0, n) * this.modifierFor(actorId, 'actionCosts', category)]),
              );
            if (available === true && costs) {
              const short = Object.entries(costs).find(([stat, n]) => this.stat(actorId, stat) < n);
              if (short) available = `Needs ${short[1]} ${this.content.stats.get(short[0])?.label ?? short[0]}.`;
            }
            const outcomes =
              def.outcomes &&
              Object.fromEntries(
                Object.entries(def.outcomes)
                  .filter(([, amount]) => Number.isFinite(amount))
                  .map(([stat, n]) => [stat, n * this.modifierFor(actorId, 'actionOutcomes', category)]),
              );
            const label = variant?.label ?? (typeof def.label === 'function' ? def.label(ctx) : def.label);
            const note = typeof def.note === 'function' ? def.note(ctx) : def.note;
            out.push({
              def,
              ctx,
              option: {
                key: `${def.id}|${target?.id ?? ''}|${variant?.key ?? ''}`,
                actionId: def.id,
                label,
                category,
                ...(costs ? { costs } : {}),
                ...(outcomes ? { outcomes } : {}),
                description: variant?.description ?? def.description,
                minutes,
                ...(def.timeNote ? { timeNote: def.timeNote } : {}),
                ...(def.totalMinutes === undefined ? {} : { totalMinutes: def.totalMinutes }),
                ...(def.priority === undefined ? {} : { priority: def.priority }),
                ...(def.primary ? { primary: true } : {}),
                ...(note ? { note } : {}),
                enabled: available === true,
                reason: typeof available === 'string' ? available : undefined,
                target: target?.id,
                variant: variant?.key,
                data: variant?.data,
                listed: def.listed !== false && !def.auto,
                ...(def.auto ? { auto: true } : {}),
                input: def.input,
                offer: typeof def.offer === 'function' ? def.offer(ctx) : def.offer,
                ...(available === true && def.benefits ? { benefits: def.benefits(ctx) } : {}),
                ...(available === true && def.urgency ? urgencyOf(def.urgency(ctx)) : {}),
                ...((typeof def.interruptible === 'function' ? def.interruptible(ctx) : def.interruptible) ? { upTo: true as const } : {}),
              },
            });
          }
        } catch (err) {
          this.problem(`action ${def.id}`, (err as Error).message);
        }
      }
    }
    return out;
  }

  /** Everything `actorId` could do right now, including disabled options with their reasons. */
  /** What `actorId` can do now (disabled options with their reason). `filter.action`: only that action's options. */
  options(actorId: Id = this.world.playerId, filter: { action?: string } = {}): ActionOption[] {
    return this.build(actorId, filter.action).map((b) => b.option);
  }

  perform(key: string, actorId: Id = this.world.playerId, opts: PerformOptions = {}): PerformResult {
    if (this.pending) return { ok: false, reason: 'Busy.', minutes: 0, events: [] };
    const found = this.find(key, actorId, opts);
    if ('ok' in found) return found;
    return this.run(found.def, { ...found.ctx, input: found.input, invited: opts.invited, prepared: opts.prepared }, found.option);
  }

  /**
   * Like `perform`, but first awaits the action's `prepare` step (a model call, say). One at a time: while it
   * waits, `pending` is set and other actions are refused. The option is checked again after the wait.
   */
  async performAsync(key: string, actorId: Id = this.world.playerId, opts: PerformOptions = {}): Promise<PerformResult> {
    if (this.pending) return { ok: false, reason: 'Busy.', minutes: 0, events: [] };
    const first = this.find(key, actorId, opts);
    if ('ok' in first) return first;
    if (!first.def.prepare) return this.run(first.def, { ...first.ctx, input: first.input, invited: opts.invited }, first.option);
    const prepared = await this.prepare(key, actorId, opts);
    const again = this.find(key, actorId, opts);
    if ('ok' in again) return again;
    return this.run(again.def, { ...again.ctx, input: again.input, invited: opts.invited, prepared }, again.option);
  }

  /**
   * Only the `prepare` step of an action, if it has one: what it came to, to be done here or handed to whoever runs
   * the world. Nothing changes but `pending`.
   */
  async prepare(key: string, actorId: Id = this.world.playerId, opts: PerformOptions = {}): Promise<Json | undefined> {
    if (this.pending) return undefined;
    const it = this.find(key, actorId, opts);
    if ('ok' in it || !it.def.prepare) return undefined;
    this.pending = { actionId: it.def.id, key, label: it.option.label, actor: actorId, target: it.option.target };
    // prepare may not change the game: the RNG it draws from (if any) is put back afterwards.
    const rngBefore = this.rng.snapshot();
    try {
      return await it.def.prepare({ ...it.ctx, input: it.input, invited: opts.invited });
    } catch (err) {
      this.problem(`action ${it.def.id}.prepare`, (err as Error).message);
      return undefined;
    } finally {
      this.pending = null;
      this.rng.state = rngBefore;
    }
  }

  /**
   * Begin a timed activity without instantaneously advancing the world clock.
   * Used by live real-time modes (3D/2.5D/Hybrid/Multiplayer) so needs, energy, and progress tick continuously.
   */
  async beginTimedActivity(key: string, actorId: Id = this.world.playerId, opts: PerformOptions = {}): Promise<TimedActivityHandle | PerformResult> {
    if (this.pending) return { ok: false, reason: 'Busy.', minutes: 0, events: [] };
    const first = this.find(key, actorId, opts);
    if ('ok' in first) return first;
    if (first.def.prepare) {
      const prepared = await this.prepare(key, actorId, opts);
      const again = this.find(key, actorId, opts);
      if ('ok' in again) return again;
      return this.startTimedHandle(again.def, { ...again.ctx, input: again.input, invited: opts.invited, prepared }, again.option);
    }
    return this.startTimedHandle(first.def, { ...first.ctx, input: first.input, invited: opts.invited }, first.option);
  }

  /** `beginTimedActivity` for someone whose `prepare` step, if there is one, was run elsewhere. */
  begin(key: string, actorId: Id = this.world.playerId, opts: PerformOptions = {}): TimedActivityHandle | PerformResult {
    const found = this.find(key, actorId, opts);
    if ('ok' in found) return found;
    return this.startTimedHandle(found.def, { ...found.ctx, input: found.input, invited: opts.invited, prepared: opts.prepared }, found.option);
  }

  private startTimedHandle(def: ActionDef, ctx: ActionCtx, option: ActionOption): TimedActivityHandle {
    const from = this.log.length;
    const actorId = ctx.actor.id;
    const guard = (stage: string, fn: () => void) => {
      try {
        fn();
      } catch (err) {
        this.problem(`action ${def.id}.${stage}`, (err as Error).message);
      }
    };
    if (option.costs) {
      this.emit('stats.add', { who: actorId, deltas: Object.fromEntries(Object.entries(option.costs).map(([stat, n]) => [stat, -n])) });
    }
    guard('start', () => def.start?.(ctx));
    const startTime = this.world.time;
    const endsAt = startTime + option.minutes;
    let settled = false;
    if (option.minutes > 0) {
      this.emit('activity.set', { who: actorId, activity: { action: def.id, label: option.label, from: startTime, until: endsAt } });
    }
    const finalize = (interrupted?: string, cancelledOnly = false): PerformResult => {
      if (settled) return { ok: true, minutes: this.world.time - startTime, events: [] };
      settled = true;
      if (option.minutes > 0) {
        this.emit('activity.set', { who: actorId, activity: null, ...(interrupted ? { stopped: interrupted } : {}) });
      }
      if (!cancelledOnly) {
        guard('perform', () => def.perform(ctx));
        if (!interrupted && option.outcomes) this.addStats(actorId, option.outcomes);
      }
      return {
        ok: true,
        minutes: this.world.time - startTime,
        events: this.log.slice(from),
        ...(interrupted ? { interrupted } : {}),
      };
    };
    return {
      ok: true,
      actionId: def.id,
      key: option.key,
      label: option.label,
      minutes: option.minutes,
      stoppable: typeof def.interruptible === 'function' ? def.interruptible(ctx) : !!def.interruptible,
      startTime,
      endsAt,
      tick: (stepMinutes: number) => {
        if (settled || stepMinutes <= 0) return;
        guard('tick', () => def.tick?.(ctx, stepMinutes));
      },
      finish: (interrupted?: string) => finalize(interrupted, false),
      cancel: (reason = 'Cancelled') => finalize(reason, true),
    };
  }

  private find(
    key: string,
    actorId: Id,
    opts: PerformOptions,
  ): { def: ActionDef; ctx: ActionCtx; option: ActionOption; input?: string } | PerformResult {
    const fail = (reason?: string): PerformResult => ({ ok: false, reason, minutes: 0, events: [] });
    const actor = this.char(actorId);
    if (actor.activity) return fail(`Busy: ${actor.activity.label}`);
    // Only what was picked is worked out again, not everything one could do.
    const found = this.build(actorId, key.slice(0, Math.max(0, key.indexOf('|')))).find((b) => b.option.key === key);
    if (!found) return fail("That's no longer possible.");
    if (!found.option.enabled) return fail(found.option.reason);
    let input: string | undefined;
    if (found.def.input) {
      input = (opts.input ?? '').trim().slice(0, found.def.input.maxLength).trim();
      if (!input) return fail('Say something first.');
    }
    return { ...found, input };
  }

  private run(def: ActionDef, ctx: ActionCtx, option: ActionOption): PerformResult {
    const from = this.log.length;
    const actorId = ctx.actor.id;
    const guard = (stage: string, fn: () => void) => {
      try {
        fn();
      } catch (err) {
        this.problem(`action ${def.id}.${stage}`, (err as Error).message);
      }
    };
    if (option.costs)
      this.emit('stats.add', { who: actorId, deltas: Object.fromEntries(Object.entries(option.costs).map(([stat, n]) => [stat, -n])) });
    guard('start', () => def.start?.(ctx));
    let interrupted: string | undefined;
    const start = this.world.time;
    if (this.held && option.minutes > 0) {
      guard('tick', () => def.tick?.(ctx, option.minutes));
      this.held.minutes += option.minutes;
    } else if (option.minutes > 0) {
      const now = this.world.time;
      const stoppable = actorId === this.world.playerId && (typeof def.interruptible === 'function' ? def.interruptible(ctx) : !!def.interruptible);
      this.emit('activity.set', { who: actorId, activity: { action: def.id, label: option.label, from: now, until: now + option.minutes } });
      if (stoppable) this.stopping = { reason: null };
      try {
        this.advance(option.minutes, def.tick ? (step) => guard('tick', () => def.tick!(ctx, step)) : undefined);
      } finally {
        interrupted = this.stopping?.reason ?? undefined;
        this.stopping = null;
      }
      // `stopped` says why it ended early, for whoever shows the player what happened.
      this.emit('activity.set', { who: actorId, activity: null, ...(interrupted ? { stopped: interrupted } : {}) });
    }
    guard('perform', () => def.perform(ctx));
    if (!interrupted && option.outcomes) this.addStats(actorId, option.outcomes);
    const minutes = this.world.time - start;
    return { ok: true, minutes: interrupted ? minutes : option.minutes, events: this.log.slice(from), ...(interrupted ? { interrupted } : {}) };
  }

  // ---- time -----------------------------------------------------------------------------------

  /** Let time pass. Systems run on every TICK boundary crossed; `onStep` runs for each slice first. */
  advance(minutes: number, onStep?: (step: number) => void): void {
    let left = Math.max(0, Math.round(minutes));
    if (left === 0) return;
    if (this.held) {
      this.held.minutes += left;
      return;
    }
    while (left > 0) {
      // Something happened that the player would want to see (an interruptible wait).
      if (this.stopping?.reason) break;
      const t = this.world.time;
      const step = Math.min(left, TICK - (t % TICK));
      onStep?.(step);
      this.world.time = t + step;
      left -= step;
      if (this.world.time % TICK === 0) this.runSystems();
    }
    this.emit('time.advance', { to: this.world.time });
  }

  private runSystems(): void {
    const t = this.world.time;
    // Several players: first what happens to the world, then what happens to each of them.
    if (this.world.seats || this.world.away) {
      this.runDue(t, (sys) => sys.each !== 'player');
      for (const who of this.players()) this.as(who, () => this.runDue(t, (sys) => sys.each === 'player'));
    } else this.runDue(t);
  }

  private runDue(t: number, which?: (sys: SystemDef) => boolean): void {
    for (const sys of this.content.systems.all()) {
      if (which && !which(sys)) continue;
      const every = sys.every ?? TICK;
      const offset = sys.offset ?? 0;
      if ((((t - offset) % every) + every) % every !== 0) continue;
      try {
        sys.run(this);
      } catch (err) {
        this.problem(`system ${sys.id}`, (err as Error).message);
      }
    }
  }
}

export { relationOf };

/** Deep equality for plain JSON data, ignoring key order. */
function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return Number.isNaN(a) && Number.isNaN(b);
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    return a.length === bb.length && a.every((x, i) => sameJson(x, bb[i]));
  }
  const ka = Object.keys(a as object).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b as object).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => sameJson((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}
