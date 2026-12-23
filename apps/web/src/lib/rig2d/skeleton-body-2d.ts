import { gradeHex, SPECIES_PIGMENTS, type ArtStylePreset, type RigPalette } from '@lifesim/bundled';
import type { Rig2DActorFrame, Rig2DBoneSegment, Rig2DPoint } from './rig2d-skeleton';
import type { SurfaceLight } from './surface-light';
import { animeOutlineWidth, clamp, deriveShadowColor, lerp, mixHexColors } from './anime-style-helpers';

function boneColors(palette: RigPalette, style: ArtStylePreset, scalePx: number) {
  const base = gradeHex(palette.speciesPigment?.base ?? SPECIES_PIGMENTS.skeleton.base, style.render);
  const shade = deriveShadowColor(base, style, 0.28);
  const deep = deriveShadowColor(base, style, 0.56);
  const highlight = mixHexColors(base, '#fffdf7', 0.42);
  const ink = deriveShadowColor(base, style, 0.72);
  const lw = Math.max(0.9, animeOutlineWidth(style, scalePx) * 0.72);
  return { base, shade, deep, highlight, ink, lw };
}

function drawBoneShaft(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  rStart: number,
  rEnd: number,
  colors: ReturnType<typeof boneColors>,
): void {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return;
  const nx = -dy / len;
  const ny = dx / len;
  const mx = (ax + bx) * 0.5;
  const my = (ay + by) * 0.5;
  const waist = Math.min(rStart, rEnd) * 0.58;

  ctx.beginPath();
  ctx.moveTo(ax + nx * rStart, ay + ny * rStart);
  ctx.quadraticCurveTo(mx + nx * waist, my + ny * waist, bx + nx * rEnd, by + ny * rEnd);
  ctx.arc(bx, by, rEnd, Math.atan2(ny, nx), Math.atan2(-ny, -nx), false);
  ctx.quadraticCurveTo(mx - nx * waist, my - ny * waist, ax - nx * rStart, ay - ny * rStart);
  ctx.arc(ax, ay, rStart, Math.atan2(-ny, -nx), Math.atan2(ny, nx), false);
  ctx.closePath();

  ctx.fillStyle = colors.base;
  ctx.fill();
  ctx.lineWidth = colors.lw;
  ctx.strokeStyle = colors.ink;
  ctx.stroke();

  // Subtle bone highlight ridge along the shaft
  ctx.beginPath();
  ctx.moveTo(lerp(ax, bx, 0.14) - nx * waist * 0.25, lerp(ay, by, 0.14) - ny * waist * 0.25);
  ctx.lineTo(lerp(ax, bx, 0.86) - nx * waist * 0.25, lerp(ay, by, 0.86) - ny * waist * 0.25);
  ctx.lineWidth = Math.max(0.6, waist * 0.48);
  ctx.lineCap = 'round';
  ctx.strokeStyle = colors.highlight;
  ctx.stroke();
}

function drawJointKnob(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  colors: ReturnType<typeof boneColors>,
): void {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.8, rx), Math.max(0.8, ry), 0, 0, Math.PI * 2);
  ctx.fillStyle = colors.base;
  ctx.fill();
  ctx.lineWidth = colors.lw * 0.9;
  ctx.strokeStyle = colors.ink;
  ctx.stroke();
}

/**
 * Draw an articulated, yaw-aware 2D skeleton torso:
 * spine column, clavicles, 6 pairs of curved ribs with negative space, scapulae (back view), and pelvic girdle.
 */
