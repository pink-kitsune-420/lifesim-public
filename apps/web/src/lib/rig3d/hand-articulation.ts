import { MathUtils, Quaternion, Vector3, type Bone } from 'three';
import type { DecodedHumanAsset } from './universal-human-data';
import type { FingerSpec } from './body-animation';

const digits = ['Index', 'Middle', 'Ring', 'Pinky'] as const;
const sides = ['l', 'r'] as const;
type Side = (typeof sides)[number];

/** Soften the rapid weight changes across the second knuckle on the welded
 * source. Preserve the sum, the influence of adjacent fingers and all four slots. */
export function blendFingerHinges({ meta, joints, bodyPos, bodySkinIdx, bodySkinW }: DecodedHumanAsset) {
  const at = (i: number) => new Vector3().fromArray(joints, i * 3);
  const point = new Vector3();
  for (const side of sides) {
    const lookup = (id: string) => meta.boneNames.indexOf(side + id);
    const middle = lookup('Middle1');
    const wrist = lookup('Hand');
    const arm = lookup('Forearm');
    if (wrist < 0 || middle < 0) continue;
    const halfWidth = at(middle).distanceTo(at(wrist)) * 0.154;
    if (arm >= 0 && halfWidth > 0) {
      // Smooth the narrow wrist transition along the bisector of the two links.
      // Retain a little of the source contour and never displace another bone.
      const origin = at(wrist);
      const out = at(lookup('Middle1')).sub(origin).normalize();
      const dir = out.add(origin.clone().sub(at(arm)).normalize()).normalize();
      const span = halfWidth * 2.72;

      for (let k = 0; k < bodySkinIdx.length; k += 4) {
        let a = -1,
          b = -1,
          free = -1;
        for (let i = k; i < k + 4; i++) {
          if (!bodySkinW[i]) {
            free = i;
            continue;
          }
          if (bodySkinIdx[i] === wrist) a = i;
          if (bodySkinIdx[i] === arm) b = i;
        }
        if (a < 0 && b < 0) continue;
        const h = point
          .fromArray(bodyPos, (k >> 2) * 3)
          .multiplyScalar(1 / meta.posQuant)
          .sub(origin)
          .dot(dir);
        if (h >= span || h <= -span) continue;
        const total = (a < 0 ? 0 : bodySkinW[a]!) + (b < 0 ? 0 : bodySkinW[b]!);
        if (a < 0 || b < 0) {
          if (free < 0) continue;
          if (a < 0) {
            a = free;
            bodySkinIdx[a] = wrist;
          } else {
            b = free;
            bodySkinIdx[b] = arm;
          }
        }
        const share = MathUtils.smoothstep(h, -span, span);
        bodySkinW[a] = Math.round(MathUtils.lerp(bodySkinW[a]!, total * share, 0.96));
        bodySkinW[b] = total - bodySkinW[a]!;
      }
    }
    for (const digit of digits) {
      const base = lookup(digit + '1'),
        end = lookup(digit + '2');
      if (base < 0 || end < 0 || !(halfWidth > 0)) continue;
      const p = at(end),
        axis = p.clone().sub(at(base)).normalize();
      for (let j = 0; j < bodySkinIdx.length; j += 4) {
        let a = -1,
          b = -1;
        for (let k = j; k < j + 4; k++) {
          if (!bodySkinW[k]) continue;
          if (bodySkinIdx[k] === base) a = k;
          if (bodySkinIdx[k] === end) b = k;
        }
        if (a < 0 || b < 0) continue;
        const total = bodySkinW[a]! + bodySkinW[b]!;
        if (total <= 127) continue;
        const t = point
          .fromArray(bodyPos, (j >> 2) * 3)
          .multiplyScalar(1 / meta.posQuant)
          .sub(p)
          .dot(axis);
        const joint = total * MathUtils.smoothstep(t, -halfWidth, halfWidth);
        bodySkinW[b] = Math.round(MathUtils.lerp(bodySkinW[b]!, joint, MathUtils.smoothstep(total, 127.5, 255)));
        bodySkinW[a] = total - bodySkinW[b]!;
      }
    }
  }
}

