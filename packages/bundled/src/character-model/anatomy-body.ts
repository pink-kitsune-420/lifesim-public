// Continuous semi-realistic 2D anime body geometry (~7.2-head proportions).
// Builds unified neck -> trapezius -> deltoid -> ribcage -> waist -> hip -> thigh silhouettes,
// asymmetric muscular/soft limbs, hands, footwear, and Front / 3-4 / Back anatomical detail cues
// driven by CharacterVisualSpec + 14-zone ResolvedPhysique.

import type { ArtStyleRender } from '@lifesim/images';
import type { OpenPoseJointName, RigPalette, SkeletonPose } from '../pose-rig';
import type { ResolvedPhysique, RigViewAngle } from './physique-engine';
import type { CharacterRamps } from './shading-palette';

export interface Pt {
  x: number;
  y: number;
}

export interface Shape {
  d: string;
  fill?: string;
  stroke?: string;
  sw?: number;
  op?: number;
  cap?: 'round' | 'butt' | 'square';
  join?: 'round' | 'miter' | 'bevel';
  tf?: string;
}

export interface ProjectedJoints {
  nose: Pt;
  neck: Pt;
  rSh: Pt;
  rEl: Pt;
  rWr: Pt;
  lSh: Pt;
  lEl: Pt;
  lWr: Pt;
  rHip: Pt;
  rKn: Pt;
  rAn: Pt;
  lHip: Pt;
  lKn: Pt;
  lAn: Pt;
  pt: (k: OpenPoseJointName) => Pt;
}

export interface BodyGeometry {
  rig: ProjectedJoints;
  viewAngle: RigViewAngle;
  /** Subtle horizontal perspective bias (-1 facing viewer-left in 3/4, 0 front/back). */
  faceDir: number;
  headCenter: Pt;
  headR: number;
  neckR: number;
  chin: Pt;
  ms: Pt;
  mh: Pt;
  shL: Pt;
  shR: Pt;
  axL: Pt;
  axR: Pt;
  wL: Pt;
  wR: Pt;
  hpL: Pt;
  hpR: Pt;
  crotch: Pt;
  chestCenter: Pt;
  chestSpan: number;
  torsoPath: string;
  neckPath: string;
  skirtPath: string;
  dressPath: string;
  limbRadii: {
    armUpper: number;
    armMid: number;
    armWrist: number;
    thigh: number;
    knee: number;
    calf: number;
    ankle: number;
  };
  anchors: {
    chest: Pt;
    hips: Pt;
    torso: Pt;
    head: Pt;
  };
  floorY: number;
  shadowCx: number;
}

export const STAGE_W = 420;
export const STAGE_H = 220;
export const STAGE_BOX = 196;
export const STAGE_OY = 12;

export const f1 = (n: number) => n.toFixed(1);
export const P = (p: Pt) => `${f1(p.x)} ${f1(p.y)}`;
export const lerpPt = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const dist = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);

function isSidePose(p: SkeletonPose): boolean {
  return Math.abs(p.nose.x - p.neck.x) > 0.032 || Math.abs(p.rHip.y - p.rAnkle.y) < 0.16;
}

