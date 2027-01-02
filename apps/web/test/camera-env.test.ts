import { describe, expect, it } from 'vitest';
import { smoothCutawayAlpha } from '../src/components/world/cutaway-sort';
import {
  clampPhotoState,
  computeSharedDirectorShot,
  createDefaultPhotoState,
  orbitPositionFromSpherical,
  SHARED_CAMERA_PRESETS,
} from '../src/lib/camera/camera-rig';
import { computeShotPreset } from '../src/lib/scene3d/scene3d-types';
import { foregroundHidesSubject, subjectClearanceRect } from '../src/lib/world/foreground-clearance-2d';
import { biomeTreeKind, cypressTree, domeFloraTree, palmTree, willowTree } from '../src/lib/world/plants';
import { createWorldMaterials } from '../src/lib/world/prop-mesh';
import { seededRandom } from '../src/lib/world/prop-parts';
import { rainWetnessOf } from '../src/lib/world/rain';
import { Forerunners } from '../src/lib/world/shaders-ready';
import { atmosphereFogMood } from '../src/lib/world/skyline';

describe('Shared camera rig & Photo Mode', () => {
  it('defines canonical over-shoulder and photo presets and spherical shoulder offsets', () => {
    expect(SHARED_CAMERA_PRESETS['over-shoulder'].shoulderOffsetM).toBeGreaterThan(0);
    expect(SHARED_CAMERA_PRESETS.photo.fovDeg).toBeLessThan(SHARED_CAMERA_PRESETS['third-person'].fovDeg);

    const base = orbitPositionFromSpherical({ x: 0, y: 1.4, z: 0 }, 0, 0, 2, 0);
    const shoulder = orbitPositionFromSpherical({ x: 0, y: 1.4, z: 0 }, 0, 0, 2, 0.4);
    expect(base.z).toBeCloseTo(2, 5);
    expect(shoulder.x).toBeCloseTo(0.4, 5);

    const p = clampPhotoState(createDefaultPhotoState({ distanceM: 99, fovDeg: 5, tiltDeg: -90 }));
    expect(p.distanceM).toBe(24);
    expect(p.fovDeg).toBe(22);
    expect(p.tiltDeg).toBe(-25);
  });

  it('keeps Scene Studio computeShotPreset identical to computeSharedDirectorShot', () => {
    const actors = [
      { x: 0, y: 0, z: 0, yawDeg: 20 },
      { x: 1.5, y: 0, z: 0.4, yawDeg: -160 },
    ];
    for (const preset of ['closeup', 'medium', 'ots', 'two-shot', 'wide'] as const) {
      expect(computeShotPreset(preset, actors)).toEqual(computeSharedDirectorShot(preset, actors));
    }
  });
});

describe('Cutaway damping & 2D Side foreground clearance', () => {
  it('smoothly damps cutaway alpha and snaps immediately under reduced motion', () => {
    expect(smoothCutawayAlpha(undefined, 1, 1 / 60, false)).toBe(1);
    expect(smoothCutawayAlpha(0, 1, 1 / 60, true)).toBe(1);
    const mid = smoothCutawayAlpha(0, 1, 1 / 60, false);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    const done = smoothCutawayAlpha(0.999, 1, 1 / 60, false);
    expect(done).toBe(1);
  });

  it('detects foreground houses and tall props hiding player or active vehicle', () => {
    const player = { x: 400, y: 300, w: 40, h: 90 };
    const car = { x: 320, y: 320, w: 180, h: 80 };
    const subject = subjectClearanceRect(player, car);
    expect(subject.w).toBeGreaterThan(car.w);

    // House strictly closer and overlapping car -> must fade
    expect(foregroundHidesSubject({ x: 300, y: 200, w: 220, h: 240 }, 4.0, 6.0, subject, 1.0, true)).toBe(true);
    // House behind the road -> stays solid
    expect(foregroundHidesSubject({ x: 300, y: 200, w: 220, h: 240 }, 0.2, 6.0, subject, 1.0, true)).toBe(false);
    // Low flowerbed/grass prop in front -> does not hide player/vehicle
    expect(foregroundHidesSubject({ x: 380, y: 360, w: 50, h: 20 }, 2.0, 0.3, subject, 1.0, false)).toBe(false);
  });
});

describe('Biome trees, weather wetness, fog mood & shader pre-warming', () => {
  it('generates distinct lean tree species deterministically per era/biome', () => {
    const palm = palmTree(seededRandom(1));
    const cypress = cypressTree(seededRandom(2));
    const willow = willowTree(seededRandom(3));
    const dome = domeFloraTree(seededRandom(4));
    for (const parts of [palm, cypress, willow, dome]) {
      expect(parts.length).toBeGreaterThanOrEqual(4);
      expect(parts.length).toBeLessThanOrEqual(16);
    }
    const sets = {
      sunreach: new Set(Array.from({ length: 20 }, (_, i) => biomeTreeKind('sunreach', i, 'street'))),
      medieval: new Set(Array.from({ length: 20 }, (_, i) => biomeTreeKind('medieval', i, 'street'))),
      solarpunk: new Set(Array.from({ length: 20 }, (_, i) => biomeTreeKind('solarpunk', i, 'street'))),
      ruined: new Set(Array.from({ length: 20 }, (_, i) => biomeTreeKind('ruined', i, 'street'))),
    };
    expect(sets.sunreach.has('palm')).toBe(true);
    expect(sets.medieval.has('oak')).toBe(true);
    expect(sets.solarpunk.has('dome-flora')).toBe(true);
    expect(sets.ruined.has('dead-tree')).toBe(true);
  });

  it('computes rain wetness and atmospheric fog moods cleanly', () => {
    expect(rainWetnessOf('clear', 1)).toBe(0);
    expect(rainWetnessOf('rain', 0.5)).toBeGreaterThan(0.5);
    expect(rainWetnessOf('storm', 0.1)).toBeGreaterThan(rainWetnessOf('rain', 0.8));

    const noon = atmosphereFogMood(1, 720, 'clear');
    const dusk = atmosphereFogMood(0.45, 1155, 'clear');
    const fog = atmosphereFogMood(0.6, 720, 'fog');
    expect(dusk.tintHex).toBe('#f09a64');
    expect(dusk.tintStrength).toBeGreaterThan(noon.tintStrength);
    expect(fog.farFactor).toBeLessThan(noon.farFactor);
  });

  it('warms solid, ground, double-sided foliage, and smoke depth shaders safely', () => {
    const mats = createWorldMaterials({ cel: true, ink: '#1a1a1a' });
    const f = new Forerunners();
    f.warmWorld(mats);
    const grp = f.group.getObjectByName('forerunners-world');
    expect(grp).toBeTruthy();
    expect(grp!.children.length).toBeGreaterThanOrEqual(11);
    f.dispose();
    mats.dispose();
  });
});
