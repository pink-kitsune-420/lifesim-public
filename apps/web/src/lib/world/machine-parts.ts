import type { CargoKind } from '@lifesim/bundled';
import { limb } from './plants';
import { ball, box, cyl, shade, type PropPart } from './prop-parts';

// Crisp, unmistakable PropPart[] models for cargo vehicles and construction machines across all ages.
// Front faces +Z; Y is up; (0, 0, 0) sits on the ground at the footprint centre.

const IRON = '#3b4148';
const IRON_DARK = '#25292e';
const STEEL = '#7e8891';
const BRASS = '#c9a14a';
const TYRE = '#1f2328';
const HUB = '#b6bec6';
const WOOD = '#8a623c';
const WOOD_LIGHT = '#b88f60';
const WOOD_DARK = '#5b3f27';
const YELLOW = '#e2a829';
const YELLOW_DARK = '#b88116';
const ORANGE = '#d96b27';
const GLASS = '#3d5a73';
const ALLOY = '#cfd5da';
const ALLOY_DARK = '#7b8792';
const CYAN_GLOW = '#6ce3f0';
const AMBER_GLOW = '#ffaa38';
const ROPE = '#c8b38a';
const BRICK = '#b45a42';
const STONE = '#949087';
const MORTAR = '#d8d5cc';
const STRAW = '#c9aa58';
const WHITE = '#ebe9e3';

/** A wheel standing in the YZ plane (rolling along Z), centred at `(x, r, z)`. */
function wheel(x: number, r: number, z: number, thick = 0.22, tyre = TYRE, hub = HUB): PropPart[] {
  return [
    { s: 'ball', x, y: 0, z, w: thick, h: r * 2, d: r * 2, c: tyre },
    { s: 'ball', x: x + Math.sign(x || 1) * 0.015, y: r * 0.42, z, w: thick, h: r * 1.16, d: r * 1.16, c: hub },
    { s: 'ball', x: x + Math.sign(x || 1) * 0.025, y: r * 0.78, z, w: thick, h: r * 0.44, d: r * 0.44, c: IRON },
  ];
}

/** A spoked wooden cart wheel standing in the YZ plane. */
function spokedWheel(x: number, r: number, z: number, rim = WOOD_DARK, spoke = WOOD): PropPart[] {
  const parts: PropPart[] = [];
  const segs = 12;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const dy = Math.sin(a) * (r - 0.06);
    const dz = Math.cos(a) * (r - 0.06);
    parts.push(box(x, r + dy - 0.055, z + dz, 0.09, 0.11, 0.16, rim));
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI;
    parts.push(
      limb(
        x,
        r - Math.sin(a) * (r - 0.08),
        z - Math.cos(a) * (r - 0.08),
        0,
        Math.sin(a) * (r - 0.08) * 2,
        Math.cos(a) * (r - 0.08) * 2,
        0.055,
        spoke,
        1,
      ),
    );
  }
  parts.push({ s: 'ball', x, y: r - 0.09, z, w: 0.14, h: 0.18, d: 0.18, c: IRON });
  return parts;
}

/** A wooden/metal flatbed cargo bed with optional headboard and slatted side rails. */
function flatbed(x: number, y: number, z: number, w: number, d: number, bedColor: string, railColor: string, railH = 0.34, headH = 0.52): PropPart[] {
  const parts: PropPart[] = [
    box(x, y, z, w, 0.09, d, bedColor),
    // Side rails (two slats + corner posts).
    ...[-1, 1].flatMap((s) => [
      box(x + s * (w / 2 - 0.04), y + 0.09 + railH * 0.32, z, 0.06, 0.07, d, railColor),
      box(x + s * (w / 2 - 0.04), y + 0.09 + railH * 0.8, z, 0.06, 0.07, d, railColor),
      ...[-0.46, 0, 0.46].map((f) => box(x + s * (w / 2 - 0.04), y + 0.09, z + f * d, 0.07, railH, 0.07, shade(railColor, -0.14))),
    ]),
    // Back tailgate.
    box(x, y + 0.09, z - d / 2 + 0.04, w, railH * 0.9, 0.06, railColor),
  ];
  if (headH > 0) parts.push(box(x, y + 0.09, z + d / 2 - 0.04, w, headH, 0.07, shade(railColor, -0.1)));
  return parts;
}

