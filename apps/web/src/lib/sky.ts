import { groundAt, sightsAboard, weatherOver } from '@lifesim/bundled';
import { minuteOfDay, type World } from '@lifesim/engine';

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
  /** How clearly the stars are out, on ground where that is part of the view. */
  stars?: number;
  /** Moons and planets hanging in it. */
  globes?: readonly {
    color: string;
    size: number;
    way: number;
    up: number;
    ring?: string;
    /** A moon like ours, and the time of the month: 0 new, half full. */ phase?: number;
  }[];
  /** How much of it is clouded over, 0 to 1. */
  clouds?: number;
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
  if (weather === 'rain' || weather === 'cloudy' || weather === 'snow') {
    const k = weather === 'rain' ? 0.55 : weather === 'snow' ? 0.5 : 0.35;
    top = mix(top, mix(GREY, top, 0.4), k);
    horizon = mix(horizon, mix(GREY, horizon, 0.5), k);
  }
  const light = (lum(top) + lum(horizon)) / 2 > 0.52;
  return { top: css(top), horizon: css(horizon), ink: light ? '#1d2230' : '#f3efe6', night: m < 330 || m > 1230 };
}

const lum = (c: RGB) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
/** How light it is out, from 0.18 at night to 1 at noon. */
const sunAt = (minute: number) => Math.max(0.18, Math.sin(Math.max(0, Math.min(Math.PI, ((minute - 330) / 840) * Math.PI))));

/** How light it is where the player is. Where there is no day, the lamps are always on. */
export function daylightOver(world: World): number {
  const { day = 1, light = 0.62 } = groundAt(world)?.sky ?? {};
  return light + (sunAt(minuteOfDay(world.time)) - light) * day;
}

/** Stars, the moon and the clouds over any place with a sky like ours. */
function ordinaryHeavens(time: number, weather: string | undefined): Pick<Sky, 'stars' | 'globes' | 'clouds'> {
  const minute = minuteOfDay(time);
  const clouds = !weather || weather === 'clear' || weather === 'sunny' ? 0.3 : weather === 'cloudy' ? 0.85 : 1;
  const stars = Math.max(0, 1 - ((sunAt(minute) - 0.18) / 0.82) * 2.4) * (clouds < 0.5 ? 1 : clouds < 0.9 ? 0.4 : 0);
  // Up from dusk to dawn, moving on every half hour.
  const night = (Math.floor(((minute + 420) % 1440) / 30) * 30) / 780;
  if (!stars || night > 1) return { clouds, stars };
  const phase = (Math.floor((time + 720) / 1440) % 28) / 28;
  return {
    clouds,
    stars,
    globes: [{ color: '#ece8dc', size: 0.075, way: Math.PI * (0.5 + night), up: 0.16 + 0.4 * Math.sin(Math.PI * night), phase: (phase + 0.3) % 1 }],
  };
}

/** The sky over the ground the player is on. */
export function skyOver(world: World): Sky {
  const minute = minuteOfDay(world.time);
  const weather = (weatherOver(world) as { id?: string } | undefined)?.id;
  const usual = skyAt(minute, weather);
  const own = groundAt(world)?.sky;
  if (!own) return { ...usual, ...ordinaryHeavens(world.time, weather) };
  const globes = sightsAboard(world) ?? own.globes;
  const day = own.day ?? 1;
  const sun = (sunAt(minute) - 0.18) / 0.82;
  const rgb = (c: string) => c.match(/\d+/g)!.slice(0, 3).map(Number) as RGB;
  const under = (noon: string | undefined, now: string, night: string): RGB => {
    if (!noon) return rgb(now);
    if (!day) return hex(noon);
    // The colours of dusk come through while the sun is low.
    const low = Math.max(0, 1 - Math.abs(sun - 0.3) / 0.3);
    return mix(mix(hex(night), hex(noon), Math.min(1, sun * 1.5)), rgb(now), low * 0.35);
  };
  const [top, horizon] = [under(own.top, usual.top, '#0c0f26'), under(own.low, usual.horizon, '#1d1a3a')];
  return {
    top: css(top),
    horizon: css(horizon),
    ink: (lum(top) + lum(horizon)) / 2 > 0.52 ? '#1d2230' : '#f3efe6',
    night: day > 0 && usual.night,
    stars: day ? Math.max(0, 1 - sun * 2.4) : 1,
    ...(globes ? { globes } : {}),
  };
}
