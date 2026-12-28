import { asBoard, ball, box, cyl, mix, seededRandom, shade, type PropPart } from './prop-parts';
import { creeper } from './ruined-props';

// Buildings of a town after the end: the ones nobody has been near since, and the ones people have patched up and
// moved back into. Both began as ordinary houses and shops. All face +Z, origin in the middle of the footprint.

export interface WornStyle {
  wall: string;
  roof: string;
  trim: string;
  floors: number;
  pitched?: boolean;
  shopfront?: boolean;
}
const FLOOR = 3.1;
const HOLE = '#262c31';
const PLANK = '#9a7a55';
const TIN = '#8f9698';
const RUST = '#8a5a3c';
const LIT = '#ffcf7d';
const IVY = ['#5f7f48', '#6f8f52', '#527243'];
const GRIME = '#7f7d72';

/** Planks nailed across an opening. */
function boards(x: number, y: number, z: number, w: number, h: number, rnd: () => number, gaps = 0): PropPart[] {
  const n = Math.max(2, Math.round(h / 0.32));
  return Array.from({ length: n }, (_, i) => i)
    .filter(() => rnd() >= gaps)
    .map((i) =>
      box(x + (rnd() - 0.5) * 0.1, y + (i / n) * h + 0.03, z, w * (1 + rnd() * 0.1), h / n - 0.07, 0.05, shade(PLANK, rnd() * 0.26 - 0.18)),
    );
}
/** Ivy up the front from one corner, as high as it has got: big clumps low down, smaller ones reaching. */
function ivy(w: number, d: number, h: number, side: number, rnd: () => number): PropPart[] {
  const out: PropPart[] = [];
  const reach = h * (0.45 + rnd() * 0.5);
  const clump = (x: number, y: number, z: number, wide: number, tall: number, deep: number) =>
    out.push({
      s: 'leaves',
      cut: 'small',
      seed: out.length + Math.round(w * 10),
      x,
      y,
      z,
      w: wide,
      h: tall,
      d: deep,
      c: shade(IVY[Math.floor(rnd() * 3)]!, rnd() * 0.14 - 0.08),
    });
  for (let y = -0.3; y < reach; y += 0.72) {
    const left = 1 - Math.max(0, y) / (reach * 1.1);
    const spread = left * w * 0.36 + 0.5;
    const n = Math.max(1, Math.round(spread / 1.1));
    for (let k = 0; k < n; k++) {
      const size = 0.95 + left * 0.6 + rnd() * 0.4;
      clump(side * (w / 2 - ((k + rnd() * 0.6) / n) * spread), y + rnd() * 0.3, d / 2 + 0.05, size * 1.15, size, 0.34);
    }
    clump(side * (w / 2 + 0.04), y, d / 2 - spread * 0.3 * rnd(), 0.34, 1 + left * 0.5, 1 + left * 0.8);
  }
  return out;
}

