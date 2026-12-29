/** Modules the game has gained since it began to write down which ones a browser had been offered. */
const SINCE = ['firearms', 'drones', 'timber', 'foraging', 'power', 'water', 'building', 'drawing', 'jail'];

/**
 * The modules a returning player has on. One that is new and on by default joins them, once; one they have been
 * offered before and turned off stays off. `seen` is null in a browser from before that was written down.
 */
export function withNewMods(chosen: readonly string[], defaults: readonly string[], seen: readonly string[] | null): string[] {
  const known = new Set(seen ?? defaults.filter((id) => !SINCE.includes(id)));
  return [...chosen, ...defaults.filter((id) => !known.has(id) && !chosen.includes(id))];
}
