import type { Perch } from './perches';
import type { PlayerAct } from './player-act';
import { buildProp, DEFAULT_PROP_COLORS, type PropPart } from './prop-parts';

type V = { x: number; y: number; z: number };

const STEEL = '#c3ccd6';
const IRON = '#2a303a';
const PLATE = '#e0a03c';
const FOAM = '#eef6fb';

const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: string, glow = false): PropPart => ({
  s: 'box',
  x,
  y,
  z,
  w,
  h,
  d,
  c,
  glow,
});
const cyl = (x: number, y: number, z: number, w: number, h: number, c: string, taper = 1): PropPart => ({ s: 'cyl', x, y, z, w, h, d: w, c, taper });
const ball = (x: number, y: number, z: number, w: number, c: string): PropPart => ({ s: 'ball', x, y, z, w, h: w, d: w, c });

/** Things in someone's hands or on the worktop in front of them while they're busy. */
export interface ActProps {
  /** Around the body, facing the way it faces: +Z ahead, +X toward its own left, the origin between its feet. */
  held: PropPart[];
  /** On the furniture being used, in the same terms but square to the furniture. */
  worktop: PropPart[];
}

/** `hands` are where the wrists are, in the body's own terms. */
export function actProps(act: PlayerAct, hands: { l: V; r: V }, perch: Perch | null, seconds: number): ActProps {
  const held: PropPart[] = [];
  const worktop: PropPart[] = [];
  const { l, r } = hands;
  const mid = { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2, z: (l.z + r.z) / 2 };
  const top = perch?.on?.surface ?? 0.92;
  // On the worktop, beside where they stand.
  const wx = perch?.on?.reach.x ?? 0;
  const wz = perch?.on?.reach.z ?? 0.5;
  switch (act.prop) {
    case 'barbell': {
      const y = mid.y;
      held.push(box(0, y - 0.015, mid.z, 1.7, 0.03, 0.03, act.active ? '#ffe28a' : STEEL, act.active));
      for (const side of [-1, 1])
        held.push(box(side * 0.74, y - 0.2, mid.z, 0.05, 0.4, 0.4, PLATE), box(side * 0.66, y - 0.14, mid.z, 0.05, 0.28, 0.28, IRON));
      break;
    }
    case 'pullup-bar': {
      const y = mid.y + 0.03;
      held.push(box(0, y, mid.z, 1.5, 0.045, 0.045, STEEL));
      for (const side of [-1, 1]) held.push(box(side * 0.75, 0, mid.z, 0.07, y + 0.12, 0.07, IRON), box(side * 0.75, 0, mid.z, 0.1, 0.05, 0.8, IRON));
      break;
    }
    case 'heavy-bag': {
      const swing = act.value * 0.28;
      held.push(
        cyl(0, 1.75, 0.72, 0.025, 0.95, STEEL),
        cyl(0, 0.62, 0.72 + swing, 0.36, 1.1, '#8c3b35'),
        cyl(0, 1.1, 0.72 + swing, 0.37, 0.14, '#ead9c0'),
      );
      break;
    }
    case 'track':
      if (!perch?.on) held.push(...buildProp('treadmill', 0.8, 1.7).map((p) => ({ ...p, x: -p.x, z: -p.z })));
      break;
    case 'mat':
    case 'yoga-aura':
      if (!perch?.on) held.push(...buildProp('mat', 0.75, 1.9, { ...DEFAULT_PROP_COLORS, accent: '#5a8f7b' }));
      break;
    case 'board': {
      worktop.push(box(wx, top, wz, 0.5, 0.03, 0.3, '#b98449'));
      act.items.forEach((it, i) => {
        const x = wx - 0.18 + (0.36 / Math.max(1, act.items.length - 1 || 1)) * i;
        if (!it.done) worktop.push(ball(x, top + 0.03, wz, 0.1, it.color));
        else for (const [dx, dz] of [[-0.025, -0.03], [0.025, 0], [-0.015, 0.045]] as const) worktop.push(box(x + dx, top + 0.03, wz + dz, 0.035, 0.025, 0.035, it.color)); // prettier-ignore
      });
      held.push(box(r.x, r.y - 0.02, r.z + 0.12, 0.012, 0.05, 0.2, '#e8eef4'), box(r.x, r.y - 0.015, r.z + 0.01, 0.025, 0.035, 0.09, IRON));
      break;
    }
    case 'mixing-whisk': {
      // Wooden-handled metallic wire whisk (NO knife!)
      held.push(
        cyl(r.x, r.y - 0.01, r.z + 0.02, 0.026, 0.12, '#92400e'),
        cyl(r.x, r.y + 0.11, r.z + 0.04, 0.014, 0.08, STEEL),
        ball(r.x, r.y + 0.19, r.z + 0.05, 0.072, STEEL),
        ball(r.x, r.y + 0.18, r.z + 0.05, 0.042, '#94a3b8'),
      );
      break;
    }
    case 'spatula-pan': {
      // Slotted steel turner spatula for skillet & grill
      held.push(
        box(r.x, r.y - 0.02, r.z + 0.02, 0.024, 0.022, 0.13, '#5b4636'),
        box(r.x, r.y - 0.015, r.z + 0.14, 0.014, 0.014, 0.14, STEEL),
        box(r.x, r.y - 0.025, r.z + 0.23, 0.075, 0.01, 0.095, '#94a3b8'),
      );
      break;
    }
    case 'oven-mitts': {
      // Quilted terracotta oven mitts on both hands
      held.push(box(l.x, l.y - 0.04, l.z + 0.02, 0.115, 0.12, 0.15, '#c2410c'), box(r.x, r.y - 0.04, r.z + 0.02, 0.115, 0.12, 0.15, '#c2410c'));
      break;
    }
    case 'rinse-hands': {
      // Bare/wet hands — zero knife, spoon, or spatula
      break;
    }
    case 'skillet':
    case 'simmer': {
      const pot = act.prop === 'simmer';
      const w = pot ? 0.3 : 0.34;
      const rim = top + (pot ? 0.2 : 0.07);
      worktop.push(
        cyl(wx, top, wz, w * 0.9, 0.015, act.active ? '#ffb648' : '#4aa8ff'),
        cyl(wx, top + 0.015, wz, w, rim - top - 0.015, IRON, pot ? 1 : 1.12),
      );
      worktop.push(box(wx + w / 2 + 0.11, rim - 0.035, wz, 0.24, 0.025, 0.035, '#5b4636'));
      act.items.forEach((it, i) => {
        const a = (i / Math.max(1, act.items.length)) * Math.PI * 2;
        const toss = pot ? 0 : act.value * (0.18 + (i % 2) * 0.09);
        worktop.push(ball(wx + Math.sin(a) * w * 0.26, rim - 0.03 + toss, wz + Math.cos(a) * w * 0.22, 0.075, it.color));
      });
      // Steam, or smoke when it's going wrong.
      for (let i = 0; i < 3; i++) {
        const k = (seconds * 0.45 + i / 3) % 1;
        worktop.push(
          cyl(wx - 0.08 + i * 0.08 + Math.sin(seconds * 1.7 + i * 2) * 0.02, rim + 0.05 + k * 0.26, wz, 0.014, 0.05 + k * 0.07, '#dfe3e8'),
        );
      }
      held.push(box(r.x, r.y - 0.14, r.z + 0.03, 0.02, 0.2, 0.02, '#c08a52'));
      break;
    }
    case 'oven':
      held.push(
        box(mid.x, mid.y - 0.02, mid.z + 0.06, 0.4, 0.06, 0.28, STEEL),
        box(mid.x, mid.y + 0.03, mid.z + 0.06, 0.32, 0.05, 0.2, act.active ? '#e09a3a' : '#e8cfa0'),
      );
      break;
    case 'sink': {
      const clean = Math.round(act.value * 5);
      for (let i = 0; i < clean; i++) worktop.push(cyl(wx + 0.2, top + i * 0.022, wz - 0.1, 0.24, 0.018, '#f2f4f6'));
      for (let i = 0; i < 6; i++)
        worktop.push(ball(wx - 0.14 + i * 0.055, top - 0.01 + Math.sin(seconds * 3 + i) * 0.008, wz + ((i * 7) % 5) * 0.03 - 0.06, 0.06, FOAM));
      if (act.active) worktop.push(cyl(wx, top, wz - 0.06, 0.02, 0.2, '#9fd8f5'));
      held.push(cyl(l.x * 0.6, l.y - 0.01, l.z + 0.08, 0.24, 0.02, '#f7f4ec'), box(r.x * 0.7, r.y + 0.01, r.z + 0.06, 0.09, 0.04, 0.06, '#f4cf3a'));
      break;
    }
    case 'cafe-bar':
    case 'cafe-table':
      held.push(cyl(r.x, r.y - 0.01, r.z + 0.05, 0.08, 0.09, '#f7f4ec', 1.15), cyl(r.x, r.y + 0.08, r.z + 0.05, 0.075, 0.004, '#6b4428'));
      break;
    case 'desk':
    case 'desk-study':
    case 'couch-lounge':
      held.push(
        box(mid.x - 0.09, mid.y, mid.z + 0.08, 0.17, 0.02, 0.23, '#faf5e8'),
        box(mid.x + 0.09, mid.y, mid.z + 0.08, 0.17, 0.02, 0.23, '#faf5e8'),
      );
      held.push(box(mid.x, mid.y - 0.012, mid.z + 0.08, 0.38, 0.012, 0.25, '#4b6fa8'));
      break;
    case 'laundry-station':
      held.push(box(mid.x, mid.y - 0.06, mid.z + 0.05, Math.max(0.16, Math.abs(l.x - r.x)), 0.12, 0.2, '#5f92cf'));
      break;
    case 'shower-booth':
      for (let i = 0; i < 7; i++) {
        const k = (seconds * 1.6 + i * 0.37) % 1;
        held.push(cyl(-0.18 + i * 0.06, 2 - k * 1.8, 0.1 - ((i * 3) % 4) * 0.05, 0.012, 0.14, '#a9dcf5'));
      }
      break;
    case 'broom': {
      const sweep = Math.sin(act.value * Math.PI * 2) * 0.12;
      held.push(
        box(mid.x, 0.12, mid.z + 0.1, 0.03, Math.max(0.6, mid.y + 0.25), 0.03, '#b98449'),
        box(mid.x + sweep, 0, mid.z + 0.12, 0.34, 0.14, 0.09, '#e3b93f'),
      );
      break;
    }
    case 'creative-easel':
      held.push(
        box(-0.26, 0, 0.78, 0.04, 1.5, 0.04, '#9e6d3d'),
        box(0.26, 0, 0.78, 0.04, 1.5, 0.04, '#9e6d3d'),
        box(0, 0.8, 0.76, 0.66, 0.8, 0.03, '#faf7ef'),
      );
      held.push(box(-0.08, 1.05, 0.738, 0.28, 0.08, 0.01, '#d9705f'), box(0.08, 1.22, 0.738, 0.24, 0.08, 0.01, '#5a9bd0'));
      held.push(box(r.x, r.y, r.z + 0.09, 0.015, 0.015, 0.18, '#c08a52'));
      break;
    case 'fridge-door': {
      // Illuminated interior box + swinging door + stocked shelf jars/cartons.
      const swing = Math.min(1, Math.max(0.15, act.value));
      worktop.push(
        box(wx, 0.05, wz + 0.15, 0.72, 1.72, 0.42, '#dce4ec'),
        box(wx, 0.12, wz + 0.02, 0.62, 1.56, 0.12, '#fff9db', true),
        box(wx, 0.58, wz + 0.05, 0.58, 0.03, 0.24, '#cbd5e1'),
        box(wx, 1.02, wz + 0.05, 0.58, 0.03, 0.24, '#cbd5e1'),
        cyl(wx - 0.16, 1.04, wz + 0.04, 0.08, 0.2, '#86efac'),
        box(wx + 0.08, 1.04, wz + 0.04, 0.14, 0.22, 0.12, '#93c5fd'),
        box(wx - 0.1, 0.6, wz + 0.04, 0.18, 0.14, 0.14, '#fde68a'),
        box(wx - 0.34 - swing * 0.28, 0.05, wz - 0.12 - swing * 0.28, 0.06, 1.7, 0.56, '#eef2f6'),
      );
      break;
    }
    case 'tabletop-board': {
      // Framed wood/felt tabletop board with alternating squares, standing piece tokens, and fanned cards.
      worktop.push(box(wx, top, wz, 0.52, 0.022, 0.52, '#6b472d'), box(wx, top + 0.016, wz, 0.44, 0.012, 0.44, '#1f4e41'));
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 4; col++) {
          const light = (row + col) % 2 === 0;
          worktop.push(box(wx - 0.145 + col * 0.097, top + 0.024, wz - 0.145 + row * 0.097, 0.09, 0.008, 0.09, light ? '#e8d5b5' : '#4a3525'));
        }
      }
      for (let i = 0; i < 6; i++) {
        const px = wx - 0.15 + (i % 3) * 0.15;
        const pz = wz + (i < 3 ? -0.14 : 0.14);
        const hop = Math.sin(seconds * 2.8 + i) * 0.018 * (act.active && i === 1 ? 1 : 0);
        worktop.push(cyl(px, top + 0.032 + Math.max(0, hop), pz, 0.042, 0.072, i < 3 ? '#f8fafc' : '#1e293b', 0.78));
        worktop.push(ball(px, top + 0.112 + Math.max(0, hop), pz, 0.032, i < 3 ? '#f1f5f9' : '#334155'));
      }
      // Small fanned hand held by the seated actor
      held.push(
        box(r.x - 0.022, r.y, r.z + 0.04, 0.052, 0.076, 0.006, '#fffdf7'),
        box(r.x + 0.016, r.y + 0.006, r.z + 0.046, 0.052, 0.076, 0.006, '#f8fafc'),
        box(r.x + 0.016, r.y + 0.01, r.z + 0.05, 0.022, 0.022, 0.002, '#b91c1c'),
      );
      break;
    }
    case 'plate-utensil': {
      // Plate / feast platter resting on the table surface + colored food portions + steam + rising fork!
      const isFeast = act.items.length >= 3;
      const plateW = isFeast ? 0.36 : 0.26;
      worktop.push(cyl(wx, top, wz, plateW, 0.022, '#f7f4ec'));
      const foodColors = act.items.length ? act.items : [{ color: '#d98a4a', accent: '#fde68a', done: true }];
      foodColors.slice(0, 4).forEach((it, idx) => {
        const angle = (idx / Math.max(1, foodColors.length)) * Math.PI * 2;
        const rad = foodColors.length === 1 ? 0 : plateW * 0.22;
        worktop.push(ball(wx + Math.cos(angle) * rad, top + 0.028, wz + Math.sin(angle) * rad, isFeast ? 0.08 : 0.07, it.color));
      });
      // Soft rising steam while fresh
      for (let i = 0; i < 2; i++) {
        const k = (seconds * 0.55 + i * 0.5) % 1;
        worktop.push(cyl(wx - 0.04 + i * 0.08, top + 0.08 + k * 0.16, wz, 0.012, 0.04 + k * 0.05, '#e2e8f0'));
      }
      // Animated utensil lifting from the plate toward the mouth on each bite cycle
      const lift = Math.max(0, Math.sin(act.value * Math.PI)) * 0.12;
      held.push(
        cyl(mid.x, mid.y - 0.02, mid.z + 0.06, 0.22, 0.018, '#f7f4ec'),
        box(r.x, r.y + 0.01 + lift, r.z + 0.06, 0.014, 0.014, 0.17, STEEL),
        box(r.x, r.y + 0.014 + lift, r.z + 0.145, 0.032, 0.01, 0.04, STEEL),
      );
      break;
    }
    case 'bed-blanket': {
      const breathe = Math.sin(seconds * 1.4) * 0.018;
      worktop.push(
        box(wx, 0.28, wz, 1.35, 0.18, 1.85, '#e2e8f0'),
        box(wx, 0.48, wz - 0.65, 0.85, 0.14, 0.36, '#f8fafc'),
        box(wx, 0.47 + breathe, wz + 0.18, 1.38, 0.12 + Math.max(0, breathe), 1.32, '#64748b'),
        // Bedside alarm clock glow
        box(wx + 0.84, 0.56, wz - 0.62, 0.14, 0.1, 0.08, '#0f172a'),
        box(wx + 0.84, 0.59, wz - 0.57, 0.09, 0.04, 0.015, '#38bdf8', true),
      );
      break;
    }
    case 'mirror-vanity': {
      const steam = (seconds * 0.5) % 1;
      worktop.push(
        box(wx, 0.82, wz + 0.05, 0.72, 0.08, 0.42, '#f1f5f9'),
        cyl(wx, 0.88, wz - 0.04, 0.05, 0.16, STEEL),
        box(wx, 1.18, wz + 0.22, 0.64, 0.72, 0.04, '#8b5e3c'),
        box(wx, 1.21, wz + 0.19, 0.54, 0.62, 0.02, '#e0f2fe', true),
        cyl(wx - 0.12, 1.02 + steam * 0.24, wz + 0.04, 0.03, 0.06, '#e2e8f0'),
      );
      // Toothbrush / wash towel in right hand
      held.push(box(r.x, r.y + 0.02, r.z + 0.06, 0.016, 0.016, 0.15, '#38bdf8'), box(r.x, r.y + 0.03, r.z + 0.12, 0.024, 0.02, 0.03, '#f8fafc'));
      break;
    }
    case 'wardrobe-doors': {
      const swing = Math.min(1, Math.max(0.2, act.value));
      const colors = act.items.length ? act.items.slice(0, 4).map((i) => i.color) : ['#3b82f6', '#ef4444', '#10b981', '#f59e0b'];
      worktop.push(
        box(wx, 0.04, wz + 0.18, 1.06, 1.88, 0.44, '#6b472d'),
        box(wx, 0.12, wz + 0.06, 0.94, 1.72, 0.22, '#2d241c'),
        box(wx, 1.56, wz + 0.02, 0.92, 0.03, 0.03, STEEL),
        box(wx - 0.48 - swing * 0.34, 0.06, wz - 0.14 - swing * 0.22, 0.05, 1.84, 0.48, '#8a5d3b'),
        box(wx + 0.48 + swing * 0.34, 0.06, wz - 0.14 - swing * 0.22, 0.05, 1.84, 0.48, '#8a5d3b'),
      );
      colors.forEach((hex, idx) => {
        worktop.push(box(wx - 0.3 + idx * 0.2, 0.78, wz + 0.02, 0.14, 0.72, 0.1, hex));
      });
      held.push(box(mid.x, mid.y - 0.05, mid.z + 0.06, 0.34, 0.22, 0.06, colors[0]!));
      break;
    }
    case 'lounge-mug': {
      const lift = Math.max(0, Math.sin(act.value * Math.PI)) * 0.12;
      const steamK = (seconds * 0.65) % 1;
      held.push(
        cyl(r.x, r.y - 0.02 + lift, r.z + 0.06, 0.085, 0.095, '#f8fafc'),
        cyl(r.x, r.y + 0.072 + lift, r.z + 0.06, 0.072, 0.008, '#78350f'),
        cyl(r.x, r.y + 0.11 + lift + steamK * 0.14, r.z + 0.06, 0.014, 0.05, '#e2e8f0'),
      );
      break;
    }
    case 'lounge-phone': {
      held.push(
        box(mid.x, mid.y + 0.02, mid.z + 0.08, 0.09, 0.15, 0.016, '#0f172a'),
        box(mid.x, mid.y + 0.025, mid.z + 0.069, 0.076, 0.128, 0.004, '#38bdf8', true),
      );
      break;
    }
    case 'lounge-tv': {
      worktop.push(box(wx, 0.48, wz + 0.75, 1.15, 0.68, 0.05, '#0f172a'), box(wx, 0.52, wz + 0.72, 1.04, 0.58, 0.02, '#60a5fa', true));
      held.push(box(r.x, r.y - 0.01, r.z + 0.07, 0.04, 0.022, 0.14, '#1e293b'));
      break;
    }
    case 'workstation-forge': {
      const spark = (seconds * 2.2) % 1;
      worktop.push(
        box(wx, 0.44, wz + 0.08, 0.88, 0.72, 0.52, '#334155'),
        box(wx, 0.82, wz + 0.08, 0.62, 0.1, 0.34, IRON),
        box(wx - 0.12, 0.54, wz - 0.17, 0.32, 0.24, 0.08, '#f97316', true),
        ball(wx - 0.08 + Math.sin(seconds * 5) * 0.08, 0.96 + spark * 0.22, wz + 0.04, 0.036, '#fde047'),
        ball(wx + 0.12 - Math.cos(seconds * 4) * 0.06, 0.92 + ((spark + 0.5) % 1) * 0.2, wz + 0.02, 0.028, '#fb923c'),
      );
      held.push(box(r.x, r.y - 0.02, r.z + 0.11, 0.028, 0.028, 0.28, '#8b5e3c'), box(r.x, r.y, r.z + 0.24, 0.09, 0.06, 0.06, IRON));
      break;
    }
    case 'espresso-bar': {
      const steamK = (seconds * 0.7) % 1;
      worktop.push(
        box(wx - 0.18, 0.94, wz + 0.1, 0.44, 0.38, 0.3, STEEL),
        box(wx - 0.18, 1.08, wz - 0.04, 0.32, 0.06, 0.04, '#1e293b'),
        cyl(wx + 0.18, 0.92, wz + 0.02, 0.09, 0.1, '#f8fafc'),
        cyl(wx + 0.18, 1.04 + steamK * 0.16, wz + 0.02, 0.018, 0.05, '#e2e8f0'),
      );
      held.push(cyl(r.x, r.y - 0.01, r.z + 0.06, 0.09, 0.095, '#f8fafc'), cyl(r.x, r.y + 0.08, r.z + 0.06, 0.076, 0.008, '#6b4428'));
      break;
    }
    case 'desk-terminal': {
      worktop.push(
        box(wx, 0.84, wz + 0.18, 0.56, 0.38, 0.04, '#0f172a'),
        box(wx, 0.86, wz + 0.15, 0.5, 0.32, 0.015, '#38bdf8', true),
        box(wx, 0.75, wz - 0.04, 0.42, 0.025, 0.14, '#1e293b'),
      );
      held.push(box(r.x, r.y, r.z + 0.06, 0.016, 0.016, 0.16, '#475569'));
      break;
    }
  }
  return { held, worktop };
}
