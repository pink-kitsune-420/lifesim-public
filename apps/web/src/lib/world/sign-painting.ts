import type { SignPlate } from './open-world';
import { seededRandom, type PropPart } from './prop-parts';

// How a name gets onto its board: lettered by hand, cast, carved or printed, as people of that world would do it. A sign is
// a picture laid over the board, with the board itself showing through, so that a picture from anywhere else can hang there
// just as well.

export type Emblem =
  'mug' | 'book' | 'anvil' | 'gear' | 'cross' | 'coin' | 'shirt' | 'wheel' | 'leaf' | 'bed' | 'bag' | 'scales' | 'barrel' | 'cup' | 'drop' | 'star';

export interface SignLook {
  /** Colours of the letters, and of what is painted round them. */
  ink: string;
  edge: string;
  /** Under the letters, down and to the right; or a light rim, as on something cut into stone. */
  shade?: string;
  font: string;
  caps: boolean;
  border: 'none' | 'line' | 'double' | 'rivets' | 'runes';
  /** How unsteady the hand was, and how much the weather has taken off, 0 to 1. */
  wobble: number;
  wear: number;
  /** Has a light of its own at night. */
  lit: boolean;
}

const SANS = '"Helvetica Neue", Arial, "Liberation Sans", sans-serif';
const BOOK = 'Georgia, "Bitstream Charter", "Liberation Serif", serif';
const SLAB = 'Rockwell, "Roboto Slab", "Bitstream Charter", Georgia, serif';

const LOOKS: Record<string, readonly SignLook[]> = {
  modern: [
    { ink: '#fff6e2', edge: '#fff6e2', font: `700 {} ${SANS}`, caps: false, border: 'none', wobble: 0, wear: 0, lit: true },
    { ink: '#f6e3b4', edge: '#f6e3b4', shade: '#00000066', font: `700 {} ${BOOK}`, caps: false, border: 'line', wobble: 0.1, wear: 0.15, lit: false },
    { ink: '#ffffff', edge: '#ffd27a', font: `600 {} ${SANS}`, caps: true, border: 'line', wobble: 0, wear: 0.08, lit: true },
    {
      ink: '#f4efe4',
      edge: '#e2b98a',
      shade: '#00000059',
      font: `italic 700 {} ${BOOK}`,
      caps: false,
      border: 'double',
      wobble: 0.25,
      wear: 0.2,
      lit: false,
    },
  ],
  medieval: [
    { ink: '#ecd8a4', edge: '#b8894a', shade: '#1a0f0888', font: `700 {} ${BOOK}`, caps: false, border: 'line', wobble: 1, wear: 0.55, lit: false },
    {
      ink: '#e8dcc0',
      edge: '#9d4a37',
      shade: '#1a0f0888',
      font: `700 {} ${BOOK}`,
      caps: true,
      border: 'double',
      wobble: 0.8,
      wear: 0.65,
      lit: false,
    },
    {
      ink: '#dcc07a',
      edge: '#7d8f5a',
      shade: '#1a0f0888',
      font: `italic 700 {} ${BOOK}`,
      caps: false,
      border: 'none',
      wobble: 1,
      wear: 0.45,
      lit: false,
    },
  ],
  industrial: [
    {
      ink: '#f0dca6',
      edge: '#c8a45a',
      shade: '#000000aa',
      font: `700 {} ${SLAB}`,
      caps: true,
      border: 'double',
      wobble: 0.15,
      wear: 0.4,
      lit: false,
    },
    { ink: '#f4f0e6', edge: '#f4f0e6', font: `700 {} ${SLAB}`, caps: true, border: 'line', wobble: 0, wear: 0.3, lit: false },
  ],
  steampunk: [
    { ink: '#e9bd6c', edge: '#c08a3e', shade: '#1d0f05cc', font: `700 {} ${SLAB}`, caps: true, border: 'rivets', wobble: 0, wear: 0.2, lit: false },
    {
      ink: '#f3dcae',
      edge: '#c08a3e',
      shade: '#1d0f05cc',
      font: `italic 700 {} ${BOOK}`,
      caps: false,
      border: 'rivets',
      wobble: 0.1,
      wear: 0.25,
      lit: false,
    },
  ],
  arcane: [
    { ink: '#dfe4f6', edge: '#8fdcf0', shade: '#0b0a1ccc', font: `700 {} ${BOOK}`, caps: false, border: 'runes', wobble: 0, wear: 0.1, lit: true },
  ],
  solarpunk: [
    {
      ink: '#3a2412',
      edge: '#4f7a45',
      shade: '#ffe9c455',
      font: `600 {} ${SANS}`,
      caps: false,
      border: 'line',
      wobble: 0.35,
      wear: 0.15,
      lit: false,
    },
    { ink: '#2f4a2c', edge: '#2f4a2c', shade: '#ffe9c455', font: `700 {} ${BOOK}`, caps: false, border: 'none', wobble: 0.6, wear: 0.2, lit: false },
  ],
  ruined: [{ ink: '#d8d2c0', edge: '#a65b3c', font: `700 {} ${SANS}`, caps: true, border: 'none', wobble: 1.3, wear: 0.9, lit: false }],
  primitive: [{ ink: '#2a1b10', edge: '#8a3f28', font: `700 {} ${BOOK}`, caps: false, border: 'none', wobble: 1.5, wear: 0.6, lit: false }],
};
const LATER: SignLook = { ink: '#e8fbff', edge: '#5fdcff', font: `600 {} ${SANS}`, caps: false, border: 'line', wobble: 0, wear: 0, lit: true };