export function buildWornBuilding(w: number, d: number, style: WornStyle, seed: number, named: boolean, tended: boolean): PropPart[] {
  const rnd = seededRandom(seed);
  const wall = mix(style.wall, GRIME, tended ? 0.18 : 0.44);
  const trim = mix(style.trim, GRIME, tended ? 0.22 : 0.5);
  const roof = mix(style.roof, '#5f5c55', tended ? 0.2 : 0.5);
  const parts: PropPart[] = [];
  const face = (x: number, y: number, ww: number, hh: number, out: number, c: string, glow = false) =>
    box(x, y, d / 2 + out / 2, ww, hh, out, c, glow || undefined);
  // On some of them part of the top floor has come down.
  const fallen = !tended && style.floors > 1 && rnd() < (named ? 0.3 : 0.45);
  const whole = fallen ? style.floors - 1 : style.floors;
  const h = whole * FLOOR;
  parts.push(box(0, 0, 0, w, h, d, wall));
  const open = rnd() < 0.5 ? 1 : -1;
  if (fallen) {
    // What still stands up there: one tall corner, and the walls stepping down away from it.
    const steps = 5;
    for (let i = 0; i < steps; i++) {
      const tall = FLOOR * Math.max(0.12, 1 - (i + rnd() * 0.7) / steps);
      const x = -open * (0.5 - (i + 0.5) / steps) * -w;
      parts.push(
        box(x, h, d / 2 - 0.15, w / steps, tall * 0.8, 0.3, shade(wall, -0.03)),
        box(x, h, -d / 2 + 0.15, w / steps, tall, 0.3, shade(wall, -0.08)),
      );
    }
    parts.push(box(-open * (w / 2 - 0.15), h, 0, 0.3, FLOOR * 0.86, d - 0.6, shade(wall, -0.06)));
    parts.push(box(0, h, 0, w - 0.5, 0.06, d - 0.5, '#6e675c'));
    for (let i = 0; i < 6; i++)
      parts.push(
        box(
          open * w * (0.1 + rnd() * 0.32),
          h + 0.05,
          (rnd() - 0.5) * d * 0.7,
          0.4 + rnd() * 0.8,
          0.2 + rnd() * 0.5,
          0.4 + rnd() * 0.5,
          shade(wall, rnd() * 0.2 - 0.16),
        ),
      );
  }
  for (const side of [1, -1]) parts.push(box(0, 0, side * (d / 2 + 0.03), w + 0.1, 0.45, 0.06, shade(wall, -0.3)));
  // Water stains under the sills, and where plaster has gone.
  for (let i = 0; i < (tended ? 2 : 6); i++) {
    const y = 0.6 + rnd() * (h - 1.6);
    parts.push(face((rnd() - 0.5) * (w - 1), y, 0.5 + rnd() * 1.1, 0.3 + rnd() * 0.7, 0.02, i % 2 ? shade(wall, -0.12) : '#a5705a'));
  }

  const bays = Math.max(2, Math.floor(w / 2.7));
  const bay = (i: number) => -w / 2 + (i + 0.5) * (w / bays);
  for (let f = 0; f < whole; f++) {
    const y = f * FLOOR + 1;
    for (let i = 0; i < bays; i++) {
      const x = bay(i);
      if (f === 0 && (style.shopfront || Math.abs(x) < 1.5)) continue;
      const lit = tended && rnd() < 0.55;
      parts.push(face(x, y - 0.08, 1.34, 1.62, 0.07, trim), face(x, y, 1.14, 1.42, 0.09, lit ? LIT : HOLE, lit));
      if (tended && f > 0) parts.push(face(x, y, 0.05, 1.42, 0.11, trim), face(x, y + 0.7, 1.14, 0.05, 0.11, trim));
      if (f === 0) parts.push(...boards(x, y, d / 2 + 0.13, 1.24, 1.42, rnd, tended ? 0.12 : 0.36));
      else if (!tended && rnd() < 0.35) parts.push(...boards(x, y, d / 2 + 0.13, 1.2, 1.4, rnd, 0.5));
      // Jagged glass left in the frame.
      else if (!tended)
        for (const s of [-1, 1]) parts.push(face(x + s * (0.3 + rnd() * 0.2), y + (s > 0 ? 0 : 1.42 - 0.34), 0.24, 0.34, 0.1, '#8fa5ac'));
    }
    for (const side of [-1, 1]) {
      const lit = tended && rnd() < 0.4;
      parts.push(box(side * (w / 2 + 0.02), y, 0, 0.06, 1.4, 1.1, lit ? LIT : HOLE, lit || undefined));
    }
    for (let i = 0; i < bays; i += 2) parts.push(box(bay(i), y, -d / 2 - 0.02, 1.1, 1.4, 0.06, HOLE));
  }
  if (style.shopfront)
    for (const side of [-1, 1]) {
      const sw = w / 2 - 1.2;
      const x = side * (0.85 + sw / 2);
      parts.push(face(x, 0.5, sw, 1.95, 0.08, trim), face(x, 0.62, sw - 0.24, 1.7, 0.11, tended ? LIT : HOLE, tended));
      parts.push(
        ...(tended ? boards(x, 0.62, d / 2 + 0.15, sw - 0.1, 0.9, rnd) : boards(x, 0.62, d / 2 + 0.15, sw - 0.1, 1.7, rnd, rnd() < 0.5 ? 0.15 : 0.7)),
      );
    }
  // The door: mended and painted, or nailed up.
  parts.push(
    face(0, 0, 1.34, 2.36, 0.09, trim),
    face(0, 0.05, 1.08, 2.16, 0.13, tended ? ['#3f6f74', '#a5533d', '#5f7a4a', '#b08a3e'][Math.floor(rnd() * 4)]! : named ? '#3a3330' : '#4c443c'),
  );
  if (tended) parts.push(...[0.5, 1.5].map((y) => face(0, y, 1.0, 0.12, 0.16, TIN)), cyl(0.86, 1.75, d / 2 + 0.2, 0.15, 0.22, LIT, 0.9, true));
  else if (!named) parts.push(...boards(0, 0.4, d / 2 + 0.17, 1.4, 1.5, rnd, 0.45));
  parts.push(box(0, 0, d / 2 + 0.45, 1.8, 0.08, 0.9, '#a19b8f'));
  if (named) parts.push(asBoard(face(0, 2.78, Math.min(w - 0.6, 6), 0.62, 0.16, tended ? '#3d4a4c' : '#4b4843')));

  if (!fallen) {
    if (style.pitched) {
      const up = Math.min(2.8, d * 0.32);
      parts.push({ s: 'gable', x: 0, y: h, z: 0, w: w + 0.7, h: up, d: d + 0.9, c: roof });
      parts.push(box(w * 0.3, h + 0.5, -d * 0.14, 0.7, 2.2, 0.7, shade(wall, -0.3)));
    } else {
      parts.push(box(0, h, 0, w + 0.3, 0.35, d + 0.3, trim), box(0, h + 0.35, 0, w - 0.1, 0.05, d - 0.1, roof));
      if (tended) {
        // Panels for what little power there is, and something to catch the rain.
        for (const f of [-0.28, -0.04])
          parts.push(
            box(f * w, h + 0.4, d * 0.1, w * 0.2, 0.12, d * 0.34, '#2f4a63'),
            box(f * w, h + 0.52, d * 0.1, w * 0.19, 0.02, 0.05, '#8fb0c8'),
          );
        parts.push(cyl(w * 0.3, h + 0.4, -d * 0.1, 1.3, 1.1, '#5f8294'), cyl(w * 0.3, h + 1.5, -d * 0.1, 1.34, 0.08, '#4c6a79'));
      } else
        parts.push(
          ...Array.from({ length: 5 }, () =>
            ball((rnd() - 0.5) * w * 0.8, h + 0.36, (rnd() - 0.2) * d * 0.7, 0.6 + rnd() * 0.7, IVY[Math.floor(rnd() * 3)]!, 0.55),
          ),
        );
    }
  }
  if (tended) {
    // Sheets of tin over the worst of it.
    const x = (rnd() < 0.5 ? -1 : 1) * w * 0.3;
    for (let i = 0; i < 4; i++)
      parts.push(face(x + (i - 1.5) * 0.42, h - 1.1, 0.4, 0.95, 0.16, shade(mix(TIN, RUST, i === 1 ? 0.5 : 0.12), i % 2 ? -0.08 : 0.04)));
    if (rnd() < 0.6) parts.push(cyl(-w / 2 + 0.5, 0, d / 2 + 0.42, 0.62, 0.95, '#5f8294'), cyl(-w / 2 + 0.5, 0.95, d / 2 + 0.42, 0.06, h - 1.4, TIN));
  } else {
    if (rnd() < 0.62) parts.push(...ivy(w, d, h, rnd() < 0.5 ? -1 : 1, rnd));
    parts.push(...creeper(w * 0.94, 0, d / 2 + 0.24, 7, rnd).filter((p) => Math.abs(p.x) > 0.9));
    if (fallen)
      for (let i = 0; i < 6; i++)
        parts.push(
          box(
            open * w * (0.2 + rnd() * 0.28),
            0,
            d / 2 + 0.25 + rnd() * 0.5,
            0.3 + rnd() * 0.6,
            0.2 + rnd() * 0.4,
            0.3 + rnd() * 0.3,
            shade(wall, rnd() * 0.2 - 0.14),
          ),
        );
  }
  return parts;
}

