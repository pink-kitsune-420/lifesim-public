import { describe, expect, it } from 'vitest';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { LIMB_SEGMENTS, SHEET_YAWS, limbEdgesAt, modelSheetFor, torsoEdgesAt } from '../src/lib/rig2d/model-sheet-2d';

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
        const a = torsoEdgesAt(sheet.torso, t, deg(d)), b = torsoEdgesAt(sheet.torso, t, deg(d + 5));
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
});
