import type { ArtStylePreset, RigPalette } from '@lifesim/bundled';
import type { PelvisShell } from './model-sheet-2d';
import type { Rig2DActorFrame } from './rig2d-skeleton';
import { animeOutlineWidth, clamp, deriveShadowColor, deriveSkinInk, deriveSubsurfaceColor, lerp, mixHexColors, rgbaOf } from './anime-style-helpers';

// Upper-left frontal key light matching SurfaceLight.
const LX = -0.28;
const LY = 0.52;
const LZ = 0.8068;

const MAX_DIM = 96;
const OCC_DIM = 112;
const CPU_2D = { willReadFrequently: true } as const;

let scratchCanvas: HTMLCanvasElement | OffscreenCanvas | null = null;
let occMaskCanvas: HTMLCanvasElement | OffscreenCanvas | null = null;
let creaseCanvas: HTMLCanvasElement | OffscreenCanvas | null = null;

function ensureCpuCanvas(slot: 'wrap' | 'occ', w: number, h: number): HTMLCanvasElement | OffscreenCanvas | null {
  let c = slot === 'wrap' ? scratchCanvas : occMaskCanvas;
  if (!c) {
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      c = document.createElement('canvas');
    } else if (typeof OffscreenCanvas !== 'undefined') {
      c = new OffscreenCanvas(w, h);
    } else {
      return null;
    }
    if (slot === 'wrap') scratchCanvas = c;
    else occMaskCanvas = c;
  }
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  return c;
}

function ensureCreaseCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas | null {
  if (!creaseCanvas) {
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      creaseCanvas = document.createElement('canvas');
    } else if (typeof OffscreenCanvas !== 'undefined') {
      creaseCanvas = new OffscreenCanvas(w, h);
    } else {
      return null;
    }
  }
  if (creaseCanvas.width !== w) creaseCanvas.width = w;
  if (creaseCanvas.height !== h) creaseCanvas.height = h;
  return creaseCanvas;
}

function getScratchCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas | null {
  return ensureCpuCanvas('wrap', w, h);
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
  const rx = (px.x - o.x) * inv,
    ry = (px.y - o.y) * inv,
    rz = (px.z - o.z) * inv;
  const ux = (py.x - o.x) * inv,
    uy = (py.y - o.y) * inv,
    uz = (py.z - o.z) * inv;
  const fx = (pz.x - o.x) * inv,
    fy = (pz.y - o.y) * inv,
    fz = (pz.z - o.z) * inv;
  const k = frame.pxPerMetre || 1;
  const unit3 = (a: number, b: number, c: number): [number, number, number] => {
    const l = Math.hypot(a, b, c) || 1;
    return [a / l, b / l, c / l];
  };
  return {
    ox: o.x,
    oy: o.y,
    oz: o.z,
    rx,
    ry,
    rz,
    ux,
    uy,
    uz,
    fx,
    fy,
    fz,
    nr: unit3(rx, -ry, rz * k),
    nu: unit3(ux, -uy, uz * k),
    nf: unit3(fx, -fy, fz * k),
  };
}

/**
 * Pure per-vertex wrap shading intensities in [0..1] from key-light dot product `ndotl`,
 * camera-facing `vz`, geometric crease `ao`, and cel mode flag. Exported for unit tests.
 */
export function pelvisWrapShadeValue(ndotl: number, vz: number, ao: number, cel: boolean): { shade: number; hi: number; sss: number } {
  const aoC = clamp(ao, 0, 1);
  if (cel) {
    const form = 0.56 * smooth01((0.4 - ndotl) / 0.08);
    const wrap = 0.28 * smooth01((0.34 - vz) / 0.12);
    const crease = 0.72 * smooth01((aoC - 0.26) / 0.16);
    const shade = Math.min(0.82, Math.max(form, wrap, crease));
    const sss = 0.4 * smooth01((ndotl + 0.05) / 0.2) * smooth01((0.55 - ndotl) / 0.22);
    const rawHi = 0.36 * smooth01((ndotl - 0.84) / 0.07);
    const hi = rawHi * (1 - aoC * 0.85);
    return { shade, hi, sss };
  }
  const form = Math.min(0.88, Math.max(0, (0.62 - ndotl) * 1.15));
  const wrap = 0.55 * smooth01((0.55 - vz) / 0.52);
  const crease = aoC * 0.82;
  const shade = Math.min(1, form * 0.55 + wrap * 0.5 + crease);
  const sss = smooth01((ndotl + 0.1) / 0.35) * smooth01((0.68 - ndotl) / 0.38);
  const rawHi = Math.min(1, Math.max(0, (ndotl - 0.64) * 2.6));
  const hi = rawHi * (1 - aoC * 0.85);
  return { shade, hi, sss };
}

