import type { Definition, Reader, Registry } from './registry';

export type SculptField = Definition & { min: number; max: number; region: string };

export function sculptFields(registry: Registry, read: Reader): SculptField[] {
  return registry
    .list()
    .filter(
      (d): d is SculptField =>
        !d.private &&
        d.level !== 'developer' &&
        !!d.region &&
        d.control === 'slider' &&
        d.type === 'number' &&
        d.min !== undefined &&
        d.max !== undefined &&
        !registry.disabled(d.id, read),
    );
}

export interface SurfaceTarget {
  owner: string;
  region: string;
  property?: string;
}

/** A tagged surface never falls back to another provider or an unrelated field. */
export function resolveSurface(fields: SculptField[], hit: SurfaceTarget) {
  return fields.find((d) => d.owner === hit.owner && d.region === hit.region && (!hit.property || d.id === hit.property));
}

/** Quantise from the original pointer position so event frequency never changes the result. */
export function sculptValue(d: SculptField, start: number, dx: number, width: number) {
  if (Math.abs(dx) < 5) return start;
  const span = Math.max(180, Math.min(480, width * 0.75));
  return stepValue(d, start, ((dx - Math.sign(dx) * 4) * (d.max - d.min)) / span / (d.step ?? 1));
}

export function stepValue(d: SculptField, start: number, steps: number) {
  const step = d.step ?? 1;
  const count = Math.round((start - d.min) / step + steps);
  return Math.max(d.min, Math.min(d.max, Number((d.min + step * count).toPrecision(12))));
}
