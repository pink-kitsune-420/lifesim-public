import type { ArtStylePreset, RigPalette } from '@lifesim/bundled';
import type { PelvisShell } from './model-sheet-2d';
import type { Rig2DActorFrame } from './rig2d-skeleton';
import {
  animeOutlineWidth,
  clamp,
  deriveShadowColor,
  deriveSkinInk,
  deriveSubsurfaceColor,
  lerp,
  mixHexColors,
  rgbaOf,
} from './anime-style-helpers';

// Upper-left frontal key light matching SurfaceLight.
const LX = -0.28;
const LY = 0.52;
const LZ = 0.8068;

const MAX_DIM = 96;
const CPU_2D = { willReadFrequently: true } as const;

let scratchCanvas: HTMLCanvasElement | OffscreenCanvas | null = null;

function getScratchCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas | null {
  let c = scratchCanvas;
  if (!c) {
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      c = document.createElement('canvas');
    } else if (typeof OffscreenCanvas !== 'undefined') {
      c = new OffscreenCanvas(w, h);
    } else {
      return null;
    }
    scratchCanvas = c;
  }
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  return c;
}

function smooth01(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h[0]! + h[0]! + h[1]! + h[1]! + h[2]! + h[2]! : h;
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return [128, 96, 88];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export interface PelvisBasis {
  ox: number;
  oy: number;
  oz: number;
  rx: number;
  ry: number;
  rz: number;
  ux: number;
  uy: number;
  uz: number;
  fx: number;
  fy: number;
  fz: number;
  /** View-space unit axes (x right, y up, z toward viewer) for transforming pelvis-local normals. */
  nr: [number, number, number];
  nu: [number, number, number];
  nf: [number, number, number];
}

/**
 * Local affine projection basis of `frame.projectPelvis` sampled near the pelvis origin so
 * hundreds of shell vertices project in pure arithmetic without repeated callback overhead.
 */
export function projectPelvisBasis(frame: Pick<Rig2DActorFrame, 'projectPelvis' | 'pxPerMetre'>): PelvisBasis {
  const eps = 0.05;
  const inv = 1 / eps;
  const o = frame.projectPelvis(0, 0, 0);
  const px = frame.projectPelvis(eps, 0, 0);
  const py = frame.projectPelvis(0, eps, 0);
  const pz = frame.projectPelvis(0, 0, eps);
  const rx = (px.x - o.x) * inv, ry = (px.y - o.y) * inv, rz = (px.z - o.z) * inv;
  const ux = (py.x - o.x) * inv, uy = (py.y - o.y) * inv, uz = (py.z - o.z) * inv;
  const fx = (pz.x - o.x) * inv, fy = (pz.y - o.y) * inv, fz = (pz.z - o.z) * inv;
  const k = frame.pxPerMetre || 1;
  const unit3 = (a: number, b: number, c: number): [number, number, number] => {
    const l = Math.hypot(a, b, c) || 1;
    return [a / l, b / l, c / l];
  };
  return {
    ox: o.x, oy: o.y, oz: o.z,
    rx, ry, rz, ux, uy, uz, fx, fy, fz,
    nr: unit3(rx, -ry, rz * k),
    nu: unit3(ux, -uy, uz * k),
    nf: unit3(fx, -fy, fz * k),
  };
}

/**
 * Pure per-vertex wrap shading intensities in [0..1] from key-light dot product `ndotl`,
 * camera-facing `vz`, geometric crease `ao`, and cel mode flag. Exported for unit tests.
 */
export function pelvisWrapShadeValue(
  ndotl: number,
  vz: number,
  ao: number,
  cel: boolean,
): { shade: number; hi: number; sss: number } {
  const form = cel
    ? 0.58 * smooth01((0.52 - ndotl) / 0.18) + 0.3 * smooth01((0.18 - ndotl) / 0.22)
    : Math.min(0.88, Math.max(0, (0.62 - ndotl) * 1.15));
  const wrap = 0.55 * smooth01((0.55 - vz) / 0.52);
  const crease = clamp(ao, 0, 1) * 0.72;
  const shade = Math.min(1, form * 0.55 + wrap * 0.5 + crease);
  const sss = smooth01((ndotl + 0.1) / 0.35) * smooth01((0.68 - ndotl) / 0.38);
  const rawHi = cel ? 0.65 * smooth01((ndotl - 0.78) / 0.14) : Math.min(1, Math.max(0, (ndotl - 0.66) * 2.6));
  const hi = rawHi * (1 - clamp(ao, 0, 1) * 0.85);
  return { shade, hi, sss };
}

/**
 * Draw 3D-derived buttocks, under-buttock fold, intergluteal cleft and inner-thigh wrap shading
 * onto the current canvas (respecting the caller's active clip path).
 * Returns false when the canvas cannot host offscreen rasterization (e.g. headless test mocks).
 */
export function drawPelvisWrap2D(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  shell: PelvisShell | null | undefined,
  palette: RigPalette,
  style: ArtStylePreset,
  opts?: { trunkOnly?: boolean },
): boolean {
  if (!shell || typeof ctx.getTransform !== 'function' || typeof ctx.drawImage !== 'function' || !ctx.canvas) {
    return false;
  }
  const cw = ctx.canvas.width, ch = ctx.canvas.height;
  if (!(cw > 0 && ch > 0)) return false;

  const { pos, norm, isTrunk, fade, ao, tris } = shell;
  const nv = fade.length;
  const B = projectPelvisBasis(frame);
  const T = ctx.getTransform();
  const k = frame.pxPerMetre || 1;
  const cel = !!style.render.cel;
  const trunkOnly = !!opts?.trunkOnly;

  const X = new Float32Array(nv);
  const Y = new Float32Array(nv);
  const Z = new Float32Array(nv);
  const VZ = new Float32Array(nv);
  const SH = new Float32Array(nv);
  const HI = new Float32Array(nv);
  const SS = new Float32Array(nv);

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < nv; i++) {
    const lx = pos[3 * i]!, ly = pos[3 * i + 1]!, lz = pos[3 * i + 2]!;
    const fx = B.ox + lx * B.rx + ly * B.ux + lz * B.fx;
    const fy = B.oy + lx * B.ry + ly * B.uy + lz * B.fy;
    const fz = (B.oz + lx * B.rz + ly * B.uz + lz * B.fz) * k;
    const sx = T.a * fx + T.c * fy + T.e;
    const sy = T.b * fx + T.d * fy + T.f;
    X[i] = sx;
    Y[i] = sy;
    Z[i] = fz;

    const nx = norm[3 * i]!, ny = norm[3 * i + 1]!, nz = norm[3 * i + 2]!;
    const vx = nx * B.nr[0] + ny * B.nu[0] + nz * B.nf[0];
    const vy = nx * B.nr[1] + ny * B.nu[1] + nz * B.nf[1];
    const vz = nx * B.nr[2] + ny * B.nu[2] + nz * B.nf[2];
    VZ[i] = vz;

    const ndotl = vx * LX + vy * LY + vz * LZ;
    const { shade, hi, sss } = pelvisWrapShadeValue(ndotl, vz, ao[i]!, cel);
    SH[i] = shade;
    HI[i] = hi;
    SS[i] = sss;

    if (vz > -0.2 && fade[i]! > 0.01 && (!trunkOnly || isTrunk[i])) {
      if (sx < minX) minX = sx;
      if (sx > maxX) maxX = sx;
      if (sy < minY) minY = sy;
      if (sy > maxY) maxY = sy;
    }
  }

  const bx = Math.max(0, Math.floor(minX) - 1);
  const by = Math.max(0, Math.floor(minY) - 1);
  const ex = Math.min(cw, Math.ceil(maxX) + 1);
  const ey = Math.min(ch, Math.ceil(maxY) + 1);
  const fw = ex - bx, fh = ey - by;
  if (fw < 2 || fh < 2 || fw * fh > 4.2e6) return false;

  const ds = Math.min(1, MAX_DIM / Math.max(fw, fh));
  const w = Math.max(2, Math.ceil(fw * ds));
  const h = Math.max(2, Math.ceil(fh * ds));
  const sc = getScratchCanvas(w, h);
  if (!sc) return false;

  const sctx = sc.getContext('2d', CPU_2D) as CanvasRenderingContext2D | null;
  if (!sctx || typeof sctx.createImageData !== 'function') return false;
  const img = sctx.createImageData(w, h);
  const px = img.data;
  const zbuf = new Float32Array(w * h).fill(-Infinity);

  const skinShade = deriveShadowColor(palette.skin, style, 0.3);
  const sssCol = deriveSubsurfaceColor(palette.skin);
  const shCol = mixHexColors(skinShade, sssCol, 0.25);
  const [sr, sg, sb] = parseHex(shCol);
  const [tr, tg, tb] = parseHex(sssCol);
  const [lr, lg, lb] = parseHex('#fff6ee');

  const shadingMul = clamp(style.render.shading, 0.25, 1.2);
  const shadeStrength = shadingMul * (cel ? 0.52 : 0.56);
  const hiStrength = clamp(0.35 * shadingMul + 0.65 * style.render.rimLight, 0.12, 1.2) * (cel ? 0.14 : 0.17);
  const sssStrength = shadingMul * 0.2;

  for (let t = 0; t + 2 < tris.length; t += 3) {
    const i0 = tris[t]!, i1 = tris[t + 1]!, i2 = tris[t + 2]!;
    if (trunkOnly && (!isTrunk[i0] || !isTrunk[i1] || !isTrunk[i2])) continue;
    if (VZ[i0]! + VZ[i1]! + VZ[i2]! < -0.25) continue;
    const f0 = fade[i0]!, f1 = fade[i1]!, f2 = fade[i2]!;
    if (f0 + f1 + f2 < 0.02) continue;

    const x0 = (X[i0]! - bx) * ds, y0 = (Y[i0]! - by) * ds;
    const x1 = (X[i1]! - bx) * ds, y1 = (Y[i1]! - by) * ds;
    const x2 = (X[i2]! - bx) * ds, y2 = (Y[i2]! - by) * ds;
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(area) < 0.05) continue;

    const invA = 1 / area;
    const xMin = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
    const xMax = Math.min(w - 1, Math.ceil(Math.max(x0, x1, x2)));
    const yMin = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
    const yMax = Math.min(h - 1, Math.ceil(Math.max(y0, y1, y2)));
    const z0 = Z[i0]!, z1 = Z[i1]!, z2 = Z[i2]!;
    const sh0 = SH[i0]!, sh1 = SH[i1]!, sh2 = SH[i2]!;
    const hi0 = HI[i0]!, hi1 = HI[i1]!, hi2 = HI[i2]!;
    const ss0 = SS[i0]!, ss1 = SS[i1]!, ss2 = SS[i2]!;

    for (let y = yMin; y <= yMax; y++) {
      const py = y + 0.5;
      for (let x = xMin; x <= xMax; x++) {
        const pxX = x + 0.5;
        const w0 = ((x1 - pxX) * (y2 - py) - (x2 - pxX) * (y1 - py)) * invA;
        const w1 = ((x2 - pxX) * (y0 - py) - (x0 - pxX) * (y2 - py)) * invA;
        const w2 = 1 - w0 - w1;
        if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;

        const z = w0 * z0 + w1 * z1 + w2 * z2;
        const idx = y * w + x;
        if (z <= zbuf[idx]!) continue;
        zbuf[idx] = z;

        const fw0 = Math.max(0, w0), fw1 = Math.max(0, w1), fw2 = Math.max(0, w2);
        const f = fw0 * f0 + fw1 * f1 + fw2 * f2;
        if (f < 0.01) continue;

        const shA = Math.min(0.48, (fw0 * sh0 + fw1 * sh1 + fw2 * sh2) * f * shadeStrength);
        const hiA = Math.min(0.18, (fw0 * hi0 + fw1 * hi1 + fw2 * hi2) * f * hiStrength);
        const ssA = (fw0 * ss0 + fw1 * ss1 + fw2 * ss2) * f * sssStrength;
        const net = shA - hiA;

        const o = idx * 4;
        if (net >= 0) {
          const sMix = ssA / Math.max(1e-4, net + ssA);
          px[o] = Math.round(lerp(sr, tr, sMix));
          px[o + 1] = Math.round(lerp(sg, tg, sMix));
          px[o + 2] = Math.round(lerp(sb, tb, sMix));
          px[o + 3] = Math.min(255, (net + ssA * 0.45) * 255);
        } else {
          px[o] = lr;
          px[o + 1] = lg;
          px[o + 2] = lb;
          px[o + 3] = Math.min(255, -net * 255);
        }
      }
    }
  }

  blurPremulRGBA(px, w, h, 1);
  sctx.putImageData(img, 0, 0);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const prevSmooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(sc as CanvasImageSource, 0, 0, w, h, bx, by, fw, fh);
  ctx.imageSmoothingEnabled = prevSmooth;
  ctx.restore();

  // Projected anatomical crease accents (intergluteal cleft & infragluteal under-buttock fold)
  // that stay anchored on the 3D surface as the body rotates and pitches.
  drawPelvisCreaseAccents(ctx, frame, B, palette, style, cel);
  return true;
}

