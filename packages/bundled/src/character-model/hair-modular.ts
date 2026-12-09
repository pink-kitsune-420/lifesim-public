// 3-layer modular semi-realistic 2D anime hair system (Front Bangs x Back/Length x Texture)
// authored in the 100x120 head-local coordinate space (cx=50, cy=54, rx=34).
// Renders back-mass (behind torso), mid-sides (framing jaw), and front-bangs + broken anime sheen halo.

import type { ArtStyleRender } from '@lifesim/images';
import type { RigPalette } from '../pose-rig';
import { resolveModularHair, type HairBangsId, type HairBackId, type HairTextureId } from '../procedural-art';
import type { RigViewAngle } from './physique-engine';
import type { HairRamp } from './shading-palette';

export interface ModularHairOutput {
  backMarkup: string;
  midSidesMarkup: string;
  frontMarkup: string;
}

const f1 = (n: number) => n.toFixed(1);
const f2 = (n: number) => n.toFixed(2);

/** Tapered anime hair ribbon from root (width w) to pointed tip with smooth bend. */
function hairRibbon(rx: number, ry: number, tx: number, ty: number, w: number, bend: number, fill: string, stroke?: string, sw = 0.65): string {
  const mx = (rx + tx) * 0.5 + bend;
  const my = (ry + ty) * 0.5;
  const d = `M ${f1(rx - w * 0.5)} ${f1(ry)} Q ${f1(mx - w * 0.34)} ${f1(my)} ${f1(tx)} ${f1(ty)} Q ${f1(mx + w * 0.38)} ${f1(my)} ${f1(rx + w * 0.5)} ${f1(ry)} Z`;
  return `<path d="${d}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${f2(sw)}" stroke-linejoin="round"` : ''}/>`;
}

/** Scalloped cloud contour for curly/coily volume. */
function curlCloud(cx: number, cy: number, rx: number, ry: number, lobes: number, fill: string, stroke?: string, from = 0, to = Math.PI * 2): string {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= lobes; i++) {
    const t = from + ((to - from) * i) / lobes;
    pts.push({ x: cx + Math.cos(t) * rx, y: cy + Math.sin(t) * ry });
  }
  let d = `M ${f1(pts[0]!.x)} ${f1(pts[0]!.y)}`;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const r = Math.hypot(b.x - a.x, b.y - a.y) * 0.56;
    d += ` A ${f1(r)} ${f1(r)} 0 0 1 ${f1(b.x)} ${f1(b.y)}`;
  }
  return `<path d="${d} Z" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="0.8"` : ''}/>`;
}

function backLengthDrop(back: HairBackId): number {
  switch (back) {
    case 'buzz':
      return 0;
    case 'cropped':
      return 102;
    case 'chin-bob':
      return 126;
    case 'shoulder':
      return 154;
    case 'mid-back':
      return 192;
    case 'waist-long':
      return 236;
    case 'half-up':
      return 178;
    default:
      return 112;
  }
}