/** How this place's sign is made. The same place always has the same one. */
export function signLook(kit: string, seed: number, home = false): SignLook {
  const all = LOOKS[kit] ?? [LATER];
  const look = all[seed % all.length]!;
  // Nobody has a lit sign over their own front door.
  return home && look.lit ? { ...look, lit: false } : look;
}

const BY_KIND: Record<string, Emblem> = {
  pub: 'mug',
  inn: 'mug',
  tavern: 'mug',
  cafe: 'cup',
  library: 'book',
  college: 'book',
  school: 'book',
  smithy: 'anvil',
  garage: 'gear',
  workshop: 'gear',
  factory: 'gear',
  office: 'gear',
  clinic: 'cross',
  hospital: 'cross',
  pharmacy: 'cross',
  bank: 'coin',
  'clothes-shop': 'shirt',
  tailor: 'shirt',
  depot: 'wheel',
  stable: 'wheel',
  hostel: 'bed',
  hotel: 'bed',
  shop: 'bag',
  market: 'bag',
  courthouse: 'scales',
  bathhouse: 'drop',
  laundrette: 'drop',
  barn: 'leaf',
  mill: 'leaf',
  guildhall: 'star',
  castle: 'star',
};
/** The little picture for what goes on inside; for those who couldn't read, it was the sign. */
export function emblemOf(kind: string | undefined, kit: string): Emblem | null {
  const found = BY_KIND[kind ?? ''];
  if (!found) return null;
  // What an office does depends on when it is.
  if (kind === 'office' && kit !== 'industrial' && kit !== 'steampunk') return null;
  if (kind === 'shop' && kit === 'medieval') return 'barrel';
  return found;
}

