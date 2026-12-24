import { builtinMod } from './builtins';
import type {
  ActionDef,
  ConditionDef,
  GateDef,
  SimModifierDef,
  WorldOptionDef,
  ArtDef,
  AvatarDef,
  BackdropDef,
  WordsDef,
  DerivedDef,
  EventDef,
  HookFn,
  ItemDef,
  ScenarioDef,
  StatDef,
  SystemDef,
  TextDef,
  TraitDef,
} from './defs';
import { resolveMods, type MigrationStep, type ModDefinition, type ModProblem, type Resolution, type ResolveOptions } from './mods';
import { ModError, Registry, ScopedRegistry, type RegisterOptions } from './registry';
import type { HubSectionDef, LookDef, PanelDef } from './ui';
import { keepRomantic } from './safety';
import { resolveSettings, validateSettingDefs, type SettingDef, type SettingValue } from './settings';

export interface LoadedMod {
  id: string;
  name: string;
  version: string;
  migrations: MigrationStep[];
  description?: string;
  requires: Record<string, string>;
  /** The manifest's tags ('setting' marks a world a player can pick). */
  tags: string[];
  autoEnabled: boolean;
}

interface Hook {
  mod: string;
  fn: HookFn;
}

/** Everything the loaded mods registered. Built once per mod list; a Game runs against it. */
export class Content {
  readonly stats = new Registry<StatDef>('stat', keepRomantic);
  readonly items = new Registry<ItemDef>('item');
  readonly conditions = new Registry<ConditionDef>('condition');
  readonly traits = new Registry<TraitDef>('trait');
  readonly texts = new Registry<TextDef>('text');
  readonly derived = new Registry<DerivedDef>('derived stat');
  readonly events = new Registry<EventDef>('event type');
  readonly actions = new Registry<ActionDef>('action', keepRomantic);
  readonly systems = new Registry<SystemDef>('system');
  readonly scenarios = new Registry<ScenarioDef>('scenario');
  readonly panels = new Registry<PanelDef>('panel');
  readonly gates = new Registry<GateDef>('gate');
  /** Live, computed effects on people (see SimModifierDef). */
  readonly modifiers = new Registry<SimModifierDef>('modifier');
  readonly worldOptions = new Registry<WorldOptionDef>('world option');
  readonly avatars = new Registry<AvatarDef>('avatar');
  readonly backdrops = new Registry<BackdropDef>('backdrop');
  /** Pictures mods make ahead of time (T-1501). */
  readonly art = new Registry<ArtDef>('art');
  /** Words players use for things labels say differently ("hungry" means eat, cook...), for searching (T-1404). */
  readonly words = new Registry<WordsDef>('words');
  /** How the pause screen looks in this setting (T-1406). */
  readonly looks = new Registry<LookDef>('look');
  /** Custom or augmented Life Hub destinations registered by mods. */
  readonly hubSections = new Registry<HubSectionDef>('hub section');
  readonly hooks = new Map<string, Hook[]>();
  /** World flags that belong to whoever is playing, rather than to the world (see seats.ts). */
  readonly personal = new Set<string>();
  private readonly custom = new Map<string, { registry: Registry<any>; owner: string }>();
  readonly mods: LoadedMod[] = [];
  readonly problems: ModProblem[] = [];
  private readonly settingValues = new Map<string, Record<string, SettingValue>>();
  private readonly settingDefinitions = new Map<string, SettingDef[]>();

  /** A mod's resolved settings (defaults plus the player's valid values). */
  settings(modId: string): Record<string, SettingValue> {
    return { ...(this.settingValues.get(modId) ?? {}) };
  }

  settingDefs(modId: string): SettingDef[] {
    return this.settingDefinitions.get(modId) ?? [];
  }

  /** @internal */
  setSettings(modId: string, defs: SettingDef[], values: Record<string, SettingValue>): void {
    this.settingDefinitions.set(modId, defs);
    this.settingValues.set(modId, values);
  }

  isLoaded(id: string): boolean {
    return id === 'engine' || this.mods.some((m) => m.id === id);
  }

  customRegistry<T extends { id: string }>(name: string): Registry<T> | undefined {
    return this.custom.get(name)?.registry;
  }

  /** @internal */
  defineCustom<T extends { id: string }>(name: string, mod: string): Registry<T> {
    const prev = this.custom.get(name);
    if (prev) throw new ModError(mod, `registry "${name}" is already defined by "${prev.owner}"`);
    const registry = new Registry<T>(name);
    this.custom.set(name, { registry, owner: mod });
    return registry;
  }

  /** @internal */
  addHook(type: string, mod: string, fn: HookFn): void {
    const list = this.hooks.get(type) ?? [];
    list.push({ mod, fn });
    this.hooks.set(type, list);
  }
}

