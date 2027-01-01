import type { SceneExportFormat, SceneExportOptions } from './scene-exporter';

// How somebody likes their exports, the same wherever they export from.

export interface ExportChoices {
  /** Brick, wood, tile and cloth as pictures. */
  textures: boolean;
  /** Also the wall and the ceiling the camera hides. */
  whole: boolean;
  /** Drawn shading set up in Blender. */
  toon: boolean;
  /** Moved to the middle of the file. */
  middle: boolean;
}
export type ExportChoice = keyof ExportChoices;

const KEY = 'lifesim.export';
const USUAL: ExportChoices = { textures: true, whole: false, toon: false, middle: true };

function kept(): ExportChoices {
  const out = { ...USUAL };
  try {
    const was = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    for (const k of Object.keys(out) as ExportChoice[]) if (typeof was?.[k] === 'boolean') out[k] = was[k];
  } catch {
    // Nothing kept, or nowhere to keep it.
  }
  return out;
}

const choices = $state(kept());

export const exportChoices: Readonly<ExportChoices> = choices;

export function chooseExport(what: ExportChoice, on: boolean): void {
  choices[what] = on;
  try {
    localStorage.setItem(KEY, JSON.stringify(choices));
  } catch {
    // It still holds until the page closes.
  }
}

/** What a panel hands to whoever makes the file. */
export interface ExportRequest {
  format: SceneExportFormat;
  options: Pick<SceneExportOptions, 'textures' | 'whole' | 'useToonShading' | 'recenterToOrigin'>;
}

export const exportRequest = (format: SceneExportFormat): ExportRequest => ({
  format,
  options: { textures: choices.textures, whole: choices.whole, useToonShading: choices.toon, recenterToOrigin: choices.middle },
});
