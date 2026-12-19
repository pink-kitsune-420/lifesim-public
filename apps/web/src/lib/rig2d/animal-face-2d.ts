import { mixHexColors as mix, rgbaOf as alpha } from './anime-style-helpers';

/**
 * Animal muzzles for the illustrated 2D head. A muzzle is a short loft of cross-sections running forward from the
 * face, so the front, three-quarter and side views all come from one shape: it is projected at the head's turn and
 * drawn as the outline around the sections. Units are the portrait's head frame: radius 100, +x toward the facing
 * side, +y down, eyes on y = 4.
 */
export interface MuzzleSpec {
  kind: 'canine' | 'feline' | 'equine' | 'reptile' | 'rodent';
  /** Forward depth, centre height, half-width and half-height of each section, root first. */
  sections: readonly (readonly [number, number, number, number])[];
}

const CANINE: MuzzleSpec = {
  kind: 'canine',
  sections: [
    [52, 34, 30, 24],
    [88, 38, 22, 19],
    [116, 41, 16, 14],
  ],
};
const SPECS: Partial<Record<string, MuzzleSpec>> = {
  'muzzle-canine': CANINE,
  werewolf: CANINE,
  raccoon: {
    kind: 'canine',
    sections: [
      [55, 36, 27, 21],
      [96, 41, 12, 10],
    ],
  },
  bat: {
    kind: 'canine',
    sections: [
      [58, 37, 25, 19],
      [82, 40, 15, 12],
    ],
  },
  'muzzle-feline': {
    kind: 'feline',
    sections: [
      [58, 38, 27, 19],
      [80, 41, 21, 15],
    ],
  },
  'muzzle-equine': {
    kind: 'equine',
    sections: [
      [48, 26, 31, 30],
      [100, 42, 27, 26],
      [138, 58, 25, 24],
    ],
  },
  'snout-reptilian': {
    kind: 'reptile',
    sections: [
      [52, 30, 30, 23],
      [96, 36, 22, 19],
      [128, 40, 16, 15],
    ],
  },
  'snout-draconic': {
    kind: 'reptile',
    sections: [
      [50, 30, 33, 26],
      [100, 36, 24, 20],
      [136, 40, 18, 16],
    ],
  },
  mouse: {
    kind: 'rodent',
    sections: [
      [55, 38, 24, 18],
      [104, 42, 8, 7],
    ],
  },
  rat: {
    kind: 'rodent',
    sections: [
      [55, 37, 25, 19],
      [112, 42, 8, 7],
    ],
  },
};

/** The muzzle a head morph wears in the drawing, or null for a face without one (human, kemonomimi, beak). */
export function muzzleSpecFor(headMorph: string): MuzzleSpec | null {
  return SPECS[headMorph] ?? null;
}

/** Heads drawn with animal ears in place of human ones. Kemonomimi keeps a human face but not four ears. */
export function hidesHumanEars(headMorph: string): boolean {
  return headMorph in SPECS || headMorph === 'kemonomimi';
}

type Point = readonly [number, number];

/** The convex outline of the muzzle seen at turn `t` (|sin yaw|), as screen points in the head frame. */
export function muzzleOutline(spec: MuzzleSpec, t: number): Point[] {
  const across = Math.sqrt(Math.max(0, 1 - t * t));
  const points: Point[] = [];
  for (const [z, cy, w, h] of spec.sections)
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      // A section is a ring across the forward axis: its width shows across the face, its depth along the turn.
      points.push([Math.cos(a) * w * across + z * t, cy + Math.sin(a) * h]);
    }
  return hull(points);
}

