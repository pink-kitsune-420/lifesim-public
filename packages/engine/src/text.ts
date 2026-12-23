import { BUILTIN_CURRENCIES, DEFAULT_CURRENCY, type CurrencyDef } from './catalog';
import type { Content } from './content';
import type { Pronouns } from './types';

/** Replace {key} placeholders; unknown keys stay as written so mistakes are visible. */
export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{([A-Za-z_.]+)\}/g, (whole, key: string) => vars[key] ?? whole);
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Pronoun placeholders for one character. {s}/{es} are verb endings ("she walk{s}" / "they walk"),
 * {is}/{has}/{was} agree with the pronoun.
 */
export function pronounVars(p: Pronouns): Record<string, string> {
  const base =
    p === 'she'
      ? { they: 'she', them: 'her', their: 'her', theirs: 'hers', themself: 'herself' }
      : p === 'he'
        ? { they: 'he', them: 'him', their: 'his', theirs: 'his', themself: 'himself' }
        : { they: 'they', them: 'them', their: 'their', theirs: 'theirs', themself: 'themself' };
  const plural = p === 'they';
  return {
    ...base,
    They: cap(base.they),
    Them: cap(base.them),
    Their: cap(base.their),
    s: plural ? '' : 's',
    es: plural ? '' : 'es',
    is: plural ? 'are' : 'is',
    has: plural ? 'have' : 'has',
    was: plural ? 'were' : 'was',
  };
}

let activeCurrencyDef: CurrencyDef = DEFAULT_CURRENCY;

export function setActiveCurrency(currency: CurrencyDef | undefined): void {
  activeCurrencyDef = currency ?? DEFAULT_CURRENCY;
}

export function getActiveCurrency(): CurrencyDef {
  return activeCurrencyDef;
}

/** Resolve the effective CurrencyDef from a Content registry + optional player override id. */
export function resolveCurrency(content?: Pick<Content, 'customRegistry'>, overrideId?: string | null): CurrencyDef {
  const registered = (content?.customRegistry<CurrencyDef>('currencies')?.all() ?? []) as CurrencyDef[];
  const all = [...registered, ...BUILTIN_CURRENCIES.filter((b) => !registered.some((r) => r.id === b.id))];
  if (overrideId && overrideId !== 'world') {
    const pick = all.find((c) => c.id === overrideId);
    if (pick) return pick;
  }
  return registered[0] ?? DEFAULT_CURRENCY;
}

export interface MoneyFormatOptions {
  /** Omit decimals when the scaled amount is a whole integer (e.g. `€20`, `$3`). */
  compact?: boolean;
  /** Add comma thousands separators to the integer part (e.g. `€1,000.00`, `¥160,000`). */
  grouped?: boolean;
}

/** Format a canonical monetary amount according to a CurrencyDef (or the active runtime currency). */
export function formatMoney(amount: number, currency: CurrencyDef = activeCurrencyDef, opts?: MoneyFormatOptions): string {
  const scale = currency.exchangeScale ?? 1;
  const baseDecimals = currency.decimals ?? 2;
  const scaled = amount * scale;
  const sign = scaled < 0 ? '−' : '';
  const abs = Math.abs(scaled);
  const decimals = opts?.compact && baseDecimals > 0 && Math.abs(abs - Math.round(abs)) < 1e-6 ? 0 : baseDecimals;
  const rawFixed = decimals > 0 ? abs.toFixed(decimals) : Math.round(abs).toString();
  const fixed = opts?.grouped ? rawFixed.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : rawFixed;
  const sep = currency.space ? ' ' : '';
  return currency.position === 'suffix' ? `${sign}${fixed}${sep}${currency.symbol}` : `${sign}${currency.symbol}${sep}${fixed}`;
}

export function money(amount: number, opts?: MoneyFormatOptions): string {
  return formatMoney(amount, activeCurrencyDef, opts);
}

/** Strip a trailing parenthetical price like ` (€3)`, ` ($2.90)`, ` (¥500)`, or ` (12 gp)`. */
export function stripCurrencySuffix(label: string): string {
  const activeSym = activeCurrencyDef.symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(` \\((?:(?:€|\\$|£|¥|₡|${activeSym})\\s?[\\d,.]+|[\\d,.]+\\s*(?:gp|cr|${activeSym}))\\)$`, 'i');
  return label.replace(re, '');
}

/** How long a shown line counts as recent (minutes): written-line pickers avoid repeating it (T-1002). */
export const RECENT_LINE_MINUTES = 2 * 1440;

/**
 * Pick one of `variants`, filled in, with the draw `r` in [0, 1): only among lines not shown recently while any
 * remain, else the one shown longest ago. One draw either way, so callers' dice stay in step.
 */
export function freshPick(variants: readonly string[], vars: Record<string, string>, recent: ReadonlyMap<string, number>, r: number): string {
  const filled = variants.map((v) => fill(v, vars));
  const fresh = filled.filter((t) => !recent.has(t));
  if (fresh.length) return fresh[Math.floor(r * fresh.length)]!;
  let best = filled[0]!;
  for (const t of filled) if (recent.get(t)! < recent.get(best)!) best = t;
  return best;
}