export function drawSkeletonTorso2D(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  palette: RigPalette,
  style: ArtStylePreset,
  _surface?: SurfaceLight,
): void {
  const c = boneColors(palette, style, frame.scalePx);
  const unit = frame.scalePx / 168;
  const hips = frame.joints.hips;
  const waist = frame.joints.spine;
  const chest = frame.joints.chest;
  const neck = frame.joints.neck;
  const lSh = frame.joints.lShoulder;
  const rSh = frame.joints.rShoulder;
  const lHip = frame.joints.lHip;
  const rHip = frame.joints.rHip;

  const yaw = Math.sin(frame.viewYawRad) * (frame.flipX ? -1 : 1);
  const cosYaw = Math.cos(frame.viewYawRad);
  const front = Math.abs(cosYaw);
  const back = frame.isBackView;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Spine helper: interpolate along hips -> waist -> chest -> neck
  const spineAt = (t: number): Rig2DPoint => {
    if (t < 0.35) {
      const k = t / 0.35;
      return { x: lerp(hips.x, waist.x, k), y: lerp(hips.y, waist.y, k), z: lerp(hips.z, waist.z, k) };
    }
    if (t < 0.78) {
      const k = (t - 0.35) / 0.43;
      return { x: lerp(waist.x, chest.x, k), y: lerp(waist.y, chest.y, k), z: lerp(waist.z, chest.z, k) };
    }
    const k = (t - 0.78) / 0.22;
    return { x: lerp(chest.x, neck.x, k), y: lerp(chest.y, neck.y, k), z: lerp(chest.z, neck.z, k) };
  };

  // Back ribs / spine depth offset
  const torsoHalfW = Math.max(8 * unit, Math.min(24 * unit, frame.shoulderWidthPx * 0.42 * (0.42 + 0.58 * front)));
  const hipHalfW = Math.max(7.5 * unit, Math.min(22 * unit, frame.hipWidthPx * 0.54 * (0.45 + 0.55 * front)));
  const backRibOffset = -yaw * 3.8 * unit;
  const frontRibOffset = yaw * 3.8 * unit;

  // 1. Far-side rib back arcs (gives authentic hollow ribcage depth)
  const ribTop = lerp(neck.y, chest.y, 0.32);
  const ribBot = lerp(chest.y, waist.y, 0.72);
  for (let i = 0; i < 6; i++) {
    const f = i / 5;
    const ry = lerp(ribTop, ribBot, f);
    const widthScale = Math.sin(Math.PI * (0.22 + f * 0.62)) * (1 - 0.14 * f);
    const w = torsoHalfW * (0.72 + 0.32 * widthScale);
    const p = spineAt(lerp(0.84, 0.42, f));
    const drop = (3.4 + 2.1 * f) * unit;
    ctx.beginPath();
    ctx.moveTo(p.x + backRibOffset * 0.7, ry - 0.8 * unit);
    ctx.bezierCurveTo(
      p.x - w * 0.92 + backRibOffset,
      ry - 0.2 * unit,
      p.x - w * 1.04,
      ry + drop * 0.65,
      p.x - w * 0.18 + frontRibOffset,
      ry + drop,
    );
    ctx.lineWidth = (2.6 - 0.25 * f) * unit + c.lw * 0.6;
    ctx.strokeStyle = c.ink;
    ctx.stroke();
    ctx.lineWidth = (2.1 - 0.22 * f) * unit;
    ctx.strokeStyle = back ? c.base : c.shade;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(p.x + backRibOffset * 0.7, ry - 0.8 * unit);
    ctx.bezierCurveTo(
      p.x + w * 0.92 + backRibOffset,
      ry - 0.2 * unit,
      p.x + w * 1.04,
      ry + drop * 0.65,
      p.x + w * 0.18 + frontRibOffset,
      ry + drop,
    );
    ctx.lineWidth = (2.6 - 0.25 * f) * unit + c.lw * 0.6;
    ctx.strokeStyle = c.ink;
    ctx.stroke();
    ctx.lineWidth = (2.1 - 0.22 * f) * unit;
    ctx.strokeStyle = back ? c.base : c.shade;
    ctx.stroke();
  }

  // 2. Vertebral column (neck down to sacrum)
  const vertebrae = 11;
  for (let i = vertebrae; i >= 0; i--) {
    const t = i / vertebrae;
    const p = spineAt(t);
    const vx = p.x + backRibOffset * (back ? -0.35 : 0.45);
    const vw = (i < 3 ? 4.4 : i < 7 ? 3.8 : 2.9) * unit;
    const vh = 2.6 * unit;
    ctx.beginPath();
    ctx.roundRect?.(vx - vw, p.y - vh * 0.5, vw * 2, vh, 1.2 * unit);
    if (!ctx.roundRect) ctx.rect(vx - vw, p.y - vh * 0.5, vw * 2, vh);
    ctx.fillStyle = back ? c.base : c.shade;
    ctx.fill();
    ctx.lineWidth = c.lw * 0.85;
    ctx.strokeStyle = c.ink;
    ctx.stroke();
    if (back) {
      drawJointKnob(ctx, vx, p.y, 1.1 * unit, 1.2 * unit, c);
    }
  }

  // 3. Front ribcage arcs + sternum (front/3-4) OR scapulae (back view)
  if (!back) {
    for (let i = 0; i < 6; i++) {
      const f = i / 5;
      const ry = lerp(ribTop, ribBot, f);
      const widthScale = Math.sin(Math.PI * (0.22 + f * 0.62)) * (1 - 0.14 * f);
      const w = torsoHalfW * (0.72 + 0.32 * widthScale);
      const p = spineAt(lerp(0.84, 0.42, f));
      const drop = (3.4 + 2.1 * f) * unit;
      const endX = i < 4 ? p.x + frontRibOffset : p.x + frontRibOffset;
      const sideReach = i === 5 ? 0.55 : i === 4 ? 0.36 : 0.18;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(p.x + s * w * 0.94, ry + drop * 0.36);
        ctx.quadraticCurveTo(p.x + s * w * 0.72 + frontRibOffset * 0.7, ry + drop * 1.02, endX + s * w * sideReach, ry + drop * 0.78);
        ctx.lineWidth = (2.7 - 0.25 * f) * unit + c.lw * 0.6;
        ctx.strokeStyle = c.ink;
        ctx.stroke();
        ctx.lineWidth = (2.1 - 0.22 * f) * unit;
        ctx.strokeStyle = c.base;
        ctx.stroke();
      }
    }

    // Sternum plate
    const stX = chest.x + frontRibOffset;
    const stTop = ribTop + 0.5 * unit;
    const stBot = lerp(ribTop, ribBot, 0.76);
    ctx.beginPath();
    ctx.moveTo(stX - 3.6 * unit * (0.55 + 0.45 * front), stTop);
    ctx.lineTo(stX + 3.6 * unit * (0.55 + 0.45 * front), stTop);
    ctx.lineTo(stX + 2.1 * unit * (0.55 + 0.45 * front), stBot - 3 * unit);
    ctx.lineTo(stX, stBot + 2.4 * unit);
    ctx.lineTo(stX - 2.1 * unit * (0.55 + 0.45 * front), stBot - 3 * unit);
    ctx.closePath();
    ctx.fillStyle = c.base;
    ctx.fill();
    ctx.lineWidth = c.lw * 0.9;
    ctx.strokeStyle = c.ink;
    ctx.stroke();
  } else {
    // Scapulae (shoulder blades) on the upper back
    for (const s of [-1, 1]) {
      const sh = s === -1 ? lSh : rSh;
      const sx = lerp(chest.x, sh.x, 0.56);
      const sy = lerp(chest.y, sh.y, 0.45) + 4 * unit;
      ctx.beginPath();
      ctx.moveTo(sx - s * 4.2 * unit * (0.5 + 0.5 * front), sy - 5.5 * unit);
      ctx.lineTo(sx + s * 4.6 * unit * (0.5 + 0.5 * front), sy - 4.5 * unit);
      ctx.lineTo(sx + s * 1.4 * unit * (0.5 + 0.5 * front), sy + 9.5 * unit);
      ctx.closePath();
      ctx.fillStyle = c.base;
      ctx.fill();
      ctx.lineWidth = c.lw * 0.85;
      ctx.strokeStyle = c.ink;
      ctx.stroke();
    }
  }

  // 4. Clavicles (collarbones)
  const notchX = lerp(chest.x, neck.x, 0.55) + frontRibOffset * 0.7;
  const notchY = lerp(chest.y, neck.y, 0.52);
  drawBoneShaft(ctx, notchX, notchY, lSh.x, lSh.y - 1.5 * unit, 2.2 * unit, 2.4 * unit, c);
  drawBoneShaft(ctx, notchX, notchY, rSh.x, rSh.y - 1.5 * unit, 2.2 * unit, 2.4 * unit, c);

  // 5. Pelvic girdle (iliac crests, sacrum, obturator hollows)
  const pMidX = (lHip.x + rHip.x) * 0.5;
  const pMidY = hips.y;
  const iliacTopY = pMidY - 12 * unit;
  const pubisY = pMidY + 8.5 * unit;

  ctx.beginPath();
  ctx.moveTo(pMidX, iliacTopY + 3 * unit);
  ctx.bezierCurveTo(
    pMidX + hipHalfW * 0.88,
    iliacTopY - 4 * unit,
    pMidX + hipHalfW * 1.24,
    pMidY - 2 * unit,
    pMidX + hipHalfW * 0.92,
    pMidY + 5 * unit,
  );
  ctx.quadraticCurveTo(pMidX + hipHalfW * 0.45, pubisY + 2 * unit, pMidX, pubisY);
  ctx.quadraticCurveTo(pMidX - hipHalfW * 0.45, pubisY + 2 * unit, pMidX - hipHalfW * 0.92, pMidY + 5 * unit);
  ctx.bezierCurveTo(
    pMidX - hipHalfW * 1.24,
    pMidY - 2 * unit,
    pMidX - hipHalfW * 0.88,
    iliacTopY - 4 * unit,
    pMidX,
    iliacTopY + 3 * unit,
  );
  ctx.closePath();
  ctx.fillStyle = c.base;
  ctx.fill();
  ctx.lineWidth = c.lw * 1.05;
  ctx.strokeStyle = c.ink;
  ctx.stroke();

  // Sacrum center shading & obturator foramina cutouts
  ctx.beginPath();
  ctx.moveTo(pMidX - 4.4 * unit, iliacTopY + 3 * unit);
  ctx.lineTo(pMidX + 4.4 * unit, iliacTopY + 3 * unit);
  ctx.lineTo(pMidX, pMidY + 2.5 * unit);
  ctx.closePath();
  ctx.fillStyle = back ? c.highlight : c.shade;
  ctx.fill();
  ctx.lineWidth = c.lw * 0.7;
  ctx.strokeStyle = c.ink;
  ctx.stroke();

  for (const s of [-1, 1]) {
    const ox = pMidX + s * hipHalfW * 0.42;
    const oy = pMidY + 3.2 * unit;
    ctx.beginPath();
    ctx.ellipse(ox, oy, Math.max(1.2, hipHalfW * 0.24), Math.max(1.4, 3.8 * unit), s * 0.32, 0, Math.PI * 2);
    ctx.fillStyle = c.deep;
    ctx.fill();
    ctx.lineWidth = c.lw * 0.75;
    ctx.strokeStyle = c.ink;
    ctx.stroke();
  }

  ctx.restore();
}