type Pen = CanvasRenderingContext2D;
/** Draws an emblem in a square from -1 to 1. */
function drawEmblem(c: Pen, what: Emblem): void {
  const line = (...p: number[]) => {
    c.beginPath();
    for (let i = 0; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!);
  };
  const ring = (x: number, y: number, r: number, from = 0, to = Math.PI * 2) => {
    c.beginPath();
    c.arc(x, y, r, from, to);
  };
  c.lineWidth = 0.16;
  c.lineJoin = c.lineCap = 'round';
  switch (what) {
    case 'mug':
    case 'cup': {
      const [top, foot] = what === 'mug' ? [0.55, 0.5] : [0.62, 0.36];
      line(-top, -0.45, top - 0.1, -0.45, foot - 0.1, 0.75, -foot, 0.75);
      c.closePath();
      c.fill();
      ring(what === 'mug' ? 0.48 : 0.46, 0.08, 0.32, -1.3, 1.5);
      c.stroke();
      if (what === 'mug') for (const x of [-0.36, -0.05, 0.24]) (ring(x, -0.52, 0.22), c.fill());
      else for (const x of [-0.25, 0.12]) (line(x, -0.62, x + 0.1, -0.78, x, -0.94), c.stroke());
      break;
    }
    case 'book':
      line(0, -0.45, -0.85, -0.62, -0.85, 0.5, 0, 0.68, 0.85, 0.5, 0.85, -0.62);
      c.closePath();
      c.stroke();
      line(0, -0.45, 0, 0.68);
      c.stroke();
      for (const y of [-0.2, 0.08]) for (const k of [-1, 1]) (line(k * 0.62, y - 0.08, k * 0.22, y), c.stroke());
      break;
    case 'anvil':
      line(-0.95, -0.42, 0.8, -0.42, 0.8, -0.05, 0.28, 0.08, 0.28, 0.36, 0.6, 0.72, -0.5, 0.72, -0.2, 0.36, -0.2, 0.08, -0.55, -0.02);
      c.closePath();
      c.fill();
      break;
    case 'gear':
      ring(0, 0, 0.52);
      c.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        line(Math.cos(a) * 0.62, Math.sin(a) * 0.62, Math.cos(a) * 0.84, Math.sin(a) * 0.84);
        c.lineWidth = 0.24;
        c.lineCap = 'butt';
        c.stroke();
      }
      ring(0, 0, 0.16);
      c.fill();
      break;
    case 'wheel':
      ring(0, 0, 0.78);
      c.stroke();
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI;
        line(Math.cos(a) * 0.74, Math.sin(a) * 0.74, -Math.cos(a) * 0.74, -Math.sin(a) * 0.74);
        c.lineWidth = 0.1;
        c.stroke();
      }
      ring(0, 0, 0.2);
      c.fill();
      break;
    case 'cross':
      c.fillRect(-0.24, -0.75, 0.48, 1.5);
      c.fillRect(-0.75, -0.24, 1.5, 0.48);
      break;
    case 'coin':
      for (const [x, y] of [
        [0, -0.38],
        [-0.42, 0.34],
        [0.42, 0.34],
      ] as const)
        (ring(x, y, 0.34), c.fill());
      break;
    case 'shirt':
      line(-0.32, -0.7, -0.92, -0.32, -0.7, 0.06, -0.46, -0.08, -0.46, 0.76, 0.46, 0.76, 0.46, -0.08, 0.7, 0.06, 0.92, -0.32, 0.32, -0.7, 0, -0.48);
      c.closePath();
      c.fill();
      break;
    case 'leaf':
      c.beginPath();
      c.moveTo(-0.7, 0.7);
      c.quadraticCurveTo(-0.85, -0.7, 0.8, -0.78);
      c.quadraticCurveTo(0.75, 0.75, -0.5, 0.5);
      c.fill();
      break;
    case 'bed':
      line(-0.88, -0.5, -0.88, 0.6);
      c.stroke();
      line(-0.88, 0.25, 0.88, 0.25, 0.88, 0.6);
      c.stroke();
      c.fillRect(-0.3, -0.12, 1.16, 0.32);
      ring(-0.55, -0.05, 0.2);
      c.fill();
      break;
    case 'bag':
      line(-0.62, -0.25, 0.62, -0.25, 0.74, 0.8, -0.74, 0.8);
      c.closePath();
      c.fill();
      ring(0, -0.28, 0.34, Math.PI, 0);
      c.stroke();
      break;
    case 'scales':
      line(0, -0.8, 0, 0.75);
      c.stroke();
      line(-0.75, -0.5, 0.75, -0.5);
      c.stroke();
      line(-0.4, 0.78, 0.4, 0.78);
      c.stroke();
      for (const k of [-1, 1]) (ring(k * 0.7, -0.05, 0.3, 0, Math.PI), c.closePath(), c.fill());
      break;
    case 'barrel':
      c.beginPath();
      c.moveTo(-0.45, -0.8);
      c.quadraticCurveTo(-0.85, 0, -0.45, 0.8);
      c.lineTo(0.45, 0.8);
      c.quadraticCurveTo(0.85, 0, 0.45, -0.8);
      c.closePath();
      c.stroke();
      for (const y of [-0.35, 0.35]) (line(-0.6, y, 0.6, y), c.stroke());
      break;
    case 'drop':
      c.beginPath();
      c.moveTo(0, -0.9);
      c.bezierCurveTo(0.9, 0.1, 0.6, 0.8, 0, 0.8);
      c.bezierCurveTo(-0.6, 0.8, -0.9, 0.1, 0, -0.9);
      c.fill();
      break;
    case 'star':
      line(
        ...Array.from({ length: 10 }, (_, i) => [
          Math.sin((i * Math.PI) / 5) * (i % 2 ? 0.38 : 0.9),
          -Math.cos((i * Math.PI) / 5) * (i % 2 ? 0.38 : 0.9),
        ]).flat(),
      );
      c.closePath();
      c.fill();
      break;
  }
}

