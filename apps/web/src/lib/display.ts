// Display preferences (T-1802): text size, contrast and motion. Kept in this browser for every game, applied to the
// page as data attributes the stylesheet reads, so a change shows at once and nothing in a save changes.
import { normalizeArtStyleSetting, type ArtStyleSetting } from '@lifesim/bundled';
import {
  isAnatomyDetailSetting,
  isRegionRefineLevel,
  setAnatomyDetailSetting,
  type AnatomyDetailOverrides,
  type AnatomyDetailSetting,
} from './rig3d/anatomy-detail';
import { setSoftTissueMotionPreference } from './rig3d/soft-tissue';

export type InteriorDetail = 'high' | 'medium' | 'low';

export interface Display {
  text: 'normal' | 'large' | 'larger';
  contrast: 'normal' | 'high';
  /** 'system' follows the device's reduce-motion setting. */
  motion: 'system' | 'reduce';
  /** Preferred art style for SVG characters, portraits, painted scenes and AI prompts (a life can override it). */
  artStyle: ArtStyleSetting;
  /** 3D body detail (T-2518): surface refinement, soft tissue, canals and skin contacts. Per device. */
  anatomyDetail: AnatomyDetailSetting;
  /** Advanced per-feature overrides on top of the preset. */
  anatomyDetailAdvanced: AnatomyDetailOverrides;
  /** 3D secondary motion (T-2520): soft-tissue jiggle. Reduced motion turns it off regardless. */
  secondaryMotion: 'on' | 'off';
  /** Modular building interiors: see-through walk-in (high), load on door open (medium), separate room (low). */
  interiorDetail: InteriorDetail;
  /** Base-mode privacy mosaic blur over torso/pelvis in shower, bath, and toilet. */
  privacyMosaic: 'on' | 'off';
}

export const DISPLAY_KEY = 'lifesim.display.v1';
export const DISPLAY_DEFAULT: Display = {
  text: 'normal',
  contrast: 'normal',
  motion: 'system',
  artStyle: { id: 'semi-realistic-anime' },
  anatomyDetail: 'auto',
  anatomyDetailAdvanced: {},
  secondaryMotion: 'on',
  interiorDetail: 'high',
  privacyMosaic: 'on',
};

let currentPrivacyMosaic: 'on' | 'off' = 'on';
const privacyMosaicListeners = new Set<(mode: 'on' | 'off') => void>();
export function getPrivacyMosaic(): 'on' | 'off' {
  return currentPrivacyMosaic;
}
export function setPrivacyMosaic(mode: 'on' | 'off'): void {
  if (mode === currentPrivacyMosaic) return;
  currentPrivacyMosaic = mode;
  for (const fn of privacyMosaicListeners) fn(mode);
}
export function onPrivacyMosaicChange(fn: (mode: 'on' | 'off') => void): () => void {
  privacyMosaicListeners.add(fn);
  return () => {
    privacyMosaicListeners.delete(fn);
  };
}

let currentInteriorDetail: InteriorDetail = 'high';
const interiorDetailListeners = new Set<(mode: InteriorDetail) => void>();
export function getInteriorDetail(): InteriorDetail {
  return currentInteriorDetail;
}
export function setInteriorDetail(mode: InteriorDetail): void {
  if (mode === currentInteriorDetail) return;
  currentInteriorDetail = mode;
  for (const fn of interiorDetailListeners) fn(mode);
}
export function onInteriorDetailChange(fn: (mode: InteriorDetail) => void): () => void {
  interiorDetailListeners.add(fn);
  return () => {
    interiorDetailListeners.delete(fn);
  };
}

function readAnatomyOverrides(raw: unknown): AnatomyDetailOverrides {
  if (!raw || typeof raw !== 'object') return {};
  const v = raw as Record<string, unknown>;
  const out: AnatomyDetailOverrides = {};
  if (isRegionRefineLevel(v.regionSubdivision)) out.regionSubdivision = v.regionSubdivision;
  if (v.softTissueHz === 30 || v.softTissueHz === 60 || v.softTissueHz === 120) out.softTissueHz = v.softTissueHz;
  if (typeof v.maxSkinContacts === 'number' && Number.isInteger(v.maxSkinContacts) && v.maxSkinContacts >= 0 && v.maxSkinContacts <= 10) {
    out.maxSkinContacts = v.maxSkinContacts;
  }
  return out;
}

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
    anatomyDetail: isAnatomyDetailSetting(v.anatomyDetail) ? v.anatomyDetail : DISPLAY_DEFAULT.anatomyDetail,
    anatomyDetailAdvanced: readAnatomyOverrides(v.anatomyDetailAdvanced),
    secondaryMotion: pick('secondaryMotion', ['on', 'off']),
    interiorDetail: pick('interiorDetail', ['high', 'medium', 'low']),
    privacyMosaic: pick('privacyMosaic', ['on', 'off']),
  };
}

export function loadDisplay(): Display {
  try {
    return readDisplay(localStorage.getItem(DISPLAY_KEY));
  } catch {
    return { ...DISPLAY_DEFAULT, artStyle: { ...DISPLAY_DEFAULT.artStyle }, anatomyDetailAdvanced: {} };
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
  setPrivacyMosaic(d.privacyMosaic ?? 'on');
  // Live 3D rigs rebuild their body regions when this changes; no reload.
  setAnatomyDetailSetting(d.anatomyDetail ?? 'auto', d.anatomyDetailAdvanced ?? {});
  // Soft-tissue jiggle follows the toggle and reduced motion (the setting, or the device's when 'system').
  setSoftTissueMotionPreference({
    secondaryMotion: d.secondaryMotion !== 'off',
    reducedMotion: d.motion === 'reduce' || (d.motion === 'system' && devicePrefersReducedMotion()),
  });
  setInteriorDetail(d.interiorDetail ?? 'high');
}

/** Whether to skip movement that is only for show, by the setting or the device's. */
export function reducedMotionNow(root: { dataset: DOMStringMap } = document.documentElement): boolean {
  const set = root.dataset.motion;
  return set === 'reduce' || ((!set || set === 'system') && devicePrefersReducedMotion());
}

let motionQuery: { matches: boolean } | null = null;
let askedOf: unknown = null;
function devicePrefersReducedMotion(): boolean {
  try {
    // One lasting query: the views ask this many times in every picture.
    if (askedOf !== globalThis.matchMedia) [motionQuery, askedOf] = [matchMedia('(prefers-reduced-motion: reduce)'), globalThis.matchMedia];
    return motionQuery?.matches ?? false;
  } catch {
    return false;
  }
}
