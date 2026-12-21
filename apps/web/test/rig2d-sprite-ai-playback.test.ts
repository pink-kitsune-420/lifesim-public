import { describe, expect, it } from 'vitest';
import { BUILTIN_POSES, resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import {
  computePolished2DPlacement,
  isStandingPose,
  liveClipFromAnimationState,
  matchPolishedViewSlot,
  polishedFrameIndex,
} from '../src/lib/rig2d/sprite-ai-playback';
import { characterPolishSignature, type SpritePolishCacheRecord } from '../src/lib/rig2d/sprite-ai-polish';
import { spriteLayout } from '../src/lib/rig2d/sprite-loop';

function makePalette(overrides: Record<string, unknown> = {}) {
  return rigPaletteFromVisualSpec(
    {
      topStyle: 'tee',
      bottomStyle: 'jeans',
      shoeStyle: 'sneakers',
      hairStyle: 'wavy',
      hairColor: 'espresso',
      glasses: 'none',
      earrings: 'none',
      ...overrides,
    },
    { actorId: 'playback-unit', age: 26, dressState: 'clothed' },
  );
}

function makeRecord(angleSet: string, clip: 'walk' | 'idle', dirs: string[], updatedAt = 10): SpritePolishCacheRecord {
  const palette = makePalette();
  const style = resolveArtStyle('soft-anime-cel');
  const directionCleanUrls: Record<string, string[]> = {};
  for (const d of dirs) directionCleanUrls[d] = Array.from({ length: 8 }, () => 'data:image/png;base64,AA==');
  return {
    key: JSON.stringify({ angleSet, clip, updatedAt }),
    updatedAt,
    heroRawUrl: 'data:image/png;base64,AA==',
    heroCleanUrl: 'data:image/png;base64,AA==',
    heroSeed: 42,
    directionRawUrls: {},
    directionCleanUrls,
    directionSeeds: {},
    characterSignature: characterPolishSignature({ name: 'Ada', palette, style }),
    angleSet,
    clip,
    strength: 'creative',
    providerId: 'mock',
  };
}

describe('sprite AI live 2D playback helpers', () => {
  it('maps standing idle/walk loops and returns null for seated, lying, custom poses, and mod animations', () => {
    const stand = BUILTIN_POSES['studio-stand'];
    const squatDeep = BUILTIN_POSES['squat-deep'];
    const sit = BUILTIN_POSES['sit-couch-relax'];
    const pushup = BUILTIN_POSES['pushup-low'];
    expect(isStandingPose(stand)).toBe(true);
    expect(isStandingPose(squatDeep)).toBe(false);
    expect(isStandingPose(sit)).toBe(false);
    expect(isStandingPose(pushup)).toBe(false);

    expect(liveClipFromAnimationState({ bodyLoop: 'idle' }, stand)).toBe('idle');
    expect(liveClipFromAnimationState(undefined, stand)).toBe('idle');
    expect(liveClipFromAnimationState({ bodyLoop: 'walk' }, stand)).toBe('walk');
    expect(liveClipFromAnimationState({ bodyLoop: 'seated' }, stand)).toBeNull();
    expect(liveClipFromAnimationState({ bodyLoop: 'lying' }, stand)).toBeNull();
    expect(liveClipFromAnimationState({ bodyLoop: 'sleeping' }, stand)).toBeNull();
    expect(liveClipFromAnimationState({ bodyLoop: 'kneeling' }, stand)).toBeNull();
    expect(liveClipFromAnimationState({ bodyLoop: 'pose-static' }, stand)).toBeNull();
    expect(liveClipFromAnimationState({ bodyLoop: 'walk' }, squatDeep)).toBeNull();
    expect(liveClipFromAnimationState({ bodyLoop: 'idle' }, sit)).toBeNull();
    expect(liveClipFromAnimationState({ bodyLoop: 'idle', activeModAnimationId: 'mod:wave' }, stand)).toBeNull();
  });

  it('prefers the active angle set, matches yaw/pitch within tolerance, and reports fallback reasons', () => {
    const palette = makePalette();
    const style = resolveArtStyle('soft-anime-cel');
    const studioRec = makeRecord('studio', 'idle', ['Front', 'Side'], 10);
    const sideRec = makeRecord('side-scroller', 'walk', ['W', 'E'], 20);

    // No cache
    expect(
      matchPolishedViewSlot({ records: [], preferredAngleSet: 'studio', clip: 'idle', yawDeg: 0, pitchDeg: 4, palette, style, name: 'Ada' }),
    ).toEqual({ matched: false, reason: 'no-cache' });

    // Matches studio Front
    const hitFront = matchPolishedViewSlot({
      records: [studioRec, sideRec],
      preferredAngleSet: 'studio',
      clip: 'idle',
      yawDeg: 5,
      pitchDeg: 4,
      palette,
      style,
      name: 'Ada',
    });
    expect(hitFront.matched).toBe(true);
    if (hitFront.matched) {
      expect(hitFront.direction).toBe('Front');
      expect(hitFront.manifest.angleSet).toBe('studio');
    }

    // Back angle is unpolished -> fallback-angle
    expect(
      matchPolishedViewSlot({
        records: [studioRec],
        preferredAngleSet: 'studio',
        clip: 'idle',
        yawDeg: 180,
        pitchDeg: 4,
        palette,
        style,
        name: 'Ada',
      }),
    ).toEqual({ matched: false, reason: 'angle' });

    // Steep Below tilt is outside pitch tolerance -> fallback-angle
    expect(
      matchPolishedViewSlot({
        records: [studioRec],
        preferredAngleSet: 'studio',
        clip: 'idle',
        yawDeg: 0,
        pitchDeg: -70,
        palette,
        style,
        name: 'Ada',
      }),
    ).toEqual({ matched: false, reason: 'angle' });

    // Unpolished clip (null) -> fallback-clip
    expect(
      matchPolishedViewSlot({
        records: [studioRec],
        preferredAngleSet: 'studio',
        clip: null,
        yawDeg: 0,
        pitchDeg: 4,
        palette,
        style,
        name: 'Ada',
      }),
    ).toEqual({ matched: false, reason: 'clip' });

    // Side-scroller walk matches W (yaw 90) and E (yaw -90 / 270)
    const hitE = matchPolishedViewSlot({
      records: [studioRec, sideRec],
      preferredAngleSet: 'side-scroller',
      clip: 'walk',
      yawDeg: 270,
      pitchDeg: 0,
      palette,
      style,
      name: 'Ada',
    });
    expect(hitE.matched).toBe(true);
    if (hitE.matched) expect(hitE.direction).toBe('E');
  });

  it('preserves continuous loop phase across toggles and wrap-around', () => {
    expect(polishedFrameIndex(0, 800, 8)).toBe(0);
    expect(polishedFrameIndex(0.1, 800, 8)).toBe(1);
    expect(polishedFrameIndex(0.799, 800, 8)).toBe(7);
    expect(polishedFrameIndex(0.8, 800, 8)).toBe(0);
    expect(polishedFrameIndex(1.05, 800, 8)).toBe(2);
    expect(polishedFrameIndex(0, 4000, 8)).toBe(0);
    expect(polishedFrameIndex(2.5, 4000, 8)).toBe(5);
  });

  it('aligns ground anchor and world scale identically to renderRig2DStage', () => {
    const palette = makePalette();
    const style = resolveArtStyle('soft-anime-cel');
    const manifest = spriteLayout({ name: 'Ada', palette, style, angleSet: 'studio', clip: 'idle', treatment: 'standard' });
    const stageW = 800;
    const stageH = 600;
    const stagePpm = (stageH * 0.68) / 1.68;
    const destAnchorX = stageW * 0.5;
    const destAnchorY = stageH * 0.78;
    const p1 = computePolished2DPlacement({
      stageWidth: stageW,
      stageHeight: stageH,
      stagePpm,
      destAnchorX,
      destAnchorY,
      cellWidth: 256,
      cellHeight: 296,
      manifest,
      userZoom: 1,
      userPanX: 0,
      userPanY: 0,
    });
    // Placed anchor X sits exactly on center, anchor Y sits exactly on ground line.
    expect(p1.dx + p1.dw * 0.5).toBeCloseTo(destAnchorX, 2);
    const anchorYFrac = manifest.anchor.y / manifest.frameHeight;
    expect(p1.dy + p1.dh * anchorYFrac).toBeCloseTo(destAnchorY, 2);

    // Zoom 2x doubles dimensions and shifts around stage center while preserving anchor alignment.
    const p2 = computePolished2DPlacement({
      stageWidth: stageW,
      stageHeight: stageH,
      stagePpm,
      destAnchorX,
      destAnchorY,
      cellWidth: 256,
      cellHeight: 296,
      manifest,
      userZoom: 2,
      userPanX: 12,
      userPanY: -8,
    });
    expect(p2.dw).toBeCloseTo(p1.dw * 2, 2);
    expect(p2.dh).toBeCloseTo(p1.dh * 2, 2);
    expect(p2.dx + p2.dw * 0.5).toBeCloseTo(destAnchorX + 12, 2);
  });
});
