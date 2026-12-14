// Unified semi-realistic 2D anime character SVG composer.
// Powers BOTH PoseRigCanvas.svelte (full-body actor with MOD_API_VERSION = 1 layer slots)
// AND characterPortraitSvg() (high-LOD 3/4 bust portrait) from a single pure-TS geometry pipeline.

import { activeArtStyle, gradeHex, hash32, type ArtStylePreset, type ArtStyleRender } from '@lifesim/images';
import { rigFeatureFlags, rigPaletteFromVisualSpec, type RigPalette, type SkeletonPose } from '../pose-rig';
import { resolveVisualPalette, visualSpecFromCharacter, type CharacterVisualSpec } from '../procedural-art';
import {
  animeFootShapes,
  animeHandShapes,
  f1,
  lerpPt,
  limbMuscleDetailShapes,
  limbShadingShapes,
  projectAnatomicalPose,
  sculptedContinuousLimbPath,
  sculptedLimbPath,
  STAGE_H,
  torsoAnatomyDetailShapes,
  type BodyGeometry,
  type Shape,
} from './anatomy-body';
import { buildHeadLocal } from './anatomy-face';
import { buildSleeveMarkup, buildTopClothingMarkup } from './clothing-drape';
import { buildModularHairLocal } from './hair-modular';
import { resolvePhysique, type RigViewAngle } from './physique-engine';
import { buildCharacterRamps, mixHex } from './shading-palette';

const f2 = (n: number) => n.toFixed(2);

function renderShapesSvg(list: Shape[]): string {
  return list
    .map((s) => {
      const attrs = [
        `d="${s.d}"`,
        `fill="${s.fill ?? 'none'}"`,
        s.stroke ? `stroke="${s.stroke}"` : '',
        s.sw !== undefined ? `stroke-width="${f2(s.sw)}"` : '',
        s.op !== undefined ? `opacity="${f2(s.op)}"` : '',
        s.cap ? `stroke-linecap="${s.cap}"` : '',
        s.join ? `stroke-linejoin="${s.join}"` : '',
        s.tf ? `transform="${s.tf}"` : '',
      ]
        .filter(Boolean)
        .join(' ');
      return `<path ${attrs}/>`;
    })
    .join('');
}

export interface ActorRenderData {
  geom: BodyGeometry;
  defsMarkup: string;
  auraAndShadowMarkup: string;
  backHairMarkup: string;
  backLimbsMarkup: string;
  torsoSkinMarkup: string;
  clothesMarkup: string;
  frontLimbsAndHeadMarkup: string;
  anchors: BodyGeometry['anchors'];
  headCenter: BodyGeometry['headCenter'];
  headR: number;
  dataAttrs: Record<string, string>;
}

