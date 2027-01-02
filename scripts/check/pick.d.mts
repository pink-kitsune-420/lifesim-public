export interface Timed {
  file: string;
  score: number;
  seconds: number;
  must?: boolean;
}
export function graphOf(root: string, files: string[], read?: (file: string) => string): Map<string, Set<string>>;
export function distances(usedBy: Map<string, Set<string>>, changed: string[], most?: number): Map<string, number>;
export function kinship(words: Iterable<string>, texts: Map<string, string>): Map<string, number>;
export function within<T extends Timed>(list: T[], seconds: number, longest?: number, best?: number): { picked: T[]; left: T[] };
export function areasOf(changed: string[]): string[];
export function pickSpecs(from: {
  specs: string[];
  changed: string[];
  words: Set<string>;
  texts: Map<string, string>;
  seconds: number;
  times: Record<string, number>;
}): { areas: string[]; picked: Timed[]; left: Timed[] };
