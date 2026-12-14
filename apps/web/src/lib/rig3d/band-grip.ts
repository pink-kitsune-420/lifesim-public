import {
  MathUtils,
  Matrix4,
  Quaternion,
  type BufferAttribute,
  type InterleavedBufferAttribute,
  type Mesh,
  type SkinnedMesh,
  Vector3 as V,
} from 'three';
import type { GarmentHand } from '@lifesim/bundled';
import { fingerMotion, type HandFrame } from './hand-articulation';
import { resolveHandFingerSpec } from './body-animation';

const digits = ['index', 'middle', 'ring', 'pinky'] as const;

/** Fit the centre of the rectangular band to a closing hand. Read the
 * sleeve-adjusted corners in wrist space so changes to the shoulder, room
 * transform, handedness and hand length enter the same calculation. */
export function createBandGrip(
  skin: SkinnedMesh,
  hand: GarmentHand,
  sections: number,
  palmFraction: number,
  axes?: HandFrame,
  front = 0,
  guideLimit = 0,
) {
  if (!axes || sections < 5 || sections % 2 === 0) return;
  const bones = skin.skeleton.bones;
  const motion = fingerMotion(bones, axes);
  const side = hand === 'left' ? 'l' : 'r';
  const find = (name: string) => bones.find((b) => b.name === side + name);
  const wrist = find('Hand'),
    middle = find('Middle1'),
    pinky = find('Pinky1'),
    index = find('Index1');
  if (!motion || !wrist || !middle || !pinky || !index) return;
  const mirror = hand === 'left' ? 1 : -1;
  const forward = middle.position.clone();
  const length = forward.length();
  forward.normalize();
  const normal = pinky.position.clone().sub(index.position).cross(forward).normalize().multiplyScalar(mirror);
  if (length < 1e-5 || normal.lengthSq() < 0.9) return;
  const across = forward.clone().cross(normal).multiplyScalar(mirror);
  const origin = forward.clone().multiplyScalar(length * palmFraction);
  const mid = Math.floor(sections / 2),
    step = Math.PI / (sections - 1);
  const local = new Matrix4(),
    toBand = new Matrix4(),
    a = new V(),
    b = new V(),
    centre = new V(),
    corner = new V(),
    base = new V();
  const relaxed = resolveHandFingerSpec('relaxed'),
    target = resolveHandFingerSpec('fist'),
    pose = resolveHandFingerSpec('relaxed');
  const keys = ['thumb', ...digits] as const;
  const rotation = new Quaternion();
  const bridge = mid >= 5 ? createBridge(mid) : undefined;
  const stations = Array.from({ length: sections }, (_, i) => ({
    placed: new V(),
    weight: 0,
    support: 0,
    pressure: 0,
    sine: Math.sin((i - mid) * step),
    angle: Math.abs(i - mid) * step,
  }));

  return (mesh: Mesh, start: number, weight: number, guide = 0, withdrawal = 0, transfer = 0) => {
    const p = mesh.geometry.getAttribute('position');
    mesh.updateWorldMatrix(true, false);
    wrist.updateWorldMatrix(true, false);
    local.copy(wrist.matrixWorld).invert().multiply(mesh.matrixWorld);
    toBand.copy(local).invert();
    const at = (out: V, i: number, k = 0) => out.fromBufferAttribute(p, start + i * 4 + k).applyMatrix4(local);
    const midpoint = (i: number, out: V) => at(out, i).lerp(at(corner, i, 2), 0.5);
    const span = midpoint(0, a).distanceTo(midpoint(sections - 1, b)) * 0.5;
    // A wrist entering the loop sweeps the webbing over the heel of the
    // hand and the root of the thumb. Work in palm lengths, on the same
    // fitted rings that the sleeve has just moved. The hand stays on its
    // authored reach. The wrist frame mirrors with the selected side.
    let guided = false;
    if (guide > 0 && guideLimit > 0) {
      for (let i = 1; i < sections - 1; i++) {
        const q = midpoint(i, a);
        const x = q.dot(across) / length,
          y = q.dot(forward) / length,
          z = q.dot(normal) / length;
        const outside = Math.max(Math.abs(x + 0.045) - 0.49, -0.22 - y, y - 1, 0);
        const contact = (1 - MathUtils.smoothstep(outside, 0, 0.62)) * MathUtils.smoothstep(z, -0.91, -0.37);
        const heel = 1 - MathUtils.smoothstep(y, 0.04, 0.88);
        const thumb = (1 - MathUtils.smoothstep(x, -0.44, -0.12)) * MathUtils.smoothstep(y, 0.03, 0.43);
        const clearance = 0.33 + 0.3 * heel + 0.14 * thumb;
        stations[i]!.pressure = length * guide * contact * MathUtils.clamp(clearance - z, 0, 0.65);
      }
      // Ease out at the hardware. Opposite corners define each centre so
      // rolling the rectangular section does not move its support point.
      let before = 0,
        after = 0,
        prev = 0;
      midpoint(0, centre);
      for (let i = 1; i < sections; i++) {
        const s = stations[i]!;
        const edge = Math.min(i, sections - 1 - i) / mid;
        const load = i < sections - 1 ? (stations[i - 1]!.pressure + 2 * s.pressure + stations[i + 1]!.pressure) * 0.25 : 0;
        s.support = load * MathUtils.smoothstep(edge, 0.21, 0.44);
        midpoint(i, s.placed);
        a.subVectors(s.placed, centre);
        before += a.length();
        after += a.addScaledVector(normal, s.support - prev).length();
        prev = s.support;
        centre.copy(s.placed);
      }
      // Arc length is convex in the displacements. Scale the whole field
      // together to keep the extra travel inside the remaining allowance.
      const fraction = after > guideLimit && after > before ? MathUtils.clamp((guideLimit - before) / (after - before), 0, 1) : 1;
      for (let i = 2; i < sections - 2; i++) {
        const offset = fraction * stations[i]!.support;
        if (!offset) continue;
        for (let k = 0; k < 4; k++) {
          at(corner, i, k).addScaledVector(normal, offset).applyMatrix4(toBand);
          p.setXYZ(start + 4 * i + k, corner.x, corner.y, corner.z);
        }
        guided = true;
      }
    }
    const split = at(a, mid, 1).sub(at(b, mid));
    const halfWidth = Math.min(0.5 * split.length(), 0.118 * length);
    const alignment = split.normalize().dot(forward);
    const halfDepth = Math.min(0.5 * at(a, mid, 3).distanceTo(at(b, mid)), 0.027 * length);
    const direction =
      Math.sign(
        midpoint(mid + 1, a)
          .sub(midpoint(mid - 1, b))
          .dot(across),
      ) || mirror;
    // Start rolling only within reach. Either broad face of the band
    // can sit against the palm. Keep the section winding intact.
    // The front of the loop can be at the fingers long before the
    // middle reaches the palm. Use the same offset as the wrist solve.
    const scale = Math.max(front, 1 - MathUtils.smoothstep(length, 0.084, 0.099));
    const contact =
      1 -
      MathUtils.smoothstep(
        midpoint(mid, a).distanceTo(origin),
        0.018 + 0.026 * scale + front * span * 0.68,
        0.042 + 0.028 * scale + front * span * 0.7,
      );
    // Once the case reaches its support, let the fingers straighten
    // before the loop collapses. Follow the same path on pickup.
    const hold = MathUtils.smoothstep(withdrawal, 0.6, 0.645) * (1 - MathUtils.smoothstep(withdrawal, 0.775, 0.85));
    // Keep the palm engaged as support passes from the shoulder to the hand.
    // During that turn the free loop can be farther away than the contact radius.
    const bend = Math.max(hold, transfer, contact * MathUtils.smoothstep(weight, 0.15, 0.78));
    const lift = 0.78 * MathUtils.smoothstep(withdrawal, 0.682, 0.74) + 0.049 * MathUtils.smoothstep(withdrawal, 0.634, 0.668);
    const slip = 1.28 * MathUtils.smoothstep(withdrawal, 0.694, 0.81);
    const orientation = alignment < 0 ? -1 : 1;
    // Spread a quarter turn over multiple sections. A short, wide
    // handle can otherwise invert the two triangles on a narrow edge.

    const inner = Math.min(0.57, (0.54 * length) / Math.max(0.001, span));
    const twistRange = Math.max(step, Math.min(Math.PI * 0.45 - inner, Math.PI * 0.325));
    let changed = guided;
    for (let i = 2; i < sections - 2; i++) {
      const station = stations[i]!;
      const t = bend * (1 - MathUtils.smoothstep((station.angle * span) / length, 0.55, 1.29));

      const blend = MathUtils.clamp((station.angle - inner) / twistRange, 0, 1);
      const r = bend * (1 - MathUtils.lerp(blend, MathUtils.smoothstep(blend, 0, 1), 0.2));
      station.weight = r;
      if (!t && !r) continue;
      // Parameterise along the original arc. Projecting each twisted ring
      // separately on the palm can reverse their order. Roll over the heel
      // of the thumb and narrow the section to fit the channel under the pads.
      const x = direction * span * station.sine;
      const f = x / length;
      const height =
        length *
        (0.026 +
          lift -
          front * 0.055 * MathUtils.smoothstep(-f, 0.362, 0.443) +
          0.095 * MathUtils.smoothstep(Math.abs(f), 0, 0.146) +
          0.143 * MathUtils.smoothstep(-f, 0.295, 0.433));
      const dy = length * (slip - 0.162 * f - 0.062 * MathUtils.smoothstep(Math.abs(f), 0, 0.22));
      centre.copy(origin).addScaledVector(across, x).addScaledVector(forward, dy).addScaledVector(normal, height);
      const old = midpoint(i, a);
      const midpt = b.copy(old).lerp(centre, t);
      for (let k = 0; k < 4; k++) {
        corner
          .copy(centre)
          .addScaledVector(forward, (k === 0 || k === 3 ? -halfWidth : halfWidth) * orientation)
          .addScaledVector(normal, (k < 2 ? -halfDepth : halfDepth) * orientation);
        at(base, i, k)
          .sub(old)
          .lerp(corner.sub(centre), r)
          .multiplyScalar(1 - 1.34 * r * (1 - r))
          .add(midpt)
          .applyMatrix4(toBand);
        p.setXYZ(start + 4 * i + k, base.x, base.y, base.z);
      }
      changed = true;
    }
    // Where the loop bends back toward the buckles, a section
    // can lie almost flat along its path. Ease it back towards
    // perpendicular without moving the centre or the palm patch.
    if (changed) {
      for (let i = 0; i < sections; i++) midpoint(i, stations[i]!.placed);
      for (let i = 2; i < sections - 2; i++) {
        const here = stations[i]!;
        if (here.weight <= 0 || here.weight >= 0.9999) continue;
        const tangent = centre.subVectors(stations[i + 1]!.placed, stations[i - 1]!.placed).normalize();
        const axis = at(a, i, 1)
          .sub(at(base, i))
          .cross(at(b, i, 3).sub(base))
          .normalize();
        // At a tight turn the near section can be much shorter than
        // the far one. Include the more oblique segment in the target.
        const approach = b.subVectors(here.placed, stations[i - 1]!.placed).normalize();
        const departure = base.subVectors(stations[i + 1]!.placed, here.placed).normalize();
        const closer = axis.dot(approach) < axis.dot(departure) ? approach : departure;
        const sharp = 1 - MathUtils.smoothstep(axis.dot(closer), 0, 0.32);
        tangent.lerp(closer, 0.23 * sharp).normalize();
        const facing = axis.dot(tangent);
        if (facing >= 0.48 || axis.lengthSq() < 0.99 || tangent.lengthSq() < 0.99) continue;
        rotation.setFromUnitVectors(axis, tangent);
        const force = Math.min(0.75, (0.48 - facing) * 0.75);
        for (let k = 0; k < 4; k++) {
          at(corner, i, k).sub(here.placed);
          corner.lerp(a.copy(corner).applyQuaternion(rotation), force).add(here.placed).applyMatrix4(toBand);
          p.setXYZ(start + 4 * i + k, corner.x, corner.y, corner.z);
        }
      }
    }
    if (changed && bridge && span > 1e-5 && bend > 0.35) {
      // The buckle pivots past the heel of the hand while the load
      // transfers to the palm. Carry the existing curve through that turn.
      const fit = Math.max(front, 0.42 * transfer, MathUtils.smoothstep(withdrawal, 0.608, 0.724)) * MathUtils.smoothstep(bend, 0.35, 0.94);
      if (fit > 0) {
        const cut = MathUtils.clamp(Math.round(mid - 1 - Math.min(0.64, (0.49 * length) / span) / step), 3, mid - 2);
        bridge(at, p, toBand, start, 1, 1, cut, fit);
        bridge(at, p, toBand, start, sections - 2, -1, cut, fit);
      }
    }
    // Use the same bounded finger chains as authored gestures. The thumb
    // crosses over the band only as the bridge seats in the hand.
    // Start opposition while reaching round the webbing. Waiting for the
    // bridge to seat can put most of the thumb turn into a single frame.
    const oppose = 0.9 * MathUtils.smoothstep(weight, 0, 1) * MathUtils.smoothstep(guide, 0, 0.12);
    const wrap = Math.max(oppose, bend) * weight;
    for (const key of digits) target[key][0] = target[key][1] = 0.968 + 0.032 * wrap;

    for (const key of keys) for (let i = 0; i < 3; i++) pose[key][i] = MathUtils.lerp(relaxed[key][i]!, target[key][i]!, weight);
    // Restore the same unloaded thumb opposition and finger fan used by the body controller.
    motion(pose, false, 1, wrap, 1 - MathUtils.smoothstep(weight, 0, 0.55));
    // Lift the opposing thumb out of the channel, then let it spread
    // while the fingertips slide free. These are mirrored hand axes.
    const pass = MathUtils.smoothstep(withdrawal, 0.632, 0.688) * (1 - MathUtils.smoothstep(withdrawal, 0.73, 0.816));
    if (pass > 0) {
      const thumb = bones[axes.thumbBase]!;
      thumb.quaternion.premultiply(rotation.setFromAxisAngle(axes.x, 0.38 * pass));
      thumb.quaternion.premultiply(rotation.setFromAxisAngle(axes.z, 0.16 * pass));
    }
    wrist.updateMatrixWorld(true);
    return changed;
  };
}