/** Build orthogonal axes from the fitted joints. Only the evaluator moves
 * pivots. Controllers supplied with external/restored bones read them as is. */
export function handFrame(side: Side, names: string[], rest: Vector3[], center = false) {
  const id = (name: string) => names.indexOf(side + name);
  const at = (name: string) => rest[id(name)]!;
  if (['Hand', 'Index1', 'Middle1', 'Pinky1', 'Thumb1', 'Thumb2'].some((k) => !at(k))) return;
  const forward = at('Middle1').clone().sub(at('Hand'));
  const length = forward.length();
  if (length < 1e-5) return;
  forward.normalize();
  const mirror = side === 'l' ? 1 : -1;
  const across = at('Pinky1').clone().sub(at('Index1')).normalize();
  const palm = across.clone().cross(forward).normalize().multiplyScalar(mirror);
  if (palm.lengthSq() < 0.9) return;
  across.crossVectors(forward, palm).multiplyScalar(mirror);
  // Rotation axes change sign under reflection. Offsets are ordinary vectors.
  const x = across.clone().multiplyScalar(mirror);
  const y = forward.clone().multiplyScalar(mirror);
  const z = palm.clone().multiplyScalar(mirror);
  const thumbBase = id('Thumb1'),
    thumbEnd = id('Thumb2');
  const chains = [];
  for (const name of digits) {
    const base = id(name + '1'),
      end = id(name + '2');
    if (base < 0 || end < 0) continue;
    const dir = rest[end]!.clone().sub(rest[base]!).normalize();
    const axis = dir.clone().cross(palm).normalize();
    if (center) {
      const inside = axis.clone().cross(dir);
      // Authored pivots lie on the dorsal edge. Move into the flexor pad so
      // linear blend skinning does not pull the web through the palm.
      rest[base]!.addScaledVector(inside, 0.145 * length);
      rest[end]!.addScaledVector(inside, 0.063 * length);
    }
    chains.push({
      base,
      end,
      key: name.toLowerCase() as Exclude<keyof FingerSpec, 'thumb'>,
      fan: Math.atan2(dir.dot(across), dir.dot(forward)),
      first: axis.clone().lerp(x, 0.45).normalize(),
      second: axis.lerp(x, 0.25).normalize(),
    });
  }
  if (center) {
    rest[thumbBase]!.addScaledVector(across, length * 0.036)
      .addScaledVector(forward, -length * 0.054)
      .addScaledVector(palm, length * 0.145);
    rest[thumbEnd]!.addScaledVector(across, -length * 0.018)
      .addScaledVector(forward, length * 0.054)
      .addScaledVector(palm, length * 0.09);
  }
  return { thumbBase, thumbEnd, x, y, z, chains };
}

export type HandFrame = NonNullable<ReturnType<typeof handFrame>>;

export function fitHands(names: string[], joints: Float32Array) {
  const rest = names.map((_, i) => new Vector3().fromArray(joints, 3 * i));
  const l = handFrame('l', names, rest, true);
  const r = handFrame('r', names, rest, true);
  rest.forEach((v, i) => v.toArray(joints, i * 3));
  return { l, r };
}

