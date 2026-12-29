// What people draw when nobody tells them what: small pictures, names and a few words, put together from strokes. The
// same dice always give the same picture. Mods add their own to `drawing-motifs` and `wall-words`.
import type { Id, Rng } from '@lifesim/engine';
import { packStrokes, type PenStroke } from './strokes';

type Point = readonly [x: number, y: number];
/** What a motif draws with. Everything is in metres from the upper left corner. */
export interface Hand {
  rnd(): number;
  w: number;
  h: number;
  /** The colours the tool has, shuffled: the first is the main one. */
  colors: readonly number[];
  line(points: readonly Point[], width?: number, color?: number): void;
  ring(x: number, y: number, r: number, width?: number, color?: number, tall?: number): void;
  /** Writes in capitals by hand, and says how wide it came out. */
  write(text: string, x: number, y: number, size: number, width?: number, color?: number): number;
  /** The words to put with it, line by line. */
  words: readonly string[];
}
export interface MotifDef {
  id: Id;
  /** "a cat", as it is spoken of. */
  what: string;
  /** `mark`: a picture on a wall. `tag`: somebody's name, in a hurry. `note`: a few words. `sign`: for both ends of a sign. */
  kind: 'mark' | 'tag' | 'note' | 'sign';
  /** Metres. With words, `w` grows as they need. */
  w: number;
  h: number;
  /** How often it comes up beside the others: 1 is ordinary. */
  weight?: number;
  /** `from:<age>` and `until:<age>`, as on items. */
  tags?: readonly string[];
  /** Only with a tool that fills. */
  broad?: true;
  draw(hand: Hand): void;
}
/** Words for walls. */
export interface WallWords {
  id: Id;
  lines: readonly string[];
  tags?: readonly string[];
}