function buildBackHairMass(
  back: HairBackId,
  texture: HairTextureId,
  ramp: HairRamp,
  R: ArtStyleRender,
  viewAngle: RigViewAngle,
  faceDir: number,
): string {
  const sw = f2(Math.max(0.45, 0.9 * R.line));
  const isBackView = viewAngle === 'back';
  const shift = viewAngle === 'three-quarter' ? -faceDir * 3.5 : 0;

  if (back === 'buzz') {
    return isBackView ? `<path d="M 16 54 A 34 40 0 0 1 84 54 C 84 78 70 94 50 96 C 30 94 16 78 16 54 Z" fill="${ramp.base}" opacity="0.82"/>` : '';
  }

  if (back === 'top-bun') {
    const bx = 50 + shift * 1.1;
    const by = 4;
    const scalpBack = isBackView
      ? [
          `<path d="M 14 54 A 36 42 0 0 1 86 54 C 86 80 72 96 50 98 C 28 96 14 80 14 54 Z" fill="${ramp.base}" stroke="${ramp.line}" stroke-width="${sw}"/>`,
          `<path d="M 28 84 Q 36 52 ${f1(bx - 4)} ${by + 10} M 50 88 Q 50 54 ${f1(bx)} ${by + 12} M 72 84 Q 64 52 ${f1(bx + 4)} ${by + 10}" fill="none" stroke="${ramp.deepShade}" stroke-width="1.25" opacity="0.45" stroke-linecap="round"/>`,
          `<path d="M 24 88 Q 50 98 76 88 L 70 96 Q 50 102 30 96 Z" fill="${ramp.deepShade}" opacity="0.45"/>`,
        ].join('')
      : '';
    return [
      scalpBack,
      `<ellipse cx="${f1(bx)}" cy="${by}" rx="18" ry="15" fill="${ramp.base}" stroke="${ramp.line}" stroke-width="${sw}"/>`,
      `<path d="M ${f1(bx - 13)} ${by - 2} Q ${f1(bx)} ${by - 14} ${f1(bx + 13)} ${by}" fill="none" stroke="${ramp.deepShade}" stroke-width="1.6" opacity="0.65" stroke-linecap="round"/>`,
      `<path d="M ${f1(bx - 11)} ${by + 5} Q ${f1(bx)} ${by - 3} ${f1(bx + 12)} ${by + 6}" fill="none" stroke="${ramp.deepShade}" stroke-width="1.4" opacity="0.55" stroke-linecap="round"/>`,
      `<ellipse cx="${f1(bx - 4)}" cy="${by - 6}" rx="6.5" ry="3.2" transform="rotate(-18 ${f1(bx - 4)} ${by - 6})" fill="${ramp.sheen}" opacity="${f2(0.18 + R.hairSheen * 0.42)}"/>`,
    ].join('');
  }

  if (back === 'low-ponytail') {
    const px = 50 + shift * 2.2;
    const tail = [
      `<path d="M ${f1(px - 9)} 92 C ${f1(px - 22)} 128 ${f1(px - 26)} 164 ${f1(px - 14)} 192 L ${f1(px - 4)} 178 L ${f1(px + 2)} 195 L ${f1(px + 12)} 180 L ${f1(px + 22)} 190 C ${f1(px + 28)} 162 ${f1(px + 20)} 126 ${f1(px + 9)} 92 Z" fill="${ramp.base}" stroke="${ramp.line}" stroke-width="${sw}"/>`,
      `<path d="M ${f1(px - 6)} 98 C ${f1(px - 12)} 130 ${f1(px - 10)} 158 ${f1(px - 4)} 178 M ${f1(px + 6)} 98 C ${f1(px + 12)} 130 ${f1(px + 12)} 158 ${f1(px + 8)} 178" fill="none" stroke="${ramp.deepShade}" stroke-width="1.3" opacity="0.55" stroke-linecap="round"/>`,
      `<ellipse cx="${f1(px)}" cy="93" rx="8.5" ry="3.6" fill="${ramp.sheen}" stroke="${ramp.line}" stroke-width="0.6"/>`,
    ].join('');
    return isBackView
      ? `<path d="M 14 54 A 36 42 0 0 1 86 54 C 86 80 72 98 50 100 C 28 98 14 80 14 54 Z" fill="${ramp.base}" stroke="${ramp.line}" stroke-width="${sw}"/>${tail}`
      : tail;
  }

  if (back === 'twin-braids') {
    let out = isBackView
      ? `<path d="M 14 54 A 36 42 0 0 1 86 54 C 86 80 72 96 50 98 C 28 96 14 80 14 54 Z" fill="${ramp.base}" stroke="${ramp.line}" stroke-width="${sw}"/>`
      : '';
    for (const side of [-1, 1]) {
      const bx = 50 + side * 32 + shift * 0.4;
      for (let i = 0; i < 7; i++) {
        const k = 1 - i * 0.06;
        const px = bx + side * i * 0.8 + (i % 2 ? 2.4 : -2.4) * side;
        const py = 96 + i * 11.5;
        const rot = (i % 2 ? 28 : -28) * side;
        out += `<ellipse cx="${f1(px)}" cy="${f1(py)}" rx="${f1(7.4 * k)}" ry="${f1(5.4 * k)}" transform="rotate(${rot} ${f1(px)} ${f1(py)})" fill="${ramp.base}" stroke="${ramp.deepShade}" stroke-width="1.1"/>`;
      }
      const endX = bx + side * 5.2;
      out += `<ellipse cx="${f1(endX)}" cy="176" rx="5.4" ry="2.8" fill="${ramp.sheen}" stroke="${ramp.deepShade}" stroke-width="0.8"/>`;
      out += hairRibbon(endX, 178, endX + side * 1.5, 194, 7.2, side * 1.2, ramp.base, ramp.line, 0.55);
    }
    return out;
  }

  const yb = backLengthDrop(back);
  if (texture === 'curly' || texture === 'coily') {
    const radScale = texture === 'coily' ? 1.15 : 1.05;
    const rx = (back === 'cropped' ? 40 : 46) * radScale;
    const ry = Math.max(42, (yb - 50) * 0.68);
    const cyMass = 50 + (yb - 102) * 0.34;
    return [
      curlCloud(50 + shift * 0.5, cyMass, rx, ry, 14, ramp.base, ramp.line),
      curlCloud(50 + shift * 0.5, cyMass + 12, rx * 0.84, ry * 0.78, 10, ramp.deepShade, undefined, Math.PI * 0.05, Math.PI * 0.95),
    ].join('');
  }

  // Straight / Wavy sculpted back silhouette with tapered lock tips & deep nape shadow
  const flare = back === 'cropped' ? 38 : back === 'chin-bob' ? 43 : back === 'shoulder' ? 49 : 54;
  const waveAmp = texture === 'wavy' ? 6.5 : 1.5;
  const leftEdge = `C ${f1(12 - flare * 0.14)} ${f1(78)} ${f1(12 - flare * 0.18 + waveAmp)} ${f1((80 + yb) * 0.5)} ${f1(50 - flare * 0.76 + shift)} ${f1(yb)}`;
  const rightEdge = `C ${f1(88 + flare * 0.18 - waveAmp)} ${f1((80 + yb) * 0.5)} ${f1(88 + flare * 0.14)} ${f1(78)} 86 50`;
  const tips =
    back === 'chin-bob'
      ? `Q ${f1(32)} ${f1(yb + 4)} ${f1(50)} ${f1(yb - 1)} Q ${f1(68)} ${f1(yb + 4)} ${f1(50 + flare * 0.76 + shift)} ${f1(yb)}`
      : `L ${f1(32 + shift)} ${f1(yb - 10)} L ${f1(42 + shift)} ${f1(yb + 5)} L ${f1(50 + shift)} ${f1(yb - 7)} L ${f1(60 + shift)} ${f1(yb + 4)} L ${f1(68 + shift)} ${f1(yb - 9)} L ${f1(50 + flare * 0.74 + shift)} ${f1(yb)}`;

  let out = `<path d="M 14 50 C 12 10 88 10 86 50 ${rightEdge.replace(/^C/, 'C')} " fill="none"/>`;
  out = `<path d="M 14 50 A 36 42 0 0 1 86 50 C ${f1(88 + flare * 0.16)} ${f1(82)} ${f1(88 + flare * 0.18 - waveAmp)} ${f1((84 + yb) * 0.5)} ${f1(50 + flare * 0.76 + shift)} ${f1(yb)} ${back === 'chin-bob' ? `Q ${f1(66)} ${f1(yb + 3)} 50 ${f1(yb - 1)} Q ${f1(34)} ${f1(yb + 3)} ${f1(50 - flare * 0.76 + shift)} ${f1(yb)}` : `L ${f1(66 + shift)} ${f1(yb - 9)} L ${f1(58 + shift)} ${f1(yb + 5)} L ${f1(50 + shift)} ${f1(yb - 7)} L ${f1(40 + shift)} ${f1(yb + 4)} L ${f1(32 + shift)} ${f1(yb - 9)} L ${f1(50 - flare * 0.76 + shift)} ${f1(yb)}`} C ${f1(12 - flare * 0.18 + waveAmp)} ${f1((84 + yb) * 0.5)} ${f1(12 - flare * 0.16)} ${f1(82)} 14 50 Z" fill="${ramp.base}" stroke="${ramp.line}" stroke-width="${sw}" stroke-linejoin="round"/>`;
  void leftEdge;
  void rightEdge;
  void tips;

  // Inner depth shadow behind neck/shoulders (or back-view hair volume lines)
  if (!isBackView && yb > 110) {
    out += `<path d="M 24 96 Q 50 110 76 96 L ${f1(72 + shift)} ${f1(yb - 14)} L ${f1(28 + shift)} ${f1(yb - 14)} Z" fill="${ramp.deepShade}" opacity="0.52"/>`;
  } else if (isBackView) {
    out += `<path d="M 32 38 C 28 76 28 118 ${f1(34 + shift)} ${f1(yb - 16)} M 50 32 C 50 78 50 120 ${f1(50 + shift)} ${f1(yb - 12)} M 68 38 C 72 76 72 118 ${f1(66 + shift)} ${f1(yb - 16)}" fill="none" stroke="${ramp.deepShade}" stroke-width="1.35" opacity="0.45" stroke-linecap="round"/>`;
    if (back === 'half-up') {
      out += `<path d="M 24 44 Q 50 56 76 44" fill="none" stroke="${ramp.line}" stroke-width="2.2" stroke-linecap="round"/>`;
      out += `<ellipse cx="50" cy="49" rx="5.5" ry="3" fill="${ramp.sheen}" stroke="${ramp.line}" stroke-width="0.6"/>`;
    }
  }
  return out;
}