function drawSkeletalHand2D(
  ctx: CanvasRenderingContext2D,
  wrist: Rig2DPoint,
  elbow: Rig2DPoint,
  unit: number,
  colors: ReturnType<typeof boneColors>,
): void {
  const angle = Math.atan2(wrist.y - elbow.y, wrist.x - elbow.x);
  ctx.save();
  ctx.translate(wrist.x, wrist.y);
  ctx.rotate(angle);
  // Carpal wrist knob
  drawJointKnob(ctx, 1.4 * unit, 0, 2.5 * unit, 3.1 * unit, colors);
  // 4 metacarpals + slender phalanx tips
  for (let f = -1.5; f <= 1.5; f += 1) {
    const y0 = f * 1.45 * unit;
    const len1 = (4.8 - Math.abs(f) * 0.6) * unit;
    const len2 = (3.4 - Math.abs(f) * 0.45) * unit;
    const x1 = 2.6 * unit + len1;
    const y1 = y0 * 1.25;
    ctx.beginPath();
    ctx.moveTo(2.4 * unit, y0);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x1 + len2, y1 * 1.08);
    ctx.lineWidth = 1.65 * unit + colors.lw * 0.5;
    ctx.strokeStyle = colors.ink;
    ctx.stroke();
    ctx.lineWidth = 1.15 * unit;
    ctx.strokeStyle = colors.base;
    ctx.stroke();
  }
  // Thumb bone
  ctx.beginPath();
  ctx.moveTo(1.8 * unit, 2.4 * unit);
  ctx.lineTo(5.6 * unit, 4.9 * unit);
  ctx.lineWidth = 1.75 * unit + colors.lw * 0.45;
  ctx.strokeStyle = colors.ink;
  ctx.stroke();
  ctx.lineWidth = 1.2 * unit;
  ctx.strokeStyle = colors.base;
  ctx.stroke();
  ctx.restore();
}

