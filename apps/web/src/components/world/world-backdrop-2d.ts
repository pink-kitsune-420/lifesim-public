import { applyPixelArtPass, pixelArtTargetHeight } from '../../lib/rig2d/pixel-art-pass';
import type { RenderStyleOverlayPass } from '../../lib/rig3d/render-styles';
import type { RoomTemplateKind, RoomThemePalette } from '../../lib/world/room-themes';
import type { WorldFurnitureLandmark } from './world-stage-state';
import { roomMeterToSideScreen } from './world-stage-state';
import type { WorldAABB, WorldPortal } from '../../lib/world/world-interfaces';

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

/** Draw a recognizable side-view architectural furniture or station prop. */
function drawSideFurnitureProp(
  ctx: CanvasRenderingContext2D,
  lm: WorldFurnitureLandmark,
  sx: number,
  sy: number,
  pw: number,
  ph: number,
  highlighted: boolean,
) {
  const k = `${lm.kind} ${lm.label}`.toLowerCase();
  const x0 = sx - pw / 2;
  const y0 = sy - ph;
  ctx.save();
  // Ground shadow
  ctx.fillStyle = 'rgba(12, 10, 8, 0.28)';
  ctx.beginPath();
  ctx.ellipse(sx, sy + 2, pw * 0.52, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (k.includes('plant')) {
    const potH = ph * 0.42;
    const potW = pw * 0.58;
    ctx.fillStyle = '#9a5b3c';
    ctx.beginPath();
    ctx.moveTo(sx - potW * 0.42, sy);
    ctx.lineTo(sx + potW * 0.42, sy);
    ctx.lineTo(sx + potW * 0.54, sy - potH);
    ctx.lineTo(sx - potW * 0.54, sy - potH);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#3f7d4c';
    ctx.beginPath();
    ctx.arc(sx, sy - potH - pw * 0.16, pw * 0.34, 0, Math.PI * 2);
    ctx.arc(sx - pw * 0.22, sy - potH - pw * 0.04, pw * 0.24, 0, Math.PI * 2);
    ctx.arc(sx + pw * 0.22, sy - potH - pw * 0.06, pw * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#589c63';
    ctx.beginPath();
    ctx.arc(sx + pw * 0.06, sy - potH - pw * 0.24, pw * 0.18, 0, Math.PI * 2);
    ctx.fill();
  } else if (k.includes('sofa') || k.includes('couch') || k.includes('booth')) {
    // Legs
    ctx.fillStyle = '#3b2c22';
    ctx.fillRect(x0 + 4, sy - 6, 5, 6);
    ctx.fillRect(x0 + pw - 9, sy - 6, 5, 6);
    // Backrest + seat + armrests
    ctx.fillStyle = lm.colorHex;
    ctx.fillRect(x0, y0, pw, ph * 0.62);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(x0 + 6, y0 + ph * 0.48, pw - 12, ph * 0.36);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(x0, y0 + ph * 0.36, 9, ph * 0.52);
    ctx.fillRect(x0 + pw - 9, y0 + ph * 0.36, 9, ph * 0.52);
    ctx.strokeStyle = 'rgba(20, 16, 12, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x0, y0, pw, ph * 0.88);
  } else if (k.includes('bed')) {
    ctx.fillStyle = '#6d4c33';
    ctx.fillRect(x0, sy - ph * 0.9, 10, ph * 0.9);
    ctx.fillRect(x0, sy - 10, pw, 10);
    ctx.fillStyle = '#f4efe6';
    ctx.fillRect(x0 + 8, sy - ph * 0.52, pw - 12, ph * 0.34);
    ctx.fillStyle = lm.colorHex;
    ctx.fillRect(x0 + pw * 0.32, sy - ph * 0.56, pw * 0.66, ph * 0.4);
    ctx.fillStyle = '#e7e0d4';
    ctx.fillRect(x0 + 10, sy - ph * 0.68, Math.min(26, pw * 0.24), ph * 0.16);
  } else if (k.includes('counter') || k.includes('bar')) {
    ctx.fillStyle = '#6c4730';
    ctx.fillRect(x0, y0, pw, ph);
    // Vertical cabinet panels
    ctx.strokeStyle = 'rgba(0,0,0,0.24)';
    ctx.lineWidth = 1.2;
    for (let px = x0 + 18; px < x0 + pw - 6; px += 18) {
      ctx.beginPath();
      ctx.moveTo(px, y0 + 8);
      ctx.lineTo(px, sy - 4);
      ctx.stroke();
    }
    // Marble top + espresso machine / pastry cloche
    ctx.fillStyle = '#e7dfd4';
    ctx.fillRect(x0 - 3, y0 - 4, pw + 6, 7);
    ctx.fillStyle = '#334155';
    ctx.fillRect(x0 + pw * 0.14, y0 - 20, Math.min(26, pw * 0.2), 16);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    ctx.beginPath();
    ctx.arc(x0 + pw * 0.74, y0 - 4, Math.min(12, pw * 0.12), Math.PI, 0);
    ctx.fill();
  } else if (k.includes('stove')) {
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(x0, y0, pw, ph);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x0 + pw * 0.16, y0 + ph * 0.34, pw * 0.68, ph * 0.44);
    ctx.fillStyle = '#475569';
    ctx.fillRect(x0, y0 - 4, pw, 6);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(x0 + 4, y0 - ph * 0.7, pw - 8, 8);
  } else if (k.includes('sink')) {
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(x0, y0, pw, ph);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(x0 + 6, y0 + 8, pw - 12, ph - 14);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(sx, y0);
    ctx.lineTo(sx, y0 - 12);
    ctx.lineTo(sx + 8, y0 - 12);
    ctx.stroke();
  } else if (k.includes('game-table') || k.includes('card-table')) {
    // Pedestal table with board / felt top
    ctx.fillStyle = '#5c412d';
    ctx.fillRect(sx - 5, y0 + 8, 10, ph - 8);
    ctx.fillRect(sx - pw * 0.28, sy - 6, pw * 0.56, 6);
    ctx.fillStyle = k.includes('card') ? '#2c6e49' : '#8b6345';
    ctx.fillRect(x0, y0, pw, 10);
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(sx - 4, y0 - 5, 3, 5);
    ctx.fillRect(sx + 2, y0 - 6, 3, 6);
  } else if (k.includes('desk')) {
    ctx.fillStyle = '#5c412d';
    ctx.fillRect(x0 + 3, y0 + 7, 5, ph - 7);
    ctx.fillRect(x0 + pw - 8, y0 + 7, 5, ph - 7);
    ctx.fillStyle = '#8d6a4a';
    ctx.fillRect(x0, y0, pw, 8);
    ctx.fillStyle = '#334155';
    ctx.fillRect(sx - 10, y0 - 12, 20, 12);
  } else {
    ctx.fillStyle = lm.colorHex;
    ctx.fillRect(x0, y0, pw, ph);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(x0, y0, pw, 5);
    ctx.strokeStyle = 'rgba(20, 16, 12, 0.36)';
    ctx.lineWidth = 1.3;
    ctx.strokeRect(x0, y0, pw, ph);
  }

  if (highlighted) {
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.6;
    ctx.strokeRect(x0 - 3, y0 - 5, pw + 6, ph + 8);
  }
  ctx.restore();
}

/** Draw a recognizable doorway arch along the back wall in 2D Side mode. */
function drawSidePortalArch(ctx: CanvasRenderingContext2D, sx: number, groundY: number, isExit: boolean, isHovered: boolean) {
  const w = 44;
  const h = 92;
  ctx.save();
  ctx.fillStyle = isHovered ? '#f59e0b' : isExit ? '#7c4a21' : '#523828';
  ctx.fillRect(sx - w / 2 - 4, groundY - h - 4, w + 8, h + 4);
  ctx.fillStyle = isExit ? '#452815' : '#2d1f18';
  ctx.fillRect(sx - w / 2, groundY - h, w, h);
  ctx.strokeStyle = 'rgba(255, 224, 160, 0.25)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(sx - w / 2 + 5, groundY - h + 8, w - 10, h * 0.42);
  ctx.strokeRect(sx - w / 2 + 5, groundY - h * 0.46, w - 10, h * 0.38);
  // Brass doorknob
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(sx + w * 0.3, groundY - h * 0.46, 3.2, 0, Math.PI * 2);
  ctx.fill();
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
  portals?: readonly WorldPortal[];
  hoveredStationId?: string | null;
  activeStationId?: string | null;
  hoveredPortalId?: string | null;
  cameraOffsetX?: number;
  vnMode?: boolean;
}) {
  const {
    ctx,
    width,
    height,
    theme,
    templateKind,
    sky,
    daylight01,
    bounds,
    landmarks,
    portals = [],
    hoveredStationId = null,
    activeStationId = null,
    hoveredPortalId = null,
    cameraOffsetX = 0,
    vnMode = false,
  } = params;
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

    // Trees & warm streetlamps along the park line
    if (!vnMode) {
      const tOff = -cameraOffsetX * 0.18;
      for (let tx = 80; tx < width; tx += Math.max(200, width * 0.34)) {
        const x = tx + tOff;
        ctx.fillStyle = '#4f3a2a';
        ctx.fillRect(x - 5, horizonY - 76, 10, 76);
        ctx.fillStyle = '#3f7d4c';
        ctx.beginPath();
        ctx.arc(x, horizonY - 86, 32, 0, Math.PI * 2);
        ctx.arc(x - 22, horizonY - 74, 22, 0, Math.PI * 2);
        ctx.arc(x + 22, horizonY - 74, 22, 0, Math.PI * 2);
        ctx.fill();
      }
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

    // Parallax window(s) + diagonal warm sun shafts
    if (theme.hasWindow) {
      const winW = Math.min(180, width * 0.22);
      const winH = Math.min(145, horizonY * 0.56);
      const winY = horizonY * 0.16;
      const off = -cameraOffsetX * 0.08;
      const winXs = width > 560 ? [width * 0.2 + off, width * 0.62 + off] : [width * 0.5 - winW / 2 + off];
      for (const wx of winXs) {
        drawWindowSky(ctx, wx, winY, winW, winH, sky, theme.trimHex, daylight01);
        if (daylight01 > 0.3 && !vnMode) {
          const sg = ctx.createLinearGradient(wx, winY + winH, wx + winW * 0.4, height * 0.9);
          sg.addColorStop(0, `rgba(255, 244, 204, ${(0.14 * daylight01).toFixed(3)})`);
          sg.addColorStop(1, 'rgba(255, 244, 204, 0)');
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.moveTo(wx, winY + winH);
          ctx.lineTo(wx + winW, winY + winH);
          ctx.lineTo(wx + winW + 70, height * 0.9);
          ctx.lineTo(wx + 35, height * 0.9);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // Room-specific ambient wall details (menu board, hanging pendants, framed art, bookshelves)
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
    if ((templateKind === 'cafe' || templateKind === 'bar' || templateKind === 'kitchen') && !vnMode) {
      for (const frac of [0.28, 0.5, 0.72]) {
        const lx = width * frac - cameraOffsetX * 0.14;
        ctx.strokeStyle = '#2b211a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(lx, 0);
        ctx.lineTo(lx, 44);
        ctx.stroke();
        ctx.fillStyle = '#3f2c21';
        ctx.beginPath();
        ctx.moveTo(lx - 14, 56);
        ctx.lineTo(lx + 14, 56);
        ctx.lineTo(lx + 6, 42);
        ctx.lineTo(lx - 6, 42);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(253, 230, 138, 0.25)';
        ctx.beginPath();
        ctx.arc(lx, 58, 18, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if ((templateKind === 'living' || templateKind === 'bedroom' || templateKind === 'study' || templateKind === 'library') && !vnMode) {
      const fx = width * 0.5 - 38 - cameraOffsetX * 0.1;
      const fy = horizonY * 0.2;
      ctx.fillStyle = '#f4efe6';
      ctx.fillRect(fx, fy, 76, 54);
      ctx.fillStyle = theme.rugHex || '#5f7a96';
      ctx.fillRect(fx + 6, fy + 6, 64, 42);
      ctx.strokeStyle = theme.trimHex;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(fx, fy, 76, 54);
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

  // Doorway arches + recognizable architectural furniture props behind actors in side-scroller mode
  if (!vnMode) {
    if (!theme.isOutdoor) {
      for (const portal of portals) {
        const pos = roomMeterToSideScreen(portal.x, bounds.minZ, bounds, width, height, cameraOffsetX);
        drawSidePortalArch(ctx, pos.sx, horizonY, portal.kind === 'exit', hoveredPortalId === portal.id);
      }
    }
    for (const lm of landmarks) {
      if (lm.stationId && lm.kind === 'mat') continue;
      const pos = roomMeterToSideScreen(lm.x, lm.z, bounds, width, height, cameraOffsetX);
      const pw = Math.max(34, lm.w * 52 * pos.depthScale);
      const ph = Math.max(22, lm.height * 72 * pos.depthScale);
      const highlighted = !!(lm.stationId && (hoveredStationId === lm.stationId || activeStationId === lm.stationId));
      drawSideFurnitureProp(ctx, lm, pos.sx, pos.sy, pw, ph, highlighted);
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