function buildBangsAndCrown(
  bangs: HairBangsId,
  back: HairBackId,
  texture: HairTextureId,
  ramp: HairRamp,
  R: ArtStyleRender,
  faceDir: number,
  is34: boolean,
): string {
  const sw = Math.max(0.42, 0.82 * R.line);
  const fx = 50 + (is34 ? faceDir * 5.2 : 0);
  const hairlineY = 31;

  if (back === 'buzz') {
    return [
      `<path d="M 18.5 50 A 31.5 38 0 0 1 81.5 50 C 74 28 26 28 18.5 50 Z" fill="${ramp.base}" opacity="0.78"/>`,
      `<path d="M 27 27 Q 50 18 73 27" fill="none" stroke="${ramp.sheen}" stroke-width="2.4" opacity="${f2(0.18 + R.hairSheen * 0.25)}" stroke-linecap="round"/>`,
    ].join('');
  }

  // Sculpted outer crown covering top of skull cleanly
  const crown = `<path d="M 16.5 52 A 33.5 40 0 0 1 83.5 52 C 77 31 23 31 16.5 52 Z" fill="${ramp.base}" stroke="${ramp.line}" stroke-width="${f2(sw * 0.85)}"/>`;

  // Hair strand flow lines across crown
  let strands = '';
  for (let i = 0; i < R.hairStrands; i++) {
    const t = (i + 0.5) / Math.max(1, R.hairStrands) - 0.5;
    strands += `<path d="M ${f1(50 + t * 14)} 15 Q ${f1(50 + t * 44)} 24 ${f1(50 + t * 56)} 36" fill="none" stroke="${ramp.deepShade}" stroke-width="0.95" opacity="0.42" stroke-linecap="round"/>`;
  }

  // Broken semi-realistic anime sheen halo following cranium curvature
  let sheen = '';
  if (R.hairSheen > 0) {
    const shOp = f2(0.24 + R.hairSheen * 0.42);
    sheen = [
      `<path d="M 26 29 Q 38 22 48 24 M 55 24 Q 65 23 73 29" fill="none" stroke="${ramp.sheen}" stroke-width="3.6" opacity="${shOp}" stroke-linecap="round"/>`,
      `<path d="M 32 26 Q 41 22 46 23 M 58 23 Q 63 23 68 26" fill="none" stroke="${ramp.specular}" stroke-width="1.4" opacity="${f2(R.hairSheen * 0.5)}" stroke-linecap="round"/>`,
    ].join('');
  }

  let bangMarkup = '';
  const softStroke = sw * 0.42;
  if (texture === 'curly' && bangs !== 'none' && bangs !== 'pushed-back') {
    bangMarkup = curlCloud(fx, 31, 29, 10.5, 7, ramp.base, undefined, Math.PI * 0.02, Math.PI * 0.98) + curlCloud(fx - 3, 25, 18, 6.5, 5, ramp.sheen);
  } else if (bangs === 'curtain') {
    bangMarkup =
      hairRibbon(fx - 4, 23, fx - 27, 56, 15, -5.5, ramp.base, ramp.deepShade, softStroke) +
      hairRibbon(fx + 4, 23, fx + 27, 56, 15, 5.5, ramp.base, ramp.deepShade, softStroke) +
      hairRibbon(fx - 8, 24, fx - 14, 46, 8, -2, ramp.midShade) +
      hairRibbon(fx + 8, 24, fx + 14, 46, 8, 2, ramp.midShade);
  } else if (bangs === 'side-swept') {
    bangMarkup =
      `<path d="M ${f1(fx - 13)} 15 C ${f1(fx + 13)} 14 ${f1(fx + 33)} 28 ${f1(fx + 32)} 51 C ${f1(fx + 19)} 36 ${f1(fx + 2)} 34 ${f1(fx - 11)} 37 Z" fill="${ramp.base}" stroke="${ramp.deepShade}" stroke-width="${f2(softStroke)}"/>` +
      hairRibbon(fx + 14, 29, fx + 26, 54, 12, 3.2, ramp.base, ramp.deepShade, softStroke) +
      `<path d="M ${f1(fx - 13)} 15 L ${f1(fx - 15)} 31" stroke="${ramp.deepShade}" stroke-width="1.1" opacity="0.55"/>`;
  } else if (bangs === 'wispy') {
    bangMarkup =
      hairRibbon(fx - 18, hairlineY - 4, fx - 21, 47, 10, -2.2, ramp.base, ramp.deepShade, softStroke) +
      hairRibbon(fx - 5, hairlineY - 5, fx - 7, 49, 10.5, -1, ramp.base, ramp.deepShade, softStroke) +
      hairRibbon(fx + 7, hairlineY - 5, fx + 9, 48, 10.5, 1.4, ramp.base, ramp.deepShade, softStroke) +
      hairRibbon(fx + 19, hairlineY - 3, fx + 23, 45, 9, 2.2, ramp.base, ramp.deepShade, softStroke);
  } else if (bangs === 'blunt') {
    bangMarkup =
      `<path d="M 19 38 C 21 20 79 20 81 38 L 77 45 Q 50 47 23 45 Z" fill="${ramp.base}" stroke="${ramp.deepShade}" stroke-width="${f2(softStroke)}"/>` +
      `<path d="M 32 34 L 31 45 M 50 34 L 50 46 M 68 34 L 69 45" stroke="${ramp.deepShade}" stroke-width="0.8" opacity="0.4"/>`;
  } else if (bangs === 'parted') {
    bangMarkup =
      `<path d="M ${f1(fx)} 15 L ${f1(fx)} 31" stroke="${ramp.deepShade}" stroke-width="1.1" opacity="0.55"/>` +
      hairRibbon(fx - 3, 23, fx - 24, 51, 13, -4.2, ramp.base, ramp.deepShade, softStroke) +
      hairRibbon(fx + 3, 23, fx + 24, 51, 13, 4.2, ramp.base, ramp.deepShade, softStroke);
  } else if (bangs === 'pushed-back') {
    bangMarkup =
      `<path d="M 21 34 Q 50 22 79 34" fill="none" stroke="${ramp.deepShade}" stroke-width="1.8" opacity="0.45" stroke-linecap="round"/>` +
      hairRibbon(21, 32, 18, 54, 7, -1.8, ramp.base);
  }

  return crown + strands + bangMarkup + sheen;
}

