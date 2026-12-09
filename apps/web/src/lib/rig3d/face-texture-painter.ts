import * as THREE from 'three';
import { eyeLandmarks } from './face-landmarks';
import { buildCharacterRamps, mixHex, resolvePhysique, rigFeatureFlags, type CharacterRamps, type RigPalette } from '@lifesim/bundled';
import type { ArtStyleRender } from '@lifesim/images';

export interface FacePaintOptions {
  pal: RigPalette;
  ramps: CharacterRamps;
  render: ArtStyleRender;
  blinking?: boolean;
  exprOverride?: string;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

/** Paint a 1024x1024 semi-realistic 2D anime face & head UV texture. */
export function paintAnimeFaceCanvas(canvas: HTMLCanvasElement, opts: FacePaintOptions): HTMLCanvasElement {
  const W = 1024;
  const H = 1024;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const { pal, ramps, render: R, exprOverride } = opts;
  const feat = rigFeatureFlags(pal);
  const phys = pal.physique ?? resolvePhysique({ spec: {}, age: pal.age ?? 26 });
  const expr = exprOverride ?? pal.expression ?? 'calm';

  const orbit = eyeLandmarks(pal, R.eyeScale);
  const noseStyle = pal.noseStyle ?? 'delicate';
  const lipFullness = pal.lipFullness ?? 'medium';
  const makeupStyle = pal.makeupStyle ?? 'natural';
  const beautyMark = pal.beautyMark ?? 'none';
  const scarStyle = pal.scarStyle ?? 'none';
  const softness = phys.softness;
  const ageMaturity = phys.ageMaturity;

  // 1. Base skin undertone + subtle cylindrical depth gradient (front lighter, ears/back slightly warm shaded)
  ctx.fillStyle = ramps.skin.base;
  ctx.fillRect(0, 0, W, H);

  const sideShade = ctx.createLinearGradient(0, 0, W, 0);
  sideShade.addColorStop(0, ramps.skin.midShade);
  sideShade.addColorStop(0.24, ramps.skin.subsurface);
  sideShade.addColorStop(0.38, ramps.skin.base);
  sideShade.addColorStop(0.5, ramps.skin.highlight);
  sideShade.addColorStop(0.62, ramps.skin.base);
  sideShade.addColorStop(0.76, ramps.skin.subsurface);
  sideShade.addColorStop(1, ramps.skin.midShade);
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = sideShade;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;

  // Forehead soft hair ambient shadow band (subtle so it never creates a dark hairline stripe)
  if (pal.hairBack !== 'buzz') {
    const fg = ctx.createLinearGradient(0, H * 0.16, 0, H * 0.36);
    fg.addColorStop(0, ramps.skin.subsurface);
    fg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = 0.11 * R.shading;
    ctx.fillStyle = fg;
    ctx.fillRect(W * 0.3, H * 0.16, W * 0.4, H * 0.2);
    ctx.globalAlpha = 1;
  }

  // Facial coordinates matching cylindrical head UV mapping (2.6:1 horizontal-to-vertical circumf ratio)
  const cx = W * 0.5;
  const eyeY = H * (1 - orbit.centerV);
  const eyeSpread = W * orbit.spread;
  const eyeLx = cx - eyeSpread;
  const eyeRx = cx + eyeSpread;

  // 2. Soft Cheek & Nose-Bridge Subsurface Blush
  const blushAlpha = expr === 'blush' ? 0.48 : 0.14 + R.blush * 0.22 + phys.pumpFlush * 0.12;
  const drawSoftOval = (ox: number, oy: number, rx: number, ry: number, color: string, alpha: number) => {
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  for (const side of [-1, 1]) {
    const cheekX = cx + side * W * 0.079;
    drawSoftOval(cheekX, eyeY + H * 0.109, W * 0.043, H * 0.064, ramps.skin.blush, blushAlpha * 0.82);
    drawSoftOval(cheekX + side * W * 0.015, eyeY + H * 0.078, W * 0.034, H * 0.036, ramps.skin.highlight, 0.14);
    drawSoftOval(cx + side * eyeSpread, eyeY - H * 0.023, W * 0.042, H * 0.058, ramps.skin.midShade, 0.35);
  }

  if (makeupStyle === 'soft-glam' || makeupStyle === 'natural') {
    drawSoftOval(cx, H * 0.65, W * 0.018, H * 0.014, ramps.skin.blush, makeupStyle === 'soft-glam' ? 0.26 : 0.15);
  }

  // Soft cheek contour on lean / lower-BF faces
  if (softness < 0.36) {
    const contourAlpha = (0.36 - softness) * 0.34;
    drawSoftOval(cx - W * 0.085, H * 0.69, W * 0.022, H * 0.038, ramps.skin.shadowCore, contourAlpha);
    drawSoftOval(cx + W * 0.085, H * 0.69, W * 0.022, H * 0.038, ramps.skin.shadowCore, contourAlpha);
  }

  // 3. Freckles, Beauty Mark, Scar & Age Maturity
  if (pal.freckles) {
    ctx.fillStyle = ramps.skin.ao;
    ctx.globalAlpha = 0.42;
    const dots: [number, number, number][] = [
      [eyeLx - 14, eyeY + 56, 2.2],
      [eyeLx + 2, eyeY + 66, 2.0],
      [eyeLx - 6, eyeY + 74, 1.8],
      [cx - 4, H * 0.62, 1.7],
      [cx + 6, H * 0.63, 1.8],
      [eyeRx + 14, eyeY + 56, 2.2],
      [eyeRx - 2, eyeY + 66, 2.0],
      [eyeRx + 6, eyeY + 74, 1.8],
    ];
    for (const [dx, dy, r] of dots) {
      ctx.beginPath();
      ctx.arc(dx, dy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  if (beautyMark !== 'none') {
    ctx.fillStyle = ramps.skin.ao;
    ctx.globalAlpha = 0.8;
    const [bx, by] =
      beautyMark === 'under-eye'
        ? [eyeRx + W * 0.012, eyeY + H * 0.044]
        : beautyMark === 'cheek'
          ? [eyeLx - W * 0.018, eyeY + H * 0.082]
          : [cx + W * 0.028, H * 0.745];
    ctx.beginPath();
    ctx.arc(bx, by, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  if (scarStyle !== 'none') {
    ctx.strokeStyle = ramps.skin.blush;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.68;
    ctx.beginPath();
    if (scarStyle === 'brow') {
      ctx.moveTo(eyeRx - 5, eyeY - H * 0.068);
      ctx.lineTo(eyeRx + 8, eyeY - H * 0.018);
    } else if (scarStyle === 'cheek') {
      ctx.moveTo(eyeLx - 18, eyeY + 48);
      ctx.quadraticCurveTo(eyeLx + 2, eyeY + 68, eyeLx + 16, eyeY + 78);
    } else {
      ctx.moveTo(cx + 18, H * 0.82);
      ctx.lineTo(cx + 28, H * 0.87);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  if (ageMaturity > 0.08) {
    ctx.strokeStyle = ramps.skin.ao;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.globalAlpha = ageMaturity * 0.34;
    ctx.beginPath();
    ctx.moveTo(cx - W * 0.032, H * 0.69);
    ctx.quadraticCurveTo(cx - W * 0.046, H * 0.74, cx - W * 0.038, H * 0.79);
    ctx.moveTo(cx + W * 0.032, H * 0.69);
    ctx.quadraticCurveTo(cx + W * 0.046, H * 0.74, cx + W * 0.038, H * 0.79);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // 4. Orbital Socket Ambient Occlusion & Subtle Eyelid Makeup Wash (3D eyeballs, lids, lashes & brows are real 3D meshes)
  const socketRx = W * orbit.width * 1.15;
  const socketRy = H * orbit.height * 0.92;
  for (const [ex, side] of [
    [eyeLx, -1],
    [eyeRx, 1],
  ] as const) {
    // Deep recessed socket shadow behind 3D eyeball
    drawSoftOval(ex, eyeY, socketRx, socketRy, ramps.skin.ao, 0.58);
    drawSoftOval(ex, eyeY - H * 0.01, socketRx * 0.85, socketRy * 0.72, ramps.skin.shadowCore, 0.52);
    // Subtle upper-lid crease & makeup bloom along the upper orbital rim
    if (makeupStyle === 'soft-glam' || makeupStyle === 'natural') {
      drawSoftOval(
        ex + side * 2,
        eyeY - H * orbit.height * 0.82,
        W * orbit.width * 1.02,
        H * orbit.height * 0.52,
        ramps.skin.blush,
        makeupStyle === 'soft-glam' ? 0.34 : 0.16,
      );
    }
  }

  // 5. Soft Nose Bridge Highlight & Subtle Nostril Shading (geometry supplies the 3D bridge/tip)
  const noseY = H * 0.62;
  const noseW = noseStyle === 'broad' ? 7.2 : noseStyle === 'button' ? 4.4 : 5.5;
  const noseShadowAlpha = R.nose === 'dot' ? 0.28 : R.nose === 'shaded' ? 0.42 : 0.55;
  drawSoftOval(cx, noseY - 5, noseW * 1.6, H * 0.013, ramps.skin.blush, 0.14);
  drawSoftOval(cx, noseY - 12, noseW * 0.75, H * 0.022, ramps.skin.highlight, 0.18);
  for (const sign of [-1, 1]) {
    drawSoftOval(cx + sign * noseW * 2.55, noseY + 2.0, noseW * 0.85, 3.6, ramps.skin.ao, noseShadowAlpha);
  }

  // 6. Clipped Facial Hair
  if (feat.facialHair === 'stubble') {
    const sg = ctx.createLinearGradient(0, H * 0.68, 0, H * 0.94);
    sg.addColorStop(0, 'rgba(0,0,0,0)');
    sg.addColorStop(0.5, ramps.hair.base);
    sg.addColorStop(1, ramps.hair.deepShade);
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = sg;
    ctx.fillRect(cx - W * 0.14, H * 0.68, W * 0.28, H * 0.28);
    ctx.globalAlpha = 1;
  } else if (feat.facialHair === 'mustache' || feat.facialHair === 'goatee' || feat.facialHair === 'full-beard') {
    ctx.fillStyle = ramps.hair.base;
    ctx.globalAlpha = 0.92;
    if (feat.facialHair === 'full-beard') {
      ctx.beginPath();
      ctx.ellipse(cx, H * 0.84, W * 0.125, H * 0.11, 0, 0, Math.PI);
      ctx.fill();
    } else if (feat.facialHair === 'goatee') {
      ctx.beginPath();
      ctx.moveTo(cx - 24, H * 0.79);
      ctx.quadraticCurveTo(cx, H * 0.91, cx + 24, H * 0.79);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(cx - 28, H * 0.735);
      ctx.quadraticCurveTo(cx - 10, H * 0.715, cx, H * 0.728);
      ctx.quadraticCurveTo(cx + 10, H * 0.715, cx + 28, H * 0.735);
      ctx.quadraticCurveTo(cx, H * 0.748, cx - 28, H * 0.735);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // 7. Neutral Sculpted Multi-Plane Lips (3D vertex morphs handle smile/smirk/frown cleanly without double-bending)
  const lipY = H * 0.749;
  const lipScale = lipFullness === 'full' ? 1.32 : lipFullness === 'thin' ? 0.78 : lipFullness === 'heart' ? 1.15 : 1.04;
  const lipW = W * (lipFullness === 'full' ? 0.056 : lipFullness === 'thin' ? 0.045 : 0.051);
  const left = 0.5;
  const right = 0.5;
  const seam = 1.4;

  // Draw both lip planes to the same curved contact line in mouth-local UV units.
  ctx.save();
  ctx.translate(cx, lipY);
  ctx.scale(lipW, 2.48 * lipScale);
  const mouthSeam = () => {
    ctx.moveTo(-1, left);
    ctx.bezierCurveTo(-0.6, left + 0.8, -0.32, seam - 1.6, 0, seam);
    ctx.bezierCurveTo(0.27, seam - 1.8, 0.68, right + 1.2, 1, right);
  };
  const pigment = makeupStyle === 'soft-glam' ? 0.88 : 0.63;
  ctx.globalAlpha = pigment;
  const upperLip = ctx.createLinearGradient(0, -12, 0, 3);
  upperLip.addColorStop(0, mixHex(ramps.skin.lipTop, ramps.skin.base, 0.53));
  upperLip.addColorStop(1, mixHex(ramps.skin.lipTop, ramps.skin.lipLine, 0.3));
  ctx.filter = 'blur(1.7px)';
  ctx.fillStyle = upperLip;
  ctx.beginPath();
  mouthSeam();
  ctx.bezierCurveTo(0.56, right - 3, 0.32, -13.5, 0.19, -11);
  ctx.quadraticCurveTo(0, -5.6, -0.19, -11);
  ctx.bezierCurveTo(-0.35, -13.2, -0.68, left - 2, -1, left);
  ctx.fill();
  const lowerLip = ctx.createLinearGradient(0, seam, 0, 22 + seam);
  lowerLip.addColorStop(0, ramps.skin.lipTop);
  lowerLip.addColorStop(0.58, mixHex(ramps.skin.lipBottom, ramps.skin.lipTop, 0.32));
  lowerLip.addColorStop(1, mixHex(ramps.skin.lipBottom, ramps.skin.base, 0.81));
  ctx.fillStyle = lowerLip;
  ctx.beginPath();
  mouthSeam();
  ctx.bezierCurveTo(0.54, right + 4, 0.5, 22 + seam, 0.02, 22 + seam);
  ctx.bezierCurveTo(-0.46, 22 + seam, -0.61, left + 4, -1, left);
  ctx.fill();
  ctx.beginPath();
  mouthSeam();
  ctx.bezierCurveTo(0.6, right + 0.4, 0.27, seam + 1.1, 0, seam + 3.1);
  ctx.bezierCurveTo(-0.29, seam + 1.4, -0.7, left + 1.5, -1, left);
  ctx.filter = 'none';
  ctx.fillStyle = ramps.skin.lipLine;
  ctx.globalAlpha = 0.54;
  ctx.fill();
  drawSoftOval(0, 10.5 + seam, 0.36, 4.2, ramps.skin.highlight, 0.22);
  ctx.restore();

  return canvas;
}

/** Create a Three.js sRGB CanvasTexture from paintAnimeFaceCanvas. */
export function createAnimeFaceTexture(opts: FacePaintOptions): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  paintAnimeFaceCanvas(canvas, opts);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Paint 512x512 body skin undertone + 14-zone conditioning definition map (u=0.5 front, u=0/1 back). */
export function createAnimeBodyTexture(pal: RigPalette, ramps: CharacterRamps, render: ArtStyleRender): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const W = 512;
  const H = 512;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const phys = pal.physique ?? resolvePhysique({ spec: {}, age: pal.age ?? 26 });
  const def = clamp01(phys.definitionVisibility);
  const sh = render.shading;

  ctx.fillStyle = ramps.skin.base;
  ctx.fillRect(0, 0, W, H);

  // Subtle vertical anatomical lighting gradient
  const vg = ctx.createLinearGradient(0, 0, 0, H);
  vg.addColorStop(0, ramps.skin.highlight);
  vg.addColorStop(0.45, ramps.skin.base);
  vg.addColorStop(1, ramps.skin.subsurface);
  ctx.globalAlpha = 0.25;
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;

  const frontX = W * 0.5;
  // Clavicles & sternal notch (u ≈ 0.5, y ≈ 0.14)
  ctx.strokeStyle = ramps.skin.ao;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.globalAlpha = (0.24 + def * 0.28) * sh;
  ctx.beginPath();
  ctx.moveTo(frontX - 10, H * 0.16);
  ctx.quadraticCurveTo(frontX - 38, H * 0.135, frontX - 66, H * 0.17);
  ctx.moveTo(frontX + 10, H * 0.16);
  ctx.quadraticCurveTo(frontX + 38, H * 0.135, frontX + 66, H * 0.17);
  ctx.stroke();

  // Pectoral / bust contour (front)
  const pecStrength = clamp01(phys.regions.pecMass * 0.4 + phys.regions.pecDef * 0.6) * def;
  if (pal.chestStyle === 'developed' || pal.chestStyle === 'subtle' || pecStrength > 0.12) {
    ctx.strokeStyle = ramps.skin.subsurface;
    ctx.lineWidth = pal.chestStyle === 'developed' ? 4 : 3.2;
    ctx.globalAlpha = (pal.chestStyle === 'developed' ? 0.36 : 0.22 + pecStrength * 0.26) * sh;
    ctx.beginPath();
    ctx.moveTo(frontX - 54, H * 0.26);
    ctx.quadraticCurveTo(frontX - 28, H * 0.32, frontX - 4, H * 0.29);
    ctx.moveTo(frontX + 4, H * 0.29);
    ctx.quadraticCurveTo(frontX + 28, H * 0.32, frontX + 54, H * 0.26);
    ctx.stroke();
  }

  // Linea alba, obliques & 6-pack abs gated strictly by bodyFatPct & abdominal conditioning
  const absDef = clamp01(phys.regions.absDef * def * 1.15);
  if (absDef > 0.1) {
    ctx.strokeStyle = ramps.skin.subsurface;
    ctx.lineWidth = 2.2;
    ctx.globalAlpha = absDef * 0.44 * sh;
    ctx.beginPath();
    ctx.moveTo(frontX, H * 0.34);
    ctx.lineTo(frontX, H * 0.68);
    ctx.stroke();

    if (absDef > 0.22) {
      ctx.strokeStyle = ramps.skin.shadowCore;
      ctx.lineWidth = 2.0;
      ctx.globalAlpha = absDef * 0.38 * sh;
      ctx.beginPath();
      ctx.moveTo(frontX - 44, H * 0.42);
      ctx.quadraticCurveTo(frontX - 30, H * 0.58, frontX - 22, H * 0.72);
      ctx.moveTo(frontX + 44, H * 0.42);
      ctx.quadraticCurveTo(frontX + 30, H * 0.58, frontX + 22, H * 0.72);
      ctx.stroke();

      for (const ty of [0.42, 0.51, 0.6]) {
        ctx.beginPath();
        ctx.moveTo(frontX - 24, H * ty);
        ctx.quadraticCurveTo(frontX - 12, H * ty + 4, frontX - 4, H * ty);
        ctx.moveTo(frontX + 4, H * ty);
        ctx.quadraticCurveTo(frontX + 12, H * ty + 4, frontX + 24, H * ty);
        ctx.stroke();
      }
    }
  }

  // Posterior spine groove & scapulae (seam edges u=0 and u=W)
  ctx.strokeStyle = ramps.skin.ao;
  ctx.lineWidth = 3;
  ctx.globalAlpha = (0.18 + phys.regions.trapsLats * 0.26 + phys.regions.lowerBackDef * def * 0.2) * sh;
  for (const sx of [2, W - 2]) {
    ctx.beginPath();
    ctx.moveTo(sx, H * 0.18);
    ctx.lineTo(sx, H * 0.74);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Paint a 256x256 hair-strand & broken-halo sheen CanvasTexture. */
export function createHairStrandTexture(pal: RigPalette, render: ArtStyleRender): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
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
    render,
    0,
  );
  const canvas = document.createElement('canvas');
  const W = 256;
  const H = 256;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, ramps.hair.midShade);
  grad.addColorStop(0.28, ramps.hair.base);
  grad.addColorStop(0.42, ramps.hair.base);
  grad.addColorStop(0.55, ramps.hair.base);
  grad.addColorStop(1, ramps.hair.deepShade);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Fine vertical hair fiber streaks
  for (let i = 0; i < 64; i++) {
    const x = (i / 64) * W + (i % 3) * 1.4;
    ctx.strokeStyle = i % 2 === 0 ? ramps.hair.deepShade : ramps.hair.sheen;
    ctx.lineWidth = i % 5 === 0 ? 2.2 : 1.1;
    ctx.globalAlpha = i % 2 === 0 ? 0.22 : 0.16 * render.hairSheen;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + (i % 2 ? 4 : -4), H);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Front panels, lapels and welt pockets in the fitted jacket shell's UV space. */
export function createJacketTexture(ramps: CharacterRamps): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = ramps.top.base;
  ctx.fillRect(0, 0, 1024, 512);
  const panel = (points: number[][], fill: string) => {
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x!, y!);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  ctx.translate(512, 0);
  const shirt = mixHex(ramps.topAccent.base, '#e7dbcd', 0.62);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    panel(
      [
        [-1, 0],
        [112, 0],
        [83, 74],
        [45, 255],
        [50, 512],
        [-1, 512],
      ],
      shirt,
    );
    panel(
      [
        [87, 0],
        [143, 34],
        [102, 78],
        [119, 88],
        [46, 251],
        [79, 77],
      ],
      ramps.top.highlight,
    );
    panel(
      [
        [138, 359],
        [200, 324],
        [199, 331],
        [138, 367],
      ],
      ramps.top.deepShade,
    );
    ctx.strokeStyle = ramps.top.seam;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(45, 251);
    ctx.quadraticCurveTo(49, 398, 50, 512);
    ctx.moveTo(52, 501);
    ctx.lineTo(510, 501);
    ctx.stroke();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