/** Project a normalized 0..1 OpenPose skeleton into the 420x220 stage with 7.2-head scaling and 3/4 turn. */
export function projectAnatomicalPose(
  p: SkeletonPose,
  ox: number,
  flipX: boolean,
  pal: RigPalette,
  viewAngle: RigViewAngle = 'three-quarter',
): BodyGeometry {
  const cx = ox + STAGE_BOX / 2;
  const cy = STAGE_OY + STAGE_BOX * 0.56;
  const groundY = STAGE_OY + STAGE_BOX * 0.92;
  const hScale = Math.max(0.82, Math.min(1.18, pal.heightScale ?? 1));
  const bScale = Math.max(0.76, Math.min(1.32, pal.buildScale ?? 1));
  const tLen = Math.max(0.84, Math.min(1.16, pal.torsoLenScale ?? 1));
  const lLen = Math.max(0.84, Math.min(1.16, pal.legLenScale ?? 1));
  const physique = pal.physique;
  const sidePose = isSidePose(p);

  // Subtle 3/4 turn on standing poses: character turns slightly toward viewer-left (-1) so key light hits near cheek/shoulder.
  const turnXScale = !sidePose && viewAngle === 'three-quarter' ? 0.92 : 1;
  const isBack = viewAngle === 'back';
  const mirrorBack = isBack && !sidePose ? !flipX : flipX;
  const hipY = STAGE_OY + ((p.rHip.y + p.lHip.y) / 2) * STAGE_BOX;

  const mapPt = (k: OpenPoseJointName): Pt => {
    const rawNormX = mirrorBack ? 1 - p[k].x : p[k].x;
    let rawX = ox + (0.5 + (rawNormX - 0.5) * turnXScale) * STAGE_BOX;
    let rawY = STAGE_OY + p[k].y * STAGE_BOX;

    if (!sidePose && viewAngle === 'three-quarter') {
      // Subtle contrapposto weight shift onto the near (viewer-left) leg
      if (k === 'nose') rawX -= 1.8;
      if (k === 'rShoulder' || k === 'rElbow' || k === 'rWrist') rawX += 1.4;
      if (k === 'lShoulder' || k === 'lElbow' || k === 'lWrist') rawX -= 1.2;
      if (k === 'lHip') rawX -= 0.8;
    }

    if (k === 'rHip' || k === 'lHip' || k === 'rKnee' || k === 'lKnee' || k === 'rAnkle' || k === 'lAnkle') {
      const legSpan = rawY - hipY;
      rawY = hipY + legSpan * lLen;
    } else {
      const legHipOffset = (STAGE_OY + p.rAnkle.y * STAGE_BOX - hipY) * (lLen - 1);
      rawY = hipY + (rawY - hipY) * tLen - legHipOffset * 0.55;
    }

    const bx = cx + (rawX - cx) * (0.55 + bScale * 0.45);
    const by = cy + (rawY - cy) * (0.65 + hScale * 0.35);
    return {
      x: bx,
      y: groundY + (by - groundY) * hScale,
    };
  };

  const rig: ProjectedJoints = {
    nose: mapPt('nose'),
    neck: mapPt('neck'),
    rSh: mapPt('rShoulder'),
    rEl: mapPt('rElbow'),
    rWr: mapPt('rWrist'),
    lSh: mapPt('lShoulder'),
    lEl: mapPt('lElbow'),
    lWr: mapPt('lWrist'),
    rHip: mapPt('rHip'),
    rKn: mapPt('rKnee'),
    rAn: mapPt('rAnkle'),
    lHip: mapPt('lHip'),
    lKn: mapPt('lKnee'),
    lAn: mapPt('lAnkle'),
    pt: mapPt,
  };

  // ~7.2-head adult proportions
  const headScale = pal.headScale ?? 1;
  const headR = 10.1 * (0.94 + bScale * 0.06) * headScale;
  const neckR = 2.85 * (0.88 + bScale * 0.12 + (physique?.regions.trapsLats ?? 0) * 0.16);
  const faceDir = isBack ? 0 : sidePose ? Math.sign(rig.nose.x - rig.neck.x) : viewAngle === 'three-quarter' ? -1 : 0;

  const shScale = pal.shoulderScale ?? 1;
  const hpScale = pal.hipScale ?? 1;
  const wScale = pal.waistScale ?? 1;
  const chScale = pal.chestScale ?? 1;
  const softness = physique?.softness ?? 0.36;
  const delts = physique?.regions.delts ?? 0;
  const traps = physique?.regions.trapsLats ?? 0;
  const glutes = physique?.regions.glutes ?? 0;
  const waistTaper = physique?.regions.waistTaper ?? 0;

  const ms = lerpPt(rig.rSh, rig.lSh, 0.5);
  const mh = lerpPt(rig.rHip, rig.lHip, 0.5);
  const rx = rig.lSh.x - rig.rSh.x;
  const ry = rig.lSh.y - rig.rSh.y;
  const rlen = Math.hypot(rx, ry) || 1;
  const ux = rx / rlen;
  const uy = ry / rlen;
  // Torso downward axis normal
  const dxAxis = mh.x - ms.x;
  const dyAxis = mh.y - ms.y;
  const alen = Math.hypot(dxAxis, dyAxis) || 1;
  const vx = dxAxis / alen;
  const vy = dyAxis / alen;

  const nearBoost = viewAngle === 'three-quarter' && !sidePose ? 1.05 : 1;
  const farTrim = viewAngle === 'three-quarter' && !sidePose ? 0.91 : 1;
  const rShOut = (3.1 * shScale * bScale + delts * 2.6) * nearBoost;
  const lShOut = (3.1 * shScale * bScale + delts * 2.6) * farTrim;
  const rHpOut = (3.2 * hpScale * bScale + softness * 1.8 + glutes * 2.1) * nearBoost;
  const lHpOut = (3.2 * hpScale * bScale + softness * 1.8 + glutes * 2.1) * farTrim;

  const shL = { x: rig.rSh.x - ux * rShOut, y: rig.rSh.y - uy * rShOut - 0.8 };
  const shR = { x: rig.lSh.x + ux * lShOut, y: rig.lSh.y + uy * lShOut - 0.8 };
  const axL = { x: rig.rSh.x - ux * (rShOut * 0.36) + vx * 6.8, y: rig.rSh.y - uy * (rShOut * 0.36) + vy * 6.8 };
  const axR = { x: rig.lSh.x + ux * (lShOut * 0.36) + vx * 6.8, y: rig.lSh.y + uy * (lShOut * 0.36) + vy * 6.8 };
  const hpL = { x: rig.rHip.x - ux * rHpOut, y: rig.rHip.y - uy * rHpOut + 2.2 };
  const hpR = { x: rig.lHip.x + ux * lHpOut, y: rig.lHip.y + uy * lHpOut + 2.2 };

  const halfSh = dist(shL, shR) / 2;
  const halfHp = dist(hpL, hpR) / 2;
  const waistBase = lerpPt(ms, mh, 0.56);
  const waistFactor = pal.dressState === 'basewear' ? 0.68 : 0.75;
  const waistHalf = Math.max(
    5.4,
    (halfSh * 0.42 + halfHp * 0.58) * waistFactor * wScale * (0.88 + bScale * 0.1 + softness * 0.1 - waistTaper * 0.08),
  );
  const wL = { x: waistBase.x - ux * waistHalf * nearBoost, y: waistBase.y - uy * waistHalf * nearBoost };
  const wR = { x: waistBase.x + ux * waistHalf * farTrim, y: waistBase.y + uy * waistHalf * farTrim };

  // Neck-to-shoulder trapezius points
  const neckPtL = { x: rig.neck.x - ux * neckR, y: rig.neck.y - uy * neckR };
  const neckPtR = { x: rig.neck.x + ux * neckR, y: rig.neck.y + uy * neckR };
  const trapLift = traps * 2.2;
  const trapL = { x: lerpPt(neckPtL, shL, 0.44).x, y: lerpPt(neckPtL, shL, 0.44).y - trapLift };
  const trapR = { x: lerpPt(neckPtR, shR, 0.44).x, y: lerpPt(neckPtR, shR, 0.44).y - trapLift };
  const latExtra = traps * 2.8;
  const ribL = { x: lerpPt(axL, wL, 0.32).x - ux * latExtra, y: lerpPt(axL, wL, 0.32).y };
  const ribR = { x: lerpPt(axR, wR, 0.32).x + ux * latExtra, y: lerpPt(axR, wR, 0.32).y };
  const crotch = { x: mh.x + vx * 5.2, y: mh.y + vy * 5.2 };

  // Continuous sculpted torso-collar contour (smooth deltoid caps, ribcage, natural waist, iliac hip sweep)
  const torsoPath = [
    `M ${P(neckPtL)}`,
    `Q ${P(trapL)} ${P(shL)}`,
    `C ${f1(shL.x - ux * 1.5)} ${f1(shL.y + vy * 3.2)} ${f1(axL.x - ux * 1.4)} ${f1(axL.y - vy * 1.2)} ${P(axL)}`,
    `C ${P(ribL)} ${f1(wL.x - ux * 0.4)} ${f1(wL.y - vy * 4)} ${P(wL)}`,
    `C ${f1(wL.x - ux * 0.8)} ${f1(wL.y + vy * 5.5)} ${f1(hpL.x - ux * 1.4)} ${f1(hpL.y - vy * 5)} ${P(hpL)}`,
    `Q ${f1(hpL.x + ux * 2.5)} ${f1(crotch.y + 0.5)} ${P(crotch)}`,
    `Q ${f1(hpR.x - ux * 2.5)} ${f1(crotch.y + 0.5)} ${P(hpR)}`,
    `C ${f1(hpR.x + ux * 1.4)} ${f1(hpR.y - vy * 5)} ${f1(wR.x + ux * 0.8)} ${f1(wR.y + vy * 5.5)} ${P(wR)}`,
    `C ${f1(wR.x + ux * 0.4)} ${f1(wR.y - vy * 4)} ${P(ribR)} ${P(axR)}`,
    `C ${f1(axR.x + ux * 1.4)} ${f1(axR.y - vy * 1.2)} ${f1(shR.x + ux * 1.5)} ${f1(shR.y + vy * 3.2)} ${P(shR)}`,
    `Q ${P(trapR)} ${P(neckPtR)}`,
    `Q ${f1(rig.neck.x)} ${f1(rig.neck.y + 1.8)} ${P(neckPtL)} Z`,
  ].join(' ');

  const headCenter = { x: rig.nose.x, y: rig.nose.y - headR * 0.08 };
  const chin = { x: headCenter.x + faceDir * 1.1, y: headCenter.y + headR * 0.96 };
  const neckPath = [
    `M ${P(neckPtL)}`,
    `C ${f1(neckPtL.x + ux * 0.3)} ${f1((neckPtL.y + chin.y) * 0.5)} ${f1(chin.x - neckR * 0.9)} ${f1(chin.y - 1)} ${f1(chin.x - neckR * 0.85)} ${f1(chin.y - 4)}`,
    `L ${f1(chin.x + neckR * 0.85)} ${f1(chin.y - 4)}`,
    `C ${f1(chin.x + neckR * 0.9)} ${f1(chin.y - 1)} ${f1(neckPtR.x - ux * 0.3)} ${f1((neckPtR.y + chin.y) * 0.5)} ${P(neckPtR)}`,
    `Q ${f1(rig.neck.x)} ${f1(rig.neck.y + 2.4)} ${P(neckPtL)} Z`,
  ].join(' ');

  const chestCenter = lerpPt(ms, mh, 0.3);
  const chestSpan = Math.max(6.8, halfSh * 0.58 * chScale);

  // Limb radii modulated by build, arm/thigh sliders, body fat softness & 14-zone hypertrophy
  const aScale = pal.armScale ?? 1;
  const tScale = pal.thighScale ?? 1;
  const armHypertrophy = 1 + (physique?.regions.biceps ?? 0) * 0.36 + (physique?.regions.triceps ?? 0) * 0.26 + delts * 0.14 + softness * 0.1;
  const foreHypertrophy = 1 + (physique?.regions.forearms ?? 0) * 0.28 + softness * 0.06;
  const thighHypertrophy = 1 + (physique?.regions.quads ?? 0) * 0.34 + (physique?.regions.hamstrings ?? 0) * 0.2 + softness * 0.14;
  const calfHypertrophy = 1 + (physique?.regions.calves ?? 0) * 0.34 + softness * 0.08;

  const armUpper = 4.05 * bScale * aScale * armHypertrophy;
  const armMid = 3.2 * bScale * aScale * foreHypertrophy;
  const armWrist = 2.25 * bScale * (0.72 + aScale * 0.28);
  const thigh = 6.15 * bScale * tScale * ((hpScale - 1) * 0.35 + 1) * thighHypertrophy;
  const knee = 3.95 * bScale * (0.68 + tScale * 0.32);
  const calf = 4.45 * bScale * (0.72 + tScale * 0.28) * calfHypertrophy;
  const ankle = 2.55 * bScale;

  const legDrop = dist(rig.rHip, rig.rKn) * 0.72;
  const hipHalfOuter = Math.max(Math.abs(rig.rHip.x - hpL.x), thigh * 1.14 + 1.2);
  const skirtTopL = { x: rig.rHip.x - ux * hipHalfOuter, y: hpL.y - 3.6 };
  const skirtTopR = { x: rig.lHip.x + ux * hipHalfOuter, y: hpR.y - 3.6 };
  const skirtBottomL = { x: skirtTopL.x - ux * 6.2, y: hpL.y + legDrop };
  const skirtBottomR = { x: skirtTopR.x + ux * 6.2, y: hpR.y + legDrop };
  const skirtPath = `M ${P(skirtTopL)} C ${f1(skirtTopL.x - ux * 2.2)} ${f1(skirtTopL.y + legDrop * 0.45)} ${f1(skirtBottomL.x - ux * 1.2)} ${f1(skirtBottomL.y - 3)} ${P(skirtBottomL)} Q ${f1(mh.x)} ${f1((skirtBottomL.y + skirtBottomR.y) / 2 + 3.5)} ${P(skirtBottomR)} C ${f1(skirtBottomR.x + ux * 1.2)} ${f1(skirtBottomR.y - 3)} ${f1(skirtTopR.x + ux * 2.2)} ${f1(skirtTopR.y + legDrop * 0.45)} ${P(skirtTopR)} Z`;
  const dressBottomL = { x: wL.x - ux * 9.2, y: skirtBottomL.y + 10 };
  const dressBottomR = { x: wR.x + ux * 9.2, y: skirtBottomR.y + 10 };
  const dressPath = [
    `M ${P(neckPtL)} Q ${P(trapL)} ${P(shL)} Q ${P(axL)} ${P(wL)}`,
    `C ${f1(wL.x - ux * 3)} ${f1(wL.y + 14)} ${f1(dressBottomL.x - ux * 2)} ${f1(dressBottomL.y - 8)} ${P(dressBottomL)}`,
    `Q ${f1(mh.x)} ${f1((dressBottomL.y + dressBottomR.y) / 2 + 5)} ${P(dressBottomR)}`,
    `C ${f1(dressBottomR.x + ux * 2)} ${f1(dressBottomR.y - 8)} ${f1(wR.x + ux * 3)} ${f1(wR.y + 14)} ${P(wR)}`,
    `Q ${P(axR)} ${P(shR)} Q ${P(trapR)} ${P(neckPtR)} Z`,
  ].join(' ');

  const shadowCx = (rig.rAn.x + rig.lAn.x + rig.rHip.x + rig.lHip.x) / 4;
  const floorY = Math.min(STAGE_H - 12, Math.max(rig.rAn.y, rig.lAn.y) + 5.5);

  return {
    rig,
    viewAngle,
    faceDir,
    headCenter,
    headR,
    neckR,
    chin,
    ms,
    mh,
    shL,
    shR,
    axL,
    axR,
    wL,
    wR,
    hpL,
    hpR,
    crotch,
    chestCenter,
    chestSpan,
    torsoPath,
    neckPath,
    skirtPath,
    dressPath,
    limbRadii: { armUpper, armMid, armWrist, thigh, knee, calf, ankle },
    anchors: {
      chest: chestCenter,
      hips: mh,
      torso: { x: (ms.x + mh.x) / 2, y: (ms.y + mh.y) / 2 },
      head: rig.nose,
    },
    floorY,
    shadowCx,
  };
}

