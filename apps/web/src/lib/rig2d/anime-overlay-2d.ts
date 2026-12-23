import type { ArtStylePreset, RigPalette } from '@lifesim/bundled';
import { drawOpenPose2D, type ScreenJoint2D } from '../rig3d/multipass-ai-renderer';
import { resolveEffectiveFlat2DStyle, type Flat2DRenderStyle } from '../rig3d/flat-anime-uniforms';
import { resolveStyleProfile } from '../rig3d/style-profile';
import type { FullAnimationInput, HumanoidJointKey } from '../rig3d/rig3d-types';
import { resolveRig2DVitals } from './rig2d-skeleton';
import type { Flat2DFramingMode } from './flat-anime-camera';

export interface FlatAnimeOverlayOptions {
  width: number;
  height: number;
  palette: RigPalette;
  joints2D: Partial<Record<HumanoidJointKey, ScreenJoint2D>>;
  elapsedSeconds: number;
  yawDeg: number;
  pitchDeg?: number;
  framingMode: Flat2DFramingMode;
  showVitalsFx: boolean;
  showSkeleton: boolean;
  showGroundShadow?: boolean;
  renderStyle?: Flat2DRenderStyle;
  transparentBackdrop?: boolean;
  skipHudOverlays?: boolean;
  playerLabel?: string;
  accent?: string;
  style?: ArtStylePreset;
  animationState?: Partial<FullAnimationInput>;
}

function clamp(n: number, lo: number, hi: number): number {
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo;
}

