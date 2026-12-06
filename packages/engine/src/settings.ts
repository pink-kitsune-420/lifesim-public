// Mod settings: typed values a player can change (an endpoint URL, a model name, a toggle). They belong to the
// player, not to a save: the UI keeps them in a SettingsStore and passes it to loadMods. Every value is checked
// against its definition before a mod sees it.

import type { Json } from './types';

export type SettingType = 'string' | 'url' | 'number' | 'boolean' | 'select' | 'secret';

export interface SettingOption {
  value: string;
  label: string;
}

export interface SettingDef {
  /** Key, unique within the mod. */
  id: string;
  label: string;
  type: SettingType;
  default: string | number | boolean;
  description?: string;
  placeholder?: string;
  /** number: bounds and whole numbers only. */
  min?: number;
  max?: number;
  integer?: boolean;
  /** string / secret: longest allowed value. Default 2000. */
  maxLength?: number;
  /** select: the allowed values. */
  options?: SettingOption[];
  /** Extra check after the type check: return a reason to reject. */
  validate?(value: string | number | boolean): string | null;
}

export type SettingValue = string | number | boolean;
/** modId -> setting id -> stored value. Plain JSON, so it can live in localStorage or a file. */
export type SettingsStore = Record<string, Record<string, Json>>;

export type SettingCheck = { ok: true; value: SettingValue } | { ok: false; reason: string };

const fail = (reason: string): SettingCheck => ({ ok: false, reason });

/** Check one value against its definition. Never throws. */
export function checkSetting(def: SettingDef, raw: unknown): SettingCheck {
  let value: SettingValue;
  switch (def.type) {
    case 'boolean':
      if (typeof raw !== 'boolean') return fail(`${def.label} must be on or off.`);
      value = raw;
      break;
    case 'number': {
      const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
      if (!Number.isFinite(n)) return fail(`${def.label} must be a number.`);
      if (def.integer && !Number.isInteger(n)) return fail(`${def.label} must be a whole number.`);
      if (def.min !== undefined && n < def.min) return fail(`${def.label} must be at least ${def.min}.`);
      if (def.max !== undefined && n > def.max) return fail(`${def.label} must be at most ${def.max}.`);
      value = n;
      break;
    }
    case 'select': {
      const allowed = (def.options ?? []).map((o) => o.value);
      if (typeof raw !== 'string' || !allowed.includes(raw)) return fail(`${def.label} must be one of: ${allowed.join(', ')}.`);
      value = raw;
      break;
    }
    case 'url': {
      if (typeof raw !== 'string') return fail(`${def.label} must be text.`);
      const s = raw.trim().replace(/\/+$/, '');
      if (s === '' && def.default === '') {
        value = '';
        break;
      }
      let url: URL;
      try {
        url = new URL(s);
      } catch {
        return fail(`${def.label} is not a valid URL.`);
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return fail(`${def.label} must start with http:// or https://.`);
      value = s;
      break;
    }
    case 'string':
    case 'secret': {
      if (typeof raw !== 'string') return fail(`${def.label} must be text.`);
      const max = def.maxLength ?? 2000;
      if (raw.length > max) return fail(`${def.label} must be at most ${max} characters.`);
      value = def.type === 'string' ? raw.trim() : raw;
      break;
    }
    default:
      return fail(`${def.label} has an unknown type.`);
  }
  if (def.validate) {
    let reason: string | null;
    try {
      reason = def.validate(value);
    } catch (err) {
      reason = (err as Error).message;
    }
    if (reason) return fail(reason);
  }
  return { ok: true, value };
}

/** Defaults overlaid with the stored values that pass their checks; a problem line for each one that doesn't. */
export function resolveSettings(
  defs: SettingDef[],
  stored: Record<string, Json> | undefined,
): { values: Record<string, SettingValue>; problems: string[] } {
  const values: Record<string, SettingValue> = {};
  const problems: string[] = [];
  for (const def of defs) {
    values[def.id] = def.default;
    if (!stored || !(def.id in stored)) continue;
    const r = checkSetting(def, stored[def.id]);
    if (r.ok) values[def.id] = r.value;
    else problems.push(`${r.reason} Using the default instead.`);
  }
  return { values, problems };
}

/** Throws on duplicate ids or a default that fails its own check: those are mod bugs. */
export function validateSettingDefs(defs: SettingDef[]): void {
  const seen = new Set<string>();
  for (const def of defs) {
    if (!def.id) throw new Error('a setting has no id');
    if (seen.has(def.id)) throw new Error(`setting "${def.id}" is declared twice`);
    seen.add(def.id);
    const r = checkSetting(def, def.default);
    if (!r.ok) throw new Error(`setting "${def.id}" has a bad default: ${r.reason}`);
  }
}
