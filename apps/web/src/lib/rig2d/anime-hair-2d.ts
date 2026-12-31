// Layered multi-lock anime hair renderer (back volume, face-framing side locks,
// sculpted bangs, angel-ring specular halo, strand highlights, and gentle sway).

import { gradeHex, type ArtStylePreset, type RigPalette } from '@lifesim/bundled';
import { headRollAngle, type Rig2DActorFrame } from './rig2d-skeleton';
import type { SurfaceLight } from './surface-light';
import { animeOutlineWidth, clamp, deriveShadowColor, mixHexColors, rgbaOf, shadeColor } from './anime-style-helpers';

function hairColors(palette: RigPalette, style: ArtStylePreset) {
  const base = gradeHex(palette.hair, style.render);
  const shadow = deriveShadowColor(base, style, 0.36);
  const ink = mixHexColors(shadow, style.render.lineColor, 0.58);
  const sheen = palette.hairHighlight ? gradeHex(palette.hairHighlight, style.render) : shadeColor(base, 1.42);
  return { base, shadow, ink, sheen };
}

/**
 * Draw back hair mass behind the neck/shoulders with gentle motion sway.
 */
export function drawAnimeBackHair(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  palette: RigPalette,
  hairFill: string | CanvasPattern,
  style: ArtStylePreset,
  surface?: SurfaceLight,
): void {
  const hs = (palette.hairStyle ?? 'short').toLowerCase();
  if (hs === 'buzz') return;
  const h = frame.joints.head;
  const r = frame.headRadiusPx;
  const { shadow, ink, sheen } = hairColors(palette, style);
  const outlineW = animeOutlineWidth(style, frame.scalePx) * (surface?.profile.line ?? 1);
  const sway = Math.sin(frame.elapsedSeconds * 1.8) * r * 0.08 - frame.dynamics.pelvisVelocityX * r * 0.25;

  ctx.save();
  ctx.translate(h.x, h.y);
  ctx.rotate(headRollAngle(frame, 0.38, 0.35));
  // Sweep the back mass behind the skull when the face turns into profile.
  const yaw = Math.sin(frame.headYawRad ?? frame.viewYawRad) * (frame.flipX ? -1 : 1);
  const sinPB = Math.sin(frame.viewPitchRad ?? 0);
  // Live2D vertical parallax: back mass drops behind the neck from below, tucks behind the crown from above.
  ctx.translate(-yaw * r * 0.34, -sinPB * r * 0.36);
  ctx.scale(1, clamp(1 - Math.abs(sinPB) * 0.24, 0.76, 1));
  ctx.fillStyle = hairFill;
  ctx.strokeStyle = ink;
  ctx.lineWidth = outlineW;

  ctx.beginPath();
  if (hs === 'long' || hs === 'wavy') {
    const drop = hs === 'long' ? r * 3.25 : r * 2.45;
    const wave = hs === 'wavy' ? r * 0.26 : r * 0.1;
    ctx.moveTo(-r * 1.06, -r * 0.25);
    ctx.bezierCurveTo(-r * 1.38, r * 0.85, -r * 1.24 - wave + sway * 0.5, drop * 0.68, -r * 0.96 + sway, drop);
    // Tapered anime hair tips along bottom edge
    ctx.quadraticCurveTo(-r * 0.52 + sway, drop + r * 0.34, -r * 0.18 + sway, drop + r * 0.06);
    ctx.quadraticCurveTo(sway, drop + r * 0.42, r * 0.24 + sway, drop + r * 0.08);
    ctx.quadraticCurveTo(r * 0.62 + sway, drop + r * 0.32, r * 0.96 + sway, drop);
    ctx.bezierCurveTo(r * 1.24 + wave + sway * 0.5, drop * 0.68, r * 1.38, r * 0.85, r * 1.06, -r * 0.25);
    ctx.bezierCurveTo(r, -r * 1.17, -r, -r * 1.17, -r * 1.06, -r * 0.25);
    ctx.closePath();
  } else if (hs === 'bob') {
    ctx.moveTo(-r * 1.12, -r * 0.25);
    ctx.bezierCurveTo(-r * 1.32, r * 0.55, -r * 1.18 + sway * 0.4, r * 1.48, -r * 0.62 + sway * 0.5, r * 1.46);
    ctx.quadraticCurveTo(sway * 0.5, r * 1.62, r * 0.62 + sway * 0.5, r * 1.46);
    ctx.bezierCurveTo(r * 1.18 + sway * 0.4, r * 1.48, r * 1.32, r * 0.55, r * 1.12, -r * 0.25);
    ctx.closePath();
  } else if (hs === 'curly') {
    const bumps = [
      [-1.08, 0.25, 0.56],
      [-1.02, 0.92, 0.54],
      [-0.55, 1.38, 0.52],
      [0, 1.48, 0.56],
      [0.55, 1.38, 0.52],
      [1.02, 0.92, 0.54],
      [1.08, 0.25, 0.56],
    ];
    for (const [bx, by, br] of bumps) {
      ctx.moveTo(bx! * r + sway * 0.35 + br! * r, by! * r);
      ctx.arc(bx! * r + sway * 0.35, by! * r, br! * r, 0, Math.PI * 2);
    }
  } else if (hs === 'bun') {
    const dir = frame.facingSign;
    ctx.arc(-dir * r * 0.42, -r * 1.08, r * 0.56, 0, Math.PI * 2);
    ctx.moveTo(r * 1.04, 0);
    ctx.arc(0, 0, r * 1.04, 0, Math.PI * 2);
  } else if (hs === 'braids') {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const y = r * (0.45 + i * 0.52);
        const x = side * r * (0.98 + i * 0.04) + sway * (0.25 + i * 0.2);
        ctx.moveTo(x + r * 0.28, y);
        ctx.ellipse(x, y, r * 0.28, r * 0.34, side * 0.14, 0, Math.PI * 2);
      }
    }
  } else {
    // short / side-part back nape contour
    ctx.moveTo(-r * 1.02, -r * 0.22);
    ctx.quadraticCurveTo(-r * 1.08, r * 0.65, -r * 0.52, r * 0.96);
    ctx.quadraticCurveTo(0, r * 1.08, r * 0.52, r * 0.96);
    ctx.quadraticCurveTo(r * 1.08, r * 0.65, r * 1.02, -r * 0.22);
    ctx.closePath();
  }

  ctx.fill();
  // Soft inner shadow behind neck
  ctx.save();
  ctx.clip();
  ctx.fillStyle = rgbaOf(shadow, 0.34);
  ctx.fillRect(-r * 1.5, r * 0.45, r * 3, r * 3.5);
  if (outlineW > 0) ctx.stroke();
  if (hs === 'wavy' || hs === 'long' || hs === 'bob') {
    const depth = ctx.createLinearGradient(-r, 0, r, r * 1.8);
    depth.addColorStop(0, rgbaOf(sheen, style.render.hairSheen * 0.48));
    depth.addColorStop(0.55, rgbaOf(shadow, 0.2));
    depth.addColorStop(1, rgbaOf(style.render.lineColor, 0.48));
    ctx.fillStyle = depth;
    ctx.fill();
    ctx.beginPath();
    for (let j = 0; j < style.render.hairStrands; j++) {
      const x = (j / Math.max(1, style.render.hairStrands - 1) - 0.5) * r * 1.84;
      ctx.moveTo(x * 0.7, 0);
      ctx.bezierCurveTo(x * 1.5, r, x * 1.52 + sway, r * 1.25, x + sway, r * 3.46);
    }
    ctx.strokeStyle = rgbaOf(style.render.rimColor, 0.21 * style.render.hairSheen);
    ctx.lineWidth = r * 0.027;
    ctx.stroke();
    ctx.strokeStyle = ink;
    ctx.lineWidth = outlineW;
  }
  ctx.restore();
  ctx.restore();
}