/** Visually stack actual carried items inside a cargo vehicle's bed. */
export function cargoLoadParts(
  items: Record<string, number>,
  bed: { x: number; y: number; z: number; w: number; d: number },
  tags: (id: string) => readonly string[] = () => [],
): PropPart[] {
  const entries = Object.entries(items).filter(([, q]) => q > 0);
  if (!entries.length) return [];
  type Bundle = 'log' | 'wood' | 'brick' | 'stone' | 'mortar' | 'hay' | 'produce' | 'crate';
  const classify = (id: string): Bundle => {
    const t = tags(id);
    if (id === 'log' || t.includes('material:log')) return 'log';
    if (t.includes('material:wood') || t.includes('material:beam') || id === 'planks' || id === 'beam' || id === 'firewood' || id === 'sticks')
      return 'wood';
    if (t.includes('material:brick') || t.includes('material:tile') || id === 'bricks' || id === 'roof-tiles') return 'brick';
    if (t.includes('material:stone') || id === 'building-stone') return 'stone';
    if (t.includes('material:mortar') || id === 'mortar') return 'mortar';
    if (t.includes('material:straw') || id === 'hay' || id === 'straw-bale') return 'hay';
    if (t.includes('produce') || t.includes('food') || t.includes('ingredient')) return 'produce';
    return 'crate';
  };
  const blocks: Bundle[] = [];
  for (const [id, qty] of entries) {
    const kind = classify(id);
    const visualCount = Math.min(4, Math.max(1, Math.ceil(qty / 2)));
    for (let i = 0; i < visualCount && blocks.length < 8; i++) blocks.push(kind);
  }
  const cols = bed.w > 1.4 ? 2 : 1;
  const rows = Math.min(2, Math.max(1, Math.ceil(blocks.length / cols)));
  const cellW = (bed.w - 0.16) / cols;
  const cellD = (bed.d - 0.2) / rows;
  const parts: PropPart[] = [];
  blocks.forEach((kind, idx) => {
    const layer = Math.floor(idx / (cols * rows));
    const slot = idx % (cols * rows);
    const col = slot % cols;
    const row = Math.floor(slot / cols);
    const cx = bed.x + (col - (cols - 1) / 2) * cellW;
    const cz = bed.z + (row - (rows - 1) / 2) * cellD;
    const cy = bed.y + layer * 0.36;
    const bw = Math.min(0.68, cellW * 0.9);
    const bd = Math.min(1.05, cellD * 0.88);
    if (kind === 'log') {
      const r = Math.min(0.16, bw * 0.28);
      for (const side of [-r * 0.95, r * 0.95]) {
        parts.push(limb(cx + side, cy + r, cz - bd / 2, 0, 0, bd, r * 1.85, WOOD_DARK, 0.96));
      }
      parts.push(limb(cx, cy + r * 2.3, cz - bd / 2, 0, 0, bd, r * 1.75, WOOD, 0.96));
    } else if (kind === 'wood') {
      parts.push(box(cx, cy, cz, bw, 0.16, bd, WOOD_LIGHT), box(cx, cy + 0.165, cz, bw * 0.92, 0.14, bd * 0.96, shade(WOOD_LIGHT, -0.1)));
    } else if (kind === 'brick') {
      parts.push(box(cx, cy, cz, bw, 0.32, bd * 0.82, BRICK), box(cx, cy + 0.32, cz, bw, 0.03, bd * 0.82, IRON));
    } else if (kind === 'stone') {
      parts.push(box(cx, cy, cz, bw * 0.9, 0.3, bd * 0.78, STONE), box(cx + 0.04, cy + 0.3, cz - 0.03, bw * 0.6, 0.16, bd * 0.55, shade(STONE, 0.1)));
    } else if (kind === 'mortar') {
      parts.push(box(cx, cy, cz, bw * 0.82, 0.15, bd * 0.72, MORTAR), box(cx, cy + 0.155, cz, bw * 0.78, 0.15, bd * 0.68, shade(MORTAR, -0.06)));
    } else if (kind === 'hay') {
      parts.push(box(cx, cy, cz, bw * 0.94, 0.34, bd * 0.86, STRAW), box(cx, cy + 0.15, cz, bw * 0.95, 0.03, bd * 0.87, WOOD_DARK));
    } else if (kind === 'produce') {
      parts.push(
        box(cx, cy, cz, bw * 0.88, 0.28, bd * 0.78, WOOD_LIGHT),
        box(cx, cy + 0.28, cz, bw * 0.76, 0.09, bd * 0.66, idx % 2 ? '#e08a3c' : '#6fa056'),
      );
    } else {
      parts.push(box(cx, cy, cz, bw * 0.88, 0.32, bd * 0.78, '#a78355'), box(cx, cy + 0.06, cz, bw * 0.9, 0.04, bd * 0.8, WOOD_DARK));
    }
  });
  return parts;
}

