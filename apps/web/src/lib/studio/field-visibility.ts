import type { AnatomyModField } from '@lifesim/bundled';

export type Predicate = NonNullable<AnatomyModField['visibleWhen']>;

/** Create once per extension and input snapshot. A preset change or new
 * owner must never inherit the previous extension's derived values. */
export function fieldVisibility(values: Parameters<Predicate>[0]) {
  const results = new Map<(values: Parameters<Predicate>[0]) => unknown, unknown>();
  const derive = <T>(read: (values: Parameters<Predicate>[0]) => T): T => {
    if (!results.has(read)) results.set(read, read(values));
    return results.get(read) as T;
  };
  return (predicate: Predicate | undefined) => {
    try {
      return predicate?.(values, derive) !== false;
    } catch {
      // Preserve the existing editor fallback for partial provider data.
      return true;
    }
  };
}