/** What a mod's `setup` gets. Every registration is attributed to that mod. */
export interface ModApi {
  readonly modId: string;
  readonly content: Content;
  stat(def: StatDef, options?: RegisterOptions): void;
  item(def: ItemDef, options?: RegisterOptions): void;
  condition(def: ConditionDef, options?: RegisterOptions): void;
  trait(def: TraitDef, options?: RegisterOptions): void;
  /** Text variants picked at random when shown. Placeholders: {name} {Name} {they} {them} {their} {They} {s} {is}... */
  text(id: string, variants: string[], options?: RegisterOptions): void;
  derived(def: DerivedDef, options?: RegisterOptions): void;
  event<T>(def: EventDef<T>, options?: RegisterOptions): void;
  action(def: ActionDef, options?: RegisterOptions): void;
  system(def: SystemDef, options?: RegisterOptions): void;
  scenario(def: ScenarioDef, options?: RegisterOptions): void;
  /** Fill a UI slot (SLOTS.you, SLOTS.person, ...) with a read-only panel. */
  panel(def: PanelDef, options?: RegisterOptions): void;
  /** Disable options from any mod, with a reason (see GateDef). */
  gate(def: GateDef, options?: RegisterOptions): void;
  /** A live effect computed from the world: mood, stat gain/drain multipliers, action time, impressions. */
  modifier(def: SimModifierDef, options?: RegisterOptions): void;
  /** A choice made when a world is created (T-701); read it with `game.option(id)`. */
  worldOption(def: WorldOptionDef, options?: RegisterOptions): void;
  /**
   * Name the world flags that are the player's own: their phone, the talk they are in. With several players each has
   * their own; every other flag is shared by all.
   */
  personal(...flags: string[]): void;
  /** A picture source for characters (T-703); the UI falls back to initials. */
  avatar(def: AvatarDef, options?: RegisterOptions): void;
  /** A picture for each place (T-806). */
  backdrop(def: BackdropDef, options?: RegisterOptions): void;
  /** The pictures this mod makes, for a generator, a Pictures page and a background queue (T-1501). */
  art(def: ArtDef, options?: RegisterOptions): void;
  /** What a word typed in a search may mean (T-1404): `words('hungry', ['eat', 'cook', 'meal'])`. Adds to earlier ones. */
  words(word: string, means: string[]): void;
  /** The pause screen's look and names in this setting (T-1406): a phone, a satchel. */
  look(def: LookDef, options?: RegisterOptions): void;
  /** Register a custom Life Hub section or add search keywords/summary to an existing section. */
  hubSection(def: HubSectionDef): void;
  /** React after an event is applied. '*' hears everything. Emitting from a hook is allowed (depth-limited). */
  on(type: string, fn: HookFn): void;
  /** Create a registry other mods can add to (the work mod defines 'jobs', the city adds jobs to it). */
  defineRegistry<T extends { id: string }>(name: string): ScopedRegistry<T>;
  /** Use a registry another mod defined. That mod must be in `requires`, so it is loaded first. */
  registry<T extends { id: string }>(name: string): ScopedRegistry<T>;
  /**
   * Change a definition another mod registered (wrap an action's perform, tweak an item...).
   * The owning mod must load first: list it in `requires`, `optional` or `loadAfter`.
   */
  patch<K extends PatchKind>(kind: K, id: string, fn: (def: PatchTypes[K]) => PatchTypes[K] | void): void;
  isLoaded(modId: string): boolean;
  /** This mod's setting (declared in its manifest), already checked. Throws for an undeclared id. */
  setting<T extends SettingValue = SettingValue>(id: string): T;
}

export interface PatchTypes {
  stat: StatDef;
  item: ItemDef;
  condition: ConditionDef;
  trait: TraitDef;
  text: TextDef;
  derived: DerivedDef;
  action: ActionDef;
  system: SystemDef;
  scenario: ScenarioDef;
  panel: PanelDef;
}
export type PatchKind = keyof PatchTypes;

function registryFor(content: Content, kind: PatchKind): Registry<any> {
  const map: Record<PatchKind, Registry<any>> = {
    stat: content.stats,
    item: content.items,
    condition: content.conditions,
    trait: content.traits,
    text: content.texts,
    derived: content.derived,
    action: content.actions,
    system: content.systems,
    scenario: content.scenarios,
    panel: content.panels,
  };
  return map[kind];
}

