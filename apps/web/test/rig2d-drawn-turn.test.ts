import { describe, expect, it } from 'vitest';
import { BUILTIN_POSES, resolveArtStyle, rigPaletteFromVisualSpec, type RigPalette } from '@lifesim/bundled';
import { modelSheetFor } from '../src/lib/rig2d/model-sheet-2d';
import { garmentCentreLinePx } from '../src/lib/rig2d/illustration';
import { DRAWN_TURN_LEAD, drawnBodyYawRad, evaluateRig2DFrame } from '../src/lib/rig2d/rig2d-skeleton';

const style = resolveArtStyle('soft-anime-cel');
const make = (speciesModel: string, extra: Record<string, unknown> = {}) =>
  rigPaletteFromVisualSpec(
    { speciesModel, hairStyle: 'short', skin: 'warm', ...extra } as Parameters<typeof rigPaletteFromVisualSpec>[0],
    {
      actorId: 'turn',
      age: 30,
      dressState: 'clothed',
      bodyFrame: 'neutral',
    } as Parameters<typeof rigPaletteFromVisualSpec>[1],
  );
const human = make('human');
const deg = (d: number) => (d * Math.PI) / 180;
const frameAt = (yawDeg: number, palette: RigPalette = human) =>
  evaluateRig2DFrame({ pose: BUILTIN_POSES['studio-stand']!, palette, stageWidth: 800, stageHeight: 800, yawDeg });

/** Near and far shoulder spans either side of the garment centre line (px), and the centre line's offset. */
function trunkTurn(yawDeg: number, palette: RigPalette = human) {
  const f = frameAt(yawDeg, palette);
  const sheet = modelSheetFor(palette, style)!.torso;
  const c = f.joints.neck.x + garmentCentreLinePx(f, sheet);
  const [a, b] = [Math.abs(f.joints.lShoulder.x - c), Math.abs(f.joints.rShoulder.x - c)];
  return {
    f,
    near: Math.max(a, b),
    far: Math.min(a, b),
    offset: c - f.joints.neck.x,
    half: Math.abs(f.joints.lShoulder.x - f.joints.rShoulder.x) / 2,
  };
}

describe('2D puppet: drawn 3/4 turn of the body', () => {
  it('is the camera yaw at front, side and back, and always increasing in between', () => {
    for (const d of [0, 90, 180, -90, 270]) expect(drawnBodyYawRad(deg(d))).toBeCloseTo(deg(d), 12);
    expect(DRAWN_TURN_LEAD).toBeLessThan(0.5);
    let prev = drawnBodyYawRad(deg(-180));
    for (let d = -179.5; d <= 180; d += 0.5) {
      const y = drawnBodyYawRad(deg(d));
      expect(y).toBeGreaterThan(prev);
      // Never faster than 1.5× the camera: a set-view turn eases through it without a jump.
      expect(y - prev).toBeLessThanOrEqual(deg(0.5) * (1 + 2 * DRAWN_TURN_LEAD) + 1e-12);
      prev = y;
    }
    // The cutscene and studio 3/4 (−28°) draws the body at about 40°.
    expect(drawnBodyYawRad(deg(-28)) * (180 / Math.PI)).toBeCloseTo(-39.9, 1);
  });

  it('turns the drawn trunk at the 3/4 while the head keeps the camera yaw', () => {
    const { f, near, far, offset, half } = trunkTurn(-28);
    expect(f.viewYawRad).toBeCloseTo(deg(-39.9), 2);
    expect(f.headYawRad).toBeCloseTo(deg(-28), 12);
    // The centre line (buttons, lapels, neckline) moves toward the far side: before this change it sat
    // ~13 px off the spine and the near/far shoulder ratio was ~1.8; the body itself at 40° gives ~4.
    expect(Math.sign(offset)).toBe(
      f.joints.lShoulder.z >= f.joints.rShoulder.z
        ? -Math.sign(f.joints.lShoulder.x - f.joints.neck.x)
        : -Math.sign(f.joints.rShoulder.x - f.joints.neck.x),
    );
    expect(Math.abs(offset) / half).toBeGreaterThan(0.45);
    expect(near / far).toBeGreaterThan(3);
    // The shoulder line narrows with the turn (cos 40° instead of cos 28°).
    expect(half / trunkTurn(0).half).toBeLessThan(0.8);
    // The head sits on the body's neck but is projected at the camera yaw: the mouth anchor faces the camera's 3/4.
    expect(Math.sign(f.anchors.head.forwardX)).toBe(Math.sign(f.anchors.torso.forwardX));
  });

  it('leaves front, side and back exactly as the camera sees them', () => {
    for (const d of [0, 90, 180, -90]) {
      const f = frameAt(d);
      expect(f.viewYawRad).toBeCloseTo(deg(d), 12);
      expect(f.headYawRad).toBeCloseTo(deg(d), 12);
    }
    const front = trunkTurn(0);
    expect(front.offset).toBeCloseTo(0, 9);
    expect(front.near / front.far).toBeCloseTo(1, 6);
    // In profile the centre line keeps its drawn offset (8.2 shell units).
    const side = trunkTurn(90);
    expect(side.offset).toBeCloseTo(8.2 * ((side.f.shoulderWidthPx * 0.53) / 16), 6);
  });

  it('moves the centre line smoothly through the whole turn', () => {
    let prev = trunkTurn(-180).offset;
    for (let d = -178; d <= 180; d += 2) {
      const o = trunkTurn(d).offset;
      expect(Math.abs(o - prev)).toBeLessThan(2.5);
      prev = o;
    }
  });

  it('keeps taur bodies at the camera yaw', () => {
    const f = frameAt(-28, make('centaur', { hideLegs: true }));
    expect(f.viewYawRad).toBeCloseTo(deg(-28), 12);
    expect(f.headYawRad).toBeCloseTo(deg(-28), 12);
  });
});
