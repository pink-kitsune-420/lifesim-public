import { applyPixelArtPass, pixelArtTargetHeight } from '../../lib/rig2d';
import type { RenderStyleOverlayPass } from '../../lib/rig3d/render-styles';
import type { RoomTemplateKind, RoomThemePalette } from '../../lib/world/room-architect';
import type { WorldFurnitureLandmark } from './world-stage-state';
import { roomMeterToSideScreen } from './world-stage-state';
import type { WorldAABB } from '../../lib/world/world-interfaces';

function drawWindowSky(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  sky: { top: string; horizon: string },
  trimHex: string,
  daylight01: number,
) {
  ctx.save();
  const skyGrad = ctx.createLinearGradient(0, y, 0, y + h);
  skyGrad.addColorStop(0, sky.top);
  skyGrad.addColorStop(1, sky.horizon);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(x, y, w, h);

  // Subtle sun or moon disc
  const discX = x + w * (0.28 + daylight01 * 0.45);
  const discY = y + h * (0.65 - daylight01 * 0.4);
  ctx.fillStyle = daylight01 > 0.3 ? 'rgba(255, 248, 214, 0.85)' : 'rgba(226, 232, 240, 0.72)';
  ctx.beginPath();
  ctx.arc(discX, discY, Math.max(5, h * 0.1), 0, Math.PI * 2);
  ctx.fill();

  // Window frame & mullions
  ctx.strokeStyle = trimHex;
  ctx.lineWidth = 4;
  ctx.strokeRect(x, y, w, h);
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y);
  ctx.lineTo(x + w / 2, y + h);
  ctx.moveTo(x, y + h * 0.56);
  ctx.lineTo(x + w, y + h * 0.56);
  ctx.stroke();
  ctx.restore();
}

