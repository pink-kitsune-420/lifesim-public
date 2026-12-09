// High-precision multi-plane semi-realistic 2D anime head & face geometry
// authored in a normalized 100x120 head-local coordinate space (cx=50, cy=54, rx=34).
// Scales crisply into both 240x240 bust portraits and full-body PoseRigCanvas actors.

import type { ArtStyleRender } from '@lifesim/images';
import { rigFeatureFlags, type RigPalette } from '../pose-rig';
import type { RigViewAngle } from './physique-engine';
import type { CharacterRamps } from './shading-palette';

export interface HeadLocalOutput {
  headPath: string;
  defsMarkup: string;
  underFaceMarkup: string;
  faceMarkup: string;
  overlayMarkup: string;
}

const f1 = (n: number) => n.toFixed(1);
const f2 = (n: number) => n.toFixed(2);

/** Compute the outer cranium + cheekbone + jaw + chin contour in 100x120 local space. */
export function headOutlinePath(
  faceShape: string = 'oval',
  viewAngle: RigViewAngle = 'three-quarter',
  faceDir = -1,
  softness = 0.35,
  jawWidth = 1,
  chinLength = 1,
): string {
  const cx = 50;
  const cy = 54;
  const rx = faceShape === 'long' ? 29.5 : faceShape === 'round' ? 33.2 : faceShape === 'square' ? 32 : 31.2;
  const topY = faceShape === 'long' ? 12 : 14;
  const chinY = (faceShape === 'long' ? 107 : faceShape === 'round' ? 101 : 104) + (chinLength - 1) * 21;

  if (viewAngle === 'back') {
    return `M ${f1(cx - rx)} ${f1(cy)} A ${f1(rx)} ${f1(cy - topY)} 0 0 1 ${f1(cx + rx)} ${f1(cy)} C ${f1(cx + rx)} ${f1(cy + 26)} ${f1(cx + 21)} ${f1(chinY - 8)} ${f1(cx)} ${f1(chinY - 4)} C ${f1(cx - 21)} ${f1(chinY - 8)} ${f1(cx - rx)} ${f1(cy + 26)} ${f1(cx - rx)} ${f1(cy)} Z`;
  }

  const jawScale =
    (faceShape === 'square' ? 1.12 : faceShape === 'heart' ? 0.82 : faceShape === 'diamond' ? 0.86 : faceShape === 'round' ? 1.05 : 0.94) *
    (0.96 + softness * 0.1) *
    jawWidth;
  const cheekFlare = faceShape === 'diamond' ? 2.1 : faceShape === 'round' ? 1.6 : faceShape === 'heart' ? 1.2 : 0.4;
  const chinW = faceShape === 'square' ? 9.8 : faceShape === 'heart' ? 4.4 : faceShape === 'round' ? 8 : 5.8;

  const is34 = viewAngle === 'three-quarter' && faceDir !== 0;
  const dir = is34 ? Math.sign(faceDir) : 0; // -1 means facing viewer-left

  const nearSide = dir < 0 ? -1 : 1;
  const leftJawX = cx - rx * (is34 && nearSide === -1 ? 0.72 : 0.82) * jawScale;
  const rightJawX = cx + rx * (is34 && nearSide === 1 ? 0.72 : 0.82) * jawScale;
  const leftCheekX = cx - rx - (is34 && nearSide === -1 ? cheekFlare * 1.1 : cheekFlare * 0.35);
  const rightCheekX = cx + rx + (is34 && nearSide === 1 ? cheekFlare * 1.1 : cheekFlare * 0.35);
  const chinX = cx + dir * 4;

  return [
    `M ${f1(cx - rx)} ${f1(cy - 2)}`,
    `A ${f1(rx)} ${f1(cy - topY)} 0 0 1 ${f1(cx + rx)} ${f1(cy - 2)}`,
    `C ${f1(rightCheekX)} ${f1(cy + 14)} ${f1(rightJawX + 4)} ${f1(cy + 30)} ${f1(rightJawX)} ${f1(cy + 35)}`,
    `C ${f1(rightJawX - 4)} ${f1(chinY - 8)} ${f1(chinX + chinW * 1.6)} ${f1(chinY - 2)} ${f1(chinX + chinW * 0.55)} ${f1(chinY - 0.5)}`,
    `Q ${f1(chinX)} ${f1(chinY + 1.2)} ${f1(chinX - chinW * 0.55)} ${f1(chinY - 0.5)}`,
    `C ${f1(chinX - chinW * 1.6)} ${f1(chinY - 2)} ${f1(leftJawX + 4)} ${f1(chinY - 8)} ${f1(leftJawX)} ${f1(cy + 35)}`,
    `C ${f1(leftJawX - 4)} ${f1(cy + 30)} ${f1(leftCheekX)} ${f1(cy + 14)} ${f1(cx - rx)} ${f1(cy - 2)} Z`,
  ].join(' ');
}

