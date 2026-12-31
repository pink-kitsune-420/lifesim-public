import * as THREE from 'three';
import type { ArtStyleRender, RigPalette } from '@lifesim/bundled';
import { styledProportions, type StyledProportionTargets } from '../rig3d/anime-body-shape';
import { buildSkeletonOnlyRig } from '../rig3d/skeleton-rig';
import type { Rig3DInstance } from '../rig3d/rig3d-types';
import { hashText } from './prop-parts';
import { mainLayer } from '@lifesim/bundled';
import { buildChibiGarb, sleeveAt, sleeveCuts } from './chibi-garb';
import { Clay, type Hold, type V3 } from './chibi-clay';
import { buildChibiWings } from './chibi-wings';
import { buildFacePatch, buildChibiHead, HEAD_DOWN, mix, chibiFaceTexture, type ChibiMood } from './chibi-head';

/**
 * A super-deformed anime figure: a big round head with a painted face on a small simple body. The character's own rig is
 * built short and kept as the skeleton inside, unseen, so walking, sitting, activities and holding on to each other all
 * work as they do for everyone else.
 */
const CHIBI_BONES: Readonly<StyledProportionTargets> = {
  head: 1,
  leg: 0.52,
  torso: 0.54,
  upperArmLen: 0.52,
  forearmLen: 0.48,
  neckGirth: 1,
  neckLength: 0.5,
  hand: 1,
  foot: 0.8,
  armGirth: 1,
  calf: 1,
  definition: 0,
  buildScale: 0.78,
};
/** Drawn this much larger, they stand about 1.45 m tall and can use full-size furniture. */
export const CHIBI_SCALE = 1.1;

/** How high the hips belong, in metres above the floor, when resting on furniture made for full-size people. */
const HIPS_AT: Readonly<Record<string, number>> = {
  seated: 0.54,
  'seated-lean': 0.53,
  'cross-legged': 0.51,
  lounging: 0.52,
  leaning: 0.52,
  lying: 0.15,
  'lying-reclined': 0.15,
  'couch-side': 0.14,
  'couch-sprawl': 0.15,
  sleeping: 0.15,
  kneeling: 0.28,
  'kneel-back': 0.28,
};

export const needsSeatLift = (bodyLoop: string): boolean => Object.hasOwn(HIPS_AT, bodyLoop);

/** How far to raise someone with short legs so they rest on the seat, not in it. */
export function seatLift(bodyLoop: string, hipsAboveFloor: number, localSeatHeightM?: number): number {
  const at = HIPS_AT[bodyLoop];
  if (at === undefined) return 0;
  if (
    localSeatHeightM !== undefined &&
    (bodyLoop === 'seated' || bodyLoop === 'seated-lean' || bodyLoop === 'cross-legged' || bodyLoop === 'lounging' || bodyLoop === 'leaning')
  ) {
    if (localSeatHeightM <= hipsAboveFloor + 0.02) return 0;
    return Math.max(0, at + (localSeatHeightM - 0.45) - hipsAboveFloor);
  }
  return Math.max(0, at - hipsAboveFloor);
}

export interface ChibiLook {
  /** Flat stepped tones, matching the world's cel shading. */
  cel: boolean;
  ink: string | null;
  /** Shares the world's ambient light with a material. */
  lift<T extends THREE.Material>(material: T): T;
}

const LONG_SLEEVES = new Set(['hoodie', 'jacket', 'sweater', 'button-up', 'blazer', 'parka', 'long-sleeve', 'pajamas']);
const OPEN_FRONT = new Set(['jacket', 'blazer']);