/** A length of the wall round the last lived-in street, along x: whatever was heavy enough. */
export function buildScrapWall(w: number, d: number, rnd: () => number, sink = 0): PropPart[] {
  const parts: PropPart[] = [];
  const what = rnd();
  if (what < 0.55) {
    // Two containers, one on top of the other.
    for (const [i, y] of [0, 2.5].entries()) {
      const c = ['#9a5540', '#4c7383', '#6e7f58', '#8f8a7a'][Math.floor(rnd() * 4)]!;
      const [x, long] = [i ? (rnd() - 0.5) * 0.5 : 0, w - (i ? 0.5 : 0.04)];
      parts.push(box(x, y - (i ? 0 : sink), 0, long, 2.5 + (i ? 0 : sink), d, c));
      const ribs = Math.round(long / 0.62);
      for (const s of [-1, 1])
        for (let k = 0; k < ribs; k++)
          parts.push(box(x + ((k + 0.5) / ribs - 0.5) * long, y + 0.16, s * (d / 2 + 0.02), 0.2, 2.16, 0.05, shade(c, -0.13)));
      parts.push(box(x + (rnd() - 0.5) * long * 0.5, y + 0.4, d / 2 + 0.05, 1.6, 0.8, 0.03, mix(c, RUST, 0.6)));
    }
  } else {
    // Posts, sheets of tin and doors, on a foot of rubble.
    const n = Math.round(w / 1.05);
    parts.push(box(0, -sink, 0, w, 0.8 + sink, d, '#8d877b'));
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * w;
      const tall = 3.5 + rnd() * 0.9;
      const c = [TIN, mix(TIN, RUST, 0.5), PLANK, '#6f8791', RUST][Math.floor(rnd() * 5)]!;
      parts.push(box(x, 0.4, 0, w / n + 0.02, tall, 0.22, shade(c, rnd() * 0.12 - 0.06)));
    }
    for (const y of [1.3, 3]) for (const s of [-1, 1]) parts.push(box(0, y, s * 0.2, w, 0.18, 0.12, shade(PLANK, -0.2)));
    for (let i = 0; i <= 3; i++) parts.push(box((i / 3 - 0.5) * (w - 0.3), 0, -d * 0.34, 0.2, 3.4, 0.2, shade(PLANK, -0.3)));
  }
  return parts;
}