/** Build normalized 100x120 multi-plane semi-realistic anime head, eyes, nose, lips, marks, glasses & facial hair. */
export function buildHeadLocal(
  pal: RigPalette,
  ramps: CharacterRamps,
  R: ArtStyleRender,
  uid: string,
  viewAngle: RigViewAngle,
  faceDir: number,
  options: { isActorRig?: boolean; exprOverride?: string } = {},
): HeadLocalOutput {
  const softness = pal.physique?.softness ?? 0.35;
  const ageMaturity = pal.physique?.ageMaturity ?? 0;
  const faceShape = pal.faceShape ?? 'oval';
  const eyeShape = pal.eyeShape ?? 'almond';
  const eyeSizeMult = Math.max(0.85, Math.min(1.18, (pal.eyeSizePct ?? 100) / 100));
  const browShape = pal.browShape ?? 'soft-arch';
  const noseStyle = pal.noseStyle ?? 'delicate';
  const lipFullness = pal.lipFullness ?? 'medium';
  const beautyMark = pal.beautyMark ?? 'none';
  const scarStyle = pal.scarStyle ?? 'none';
  const makeupStyle = pal.makeupStyle ?? 'none';
  const expr = options.exprOverride ?? pal.expression ?? 'calm';

  const headD = headOutlinePath(faceShape, viewAngle, faceDir, softness, pal.jawWidthScale, pal.chinLengthScale);
  const feat = rigFeatureFlags(pal);
  const lineW = Math.max(0.45, 1.15 * R.line);
  const cx = 50;
  const cy = 54;
  const is34 = viewAngle === 'three-quarter' && faceDir !== 0;
  const dir = is34 ? Math.sign(faceDir) : 0; // -1 = turned slightly viewer-left
  const fx = cx + dir * 6.5;

  const defsMarkup = `
    <clipPath id="${uid}-hclip"><path d="${headD}"/></clipPath>
    <linearGradient id="${uid}-skinface" x1="0.18" y1="0.05" x2="0.88" y2="0.95">
      <stop offset="0%" stop-color="${ramps.skin.highlight}"/>
      <stop offset="48%" stop-color="${ramps.skin.base}"/>
      <stop offset="86%" stop-color="${ramps.skin.midShade}"/>
      <stop offset="100%" stop-color="${ramps.skin.shadowCore}"/>
    </linearGradient>
    <linearGradient id="${uid}-iris" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${ramps.iris.darkTop}"/>
      <stop offset="56%" stop-color="${ramps.iris.mid}"/>
      <stop offset="100%" stop-color="${ramps.iris.bounceBottom}"/>
    </linearGradient>
    <linearGradient id="${uid}-lens" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#10151e" stop-opacity="0.95"/>
      <stop offset="100%" stop-color="#3d4c60" stop-opacity="0.85"/>
    </linearGradient>
  `;

  // Ears & earrings (front, 3/4, back)
  let underFaceMarkup = '';
  const earLVis = is34 && dir < 0 ? 0.55 : 1;
  const earRVis = is34 && dir > 0 ? 0.55 : 1;
  const earLx = 17.5 + (is34 && dir < 0 ? 2 : 0);
  const earRx = 82.5 - (is34 && dir > 0 ? 2 : 0);
  const earY = 60;

  if (earLVis > 0.45) {
    underFaceMarkup += `<ellipse cx="${f1(earLx)}" cy="${earY}" rx="${f1(4.2 * earLVis)}" ry="7.6" fill="${ramps.skin.midShade}" stroke="${ramps.skin.line}" stroke-width="${f2(lineW * 0.55)}"/>`;
    underFaceMarkup += `<path d="M ${f1(earLx)} ${earY - 4} Q ${f1(earLx - 1.8 * earLVis)} ${earY} ${f1(earLx + 0.5)} ${earY + 4}" fill="none" stroke="${ramps.skin.ao}" stroke-width="1" opacity="0.65"/>`;
  }
  if (earRVis > 0.45) {
    underFaceMarkup += `<ellipse cx="${f1(earRx)}" cy="${earY}" rx="${f1(4.2 * earRVis)}" ry="7.6" fill="${ramps.skin.shadowCore}" stroke="${ramps.skin.line}" stroke-width="${f2(lineW * 0.55)}"/>`;
    underFaceMarkup += `<path d="M ${f1(earRx)} ${earY - 4} Q ${f1(earRx + 1.8 * earRVis)} ${earY} ${f1(earRx - 0.5)} ${earY + 4}" fill="none" stroke="${ramps.skin.ao}" stroke-width="1" opacity="0.65"/>`;
  }

  if (feat.earrings !== 'none') {
    if (feat.earrings === 'hoops') {
      underFaceMarkup += `<circle data-rig-earrings="hoops" cx="${f1(earLx - 0.5)}" cy="${earY + 8.5}" r="3.4" fill="none" stroke="#e7b84f" stroke-width="1.35"/>`;
      underFaceMarkup += `<circle cx="${f1(earRx + 0.5)}" cy="${earY + 8.5}" r="3.4" fill="none" stroke="#e7b84f" stroke-width="1.35"/>`;
    } else {
      underFaceMarkup += `<circle data-rig-earrings="${feat.earrings}" cx="${f1(earLx)}" cy="${earY + 5.8}" r="1.8" fill="#f3d27a" stroke="#b7862d" stroke-width="0.45"/>`;
      underFaceMarkup += `<circle cx="${f1(earRx)}" cy="${earY + 5.8}" r="1.8" fill="#f3d27a" stroke="#b7862d" stroke-width="0.45"/>`;
    }
  }

  if (viewAngle === 'back') {
    const faceMarkup = `
      <path d="${headD}" fill="${ramps.skin.midShade}" stroke="${ramps.skin.line}" stroke-width="${f2(lineW)}"/>
      <g clip-path="url(#${uid}-hclip)">
        <path d="M 20 82 Q 50 96 80 82 L 80 112 L 20 112 Z" fill="${ramps.skin.shadowCore}" opacity="0.5"/>
      </g>
    `;
    return { headPath: headD, defsMarkup, underFaceMarkup, faceMarkup, overlayMarkup: '' };
  }

  // Head base + subsurface shadow terminator + cool core + rim + hair forehead shadow
  const shSide = dir <= 0 ? 1 : -1; // shadow falls on viewer-right unless turned right
  const cheekShadowPath = shSide > 0 ? `M 74 30 C 78 58 72 86 50 105 L 94 108 L 94 26 Z` : `M 26 30 C 22 58 28 86 50 105 L 6 108 L 6 26 Z`;

  let faceMarkup = `<path d="${headD}" fill="url(#${uid}-skinface)" stroke="${ramps.skin.line}" stroke-width="${f2(lineW)}" stroke-linejoin="round"/>`;
  faceMarkup += `<g clip-path="url(#${uid}-hclip)">`;
  if (R.shading > 0) {
    faceMarkup += `<path d="${cheekShadowPath}" fill="${ramps.skin.subsurface}" opacity="${f2(R.shading * (R.cel ? 0.34 : 0.22))}"/>`;
    faceMarkup += `<path d="${cheekShadowPath}" fill="${ramps.skin.shadowCore}" opacity="${f2(R.shading * (R.cel ? 0.3 : 0.18))}" transform="translate(${shSide * 4.5} 1)"/>`;
    if (pal.hairBack !== 'buzz') {
      faceMarkup += `<path d="M 14 34 Q 50 44 86 34 L 86 14 L 14 14 Z" fill="${ramps.skin.ao}" opacity="${f2(R.shading * 0.18)}"/>`;
    }
  }
  // Subtle cheekbone / temple highlight
  faceMarkup += `<ellipse cx="${f1(fx - shSide * 10)}" cy="65" rx="6.5" ry="3" fill="${ramps.skin.highlight}" opacity="0.32"/>`;
  faceMarkup += `</g>`;

  // Cheek & nose-bridge warmth
  const blushOp = expr === 'blush' ? 0.56 : 0.14 + R.blush * 0.24 + (pal.physique?.pumpFlush ?? 0) * 0.14;
  const eyeLx = fx - (is34 ? (dir < 0 ? 11.2 : 14.4) : 13.6);
  const eyeRx = fx + (is34 ? (dir > 0 ? 11.2 : 14.4) : 13.6);
  const eyeY = 58.5;

  faceMarkup += `<ellipse cx="${f1(eyeLx - 2)}" cy="${eyeY + 11.5}" rx="7.5" ry="3.6" fill="${ramps.skin.blush}" opacity="${f2(blushOp)}"/>`;
  faceMarkup += `<ellipse cx="${f1(eyeRx + 2)}" cy="${eyeY + 11.5}" rx="7.5" ry="3.6" fill="${ramps.skin.blush}" opacity="${f2(blushOp)}"/>`;
  if (makeupStyle === 'soft-glam' || makeupStyle === 'natural') {
    faceMarkup += `<ellipse cx="${f1(fx)}" cy="69" rx="3.4" ry="1.8" fill="${ramps.skin.blush}" opacity="${makeupStyle === 'soft-glam' ? '0.28' : '0.16'}"/>`;
  }

  // Freckles, beauty mark, scars & mature age planes
  if (pal.freckles) {
    faceMarkup += `<g fill="${ramps.skin.ao}" opacity="0.46">
      <circle cx="${f1(eyeLx - 4)}" cy="${eyeY + 10}" r="0.85"/><circle cx="${f1(eyeLx + 1)}" cy="${eyeY + 12}" r="0.8"/><circle cx="${f1(eyeLx - 2)}" cy="${eyeY + 13.5}" r="0.7"/>
      <circle cx="${f1(fx - 1)}" cy="68.5" r="0.7"/><circle cx="${f1(fx + 2)}" cy="69.5" r="0.75"/>
      <circle cx="${f1(eyeRx + 4)}" cy="${eyeY + 10}" r="0.85"/><circle cx="${f1(eyeRx - 1)}" cy="${eyeY + 12}" r="0.8"/><circle cx="${f1(eyeRx + 2)}" cy="${eyeY + 13.5}" r="0.7"/>
    </g>`;
  }
  if (beautyMark !== 'none') {
    const bmPt =
      beautyMark === 'under-eye'
        ? { x: eyeRx + 2.5, y: eyeY + 7.2 }
        : beautyMark === 'cheek'
          ? { x: eyeLx - 3.5, y: eyeY + 14 }
          : { x: fx + 7.5, y: 81.5 };
    faceMarkup += `<circle cx="${f1(bmPt.x)}" cy="${f1(bmPt.y)}" r="0.95" fill="${ramps.skin.ao}" opacity="0.82"/>`;
  }
  if (scarStyle !== 'none') {
    const scPath =
      scarStyle === 'brow'
        ? `M ${f1(eyeRx - 1)} ${eyeY - 12} L ${f1(eyeRx + 1.5)} ${eyeY - 4}`
        : scarStyle === 'cheek'
          ? `M ${f1(eyeLx - 5)} ${eyeY + 9} Q ${f1(eyeLx + 1)} ${eyeY + 13} ${f1(eyeLx + 5)} ${eyeY + 15}`
          : `M ${f1(fx + 4)} 94 L ${f1(fx + 6.5)} 101`;
    faceMarkup += `<path d="${scPath}" fill="none" stroke="${ramps.skin.blush}" stroke-width="1.2" stroke-linecap="round" opacity="0.72"/>`;
  }
  if (ageMaturity > 0.08) {
    const aOp = f2(ageMaturity * 0.42);
    faceMarkup += `<path d="M ${f1(fx - 8)} 75 Q ${f1(fx - 12)} 82 ${f1(fx - 10)} 89 M ${f1(fx + 8)} 75 Q ${f1(fx + 12)} 82 ${f1(fx + 10)} 89" fill="none" stroke="${ramps.skin.ao}" stroke-width="0.9" opacity="${aOp}" stroke-linecap="round"/>`;
    faceMarkup += `<path d="M ${f1(eyeLx - 5)} ${eyeY + 5.8} Q ${f1(eyeLx)} ${eyeY + 7.2} ${f1(eyeLx + 5)} ${eyeY + 5.4} M ${f1(eyeRx - 5)} ${eyeY + 5.8} Q ${f1(eyeRx)} ${eyeY + 7.2} ${f1(eyeRx + 5)} ${eyeY + 5.4}" fill="none" stroke="${ramps.skin.shadowCore}" stroke-width="0.8" opacity="${aOp}" stroke-linecap="round"/>`;
  }

  // ---- Multi-layer Semi-Realistic Anime Eyes ----
  const es = R.eyeScale * eyeSizeMult;
  const eyeShapeTilt = eyeShape === 'upturned' ? -1.4 : eyeShape === 'downturned' ? 1.3 : 0;
  const eyeHMult = eyeShape === 'wide' ? 1.18 : eyeShape === 'narrow' ? 0.78 : eyeShape === 'hooded' ? 0.86 : 1;
  const happyClose = expr === 'happy' || expr === 'blush';
  const tiredDroop = expr === 'tired';

  const drawEye = (ex: number, side: -1 | 1, fo: number): string => {
    const w = 7.4 * es * fo;
    const h = 4.9 * es * eyeHMult;
    const o = side;
    const inner = { x: ex - o * w, y: eyeY + 0.8 - eyeShapeTilt * 0.35 };
    const outer = { x: ex + o * w, y: eyeY - 0.3 + eyeShapeTilt };
    const sclera = `M ${f1(inner.x)} ${f1(inner.y)} C ${f1(ex - o * w * 0.45)} ${f1(eyeY - h * 1.32)} ${f1(ex + o * w * 0.55)} ${f1(eyeY - h * 1.28)} ${f1(outer.x)} ${f1(outer.y)} C ${f1(ex + o * w * 0.5)} ${f1(eyeY + h * 0.96)} ${f1(ex - o * w * 0.48)} ${f1(eyeY + h * 0.98)} ${f1(inner.x)} ${f1(inner.y)} Z`;
    const irisR = h * 0.98;
    const ix = ex + o * 0.4 * fo;
    const iy = eyeY + 0.15;
    const ecid = `${uid}-e${side < 0 ? 'l' : 'r'}`;
    const dataAttr = options.isActorRig ? ` data-rig-eye="${side < 0 ? 'left' : 'right'}"` : '';

    // Tapered filled upper lash ribbon + outer wing
    const lashThick = 1.0 + R.lashes * 1.15 + (makeupStyle === 'liner' || makeupStyle === 'soft-glam' ? 0.65 : 0);
    const wingExt = (1.6 + R.lashes * 1.9 + (makeupStyle === 'liner' ? 1.8 : 0)) * fo;
    const wingUp = 1.4 + R.lashes * 1.2 + (eyeShape === 'upturned' ? 0.9 : 0);
    const lashRibbon = `M ${f1(inner.x - o * 0.5)} ${f1(inner.y)} C ${f1(ex - o * w * 0.42)} ${f1(eyeY - h * 1.42)} ${f1(ex + o * w * 0.6)} ${f1(eyeY - h * 1.38)} ${f1(outer.x + o * wingExt)} ${f1(outer.y - wingUp)} C ${f1(outer.x + o * 0.4)} ${f1(outer.y + 0.4)} ${f1(ex + o * w * 0.55)} ${f1(eyeY - h * 1.05 + lashThick * 0.45)} ${f1(inner.x)} ${f1(inner.y + 0.45)} Z`;

    const lidCreaseOffset = eyeShape === 'hooded' ? 1.1 : 1.52;
    const crease = `M ${f1(ex - o * w * 0.65)} ${f1(eyeY - h * lidCreaseOffset)} Q ${f1(ex + o * w * 0.18)} ${f1(eyeY - h * (lidCreaseOffset + 0.35))} ${f1(ex + o * w * 0.9)} ${f1(eyeY - h * 1.05 + eyeShapeTilt * 0.5)}`;
    const lowerLash = `M ${f1(ex - o * w * 0.4)} ${f1(eyeY + h * 0.72)} Q ${f1(ex + o * w * 0.32)} ${f1(eyeY + h * 0.78)} ${f1(outer.x - o * 0.4)} ${f1(outer.y + 0.5)}`;

    let s = `<clipPath id="${ecid}"><path d="${sclera}"/></clipPath>`;
    s += `<path d="${sclera}" fill="${ramps.skin.sclera}"${dataAttr}/>`;
    s += `<g clip-path="url(#${ecid})">`;
    // Soft upper-lid sclera shadow
    s += `<ellipse cx="${f1(ex)}" cy="${f1(eyeY - h * 0.95)}" rx="${f1(w * 1.3)}" ry="${f1(h * 0.55)}" fill="${ramps.skin.scleraShadow}" opacity="0.55"/>`;
    // Soft glam eyeshadow tint
    if (makeupStyle === 'soft-glam') {
      s += `<ellipse cx="${f1(ex)}" cy="${f1(eyeY - h * 0.85)}" rx="${f1(w * 1.2)}" ry="${f1(h * 0.6)}" fill="${ramps.skin.blush}" opacity="0.28"/>`;
    }
    // Inner tear-duct warmth
    s += `<circle cx="${f1(inner.x)}" cy="${f1(inner.y)}" r="1.4" fill="${ramps.skin.blush}" opacity="0.45"/>`;
    // Iris (dual/3-stop gradient + lower bounce crescent + limbal ring + pupil + catchlights)
    s += `<ellipse cx="${f1(ix)}" cy="${f1(iy)}" rx="${f2(irisR * fo)}" ry="${f2(irisR)}" fill="${R.irisGradient ? `url(#${uid}-iris)` : ramps.iris.mid}"/>`;
    s += `<ellipse cx="${f1(ix)}" cy="${f1(iy + irisR * 0.34)}" rx="${f2(irisR * 0.68 * fo)}" ry="${f2(irisR * 0.36)}" fill="${ramps.iris.bounceBottom}" opacity="0.52"/>`;
    s += `<ellipse cx="${f1(ix)}" cy="${f1(iy)}" rx="${f2(irisR * fo)}" ry="${f2(irisR)}" fill="none" stroke="${ramps.iris.limbal}" stroke-width="0.95"/>`;
    s += `<ellipse cx="${f1(ix)}" cy="${f1(iy + 0.1)}" rx="${f2(irisR * 0.44 * fo)}" ry="${f2(irisR * 0.46)}" fill="${ramps.iris.pupil}"/>`;
    // Upper eyelid shadow across top of iris
    s += `<ellipse cx="${f1(ix)}" cy="${f1(eyeY - h * 0.92)}" rx="${f1(w * 1.25)}" ry="${f1(h * 0.56)}" fill="${ramps.iris.darkTop}" opacity="0.34"/>`;
    // Crisp catchlights
    s += `<circle cx="${f1(ix - irisR * 0.35 * fo)}" cy="${f1(iy - irisR * 0.38)}" r="${f2(irisR * 0.28)}" fill="#ffffff" opacity="0.94"/>`;
    if (R.catchlights === 2) {
      s += `<circle cx="${f1(ix + irisR * 0.38 * fo)}" cy="${f1(iy + irisR * 0.38)}" r="${f2(irisR * 0.14)}" fill="#ffffff" opacity="0.78"/>`;
    }
    if (tiredDroop) {
      s += `<rect x="${f1(ex - w - 2)}" y="${f1(eyeY - h * 2)}" width="${f1(w * 2 + 4)}" height="${f1(h * 2.02)}" fill="${ramps.skin.base}"/>`;
    } else if (happyClose) {
      s += `<ellipse cx="${f1(ex)}" cy="${f1(eyeY + h * 1.38)}" rx="${f1(w * 1.35)}" ry="${f1(h * 0.82)}" fill="${ramps.skin.base}"/>`;
    }
    s += `</g>`;

    if (tiredDroop) {
      s += `<path d="M ${f1(inner.x)} ${f1(eyeY + 0.2)} Q ${f1(ex)} ${f1(eyeY + 1.8)} ${f1(outer.x)} ${f1(eyeY + 0.2)}" fill="none" stroke="${R.lineColor}" stroke-width="1.35" stroke-linecap="round"/>`;
    } else {
      s += `<path d="${lashRibbon}" fill="${R.lineColor}" opacity="0.94"/>`;
    }
    s += `<path d="${lowerLash}" fill="none" stroke="${ramps.skin.line}" stroke-width="0.65" opacity="0.48" stroke-linecap="round"/>`;
    s += `<path d="${crease}" fill="none" stroke="${ramps.skin.ao}" stroke-width="0.7" opacity="${f2(0.28 + R.shading * 0.32)}" stroke-linecap="round"/>`;

    // Tapered sculpted brow
    const browY = eyeY - h * 1.98 - (expr === 'strained' ? 0.5 : 0);
    const bInnerDy = expr === 'focused' || expr === 'strained' ? 2.4 : browShape === 'angled' ? 1.4 : 0.4;
    const bOuterDy = expr === 'tired' ? 2.2 : browShape === 'straight' ? 0.4 : 0.8;
    const bArch = browShape === 'high-arch' ? 3.2 : browShape === 'straight' ? 0.8 : happyClose ? 2.6 : 1.9;
    const bThick = browShape === 'thick' ? 2.5 : 1.75;
    const bi = { x: ex - o * w * 0.96, y: browY + bInnerDy };
    const bo = { x: ex + o * w * 1.14, y: browY + bOuterDy };
    const bm = { x: ex + o * w * 0.22, y: browY - bArch };
    s += `<path d="M ${f1(bi.x)} ${f1(bi.y)} Q ${f1(bm.x)} ${f1(bm.y)} ${f1(bo.x)} ${f1(bo.y)} Q ${f1(bm.x)} ${f1(bm.y + bThick)} ${f1(bi.x)} ${f1(bi.y + bThick * 1.15)} Z" fill="${ramps.hair.deepShade}" opacity="0.9"/>`;
    return s;
  };

  faceMarkup += drawEye(eyeLx, -1, is34 && dir > 0 ? 0.85 : 1);
  faceMarkup += drawEye(eyeRx, 1, is34 && dir < 0 ? 0.85 : 1);

  // ---- Multi-Plane Nose ----
  const nx = fx + dir * 2.2;
  const ny = 69.5;
  const nDir = dir !== 0 ? dir : 1;
  if (R.nose === 'dot') {
    faceMarkup += `<ellipse cx="${f1(nx)}" cy="${ny}" rx="1.4" ry="0.85" fill="${ramps.skin.ao}" opacity="0.58"/>`;
  } else {
    const nWidth = noseStyle === 'broad' ? 3.6 : noseStyle === 'button' ? 2.2 : 2.6;
    const bridgeCurve = noseStyle === 'aquiline' ? 2.8 : noseStyle === 'button' ? -0.4 : 1.4;
    faceMarkup += `<path d="M ${f1(nx - nDir * 0.5)} ${ny - 10} Q ${f1(nx + nDir * bridgeCurve)} ${ny - 3.5} ${f1(nx + nDir * 1.2)} ${ny + 0.5} Q ${f1(nx)} ${ny + 2.1} ${f1(nx - nDir * nWidth * 0.6)} ${ny + 1.2}" fill="none" stroke="${ramps.skin.ao}" stroke-width="1.1" stroke-linecap="round" opacity="0.72"/>`;
    // Soft nostril wing shadow + tip highlight
    faceMarkup += `<ellipse cx="${f1(nx + nDir * 0.8)}" cy="${ny + 1.3}" rx="${f1(nWidth * 0.5)}" ry="1" fill="${ramps.skin.subsurface}" opacity="0.34"/>`;
    faceMarkup += `<circle cx="${f1(nx + nDir * 0.3)}" cy="${ny - 0.8}" r="0.9" fill="${ramps.skin.highlight}" opacity="0.55"/>`;
  }

  // ---- Facial Hair (clipped cleanly to jawline, honoring rigFeatureFlags) ----
  if (feat.facialHair === 'stubble') {
    faceMarkup += `<g clip-path="url(#${uid}-hclip)"><path d="M 18 68 C 24 94 38 106 50 106 C 62 106 76 94 82 68 C 70 84 30 84 18 68 Z" fill="${ramps.hair.base}" opacity="0.24"/></g>`;
  } else if (feat.facialHair === 'mustache') {
    faceMarkup += `<path d="M ${f1(fx - 9.5)} 78.5 Q ${f1(fx - 3.8)} 74 ${f1(fx)} 77 Q ${f1(fx + 3.8)} 74 ${f1(fx + 9.5)} 78.5 Q ${f1(fx)} 80.5 ${f1(fx - 9.5)} 78.5 Z" fill="${ramps.hair.base}"/>`;
  } else if (feat.facialHair === 'goatee') {
    faceMarkup += `<g clip-path="url(#${uid}-hclip)"><path d="M ${f1(fx - 8.5)} 84 Q ${f1(fx)} 105 ${f1(fx + 8.5)} 84 Z" fill="${ramps.hair.base}" opacity="0.9"/></g>`;
  } else if (feat.facialHair === 'full-beard') {
    faceMarkup += `<g clip-path="url(#${uid}-hclip)"><path data-rig-beard="${pal.facialHair}" d="M 16 62 C 18 94 34 109 50 110 C 66 109 82 94 84 62 C 74 78 62 81 50 81 C 38 81 26 78 16 62 Z" fill="${ramps.hair.base}" opacity="0.94"/><path d="M ${f1(fx - 8)} 95 Q ${f1(fx)} 101 ${f1(fx + 8)} 95" fill="none" stroke="${ramps.hair.sheen}" stroke-width="1.2" opacity="0.35"/></g>`;
  }

  // ---- Sculpted Semi-Realistic Anime Lips & Expression ----
  const mx = fx + dir * 0.8;
  const my = 83;
  const lipScale = lipFullness === 'full' ? 1.35 : lipFullness === 'thin' ? 0.72 : lipFullness === 'heart' ? 1.15 : 1;
  const lipW = lipFullness === 'full' ? 8.6 : lipFullness === 'thin' ? 7.2 : 8;
  const lipTintOp = makeupStyle === 'soft-glam' ? 0.62 : makeupStyle === 'natural' ? 0.42 : 0.28;

  if (expr === 'happy' || expr === 'blush' || expr === 'warm') {
    const smileDrop = expr === 'warm' ? 4.4 : 3.6;
    faceMarkup += `<path d="M ${f1(mx - lipW)} ${my - 0.5} Q ${f1(mx)} ${my + smileDrop} ${f1(mx + lipW)} ${my - 0.5} Z" fill="#fcf8f3" opacity="0.9"/>`;
    faceMarkup += `<path d="M ${f1(mx - lipW)} ${my - 0.5} Q ${f1(mx)} ${my + smileDrop} ${f1(mx + lipW)} ${my - 0.5}" fill="none" stroke="${ramps.skin.lipLine}" stroke-width="1.35" stroke-linecap="round"/>`;
    faceMarkup += `<path d="M ${f1(mx - lipW * 0.58)} ${my + smileDrop * 0.7} Q ${f1(mx)} ${my + smileDrop + 2.2 * lipScale} ${f1(mx + lipW * 0.58)} ${my + smileDrop * 0.7}" fill="${ramps.skin.lipBottom}" opacity="${f2(lipTintOp + 0.15)}"/>`;
  } else if (expr === 'smirk') {
    faceMarkup += `<path d="M ${f1(mx - lipW * 0.85)} ${my + 0.6} Q ${f1(mx + 1)} ${my + 2.1} ${f1(mx + lipW * 1.05)} ${my - 1.6}" fill="none" stroke="${ramps.skin.lipLine}" stroke-width="1.35" stroke-linecap="round"/>`;
  } else if (expr === 'strained' || expr === 'tired' || expr === 'focused') {
    const curve = expr === 'focused' ? 0.4 : -1.2;
    faceMarkup += `<path d="M ${f1(mx - lipW * 0.78)} ${my + 0.6} Q ${f1(mx)} ${my + curve} ${f1(mx + lipW * 0.78)} ${my + 0.6}" fill="none" stroke="${ramps.skin.lipLine}" stroke-width="1.3" stroke-linecap="round"/>`;
  } else {
    // Calm natural half-smile with cupid's bow & soft lower lip plane
    faceMarkup += `<path d="M ${f1(mx - lipW)} ${my} Q ${f1(mx - lipW * 0.35)} ${my - 1.8 * lipScale} ${f1(mx)} ${my - 0.9 * lipScale} Q ${f1(mx + lipW * 0.35)} ${my - 1.8 * lipScale} ${f1(mx + lipW)} ${my} Q ${f1(mx)} ${my + 1.8} ${f1(mx - lipW)} ${my} Z" fill="${ramps.skin.lipTop}" opacity="${f2(lipTintOp)}"/>`;
    faceMarkup += `<path d="M ${f1(mx - lipW * 0.68)} ${my + 1.2} Q ${f1(mx)} ${my + 4.2 * lipScale} ${f1(mx + lipW * 0.68)} ${my + 1.2} Q ${f1(mx)} ${my + 2.1} ${f1(mx - lipW * 0.68)} ${my + 1.2} Z" fill="${ramps.skin.lipBottom}" opacity="${f2(lipTintOp + 0.12)}"/>`;
    faceMarkup += `<path d="M ${f1(mx - lipW)} ${my} Q ${f1(mx)} ${my + 1.8} ${f1(mx + lipW)} ${my}" fill="none" stroke="${ramps.skin.lipLine}" stroke-width="1.25" stroke-linecap="round"/>`;
  }
  // Subtle lower-lip cast shadow on chin
  faceMarkup += `<path d="M ${f1(mx - 3.6)} ${my + 5.2 * lipScale} Q ${f1(mx)} ${my + 6.4 * lipScale} ${f1(mx + 3.6)} ${my + 5.2 * lipScale}" fill="none" stroke="${ramps.skin.ao}" stroke-width="0.95" opacity="0.4" stroke-linecap="round"/>`;

  // ---- Glasses Overlay (rendered over hair bangs so frames sit naturally) ----
  let overlayMarkup = '';
  const glR = 9.8 * Math.max(0.95, es * 0.92);
  if (feat.glasses === 'round') {
    overlayMarkup += `<g fill="rgba(220,235,255,0.08)" stroke="#d9c28c" stroke-width="1.55"><circle cx="${f1(eyeLx)}" cy="${eyeY}" r="${f1(glR)}"/><circle cx="${f1(eyeRx)}" cy="${eyeY}" r="${f1(glR)}"/><line x1="${f1(eyeLx + glR)}" y1="${eyeY}" x2="${f1(eyeRx - glR)}" y2="${eyeY}"/></g>`;
  } else if (feat.glasses === 'cat-eye') {
    overlayMarkup += `<g fill="rgba(220,235,255,0.08)" stroke="#f5b942" stroke-width="1.6">
      <path d="M ${f1(eyeLx - glR * 1.15)} ${eyeY - 5.5} L ${f1(eyeLx + glR * 0.9)} ${eyeY - 3.5} L ${f1(eyeLx + glR * 0.7)} ${eyeY + 6.5} Q ${f1(eyeLx - 2)} ${eyeY + 7.5} ${f1(eyeLx - glR * 1.15)} ${eyeY - 5.5} Z"/>
      <path d="M ${f1(eyeRx + glR * 1.15)} ${eyeY - 5.5} L ${f1(eyeRx - glR * 0.9)} ${eyeY - 3.5} L ${f1(eyeRx - glR * 0.7)} ${eyeY + 6.5} Q ${f1(eyeRx + 2)} ${eyeY + 7.5} ${f1(eyeRx + glR * 1.15)} ${eyeY - 5.5} Z"/>
      <line x1="${f1(eyeLx + glR * 0.9)}" y1="${eyeY - 3}" x2="${f1(eyeRx - glR * 0.9)}" y2="${eyeY - 3}"/>
    </g>`;
  } else if (feat.glasses === 'sunglasses') {
    overlayMarkup += `<g data-rig-glasses="sunglasses">
      <path d="M ${f1(eyeLx - glR * 1.18)} ${f1(eyeY - glR * 0.72)} H ${f1(eyeLx + glR * 1.12)} Q ${f1(eyeLx + glR * 1.16)} ${f1(eyeY + glR * 0.92)} ${f1(eyeLx)} ${f1(eyeY + glR * 0.92)} Q ${f1(eyeLx - glR * 1.22)} ${f1(eyeY + glR * 0.92)} ${f1(eyeLx - glR * 1.18)} ${f1(eyeY - glR * 0.72)} Z" fill="url(#${uid}-lens)" stroke="#11151c" stroke-width="1.5"/>
      <path d="M ${f1(eyeRx - glR * 1.12)} ${f1(eyeY - glR * 0.72)} H ${f1(eyeRx + glR * 1.18)} Q ${f1(eyeRx + glR * 1.22)} ${f1(eyeY + glR * 0.92)} ${f1(eyeRx)} ${f1(eyeY + glR * 0.92)} Q ${f1(eyeRx - glR * 1.16)} ${f1(eyeY + glR * 0.92)} ${f1(eyeRx - glR * 1.12)} ${f1(eyeY - glR * 0.72)} Z" fill="url(#${uid}-lens)" stroke="#11151c" stroke-width="1.5"/>
      <line x1="${f1(eyeLx + glR * 1.12)}" y1="${f1(eyeY - glR * 0.45)}" x2="${f1(eyeRx - glR * 1.12)}" y2="${f1(eyeY - glR * 0.45)}" stroke="#11151c" stroke-width="1.6"/>
      <path d="M ${f1(eyeLx - glR * 0.7)} ${f1(eyeY - glR * 0.35)} L ${f1(eyeLx + glR * 0.1)} ${f1(eyeY - glR * 0.35)} M ${f1(eyeRx - glR * 0.5)} ${f1(eyeY - glR * 0.35)} L ${f1(eyeRx + glR * 0.3)} ${f1(eyeY - glR * 0.35)}" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round" opacity="0.52"/>
    </g>`;
  } else if (feat.glasses !== 'none') {
    overlayMarkup += `<g fill="rgba(220,235,255,0.07)" stroke="#2a2d36" stroke-width="1.65">
      <rect x="${f1(eyeLx - glR * 1.1)}" y="${f1(eyeY - glR * 0.78)}" width="${f1(glR * 2.2)}" height="${f1(glR * 1.62)}" rx="3"/>
      <rect x="${f1(eyeRx - glR * 1.1)}" y="${f1(eyeY - glR * 0.78)}" width="${f1(glR * 2.2)}" height="${f1(glR * 1.62)}" rx="3"/>
      <line x1="${f1(eyeLx + glR * 1.1)}" y1="${eyeY - 1}" x2="${f1(eyeRx - glR * 1.1)}" y2="${eyeY - 1}"/>
    </g>`;
  }

  return { headPath: headD, defsMarkup, underFaceMarkup, faceMarkup, overlayMarkup };
}
