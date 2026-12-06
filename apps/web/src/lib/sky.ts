// The colour of the sky at a minute of the day: the one place the UI lets the world's mood show.

type RGB = [number, number, number];
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
const css = (c: RGB) => `rgb(${c.map((v) => Math.round(v)).join(' ')})`;
const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * t) as RGB;

// [minute of day, top colour, horizon colour]
const STOPS: [number, string, string][] = [
  [0, '#0d1730', '#1b2747'],
  [300, '#1a2148', '#3b3560'],
  [360, '#3d3a6e', '#e0957a'],
  [450, '#86aed6', '#f2cfa0'],
  [720, '#6aa3d8', '#c4e0f2'],
  [1020, '#7ea4cf', '#f1c98f'],
  [1110, '#5b4a80', '#e5845f'],
  [1200, '#26285a', '#7a4f72'],
  [1290, '#111d3b', '#2a3058'],
  [1440, '#0d1730', '#1b2747'],
];

const GREY: RGB = [120, 128, 140];

export interface Sky {
  top: string;
  horizon: string;
  /** Text colour that reads on this sky. */
  ink: string;
  night: boolean;
}

export function skyAt(minuteOfDay: number, weather?: string): Sky {
  const m = ((minuteOfDay % 1440) + 1440) % 1440;
  let i = 0;
  while (STOPS[i + 1]![0] <= m) i++;
  const [m0, t0, h0] = STOPS[i]!;
  const [m1, t1, h1] = STOPS[i + 1]!;
  const t = (m - m0) / (m1 - m0);
  let top = mix(hex(t0), hex(t1), t);
  let horizon = mix(hex(h0), hex(h1), t);
  if (weather === 'rain' || weather === 'cloudy') {
    const k = weather === 'rain' ? 0.55 : 0.35;
    top = mix(top, mix(GREY, top, 0.4), k);
    horizon = mix(horizon, mix(GREY, horizon, 0.5), k);
  }
  const lum = (c: RGB) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
  const light = (lum(top) + lum(horizon)) / 2 > 0.52;
  return { top: css(top), horizon: css(horizon), ink: light ? '#1d2230' : '#f3efe6', night: m < 330 || m > 1230 };
}
