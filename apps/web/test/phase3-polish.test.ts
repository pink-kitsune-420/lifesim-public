import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { cookingLevelInfo } from '../src/lib/cooking-level';
import { buildProceduralAnimeRig, positionCameraForRig, projectJointsToScreen2D } from '../src/lib/rig3d';

describe('Phase 3 polish regressions', () => {
  it('converts raw cooking skill points (0-100) into standard 0-10 level scale', () => {
    const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
    const def = content.stats.get('skill.cooking');
    expect(cookingLevelInfo(def, 0).level).toBe(0);
    expect(cookingLevelInfo(def, 8).level).toBe(0);
    expect(cookingLevelInfo(def, 8).points).toBe(8);
    expect(cookingLevelInfo(def, 8).tierLabel).toBe('Beginner');
    expect(cookingLevelInfo(def, 10).level).toBe(1);
    expect(cookingLevelInfo(def, 15).tierLabel).toBe('Home Cook');
    expect(cookingLevelInfo(def, 45).level).toBe(4);
    expect(cookingLevelInfo(def, 45).tierLabel).toBe('Skilled Chef');
    expect(cookingLevelInfo(def, 80).level).toBe(8);
    expect(cookingLevelInfo(def, 100).level).toBe(10);
  });

  it('frames portrait (bust) camera so the head joint and crown stay inside the viewport', () => {
    const palette = rigPaletteFromVisualSpec({ bodyPreset: 'average' }, { displayName: 'Alex' });
    const rig = buildProceduralAnimeRig(palette);
    const cam = new THREE.PerspectiveCamera(34, 512 / 640, 0.05, 30);
    const joints = rig.getJointWorldPositions!();
    const chestPos = rig.getInteractionSockets?.().chestCenter?.position;
    const headSpan = typeof rig.root.userData.headH === 'number' ? rig.root.userData.headH : 0.23;

    const target = positionCameraForRig(cam, rig, 'bust', -0.45, 0.05, 1);
    if (chestPos) expect(target.y).toBeGreaterThan(chestPos.y);

    const projected = projectJointsToScreen2D(joints, cam, 512, 640);
    expect(projected.head?.visible).toBe(true);
    expect(projected.head!.y).toBeGreaterThan(0);
    expect(projected.head!.y).toBeLessThan(640);

    const crown = new THREE.Vector3(joints.head!.x, joints.head!.y + headSpan * 0.72, joints.head!.z).project(cam);
    expect(crown.y).toBeLessThanOrEqual(1);
    expect(crown.y).toBeGreaterThanOrEqual(-1);

    rig.dispose();
  });

  it('gives Harrow Bay symmetric quickStart metadata alongside Linden City', () => {
    const townMods = [...DEFAULT_MODS.filter((id) => id !== 'city'), 'town'];
    const { content } = loadMods(BUNDLED_MODS, townMods);
    const cottage = content.scenarios.get('town.cottage');
    expect(cottage?.quickStart).toBeTruthy();
  });
});
