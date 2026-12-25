import type { PropKind, PropPart } from './prop-parts';

// What stands and lies on an airfield.

const KINDS = ['hangar', 'windsock', 'runway-light'] as const;
export type AirfieldKind = (typeof KINDS)[number];
const known = new Set<string>(KINDS);
export const isAirfieldProp = (kind: PropKind): kind is AirfieldKind => known.has(kind);

const TARMAC = '#6d7178';
const APRON = '#8f949a';
const PAINT = '#e9ebea';
const slab = (x: number, z: number, w: number, d: number, y: number, c: string): PropPart => ({ s: 'box', x, y, z, w, h: 0.01, d, c });

export function buildAirfieldProp(kind: AirfieldKind, w: number, d: number): PropPart[] {
  const box = (x: number, y: number, z: number, pw: number, h: number, pd: number, c: string): PropPart => ({
    s: 'box',
    x,
    y,
    z,
    w: pw,
    h,
    d: pd,
    c,
  });
  switch (kind) {
    case 'hangar': {
      // Round-roofed, with its doors pushed back on the front.
      const [wall, tin] = ['#c9ced2', '#8c979f'];
      const steps = 7;
      const tier = (i: number) => Math.sqrt(1 - (i / steps) ** 2);
      return [
        box(-w / 2 + 0.12, 0, 0, 0.24, 3.2, d, wall),
        box(w / 2 - 0.12, 0, 0, 0.24, 3.2, d, wall),
        box(0, 0, -d / 2 + 0.12, w, 3.2, 0.24, wall),
        box(-w * 0.42, 0, d / 2 - 0.1, w * 0.16, 3.2, 0.2, tin),
        box(w * 0.42, 0, d / 2 - 0.1, w * 0.16, 3.2, 0.2, tin),
        box(0, 0.002, 0, w - 0.4, 0.01, d - 0.3, '#7b7f83'),
        ...Array.from({ length: steps }, (_, i) => box(0, 3.2 + i * 0.4, 0, (w + 0.4) * tier(i), 0.42, d + 0.3, i % 2 ? tin : '#99a3ab')),
        box(0, 3.35, d / 2 + 0.18, w * 0.34, 0.9, 0.06, '#3f6f8f'),
      ];
    }
    case 'windsock':
      return [
        { s: 'cyl', x: 0, y: 0, z: 0, w: 0.12, h: 5.2, d: 0.12, c: '#d7dbde' },
        ...Array.from({ length: 5 }, (_, i): PropPart => {
          const size = 0.62 - i * 0.07;
          return box(0.3 + i * 0.42, 4.9 - size / 2 - i * 0.05, 0, 0.42, size, size, i % 2 ? '#f4f4f0' : '#e2703a');
        }),
      ];
    case 'runway-light':
      return [box(0, 0, 0, 0.12, 0.16, 0.12, '#6b7278'), { s: 'ball', x: 0, y: 0.14, z: 0, w: 0.2, h: 0.2, d: 0.2, c: '#fff0b8', glow: true }];
  }
}

/** Paving with its markings. Returns where lights stand along it. */
export function layAirfieldPaving(
  ground: PropPart[],
  what: 'runway' | 'apron' | 'helipad',
  x: number,
  z: number,
  w: number,
  d: number,
): [number, number][] {
  if (what === 'apron') {
    ground.push(slab(x, z, w, d, 0.004, APRON));
    return [];
  }
  if (what === 'helipad') {
    const ring = (r: number, y: number, c: string): PropPart => ({
      s: 'poly', x: 0, y, z: 0, w: 0, h: 0, d: 0, c,
      pts: Array.from({ length: 28 }, (_, i): [number, number] => [x + Math.cos((i / 28) * Math.PI * 2) * r, z + Math.sin((i / 28) * Math.PI * 2) * r]),
    }); // prettier-ignore
    ground.push(ring(w / 2, 0.008, PAINT), ring(w / 2 - 0.3, 0.01, TARMAC));
    for (const s of [-1, 1]) ground.push(slab(x + s * 1.1, z, 0.5, 3.4, 0.013, PAINT));
    ground.push(slab(x, z, 2.2, 0.5, 0.014, PAINT));
    return [];
  }
  ground.push(slab(x, z, w, d, 0.006, TARMAC));
  for (const s of [-1, 1]) ground.push(slab(x, z + s * (d / 2 - 0.35), w - 1, 0.18, 0.011, PAINT));
  const dashes = Math.floor((w - 40) / 9);
  for (let i = 0; i < dashes; i++) ground.push(slab(x + (i - (dashes - 1) / 2) * 9, z, 4.6, 0.3, 0.011, PAINT));
  // The bars at either end.
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) ground.push(slab(x + s * (w / 2 - 5), z + (i - 2.5) * (d / 7), 5.5, 0.7, 0.011, PAINT));
  const along = Math.floor(w / 14);
  return [-1, 1].flatMap((s) => Array.from({ length: along + 1 }, (_, i): [number, number] => [x + (i / along - 0.5) * w, z + s * (d / 2 + 0.6)]));
}
