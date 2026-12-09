// Contour-hugging semi-realistic 2D anime clothing & drape solver.
// Computes tops, bottoms, skirts, dresses, sleeves, necklines, tension folds, and Back View seams
// directly from BodyGeometry landmarks so clothes follow bust, waist, hip, and shoulder form.

import type { ArtStyleRender } from '@lifesim/images';
import type { RigPalette } from '../pose-rig';
import { f1, lerpPt, P, sculptedLimbPath, type BodyGeometry, type Pt } from './anatomy-body';
import type { CharacterRamps } from './shading-palette';

const f2 = (n: number) => n.toFixed(2);

/** Garment torso/dress silhouette hugging shoulders, waist & hips with neckline cutout. */
export function buildTopClothingMarkup(
  g: BodyGeometry,
  pal: RigPalette,
  ramps: CharacterRamps,
  R: ArtStyleRender,
  topGradId: string,
  clipId: string,
): string {
  const tStyle = pal.topStyle ?? 'tee';
  const bStyle = pal.bottomStyle ?? 'jeans';
  const ink = ramps.top.line;
  const inkW = Math.max(0.42, 1.05 * R.line);
  const isBack = g.viewAngle === 'back';
  const tankPath = [
    `M ${f1(g.rig.neck.x - 4.4)} ${f1(g.rig.neck.y + 0.4)}`,
    `L ${f1(lerpPt(g.rig.neck, g.shL, 0.62).x)} ${f1(lerpPt(g.rig.neck, g.shL, 0.62).y + 0.8)}`,
    `Q ${f1(g.axL.x + 1.5)} ${f1(g.axL.y - 2)} ${P(g.axL)}`,
    `C ${f1(g.axL.x - 0.5)} ${f1((g.axL.y + g.wL.y) * 0.5)} ${f1(g.wL.x - 0.3)} ${f1(g.wL.y - 3)} ${P(g.wL)}`,
    `C ${f1(g.wL.x - 0.6)} ${f1(g.wL.y + 5)} ${f1(g.hpL.x - 1)} ${f1(g.hpL.y - 4)} ${P(g.hpL)}`,
    `Q ${f1(g.mh.x)} ${f1(g.mh.y + 3)} ${P(g.hpR)}`,
    `C ${f1(g.hpR.x + 1)} ${f1(g.hpR.y - 4)} ${f1(g.wR.x + 0.6)} ${f1(g.wR.y + 5)} ${P(g.wR)}`,
    `C ${f1(g.wR.x + 0.3)} ${f1(g.wR.y - 3)} ${f1(g.axR.x + 0.5)} ${f1((g.axR.y + g.wR.y) * 0.5)} ${P(g.axR)}`,
    `Q ${f1(g.axR.x - 1.5)} ${f1(g.axR.y - 2)} ${f1(lerpPt(g.rig.neck, g.shR, 0.62).x)} ${f1(lerpPt(g.rig.neck, g.shR, 0.62).y + 0.8)}`,
    `L ${f1(g.rig.neck.x + 4.4)} ${f1(g.rig.neck.y + 0.4)} Z`,
  ].join(' ');
  const garment = tStyle === 'dress' ? g.dressPath : tStyle === 'tank' ? tankPath : g.torsoPath;

  let out = `<path d="${garment}" fill="url(#${topGradId})" stroke="${ink}" stroke-width="${f2(inkW)}" stroke-linejoin="round"/>`;

  // Clipped form shading, tension folds & shoulder seams
  out += `<g clip-path="url(#${clipId})">`;
  if (R.shading > 0) {
    out += `<path d="M ${P(g.shR)} Q ${P(g.wR)} ${P(g.hpR)}${tStyle === 'dress' ? ` L ${f1(g.hpR.x + 8)} ${f1(g.hpR.y + 28)}` : ''}" fill="none" stroke="${ramps.top.shade}" stroke-width="${R.cel ? 6.5 : 8.5}" opacity="${f2(R.shading * (R.cel ? 0.52 : 0.38))}"/>`;
    // Under-bust / chest tension fold & oblique drape lines
    const fc = g.chestCenter;
    const span = g.chestSpan;
    if (!isBack) {
      out += `<path d="M ${f1(fc.x - span * 0.45)} ${f1(fc.y + 5.5)} Q ${f1(g.wL.x + 3.2)} ${f1((fc.y + g.mh.y) * 0.5 + 2.5)} ${f1(g.wL.x + 5)} ${f1(g.mh.y - 3)} M ${f1(fc.x + span * 0.48)} ${f1(fc.y + 6)} Q ${f1(g.wR.x - 4)} ${f1((fc.y + g.mh.y) * 0.5 + 3)} ${f1(g.wR.x - 5.5)} ${f1(g.mh.y - 2)}" fill="none" stroke="${ramps.top.deepShade}" stroke-width="0.78" stroke-linecap="round" opacity="${f2(0.16 + R.shading * 0.36)}"/>`;
      if (pal.chestStyle === 'developed' || pal.chestStyle === 'subtle') {
        const drop = pal.chestStyle === 'developed' ? 5.8 : 3.8;
        out += `<path d="M ${f1(fc.x - span * 0.75)} ${f1(fc.y + drop)} Q ${f1(fc.x)} ${f1(fc.y + drop + 2.2)} ${f1(fc.x + span * 0.75)} ${f1(fc.y + drop)}" fill="none" stroke="${ramps.top.deepShade}" stroke-width="1.15" opacity="${f2(R.shading * 0.36)}" stroke-linecap="round"/>`;
      }
      if ((tStyle === 'tank' || pal.dressState === 'basewear') && pal.physique) {
        const { definitionVisibility: defVis, regions, softness } = pal.physique;
        const pecStrength = Math.min(1, regions.pecMass * 0.45 + regions.pecDef * 0.65) * defVis;
        const absStrength = regions.absDef * defVis;
        if (pecStrength > 0.08) {
          out += `<path d="M ${f1(fc.x - span * 0.82)} ${f1(fc.y + 1.5)} Q ${f1(fc.x - span * 0.4)} ${f1(fc.y + 4.8)} ${f1(fc.x - 1.1)} ${f1(fc.y + 2.5)} M ${f1(fc.x + 1.1)} ${f1(fc.y + 2.5)} Q ${f1(fc.x + span * 0.4)} ${f1(fc.y + 4.8)} ${f1(fc.x + span * 0.82)} ${f1(fc.y + 1.5)}" fill="none" stroke="${ramps.top.deepShade}" stroke-width="${f2(0.9 + pecStrength * 0.65)}" opacity="${f2(Math.min(0.62, (0.16 + pecStrength * 0.46) * R.shading))}" stroke-linecap="round"/>`;
          out += `<path d="M ${f1(fc.x - span * 0.68)} ${f1(fc.y - 0.8)} Q ${f1(fc.x - span * 0.35)} ${f1(fc.y - 2)} ${f1(fc.x - 1.8)} ${f1(fc.y - 0.6)} M ${f1(fc.x + 1.8)} ${f1(fc.y - 0.6)} Q ${f1(fc.x + span * 0.35)} ${f1(fc.y - 2)} ${f1(fc.x + span * 0.68)} ${f1(fc.y - 0.8)}" fill="none" stroke="${ramps.top.highlight}" stroke-width="1.1" opacity="${f2(Math.min(0.38, pecStrength * 0.35))}" stroke-linecap="round"/>`;
        }
        if (absStrength > 0.08) {
          const topAb = lerpPt(fc, g.mh, 0.24);
          const botAb = lerpPt(fc, g.mh, 0.84);
          out += `<path d="M ${f1(topAb.x)} ${f1(topAb.y)} L ${f1(botAb.x)} ${f1(botAb.y)}" fill="none" stroke="${ramps.top.deepShade}" stroke-width="0.9" opacity="${f2(Math.min(0.55, absStrength * 0.55 * R.shading))}" stroke-linecap="round"/>`;
          if (absStrength > 0.2) {
            out += `<path d="M ${f1(g.wL.x + 2.4)} ${f1(g.wL.y - 1)} Q ${f1(g.mh.x - 4)} ${f1(g.mh.y + 0.5)} ${f1(g.mh.x - 2.2)} ${f1(g.mh.y + 4)} M ${f1(g.wR.x - 2.4)} ${f1(g.wR.y - 1)} Q ${f1(g.mh.x + 4)} ${f1(g.mh.y + 0.5)} ${f1(g.mh.x + 2.2)} ${f1(g.mh.y + 4)}" fill="none" stroke="${ramps.top.deepShade}" stroke-width="0.85" opacity="${f2(Math.min(0.52, absStrength * 0.48 * R.shading))}" stroke-linecap="round"/>`;
            // Subtle rectus pack segmentation highlights at lean high-definition levels
            for (const rowT of [0.36, 0.54, 0.72]) {
              const rp = lerpPt(fc, g.mh, rowT);
              out += `<path d="M ${f1(rp.x - 3.6)} ${f1(rp.y)} Q ${f1(rp.x - 1.8)} ${f1(rp.y + 0.8)} ${f1(rp.x - 0.7)} ${f1(rp.y)} M ${f1(rp.x + 0.7)} ${f1(rp.y)} Q ${f1(rp.x + 1.8)} ${f1(rp.y + 0.8)} ${f1(rp.x + 3.6)} ${f1(rp.y)}" fill="none" stroke="${ramps.top.deepShade}" stroke-width="0.7" opacity="${f2(Math.min(0.45, (absStrength - 0.16) * 0.55 * R.shading))}" stroke-linecap="round"/>`;
            }
          }
        } else if (softness > 0.42) {
          // Soft relaxed midsection curve when higher body fat
          out += `<path d="M ${f1(g.wL.x + 3)} ${f1(g.wL.y + 2)} Q ${f1(g.mh.x)} ${f1(g.mh.y + 3)} ${f1(g.wR.x - 3)} ${f1(g.wR.y + 2)}" fill="none" stroke="${ramps.top.highlight}" stroke-width="1.3" opacity="0.18" stroke-linecap="round"/>`;
        }
      }
    } else {
      // Back shoulder yoke, center seam & compression lat/trap contour
      out += `<path d="M ${f1(g.shL.x + 3)} ${f1(g.shL.y + 6)} Q ${f1(g.ms.x)} ${f1(g.ms.y + 8)} ${f1(g.shR.x - 3)} ${f1(g.shR.y + 6)} M ${f1(g.ms.x)} ${f1(g.ms.y + 8)} L ${f1(g.mh.x)} ${f1(g.mh.y - 2)}" fill="none" stroke="${ramps.top.deepShade}" stroke-width="0.7" opacity="0.48" stroke-linecap="round"/>`;
      if ((tStyle === 'tank' || pal.dressState === 'basewear') && pal.physique) {
        const backDef = pal.physique.definitionVisibility * (0.4 + pal.physique.regions.trapsLats * 0.6);
        if (backDef > 0.12) {
          out += `<path d="M ${f1(g.shL.x + 3.5)} ${f1(g.shL.y + 7)} Q ${f1(g.ms.x - 5.5)} ${f1(g.ms.y + 14)} ${f1(g.ms.x - 2.5)} ${f1(g.ms.y + 22)} M ${f1(g.shR.x - 3.5)} ${f1(g.shR.y + 7)} Q ${f1(g.ms.x + 5.5)} ${f1(g.ms.y + 14)} ${f1(g.ms.x + 2.5)} ${f1(g.ms.y + 22)}" fill="none" stroke="${ramps.top.deepShade}" stroke-width="${f2(0.8 + backDef * 0.6)}" opacity="${f2(Math.min(0.55, backDef * 0.5 * R.shading))}" stroke-linecap="round"/>`;
          out += `<path d="M ${f1(g.ms.x)} ${f1(g.ms.y + 6)} L ${f1(g.mh.x)} ${f1(g.mh.y - 4)}" fill="none" stroke="${ramps.top.deepShade}" stroke-width="1.15" opacity="${f2(Math.min(0.5, backDef * 0.45 * R.shading))}" stroke-linecap="round"/>`;
        }
      }
    }
  }
  if (R.rimLight > 0) {
    out += `<path d="M ${P(g.shL)} Q ${P(g.wL)} ${P(g.hpL)}" fill="none" stroke="${ramps.skin.rim}" stroke-width="1.1" opacity="${f2(R.rimLight * 0.42)}"/>`;
  }
  if (tStyle !== 'tank' && tStyle !== 'dress') {
    const sL = lerpPt(g.shL, g.ms, 0.36);
    const sR = lerpPt(g.shR, g.ms, 0.36);
    out += `<path d="M ${P(sL)} L ${f1(g.shL.x + 1.2)} ${f1(g.shL.y + 5.5)} M ${P(sR)} L ${f1(g.shR.x - 1.2)} ${f1(g.shR.y + 5.5)}" fill="none" stroke="${ramps.top.seam}" stroke-width="0.6" opacity="0.55"/>`;
  }
  out += `</g>`;

  // Hem
  if (tStyle !== 'dress') {
    const isKnit = tStyle === 'sweater' || tStyle === 'hoodie';
    out += `<path d="M ${f1(g.hpL.x + 1)} ${f1(g.hpL.y - 3)} Q ${f1(g.mh.x)} ${f1(g.mh.y + 2.5)} ${f1(g.hpR.x - 1)} ${f1(g.hpR.y - 3)}" fill="none" stroke="${ramps.top.seam}" stroke-width="${isKnit ? 2.4 : 1}"${isKnit ? ' stroke-dasharray="0.9 1"' : ''} opacity="0.78"/>`;
  }

  // Necklines, collars, plackets & Back View details
  const neckCol = g.rig.neck;
  const collarDrop = isBack ? 2.6 : tStyle === 'tank' ? 7.2 : tStyle === 'dress' ? 6.2 : 4.5;
  const collarW = tStyle === 'tank' ? 6 : 4.8;
  out += `<path d="M ${f1(neckCol.x - collarW)} ${f1(neckCol.y - 1.2)} Q ${f1(neckCol.x)} ${f1(neckCol.y + collarDrop)} ${f1(neckCol.x + collarW)} ${f1(neckCol.y - 1.2)} Z" fill="${isBack ? ramps.skin.midShade : ramps.skin.base}"/>`;
  out += `<path d="M ${f1(neckCol.x - collarW - 0.5)} ${f1(neckCol.y - 1)} Q ${f1(neckCol.x)} ${f1(neckCol.y + collarDrop + 0.8)} ${f1(neckCol.x + collarW + 0.5)} ${f1(neckCol.y - 1)}" fill="none" stroke="${ramps.topAccent.base}" stroke-width="${tStyle === 'sweater' ? 2.2 : 1.4}" stroke-linecap="round"/>`;

  if (tStyle === 'hoodie') {
    if (isBack) {
      // Draped hood resting over upper back
      out += `<path d="M ${f1(g.ms.x - 10.5)} ${f1(g.ms.y - 2)} C ${f1(g.ms.x - 12)} ${f1(g.ms.y + 11)} ${f1(g.ms.x + 12)} ${f1(g.ms.y + 11)} ${f1(g.ms.x + 10.5)} ${f1(g.ms.y - 2)} Q ${f1(g.ms.x)} ${f1(g.ms.y + 5)} ${f1(g.ms.x - 10.5)} ${f1(g.ms.y - 2)} Z" fill="${ramps.topAccent.base}" stroke="${ink}" stroke-width="${f2(inkW * 0.65)}"/>`;
    } else {
      out += `<path d="M ${f1(g.ms.x - 9.2)} ${f1(g.ms.y - 1.4)} Q ${f1(g.ms.x)} ${f1(g.ms.y + 9.5)} ${f1(g.ms.x + 9.2)} ${f1(g.ms.y - 1.4)}" fill="none" stroke="${ramps.topAccent.base}" stroke-width="3" stroke-linecap="round"/>`;
      out += `<path d="M ${f1(g.ms.x - 2.2)} ${f1(g.ms.y + 4.5)} L ${f1(g.ms.x - 2.6)} ${f1(g.ms.y + 13)} M ${f1(g.ms.x + 2.2)} ${f1(g.ms.y + 4.5)} L ${f1(g.ms.x + 2.6)} ${f1(g.ms.y + 13)}" stroke="#ece8e1" stroke-width="0.85" stroke-linecap="round"/>`;
      out += `<path d="M ${f1(g.mh.x - 8.5)} ${f1(g.mh.y - 2)} L ${f1(g.mh.x - 6)} ${f1(g.mh.y - 10)} L ${f1(g.mh.x + 6)} ${f1(g.mh.y - 10)} L ${f1(g.mh.x + 8.5)} ${f1(g.mh.y - 2)}" fill="${ramps.topAccent.base}" fill-opacity="0.45" stroke="${ramps.top.seam}" stroke-width="0.65"/>`;
    }
  } else if (tStyle === 'jacket' && !isBack) {
    out += `<polygon points="${f1(g.ms.x - 5)},${f1(g.ms.y - 0.8)} ${f1(g.ms.x + 5)},${f1(g.ms.y - 0.8)} ${f1(g.mh.x + 3.6)},${f1(g.mh.y + 2)} ${f1(g.mh.x - 3.6)},${f1(g.mh.y + 2)}" fill="#ece8e1" opacity="0.92"/>`;
    out += `<path d="M ${f1(g.ms.x - 5.4)} ${f1(g.ms.y - 0.8)} L ${f1(g.ms.x - 8.8)} ${f1(g.ms.y + 8.5)} L ${f1(g.ms.x - 4.6)} ${f1(g.ms.y + 12)} Z M ${f1(g.ms.x + 5.4)} ${f1(g.ms.y - 0.8)} L ${f1(g.ms.x + 8.8)} ${f1(g.ms.y + 8.5)} L ${f1(g.ms.x + 4.6)} ${f1(g.ms.y + 12)} Z" fill="${ramps.topAccent.base}" stroke="${ink}" stroke-width="${f2(inkW * 0.55)}"/>`;
  } else if (tStyle === 'button-up' && !isBack) {
    out += `<path d="M ${f1(g.ms.x - 5.8)} ${f1(g.ms.y - 1.2)} L ${f1(g.ms.x - 0.8)} ${f1(g.ms.y + 5.5)} L ${f1(g.ms.x - 3.8)} ${f1(g.ms.y + 7)} Z M ${f1(g.ms.x + 5.8)} ${f1(g.ms.y - 1.2)} L ${f1(g.ms.x + 0.8)} ${f1(g.ms.y + 5.5)} L ${f1(g.ms.x + 3.8)} ${f1(g.ms.y + 7)} Z" fill="${ramps.top.highlight}" stroke="${ramps.topAccent.base}" stroke-width="0.7"/>`;
    out += `<line x1="${f1(g.ms.x)}" y1="${f1(g.ms.y + 4.8)}" x2="${f1(g.mh.x)}" y2="${f1(g.mh.y)}" stroke="${ramps.topAccent.base}" stroke-width="1.1"/>`;
    for (const t of [0.3, 0.5, 0.7, 0.88]) {
      const bp = lerpPt(g.ms, g.mh, t);
      out += `<circle cx="${f1(bp.x + 1.3)}" cy="${f1(bp.y)}" r="0.7" fill="${ramps.top.highlight}"/>`;
    }
  } else if (tStyle === 'dress') {
    out += `<path d="M ${P(g.wL)} Q ${f1(g.mh.x)} ${f1((g.wL.y + g.wR.y) * 0.5 + 2.2)} ${P(g.wR)}" fill="none" stroke="${ramps.topAccent.base}" stroke-width="1.35"/>`;
    out += `<path d="M ${f1(g.mh.x - 6)} ${f1(g.mh.y + 7)} L ${f1(g.mh.x - 8)} ${f1(g.mh.y + 21)} M ${f1(g.mh.x + 1)} ${f1(g.mh.y + 9)} L ${f1(g.mh.x + 1)} ${f1(g.mh.y + 23)} M ${f1(g.mh.x + 7)} ${f1(g.mh.y + 7)} L ${f1(g.mh.x + 9)} ${f1(g.mh.y + 21)}" stroke="${ramps.top.deepShade}" stroke-width="0.8" stroke-linecap="round" opacity="${f2(0.2 + R.shading * 0.4)}"/>`;
  }

  // Skirt overlay
  if (bStyle === 'skirt' && tStyle !== 'dress' && pal.dressState !== 'basewear') {
    out += `<path d="${g.skirtPath}" fill="${ramps.bottom.base}" stroke="${ramps.bottom.line}" stroke-width="${f2(inkW)}" stroke-linejoin="round"/>`;
    out += `<path d="M ${f1(g.mh.x - 5.5)} ${f1(g.mh.y + 5.5)} L ${f1(g.mh.x - 7.5)} ${f1(g.mh.y + 17)} M ${f1(g.mh.x)} ${f1(g.mh.y + 6)} L ${f1(g.mh.x)} ${f1(g.mh.y + 18)} M ${f1(g.mh.x + 5.5)} ${f1(g.mh.y + 5.5)} L ${f1(g.mh.x + 7.5)} ${f1(g.mh.y + 17)}" stroke="${ramps.bottom.deepShade}" stroke-width="0.85" opacity="0.65" stroke-linecap="round"/>`;
  }

  // Context overlays (aprons, gi, tie)
  if (!isBack) {
    if (pal.outfitKind === 'kitchen') {
      out += `<polygon points="${f1(g.rig.rSh.x + 2)},${f1(g.rig.rSh.y + 8)} ${f1(g.rig.lSh.x - 2)},${f1(g.rig.lSh.y + 8)} ${f1(g.rig.lHip.x + 2)},${f1(g.rig.lHip.y + 13)} ${f1(g.rig.rHip.x - 2)},${f1(g.rig.rHip.y + 13)}" fill="#fef3c7" stroke="#d97706" stroke-width="0.85" opacity="0.92"/>`;
    } else if (pal.outfitKind === 'barista') {
      out += `<polygon points="${f1(g.rig.rSh.x + 1)},${f1(g.rig.rSh.y + 8)} ${f1(g.rig.lSh.x - 1)},${f1(g.rig.lSh.y + 8)} ${f1(g.rig.lHip.x + 2.5)},${f1(g.rig.lHip.y + 15)} ${f1(g.rig.rHip.x - 2.5)},${f1(g.rig.rHip.y + 15)}" fill="#451a03" stroke="#d97706" stroke-width="1" opacity="0.94"/>`;
    } else if (pal.outfitKind === 'dojo') {
      out += `<line x1="${f1(g.rig.rSh.x)}" y1="${f1(g.rig.rSh.y)}" x2="${f1(g.mh.x)}" y2="${f1(g.mh.y)}" stroke="#a39e93" stroke-width="1.9"/>`;
      out += `<line x1="${f1(g.rig.lSh.x)}" y1="${f1(g.rig.lSh.y)}" x2="${f1(g.mh.x)}" y2="${f1(g.mh.y)}" stroke="#a39e93" stroke-width="1.9"/>`;
    } else if (pal.outfitKind === 'work') {
      out += `<polygon points="${f1(g.rig.neck.x - 3.5)},${f1(g.rig.neck.y + 1)} ${f1(g.rig.neck.x + 3.5)},${f1(g.rig.neck.y + 1)} ${f1(g.rig.neck.x)},${f1(g.rig.neck.y + 14)}" fill="#38bdf8" opacity="0.88"/>`;
    }
  }

  // Waistband / belt
  if (tStyle !== 'dress') {
    out += `<line x1="${f1(g.hpL.x + 1)}" y1="${f1(g.hpL.y - 2)}" x2="${f1(g.hpR.x - 1)}" y2="${f1(g.hpR.y - 2)}" stroke="${pal.outfitKind === 'dojo' ? '#1e293b' : ramps.topAccent.base}" stroke-width="${pal.outfitKind === 'dojo' ? 4.5 : 2.6}" stroke-linecap="round"/>`;
  }
  return out;
}