export function fingerMotion(bones: Bone[], hand: ReturnType<typeof handFrame>) {
  if (!hand) return;
  const { chains, x, y, z, thumbBase, thumbEnd } = hand;
  const spread = new Quaternion();
  const axis = new Vector3();
  const turn = (bone: number, u: number, v: number, w: number) => {
    axis.copy(x).multiplyScalar(u).addScaledVector(y, v).addScaledVector(z, w);
    const t = axis.length();
    bones[bone]!.quaternion.setFromAxisAngle(axis.normalize(), t);
  };
  let state: FingerSpec | undefined,
    pinch = 0,
    ease = 0;
  const passage = (amount: number) => MathUtils.smoothstep(amount, 0.32, 0.58) * (1 - MathUtils.smoothstep(amount, 0.72, 0.97));
  const keys = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;
  return (spec: FingerSpec, contact: boolean, alpha: number, load?: number, resting = 0, palmContact: boolean | number = false) => {
    const wrap = load ?? 0;
    // Filter degrees of freedom before constructing the opposition arc.
    // A direct slerp between extended and opposed thumbs cuts through the index.
    if (!state || alpha >= 1) {
      state = spec;
      ease = resting;
      pinch = Number(contact);
    } else {
      for (const key of keys) for (let k = 0; k < 3; k++) state[key][k] = MathUtils.lerp(state[key][k]!, spec[key][k]!, alpha);
      ease = MathUtils.lerp(ease, resting, alpha);
      pinch = MathUtils.lerp(pinch, Number(contact), alpha);
    }
    for (const chain of chains) {
      const [c1, c2, sp] = state[chain.key];
      // The bind mesh has a wide fan. Let a relaxed finger return most
      // of that angle towards the middle of its own palm.
      const fold = MathUtils.clamp(chain.fan * 0.79, -0.097, 0.4);
      spread.setFromAxisAngle(z, sp * 0.24 * (1 - 0.96 * c1 * c1) + fold * ease);
      // Keep a little more clearance around a band. An unloaded fist closes
      // further but must stop before the combined distal link enters the palm.
      const isIndex = chain.key === 'index',
        little = chain.key === 'pinky';
      const baseFlex =
        load === undefined
          ? Math.min(c1 * (1.38 + 0.076 * MathUtils.smoothstep(c1, 0.7, 0.95)), 1.367)
          : c1 * MathUtils.lerp(1.38 - 0.037 * MathUtils.smoothstep(c1, 0.78, 1), 1.31, wrap);
      const gain = isIndex ? MathUtils.lerp(0.095, 0.242, wrap) : MathUtils.lerp(0.22, 0.27, wrap);
      const endFlex =
        load === undefined
          ? Math.min(c2 * (1.48 + (isIndex ? 0.195 : 0.29) * MathUtils.smoothstep(c2, 0.72, 0.935)), isIndex ? 1.59 : little ? 1.78 : 1.73)
          : c2 * (1.48 + gain * MathUtils.smoothstep(c2, 0.72, 0.97));
      bones[chain.base]!.quaternion.setFromAxisAngle(chain.first, baseFlex).premultiply(spread);
      bones[chain.end]!.quaternion.setFromAxisAngle(chain.second, endFlex);
    }
    const [c, d, s] = state.thumb;
    const a = Math.min(1, c / 0.68),
      b = Math.min(1, d / 0.72) ** 3;
    const flex = (state.index[0] + state.index[1]) * 0.5;
    const fist = load === undefined ? MathUtils.smoothstep(flex, 0.82, 0.96) * b : 0;
    const close = pinch * pinch * (1 - MathUtils.smoothstep(Math.abs(flex - 0.57), 0, 0.12));

    // Pass above a partly curled index. A deliberate pinch closes the
    // thumb to the pad, while a thin object passes underneath it.
    const bridge = Math.max(passage(flex), 0.55 * passage((state.middle[0] + state.middle[1]) * 0.5));
    const oppose = (free: number, pad: number, band: number) => MathUtils.lerp(MathUtils.lerp(free, pad, close), band, wrap);
    turn(
      thumbBase,
      oppose(0.55 * a - 0.116 * fist, 0.126, -0.255),
      oppose(0.22 * a, 0.4, 0.54),
      oppose(0.215 * a - 0.17 * s * (1 - 0.89 * a) + 0.38 * bridge * a - 0.02 * fist, 0.075, 0.88),
    );
    turn(thumbEnd, oppose(-0.22 * b, 0.05, 0.25), oppose(0.85 * b * (1 - 0.44 * bridge), 0.23, 0.768), oppose(-0.88 * b, -0.36, -0.91));
    // Share adduction between the saddle and the tip. A single large
    // rotation can fold the web at the base, even on an open fist.
    if (palmContact) {
      // Extend the thumb outside the contact patch between the two palms.
      bones[thumbBase]!.quaternion.premultiply(spread.setFromAxisAngle(x, -0.42 * Number(palmContact)));
      bones[thumbEnd]!.quaternion.premultiply(spread.setFromAxisAngle(x, -0.22 * Number(palmContact)));
    }
    if (ease > 1e-5) {
      const root = bones[thumbBase]!;
      root.quaternion.premultiply(spread.setFromAxisAngle(z, -0.171 * ease));
      root.quaternion.premultiply(spread.setFromAxisAngle(x, -0.09 * ease));
      bones[thumbEnd]!.quaternion.premultiply(spread.setFromAxisAngle(z, -0.18 * ease));
      bones[thumbEnd]!.quaternion.premultiply(spread.setFromAxisAngle(x, 0.12 * ease));
    }
  };
}