/** Separable [1,2,1]/4 blur on premultiplied RGBA so coarse triangle facets smooth out without grey halos. */
function blurPremulRGBA(px: Uint8ClampedArray, w: number, h: number, passes: number) {
  const n = w * h * 4;
  const bufA = new Float32Array(n);
  const bufB = new Float32Array(n);
  for (let i = 0; i < n; i += 4) {
    const a = px[i + 3]! / 255;
    bufA[i] = px[i]! * a;
    bufA[i + 1] = px[i + 1]! * a;
    bufA[i + 2] = px[i + 2]! * a;
    bufA[i + 3] = px[i + 3]!;
  }
  const rowStride = w * 4;
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 0; y < h; y++) {
      const r = y * rowStride;
      for (let x = 0; x < w; x++) {
        const xm = Math.max(0, x - 1) * 4, xc = x * 4, xp = Math.min(w - 1, x + 1) * 4;
        for (let c = 0; c < 4; c++) {
          bufB[r + xc + c] = (bufA[r + xm + c]! + 2 * bufA[r + xc + c]! + bufA[r + xp + c]!) * 0.25;
        }
      }
    }
    for (let y = 0; y < h; y++) {
      const ym = Math.max(0, y - 1) * rowStride, yc = y * rowStride, yp = Math.min(h - 1, y + 1) * rowStride;
      for (let x = 0; x < w; x++) {
        const xc = x * 4;
        for (let c = 0; c < 4; c++) {
          bufA[yc + xc + c] = (bufB[ym + xc + c]! + 2 * bufB[yc + xc + c]! + bufB[yp + xc + c]!) * 0.25;
        }
      }
    }
  }
  for (let i = 0; i < n; i += 4) {
    const a = bufA[i + 3]!;
    if (a < 0.5) {
      px[i] = 0; px[i + 1] = 0; px[i + 2] = 0; px[i + 3] = 0;
    } else {
      const inv = 255 / a;
      px[i] = Math.round(bufA[i]! * inv);
      px[i + 1] = Math.round(bufA[i + 1]! * inv);
      px[i + 2] = Math.round(bufA[i + 2]! * inv);
      px[i + 3] = Math.round(a);
    }
  }
}

