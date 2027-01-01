import { footprintOf } from '@lifesim/bundled';
import type { ItemDef } from '@lifesim/engine';
import { limb } from './plants';
import { ball, box, cyl, hashText, shade, type PropPart } from './prop-parts';

// What things look like when they've been put down. An item may name its shape; otherwise its tags and size decide.

const TINTS = ['#b5524a', '#4f7ea8', '#d6a84d', '#5d8a66', '#7a5c94', '#c9826b'];

/** What a thing is called says what it comes in. The first that fits counts. */
const SHAPES: readonly (readonly [RegExp, string])[] = [
  [/umbrella/, 'umbrella'],
  [/smartphone|handset/, 'phone'],
  [/laptop/, 'laptop'],
  [/kettlebell/, 'kettlebell'],
  [/foam roller|ab.roller/, 'roller'],
  [/\bpearl\b|marble/, 'pearl'],
  [/\bball\b|football|basketball/, 'ball'],
  [/inhaler|sensor|meter\b|\bpen\b/, 'gadget'],
  [/\beggs\b/, 'eggs'],
  [/\bmilk\b|\bbroth\b|\bjuice\b/, 'carton'],
  [/olive.oil|soy.sauce|vinegar|syrup|spirits|flask/, 'tall-bottle'],
  [/honey|\bjam\b|spices|chili|coffee beans|\bjar\b|moisturi[sz]er|pickle/, 'jar'],
  [/\btin\b|\bcan of|canned|parmesan/, 'tin'],
  [/sack|\bflour\b|\brice\b|bag of|bagged|\boats\b/, 'sack'],
  [/sourdough|\bbread\b|\bloaf\b/, 'loaf'],
  [/butter|cheddar|cheese|tofu|chocolate|\bsoap\b|pasta|spaghetti|tortilla/, 'packet'],
  [/\bstone\b|gravel|\bore\b|rubble|\brock\b|shard|relic|raw coal|\bclay\b/, 'rock'],
  [/toolbox/, 'toolbox'],
];
/** What grows, and its colour. */
const PRODUCE: readonly (readonly [RegExp, string])[] = [
  [/tomato/, '#c8493f'],
  [/onion/, '#d3a24f'],
  [/potato|ginger|hazelnut/, '#b08a58'],
  [/lemon/, '#e8cf4a'],
  [/garlic/, '#efe8da'],
  [/berr/, '#6b3f7a'],
  [/cabbage|lettuce/, '#86ad62'],
  [/mushroom|chanterelle/, '#cfb592'],
  [/carrot|pumpkin/, '#d9813a'],
];

