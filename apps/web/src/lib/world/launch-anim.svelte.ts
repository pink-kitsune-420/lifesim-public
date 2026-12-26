// Deterministic liftoff & retro-touchdown animation curve + plain TS reactive state.
// Intentionally rune-free so pure Vitest/Node suites importing `open-world.ts` or `house-scene.ts` run seamlessly.
import type { Id } from '@lifesim/engine';

export interface LaunchFrame {
  active: boolean;
  mode: 'liftoff' | 'touchdown';
  progress: number;
  elapsedSec: number;
  altitudeM: number;
  shudderX: number;
  shudderZ: number;
  plumeScale: number;
  smokeIntensity: number;
  stageText: string;
}

const LIFTOFF_SEC = 6.0;
const TOUCHDOWN_SEC = 4.0;

export function evaluateLaunchCurve(mode: 'liftoff' | 'touchdown', progress01: number, arcane = false): LaunchFrame {
  const p = Math.max(0, Math.min(1, progress01));
  if (mode === 'liftoff') {
    const elapsedSec = p * LIFTOFF_SEC;
    if (p < 0.18) {
      const k = p / 0.18;
      return {
        active: p < 1,
        mode,
        progress: p,
        elapsedSec,
        altitudeM: 0,
        shudderX: Math.sin(elapsedSec * 42) * 0.08 * k,
        shudderZ: Math.cos(elapsedSec * 37) * 0.07 * k,
        plumeScale: 0.25 + k * 0.75,
        smokeIntensity: 0.5 + k * 0.5,
        stageText: arcane ? 'SIGIL RING LOCK' : 'IGNITION · FULL THRUST',
      };
    }
    const climb = (p - 0.18) / 0.82;
    const altitudeM = 55 * Math.pow(climb, 2.1);
    const early = Math.max(0, 1 - climb * 2.2);
    return {
      active: p < 1,
      mode,
      progress: p,
      elapsedSec,
      altitudeM,
      shudderX: Math.sin(elapsedSec * 28) * 0.04 * early,
      shudderZ: Math.cos(elapsedSec * 25) * 0.04 * early,
      plumeScale: 1.0,
      smokeIntensity: Math.max(0.22, 1.0 - climb * 0.65),
      stageText: p < 0.6 ? (arcane ? 'ASCENDING LEY-STREAM' : 'LIFTOFF · TOWER CLEAR') : arcane ? 'CLEARING ATMOSPHERE' : 'MAX-Q · NOMINAL',
    };
  }

  // Retro-touchdown (4.0s)
  const elapsedSec = p * TOUCHDOWN_SEC;
  if (p < 0.85) {
    const rem = 1 - p / 0.85;
    const altitudeM = 38 * Math.pow(rem, 2.0);
    return {
      active: p < 1,
      mode,
      progress: p,
      elapsedSec,
      altitudeM,
      shudderX: 0,
      shudderZ: 0,
      plumeScale: 0.85,
      smokeIntensity: altitudeM < 14 ? 1 - altitudeM / 14 : 0.2,
      stageText: arcane ? 'AIR-WARD DESCENT' : 'POWERED DESCENT',
    };
  }
  const fade = (p - 0.85) / 0.15;
  return {
    active: p < 1,
    mode,
    progress: p,
    elapsedSec,
    altitudeM: 0,
    shudderX: 0,
    shudderZ: 0,
    plumeScale: Math.max(0, 0.55 * (1 - fade)),
    smokeIntensity: Math.max(0, 0.9 * (1 - fade)),
    stageText: arcane ? 'BERTHED SAFELY' : 'TOUCHDOWN CONFIRMED',
  };
}

interface ActiveLaunch {
  mode: 'liftoff' | 'touchdown';
  vehicleId: Id;
  groundId?: Id;
  startedAtMs: number;
  previewProgress?: number;
}

class LaunchAnimState {
  active: ActiveLaunch | null = null;
  private readonly listeners = new Set<() => void>();

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) fn();
  }

  start(mode: 'liftoff' | 'touchdown', vehicleId: Id, groundId?: Id): void {
    this.active = {
      mode,
      vehicleId,
      ...(groundId ? { groundId } : {}),
      startedAtMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
    };
    this.notify();
  }

  setPreviewProgress(mode: 'liftoff' | 'touchdown', vehicleId: Id, progress01: number, groundId?: Id): void {
    this.active = {
      mode,
      vehicleId,
      ...(groundId ? { groundId } : {}),
      startedAtMs: 0,
      previewProgress: Math.max(0, Math.min(1, progress01)),
    };
    this.notify();
  }

  skip(): void {
    if (!this.active) return;
    this.active = null;
    this.notify();
  }

  isAnimatingVehicle(vehicleId: Id, nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now()): boolean {
    const cur = this.current(nowMs);
    return !!cur && cur.vehicleId === vehicleId;
  }

  current(nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now()): (LaunchFrame & { vehicleId: Id; groundId?: Id }) | null {
    const a = this.active;
    if (!a) return null;
    const durMs = (a.mode === 'liftoff' ? LIFTOFF_SEC : TOUCHDOWN_SEC) * 1000;
    const p = a.previewProgress !== undefined ? a.previewProgress : (nowMs - a.startedAtMs) / durMs;
    if (a.previewProgress === undefined && p >= 1) {
      this.active = null;
      this.notify();
      return null;
    }
    const frame = evaluateLaunchCurve(a.mode, p, a.vehicleId === 'aether-vessel');
    return { ...frame, vehicleId: a.vehicleId, ...(a.groundId ? { groundId: a.groundId } : {}) };
  }
}

export const launchAnim = new LaunchAnimState();
