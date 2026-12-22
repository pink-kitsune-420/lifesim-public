import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { adultPalette } from './port-test-utils';
import {
  computeFitSignature,
  computeHandleSignature,
  computePaletteSignature,
  computePreviewSignature,
} from '../src/components/stage/stage-rig-builder';
import { clampPanX, clampPanY, createStageCameraInput } from '../src/components/stage/stage-camera-input';
import { landmarkListsEqual, projectAnatomyLandmarksToViewport, selectDrawingFallback } from '../src/components/stage/stage-render-loop';
import { angleSet } from '../src/lib/presentation/modes';
import { createMotionCadenceStepper, CADENCE_12FPS_POLICY, SMOOTH_CADENCE_POLICY } from '../src/lib/presentation/motion-cadence';
import { COMPARE_MODES, compareModeSignature } from '../src/components/stage/stage-mode-compare';

describe('StudioStage3D split module contracts', () => {
  it('computes stable rig rebuild signatures across preview/fit/handle changes', () => {
    const base = adultPalette();
    const withChest = { ...base, chestScale: 1.25 };
    const withEase = { ...base, garmentEasePct: 30 };
    const withHandle = { ...base, garmentAdjustments: { leftCuffPct: 45 } };

    expect(computePaletteSignature(base)).not.toBe(computePaletteSignature(withChest));
    expect(computePreviewSignature(base)).toBe(computePreviewSignature(withChest));
    expect(computeFitSignature(base)).toBe(computeFitSignature(withEase));
    expect(computeHandleSignature(base)).toBe(computeHandleSignature(withHandle));
  });

  it('selects 2D drawing fallback reasons coherently for tilt, feature, and pose', () => {
    expect(selectDrawingFallback(false, 0, () => true, true)).toEqual({ draw: false, fallback: undefined });
    expect(selectDrawingFallback(true, 0, () => true, true)).toEqual({ draw: true, fallback: undefined });
    expect(selectDrawingFallback(true, -70, () => true, true)).toEqual({ draw: false, fallback: 'tilt' });
    expect(selectDrawingFallback(true, 0, () => true, false)).toEqual({ draw: false, fallback: 'feature' });
    expect(selectDrawingFallback(true, 0, () => false, true)).toEqual({ draw: false, fallback: 'pose' });
  });

  it('projects anatomy landmarks into viewport coordinates and detects list equality', () => {
    const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 10);
    cam.position.set(0, 1, 2);
    cam.lookAt(0, 1, 0);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();

    const lms = [
      {
        id: 'nipple',
        label: 'Test',
        summary: 'Summary',
        region: 'chest' as const,
        worldPos: new THREE.Vector3(0, 1, 0),
        worldNormal: new THREE.Vector3(0, 0, 1),
      },
    ];
    const projected = projectAnatomyLandmarksToViewport({
      rawLms: lms,
      activeCam: cam,
      cameraMode: 'upper',
      inspectionPortId: 'mouth',
      liveZoom: 1,
      cw: 400,
      ch: 400,
      anatomyLabelMode: 'all',
    });
    expect(projected).toHaveLength(1);
    expect(projected[0]!.sx).toBeCloseTo(200, 0);
    expect(projected[0]!.sy).toBeCloseTo(200, 0);
    expect(landmarkListsEqual(projected, [...projected])).toBe(true);
  });

  it('manages camera orbit, view switching, reset, and pan clamping', () => {
    const synced: { yawDeg: number; pitchDeg: number; zoom: number; panX: number; panY: number }[] = [];
    let autoSpin = false;
    let tiltUnlocked = false;
    let focus: THREE.Vector3 | null = null;
    let passMode: 'color' | 'depth' | 'normal' | 'openpose' | 'lineart' | 'zebra' | 'curvature' = 'color';

    const cam = createStageCameraInput({
      initialYawDeg: -28,
      initialPitchDeg: 4,
      initialZoom: 1,
      getCanvas: () => null,
      getViewport: () => null,
      getCamera: () => null,
      getOrthoCamera: () => null,
      getRig: () => null,
      getPairGroup: () => null,
      getCameraMode: () => 'full',
      getPassMode: () => passMode,
      setPassMode: (p) => (passMode = p),
      getInspectionPortId: () => 'mouth',
      isFlat2D: () => false,
      isIllustrated: () => false,
      isPaired: () => false,
      isSnapping: () => false,
      getSnapSet: () => angleSet('studio')!,
      isTiltUnlocked: () => tiltUnlocked,
      setTiltUnlocked: (v) => (tiltUnlocked = v),
      isSculpting: () => false,
      isClothing: () => false,
      isTouchToolMode: () => false,
      getTouchNavMode: () => 'orbit',
      isAutoSpin: () => autoSpin,
      setAutoSpin: (v) => (autoSpin = v),
      getFlightSpeed: () => 0.45,
      isCanFly: () => false,
      getAnatomyLabelMode: () => 'off',
      setPointerHover: () => {},
      setLastPointerType: () => {},
      getFocusPoint: () => focus,
      setFocusPoint: (p) => (focus = p),
      getFlight: () => undefined,
      setFlight: () => {},
      onCameraUiSync: (s) => synced.push(s),
      canPickSkinPoint: () => false,
      getTool: () => undefined,
      getWardrobe: () => undefined,
      getFluidTool: () => 'emit',
      getFluidBrushRadiusMm: () => 14,
      getFluidTypeId: () => 'clear',
    });

    expect(clampPanY(5)).toBe(1.1);
    expect(clampPanX(-5)).toBeLessThan(0);

    cam.goToView('cutscene', 'side');
    expect(cam.yaw).toBe(90);
    cam.nudgeZoom(1.5);
    expect(cam.zoom).toBeCloseTo(1.5, 4);
    cam.resetOrbit();
    expect(cam.yaw).toBe(-28);
    expect(cam.pitch).toBe(4);
    expect(cam.zoom).toBe(1);
    expect(synced.length).toBeGreaterThanOrEqual(3);
  });

  it('syncs HUD yaw 1:1 on stepped 12fps autoSpin beats while keeping smooth throttled', () => {
    const runSpin = (policy: typeof CADENCE_12FPS_POLICY | typeof SMOOTH_CADENCE_POLICY) => {
      const synced: number[] = [];
      let now = 0;
      const origNow = performance.now.bind(performance);
      performance.now = () => now;
      try {
        const cam = createStageCameraInput({
          initialYawDeg: 0,
          initialPitchDeg: 4,
          initialZoom: 1,
          getCanvas: () => null,
          getViewport: () => null,
          getCamera: () => null,
          getOrthoCamera: () => null,
          getRig: () => null,
          getPairGroup: () => null,
          getCameraMode: () => 'full',
          getPassMode: () => 'color',
          setPassMode: () => {},
          getInspectionPortId: () => 'mouth',
          isFlat2D: () => true,
          isIllustrated: () => false,
          isPaired: () => false,
          isSnapping: () => false,
          getSnapSet: () => angleSet('studio')!,
          getMotionCadence: () => policy,
          isTiltUnlocked: () => true,
          setTiltUnlocked: () => {},
          isSculpting: () => false,
          isClothing: () => false,
          isTouchToolMode: () => false,
          getTouchNavMode: () => 'orbit',
          isAutoSpin: () => true,
          setAutoSpin: () => {},
          getFlightSpeed: () => 0.45,
          isCanFly: () => false,
          getAnatomyLabelMode: () => 'off',
          setPointerHover: () => {},
          setLastPointerType: () => {},
          getFocusPoint: () => null,
          setFocusPoint: () => {},
          getFlight: () => undefined,
          setFlight: () => {},
          onCameraUiSync: (s) => synced.push(s.yawDeg),
          canPickSkinPoint: () => false,
          getTool: () => undefined,
          getWardrobe: () => undefined,
          getFluidTool: () => 'emit',
          getFluidBrushRadiusMm: () => 14,
          getFluidTypeId: () => 'clear',
        });
        const stepper = createMotionCadenceStepper();
        let steppedBeats = 0;
        for (let i = 1; i <= 60; i++) {
          const dt = 1 / 60;
          now = i * (1000 / 60);
          const stepRes = stepper.step(dt, now / 1000, policy);
          if (stepRes.stepDt > 0) steppedBeats++;
          const beforeLen = synced.length;
          cam.stepOrbitMotion(dt, stepRes.stepDt);
          if (policy.stepCameraTurn) {
            expect(synced.length - beforeLen).toBe(stepRes.stepDt > 0 ? 1 : 0);
          }
        }
        return { steppedBeats, syncCount: synced.length, finalYaw: cam.yaw };
      } finally {
        performance.now = origNow;
      }
    };

    const stepped = runSpin(CADENCE_12FPS_POLICY);
    expect(stepped.syncCount).toBe(stepped.steppedBeats);
    expect(stepped.syncCount).toBeGreaterThanOrEqual(11);
    expect(stepped.syncCount).toBeLessThanOrEqual(14);
    expect(stepped.finalYaw).toBeGreaterThan(30);

    const smooth = runSpin(SMOOTH_CADENCE_POLICY);
    expect(smooth.steppedBeats).toBe(60);
    expect(smooth.syncCount).toBeLessThan(20);
    expect(smooth.syncCount).toBeGreaterThanOrEqual(8);
  });

  it('defines the 4 side-by-side compare modes and computes sensitive refresh signatures', () => {
    expect(COMPARE_MODES.map((m) => m.id)).toEqual(['3d', '2.5d', '2d', 'sprite']);
    const base = compareModeSignature({
      styleId: 'modern-anime-cel',
      flat2DStyle: 'auto',
      flat2DFraming: 'auto',
      cameraMode: 'full',
      yawDeg: -28,
      pitchDeg: 4,
      zoom: 1,
      speciesModel: 'anthro-feline',
      coatColor: 'species-palette',
      coatHex: '#ce8951',
      markingHex: '#5c3334',
      markingPattern: 'stripe',
      topStyle: 'tee',
      bottomStyle: 'jeans',
      dressState: 'clothed',
      showVitals: true,
      showSkeleton: false,
    });
    expect(
      compareModeSignature({
        styleId: 'chibi',
        flat2DStyle: 'auto',
        flat2DFraming: 'auto',
        cameraMode: 'full',
        yawDeg: -28,
        pitchDeg: 4,
        zoom: 1,
        speciesModel: 'anthro-feline',
        coatColor: 'species-palette',
        coatHex: '#ce8951',
        markingHex: '#5c3334',
        markingPattern: 'stripe',
        topStyle: 'tee',
        bottomStyle: 'jeans',
        dressState: 'clothed',
        showVitals: true,
        showSkeleton: false,
      }),
    ).not.toBe(base);
    expect(
      compareModeSignature({
        styleId: 'modern-anime-cel',
        flat2DStyle: 'auto',
        flat2DFraming: 'auto',
        cameraMode: 'full',
        yawDeg: -28,
        pitchDeg: 4,
        zoom: 1,
        speciesModel: 'anthro-feline',
        coatColor: 'species-palette',
        coatHex: '#dcd8d0',
        markingHex: '#5b5862',
        markingPattern: 'flecks',
        topStyle: 'tee',
        bottomStyle: 'jeans',
        dressState: 'clothed',
        showVitals: true,
        showSkeleton: false,
      }),
    ).not.toBe(base);
  });
});
