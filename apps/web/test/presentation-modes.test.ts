import { describe, expect, it } from 'vitest';
import {
  angleSet,
  angleSetsFor,
  atView,
  puppetDrawsTilt,
  puppetDrawsTrunk,
  nearestView,
  presentationMode,
  presentationModes,
  presentationOfStudioRenderer,
  presentationOfWorldView,
  registerAngleSet,
  registerPresentationMode,
  snapYawToSet,
  yawDelta,
} from '../src/lib/presentation/modes';

describe('presentation modes', () => {
  it('offers 3D, 2.5D, 2D and sprites, each with angle sets that exist', () => {
    expect(presentationModes().map((m) => m.id)).toEqual(['3d', '2.5d', 'flat-2d', 'sprite']);
    for (const mode of presentationModes()) {
      expect(angleSetsFor(mode.id).map((s) => s.id)).toEqual(mode.angleSets);
      for (const set of angleSetsFor(mode.id)) {
        expect(new Set(set.views.map((v) => v.id)).size).toBe(set.views.length);
        for (const v of set.views) expect(Math.abs(v.pitchDeg)).toBeLessThan(90);
      }
    }
    expect(presentationMode('3d')!.freeCamera).toBe(true);
    expect(presentationMode('flat-2d')!.renderer).toBe('puppet');
  });

  it('keeps the side-scroller on two sides and the top-down set on eight turns at one tilt', () => {
    expect(angleSet('side-scroller')!.views.map((v) => [v.yawDeg, v.pitchDeg])).toEqual([
      [90, 0],
      [-90, 0],
    ]);
    const top = angleSet('top-down-8')!.views;
    expect(top.map((v) => v.yawDeg)).toEqual([0, 45, 90, 135, 180, 225, 270, 315]);
    expect(new Set(top.map((v) => v.pitchDeg)).size).toBe(1);
  });

  it('wraps yaw differences and snaps to the nearest view', () => {
    expect(yawDelta(350, 10)).toBe(-20);
    expect(yawDelta(-170, 170)).toBe(20);
    expect(yawDelta(180, 0)).toBe(180);
    const top = angleSet('top-down-8')!;
    expect(nearestView(top, 100, 40).id).toBe('dir-90');
    expect(nearestView(top, 338, 50).id).toBe('dir-0');
    expect(nearestView(top, -50, 50).id).toBe('dir-315');
    const scroller = angleSet('side-scroller')!;
    expect(nearestView(scroller, 20, 0).id).toBe('side');
    expect(nearestView(scroller, -20, 0).id).toBe('side-mirrored');
  });

  it('lights the Studio views exactly where the old buttons did', () => {
    const v = (id: string) => angleSet('studio')!.views.find((view) => view.id === id)!;
    // Old checks: front |yaw| < 12, 3/4 |yaw + 28| < 15, side |yaw - 90| < 12, below pitch < -55, above pitch > 50.
    for (const [yaw, front, threeQuarter, side] of [
      [0, true, false, false],
      [11, true, false, false],
      [-12, false, false, false],
      [-14, false, true, false],
      [-42, false, true, false],
      [-43, false, false, false],
      [79, false, false, true],
      [101, false, false, true],
      [102, false, false, false],
    ] as const) {
      expect(atView(v('front'), yaw, 4), `front ${yaw}`).toBe(front);
      expect(atView(v('three-quarter'), yaw, 4), `3/4 ${yaw}`).toBe(threeQuarter);
      expect(atView(v('side'), yaw, 4), `side ${yaw}`).toBe(side);
    }
    expect(atView(v('below'), 30, -56)).toBe(true);
    expect(atView(v('below'), 30, -55)).toBe(false);
    expect(atView(v('above'), 30, 51)).toBe(true);
    expect(atView(v('above'), 30, 50)).toBe(false);
    expect(v('back-three-quarter').flatOnly).toBe(true);
  });

  it('tells a low or high shot from the eye-level view at the same turn', () => {
    const cutscene = angleSet('cutscene')!;
    const c = (id: string) => cutscene.views.find((view) => view.id === id)!;
    expect(atView(c('front'), 0, 4)).toBe(true);
    expect(atView(c('low'), 0, 4)).toBe(false);
    expect(atView(c('high'), 0, 4)).toBe(false);
    expect(atView(c('low'), 0, -20)).toBe(true);
    expect(atView(c('front'), 0, -20)).toBe(false);
    expect(atView(c('high'), 0, 35)).toBe(true);
  });

  it('hands a lying body to the 3D fallback and keeps upright poses in the drawing', () => {
    const hips = { x: 0, y: 0.9, z: 0 };
    expect(puppetDrawsTrunk(hips, { x: 0, y: 1.4, z: 0.05 })).toBe(true); // standing
    expect(puppetDrawsTrunk(hips, { x: 0, y: 1.25, z: -0.25 })).toBe(true); // leaning back about 35°
    expect(puppetDrawsTrunk(hips, { x: 0.5, y: 0.95, z: 0 })).toBe(false); // lying
    expect(puppetDrawsTrunk(hips, { x: 0, y: 0.6, z: 0.3 })).toBe(false); // upside down
    expect(puppetDrawsTrunk(undefined, undefined)).toBe(true);
  });

  it('draws every cutscene shot and reserves tilt fallback for steeper views', () => {
    const cutscene = angleSet('cutscene')!;
    for (const v of cutscene.views) expect(puppetDrawsTilt(v.pitchDeg), v.id).toBe(true);
    expect(puppetDrawsTilt(0)).toBe(true);
    for (let p = -20; p <= 35; p += 0.5) expect(puppetDrawsTilt(p)).toBe(true);
    for (const p of [-70, -20.01, 35.01, 60]) expect(puppetDrawsTilt(p)).toBe(false);
  });

  it('maps the Studio and world switches onto modes', () => {
    expect(presentationOfStudioRenderer('3d')).toBe('3d');
    expect(presentationOfStudioRenderer('2d')).toBe('2.5d');
    expect(presentationOfStudioRenderer('drawing')).toBe('flat-2d');
    expect(presentationOfWorldView('text')).toBeNull();
    expect(presentationOfWorldView('hybrid')).toBe('3d');
    expect(presentationOfWorldView('2.5d')).toBe('2.5d');
  });

  it('lets a mod add and remove its own angle set and mode, but not replace built-ins', () => {
    const removeSet = registerAngleSet({
      id: 'mod-isometric-4',
      label: 'Isometric, 4 directions',
      description: 'A mod view set.',
      views: [45, 135, 225, 315].map((yaw) => ({ id: `iso-${yaw}`, label: `${yaw}°`, yawDeg: yaw, pitchDeg: 30 })),
    });
    const removeMode = registerPresentationMode({
      id: 'mod-isometric',
      label: 'Isometric',
      description: 'A mod mode.',
      projection: 'orthographic',
      renderer: 'flat-from-3d',
      freeCamera: false,
      angleSets: ['mod-isometric-4'],
    });
    expect(angleSetsFor('mod-isometric')[0]!.views).toHaveLength(4);
    removeMode();
    removeSet();
    expect(presentationMode('mod-isometric')).toBeUndefined();
    expect(angleSet('mod-isometric-4')).toBeUndefined();

    expect(() => registerAngleSet({ ...angleSet('studio')! })).toThrow(/built in/);
    expect(() => registerAngleSet({ id: 'bad', label: 'Bad', description: '', views: [{ id: 'up', label: 'Up', pitchDeg: 90 }] })).toThrow(/pitch/);
    expect(() => registerPresentationMode({ ...presentationMode('sprite')!, id: 'orphan', angleSets: ['missing'] })).toThrow(/unknown angle set/);
  });
});

describe('snapping a free camera turn', () => {
  it('takes the nearest set turn the short way round', () => {
    const top = angleSet('top-down-8')!;
    expect(snapYawToSet(top, 20)).toBe(0);
    expect(snapYawToSet(top, 23)).toBe(45);
    expect(snapYawToSet(top, 350)).toBe(360);
    expect(snapYawToSet(top, -100)).toBe(-90);
    expect(snapYawToSet(top, 725)).toBe(720);
    const sides = angleSet('side-scroller')!;
    expect(snapYawToSet(sides, 10)).toBe(90);
    expect(snapYawToSet(sides, 200)).toBe(270);
  });

  it('leaves the turn alone for a set with only tilt views', () => {
    expect(snapYawToSet({ id: 't', label: 'T', description: '', views: [{ id: 'up', label: 'Up', pitchDeg: 40 }] }, 33)).toBe(33);
  });
});
