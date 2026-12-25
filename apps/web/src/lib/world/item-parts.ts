import { footprintOf } from '@lifesim/bundled';
import type { ItemDef } from '@lifesim/engine';
import { limb } from './plants';
import { ball, box, cyl, hashText, shade, type PropPart } from './prop-parts';

// What things look like when they've been put down. An item may name its shape; otherwise its tags and size decide.

const TINTS = ['#b5524a', '#4f7ea8', '#d6a84d', '#5d8a66', '#7a5c94', '#c9826b'];

function shapeOf(item: ItemDef | undefined, size: number): string {
  if (!item) return 'box';
  if (item.shape) return item.shape;
  const tags = item.tags;
  const has = (...t: string[]) => t.some((q) => tags.includes(q));
  const text = `${item.id} ${item.label}`.toLowerCase();
  if (has('groceries')) return 'bag';
  if (/book|novel|journal|notebook|magazine/.test(text)) return 'book';
  if (/apple|orange|fruit|peach|pear/.test(text)) return 'fruit';
  if (/coffee|\btea\b|cocoa|mug/.test(text)) return 'mug';
  if (/drink|water|juice|wine|beer|bottle|soda|lotion|shampoo|sunscreen/.test(text)) return 'bottle';
  if (has('medicine') || /pill|tablet/.test(text)) return 'bottle';
  if (/plant|flower|bouquet/.test(text)) return 'plant';
  if (/lamp/.test(text)) return 'lamp';
  if (has('food', 'snack', 'served')) return 'plate';
  return size >= 0.5 ? 'crate' : 'box';
}

export interface ItemLook {
  parts: PropPart[];
  /** Metres across. */
  size: number;
  h: number;
}

/** Metres from end to end. */
const LENGTH: Record<string, number> = { log: 1.7, firewood: 0.42 };
const STACKED = new Set(Object.keys(LENGTH));
/** Whether several of it are drawn as a stack instead of a parcel. */
export const stacks = (item: ItemDef | undefined): boolean => STACKED.has(item?.shape ?? '');

const looks = new Map<string, ItemLook>();

export function itemLook(item: ItemDef | undefined, id: string, qty = 1): ItemLook {
  const size = footprintOf(item);
  const shape = shapeOf(item, size);
  const n = stacks(item) ? Math.min(9, qty) : 1;
  const key = `${id}|${shape}|${size}|${n}`;
  const known = looks.get(key);
  if (known) return known;
  const parts = STACKED.has(shape) ? stack(shape, n) : build(shape, size * 0.94, TINTS[hashText(id) % TINTS.length]!);
  const look = { parts, size: STACKED.has(shape) ? Math.max(size, LENGTH[shape]!) : size, h: parts.reduce((m, p) => Math.max(m, p.y + p.h), 0) };
  looks.set(key, look);
  return look;
}

/** Lengths of wood lying side by side, and the next row in the hollows between them. */
function stack(shape: string, n: number): PropPart[] {
  const long = LENGTH[shape]!;
  const r = shape === 'log' ? 0.13 : 0.05;
  const each = shape === 'log' ? 1 : 3;
  const total = n * each;
  const wide = total > 5 ? 4 : total > 2 ? 3 : total;
  const parts: PropPart[] = [];
  let [row, left] = [0, total];
  while (left > 0) {
    const inRow = Math.min(left, Math.max(1, wide - row));
    for (let i = 0; i < inRow; i++) {
      const z = (i - (inRow - 1) / 2) * r * 2.04;
      const y = row * r * 1.76;
      const bark = shade('#6e4c34', ((i * 7 + row * 3) % 5) * 0.05 - 0.1);
      parts.push(limb(-long / 2, y + r, z, long, 0.01, 0, r * 2, bark, 0.94));
      for (const side of [-1, 1]) parts.push(limb((side * long) / 2 - 0.006, y + r, z, 0.02, 0.01, 0, r * 1.7, '#e2c08f', 1));
    }
    left -= inRow;
    if (++row >= wide) break;
  }
  return parts;
}

