import { satisfies } from './semver';
import type { Content, ModApi } from './content';
import type { World } from './types';
import type { SettingDef, SettingsStore } from './settings';

export interface ModManifest {
  /** Stable id, used in `requires` and in saves. Lowercase, dashes. */
  id: string;
  name: string;
  /** Semver. */
  version: string;
  description?: string;
  author?: string;
  /** Mods that must be loaded first, with a semver range: { "core-life": "^0.1.0" }. */
  requires?: Record<string, string>;
  /** Loaded first when present; never required. Check `api.isLoaded(id)` before using them. */
  optional?: Record<string, string>;
  /** Cannot be loaded together with these. */
  conflicts?: string[];
  /** Load after these if they are present (pure ordering, no dependency). */
  loadAfter?: string[];
  tags?: string[];
  /** Typed settings the player can change (Game tab). Read them in setup with `api.setting(id)`. */
  settings?: SettingDef[];
  /**
   * Steps that bring a save's data up to this version. A step runs when the save's version of this mod is older
   * than `to` and `to` is at most the installed version, in version order. A bump that doesn't change saved data
   * needs no step.
   */
  migrations?: MigrationStep[];
}

export interface MigrationStep {
  /** The version this step brings the data to. */
  to: string;
  /** One line for the player: what changed. */
  describe: string;
  /** Change the world in place. Throwing stops the load; the save is left untouched. */
  run(world: World, ctx: { from: string; content: Content }): void;
}

export interface ModDefinition extends ModManifest {
  setup(api: ModApi): void;
}

export type ModProblemKind =
  'unknown' | 'duplicate' | 'missing-dependency' | 'disabled-dependency' | 'version-mismatch' | 'conflict' | 'cycle' | 'setup-failed' | 'bad-setting';

export interface ModProblem {
  mod: string;
  kind: ModProblemKind;
  severity: 'error' | 'warning';
  message: string;
}

export interface Resolution {
  /** Mods to load, dependencies first. */
  order: ModDefinition[];
  /** Mods pulled in because something enabled needs them. */
  autoEnabled: string[];
  /** Enabled mods that cannot load, with the reason. */
  blocked: Record<string, string>;
  problems: ModProblem[];
}

export interface ResolveOptions {
  /** Turn on installed dependencies of enabled mods. Default true. */
  autoEnableDependencies?: boolean;
  /** The player's stored mod settings; checked before any mod sees them. */
  settings?: SettingsStore;
}

/**
 * Decide which mods load and in what order. Never throws: anything that cannot load is reported in
 * `problems` and left out, together with every mod that depends on it.
 */