function buildChibiBody(pal: RigPalette, joint: (name: string) => THREE.Vector3, bone: (name: string) => number): THREE.BufferGeometry {
  const clay = new Clay();
  const { skin, topAccent } = pal;
  const dressed = pal.dressState !== 'basewear' && pal.dressState !== 'underwear';
  const topOff = pal.topLayer === 'removed' || (!dressed && pal.underwearTop === 'none');
  const garb = dressed && !topOff ? pal.garb : undefined;
  const top = !dressed
    ? pal.underwearTop === 'none'
      ? skin
      : pal.underwearColor || '#334155'
    : garb
      ? mainLayer(garb).color
      : topOff
        ? mix(pal.top, '#ffffff', 0.55)
        : pal.top;
  const style = garb ? 'garb' : topOff || !dressed ? 'tank' : (pal.topStyle ?? 'tee');
  const dress = style === 'dress';
  const lower = garb ? 'hose' : !dressed || pal.bottomLayer === 'removed' ? 'shorts' : (pal.bottomStyle ?? 'jeans');
  const bottom = !dressed ? pal.underwearColor || '#334155' : (garb?.legs.color ?? pal.bottom);
  const trim = mix(top, '#1a1420', 0.22);
  const J = (n: string): V3 => joint(n).toArray() as V3;
  const B = bone;
  const [hips, spine, chest, neck] = [J('hips'), J('spine'), J('chest'), J('neck')];
  const between = (a: number, b: number, t: number): Hold => [
    [a, 1 - t],
    [b, t],
  ];
  const lerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  // Trunk: a soft pear from the seat of the trousers to the neck.
  const spineAt = (y: number): Hold =>
    y <= hips[1]
      ? [[B('hips'), 1]]
      : y <= spine[1]
        ? between(B('hips'), B('spine'), (y - hips[1]) / (spine[1] - hips[1]))
        : y <= chest[1]
          ? between(B('spine'), B('chest'), (y - spine[1]) / (chest[1] - spine[1]))
          : [[B('chest'), 1]];
  const crotch = J('lThigh')[1] - 0.062;
  const H = neck[1] - crotch;
  const waist = crotch + H * 0.36;
  const fem = (pal.frameBlendPct ?? (/she/.test(pal.pronouns?.toLowerCase() ?? '') ? 60 : 0)) > 30;
  const bust = pal.chestStyle === 'developed' ? 0.012 : 0;
  const slim = fem ? 0.9 : 1;
  const bulky = style === 'hoodie' || style === 'parka' || style === 'sweater' ? 0.008 : 0;
  const shape: [t: number, w: number, d: number, z: number, part: 'low' | 'top' | 'cape' | 'skin'][] = [
    [0, 0.002, 0.002, 0, 'low'],
    [0.01, 0.06, 0.05, 0, 'low'],
    [0.1, 0.105, 0.088, 0, 'low'],
    [0.24, 0.112, 0.093, 0, 'low'],
    [0.34, 0.1, 0.085, 0, 'low'],
    [0.34, 0.104 + bulky, 0.089 + bulky, 0, 'top'],
    [0.38, 0.104 + bulky, 0.089 + bulky, 0, 'top'],
    [0.5, 0.088 * slim + bulky, 0.076 + bulky, 0, 'top'],
    [0.68, 0.104 * (fem ? 0.95 : 1.04) + bulky, 0.088 + bust + bulky, bust * 0.6, 'top'],
    [0.84, 0.109 * (fem ? 0.94 : 1.03) + bulky, 0.076 + bust * 0.4 + bulky, 0, 'top'],
    [0.94, 0.09 + bulky, 0.062, 0, 'top'],
    [0.99, 0.064, 0.052, 0, 'top'],
    [1.02, 0.047, 0.045, 0, 'top'],
    [1.02, 0.043, 0.041, 0, 'skin'],
    [1.2, 0.042, 0.04, 0, 'skin'],
  ];
  // What lies over the shoulders and stops above the waist.
  const cape = garb?.layers.filter((l) => l.hem < 0.9).at(-1);
  if (cape) {
    const at = shape.findIndex(([t, , , , part]) => part === 'top' && t > 0.8);
    const [, w, d, z] = shape[at]!;
    shape.splice(at, 0, [0.83, w, d, z, 'top'], [0.83, w + 0.004, d + 0.004, z, 'cape']);
    for (const row of shape.slice(at + 2)) if (row[4] === 'top') row[4] = 'cape';
  }
  const lowColor = dress ? top : bottom;
  clay.tube(
    shape.map(([t, w, d, z, part]) => {
      const y = crotch + H * t;
      return {
        at: [0, y, hips[2] * 0.4 + 0.004 + z] as V3,
        w,
        d,
        hold: spineAt(y),
        color: part === 'low' ? lowColor : part === 'top' ? top : part === 'cape' ? cape!.color : skin,
      };
    }),
    { color: top, round: 32 },
  );
  // A hem band, so the top reads as a separate piece.
  const band = (t: number, w: number, d: number, h: number, color: string) => {
    const y = crotch + H * t;
    clay.tube(
      [-1, -0.6, 0.6, 1].map((k) => ({
        at: [0, y + k * h, hips[2] * 0.4 + 0.004] as V3,
        w: w - (Math.abs(k) === 1 ? 0.006 : 0),
        d: d - (Math.abs(k) === 1 ? 0.006 : 0),
        hold: spineAt(y),
      })),
      { color, round: 32 },
    );
  };
  if (!dress && !garb) band(0.36, 0.108 + bulky, 0.093 + bulky, 0.009, trim);
  const collar = (w: number, h: number, color: string) => {
    const hold: Hold = [[B('chest'), 1]];
    clay.tube(
      Array.from({ length: 21 }, (_, i) => {
        const a = (i / 20) * Math.PI * 2;
        return {
          at: [Math.sin(a) * w, neck[1] - 0.006 - 0.016 * Math.cos(a), hips[2] * 0.4 + 0.004 + Math.cos(a) * w * 0.95] as V3,
          w: h,
          d: 0.011,
          hold,
        };
      }),
      { color, side: [0, 1, 0], round: 8 },
    );
  };
  if (style === 'hoodie' || style === 'parka') {
    clay.ball([0, neck[1] - 0.012, hips[2] * 0.4 - 0.072], [0.094, 0.05, 0.05], mix(top, '#1a1420', 0.08), [[B('chest'), 1]]);
    collar(0.064, 0.019, top);
    for (const s of [-1, 1])
      clay.tube(
        [0, 0.5, 1].map((t) => ({
          at: [s * 0.026, neck[1] - 0.045 - 0.06 * t, 0.098 + 0.012 * t] as V3,
          w: 0.0045,
          hold: [[B('chest'), 1]] as Hold,
        })),
        { color: '#f4efe6', round: 6 },
      );
  } else if (style === 'button-up' || style === 'blazer') collar(0.056, 0.015, style === 'blazer' ? trim : mix(top, '#ffffff', 0.25));
  else if (style !== 'tank' && !dress) collar(0.052, 0.009, garb ? (garb.layers.at(-1)!.trim ?? mix(cape?.color ?? top, '#1a1420', 0.22)) : trim);
  if (OPEN_FRONT.has(style) || style === 'button-up') {
    const wide = style === 'button-up' ? 0.004 : 0.024;
    clay.tube(
      [0.4, 0.55, 0.72, 0.88, 0.97].map((t) => ({
        at: [0, crotch + H * t, 0.082 + (t < 0.9 ? 0.018 : -0.004)] as V3,
        w: wide * (0.7 + 0.5 * t),
        d: 0.008,
        hold: spineAt(crotch + H * t),
      })),
      { color: style === 'button-up' ? trim : topAccent, round: 8 },
    );
  }
  if (pal.outfitKind === 'barista' || pal.outfitKind === 'kitchen') {
    // An apron over the front.
    const apron = pal.outfitKind === 'kitchen' ? '#f6f2ea' : mix(topAccent, '#2a1a14', 0.55);
    clay.tube(
      [0.08, 0.2, 0.36, 0.55, 0.72, 0.8].map((t, i) => ({
        at: [0, crotch + H * t, 0.052] as V3,
        w: [0.1, 0.112, 0.112, 0.082, 0.066, 0.06][i]!,
        d: [0.062, 0.066, 0.066, 0.062, 0.058, 0.05][i]!,
        hold: spineAt(crotch + H * t),
      })),
      { color: apron, round: 20 },
    );
  }

  // Legs, shoes, and whatever covers them.
  for (const s of ['l', 'r'] as const) {
    const [thigh, shin, foot, toe] = [J(`${s}Thigh`), J(`${s}Shin`), J(`${s}Foot`), J(`${s}Toe`)];
    const x = Math.sign(thigh[0]) || 1;
    const [T, N, F] = [B(`${s}Thigh`), B(`${s}Shin`), B(`${s}Foot`)];
    const inAt = (p: V3, k: number): V3 => [x * (Math.abs(p[0]) * k), p[1], p[2]];
    const [a, k, f] = [inAt(thigh, 0.74), inAt(shin, 0.74), inAt(foot, 0.74)];
    const long = !dress && !['shorts', 'skirt'].includes(lower);
    const loose = lower === 'joggers' ? 0.005 : 0;
    const cut = lower === 'shorts' && !dress ? 0.72 : 0;
    const leg = (t: number): { at: V3; hold: Hold } =>
      t < 0.5
        ? { at: lerp(a, k, t * 2), hold: t < 0.12 ? between(B('hips'), T, 0.5 + t * 4) : between(T, N, Math.max(0, (t - 0.34) / 0.32)) }
        : { at: lerp(k, f, t * 2 - 1), hold: t < 0.66 ? between(T, N, (t - 0.34) / 0.32) : between(N, F, Math.max(0, (t - 0.86) / 0.28)) };
    const row = (t: number, w: number, color: string) => ({ ...leg(t), w, color });
    const cloth = bottom;
    const legSkin = skin;
    const boot = garb?.legs.boots ?? garb?.legs.wraps;
    const cover = long ? 1 : cut;
    clay.tube(
      [
        row(0, 0.044, cover ? cloth : legSkin),
        row(0.08, 0.057 + loose, cover ? cloth : legSkin),
        row(0.3, 0.052 + loose, cover ? cloth : legSkin),
        row(0.5, 0.044 + loose, long ? cloth : legSkin),
        ...(boot ? [row(0.68, 0.043, cloth), row(0.68, 0.047, boot)] : []),
        row(0.75, 0.043 + loose, boot ?? (long ? cloth : legSkin)),
        row(0.96, 0.036, boot ?? (long ? cloth : legSkin)),
        row(1.04, 0.03, boot ?? (long ? cloth : legSkin)),
      ],
      { color: cloth, round: 20 },
    );
    if (cut)
      clay.tube([row(0.02, 0.05, cloth), row(0.08, 0.066, cloth), row(0.3, 0.067, cloth), row(0.4, 0.066, cloth), row(0.41, 0.05, cloth)], {
        color: cloth,
        round: 16,
      });
    if (long && !garb)
      clay.tube(
        [
          row(0.87, 0.046, trimOf(cloth)),
          row(0.88, 0.047 + loose, trimOf(cloth)),
          row(0.95, 0.047 + loose, trimOf(cloth)),
          row(0.96, 0.046, trimOf(cloth)),
        ],
        { color: cloth, round: 20 },
      );
    // A rounded shoe with a pale sole.
    const bare = pal.shoeLayer === 'removed' || pal.shoeStyle === 'none';
    const shoe = bare ? skin : pal.shoes;
    const hold: Hold = [[F, 1]];
    const mid: V3 = [f[0] + x * 0.004, 0, (f[2] + toe[2]) / 2 + 0.008];
    clay.ball([mid[0], 0.04, mid[2]], [0.045, 0.037, 0.077], shoe, hold, undefined, 18);
    clay.ball([f[0], 0.058, f[2] - 0.002], [0.042, pal.shoeStyle === 'boots' ? 0.074 : 0.044, 0.044], shoe, hold, undefined, 16);
    if (!bare)
      clay.tube(
        [
          [0, 0.9],
          [0.003, 1],
          [0.013, 1.02],
          [0.017, 0.96],
        ].map(([y, g]) => ({ at: [mid[0], y!, mid[2]] as V3, w: 0.046 * g!, d: 0.079 * g!, hold })),
        { color: garb ? mix(pal.shoes, '#1a1420', 0.35) : mix(pal.shoes, '#ffffff', 0.72), round: 20 },
      );
  }
  if (dress || lower === 'skirt') {
    const color = dress ? top : bottom;
    const [y0, y1] = [waist + 0.01, J('lShin')[1] + (dress ? -0.005 : 0.03)];
    const n = 30;
    const rows = 7;
    const hem = dress ? 0.165 : 0.155;
    const ring = (y: number, w: number, frill: number) =>
      Array.from({ length: n }, (_, i): V3 => {
        const q = (i / n) * Math.PI * 2;
        const r = w * (1 + frill * Math.cos(q * 10));
        return [Math.cos(q) * r, y, hips[2] * 0.4 + 0.004 + Math.sin(q) * r * 0.88];
      });
    const rings = Array.from({ length: rows + 1 }, (_, r) => {
      const t = r / rows;
      return ring(y0 + (y1 - y0) * t, 0.106 + (hem - 0.106) * t ** 0.8, 0.05 * t);
    });
    rings.push(ring(y1 + 0.004, hem * 0.9, 0.05), ring(y0, 0.08, 0));
    const [L, R] = [B('lThigh'), B('rThigh')];
    clay.skin(
      rings,
      (r) => (r === rows - 1 ? mix(color, '#ffffff', 0.25) : color),
      (r) => {
        const t = r > rows ? 0 : r / rows;
        return [
          [B('hips'), 1 - t * 0.5],
          [L, t * 0.25],
          [R, t * 0.25],
        ];
      },
    );
  }

  if (garb)
    buildChibiGarb(clay, garb, {
      waistY: waist,
      chestY: chest[1],
      neckY: neck[1],
      legs: [J('lThigh')[1], J('lShin')[1], J('lFoot')[1]],
      z: hips[2] * 0.4 + 0.004,
      hold: { hips: B('hips'), spine: B('spine'), chest: B('chest'), l: B('lThigh'), r: B('rThigh') },
      mix,
    });

  // Arms with mitten hands.
  for (const s of ['l', 'r'] as const) {
    const [up, fore, hand, mid] = [J(`${s}UpperArm`), J(`${s}Forearm`), J(`${s}Hand`), J(`${s}Middle1`)];
    const [C, U, F, H1] = [B(`${s}Shoulder`), B(`${s}UpperArm`), B(`${s}Forearm`), B(`${s}Hand`)];
    const x = Math.sign(up[0]) || 1;
    const root: V3 = [up[0] - x * 0.062, up[1] - 0.012, hips[2] * 0.4 + 0.004];
    // One smooth curve from shoulder to wrist, through the elbow.
    const bend: V3 = [0, 1, 2].map((i) => 2 * fore[i]! - (root[i]! + hand[i]!) / 2) as V3;
    const along = (t: number): V3 => lerp(lerp(root, bend, t), lerp(bend, hand, t), t);
    const arm = (t: number): { at: V3; hold: Hold } =>
      t < 0.5
        ? { at: along(t), hold: t < 0.14 ? between(C, U, 0.4 + t * 4.2) : between(U, F, Math.max(0, (t - 0.38) / 0.26)) }
        : { at: along(t), hold: t < 0.64 ? between(U, F, (t - 0.38) / 0.26) : [[F, 1]] };
    const row = (t: number, w: number, color: string) => ({ ...arm(t), w, color });
    const sleeve = garb ? 0 : LONG_SLEEVES.has(style) ? 1 : style === 'tank' ? 0 : 0.42;
    const c = (t: number) => (garb ? (sleeveAt(garb, t) ?? skin) : t < sleeve ? top : skin);
    const puff = bulky ? 0.006 : 0;
    const girths: [t: number, w: number][] = [
      [0, 0.026],
      [0.1, 0.038 + puff],
      [0.3, 0.034 + puff],
      [0.5, 0.03 + puff],
      [0.75, 0.027 + puff],
      [0.97, 0.024],
      [1.03, 0.016],
    ];
    const rows = girths.map(([t, w]) => ({ t, w: w + (garb && t < 0.98 ? 0.004 : 0), color: c(Math.min(t, 0.99)) }));
    // Where one sleeve ends over another there is a step.
    for (const cut of garb ? sleeveCuts(garb) : []) {
      const i = girths.findIndex(([t]) => t > cut);
      const [[t0, w0], [t1, w1]] = [girths[i - 1]!, girths[i]!];
      const w = w0 + ((w1 - w0) * (cut - t0)) / (t1 - t0) + 0.004;
      rows.push({ t: cut - 1e-4, w: w + 0.004, color: c(cut + 1e-3) }, { t: cut + 1e-4, w, color: c(cut + 1e-3) });
    }
    rows.sort((a, b) => a.t - b.t);
    clay.tube(
      rows.map((q) => row(q.t, q.w, q.color)),
      { color: top, round: 18 },
    );
    if (sleeve) {
      const e = sleeve === 1 ? 0.94 : 0.38;
      const w = sleeve === 1 ? 0.033 + puff : 0.041;
      clay.tube(
        [
          row(sleeve === 1 ? e - 0.12 : 0.06, w * 0.8, top),
          row(sleeve === 1 ? e - 0.1 : 0.12, w * 0.98, top),
          row(e, w, top),
          row(e + 0.005, w * 0.7, trim),
        ],
        { color: top, round: 18 },
      );
    }
    const dir = new THREE.Vector3(...mid).sub(new THREE.Vector3(...hand)).normalize();
    const turn = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    const palm = new THREE.Vector3(...hand).addScaledVector(dir, 0.032);
    const hold: Hold = [[H1, 1]];
    clay.ball(palm.toArray() as V3, [0.021, 0.038, 0.03], garb?.gloves ?? skin, hold, turn, 14);
    clay.ball([palm.x - x * 0.006, palm.y + 0.006, palm.z + 0.026], [0.01, 0.021, 0.011], garb?.gloves ?? skin, hold, turn, 10);
  }

  buildTail(clay, pal, [0, crotch + H * 0.16, hips[2] * 0.4 - 0.08], [[B('hips'), 1]]);
  return clay.geometry(true);
}