/** A stylized sturdy ox hitched in front of an ox cart, facing +Z. */
function oxFigure(z: number): PropPart[] {
  const hide = '#7e5538';
  const hideDark = '#5c3c26';
  const horn = '#e8dfc9';
  return [
    // Four sturdy legs.
    ...[-0.22, 0.22].flatMap((x) => [-0.36, 0.38].map((dz) => box(x, 0, z + dz, 0.15, 0.56, 0.16, hideDark))),
    // Barrel chest & back.
    box(0, 0.52, z, 0.64, 0.54, 1.15, hide),
    box(0, 0.64, z + 0.35, 0.7, 0.5, 0.48, shade(hide, -0.06)),
    // Neck & head.
    box(0, 0.68, z + 0.66, 0.4, 0.38, 0.3, hide),
    box(0, 0.62, z + 0.88, 0.34, 0.3, 0.36, hideDark),
    box(0, 0.58, z + 1.07, 0.26, 0.18, 0.14, '#c7a495'),
    // Curved horns.
    limb(-0.14, 0.9, z + 0.8, -0.26, 0.18, 0.06, 0.065, horn, 0.5),
    limb(0.14, 0.9, z + 0.8, 0.26, 0.18, 0.06, 0.065, horn, 0.5),
    // Tail.
    limb(0, 0.92, z - 0.58, 0, -0.42, -0.1, 0.055, hideDark, 0.7),
    // Wooden yoke across shoulders.
    box(0, 1.02, z + 0.42, 0.92, 0.1, 0.12, WOOD_DARK),
  ];
}