/** Draw sleeve onto a projected arm segment (upper arm + optional forearm). */
export function buildSleeveMarkup(
  sh: Pt,
  el: Pt,
  wr: Pt,
  rUpper: number,
  rMid: number,
  rWrist: number,
  sleeveRatio: number,
  fill: string,
  shade: string,
  line: string,
  lineW: number,
): string {
  if (sleeveRatio <= 0) return '';
  const slEnd = lerpPt(sh, el, Math.min(1, sleeveRatio));
  let out = `<path d="${sculptedLimbPath(sh, slEnd, rUpper + 0.85, rMid + 0.7, 0.08, 0.05)}" fill="${fill}" stroke="${line}" stroke-width="${f2(lineW * 0.6)}"/>`;
  if (sleeveRatio > 0.7) {
    const foreEnd = lerpPt(el, wr, 0.72);
    out += `<path d="${sculptedLimbPath(el, foreEnd, rMid + 0.75, rWrist + 0.8, 0.06, 0.04)}" fill="${fill}" stroke="${line}" stroke-width="${f2(lineW * 0.6)}"/>`;
    const c1 = lerpPt(el, foreEnd, 1);
    const dx = foreEnd.x - el.x;
    const dy = foreEnd.y - el.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const rw = rWrist + 0.8;
    out += `<line x1="${f1(c1.x + nx * rw)}" y1="${f1(c1.y + ny * rw)}" x2="${f1(c1.x - nx * rw)}" y2="${f1(c1.y - ny * rw)}" stroke="${shade}" stroke-width="1.4" stroke-linecap="round"/>`;
  }
  return out;
}
