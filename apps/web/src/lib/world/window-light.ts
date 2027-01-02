import { ageIdOf, ageOrderOf, lightsWork } from '@lifesim/bundled';
import { minuteOfDay, type World } from '@lifesim/engine';
import { daylightOver } from '../sky';

// Lights behind windows. Each pane has its own number from 0 to 1, and it is lit while the share of windows with somebody
// up behind them is above that. So nothing has to be rebuilt as the evening goes on, and the same window is lit from near and far.

export interface WindowLight {
  /** How many of the windows are lit, 0 to 1. */
  share: number;
  colour: string;
}

/** [minute of the day, how many are up and at home] */
const UP: [number, number][] = [
  [0, 0.16],
  [120, 0.07],
  [300, 0.07],
  [390, 0.45],
  [540, 0.35],
  [1020, 0.5],
  [1170, 0.8],
  [1290, 0.7],
  [1380, 0.42],
  [1440, 0.16],
];
/** Before electric light: candles and hearths, in fewer rooms. */
const FLAME = { colour: '#f59a48', fewer: 0.6 };

export function windowLightAt(minute: number, daylight01: number, flame = false): WindowLight {
  const m = ((minute % 1440) + 1440) % 1440;
  const i = UP.findIndex((_, k) => m < UP[k + 1]![0]);
  const [[m0, a], [m1, b]] = [UP[i]!, UP[i + 1]!];
  const up = a + ((b - a) * (m - m0)) / (m1 - m0);
  const dusk = Math.max(0, Math.min(1, (0.62 - daylight01) / 0.32));
  return { share: up * dusk * (flame ? FLAME.fewer : 1), colour: flame ? FLAME.colour : '#ffcf8a' };
}

export const windowLightOver = (world: World): WindowLight =>
  windowLightAt(minuteOfDay(world.time), daylightOver(world), ageOrderOf(ageIdOf(world)) < ageOrderOf('electric'));

/** The lamp in the room of a house you walked into: brighter the darker it is out, a candle's worth with the power gone. */
export function roomLampOver(world: World, room: { placeId?: string }, daylight01: number): { level: number; colour: string } {
  const linear = Math.max(0, Math.min(1, (0.8 - daylight01) / 0.45));
  const dark = linear > 0 ? Math.min(1, linear ** 0.78) : 0;
  const flame = ageOrderOf(ageIdOf(world)) < ageOrderOf('electric');
  const works = !room.placeId || lightsWork(world, room.placeId);
  if (flame) return { level: dark * 0.82, colour: FLAME.colour };
  return works ? { level: dark, colour: '#ffe4bc' } : { level: dark * 0.36, colour: FLAME.colour };
}

/** A pane's own number: from where it is in its building, so that the plain and the detailed building agree. */
export function paneNumber(x: number, y: number, z: number, w: number, d: number): number {
  const side = w < d ? (x < 0 ? 1 : 2) : z < 0 ? 3 : 4;
  return scatter(side * 71 + Math.round((w < d ? z : x) * 10) + Math.round(y * 3) * 1009);
}
/** Always above 0, which means "not a window". */
export function scatter(n: number): number {
  const v = Math.sin(n * 12.9898) * 43758.5453;
  return 0.04 + (v - Math.floor(v)) * 0.95;
}
