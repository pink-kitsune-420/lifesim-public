import type { RoomTemplateKind, RoomThemePalette } from '../../lib/world/room-architect';
import type { WorldPortal } from '../../lib/world/world-interfaces';
import type { WorldFurnitureLandmark } from './world-stage-state';

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
  else ctx.rect(x, y, w, h);
}

/** Draw illustrated architectural room enclosure, patterned flooring, window daylight pools, and area rug. */
export function drawTopDownRoomArt(params: {
  ctx: CanvasRenderingContext2D;
  tl: { px: number; py: number };
  br: { px: number; py: number };
  rw: number;
  rh: number;
  scale: number;
  theme: RoomThemePalette;
  templateKind: RoomTemplateKind;
  daylight01: number;
}) {
  const { ctx, tl, br, rw, rh, scale, theme, templateKind, daylight01 } = params;
  const wallT = Math.max(10, Math.min(16, scale * 0.18));

  ctx.save();
  // Drop shadow around room slab
  if (!theme.isOutdoor) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    roundRect(ctx, tl.px - wallT + 4, tl.py - wallT + 8, rw + wallT * 2, rh + wallT * 2, 10);
    ctx.fill();

    // Outer cutaway wall rim
    ctx.fillStyle = theme.wallHex;
    roundRect(ctx, tl.px - wallT, tl.py - wallT, rw + wallT * 2, rh + wallT * 2, 9);
    ctx.fill();
    ctx.strokeStyle = theme.trimHex;
    ctx.lineWidth = 2.5;
    roundRect(ctx, tl.px - wallT + 1.5, tl.py - wallT + 1.5, rw + wallT * 2 - 3, rh + wallT * 2 - 3, 8);
    ctx.stroke();

    // Inner baseboard shadow band
    ctx.fillStyle = 'rgba(20, 16, 12, 0.24)';
    ctx.fillRect(tl.px - 2, tl.py - 2, rw + 4, rh + 4);
  }

  // Base floor fill
  ctx.save();
  ctx.beginPath();
  ctx.rect(tl.px, tl.py, rw, rh);
  ctx.clip();
  ctx.fillStyle = theme.floorHex;
  ctx.fillRect(tl.px, tl.py, rw, rh);

  if (templateKind === 'outdoors') {
    // Textured grass flecks + stone garden path
    ctx.fillStyle = 'rgba(255, 255, 220, 0.08)';
    const gStep = Math.max(18, scale * 0.55);
    for (let y = tl.py + 8; y < br.py; y += gStep) {
      for (let x = tl.px + 8; x < br.px; x += gStep) {
        const j = ((Math.round(x * 7 + y * 13) % 9) - 4) * 1.2;
        ctx.fillRect(x + j, y, 5, 2);
      }
    }
    const pathW = Math.min(rw * 0.28, scale * 1.8);
    const px0 = tl.px + rw * 0.5 - pathW / 2;
    ctx.fillStyle = theme.floorAccentHex;
    ctx.fillRect(px0, tl.py, pathW, rh);
    ctx.strokeStyle = 'rgba(40, 34, 24, 0.22)';
    ctx.lineWidth = 1.5;
    for (let y = tl.py + 22; y < br.py; y += Math.max(24, scale * 0.65)) {
      ctx.beginPath();
      ctx.moveTo(px0 + 4, y);
      ctx.lineTo(px0 + pathW - 4, y);
      ctx.stroke();
    }
  } else if (templateKind === 'kitchen' || templateKind === 'bathroom' || templateKind === 'clinic' || templateKind === 'store') {
    // Checker / ceramic tiles
    const tile = Math.max(18, scale * 0.52);
    let row = 0;
    for (let y = tl.py; y < br.py; y += tile, row++) {
      let col = 0;
      for (let x = tl.px; x < br.px; x += tile, col++) {
        if ((row + col) % 2 === 0) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
          ctx.fillRect(x, y, tile, tile);
        }
        ctx.strokeStyle = 'rgba(20, 24, 30, 0.11)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, tile, tile);
      }
    }
  } else if (templateKind === 'dojo') {
    // Tatami mats with dark cloth edging
    const mw = Math.max(48, scale * 1.4);
    const mh = Math.max(30, scale * 0.85);
    for (let y = tl.py; y < br.py; y += mh) {
      for (let x = tl.px; x < br.px; x += mw) {
        ctx.fillStyle = Math.round(x + y) % 2 === 0 ? 'rgba(255,255,240,0.1)' : 'rgba(0,0,0,0.05)';
        ctx.fillRect(x, y, mw, mh);
        ctx.strokeStyle = '#3a4a35';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(x, y, mw, mh);
      }
    }
  } else if (templateKind === 'gym') {
    const tile = Math.max(24, scale * 0.72);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let y = tl.py; y < br.py; y += tile) {
      for (let x = tl.px; x < br.px; x += tile) {
        ctx.strokeRect(x, y, tile, tile);
      }
    }
  } else {
    // Staggered warm hardwood planks
    const plankH = Math.max(12, scale * 0.34);
    const plankW = plankH * 4.2;
    let r = 0;
    for (let y = tl.py; y < br.py; y += plankH, r++) {
      ctx.fillStyle = r % 2 === 0 ? 'rgba(255, 240, 215, 0.08)' : 'rgba(30, 18, 8, 0.06)';
      ctx.fillRect(tl.px, y, rw, plankH);
      ctx.strokeStyle = 'rgba(35, 22, 10, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tl.px, y);
      ctx.lineTo(br.px, y);
      ctx.stroke();
      const offset = (r % 2) * (plankW * 0.5);
      for (let x = tl.px + offset; x < br.px; x += plankW) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + plankH);
        ctx.stroke();
      }
    }
  }

  // Soft interior ambient occlusion along walls
  if (!theme.isOutdoor) {
    const ao = Math.max(14, scale * 0.42);
    const gTop = ctx.createLinearGradient(0, tl.py, 0, tl.py + ao);
    gTop.addColorStop(0, 'rgba(18, 14, 12, 0.32)');
    gTop.addColorStop(1, 'rgba(18, 14, 12, 0)');
    ctx.fillStyle = gTop;
    ctx.fillRect(tl.px, tl.py, rw, ao);

    const gBot = ctx.createLinearGradient(0, br.py, 0, br.py - ao * 0.7);
    gBot.addColorStop(0, 'rgba(18, 14, 12, 0.22)');
    gBot.addColorStop(1, 'rgba(18, 14, 12, 0)');
    ctx.fillStyle = gBot;
    ctx.fillRect(tl.px, br.py - ao * 0.7, rw, ao * 0.7);

    // Daylight window pools from top wall
    if (theme.hasWindow && daylight01 > 0.24) {
      const poolW = Math.min(rw * 0.28, scale * 1.9);
      const poolH = Math.min(rh * 0.38, scale * 2.2);
      const xs = rw > scale * 4 ? [tl.px + rw * 0.24, tl.px + rw * 0.76] : [tl.px + rw * 0.5];
      for (const cx of xs) {
        const lg = ctx.createLinearGradient(cx, tl.py, cx, tl.py + poolH);
        lg.addColorStop(0, `rgba(255, 244, 210, ${(0.24 * daylight01).toFixed(3)})`);
        lg.addColorStop(1, 'rgba(255, 244, 210, 0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(cx - poolW * 0.42, tl.py);
        ctx.lineTo(cx + poolW * 0.42, tl.py);
        ctx.lineTo(cx + poolW * 0.62, tl.py + poolH);
        ctx.lineTo(cx - poolW * 0.62, tl.py + poolH);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // Woven area rug with border & subtle corner fringe
  if (theme.rugHex && !theme.isOutdoor) {
    const rugW = Math.min(rw * 0.58, scale * 3.1);
    const rugH = Math.min(rh * 0.5, scale * 2.2);
    const rx = tl.px + rw / 2 - rugW / 2;
    const ry = tl.py + rh * 0.52 - rugH / 2;
    ctx.fillStyle = theme.rugHex;
    ctx.globalAlpha = 0.78;
    roundRect(ctx, rx, ry, rugW, rugH, 5);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255, 244, 224, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    roundRect(ctx, rx + 6, ry + 6, rugW - 12, rugH - 12, 3);
    ctx.stroke();
    ctx.setLineDash([]);
    // Fringe ticks
    ctx.strokeStyle = 'rgba(255, 244, 224, 0.4)';
    ctx.lineWidth = 1;
    for (let fy = ry + 5; fy < ry + rugH - 4; fy += 6) {
      ctx.beginPath();
      ctx.moveTo(rx - 3, fy);
      ctx.lineTo(rx, fy);
      ctx.moveTo(rx + rugW, fy);
      ctx.lineTo(rx + rugW + 3, fy);
      ctx.stroke();
    }
  }

  ctx.restore(); // end floor clip

  // Top-wall window frame recesses
  if (!theme.isOutdoor && theme.hasWindow) {
    const winW = Math.min(rw * 0.24, scale * 1.45);
    const xs = rw > scale * 4 ? [tl.px + rw * 0.24, tl.px + rw * 0.76] : [tl.px + rw * 0.5];
    for (const cx of xs) {
      ctx.fillStyle = daylight01 > 0.3 ? '#93c5fd' : '#334155';
      ctx.fillRect(cx - winW / 2, tl.py - wallT + 2, winW, wallT - 4);
      ctx.strokeStyle = theme.trimHex;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(cx - winW / 2, tl.py - wallT + 2, winW, wallT - 4);
    }
  }

  ctx.restore();
}

/** Draw an illustrated top-down furniture or interactive station prop. */
export function drawTopDownFurnitureProp(params: {
  ctx: CanvasRenderingContext2D;
  lm: WorldFurnitureLandmark;
  px: number;
  py: number;
  fw: number;
  fd: number;
  isActive: boolean;
  isHovered: boolean;
}) {
  const { ctx, lm, px, py, fw, fd, isActive, isHovered } = params;
  const k = `${lm.kind} ${lm.label}`.toLowerCase();
  const x0 = px - fw / 2;
  const y0 = py - fd / 2;

  ctx.save();
  // Soft drop shadow
  ctx.fillStyle = 'rgba(12, 10, 8, 0.32)';
  roundRect(ctx, x0 + 3, y0 + 5, fw, fd, 5);
  ctx.fill();

  if (k.includes('plant')) {
    const r = Math.max(10, Math.min(fw, fd) * 0.5);
    ctx.fillStyle = '#9a5b3c';
    ctx.beginPath();
    ctx.arc(px, py, r * 0.78, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      ctx.fillStyle = i % 2 === 0 ? '#3f7d4c' : '#589c63';
      ctx.beginPath();
      ctx.ellipse(px + Math.cos(a) * r * 0.42, py + Math.sin(a) * r * 0.42, r * 0.44, r * 0.25, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#6fb579';
    ctx.beginPath();
    ctx.arc(px, py, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
  } else if (k.includes('sofa') || k.includes('couch') || k.includes('booth')) {
    // Base + back + armrests + cushions
    ctx.fillStyle = lm.colorHex;
    roundRect(ctx, x0, y0, fw, fd, 6);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    roundRect(ctx, x0, y0, fw, Math.max(6, fd * 0.26), 4);
    ctx.fill();
    const arm = Math.max(5, fw * 0.1);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    roundRect(ctx, x0 + 2, y0 + 2, arm, fd - 4, 3);
    ctx.fill();
    roundRect(ctx, x0 + fw - arm - 2, y0 + 2, arm, fd - 4, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(px, y0 + fd * 0.26);
    ctx.lineTo(px, y0 + fd - 2);
    ctx.stroke();
  } else if (k.includes('bed')) {
    ctx.fillStyle = '#6d4c33';
    roundRect(ctx, x0, y0, fw, fd, 5);
    ctx.fill();
    ctx.fillStyle = '#f4efe6';
    roundRect(ctx, x0 + 3, y0 + 4, fw - 6, fd - 8, 3);
    ctx.fill();
    // Pillows
    ctx.fillStyle = '#e7e0d4';
    roundRect(ctx, x0 + 6, y0 + 7, (fw - 16) / 2, Math.max(8, fd * 0.2), 3);
    ctx.fill();
    roundRect(ctx, x0 + 10 + (fw - 16) / 2, y0 + 7, (fw - 16) / 2, Math.max(8, fd * 0.2), 3);
    ctx.fill();
    // Duvet
    ctx.fillStyle = lm.colorHex;
    roundRect(ctx, x0 + 3, y0 + fd * 0.36, fw - 6, fd * 0.58, 3);
    ctx.fill();
  } else if (k.includes('stove')) {
    ctx.fillStyle = '#475569';
    roundRect(ctx, x0, y0, fw, fd, 4);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    for (const [bx, by] of [
      [0.3, 0.3],
      [0.7, 0.3],
      [0.3, 0.7],
      [0.7, 0.7],
    ]) {
      ctx.beginPath();
      ctx.arc(x0 + fw * bx, y0 + fd * by, Math.max(3, Math.min(fw, fd) * 0.14), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (k.includes('sink')) {
    ctx.fillStyle = '#cbd5e1';
    roundRect(ctx, x0, y0, fw, fd, 4);
    ctx.fill();
    ctx.fillStyle = '#93c5fd';
    roundRect(ctx, x0 + fw * 0.16, y0 + fd * 0.2, fw * 0.68, fd * 0.62, 4);
    ctx.fill();
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(px, py + fd * 0.05, 2.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (k.includes('counter') || k.includes('bar')) {
    ctx.fillStyle = '#6c4730';
    roundRect(ctx, x0, y0, fw, fd, 4);
    ctx.fill();
    ctx.fillStyle = '#e7dfd4';
    roundRect(ctx, x0 + 2, y0 + 2, fw - 4, Math.max(8, fd * 0.42), 2);
    ctx.fill();
    // Espresso / register accent props
    ctx.fillStyle = '#334155';
    ctx.fillRect(x0 + fw * 0.14, y0 + fd * 0.18, Math.min(18, fw * 0.16), Math.min(12, fd * 0.32));
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.arc(x0 + fw * 0.78, y0 + fd * 0.3, Math.min(7, fd * 0.16), 0, Math.PI * 2);
    ctx.fill();
  } else if (k.includes('game-table') || k.includes('chess')) {
    ctx.fillStyle = '#8b6345';
    roundRect(ctx, x0, y0, fw, fd, 5);
    ctx.fill();
    const bs = Math.min(fw, fd) * 0.62;
    const bx = px - bs / 2;
    const by = py - bs / 2;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#f5efe6' : '#3a2b20';
        ctx.fillRect(bx + (c * bs) / 4, by + (r * bs) / 4, bs / 4, bs / 4);
      }
    }
  } else if (k.includes('card-table') || k.includes('poker')) {
    ctx.fillStyle = '#7c5338';
    roundRect(ctx, x0, y0, fw, fd, 8);
    ctx.fill();
    ctx.fillStyle = '#2c6e49';
    roundRect(ctx, x0 + 4, y0 + 4, fw - 8, fd - 8, 5);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(px - 6, py - 4, 5, 7);
    ctx.fillRect(px + 1, py - 3, 5, 7);
  } else if (k.includes('desk')) {
    ctx.fillStyle = '#8d6a4a';
    roundRect(ctx, x0, y0, fw, fd, 4);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(px - fw * 0.2, py - fd * 0.18, fw * 0.4, fd * 0.34);
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(x0 + fw * 0.18, y0 + fd * 0.25, 3.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (k.includes('mat')) {
    ctx.fillStyle = '#7c3aed';
    roundRect(ctx, x0, y0, fw, fd, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x0 + 3, y0 + 3, fw - 6, fd - 6);
  } else {
    ctx.fillStyle = lm.colorHex;
    roundRect(ctx, x0, y0, fw, fd, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(x0 + 2, y0 + 2, fw - 4, 4);
  }

  // Highlight ring for active (nearby) or hovered interactive station
  if (isActive || isHovered) {
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = isHovered ? 3 : 2.5;
    roundRect(ctx, x0 - 2, y0 - 2, fw + 4, fd + 4, 6);
    ctx.stroke();
  } else if (lm.stationId) {
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
    ctx.lineWidth = 1.4;
    roundRect(ctx, x0, y0, fw, fd, 5);
    ctx.stroke();
  } else {
    ctx.strokeStyle = 'rgba(20, 16, 12, 0.4)';
    ctx.lineWidth = 1.1;
    roundRect(ctx, x0, y0, fw, fd, 4);
    ctx.stroke();
  }
  ctx.restore();
}

/** Draw an architectural doorway threshold + swing arc or welcome exit mat. */
export function drawTopDownPortal(params: { ctx: CanvasRenderingContext2D; portal: WorldPortal; px: number; py: number; isHovered: boolean }) {
  const { ctx, portal, px, py, isHovered } = params;
  ctx.save();
  if (portal.kind === 'exit') {
    // Warm welcome mat
    ctx.fillStyle = isHovered ? '#f59e0b' : '#b47438';
    roundRect(ctx, px - 22, py - 11, 44, 22, 4);
    ctx.fill();
    ctx.strokeStyle = '#1f1712';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Subtle chevron arrow pointing down/out
    ctx.strokeStyle = '#1f1712';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px - 6, py - 3);
    ctx.lineTo(px, py + 4);
    ctx.lineTo(px + 6, py - 3);
    ctx.stroke();
  } else {
    // Threshold sill + jambs + dotted 90° door swing arc
    ctx.fillStyle = isHovered ? '#fbbf24' : '#d99a45';
    roundRect(ctx, px - 18, py - 5, 36, 10, 3);
    ctx.fill();
    ctx.strokeStyle = '#2d1f16';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#3f2c21';
    ctx.fillRect(px - 20, py - 7, 4, 14);
    ctx.fillRect(px + 16, py - 7, 4, 14);
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = isHovered ? '#fbbf24' : 'rgba(245, 158, 11, 0.72)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(px - 16, py, 20, -Math.PI / 2, 0);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}