function fillTaperedPolyCurve(
  ctx: CanvasRenderingContext2D,
  pts: [number, number][],
  maxW: number,
  fillStyle: string,
) {
  if (pts.length < 3 || maxW <= 0) return;
  const sampleAt = (t: number): [number, number] => {
    const u = clamp(t, 0, 1) * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(u));
    const f = u - i;
    const p0 = pts[Math.max(0, i - 1)]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    const f2 = f * f, f3 = f2 * f;
    return [
      0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * f + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * f2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * f3),
      0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * f + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * f2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * f3),
    ];
  };
  const N = 10;
  const spine = Array.from({ length: N + 1 }, (_, i) => sampleAt(i / N));
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const p = spine[i]!;
    const a = spine[Math.max(0, i - 1)]!, b = spine[Math.min(N, i + 1)]!;
    const tx = b[0] - a[0], ty = b[1] - a[1], len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len, ny = tx / len;
    const hw = maxW * 0.5 * Math.sin((i / N) * Math.PI);
    left.push([p[0] + nx * hw, p[1] + ny * hw]);
    right.push([p[0] - nx * hw, p[1] - ny * hw]);
  }
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(left[0]![0], left[0]![1]);
  for (let i = 1; i <= N; i++) ctx.lineTo(left[i]![0], left[i]![1]);
  for (let i = N - 1; i >= 0; i--) ctx.lineTo(right[i]![0], right[i]![1]);
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
  ctx.restore();
}