const trimOf = (color: string) => mix(color, '#1a1420', 0.2);

function buildTail(clay: Clay, pal: RigPalette, at: V3, hold: Hold) {
  const kind = `${pal.tailStyle ?? ''}`.toLowerCase();
  if (!kind || kind === 'none' || kind === 'auto') return;
  const bushy = /bushy|brush|plume|fluffy|ringed/.test(kind);
  const thick = /reptil|draconic|serpent|shark/.test(kind);
  if (/lagomorph|deer/.test(kind)) {
    clay.ball([at[0], at[1] + 0.01, at[2] - 0.02], [0.045, 0.042, 0.04], mix(pal.skin, '#ffffff', 0.4), hold);
    return;
  }
  const n = 12;
  const tip = mix(pal.skin, bushy ? '#ffffff' : '#1a1420', bushy ? 0.7 : 0.25);
  clay.tube(
    Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n;
      const w = i === n ? 0.003 : bushy ? 0.02 + 0.05 * Math.sin(Math.PI * (0.06 + t * 0.86)) : thick ? 0.052 * (1 - t) + 0.006 : 0.019 - 0.005 * t;
      const down = thick ? -0.15 * Math.sin(t * 1.5) : -0.05 * Math.sin(t * 3) + 0.2 * t * t;
      return { at: [at[0], at[1] + down, at[2] - 0.24 * Math.sin(t * 1.5)] as V3, w, hold, color: t > (bushy ? 0.7 : 0.86) ? tip : pal.skin };
    }),
    { color: pal.skin, round: 12 },
  );
}