/** Asymmetric sculpted limb path: outer muscle belly swells higher on one side for human silhouette. */
export function sculptedLimbPath(a: Pt, b: Pt, r1: number, r2: number, outerSwell = 0.16, innerSwell = 0.08, peakT = 0.34): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1.2) {
    return `M ${f1(a.x - r1)} ${f1(a.y)} A ${f1(r1)} ${f1(r1)} 0 1 0 ${f1(a.x + r1)} ${f1(a.y)} A ${f1(r1)} ${f1(r1)} 0 1 0 ${f1(a.x - r1)} ${f1(a.y)} Z`;
  }
  const nx = -dy / len;
  const ny = dx / len;
  const at = (t: number, side: number, swell: number): Pt => {
    const r = (r1 + (r2 - r1) * t) * (1 + swell);
    return { x: a.x + dx * t + nx * r * side, y: a.y + dy * t + ny * r * side };
  };
  const p0 = at(0, 1, 0);
  const c1 = at(peakT * 0.85, 1, outerSwell * 1.45);
  const c2 = at(Math.min(0.88, peakT + 0.38), 1, outerSwell * 0.28);
  const p1 = at(1, 1, 0);
  const q0 = at(1, -1, 0);
  const d1 = at(0.7, -1, innerSwell * 0.45);
  const d2 = at(0.28, -1, innerSwell * 1.15);
  const q1 = at(0, -1, 0);
  return `M ${P(p0)} C ${P(c1)} ${P(c2)} ${P(p1)} A ${f1(r2)} ${f1(r2)} 0 0 0 ${P(q0)} C ${P(d1)} ${P(d2)} ${P(q1)} A ${f1(r1)} ${f1(r1)} 0 0 0 ${P(p0)} Z`;
}

