export class ModError extends Error {
  constructor(
    readonly mod: string,
    message: string,
  ) {
    super(`[${mod}] ${message}`);
  }
}

export interface RegisterOptions {
  /** Replace a definition another mod registered. Recorded, so the mod list can show who overrides what. */
  override?: boolean;
}

interface Entry<T> {
  def: T;
  mod: string;
  overrides: string[];
}

/** A keyed set of definitions that remembers which mod registered each one. */
export class Registry<T extends { id: string }> {
  private readonly entries = new Map<string, Entry<T>>();

  /** `guard` sees the previous and new definition on override and patch (used to keep safety marks). */
  constructor(
    readonly kind: string,
    private readonly guard?: (prev: T | undefined, next: T) => T,
  ) {}

  add(def: T, mod: string, options: RegisterOptions = {}): T {
    if (!def.id) throw new ModError(mod, `${this.kind} without an id`);
    const prev = this.entries.get(def.id);
    if (prev && !options.override) {
      throw new ModError(mod, `${this.kind} "${def.id}" is already registered by "${prev.mod}" (pass { override: true } to replace it)`);
    }
    const final = this.guard ? this.guard(prev?.def, def) : def;
    this.entries.set(def.id, { def: final, mod, overrides: prev ? [...prev.overrides, prev.mod] : [] });
    return final;
  }

  /** Change a definition in place. The owner must already be loaded, so list it in `requires` or `loadAfter`. */
  patch(id: string, mod: string, fn: (def: T) => T | void): void {
    const entry = this.entries.get(id);
    if (!entry) throw new ModError(mod, `cannot patch ${this.kind} "${id}": not registered (is its mod in requires/loadAfter?)`);
    const next = fn(entry.def) ?? entry.def;
    entry.def = this.guard ? this.guard(entry.def, next) : next;
    entry.overrides.push(`${mod} (patch)`);
  }

  get(id: string): T | undefined {
    return this.entries.get(id)?.def;
  }

  require(id: string): T {
    const def = this.get(id);
    if (!def) throw new Error(`Unknown ${this.kind} "${id}"`);
    return def;
  }

  has(id: string): boolean {
    return this.entries.has(id);
  }

  ownerOf(id: string): string | undefined {
    return this.entries.get(id)?.mod;
  }

  all(): T[] {
    return [...this.entries.values()].map((e) => e.def);
  }

  /** Definitions registered by one mod. */
  byMod(mod: string): T[] {
    return [...this.entries.values()].filter((e) => e.mod === mod).map((e) => e.def);
  }

  get size(): number {
    return this.entries.size;
  }
}

/** A registry seen through one mod: `add` is attributed to that mod. */
export class ScopedRegistry<T extends { id: string }> {
  constructor(
    private readonly registry: Registry<T>,
    private readonly mod: string,
  ) {}

  add(def: T, options?: RegisterOptions): T {
    return this.registry.add(def, this.mod, options);
  }

  patch(id: string, fn: (def: T) => T | void): void {
    this.registry.patch(id, this.mod, fn);
  }

  get(id: string): T | undefined {
    return this.registry.get(id);
  }

  require(id: string): T {
    return this.registry.require(id);
  }

  has(id: string): boolean {
    return this.registry.has(id);
  }

  all(): T[] {
    return this.registry.all();
  }
}