/** Draw a layered side-view room/sky backdrop with subtle parallax offset. */
export function drawSideBackdrop2D(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  theme: RoomThemePalette;
  templateKind: RoomTemplateKind;
  sky: { top: string; horizon: string };
  daylight01: number;
  bounds: WorldAABB;
  landmarks: readonly WorldFurnitureLandmark[];
  cameraOffsetX?: number;
  vnMode?: boolean;
}) {
  const { ctx, width, height, theme, templateKind, sky, daylight01, bounds, landmarks, cameraOffsetX = 0, vnMode = false } = params;
  const horizonY = vnMode ? height * 0.74 : height * 0.63;

  ctx.save();
  if (theme.isOutdoor) {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
    skyGrad.addColorStop(0, sky.top);
    skyGrad.addColorStop(1, sky.horizon);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, horizonY);

    // Distant skyline silhouettes (parallax)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    const par = -(cameraOffsetX * 0.12) % 160;
    for (let x = par - 160; x < width + 160; x += 160) {
      ctx.fillRect(x, horizonY - 88, 42, 88);
      ctx.fillRect(x + 48, horizonY - 62, 54, 62);
      ctx.fillRect(x + 108, horizonY - 104, 46, 104);
    }

    // Ground strip
    const grdGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    grdGrad.addColorStop(0, theme.floorHex);
    grdGrad.addColorStop(1, theme.floorAccentHex);
    ctx.fillStyle = grdGrad;
    ctx.fillRect(0, horizonY, width, height - horizonY);
  } else {
    // Back wall with subtle vertical lighting falloff
    const wallGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
    wallGrad.addColorStop(0, theme.wallHex);
    wallGrad.addColorStop(1, theme.ceilingHex === '#ffffff' ? theme.wallHex : '#1f2937');
    ctx.fillStyle = theme.wallHex;
    ctx.fillRect(0, 0, width, horizonY);
    ctx.fillStyle = `rgba(15, 23, 42, ${(1 - daylight01) * 0.28})`;
    ctx.fillRect(0, 0, width, horizonY);

    // Upper crown molding & wainscoting band
    ctx.fillStyle = theme.trimHex;
    ctx.globalAlpha = 0.72;
    ctx.fillRect(0, 0, width, 10);
    ctx.fillRect(0, horizonY - 16, width, 16);
    ctx.globalAlpha = 0.2;
    ctx.fillRect(0, horizonY - 54, width, 38);
    ctx.globalAlpha = 1;

    // Parallax window(s)
    if (theme.hasWindow) {
      const winW = Math.min(180, width * 0.22);
      const winH = Math.min(145, horizonY * 0.56);
      const winY = horizonY * 0.16;
      const off = -cameraOffsetX * 0.08;
      if (width > 560) {
        drawWindowSky(ctx, width * 0.2 + off, winY, winW, winH, sky, theme.trimHex, daylight01);
        drawWindowSky(ctx, width * 0.62 + off, winY, winW, winH, sky, theme.trimHex, daylight01);
      } else {
        drawWindowSky(ctx, width * 0.5 - winW / 2 + off, winY, winW, winH, sky, theme.trimHex, daylight01);
      }
    }

    // Room-specific ambient wall details
    if (templateKind === 'cafe' || templateKind === 'bar') {
      const signW = Math.min(130, width * 0.24);
      const sx = width * 0.5 - signW / 2 - cameraOffsetX * 0.1;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(sx, horizonY * 0.18, signW, 44);
      ctx.strokeStyle = theme.trimHex;
      ctx.lineWidth = 2;
      ctx.strokeRect(sx, horizonY * 0.18, signW, 44);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(sx + 10, horizonY * 0.18 + 12, signW * 0.55, 3);
      ctx.fillRect(sx + 10, horizonY * 0.18 + 22, signW * 0.4, 3);
      ctx.fillRect(sx + 10, horizonY * 0.18 + 31, signW * 0.65, 3);
    }

    // Floor with perspective lines
    const flGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    flGrad.addColorStop(0, theme.floorHex);
    flGrad.addColorStop(1, theme.floorAccentHex);
    ctx.fillStyle = flGrad;
    ctx.fillRect(0, horizonY, width, height - horizonY);

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.lineWidth = 1;
    const step = templateKind === 'bathroom' || templateKind === 'kitchen' || templateKind === 'clinic' ? 42 : 68;
    const par = -(cameraOffsetX * 0.35) % step;
    for (let x = par - step; x < width + step; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, horizonY);
      ctx.lineTo(x + (x - width / 2) * 0.32, height);
      ctx.stroke();
    }
    for (let i = 1; i <= 3; i++) {
      const y = horizonY + ((height - horizonY) * i) / 4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Optional rug
    if (theme.rugHex && !vnMode) {
      const rw = width * 0.5;
      const rx = width * 0.5 - rw / 2 - cameraOffsetX * 0.25;
      ctx.fillStyle = theme.rugHex;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.moveTo(rx + 28, horizonY + 18);
      ctx.lineTo(rx + rw - 28, horizonY + 18);
      ctx.lineTo(rx + rw + 20, height - 22);
      ctx.lineTo(rx - 20, height - 22);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  // Subtle furniture landmarks behind actors in side-scroller mode
  if (!vnMode) {
    for (const lm of landmarks) {
      if (lm.stationId && lm.kind === 'mat') continue;
      const pos = roomMeterToSideScreen(lm.x, lm.z, bounds, width, height, cameraOffsetX);
      const pw = Math.max(28, lm.w * 48 * pos.depthScale);
      const ph = Math.max(18, lm.height * 66 * pos.depthScale);
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.fillRect(pos.sx - pw / 2 + 2, pos.sy - 4, pw, 8);
      ctx.fillStyle = lm.colorHex;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(pos.sx - pw / 2, pos.sy - ph, pw, ph);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(pos.sx - pw / 2, pos.sy - ph, pw, ph);
      ctx.globalAlpha = 1;
      if (lm.kind === 'counter' || lm.kind === 'desk' || lm.kind === 'game-table' || lm.kind === 'card-table') {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.fillRect(pos.sx - pw / 2, pos.sy - ph, pw, 6);
      }
      ctx.restore();
    }
  } else {
    // Gentle atmospheric vignette for VN legibility
    const vig = ctx.createLinearGradient(0, height * 0.52, 0, height);
    vig.addColorStop(0, 'rgba(15, 23, 42, 0)');
    vig.addColorStop(1, 'rgba(15, 23, 42, 0.58)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, height * 0.52, width, height * 0.48);
  }

  ctx.restore();
}

/** Apply active RenderStyle post-finish (`pixel-retro`, `pixel-modern`, `watercolor-paper`, `comic-frame`) to a 2D stage canvas. */
export function applyWorldStyleFinish2D(
  srcCanvas: HTMLCanvasElement,
  overlayPass: RenderStyleOverlayPass,
  width: number,
  height: number,
  framing: 'auto' | 'vn-portrait' | 'chibi' = 'auto',
) {
  if (overlayPass === 'pixel-retro' || overlayPass === 'pixel-modern') {
    const preset = overlayPass === 'pixel-modern' ? 'modern' : 'retro';
    applyPixelArtPass(srcCanvas, srcCanvas, {
      preset,
      targetHeight: pixelArtTargetHeight(preset, framing),
      transparent: false,
    });
    return;
  }
  const ctx = srcCanvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.setTransform(srcCanvas.width / Math.max(1, width), 0, 0, srcCanvas.height / Math.max(1, height), 0, 0);
  if (overlayPass === 'watercolor-paper') {
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.34,
      width * 0.5,
      height * 0.5,
      Math.hypot(width, height) * 0.58,
    );
    grad.addColorStop(0, 'rgba(255, 244, 224, 0)');
    grad.addColorStop(1, 'rgba(68, 44, 28, 0.24)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else if (overlayPass === 'comic-frame') {
    ctx.strokeStyle = 'rgba(15, 13, 24, 0.9)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, width - 4, height - 4);
  }
  ctx.restore();
}