/**
 * Continuous 2-segment sculpted limb outline (a -> b -> c) with smooth joint flow at b
 * so elbows and knees show natural anatomical taper without horizontal capsule seams.
 */
export function sculptedContinuousLimbPath(
  a: Pt,
  b: Pt,
  c: Pt,
  rA: number,
  rB: number,
  rC: number,
  upperOuterSwell = 0.16,
  lowerOuterSwell = 0.2,
  innerSwell = 0.08,
): string {
  const dx1 = b.x - a.x;
  const dy1 = b.y - a.y;
  const len1 = Math.hypot(dx1, dy1);
  const dx2 = c.x - b.x;
  const dy2 = c.y - b.y;
  const len2 = Math.hypot(dx2, dy2);
  if (len1 < 1.2 || len2 < 1.2) {
    return sculptedLimbPath(a, c, rA, rC, upperOuterSwell, innerSwell);
  }
  const nx1 = -dy1 / len1;
  const ny1 = dx1 / len1;
  const nx2 = -dy2 / len2;
  const ny2 = dx2 / len2;
  let bx = nx1 + nx2;
  let by = ny1 + ny2;
  const blen = Math.hypot(bx, by);
  if (blen < 0.05) {
    bx = nx1;
    by = ny1;
  } else {
    bx /= blen;
    by /= blen;
  }

  const at1 = (t: number, side: number, swell: number): Pt => {
    const r = (rA + (rB - rA) * t) * (1 + swell);
    return { x: a.x + dx1 * t + nx1 * r * side, y: a.y + dy1 * t + ny1 * r * side };
  };
  const at2 = (t: number, side: number, swell: number): Pt => {
    const r = (rB + (rC - rB) * t) * (1 + swell);
    return { x: b.x + dx2 * t + nx2 * r * side, y: b.y + dy2 * t + ny2 * r * side };
  };

  const pA: Pt = { x: a.x + nx1 * rA, y: a.y + ny1 * rA };
  const pB: Pt = { x: b.x + bx * rB, y: b.y + by * rB };
  const pC: Pt = { x: c.x + nx2 * rC, y: c.y + ny2 * rC };
  const qC: Pt = { x: c.x - nx2 * rC, y: c.y - ny2 * rC };
  const qB: Pt = { x: b.x - bx * rB, y: b.y - by * rB };
  const qA: Pt = { x: a.x - nx1 * rA, y: a.y - ny1 * rA };

  // Side +1 down a -> b -> c
  const u1 = at1(0.32, 1, upperOuterSwell * 1.4);
  const u2 = at1(0.74, 1, upperOuterSwell * 0.25);
  const l1 = at2(0.28, 1, lowerOuterSwell * 1.35);
  const l2 = at2(0.74, 1, lowerOuterSwell * 0.22);

  // Side -1 back c -> b -> a
  const lBack1 = at2(0.72, -1, innerSwell * 0.45);
  const lBack2 = at2(0.26, -1, innerSwell * 1.15);
  const uBack1 = at1(0.74, -1, innerSwell * 0.4);
  const uBack2 = at1(0.28, -1, innerSwell * 1.1);

  return [
    `M ${P(pA)}`,
    `C ${P(u1)} ${P(u2)} ${P(pB)}`,
    `C ${P(l1)} ${P(l2)} ${P(pC)}`,
    `A ${f1(rC)} ${f1(rC)} 0 0 0 ${P(qC)}`,
    `C ${P(lBack1)} ${P(lBack2)} ${P(qB)}`,
    `C ${P(uBack1)} ${P(uBack2)} ${P(qA)}`,
    `A ${f1(rA)} ${f1(rA)} 0 0 0 ${P(pA)} Z`,
  ].join(' ');
}