/** Build all z-ordered SVG layers for one character actor inside PoseRigCanvas's 420x220 stage. */
export function buildActorSvgLayers(opts: {
  pose: SkeletonPose;
  ox: number;
  flipX?: boolean;
  pal: RigPalette;
  R: ArtStyleRender;
  uid: string;
  skinGradId: string;
  topGradId: string;
  viewAngle?: RigViewAngle;
  isMain?: boolean;
  gloved?: boolean;
  studioMode?: boolean;
  theater?: boolean;
  styleId?: string;
}): ActorRenderData {
  const {
    pose,
    ox,
    flipX = false,
    pal,
    R,
    uid,
    skinGradId,
    topGradId,
    viewAngle = pal.viewAngle ?? 'three-quarter',
    isMain = false,
    gloved = false,
    studioMode = false,
    theater = false,
    styleId = 'semi-realistic-anime',
  } = opts;

  const g = projectAnatomicalPose(pose, ox, flipX, pal, viewAngle);
  const phys =
    pal.physique ??
    resolvePhysique({
      spec: {
        bodyFatPct: pal.bodyFatPct !== undefined ? String(pal.bodyFatPct) : undefined,
        muscleTonePct: pal.muscleTonePct !== undefined ? String(pal.muscleTonePct) : undefined,
      },
      age: pal.age ?? 26,
    });
  const palWithPhys: RigPalette = { ...pal, physique: phys };

  const ramps = buildCharacterRamps(
    {
      skin: pal.skin,
      hair: pal.hair,
      eyeColor: pal.eyeColor ?? '#4f3323',
      top: pal.top,
      topAccent: pal.topAccent,
      bottom: pal.bottom,
      shoes: pal.shoes,
    },
    pal.skinUndertone,
    R,
    phys.pumpFlush,
  );

  const bScale = pal.buildScale ?? 1;
  const aScale = pal.armScale ?? 1;
  const isUnclothed = pal.dressState === 'uncensored';
  const bStyle = pal.bottomStyle ?? 'jeans';
  const tStyle = pal.topStyle ?? 'tee';
  const sStyle = pal.shoeStyle ?? 'sneakers';
  const isShorts = !isUnclothed && bStyle === 'shorts';
  const isSkirtOrDress = !isUnclothed && (bStyle === 'skirt' || tStyle === 'dress');
  const sleeveRatio =
    isUnclothed || tStyle === 'tank' ? 0 : tStyle === 'hoodie' || tStyle === 'jacket' || tStyle === 'sweater' || tStyle === 'button-up' ? 0.9 : 0.44;
  const dir = isMain ? 1 : -1;
  const ink = ramps.skin.line;
  const inkW = Math.max(0.35, 1.05 * R.line);
  const handSize = 2.65 * bScale * (0.82 + aScale * 0.18);

  const headScaleTf = (g.headR / 34).toFixed(4);
  const headTransform = `translate(${f1(g.headCenter.x)} ${f1(g.headCenter.y)}) scale(${headScaleTf}) translate(-50 -54)`;

  const head = buildHeadLocal(palWithPhys, ramps, R, uid, viewAngle, g.faceDir, { isActorRig: true });
  const hair = buildModularHairLocal(palWithPhys, ramps.hair, R, viewAngle, g.faceDir);

  const defsMarkup = `
    <clipPath id="${skinGradId}-tclip"><path d="${g.torsoPath}"/></clipPath>
    <clipPath id="${topGradId}-gclip"><path d="${tStyle === 'dress' ? g.dressPath : g.torsoPath}"/></clipPath>
    <linearGradient id="${skinGradId}-body" x1="0.15" y1="0.05" x2="0.85" y2="0.95">
      <stop offset="0%" stop-color="${ramps.skin.highlight}"/>
      <stop offset="50%" stop-color="${ramps.skin.base}"/>
      <stop offset="100%" stop-color="${ramps.skin.midShade}"/>
    </linearGradient>
    ${head.defsMarkup}
  `;

  // Ground shadow & aura
  let auraAndShadowMarkup = `<ellipse cx="${f1(g.shadowCx)}" cy="${f1(g.floorY)}" rx="${f1(30 * bScale)}" ry="5.5" fill="rgba(8, 6, 14, 0.48)"/>`;
  if (studioMode && isMain) {
    auraAndShadowMarkup += `<ellipse cx="${f1(g.shadowCx)}" cy="${f1(g.floorY + 1)}" rx="46" ry="8.5" fill="none" stroke="rgba(245,185,66,0.28)" stroke-width="1.1"/>`;
  }
  if (pal.flowAura) {
    auraAndShadowMarkup += `<ellipse cx="${f1((g.rig.rHip.x + g.rig.lHip.x) * 0.5)}" cy="${f1((g.rig.nose.y + g.rig.rHip.y) * 0.5)}" rx="36" ry="66" fill="none" stroke="${pal.aura}" stroke-width="1.8" stroke-dasharray="6 5" opacity="0.45"/>`;
  }

  // Back Hair Mass
  const backHairMarkup = hair.backMarkup ? `<g transform="${headTransform}">${hair.backMarkup}</g>` : '';

  // Far Limbs (far arm & both legs BEFORE clothes so skirts/dresses/hems naturally drape over thighs!)
  const lr = g.limbRadii;
  const farSkinFill = viewAngle === 'three-quarter' ? mixHex(ramps.skin.base, ramps.skin.midShade, 0.24) : `url(#${skinGradId}-body)`;
  const farHandFill = viewAngle === 'three-quarter' ? mixHex(ramps.skin.base, ramps.skin.midShade, 0.24) : ramps.skin.base;
  const farBareLegs = isUnclothed || isShorts || isSkirtOrDress;
  const farThighFill = farBareLegs ? farSkinFill : ramps.bottom.base;
  const farShinFill = farBareLegs ? farSkinFill : ramps.bottom.base;
  const farArmFill = farSkinFill;
  const farLegCol = farBareLegs ? ramps.skin : ramps.bottom;
  const farLegCore = farBareLegs ? ramps.skin.shadowCore : ramps.bottom.deepShade;
  const nearThighFill = farBareLegs ? `url(#${skinGradId}-body)` : ramps.bottom.base;
  const nearShinFill = farBareLegs ? `url(#${skinGradId}-body)` : ramps.bottom.base;
  const nearLegCol = farBareLegs ? ramps.skin : ramps.bottom;
  const nearLegCore = farBareLegs ? ramps.skin.shadowCore : ramps.bottom.deepShade;

  const defVis = phys.definitionVisibility;
  const deltArmStr = Math.min(1, phys.regions.delts * 0.55 + phys.regions.biceps * 0.45) * defVis;
  const quadStr = Math.min(1, phys.regions.quads * 0.7 + phys.regions.hamstrings * 0.3) * defVis;
  const calfStr = phys.regions.calves * defVis;

  const rArmOrigin = sleeveRatio === 0 ? { x: g.rig.rSh.x - 0.6, y: g.rig.rSh.y + 1.8 } : g.rig.rSh;
  const armTopR = sleeveRatio === 0 ? lr.armUpper * 0.8 : lr.armUpper;

  let backLimbsMarkup = `<g opacity="0.98">`;
  backLimbsMarkup += `<path d="${sculptedContinuousLimbPath(rArmOrigin, g.rig.rEl, g.rig.rWr, armTopR, lr.armMid, lr.armWrist, 0.16, 0.11, 0.06)}" fill="${farArmFill}" stroke="${ink}" stroke-width="${f2(inkW * 0.45)}" stroke-linejoin="round"/>`;
  backLimbsMarkup += renderShapesSvg(
    limbShadingShapes(rArmOrigin, g.rig.rEl, armTopR, lr.armMid, R, ramps.skin.subsurface, ramps.skin.shadowCore, ramps.skin.rim),
  );
  backLimbsMarkup += renderShapesSvg(
    limbShadingShapes(g.rig.rEl, g.rig.rWr, lr.armMid, lr.armWrist, R, ramps.skin.subsurface, ramps.skin.shadowCore, ramps.skin.rim),
  );
  if (sleeveRatio === 0) {
    backLimbsMarkup += renderShapesSvg(limbMuscleDetailShapes(rArmOrigin, g.rig.rEl, armTopR, lr.armMid, deltArmStr, ramps, R));
  }
  backLimbsMarkup += buildSleeveMarkup(
    g.rig.rSh,
    g.rig.rEl,
    g.rig.rWr,
    lr.armUpper,
    lr.armMid,
    lr.armWrist,
    sleeveRatio,
    viewAngle === 'three-quarter' ? ramps.topAccent.base : ramps.top.base,
    ramps.topAccent.shade,
    ramps.top.line,
    inkW,
  );
  if (gloved) {
    backLimbsMarkup += `<circle cx="${f1(g.rig.rWr.x)}" cy="${f1(g.rig.rWr.y)}" r="8" fill="#b91c1c" stroke="${ink}" stroke-width="${f2(inkW)}"/>`;
  } else {
    backLimbsMarkup += renderShapesSvg(animeHandShapes(g.rig.rWr, g.rig.rEl, handSize, dir, farHandFill, ramps.skin.shadowCore, ink));
  }

  // Far Leg (continuous hip -> knee -> ankle, eliminating knee capsule seams)
  const legHipR = farBareLegs && !isUnclothed ? { x: g.rig.rHip.x, y: g.rig.rHip.y + 4.2 } : g.rig.rHip;
  const legHipL = farBareLegs && !isUnclothed ? { x: g.rig.lHip.x, y: g.rig.lHip.y + 4.2 } : g.rig.lHip;
  const rThighTop = farBareLegs && !isUnclothed ? lr.thigh * 0.88 : lr.thigh;
  backLimbsMarkup += `<path d="${sculptedContinuousLimbPath(legHipR, g.rig.rKn, g.rig.rAn, rThighTop, lr.knee, lr.ankle, 0.16, 0.22, 0.07)}" fill="${farThighFill}" stroke="${farLegCol.line}" stroke-width="${f2(inkW * 0.48)}" stroke-linejoin="round"/>`;
  backLimbsMarkup += renderShapesSvg(
    limbShadingShapes(
      legHipR,
      g.rig.rKn,
      rThighTop,
      lr.knee,
      R,
      farBareLegs ? ramps.skin.subsurface : ramps.bottom.shade,
      farLegCore,
      ramps.skin.rim,
    ),
  );
  backLimbsMarkup += renderShapesSvg(
    limbShadingShapes(
      g.rig.rKn,
      g.rig.rAn,
      lr.knee,
      lr.ankle,
      R,
      farBareLegs ? ramps.skin.subsurface : ramps.bottom.shade,
      farLegCore,
      ramps.skin.rim,
    ),
  );
  if (farBareLegs) {
    backLimbsMarkup += renderShapesSvg(limbMuscleDetailShapes(legHipR, g.rig.rKn, rThighTop, lr.knee, isShorts ? quadStr * 0.55 : quadStr, ramps, R));
    backLimbsMarkup += renderShapesSvg(limbMuscleDetailShapes(g.rig.rKn, g.rig.rAn, lr.knee, lr.ankle, calfStr, ramps, R));
  }
  if (isShorts) {
    const rShortMid = lerpPt(g.rig.rHip, g.rig.rKn, 0.56);
    backLimbsMarkup += `<path d="${sculptedLimbPath(g.rig.rHip, rShortMid, lr.thigh + 0.6, lr.knee + 0.45, 0.06, 0.05)}" fill="${ramps.bottom.base}" stroke="${ramps.bottom.line}" stroke-width="${f2(inkW * 0.5)}"/>`;
  }
  if (!isUnclothed && sStyle === 'boots') {
    const rBootTop = lerpPt(g.rig.rKn, g.rig.rAn, 0.74);
    backLimbsMarkup += `<path d="${sculptedLimbPath(rBootTop, g.rig.rAn, lr.ankle + 1.1, lr.ankle + 1.3, 0.02, 0.02)}" fill="${ramps.shoes.base}" stroke="${ramps.shoes.line}" stroke-width="${f2(inkW * 0.6)}"/>`;
  }
  backLimbsMarkup += renderShapesSvg(
    animeFootShapes(
      g.rig.rAn,
      sStyle,
      dir,
      ramps.shoes.base,
      ramps.shoes.shade,
      farHandFill,
      isUnclothed || sStyle === 'barefoot',
      ramps.shoes.line,
      viewAngle,
    ),
  );
  void farShinFill;

  // Near Leg (continuous hip -> knee -> ankle, drawn before skirt/dress drape)
  backLimbsMarkup += `<path d="${sculptedContinuousLimbPath(legHipL, g.rig.lKn, g.rig.lAn, rThighTop, lr.knee, lr.ankle, 0.16, 0.22, 0.08)}" fill="${nearThighFill}" stroke="${nearLegCol.line}" stroke-width="${f2(inkW * 0.55)}" stroke-linejoin="round"/>`;
  backLimbsMarkup += renderShapesSvg(
    limbShadingShapes(
      legHipL,
      g.rig.lKn,
      rThighTop,
      lr.knee,
      R,
      farBareLegs ? ramps.skin.subsurface : ramps.bottom.shade,
      nearLegCore,
      ramps.skin.rim,
    ),
  );
  backLimbsMarkup += renderShapesSvg(
    limbShadingShapes(
      g.rig.lKn,
      g.rig.lAn,
      lr.knee,
      lr.ankle,
      R,
      farBareLegs ? ramps.skin.subsurface : ramps.bottom.shade,
      nearLegCore,
      ramps.skin.rim,
    ),
  );
  if (farBareLegs) {
    backLimbsMarkup += renderShapesSvg(limbMuscleDetailShapes(legHipL, g.rig.lKn, rThighTop, lr.knee, isShorts ? quadStr * 0.55 : quadStr, ramps, R));
    backLimbsMarkup += renderShapesSvg(limbMuscleDetailShapes(g.rig.lKn, g.rig.lAn, lr.knee, lr.ankle, calfStr, ramps, R));
  }
  if (isShorts) {
    const lShortMid = lerpPt(g.rig.lHip, g.rig.lKn, 0.56);
    backLimbsMarkup += `<path d="${sculptedLimbPath(g.rig.lHip, lShortMid, lr.thigh + 0.6, lr.knee + 0.45, 0.06, 0.05)}" fill="${ramps.bottom.base}" stroke="${ramps.bottom.line}" stroke-width="${f2(inkW * 0.55)}"/>`;
  }
  if (!isUnclothed && sStyle === 'boots') {
    const lBootTop = lerpPt(g.rig.lKn, g.rig.lAn, 0.74);
    backLimbsMarkup += `<path d="${sculptedLimbPath(lBootTop, g.rig.lAn, lr.ankle + 1.1, lr.ankle + 1.3, 0.02, 0.02)}" fill="${ramps.shoes.base}" stroke="${ramps.shoes.line}" stroke-width="${f2(inkW * 0.65)}"/>`;
  }
  backLimbsMarkup += renderShapesSvg(
    animeFootShapes(
      g.rig.lAn,
      sStyle,
      dir,
      ramps.shoes.base,
      ramps.shoes.shade,
      ramps.skin.base,
      isUnclothed || sStyle === 'barefoot',
      ramps.shoes.line,
      viewAngle,
    ),
  );
  backLimbsMarkup += `</g>`;
  void nearShinFill;

  // Unified Shorts / Bottoms pelvic brief when wearing shorts or fitted pants
  const shortsBriefMarkup =
    !isUnclothed && (isShorts || bStyle !== 'skirt') && tStyle !== 'dress'
      ? `<path d="M ${f1(g.hpL.x - 0.6)} ${f1(g.hpL.y - 2)} L ${f1(g.hpR.x + 0.6)} ${f1(g.hpR.y - 2)} Q ${f1(g.hpR.x + 1.4)} ${f1(g.crotch.y + 3.2)} ${f1(g.crotch.x)} ${f1(g.crotch.y + 2.4)} Q ${f1(g.hpL.x - 1.4)} ${f1(g.crotch.y + 3.2)} ${f1(g.hpL.x - 0.6)} ${f1(g.hpL.y - 2)} Z" fill="${ramps.bottom.base}" stroke="${ramps.bottom.line}" stroke-width="${f2(inkW * 0.45)}"/>`
      : '';

  // Continuous Anatomical Torso & Neck Skin
  const showSkinDetail = isUnclothed || pal.dressState === 'basewear' || tStyle === 'tank';
  let torsoSkinMarkup = `<path d="${g.torsoPath}" fill="url(#${skinGradId}-body)" stroke="${isUnclothed ? ink : 'none'}" stroke-width="${f2(inkW)}" stroke-linejoin="round"/>`;
  torsoSkinMarkup += `<g clip-path="url(#${skinGradId}-tclip)">`;
  if (R.shading > 0) {
    torsoSkinMarkup += `<path d="M ${f1(g.shR.x)} ${f1(g.shR.y)} Q ${f1(g.wR.x)} ${f1(g.wR.y)} ${f1(g.hpR.x)} ${f1(g.hpR.y)}" fill="none" stroke="${ramps.skin.subsurface}" stroke-width="${R.cel ? 6.5 : 8.5}" opacity="${f2(R.shading * (R.cel ? 0.36 : 0.28))}"/>`;
    torsoSkinMarkup += `<path d="M ${f1(g.shR.x + 2)} ${f1(g.shR.y)} Q ${f1(g.wR.x + 2)} ${f1(g.wR.y)} ${f1(g.hpR.x + 2)} ${f1(g.hpR.y)}" fill="none" stroke="${ramps.skin.shadowCore}" stroke-width="${R.cel ? 4.5 : 5.5}" opacity="${f2(R.shading * (R.cel ? 0.34 : 0.24))}"/>`;
  }
  if (R.rimLight > 0) {
    torsoSkinMarkup += `<path d="M ${f1(g.shL.x)} ${f1(g.shL.y)} Q ${f1(g.wL.x)} ${f1(g.wL.y)} ${f1(g.hpL.x)} ${f1(g.hpL.y)}" fill="none" stroke="${ramps.skin.rim}" stroke-width="1.2" opacity="${f2(R.rimLight * 0.5)}"/>`;
  }
  torsoSkinMarkup += renderShapesSvg(torsoAnatomyDetailShapes(g, palWithPhys, ramps, R, showSkinDetail));
  torsoSkinMarkup += `</g>`;
  if (studioMode || theater) {
    torsoSkinMarkup += `<path d="M ${f1(g.shL.x + 2)} ${f1(g.shL.y + 5)} Q ${f1(g.wL.x + 1.6)} ${f1(g.wL.y)} ${f1(g.hpL.x + 2.4)} ${f1(g.hpL.y - 4)}" fill="none" stroke="${ramps.skin.highlight}" stroke-width="1.15" opacity="0.28" stroke-linecap="round"/>`;
  }

  // Clothing Layer (shorts pelvic brief sits under top hem / over thigh tops)
  const clothesMarkup = isUnclothed ? '' : shortsBriefMarkup + buildTopClothingMarkup(g, palWithPhys, ramps, R, topGradId, `${topGradId}-gclip`);

  // Front Arm + Neck + Head + Face + Hair + Glasses
  let frontLimbsAndHeadMarkup = '';

  // Neck + chin cast shadow
  frontLimbsAndHeadMarkup += `<path d="${g.neckPath}" fill="${viewAngle === 'back' ? ramps.skin.midShade : ramps.skin.base}" stroke="${ink}" stroke-width="${f2(inkW * 0.45)}"/>`;
  if (viewAngle !== 'back') {
    frontLimbsAndHeadMarkup += `<path d="M ${f1(g.chin.x - g.headR * 0.34)} ${f1(g.chin.y - 1.5)} Q ${f1(g.chin.x)} ${f1(g.chin.y + 4)} ${f1(g.chin.x + g.headR * 0.34)} ${f1(g.chin.y - 1.5)} Z" fill="${ramps.skin.ao}" opacity="${f2(0.24 + R.shading * 0.34)}"/>`;
  }

  // Head + Face + Mid/Front Hair + Glasses
  frontLimbsAndHeadMarkup += `<g transform="${headTransform}">`;
  frontLimbsAndHeadMarkup += head.underFaceMarkup;
  frontLimbsAndHeadMarkup += head.faceMarkup;
  frontLimbsAndHeadMarkup += hair.midSidesMarkup;
  frontLimbsAndHeadMarkup += hair.frontMarkup;
  frontLimbsAndHeadMarkup += head.overlayMarkup;
  frontLimbsAndHeadMarkup += `</g>`;

  // Sensory Headphones & Effort Sweat
  if (pal.headphones) {
    const hcx = g.headCenter.x;
    const hcy = g.headCenter.y;
    const hr = g.headR;
    frontLimbsAndHeadMarkup += `<path d="M ${f1(hcx - hr - 1)},${f1(hcy - 1)} A ${f1(hr + 1.8)} ${f1(hr + 1.8)} 0 0 1 ${f1(hcx + hr + 1)},${f1(hcy - 1)}" fill="none" stroke="#38bdf8" stroke-width="2.4"/>`;
    frontLimbsAndHeadMarkup += `<rect x="${f1(hcx - hr - 3.6)}" y="${f1(hcy - 3.5)}" width="4" height="8" rx="2" fill="#1e293b" stroke="#38bdf8" stroke-width="0.95"/>`;
    frontLimbsAndHeadMarkup += `<rect x="${f1(hcx + hr - 0.4)}" y="${f1(hcy - 3.5)}" width="4" height="8" rx="2" fill="#1e293b" stroke="#38bdf8" stroke-width="0.95"/>`;
  }
  if (pal.sweat && viewAngle !== 'back') {
    const sx = g.headCenter.x + g.headR - 1.5;
    const sy = g.headCenter.y - 5;
    frontLimbsAndHeadMarkup += `<path d="M ${f1(sx)} ${f1(sy - 5)} Q ${f1(sx + 2.5)} ${f1(sy)} ${f1(sx)} ${f1(sy + 1.2)} Q ${f1(sx - 2.5)} ${f1(sy)} ${f1(sx)} ${f1(sy - 5)} Z" fill="#7dd3fc" opacity="0.86"/>`;
  }

  // Near Arm (continuous shoulder -> elbow -> wrist; seated cleanly at shoulder joint without protruding cap)
  const lArmOrigin = sleeveRatio === 0 ? { x: g.rig.lSh.x + 0.6, y: g.rig.lSh.y + 1.8 } : g.rig.lSh;
  frontLimbsAndHeadMarkup += `<path d="${sculptedContinuousLimbPath(lArmOrigin, g.rig.lEl, g.rig.lWr, armTopR, lr.armMid, lr.armWrist, 0.16, 0.11, 0.06)}" fill="url(#${skinGradId}-body)" stroke="${ink}" stroke-width="${f2(inkW * 0.48)}" stroke-linejoin="round"/>`;
  if (sleeveRatio === 0) {
    frontLimbsAndHeadMarkup += renderShapesSvg(limbMuscleDetailShapes(lArmOrigin, g.rig.lEl, armTopR, lr.armMid, deltArmStr, ramps, R));
  }
  frontLimbsAndHeadMarkup += renderShapesSvg(
    limbShadingShapes(lArmOrigin, g.rig.lEl, armTopR, lr.armMid, R, ramps.skin.subsurface, ramps.skin.shadowCore, ramps.skin.rim),
  );
  frontLimbsAndHeadMarkup += renderShapesSvg(
    limbShadingShapes(g.rig.lEl, g.rig.lWr, lr.armMid, lr.armWrist, R, ramps.skin.subsurface, ramps.skin.shadowCore, ramps.skin.rim),
  );
  frontLimbsAndHeadMarkup += buildSleeveMarkup(
    g.rig.lSh,
    g.rig.lEl,
    g.rig.lWr,
    lr.armUpper,
    lr.armMid,
    lr.armWrist,
    sleeveRatio,
    ramps.top.base,
    ramps.top.shade,
    ramps.top.line,
    inkW,
  );
  if (pal.bandage) {
    const bx = (g.rig.lSh.x + g.rig.lEl.x) * 0.5 - 3.6;
    const by = (g.rig.lSh.y + g.rig.lEl.y) * 0.5 - 2.2;
    frontLimbsAndHeadMarkup += `<rect x="${f1(bx)}" y="${f1(by)}" width="7.2" height="4.4" rx="1.4" fill="#fef3c7" stroke="#d97706" stroke-width="0.85"/>`;
  }
  if (gloved) {
    frontLimbsAndHeadMarkup += `<circle cx="${f1(g.rig.lWr.x)}" cy="${f1(g.rig.lWr.y)}" r="8.5" fill="#ef4444" stroke="#fef2f2" stroke-width="1.1"/>`;
  } else {
    frontLimbsAndHeadMarkup += renderShapesSvg(
      animeHandShapes(g.rig.lWr, g.rig.lEl, handSize * 1.02, dir, ramps.skin.base, ramps.skin.subsurface, ink),
    );
  }

  const feat = rigFeatureFlags(pal);
  const dataAttrs: Record<string, string> = {
    'data-rig-actor': isMain ? 'player' : 'companion',
    'data-rig-hair': `${pal.hairStyle ?? 'short'}:${pal.hair}`,
    'data-rig-top': `${tStyle}:${pal.top}`,
    'data-rig-bottom': `${bStyle}:${pal.bottom}`,
    'data-rig-chest': pal.chestStyle ?? 'flat',
    'data-rig-style': styleId,
    'data-rig-angle': viewAngle,
    ...(feat.earrings !== 'none' ? { 'data-rig-earrings': feat.earrings } : {}),
  };

  return {
    geom: g,
    defsMarkup,
    auraAndShadowMarkup,
    backHairMarkup,
    backLimbsMarkup,
    torsoSkinMarkup,
    clothesMarkup,
    frontLimbsAndHeadMarkup,
    anchors: g.anchors,
    headCenter: g.headCenter,
    headR: g.headR,
    dataAttrs,
  };
}

