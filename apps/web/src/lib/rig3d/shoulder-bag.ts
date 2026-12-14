import type { HandFrame } from './hand-articulation';
import * as T from 'three';
import { createBandGrip } from './band-grip';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { samplePlacement, sampleShoulderBag, type ShoulderBagProfile } from '@lifesim/bundled';
import { createStrapContact, strapLengthLimit, strapSteps, halfBand } from './strap-contact';
import { createBagReach, palmFraction } from './bag-reach';
import { createGarmentHandling } from './garment-handling';

// One indexed surface for the complete bag, including hardware and the
// flexible loop. The room clearance sweep sees the same vertices as the eye.
export function bagMesh(profile: ShoulderBagProfile) {
  const { width: w, height: h, strap, cut } = profile;
  const pos: number[] = [],
    colors: number[] = [],
    index: number[] = [];
  const fabric = new T.Color(profile.color),
    trim = new T.Color(profile.trim),
    brass = new T.Color('#f4bd63'),
    shade = fabric.clone().multiplyScalar(0.63);
  function box(x: number, y: number, z: number, width: number, height: number, depth: number, c: T.Color) {
    const g = new RoundedBoxGeometry(width, height, depth, 2, Math.min(0.019, height * 0.4, depth * 0.4));
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      index.push(pos.length / 3);
      pos.push(x + p.getX(i), y + p.getY(i), z + p.getZ(i));
      colors.push(c.r, c.g, c.b);
    }
    g.dispose();
  }
  // Let the binding own the floor and rim. Coplanar faces on the
  // main panel otherwise shimmer as the case swings into view.
  box(0, h * 0.5, 0, w, h - 0.004, 0.107, fabric);
  box(0, 0.021, 0, w + 0.002, 0.042, 0.11, trim);
  box(0, h - 0.013, 0, w + 0.003, 0.026, 0.112, trim);
  for (const side of [-1, 1]) {
    if (cut === 'flap') {
      box(0, h * 0.7, side * 0.055, w * 0.96, h * 0.54, 0.022, shade);
      box(0, h * 0.72, side * 0.062, w * 0.96, h * 0.53, 0.018, fabric);
      for (const x of [-w * 0.3, w * 0.3]) {
        box(x, h * 0.49, side * 0.073, 0.023, 0.089, 0.01, trim);
        box(x, h * 0.43, side * 0.08, 0.029, 0.019, 0.008, brass);
      }
    } else {
      box(0, h * 0.42, side * 0.054, w * 0.57, h * 0.47, 0.011, shade);
      box(0, h * 0.4, side * 0.06, w * 0.56, h * 0.45, 0.01, fabric);
      for (const x of [-w * 0.32, w * 0.32]) box(x, h * 0.54, side * 0.055, 0.019, h * 0.88, 0.008, trim);
      box(0, h * 0.52, side * 0.067, 0.052, 0.026, 0.006, trim);
      box(0, h * 0.52, side * 0.071, 0.028, 0.006, 0.003, brass);
    }
    box(side * w * 0.44, h - 0.011, 0, 0.032, 0.033, 0.038, brass);
  }
  const offset = pos.length / 3,
    steps = strapSteps;
  for (let i = 0; i <= steps; i++) {
    for (let k = 0; k < 4; k++) {
      const n = offset + 4 * i + k,
        next = offset + 4 * i + ((k + 1) % 4);
      pos.push(0, 0, 0);
      colors.push(trim.r, trim.g, trim.b);
      if (i < steps) index.push(n, next, n + 4, next, next + 4, n + 4);
    }
  }
  const geo = new T.BufferGeometry();
  const vertices = new T.Float32BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position', vertices);
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(index);
  const mesh = new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.83, side: T.DoubleSide }));
  const rest = new Float32Array((steps + 1) * 12);
  // Only the loop can flex. Calculate normals on its subarray without
  // repeatedly visiting every triangle in the case and hardware.
  geo.computeVertexNormals();
  const normal = geo.getAttribute('normal') as T.BufferAttribute;
  normal.setUsage(T.DynamicDrawUsage);
  const loop = new T.BufferGeometry();
  loop.setAttribute('position', new T.BufferAttribute(vertices.array.subarray(offset * 3), 3));
  loop.setAttribute('normal', new T.BufferAttribute(normal.array.subarray(offset * 3), 3));
  loop.setIndex(index.slice(-steps * 24).map((i) => i - offset));
  const fixed = new T.Box3().setFromBufferAttribute(vertices);
  geo.boundingBox = new T.Box3();
  geo.boundingSphere = new T.Sphere();
  function write(shifts?: T.Vector3[]) {
    let changed = false;
    for (let i = 0; i <= steps; i++) {
      const delta = shifts?.[i];
      for (let k = 0; k < 4; k++) {
        const j = 12 * i + 3 * k,
          n = offset + 4 * i + k;
        const x = Math.fround(rest[j]! + (delta?.x ?? 0)),
          y = Math.fround(rest[j + 1]! + (delta?.y ?? 0)),
          z = rest[j + 2]!;
        if (vertices.getX(n) === x && vertices.getY(n) === y && vertices.getZ(n) === z) continue;
        vertices.setXYZ(n, x, y, z);
        changed = true;
      }
    }
    if (changed) refresh();
  }
  // The two wide faces and two thin edges share the same vertices.
  // Give both adjoining surfaces a vote at each corner. An area-weighted
  // average can point through the thin edge when the loop turns.
  const tangent = new T.Vector3(),
    u = new T.Vector3(),
    v = new T.Vector3(),
    other = new T.Vector3(),
    corner = new T.Vector3();
  function frameNormals() {
    for (let i = 0; i <= steps; i++) {
      const base = offset + 4 * i;
      for (let k = 0; k < 4; k++) {
        const j = base + k;
        corner.fromBufferAttribute(vertices, j);
        tangent.fromBufferAttribute(vertices, i === steps ? j : j + 4).sub(other.fromBufferAttribute(vertices, i === 0 ? j : j - 4));
        u.fromBufferAttribute(vertices, base + ((k + 1) % 4))
          .sub(corner)
          .cross(tangent)
          .normalize();
        v.fromBufferAttribute(vertices, base + ((k + 3) % 4))
          .sub(corner)
          .cross(tangent)
          .normalize();
        u.sub(v).normalize();
        normal.setXYZ(j, u.x, u.y, u.z);
      }
    }
  }
  function refresh() {
    frameNormals();
    loop.computeBoundingBox();
    geo.boundingBox!.copy(fixed).union(loop.boundingBox!);
    geo.boundingBox!.getBoundingSphere(geo.boundingSphere!);
    for (const attribute of [vertices, normal]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(offset * 3, rest.length);
      attribute.needsUpdate = true;
    }
  }
  let priorRise = -1,
    priorOffset = 0;
  // Keep a broad, nearly flat shoulder bridge. Only the strap changes
  // shape when the bag settles onto a support.
  function shape(rise: number, inset: number, defer = false) {
    if (priorRise === rise && priorOffset === inset) return;
    priorRise = rise;
    priorOffset = inset;
    for (let i = 0; i <= steps; i++) {
      const angle = (Math.PI * i) / steps,
        s = Math.sin(angle),
        c = Math.cos(angle);
      const arc = 1 - Math.pow(1 - s, 2);
      const bend = T.MathUtils.smoothstep(arc, 0.32, 1);
      for (let k = 0; k < 4; k++) {
        const rim = k < 2 ? -0.0035 : 0.0035;
        const z = (k === 0 || k === 3 ? -halfBand : halfBand) - inset * bend;
        const j = 12 * i + 3 * k;
        rest[j] = (w * 0.44 + rim) * c;
        rest[j + 1] = h - 0.008 + (rise + 0.008) * arc + rim * s;
        rest[j + 2] = z;
      }
    }
    if (!defer) write();
  }
  shape(strap, 0);
  return { mesh, shape, rest, write, refresh };
}