/** Capitals as somebody writes them: lines through points on a field four wide and six high. */
const LETTERS: Record<string, string> = {
  A: '062046 1434', B: '0600304132033344453606', C: '4130100105164645', D: '060030414535 0636', E: '40000646 0333', F: '400006 0333',
  G: '41301001051636454323', H: '0006 0343 4046', I: '2026', J: '404536160504', K: '0006 400346', L: '000646', M: '0600234046',
  N: '06004640', O: '100105163645413010', P: '060030413303', Q: '100105163645413010 3547', R: '060030413303 2346', S: '4130100112324345361605',
  T: '0040 2026', U: '000516364540', V: '002640', W: '0016233640', X: '0046 4006', Y: '002340 2326', Z: '00400646',
  0: '100105163645413010', 1: '112026', 2: '01103041420646', 3: '0130413323 3344453616', 4: '30044434 3036', 5: '4000033344453606',
  6: '3010010516364543330', 7: '004016', 8: '1001123244453616050412', 9: '4130100102134341 4336', '.': '2526', '!': '2024 2526', '?': '011030412324 2526',
  '-': '1333', '+': '1434 2325', '’': '2021', "'": '2021', '>': '013305', '<': '410345', '&': '46112030310405163644', ':': '2223 2526', ',': '2517', '/': '4006',
}; // prettier-ignore
const NARROW = new Set(['I', '1', '.', '!', '’', "'", ':', ',']);
const SPARE = /[^A-Z0-9.!?\-+’'><&:,/ ]/g;

/** Keeps corners: a stroke is smoothed when it is painted, so a sharp turn needs a point close on either side. */
function crisp(points: readonly Point[]): Point[] {
  const out: Point[] = [];
  points.forEach((p, i) => {
    out.push(p);
    const next = points[i + 1];
    if (next) for (const k of [0.14, 0.86]) out.push([p[0] + (next[0] - p[0]) * k, p[1] + (next[1] - p[1]) * k]);
  });
  return out;
}

/** Too pale to be seen on many a wall: never the main colour. */
const PALE = new Set([2, 3, 9, 29]);
function shuffled(colors: readonly number[], dice: Rng): number[] {
  const all = [...colors];
  for (let i = all.length - 1; i > 0; i--) {
    const k = Math.floor(dice.next() * (i + 1));
    [all[i], all[k]] = [all[k]!, all[i]!];
  }
  return [...all.filter((c) => !PALE.has(c)), ...all.filter((c) => PALE.has(c))];
}
/** In lines of about `most` letters. */
function inLines(text: string, most: number): string[] {
  const out: string[] = [];
  for (const word of text.split(/\s+/)) {
    const last = out.at(-1);
    if (last !== undefined && last.length + word.length < most) out[out.length - 1] = `${last} ${word}`;
    else out.push(word);
  }
  return out;
}

const widthOf = (text: string, size: number) => [...text].reduce((n, c) => n + (c === ' ' ? 0.45 : NARROW.has(c) ? 0.42 : 0.86) * size, 0);
/** How much larger than its letters a note or a tag is. */
const ROOM = 0.24;
/** From one line of a note to the next. */
const LINE_M = 0.31;
const SIZE = { tag: 0.34, note: 0.22 } as const;

/** Draws a motif. `widths` are those the tool has. */
export function drawMotif(
  m: MotifDef,
  dice: Rng,
  colors: readonly number[],
  widths: readonly number[],
  words = '',
): { w: number; h: number; strokes: string } {
  const text = words.toUpperCase().replace(SPARE, '').trim();
  const written = m.kind === 'tag' || m.kind === 'note';
  const rows = m.kind === 'note' ? inLines(text, 10) : [text.slice(0, 8)];
  const w = written ? Math.max(m.w, ...rows.map((r) => widthOf(r, SIZE[m.kind as 'tag' | 'note']) + ROOM * 2)) : m.w;
  const h = m.h + (rows.length - 1) * LINE_M;
  const strokes: PenStroke[] = [];
  const mine = shuffled(colors, dice);
  const width = (k: number) => widths[Math.min(widths.length - 1, Math.max(0, k))]!;
  const hand: Hand = {
    rnd: () => dice.next(),
    w,
    h,
    colors: mine,
    words: rows,
    line(points, thick = 1, color = mine[0]!) {
      if (points.length) strokes.push({ color, width: width(thick), points: points.map(([x, y]) => [x / w, y / h] as const) });
    },
    ring(x, y, r, thick = 1, color = mine[0]!, tall = 1) {
      const turns = r < 0.04 ? 7 : 14;
      const from = dice.next() * Math.PI * 2;
      // A hand never quite meets where it began.
      hand.line(Array.from({ length: turns + 2 }, (_, i) => {
        const [a, k] = [from + (i / turns) * Math.PI * 2, r * (1 + (dice.next() - 0.5) * 0.08)];
        return [x + Math.cos(a) * k, y + Math.sin(a) * k * tall] as const;
      }), thick, color); // prettier-ignore
    },
    write(line, x, y, size, thick = 1, color = mine[0]!) {
      let at = x;
      const lean = (dice.next() - 0.5) * 0.2;
      for (const c of line) {
        const [dy, grow] = [(dice.next() - 0.5) * size * 0.12, 1 + (dice.next() - 0.5) * 0.12];
        for (const pull of (LETTERS[c] ?? '').split(' ')) {
          const points: Point[] = [];
          for (let i = 0; i + 1 < pull.length; i += 2) {
            const [px, py] = [Number(pull[i]) / 4, Number(pull[i + 1]) / 6];
            points.push([at + (px * 0.62 + (NARROW.has(c) ? -0.2 : 0) + (1 - py) * lean) * size, y + dy + py * size * grow]);
          }
          if (points.length) hand.line(crisp(points), thick, color);
        }
        at += widthOf(c, size);
      }
      return at - x;
    },
  };
  m.draw(hand);
  return { w: Math.round(w * 100) / 100, h, strokes: packStrokes(strokes) };
}

const flower = (o: Hand, x: number, y: number, r: number, color: number, middle: number, thick = 1) => {
  const from = o.rnd() * 6;
  const petals = 5 + Math.floor(o.rnd() * 2);
  o.line(Array.from({ length: petals * 6 + 1 }, (_, i) => {
    const a = from + (i / (petals * 6)) * Math.PI * 2;
    const k = r * (0.55 + 0.45 * Math.cos(petals * a - petals * from));
    return [x + Math.cos(a) * k, y + Math.sin(a) * k] as const;
  }), thick, color); // prettier-ignore
  o.ring(x, y, r * 0.12, 1, middle);
};
const star = (o: Hand, x: number, y: number, r: number, thick = 1, color = o.colors[0]!) =>
  o.line(crisp(Array.from({ length: 6 }, (_, i) => [x + Math.sin((i * 4 * Math.PI) / 5) * r, y - Math.cos((i * 4 * Math.PI) / 5) * r] as const)), thick, color); // prettier-ignore
const wave = (x0: number, x1: number, y: number, up: number, turns: number): Point[] =>
  Array.from({ length: turns * 5 + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / (turns * 5), y + Math.sin((i / 5) * Math.PI * 2) * up] as const);
const [GREEN, YELLOW, WHITE] = [[10, 11, 12], [8, 9, 28], [3, 29]]; // prettier-ignore
/** One of these if the tool has it, or the next in the hand. */
const some = (o: Hand, wanted: readonly number[], or = 1) => o.colors.find((c) => wanted.includes(c)) ?? o.colors[or % o.colors.length]!;

export const MOTIFS: readonly MotifDef[] = [
  {
    id: 'heart', what: 'a heart', kind: 'mark', w: 0.8, h: 0.75, weight: 0.8,
    draw(o) {
      const red = some(o, [5, 22, 4, 23, 27], 0);
      o.line(Array.from({ length: 25 }, (_, i) => {
        const a = (i / 24) * Math.PI * 2;
        return [0.4 + 0.0195 * 16 * Math.sin(a) ** 3, 0.34 - 0.02 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))] as const;
      }), 2, red);
    },
  },
  {
    id: 'flowers', what: 'some flowers', kind: 'mark', w: 1.5, h: 1.1, weight: 1.4,
    draw(o) {
      const n = 3 + Math.floor(o.rnd() * 3);
      for (let i = 0; i < n; i++) {
        const [x, y] = [0.18 + (i * 1.14) / (n - 1), 0.2 + o.rnd() * 0.3];
        o.line([[x, y + 0.1], [x + (o.rnd() - 0.5) * 0.08, 0.7], [x, 1.05]], 1, some(o, GREEN));
        if (o.rnd() < 0.7) o.line([[x, 0.85], [x + 0.08, 0.76], [x + 0.1, 0.68]], 1, some(o, GREEN));
        flower(o, x, y, 0.13 + o.rnd() * 0.04, o.colors.filter((c) => !GREEN.includes(c))[i % 4] ?? o.colors[0]!, some(o, YELLOW), 1);
      }
    },
  },
  {
    id: 'cat', what: 'a cat', kind: 'mark', w: 0.95, h: 0.95, weight: 1.2,
    draw(o) {
      o.line(crisp([[0.2, 0.42], [0.2, 0.1], [0.36, 0.24], [0.59, 0.24], [0.75, 0.1], [0.75, 0.42]]), 1);
      o.line([[0.2, 0.42], [0.17, 0.58], [0.26, 0.76], [0.475, 0.84], [0.69, 0.76], [0.78, 0.58], [0.75, 0.42]], 1);
      for (const x of [0.36, 0.59]) o.ring(x, 0.46, 0.035, 1, some(o, GREEN));
      o.line([[0.42, 0.62], [0.45, 0.66], [0.475, 0.6], [0.5, 0.66], [0.53, 0.62]], 0);
      for (const s of [-1, 1]) for (const y of [0.56, 0.62]) o.line([[0.475 + s * 0.15, 0.6], [0.475 + s * 0.42, y - 0.03 + (y - 0.56)]], 0);
    },
  },
  {
    id: 'bird', what: 'a bird', kind: 'mark', w: 1, h: 0.8,
    draw(o) {
      o.line([[0.2, 0.34], [0.32, 0.24], [0.46, 0.34], [0.7, 0.36], [0.92, 0.22], [0.8, 0.46], [0.56, 0.6], [0.34, 0.54], [0.24, 0.42], [0.2, 0.34]], 1);
      o.line([[0.2, 0.32], [0.07, 0.36], [0.22, 0.39]], 1, some(o, [7, 8, 28]));
      o.line([[0.44, 0.4], [0.62, 0.5], [0.72, 0.4]], 1, o.colors[1]);
      o.ring(0.31, 0.31, 0.014, 1, some(o, [0, 3], 2));
      for (const x of [0.44, 0.52]) o.line([[x, 0.58], [x - 0.02, 0.72], [x - 0.08, 0.74]], 0);
    },
  },
  {
    id: 'fish', what: 'a fish', kind: 'mark', w: 1.1, h: 0.6,
    draw(o) {
      o.line([[0.98, 0.14], [0.8, 0.3], [0.55, 0.46], [0.26, 0.42], [0.1, 0.3], [0.26, 0.17], [0.55, 0.13], [0.8, 0.3], [0.98, 0.46], [0.94, 0.3], [0.98, 0.14]], 1);
      o.ring(0.25, 0.26, 0.02, 1, o.colors[1]);
      for (const x of [0.4, 0.52, 0.64]) o.line([[x, 0.2], [x + 0.05, 0.3], [x, 0.4]], 0, o.colors[1]);
    },
  },
  {
    id: 'sun', what: 'a sun', kind: 'mark', w: 0.9, h: 0.9,
    draw(o) {
      const c = some(o, [7, 8, 9, 28], 0);
      o.ring(0.45, 0.45, 0.19, 2, c);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + o.rnd() * 0.15;
        o.line([[0.45 + Math.cos(a) * 0.27, 0.45 + Math.sin(a) * 0.27], [0.45 + Math.cos(a) * 0.4, 0.45 + Math.sin(a) * 0.4]], 1, c);
      }
      for (const x of [0.39, 0.51]) o.ring(x, 0.42, 0.012, 1, o.colors[1]);
      o.line([[0.37, 0.5], [0.45, 0.55], [0.53, 0.5]], 0, o.colors[1]);
    },
  },
  {
    id: 'moon', what: 'the moon and some stars', kind: 'mark', w: 1.2, h: 0.9,
    draw(o) {
      const c = some(o, [...YELLOW, ...WHITE], 0);
      o.line([[0.42, 0.12], [0.22, 0.22], [0.14, 0.45], [0.24, 0.68], [0.46, 0.78], [0.34, 0.6], [0.3, 0.42], [0.34, 0.25], [0.42, 0.12]], 1, c);
      for (const [x, y] of [[0.68, 0.24], [0.95, 0.42], [0.72, 0.64]] as const) star(o, x + o.rnd() * 0.08, y + o.rnd() * 0.06, 0.07 + o.rnd() * 0.04, 0, o.colors[1]);
    },
  },
  {
    id: 'house', what: 'a house with smoke coming out of it', kind: 'mark', w: 1, h: 1,
    draw(o) {
      o.line(crisp([[0.2, 0.9], [0.2, 0.5], [0.8, 0.5], [0.8, 0.9], [0.2, 0.9]]), 1);
      o.line(crisp([[0.12, 0.52], [0.5, 0.24], [0.88, 0.52]]), 1, o.colors[1]);
      o.line(crisp([[0.43, 0.9], [0.43, 0.68], [0.57, 0.68], [0.57, 0.9]]), 1, o.colors[2]);
      o.line(crisp([[0.27, 0.58], [0.37, 0.58], [0.37, 0.67], [0.27, 0.67], [0.27, 0.58]]), 0, o.colors[2]);
      o.line([[0.7, 0.36], [0.76, 0.27], [0.69, 0.2], [0.77, 0.12], [0.72, 0.05]], 0, some(o, [2, 1, 3]));
    },
  },
  {
    id: 'tree', what: 'a tree', kind: 'mark', w: 0.9, h: 1.1,
    draw(o) {
      o.line([[0.42, 1.04], [0.44, 0.8], [0.45, 0.6]], 2, some(o, [25, 24, 26, 27]));
      const leaf = some(o, GREEN, 0);
      o.line(Array.from({ length: 29 }, (_, i) => {
        const a = (i / 28) * Math.PI * 2;
        const r = 0.3 + 0.045 * Math.sin(a * 7);
        return [0.45 + Math.cos(a) * r, 0.4 + Math.sin(a) * r] as const;
      }), 1, leaf);
      for (let i = 0; i < 4; i++) o.ring(0.3 + o.rnd() * 0.3, 0.28 + o.rnd() * 0.26, 0.022, 1, some(o, [5, 4, 7, 27], 2));
    },
  },
  {
    id: 'boat', what: 'a boat', kind: 'mark', w: 1.2, h: 1, tags: ['until:digital'],
    draw(o) {
      o.line(crisp([[0.2, 0.66], [1, 0.66], [0.84, 0.84], [0.36, 0.84], [0.2, 0.66]]), 1);
      o.line([[0.58, 0.66], [0.58, 0.1]], 1);
      o.line([[0.6, 0.12], [0.86, 0.34], [0.92, 0.56], [0.6, 0.58]], 1, o.colors[1]);
      o.line(wave(0.08, 1.12, 0.92, 0.025, 4), 1, some(o, [17, 16, 14, 18, 13]));
    },
  },
  {
    id: 'spiral', what: 'a spiral', kind: 'mark', w: 0.8, h: 0.8, weight: 0.6,
    draw(o) {
      o.line(Array.from({ length: 38 }, (_, i) => [0.4 + Math.cos(i * 0.5) * i * 0.0092, 0.4 + Math.sin(i * 0.5) * i * 0.0092] as const), 1);
    },
  },
  {
    id: 'hands', what: 'a row of hands', kind: 'mark', w: 1.5, h: 0.6, tags: ['until:ancient'], weight: 2,
    draw(o) {
      for (let i = 0; i < 4; i++) {
        const [x, y, c] = [0.2 + i * 0.36, 0.38 + (o.rnd() - 0.5) * 0.08, o.colors[i % 2]!];
        o.ring(x, y, 0.045, 2, c);
        for (let k = 0; k < 5; k++) {
          const a = -2.6 + k * 0.5;
          o.line([[x + Math.cos(a) * 0.05, y + Math.sin(a) * 0.05], [x + Math.cos(a) * 0.14, y + Math.sin(a) * 0.15]], 1, c);
        }
      }
    },
  },
  {
    id: 'dragon', what: 'a dragon, or a very long dog', kind: 'mark', w: 1.7, h: 0.8, tags: ['from:ancient', 'until:renaissance'],
    draw(o) {
      o.line([[0.16, 0.3], [0.3, 0.2], [0.42, 0.3], [0.44, 0.48], [0.7, 0.52], [0.95, 0.46], [1.15, 0.56], [1.35, 0.5], [1.5, 0.3], [1.6, 0.36]], 2);
      o.line(crisp([[0.55, 0.46], [0.66, 0.14], [0.78, 0.36], [0.92, 0.12], [0.96, 0.42]]), 1, o.colors[1]);
      for (const x of [0.58, 0.72, 1.08, 1.22]) o.line([[x, 0.54], [x - 0.02, 0.72]], 1);
      o.ring(0.29, 0.27, 0.015, 1, o.colors[1]);
      for (const y of [0.26, 0.32, 0.38]) o.line([[0.14, 0.31], [0.03, y]], 0, some(o, [5, 7, 27, 28]));
    },
  },
  {
    id: 'rocket', what: 'a rocket', kind: 'mark', w: 0.8, h: 1.2, tags: ['from:digital'], weight: 0.8,
    draw(o) {
      o.line([[0.28, 0.8], [0.27, 0.45], [0.4, 0.1], [0.53, 0.45], [0.52, 0.8], [0.28, 0.8]], 1);
      o.ring(0.4, 0.44, 0.06, 1, o.colors[1]);
      for (const s of [-1, 1]) o.line(crisp([[0.4 + s * 0.12, 0.62], [0.4 + s * 0.27, 0.88], [0.4 + s * 0.12, 0.8]]), 1, o.colors[2]);
      o.line(crisp([[0.32, 0.86], [0.34, 1.04], [0.4, 0.94], [0.42, 1.14], [0.47, 0.94], [0.5, 1], [0.49, 0.86]]), 1, some(o, [7, 8, 5]));
    },
  },
  {
    id: 'planet', what: 'a planet with a ring', kind: 'mark', w: 1.2, h: 0.8, tags: ['from:digital'], weight: 0.8,
    draw(o) {
      o.ring(0.6, 0.4, 0.2, 2);
      o.line(Array.from({ length: 21 }, (_, i) => {
        const a = -0.6 + (i / 20) * 4.4;
        return [0.6 + Math.cos(a) * 0.46, 0.4 + Math.sin(a) * 0.1 - Math.cos(a) * 0.1] as const;
      }), 1, o.colors[1]);
      for (const [x, y] of [[0.15, 0.14], [1.04, 0.68]] as const) star(o, x, y, 0.06, 0, o.colors[2]);
    },
  },
  {
    id: 'mural', what: 'a fox under the stars', kind: 'mark', w: 2, h: 1.3, tags: ['from:electric'], weight: 0.6, broad: true,
    draw(o) {
      const fur = some(o, [7, 27, 28, 6], 0);
      for (const y of [0.71, 0.79, 0.87, 0.95]) o.line([[0.62, y], [1.38, y]], 3, fur);
      o.line(crisp([[0.6, 0.72], [0.58, 0.34], [0.84, 0.56], [1.16, 0.56], [1.42, 0.34], [1.4, 0.72]]), 2, fur);
      o.line([[0.6, 0.72], [0.7, 0.98], [1, 1.18], [1.3, 0.98], [1.4, 0.72]], 2, fur);
      o.line([[0.72, 0.98], [1, 1.12], [1.28, 0.98]], 2, some(o, WHITE));
      for (const x of [0.84, 1.16]) o.ring(x, 0.78, 0.03, 1, some(o, [0, 1, 16]));
      o.ring(1, 1.06, 0.03, 1, some(o, [0, 1, 16]));
      for (const [x, y] of [[0.2, 0.3], [0.42, 0.14], [1.02, 0.18], [1.62, 0.16], [1.82, 0.5], [0.24, 0.72]] as const) star(o, x, y, 0.05 + o.rnd() * 0.05, 0, some(o, [...YELLOW, ...WHITE]));
    },
  },
  {
    id: 'tag', what: 'a name', kind: 'tag', w: 0.8, h: 0.88,
    draw(o) {
      const wide = o.write(o.words[0] ?? '', 0.24, 0.26, SIZE.tag, 2);
      o.line([[0.2, 0.72], [0.24 + wide * 0.6, 0.69], [0.2 + wide, 0.75], [0.1 + wide, 0.8]], 1);
      const crown = o.rnd();
      if (crown < 0.4) o.line(crisp([[0.28, 0.2], [0.26, 0.06], [0.34, 0.13], [0.4, 0.03], [0.46, 0.13], [0.54, 0.06], [0.52, 0.2]]), 1, o.colors[1]);
      else if (crown < 0.7) star(o, 0.14 + wide, 0.14, 0.09, 1, o.colors[1]);
    },
  },
  {
    id: 'note', what: 'a few words', kind: 'note', w: 0.8, h: 0.55,
    draw(o) {
      const wide = o.words.map((row, i) => o.write(row, 0.24, 0.12 + i * LINE_M, SIZE.note, 1)).at(-1) ?? 0;
      if (o.rnd() < 0.5) o.line(wave(0.24, 0.16 + wide, o.h - 0.09, 0.012, 3), 0, o.colors[1]);
    },
  },
  {
    id: 'sign-flower', what: 'flowers', kind: 'sign', w: 0.5, h: 0.5, weight: 1.4,
    draw: (o) => flower(o, 0.25, 0.25, 0.2, some(o, [23, 6, 5, 20, 22, 18], 0), some(o, YELLOW), 2),
  },
  { id: 'sign-star', what: 'stars', kind: 'sign', w: 0.5, h: 0.5, draw: (o) => star(o, 0.25, 0.26, 0.19, 1, some(o, [...YELLOW, ...WHITE], 0)) },
  {
    id: 'sign-leaf', what: 'a green twig', kind: 'sign', w: 0.5, h: 0.5,
    draw(o) {
      const c = some(o, GREEN, 0);
      o.line([[0.08, 0.42], [0.25, 0.28], [0.42, 0.08]], 1, c);
      for (const [x, y] of [[0.17, 0.35], [0.27, 0.26], [0.35, 0.17]] as const) {
        o.line([[x, y], [x - 0.03, y - 0.1], [x + 0.02, y - 0.15]], 1, c);
        o.line([[x, y], [x + 0.1, y + 0.02], [x + 0.14, y - 0.02]], 1, c);
      }
    },
  },
  {
    id: 'sign-sun', what: 'little suns', kind: 'sign', w: 0.5, h: 0.5,
    draw(o) {
      const c = some(o, [8, 7, 28], 0);
      o.ring(0.25, 0.25, 0.08, 2, c);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        o.line([[0.25 + Math.cos(a) * 0.14, 0.25 + Math.sin(a) * 0.14], [0.25 + Math.cos(a) * 0.2, 0.25 + Math.sin(a) * 0.2]], 1, c);
      }
    },
  },
]; // prettier-ignore

export const WORDS: readonly WallWords[] = [
  { id: 'anywhere', lines: ['Look up', 'I was here', 'So were we', 'Be kind', 'Not today', 'Still here', 'Go home, it’s late', 'Ask me again', 'Good bread inside', 'Mind the step'] },
  { id: 'older', tags: ['until:renaissance'], lines: ['The ale is watered', 'Beware of the goose', 'Two eggs owed', 'It rained all of it'] },
  { id: 'wired', tags: ['from:digital'], lines: ['Call your mum', 'Free the pigeons', 'More trees', 'Slow down', 'This wall is a wall', 'Read a book', 'No more meetings'] },
  { id: 'later', tags: ['from:automated'], lines: ['Robots need naps', 'Which way is down', 'Water me'] },
]; // prettier-ignore