/** Subtle muscle contour cue (deltoid/bicep/quad/calf sweep) gated by hypertrophy * definitionVisibility. */
export function limbMuscleDetailShapes(a: Pt, b: Pt, r1: number, r2: number, strength: number, ramps: CharacterRamps, R: ArtStyleRender): Shape[] {
  if (strength < 0.12 || R.shading <= 0) return [];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 4) return [];
  const nx = -dy / len;
  const ny = dx / len;
  const p = (t: number, offsetNorm: number): Pt => {
    const r = (r1 + (r2 - r1) * t) * offsetNorm;
    return { x: a.x + dx * t + nx * r, y: a.y + dy * t + ny * r };
  };
  const op = Math.min(0.45, strength * 0.48 * R.shading);
  return [
    {
      d: `M ${P(p(0.18, 0.34))} Q ${P(p(0.42, 0.56))} ${P(p(0.68, 0.24))}`,
      stroke: ramps.skin.ao,
      sw: 0.75,
      op,
      cap: 'round',
    },
    {
      d: `M ${P(p(0.22, -0.38))} Q ${P(p(0.42, -0.52))} ${P(p(0.62, -0.28))}`,
      stroke: ramps.skin.highlight,
      sw: 0.8,
      op: op * 0.72,
      cap: 'round',
    },
  ];
}

/** Form shadow + subsurface terminator + rim highlight strips along a contoured limb. */
export function limbShadingShapes(
  a: Pt,
  b: Pt,
  r1: number,
  r2: number,
  R: ArtStyleRender,
  subsurfaceCol: string,
  coreCol: string,
  rimCol: string,
): Shape[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 2.5) return [];
  const nx = -dy / len;
  const ny = dx / len;
  const s = nx * 0.8 + ny * 0.6 >= 0 ? 1 : -1;
  const ptAt = (t: number, inset: number): Pt => {
    const r = (r1 + (r2 - r1) * t) * inset;
    return { x: a.x + dx * t + nx * r * s, y: a.y + dy * t + ny * r * s };
  };
  const rAvg = (r1 + r2) / 2;
  const out: Shape[] = [];

  if (R.shading > 0) {
    // Subsurface terminator band along outer shadow margin (gentle, never a thick center stripe)
    out.push({
      d: `M ${P(ptAt(0.14, 0.56))} Q ${P(ptAt(0.5, 0.62))} ${P(ptAt(0.86, 0.56))}`,
      stroke: subsurfaceCol,
      sw: rAvg * (R.cel ? 0.52 : 0.44),
      op: R.shading * (R.cel ? 0.34 : 0.22),
      cap: 'round',
    });
    // Cool ambient shadow core hugged tight to shadow edge
    out.push({
      d: `M ${P(ptAt(0.16, 0.76))} Q ${P(ptAt(0.5, 0.8))} ${P(ptAt(0.84, 0.76))}`,
      stroke: coreCol,
      sw: rAvg * (R.cel ? 0.34 : 0.28),
      op: R.shading * (R.cel ? 0.38 : 0.24),
      cap: 'round',
    });
  }
  if (R.rimLight > 0) {
    // Rim highlight on the key-lit edge (opposite shadow side)
    const litS = -s;
    const litAt = (t: number): Pt => {
      const r = (r1 + (r2 - r1) * t) * 0.84;
      return { x: a.x + dx * t + nx * r * litS, y: a.y + dy * t + ny * r * litS };
    };
    out.push({
      d: `M ${P(litAt(0.16))} Q ${P(litAt(0.5))} ${P(litAt(0.84))}`,
      stroke: rimCol,
      sw: 0.75,
      op: R.rimLight * 0.52,
      cap: 'round',
    });
  }
  return out;
}

