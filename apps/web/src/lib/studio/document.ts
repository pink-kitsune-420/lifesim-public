import { Registry, scalar, validId, type Definition, type Effect, type Values, type Patch, type Value } from './registry';

export type Snapshot = { version: 1; revision: number; values: Values };
export type Change = {
  phase: 'preview' | 'commit' | 'cancel' | 'undo' | 'redo' | 'sample' | 'registry';
  ids: string[];
  affects: Effect[];
  label: string;
};
type StateEdit = { restore: (undo: boolean) => void; size: number };
type Entry = { state?: StateEdit; before: Patch; after: Patch; label: string; bytes: number };
type Options = { maxEntries?: number; maxBytes?: number; measure?: (name: string) => () => void };
const stop = () => {};
const pick = (v: Patch, ids: string[]): Patch => Object.fromEntries(ids.map((id) => [id, v[id]]));
function merge(v: Values, patch: Patch) {
  const next = { ...v };
  for (const id of Object.keys(patch)) {
    if (!validId(id)) throw Error('Invalid property name');
    if (patch[id] === undefined) delete next[id];
    else next[id] = patch[id]!;
  }
  return next;
}
export function difference(a: Values, b: Values) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((id) => a[id] !== b[id]).sort();
}

export class StudioDocument {
  private past: Entry[] = [];
  private future: Entry[] = [];
  private bytes = 0;
  private committed: Values;
  private draft?: Values;
  private pendingLabel = '';
  private listeners = new Set<(change: Change) => void>();
  private unsubscribe: () => void;
  readonly original: Readonly<Values>;
  selection = new Set<string>();
  favorites = new Set<string>();
  recent: string[] = [];
  revision = 0;
  failures = 0;
  lastCommand = '';
  constructor(
    readonly registry: Registry,
    initial: Values = {},
    private options: Options = {},
    original = initial,
  ) {
    this.committed = this.load(initial);
    this.original = Object.freeze(this.load(original));
    this.unsubscribe = registry.subscribe(() => {
      this.cancel();
      this.retainHistory(registry, false);
      this.notify('registry', [], 'Controls changed');
    });
  }
  // Walk outwards from the displayed state in each direction. Skipping an
  // unavailable compound command also fences off older overlapping changes.
  private compatible(entries: Entry[], undo: boolean, previous: Registry, keepState: boolean) {
    let cursor = this.committed;
    const kept: Entry[] = [];
    const blocked = new Set<string>();
    let skipState = !keepState;
    for (let i = entries.length - 1; i >= 0; i--) {
      const entry = entries[i]!;
      const from = undo ? entry.after : entry.before;
      const to = undo ? entry.before : entry.after;
      const ids = Object.keys(to);
      const next = merge(cursor, to);
      const valid = (id: string, seen: Set<string>): boolean => {
        if (seen.has(id) || blocked.has(id)) return false;
        const a = previous.get(id),
          b = this.registry.get(id);
        if (!a || !b || a.owner !== b.owner || a.version !== b.version || a.type !== b.type) return false;
        seen.add(id);
        return (b.dependencies ?? []).every((dep) => valid(dep, new Set(seen)));
      };
      try {
        if (entry.state && skipState) throw Error();
        for (const id of ids) {
          if (cursor[id] !== from[id] || !valid(id, new Set())) throw Error();
          this.registry.check(id, from[id], (k) => cursor[k] ?? this.registry.get(k)?.default, true);
          this.registry.check(id, to[id], (k) => next[k] ?? this.registry.get(k)?.default, true);
        }
        kept.push(entry);
        cursor = next;
      } catch {
        ids.forEach((id) => blocked.add(id));
        if (entry.state) skipState = true;
      }
    }
    return kept.reverse();
  }
  private retainHistory(previous: Registry, keepState: boolean) {
    this.past = this.compatible(this.past, true, previous, keepState);
    this.future = this.compatible(this.future, false, previous, keepState);
    this.bytes = [...this.past, ...this.future].reduce((n, e) => n + e.bytes, 0);
    for (const set of [this.selection, this.favorites]) for (const id of set) if (!this.registry.get(id)) set.delete(id);
    this.recent = this.recent.filter((id) => this.registry.get(id));
  }
  /** Replace the definitions of this session, retaining compatible patches.
   * The previous document is retired. Call after resetting any transport. */
  rebind(registry: Registry, current: Values, original: Values) {
    this.cancel();
    const next = new StudioDocument(registry, current, this.options, original);
    next.past = this.past;
    next.future = this.future;
    next.revision = this.revision;
    next.failures = this.failures;
    next.lastCommand = this.lastCommand;
    next.selection = new Set(this.selection);
    next.favorites = new Set(this.favorites);
    next.recent = this.recent;
    // Opaque timeline setters can reference removed properties and options.
    const additive = this.registry.list().every((a) => {
      const b = registry.get(a.id);
      return (
        b &&
        a.owner === b.owner &&
        a.version === b.version &&
        a.type === b.type &&
        (!a.options || a.options.every((o) => b.options?.some((n) => n.id === o.id)))
      );
    });
    next.retainHistory(this.registry, additive);
    this.dispose();
    this.clear();
    return next;
  }
  private load(input: Values) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Invalid document');
    const values = { ...input };
    for (const [id, value] of Object.entries(values)) {
      if (!validId(id) || !scalar(value)) throw Error('Invalid document property');
      if (this.registry.get(id)) this.registry.check(id, value, (k) => values[k] ?? this.registry.get(k)?.default, true);
    }
    return Object.freeze(values);
  }
  dispose() {
    this.unsubscribe();
    this.listeners.clear();
  }
  subscribe(listener: (change: Change) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  get current(): Readonly<Values> {
    return this.draft ?? this.committed;
  }
  read(id: string) {
    return this.current[id] ?? this.registry.get(id)?.default;
  }
  get pending() {
    return this.draft ? this.pendingLabel : undefined;
  }
  get modified() {
    return difference(this.original, this.current).filter((id) => this.registry.get(id));
  }
  get history() {
    return {
      undo: this.past.length,
      redo: this.future.length,
      previous: this.past.at(-1)?.label,
      next: this.future.at(-1)?.label,
      bytes: this.bytes,
    };
  }
  get previewIds() {
    return difference(this.current, this.committed);
  }
  snapshot(): Snapshot {
    return { version: 1, revision: this.revision, values: { ...this.committed } };
  }
  clone() {
    return new StudioDocument(this.registry, this.committed, this.options, this.original);
  }
  serialize() {
    const snap = this.snapshot();
    for (const id of Object.keys(snap.values)) if (this.registry.get(id)?.serialize === false) delete snap.values[id];
    return JSON.stringify(snap, null, 2);
  }
  static parse(registry: Registry, text: string, options?: Options) {
    const data = JSON.parse(text);
    if (data?.version !== 1 || !data.values) throw Error('Unsupported document');
    return new StudioDocument(registry, data.values, options);
  }
  private notify(phase: Change['phase'], ids: string[], label: string) {
    const affects = [...new Set(ids.flatMap((id) => this.registry.get(id)?.affects ?? []))];
    for (const listener of this.listeners) listener({ phase, ids, affects, label });
  }
  begin(label: string) {
    if (this.draft) throw Error('Finish the current edit first');
    this.pendingLabel = label;
    this.draft = this.committed;
  }
  private validated(patch: Patch, restoring = false, inspecting = false) {
    const end = this.options.measure?.('validation') ?? stop;
    try {
      const next = merge(this.current, patch);
      const read = (k: string) => next[k] ?? this.registry.get(k)?.default;
      for (const id of Object.keys(patch))
        if (next[id] !== this.current[id] || !this.registry.get(id)) this.registry.check(id, patch[id], read, restoring);
      if (!restoring && !inspecting) this.registry.checkPatch?.((k) => this.read(k), read, Object.keys(patch));
      return Object.freeze(next);
    } finally {
      end();
    }
  }
  preview(patch: Patch) {
    if (!this.draft) throw Error('Begin an edit first');
    let next: Values;
    try {
      next = this.validated(patch);
    } catch (error) {
      this.failures++;
      this.cancel();
      throw error;
    }
    const ids = Object.keys(patch).filter((id) => this.draft![id] !== next[id]);
    if (!ids.length) return;
    this.draft = next;
    this.notify('preview', ids, this.pendingLabel);
  }
  cancel() {
    if (!this.draft) return;
    const ids = this.previewIds;
    this.draft = undefined;
    this.notify('cancel', ids, this.pendingLabel);
  }
  commit() {
    if (!this.draft) return;
    const next = this.draft;
    this.draft = undefined;
    this.accept(next, this.pendingLabel, true);
  }
  /** Group immutable editor state with an optional property patch. The setter
   * only assigns session-owned state. Neither value enters document exports. */
  editState<T>(label: string, before: T, after: T, assign: (value: T) => void, patch: Patch = {}) {
    if (this.draft) throw Error('Finish the current edit first');
    const next = this.validated(patch);
    const size = 2 * JSON.stringify([before, after]).length;
    const state = { size, restore: (undo: boolean) => assign(undo ? before : after) };
    state.restore(false);
    this.accept(next, label, false, true, state);
  }
  private accept(next: Values, label: string, fromPreview = false, record = true, state?: StateEdit) {
    const end = this.options.measure?.('mutation') ?? stop;
    const before = this.committed;
    const ids = difference(before, next);
    if (ids.length || state) {
      this.committed = next;
      this.revision++;
    }
    end();
    if (!ids.length && !fromPreview && !state) return;
    if (record && (ids.length || state)) {
      const finish = this.options.measure?.('history') ?? stop;
      for (const item of this.future) this.bytes -= item.bytes;
      this.future = [];
      const entry: Entry = { before: pick(before, ids), after: pick(next, ids), label, bytes: 0, state };
      entry.bytes = (state?.size ?? 0) + 2 * JSON.stringify(entry, (_, v) => (v === undefined ? null : v)).length;
      this.past.push(entry);
      this.bytes += entry.bytes;
      while (this.past.length && (this.past.length > (this.options.maxEntries ?? 200) || this.bytes > (this.options.maxBytes ?? 1048576)))
        this.bytes -= this.past.shift()!.bytes;
      this.lastCommand = label;
      this.recent = [...new Set([...ids, ...this.recent])].slice(0, 20);
      finish();
    }
    this.notify(record ? 'commit' : 'sample', ids, label);
  }
  set(id: string, value: Value) {
    this.setMany({ [id]: value }, this.registry.get(id)?.label ?? 'Change property');
  }
  setMany(patch: Patch, label = 'Change properties', record = true) {
    if (this.draft) {
      this.preview(patch);
      return;
    }
    let next: Values;
    try {
      next = this.validated(patch);
    } catch (error) {
      this.failures++;
      throw error;
    }
    this.accept(next, label, false, record);
  }
  private travel(undo: boolean) {
    this.cancel();
    const source = undo ? this.past : this.future;
    const entry = source.at(-1);
    if (!entry) return;
    const next = this.validated(undo ? entry.before : entry.after, true);
    entry.state?.restore(undo);
    source.pop();
    (undo ? this.future : this.past).push(entry);
    const ids = difference(this.committed, next);
    this.committed = next;
    this.revision++;
    this.lastCommand = (undo ? 'Undo ' : 'Redo ') + entry.label;
    this.notify(undo ? 'undo' : 'redo', ids, this.lastCommand);
  }
  undo() {
    this.travel(true);
  }
  redo() {
    this.travel(false);
  }
  clear() {
    this.past = [];
    this.future = [];
    this.bytes = 0;
  }
  reset(id: string) {
    const d = this.registry.get(id);
    this.setMany({ [id]: d?.reset === 'default' ? d.default : this.original[id] }, 'Reset ' + (d?.label ?? id));
  }
  resetCategory(category: string) {
    this.setMany(
      pick(
        this.original,
        this.registry.list('', { category }).map((d) => d.id),
      ),
      'Reset ' + category,
    );
  }
  resetAll(defaults = false) {
    this.setMany(
      Object.fromEntries(this.registry.list().map((d) => [d.id, defaults ? d.default : this.original[d.id]])),
      defaults ? 'Use defaults' : 'Restore original',
    );
  }
  restore(snapshot: Snapshot) {
    if (snapshot.version !== 1) throw Error('Unsupported snapshot');
    const next = this.load(snapshot.values);
    this.setMany(
      pick(
        next,
        this.registry.list().map((d) => d.id),
      ),
      'Restore snapshot',
    );
  }
  /** Resolve an inherited value only after the property has passed the
   * same portability checks as an explicitly edited value. */
  copy(ids = this.registry.list().map((d) => d.id), inherited?: (def: Readonly<Definition>) => Value | undefined) {
    const values: Values = {},
      versions: Record<string, number> = {},
      requires = new Set<string>();
    for (const id of ids) {
      const d = this.registry.get(id);
      if (!d || d.private || d.preset === false || d.serialize === false || d.level === 'developer') continue;
      const value = this.current[id] ?? inherited?.(d);
      if (value === undefined) continue;
      values[id] = value;
      versions[id] = d.version!;
      requires.add(d.owner);
    }
    return { format: 'lifesim.studio', version: 1, requires: [...requires].sort(), versions, values };
  }
  inspect(data: unknown) {
    const preset = data as ReturnType<StudioDocument['copy']>;
    if (
      preset?.format !== 'lifesim.studio' ||
      preset.version !== 1 ||
      !preset.values ||
      typeof preset.values !== 'object' ||
      Array.isArray(preset.values)
    )
      throw Error('Unsupported Studio preset');
    const values: Values = {},
      missing: string[] = [];
    for (const [id, raw] of Object.entries(preset.values)) {
      if (!validId(id) || !scalar(raw)) throw Error('Invalid preset property');
      const d = this.registry.get(id);
      if (!d || d.private || d.preset === false || d.serialize === false) {
        missing.push(id);
        continue;
      }
      const from = preset.versions?.[id] ?? 1;
      if (!Number.isSafeInteger(from) || from < 1 || from > d.version! || (from !== d.version && !d.migrate))
        throw Error('Unsupported property version for ' + id);
      values[id] = from === d.version ? raw : d.migrate!(raw, from);
    }
    this.validated(values, false, true);
    return { values, missing };
  }
  paste(data: unknown, ids?: string[]) {
    const { values, missing } = this.inspect(data);
    this.setMany(
      ids
        ? pick(
            values,
            ids.filter((id) => Object.hasOwn(values, id)),
          )
        : values,
      'Apply preset',
    );
    return missing;
  }
}