/** Draw skeletal upper arm (humerus), paired forearm (radius + ulna), joints, and bony hand. */
export function drawSkeletonArm2D(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  side: 'l' | 'r',
  palette: RigPalette,
  style: ArtStylePreset,
): void {
  const c = boneColors(palette, style, frame.scalePx);
  const unit = frame.scalePx / 168;
  const upper: Rig2DBoneSegment = frame.bones[`${side}UpperArm`]!;
  const fore: Rig2DBoneSegment = frame.bones[`${side}ForeArm`]!;
  if (!upper || !fore) return;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  drawBoneShaft(ctx, upper.start.x, upper.start.y, upper.end.x, upper.end.y, 3.1 * unit, 2.8 * unit, c);

  // Paired radius & ulna forearm bones
  const fdx = fore.end.x - fore.start.x;
  const fdy = fore.end.y - fore.start.y;
  const flen = Math.max(1, Math.hypot(fdx, fdy));
  const nx = -fdy / flen;
  const ny = fdx / flen;
  const sep = 1.55 * unit;
  drawBoneShaft(
    ctx,
    fore.start.x + nx * sep * 0.9,
    fore.start.y + ny * sep * 0.9,
    fore.end.x + nx * sep * 0.65,
    fore.end.y + ny * sep * 0.65,
    1.55 * unit,
    1.3 * unit,
    c,
  );
  drawBoneShaft(
    ctx,
    fore.start.x - nx * sep * 0.9,
    fore.start.y - ny * sep * 0.9,
    fore.end.x - nx * sep * 0.65,
    fore.end.y - ny * sep * 0.65,
    1.4 * unit,
    1.15 * unit,
    c,
  );

  drawJointKnob(ctx, upper.start.x, upper.start.y, 3.4 * unit, 3.4 * unit, c);
  drawJointKnob(ctx, upper.end.x, upper.end.y, 3.0 * unit, 2.7 * unit, c);
  drawSkeletalHand2D(ctx, fore.end, fore.start, unit, c);

  ctx.restore();
}