/**
 * Render a unified high-LOD 240x240 semi-realistic 2D anime bust portrait driven by the exact same
 * face, hair, clothing, undertone, and 14-zone physique pipeline as PoseRigCanvas.
 */
export function renderUnifiedPortraitSvg(
  specInput: Partial<CharacterVisualSpec> = {},
  seed = 'player',
  name?: string,
  style: ArtStylePreset = activeArtStyle(),
  opts?: { viewAngle?: RigViewAngle; exprOverride?: string; width?: number; height?: number },
): string {
  const base = visualSpecFromCharacter({ id: seed, name, flags: { visualLook: specInput } });
  const spec: CharacterVisualSpec = { ...base, ...specInput };
  if (spec.topLayer === 'removed') spec.topStyle = 'tank';
  const resolvedPal = resolveVisualPalette(spec);
  if (spec.topLayer === 'removed') {
    resolvedPal.top = '#475569';
    resolvedPal.topAccent = '#334155';
  }
  const rigPal = rigPaletteFromVisualSpec(spec, {
    actorId: seed,
    displayName: name ?? 'Portrait',
    viewAngle: opts?.viewAngle ?? 'three-quarter',
  });
  const R = style.render;
  const ramps = buildCharacterRamps(
    {
      skin: resolvedPal.skin,
      hair: resolvedPal.hair,
      eyeColor: resolvedPal.eyeColor,
      top: resolvedPal.top,
      topAccent: resolvedPal.topAccent,
      bottom: resolvedPal.bottom,
      shoes: resolvedPal.shoes,
    },
    spec.skinUndertone,
    R,
    rigPal.physique?.pumpFlush ?? 0,
  );

  const bg = gradeHex(resolvedPal.backdrop, R);
  const bg2 = gradeHex(mixHex(resolvedPal.backdrop, '#ffffff', 0.24), R);
  const gid = `pt${hash32(`${seed}|${style.id}|${opts?.viewAngle ?? '34'}|${JSON.stringify(spec)}`).toString(36)}`;
  const viewAngle: RigViewAngle = opts?.viewAngle ?? 'three-quarter';
  const faceDir = viewAngle === 'three-quarter' ? -1 : 0;

  let backdrop = `<rect width="240" height="240" rx="22" fill="url(#${gid}-bg)"/>`;
  if (R.backdrop === 'sunlit') {
    backdrop += `<circle cx="188" cy="46" r="70" fill="url(#${gid}-sun)"/>
    <g fill="#fff6dc" opacity="0.16"><circle cx="38" cy="58" r="9"/><circle cx="60" cy="30" r="5"/><circle cx="206" cy="132" r="7"/><circle cx="24" cy="150" r="5"/></g>
    <path d="M150 0 L240 0 L240 120 Z" fill="#fff2cf" opacity="0.07"/>`;
  } else if (R.backdrop === 'painterly') {
    backdrop += `<g opacity="0.22"><path d="M0 70 Q60 40 120 66 T240 58 L240 0 L0 0 Z" fill="${bg2}"/><path d="M0 170 Q70 150 130 172 T240 160 L240 240 L0 240 Z" fill="${bg}"/></g>`;
  } else if (R.backdrop === 'editorial') {
    backdrop += `<ellipse cx="120" cy="100" rx="120" ry="96" fill="#ffffff" opacity="0.07"/>`;
  } else {
    backdrop += `<circle cx="120" cy="108" r="78" fill="#ffffff" opacity="0.07"/>`;
  }
  const grain =
    R.texture > 0 ? `<rect width="240" height="240" rx="22" filter="url(#${gid}-grain)" opacity="${(R.texture * 0.35).toFixed(2)}"/>` : '';

  const head = buildHeadLocal(rigPal, ramps, R, gid, viewAngle, faceDir, {
    isActorRig: false,
    exprOverride:
      opts?.exprOverride ??
      (spec.expression === 'smirk' ? 'smirk' : spec.expression === 'warm' ? 'warm' : spec.expression === 'focused' ? 'focused' : 'calm'),
  });
  const hair = buildModularHairLocal(rigPal, ramps.hair, R, viewAngle, faceDir);

  // Head-local 100x120 mapped cleanly into 240x240 bust framing (~1:2.2 semi-realistic head-to-shoulder ratio)
  const headScale = 1.24 * (rigPal.headScale ?? 1);
  const tx = 120 - 50 * headScale;
  const ty = 94 - 54 * headScale;
  const headTf = `translate(${f1(tx)} ${f1(ty)}) scale(${headScale.toFixed(3)})`;

  const shW = 94 * Math.max(0.86, Math.min(1.16, (Number(spec.shoulderPct ?? 100) + (rigPal.physique?.regions.delts ?? 0) * 14) / 100));
  const neckW = 13.5 * Math.max(0.9, Math.min(1.16, Number(spec.buildPct ?? 100) / 100));
  const shL = 120 - shW;
  const shR = 120 + shW;
  const isBack = viewAngle === 'back';

  // Neck, trapezius slope, clavicles & bust shoulders/collar using exact resolvedPal.top so portrait matches rig
  const neckMarkup = `
    <path d="M ${f1(120 - neckW)} 140 L ${f1(120 + neckW)} 140 L ${f1(120 + neckW * 1.15)} 180 Q 120 190 ${f1(120 - neckW * 1.15)} 180 Z" fill="${isBack ? ramps.skin.midShade : ramps.skin.base}" stroke="${ramps.skin.line}" stroke-width="${f2(0.75 * R.line)}"/>
    <path d="M ${f1(120 + neckW * 0.25)} 140 L ${f1(120 + neckW)} 140 L ${f1(120 + neckW * 1.15)} 180 Q ${f1(120 + neckW * 0.4)} 184 ${f1(120 + neckW * 0.15)} 182 Z" fill="${ramps.skin.shadowCore}" opacity="${f2(0.24 + R.shading * 0.35)}"/>
    ${!isBack ? `<path d="M ${f1(120 - neckW * 1.1)} 148 Q 120 166 ${f1(120 + neckW * 1.1)} 148 L ${f1(120 + neckW * 1.1)} 140 L ${f1(120 - neckW * 1.1)} 140 Z" fill="${ramps.skin.ao}" opacity="${f2(0.2 + R.shading * 0.3)}"/>` : ''}
    ${!isBack ? `<path d="M 113 184 Q 90 179 ${f1(shL + 22)} 190 M 127 184 Q 150 179 ${f1(shR - 22)} 190" fill="none" stroke="${ramps.skin.ao}" stroke-width="1.35" opacity="${f2(0.22 + R.shading * 0.25)}" stroke-linecap="round"/>` : ''}
  `;

  const tStyle = spec.topStyle ?? 'tee';
  const shirtFill = resolvedPal.top;
  const shirtAccent = resolvedPal.topAccent;
  let collarMarkup = '';
  if (tStyle === 'tank') {
    collarMarkup = `<path d="M ${f1(shL + 10)} 240 C ${f1(shL + 12)} 196 ${f1(120 - neckW * 1.4)} 178 ${f1(120 - neckW * 1.15)} 174 L ${f1(120 + neckW * 1.15)} 174 C ${f1(120 + neckW * 1.4)} 178 ${f1(shR - 12)} 196 ${f1(shR - 10)} 240 Z" fill="${ramps.skin.base}"/><path d="M 74 240 L 82 184 L 96 184 L 102 240 Z M 166 240 L 158 184 L 144 184 L 138 240 Z M 84 202 Q 120 218 156 202 L 162 240 H 78 Z" fill="${shirtFill}" stroke="${ramps.top.line}" stroke-width="${f2(0.85 * R.line)}"/>`;
  } else {
    collarMarkup = `<path d="M ${f1(shL)} 240 C ${f1(shL + 4)} 198 ${f1(120 - neckW * 2.2)} 180 ${f1(120 - neckW * 1.15)} 174 L ${f1(120 + neckW * 1.15)} 174 C ${f1(120 + neckW * 2.2)} 180 ${f1(shR - 4)} 198 ${f1(shR)} 240 Z" fill="${shirtFill}" stroke="${ramps.top.line}" stroke-width="${f2(0.85 * R.line)}"/>`;
    if (tStyle === 'hoodie') {
      collarMarkup += `<path d="M 86 182 Q 120 212 154 182" fill="none" stroke="${shirtAccent}" stroke-width="5" stroke-linecap="round"/>`;
      collarMarkup += `<line x1="110" y1="196" x2="108" y2="226" stroke="#e5e7eb" stroke-width="2" stroke-linecap="round"/><line x1="130" y1="196" x2="132" y2="226" stroke="#e5e7eb" stroke-width="2" stroke-linecap="round"/>`;
    } else if (tStyle === 'jacket') {
      collarMarkup += `<path d="M 98 178 L 120 238 L 142 178 Z" fill="#ece8e1" opacity="0.92"/><path d="M 90 178 L 108 224 M 150 178 L 132 224" stroke="${shirtAccent}" stroke-width="3.8" stroke-linecap="round"/>`;
    } else if (tStyle === 'button-up') {
      collarMarkup += `<polygon points="96,178 118,200 104,204" fill="${shirtAccent}"/><polygon points="144,178 122,200 136,204" fill="${shirtAccent}"/><line x1="120" y1="198" x2="120" y2="240" stroke="${shirtAccent}" stroke-width="2.2"/>`;
    } else {
      collarMarkup += `<path d="M 96 178 Q 120 202 144 178" fill="none" stroke="${shirtAccent}" stroke-width="3.2" stroke-linecap="round"/>`;
    }
    collarMarkup += `<path d="M 152 184 C 180 192 198 208 206 240 L 174 240 C 172 220 166 202 152 184 Z" fill="${ramps.top.shade}" opacity="${f2(R.shading * 0.42)}"/>`;
  }

  const w = opts?.width ?? 240;
  const h = opts?.height ?? 240;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="${w}" height="${h}" data-art-style="${style.id}">
    <defs>
      <radialGradient id="${gid}-bg" cx="50%" cy="38%" r="72%">
        <stop offset="0%" stop-color="${bg2}"/>
        <stop offset="100%" stop-color="${bg}"/>
      </radialGradient>
      <radialGradient id="${gid}-sun" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#fff1c8" stop-opacity="0.55"/>
        <stop offset="100%" stop-color="#fff1c8" stop-opacity="0"/>
      </radialGradient>
      ${R.texture > 0 ? `<filter id="${gid}-grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${hash32(seed) % 97}"/><feColorMatrix values="0 0 0 0 0.5  0 0 0 0 0.45  0 0 0 0 0.4  0 0 0 0.6 0"/></filter>` : ''}
      ${head.defsMarkup}
    </defs>
    ${backdrop}
    <g transform="${headTf}">${hair.backMarkup}</g>
    ${collarMarkup}
    ${neckMarkup}
    <g transform="${headTf}">
      ${head.underFaceMarkup}
      ${head.faceMarkup}
      ${hair.midSidesMarkup}
      ${hair.frontMarkup}
      ${head.overlayMarkup}
    </g>
    ${grain}
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}`;
}

/** Standalone pure-TS full-body SVG renderer (used for Training Kit PNG exports, tests & visual contact sheets). */
export function renderFullBodyRigSvg(
  pal: RigPalette,
  pose: SkeletonPose,
  style: ArtStylePreset = activeArtStyle(),
  opts: { viewAngle?: RigViewAngle; width?: number; height?: number; background?: string } = {},
): string {
  const uid = `fb${hash32(
    `${pal.actorId ?? 'actor'}|${pal.skin}|${pal.hair}|${pal.top}|${pal.bottom}|${pal.topStyle ?? ''}|${pal.bottomStyle ?? ''}|${pal.bodyFatPct ?? ''}|${pal.muscleTonePct ?? ''}|${pal.physique?.bodyFatPct?.toFixed(1) ?? ''}|${pal.physique?.regions.biceps?.toFixed(2) ?? ''}|${pal.physique?.regions.quads?.toFixed(2) ?? ''}|${style.id}|${opts.viewAngle ?? pal.viewAngle ?? 'three-quarter'}`,
  ).toString(36)}`;
  const actor = buildActorSvgLayers({
    pose,
    ox: (420 - 196) / 2,
    flipX: false,
    pal,
    R: style.render,
    uid,
    skinGradId: `${uid}-skin`,
    topGradId: `${uid}-top`,
    viewAngle: opts.viewAngle ?? pal.viewAngle ?? 'three-quarter',
    isMain: true,
    studioMode: true,
    theater: true,
    styleId: style.id,
  });
  const w = opts.width ?? 768;
  const h = opts.height ?? 1024;
  const bg = opts.background ?? gradeHex('#141722', style.render);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="112 4 196 204" width="${w}" height="${h}" data-art-style="${style.id}">
    <defs>
      <linearGradient id="${uid}-skin" x1="60" y1="20" x2="340" y2="200" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="${pal.skin}"/><stop offset="100%" stop-color="${pal.skinShade}"/>
      </linearGradient>
      <linearGradient id="${uid}-top" x1="60" y1="45" x2="340" y2="160" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="${pal.top}"/><stop offset="100%" stop-color="${pal.topAccent}"/>
      </linearGradient>
      ${actor.defsMarkup}
    </defs>
    <rect x="112" y="4" width="196" height="204" fill="${bg}"/>
    ${actor.auraAndShadowMarkup}
    ${actor.backHairMarkup}
    ${actor.backLimbsMarkup}
    ${actor.torsoSkinMarkup}
    ${actor.clothesMarkup}
    ${actor.frontLimbsAndHeadMarkup}
  </svg>`;
}