/** Build a crisp cargo vehicle model with its live cargo bed load drawn on top. */
export function cargoVehicleParts(
  kind: CargoKind,
  items: Record<string, number> = {},
  tags: (id: string) => readonly string[] = () => [],
  paint?: string,
): PropPart[] {
  switch (kind) {
    case 'handcart': {
      const bed = { x: 0, y: 0.42, z: -0.12, w: 0.94, d: 1.24 };
      return [
        ...flatbed(bed.x, bed.y, bed.z, bed.w, bed.d, WOOD_LIGHT, WOOD, 0.28, 0.28),
        box(0, 0.36, -0.12, 1.12, 0.06, 0.08, IRON),
        ...spokedWheel(-0.56, 0.36, -0.12),
        ...spokedWheel(0.56, 0.36, -0.12),
        // Front pull handles and resting prop leg.
        limb(-0.34, 0.46, 0.46, 0, 0.28, 0.78, 0.055, WOOD_DARK, 0.9),
        limb(0.34, 0.46, 0.46, 0, 0.28, 0.78, 0.055, WOOD_DARK, 0.9),
        box(0, 0.72, 1.2, 0.72, 0.055, 0.055, WOOD),
        box(-0.32, 0, 0.34, 0.06, 0.42, 0.06, WOOD_DARK),
        box(0.32, 0, 0.34, 0.06, 0.42, 0.06, WOOD_DARK),
        ...cargoLoadParts(items, { ...bed, y: bed.y + 0.095, w: bed.w - 0.14, d: bed.d - 0.14 }, tags),
      ];
    }
    case 'ox-cart': {
      const bed = { x: 0, y: 0.68, z: -0.45, w: 1.56, d: 2.05 };
      return [
        ...flatbed(bed.x, bed.y, bed.z, bed.w, bed.d, WOOD_LIGHT, WOOD, 0.42, 0.48),
        box(0, 0.56, -0.45, 1.88, 0.1, 0.12, WOOD_DARK),
        ...spokedWheel(-0.92, 0.56, -0.45),
        ...spokedWheel(0.92, 0.56, -0.45),
        // Shafts reaching forward to the ox yoke.
        limb(-0.46, 0.68, 0.55, 0.08, 0.28, 1.12, 0.08, WOOD_DARK, 0.95),
        limb(0.46, 0.68, 0.55, -0.08, 0.28, 1.12, 0.08, WOOD_DARK, 0.95),
        ...oxFigure(1.18),
        ...cargoLoadParts(items, { ...bed, y: bed.y + 0.095, w: bed.w - 0.16, d: bed.d - 0.16 }, tags),
      ];
    }
    case 'steam-wagon': {
      const bed = { x: 0, y: 0.72, z: -0.78, w: 1.86, d: 2.35 };
      const body = paint ?? '#3e5347';
      return [
        box(0, 0.44, -0.05, 1.64, 0.26, 3.85, IRON_DARK),
        ...spokedWheel(-0.92, 0.48, -1.25, IRON_DARK, IRON),
        ...spokedWheel(0.92, 0.48, -1.25, IRON_DARK, IRON),
        ...spokedWheel(-0.88, 0.4, 1.28, IRON_DARK, IRON),
        ...spokedWheel(0.88, 0.4, 1.28, IRON_DARK, IRON),
        // Forward vertical boiler, brass bands & funnel chimney.
        cyl(0, 0.7, 1.38, 0.72, 1.15, IRON, 1),
        cyl(0, 1.18, 1.38, 0.76, 0.1, BRASS, 1),
        cyl(0, 1.84, 1.48, 0.24, 0.78, IRON_DARK, 0.9),
        cyl(0, 2.58, 1.48, 0.32, 0.12, BRASS, 1.15),
        // Open-sided roofed cab behind boiler.
        box(0, 0.7, 0.68, 1.72, 0.56, 0.85, body),
        ...[-0.78, 0.78].flatMap((sx) => [-0.34, 0.34].map((dz) => box(sx, 1.26, 0.68 + dz, 0.08, 0.92, 0.08, IRON))),
        box(0, 2.16, 0.68, 1.88, 0.1, 1.12, shade(body, -0.2)),
        // Rear coal bunker & wooden flatbed tray.
        ...flatbed(bed.x, bed.y, bed.z, bed.w, bed.d, WOOD, WOOD_DARK, 0.38, 0.48),
        ...cargoLoadParts(items, { ...bed, y: bed.y + 0.095, w: bed.w - 0.18, d: bed.d - 0.18 }, tags),
      ];
    }
    case 'lorry': {
      const cab = paint ?? '#c65f5f';
      const bed = { x: 0, y: 0.76, z: -0.78, w: 2.1, d: 3.1 };
      return [
        // Heavy chassis rails.
        box(0, 0.48, -0.1, 1.62, 0.28, 4.7, IRON_DARK),
        ...[-1, 1].flatMap((s) => [
          ...wheel(s * 0.96, 0.44, -1.55, 0.26),
          ...wheel(s * 0.96, 0.44, -0.62, 0.26),
          ...wheel(s * 0.96, 0.44, 1.68, 0.24),
        ]),
        // Forward cab.
        box(0, 0.74, 1.56, 2.02, 0.82, 1.48, cab),
        box(0, 1.56, 1.5, 1.92, 0.66, 1.32, shade(cab, 0.08)),
        box(0, 1.62, 2.15, 1.68, 0.48, 0.06, GLASS),
        ...[-1, 1].map((s) => box(s * 0.96, 1.62, 1.62, 0.05, 0.46, 0.72, GLASS)),
        box(0, 2.22, 1.48, 1.88, 0.07, 1.24, shade(cab, 0.15)),
        box(0, 2.29, 1.65, 0.26, 0.14, 0.26, AMBER_GLOW, true),
        // Grille, headlights, mirrors & bumper.
        box(0, 0.72, 2.34, 2.12, 0.22, 0.16, IRON),
        box(0, 1.04, 2.31, 0.94, 0.34, 0.06, IRON_DARK),
        ...[-1, 1].flatMap((s) => [box(s * 0.74, 1.02, 2.31, 0.3, 0.18, 0.05, '#fff3cf', true), box(s * 1.1, 1.58, 1.95, 0.12, 0.28, 0.08, IRON)]),
        // Long steel & timber flatbed.
        ...flatbed(bed.x, bed.y, bed.z, bed.w, bed.d, '#9f825b', STEEL, 0.36, 0.95),
        ...cargoLoadParts(items, { ...bed, y: bed.y + 0.095, w: bed.w - 0.18, d: bed.d - 0.2 }, tags),
      ];
    }
    case 'hauler': {
      const hull = paint ?? ALLOY;
      const bed = { x: 0, y: 0.78, z: -0.62, w: 2.02, d: 2.9 };
      return [
        // Four glowing repulsor pads lifting the hull off the ground.
        ...[-0.86, 0.86].flatMap((sx) =>
          [-1.55, 1.42].flatMap((sz) => [cyl(sx, 0.26, sz, 0.52, 0.18, ALLOY_DARK, 1.2), cyl(sx, 0.18, sz, 0.36, 0.08, CYAN_GLOW, 0.85, true)]),
        ),
        // Sleek floating alloy body & marigold accent stripe.
        box(0, 0.44, -0.04, 2.18, 0.34, 4.35, hull),
        box(0, 0.58, -0.04, 2.24, 0.1, 4.2, ORANGE),
        // Forward rounded cockpit canopy.
        box(0, 0.78, 1.42, 1.72, 0.52, 1.28, hull),
        box(0, 1.02, 1.88, 1.44, 0.42, 0.62, GLASS),
        box(0, 1.28, 1.38, 1.48, 0.14, 0.94, shade(hull, 0.08)),
        // Rear cargo deck with glowing containment rails.
        box(bed.x, bed.y, bed.z, bed.w, 0.08, bed.d, ALLOY_DARK),
        ...[-1, 1].flatMap((s) => [
          box(s * (bed.w / 2 - 0.05), bed.y + 0.08, bed.z, 0.08, 0.34, bed.d, hull),
          box(s * (bed.w / 2 - 0.05), bed.y + 0.36, bed.z, 0.1, 0.06, bed.d - 0.12, CYAN_GLOW, true),
        ]),
        box(0, bed.y + 0.08, bed.z + bed.d / 2 - 0.04, bed.w, 0.46, 0.08, hull),
        ...cargoLoadParts(items, { ...bed, y: bed.y + 0.09, w: bed.w - 0.18, d: bed.d - 0.2 }, tags),
      ];
    }
    case 'digger': {
      const oval = (x: number, y: number, z: number, w: number, h: number, d: number, c: string): PropPart => ({ s: 'ball', x, y, z, w, h, d, c });
      return [
        // Rubber crawler tracks.
        ...[-0.6, 0.6].flatMap((sx) => [
          box(sx, 0, -0.15, 0.32, 0.42, 2.15, TYRE),
          oval(sx, 0, -1.2, 0.32, 0.42, 0.42, TYRE),
          oval(sx, 0, 0.9, 0.32, 0.42, 0.42, TYRE),
          box(sx, 0.12, -0.15, 0.34, 0.18, 1.8, IRON),
        ]),
        // Front dozer blade.
        box(0, 0.04, 1.24, 1.56, 0.34, 0.12, IRON),
        limb(-0.4, 0.2, 0.72, 0, 0, 0.5, 0.09, STEEL, 1),
        limb(0.4, 0.2, 0.72, 0, 0, 0.5, 0.09, STEEL, 1),
        // Upper slewing engine deck & counterweight.
        box(0, 0.44, -0.25, 1.38, 0.62, 1.65, YELLOW),
        box(0, 0.48, -1.04, 1.34, 0.54, 0.32, YELLOW_DARK),
        // Glazed operator cab & amber beacon.
        box(-0.18, 1.06, -0.18, 0.98, 1.05, 1.15, YELLOW),
        box(-0.18, 1.22, 0.38, 0.84, 0.72, 0.06, GLASS),
        box(-0.66, 1.22, -0.18, 0.06, 0.68, 0.9, GLASS),
        box(0.3, 1.22, -0.18, 0.06, 0.68, 0.9, GLASS),
        box(-0.18, 2.11, -0.18, 1.02, 0.08, 1.18, IRON_DARK),
        box(-0.18, 2.19, -0.18, 0.22, 0.14, 0.22, AMBER_GLOW, true),
        // Articulated hydraulic boom, stick & toothed bucket.
        limb(0.28, 0.78, 0.42, 0, 1.65, 1.05, 0.24, YELLOW, 0.88),
        limb(0.28, 2.4, 1.44, 0, -1.35, 0.98, 0.18, YELLOW_DARK, 0.85),
        limb(0.28, 1.08, 0.78, 0, 0.72, 0.85, 0.08, STEEL, 1),
        box(0.28, 0.7, 2.38, 0.62, 0.4, 0.52, IRON),
        box(0.28, 0.66, 2.66, 0.6, 0.08, 0.14, STEEL),
      ];
    }
  }
}

