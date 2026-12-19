// Species that were merged into another (Phase S). Old ids keep loading: a save migration rewrites stored looks,
// and every look loader runs the same rewrite, so drafts and shared looks made before the merge still open.

export interface SpeciesMerge {
  /** The species it became. */
  to: string;
  /** Look fields to fill when the old look left them unset, so it keeps looking the same. */
  keep?: Record<string, string>;
}

export const MERGED_SPECIES: Readonly<Record<string, SpeciesMerge>> = {
  // Same parts as Dragonkin; it differed only by its green scales.
  'anthro-draconic': { to: 'dragonkin', keep: { coatColor: 'emerald-scale' } },
};

/** Rewrite a stored look that uses a merged species, in place. Returns true when it changed. */
export function mergeSpeciesLook(look: Record<string, unknown> | undefined | null): boolean {
  if (!look || typeof look.speciesModel !== 'string') return false;
  const merge = MERGED_SPECIES[look.speciesModel];
  if (!merge) return false;
  look.speciesModel = merge.to;
  for (const [key, value] of Object.entries(merge.keep ?? {})) if (look[key] === undefined) look[key] = value;
  return true;
}

/** The species an id stands for now (itself unless it was merged). */
export const currentSpeciesId = (id: string): string => MERGED_SPECIES[id]?.to ?? id;