/** Delicate semi-realistic anime hand with tapered fingers and thumb. */
export function animeHandShapes(wr: Pt, el: Pt, size: number, dir: number, fill: string, shade: string, line: string): Shape[] {
  const ang = (Math.atan2(wr.y - el.y, wr.x - el.x) * 180) / Math.PI;
  const s = size;
  const tf = `translate(${f1(wr.x)} ${f1(wr.y)}) rotate(${f1(ang)}) scale(1 ${dir})`;
  return [
    {
      d: `M ${f1(-0.15 * s)} ${f1(-0.62 * s)} C ${f1(0.75 * s)} ${f1(-0.88 * s)} ${f1(1.65 * s)} ${f1(-0.78 * s)} ${f1(2.2 * s)} ${f1(-0.28 * s)} C ${f1(2.55 * s)} ${f1(0.05 * s)} ${f1(2.15 * s)} ${f1(0.55 * s)} ${f1(1.48 * s)} ${f1(0.6 * s)} L ${f1(0.95 * s)} ${f1(0.65 * s)} C ${f1(1.18 * s)} ${f1(1.15 * s)} ${f1(0.78 * s)} ${f1(1.42 * s)} ${f1(0.32 * s)} ${f1(1.06 * s)} C ${f1(0.1 * s)} ${f1(0.85 * s)} ${f1(-0.15 * s)} ${f1(0.68 * s)} ${f1(-0.15 * s)} ${f1(0.62 * s)} Z`,
      fill,
      stroke: line,
      sw: 0.52,
      join: 'round',
      tf,
    },
    {
      d: `M ${f1(1.38 * s)} ${f1(-0.46 * s)} L ${f1(1.98 * s)} ${f1(-0.12 * s)} M ${f1(1.26 * s)} ${f1(-0.08 * s)} L ${f1(1.88 * s)} ${f1(0.22 * s)}`,
      stroke: shade,
      sw: 0.36,
      op: 0.55,
      cap: 'round',
      tf,
    },
  ];
}

/** Grounded shoe / barefoot shapes aligned to viewAngle. */
export function animeFootShapes(
  an: Pt,
  style: string,
  dir: number,
  shoeBase: string,
  shoeShade: string,
  skinBase: string,
  barefoot: boolean,
  line: string,
  viewAngle: RigViewAngle,
): Shape[] {
  const xScale = viewAngle === 'back' ? -dir * 0.72 : viewAngle === 'front' ? dir * 0.85 : dir;
  const tf = `translate(${f1(an.x)} ${f1(an.y)}) scale(${f1(xScale)} 1)`;
  if (barefoot) {
    return [
      {
        d: 'M -3.1 -1.8 C -1.8 -3 2.2 -1.9 5.4 0.5 C 8 1.5 9.2 2.4 8.9 3.6 C 8.5 4.4 6.6 4.4 5 4.2 L -2.6 4.2 C -4.1 4.2 -4.4 2.4 -4 0.4 Z',
        fill: skinBase,
        stroke: line,
        sw: 0.5,
        tf,
      },
      { d: 'M 6.8 2.2 L 7 3.8 M 8 2.6 L 8.1 3.8', stroke: line, sw: 0.36, op: 0.48, tf },
    ];
  }
  if (style === 'boots') {
    return [
      {
        d: 'M -4.4 -6.8 L 3.2 -6.8 C 3.8 -2.8 5.5 -1.4 9 -0.2 C 11.2 0.6 11.4 2.6 10.9 4 L 10.4 5.2 L -4.6 5.2 C -5.4 2.8 -5.2 -2 -4.4 -6.8 Z',
        fill: shoeBase,
        stroke: line,
        sw: 0.68,
        tf,
      },
      { d: 'M -4.6 4 L 10.8 4', stroke: shoeShade, sw: 1.8, op: 0.9, tf },
    ];
  }
  if (style === 'sandals') {
    return [
      { d: 'M -4 4 L 9.8 4 C 10.7 4 10.7 5.3 9.8 5.3 L -4 5.3 C -4.9 5.3 -4.9 4 -4 4 Z', fill: shoeBase, stroke: line, sw: 0.48, tf },
      {
        d: 'M -3 -1.6 C -1.4 -2.8 2.4 -1.6 5.2 0.6 C 7.6 1.5 9 2.3 8.8 3.4 L -2.8 3.8 C -4 3.4 -4 0.8 -3 -1.6 Z',
        fill: skinBase,
        stroke: line,
        sw: 0.46,
        tf,
      },
      { d: 'M 1.8 -0.6 L 4.2 3.6 M -2.4 0.6 L 1.2 1', stroke: shoeBase, sw: 1.25, cap: 'round', tf },
    ];
  }
  if (style === 'loafers' || style === 'flats') {
    return [
      {
        d: 'M -4.1 -1.4 C -2.2 -2.8 2.2 -2.2 5.4 -0.4 C 8.8 0.5 10.4 1.8 10.1 3.3 C 9.8 4.4 8.5 4.5 7.2 4.5 L -3.4 4.5 C -4.8 4.5 -5.1 1.2 -4.1 -1.4 Z',
        fill: shoeBase,
        stroke: line,
        sw: 0.62,
        tf,
      },
      { d: 'M 2.4 -1.2 C 3.8 0 5.2 0.4 6.5 0.4', stroke: shoeShade, sw: 0.65, op: 0.72, cap: 'round', tf },
    ];
  }
  return [
    {
      d: 'M -4.3 -2.4 C -4.1 -4.8 0.4 -5 2.5 -3.1 C 5.4 -2 9.5 -1.2 10.6 1.4 C 11.1 3.2 10 4.7 8.4 4.7 L -3.4 4.7 C -5 4.7 -5.2 2.8 -4.8 0.6 Z',
      fill: shoeBase,
      stroke: line,
      sw: 0.65,
      tf,
    },
    { d: 'M -4.8 3.3 L 10.8 3.3', stroke: '#f4f1ea', sw: 1.4, op: 0.88, tf },
    { d: 'M 1.4 -2.8 L 3.1 -1.2 M 3.3 -2.2 L 4.8 -0.8', stroke: shoeShade, sw: 0.52, op: 0.78, cap: 'round', tf },
  ];
}