function emblemAt(c: Pen, what: Emblem, x: number, y: number, r: number, look: SignLook, turn: number): void {
  for (const [colour, off] of [
    [look.shade, r * 0.09],
    [look.ink, 0],
  ] as const) {
    if (!colour) continue;
    c.save();
    c.translate(x + off, y + off);
    c.rotate(turn);
    c.scale(r, r);
    c.fillStyle = c.strokeStyle = colour;
    drawEmblem(c, what);
    c.restore();
  }
}

/** Takes the paint off again in flecks and scratches: more where rain runs, along the lower edge. */
function weather(c: Pen, w: number, h: number, wear: number, rnd: () => number): void {
  if (wear <= 0) return;
  c.save();
  c.globalCompositeOperation = 'destination-out';
  for (let i = Math.round((w * h * wear) / 260); i > 0; i--) {
    c.globalAlpha = 0.25 + rnd() * 0.6;
    const y = h * (1 - rnd() ** 1.5);
    c.beginPath();
    c.ellipse(rnd() * w, y, h * (0.006 + rnd() * 0.022), h * (0.005 + rnd() * 0.014), rnd() * 3, 0, Math.PI * 2);
    c.fill();
  }
  c.lineWidth = h * 0.012;
  for (let i = Math.round(wear * 9); i > 0; i--) {
    c.globalAlpha = 0.5;
    const [x, y] = [rnd() * w, rnd() * h];
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + h * (0.3 + rnd() * 0.7), y + h * (rnd() - 0.5) * 0.12);
    c.stroke();
  }
  c.restore();
}

