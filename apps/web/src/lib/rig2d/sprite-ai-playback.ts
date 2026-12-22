import { BUILTIN_POSES, type ArtStylePreset, type MakeupConfig, type RigPalette, type SkeletonPose } from '@lifesim/bundled';
import { yawDelta } from '../presentation/modes';
import type { FullAnimationInput } from '../rig3d/rig3d-types';
import { paintRig2DStudioBackdrop } from './rig2d-puppet';
import type { SpritePolishCacheRecord } from './sprite-ai-polish';
import { spriteLayout, type SpriteClip, type SpriteDirection, type SpriteManifest } from './sprite-loop';

export type AiPolish2DStatus = 'active' | 'fallback-angle' | 'fallback-clip' | 'off' | 'none';

export interface HydratedPolishRecord {
  record: SpritePolishCacheRecord;
  angleSet: string;
  clip: SpriteClip;
  manifest: SpriteManifest;
  frames: Map<SpriteDirection, HTMLCanvasElement[]>;
}

export interface PolishedViewMatchResult {
  matched: true;
  record: SpritePolishCacheRecord;
  manifest: SpriteManifest;
  direction: SpriteDirection;
  frameUrls: string[];
  angularDistance: number;
}

export interface PolishedViewMissResult {
  matched: false;
  reason: 'no-cache' | 'clip' | 'angle';
}

export type PolishedViewMatch = PolishedViewMatchResult | PolishedViewMissResult;

const STANDING_REF = BUILTIN_POSES['studio-stand']!;

function segAngleDiff(
  a0: { x: number; y: number } | undefined,
  a1: { x: number; y: number } | undefined,
  b0: { x: number; y: number } | undefined,
  b1: { x: number; y: number } | undefined,
): number {
  if (!a0 || !a1 || !b0 || !b1) return 0;
  const angA = Math.atan2(a1.y - a0.y, a1.x - a0.x);
  const angB = Math.atan2(b1.y - b0.y, b1.x - b0.x);
  let d = Math.abs(angA - angB) % (Math.PI * 2);
  if (d > Math.PI) d = Math.PI * 2 - d;
  return d;
}

/**
 * Returns true when `pose` closely matches an upright standing silhouette
 * (hips, knees, ankles, and spine within `maxAngleRad` of `studio-stand`).
 * Sitting, squatting, kneeling, lounging, lying, and custom bent poses return false.
 */
export function isStandingPose(pose: SkeletonPose | undefined | null, maxAngleRad = 0.25): boolean {
  if (!pose) return true;
  const checks: Array<[keyof SkeletonPose, keyof SkeletonPose]> = [
    ['lHip', 'lKnee'],
    ['lKnee', 'lAnkle'],
    ['rHip', 'rKnee'],
    ['rKnee', 'rAnkle'],
    ['lHip', 'neck'],
    ['rHip', 'neck'],
  ];
  for (const [start, end] of checks) {
    if (segAngleDiff(pose[start], pose[end], STANDING_REF[start], STANDING_REF[end]) > maxAngleRad) return false;
  }
  return true;
}

/** Map live Studio animation state + pose to the matching cached sprite clip, or null if unpolished / custom. */
export function liveClipFromAnimationState(
  animationState: Partial<FullAnimationInput> | undefined,
  pose: SkeletonPose | undefined | null,
): SpriteClip | null {
  if (animationState?.activeModAnimationId) return null;
  if (!isStandingPose(pose)) return null;
  const loop = animationState?.bodyLoop;
  if (loop === 'walk') return 'walk';
  if (!loop || loop === 'idle') return 'idle';
  return null;
}

/** Safely infer angleSet + clip for a cached record (supports legacy records saved before metadata fields existed). */
export function inferPolishRecordMeta(rec: SpritePolishCacheRecord): { angleSet: string; clip: SpriteClip } | null {
  if (rec.angleSet && rec.clip) {
    return { angleSet: rec.angleSet, clip: rec.clip };
  }
  try {
    const parsed = JSON.parse(rec.key) as { angleSet?: string; clip?: SpriteClip };
    if (parsed.angleSet && (parsed.clip === 'walk' || parsed.clip === 'idle')) {
      return { angleSet: parsed.angleSet, clip: parsed.clip };
    }
  } catch {
    /* ignore malformed cache keys */
  }
  return null;
}