function drawFourPointSparkle(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, alpha: number, color: string) {
  if (alpha <= 0.02 || radius <= 0.5) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.fillStyle = color;
  ctx.beginPath();
  const inner = radius * 0.24;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const r = i % 2 === 0 ? radius : inner;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Render joint-locked 2D anime expressiveness (cheek blush hash marks, exertion sweat drop,
 * fatigue/stress cues, flow sparkles, VN nameplate framing, and optional OpenPose skeleton)
 * directly aligned atop the orthographic 2.5D Flat-Anime WebGL frame.
 */
export function renderFlatAnimeOverlay2D(ctx: CanvasRenderingContext2D, opts: FlatAnimeOverlayOptions): void {
  const { width, height, palette, joints2D, elapsedSeconds, yawDeg, pitchDeg = 0, framingMode, showVitalsFx, showSkeleton } = opts;
  ctx.clearRect(0, 0, width, height);
  if (width < 8 || height < 8) return;

  const vitals = resolveRig2DVitals(palette, opts.animationState);
  const yawNorm = ((((yawDeg % 360) + 540) % 360) - 180) * (Math.PI / 180);
  const frontFacing = Math.cos(yawNorm);
  const sideFacing = Math.sin(yawNorm);

  // 1. Crisp elliptical 2D anime floor contact shadow beneath ankles in full/chibi views
  const lAnkle = joints2D.lAnkle;
  const rAnkle = joints2D.rAnkle;
  if (opts.showGroundShadow !== false && framingMode !== 'vn-portrait' && Math.abs(pitchDeg) < 35 && lAnkle?.visible && rAnkle?.visible) {
    const cx = (lAnkle.x + rAnkle.x) * 0.5;
    const footY = Math.max(lAnkle.y, rAnkle.y) + clamp(height * 0.015, 2, 10);
    const spanX = clamp(Math.abs(lAnkle.x - rAnkle.x) * 0.85 + height * 0.08, 22, width * 0.34);
    const spanY = clamp(spanX * 0.22, 4, 16);
    if (footY < height + 10) {
      ctx.save();
      ctx.fillStyle = 'rgba(10, 12, 22, 0.34)';
      ctx.beginPath();
      ctx.ellipse(cx, footY, spanX, spanY, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 2. Joint-locked 2D anime vitals FX anchored to live projected head & facial landmarks
  const lEye = joints2D.lEye;
  const rEye = joints2D.rEye;
  const nose = joints2D.nose;
  const head = joints2D.head;
  const neck = joints2D.neck;

  let headPx = 0;
  if (lEye?.visible && rEye?.visible) {
    const eyeSpan = Math.hypot(lEye.x - rEye.x, lEye.y - rEye.y);
    headPx = clamp(eyeSpan / Math.max(0.22, Math.abs(frontFacing) * 0.28 + 0.1), 18, width * 0.72);
  } else if (head?.visible && neck?.visible) {
    headPx = clamp(Math.hypot(head.x - neck.x, head.y - neck.y) * 1.55, 18, width * 0.72);
  }

  const anchorFaceX = nose?.visible ? nose.x : head?.visible ? head.x : lEye?.visible && rEye?.visible ? (lEye.x + rEye.x) * 0.5 : 0;
  const anchorFaceY = nose?.visible ? nose.y : head?.visible ? head.y : lEye?.visible && rEye?.visible ? (lEye.y + rEye.y) * 0.5 : 0;

  const styleProfile = opts.style ? resolveStyleProfile(opts.style.render) : null;
  const effectiveRenderStyle = styleProfile
    ? resolveEffectiveFlat2DStyle(opts.renderStyle ?? 'auto', styleProfile)
    : opts.renderStyle && opts.renderStyle !== 'auto'
      ? opts.renderStyle
      : 'cel';
  const overlayPass =
    opts.renderStyle && opts.renderStyle !== 'auto'
      ? effectiveRenderStyle === 'watercolor'
        ? 'watercolor-paper'
        : effectiveRenderStyle === 'comic-halftone'
          ? 'comic-frame'
          : 'none'
      : (styleProfile?.overlayPass ??
        (effectiveRenderStyle === 'watercolor' ? 'watercolor-paper' : effectiveRenderStyle === 'comic-halftone' ? 'comic-frame' : 'none'));

  if (showVitalsFx && headPx >= 18) {
    const expr = palette.expression ?? 'calm';
    const expressBlush = expr === 'flustered' || expr === 'shy' || expr === 'happy' || expr === 'loving' || expr === 'warm';
    const blushLevel = clamp(Math.max(vitals.flushStrength, expressBlush ? 0.56 : 0), 0, 1);

    // Cheek blush glow + diagonal /// anime strokes when front/3-4 facing
    if (frontFacing > 0.12 && blushLevel > 0.14) {
      const cheeks: Array<{ x: number; y: number; weight: number }> = [];
      if (lEye?.visible && nose?.visible) {
        cheeks.push({ x: lEye.x + sideFacing * headPx * 0.02, y: lEye.y + headPx * 0.14, weight: clamp(0.68 + sideFacing * 0.32, 0.38, 1) });
      }
      if (rEye?.visible && nose?.visible) {
        cheeks.push({ x: rEye.x + sideFacing * headPx * 0.02, y: rEye.y + headPx * 0.14, weight: clamp(0.68 - sideFacing * 0.32, 0.38, 1) });
      }

      for (const cheek of cheeks) {
        if (cheek.x < -20 || cheek.x > width + 20 || cheek.y < -20 || cheek.y > height + 20) continue;
        const rx = headPx * 0.135 * clamp(frontFacing * 1.1, 0.48, 1);
        const ry = headPx * 0.075;
        const grad = ctx.createRadialGradient(cheek.x, cheek.y, 0, cheek.x, cheek.y, rx * 1.45);
        grad.addColorStop(0, `rgba(242, 92, 122, ${(0.44 * blushLevel * cheek.weight * frontFacing).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(242, 92, 122, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(cheek.x, cheek.y, rx * 1.45, ry * 1.45, 0, 0, Math.PI * 2);
        ctx.fill();

        if (headPx >= 32 && blushLevel > 0.22) {
          ctx.save();
          ctx.strokeStyle = `rgba(220, 62, 96, ${(0.72 * blushLevel * cheek.weight * frontFacing).toFixed(3)})`;
          ctx.lineWidth = clamp(headPx * 0.022, 1.3, 3.0);
          ctx.lineCap = 'round';
          const step = rx * 0.48;
          const strokeLen = ry * 1.05;
          for (let i = -1; i <= 1; i++) {
            const sx = cheek.x + i * step;
            const sy = cheek.y;
            ctx.beginPath();
            ctx.moveTo(sx - strokeLen * 0.35, sy + strokeLen * 0.55);
            ctx.lineTo(sx + strokeLen * 0.35, sy - strokeLen * 0.55);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    }

    // Exertion anime temple sweat drop
    if (frontFacing > -0.18 && vitals.sweatStrength > 0.16) {
      const refEye = sideFacing >= 0 ? (rEye?.visible ? rEye : lEye) : lEye?.visible ? lEye : rEye;
      const sx = refEye ? refEye.x + (sideFacing >= 0 ? -1 : 1) * headPx * 0.24 : anchorFaceX + headPx * 0.34;
      const syBase = refEye ? refEye.y - headPx * 0.08 : anchorFaceY - headPx * 0.16;
      const slide = ((elapsedSeconds * 0.55) % 1) * headPx * 0.06;
      const sy = syBase + slide;
      const dropR = clamp(headPx * 0.068, 2.8, 11);

      ctx.save();
      ctx.globalAlpha = clamp(vitals.sweatStrength * 0.92, 0.35, 0.95);
      ctx.fillStyle = '#bae6fd';
      ctx.strokeStyle = '#0f3b5c';
      ctx.lineWidth = clamp(dropR * 0.22, 0.9, 1.8);
      ctx.beginPath();
      ctx.moveTo(sx, sy - dropR * 1.45);
      ctx.bezierCurveTo(sx + dropR * 0.95, sy - dropR * 0.15, sx + dropR * 0.95, sy + dropR, sx, sy + dropR);
      ctx.bezierCurveTo(sx - dropR * 0.95, sy + dropR, sx - dropR * 0.95, sy - dropR * 0.15, sx, sy - dropR * 1.45);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(sx - dropR * 0.25, sy + dropR * 0.2, dropR * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Fatigue under-eye crescents when energy is low
    if (frontFacing > 0.22 && vitals.tiredness > 0.38) {
      ctx.save();
      ctx.strokeStyle = `rgba(94, 80, 128, ${(0.45 * vitals.tiredness * frontFacing).toFixed(3)})`;
      ctx.lineWidth = clamp(headPx * 0.015, 0.9, 2);
      ctx.lineCap = 'round';
      for (const eye of [lEye, rEye]) {
        if (!eye?.visible) continue;
        const ew = headPx * 0.095;
        ctx.beginPath();
        ctx.arc(eye.x, eye.y + headPx * 0.055, ew, 0.25, Math.PI - 0.25);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Subtle stress anime cross-mark when stress is elevated
    if (frontFacing > 0.15 && vitals.stressCue > 0.54 && headPx >= 40) {
      const refEye = lEye?.visible ? lEye : rEye;
      if (refEye) {
        const vx = refEye.x + headPx * 0.24;
        const vy = refEye.y - headPx * 0.28;
        const sz = clamp(headPx * 0.065, 3, 9) * (0.9 + 0.1 * Math.sin(elapsedSeconds * 8));
        ctx.save();
        ctx.strokeStyle = `rgba(244, 63, 94, ${(0.72 * vitals.stressCue).toFixed(3)})`;
        ctx.lineWidth = clamp(sz * 0.22, 1, 2);
        ctx.lineCap = 'round';
        for (const [dx, dy] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ] as const) {
          ctx.beginPath();
          ctx.moveTo(vx + dx * sz * 0.25, vy + dy * sz * 0.9);
          ctx.quadraticCurveTo(vx + dx * sz * 0.22, vy + dy * sz * 0.22, vx + dx * sz * 0.9, vy + dy * sz * 0.25);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Flow-state four-point anime sparkles around head/shoulders
    if (vitals.flowAura) {
      const centerX = head?.visible ? head.x : anchorFaceX || width * 0.5;
      const centerY = head?.visible ? head.y - headPx * 0.18 : anchorFaceY || height * 0.28;
      const offsets = [
        { ox: -headPx * 0.68, oy: -headPx * 0.42, r: clamp(headPx * 0.08, 3.5, 9), phase: 0 },
        { ox: headPx * 0.72, oy: -headPx * 0.26, r: clamp(headPx * 0.065, 3, 7.5), phase: 2.1 },
        { ox: headPx * 0.48, oy: -headPx * 0.64, r: clamp(headPx * 0.055, 2.5, 6.5), phase: 4.2 },
      ];
      for (const sp of offsets) {
        const pulse = 0.45 + 0.55 * Math.sin(elapsedSeconds * 3.1 + sp.phase);
        drawFourPointSparkle(ctx, centerX + sp.ox, centerY + sp.oy - pulse * 3, sp.r * (0.7 + 0.35 * pulse), pulse * 0.9, '#fde68a');
      }
    }
  }

  // 3. VN Bust / Portrait card vignette & style borders
  if (framingMode === 'vn-portrait') {
    const gradTop = ctx.createLinearGradient(0, 0, 0, Math.min(48, height * 0.16));
    gradTop.addColorStop(0, 'rgba(8, 10, 18, 0.48)');
    gradTop.addColorStop(1, 'rgba(8, 10, 18, 0)');
    ctx.fillStyle = gradTop;
    ctx.fillRect(0, 0, width, Math.min(48, height * 0.16));

    const botH = Math.min(58, height * 0.22);
    const gradBot = ctx.createLinearGradient(0, height - botH, 0, height);
    gradBot.addColorStop(0, 'rgba(8, 10, 18, 0)');
    gradBot.addColorStop(1, 'rgba(8, 10, 18, 0.72)');
    ctx.fillStyle = gradBot;
    ctx.fillRect(0, height - botH, width, botH);
  }

  if (overlayPass === 'watercolor-paper' && !opts.transparentBackdrop) {
    ctx.save();
    const borderGrad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.35,
      width * 0.5,
      height * 0.5,
      Math.hypot(width, height) * 0.56,
    );
    borderGrad.addColorStop(0, 'rgba(255, 242, 224, 0)');
    borderGrad.addColorStop(1, 'rgba(64, 42, 28, 0.24)');
    ctx.fillStyle = borderGrad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  } else if (overlayPass === 'comic-frame' && !opts.transparentBackdrop) {
    drawComicHalftoneOverlay2D(ctx, width, height);
  }

  if (!opts.skipHudOverlays) {
    renderFlatAnimeHudOverlay2D(ctx, opts);
  }
}

/**
 * Draw crisp graphic-novel panel borders plus corner/edge Ben-Day halftone dot screening
 * so Comic Halftone reads unmistakably at stage scale across 3D, 2.5D, and 2D renderers.
 */
export function drawComicHalftoneOverlay2D(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  if (width < 16 || height < 16) return;
  ctx.save();
  const spacing = 8;
  const maxReach = Math.min(width, height) * 0.28;
  ctx.fillStyle = 'rgba(14, 12, 24, 0.30)';
  ctx.beginPath();
  for (let row = 0, y = 4; y < height - 4; row++, y += spacing) {
    const xOff = (row & 1) * (spacing * 0.5);
    const dyEdge = Math.min(y, height - y);
    for (let x = 4 + xOff; x < width - 4; x += spacing) {
      const dxEdge = Math.min(x, width - x);
      const dEdge = Math.min(dxEdge, dyEdge);
      const dCorner = Math.min(Math.hypot(x, y), Math.hypot(width - x, y), Math.hypot(x, height - y), Math.hypot(width - x, height - y));
      const edgeT = Math.max(0, 1 - dEdge / (maxReach * 0.62));
      const cornerT = Math.max(0, 1 - dCorner / (maxReach * 1.45));
      const strength = Math.max(edgeT * 0.72, cornerT);
      if (strength <= 0.14) continue;
      const r = strength * 2.45;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
  }
  ctx.fill();

  ctx.strokeStyle = 'rgba(16, 14, 24, 0.92)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, width - 4, height - 4);
  ctx.strokeStyle = 'rgba(245, 240, 228, 0.28)';
  ctx.lineWidth = 1;
  ctx.strokeRect(6.5, 6.5, width - 13, height - 13);
  ctx.restore();
}

/**
 * Draw crisp HUD overlays (VN nameplate pill + OpenPose skeleton guide).
 * Separated so pixel-art shader passes can run before HUD overlays without pixelating UI text.
 */
export function renderFlatAnimeHudOverlay2D(ctx: CanvasRenderingContext2D, opts: FlatAnimeOverlayOptions): void {
  const { width, height, palette, joints2D, framingMode, showSkeleton } = opts;
  if (width < 8 || height < 8) return;

  if (framingMode === 'vn-portrait') {
    const rawName = (opts.playerLabel || palette.displayName || '').trim();
    if (rawName) {
      const name = rawName.slice(0, 22);
      ctx.save();
      ctx.font = '600 12px system-ui, -apple-system, sans-serif';
      const padX = 10;
      const textW = ctx.measureText(name).width;
      const boxW = Math.min(width - 20, textW + padX * 2 + 8);
      const boxH = 22;
      const bx = 10;
      const by = height - boxH - 26;
      ctx.fillStyle = 'rgba(13, 17, 28, 0.84)';
      ctx.strokeStyle = opts.accent || '#f5b942';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = opts.accent || '#f5b942';
      ctx.fillRect(bx + 5, by + 5, 3, boxH - 10);
      ctx.fillStyle = '#f8fafc';
      ctx.textBaseline = 'middle';
      ctx.fillText(name, bx + 13, by + boxH * 0.5 + 0.5, boxW - 18);
      ctx.restore();
    }
  }

  if (showSkeleton) {
    ctx.save();
    ctx.globalAlpha = 0.85;
    drawOpenPose2D(ctx, joints2D, width, height, false);
    ctx.restore();
  }
}