export function resolveMods(available: ModDefinition[], wanted: string[], options: ResolveOptions = {}): Resolution {
  const problems: ModProblem[] = [];
  const byId = new Map<string, ModDefinition>();
  for (const mod of available) {
    if (byId.has(mod.id)) {
      problems.push({
        mod: mod.id,
        kind: 'duplicate',
        severity: 'error',
        message: `Two installed mods use the id "${mod.id}"; the first one is used.`,
      });
    } else {
      byId.set(mod.id, mod);
    }
  }

  const enabled: string[] = [];
  const isEnabled = new Set<string>();
  for (const id of wanted) {
    if (isEnabled.has(id)) continue;
    if (!byId.has(id)) {
      problems.push({ mod: id, kind: 'unknown', severity: 'error', message: `Mod "${id}" is not installed.` });
      continue;
    }
    enabled.push(id);
    isEnabled.add(id);
  }

  const autoEnabled: string[] = [];
  if (options.autoEnableDependencies ?? true) {
    for (let i = 0; i < enabled.length; i++) {
      const mod = byId.get(enabled[i]!)!;
      for (const dep of Object.keys(mod.requires ?? {})) {
        if (!isEnabled.has(dep) && byId.has(dep)) {
          enabled.push(dep);
          isEnabled.add(dep);
          autoEnabled.push(dep);
        }
      }
    }
  }

  const blocked: Record<string, string> = {};
  const block = (problem: ModProblem) => {
    blocked[problem.mod] = problem.message;
    problems.push(problem);
  };

  // Fixpoint: blocking one mod can block the mods that need it.
  let changed = true;
  while (changed) {
    changed = false;
    for (const id of enabled) {
      if (blocked[id]) continue;
      const mod = byId.get(id)!;
      const problem = checkMod(mod, byId, isEnabled, blocked);
      if (problem) {
        block(problem);
        changed = true;
      }
    }
  }

  for (const id of enabled) {
    if (blocked[id]) continue;
    const mod = byId.get(id)!;
    for (const [dep, range] of Object.entries(mod.optional ?? {})) {
      const other = byId.get(dep);
      if (other && isEnabled.has(dep) && !blocked[dep] && !satisfies(other.version, range)) {
        problems.push({
          mod: id,
          kind: 'version-mismatch',
          severity: 'warning',
          message: `${mod.name} works with ${other.name} ${range}, but ${other.version} is installed; that integration may misbehave.`,
        });
      }
    }
  }

  // Topological order. Among mods that are ready, keep the order the player enabled them in.
  const active = enabled.filter((id) => !blocked[id]);
  const rank = new Map(active.map((id, i) => [id, i]));
  const before = new Map<string, Set<string>>();
  for (const id of active) {
    const mod = byId.get(id)!;
    const deps = [...Object.keys(mod.requires ?? {}), ...Object.keys(mod.optional ?? {}), ...(mod.loadAfter ?? [])];
    before.set(id, new Set(deps.filter((d) => rank.has(d) && d !== id)));
  }
  const order: ModDefinition[] = [];
  const done = new Set<string>();
  while (done.size < active.length) {
    const ready = active.filter((id) => !done.has(id) && [...before.get(id)!].every((d) => done.has(d)));
    if (ready.length === 0) break;
    ready.sort((a, b) => rank.get(a)! - rank.get(b)!);
    const next = ready[0]!;
    done.add(next);
    order.push(byId.get(next)!);
  }
  for (const id of active) {
    if (!done.has(id)) {
      const waits = [...before.get(id)!].filter((d) => !done.has(d));
      block({
        mod: id,
        kind: 'cycle',
        severity: 'error',
        message: `${byId.get(id)!.name} is part of a dependency loop (waits on ${waits.join(', ')}).`,
      });
    }
  }

  return { order, autoEnabled, blocked, problems };
}

function checkMod(mod: ModDefinition, byId: Map<string, ModDefinition>, isEnabled: Set<string>, blocked: Record<string, string>): ModProblem | null {
  for (const [dep, range] of Object.entries(mod.requires ?? {})) {
    const other = byId.get(dep);
    if (!other) {
      return {
        mod: mod.id,
        kind: 'missing-dependency',
        severity: 'error',
        message: `${mod.name} needs "${dep}" (${range}), which is not installed.`,
      };
    }
    if (!isEnabled.has(dep)) {
      return { mod: mod.id, kind: 'missing-dependency', severity: 'error', message: `${mod.name} needs ${other.name}, which is turned off.` };
    }
    if (blocked[dep]) {
      return { mod: mod.id, kind: 'disabled-dependency', severity: 'error', message: `${mod.name} needs ${other.name}, which can't load.` };
    }
    if (!satisfies(other.version, range)) {
      return {
        mod: mod.id,
        kind: 'version-mismatch',
        severity: 'error',
        message: `${mod.name} needs ${other.name} ${range}, but ${other.version} is installed.`,
      };
    }
  }
  for (const other of mod.conflicts ?? []) {
    if (isEnabled.has(other) && !blocked[other]) {
      return {
        mod: mod.id,
        kind: 'conflict',
        severity: 'error',
        message: `${mod.name} can't be used together with ${byId.get(other)?.name ?? other}.`,
      };
    }
  }
  return null;
}
