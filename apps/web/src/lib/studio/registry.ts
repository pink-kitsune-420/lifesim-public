/** Portable Studio API. No framework, renderer, game state or host clock. */
export type Value = string | number | boolean;
export type Values = Record<string, Value>;
export type Patch = Record<string, Value | undefined>;
export const effects = ['ui', 'material', 'transform', 'morph', 'skeleton', 'regional', 'physics', 'attachment', 'structural'] as const;
export type Effect = (typeof effects)[number];
export interface Definition {
  id: string;
  owner: string;
  version?: number;
  label: string;
  category: string;
  subcategory?: string;
  region?: string;
  description?: string;
  help?: string;
  keywords?: readonly string[];
  localeKey?: string;
  control?: 'slider' | 'number' | 'toggle' | 'radio' | 'select' | 'color' | 'text' | 'vector' | 'pair' | 'preset' | 'custom';
  type: 'number' | 'string' | 'boolean';
  default: Value;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: readonly { id: string; label: string }[];
  level?: 'basic' | 'advanced' | 'developer';
  dependencies?: readonly string[];
  available?: (read: Reader) => string | undefined;
  validate?: (value: Value, read: Reader) => string | undefined;
  migrate?: (value: Value, from: number) => Value;
  camera?: string;
  mirror?: string;
  /** Expose a worn/removed choice to direct clothing tools. */
  garment?: 'fabric' | 'rigid';
  animatable?: boolean;
  interpolation?: 'linear' | 'step';
  preset?: boolean;
  serialize?: boolean;
  private?: boolean;
  preview?: 'deform' | 'live' | 'deferred';
  affects?: readonly Effect[];
  reset?: 'original' | 'default';
  renderer?: string;
}
export type Reader = (id: string) => Value | undefined;
export const validId = (id: string) => /^[a-zA-Z0-9_-]+(?:[.:][a-zA-Z0-9_-]+)+$/.test(id) && id.length <= 200;
export const scalar = (v: unknown): v is Value =>
  typeof v === 'boolean' || (typeof v === 'string' && v.length <= 8192) || (typeof v === 'number' && Number.isFinite(v));

function checkValue(d: Definition, v: unknown) {
  if (
    !scalar(v) ||
    typeof v !== d.type ||
    (typeof v === 'number' && (v < (d.min ?? -Infinity) || v > (d.max ?? Infinity))) ||
    (d.options && !d.options.some((o) => o.id === v))
  )
    throw Error('Invalid value for ' + d.label);
}
export class Registry {
  constructor(readonly checkPatch?: (before: Reader, after: Reader, ids: readonly string[]) => void) {}
  readonly version = 1;
  private entries = new Map<string, Readonly<Definition>>();
  private index = new Map<string, string>();
  private listeners = new Set<() => void>();
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }
  get(id: string) {
    return this.entries.get(id);
  }
  register(...defs: Definition[]) {
    const group = new Map<string, Readonly<Definition>>();
    for (const input of defs) {
      const d = { version: 1, level: 'basic' as const, ...input };
      if (this.entries.has(d.id) || group.has(d.id)) throw Error('Duplicate property ' + d.id);
      if (
        !validId(d.id) ||
        !['basic', 'advanced', 'developer'].includes(d.level) ||
        (d.control !== undefined &&
          !['slider', 'number', 'toggle', 'radio', 'select', 'color', 'text', 'vector', 'pair', 'preset', 'custom'].includes(d.control)) ||
        (d.control === 'slider' && (d.min === undefined || d.max === undefined || d.min === d.max)) ||
        (d.options && d.type !== 'string') ||
        !d.owner ||
        !(d.id.startsWith(d.owner + '.') || d.id.startsWith(d.owner + ':')) ||
        !d.label?.trim() ||
        !d.category?.trim() ||
        !Number.isSafeInteger(d.version) ||
        d.version < 1 ||
        [d.min, d.max, d.step].some((x) => x !== undefined && !Number.isFinite(x)) ||
        (d.step ?? 1) <= 0 ||
        (d.min ?? -Infinity) > (d.max ?? Infinity) ||
        (d.type !== 'number' && [d.min, d.max, d.step].some((x) => x !== undefined)) ||
        (d.options &&
          (!d.options.length || new Set(d.options.map((o) => o.id)).size !== d.options.length || d.options.some((o) => !o.id || !o.label))) ||
        d.affects?.some((e) => !effects.includes(e)) ||
        d.dependencies?.some((k) => !validId(k)) ||
        ((d.control === 'slider' || d.control === 'number') && d.type !== 'number') ||
        (d.garment !== undefined &&
          (!['fabric', 'rigid'].includes(d.garment) ||
            d.type !== 'string' ||
            d.options?.length !== 2 ||
            !['worn', 'removed'].every((id) => d.options!.some((o) => o.id === id)))) ||
        (d.control === 'toggle' && d.type !== 'boolean') ||
        ((d.control === 'select' || d.control === 'radio') && !d.options)
      )
        throw Error('Invalid definition ' + d.id);
      checkValue(d, d.default);
      group.set(
        d.id,
        Object.freeze({
          ...d,
          options: d.options && Object.freeze(d.options.map((o) => Object.freeze({ ...o }))),
          keywords: Object.freeze([...(d.keywords ?? [])]),
          dependencies: Object.freeze([...(d.dependencies ?? [])]),
          affects: Object.freeze([...(d.affects ?? ['structural' as const])]),
        }),
      );
    }
    for (const [id, d] of group) {
      this.entries.set(id, d);
      this.index.set(
        id,
        [id, d.label, d.description, d.help, d.owner, d.category, d.subcategory, d.region, ...d.keywords!, ...(d.options ?? []).map((o) => o.label)]
          .join(' ')
          .toLowerCase(),
      );
    }
    for (const fn of this.listeners) fn();
    return () => {
      for (const [id, d] of group) if (this.get(id) === d) this.unregister(id);
    };
  }
  unregister(id: string) {
    if (!this.entries.delete(id)) return false;
    this.index.delete(id);
    for (const fn of this.listeners) fn();
    return true;
  }
  list(query = '', filter: Partial<Pick<Definition, 'category' | 'owner' | 'region' | 'level' | 'animatable' | 'control'>> = {}) {
    const words = query.trim().toLowerCase().split(/\s+/);
    return [...this.entries.values()]
      .filter(
        (d) => words.every((w) => this.index.get(d.id)!.includes(w)) && Object.entries(filter).every(([k, v]) => d[k as keyof Definition] === v),
      )
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
  groups(key: 'category' | 'region') {
    const result = new Map<string, Definition[]>();
    for (const d of this.list()) {
      const k = d[key] ?? 'Other';
      if (!result.has(k)) result.set(k, []);
      result.get(k)!.push(d);
    }
    return result;
  }
  disabled(id: string, read: Reader, seen = new Set<string>()): string | undefined {
    const d = this.get(id);
    if (!d) return 'Missing property ' + id;
    if (seen.has(id)) return 'Circular dependency ' + id;
    seen.add(id);
    for (const dep of d.dependencies!) {
      const reason = this.disabled(dep, read, seen);
      if (reason) return reason;
    }
    seen.delete(id);
    return d.available?.(read);
  }
  check(id: string, value: Value | undefined, read: Reader, loading = false) {
    const d = this.get(id);
    if (!d) throw Error('Missing property ' + id);
    if (value !== undefined) checkValue(d, value);
    const error = (!loading && this.disabled(id, read)) || d.validate?.(value ?? d.default, read);
    if (error) throw Error(error);
  }
}
