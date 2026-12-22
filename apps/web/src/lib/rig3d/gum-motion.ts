import type { CharacterVisualSpec } from '@lifesim/bundled';
import { gestureProgress, type MotionStyle } from './motion-style';

export const DEFAULT_GUM_COLOR = '#f55098';

type Pace = CharacterVisualSpec['gumChew'];
export const biteSeconds = (pace: Pace) => (pace === 'slow' ? 0.93 : pace === 'brisk' ? 0.46 : 0.67);

// Power stroke closes sooner than the jaw opens. Change sides over
// two bites, moving the tongue away from the closing side.
export function gumMotion(time: number, pace: Pace, style: MotionStyle | undefined, continuous: boolean) {
  const cycle = time / biteSeconds(pace);
  const phase = cycle - Math.floor(cycle);
  const fraction = phase < 0.56 ? phase / 0.56 : Math.max(0, (0.94 - phase) / 0.38);
  const lift = gestureProgress(0.5 - 0.5 * Math.cos(Math.PI * fraction), style);
  const side = Math.cos(cycle * Math.PI);
  const fade = continuous ? 1 : Math.min(1, Math.max(0, (3 - cycle) * 3));
  const accent = style === 'exaggerated' ? 1.32 : style === 'natural' ? 0.86 : 1;
  return {
    lift,
    side,
    fade,
    jaw: (0.04 + 0.38 * lift * accent) * fade,
    lip: (0.017 + (style === 'exaggerated' ? 0.31 : 0.21) * lift * lift * accent) * fade,
    cheek: (0.08 + 0.24 * (1 - lift)) * accent * fade,
    lateral: side * 0.42 * fade,
    roll: Math.sin(2 * Math.PI * phase) * side * 0.035 * accent * fade,
  };
}

export type GumMotion = ReturnType<typeof gumMotion>;
