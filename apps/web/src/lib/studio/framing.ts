import type { Rig3DCameraPreset } from '../rig3d/rig3d-types';

/** One camera framing. Every Studio host draws these through the viewport's Frame row, never its own copy. */
export interface Framing {
  id: Rig3DCameraPreset;
  label: string;
  /** Shown only when the 18+ add-on is active (or developer tools are on). */
  extended?: boolean;
}

export const FRAMINGS: readonly Framing[] = [
  { id: 'full', label: 'Full' },
  { id: 'upper', label: 'Upper' },
  { id: 'lower', label: 'Lower' },
  { id: 'bust', label: 'Portrait' },
  { id: 'hands', label: 'Hands' },
  { id: 'face', label: 'Face' },
  { id: 'mouth', label: 'Mouth' },
  { id: 'profile', label: 'Face Profile' },
  { id: 'side-body', label: 'Side Body' },
  { id: 'feet', label: 'Feet / Shoes' },
  { id: 'perineal', label: 'Perineal', extended: true },
  { id: 'rear', label: 'Rear' },
];

/** The framings a character editor needs; the Animation Lab offers all of them. */
export const EDITOR_FRAMINGS: readonly Framing[] = FRAMINGS.filter((f) => ['full', 'upper', 'lower', 'bust', 'face'].includes(f.id));

export const framingsFor = (list: readonly Framing[], extended: boolean) => list.filter((f) => !f.extended || extended);
