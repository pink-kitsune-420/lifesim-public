// Smooth climbing onto walkable props/furniture and parabolic jump/vault over low obstacles.
// Pure TS, zero game.rng mutation, collision-free far-side landing check prevents AABB entrapment.

export const CLIMBABLE_SURFACE_MAX_H = 1.25;
export const VAULT_MIN_H = 0.35;
export const VAULT_MAX_H = 1.35;
export const VAULT_MAX_DEPTH = 1.0;
export const VAULT_DURATION_S = 0.32;
export const DEFAULT_STEP_UP = 0.42;

export interface ClimbableBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  baseM?: number;
  heightM?: number;
  label?: string;
}

export interface VaultState {
  fromX: number;
  fromZ: number;
  fromY: number;
  toX: number;
  toZ: number;
  toY: number;
  apexY: number;
  elapsed: number;
  duration: number;
  yawRad: number;
}

export interface VaultStepResult {
  x: number;
  y: number;
  z: number;
  done: boolean;
}

/**
 * Highest walkable furniture/prop surface under `(x, z)` that feet at `feetY` can step/stand onto.
 * Returns `null` when standing on bare floor/ground or when no climbable box is under the feet.
 */
export function findClimbSurface(
  boxes: readonly ClimbableBox[],
  x: number,
  z: number,
  feetY: number,
  radius = 0.34,
  stepUp = DEFAULT_STEP_UP,
): number | null {
  const pad = radius * 0.5;
  let best: number | null = null;
  for (const b of boxes) {
    const h = b.heightM ?? 0;
    if (h <= 0.08 || h > CLIMBABLE_SURFACE_MAX_H) continue;
    const base = b.baseM ?? 0;
    const top = base + h;
    if (x < b.minX - pad || x > b.maxX + pad || z < b.minZ - pad || z > b.maxZ + pad) continue;
    if (top > feetY + stepUp) continue;
    if (best === null || top > best) best = top;
  }
  return best;
}

/**
 * Detect a low vaultable obstacle directly ahead along `(dirX, dirZ)` and return a smooth parabolic
 * vault plan whose landing point is guaranteed clear via `isBlocked`. Returns `null` if blocked.
 */
export function planVault(
  boxes: readonly ClimbableBox[],
  fromX: number,
  fromZ: number,
  dirX: number,
  dirZ: number,
  feetY: number,
  radius: number,
  isBlocked: (x: number, z: number, r: number, feetY?: number) => boolean,
  groundAt: (x: number, z: number) => number,
): VaultState | null {
  const mag = Math.hypot(dirX, dirZ);
  if (mag < 1e-4) return null;
  const ux = dirX / mag;
  const uz = dirZ / mag;

  let hit: ClimbableBox | null = null;
  for (const dist of [0.28, 0.52, 0.78]) {
    const px = fromX + ux * dist;
    const pz = fromZ + uz * dist;
    const match = boxes.find((b) => {
      const h = b.heightM ?? 0;
      const base = b.baseM ?? 0;
      const top = base + h;
      const relTop = top - feetY;
      if (relTop < VAULT_MIN_H || relTop > VAULT_MAX_H) return false;
      return px >= b.minX - radius * 0.6 && px <= b.maxX + radius * 0.6 && pz >= b.minZ - radius * 0.6 && pz <= b.maxZ + radius * 0.6;
    });
    if (match) {
      hit = match;
      break;
    }
  }
  if (!hit) return null;

  // Measure obstacle thickness along the dominant travel direction so wide buildings/walls are never vaulted.
  const sx = hit.maxX - hit.minX;
  const sz = hit.maxZ - hit.minZ;
  const depth = Math.abs(ux) * sx + Math.abs(uz) * sz;
  if (depth > VAULT_MAX_DEPTH + 0.05) return null;

  // Compute exact far face exit along the ray `(ux, uz)` plus comfortable clearance margin.
  const tx = Math.abs(ux) > 1e-4 ? ((ux > 0 ? hit.maxX : hit.minX) - fromX) / ux : Infinity;
  const tz = Math.abs(uz) > 1e-4 ? ((uz > 0 ? hit.maxZ : hit.minZ) - fromZ) / uz : Infinity;
  const exitDist = Math.min(tx, tz);
  if (!Number.isFinite(exitDist) || exitDist < 0 || exitDist > 2.2) return null;

  const landDist = exitDist + radius + 0.42;
  const toX = fromX + ux * landDist;
  const toZ = fromZ + uz * landDist;
  const toY = groundAt(toX, toZ);
  if (isBlocked(toX, toZ, radius, toY)) return null;

  const topY = (hit.baseM ?? 0) + (hit.heightM ?? 0.6);
  const apexY = Math.max(feetY, toY, topY) + 0.35;
  return {
    fromX,
    fromZ,
    fromY: feetY,
    toX,
    toZ,
    toY,
    apexY,
    elapsed: 0,
    duration: VAULT_DURATION_S,
    yawRad: Math.atan2(ux, uz),
  };
}

/** Advance an active vault state by `dt` seconds along its smooth parabolic arc. */
export function stepVault(state: VaultState, dt: number): VaultStepResult {
  state.elapsed = Math.min(state.duration, state.elapsed + Math.max(0, dt));
  const u = state.duration > 1e-4 ? state.elapsed / state.duration : 1;
  const baseLine = state.fromY + (state.toY - state.fromY) * u;
  const midBase = (state.fromY + state.toY) / 2;
  const extra = Math.max(0.25, state.apexY - midBase);
  const arc = 4 * u * (1 - u) * extra;
  return {
    x: state.fromX + (state.toX - state.fromX) * u,
    y: baseLine + arc,
    z: state.fromZ + (state.toZ - state.fromZ) * u,
    done: u >= 1,
  };
}
