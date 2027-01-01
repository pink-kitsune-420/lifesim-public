import type { Unplaced } from './furniture-parts';

// What found no room where the player is, for the screens that list their furniture. Whichever view of the world is open
// knows; with none open there is nothing to tell.

let from: (() => readonly Unplaced[]) | null = null;
export function tellUnplaced(source: () => readonly Unplaced[]): () => void {
  from = source;
  return () => {
    if (from === source) from = null;
  };
}
export const unplacedHere = (): readonly Unplaced[] => from?.() ?? [];