export interface PelvisOcclusionBuffer {
  bx: number;
  by: number;
  fw: number;
  fh: number;
  w: number;
  h: number;
  ds: number;
  occZ: Float32Array;
  maskPelvisOcclusion: (layerCtx: CanvasRenderingContext2D, surfaceZAt: (frameX: number, frameY: number) => number, biasM?: number) => void;
  isPelvisPointOccluded: (lx: number, ly: number, lz: number, biasM?: number) => boolean;
}

type LimbEdgeFn = { upper: (t: number) => [number, number]; lower: (t: number) => [number, number] };

/**
 * Rasterize a pure CPU 3D depth buffer (camera-space metres) over the pelvis region from:
 * 1) PelvisShell posterior buttock cheeks (|lx| >= 1.6 cm, lz < -1 cm) and upper thigh roots;
 * 2) Live posed thighs (t in [0.06..1.0]) and upper shins (t in [0..0.5]).
 * Used to physically occlude recessed midline features behind the near thigh and near cheek.
 */
export function buildPelvisOcclusionBuffer(
  frame: Pick<Rig2DActorFrame, 'projectPelvis' | 'pxPerMetre' | 'bones'>,
  shell: PelvisShell | null | undefined,
  canvasW: number,
  canvasH: number,
  transform: DOMMatrixReadOnly,
  legEdges?: { l?: LimbEdgeFn; r?: LimbEdgeFn },
): PelvisOcclusionBuffer | null {
  if (!shell || !(canvasW > 1) || !(canvasH > 1)) return null;
  const B = projectPelvisBasis(frame);
  const T = transform;
  const k = frame.pxPerMetre || 1;
  const { pos, isTrunk, tris } = shell;
  const nv = isTrunk.length;

  const SX = new Float32Array(nv);
  const SY = new Float32Array(nv);
  const ZM = new Float32Array(nv);
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (let i = 0; i < nv; i++) {
    const lx = pos[3 * i]!,
      ly = pos[3 * i + 1]!,
      lz = pos[3 * i + 2]!;
    const fx = B.ox + lx * B.rx + ly * B.ux + lz * B.fx;
    const fy = B.oy + lx * B.ry + ly * B.uy + lz * B.fy;
    const fz = B.oz + lx * B.rz + ly * B.uz + lz * B.fz;
    const sx = T.a * fx + T.c * fy + T.e;
    const sy = T.b * fx + T.d * fy + T.f;
    SX[i] = sx;
    SY[i] = sy;
    ZM[i] = fz;
    if (ly >= -0.155 && ly <= 0.08) {
      if (sx < minX) minX = sx;
      if (sx > maxX) maxX = sx;
      if (sy < minY) minY = sy;
      if (sy > maxY) maxY = sy;
    }
  }
  if (!Number.isFinite(minX)) return null;

  const pad = Math.max(8, 0.04 * k * Math.hypot(T.a, T.b));
  const bx = Math.max(0, Math.floor(minX - pad));
  const by = Math.max(0, Math.floor(minY - pad));
  const ex = Math.min(canvasW, Math.ceil(maxX + pad));
  const ey = Math.min(canvasH, Math.ceil(maxY + pad));
  const fw = ex - bx,
    fh = ey - by;
  if (fw < 2 || fh < 2 || fw * fh > 4.2e6) return null;

  const ds = Math.min(1, OCC_DIM / Math.max(fw, fh));
  const w = Math.max(2, Math.ceil(fw * ds));
  const h = Math.max(2, Math.ceil(fh * ds));
  const occZ = new Float32Array(w * h).fill(-Infinity);

  // 1. Posterior buttock cheeks + shell upper thighs (excluding central midline |lx| < 1.6 cm).
  for (let t = 0; t + 2 < tris.length; t += 3) {
    const i0 = tris[t]!,
      i1 = tris[t + 1]!,
      i2 = tris[t + 2]!;
    const cx = (pos[3 * i0]! + pos[3 * i1]! + pos[3 * i2]!) / 3;
    const cz = (pos[3 * i0 + 2]! + pos[3 * i1 + 2]! + pos[3 * i2 + 2]!) / 3;
    const cy = (pos[3 * i0 + 1]! + pos[3 * i1 + 1]! + pos[3 * i2 + 1]!) / 3;
    if (Math.abs(cx) < 0.016) continue;
    const allTrunk = isTrunk[i0]! && isTrunk[i1]! && isTrunk[i2]!;
    if (allTrunk && (cz > -0.01 || cy > 0.05)) continue;

    const x0 = (SX[i0]! - bx) * ds,
      y0 = (SY[i0]! - by) * ds;
    const x1 = (SX[i1]! - bx) * ds,
      y1 = (SY[i1]! - by) * ds;
    const x2 = (SX[i2]! - bx) * ds,
      y2 = (SY[i2]! - by) * ds;
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(area) < 0.04) continue;
    const invA = 1 / area;
    const xMin = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
    const xMax = Math.min(w - 1, Math.ceil(Math.max(x0, x1, x2)));
    const yMin = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
    const yMax = Math.min(h - 1, Math.ceil(Math.max(y0, y1, y2)));
    const z0 = ZM[i0]!,
      z1 = ZM[i1]!,
      z2 = ZM[i2]!;

    for (let y = yMin; y <= yMax; y++) {
      const py = y + 0.5;
      for (let x = xMin; x <= xMax; x++) {
        const pxX = x + 0.5;
        const w0 = ((x1 - pxX) * (y2 - py) - (x2 - pxX) * (y1 - py)) * invA;
        const w1 = ((x2 - pxX) * (y0 - py) - (x0 - pxX) * (y2 - py)) * invA;
        const w2 = 1 - w0 - w1;
        if (w0 < -0.01 || w1 < -0.01 || w2 < -0.01) continue;
        const z = w0 * z0 + w1 * z1 + w2 * z2;
        const idx = y * w + x;
        if (z > occZ[idx]!) occZ[idx] = z;
      }
    }
  }

  // 2. Live posed thighs & upper shins as 3D cylindrical surfaces in frame -> grid space.
  const rasterLimb = (
    seg: Rig2DActorFrame['bones'][string] | undefined,
    edgeFn: ((t: number) => [number, number]) | undefined,
    tStart: number,
    tEnd: number,
  ) => {
    if (!seg) return;
    const fx0 = seg.start.x,
      fy0 = seg.start.y,
      fz0 = seg.start.z;
    const fx1 = seg.end.x,
      fy1 = seg.end.y,
      fz1 = seg.end.z;
    const sx0 = T.a * fx0 + T.c * fy0 + T.e,
      sy0 = T.b * fx0 + T.d * fy0 + T.f;
    const sx1 = T.a * fx1 + T.c * fy1 + T.e,
      sy1 = T.b * fx1 + T.d * fy1 + T.f;
    const gx0 = (sx0 - bx) * ds,
      gy0 = (sy0 - by) * ds;
    const gx1 = (sx1 - bx) * ds,
      gy1 = (sy1 - by) * ds;
    const ux = gx1 - gx0,
      uy = gy1 - gy0;
    const len = Math.hypot(ux, uy);
    if (len < 0.5) return;

    const fdx = fx1 - fx0,
      fdy = fy1 - fy0;
    const fLen = Math.hypot(fdx, fdy) || 1;
    const fnx = -fdy / fLen,
      fny = fdx / fLen;
    const pxScale = Math.hypot(T.a * fnx + T.c * fny, T.b * fnx + T.d * fny) * ds;
    const maxR = Math.max(seg.radiusStart, seg.radiusEnd) * pxScale * 1.15;

    const xMin = Math.max(0, Math.floor(Math.min(lerp(gx0, gx1, tStart), lerp(gx0, gx1, tEnd)) - maxR));
    const xMax = Math.min(w - 1, Math.ceil(Math.max(lerp(gx0, gx1, tStart), lerp(gx0, gx1, tEnd)) + maxR));
    const yMin = Math.max(0, Math.floor(Math.min(lerp(gy0, gy1, tStart), lerp(gy0, gy1, tEnd)) - maxR));
    const yMax = Math.min(h - 1, Math.ceil(Math.max(lerp(gy0, gy1, tStart), lerp(gy0, gy1, tEnd)) + maxR));
    if (xMax < xMin || yMax < yMin) return;

    const invLen2 = 1 / (ux * ux + uy * uy);
    const nx = -uy / len,
      ny = ux / len;
    const STEPS = 16;
    const eNeg = new Float32Array(STEPS + 1);
    const ePos = new Float32Array(STEPS + 1);
    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS;
      if (edgeFn) {
        const [n, p] = edgeFn(t);
        eNeg[i] = n * pxScale;
        ePos[i] = p * pxScale;
      } else {
        const r = lerp(seg.radiusStart, seg.radiusEnd, t) * pxScale;
        eNeg[i] = -r;
        ePos[i] = r;
      }
    }

    for (let y = yMin; y <= yMax; y++) {
      const py = y + 0.5 - gy0;
      for (let x = xMin; x <= xMax; x++) {
        const pxX = x + 0.5 - gx0;
        const t = (pxX * ux + py * uy) * invLen2;
        if (t < tStart || t > tEnd) continue;
        const off = pxX * nx + py * ny;
        const tf = clamp(t, 0, 1) * STEPS;
        const i0 = Math.min(STEPS - 1, Math.floor(tf)),
          ft = tf - i0;
        const lo = lerp(eNeg[i0]!, eNeg[i0 + 1]!, ft);
        const hi = lerp(ePos[i0]!, ePos[i0 + 1]!, ft);
        if (off < lo || off > hi) continue;
        const mid = (lo + hi) * 0.5;
        const hr = Math.max(1e-3, (hi - lo) * 0.5);
        const u = (off - mid) / hr;
        const hrMetres = hr / Math.max(1e-3, pxScale * k);
        const z = lerp(fz0, fz1, t) + hrMetres * Math.sqrt(Math.max(0, 1 - u * u));
        const idx = y * w + x;
        if (z > occZ[idx]!) occZ[idx] = z;
      }
    }
  };

  rasterLimb(frame.bones.lThigh, legEdges?.l?.upper, 0.08, 1.0);
  rasterLimb(frame.bones.rThigh, legEdges?.r?.upper, 0.08, 1.0);
  rasterLimb(frame.bones.lShin, legEdges?.l?.lower, 0.0, 0.5);
  rasterLimb(frame.bones.rShin, legEdges?.r?.lower, 0.0, 0.5);

  const det = T.a * T.d - T.b * T.c || 1;
  const invA = T.d / det,
    invB = -T.b / det,
    invC = -T.c / det,
    invD = T.a / det;
  const invE = (T.c * T.f - T.d * T.e) / det;
  const invF = (T.b * T.e - T.a * T.f) / det;

  const isPelvisPointOccluded = (lx: number, ly: number, lz: number, biasM = 0.012): boolean => {
    const fx = B.ox + lx * B.rx + ly * B.ux + lz * B.fx;
    const fy = B.oy + lx * B.ry + ly * B.uy + lz * B.fy;
    const fz = B.oz + lx * B.rz + ly * B.uz + lz * B.fz;
    const sx = T.a * fx + T.c * fy + T.e;
    const sy = T.b * fx + T.d * fy + T.f;
    const gx = Math.round((sx - bx) * ds - 0.5);
    const gy = Math.round((sy - by) * ds - 0.5);
    if (gx < 0 || gx >= w || gy < 0 || gy >= h) return false;
    return occZ[gy * w + gx]! > fz + biasM;
  };

  const maskPelvisOcclusion = (layerCtx: CanvasRenderingContext2D, surfaceZAt: (frameX: number, frameY: number) => number, biasM = 0.008) => {
    const mc = ensureCpuCanvas('occ', w, h);
    if (!mc) return;
    const mctx = mc.getContext('2d', CPU_2D) as CanvasRenderingContext2D | null;
    if (!mctx || typeof mctx.createImageData !== 'function') return;
    const mImg = mctx.createImageData(w, h);
    const mp = mImg.data;
    const invDs = 1 / ds;
    for (let y = 0; y < h; y++) {
      const sy = by + (y + 0.5) * invDs;
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const oz = occZ[row + x]!;
        if (!Number.isFinite(oz)) continue;
        const sx = bx + (x + 0.5) * invDs;
        const fx = invA * sx + invC * sy + invE;
        const fy = invB * sx + invD * sy + invF;
        const sz = surfaceZAt(fx, fy);
        const dz = oz - (sz + biasM);
        if (dz <= 0) continue;
        const a = Math.round(smooth01(dz / 0.012) * 255);
        if (a <= 0) continue;
        const o = (row + x) * 4;
        mp[o] = 255;
        mp[o + 1] = 255;
        mp[o + 2] = 255;
        mp[o + 3] = a;
      }
    }
    blurPremulRGBA(mp, w, h, 1);
    mctx.putImageData(mImg, 0, 0);
    layerCtx.save();
    layerCtx.setTransform(1, 0, 0, 1, 0, 0);
    layerCtx.globalCompositeOperation = 'destination-out';
    const prevSmooth = layerCtx.imageSmoothingEnabled;
    layerCtx.imageSmoothingEnabled = true;
    layerCtx.drawImage(mc as CanvasImageSource, 0, 0, w, h, bx, by, fw, fh);
    layerCtx.imageSmoothingEnabled = prevSmooth;
    layerCtx.restore();
  };

  return { bx, by, fw, fh, w, h, ds, occZ, maskPelvisOcclusion, isPelvisPointOccluded };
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
  opts?: { trunkOnly?: boolean; occBuf?: PelvisOcclusionBuffer | null },
): boolean {
  if (!shell || typeof ctx.getTransform !== 'function' || typeof ctx.drawImage !== 'function' || !ctx.canvas) {
    return false;
  }
  const cw = ctx.canvas.width,
    ch = ctx.canvas.height;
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

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (let i = 0; i < nv; i++) {
    const lx = pos[3 * i]!,
      ly = pos[3 * i + 1]!,
      lz = pos[3 * i + 2]!;
    const fx = B.ox + lx * B.rx + ly * B.ux + lz * B.fx;
    const fy = B.oy + lx * B.ry + ly * B.uy + lz * B.fy;
    const fz = (B.oz + lx * B.rz + ly * B.uz + lz * B.fz) * k;
    const sx = T.a * fx + T.c * fy + T.e;
    const sy = T.b * fx + T.d * fy + T.f;
    X[i] = sx;
    Y[i] = sy;
    Z[i] = fz;

    const nx = norm[3 * i]!,
      ny = norm[3 * i + 1]!,
      nz = norm[3 * i + 2]!;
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
  const fw = ex - bx,
    fh = ey - by;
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
  const shadeStrength = shadingMul * (cel ? 0.38 : 0.6);
  const hiStrength = clamp(0.35 * shadingMul + 0.65 * style.render.rimLight, 0.12, 1.2) * (cel ? 0.09 : 0.19);
  const sssStrength = shadingMul * (cel ? 0.1 : 0.22);
  const shCap = cel ? 0.28 : 0.54;
  const hiCap = cel ? 0.09 : 0.22;

  const occBuf = opts?.occBuf;
  for (let t = 0; t + 2 < tris.length; t += 3) {
    const i0 = tris[t]!,
      i1 = tris[t + 1]!,
      i2 = tris[t + 2]!;
    if (trunkOnly && (!isTrunk[i0] || !isTrunk[i1] || !isTrunk[i2])) continue;
    if (VZ[i0]! + VZ[i1]! + VZ[i2]! < -0.25) continue;
    const f0 = fade[i0]!,
      f1 = fade[i1]!,
      f2 = fade[i2]!;
    const triIsTrunk = !!(isTrunk[i0] && isTrunk[i1] && isTrunk[i2]);

    const x0 = (X[i0]! - bx) * ds,
      y0 = (Y[i0]! - by) * ds;
    const x1 = (X[i1]! - bx) * ds,
      y1 = (Y[i1]! - by) * ds;
    const x2 = (X[i2]! - bx) * ds,
      y2 = (Y[i2]! - by) * ds;
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(area) < 0.05) continue;

    const invA = 1 / area;
    const xMin = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
    const xMax = Math.min(w - 1, Math.ceil(Math.max(x0, x1, x2)));
    const yMin = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
    const yMax = Math.min(h - 1, Math.ceil(Math.max(y0, y1, y2)));
    const z0 = Z[i0]!,
      z1 = Z[i1]!,
      z2 = Z[i2]!;
    const sh0 = SH[i0]!,
      sh1 = SH[i1]!,
      sh2 = SH[i2]!;
    const hi0 = HI[i0]!,
      hi1 = HI[i1]!,
      hi2 = HI[i2]!;
    const ss0 = SS[i0]!,
      ss1 = SS[i1]!,
      ss2 = SS[i2]!;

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

        const o = idx * 4;
        if (triIsTrunk && occBuf) {
          const sx = bx + (x + 0.5) / ds;
          const sy = by + (y + 0.5) / ds;
          const ox = Math.round((sx - occBuf.bx) * occBuf.ds - 0.5);
          const oy = Math.round((sy - occBuf.by) * occBuf.ds - 0.5);
          if (ox >= 0 && ox < occBuf.w && oy >= 0 && oy < occBuf.h) {
            if (occBuf.occZ[oy * occBuf.w + ox]! > z / k + 0.008) {
              px[o] = 0;
              px[o + 1] = 0;
              px[o + 2] = 0;
              px[o + 3] = 0;
              continue;
            }
          }
        }

        const fw0 = Math.max(0, w0),
          fw1 = Math.max(0, w1),
          fw2 = Math.max(0, w2);
        const f = fw0 * f0 + fw1 * f1 + fw2 * f2;
        if (f < 0.01) {
          px[o] = 0;
          px[o + 1] = 0;
          px[o + 2] = 0;
          px[o + 3] = 0;
          continue;
        }

        const shA = Math.min(shCap, (fw0 * sh0 + fw1 * sh1 + fw2 * sh2) * f * shadeStrength);
        const hiA = Math.min(hiCap, (fw0 * hi0 + fw1 * hi1 + fw2 * hi2) * f * hiStrength);
        const ssA = (fw0 * ss0 + fw1 * ss1 + fw2 * ss2) * f * sssStrength;
        const net = shA - hiA;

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
  drawPelvisCreaseAccents(ctx, frame, B, palette, style, cel, opts?.occBuf);
  return true;
}

let blurBufA: Float32Array | null = null;
let blurBufB: Float32Array | null = null;

/** Separable [1,2,1]/4 blur on premultiplied RGBA so coarse triangle facets smooth out without grey halos. */
function blurPremulRGBA(px: Uint8ClampedArray, w: number, h: number, passes: number) {
  const n = w * h * 4;
  if (!blurBufA || blurBufA.length < n) blurBufA = new Float32Array(n);
  if (!blurBufB || blurBufB.length < n) blurBufB = new Float32Array(n);
  const bufA = blurBufA;
  const bufB = blurBufB;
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
        const xm = Math.max(0, x - 1) * 4,
          xc = x * 4,
          xp = Math.min(w - 1, x + 1) * 4;
        for (let c = 0; c < 4; c++) {
          bufB[r + xc + c] = (bufA[r + xm + c]! + 2 * bufA[r + xc + c]! + bufA[r + xp + c]!) * 0.25;
        }
      }
    }
    for (let y = 0; y < h; y++) {
      const ym = Math.max(0, y - 1) * rowStride,
        yc = y * rowStride,
        yp = Math.min(h - 1, y + 1) * rowStride;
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
      px[i] = 0;
      px[i + 1] = 0;
      px[i + 2] = 0;
      px[i + 3] = 0;
    } else {
      const inv = 255 / a;
      px[i] = Math.round(bufA[i]! * inv);
      px[i + 1] = Math.round(bufA[i + 1]! * inv);
      px[i + 2] = Math.round(bufA[i + 2]! * inv);
      px[i + 3] = Math.round(a);
    }
  }
}