function shapeOf(item: ItemDef | undefined, size: number): string {
  if (!item) return 'box';
  if (item.shape) return item.shape;
  const tags = item.tags;
  const has = (...t: string[]) => t.some((q) => tags.includes(q));
  const text = `${item.id} ${item.label}`.toLowerCase();
  if (has('groceries')) return 'bag';
  if (has('seeds')) return 'packet';
  const named = SHAPES.find(([words]) => words.test(text));
  if (named) return named[1];
  if (has('fish')) return 'fish';
  if (PRODUCE.some(([words]) => words.test(text))) return 'produce';
  if (/book|novel|journal|notebook|magazine/.test(text)) return 'book';
  if (/apple|orange|fruit|peach|pear/.test(text)) return 'fruit';
  if (/coffee|\btea\b|cocoa|mug/.test(text)) return 'mug';
  if (/drink|water|juice|wine|beer|bottle|soda|lotion|shampoo|sunscreen/.test(text)) return 'bottle';
  if (has('medicine', 'supplement') || /pill|tablet/.test(text)) return 'pills';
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
  const grown = shape === 'produce' ? PRODUCE.find(([words]) => words.test(`${id} ${item?.label}`.toLowerCase()))?.[1] : undefined;
  const parts = STACKED.has(shape) ? stack(shape, n) : build(shape, size * 0.94, grown ?? TINTS[hashText(id) % TINTS.length]!);
  // Nothing is wider than the room it takes on a table.
  const wide = Math.max(...parts.map((p) => Math.max(Math.abs(p.x) + p.w / 2, Math.abs(p.z) + p.d / 2))) * 2;
  if (!STACKED.has(shape) && wide > size) {
    const k = size / wide;
    for (const p of parts) {
      for (const d of ['x', 'y', 'z', 'w', 'h', 'd'] as const) p[d] *= k;
      if (p.lean) p.lean = [p.lean[0] * k, p.lean[1] * k];
    }
  }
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
    case 'tall-bottle':
      return [cyl(0, 0, 0, 0.075, 0.18, tint), cyl(0, 0.05, 0, 0.078, 0.07, '#f4efe4'), cyl(0, 0.18, 0, 0.07, 0.04, tint, 0.45), cyl(0, 0.22, 0, 0.03, 0.05, shade(tint, -0.25))]; // prettier-ignore
    case 'carton':
      return [box(0, 0, 0, 0.085, 0.19, 0.085, '#f2efe6'), box(0, 0.05, 0, 0.087, 0.07, 0.087, tint), box(0, 0.19, 0, 0.085, 0.035, 0.03, '#e3dfd2')];
    case 'jar':
      return [cyl(0, 0, 0, 0.08, 0.09, '#d99a3d'), cyl(0, 0.022, 0, 0.082, 0.045, '#f4efe4'), cyl(0, 0.09, 0, 0.076, 0.02, tint)];
    case 'tin':
      return [cyl(0, 0, 0, 0.078, 0.11, '#b9bec4'), cyl(0, 0.01, 0, 0.08, 0.09, tint)];
    case 'pills':
      return [cyl(0, 0, 0, 0.045, 0.065, '#d98b3a'), cyl(0, 0.015, 0, 0.046, 0.035, '#f6f3ea'), cyl(0, 0.065, 0, 0.049, 0.018, '#f6f3ea')];
    case 'gadget':
      return [box(0, 0, 0, 0.06, 0.025, 0.1, '#e9ecef'), box(0, 0.025, -0.018, 0.042, 0.003, 0.035, '#4a5b66')];
    case 'packet':
      return [box(0, 0, 0, s * 0.5, 0.035, s * 0.85, tint), box(0, 0.035, 0, s * 0.36, 0.002, s * 0.4, '#f4efe4')];
    case 'sack':
      return [box(0, 0, 0, s * 0.72, s * 0.9, s * 0.46, '#d8c6a0'), box(0, s * 0.24, s * 0.23, s * 0.46, s * 0.36, 0.004, tint), box(0, s * 0.9, 0, s * 0.6, 0.02, s * 0.14, '#b9a67f')]; // prettier-ignore
    case 'loaf':
      return [box(0, 0, 0, 0.24, 0.07, 0.12, '#b67a3f'), box(0, 0.07, 0, 0.2, 0.025, 0.09, '#c98f52')];
    case 'eggs':
      return [
        box(0, 0, 0, 0.16, 0.035, 0.11, '#9c9a90'),
        ...[-1, 0, 1].flatMap((i) => [-1, 1].map((k) => ball(i * 0.05, 0.02, k * 0.026, 0.042, '#e6c7a2', 1.15))),
      ];
    case 'produce':
      return [ball(0, 0, 0, 0.085, tint, 0.9), box(0, 0.073, 0, 0.012, 0.014, 0.012, '#5f7a42')];
    case 'fish':
      return [limb(-s * 0.4, 0.035, 0, s * 0.66, 0.002, 0, 0.07, '#8c9ba6', 0.55), box(s * 0.33, 0.01, 0, 0.05, 0.05, 0.015, '#6f7f8b')];
    case 'rock':
      return [box(0, 0, 0, s * 0.7, s * 0.34, s * 0.56, '#85807a'), box(-s * 0.06, s * 0.34, 0.01, s * 0.42, s * 0.14, s * 0.34, '#99948d')];
    case 'pearl':
      return [ball(0, 0, 0, 0.03, '#f1ece6')];
    case 'ball':
      return [ball(0, 0, 0, 0.22, tint)];
    case 'phone':
      return [box(0, 0, 0, 0.072, 0.009, 0.15, '#26282e'), box(0, 0.009, 0, 0.066, 0.001, 0.138, '#4f6f8f')];
    case 'laptop':
      return [
        box(0, 0, 0, 0.33, 0.012, 0.23, '#8f959d'),
        box(0, 0.012, 0, 0.33, 0.008, 0.23, '#a9aeb6'),
        box(0, 0.02, 0, 0.04, 0.001, 0.04, '#dfe3e8'),
      ];
    case 'umbrella':
      // Folded up.
      return [limb(-s * 0.46, 0.028, 0, s * 0.68, 0.002, 0, 0.055, tint, 0.8), limb(s * 0.22, 0.028, 0, s * 0.24, 0.002, 0, 0.026, '#33363c', 1)];
    case 'roller':
      return [cyl(0, 0, 0, 0.14, 0.34, tint), cyl(0, 0.34, 0, 0.07, 0.002, '#2b2b33')];
    case 'kettlebell':
      return [ball(0, 0, 0, 0.19, '#33363c', 0.95), box(-0.05, 0.16, 0, 0.022, 0.07, 0.026, '#33363c'), box(0.05, 0.16, 0, 0.022, 0.07, 0.026, '#33363c'), box(0, 0.225, 0, 0.122, 0.024, 0.026, '#33363c')]; // prettier-ignore
    case 'toolbox':
      return [box(0, 0, 0, 0.42, 0.16, 0.2, '#b5413f'), box(0, 0.16, 0, 0.42, 0.03, 0.2, '#8f2f2d'), box(0, 0.215, 0, 0.18, 0.02, 0.025, '#2b2b33'), box(-0.08, 0.19, 0, 0.02, 0.03, 0.025, '#2b2b33'), box(0.08, 0.19, 0, 0.02, 0.03, 0.025, '#2b2b33')]; // prettier-ignore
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