function drawSoftWash(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  hex: string,
  alpha: number,
) {
  if (!(rx > 0 && ry > 0 && alpha > 0.005)) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, rgbaOf(hex, alpha));
  g.addColorStop(0.45, rgbaOf(hex, alpha * 0.58));
  g.addColorStop(0.8, rgbaOf(hex, alpha * 0.14));
  g.addColorStop(1, rgbaOf(hex, 0));
  ctx.fillStyle = g;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function drawPelvisCreaseAccents(
  ctx: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  B: PelvisBasis,
  palette: RigPalette,
  style: ArtStylePreset,
  cel: boolean,
) {
  const unit = frame.scalePx / 168;
  const outlineW = animeOutlineWidth(style, frame.scalePx);
  const skinInk = deriveSkinInk(palette.skinShade, style);
  const skinShade = deriveShadowColor(palette.skin, style, 0.34);
  const sssCol = deriveSubsurfaceColor(palette.skin);
  const shadowMix = mixHexColors(skinShade, sssCol, 0.24);
  const cosYaw = Math.cos(frame.viewYawRad);
  const underPitch = clamp(-Math.sin(frame.viewPitchRad ?? 0) / 0.86, 0, 1);
  const cleftYawOpen = smooth01((Math.abs(cosYaw) - (0.55 - 0.22 * underPitch)) / 0.3);

  const projPt = (lx: number, ly: number, lz: number): [number, number] => [
    B.ox + lx * B.rx + ly * B.ux + lz * B.fx,
    B.oy + lx * B.ry + ly * B.uy + lz * B.fy,
  ];
  const facingOf = (nx: number, ny: number, nz: number) =>
    nx * B.nr[2] + ny * B.nu[2] + nz * B.nf[2];

  // 1. Deep recessed intergluteal cleft valley & tapered crease behind the anus.
  const mid = frame.pelvisMidline;
  if (mid && cleftYawOpen > 0.02) {
    const sStart = mid.sLow + 0.082;
    const sEnd = Math.min(mid.length, mid.sLow + 0.195);
    if (sEnd > sStart + 0.02) {
      const qMid = mid.at((sStart + sEnd) * 0.5);
      const cleftFacing = facingOf(0, qMid.tz, -qMid.ty) * cleftYawOpen;
      if (cleftFacing > 0.04) {
        const pts: [number, number][] = [];
        for (let i = 0; i <= 5; i++) {
          const s = lerp(sStart, sEnd, i / 5);
          const q = mid.at(s);
          pts.push(projPt(0, q.y, q.z));
        }
        const p0 = pts[0]!, p1 = pts[pts.length - 1]!;
        // Soft feathered valley trough so the cheeks visibly part around the cleft.
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pts[0]![0], pts[0]![1]);
        for (let i = 1; i < pts.length - 1; i++) {
          const cur = pts[i]!, nxt = pts[i + 1]!;
          ctx.quadraticCurveTo(cur[0], cur[1], (cur[0] + nxt[0]) * 0.5, (cur[1] + nxt[1]) * 0.5);
        }
        ctx.lineTo(p1[0], p1[1]);
        const vGrad = ctx.createLinearGradient(p0[0], p0[1], p1[0], p1[1]);
        const valleyAlpha = clamp(cleftFacing * 1.05, 0, 1) * (cel ? 0.24 : 0.28);
        vGrad.addColorStop(0, rgbaOf(shadowMix, 0));
        vGrad.addColorStop(0.28, rgbaOf(shadowMix, valleyAlpha));
        vGrad.addColorStop(0.75, rgbaOf(shadowMix, valleyAlpha * 0.75));
        vGrad.addColorStop(1, rgbaOf(shadowMix, 0));
        ctx.strokeStyle = vGrad;
        ctx.lineWidth = Math.max(2.2 * unit, outlineW * 2.2);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.restore();

        // Crisp tapered intergluteal crease line.
        const cleftAlpha = clamp(cleftFacing * 1.1, 0, 1) * (cel ? 0.54 : 0.5);
        fillTaperedPolyCurve(ctx, pts, Math.max(0.46 * unit, outlineW * 0.55), rgbaOf(skinInk, cleftAlpha));
      }
    }
  }

  // 2. Sculpted buttock cheek domes, under-buttock cast shadows, and crisp tapered infragluteal folds.
  const rearVisible = -cosYaw > 0.05 || underPitch > 0.2 || Math.abs(Math.sin(frame.viewYawRad)) > 0.55;
  if (rearVisible) {
    const washOpen = smooth01((-cosYaw + 0.15) / 0.55 + underPitch * 0.5);
    const foldInkOpen = smooth01((-cosYaw - 0.68) / 0.25 + underPitch * 0.35);
    for (const sign of [-1, 1]) {
      const cheekFacing = facingOf(sign * 0.18, 0.12, -0.97);
      if (cheekFacing > 0.1) {
        const [hx, hy] = projPt(sign * 0.066, 0.008, -0.09);
        drawSoftWash(ctx, hx, hy, 3.8 * unit, 3.8 * unit, '#fff6ee', clamp((cheekFacing - 0.1) * 1.15, 0, 1) * 0.14);
      }
      const fDot = facingOf(sign * 0.18, -0.42, -0.88);
      if (fDot > 0.06 && washOpen > 0.04) {
        const baseStrength = clamp((fDot - 0.06) * 1.3, 0, 1);
        const [sx, sy] = projPt(sign * 0.064, -0.072, -0.082);
        drawSoftWash(ctx, sx, sy, 3.4 * unit, 1.55 * unit, shadowMix, baseStrength * washOpen * 0.26);

        if (foldInkOpen > 0.04) {
          const pts: [number, number][] = [
            projPt(sign * 0.028, -0.068, -0.084),
            projPt(sign * 0.066, -0.07, -0.09),
            projPt(sign * 0.104, -0.052, -0.08),
          ];
          fillTaperedPolyCurve(ctx, pts, Math.max(0.46 * unit, outlineW * 0.56), rgbaOf(skinInk, baseStrength * foldInkOpen * 0.48));
        }
      }
    }
  }
}
