import type { Stroke } from '@lifesim/bundled';
import type { Stance } from './fight-body';

// Two residents at each other with their fists, for as long as nobody stops them. What comes of it is the game's to
// say; this only gives them something to do meanwhile, the same in every view for the same moment.

const ROUND = 1.5;
const [WINDUP, SWING, RECOVER] = [0.3, 0.13, 0.42];
const STROKES: readonly Stroke[] = ['high', 'side', 'thrust', 'side'];
/** A number from 0 to 1 that stays the same for one round. */
const luck = (n: number, salt: number) => {
  const x = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const guardUp = (k: number): Partial<Stance> => ({ phase: 'ready', guard: 'shield-high', up: k });

/** How either of them stands, `t` seconds in. */
export function scuffleStance(side: 0 | 1, t: number): Stance {
  const round = Math.floor(t / ROUND);
  const into = t - round * ROUND;
  // Whoever swung last is a little more likely to be swung at.
  const attacker = luck(round, 1) < 0.5 ? round % 2 : 1 - (round % 2);
  const stroke = STROKES[Math.floor(luck(round, 2) * STROKES.length)]!;
  const lands = luck(round, 3) < 0.45;
  const base: Stance = {
    phase: 'ready',
    k: 0,
    stroke,
    guard: 'none',
    up: 0.4,
    stride: 0,
    pace: 0,
    weapon: { look: 'none', reach: 0.36 },
    shield: false,
    hold: 'fists',
  };
  const hit = WINDUP + SWING;
  if (side === attacker) {
    if (into < WINDUP) return { ...base, phase: 'windup', k: into / WINDUP, up: 0 };
    if (into < hit) return { ...base, phase: 'swing', k: (into - WINDUP) / SWING, up: 0 };
    if (into < hit + RECOVER) return { ...base, phase: 'recover', k: (into - hit) / RECOVER, up: 0 };
    return base;
  }
  if (into < hit) return lands ? base : { ...base, ...guardUp(Math.min(1, 0.4 + into * 3)) };
  if (into < hit + 0.5) return lands ? { ...base, phase: 'reel', k: (into - hit) / 0.5, up: 0 } : { ...base, ...guardUp(1) };
  return base;
}

/** Someone squared up and waiting: hands high, nothing thrown yet. */
export const squaredUp = (t: number, eager: boolean): Stance => ({
  phase: 'ready',
  k: 0,
  stroke: 'side',
  guard: eager ? 'shield-high' : 'none',
  up: eager ? 0.55 + Math.sin(t * 2.1) * 0.08 : 0.3,
  stride: 0,
  pace: 0,
  weapon: { look: 'none', reach: 0.36 },
  shield: false,
  hold: 'fists',
});