/** Draw skeletal thigh (femur), kneecap (patella), paired shin (tibia + fibula), and bony foot. */
export function drawSkeletonLeg2D(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  side: 'l' | 'r',
  palette: RigPalette,
  style: ArtStylePreset,
  bareFoot: boolean,
): void {
  const c = boneColors(palette, style, frame.scalePx);
  const unit = frame.scalePx / 168;
  const thigh: Rig2DBoneSegment = frame.bones[`${side}Thigh`]!;
  const shin: Rig2DBoneSegment = frame.bones[`${side}Shin`]!;
  if (!thigh || !shin) return;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  drawBoneShaft(ctx, thigh.start.x, thigh.start.y, thigh.end.x, thigh.end.y, 3.8 * unit, 3.4 * unit, c);

  // Paired tibia (thicker medial) & fibula (slender lateral)
  const sdx = shin.end.x - shin.start.x;
  const sdy = shin.end.y - shin.start.y;
  const slen = Math.max(1, Math.hypot(sdx, sdy));
  const nx = -sdy / slen;
  const ny = sdx / slen;
  const lat = side === 'l' ? -1 : 1;
  drawBoneShaft(
    ctx,
    shin.start.x - nx * lat * 1.1 * unit,
    shin.start.y - ny * lat * 1.1 * unit,
    shin.end.x - nx * lat * 0.9 * unit,
    shin.end.y - ny * lat * 0.9 * unit,
    2.55 * unit,
    2.15 * unit,
    c,
  );
  drawBoneShaft(
    ctx,
    shin.start.x + nx * lat * 2.15 * unit,
    shin.start.y + ny * lat * 2.15 * unit,
    shin.end.x + nx * lat * 1.75 * unit,
    shin.end.y + ny * lat * 1.75 * unit,
    1.15 * unit,
    1.0 * unit,
    c,
  );

  // Hip head, knee condyles, patella kneecap, ankle knob
  drawJointKnob(ctx, thigh.start.x, thigh.start.y, 3.8 * unit, 3.8 * unit, c);
  drawJointKnob(ctx, thigh.end.x, thigh.end.y, 3.7 * unit, 3.1 * unit, c);
  if (!frame.isBackView) {
    drawJointKnob(ctx, thigh.end.x, thigh.end.y + 0.3 * unit, 2.0 * unit, 2.3 * unit, c);
  }
  drawJointKnob(ctx, shin.end.x, shin.end.y, 2.8 * unit, 2.5 * unit, c);

  if (bareFoot) {
    const dir = frame.facingSign;
    const fx = shin.end.x;
    const fy = shin.end.y + 1.5 * unit;
    ctx.beginPath();
    ctx.moveTo(fx - dir * 3 * unit, fy);
    ctx.lineTo(fx + dir * 10.5 * unit, fy + 2.8 * unit);
    ctx.lineTo(fx + dir * 9.5 * unit, fy + 4.8 * unit);
    ctx.lineTo(fx - dir * 3.8 * unit, fy + 4.1 * unit);
    ctx.closePath();
    ctx.fillStyle = c.base;
    ctx.fill();
    ctx.lineWidth = c.lw * 0.9;
    ctx.strokeStyle = c.ink;
    ctx.stroke();
    // Subtle toe divisions
    for (let t = 0; t < 2; t++) {
      ctx.beginPath();
      ctx.moveTo(fx + dir * (6 + t * 2) * unit, fy + 1.8 * unit);
      ctx.lineTo(fx + dir * (6.2 + t * 2) * unit, fy + 4.4 * unit);
      ctx.lineWidth = c.lw * 0.55;
      ctx.stroke();
    }
  }

  ctx.restore();
}