/** Anatomical torso & 14-zone muscle/bone shading cues for Front, 3/4, and Back views. */
export function torsoAnatomyDetailShapes(
  g: BodyGeometry,
  pal: RigPalette,
  ramps: CharacterRamps,
  R: ArtStyleRender,
  showSkinChest: boolean,
): Shape[] {
  const phys = pal.physique;
  const defVis = phys?.definitionVisibility ?? 0.25;
  const regions = phys?.regions;
  const sh = R.shading;
  const out: Shape[] = [];

  if (g.viewAngle === 'back') {
    // Nape shadow, trapezius ridge, scapulae, spinal furrow, lumbar dimples & glute separation
    const midTop = lerpPt(g.ms, g.mh, 0.16);
    const midLow = lerpPt(g.ms, g.mh, 0.84);
    const spineMid = lerpPt(g.ms, g.mh, 0.56);
    out.push({
      d: `M ${P(midTop)} Q ${f1(spineMid.x + 0.5)} ${P(spineMid).split(' ')[1]} ${P(midLow)}`,
      stroke: ramps.skin.ao,
      sw: 0.85 + (regions?.lowerBackDef ?? 0) * 0.45,
      op: (0.16 + defVis * 0.34) * sh,
      cap: 'round',
    });
    // Scapulae & posterior delts
    const scOp = (0.12 + (regions?.trapsLats ?? 0) * 0.28 + defVis * 0.18) * sh;
    out.push({
      d: `M ${f1(g.shL.x + 4)} ${f1(g.shL.y + 8)} Q ${f1(g.ms.x - 6)} ${f1(g.ms.y + 15)} ${f1(g.ms.x - 3)} ${f1(g.ms.y + 22)} M ${f1(g.shR.x - 4)} ${f1(g.shR.y + 8)} Q ${f1(g.ms.x + 6)} ${f1(g.ms.y + 15)} ${f1(g.ms.x + 3)} ${f1(g.ms.y + 22)}`,
      stroke: ramps.skin.subsurface,
      sw: 0.9,
      op: scOp,
      cap: 'round',
    });
    if (showSkinChest) {
      // Sculpted glute cleft & lower glute contour on basewear/uncensored back view
      const gOp = (0.2 + (regions?.glutes ?? 0) * 0.28) * sh;
      out.push({
        d: `M ${f1(g.mh.x)} ${f1(g.mh.y - 2)} L ${f1(g.mh.x)} ${f1(g.crotch.y - 1)} M ${f1(g.hpL.x + 3)} ${f1(g.crotch.y - 2)} Q ${f1(g.mh.x - 6)} ${f1(g.crotch.y + 2)} ${f1(g.mh.x - 1)} ${f1(g.crotch.y - 1)} M ${f1(g.hpR.x - 3)} ${f1(g.crotch.y - 2)} Q ${f1(g.mh.x + 6)} ${f1(g.crotch.y + 2)} ${f1(g.mh.x + 1)} ${f1(g.crotch.y - 1)}`,
        stroke: ramps.skin.ao,
        sw: 0.85,
        op: gOp,
        cap: 'round',
      });
    }
    return out;
  }

  // Front & 3/4 views: clavicles, sternal notch, pec/bust forms, linea alba & obliques
  const axisShift = g.faceDir * 1.4;
  const clavY = g.rig.neck.y + 3.8;
  out.push({
    d: `M ${f1(g.rig.neck.x - 1.8 + axisShift)} ${f1(clavY + 1.1)} Q ${f1((g.rig.neck.x + g.shL.x) * 0.5)} ${f1(clavY - 0.6)} ${f1(g.shL.x + 3.5)} ${f1(g.shL.y + 3.2)} M ${f1(g.rig.neck.x + 1.8 + axisShift)} ${f1(clavY + 1.1)} Q ${f1((g.rig.neck.x + g.shR.x) * 0.5)} ${f1(clavY - 0.6)} ${f1(g.shR.x - 3.5)} ${f1(g.shR.y + 3.2)}`,
    stroke: ramps.skin.ao,
    sw: 0.85,
    op: (0.2 + defVis * 0.25) * sh,
    cap: 'round',
  });

  if (showSkinChest) {
    const chest = pal.chestStyle ?? 'flat';
    const cc = { x: g.chestCenter.x + axisShift * 0.7, y: g.chestCenter.y };
    const span = g.chestSpan;
    const pecMass = regions?.pecMass ?? 0;

    if (chest === 'developed' || chest === 'subtle') {
      const drop = chest === 'developed' ? 6.2 + (pal.chestScale ?? 1) * 1.2 : 4.2;
      const fillOp = chest === 'developed' ? 0.34 : 0.22;
      // Shaded lower bust curves + warm subsurface form + subtle upper highlight
      out.push({
        d: `M ${f1(cc.x - span * 0.92)} ${f1(cc.y)} C ${f1(cc.x - span * 0.96)} ${f1(cc.y + drop)} ${f1(cc.x - span * 0.14)} ${f1(cc.y + drop)} ${f1(cc.x - 1.1)} ${f1(cc.y + 1.4)}`,
        fill: ramps.skin.subsurface,
        op: fillOp * sh,
        stroke: ramps.skin.line,
        sw: 0.58 * R.line,
      });
      out.push({
        d: `M ${f1(cc.x + 1.1)} ${f1(cc.y + 1.4)} C ${f1(cc.x + span * 0.14)} ${f1(cc.y + drop)} ${f1(cc.x + span * 0.96)} ${f1(cc.y + drop)} ${f1(cc.x + span * 0.92)} ${f1(cc.y)}`,
        fill: ramps.skin.shadowCore,
        op: fillOp * sh,
        stroke: ramps.skin.line,
        sw: 0.58 * R.line,
      });
      out.push({
        d: `M ${f1(cc.x - span * 0.6)} ${f1(cc.y - 1.2)} Q ${f1(cc.x - span * 0.42)} ${f1(cc.y - 2.3)} ${f1(cc.x - span * 0.22)} ${f1(cc.y - 1.2)}`,
        stroke: ramps.skin.highlight,
        sw: 1.4,
        op: 0.38,
        cap: 'round',
      });
    } else if (chest === 'flat') {
      const pecOp = (0.14 + pecMass * 0.24 + (regions?.pecDef ?? 0) * 0.24) * sh;
      out.push({
        d: `M ${f1(cc.x - span * 0.9)} ${f1(cc.y + 1)} Q ${f1(cc.x - span * 0.45)} ${f1(cc.y + 4.4)} ${f1(cc.x - 1.2)} ${f1(cc.y + 2.5)} M ${f1(cc.x + 1.2)} ${f1(cc.y + 2.5)} Q ${f1(cc.x + span * 0.45)} ${f1(cc.y + 4.4)} ${f1(cc.x + span * 0.9)} ${f1(cc.y + 1)}`,
        stroke: ramps.skin.subsurface,
        sw: 1.1 + pecMass * 0.5,
        op: pecOp,
        cap: 'round',
      });
    } else if (chest === 'bound') {
      out.push({
        d: `M ${f1(g.axL.x + 1)} ${f1(cc.y + 2.5)} L ${f1(g.axR.x - 1)} ${f1(cc.y + 2.5)}`,
        stroke: ramps.skin.highlight,
        sw: 1.2,
        op: 0.25,
      });
    } else if (chest === 'post-top') {
      out.push({
        d: `M ${f1(cc.x - span * 0.78)} ${f1(cc.y + 2.2)} Q ${f1(cc.x - span * 0.42)} ${f1(cc.y + 4.2)} ${f1(cc.x - 2)} ${f1(cc.y + 2.2)} M ${f1(cc.x + 2)} ${f1(cc.y + 2.2)} Q ${f1(cc.x + span * 0.42)} ${f1(cc.y + 4.2)} ${f1(cc.x + span * 0.78)} ${f1(cc.y + 2.2)}`,
        stroke: ramps.skin.blush,
        sw: 1.05,
        op: 0.62,
        cap: 'round',
      });
    }

    // Linea alba & abs/oblique definition gated strictly by bodyFatPct & abs conditioning
    const absDef = regions?.absDef ?? 0;
    if (absDef > 0.14) {
      const abOp = absDef * 0.36 * sh;
      const topAb = lerpPt(cc, g.mh, 0.25);
      const botAb = lerpPt(cc, g.mh, 0.85);
      out.push({
        d: `M ${f1(topAb.x)} ${f1(topAb.y)} L ${f1(botAb.x)} ${f1(botAb.y)}`,
        stroke: ramps.skin.subsurface,
        sw: 0.75,
        op: abOp,
        cap: 'round',
      });
      if (absDef > 0.35) {
        out.push({
          d: `M ${f1(g.wL.x + 2.6)} ${f1(g.wL.y + 2)} Q ${f1(g.mh.x - 3.6)} ${f1(g.mh.y + 1)} ${f1(g.mh.x - 2.2)} ${f1(g.crotch.y - 2)} M ${f1(g.wR.x - 2.6)} ${f1(g.wR.y + 2)} Q ${f1(g.mh.x + 3.6)} ${f1(g.mh.y + 1)} ${f1(g.mh.x + 2.2)} ${f1(g.crotch.y - 2)}`,
          stroke: ramps.skin.shadowCore,
          sw: 0.7,
          op: abOp * 0.85,
          cap: 'round',
        });
      }
    }
  }
  return out;
}
