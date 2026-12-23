import type { ArtStyleId } from '@lifesim/images';
import {
  inferPolishRecordMeta,
  loadImageFromDataUrl,
  type HydratedPolishRecord,
  type SpriteDirection,
  type SpritePolishStore,
} from '../../lib/rig2d';

export function freeWorldHydratedPolish(records: readonly HydratedPolishRecord[]): void {
  for (const rec of records) {
    for (const list of rec.frames.values()) {
      for (const c of list) {
        c.width = 0;
        c.height = 0;
      }
    }
  }
}

export async function hydrateWorldPolishRecords(opts: {
  store: SpritePolishStore;
  signature: string;
  name: string;
  styleId: ArtStyleId;
  isCancelled: () => boolean;
}): Promise<HydratedPolishRecord[]> {
  const found = await opts.store.findByCharacter(opts.signature);
  if (opts.isCancelled()) return [];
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
          if (opts.isCancelled()) {
            freeWorldHydratedPolish(hydrated);
            for (const c of canvases) {
              c.width = 0;
              c.height = 0;
            }
            return [];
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
          character: opts.name,
          artStyle: opts.styleId,
          renderStyleId: opts.styleId,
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
  return hydrated;
}