/**
 * Find the closest cached AI-polished view slot matching the requested clip and camera yaw/pitch.
 * Prefers `preferredAngleSet` first, then falls back to any other cached angle set for the same character & clip.
 */
export function matchPolishedViewSlot(params: {
  records: readonly SpritePolishCacheRecord[];
  preferredAngleSet: string;
  clip: SpriteClip | null;
  yawDeg: number;
  pitchDeg: number;
  palette: RigPalette;
  style: ArtStylePreset;
  name: string;
  makeup?: MakeupConfig;
  expression?: string;
}): PolishedViewMatch {
  const { records, preferredAngleSet, clip, yawDeg, pitchDeg, palette, style, name, makeup, expression } = params;
  const usable = records.filter((r) => Object.values(r.directionCleanUrls).some((urls) => Array.isArray(urls) && urls.length > 0));
  if (usable.length === 0) return { matched: false, reason: 'no-cache' };
  if (!clip) return { matched: false, reason: 'clip' };

  const candidates = usable
    .map((record) => ({ record, meta: inferPolishRecordMeta(record) }))
    .filter(
      (item): item is { record: SpritePolishCacheRecord; meta: { angleSet: string; clip: SpriteClip } } => !!item.meta && item.meta.clip === clip,
    );

  if (candidates.length === 0) return { matched: false, reason: 'clip' };

  // Prefer the active angleSet first, then newest updatedAt.
  candidates.sort((a, b) => {
    const aPref = a.meta.angleSet === preferredAngleSet ? 1 : 0;
    const bPref = b.meta.angleSet === preferredAngleSet ? 1 : 0;
    if (aPref !== bPref) return bPref - aPref;
    return b.record.updatedAt - a.record.updatedAt;
  });

  let best: PolishedViewMatchResult | null = null;
  for (const { record, meta } of candidates) {
    let manifest: SpriteManifest;
    try {
      manifest = spriteLayout({
        name,
        palette,
        style,
        makeup,
        expression,
        angleSet: meta.angleSet,
        clip: meta.clip,
        treatment: 'standard',
      });
    } catch {
      continue;
    }
    const isTopDown = meta.angleSet === 'top-down-8' || meta.angleSet === 'top-down-4';
    const yawTol = isTopDown ? 22.5 : 18;
    const pitchTol = 14;

    for (let row = 0; row < manifest.directionOrder.length; row++) {
      const dir = manifest.directionOrder[row]!;
      const frameUrls = record.directionCleanUrls[dir];
      if (!frameUrls || frameUrls.length === 0) continue;
      const sample = manifest.frames[row * manifest.frameCount];
      if (!sample) continue;
      const dyaw = Math.abs(yawDelta(yawDeg, sample.yawDeg));
      const dpitch = Math.abs(pitchDeg - sample.pitchDeg);
      if (dyaw > yawTol || dpitch > pitchTol) continue;
      const dist = Math.hypot(dyaw, dpitch);
      if (!best || dist < best.angularDistance) {
        best = { matched: true, record, manifest, direction: dir, frameUrls, angularDistance: dist };
      }
    }
    // Lock onto the preferred angle set when it has a valid match so switching views stays consistent.
    if (best && meta.angleSet === preferredAngleSet) return best;
  }

  return best ?? { matched: false, reason: 'angle' };
}

/** Pure phase-preserving loop frame index for continuous playback across Original / AI toggles. */
export function polishedFrameIndex(elapsedSeconds: number, durationMs: number, frameCount: number): number {
  if (frameCount <= 1 || durationMs <= 0 || !Number.isFinite(elapsedSeconds)) return 0;
  const ms = elapsedSeconds * 1000;
  const wrapped = ((ms % durationMs) + durationMs) % durationMs;
  return Math.floor((wrapped / durationMs) * frameCount) % frameCount;
}