function fillTaperedPolyCurve(ctx: CanvasRenderingContext2D, pts: [number, number][], maxW: number, fillStyle: string) {
  if (pts.length < 3 || maxW <= 0) return;
  const sampleAt = (t: number): [number, number] => {
    const u = clamp(t, 0, 1) * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(u));
    const f = u - i;
    const p0 = pts[Math.max(0, i - 1)]!,
      p1 = pts[i]!,
      p2 = pts[i + 1]!,
      p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    const f2 = f * f,
      f3 = f2 * f;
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
    const a = spine[Math.max(0, i - 1)]!,
      b = spine[Math.min(N, i + 1)]!;
    const tx = b[0] - a[0],
      ty = b[1] - a[1],
      len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len,
      ny = tx / len;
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

function drawSoftWash(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, hex: string, alpha: number) {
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
  occBuf?: PelvisOcclusionBuffer | null,
) {
  const unit = frame.scalePx / 168;
  const outlineW = animeOutlineWidth(style, frame.scalePx);
  const skinInk = deriveSkinInk(palette.skinShade, style);
  const skinShade = deriveShadowColor(palette.skin, style, 0.34);
  const sssCol = deriveSubsurfaceColor(palette.skin);
  const shadowMix = mixHexColors(skinShade, sssCol, 0.24);
  const cosYaw = Math.cos(frame.viewYawRad);
  const sinYaw = Math.sin(frame.viewYawRad) * (frame.flipX ? -1 : 1);
  const underPitch = clamp(-Math.sin(frame.viewPitchRad ?? 0) / 0.86, 0, 1);
  const cleftYawOpen = smooth01((Math.abs(cosYaw) - (0.48 - 0.2 * underPitch)) / 0.32);

  const projPt = (lx: number, ly: number, lz: number): [number, number] => [
    B.ox + lx * B.rx + ly * B.ux + lz * B.fx,
    B.oy + lx * B.ry + ly * B.uy + lz * B.fy,
  ];
  const projPtZ = (lx: number, ly: number, lz: number): [number, number, number] => [
    B.ox + lx * B.rx + ly * B.ux + lz * B.fx,
    B.oy + lx * B.ry + ly * B.uy + lz * B.fy,
    B.oz + lx * B.rz + ly * B.uz + lz * B.fz,
  ];
  const facingOf = (nx: number, ny: number, nz: number) => nx * B.nr[2] + ny * B.nu[2] + nz * B.nf[2];

  const creaseSegs: { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }[] = [];
  const recordPolylineZ = (pts3: [number, number, number][]) => {
    for (let i = 0; i < pts3.length - 1; i++) {
      const a = pts3[i]!,
        b = pts3[i + 1]!;
      creaseSegs.push({ x0: a[0], y0: a[1], z0: a[2], x1: b[0], y1: b[1], z1: b[2] });
    }
  };

  const mid = frame.pelvisMidline;
  const creasePtsLocal: [number, number, number][] = [];
  if (mid && cleftYawOpen > 0.02) {
    const sStart = mid.sLow + 0.056;
    const sEnd = Math.min(mid.length, mid.sLow + 0.185);
    if (sEnd > sStart + 0.02) {
      for (let i = 0; i <= 6; i++) {
        const q = mid.at(lerp(sStart, sEnd, i / 6));
        creasePtsLocal.push([0, q.y, q.z]);
      }
    }
  }
  const rearVisible = -cosYaw > 0.02 || underPitch > 0.2 || Math.abs(sinYaw) > 0.5;
  const washOpen = rearVisible ? smooth01((-cosYaw + 0.18) / 0.52 + underPitch * 0.45) : 0;
  const foldInkOpen = rearVisible ? smooth01((-cosYaw - 0.18) / 0.42 + underPitch * 0.35) : 0;
  if (rearVisible && foldInkOpen > 0.04) {
    for (const sign of [-1, 1]) {
      creasePtsLocal.push(
        [sign * 0.02, -0.068, -0.052],
        [sign * 0.054, -0.076, -0.088],
        [sign * 0.094, -0.058, -0.084],
        [sign * 0.11, -0.028, -0.062],
      );
    }
  }
  const frontVisible = cosYaw > -0.15 || underPitch > 0.18;
  const groinOpen = frontVisible ? smooth01((cosYaw + 0.15) / 0.55 + underPitch * 0.65) : 0;
  const frontFacing = frontVisible ? clamp(Math.max(facingOf(0, -0.35, 0.92), underPitch * 0.85), 0, 1) : 0;
  const alphaGroin = groinOpen * frontFacing * (cel ? 0.44 : 0.36);
  if (frontVisible && alphaGroin > 0.04) {
    for (const sign of [-1, 1]) {
      creasePtsLocal.push(
        [sign * 0.086, -0.024, 0.082],
        [sign * 0.054, -0.06, 0.07],
        [sign * 0.036, -0.077, 0.04],
        [sign * 0.038, -0.075, 0.002],
        [sign * 0.046, -0.068, -0.04],
      );
    }
  }
  const needsOccMask = !!occBuf && creasePtsLocal.some(([lx, ly, lz]) => occBuf.isPelvisPointOccluded(lx, ly, lz, -0.015));

  const canMaskLayer =
    needsOccMask &&
    !!occBuf &&
    typeof ctx.getTransform === 'function' &&
    typeof ctx.drawImage === 'function' &&
    !!ctx.canvas &&
    ctx.canvas.width > 1 &&
    ctx.canvas.height > 1;
  const cw = ctx.canvas?.width ?? 0;
  const ch = ctx.canvas?.height ?? 0;
  const cCanvas = canMaskLayer ? ensureCreaseCanvas(cw, ch) : null;
  const cctx = (cCanvas?.getContext('2d') as CanvasRenderingContext2D | null) ?? null;
  const targetCtx = cctx ?? ctx;
  const pad = Math.ceil(16 * unit + 8);
  const dx0 = occBuf ? Math.max(0, Math.floor(occBuf.bx - pad)) : 0;
  const dy0 = occBuf ? Math.max(0, Math.floor(occBuf.by - pad)) : 0;
  const dx1 = occBuf ? Math.min(cw, Math.ceil(occBuf.bx + occBuf.fw + pad)) : cw;
  const dy1 = occBuf ? Math.min(ch, Math.ceil(occBuf.by + occBuf.fh + pad)) : ch;
  const dw = Math.max(0, dx1 - dx0);
  const dh = Math.max(0, dy1 - dy0);

  if (cctx) {
    const T = ctx.getTransform();
    cctx.save();
    cctx.setTransform(1, 0, 0, 1, 0, 0);
    if (dw > 0 && dh > 0) cctx.clearRect(dx0, dy0, dw, dh);
    cctx.setTransform(T);
  }

  // 1. Deep recessed intergluteal cleft valley & tapered crease connecting cleanly to sAnal.
  //    Drawn complete & pixel-masked via occBuf when near occlusion so no discrete point popping occurs on rotation.
  if (mid && cleftYawOpen > 0.02) {
    const sStart = mid.sLow + 0.056;
    const sEnd = Math.min(mid.length, mid.sLow + 0.185);
    if (sEnd > sStart + 0.02) {
      const qMid = mid.at((sStart + sEnd) * 0.5);
      const cleftFacing = facingOf(0, qMid.tz, -qMid.ty) * cleftYawOpen;
      if (cleftFacing > 0.04) {
        const pts3: [number, number, number][] = [];
        for (let i = 0; i <= 6; i++) {
          const s = lerp(sStart, sEnd, i / 6);
          const q = mid.at(s);
          pts3.push(projPtZ(0, q.y, q.z));
        }
        recordPolylineZ(pts3);
        const visPts: [number, number][] = pts3.map(([x, y]) => [x, y]);
        const p0 = visPts[0]!,
          p1 = visPts[visPts.length - 1]!;
        targetCtx.save();
        targetCtx.beginPath();
        targetCtx.moveTo(p0[0], p0[1]);
        for (let i = 1; i < visPts.length - 1; i++) {
          const cur = visPts[i]!,
            nxt = visPts[i + 1]!;
          targetCtx.quadraticCurveTo(cur[0], cur[1], (cur[0] + nxt[0]) * 0.5, (cur[1] + nxt[1]) * 0.5);
        }
        targetCtx.lineTo(p1[0], p1[1]);
        const vGrad = targetCtx.createLinearGradient(p0[0], p0[1], p1[0], p1[1]);
        const valleyAlpha = Math.min(cel ? 0.18 : 0.3, clamp(cleftFacing * 1.05, 0, 1) * (cel ? 0.18 : 0.3));
        vGrad.addColorStop(0, rgbaOf(shadowMix, 0));
        vGrad.addColorStop(0.28, rgbaOf(shadowMix, valleyAlpha));
        vGrad.addColorStop(0.75, rgbaOf(shadowMix, valleyAlpha * 0.78));
        vGrad.addColorStop(1, rgbaOf(shadowMix, 0));
        targetCtx.strokeStyle = vGrad;
        targetCtx.lineWidth = cel ? Math.max(1.6 * unit, outlineW * 1.6) : Math.max(2.2 * unit, outlineW * 2.2);
        targetCtx.lineCap = 'round';
        targetCtx.lineJoin = 'round';
        targetCtx.stroke();
        targetCtx.restore();

        const cleftAlpha = clamp(cleftFacing * 1.15, 0, 1) * (cel ? 0.54 : 0.48);
        fillTaperedPolyCurve(targetCtx, visPts, Math.max(0.42 * unit, outlineW * 0.56), rgbaOf(skinInk, cleftAlpha));
      }
    }
  }

  // 2. Connected infragluteal cheek folds (cradling cheek -> inner-thigh root), avoiding stray hip slashes.
  if (rearVisible) {
    for (const sign of [-1, 1]) {
      if (!cel) {
        const cheekFacing = facingOf(sign * 0.18, 0.12, -0.97);
        if (cheekFacing > 0.1) {
          const [hx, hy] = projPt(sign * 0.066, 0.008, -0.09);
          drawSoftWash(ctx, hx, hy, 4.0 * unit, 4.0 * unit, '#fff6ee', clamp((cheekFacing - 0.1) * 1.15, 0, 1) * 0.14);
        }
      }
      const fDot = facingOf(sign * 0.18, -0.42, -0.88);
      if (fDot > 0.05 && washOpen > 0.04) {
        const baseStrength = clamp((fDot - 0.05) * 1.35, 0, 1);
        const [sx, sy] = projPt(sign * 0.064, -0.072, -0.082);
        drawSoftWash(ctx, sx, sy, 3.2 * unit, (cel ? 1.2 : 1.65) * unit, shadowMix, baseStrength * washOpen * (cel ? 0.16 : 0.28));

        if (foldInkOpen > 0.04) {
          const anchors: [number, number, number][] = [
            [sign * 0.02, -0.068, -0.052],
            [sign * 0.054, -0.076, -0.088],
            [sign * 0.094, -0.058, -0.084],
            [sign * 0.11, -0.028, -0.062],
          ];
          const pts3 = anchors.map(([lx, ly, lz]) => projPtZ(lx, ly, lz));
          recordPolylineZ(pts3);
          const foldPts: [number, number][] = pts3.map(([x, y]) => [x, y]);
          fillTaperedPolyCurve(targetCtx, foldPts, Math.max(0.42 * unit, outlineW * 0.6), rgbaOf(skinInk, baseStrength * foldInkOpen * 0.52));
        }
      }
    }
  }

  // 3. Connected groin / inguinal / labiocrural contour cradling the vulva & perineum between thighs and hips.
  if (frontVisible) {
    if (alphaGroin > 0.04) {
      for (const sign of [-1, 1]) {
        const gAnchors: [number, number, number][] = [
          [sign * 0.086, -0.024, 0.082],
          [sign * 0.054, -0.06, 0.07],
          [sign * 0.036, -0.077, 0.04],
          [sign * 0.038, -0.075, 0.002],
          [sign * 0.046, -0.068, -0.04],
        ];
        const pts3 = gAnchors.map(([lx, ly, lz]) => projPtZ(lx, ly, lz));
        recordPolylineZ(pts3);
        const gPts: [number, number][] = pts3.map(([x, y]) => [x, y]);
        const gFacing = clamp(facingOf(sign * 0.25, -0.4, 0.88) + underPitch * 0.4, 0.2, 1);
        fillTaperedPolyCurve(targetCtx, gPts, Math.max(0.36 * unit, outlineW * 0.48), rgbaOf(skinInk, alphaGroin * gFacing));
      }
    }
    if (!cel) {
      for (const sign of [-1, 1]) {
        const gDot = facingOf(sign * 0.22, -0.35, 0.91);
        if (gDot <= 0.1) continue;
        const [gx, gy] = projPt(sign * 0.044, -0.074, 0.036);
        drawSoftWash(ctx, gx, gy, 2.2 * unit, 1.8 * unit, shadowMix, groinOpen * clamp(gDot, 0, 1) * 0.16);
      }
    }
  }

  if (cctx && occBuf) {
    if (creaseSegs.length > 0 && dw > 0 && dh > 0) {
      const creaseZAt = (fx: number, fy: number): number => {
        let bestD2 = Infinity;
        let bestZ = -Infinity;
        for (let i = 0; i < creaseSegs.length; i++) {
          const s = creaseSegs[i]!;
          const dx = s.x1 - s.x0,
            dy = s.y1 - s.y0;
          const len2 = dx * dx + dy * dy || 1e-6;
          const t = clamp(((fx - s.x0) * dx + (fy - s.y0) * dy) / len2, 0, 1);
          const cx = s.x0 + dx * t - fx;
          const cy = s.y0 + dy * t - fy;
          const d2 = cx * cx + cy * cy;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestZ = lerp(s.z0, s.z1, t);
          }
        }
        return bestZ;
      };
      occBuf.maskPelvisOcclusion(cctx, creaseZAt, 0.01);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(cCanvas as CanvasImageSource, dx0, dy0, dw, dh, dx0, dy0, dw, dh);
      ctx.restore();
    }
    cctx.restore();
  }
}