/** Drawn-anime shading in the world's own light: a clean step into a tinted shadow, and a ring of light on hair. */
function animeMaterial(look: ChibiLook, map?: THREE.Texture): THREE.Material {
  const base = {
    vertexColors: !map,
    map: map ?? null,
    transparent: !!map,
    depthWrite: !map,
    polygonOffset: !!map,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  };
  let ramp: THREE.DataTexture | null = null;
  if (look.cel) {
    ramp = new THREE.DataTexture(new Uint8Array([158, 158, 255, 255]), 4, 1, THREE.RedFormat);
    ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
    ramp.needsUpdate = true;
  }
  const m = look.lift(
    look.cel ? new THREE.MeshToonMaterial({ ...base, gradientMap: ramp }) : new THREE.MeshStandardMaterial({ ...base, roughness: 0.8, metalness: 0 }),
  );
  if (ramp) m.addEventListener('dispose', () => ramp.dispose());
  if (map) return m;
  const lit = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    lit.call(m, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `vec3 figN = normalize( normal );
      float figLit = dot( outgoingLight, vec3( 0.333 ) ) / max( 0.02, dot( diffuseColor.rgb, vec3( 0.333 ) ) );
      outgoingLight *= mix( vec3( 0.93, 0.84, 0.96 ), vec3( 1.0 ), smoothstep( 0.45, 0.85, figLit ) );
      float figTurn = atan( figN.x, max( 0.001, figN.z ) );
      float figBand = abs( figN.y - 0.6 - 0.03 * sin( figTurn * 19.0 ) - 0.018 * sin( figTurn * 43.0 ) );
      float figRing = ( 1.0 - vColor.a ) * ( 1.0 - smoothstep( 0.05, 0.062, figBand ) ) * ( 1.0 - smoothstep( 0.75, 1.05, abs( figTurn ) ) );
      outgoingLight += ( diffuseColor.rgb * 0.5 + 0.05 ) * figRing * min( 1.0, figLit );
      #include <opaque_fragment>`,
    );
  };
  m.customProgramCacheKey = () => `${key}-chibi`;
  return m;
}