/** Paints a name to fill a board of `w` by `h` pixels, between two emblems or two of whatever `emblem` paints there. */
export function paintName(
  c: Pen,
  w: number,
  h: number,
  name: string,
  look: SignLook,
  emblem: Emblem | ((x: number, y: number, r: number) => void) | null,
  seed: number,
): void {
  const rnd = seededRandom(seed);
  const text = look.caps ? name.toUpperCase() : name;
  const rim = h * 0.09;
  c.strokeStyle = c.fillStyle = look.edge;
  if (look.border === 'line' || look.border === 'double') {
    c.lineWidth = h * 0.028;
    c.strokeRect(rim, rim, w - rim * 2, h - rim * 2);
    if (look.border === 'double') {
      c.lineWidth = h * 0.012;
      c.strokeRect(rim * 1.6, rim * 1.6, w - rim * 3.2, h - rim * 3.2);
    }
  } else if (look.border === 'rivets') {
    for (const x of [rim * 1.5, w - rim * 1.5])
      for (const y of [rim * 1.5, h - rim * 1.5]) {
        c.beginPath();
        c.arc(x, y, h * 0.05, 0, Math.PI * 2);
        c.fill();
      }
  } else if (look.border === 'runes') {
    c.lineWidth = h * 0.02;
    for (const y of [rim, h - rim]) {
      c.beginPath();
      c.moveTo(rim * 2, y);
      c.lineTo(w - rim * 2, y);
      c.stroke();
    }
    for (const x of [rim * 1.4, w - rim * 1.4]) {
      c.beginPath();
      c.moveTo(x, h * 0.3);
      c.lineTo(x + h * 0.06, h / 2);
      c.lineTo(x, h * 0.7);
      c.lineTo(x - h * 0.06, h / 2);
      c.closePath();
      c.stroke();
    }
  }

  // As large as fits: between the edges, and between the two emblems.
  const [side, r] = [rim * 2.6, h * 0.27];
  const room = w - side * 2 - (emblem ? r * 5 : 0);
  let size = h * (look.border === 'none' ? 0.62 : 0.54);
  c.font = look.font.replace('{}', `${size}px`);
  const wide = c.measureText(text).width;
  if (wide > room) {
    size *= room / wide;
    c.font = look.font.replace('{}', `${size}px`);
  }
  const total = c.measureText(text).width;
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';
  const [x0, base] = [(w - total) / 2, h / 2 + size * 0.35];
  const steady = look.wobble * size;
  let done = '';
  for (const letter of text) {
    const x = x0 + c.measureText(done).width;
    done += letter;
    const [dy, turn, grow] = [(rnd() - 0.5) * steady * 0.075, (rnd() - 0.5) * look.wobble * 0.07, 1 + (rnd() - 0.5) * look.wobble * 0.06];
    if (letter === ' ') continue;
    for (const [colour, off] of [
      [look.shade, size * 0.05],
      [look.ink, 0],
    ] as const) {
      if (!colour) continue;
      c.save();
      c.translate(x + off, base + dy + off);
      c.rotate(turn);
      c.scale(1, grow);
      c.fillStyle = colour;
      c.fillText(letter, 0, 0);
      c.restore();
    }
  }
  if (emblem) {
    const out = Math.min(w / 2 - side - r, total / 2 + r * 1.9);
    for (const k of [-1, 1]) {
      if (typeof emblem === 'function') emblem(w / 2 + k * out, h / 2, r);
      else emblemAt(c, emblem, w / 2 + k * out, h / 2, r, look, (rnd() - 0.5) * look.wobble * 0.1);
    }
  }
  weather(c, w, h, look.wear, rnd);
}

/** Paints the picture for a sign that hangs over the pavement. */
export function paintHanging(c: Pen, w: number, h: number, look: SignLook, emblem: Emblem, seed: number): void {
  const rnd = seededRandom(seed);
  c.strokeStyle = look.edge;
  c.lineWidth = h * 0.035;
  c.strokeRect(w * 0.07, h * 0.07, w * 0.86, h * 0.86);
  emblemAt(c, emblem, w / 2, h / 2, h * 0.3, look, 0);
  weather(c, w, h, look.wear, rnd);
}

/** The arm and the board of a sign that hangs out over the pavement: from the wall at (x, z), `y` its lower edge. */
export function hangingSign(x: number, y: number, z: number, wood: string, iron: string): PropPart[] {
  const part = (p: Omit<PropPart, 's' | 'x'>): PropPart => ({ s: 'box', x, ...p });
  return [
    part({ y: y + 0.82, z: z + 0.42, w: 0.05, h: 0.05, d: 0.84, c: iron }),
    part({ y: y + 0.6, z: z + 0.03, w: 0.05, h: 0.3, d: 0.05, c: iron }),
    ...[0.24, 0.68].map((d) => part({ y: y + 0.66, z: z + d, w: 0.02, h: 0.17, d: 0.02, c: iron })),
    { ...part({ y, z: z + 0.46, w: 0.05, h: 0.66, d: 0.66, c: wood }), hangs: true },
  ];
}

