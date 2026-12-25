import { hidesHumanEarsForHead, type RigPalette } from '@lifesim/bundled';
import { HUMAN_MOUTH_BELOW } from '../rig3d/muzzle-fit';
import { mixHexColors as mix, rgbaOf as alpha } from './anime-style-helpers';

/**
 * Animal muzzles for the illustrated 2D head. A muzzle is a short loft of cross-sections running forward from the
 * face, so the front, three-quarter and side views all come from one shape: it is projected at the head's turn and
 * drawn as the outline around the sections. Units are the portrait's head frame: radius 100, +x toward the facing
 * side, +y down, eyes on y = 4.
 */
export interface MuzzleSpec {
  kind: 'canine' | 'feline' | 'equine' | 'bovine' | 'reptile' | 'rodent';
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
  bovine: {
    kind: 'bovine',
    sections: [
      [50, 32, 34, 26],
      [88, 39, 31, 22],
      [108, 43, 28, 20],
    ],
  },
  kobold: {
    kind: 'reptile',
    sections: [
      [52, 32, 28, 21],
      [88, 37, 20, 17],
      [112, 40, 15, 13],
    ],
  },
  'muzzle-lagomorph': {
    kind: 'rodent',
    sections: [
      [56, 38, 25, 19],
      [94, 41, 13, 11],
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

/** The muzzle this character wears: none when they chose a human face, and shorter with less snout. */
export function muzzleSpecOf(pal: Pick<RigPalette, 'snoutScale'>, headMorph: string): MuzzleSpec | null {
  const spec = muzzleSpecFor(headMorph);
  const amount = pal.snoutScale ?? 1;
  if (!spec || amount < HUMAN_MOUTH_BELOW) return null;
  if (amount === 1) return spec;
  const reach = (depth: number) => (depth > FACE_DEPTH ? FACE_DEPTH + (depth - FACE_DEPTH) * amount : depth);
  return { ...spec, sections: spec.sections.map(([d, y, w, h]) => [reach(d), y, w, h] as const) };
}

/** Heads drawn with animal ears in place of human ones. Kemonomimi keeps a human face but not four ears. */
export function hidesHumanEars(headMorph: string): boolean {
  return headMorph in SPECS || hidesHumanEarsForHead(headMorph);
}

type Point = readonly [number, number];
type Ring = readonly [number, number, number, number];

/** The depth of the face the eyes sit on: the portrait moves its features by this much depth when the camera tilts. */
export const FACE_DEPTH = 84;
const EYE_LINE = 4;
/** Width and height of the bridge at the stop between the eyes, as fractions of the root section. */
const STOP: Record<MuzzleSpec['kind'], readonly [number, number]> = {
  canine: [0.42, 0.5],
  feline: [0.36, 0.42],
  equine: [0.52, 0.45],
  bovine: [0.58, 0.46],
  reptile: [0.56, 0.4],
  rodent: [0.38, 0.45],
};
/** The bridge rises from the stop to this far above the eye line, between the brows. */
const BROW = 12;
/** Cheek half-width of each kind seen from the front, where the human jaw would be. */
const CHEEK: Record<MuzzleSpec['kind'], number> = { canine: 82, feline: 85, equine: 66, bovine: 84, reptile: 80, rodent: 80 };
const CHEEK_DEPTH = 55;
const CHEEK_LINE = 34;
/** The cheeks sit behind the muzzle's root, so at the turn they slide back behind it. */
const CHEEK_BACK = 24;

const smoothstep = (lo: number, hi: number, v: number) => {
  const s = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return s * s * (3 - 2 * s);
};
const blend = (a: Ring, b: Ring, k: number): Ring => [0, 1, 2, 3].map((i) => a[i]! + (b[i]! - a[i]!) * k) as unknown as Ring;

/**
 * How much of the muzzle's face-on shape shows at turn `t` (|sin yaw|): 0 in profile, 1 from the three-quarter view
 * to the front. The bridge between the eyes, the chin under the mouth and the animal cheeks come in with it, so the
 * profile keeps its outline.
 */
export function muzzleFacing(t: number): number {
  return smoothstep(0.3, 0.8, Math.sqrt(Math.max(0, 1 - t * t)));
}

/** The upper snout's sections, the bridge at the stop first, and the chin under the tip, at turn `t`. */
export function muzzleRings(spec: MuzzleSpec, t: number): { upper: Ring[]; chin: Ring; jawRoot: Ring } {
  const facing = muzzleFacing(t);
  const root = spec.sections[0]!,
    tip = spec.sections[spec.sections.length - 1]!;
  const [sw, sh] = STOP[spec.kind];
  const stop: Ring = [FACE_DEPTH - 6, EYE_LINE - BROW + root[3] * sh, root[2] * sw, root[3] * sh];
  const chin: Ring = [tip[0] - (tip[0] - root[0]) * 0.15, tip[1] + tip[3] * 0.72, tip[2] * 0.86, tip[3] * 0.56];
  const jawRoot: Ring = [root[0], root[1] + root[3] * 0.4, root[2] * 0.76, root[3] * 0.5];
  return { upper: [blend(root, stop, facing), ...spec.sections], chin: blend(tip, chin, facing), jawRoot };
}

/**
 * A point of the head frame seen at turn `t` and camera tilt `lift` (the portrait's tilt times cos yaw, positive from
 * above). Depth shows across the turn and down the tilt; anything buried behind the face moves with the face.
 */
export function projectMuzzlePoint(x: number, y: number, z: number, t: number, lift = 0): Point {
  const across = Math.sqrt(Math.max(0, 1 - t * t));
  return [x * across + z * t, y * Math.sqrt(Math.max(0, 1 - lift * lift)) + Math.max(z, FACE_DEPTH) * lift];
}

function ringPoints(rings: readonly Ring[], t: number, lift: number): Point[] {
  const points: Point[] = [];
  for (const [z, cy, w, h] of rings)
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      // A section is a ring across the forward axis: its width shows across the face, its depth along the turn.
      points.push(projectMuzzlePoint(Math.cos(a) * w, cy + Math.sin(a) * h, z, t, lift));
    }
  return points;
}

/** The convex outline of the upper snout seen at turn `t` (|sin yaw|) and tilt `lift`, as screen points in the head frame. */
export function muzzleOutline(spec: MuzzleSpec, t: number, lift = 0): Point[] {
  return hull(ringPoints(muzzleRings(spec, t).upper, t, lift));
}

/** The outline of the lower jaw, from under the root to the chin, or null in profile where the snout covers it. */
export function jawOutline(spec: MuzzleSpec, t: number, lift = 0): Point[] | null {
  if (muzzleFacing(t) < 0.01) return null;
  const { chin, jawRoot } = muzzleRings(spec, t);
  return hull(ringPoints([jawRoot, chin], t, lift));
}

/**
 * Reshapes the portrait's human jaw for a muzzled head seen from the front and three-quarter views: the chin comes
 * up to just under the muzzle's chin and the cheeks narrow to the kind's. Above the eyes and in profile nothing
 * moves, and without a muzzle the map is the identity.
 */
export function animalJawMap(spec: MuzzleSpec | null, t: number): (x: number, y: number) => Point {
  const facing = spec ? muzzleFacing(t) : 0;
  if (!spec || facing <= 0) return (x, y) => [x, y];
  const { upper, chin } = muzzleRings(spec, 0);
  const bottom = Math.max(...[...upper, chin].map((r) => r[1] + r[3]));
  // The cheeks keep their height to the muzzle's root; below it the jaw rounds in to a throat just under the chin.
  const chinY = bottom + 16;
  const across = Math.sqrt(Math.max(0, 1 - t * t));
  const cheekScale = Math.hypot(CHEEK[spec.kind] * across, CHEEK_DEPTH * t) / 87;
  return (x, y) => {
    if (y <= 0) return [x, y];
    const s = facing * Math.min(1, y / 28);
    const low = y > CHEEK_LINE ? CHEEK_LINE + ((y - CHEEK_LINE) * (chinY - CHEEK_LINE)) / (100 - CHEEK_LINE) : y;
    return [x * (1 - s * (1 - cheekScale)) - s * CHEEK_BACK * t, y + facing * (low - y)];
  };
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

/**
 * Fur tufts along the cheeks of furred heads seen from the front, as closed paths in the head frame: each starts on
 * the face's contour (`contour`, near side first) and points out and down. Empty for scaled and long-faced heads, and
 * shrinking to nothing in profile.
 */
export function cheekTufts(spec: MuzzleSpec | null, t: number, contour: readonly Point[]): Point[][] {
  if (!spec || spec.kind === 'equine' || spec.kind === 'reptile') return [];
  const facing = muzzleFacing(t);
  if (facing < 0.01) return [];
  const size = (spec.kind === 'feline' ? 13 : 18) * facing;
  return contour.map(([x, y]) => {
    const s = x < 0 ? -1 : 1;
    return [
      [x - s * 3, y - size * 0.9],
      [x + s * size, y + size * 0.15],
      [x + s * size * 0.15, y + size * 0.05],
      [x + s * size * 0.75, y + size * 0.95],
      [x - s * 4, y + size * 0.7],
    ];
  });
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
  /** Camera tilt shown on the face: the portrait's tilt times cos yaw, positive from above. */
  lift?: number;
  /** The context's frame: head-frame Y is drawn at (y - frame[0]) / frame[1]. */
  frame?: readonly [number, number];
}

function roundedPath(outline: readonly Point[]): Path2D {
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
  return path;
}

/** Draws the muzzle, nose and mouth into a context already in the portrait's head frame. */
export function drawMuzzle(c: CanvasRenderingContext2D, spec: MuzzleSpec, t: number, ink: MuzzleInk) {
  const { skin, edge, dark, weight, zScale, smile, open, face, lift = 0, frame = [0, 1] } = ink;
  const to = (p: Point): Point => [p[0], (p[1] - frame[0]) / frame[1]];
  const at = (x: number, y: number, z: number) => to(projectMuzzlePoint(x, y, z, t, lift));
  const outline = muzzleOutline(spec, t, lift).map(to);
  const jaw = jawOutline(spec, t, lift)?.map(to);
  const facing = muzzleFacing(t);
  const across = Math.sqrt(Math.max(0, 1 - t * t));
  const tip = spec.sections[spec.sections.length - 1]!;
  const root = spec.sections[0]!;
  const stop = muzzleRings(spec, t).upper[0]!;
  const [tipX, tipY] = at(0, tip[1], tip[0]);
  const base =
    spec.kind === 'equine'
      ? mix(skin, '#fff1e4', 0.12)
      : spec.kind === 'bovine'
        ? mix(skin, '#f3cfc8', 0.44)
        : spec.kind === 'reptile'
          ? mix(skin, '#fff6d8', 0.18)
          : mix(skin, '#fff6ea', spec.kind === 'feline' ? 0.5 : 0.42);
  const path = roundedPath(outline);
  const jawPath = jaw && roundedPath(jaw);
  const inkOutline = (shape: Path2D) => {
    if (weight <= 0) return;
    c.save();
    if (face) {
      const outside = new Path2D();
      outside.rect(-400, -400, 800, 800);
      outside.addPath(face);
      c.clip(outside, 'evenodd');
    }
    c.strokeStyle = edge;
    c.lineWidth = weight;
    c.stroke(shape);
    c.restore();
    if (face) {
      c.save();
      c.clip(face);
      c.strokeStyle = alpha(edge, 0.28);
      c.lineWidth = weight * 0.7;
      c.stroke(shape);
      c.restore();
    }
  };
  // A soft cast shadow under the jaw seats the muzzle on the face.
  c.save();
  c.translate(2 + t * 3, 6);
  c.fillStyle = alpha(mix(skin, dark, 0.55), 0.22);
  c.fill(path);
  if (jawPath) c.fill(jawPath);
  c.restore();
  if (jawPath) {
    // The lower jaw sits under and behind the snout: from above the snout covers it, from below its underside shows.
    c.fillStyle = mix(base, dark, 0.08);
    c.fill(jawPath);
    if (lift < 0) {
      c.save();
      c.clip(jawPath);
      const [, chinY] = at(0, tip[1] + tip[3], tip[0]);
      const g = c.createLinearGradient(0, chinY - 6, 0, chinY + 14);
      g.addColorStop(0, alpha(mix(skin, dark, 0.5), 0));
      g.addColorStop(1, alpha(mix(skin, dark, 0.5), Math.min(0.5, -lift * 1.2) * facing));
      c.fillStyle = g;
      c.fillRect(-200, chinY - 6, 400, 60);
      c.restore();
    }
    inkOutline(jawPath);
  }
  const [, gradTop] = at(0, root[1] - root[3], root[0]);
  const [, gradBottom] = at(0, tip[1] + tip[3], tip[0]);
  const g = c.createLinearGradient(0, gradTop, 0, gradBottom + 8);
  g.addColorStop(0, mix(base, '#ffffff', 0.12));
  g.addColorStop(1, mix(base, dark, 0.14));
  c.fillStyle = g;
  c.fill(path);
  if (facing > 0.01) {
    // Face-on, the snout's sides turn away from the light: shade them so the bridge stands forward.
    const xs = outline.map((p) => p[0]);
    const lo = Math.min(...xs),
      hi = Math.max(...xs);
    const side = c.createLinearGradient(lo, 0, hi, 0);
    const shade = mix(skin, dark, 0.5);
    side.addColorStop(0, alpha(shade, 0.3 * facing));
    side.addColorStop(0.32, alpha(shade, 0));
    side.addColorStop(0.68, alpha(shade, 0));
    side.addColorStop(1, alpha(shade, 0.3 * facing));
    c.save();
    c.clip(path);
    c.fillStyle = side;
    c.fillRect(lo - 2, -200, hi - lo + 4, 400);
    c.restore();
  }
  inkOutline(path);
  // The bridge catches the light from between the eyes to the nose.
  const bridgeStart = at(0, stop[1] - stop[3] * 0.72, stop[0]);
  const bridgeMid = at(0, (stop[1] - stop[3] + tip[1] - tip[3]) / 2 - 2, (stop[0] + tip[0]) / 2);
  const bridgeEnd = at(0, tip[1] - tip[3] * 0.8, tip[0]);
  c.strokeStyle = alpha('#ffffff', 0.35);
  c.lineWidth = 3.2 * zScale * (1 + facing);
  c.beginPath();
  c.moveTo(bridgeStart[0], bridgeStart[1]);
  c.quadraticCurveTo(bridgeMid[0], bridgeMid[1], bridgeEnd[0], bridgeEnd[1]);
  c.stroke();

  const noseZ = tip[0] + tip[2] * 0.45;
  const noseY0 = tip[1] - tip[3] * (spec.kind === 'equine' ? 0.05 : 0.42);
  const [noseX, noseY] = at(0, noseY0, noseZ);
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
  } else if (spec.kind === 'bovine') {
    // Broad soft bovine rhinarium with wide-set comma nostrils and no heavy human lip.
    const rw = tip[2] * 0.92 * (0.45 + 0.55 * across) + t * 2;
    const rh = tip[3] * 0.72;
    c.beginPath();
    c.ellipse(noseX, noseY + rh * 0.12, rw, rh, 0, 0, Math.PI * 2);
    c.fillStyle = mix('#d9a39f', skin, 0.25);
    c.fill();
    if (weight > 0) {
      c.strokeStyle = alpha(edge, 0.55);
      c.lineWidth = weight * 0.5;
      c.stroke();
    }
    const spread = tip[2] * 0.62 * across;
    const color = mix(dark, '#3a2224', 0.45);
    if (across > 0.25) for (const s of [-1, 1]) nostril(s * spread, 4.4 * (0.5 + 0.5 * across), 6.2, color, -s * 0.35);
    else nostril(-2, 2.8, 6.2, color, 0.3);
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

  // The mouth: from under the nose down the philtrum, then back along the jaw on each visible side. From above the
  // snout's top hides it.
  const mouthY0 = tip[1] + tip[3] * 0.62;
  const [, mouthY] = at(0, mouthY0, noseZ);
  const smileLift = -smile * 5;
  const cornerZ = (root[0] + tip[0]) / 2;
  const [, cornerY] = at(0, mouthY0 + smileLift, cornerZ);
  const shown = 1 - Math.min(0.75, Math.max(0, lift) * 1.6) * facing;
  const lineColor = mix(edge, '#8f2f42', 0.25);
  c.save();
  c.globalAlpha *= shown;
  c.strokeStyle = lineColor;
  c.lineWidth = 2.1 * zScale;
  c.beginPath();
  if (spec.kind !== 'equine' && spec.kind !== 'bovine' && spec.kind !== 'reptile') {
    const [, philtrumY] = at(0, noseY0 + tip[3] * 0.4, noseZ);
    c.moveTo(noseX, philtrumY);
    c.lineTo(noseX - t * 2, mouthY);
  }
  const back = root[0] * t * 0.85;
  for (const s of across > 0.3 ? [-1, 1] : [-1]) {
    // s = -1 runs back toward the cheek on the near side; +1 is the far side seen only from the front.
    const cornerX = s < 0 ? (t > 0.3 ? back : -root[2] * 0.62 * across) : root[2] * 0.62 * across + tipX * 0.5;
    c.moveTo(noseX - t * 2, mouthY);
    c.quadraticCurveTo((noseX + cornerX) / 2, mouthY + 4 + open * 4, cornerX, cornerY);
  }
  c.stroke();
  c.restore();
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

/**
 * Draws a sculpted curved avian beak (cere collar, nares, hooked upper culmen, hinged lower mandible)
 * in the portrait's head frame (radius 100, +x facing direction, +y down).
 */
export function drawBeak2D(c: CanvasRenderingContext2D, t: number, ink: MuzzleInk): void {
  const { edge, dark, weight, zScale, open, lift = 0, frame = [0, 1] } = ink;
  const to = (p: Point): Point => [p[0], (p[1] - frame[0]) / frame[1]];
  const at = (x: number, y: number, z: number) => to(projectMuzzlePoint(x, y, z, t, lift));
  const across = Math.sqrt(Math.max(0, 1 - t * t));

  const rootZ = 66;
  const tipZ = 132;
  const baseY = 26;
  const halfW = 24 * Math.max(0.45, across);
  const gapeDrop = Math.max(0, open) * 20;

  const [lx, ly] = at(-halfW, baseY + 6, rootZ);
  const [rx, ry] = at(halfW, baseY + 6, rootZ);
  const [topX, topY] = at(0, baseY - 12, rootZ + 6);
  const [tipX, tipY] = at(0, baseY + 26, tipZ);
  const [lowTipX, lowTipY] = at(0, baseY + 20 + gapeDrop, tipZ - 14);
  const [chinX, chinY] = at(0, baseY + 22 + gapeDrop * 0.45, rootZ + 4);
  const [jawLX, jawLY] = at(-halfW * 0.84, baseY + 9, rootZ + 2);
  const [jawRX, jawRY] = at(halfW * 0.84, baseY + 9, rootZ + 2);

  const beakMid = '#d49a3c';
  const beakDark = mix(dark, '#6e4616', 0.55);
  const cereCol = mix('#b87f3d', ink.skin, 0.22);

  c.save();
  // Dark mouth gape & tongue when open
  if (open > 0.05) {
    c.beginPath();
    c.moveTo(lx, ly);
    c.lineTo(tipX, tipY - 5);
    c.lineTo(rx, ry);
    c.lineTo(jawRX, jawRY);
    c.quadraticCurveTo(lowTipX, lowTipY, jawLX, jawLY);
    c.closePath();
    c.fillStyle = '#531f2e';
    c.fill();
    c.beginPath();
    c.ellipse((lx + rx + lowTipX) / 3, (ly + ry + lowTipY) / 3 + 1, Math.max(4, halfW * 0.45), Math.max(2, gapeDrop * 0.28), 0, 0, Math.PI * 2);
    c.fillStyle = '#e57982';
    c.fill();
  }

  // Hinged lower mandible
  c.beginPath();
  c.moveTo(jawLX, jawLY);
  c.quadraticCurveTo(lowTipX, lowTipY, jawRX, jawRY);
  c.quadraticCurveTo(chinX, chinY, jawLX, jawLY);
  c.closePath();
  c.fillStyle = mix(beakMid, beakDark, 0.28);
  c.fill();
  if (weight > 0) {
    c.strokeStyle = edge;
    c.lineWidth = weight * 0.72;
    c.lineJoin = 'round';
    c.stroke();
  }

  // Upper hooked beak culmen
  const upperGrad = c.createLinearGradient(topX, topY, tipX, tipY);
  upperGrad.addColorStop(0, mix(beakMid, '#ffebac', 0.25));
  upperGrad.addColorStop(0.65, beakMid);
  upperGrad.addColorStop(1, beakDark);
  c.beginPath();
  c.moveTo(lx, ly);
  c.quadraticCurveTo(topX - halfW * 0.45, topY - 2, topX, topY);
  c.quadraticCurveTo(topX + halfW * 0.55, topY - 2, rx, ry);
  c.quadraticCurveTo((rx + tipX) / 2 + 4 * t, (ry + tipY) / 2 + 2, tipX, tipY);
  c.quadraticCurveTo((lx + tipX) / 2, (ly + tipY) / 2 + 2, lx, ly);
  c.closePath();
  c.fillStyle = upperGrad;
  c.fill();
  if (weight > 0) {
    c.strokeStyle = edge;
    c.lineWidth = weight * 0.85;
    c.stroke();
  }

  // Cere collar at base blending beak into lore/face
  c.beginPath();
  c.ellipse(topX, (topY + ly) * 0.52, Math.max(5, halfW * 0.62), 6.5, 0, Math.PI, Math.PI * 2);
  c.fillStyle = cereCol;
  c.fill();

  // Culmen highlight
  c.strokeStyle = alpha('#fff7d4', 0.55);
  c.lineWidth = 2.0 * zScale;
  c.beginPath();
  c.moveTo(topX, topY + 2);
  c.quadraticCurveTo((topX + tipX) / 2 + 2 * t, (topY + tipY) / 2 - 2, tipX - 2 * t, tipY - 6);
  c.stroke();

  // Nares indents
  const nareSides = across > 0.3 ? [-1, 1] : [1];
  c.fillStyle = alpha(beakDark, 0.82);
  for (const s of nareSides) {
    const [nx, ny] = at(s * 9 * across, baseY - 2, rootZ + 22);
    c.beginPath();
    c.ellipse(nx, ny, 2.2, 1.3, s * 0.35, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}
