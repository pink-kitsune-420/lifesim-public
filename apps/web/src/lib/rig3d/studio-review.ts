import { ANATOMY_DETAIL_PRESETS } from './anatomy-detail';
import { clampPitchDeg, clampZoom, STUDIO_PAN_X_LIMIT } from './studio-camera';
import type { Rig3DInspectionPass } from './inspection-materials';
import type { RenderPassMode, Rig3DAnatomyFrameStats, Rig3DDetailState } from './rig3d-types';
import type { MeshQualityReport } from './mesh-quality';

/** Supersample at rest. Pick one stable resolution for a held drag and
 * never undersample at ordinary desktop density. */
export function studioPixelRatio(dpr: number, dragFrameMs?: number): number {
  const full = Math.min(2, Math.max(1.5, dpr || 1));
  if (dragFrameMs === undefined || dragFrameMs <= 22) return full;
  return Math.max(1, full * Math.sqrt(18 / dragFrameMs));
}

/**
 * Viewport- and GPU-adaptive stage pixel ratio.
 * - Desktop (`>= 640px`) with responsive GPU delegates directly to `studioPixelRatio`.
 * - Narrow mobile viewports (`< 640px`) cap resting DPR at `1.25` (or `1.0` when slow/dragging) to halve fragment fill.
 * - Slow desktop GPUs / software WebGL (`steadyFrameMs > 42`) cap at `1.25` (or `1.0` above `58 ms`).
 */
export function effectiveStagePixelRatio(dpr: number, viewportWidth: number, dragFrameMs?: number, steadyFrameMs?: number): number {
  const safeDpr = Math.max(1, dpr || 1);
  if (viewportWidth < 640) {
    const mobileCap = steadyFrameMs !== undefined && steadyFrameMs > 42 ? 1 : Math.min(safeDpr, 1.25);
    if (dragFrameMs !== undefined && dragFrameMs > 22) return Math.max(1, mobileCap * Math.sqrt(18 / dragFrameMs));
    return mobileCap;
  }
  const base = studioPixelRatio(safeDpr, dragFrameMs);
  if (steadyFrameMs === undefined || steadyFrameMs <= 42) return base;
  return Math.min(base, steadyFrameMs > 58 ? 1 : 1.25);
}

export interface StudioView {
  yaw: number;
  pitch: number;
  zoom: number;
  panX: number;
  panY: number;
  focus: number[] | null;
  pass: RenderPassMode | Rig3DInspectionPass;
}

// Snapshot files can be edited by hand. Never send non-finite coordinates into the camera.
export function parseStudioView(input: unknown): StudioView | null {
  if (!input || typeof input !== 'object') return null;
  const v = input as StudioView;
  if (![v.yaw, v.pitch, v.zoom, v.panX, v.panY].every(Number.isFinite)) return null;
  if (!['color', 'depth', 'normal', 'lineart', 'openpose', 'zebra', 'curvature'].includes(v.pass)) return null;
  if (v.focus !== null && !(Array.isArray(v.focus) && v.focus.length === 3 && v.focus.every((n) => Number.isFinite(n) && Math.abs(n) < 100)))
    return null;
  return {
    yaw: v.yaw % 360,
    pitch: clampPitchDeg(v.pitch),
    zoom: clampZoom(v.zoom),
    panX: Math.max(-STUDIO_PAN_X_LIMIT, Math.min(STUDIO_PAN_X_LIMIT, v.panX)),
    panY: Math.max(-1.1, Math.min(1.1, v.panY)),
    focus: v.focus,
    pass: v.pass,
  };
}

export function reviewMesh(
  stats: Pick<Rig3DAnatomyFrameStats, 'anatomyTriangles' | 'morphBytes'> | null,
  detail: Rig3DDetailState | null,
  quality: MeshQualityReport | null,
) {
  if (!stats || !detail || detail.override || !quality?.triangles) return null;
  const preset = ANATOMY_DETAIL_PRESETS[detail.level];
  const issues: string[] = [];
  if (quality.folded) issues.push(quality.folded + ' folded triangle' + (quality.folded === 1 ? '' : 's'));
  if (stats.anatomyTriangles > preset.anatomyTriangleBudget) issues.push('Triangle budget exceeded');
  if (stats.morphBytes > preset.morphMemoryBytes) issues.push('Morph memory budget exceeded');
  const regions = Object.entries(quality.regions ?? {})
    .map(([id, q]) => ({ id, folded: q.folded, rise: q.bulge?.riseMm ?? null }))
    .sort((a, b) => b.folded - a.folded);
  return {
    level: detail.level,
    far: detail.far,
    folded: quality.folded,
    triangles: stats.anatomyTriangles,
    triangleBudget: preset.anatomyTriangleBudget,
    morphBytes: stats.morphBytes,
    morphBudget: preset.morphMemoryBytes,
    contactsEnabled: preset.maxSkinContacts > 0,
    regions,
    issues,
  };
}

// Keep the saved reference separate from the current rig's counters.
export function parseReview(value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const r = value as NonNullable<ReturnType<typeof reviewMesh>> & { note?: unknown };
  const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
  if (
    !['low', 'medium', 'high', 'ultra'].includes(r.level) ||
    typeof r.far !== 'boolean' ||
    typeof r.contactsEnabled !== 'boolean' ||
    ![r.folded, r.triangles, r.triangleBudget, r.morphBytes, r.morphBudget].every(count) ||
    !Array.isArray(r.issues) ||
    !r.issues.every((i) => typeof i === 'string') ||
    !Array.isArray(r.regions) ||
    !r.regions.every((row) => row && typeof row.id === 'string' && count(row.folded) && (row.rise === null || Number.isFinite(row.rise)))
  )
    return null;
  const { note, ...metrics } = r;
  return { metrics, note: typeof note === 'string' ? note.slice(0, 600) : '' };
}
