import type { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import type { Rig3DPoseSignals } from './surface-regions';

export interface HipSupportVolume {
  x: number;
  y: number;
  z: number;
  /** Model-axis offsets in mm, vertical shift per mm forward, and full-strength radius fraction. */
  offsetY?: number;
  offsetZ?: number;
  slope?: number;
  core?: number;
}

export interface HipSupportZone {
  center: Vector3;
  radiusMm: HipSupportVolume;
  inwardRadiusMm?: HipSupportVolume;
  frontRadiusMm?: HipSupportVolume;
  /** Signed local adjustments to the main and front support, evaluated at bind time. */
  bandsMm?: readonly (Pick<HipSupportVolume, 'x' | 'y' | 'z' | 'offsetY' | 'offsetZ'> & { amount: number })[];
  /** Fraction of the extra inward footprint carried through a forward bend. */
  inwardHold?: number;
  springShare?: number;
  /** Fraction of local support kept until 0.23 rad of outward rotation. */
  spreadHold?: number;
}

function ease(value: number) {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

// A bent leg moving towards the midline can carry the inner skin through
// the pelvis. Ease in over the first part of flexion and release on spread.
// Only transfer an existing thigh influence. Never replace a spring or a bone.
export function hipSupportAmount(flex: number, abduct: number, hold = false) {
  if (!Number.isFinite(flex) || !Number.isFinite(abduct)) return 0;
  // Adduction can also compress the skin with a nearly straight leg.
  // Blend both signals without adding their contributions twice.
  const bent = ease((flex - 0.1) / 0.3) * ease((0.38 - abduct) / (hold ? 0.15 : 0.26));
  const inward = ease((-abduct - 0.015) / 0.19);
  return 0.98 * (bent + (1 - bent) * inward);
}

// Only extend the support footprint in deeper adduction. In particular a
// flexed, outward thigh should remain free to rotate during a squat.
function inwardMix(abduct: number, carry = false) {
  return Number.isFinite(abduct) ? ease(((carry ? 0.2 : -0.12) - abduct) / 0.28) : 0;
}

// Avoid a sharp change of thigh rotation between adjacent rows of skin.
// Each Gaussian adjusts one existing footprint. Taper at its boundary to
// avoid capturing distant vertices and preserve the original zero set.
function adjustSupport(local: number, x: number, y: number, z: number, bands: HipSupportZone['bandsMm']) {
  if (!local || !bands) return local;
  let delta = 0;
  for (const b of bands) {
    if (!b || !(b.x > 0 && b.y > 0 && b.z > 0 && Math.abs(b.amount) <= 1)) continue;
    const d = (x / b.x) ** 2 + ((y - (b.offsetY ?? 0)) / b.y) ** 2 + ((z - (b.offsetZ ?? 0)) / b.z) ** 2;
    if (Number.isFinite(d) && Number.isFinite(b.x + b.y + b.z)) delta += b.amount * Math.exp(-d);
  }
  return Math.max(0, Math.min(1, local + delta * ease(local * 10)));
}

function falloff(x: number, y: number, z: number, radius: HipSupportVolume) {
  // Tilt the blend across the thigh so that the rear surface can turn
  // behind the front instead of both collapsing onto the same crease.
  z -= radius.offsetZ ?? 0;
  y -= (radius.offsetY ?? 0) + z * (radius.slope ?? 0);
  const core = radius.core ?? 0.5;
  if (!(core >= 0 && core < 1)) return 0;
  const d = (x / radius.x) ** 2 + (y / radius.y) ** 2 + (z / radius.z) ** 2;
  return d < 1 ? ease((1 - Math.sqrt(d)) / (1 - core)) : 0;
}

interface Influence {
  hip: number;
  thigh: number;
  side: 0 | 1;
  base: number;
  rest: number;
  scale: number;
  extra: number;
  carry: number;
  hold: number;
  originalBone: number;
}

/** Per-mesh corrective applied after spring paint and before live edge sampling.
 * Rebind after a topology change. A full soft-tissue repaint supersedes the
 * previous weights, so the next update recaptures the uncorrected influences.
 */
export function createHipSupport(
  geometry: BufferGeometry,
  positions: Float32Array,
  zones: HipSupportZone[],
  bones: { hips: number; left: number; right: number; springSide?: (bone: number) => 0 | 1 | undefined },
) {
  const index = geometry.getAttribute('skinIndex') as BufferAttribute;
  const weights = geometry.getAttribute('skinWeight') as BufferAttribute;
  if (!index || !weights || !zones.length || bones.hips < 0 || bones.left < 0 || bones.right < 0) return;
  const entries: Influence[] = [];
  const values = weights.array;
  let version = -1;
  let left = 0,
    right = 0,
    leftMix = 0,
    rightMix = 0;
  let leftCarry = 0,
    rightCarry = 0;
  const hasCarry = zones.some((z) => (z.inwardHold ?? 0) > 0);
  let leftHeld = 0,
    rightHeld = 0;
  const hasHold = zones.some((z) => (z.spreadHold ?? 0) > 0);
  let indexVersion = -1;

  // A weights-only repaint can leave a borrowed zero slot behind. Never
  // overwrite a fresh index paint or a slot the host now uses.
  const releasePadding = () => {
    if (index.version !== indexVersion) return;
    let dirty = false;
    for (const e of entries) {
      if (e.originalBone !== bones.hips && values[e.hip] === 0 && index.array[e.hip] === bones.hips) {
        index.array[e.hip] = e.originalBone;
        dirty = true;
      }
    }
    if (dirty) {
      index.clearUpdateRanges();
      index.needsUpdate = true;
    }
  };

  const bind = () => {
    releasePadding();
    entries.length = 0;
    indexVersion = index.version;

    left = right = leftMix = rightMix = leftCarry = rightCarry = leftHeld = rightHeld = 0;
    version = weights.version;
    // Spring slots may be reparented on a repaint. Resolve their owners
    // once per bind, and only for volumes that opt into spring blending.
    const springs = new Map<number, 0 | 1 | undefined>();
    const includeSprings = bones.springSide && zones.some((z) => (z.springShare ?? 0) > 0);
    const sideOf = (bone: number) => {
      if (bone === bones.left) return 0;
      if (bone === bones.right) return 1;
      if (!includeSprings) return undefined;
      if (!springs.has(bone)) springs.set(bone, bones.springSide!(bone));
      return springs.get(bone);
    };
    for (let i = 0; i < weights.count; i++) {
      const start = 4 * i;
      let hip = -1,
        spare = -1;
      let leg = false;
      for (let j = start; j < start + 4; j++) {
        const bone = index.array[j]!;
        if (values[j] === 0 && spare < 0) spare = j;
        if (bone === bones.hips && (hip < 0 || values[j]! > values[hip]!)) hip = j;
        if (values[j]! > 0 && sideOf(bone) !== undefined) leg = true;
      }
      if (hip < 0) hip = spare;
      if (hip < 0 || !leg) continue;
      let base = 0,
        inward = 0,
        carried = 0,
        springCarried = 0,
        spring = 0,
        held = 0,
        springHeld = 0,
        springInward = 0;
      for (const { center, radiusMm, inwardRadiusMm, frontRadiusMm, springShare, spreadHold, bandsMm, inwardHold } of zones) {
        const x = (positions[3 * i]! - center.x) * 1000;
        const y = (positions[3 * i + 1]! - center.y) * 1000;
        const z = (positions[3 * i + 2]! - center.z) * 1000;
        const main = Math.max(falloff(x, y, z, radiusMm), frontRadiusMm ? falloff(x, y, z, frontRadiusMm) : 0);
        const local = adjustSupport(main, x, y, z, bandsMm);
        const extra = inwardRadiusMm ? falloff(x, y, z, inwardRadiusMm) : 0;
        const carry = inwardHold && inwardHold > 0 && inwardHold <= 1 ? local + Math.max(0, extra - local) * inwardHold : 0;
        carried = Math.max(carried, carry);
        const keep = spreadHold && spreadHold > 0 && spreadHold <= 1 ? local * spreadHold : 0;
        held = Math.max(held, keep);
        base = Math.max(base, local);
        inward = Math.max(inward, extra);
        // Keep the spring share local even when independent zones overlap.
        if (springShare && springShare > 0 && springShare <= 1) {
          springCarried = Math.max(springCarried, carry * springShare);
          springHeld = Math.max(springHeld, keep * springShare);
          spring = Math.max(spring, local * springShare);
          springInward = Math.max(springInward, extra * springShare);
        }
      }
      if (!base && !inward) continue;
      for (let j = start; j < start + 4; j++) {
        const bone = index.array[j]!;
        const side = sideOf(bone);
        if (side === undefined || !values[j]) continue;
        const direct = bone === bones.left || bone === bones.right;
        const scale = direct ? base : spring;
        const extra = Math.max(0, (direct ? inward : springInward) - scale);
        if (!scale && !extra) continue;
        entries.push({
          hip,
          thigh: j,
          side,
          base: values[hip]!,
          rest: values[j]!,
          scale,
          extra,
          carry: Math.max(0, (direct ? carried : springCarried) - scale),
          hold: direct ? held : springHeld,
          originalBone: index.array[hip]!,
        });
      }
    }
  };
  const write = (l: number, r: number, lm: number, rm: number, lh = 0, rh = 0, lc = 0, rc = 0) => {
    if (
      l === left &&
      r === right &&
      lm === leftMix &&
      rm === rightMix &&
      lh === leftHeld &&
      rh === rightHeld &&
      lc === leftCarry &&
      rc === rightCarry
    )
      return;
    leftCarry = lc;
    rightCarry = rc;
    leftHeld = lh;
    rightHeld = rh;
    leftMix = lm;
    rightMix = rm;
    left = l;
    right = r;
    if (!entries.length) return;
    // Adjacent entries can share a hip slot. Accumulate both sides from the
    // original weight in double precision, with no feedback from older poses.
    let reindex = false;
    let previous = -1,
      total = 0;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i]!;
      if (previous !== e.hip) {
        previous = e.hip;
        total = e.base;
      }
      const scale = e.scale + Math.max(e.extra * (e.side === 0 ? lm : rm), e.carry * (e.side === 0 ? lc : rc));
      // Only the opted-in footprint gets the slower release. Overlapping
      // volumes still transfer at most the original leg influence once.
      const normal = scale * (e.side === 0 ? l : r);
      const delta = e.rest * Math.max(normal, e.hold * (e.side === 0 ? lh : rh));
      values[e.thigh] = e.rest - delta;
      total += delta;
      if (entries[i + 1]?.hip === e.hip) continue;
      values[e.hip] = total;
      const bone = total > 0 ? bones.hips : e.originalBone;
      if (index.array[e.hip] !== bone) {
        index.array[e.hip] = bone;
        reindex = true;
      }
    }
    if (reindex) {
      index.clearUpdateRanges();
      index.needsUpdate = true;
      indexVersion = index.version;
    }
    // A soft-tissue repaint may already require a full upload this frame.
    weights.clearUpdateRanges();
    weights.needsUpdate = true;
    version = weights.version;
  };
  return {
    update(signals: Rig3DPoseSignals) {
      if (version !== weights.version) bind();
      write(
        hipSupportAmount(signals.hipFlexL, signals.hipAbductL),
        hipSupportAmount(signals.hipFlexR, signals.hipAbductR),
        inwardMix(signals.hipAbductL),
        inwardMix(signals.hipAbductR),
        hasHold ? hipSupportAmount(signals.hipFlexL, signals.hipAbductL, true) : 0,
        hasHold ? hipSupportAmount(signals.hipFlexR, signals.hipAbductR, true) : 0,
        hasCarry ? inwardMix(signals.hipAbductL, true) : 0,
        hasCarry ? inwardMix(signals.hipAbductR, true) : 0,
      );
    },
    dispose() {
      if (weights.version === version && index.version === indexVersion) write(0, 0, 0, 0);
      else releasePadding();
    },
  };
}
