// The life of a hosted world: one game, run here for everyone who joins, and kept in one file. The server around it
// moves messages and knows who is connected; this knows who they are in the world.
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  applyCharacterBodyHairSpec,
  applyStartingIdentityAndHealth,
  modsForSetting,
  settingScenarios,
  settingsIn,
} from '@lifesim/bundled';
import { WorldHost, loadMods, type Batch, type Change, type Deed, type DeedResult, type Id, type PlayerSpec, type SaveFile } from '@lifesim/engine';

export interface LifeOptions {
  /** A setting (`city`, `town`, `aldermere`, `wrenfield`) or one of its scenarios. */
  world?: string;
  /** Where it is kept. Without this it lasts as long as the server does. */
  file?: string;
  seed?: number;
  /** World options, as chosen when a life is begun. */
  options?: Record<string, never>;
}
interface Resident {
  id: Id;
  /** Hash of the secret their own browser keeps, which is how they are known when they come back. */
  key: string;
}
interface LifeFile {
  format: 'lifesim-world';
  id: string;
  scenario: string;
  players: Resident[];
  save: SaveFile | null;
}

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
/** How much of what happened a newcomer is told: enough for the last few days' lines. */
const TOLD = 600;
/** Fold the log away beyond this. */
const LONG = 30_000;

export class Life {
  readonly content;
  readonly scenario: string;
  readonly setting: string;
  private host: WorldHost | null = null;
  private readonly players: Resident[] = [];
  private readonly id: string = randomUUID();
  private readonly file: string | null;
  private saved = '';

  constructor(private readonly opts: LifeOptions = {}) {
    this.file = opts.file ? path.resolve(opts.file) : null;
    const kept = this.read();
    const wanted = kept?.scenario ?? opts.world ?? 'city';
    const settings = settingsIn(BUNDLED_MODS).map((m) => m.id);
    const setting = settings.find((s) => wanted === s || wanted.startsWith(`${s}.`));
    if (!setting) throw new Error(`There is no world "${wanted}". There is: ${settings.join(', ')}.`);
    this.setting = setting;
    this.content = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS)).content;
    const scenarios = settingScenarios(this.content, setting);
    const scenario = wanted === setting ? scenarios.find((s) => s.id.startsWith(`${setting}.`)) : scenarios.find((s) => s.id === wanted);
    if (!scenario) throw new Error(`There is no way to begin "${wanted}". There is: ${scenarios.map((s) => s.id).join(', ')}.`);
    this.scenario = scenario.id;
    if (!kept) return;
    this.id = kept.id;
    this.players.push(...kept.players);
    if (kept.save) this.host = WorldHost.load(this.content, kept.save);
  }

  /** What to tell people before they join. */
  info() {
    return {
      id: this.id,
      setting: this.setting,
      scenario: this.scenario,
      label: this.content.scenarios.get(this.scenario)?.label ?? this.scenario,
      mods: this.content.mods.map((m) => ({ id: m.id, version: m.version })),
      players: this.players.length,
    };
  }
  /** The world's clock, or null before anyone has begun a life in it. */
  get time(): number | null {
    return this.host?.game.world.time ?? null;
  }
  get weather(): string {
    return (this.host?.game.world.flags.weather as { id?: string } | undefined)?.id ?? 'clear';
  }
  nameOf(who: Id): string {
    return this.host?.game.world.characters[who]?.name ?? who;
  }

  /** Who `token` belongs to. */
  known(token: unknown): Id | null {
    if (typeof token !== 'string' || !token) return null;
    const given = Buffer.from(hash(token));
    return this.players.find((p) => timingSafeEqual(Buffer.from(p.key), given))?.id ?? null;
  }
  /** Someone new begins a life here. Throws with the reason when they can't. */
  begin(player: PlayerSpec): { who: Id; token: string } {
    if (!player || typeof player !== 'object' || typeof player.name !== 'string' || !player.name.trim())
      throw new Error('Your character needs a name.');
    if (typeof player.age !== 'number' || !(player.age >= 18)) throw new Error('Characters are 18 or older.');
    const spec = { ...player, name: player.name.trim().slice(0, 40) };
    let who: Id;
    if (this.host) who = this.host.join(spec);
    else {
      const { seed, options } = this.opts;
      this.host = WorldHost.begin(this.content, this.scenario, spec, { seed, options });
      who = this.host.game.world.playerId;
    }
    const { game } = this.host;
    // They come here together, so they know who is who.
    for (const { id } of this.players)
      for (const [from, to] of [
        [who, id],
        [id, who],
      ])
        game.setRelFlag(from!, to!, 'knowsName', true);
    game.as(who, () => {
      if (spec.identityAnatomy || spec.startingConditions?.length) applyStartingIdentityAndHealth(game, who, spec);
      applyCharacterBodyHairSpec(game, who, spec);
    });
    const token = randomBytes(24).toString('hex');
    this.players.push({ id: who, key: hash(token) });
    this.keep();
    return { who, token };
  }

  enter(who: Id): void {
    this.host?.enter(who);
  }
  leave(who: Id): void {
    this.host?.leave(who);
    this.keep();
  }
  /** The world as it is, for someone's own copy. Ask for `take()` first, so that nothing is told twice. */
  state(): SaveFile {
    return this.host!.game.save(TOLD);
  }
  act(who: Id, deed: Deed): DeedResult {
    if (!this.host || typeof deed?.key !== 'string') return { ok: false, reason: 'Nothing to do.' };
    return this.host.act(who, deed);
  }
  change(who: Id, change: Change): boolean {
    return !!this.host && this.host.change(who, change);
  }
  stop(who: Id): void {
    this.host?.stop(who);
  }
  busy(who: Id): { label: string; until: number } | null {
    const a = this.host?.game.world.characters[who]?.activity;
    return a ? { label: a.label, until: a.until } : null;
  }
  /** Let the clock run on to `time`. */
  runTo(time: number): void {
    const { host } = this;
    if (host && time > host.game.world.time) host.advance(time - host.game.world.time);
  }
  take(): Batch[] {
    return this.host?.take() ?? [];
  }

  private read(): LifeFile | null {
    if (!this.file || !existsSync(this.file)) return null;
    const kept = JSON.parse(readFileSync(this.file, 'utf8')) as LifeFile;
    if (kept.format !== 'lifesim-world') throw new Error(`${this.file} is not a LifeSim world.`);
    return kept;
  }
  /** Write it down: beside the old file first, so a crash halfway never loses the world. */
  keep(): void {
    const { file, host } = this;
    if (!file || !host) return;
    const { game } = host;
    // Nothing has happened since last time.
    const at = `${game.log.at(-1)?.seq}:${this.players.length}`;
    if (at === this.saved) return;
    if (game.log.length > LONG) game.compact();
    const kept: LifeFile = { format: 'lifesim-world', id: this.id, scenario: this.scenario, players: this.players, save: game.save() };
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(`${file}.new`, JSON.stringify(kept), { mode: 0o600 });
    if (existsSync(file)) renameSync(file, `${file}.before`);
    renameSync(`${file}.new`, file);
    this.saved = at;
  }
}
