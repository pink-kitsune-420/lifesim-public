// Display preferences (T-1802): text size, contrast and motion. Kept in this browser for every game, applied to the
// page as data attributes the stylesheet reads, so a change shows at once and nothing in a save changes.
import { normalizeArtStyleSetting, type ArtStyleSetting } from '@lifesim/bundled';

export interface Display {
  text: 'normal' | 'large' | 'larger';
  contrast: 'normal' | 'high';
  /** 'system' follows the device's reduce-motion setting. */
  motion: 'system' | 'reduce';
  /** Preferred art style for SVG characters, portraits, painted scenes and AI prompts (a life can override it). */
  artStyle: ArtStyleSetting;
}

export const DISPLAY_KEY = 'lifesim.display.v1';
export const DISPLAY_DEFAULT: Display = { text: 'normal', contrast: 'normal', motion: 'system', artStyle: { id: 'semi-realistic-anime' } };

/** Only known values survive (a hand-edited or old entry falls back to the default). */
export function readDisplay(raw: string | null): Display {
  let v: Partial<Record<keyof Display, unknown>> = {};
  try {
    v = raw ? (JSON.parse(raw) as typeof v) : {};
  } catch {
    v = {};
  }
  const pick = <K extends keyof Display>(k: K, ok: Display[K][]): Display[K] =>
    ok.includes(v[k] as Display[K]) ? (v[k] as Display[K]) : DISPLAY_DEFAULT[k];
  return {
    text: pick('text', ['normal', 'large', 'larger']),
    contrast: pick('contrast', ['normal', 'high']),
    motion: pick('motion', ['system', 'reduce']),
    artStyle: normalizeArtStyleSetting(v.artStyle),
  };
}

export function loadDisplay(): Display {
  try {
    return readDisplay(localStorage.getItem(DISPLAY_KEY));
  } catch {
    return { ...DISPLAY_DEFAULT, artStyle: { ...DISPLAY_DEFAULT.artStyle } };
  }
}

export function saveDisplay(d: Display): void {
  try {
    localStorage.setItem(DISPLAY_KEY, JSON.stringify(d));
  } catch {
    /* private mode: this session only */
  }
}

export function applyDisplay(d: Display, root: { dataset: DOMStringMap } = document.documentElement): void {
  root.dataset.text = d.text;
  root.dataset.contrast = d.contrast;
  root.dataset.motion = d.motion;
  root.dataset.artStyle = d.artStyle.id;
}