/** Build a distinct construction machine model for the building yard. */
export function siteMachineParts(kind: string): PropPart[] {
  switch (kind) {
    case 'hand-crane':
      return [
        // Heavy timber base sled.
        box(0, 0, 0, 2.1, 0.18, 2.7, WOOD_DARK),
        // Timber A-frame tower.
        limb(-0.85, 0.18, -0.95, 0.45, 3.6, 0.6, 0.16, WOOD, 0.9),
        limb(0.85, 0.18, -0.95, -0.45, 3.6, 0.6, 0.16, WOOD, 0.9),
        limb(-0.85, 0.18, 0.8, 0.45, 3.6, -1.15, 0.16, WOOD, 0.9),
        limb(0.85, 0.18, 0.8, -0.45, 3.6, -1.15, 0.16, WOOD, 0.9),
        box(0, 3.72, -0.35, 1.15, 0.22, 0.32, WOOD_DARK),
        // Spoked wooden treadwheel hoist.
        ...spokedWheel(-0.56, 0.95, -0.35, WOOD_DARK, WOOD_LIGHT),
        ...spokedWheel(0.56, 0.95, -0.35, WOOD_DARK, WOOD_LIGHT),
        limb(-0.56, 0.95, -0.35, 1.12, 0, 0, 0.18, WOOD_DARK, 1),
        // Angled jib boom, hemp rope & iron hook.
        limb(0, 1.6, -0.3, 0, 3.1, 2.55, 0.18, WOOD, 0.85),
        limb(0, 3.72, -0.35, 0, 0.95, 2.58, 0.055, ROPE, 1),
        limb(0, 4.65, 2.24, 0, -2.15, 0, 0.05, ROPE, 1),
        box(0, 2.38, 2.24, 0.16, 0.22, 0.12, IRON),
      ];
    case 'steam-shovel':
      return [
        // Heavy iron tracks.
        ...[-0.85, 0.85].map((sx) => box(sx, 0, 0, 0.42, 0.56, 3.1, IRON_DARK)),
        // Riveted boiler house & coal bunker.
        box(0, 0.56, -0.15, 2.05, 1.85, 2.55, '#3b4a43'),
        box(0, 2.41, -0.15, 2.25, 0.14, 2.75, IRON_DARK),
        cyl(0, 2.55, -0.65, 0.34, 1.25, IRON_DARK, 0.92),
        cyl(0, 3.75, -0.65, 0.42, 0.12, BRASS, 1.15),
        // Timber-and-iron boom, dipper stick & scoop bucket.
        limb(0, 1.2, 1.05, 0, 2.4, 2.1, 0.28, WOOD_DARK, 0.88),
        limb(0, 2.75, 2.3, 0, -1.65, 0.9, 0.18, IRON, 0.9),
        limb(0, 3.55, 3.12, 0, -2.25, 0.06, 0.05, IRON, 1),
        box(0, 0.88, 3.12, 0.92, 0.72, 0.82, IRON_DARK),
        box(0, 0.84, 3.56, 0.94, 0.12, 0.18, STEEL),
      ];
    case 'steam-crane':
      return [
        box(0, 0, 0, 2.2, 0.52, 3.1, IRON_DARK),
        ...[-0.96, 0.96].flatMap((sx) => [-0.95, 0.95].flatMap((sz) => wheel(sx, 0.34, sz, 0.22, IRON_DARK, IRON))),
        // Vertical boiler, brass band & cab.
        box(0, 0.52, -0.2, 1.75, 1.65, 1.9, '#483a34'),
        cyl(0, 0.65, -0.82, 0.78, 2.05, IRON, 1),
        cyl(0, 1.62, -0.82, 0.82, 0.1, BRASS, 1),
        cyl(0, 2.7, -0.82, 0.26, 0.95, IRON_DARK, 0.9),
        // Tall dark lattice jib & hoist chain.
        limb(-0.32, 1.4, 0.7, 0.2, 4.7, 3.1, 0.12, IRON_DARK, 0.8),
        limb(0.32, 1.4, 0.7, -0.2, 4.7, 3.1, 0.12, IRON_DARK, 0.8),
        limb(0, 2.7, -0.6, 0, 3.4, 4.35, 0.055, STEEL, 1),
        limb(0, 6.08, 3.76, 0, -2.6, 0, 0.05, STEEL, 1),
        box(0, 3.3, 3.76, 0.24, 0.3, 0.18, BRASS),
      ];
    case 'digger':
      return cargoVehicleParts('digger');
    case 'crane':
      return [
        // Heavy 6-wheel carrier chassis & extended outriggers.
        box(0, 0.44, -0.1, 1.9, 0.36, 4.85, IRON_DARK),
        ...[-1, 1].flatMap((s) => [-1.7, -0.4, 1.65].flatMap((sz) => wheel(s * 0.98, 0.46, sz, 0.26))),
        ...[-1, 1].flatMap((s) =>
          [-1.25, 1.15].flatMap((sz) => [box(s * 1.48, 0.42, sz, 1.15, 0.14, 0.18, YELLOW_DARK), box(s * 2.02, 0, sz, 0.26, 0.56, 0.26, IRON)]),
        ),
        // Driving cab.
        box(0, 0.8, 1.72, 2.05, 0.95, 1.32, YELLOW),
        box(0, 1.15, 2.36, 1.72, 0.48, 0.06, GLASS),
        // Upper slewing cab & counterweight.
        box(0, 0.82, -0.45, 2.15, 1.18, 2.35, YELLOW),
        box(-0.68, 0.98, 0.38, 0.68, 0.86, 0.92, GLASS),
        box(0, 0.92, -1.78, 2.08, 0.92, 0.62, IRON_DARK),
        box(0, 2.02, -0.25, 0.24, 0.16, 0.24, AMBER_GLOW, true),
        // Long telescoping boom reaching high over the house.
        limb(0, 1.82, -0.45, 0, 5.2, 4.35, 0.38, YELLOW, 0.62),
        limb(0, 5.2, 2.4, 0, 3.0, 2.65, 0.24, IRON, 0.72),
        // Hoist cable & yellow/black hook block.
        limb(0, 8.15, 5.02, 0, -3.45, 0, 0.055, IRON_DARK, 1),
        box(0, 4.36, 5.02, 0.34, 0.38, 0.26, YELLOW),
        box(0, 4.5, 5.02, 0.36, 0.08, 0.28, IRON_DARK),
        box(0, 4.2, 5.02, 0.14, 0.18, 0.1, STEEL),
      ];
    case 'tower-crane': {
      // High-rise lattice tower crane with concrete ballast base, operator cab, counter-jib, trolley & hook.
      const out: PropPart[] = [box(0, 0, 0, 3.0, 0.55, 3.0, '#8f9296'), box(0, 0.55, 0, 2.2, 0.4, 2.2, IRON_DARK)];
      // Four vertical lattice corner legs up to 19.6 m.
      for (const sx of [-0.62, 0.62]) {
        for (const sz of [-0.62, 0.62]) {
          out.push(box(sx, 0.95, sz, 0.16, 18.65, 0.16, YELLOW));
        }
      }
      // Cross-bracing rings & diagonals every 2.8 m.
      for (let y = 1.6; y < 19.2; y += 2.8) {
        out.push(
          box(0, y, -0.62, 1.4, 0.12, 0.12, YELLOW_DARK),
          box(0, y, 0.62, 1.4, 0.12, 0.12, YELLOW_DARK),
          box(-0.62, y, 0, 0.12, 0.12, 1.4, YELLOW_DARK),
          box(0.62, y, 0, 0.12, 0.12, 1.4, YELLOW_DARK),
          limb(-0.6, y, 0.6, 1.2, 2.6, 0, 0.08, YELLOW_DARK, 1),
          limb(0.6, y, -0.6, -1.2, 2.6, 0, 0.08, YELLOW_DARK, 1),
        );
      }
      // Slewing ring, operator cab & aviation beacon.
      out.push(
        box(0, 19.55, 0, 1.65, 0.45, 1.65, IRON_DARK),
        box(1.05, 19.4, 0.45, 0.95, 1.6, 1.25, YELLOW),
        box(1.08, 19.75, 1.06, 0.82, 0.95, 0.06, GLASS),
        // Apex A-frame spire & warning beacon.
        limb(-0.55, 20.0, 0, 0.55, 2.9, 0, 0.14, YELLOW, 0.85),
        limb(0.55, 20.0, 0, -0.55, 2.9, 0, 0.14, YELLOW, 0.85),
        box(0, 22.9, 0, 0.24, 0.24, 0.24, AMBER_GLOW, true),
        // Counter-jib & concrete counterweight blocks (-z side).
        box(0, 20.05, -2.9, 1.15, 0.42, 5.4, YELLOW),
        box(0, 20.47, -4.65, 1.55, 1.25, 1.85, '#9d9fa2'),
        limb(0, 22.8, 0, 0, -2.4, -4.9, 0.065, STEEL, 1),
        // Main horizontal lattice jib reaching over building (+z side).
        box(-0.52, 20.05, 6.4, 0.14, 0.95, 13.0, YELLOW),
        box(0.52, 20.05, 6.4, 0.14, 0.95, 13.0, YELLOW),
        box(0, 20.92, 6.4, 1.16, 0.14, 13.0, YELLOW_DARK),
        limb(0, 22.8, 0, 0, -1.9, 9.6, 0.065, STEEL, 1),
        // Trolley, wire cable & hook block suspended above the site.
        box(0, 19.72, 9.2, 0.92, 0.34, 0.85, IRON_DARK),
        limb(0, 19.72, 9.2, 0, -7.8, 0, 0.06, IRON_DARK, 1),
        box(0, 11.4, 9.2, 0.44, 0.56, 0.34, YELLOW),
        box(0, 11.62, 9.2, 0.46, 0.1, 0.36, IRON_DARK),
        box(0, 11.15, 9.2, 0.18, 0.25, 0.12, STEEL),
      );
      return out;
    }
    case 'concrete-lorry':
      return [
        box(0, 0.46, -0.1, 1.72, 0.3, 5.1, IRON_DARK),
        ...[-1, 1].flatMap((s) => [-1.72, -0.75, 1.82].flatMap((sz) => wheel(s * 0.96, 0.44, sz, 0.26))),
        // White & orange mixer cab.
        box(0, 0.76, 1.72, 2.04, 0.86, 1.44, WHITE),
        box(0, 1.62, 1.66, 1.92, 0.68, 1.28, WHITE),
        box(0, 1.66, 2.28, 1.68, 0.5, 0.06, GLASS),
        box(0, 0.86, 2.43, 0.98, 0.3, 0.06, IRON_DARK),
        box(0, 2.3, 1.7, 0.24, 0.14, 0.24, AMBER_GLOW, true),
        // Sloped rotating striped mixer drum on steel cradle.
        box(0, 0.76, -1.95, 1.4, 0.95, 0.22, IRON),
        box(0, 0.76, 0.55, 1.4, 0.72, 0.22, IRON),
        limb(0, 1.38, 0.45, 0, 0.86, -2.15, 1.42, WHITE, 0.86),
        limb(0, 1.56, -0.05, 0, 0.18, -0.45, 1.46, ORANGE, 0.98),
        limb(0, 1.86, -0.78, 0, 0.18, -0.45, 1.38, ORANGE, 0.98),
        // Rear pour hopper & angled chute.
        box(0, 1.98, -2.2, 0.82, 0.48, 0.56, IRON),
        limb(0, 1.42, -2.15, 0, -0.58, -1.15, 0.26, STEEL, 0.9),
      ];
    case 'builder-bot': {
      const bot = (bx: number, bz: number, tilt: number): PropPart[] => [
        // Twin tracked/footed base.
        box(bx - 0.18, 0, bz, 0.18, 0.16, 0.42, ALLOY_DARK),
        box(bx + 0.18, 0, bz, 0.18, 0.16, 0.42, ALLOY_DARK),
        // Articulated legs & torso.
        box(bx - 0.16, 0.16, bz, 0.12, 0.42, 0.14, ALLOY),
        box(bx + 0.16, 0.16, bz, 0.12, 0.42, 0.14, ALLOY),
        box(bx, 0.56, bz, 0.46, 0.44, 0.3, ALLOY),
        box(bx, 0.72, bz + 0.14, 0.32, 0.16, 0.06, ORANGE),
        // Head with glowing cyan optic visor.
        box(bx, 1.02, bz, 0.3, 0.24, 0.26, ALLOY),
        box(bx, 1.1, bz + 0.13, 0.24, 0.08, 0.04, CYAN_GLOW, true),
        // Twin manipulator arms + holo-emitter.
        limb(bx - 0.26, 0.9, bz, -0.06, -0.22 + tilt, 0.36, 0.09, ALLOY_DARK, 0.9),
        limb(bx + 0.26, 0.9, bz, 0.06, -0.18 - tilt, 0.34, 0.09, ALLOY_DARK, 0.9),
        ball(bx + 0.32, 0.68 - tilt, bz + 0.38, 0.12, CYAN_GLOW, 1, true),
      ];
      return [...bot(-0.46, 0.06, 0.05), ...bot(0.48, -0.14, -0.05)];
    }
    default:
      return [box(0, 0, 0, 1, 1, 1, YELLOW)];
  }
}