interface PostLook {
  post: string;
  board: string;
  /** Of the letters and the line round them. */
  ink: string;
  font: string;
  caps?: boolean;
  wobble: number;
  wear: number;
  wood?: true;
  tip?: string;
}
const POSTS: Record<string, PostLook> = {
  modern: { post: '#5b636b', board: '#22577a', ink: '#ffffff', font: `600 {} ${SANS}`, wobble: 0, wear: 0 },
  medieval: { post: '#5a3f2b', board: '#7d5a3c', ink: '#f0dfb4', font: `700 {} ${BOOK}`, wobble: 1, wear: 0.5, wood: true },
  industrial: { post: '#2a2e33', board: '#22262a', ink: '#efe6cf', font: `700 {} ${SLAB}`, caps: true, wobble: 0, wear: 0.3, tip: '#2a2e33' },
  steampunk: { post: '#5b4634', board: '#4a321a', ink: '#e9bd6c', font: `700 {} ${SLAB}`, caps: true, wobble: 0, wear: 0.2, tip: '#b27c35' },
  arcane: { post: '#cfc9ba', board: '#2f2b4a', ink: '#dfe4f6', font: `700 {} ${BOOK}`, wobble: 0, wear: 0.1, tip: '#67c7dc' },
  solarpunk: { post: '#8a6440', board: '#e4d3a8', ink: '#2f4a2c', font: `600 {} ${SANS}`, wobble: 0.3, wear: 0.15, wood: true },
};
POSTS.ruined = { ...POSTS.modern!, board: '#56707c', wobble: 0, wear: 0.9 };
/** Kits whose streets are laid out and have names on posts. */
export const hasStreetSigns = (kit: string): boolean => kit in POSTS;

/** A post at a corner with a plate for the street that goes east and one for the street that goes south. */
export function streetSignPost(kit: string, across: string, down: string): { parts: PropPart[]; plates: SignPlate[] } {
  const look = POSTS[kit] ?? POSTS.modern!;
  const [thick, t] = [look.wood ? 0.13 : 0.08, 0.04];
  const wide = (text: string) => Math.max(0.9, Math.min(1.9, text.length * 0.095 + 0.22));
  const wood = look.wood ? { finish: 'boards' as const } : {};
  const plates: SignPlate[] = [
    // Held at one end, like a flag, or by the middle.
    { text: across, kit, x: look.wood ? wide(across) / 2 - 0.1 : 0, y: 2.62, z: look.wood ? thick / 2 + t / 2 : 0, w: wide(across), h: 0.25, t },
    {
      text: down,
      kit,
      x: look.wood ? thick / 2 + t / 2 : 0,
      y: 2.33,
      z: look.wood ? wide(down) / 2 - 0.1 : 0,
      w: wide(down),
      h: 0.25,
      t,
      across: true,
    },
  ];
  const parts: PropPart[] = [
    { s: 'box', x: 0, y: 0, z: 0, w: thick, h: look.wood ? 2.95 : 2.62, d: thick, c: look.post, ...wood },
    ...plates.map((p): PropPart => ({
      s: 'box',
      x: p.x,
      y: p.y,
      z: p.z,
      w: p.across ? p.t : p.w,
      h: p.h,
      d: p.across ? p.w : p.t,
      c: look.board,
      ...wood,
    })),
  ];
  if (look.tip) parts.push({ s: 'cyl', x: 0, y: 2.87, z: 0, w: 0.12, h: 0.16, d: 0.12, c: look.tip, taper: 0.2 });
  return { parts, plates };
}

/** Writes a street's name, or where a road leads, to fill a plate. */
export function paintPlate(c: Pen, w: number, h: number, text: string, kit: string, seed: number): void {
  const { ink, font, caps, wobble, wear } = POSTS[kit] ?? POSTS.modern!;
  paintName(c, w, h, text, { ink, edge: ink, font, caps: !!caps, border: 'line', wobble, wear, lit: false }, null, seed);
}