/** Draw an anatomical, yaw-aware 2D skull in the proper `head` draw-order pass. */
export function drawSkeletonSkull2D(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  palette: RigPalette,
  style: ArtStylePreset,
): void {
  const c = boneColors(palette, style, frame.scalePx);
  const r = frame.headRadiusPx;
  const yaw = Math.sin(frame.viewYawRad) * (frame.flipX ? -1 : 1);
  const front = Math.abs(Math.cos(frame.viewYawRad));
  const back = frame.isBackView;

  ctx.save();
  ctx.translate(frame.joints.head.x, frame.joints.head.y);
  ctx.rotate(clamp(frame.anchors.head.angleRad * 0.45, -0.4, 0.4));
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Mandible / lower jaw taper
  const jawX = yaw * r * 0.24;
  ctx.beginPath();
  ctx.moveTo(-r * 0.58, r * 0.08);
  ctx.bezierCurveTo(-r * 0.62, r * 0.72, jawX - r * 0.36, r * 1.04, jawX, r * 1.06);
  ctx.bezierCurveTo(jawX + r * 0.36, r * 1.04, r * 0.62, r * 0.72, r * 0.58, r * 0.08);
  ctx.closePath();
  ctx.fillStyle = back ? c.shade : c.base;
  ctx.fill();
  ctx.lineWidth = c.lw * 1.1;
  ctx.strokeStyle = c.ink;
  ctx.stroke();

  // Cranium dome + slight zygomatic cheek flare
  ctx.beginPath();
  ctx.moveTo(-r * 0.84, r * 0.06);
  ctx.bezierCurveTo(-r * 0.96, -r * 0.96, r * 0.96, -r * 0.96, r * 0.84, r * 0.06);
  ctx.quadraticCurveTo(r * 0.82, r * 0.42, r * 0.56, r * 0.54);
  ctx.quadraticCurveTo(0, r * 0.66, -r * 0.56, r * 0.54);
  ctx.quadraticCurveTo(-r * 0.82, r * 0.42, -r * 0.84, r * 0.06);
  ctx.closePath();
  ctx.fillStyle = c.base;
  ctx.fill();
  ctx.lineWidth = c.lw * 1.15;
  ctx.strokeStyle = c.ink;
  ctx.stroke();

  // Soft brow highlight
  ctx.beginPath();
  ctx.ellipse(-r * 0.22 + yaw * r * 0.14, -r * 0.48, r * 0.34, r * 0.18, -0.25, 0, Math.PI * 2);
  ctx.fillStyle = c.highlight;
  ctx.fill();

  if (!back) {
    const faceOffset = yaw * r * 0.46;
    // Orbital eye sockets
    for (const s of [-1, 1]) {
      const visibleSide = !frame.isSideView || s === frame.facingSign;
      if (!visibleSide) continue;
      const ex = faceOffset + s * r * 0.34 * (0.35 + 0.65 * front);
      const ey = r * 0.02;
      const erx = r * 0.23 * (0.55 + 0.45 * front);
      const ery = r * 0.24;
      ctx.beginPath();
      ctx.ellipse(ex, ey, erx, ery, s * 0.1, 0, Math.PI * 2);
      ctx.fillStyle = '#241c2c';
      ctx.fill();
      ctx.lineWidth = c.lw * 0.85;
      ctx.strokeStyle = c.ink;
      ctx.stroke();
    }

    // Piriform nasal cavity
    ctx.beginPath();
    ctx.moveTo(faceOffset, r * 0.18);
    ctx.lineTo(faceOffset - r * 0.11 * (0.4 + 0.6 * front), r * 0.44);
    ctx.quadraticCurveTo(faceOffset, r * 0.39, faceOffset + r * 0.11 * (0.4 + 0.6 * front), r * 0.44);
    ctx.closePath();
    ctx.fillStyle = '#2c2234';
    ctx.fill();

    // Teeth row across maxilla / mandible seam
    const tx0 = faceOffset - r * 0.32 * (0.45 + 0.55 * front);
    const tx1 = faceOffset + r * 0.32 * (0.45 + 0.55 * front);
    const ty = r * 0.68;
    ctx.beginPath();
    ctx.moveTo(tx0, ty);
    ctx.lineTo(tx1, ty);
    ctx.lineWidth = c.lw * 0.85;
    ctx.strokeStyle = c.ink;
    ctx.stroke();
    for (let i = 0; i <= 4; i++) {
      const tx = lerp(tx0, tx1, i / 4);
      ctx.beginPath();
      ctx.moveTo(tx, ty - r * 0.1);
      ctx.lineTo(tx, ty + r * 0.1);
      ctx.lineWidth = c.lw * 0.6;
      ctx.strokeStyle = c.ink;
      ctx.stroke();
    }
  } else {
    // Subtle occipital ridge line on back of skull
    ctx.beginPath();
    ctx.moveTo(-r * 0.32, r * 0.48);
    ctx.quadraticCurveTo(0, r * 0.36, r * 0.32, r * 0.48);
    ctx.lineWidth = c.lw * 0.7;
    ctx.strokeStyle = c.shade;
    ctx.stroke();
  }

  ctx.restore();
}