function makeApi(content: Content, modId: string): ModApi {
  return {
    modId,
    content,
    stat: (def, o) => void content.stats.add(def, modId, o),
    item: (def, o) => void content.items.add(def, modId, o),
    condition: (def, o) => void content.conditions.add(def, modId, o),
    trait: (def, o) => void content.traits.add(def, modId, o),
    text: (id, variants, o) => void content.texts.add({ id, variants }, modId, o),
    derived: (def, o) => void content.derived.add(def, modId, o),
    event: (def, o) => void content.events.add(def as EventDef, modId, o),
    action: (def, o) => {
      validateAction(def, modId);
      content.actions.add(def, modId, o);
    },
    system: (def, o) => void content.systems.add(def, modId, o),
    scenario: (def, o) => void content.scenarios.add(def, modId, o),
    panel: (def, o) => void content.panels.add(def, modId, o),
    gate: (def, o) => void content.gates.add(def, modId, o),
    modifier: (def, o) => void content.modifiers.add(def, modId, o),
    worldOption: (def, o) => void content.worldOptions.add(def, modId, o),
    personal: (...flags) => flags.forEach((f) => content.personal.add(f)),
    avatar: (def, o) => void content.avatars.add(def, modId, o),
    backdrop: (def, o) => void content.backdrops.add(def, modId, o),
    art: (def, o) => void content.art.add(def, modId, o),
    words: (word, means) => {
      const id = word.toLowerCase();
      const had = content.words.get(id);
      content.words.add({ id, means: [...(had?.means ?? []), ...means] }, modId, had ? { override: true } : undefined);
    },
    look: (def, o) => void content.looks.add(def, modId, o),
    hubSection: (def) => {
      const prev = content.hubSections.get(def.id);
      if (!prev) {
        content.hubSections.add(def, modId);
        return;
      }
      content.hubSections.add(
        {
          ...prev,
          ...def,
          keywords: [...new Set([...(prev.keywords ?? []), ...(def.keywords ?? [])])],
        },
        modId,
        { override: true },
      );
    },
    on: (type, fn) => content.addHook(type, modId, fn),
    defineRegistry: <T extends { id: string }>(name: string) => new ScopedRegistry<T>(content.defineCustom<T>(name, modId), modId),
    registry: <T extends { id: string }>(name: string) => {
      const registry = content.customRegistry<T>(name);
      if (!registry) throw new ModError(modId, `registry "${name}" does not exist (is the mod that defines it in requires?)`);
      return new ScopedRegistry<T>(registry, modId);
    },
    patch: (kind, id, fn) => registryFor(content, kind).patch(id, modId, fn as (def: any) => any),
    isLoaded: (id) => content.isLoaded(id),
    setting: <T extends SettingValue>(id: string) => {
      const values = content.settings(modId);
      if (!(id in values)) throw new ModError(modId, `setting "${id}" is not declared in the mod's settings`);
      return values[id] as T;
    },
  };
}

function validateAction(def: ActionDef, mod: string): void {
  if (!def.id.includes('.')) throw new ModError(mod, `action id "${def.id}" should be namespaced, e.g. "${mod}.${def.id}"`);
  if (typeof def.perform !== 'function') throw new ModError(mod, `action "${def.id}" has no perform()`);
}

export interface LoadResult {
  content: Content;
  resolution: Resolution;
}

/**
 * Resolve the mod list and run each mod's setup in dependency order. A mod whose setup throws is
 * reported and every mod that requires it is skipped; nothing here throws.
 */
export function loadMods(available: ModDefinition[], wanted: string[], options?: ResolveOptions): LoadResult {
  const resolution = resolveMods(available, wanted, options);
  const content = new Content();
  content.problems.push(...resolution.problems);
  builtinMod.setup(makeApi(content, 'engine'));

  const failed = new Set<string>();
  for (const mod of resolution.order) {
    const brokenDep = Object.keys(mod.requires ?? {}).find((d) => failed.has(d));
    if (brokenDep) {
      failed.add(mod.id);
      content.problems.push({
        mod: mod.id,
        kind: 'disabled-dependency',
        severity: 'error',
        message: `${mod.name} skipped: "${brokenDep}" failed to set up.`,
      });
      continue;
    }
    try {
      const defs = mod.settings ?? [];
      validateSettingDefs(defs);
      const { values, problems } = resolveSettings(defs, options?.settings?.[mod.id]);
      for (const message of problems)
        content.problems.push({ mod: mod.id, kind: 'bad-setting', severity: 'warning', message: `${mod.name}: ${message}` });
      content.setSettings(mod.id, defs, values);
      mod.setup(makeApi(content, mod.id));
      content.mods.push({
        id: mod.id,
        name: mod.name,
        version: mod.version,
        migrations: [...(mod.migrations ?? [])],
        description: mod.description,
        requires: { ...(mod.requires ?? {}) },
        tags: [...(mod.tags ?? [])],
        autoEnabled: resolution.autoEnabled.includes(mod.id),
      });
    } catch (err) {
      failed.add(mod.id);
      content.problems.push({
        mod: mod.id,
        kind: 'setup-failed',
        severity: 'error',
        message: `${mod.name} failed to set up: ${(err as Error).message}`,
      });
    }
  }
  return { content, resolution };
}