// Fit the loop to the actual shell at bind time. Store the seat in chest
// space so moving the elbow cannot pull the shoulder anchor out of place.
export function shoulderSeat(rest: T.Vector3[], profile: ShoulderBagProfile, shell?: T.Mesh) {
  const sign = profile.hand === 'left' ? 1 : -1;
  const shoulder = rest[sign === 1 ? 6 : 10]!,
    chest = rest[2]!;
  const x = Math.abs(shoulder.x) * 0.88;
  let top = shoulder.y + 0.042;
  const p = shell?.geometry.getAttribute('position');
  if (p)
    for (let i = 0; i < p.count; i++) {
      const dx = Math.abs(sign * p.getX(i) - x);
      const dz = Math.abs(p.getZ(i) - shoulder.z);
      if (dx > 0.06 || dz > 0.13) continue;
      // Support the band on the shoulder under its footprint. Taper
      // smoothly towards the collar so a lapel entering the search
      // area cannot lift the entire loop in one step.
      const across = Math.max(0, dx - 0.018),
        along = Math.max(0, dz - 0.05);
      top = Math.max(top, p.getY(i) - across ** 2 / 0.009 - along ** 2 / 0.018);
    }
  return new T.Vector3(shoulder.x + sign * halfBand * 1.7, top + 0.012, shoulder.z).sub(chest);
}
export function fittedBag(root: T.Group, bones: T.Bone[], rest: T.Vector3[], profile: ShoulderBagProfile) {
  const { mesh, shape, rest: nominal, write, refresh } = bagMesh(profile);
  const sign = profile.hand === 'left' ? 1 : -1;
  const seat = shoulderSeat(rest, profile, root.getObjectByName('torso_clothing') as T.Mesh | undefined);
  const inset = Math.max(0.112, Math.abs(rest[sign === 1 ? 6 : 10]!.x) - Math.abs(seat.x) + 0.094);
  const height = profile.height + profile.strap;
  const yaw = (sign * Math.PI) / 2;
  mesh.position.copy(seat);
  mesh.position.x += sign * inset;
  mesh.position.y -= height;
  mesh.rotation.y = yaw;
  mesh.name = 'worn_shoulder_bag';
  shape(profile.strap, inset);
  bones[2]!.add(mesh);
  const guideLimit = strapLengthLimit(nominal);
  const layers = ['torso_clothing', 'jacket_lining', 'underwear_top']
    .map((name) => root.getObjectByName(name))
    .filter((m): m is T.Mesh => m instanceof T.Mesh);
  const solve = createStrapContact(layers, sign, profile.width);
  const origin = mesh.position.clone(),
    upright = mesh.quaternion.clone();
  function contact(moving?: T.Mesh, weight = 1, release = 0, raised = 0, swing = 0) {
    const active = mesh.visible ? mesh : moving;
    if (!active?.visible) return;
    if (active === mesh) {
      mesh.position.copy(origin);
      mesh.position.y += raised;
      mesh.position.x += sign * swing;
      mesh.quaternion.copy(upright);
    }
    // The carried and folded poses are fully authored by the grip and
    // support. They need no skinning or additional transform.
    if (weight === 0 || !layers.length) {
      write();
      return;
    }
    const { shifts, travel, raise } = solve(active, nominal, weight, release);
    active.translateX(travel);
    active.translateY(raise);
    active.updateWorldMatrix(false, false);
    write(shifts);
  }
  contact();
  return { mesh, shape, seat, inset, height, yaw, sign, contact, refresh, guideLimit };
}
export function createBagDressing(
  root: T.Group,
  bones: T.Bone[],
  rest: T.Vector3[],
  profile: ShoulderBagProfile,
  stowed: boolean,
  axes?: HandFrame,
  refreshArm?: () => void,
  clearElbow?: (weight: number) => void,
) {
  const { mesh: bag, shape, seat, inset, height, yaw, sign, contact, refresh, guideLimit } = fittedBag(root, bones, rest, profile);
  const cloth = bag.clone();
  cloth.name = 'bag_in_motion';
  cloth.visible = false;
  root.add(cloth);
  const chest = bones[2]!,
    wrist = bones[sign === 1 ? 8 : 12]!;
  const knuckle = bones.find((b) => b.name === (sign === 1 ? 'lMiddle1' : 'rMiddle1'));
  const tilt = new T.Quaternion(),
    orientation = new T.Quaternion(),
    held = new T.Vector3(),
    base = new T.Vector3();
  const shoulder = rest[sign === 1 ? 6 : 10]!;
  // Measure the depth of the fitted shoulder above the upper-arm joint.
  // A smaller bag cannot travel as far between the two buckles.
  const pad = Math.max(0, seat.y + rest[2]!.y - shoulder.y - 0.012);
  const room = Math.min(0.036, pad * 0.86, profile.width * 0.16, profile.strap * 0.17);
  const reach = createBagReach(bones, profile, room);
  const skin = root.getObjectByName('torso_skin');
  const sections = strapSteps + 1;
  const start = bag.geometry.getAttribute('position').count - 4 * sections;
  const fingers =
    skin instanceof T.SkinnedMesh ? createBandGrip(skin, profile.hand, sections, palmFraction, axes, reach.front, guideLimit) : undefined;
  const handLength = knuckle?.position.length() ?? 0;
  // A palm longer than the free half-span leaves less slack at the buckles.
  const depth = handLength * (0.76 + 0.14 * T.MathUtils.smoothstep(handLength / (profile.width * 0.44), 0.97, 1.21));
  let closure = 0,
    guide = 0,
    withdrawal = 0,
    transfer = 0;
  const beforePosition = new T.Vector3(),
    beforeRotation = new T.Quaternion();
  let correction = 0,
    raised = 0,
    swing = 0,
    takeUp = 0;
  const nominal = new T.Vector3(),
    offset = new T.Vector3(),
    bridge = new T.Vector3(),
    other = new T.Vector3();
  // The clearance query and draw pass need the same current target,
  // even after a reversal or a change of playback rate.
  const liftClearance = (s: ReturnType<typeof sampleShoulderBag>) =>
    room * (1 + 0.25 * reach.over) * T.MathUtils.smoothstep(s.grip, 0.35, 0.905) * (1 - T.MathUtils.smoothstep(s.lift, 0.06, 0.82));
  const high = (s: ReturnType<typeof sampleShoulderBag>, grasp = false, hover?: number) => {
    const grip = seat.clone();
    grip.x += sign * 0.132 * s.out;
    grip.y += 0.11 * s.lift + liftClearance(s);
    grip.z += 0.125 * s.out;
    if (grasp) reach.locate(grip, s.out);
    if (hover !== undefined) {
      // Approach over the strap from the front. A long upper arm
      // needs more forward travel to clear the near buckle.
      grip.y += (0.069 + reach.over * room * 0.84) * hover + 0.01 * (1 - s.lift);
      grip.z += reach.lead * hover;
      grip.x += sign * 0.02 * hover;
    }
    return chest.localToWorld(grip);
  };
  const target = (s: ReturnType<typeof sampleShoulderBag>) =>
    high(s, true).lerp(chest.localToWorld(new T.Vector3(sign * 0.155, -0.167, 0.285)), s.carry);
  let weight = 1,
    release = 0;
  const handling = createGarmentHandling(root, rest, stowed, {
    cloth,
    hand: profile.hand,
    label: 'bag surface',
    seconds: profile.seconds,
    contactWidth: (knuckle?.position.length() ?? 0) * 0.49,
    withdraw(progress) {
      const pull = T.MathUtils.smoothstep(progress, 0.678, 0.837);
      const clearance = T.MathUtils.smoothstep(progress, 0.743, 0.856);
      // A palm-up grip must slide under the loop before the wrist rolls
      // back. Lower it relative to the support while the fingers open.
      const under = T.MathUtils.smoothstep(progress, 0.61, 0.716) * (1 - T.MathUtils.smoothstep(progress, 0.767, 0.864));
      return {
        back: 0.261 * pull,
        lift: 0.032 * pull - 0.131 * clearance - depth * under,
        side: 0.109 * pull,
        release: T.MathUtils.smoothstep(progress, 0.76, 1),
      };
    },
    contactHeight: profile.height + 0.091 + 0.65 * (knuckle?.position.length() ?? 0),
    phase: (t, reverse) => sampleShoulderBag(t, reverse).phase,
    targets(t) {
      const s = sampleShoulderBag(t),
        grip = target(s);
      return { left: grip, right: grip.clone(), grip: s.grip };
    },
    visible(show) {
      release = 0;
      raised = swing = takeUp = 0;
      closure = guide = withdrawal = transfer = 0;
      correction = 0;
      bag.visible = show;
      if (show) {
        shape(profile.strap, inset, true);
        contact();
      }
    },
    render(t, support) {
      const s = sampleShoulderBag(t);
      raised = liftClearance(s);
      // Let the case swing away before the fingers close. Keep the
      // shoulder end above the sleeve, then ease back into free carry.
      swing = room * T.MathUtils.smoothstep(s.grip, 0.03, 0.64) * (1 - T.MathUtils.smoothstep(s.out, 0.04, 0.54));
      swing *= 1 - 0.5 * T.MathUtils.smoothstep(s.lift, 0.3, 0.7);
      // Keep the nominal length of each side by taking up part of
      // its vertical span as it swings outward.
      takeUp = profile.strap - Math.sqrt(Math.max(0.25 * profile.strap ** 2, profile.strap ** 2 - swing * (2 * inset + swing)));
      // Lift the elbow a little earlier under a long forearm. The
      // wrist can then pass over the sleeve without clipping the thumb.
      const alpha = s.grip ** (1 - 0.18 * reach.over) * (1 - T.MathUtils.smoothstep(s.carry, 0.08, 0.9));
      // Once lifted, the bag follows the palm and the shoulder constraint
      // releases. Do not solve the free carry a second time.
      correction = T.MathUtils.smoothstep(alpha * (1 - T.MathUtils.smoothstep(s.lift, 0.08, 1)), 0.53, 1);
      if (alpha > 0) {
        const grip = high(s, true, 1 - T.MathUtils.smoothstep(t, 0.136, 0.25));
        // A long upper arm grips the front of the loop. Keep that
        // displacement when contact lifts or tips the whole bridge.
        if (correction > 0) {
          nominal.copy(high(s));
          offset.subVectors(grip, nominal);
        }
        reach.pose(chest.worldToLocal(grip), alpha, s.lift, s.out);
      }
      release = s.lift;
      // Rotate about the wrist-to-knuckle axis, leaving the reach point fixed.
      // Start threading the fingers before the loop leaves the shoulder.
      const progress = 2 * (t - 1);
      const placement = support !== undefined && progress > 0 ? samplePlacement(progress, support) : undefined;
      // Shift the elbow as the case settles into the hand. Yield
      // to the placement target as the base approaches a support.
      clearElbow?.(T.MathUtils.smoothstep(t, 0.47, 0.658) * (1 - T.MathUtils.smoothstep(t, 1, 1.14)));
      const fold = placement?.fold ?? s.drop;
      const turn = T.MathUtils.smoothstep(t, 0.5, 0.92) * (1 - fold);
      const roll = -sign * 1.53 * (placement ? 1 - T.MathUtils.smoothstep(progress, 0.766, 0.91) : turn) * (1 - alpha);
      if (knuckle && roll) {
        const axis = base.copy(knuckle.position).normalize();
        wrist.rotateOnAxis(axis, roll);
        // Transfer the axial part of the turn to the forearm. Compensate at
        // the wrist so the world-space palm and strap stay in the same place.
        const forearm = wrist.parent!;
        const direction = held.copy(wrist.position).normalize();
        const twist = roll * 0.5 * direction.dot(axis.applyQuaternion(wrist.quaternion));
        orientation.setFromAxisAngle(direction, twist);
        forearm.quaternion.multiply(orientation);
        wrist.quaternion.premultiply(orientation.invert());
        forearm.updateMatrixWorld(true);
      }
      if (placement) {
        const load = T.MathUtils.smoothstep(progress, 0, 0.22) * (1 - T.MathUtils.smoothstep(progress, 0.766, 0.91));
        reach.level(root, 0.79 * load);
      }
      // Close over the bridge, then open the fingers while the case
      // is supported. Withdrawal begins after the fingers unlock.
      withdrawal = placement ? progress : 0;
      transfer = T.MathUtils.smoothstep(s.carry, 0.25, 0.48) * (1 - T.MathUtils.smoothstep(s.carry, 0.75, 0.93));
      guide = T.MathUtils.smoothstep(t, 0.13, 0.175) * (1 - T.MathUtils.smoothstep(t, 0.19, 0.25));
      closure = placement ? 1 - T.MathUtils.smoothstep(progress, 0.626, 0.749) : T.MathUtils.smoothstep(t, 0.155, 0.255);
      bag.visible = s.lift === 0;
      cloth.visible = !bag.visible;
      if (!cloth.visible) {
        shape(profile.strap - takeUp, inset + swing, true);
        return;
      }
      const shift = (inset + swing) * (1 - T.MathUtils.smoothstep(s.carry, 0.06, 0.7)),
        rise = T.MathUtils.lerp(profile.strap - takeUp, 0.047, fold);

      weight = 1 - T.MathUtils.smoothstep(s.carry, 0.6, 1);

      root.getWorldQuaternion(tilt).invert();
      cloth.quaternion
        .copy(tilt)
        .multiply(chest.getWorldQuaternion(tilt))
        .multiply(orientation.setFromAxisAngle(base.set(0, 1, 0), yaw));
      cloth.quaternion.slerp(orientation.setFromAxisAngle(base.set(0, 1, 0), -sign * 0.48 * turn), s.carry);
      wrist.getWorldPosition(held);
      if (knuckle) held.lerp(knuckle.getWorldPosition(base), palmFraction);
      if (placement) {
        // A supported case shortens the loop first. Keep the unfurled
        // bridge in the palm until the actor actually lets go.
        const floor = (support ?? 0) + 0.003;
        const point = base.copy(held);
        root.worldToLocal(point);
        const edge = T.MathUtils.smoothstep(point.z, 0.36, 0.44);
        const lift = T.MathUtils.smoothstep(placement.reach, 0.09, 0.34);
        const clearance = Math.max(edge, lift);
        const free = point.y - floor - profile.height;
        const slack = T.MathUtils.lerp(profile.strap, T.MathUtils.clamp(free, 0.047, profile.strap), clearance);
        // Leave room for the extended fingertips as the base comes to rest.
        const opening = T.MathUtils.smoothstep(progress, 0.62, 0.735) * (1 - T.MathUtils.smoothstep(progress, 0.818, 0.915));
        const actual = T.MathUtils.lerp(slack, 0.047, T.MathUtils.smoothstep(progress, 0.63, 0.77)) + handLength * 0.5 * opening;
        shape(actual, 0, true);
        point.y -= profile.height + actual;
        point.y += Math.max(0, 0.047 - free) * clearance;
        cloth.position.copy(point).lerp(base.set(0, floor, placement.depth), T.MathUtils.smoothstep(progress, 0.613, 0.687));
        return;
      }
      shape(rise, shift, true);
      root.worldToLocal(cloth.position.copy(high(s)).lerp(held, T.MathUtils.smoothstep(s.carry, 0, 0.19)));
      cloth.position.sub(base.set(0, profile.height + rise, -shift).applyQuaternion(cloth.quaternion));
      if (fold) {
        base.set(0, (support ?? 0) + 0.003, 0.28);
        cloth.position.lerp(base, fold);
      }
    },
    dispose() {
      bag.removeFromParent();
      cloth.removeFromParent();
      bag.geometry.dispose();
      bag.material.dispose();
    },
  });
  return {
    handling,
    mesh: bag,
    updateContact: () => {
      if (correction > 0) {
        beforePosition.copy(cloth.position);
        beforeRotation.copy(cloth.quaternion);
      }
      contact(cloth, bag.visible ? 1 : weight, release, raised + takeUp, swing);
    },
    palmContact: () => (handling.active ? closure : 0),
    updateGrip: () => {
      if (!handling.active) return;
      const active = bag.visible ? bag : cloth;
      if (correction > 0) {
        // Sleeve contact may move the grip after the initial reach.
        // Use the actual bridge centre for one final arm solve before
        // the digits close. Never feed this correction into the next step.
        const positions = active.geometry.getAttribute('position');
        const middle = start + 2 * strapSteps;
        active.updateWorldMatrix(true, false);
        bridge
          .fromBufferAttribute(positions, middle)
          .lerp(other.fromBufferAttribute(positions, middle + 2), 0.5)
          .applyMatrix4(active.matrixWorld);
        reach.pose(chest.worldToLocal(bridge.add(offset)), correction);
        refreshArm?.();
        cloth.position.copy(beforePosition);
        cloth.quaternion.copy(beforeRotation);
        contact(cloth, bag.visible ? 1 : weight, release, raised + takeUp, swing);
      }
      if (fingers?.(active, start, closure, guide, withdrawal, transfer)) refresh();
    },
  };
}