// Height and build scale different world axes. For a diagonal hand at
// bind, that turns a circular finger pad into an ellipse and skews its
// hinge. Preserve the measured wrist-to-knuckle length in every direction.
// Blend into the forearm with exactly the existing wrist weights.
function handRegions({ meta, bodySkinW, bodySkinIdx }: DecodedHumanAsset) {
  return sides.flatMap((side) => {
    const wrist = meta.boneNames.indexOf(side + 'Hand');
    const middle = meta.boneNames.indexOf(side + 'Middle1');
    if (wrist < 0 || middle < 0) return [];
    const local = new Uint8Array(meta.boneNames.length);
    const joints: number[] = [];
    local[wrist] = 1;
    // Parents precede children in the universal bind skeleton.
    for (let j = wrist + 1; j < local.length; j++) {
      if (!local[meta.parentIndices[j]!]) continue;
      local[j] = 1;
      joints.push(j * 3);
    }
    const vertices: number[] = [];
    for (let off = 0; off < bodySkinIdx.length; off += 4) {
      let sum = 0;
      for (let j = off; j < off + 4; j++) if (local[bodySkinIdx[j]!]) sum += bodySkinW[j]!;
      if (sum) vertices.push((off / 4) * 3, sum / 255);
    }
    return [{ origin: wrist * 3, reference: middle * 3, joints, vertices }];
  });
}
const handCache = new WeakMap<DecodedHumanAsset, ReturnType<typeof handRegions>>();
export function preserveHandShape(asset: DecodedHumanAsset, body: Float32Array, rest: Float32Array, width: number, height: number) {
  if (width === height) return;
  let regions = handCache.get(asset);
  if (!regions) {
    regions = handRegions(asset);
    handCache.set(asset, regions);
  }
  for (const { origin, reference, joints, vertices } of regions) {
    const x = rest[reference]! - rest[origin]!,
      y = rest[reference + 1]! - rest[origin + 1]!,
      z = rest[reference + 2]! - rest[origin + 2]!;
    const length = Math.hypot(x / width, y / height, z / width);
    if (length < 1e-5) continue;
    const scale = Math.hypot(x, y, z) / length;
    const horizontal = scale / width - 1,
      vertical = scale / height - 1;
    const fit = (values: Float32Array, i: number, weight: number) => {
      values[i]! += (values[i]! - rest[origin]!) * horizontal * weight;
      values[i + 1]! += (values[i + 1]! - rest[origin + 1]!) * vertical * weight;
      values[i + 2]! += (values[i + 2]! - rest[origin + 2]!) * horizontal * weight;
    };
    for (const i of joints) fit(rest, i, 1);
    if (body.length > 0) for (let j = 0; j < vertices.length; j += 2) fit(body, vertices[j]!, vertices[j + 1]!);
  }
}
