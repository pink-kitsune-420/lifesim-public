import { describe, expect, it } from 'vitest';
import { BUILTIN_POSES, resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { LIMB_SEGMENTS, SHEET_YAWS, limbEdgesAt, modelSheetFor, pelvisMidlineAt, torsoEdgesAt } from '../src/lib/rig2d/model-sheet-2d';
import { buildPelvisOcclusionBuffer, drawPelvisWrap2D, pelvisWrapShadeValue } from '../src/lib/rig2d/pelvis-wrap-2d';
import { evaluateRig2DFrame } from '../src/lib/rig2d/rig2d-skeleton';

const style = resolveArtStyle('soft-anime-cel');
const palette = rigPaletteFromVisualSpec({ speciesModel: 'human', hairStyle: 'short', skin: 'warm' }, {
  actorId: 'sheet',
  age: 30,
  dressState: 'clothed',
  bodyFrame: 'neutral',
} as Parameters<typeof rigPaletteFromVisualSpec>[1]);
const sheet = modelSheetFor(palette, style)!;
const deg = (d: number) => (d * Math.PI) / 180;

describe('2D model sheet', () => {
  it('bakes once per body and stays small', () => {
    expect(sheet).toBeTruthy();
    expect(modelSheetFor(palette, style)).toBe(sheet);
    const floats = sheet.torso.left.length * 2 + LIMB_SEGMENTS.reduce((n, s) => n + sheet.limbs[s].neg.length * 2, 0);
    expect(floats * 4).toBeLessThan(32 * 1024);
  });

  it('is mirror-symmetric seen from the front and the back', () => {
    for (const yaw of [0, 180]) {
      for (const t of [-0.2, 0.2, 0.5, 0.8]) {
        const [l, r] = torsoEdgesAt(sheet.torso, t, deg(yaw));
        expect(Math.abs(l + r)).toBeLessThan(0.012);
      }
    }
    const [ln, lp] = limbEdgesAt(sheet.limbs.lThigh, 0.5, 0);
    const [rn, rp] = limbEdgesAt(sheet.limbs.rThigh, 0.5, 0);
    expect(lp - ln).toBeCloseTo(rp - rn, 2);
  });

  it('changes smoothly with yaw', () => {
    for (const t of [-0.1, 0.3, 0.7]) {
      for (let d = 0; d < 360; d += 5) {
        const a = torsoEdgesAt(sheet.torso, t, deg(d)),
          b = torsoEdgesAt(sheet.torso, t, deg(d + 5));
        expect(Math.abs(a[0] - b[0])).toBeLessThan(0.02);
        expect(Math.abs(a[1] - b[1])).toBeLessThan(0.02);
      }
    }
    expect(SHEET_YAWS).toBe(24);
  });

  it('measures a deeper chest than waist in profile and a wider pelvis than waist from the front', () => {
    const width = (t: number, yaw: number) => {
      const [l, r] = torsoEdgesAt(sheet.torso, t, deg(yaw));
      return r - l;
    };
    expect(width(0.7, 90)).toBeGreaterThan(width(0.35, 90));
    expect(width(0, 0)).toBeGreaterThan(width(0.35, 0));
    // Mirroring the view swaps and negates the edges.
    const [l, r] = torsoEdgesAt(sheet.torso, 0.5, deg(60));
    expect(torsoEdgesAt(sheet.torso, 0.5, deg(60), true)).toEqual([-r, -l]);
  });

  it('keeps thigh proximal roots continuous at 30 deg yaw without a hip notch', () => {
    for (const seg of ['lThigh', 'rThigh'] as const) {
      const [n0, p0] = limbEdgesAt(sheet.limbs[seg], 0, deg(30));
      const [n1, p1] = limbEdgesAt(sheet.limbs[seg], 0.15, deg(30));
      expect(Math.abs(p1 - p0)).toBeLessThan(0.05);
      expect(Math.abs(n1 - n0)).toBeLessThan(0.05);
    }
  });

  it('bakes a valid pelvis midline from front belly round the crotch to buttocks', () => {
    const mid = sheet.pelvis;
    const len = mid.s[mid.s.length - 1]!;
    expect(mid.sLow).toBeGreaterThan(0.05);
    expect(mid.sLow).toBeLessThan(len - 0.05);
    for (let i = 1; i < mid.s.length; i++) {
      expect(mid.s[i]!).toBeGreaterThan(mid.s[i - 1]!);
    }
    const front = pelvisMidlineAt(mid, 0);
    const low = pelvisMidlineAt(mid, mid.sLow);
    const back = pelvisMidlineAt(mid, len);
    expect(front.z).toBeGreaterThan(0.05);
    expect(back.z).toBeLessThan(-0.03);
    expect(low.y).toBeLessThan(front.y);
    expect(Math.hypot(low.ty, low.tz)).toBeCloseTo(1, 4);
  });

  it('bakes a compact symmetric pelvis shell with unit outward normals', () => {
    const sh = sheet.pelvisShell;
    const nv = sh.fade.length;
    expect(nv).toBeGreaterThan(200);
    expect(sh.tris.length).toBeGreaterThan(600);
    expect(sh.tris.length % 3).toBe(0);
    const bytes = sh.pos.byteLength + sh.norm.byteLength + sh.isTrunk.byteLength + sh.fade.byteLength + sh.ao.byteLength + sh.tris.byteLength;
    expect(bytes).toBeLessThan(64 * 1024);

    let trunkCount = 0;
    let thighCount = 0;
    let maxAo = 0;
    for (let i = 0; i < nv; i++) {
      const nl = Math.hypot(sh.norm[3 * i]!, sh.norm[3 * i + 1]!, sh.norm[3 * i + 2]!);
      expect(nl).toBeCloseTo(1, 3);
      expect(sh.fade[i]!).toBeGreaterThanOrEqual(0);
      expect(sh.fade[i]!).toBeLessThanOrEqual(1);
      if (sh.isTrunk[i]) trunkCount++;
      else thighCount++;
      if (sh.ao[i]! > maxAo) maxAo = sh.ao[i]!;
    }
    expect(trunkCount).toBeGreaterThan(100);
    expect(thighCount).toBeGreaterThan(100);
    expect(maxAo).toBeGreaterThan(0.5);
  });

  it('computes monotonic wrap shading and skips safely on headless mock contexts', () => {
    const lit = pelvisWrapShadeValue(0.9, 0.9, 0, true);
    const turned = pelvisWrapShadeValue(0.2, 0.2, 0, true);
    const creased = pelvisWrapShadeValue(0.85, 0.9, 0.9, true);
    expect(turned.shade).toBeGreaterThan(lit.shade);
    expect(creased.shade).toBeGreaterThan(lit.shade);
    expect(lit.hi).toBeGreaterThan(creased.hi);

    const frame = evaluateRig2DFrame({
      pose: BUILTIN_POSES['studio-stand'],
      palette,
      stageWidth: 400,
      stageHeight: 400,
      centerX: 200,
      groundY: 360,
      figureHeightPx: 300,
      yawDeg: 0,
    });
    expect(drawPelvisWrap2D({} as CanvasRenderingContext2D, frame, sheet.pelvisShell, palette, style)).toBe(false);
  });

  it('occludes the midline anus/introitus behind near thigh and buttock cheek in 3/4 views while leaving yaw 0 under view clear', () => {
    const midAnal = pelvisMidlineAt(sheet.pelvis, sheet.pelvis.sLow + 0.06);
    const midIntro = pelvisMidlineAt(sheet.pelvis, sheet.pelvis.sLow + 0.008);
    const ident = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 } as DOMMatrixReadOnly;
    const mk = (yawDeg: number, pitchDeg: number) => {
      const f = evaluateRig2DFrame({
        pose: BUILTIN_POSES['studio-stand'],
        palette,
        stageWidth: 400,
        stageHeight: 400,
        centerX: 200,
        groundY: 360,
        figureHeightPx: 300,
        yawDeg,
        pitchDeg,
      });
      return buildPelvisOcclusionBuffer(f, sheet.pelvisShell, 400, 400, ident)!;
    };

    const frontUnder = mk(0, -65);
    expect(frontUnder).toBeTruthy();
    expect(frontUnder.isPelvisPointOccluded(0, midIntro.y, midIntro.z, 0.012)).toBe(false);
    expect(frontUnder.isPelvisPointOccluded(0, midAnal.y, midAnal.z, 0.012)).toBe(false);

    const turnUnder = mk(60, -65);
    expect(turnUnder.isPelvisPointOccluded(0, midAnal.y, midAnal.z, 0.012)).toBe(true);

    const rearQtr120 = mk(120, 0);
    expect(rearQtr120.isPelvisPointOccluded(0, midAnal.y, midAnal.z, 0.012)).toBe(true);

    const rearQtr150 = mk(150, 0);
    expect(rearQtr150.isPelvisPointOccluded(0, midAnal.y, midAnal.z, 0.012)).toBe(true);

    expect(
      buildPelvisOcclusionBuffer(
        evaluateRig2DFrame({ pose: BUILTIN_POSES['studio-stand'], palette, stageWidth: 400, stageHeight: 400 }),
        sheet.pelvisShell,
        0,
        0,
        ident,
      ),
    ).toBeNull();
  });
});