/**
 * Compute exact draw rectangle placing a polished sprite cell so its manifest ground anchor
 * and world scale (`pixelsPerMetre`) align seamlessly with the live deterministic stage.
 */
export function computePolished2DPlacement(params: {
  stageWidth: number;
  stageHeight: number;
  stagePpm: number;
  destAnchorX: number;
  destAnchorY: number;
  cellWidth: number;
  cellHeight: number;
  manifest: SpriteManifest;
  userZoom?: number;
  userPanX?: number;
  userPanY?: number;
}): { dx: number; dy: number; dw: number; dh: number; drawScale: number } {
  const {
    stageWidth,
    stageHeight,
    stagePpm,
    destAnchorX,
    destAnchorY,
    cellWidth,
    cellHeight,
    manifest,
    userZoom = 1,
    userPanX = 0,
    userPanY = 0,
  } = params;
  const cellScaleX = cellWidth / Math.max(1, manifest.frameWidth);
  const cellScaleY = cellHeight / Math.max(1, manifest.frameHeight);
  const effectiveCellPpm = manifest.pixelsPerMetre * cellScaleY;
  const drawScale = stagePpm / Math.max(1e-4, effectiveCellPpm);
  const dw = cellWidth * drawScale;
  const dh = cellHeight * drawScale;
  const anchorX = manifest.anchor.x * cellScaleX * drawScale;
  const anchorY = manifest.anchor.y * cellScaleY * drawScale;

  const zoom = Math.max(0.55, Math.min(6, Number.isFinite(userZoom) ? userZoom : 1));
  const cx = stageWidth * 0.5;
  const cy = stageHeight * 0.5;
  const localDx = destAnchorX - anchorX;
  const localDy = destAnchorY - anchorY;
  const dx = cx + userPanX + (localDx - cx) * zoom;
  const dy = cy + userPanY + (localDy - cy) * zoom;
  return { dx, dy, dw: dw * zoom, dh: dh * zoom, drawScale: drawScale * zoom };
}

/** Paint a live AI-polished 2D sprite frame onto the Studio overlay canvas using the exact 2D backdrop & framing. */
export function drawPolishedSpriteOn2DStage(
  ctx: CanvasRenderingContext2D,
  opts: {
    width: number;
    height: number;
    style: ArtStylePreset;
    cell: CanvasImageSource;
    cellWidth: number;
    cellHeight: number;
    manifest: SpriteManifest;
    stagePpm: number;
    destAnchorX: number;
    destAnchorY: number;
    userZoom?: number;
    userPanX?: number;
    userPanY?: number;
  },
): void {
  const {
    width,
    height,
    style,
    cell,
    cellWidth,
    cellHeight,
    manifest,
    stagePpm,
    destAnchorX,
    destAnchorY,
    userZoom = 1,
    userPanX = 0,
    userPanY = 0,
  } = opts;
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  paintRig2DStudioBackdrop(ctx, width, height, style);

  const placement = computePolished2DPlacement({
    stageWidth: width,
    stageHeight: height,
    stagePpm,
    destAnchorX,
    destAnchorY,
    cellWidth,
    cellHeight,
    manifest,
    userZoom,
    userPanX,
    userPanY,
  });

  // Soft ground shadow anchored directly under the feet matching the deterministic rig floor cue.
  const zoom = Math.max(0.55, Math.min(6, Number.isFinite(userZoom) ? userZoom : 1));
  const cx = width * 0.5;
  const cy = height * 0.5;
  const shadowX = cx + userPanX + (destAnchorX - cx) * zoom;
  const shadowY = cy + userPanY + (destAnchorY - cy) * zoom;
  const shadowRx = Math.max(12, stagePpm * 0.24 * zoom);
  const shadowRy = Math.max(4, shadowRx * 0.22);
  const shadowGrad = ctx.createRadialGradient(shadowX, shadowY, 1, shadowX, shadowY, shadowRx);
  shadowGrad.addColorStop(0, 'rgba(0, 0, 0, 0.34)');
  shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.save();
  ctx.translate(shadowX, shadowY);
  ctx.scale(1, shadowRy / shadowRx);
  ctx.beginPath();
  ctx.arc(0, 0, shadowRx, 0, Math.PI * 2);
  ctx.fillStyle = shadowGrad;
  ctx.fill();
  ctx.restore();

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(cell, placement.dx, placement.dy, placement.dw, placement.dh);
  ctx.restore();
}