// Carry the band frame from a buckle to the first ring supported
// by the palm. A front grip can turn the intervening strip back
// onto itself if its corners are interpolated independently.
function createBridge(count: number) {
  const from = new V(),
    to = new V(),
    p1 = new V(),
    p2 = new V(),
    outgoing = new V(),
    last = new V(),
    target = new V(),
    axis = new V(),
    dx = new V(),
    dy = new V(),
    tmp = new V(),
    corner = new V(),
    base = new V(),
    edge = new V();
  const rotation = new Quaternion();
  const path = Array.from({ length: count }, () => ({ tangent: new V(), width: new V(), point: new V() }));
  type Read = (out: V, i: number, k?: number) => V;
  function frame(at: Read, i: number, normal: V, width: V, centre: V, size: V) {
    at(base, i);
    at(width, i, 1).sub(base);
    at(edge, i, 3).sub(base);
    size.set(width.length() / 2, edge.length() / 2, 0);
    normal.crossVectors(width, edge).normalize();
    width.normalize();
    at(centre, i, 2).lerp(base, 0.5);
  }
  const buckleSize = new V(),
    palmSize = new V();
  return (
    at: Read,
    positions: BufferAttribute | InterleavedBufferAttribute,
    toBand: Matrix4,
    start: number,
    end: number,
    sign: number,
    cut: number,
    fit: number,
  ) => {
    frame(at, end, last, outgoing, from, buckleSize);
    frame(at, end + sign * cut, axis, target, to, palmSize);
    const arc = from.distanceTo(to);
    if (last.lengthSq() < 0.99 || axis.lengthSq() < 0.99 || arc < 1e-6) return;
    // Cubic endpoints keep both existing frames in place.
    p1.copy(from).addScaledVector(last, sign * 0.59 * arc);
    p2.copy(to).addScaledVector(axis, -sign * 0.49 * arc);
    for (let i = 1; i <= cut; i++) {
      const s = i / cut,
        t = 1 - s;
      const { point, tangent, width } = path[i]!;
      point
        .copy(from)
        .multiplyScalar(t * t * t)
        .addScaledVector(p1, 3 * t * t * s)
        .addScaledVector(p2, 3 * t * s * s)
        .addScaledVector(to, s * s * s);
      tangent
        .subVectors(p1, from)
        .multiplyScalar(t * t)
        .addScaledVector(tmp.subVectors(p2, p1), 2 * t * s)
        .addScaledVector(tmp.subVectors(to, p2), s * s)
        .normalize()
        .multiplyScalar(sign);
      if (tangent.lengthSq() < 0.99) return;
      rotation.setFromUnitVectors(last, tangent);
      outgoing.applyQuaternion(rotation).projectOnPlane(tangent).normalize();
      width.copy(outgoing);
      last.copy(tangent);
    }
    // Parallel transport keeps consecutive edges in order. Distribute
    // the remaining twist instead of snapping to the palm at the end.
    const angle = Math.atan2(axis.dot(tmp.crossVectors(outgoing, target)), outgoing.dot(target));
    for (let i = 1; i < cut; i++) {
      const u = i / cut,
        ring = end + i * sign;
      const { width, tangent, point } = path[i]!;
      dx.copy(width).applyAxisAngle(tangent, angle * u);
      dy.crossVectors(tangent, dx);
      const taper = 1 - 0.36 * Math.sin(Math.PI * u);
      dx.multiplyScalar(taper * MathUtils.lerp(buckleSize.x, palmSize.x, u));
      dy.multiplyScalar(taper * MathUtils.lerp(buckleSize.y, palmSize.y, u));
      for (let k = 0; k < 4; k++) {
        tmp
          .copy(point)
          .addScaledVector(dx, k === 1 || k === 2 ? 1 : -1)
          .addScaledVector(dy, k >= 2 ? 1 : -1);
        at(corner, ring, k).lerp(tmp, fit).applyMatrix4(toBand);
        positions.setXYZ(start + ring * 4 + k, corner.x, corner.y, corner.z);
      }
    }
  };
}
