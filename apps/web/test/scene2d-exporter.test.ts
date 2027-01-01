import { describe, expect, it } from 'vitest';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';
import {
  PROPORTION_PRESETS,
  applyProportionToPalette,
  chibiPresetIdForProportion,
  defaultProportionConfig,
  isChibiProportion,
  presetDefaults,
} from '../src/lib/creator/proportion-presets';
import { generateBlenderSetupScript } from '../src/lib/export/blender-script';
import { generateBlender2DSceneScript } from '../src/lib/export/scene2d-exporter';

describe('Unified body proportions & Blender 5.2-clean exporters', () => {
  it('scales RigPalette consistently across Standard Anime, Realistic, Chibi, and Custom proportions', () => {
    const base = rigPaletteFromVisualSpec({}, { actorId: 'prop-test', age: 24, dressState: 'clothed' });
    expect(defaultProportionConfig().preset).toBe('anime-standard');
    expect(PROPORTION_PRESETS.length).toBe(6);

    const chibi = presetDefaults('chibi-rounded');
    expect(isChibiProportion(chibi)).toBe(true);
    expect(chibiPresetIdForProportion(chibi)).toBe('rounded');
    expect(chibiPresetIdForProportion(presetDefaults('chibi-compact'))).toBe('compact');
    expect(chibiPresetIdForProportion({ preset: 'custom', headScale: 1.4, heightScale: 0.7, limbRatio: 0.8 })).toBe('rounded');
    expect(chibiPresetIdForProportion(presetDefaults('anime-standard'))).toBeNull();
    expect(chibiPresetIdForProportion(presetDefaults('realistic'))).toBeNull();
    const chibiPal = applyProportionToPalette(base, chibi);
    expect(chibiPal.headScale ?? 1).toBeGreaterThan(base.headScale ?? 1);
    expect(chibiPal.heightScale ?? 1).toBeLessThan(base.heightScale ?? 1);

    const real = presetDefaults('realistic');
    expect(isChibiProportion(real)).toBe(false);
    const tall = presetDefaults('heroic-tall');
    expect(applyProportionToPalette(base, tall).heightScale ?? 1).toBeGreaterThan(1.05);
  });

  it('guards use_nodes for Blender 5.0+ and embeds animated sceneTimeline in setup_in_blender.py', () => {
    const script = generateBlenderSetupScript({
      glbFilename: 'demo.glb',
      sceneTitle: 'Demo Shot',
      useToonShading: true,
      sceneTimeline: {
        fps: 30,
        frames: 90,
        cameraKeys: [
          { frame: 0, pos: [0, 1.5, 4], target: [0, 1, 0], fov: 42, transition: 'smooth' },
          { frame: 45, pos: [2, 1.7, 3], target: [0, 1, 0], fov: 35, transition: 'cut' },
        ],
        actorTracks: [
          {
            name: 'actor_1',
            keys: [
              { frame: 0, x: 0, y: 0, z: 0, yawDeg: 0 },
              { frame: 45, x: 1.5, y: 0, z: -0.5, yawDeg: 90 },
            ],
          },
        ],
      },
    });
    expect(script).toContain('def apply_scene_timeline(');
    expect(script).toContain('bpy.app.version < (5, 0, 0)');
    expect(script).toContain('SCENE_TIMELINE_JSON =');
    expect(script).toContain('actor_1');
    // Every `use_nodes = True` assignment must be preceded by a Blender 5 version guard
    expect(script).not.toMatch(/\n\s{8}scene\.world\.use_nodes = True/);
  });

  it('generates Blender 5.0+ safe 2.5D scene script with neutral compatibility phrasing', () => {
    const script2d = generateBlender2DSceneScript({
      format: 'lifesim-scene2d-rig-bundle',
      version: 1,
      sceneName: 'Flat Scene',
      width: 1280,
      height: 720,
      fps: 24,
      frames: 72,
      locationLabel: 'Your flat — Living Room',
      cameraKeys: [{ frame: 0, x: 50, y: 50, scale: 100, angle: 0, action: 'idle', face: 'neutral' }],
      actors: [{ id: 1, name: 'Nova', folder: 'actors/01-nova', yaw: 30, species: 'human', keys: [] }],
    });
    expect(script2d).toContain('bpy.app.version < (5, 0, 0)');
    expect(script2d).toContain('Scene2D_Camera');
    expect(script2d).toContain('Backdrop_Plane');
    expect(script2d).toContain('Furniture_Plane');
  });
});