/** Facing +z, standing on y = 0, `s` metres across. */
function build(shape: string, s: number, tint: string): PropPart[] {
  switch (shape) {
    case 'board-game': {
      const cell = (s * 0.88) / 8;
      const parts = [box(0, 0, 0, s, 0.02, s, '#5a3b28'), box(0, 0.02, 0, cell * 8, 0.004, cell * 8, '#f1e6d0')];
      for (let r = 0; r < 8; r++)
        for (let c = 0; c < 8; c++) if ((r + c) % 2) parts.push(box((c - 3.5) * cell, 0.024, (r - 3.5) * cell, cell, 0.004, cell, '#6d4a34'));
      // Set out ready to play: a back row and pawns on each side.
      for (const [row, pawns, c] of [
        [0, 1, '#33241b'],
        [7, 6, '#fbf6ea'],
      ] as const)
        // prettier-ignore
        for (let i = 0; i < 8; i++) {
          const tall = [0.045, 0.05, 0.055, 0.07, 0.075, 0.055, 0.05, 0.045][i]!;
          parts.push(cyl((i - 3.5) * cell, 0.028, (row - 3.5) * cell, cell * 0.62, tall, c, 0.55));
          parts.push(cyl((i - 3.5) * cell, 0.028, (pawns - 3.5) * cell, cell * 0.5, 0.035, c, 0.55));
        }
      return parts;
    }
    case 'cards':
      return [
        box(-s * 0.2, 0, 0, s * 0.42, 0.03, s * 0.6, '#b5413f'),
        box(-s * 0.2, 0.03, 0, s * 0.36, 0.002, s * 0.54, '#ffffff'),
        box(s * 0.26, 0, s * 0.08, s * 0.42, 0.004, s * 0.6, '#ffffff'),
        box(s * 0.26, 0.004, s * 0.08, s * 0.1, 0.002, s * 0.12, '#b5413f'),
      ];
    case 'poker-set': {
      const parts = [
        box(0, 0, 0, s, 0.012, s, '#2f7a52'),
        box(-s * 0.26, 0.012, -s * 0.24, s * 0.2, 0.035, s * 0.29, '#b5413f'),
        cyl(s * 0.02, 0.012, -s * 0.26, s * 0.13, 0.012, '#f6f1e4'),
      ];
      for (const k of [-1, 0, 1]) parts.push(box(k * s * 0.17, 0.012, s * 0.1, s * 0.14, 0.004, s * 0.2, '#ffffff'));
      for (const [i, c] of ['#b5413f', '#33588a', '#e8e2d2', '#2b2b33'].entries())
        parts.push(cyl(s * (0.18 + (i % 2) * 0.17), 0.012, s * (-0.36 + Math.floor(i / 2) * 0.17), s * 0.14, 0.03 + ((i * 7) % 4) * 0.012, c));
      for (const x of [-1, 1]) parts.push(cyl(x * s * 0.3, 0.012, s * 0.38, s * 0.13, 0.025, x < 0 ? '#33588a' : '#b5413f'));
      return parts;
    }
    case 'book':
      return [box(0, 0, 0, s * 0.7, 0.035, s * 0.95, tint), box(s * 0.02, 0.005, 0, s * 0.68, 0.024, s * 0.97, '#f6f0e2'), box(0, 0.035, -s * 0.15, s * 0.4, 0.002, s * 0.16, shade(tint, 0.5))]; // prettier-ignore
    case 'mug':
      return [
        cyl(0, 0, 0, s * 0.62, 0.09, '#f4efe4'),
        cyl(0, 0.085, 0, s * 0.5, 0.006, '#5b3a26'),
        box(s * 0.36, 0.025, 0, s * 0.14, 0.045, 0.015, '#f4efe4'),
      ];
    case 'bottle':
      return [cyl(0, 0, 0, s * 0.5, 0.15, tint), cyl(0, 0.04, 0, s * 0.52, 0.06, '#f4efe4'), cyl(0, 0.15, 0, s * 0.26, 0.05, shade(tint, -0.2))];
    case 'plate':
      return [
        cyl(0, 0, 0, s, 0.015, '#f4efe4'),
        ball(0, 0.012, 0, s * 0.62, '#d9a35c', 0.5),
        ball(s * 0.16, 0.012, s * 0.14, s * 0.3, '#7ba05b', 0.5),
      ];
    case 'fruit':
      return [ball(0, 0, 0, Math.min(s, 0.11), '#c8493f'), box(0, 0.095, 0, 0.012, 0.03, 0.012, '#5a3b28')];
    case 'bag':
      return [
        box(0, 0, 0, s * 0.8, 0.26, s * 0.55, '#c8a06b'),
        ball(-s * 0.14, 0.24, 0, s * 0.5, '#7ba05b'),
        cyl(s * 0.18, 0.2, 0, s * 0.14, 0.18, '#d9a35c'),
      ];
    case 'plant':
      return [cyl(0, 0, 0, s * 0.55, 0.12, '#c07a55', 1.25), ball(0, 0.1, 0, s * 0.95, '#4f8d57'), ball(s * 0.12, 0.2, 0, s * 0.6, '#74b06c')];
    case 'lamp':
      return [cyl(0, 0, 0, s * 0.45, 0.02, '#6b4730'), cyl(0, 0.02, 0, 0.03, 0.2, '#6b4730'), cyl(0, 0.2, 0, s * 0.8, 0.17, '#fbe3ae', 0.65, true)];
    case 'crate':
      return [box(0, 0, 0, s, s * 0.6, s * 0.8, '#b98a55'), box(0, s * 0.42, s * 0.4, s * 0.96, 0.05, 0.012, '#8f673b'), box(0, s * 0.12, s * 0.4, s * 0.96, 0.05, 0.012, '#8f673b')]; // prettier-ignore
    default:
      return [box(0, 0, 0, s * 0.95, s * 0.5, s * 0.7, tint), box(0, s * 0.5, 0, s * 0.95, 0.008, s * 0.16, shade(tint, 0.45))];
  }
}