function hull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Point[] = [],
    upper: Point[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop();
    lower.push(p);
  }
  for (const p of sorted.reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

export interface MuzzleInk {
  skin: string;
  edge: string;
  dark: string;
  weight: number;
  zScale: number;
  smile: number;
  open: number;
  /** The face silhouette: the muzzle's outline is inked only outside it and is a soft crease inside. */
  face?: Path2D;
}

/** Draws the muzzle, nose and mouth into a context already in the portrait's head frame. */
export function drawMuzzle(c: CanvasRenderingContext2D, spec: MuzzleSpec, t: number, ink: MuzzleInk) {
  const { skin, edge, dark, weight, zScale, smile, open, face } = ink;
  const outline = muzzleOutline(spec, t);
  const across = Math.sqrt(Math.max(0, 1 - t * t));
  const tip = spec.sections[spec.sections.length - 1]!;
  const root = spec.sections[0]!;
  const tipX = tip[0] * t,
    tipY = tip[1];
  const base =
    spec.kind === 'equine'
      ? mix(skin, '#fff1e4', 0.12)
      : spec.kind === 'reptile'
        ? mix(skin, '#fff6d8', 0.18)
        : mix(skin, '#fff6ea', spec.kind === 'feline' ? 0.5 : 0.42);
  const path = new Path2D();
  // Rounded through the midpoints, so the hull reads as a soft snout rather than a polygon.
  const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const first = mid(outline[outline.length - 1]!, outline[0]!);
  path.moveTo(first[0], first[1]);
  outline.forEach((p, i) => {
    const m = mid(p, outline[(i + 1) % outline.length]!);
    path.quadraticCurveTo(p[0], p[1], m[0], m[1]);
  });
  path.closePath();
  // A soft cast shadow under the jaw seats the muzzle on the face.
  c.save();
  c.translate(2 + t * 3, 6);
  c.fillStyle = alpha(mix(skin, dark, 0.55), 0.22);
  c.fill(path);
  c.restore();
  const g = c.createLinearGradient(0, root[1] - root[3], 0, tipY + tip[3] + 8);
  g.addColorStop(0, mix(base, '#ffffff', 0.12));
  g.addColorStop(1, mix(base, dark, 0.14));
  c.fillStyle = g;
  c.fill(path);
  if (weight > 0) {
    c.save();
    if (face) {
      const outside = new Path2D();
      outside.rect(-400, -400, 800, 800);
      outside.addPath(face);
      c.clip(outside, 'evenodd');
    }
    c.strokeStyle = edge;
    c.lineWidth = weight;
    c.stroke(path);
    c.restore();
    if (face) {
      c.save();
      c.clip(face);
      c.strokeStyle = alpha(edge, 0.28);
      c.lineWidth = weight * 0.7;
      c.stroke(path);
      c.restore();
    }
  }
  // The bridge catches the light from between the eyes to the nose.
  c.strokeStyle = alpha('#ffffff', 0.35);
  c.lineWidth = 3.2 * zScale;
  c.beginPath();
  c.moveTo(root[0] * t, root[1] - root[3] * 0.72);
  c.quadraticCurveTo(((root[0] + tip[0]) / 2) * t, (root[1] - root[3] + tipY - tip[3]) / 2 - 2, tipX, tipY - tip[3] * 0.8);
  c.stroke();

  const noseY = tipY - tip[3] * (spec.kind === 'equine' ? 0.05 : 0.42);
  const noseX = tipX + t * tip[2] * 0.45;
  const nostril = (dx: number, w: number, h: number, color: string, tilt = 0) => {
    c.beginPath();
    c.ellipse(noseX + dx, noseY, w, h, tilt, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
  };
  if (spec.kind === 'canine' || spec.kind === 'feline' || spec.kind === 'rodent') {
    // The nose pad: a rounded inverted triangle, dark for dogs and wolves, pink for cats and rodents.
    const w = (spec.kind === 'canine' ? tip[2] * 0.9 : tip[2] * 0.55) * (0.45 + 0.55 * across) + t * 3;
    const h = spec.kind === 'canine' ? tip[3] * 0.55 : tip[3] * 0.45;
    const padColor = spec.kind === 'canine' ? mix(dark, '#2a2230', 0.4) : '#d98a92';
    c.beginPath();
    c.moveTo(noseX - w, noseY - h * 0.55);
    c.quadraticCurveTo(noseX, noseY - h * 1.05, noseX + w, noseY - h * 0.55);
    c.quadraticCurveTo(noseX + w * 0.7, noseY + h * 0.75, noseX, noseY + h * 0.8);
    c.quadraticCurveTo(noseX - w * 0.7, noseY + h * 0.75, noseX - w, noseY - h * 0.55);
    c.fillStyle = padColor;
    c.fill();
    if (weight > 0) {
      c.strokeStyle = edge;
      c.lineWidth = weight * 0.6;
      c.stroke();
    }
    c.beginPath();
    c.ellipse(noseX - w * 0.3, noseY - h * 0.35, w * 0.28, h * 0.18, -0.2, 0, Math.PI * 2);
    c.fillStyle = alpha('#ffffff', 0.45);
    c.fill();
  } else {
    // Horses and reptiles show nostrils on the snout itself: a horse's are wide-set commas flaring outward.
    const equine = spec.kind === 'equine';
    const spread = tip[2] * (equine ? 0.74 : 0.4) * across;
    const nw = equine ? 4.2 : 2.6,
      nh = equine ? 8 : 2;
    const color = mix(dark, skin, 0.25);
    if (across > 0.25) for (const s of [-1, 1]) nostril(s * spread, nw * (0.5 + 0.5 * across), nh, color, equine ? -s * 0.45 : 0);
    else nostril(-2, nw * 0.6, nh, color, equine ? 0.4 : 0);
  }

  // The mouth: from under the nose down the philtrum, then back along the jaw on each visible side.
  const mouthY = tipY + tip[3] * 0.62;
  const lift = -smile * 5;
  const lineColor = mix(edge, '#8f2f42', 0.25);
  c.strokeStyle = lineColor;
  c.lineWidth = 2.1 * zScale;
  c.beginPath();
  if (spec.kind !== 'equine' && spec.kind !== 'reptile') {
    c.moveTo(noseX, noseY + tip[3] * 0.4);
    c.lineTo(noseX - t * 2, mouthY);
  }
  const back = root[0] * t * 0.85;
  for (const s of across > 0.3 ? [-1, 1] : [-1]) {
    // s = -1 runs back toward the cheek on the near side; +1 is the far side seen only from the front.
    const cornerX = s < 0 ? (t > 0.3 ? back : -root[2] * 0.62 * across) : root[2] * 0.62 * across + tipX * 0.5;
    c.moveTo(noseX - t * 2, mouthY);
    c.quadraticCurveTo((noseX + cornerX) / 2, mouthY + 4 + open * 4, cornerX, mouthY + lift);
  }
  c.stroke();
  if (open > 0.06) {
    const depth = open * (spec.kind === 'equine' ? 16 : 13);
    c.beginPath();
    c.moveTo(noseX - tip[2] * 0.6 * across - t * 10, mouthY + 1);
    c.quadraticCurveTo(noseX, mouthY + depth * 2, noseX + tip[2] * 0.6 * across + t * 4, mouthY + 1);
    c.closePath();
    c.fillStyle = '#612339';
    c.fill();
    c.beginPath();
    c.ellipse(noseX - t * 3, mouthY + depth * 0.9, tip[2] * 0.35 * across + 3, depth * 0.35, 0, 0, Math.PI * 2);
    c.fillStyle = '#ed7881';
    c.fill();
  }
  // Whisker pads and whiskers for cats and rodents.
  if (spec.kind === 'feline' || spec.kind === 'rodent') {
    c.strokeStyle = alpha(edge, 0.55);
    c.lineWidth = 1.1 * zScale;
    for (const s of across > 0.3 ? [-1, 1] : [-1])
      for (const k of [-1, 0, 1]) {
        const x0 = noseX + s * tip[2] * 0.55 * across - (s < 0 ? t * 6 : 0);
        const y0 = mouthY - 4 + k * 3;
        c.beginPath();
        c.moveTo(x0, y0);
        c.quadraticCurveTo(x0 + s * 18 * (0.4 + across) - t * 10, y0 - 1 + k * 2, x0 + s * 34 * (0.4 + across) - t * 22, y0 + k * 6);
        c.stroke();
      }
  }
}