/**
 * Draw sculpted anime front hair crown, face-framing side locks, layered bangs, and specular halo.
 */
export function drawAnimeFrontHair(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  palette: RigPalette,
  hairFill: string | CanvasPattern,
  style: ArtStylePreset,
  surface?: SurfaceLight,
): void {
  const hs = (palette.hairStyle ?? 'short').toLowerCase();
  const h = frame.joints.head;
  const r = frame.headRadiusPx;
  const { shadow, ink, sheen } = hairColors(palette, style);
  const zScale = surface?.profile.zoomScale ?? 1;
  const outlineW = animeOutlineWidth(style, frame.scalePx) * (surface?.profile.line ?? 1);
  const headTilt = headRollAngle(frame, 0.38, 0.35);
  const sinYaw = Math.sin(frame.headYawRad ?? frame.viewYawRad) * (frame.flipX ? -1 : 1);
  const sway = Math.sin(frame.elapsedSeconds * 1.85 + 0.5) * r * 0.05;
  const isFullBack = frame.isBackView && !frame.lookBackActive;
  const sinP = Math.sin(frame.viewPitchRad ?? 0);
  const under = clamp(-sinP, 0, 1);
  const over = clamp(sinP, 0, 1);

  ctx.save();
  ctx.translate(h.x, h.y);
  ctx.rotate(headRollAngle(frame, 0.38, 0.35));
  ctx.rotate(headTilt);

  if (isFullBack) {
    // Full back hair crown with clean glossy halo & tapered strands
    ctx.beginPath();
    // Lift the lower hairline when seen from below so the nape shows.
    ctx.ellipse(0, -r * 0.04 - under * r * 0.14, r * 1.08, r * (1.08 - under * 0.14), 0, 0, Math.PI * 2);
    ctx.fillStyle = hairFill;
    ctx.fill();
    if (outlineW > 0) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = outlineW;
      ctx.stroke();
    }
    if (over > 0.18) {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.98);
      ctx.quadraticCurveTo(r * 0.04, -r * 0.6, 0, -r * 0.2);
      ctx.strokeStyle = rgbaOf(ink, 0.4 * over);
      ctx.lineWidth = Math.max(0.4 * zScale, outlineW * 0.7);
      ctx.stroke();
    }
    if (style.render.hairSheen > 0.1) {
      ctx.beginPath();
      ctx.arc(0, -r * 0.18 + sinP * r * 0.24, r * 0.72, Math.PI * 1.15, Math.PI * 1.85);
      ctx.strokeStyle = rgbaOf(sheen, style.render.hairSheen * 0.62);
      ctx.lineWidth = Math.max(1.8, r * 0.14);
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Subtle translucent bang shadow cast across the forehead (classic Modern Anime touch!)
  const bangShift = (-under * 0.3 + over * 0.22) * r;
  const crownY = -r * (1.24 - under * 0.24 + over * 0.14);
  if (hs !== 'buzz') {
    ctx.beginPath();
    ctx.moveTo(-r * 0.84, -r * 0.38 + bangShift);
    ctx.quadraticCurveTo(-r * 0.35, -r * 0.04 + bangShift, -r * 0.04, -r * 0.24 + bangShift);
    ctx.quadraticCurveTo(r * 0.34, -r * 0.02 + bangShift, r * 0.84, -r * 0.36 + bangShift);
    ctx.lineTo(r * 0.82, -r * 0.65 + bangShift);
    ctx.lineTo(-r * 0.82, -r * 0.65 + bangShift);
    ctx.closePath();
    ctx.fillStyle = rgbaOf(shadow, 0.16);
    ctx.fill();
  }

  // Main crown + smooth sweeping curved anime bangs & cheek-framing side locks (NO jagged sawtooth!)
  ctx.beginPath();
  if (hs === 'buzz') {
    ctx.arc(0, -r * 0.12, r * 0.96, Math.PI * 1.04, Math.PI * 1.96);
    ctx.quadraticCurveTo(0, -r * 0.58, -r * 0.96, -r * 0.12);
  } else if (Math.abs(sinYaw) > 0.74) {
    const d = Math.sign(sinYaw) * r;
    ctx.moveTo(-d, 0);
    ctx.bezierCurveTo(-d * 1.1, crownY * 1.19, d * 0.96, crownY * 1.16, d * 0.94, -r * 0.14 + bangShift * 0.6);
    ctx.quadraticCurveTo(d * 0.73, -r * 0.23, d * 0.54, -r * 0.51);
    ctx.quadraticCurveTo(d * 0.63, -r * 0.34, d * 0.69, -r * 0.26);
    ctx.quadraticCurveTo(d * 0.28, -r * 0.34, d * 0.14, -r * 0.58);
    ctx.quadraticCurveTo(d * 0.26, -r * 0.14, d * 0.13, r * 0.31);
    ctx.quadraticCurveTo(d * 0.05, -r * 0.14, -d * 0.29, -r * 0.12);
    ctx.quadraticCurveTo(-d * 0.36, r * 0.62, -d * 0.77, r * 0.97);
    ctx.quadraticCurveTo(-d, r * 0.57, -d, 0);
  } else {
    const partX = (hs === 'side-part' ? -0.32 : 0.08) * r + sinYaw * r * 0.18;
    const bangY = (hs === 'short' ? -r * 0.24 : -r * 0.12) + bangShift;
    const sideDrop = hs === 'long' || hs === 'wavy' ? r * 1.15 : hs === 'bob' ? r * 0.85 : r * 0.36;
    ctx.moveTo(-r * 1.0, -r * 0.04);
    ctx.bezierCurveTo(-r * 1.12, crownY, r * 1.12, crownY, r * 1.0, -r * 0.04);
    // Right flowing cheek-framing lock
    ctx.bezierCurveTo(r * 1.02 + sway, r * 0.38, r * 0.94 + sway, sideDrop * 0.78, r * 0.8 + sway, sideDrop);
    ctx.quadraticCurveTo(r * 0.74, r * 0.22, r * 0.66, bangY - r * 0.04);
    // Smooth sweeping anime fringe curves parting softly across forehead
    ctx.bezierCurveTo(r * 0.44, bangY + r * 0.14, partX + r * 0.24, bangY + r * 0.1, partX + r * 0.06, bangY - r * 0.26);
    ctx.bezierCurveTo(partX - r * 0.14, bangY + r * 0.12, -r * 0.42, bangY + r * 0.14, -r * 0.66, bangY - r * 0.04);
    // Left flowing cheek-framing lock
    ctx.quadraticCurveTo(-r * 0.74, r * 0.22, -r * 0.8 + sway, sideDrop);
    ctx.bezierCurveTo(-r * 0.94 + sway, sideDrop * 0.78, -r * 1.02 + sway, r * 0.38, -r * 1.0, -r * 0.04);
  }
  ctx.closePath();

  ctx.fillStyle = hairFill;
  ctx.fill();

  // Clip inside hair crown for gradient shading, angel-ring halo & strand highlights
  ctx.save();
  ctx.clip();
  const hGrad = ctx.createLinearGradient(0, -r * 1.2, 0, r * 0.8);
  hGrad.addColorStop(0, rgbaOf(sheen, 0.14));
  hGrad.addColorStop(0.55, 'rgba(0,0,0,0)');
  hGrad.addColorStop(1, rgbaOf(shadow, 0.32));
  ctx.fillStyle = hGrad;
  ctx.fillRect(-r * 1.4, -r * 1.4, r * 2.8, r * 2.8);

  // Glossy anime angel-ring specular halo (damped slightly if hygienePct < 35)
  const effSheen = style.render.hairSheen * (1 - frame.vitals.unkempt * 0.45);
  if (effSheen > 0.1 && hs !== 'buzz') {
    ctx.beginPath();
    ctx.arc(sinYaw * r * 0.15, -r * 0.26 + sinP * r * 0.24, r * 0.78, Math.PI * 1.18, Math.PI * 1.82);
    ctx.strokeStyle = rgbaOf(sheen, effSheen * (style.render.cel ? 0.78 : 0.56));
    ctx.lineWidth = Math.max(1.6, r * (style.render.cel ? 0.16 : 0.12));
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Top-down crown parting + broadened gloss when the camera looks down on the head
  if (over > 0.22 && hs !== 'buzz') {
    const partX = (hs === 'side-part' ? -0.32 : 0.08) * r + sinYaw * r * 0.18;
    ctx.beginPath();
    ctx.moveTo(partX * 0.4, crownY * 0.8);
    ctx.quadraticCurveTo(partX * 0.9, crownY * 0.45, partX, -r * 0.3 + bangShift);
    ctx.strokeStyle = rgbaOf(ink, 0.42 * over);
    ctx.lineWidth = Math.max(0.4 * zScale, outlineW * 0.68);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(sinYaw * r * 0.12, -r * 0.55, r * 0.58, r * 0.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = rgbaOf(sheen, 0.12 * over * (1 + style.render.hairSheen));
    ctx.fill();
  }

  // Fine hair strand flow lines
  const strands = Math.min(6, style.render.hairStrands);
  if (strands > 0 && hs !== 'buzz') {
    ctx.strokeStyle = rgbaOf(ink, 0.28);
    ctx.lineWidth = Math.max(0.28 * zScale, outlineW * 0.5);
    for (let i = 0; i < strands; i++) {
      const t = (i + 1) / (strands + 1) - 0.5;
      const sx = t * r * 1.45;
      ctx.beginPath();
      ctx.moveTo(sx * 0.5, -r * 0.95);
      ctx.quadraticCurveTo(sx * 1.05, -r * 0.52, sx * 0.92, -r * 0.12);
      ctx.stroke();
    }
  }
  ctx.restore();

  if (outlineW > 0) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = outlineW;
    ctx.stroke();
  }

  // Subtle tousled stray hair ahoge when low hygiene/tired
  if (frame.showVitalsFx && frame.vitals.unkempt > 0.4 && hs !== 'buzz') {
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.04);
    ctx.quadraticCurveTo(r * 0.22, -r * 1.42, r * 0.45, -r * 1.18);
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(0.55 * zScale, outlineW * 0.95);
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  ctx.restore();
}