/** Build all 3 hair depth layers in 100x120 head-local space. */
export function buildModularHairLocal(
  pal: RigPalette,
  ramp: HairRamp,
  R: ArtStyleRender,
  viewAngle: RigViewAngle,
  faceDir: number,
): ModularHairOutput {
  const { hairBangs, hairBack, hairTexture } = resolveModularHair({
    hairStyle: pal.hairStyle,
    hairBangs: pal.hairBangs as HairBangsId | undefined,
    hairBack: pal.hairBack as HairBackId | undefined,
    hairTexture: pal.hairTexture as HairTextureId | undefined,
  });

  const sw = Math.max(0.42, 0.8 * R.line);
  const is34 = viewAngle === 'three-quarter' && faceDir !== 0;

  if (viewAngle === 'back') {
    // In Back view, the hair cascade renders over the back of the head (frontMarkup) with sheen
    const backFull = buildBackHairMass(hairBack, hairTexture, ramp, R, 'back', faceDir);
    const sheen =
      R.hairSheen > 0
        ? `<path d="M 26 36 Q 50 28 74 36" fill="none" stroke="${ramp.sheen}" stroke-width="3.6" opacity="${f2(0.22 + R.hairSheen * 0.42)}" stroke-linecap="round"/>`
        : '';
    return { backMarkup: '', midSidesMarkup: '', frontMarkup: backFull + sheen };
  }

  const backMarkup = buildBackHairMass(hairBack, hairTexture, ramp, R, viewAngle, faceDir);
  const bangsAndCrown = buildBangsAndCrown(hairBangs, hairBack, hairTexture, ramp, R, faceDir, is34);

  // Face-framing side locks (midSidesMarkup)
  let midSidesMarkup = '';
  if (hairBack !== 'buzz') {
    const sideDrop =
      hairBack === 'waist-long' || hairBack === 'mid-back' || hairBack === 'half-up'
        ? 122
        : hairBack === 'shoulder' || hairBack === 'chin-bob'
          ? 106
          : 78;
    const sideBend = hairTexture === 'wavy' ? 4.5 : 1.8;
    const nearScale = is34 && faceDir < 0 ? 0.86 : 1;
    midSidesMarkup = [
      hairRibbon(20, 44, 22, sideDrop, 8.5 * nearScale, -sideBend, ramp.base, ramp.deepShade, sw * 0.45),
      hairRibbon(80, 44, 78, sideDrop, 8.5, sideBend, ramp.midShade, ramp.deepShade, sw * 0.45),
    ].join('');
  }

  return {
    backMarkup,
    midSidesMarkup,
    frontMarkup: bangsAndCrown,
  };
}
