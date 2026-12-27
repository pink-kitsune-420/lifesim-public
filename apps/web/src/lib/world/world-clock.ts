import { Game, Rng, type Json, type RngState } from '@lifesim/engine';

/** Real minutes per 24 in-game hours (default 120 = 1 in-game min per 5 real sec; 1440 = 1:1 real-time). */
export const DAY_LENGTH_PRESETS = [24, 60, 120, 240, 1440] as const;

/** Live playback rate multipliers (0 = paused). */
export const TIME_RATE_PRESETS = [0, 1, 3, 10, 60] as const;

/** Smooth fast-forward speed (~1 in-game hour per real second) used by consensus/SP auto-skip. */
export const FAST_FORWARD_RATE_MIN_PER_SEC = 60;

export type ActorTimedStateKind = 'idle' | 'sleeping' | 'auto-working' | 'busy';

export interface TimedActivityState {
  key: string;
  actionId: string;
  label: string;
  kind: ActorTimedStateKind;
  totalMinutes: number;
  elapsedMinutes: number;
  remainingMinutes: number;
  startedAtWorldTime: number;
  endsAtWorldTime: number;
  skippable: boolean;
}

export interface WorldClockConfig {
  dayLengthMinutes: number;
  rateMultiplier: number;
  paused: boolean;
  realTimeInText: boolean;
  autoSkipWhenSleepingOrWorking: boolean;
}

export function defaultWorldClockConfig(): WorldClockConfig {
  return {
    dayLengthMinutes: 120,
    rateMultiplier: 1,
    paused: false,
    realTimeInText: false,
    autoSkipWhenSleepingOrWorking: false,
  };
}

/**
 * In-game minutes elapsed per real-time second for a given 24-hour day scale and rate multiplier.
 * - `dayLengthMinutes = 120, rate = 1` -> `1440 / 7200 = 0.2` in-game min/real sec (1 min / 5s)
 * - `dayLengthMinutes = 1440, rate = 1` -> `1440 / 86400 = 1/60` in-game min/real sec (1:1 real-time)
 */
export function gameMinutesPerRealSecond(dayLengthMinutes: number, rateMultiplier = 1): number {
  const safeDayMin = Math.max(1, Math.min(1440, Number.isFinite(dayLengthMinutes) ? dayLengthMinutes : 120));
  const safeRate = Math.max(0, Math.min(60, Number.isFinite(rateMultiplier) ? rateMultiplier : 1));
  return (1440 / (safeDayMin * 60)) * safeRate;
}

export function formatDayLengthLabel(dayLengthMinutes: number): string {
  if (dayLengthMinutes >= 1440) return '1:1 Real-Time (24h)';
  if (dayLengthMinutes >= 60) {
    const h = dayLengthMinutes / 60;
    return `${Number.isInteger(h) ? h : h.toFixed(1)}h / day`;
  }
  return `${dayLengthMinutes}m / day`;
}

export function classifyTimedActionKind(actionId: string): ActorTimedStateKind {
  if (actionId === 'core-life.sleep') return 'sleeping';
  if (actionId === 'work.shift' || actionId.startsWith('work.')) return 'auto-working';
  return 'busy';
}

export function isSkippableActionKind(kind: ActorTimedStateKind): boolean {
  return kind === 'sleeping' || kind === 'auto-working';
}

/**
 * Accumulates fractional in-game minutes and returns whole integer minutes (>= 1)
 * because `Game.advance(minutes)` rounds to whole minutes.
 */
export class WorldClockAccumulator {
  private fracMinutes = 0;

  step(dtSeconds: number, gameMinutesPerSec: number): number {
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0 || !Number.isFinite(gameMinutesPerSec) || gameMinutesPerSec <= 0) {
      return 0;
    }
    this.fracMinutes += dtSeconds * gameMinutesPerSec;
    const whole = Math.floor(this.fracMinutes);
    if (whole >= 1) {
      this.fracMinutes -= whole;
      return whole;
    }
    return 0;
  }

  reset(): void {
    this.fracMinutes = 0;
  }
}

/**
 * Construct an isolated in-memory mirror of a Game instance for Multiplayer sessions
 * so peer world-time ticks and synced actions never touch Singleplayer saves.
 */
export function createEphemeralGameMirror(source: Game, serverWorldTime: number, serverWeather?: string): Game {
  const worldClone = structuredClone(source.world);
  const targetTime = Math.max(0, Math.floor(Number.isFinite(serverWorldTime) ? serverWorldTime : worldClone.time));
  worldClone.time = targetTime;
  // Clear transient SP activity when entering an isolated MP mirror.
  const player = worldClone.characters[worldClone.playerId];
  if (player) delete player.activity;
  // Everyone playing the same scenario walks the same streets, so spots from the player's own town don't apply.
  const { worldPosition: _spot, townPlan: _plan, ...flags } = worldClone.flags;
  worldClone.flags = { ...flags, townSeed: 0 };
  const vehicles = player?.flags.vehicles;
  if (player && Array.isArray(vehicles))
    player.flags.vehicles = vehicles.map((v) => {
      const { spot: _parked, riding: _riding, ...rest } = v as Record<string, Json>;
      return rest;
    });
  if (serverWeather) {
    const label = serverWeather.charAt(0).toUpperCase() + serverWeather.slice(1);
    worldClone.flags = {
      ...worldClone.flags,
      weather: {
        id: serverWeather,
        label,
        line: `The sky outside is ${serverWeather}.`,
      },
    };
  }
  const rng = new Rng([...source.rng.snapshot()] as RngState);
  return new Game(source.content, worldClone, rng, []);
}
