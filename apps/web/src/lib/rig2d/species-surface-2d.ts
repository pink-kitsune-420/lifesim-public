import { gradeHex, SPECIES_PIGMENTS, type ArtStylePreset, type RigPalette, type SpeciesPigment } from '@lifesim/bundled';
import { computeTopologyMetrics, resolveBodyPlanDescriptor } from '../rig3d/body-plan';
import { resolveSpeciesCapabilities } from '../rig3d/species-registry';
import { mixHexColors, rgbaOf } from './anime-style-helpers';

/**
 * What the 2D drawing paints as "skin" and wears on its feet, from the same rules the 3D rig uses, so a species looks
 * the same in both: a slime's gel tint and a skeleton's bone replace the human tone the palette may still carry, and
 * feet that can't take shoes (paws, hooves, talons) go bare like the 3D digitigrade foot.
 */
export type FootKind = 'shoe' | 'bare' | 'paw' | 'hoof' | 'talon';

export function footKindFor(p: RigPalette): FootKind {
  const plan = resolveBodyPlanDescriptor(p);
  if (!computeTopologyMetrics(plan).clothingFootwearSupported) {
    if (plan.lowerBody !== 'digitigrade') return 'bare';
    const kind = resolveSpeciesCapabilities(p, plan).footKind;
    return kind === 'hoof' || kind === 'talon' ? kind : 'paw';
  }
  if (p.dressState === 'uncensored' || p.dressState === 'basewear' || p.shoeStyle === 'barefoot' || p.shoeLayer === 'removed') return 'bare';
  return 'shoe';
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
function linearRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', '').slice(0, 6).padEnd(6, '0'), 16);
  return [toLinear(((n >> 16) & 255) / 255), toLinear(((n >> 8) & 255) / 255), toLinear((n & 255) / 255)];
}
function hexOf([r, g, b]: readonly number[]): string {
  const byte = (v: number) =>
    Math.round(Math.max(0, Math.min(1, toSrgb(Math.max(0, Math.min(1, v))))) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${byte(r!)}${byte(g!)}${byte(b!)}`;
}

// Heritage signatures are supplied by `speciesCaps.heritageSignature` (1 decay, 2 bark, 3 fungal, 4 pallor).
type Rgb = [number, number, number];
const mixRgb = (a: Rgb, b: readonly number[], t: number): Rgb => [a[0] + (b[0]! - a[0]) * t, a[1] + (b[1]! - a[1]) * t, a[2] + (b[2]! - a[2]) * t];
const luma = ([r, g, b]: Rgb) => r * 0.299 + g * 0.587 + b * 0.114;

/** The heritage signature as one flat colour: the 3D shader's cast without its noise (blotches at their average). */
function heritageTint(rgb: Rgb, kind: number, strength: number, part: 'face' | 'body'): Rgb {
  const lum = luma(rgb);
  if (kind === 1) {
    const dead = [0.4, 0.47, 0.36].map((v) => v * (lum * 0.7 + 0.25));
    const cast = mixRgb(rgb, dead, 0.8 * strength);
    return mixRgb(cast, [cast[0] * 0.55, cast[1] * 0.42, cast[2] * 0.52], 0.1 * strength);
  }
  if (kind === 2) {
    // Bark covers the body and limbs; the face keeps its skin with a green cast.
    if (part === 'face') return mixRgb(rgb, [rgb[0] * 0.82, rgb[1], rgb[2] * 0.74], 0.6 * strength);
    const bark = [0.29, 0.26, 0.135].map((v) => v * (0.6 + lum * 0.5));
    return mixRgb(rgb, bark, 0.85 * strength).map((v) => v * (1 - 0.2 * strength)) as Rgb;
  }
  if (kind === 3) return mixRgb(rgb, [rgb[0] * 0.92, rgb[1] * 0.78, rgb[2] * 0.84], 0.7 * strength);
  const pale = [lum * 0.95 * 1.12 + 0.04, lum * 0.97 * 1.12 + 0.04, lum * 1.04 * 1.12 + 0.05];
  return mixRgb(rgb, pale, 0.55 * strength);
}

/**
 * The colour the drawing paints bare skin, matching the 3D skin shader's surface tints. `part` 'body' is for hands
 * and limbs, where a bark heritage shows in full; the face keeps a lighter cast.
 */
export function drawnSkin(p: RigPalette, part: 'face' | 'body' = 'face'): string {
  const plan = resolveBodyPlanDescriptor(p);
  const caps = resolveSpeciesCapabilities(p, plan);
  if (caps.skeletal) return p.speciesPigment?.base ?? SPECIES_PIGMENTS.skeleton.base;
  const heritage = caps.heritageSignature;
  if (heritage) return hexOf(heritageTint(linearRgb(p.skin), heritage[0], heritage[1], part));
  const gel = caps.gel || plan.surfaceMedium === 'translucent-gel' || plan.lowerBody === 'gelatinous';
  if (!gel) return p.skin;
  const [r, g, b] = linearRgb(p.skin);
  // universal-human-material: jelly mixes toward magenta, other gels take a cyan tint over the base colour.
  if (caps.gelTint === 'jelly') return hexOf([r + (0.43 - r) * 0.34, g + (0.033 - g) * 0.34, b + (0.34 - b) * 0.34]);
  return hexOf([r * 0.2 + 0.015, g * 0.85 + 0.18, b * 1.05 + 0.32]);
}

/** A skeleton's head is the skull the species layer draws: no face and no hair, as in 3D. */
export function drawsSkullHead(p: RigPalette): boolean {
  return resolveSpeciesCapabilities(p, resolveBodyPlanDescriptor(p)).skeletal;
}

/**
 * The palette with the drawn skin in place (and its shade kept in step), or the same palette when nothing changes.
 * The limb colour, when it differs (bark), is what drawnLimbSkin returns for the converted palette.
 */
export function withDrawnSkin(p: RigPalette): RigPalette {
  const skin = drawnSkin(p);
  if (skin === p.skin) return p;
  const limb = drawnSkin(p, 'body');
  const out = { ...p, skin, skinShade: mixHexColors(skin, '#000000', 0.14) };
  if (limb !== skin) limbSkins.set(out, limb);
  return out;
}
const limbSkins = new WeakMap<RigPalette, string>();

/** The colour of bare hands and limbs for a palette from withDrawnSkin (bark limbs), else its skin. */
export function drawnLimbSkin(p: RigPalette): string {
  return limbSkins.get(p) ?? p.skin;
}

/** Face countershading the 3D head paints (species-model-builder applySpeciesMarkings): top colour over a pale underside. */
export function faceCountershade(p: RigPalette): { top: string; under: string } | null {
  const head = resolveBodyPlanDescriptor(p).headMorph;
  const pale = mixHexColors('#fff2cf', p.skinShade ?? p.skin, 0.12);
  if (head === 'shark') return { top: '#567b94', under: pale };
  if (head === 'kobold') return { top: '#ae6151', under: pale };
  if (head === 'frog') return { top: '#669669', under: pale };
  return null;
}

export interface CoatMarkingSpec {
  accent: string;
  motif: Exclude<SpeciesPigment['motif'], 'none'>;
  seed: number;
  opacity: number;
}

/** Pure deterministic FNV-1a 32-bit string hash (zero Math.random). */
function fnv1a(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Resolve deterministic 2D coat markings matching the 3D skin shader's `speciesPigment`.
 * Returns `null` when no pigment is active, motif is `'none'`, or the upper body is human skin
 * on a split-body species (unless `'species-markings'` is explicitly selected).
 */
export function resolveCoatMarkings2D(palette: RigPalette, style: ArtStylePreset): CoatMarkingSpec | null {
  const pig = palette.speciesPigment;
  if (!pig || !pig.motif || pig.motif === 'none') return null;
  if (palette.upperSkin && palette.coatColor !== 'species-markings' && resolveBodyPlanDescriptor(palette).headMorph === 'human') {
    return null;
  }
  const motif = pig.motif;
  const accent = gradeHex(pig.accent, style.render);
  const seed = fnv1a(`${palette.actorId ?? 'actor'}:${palette.speciesModel ?? 'human'}:${motif}`);
  const opacity = style.render.cel ? 0.86 : 0.72;
  return { accent, motif, seed, opacity };
}

function drawOrganicBlob(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rot: number,
  wobble: number,
  rng: () => number,
) {
  ctx.save();
  ctx.translate(cx, cy);
  if (rot) ctx.rotate(rot);
  ctx.beginPath();
  const n = 8;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rad = 1 + (rng() - 0.5) * 2 * wobble;
    pts.push([Math.cos(a) * rx * rad, Math.sin(a) * ry * rad]);
  }
  const first = pts[0]!;
  const last = pts[n - 1]!;
  ctx.moveTo((last[0] + first[0]) * 0.5, (last[1] + first[1]) * 0.5);
  for (let i = 0; i < n; i++) {
    const p = pts[i]!;
    const next = pts[(i + 1) % n]!;
    ctx.quadraticCurveTo(p[0], p[1], (p[0] + next[0]) * 0.5, (p[1] + next[1]) * 0.5);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Paint clipped coat markings onto a face silhouette in canonical `[-90..90] × [-100..100]` head coordinates.
 * Pass `scale = r / 100` when the caller works in pixel radius `r`.
 */
export function paintFaceCoatMarkings2D(
  ctx: CanvasRenderingContext2D,
  spec: CoatMarkingSpec | null | undefined,
  opts: { yaw: number; scale?: number; isMuzzled?: boolean; isBackView?: boolean },
): void {
  if (!spec || opts.isBackView) return;
  const s = opts.scale ?? 1;
  const shift = opts.yaw * 26;
  const rng = makeRng(spec.seed ^ 0x4f1bbcdc);
  ctx.save();
  if (s !== 1) ctx.scale(s, s);
  ctx.fillStyle = rgbaOf(spec.accent, spec.opacity);
  ctx.strokeStyle = rgbaOf(spec.accent, spec.opacity);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (spec.motif) {
    case 'stripe': {
      // Tabby forehead "M" + temple/cheek stripes shifting subtly with yaw.
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(shift - 22, -48);
      ctx.lineTo(shift - 13, -72);
      ctx.lineTo(shift, -55);
      ctx.lineTo(shift + 13, -72);
      ctx.lineTo(shift + 22, -48);
      ctx.stroke();
      ctx.lineWidth = 4.2;
      for (const side of [-1, 1]) {
        const cx = shift + side * 66;
        ctx.beginPath();
        ctx.moveTo(cx + side * 24, 8);
        ctx.quadraticCurveTo(cx + side * 4, 10, cx - side * 12, 16);
        ctx.moveTo(cx + side * 24, 25);
        ctx.quadraticCurveTo(cx + side * 2, 28, cx - side * 14, 34);
        ctx.moveTo(cx + side * 18, 44);
        ctx.quadraticCurveTo(cx, 46, cx - side * 10, 50);
        ctx.stroke();
      }
      break;
    }
    case 'flecks': {
      const spots = [
        [-42, -56, 7.5],
        [-14, -68, 5.5],
        [24, -60, 7],
        [52, -44, 6],
        [-64, -18, 7.5],
        [-58, 22, 6.5],
        [60, 14, 7],
        [54, 42, 5.5],
        [-44, 52, 5.5],
        [-22, -44, 4.2],
        [36, -34, 4.5],
        [68, -6, 5.2],
      ] as const;
      for (const [bx, by, rad] of spots) {
        const x = bx + shift * 0.65 + (rng() - 0.5) * 8;
        const y = by + (rng() - 0.5) * 6;
        const r = rad * (0.85 + rng() * 0.35);
        ctx.beginPath();
        ctx.ellipse(x, y, r * 1.15, r * 0.9, (rng() - 0.5) * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'patch': {
      const side = (spec.seed & 1) === 0 ? 1 : -1;
      ctx.globalAlpha *= 0.94;
      drawOrganicBlob(ctx, shift * 0.55 + side * 52, -30, 44, 46, side * 0.25, 0.16, rng);
      drawOrganicBlob(ctx, shift * 0.55 + side * 66, 38, 30, 28, -side * 0.2, 0.18, rng);
      if (!opts.isMuzzled) {
        drawOrganicBlob(ctx, shift * 0.6 - side * 58, 54, 24, 22, side * 0.15, 0.14, rng);
      }
      break;
    }
    case 'countershade': {
      // Soft lower cheek & jaw countershade mask matching 3D canine/fox/shark cheeks.
      ctx.beginPath();
      ctx.moveTo(-105, 16);
      ctx.quadraticCurveTo(shift - 44, 26, shift - 20, 40);
      ctx.quadraticCurveTo(shift, 44, shift + 20, 40);
      ctx.quadraticCurveTo(shift + 44, 26, 105, 16);
      ctx.lineTo(105, 120);
      ctx.lineTo(-105, 120);
      ctx.closePath();
      ctx.globalAlpha *= opts.isMuzzled ? 0.72 : 0.62;
      ctx.fill();
      break;
    }
    case 'scale': {
      ctx.lineWidth = 2.6;
      ctx.globalAlpha *= 0.62;
      for (const side of [-1, 1]) {
        for (let row = 0; row < 4; row++) {
          const y = -48 + row * 19;
          const off = (row % 2) * 8;
          for (let col = 0; col < 2; col++) {
            const cx = shift * 0.6 + side * (56 + col * 17 - off * 0.6);
            ctx.beginPath();
            ctx.arc(cx, y, 7.5, Math.PI * 0.15, Math.PI * 0.85);
            ctx.stroke();
          }
        }
      }
      break;
    }
    case 'marble': {
      ctx.lineWidth = 6.5;
      ctx.globalAlpha *= 0.56;
      ctx.beginPath();
      ctx.moveTo(-88, -68);
      ctx.bezierCurveTo(shift - 34, -44, shift + 18, -80, 92, -32);
      ctx.moveTo(-90, 20);
      ctx.bezierCurveTo(shift - 48, 36, shift - 32, 62, shift - 64, 92);
      ctx.moveTo(90, 12);
      ctx.bezierCurveTo(shift + 48, 30, shift + 32, 60, shift + 62, 92);
      ctx.stroke();
      break;
    }
    case 'leaf': {
      ctx.lineWidth = 2.8;
      ctx.globalAlpha *= 0.72;
      for (const side of [-1, 1]) {
        const bx = shift * 0.5 + side * 66;
        ctx.beginPath();
        ctx.moveTo(bx + side * 20, -48);
        ctx.quadraticCurveTo(bx - side * 4, -8, bx - side * 12, 34);
        ctx.moveTo(bx + side * 8, -28);
        ctx.lineTo(bx - side * 10, -22);
        ctx.moveTo(bx + side * 2, -6);
        ctx.lineTo(bx - side * 16, 4);
        ctx.stroke();
      }
      break;
    }
    case 'plume': {
      ctx.lineWidth = 3.8;
      ctx.globalAlpha *= 0.72;
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const y = -46 + i * 26;
          const x = shift * 0.5 + side * (58 + i * 4);
          ctx.beginPath();
          ctx.moveTo(x - side * 14, y - 5);
          ctx.lineTo(x, y + 6);
          ctx.lineTo(x + side * 14, y - 5);
          ctx.stroke();
        }
      }
      break;
    }
    case 'circuit': {
      ctx.lineWidth = 2.6;
      ctx.globalAlpha *= 0.85;
      for (const side of [-1, 1]) {
        const x0 = shift * 0.5 + side * 74;
        ctx.beginPath();
        ctx.moveTo(x0, -52);
        ctx.lineTo(x0 - side * 14, -38);
        ctx.lineTo(x0 - side * 14, 18);
        ctx.lineTo(x0 - side * 28, 32);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x0 - side * 28, 32, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
  }
  ctx.restore();
}

/**
 * Paint clipped coat markings along a 2-segment bare limb (`a -> b -> e`) in screen/canvas space.
 */
export function paintLimbCoatMarkings2D(
  ctx: CanvasRenderingContext2D,
  spec: CoatMarkingSpec | null | undefined,
  opts: {
    ax: number;
    ay: number;
    bx: number;
    by: number;
    ex: number;
    ey: number;
    radius: number;
    isLeg: boolean;
    side: 'l' | 'r';
    yaw: number;
  },
): void {
  if (!spec) return;
  const r = Math.max(1.5, opts.radius);
  const sideSign = opts.side === 'l' ? -1 : 1;
  const rng = makeRng(spec.seed ^ (opts.isLeg ? 0x2545f491 : 0x9e3779b9) ^ (opts.side === 'l' ? 17 : 53));
  ctx.save();
  ctx.fillStyle = rgbaOf(spec.accent, spec.opacity);
  ctx.strokeStyle = rgbaOf(spec.accent, spec.opacity);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawAlongSeg = (x0: number, y0: number, x1: number, y1: number, segIdx: number) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 2) return;
    const ang = Math.atan2(dy, dx);
    ctx.save();
    ctx.translate(x0, y0);
    ctx.rotate(ang);
    switch (spec.motif) {
      case 'stripe': {
        const bands = segIdx === 0 ? 4 : 3;
        ctx.lineWidth = Math.max(1.4, len / (bands * 2.8));
        for (let i = 0; i < bands; i++) {
          const tx = len * (0.2 + (i / bands) * 0.66);
          const dir = i % 2 === 0 ? 1 : -1;
          ctx.beginPath();
          ctx.moveTo(tx - r * 0.3, -r * 1.45);
          ctx.quadraticCurveTo(tx + r * 0.38 * dir, 0, tx - r * 0.25, r * 1.45);
          ctx.stroke();
        }
        break;
      }
      case 'flecks': {
        const count = segIdx === 0 ? 6 : 5;
        for (let i = 0; i < count; i++) {
          const tx = len * (0.12 + (i / count) * 0.78 + (rng() - 0.5) * 0.08);
          const ty = (rng() - 0.5) * r * 1.45;
          const sr = r * (0.22 + rng() * 0.2);
          ctx.beginPath();
          ctx.ellipse(tx, ty, sr * 1.15, sr * 0.85, rng() * Math.PI, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'patch': {
        if (segIdx === 0) {
          drawOrganicBlob(ctx, len * (0.34 + rng() * 0.14), sideSign * r * 0.28, len * 0.26, r * 0.88, 0.15, 0.18, rng);
          if (rng() > 0.35) {
            drawOrganicBlob(ctx, len * 0.76, -sideSign * r * 0.32, len * 0.18, r * 0.72, -0.15, 0.16, rng);
          }
        } else {
          // Piebald/tuxedo cuff sock / mitt patch near extremity.
          drawOrganicBlob(ctx, len * 0.32, sideSign * r * 0.2, len * 0.2, r * 0.72, 0.1, 0.16, rng);
          ctx.fillRect(len * 0.72, -r * 1.6, len * 0.5, r * 3.2);
        }
        break;
      }
      case 'countershade': {
        // Light/accent stripe along the inner/medial side of the limb.
        ctx.globalAlpha *= 0.65;
        const inner = -sideSign * r * 0.62;
        ctx.fillRect(-r * 0.3, inner - r * 0.48, len + r * 0.6, r * 0.96);
        break;
      }
      case 'scale': {
        ctx.lineWidth = Math.max(0.9, r * 0.16);
        ctx.globalAlpha *= 0.62;
        const rows = segIdx === 0 ? 5 : 4;
        for (let i = 0; i < rows; i++) {
          const tx = len * (0.14 + (i / rows) * 0.76);
          const off = (i % 2) * r * 0.45;
          for (const ty of [-r * 0.65 + off, r * 0.2 + off * 0.5]) {
            ctx.beginPath();
            ctx.arc(tx, ty, r * 0.42, -Math.PI * 0.45, Math.PI * 0.45);
            ctx.stroke();
          }
        }
        break;
      }
      case 'marble': {
        ctx.lineWidth = Math.max(1.8, r * 0.44);
        ctx.globalAlpha *= 0.55;
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.8);
        ctx.bezierCurveTo(len * 0.35, r * 0.7, len * 0.65, -r * 0.7, len, r * 0.55);
        ctx.stroke();
        break;
      }
      case 'leaf': {
        ctx.lineWidth = Math.max(0.9, r * 0.16);
        ctx.globalAlpha *= 0.72;
        ctx.beginPath();
        ctx.moveTo(len * 0.1, 0);
        ctx.lineTo(len * 0.9, 0);
        for (let i = 1; i <= 3; i++) {
          const tx = len * (i * 0.23);
          ctx.moveTo(tx, 0);
          ctx.lineTo(tx + len * 0.08, -r * 0.7);
          ctx.moveTo(tx, 0);
          ctx.lineTo(tx + len * 0.08, r * 0.7);
        }
        ctx.stroke();
        break;
      }
      case 'plume': {
        ctx.lineWidth = Math.max(1.1, r * 0.2);
        ctx.globalAlpha *= 0.72;
        for (let i = 0; i < 3; i++) {
          const tx = len * (0.22 + i * 0.28);
          ctx.beginPath();
          ctx.moveTo(tx - r * 0.3, -r * 0.85);
          ctx.lineTo(tx + r * 0.35, 0);
          ctx.lineTo(tx - r * 0.3, r * 0.85);
          ctx.stroke();
        }
        break;
      }
      case 'circuit': {
        ctx.lineWidth = Math.max(1.0, r * 0.16);
        ctx.globalAlpha *= 0.85;
        ctx.beginPath();
        ctx.moveTo(len * 0.08, sideSign * r * 0.15);
        ctx.lineTo(len * 0.48, sideSign * r * 0.15);
        ctx.lineTo(len * 0.62, -sideSign * r * 0.22);
        ctx.lineTo(len * 0.92, -sideSign * r * 0.22);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(len * 0.62, -sideSign * r * 0.22, r * 0.18, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
    }
    ctx.restore();
  };

  drawAlongSeg(opts.ax, opts.ay, opts.bx, opts.by, 0);
  drawAlongSeg(opts.bx, opts.by, opts.ex, opts.ey, 1);
  ctx.restore();
}

/**
 * Paint clipped coat markings onto a bare torso/pelvis silhouette in screen/canvas space.
 */
export function paintTorsoCoatMarkings2D(
  ctx: CanvasRenderingContext2D,
  spec: CoatMarkingSpec | null | undefined,
  opts: {
    cx: number;
    shY: number;
    waistY: number;
    hipY: number;
    crotchY: number;
    shHalf: number;
    hipHalf: number;
    yaw: number;
    isBackView: boolean;
  },
): void {
  if (!spec) return;
  const h = Math.max(8, opts.crotchY - opts.shY);
  const w = Math.max(6, Math.max(opts.shHalf, opts.hipHalf));
  const shift = opts.yaw * w * 0.34;
  const rng = makeRng(spec.seed ^ 0x85ebca6b);
  ctx.save();
  ctx.fillStyle = rgbaOf(spec.accent, spec.opacity);
  ctx.strokeStyle = rgbaOf(spec.accent, spec.opacity);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (spec.motif) {
    case 'countershade': {
      if (opts.isBackView) break;
      const topW = opts.shHalf * 0.42;
      const midW = opts.hipHalf * 0.44;
      const c = opts.cx + shift;
      ctx.globalAlpha *= 0.82;
      ctx.beginPath();
      ctx.moveTo(c - topW, opts.shY - h * 0.08);
      ctx.bezierCurveTo(c - midW * 1.15, opts.waistY, c - midW * 0.85, opts.hipY, c, opts.crotchY + h * 0.06);
      ctx.bezierCurveTo(c + midW * 0.85, opts.hipY, c + midW * 1.15, opts.waistY, c + topW, opts.shY - h * 0.08);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'stripe': {
      ctx.lineWidth = Math.max(2.0, h * 0.055);
      for (let i = 0; i < 5; i++) {
        const y = opts.shY + h * (0.16 + i * 0.17);
        const dir = i % 2 === 0 ? 1 : -1;
        for (const side of [-1, 1]) {
          const edge = opts.cx + side * w * 1.12;
          const reach = opts.cx + shift + side * w * (0.28 + (i % 2) * 0.16);
          ctx.beginPath();
          ctx.moveTo(edge, y - h * 0.03 * dir);
          ctx.quadraticCurveTo((edge + reach) * 0.5, y + h * 0.05, reach, y + h * 0.02);
          ctx.stroke();
        }
      }
      break;
    }
    case 'patch': {
      const side = (spec.seed & 2) === 0 ? 1 : -1;
      drawOrganicBlob(ctx, opts.cx + side * w * 0.55 + shift * 0.3, opts.shY + h * 0.24, w * 0.52, h * 0.2, side * 0.2, 0.16, rng);
      drawOrganicBlob(ctx, opts.cx - side * w * 0.58 + shift * 0.3, opts.waistY + h * 0.06, w * 0.48, h * 0.19, -side * 0.18, 0.16, rng);
      drawOrganicBlob(ctx, opts.cx + side * w * 0.36 + shift * 0.3, opts.hipY + h * 0.08, w * 0.46, h * 0.16, side * 0.12, 0.18, rng);
      break;
    }
    case 'flecks': {
      for (let i = 0; i < 16; i++) {
        const x = opts.cx + (rng() - 0.5) * w * 1.85;
        const y = opts.shY + h * (0.08 + rng() * 0.86);
        const rx = w * (0.09 + rng() * 0.09);
        const ry = rx * (0.72 + rng() * 0.45);
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'scale': {
      ctx.lineWidth = Math.max(1.1, w * 0.045);
      ctx.globalAlpha *= 0.56;
      const rad = Math.max(3.5, w * 0.19);
      const rows = 7;
      for (let row = 0; row < rows; row++) {
        const y = opts.shY + h * (0.1 + row * 0.13);
        const stagger = (row % 2) * rad * 0.7;
        for (let x = opts.cx - w * 1.05 + stagger; x <= opts.cx + w * 1.05; x += rad * 1.45) {
          ctx.beginPath();
          ctx.arc(x, y, rad * 0.55, Math.PI * 0.15, Math.PI * 0.85);
          ctx.stroke();
        }
      }
      break;
    }
    case 'marble': {
      ctx.lineWidth = Math.max(2.4, w * 0.13);
      ctx.globalAlpha *= 0.56;
      ctx.beginPath();
      ctx.moveTo(opts.cx - w * 1.1, opts.shY + h * 0.18);
      ctx.bezierCurveTo(opts.cx - w * 0.2, opts.waistY, opts.cx + w * 0.3, opts.shY + h * 0.32, opts.cx + w * 1.1, opts.hipY);
      ctx.moveTo(opts.cx - w * 0.9, opts.hipY + h * 0.08);
      ctx.bezierCurveTo(
        opts.cx - w * 0.1,
        opts.waistY + h * 0.1,
        opts.cx + w * 0.35,
        opts.hipY + h * 0.22,
        opts.cx + w * 1.0,
        opts.waistY + h * 0.04,
      );
      ctx.stroke();
      break;
    }
    case 'leaf': {
      ctx.lineWidth = Math.max(1.1, w * 0.045);
      ctx.globalAlpha *= 0.72;
      ctx.beginPath();
      ctx.moveTo(opts.cx + shift * 0.4, opts.shY + h * 0.08);
      ctx.lineTo(opts.cx + shift * 0.4, opts.crotchY);
      for (let i = 1; i <= 4; i++) {
        const y = opts.shY + h * (i * 0.19);
        ctx.moveTo(opts.cx + shift * 0.4, y);
        ctx.lineTo(opts.cx + shift * 0.4 - w * 0.65, y - h * 0.08);
        ctx.moveTo(opts.cx + shift * 0.4, y);
        ctx.lineTo(opts.cx + shift * 0.4 + w * 0.65, y - h * 0.08);
      }
      ctx.stroke();
      break;
    }
    case 'plume': {
      ctx.lineWidth = Math.max(1.4, w * 0.055);
      ctx.globalAlpha *= 0.7;
      for (let i = 0; i < 4; i++) {
        const y = opts.shY + h * (0.2 + i * 0.19);
        ctx.beginPath();
        ctx.moveTo(opts.cx + shift * 0.4 - w * 0.55, y - h * 0.04);
        ctx.lineTo(opts.cx + shift * 0.4, y + h * 0.06);
        ctx.lineTo(opts.cx + shift * 0.4 + w * 0.55, y - h * 0.04);
        ctx.stroke();
      }
      break;
    }
    case 'circuit': {
      ctx.lineWidth = Math.max(1.1, w * 0.045);
      ctx.globalAlpha *= 0.85;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(opts.cx + side * w * 0.45, opts.shY + h * 0.06);
        ctx.lineTo(opts.cx + side * w * 0.45, opts.waistY);
        ctx.lineTo(opts.cx + side * w * 0.24, opts.hipY);
        ctx.lineTo(opts.cx + side * w * 0.24, opts.crotchY - h * 0.04);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(opts.cx + side * w * 0.45, opts.waistY, Math.max(1.6, w * 0.07), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
  }
  ctx.restore();
}

/**
 * Reusable clipped coat-marking painter for species lower bodies (quadruped barrel/croup,
 * serpentine trunk, thick/mammalian tails).
 */
export function paintRegionCoatMarkings2D(
  ctx: CanvasRenderingContext2D,
  spec: CoatMarkingSpec | null | undefined,
  opts: { x: number; y: number; w: number; h: number; yaw: number },
): void {
  if (!spec || opts.w <= 1 || opts.h <= 1) return;
  paintTorsoCoatMarkings2D(ctx, spec, {
    cx: opts.x + opts.w * 0.5,
    shY: opts.y,
    waistY: opts.y + opts.h * 0.5,
    hipY: opts.y + opts.h * 0.8,
    crotchY: opts.y + opts.h,
    shHalf: opts.w * 0.5,
    hipHalf: opts.w * 0.5,
    yaw: opts.yaw,
    isBackView: false,
  });
}