/**
 * Overlay cached high-res AI-polished frames onto a baked 2D turnaround / angle-set sheet canvas.
 * Returns metadata describing which views were replaced, or null when no matching polished view exists.
 */
export function composePolished2DTurnaroundSheet(params: {
  sheetCtx: CanvasRenderingContext2D;
  slots: ReadonlyArray<{ id: string; yawDeg: number; pitchDeg: number }>;
  frameWidth: number;
  frameHeight: number;
  hydrated: readonly HydratedPolishRecord[];
  preferredAngleSet: string;
  clip: SpriteClip;
  elapsedSeconds: number;
  palette: RigPalette;
  style: ArtStylePreset;
  name: string;
  makeup?: MakeupConfig;
  expression?: string;
}): {
  replacedViews: string[];
  providerId: string;
  strength?: string;
  styleNote?: string;
  heroSeed?: number;
  cellWidth: number;
  cellHeight: number;
} | null {
  const { sheetCtx, slots, frameWidth, frameHeight, hydrated, preferredAngleSet, clip, elapsedSeconds, palette, style, name, makeup, expression } =
    params;
  if (hydrated.length === 0) return null;
  const records = hydrated.map((h) => h.record);
  const byKey = new Map(hydrated.map((h) => [h.record.key, h]));
  const replacedViews: string[] = [];
  let metaSource: HydratedPolishRecord | null = null;
  let cellW = 0;
  let cellH = 0;

  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i]!;
    const match = matchPolishedViewSlot({
      records,
      preferredAngleSet,
      clip,
      yawDeg: slot.yawDeg,
      pitchDeg: slot.pitchDeg,
      palette,
      style,
      name,
      makeup,
      expression,
    });
    if (!match.matched) continue;
    const h = byKey.get(match.record.key);
    const list = h?.frames.get(match.direction);
    if (!h || !list || list.length === 0) continue;
    const frameIdx = polishedFrameIndex(elapsedSeconds, match.manifest.durationMs, list.length);
    const cell = list[frameIdx];
    if (!cell || !cell.width || !cell.height) continue;

    const ox = i * frameWidth;
    sheetCtx.save();
    sheetCtx.clearRect(ox, 0, frameWidth, frameHeight);
    sheetCtx.beginPath();
    sheetCtx.rect(ox, 0, frameWidth, frameHeight);
    sheetCtx.clip();
    // Place the polished cell at the same normalized figure height & foot baseline as the 3D turnaround fallback.
    const placement = computePolished2DPlacement({
      stageWidth: frameWidth,
      stageHeight: frameHeight,
      stagePpm: (frameHeight * 0.72) / 1.68,
      destAnchorX: frameWidth * 0.5,
      destAnchorY: frameHeight * 0.9,
      cellWidth: cell.width,
      cellHeight: cell.height,
      manifest: match.manifest,
      userZoom: 1,
      userPanX: 0,
      userPanY: 0,
    });
    sheetCtx.imageSmoothingEnabled = true;
    sheetCtx.imageSmoothingQuality = 'high';
    sheetCtx.drawImage(cell, ox + placement.dx, placement.dy, placement.dw, placement.dh);
    sheetCtx.restore();
    replacedViews.push(slot.id);
    metaSource ??= h;
    cellW ||= cell.width;
    cellH ||= cell.height;
  }

  if (replacedViews.length === 0 || !metaSource) return null;
  return {
    replacedViews,
    providerId: metaSource.record.providerId ?? 'cached',
    strength: metaSource.record.strength,
    styleNote: metaSource.record.styleNote,
    heroSeed: metaSource.record.heroSeed,
    cellWidth: cellW,
    cellHeight: cellH,
  };
}
