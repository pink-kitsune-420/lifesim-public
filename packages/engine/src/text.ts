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

export function money(amount: number): string {
  const sign = amount < 0 ? '−' : '';
  return `${sign}€${Math.abs(amount).toFixed(2)}`;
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