/** An ink line round the figure: the same shape a little larger, seen from inside. */
function inkMaterial(color: string): THREE.Material {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = `${shader.vertexShader}`.replace('#include <begin_vertex>', 'vec3 transformed = position + normal * 0.0034;');
  };
  m.customProgramCacheKey = () => 'chibi-ink';
  return m;
}

const moodOf = (e: string | undefined): ChibiMood =>
  e === 'focused' || e === 'tired' || e === 'strained' || e === 'blush' || e === 'calm' ? e : 'happy';

/** Build someone as a super-deformed anime figure. It moves, sits and reaches like any other rig. */
export function buildChibiRig(pal: RigPalette, render: ArtStyleRender, look: ChibiLook): Rig3DInstance {
  const bones = styledProportions(
    { ...pal, heightScale: 0.95 + ((pal.heightScale ?? 1) - 1) * 0.6 },
    { stylization: 1, bodyShapeAmount: 1, bodyTargets: CHIBI_BONES },
  ) as RigPalette;
  const rig = buildSkeletonOnlyRig({ ...bones, dressState: 'clothed' }, render);
  const bound = rig.skeleton;
  const index = (name: string) =>
    Math.max(
      0,
      bound.bones.findIndex((b) => b.name === name),
    );
  const rest = (name: string) => new THREE.Vector3().setFromMatrixPosition(bound.boneInverses[index(name)]!.clone().invert());

  const solid = animeMaterial(look);
  const ink = look.ink ? inkMaterial(mix(look.ink, '#2a1622', 0.3)) : null;
  const own: { dispose(): void }[] = [solid, ...(ink ? [ink] : [])];
  const add = (parent: THREE.Object3D, o: THREE.Object3D, name: string) => {
    o.name = name;
    o.userData.chibi = true;
    o.frustumCulled = false;
    parent.add(o);
  };

  const body = buildChibiBody(pal, rest, index);
  own.push(body);
  for (const [material, name] of [
    [solid, 'chibi_body'],
    [ink, 'chibi_body_ink'],
  ] as const) {
    if (!material) continue;
    const mesh = new THREE.SkinnedMesh(body, material);
    add(rig.root, mesh, name);
    mesh.bind(bound, new THREE.Matrix4());
  }

  const head = new THREE.Group();
  head.position.set(0, rest('neck').y + HEAD_DOWN + 0.004 - rest('head').y, 0.012 - rest('head').z);
  add(bound.bones[index('head')]!, head, 'chibi_head');
  const shape = buildChibiHead(pal);
  own.push(shape);
  add(head, new THREE.Mesh(shape, solid), 'chibi_head_solid');
  if (ink) add(head, new THREE.Mesh(shape, ink), 'chibi_head_ink');

  const mood = moodOf(pal.expression);
  const faces = [false, true].map((shut) => {
    const map = chibiFaceTexture(pal, mood, shut);
    const material = animeMaterial(look, map);
    own.push(map, material);
    return material;
  });
  const patch = buildFacePatch();
  own.push(patch);
  const face = new THREE.Mesh(patch, faces[0]);
  add(head, face, 'chibi_face');

  const globe = pal.garb?.head?.kind === 'bubble' ? pal.garb.head : null;
  if (globe) {
    const [round, rim] = [new THREE.SphereGeometry(0.37, 32, 24), new THREE.TorusGeometry(0.16, 0.018, 10, 32)];
    const glass = new THREE.MeshBasicMaterial({ color: globe.color, transparent: true, opacity: 0.2, depthWrite: false });
    glass.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vRim;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvRim = 1.0 - abs( dot( normalize( mvPosition.xyz ), normalize( normalMatrix * normal ) ) );',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vRim;')
        .replace('#include <opaque_fragment>', 'diffuseColor.a = mix( 0.08, 0.7, vRim * vRim * vRim );\n#include <opaque_fragment>');
    };
    glass.customProgramCacheKey = () => 'chibi-globe';
    const metal = new THREE.MeshStandardMaterial({ color: globe.trim ?? globe.color, roughness: 0.7 });
    own.push(round, rim, glass, metal);
    const ball = new THREE.Mesh(round, glass);
    ball.position.y = 0.02;
    ball.renderOrder = 6;
    add(head, ball, 'chibi_globe');
    const ring = new THREE.Mesh(rim, metal);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.285;
    add(head, ring, 'chibi_globe_ring');
  }

  const wings = buildChibiWings(pal, ink ? [solid, ink] : [solid]);
  if (wings) {
    own.push(wings.shape);
    wings.group.position.set(0, 0.02, -0.075);
    add(bound.bones[index('chest')]!, wings.group, 'chibi_wings');
    wings.group.traverse((o) => {
      o.userData.chibi = true;
      o.frustumCulled = false;
    });
  }
  let aloft = false;
  const setAnimationState = rig.setAnimationState;
  rig.setAnimationState = (state) => {
    if (state.bodyLoop) aloft = state.bodyLoop === 'avian-wing-flap';
    setAnimationState?.call(rig, state);
  };

  rig.root.scale.setScalar(CHIBI_SCALE);
  const beat = hashText(pal.actorId ?? pal.displayName ?? pal.hair) % 37;
  const { update, dispose, setHeadVisible } = rig;
  rig.update = (dt, elapsed) => {
    update?.call(rig, dt, elapsed);
    wings?.update(dt, elapsed, aloft);
    // A blink every few seconds, each to their own beat; now and then twice.
    const t = (elapsed + beat) % 4.7;
    face.material = faces[t < 0.13 || (beat % 3 === 0 && t > 0.26 && t < 0.38) ? 1 : 0]!;
  };
  rig.setHeadVisible = (on) => {
    setHeadVisible?.call(rig, on);
    head.visible = on;
  };
  rig.dispose = () => {
    for (const o of own) o.dispose();
    dispose.call(rig);
  };
  rig.setFar?.(true);
  rig.setFar = () => {};
  rig.setWet = () => {};
  return rig;
}
