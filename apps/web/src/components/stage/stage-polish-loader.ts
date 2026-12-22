import {
  SpritePolishStore,
  inferPolishRecordMeta,
  liveClipFromAnimationState,
  loadImageFromDataUrl,
  matchPolishedViewSlot,
  polishedFrameIndex,
  type AiPolish2DStatus,
  type HydratedPolishRecord,
  type SpriteDirection,
} from '../../lib/rig2d';
import type { FullAnimationInput } from '../../lib/rig3d';
import type { ArtStyleId, ArtStylePreset, MakeupConfig, RigPalette, SkeletonPose } from '@lifesim/bundled';

export function freeHydratedPolish(records: readonly HydratedPolishRecord[]): void {
  for (const rec of records) {
    for (const list of rec.frames.values()) {
      for (const c of list) {
        c.width = 0;
        c.height = 0;
      }
    }
  }
}

export async function hydratePolishRecordsForCharacter(params: {
  store: SpritePolishStore;
  signature: string;
  playerLabel: string;
  artId: ArtStyleId;
  isCancelled: () => boolean;
}): Promise<HydratedPolishRecord[] | null> {
  const { store, signature, playerLabel, artId, isCancelled } = params;
  const found = await store.findByCharacter(signature);
  if (isCancelled()) return null;
  const hydrated: HydratedPolishRecord[] = [];
  for (const record of found) {
    const meta = inferPolishRecordMeta(record);
    if (!meta) continue;
    const frames = new Map<SpriteDirection, HTMLCanvasElement[]>();
    for (const [dir, urls] of Object.entries(record.directionCleanUrls) as [SpriteDirection, string[]][]) {
      if (!Array.isArray(urls) || urls.length === 0) continue;
      const canvases: HTMLCanvasElement[] = [];
      for (const url of urls) {
        try {
          const img = await loadImageFromDataUrl(url);
          if (isCancelled()) {
            freeHydratedPolish(hydrated);
            for (const c of canvases) {
              c.width = 0;
              c.height = 0;
            }
            return null;
          }
          const c = document.createElement('canvas');
          c.width = img.naturalWidth || img.width;
          c.height = img.naturalHeight || img.height;
          c.getContext('2d')!.drawImage(img, 0, 0);
          canvases.push(c);
        } catch {
          /* skip undecodable cached frame */
        }
      }
      if (canvases.length > 0) frames.set(dir, canvases);
    }
    if (frames.size > 0) {
      hydrated.push({
        record,
        angleSet: meta.angleSet,
        clip: meta.clip,
        manifest: {
          version: 1,
          image: 'sprites.png',
          character: playerLabel,
          artStyle: artId,
          renderStyleId: artId,
          cadence: { id: '24fps', fps: 24, holdFrames: 1, poseHoldFrames: 0, stepCameraTurn: false, source: 'style' },
          angleSet: meta.angleSet,
          treatment: 'standard',
          renderer: 'puppet',
          clip: meta.clip,
          loop: true,
          frameCount: 8,
          frameMs: meta.clip === 'walk' ? 100 : 500,
          durationMs: meta.clip === 'walk' ? 800 : 4000,
          anchor: { x: 64, y: 133 },
          coordinates: '',
          directionOrder: [],
          pixelsPerMetre: 148 / 2.4,
          strideMetres: 0,
          frameWidth: 128,
          frameHeight: 148,
          sheetWidth: 1024,
          sheetHeight: 148,
          frames: [],
        },
        frames,
      });
    }
  }
  if (isCancelled()) {
    freeHydratedPolish(hydrated);
    return null;
  }
  return hydrated;
}

export interface LivePolishLookupInput {
  enabledByContext: boolean;
  showAiPolish2D: boolean;
  hydratedRecords: readonly HydratedPolishRecord[];
  viewAngleSet: string;
  poseSupported: boolean;
  animationState?: Partial<FullAnimationInput>;
  pose: SkeletonPose;
  yawDeg: number;
  pitchDeg: number;
  drawingSeconds: number;
  palette: RigPalette;
  style: ArtStylePreset;
  playerLabel: string;
  makeupConfig?: MakeupConfig;
  expressionOverride?: string;
}

export interface LivePolishLookupResult {
  status: AiPolish2DStatus;
  frame: { cell: HTMLCanvasElement; manifest: HydratedPolishRecord['manifest'] } | null;
}

export function resolveLivePolishFrame(input: LivePolishLookupInput): LivePolishLookupResult {
  if (!input.enabledByContext || input.hydratedRecords.length === 0) {
    return { status: 'none', frame: null };
  }
  if (!input.showAiPolish2D) {
    return { status: 'off', frame: null };
  }
  const liveClip = input.poseSupported ? liveClipFromAnimationState(input.animationState, input.pose) : null;
  const match = matchPolishedViewSlot({
    records: input.hydratedRecords.map((h) => h.record),
    preferredAngleSet: input.viewAngleSet,
    clip: liveClip,
    yawDeg: input.yawDeg,
    pitchDeg: input.pitchDeg,
    palette: input.palette,
    style: input.style,
    name: input.playerLabel,
    makeup: input.makeupConfig,
    expression: input.expressionOverride,
  });
  if (!match.matched) {
    return {
      status: match.reason === 'clip' ? 'fallback-clip' : match.reason === 'angle' ? 'fallback-angle' : 'none',
      frame: null,
    };
  }
  const hydrated = input.hydratedRecords.find((h) => h.record.key === match.record.key);
  const list = hydrated?.frames.get(match.direction);
  if (!hydrated || !list || list.length === 0) {
    return { status: 'fallback-angle', frame: null };
  }
  const idx = polishedFrameIndex(input.drawingSeconds, match.manifest.durationMs, list.length);
  const cell = list[idx];
  if (!cell || !cell.width || !cell.height) {
    return { status: 'fallback-angle', frame: null };
  }
  return { status: 'active', frame: { cell, manifest: match.manifest } };
}