/** A platform on legs with a roof over it, and a light. */
export function buildWatchtower(dia: number, sink = 0): PropPart[] {
  const [y, w] = [5.4, dia * 0.94];
  return [
    ...[-1, 1].flatMap((a) => [-1, 1].map((b) => box(a * w * 0.4, -sink, b * w * 0.4, 0.22, y + 2.4 + sink, 0.22, shade(PLANK, -0.18)))),
    ...[1.2, 3.2].flatMap((h) =>
      [-1, 1].flatMap((s) => [box(0, h, s * w * 0.4, w * 0.8, 0.16, 0.1, PLANK), box(s * w * 0.4, h, 0, 0.1, 0.16, w * 0.8, PLANK)]),
    ),
    box(0, y, 0, w, 0.18, w, PLANK),
    ...[-1, 1].flatMap((s) => [
      box(0, y + 0.18, s * w * 0.47, w, 0.9, 0.08, shade(TIN, -0.06)),
      box(s * w * 0.47, y + 0.18, 0, 0.08, 0.9, w, mix(TIN, RUST, 0.35)),
    ]),
    { s: 'gable', x: 0, y: y + 2.4, z: 0, w: w + 0.5, h: 0.8, d: w + 0.5, c: mix(TIN, RUST, 0.3) },
    cyl(w * 0.3, y + 1.9, w * 0.42, 0.22, 0.28, LIT, 0.9, true),
  ];
}
/** Over the gate, along x: a walkway, the name of the place and two lamps. */
export function buildScrapGate(opening: number, d: number): PropPart[] {
  const y = 4.3;
  return [
    box(0, y, 0, opening + 0.6, 0.24, d * 0.6, PLANK),
    ...[-1, 1].map((s) => box(0, y + 0.24, s * d * 0.28, opening + 0.6, 0.8, 0.08, mix(TIN, RUST, 0.3))),
    ...[-1, 1].flatMap((s) => [
      box(0, y - 0.05, s * (d * 0.3 + 0.05), opening * 0.62, 0.86, 0.08, '#3d4a4c'),
      box(0, y + 0.08, s * (d * 0.3 + 0.1), opening * 0.54, 0.14, 0.03, '#e6d9b5'),
      box(0, y + 0.4, s * (d * 0.3 + 0.1), opening * 0.4, 0.2, 0.03, '#e6d9b5'),
      // The two leaves of it, folded back.
      box(s * (opening / 2 - 0.1), 0, d * 0.34, 0.14, 3.6, d * 0.5, mix('#4c7383', RUST, 0.2)),
      cyl(s * opening * 0.42, y - 0.36, d * 0.3, 0.2, 0.28, LIT, 0.9, true),
    ]),
  ];
}
