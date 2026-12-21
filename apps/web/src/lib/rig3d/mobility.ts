import type { LowerBodyPlanId } from './body-plan';
import * as T from 'three';
import { speciesCapabilitiesFor, type RigPalette, type CharacterOptions } from '@lifesim/bundled';

type Side = 'left' | 'right';
const V = T.Vector3;
const yAxis = new V(0, 1, 0);
export function limbChoice(p: CharacterOptions, side: Side, arm: boolean) {
  return arm ? (side === 'left' ? p.leftForearm : p.rightForearm) : side === 'left' ? p.leftLowerLeg : p.rightLowerLeg;
}
export function supportsLegEquipment(plan: LowerBodyPlanId) {
  return plan === 'biped' || plan === 'digitigrade';
}
// Non-humanoid plans keep the rig bones for animation compatibility.
// Only the legs actually in use can carry replacement feet or attachments.
export function hasFoot(p: CharacterOptions, side: Side, plan: LowerBodyPlanId) {
  return plan === 'gelatinous' || (supportsLegEquipment(plan) && limbChoice(p, side, false) !== 'residual');
}
export const residualFraction = 0.49;
export function hasHand(p: CharacterOptions, side: Side) {
  return limbChoice(p, side, true) !== 'residual';
}
// Only change this instance's triangle list. Keep source indices, corrective
// targets, weights and the mod-facing skeleton in their original order.
export function trimResidual(geo: T.BufferGeometry, p: RigPalette, bones: T.Bone[], rest: T.Vector3[], legs: boolean) {
  const index = geo.getIndex(),
    pos = geo.getAttribute('position'),
    ids = geo.getAttribute('skinIndex'),
    w = geo.getAttribute('skinWeight');
  if (!index || !ids || !w) return;
  for (const [side, arm, base] of [
    ['left', true, 7],
    ['right', true, 11],
    ['left', false, 14],
    ['right', false, 17],
  ] as const) {
    if ((!arm && !legs) || limbChoice(p, side, arm) !== 'residual') continue;
    const origin = rest[base]!,
      axis = rest[base + 1]!.clone().sub(origin),
      cutoff = axis.lengthSq() * residualFraction;
    const distal = new Set<number>();
    bones[base]!.traverse((o) => {
      if (o instanceof T.Bone) distal.add(bones.indexOf(o));
    });
    const remove = new Uint8Array(pos.count),
      v = new V();
    for (let i = 0; i < pos.count; i++) {
      let influence = 0;
      for (let j = 0; j < 4; j++) if (distal.has(ids.getComponent(i, j))) influence += w.getComponent(i, j);
      if (influence > 0.32 && v.fromBufferAttribute(pos, i).sub(origin).dot(axis) > cutoff) remove[i] = 1;
    }
    const prev = geo.getIndex()!,
      kept: number[] = [];
    for (let i = 0; i < prev.count; i += 3) {
      const a = prev.getX(i),
        b = prev.getX(i + 1),
        c = prev.getX(i + 2);
      if (!remove[a] && !remove[b] && !remove[c]) kept.push(a, b, c);
    }
    geo.setIndex(kept);
  }
}

export function createMobility(p: RigPalette, root: T.Group, bones: T.Bone[], rest: T.Vector3[], legs: boolean) {
  const wheelchair = p.mobilityAid === 'wheelchair' && legs;
  const cane = p.mobilityAid === 'white-cane' || p.mobilityAid === 'walking-stick';
  const crutches = p.mobilityAid === 'crutches';
  const sides = ['left', 'right'] as const;
  const hasCare = sides.some((s) => [limbChoice(p, s, true), legs && limbChoice(p, s, false)].some((v) => v && v !== 'none'));
  if (!wheelchair && !cane && !crutches && !hasCare) return;
  const group = new T.Group();
  group.name = 'mobility_equipment';
  root.add(group);
  const resources = new Set<T.BufferGeometry | T.Material | T.InstancedMesh>();
  function mat(color: number, metalness = 0) {
    const m = new T.MeshStandardMaterial({ color, metalness, roughness: metalness ? 0.36 : 0.72 });
    resources.add(m);
    return m;
  }
  const rubber = mat(0x17202b),
    trim = mat(0x258a94, 0.32),
    steel = mat(0x97acbb, 0.54),
    seat = mat(0x293b51),
    cloth = mat(0xe3dbca),
    red = mat(0xc03937);
  const box = new T.BoxGeometry(),
    cylinder = new T.CylinderGeometry(1, 1, 1, 16);
  const mesh = (g: T.BufferGeometry, m: T.Material, parent: T.Group = group) => {
    resources.add(g);
    const o = new T.Mesh(g, m);
    parent.add(o);
    o.raycast = () => {};
    return o;
  };
  const block = (par: T.Group, m: T.Material, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const o = mesh(box, m, par);
    o.position.set(x, y, z);
    o.scale.set(w, h, d);
    return o;
  };
  function span(o: T.Mesh, a: T.Vector3, b: T.Vector3, r: number) {
    const v = b.clone().sub(a);
    o.position.lerpVectors(a, b, 0.5);
    o.scale.set(r, Math.max(0.0001, v.length()), r);
    o.quaternion.setFromUnitVectors(yAxis, v.normalize());
  }
  const rod = (par: T.Group, m: T.Material, a: T.Vector3, b: T.Vector3, r: number) => {
    const o = mesh(cylinder, m, par);
    span(o, a, b, r);
    return o;
  };
  const inv = new T.Matrix4();
  const point = (i: number) => new V().setFromMatrixPosition(bones[i]!.matrixWorld).applyMatrix4(inv);
  const scale = T.MathUtils.clamp(rest[0]!.y / 0.91, 0.68, 1.48);
  const footrestHeight = 0.0825 * scale;
  let chairGroup: T.Group | undefined;
  let gait = 0;
  const width = 0.247 * T.MathUtils.clamp(p.hipScale ?? 1, 0.92, 1.32);
  function fitChair() {
    const hip = point(13).lerp(point(16), 0.5);
    return { hip, sy: Math.max(0.2, (hip.y - 0.092 * scale) / 0.46) };
  }
  // The drive arc travels at the same angular rate as the rim. The recovery
  // arc lifts clear of the push ring and returns outside the armrest.
  const driveRate = 1.36;
  const rimRadius = 0.233;
  const rimTube = 0.009;
  function rimTarget(side: 'l' | 'r', time: number) {
    if (!wheelchair || !hasHand(p, side === 'l' ? 'left' : 'right')) return;
    inv.copy(root.matrixWorld).invert();
    const { hip, sy } = fitChair();
    const phase = time - Math.floor(time),
      back = Math.max(0, (phase - 0.42) / 0.58);
    const lift = Math.sin(Math.PI * back) ** 2;
    const angle = -0.22 + driveRate * (Math.min(0.42, phase) - 0.42 * T.MathUtils.smoothstep(back, 0, 1));
    const contact = new V(
      hip.x + (side === 'l' ? 1 : -1) * (width + 0.076 + 0.072 * lift) * scale,
      (0.305 + rimRadius * Math.cos(angle) + 0.102 * lift) * sy,
      hip.z - 0.02 * scale + rimRadius * Math.sin(angle) * sy,
    );
    return { point: root.localToWorld(contact), angle, tube: rimTube * scale, skeletal: speciesCapabilitiesFor(p).skeletal };
  }
  const updates: ((t: number, walking: boolean, busy: Side[]) => void)[] = [];
  const owns = (s: Side) => hasHand(p, s) && (crutches || (cane && (p.aidSide ?? 'right') === s));
  const whiteCane = p.mobilityAid === 'white-cane';
  // Fit once from the actual arm span. Height scaling alone puts the
  // planted grip out of reach on tall bodies and shorter forearms.
  function minimumLength(sign: number, upper: number) {
    const shoulder = rest[upper]!,
      elbow = rest[upper + 1]!,
      wrist = rest[upper + 2]!;
    const forearm = wrist.distanceTo(elbow);
    const reach = shoulder.distanceTo(elbow) + forearm;
    const offset = Math.hypot(sign * 0.32 * scale - shoulder.x, 0.16 * scale - shoulder.z);
    const drop = Math.sqrt(Math.max(0, reach ** 2 - offset ** 2));
    // Reserve a little flexion for trunk sway and an inclined shaft.
    return shoulder.y - drop - 0.19 * forearm + 0.116 * scale;
  }
  const shaftLength = whiteCane
    ? 1.1 * scale
    : Math.max(0.87 * scale, owns('left') ? minimumLength(1, 6) : 0, owns('right') ? minimumLength(-1, 10) : 0);
  // Single gait sample shared by the wrist solver and the visible ferrule.
  function step(sign: number, angle: number, walking: boolean) {
    const phase = T.MathUtils.euclideanModulo(angle / (2 * Math.PI) + (sign > 0 ? 0.5 : 0), 1);
    const recovery = walking ? T.MathUtils.smoothstep(phase, 0.6, 1) : 0;
    const stride = walking ? 0.15 * (1 - 2 * Math.min(1, phase / 0.6) + 2 * recovery) : 0;
    const x = sign * 0.078 * scale,
      z = (0.09 + stride) * scale;
    const lift = Math.sin(Math.PI * recovery) * 0.069 * scale;
    return { x, z, lift, drop: Math.sqrt(shaftLength ** 2 - x * x - z * z) };
  }
  // Adjust only targets created by this controller. External contact,
  // garment and partner targets must never be moved by the walking aid.
  const targets = { l: new V(), r: new V() };
  function fitGrip(side: 'l' | 'r', target: T.Vector3, phase: number, walking: boolean, solve: () => void) {
    if (whiteCane || targets[side] !== target) return;
    const left = side === 'l';
    const { drop, lift } = step(left ? 1 : -1, phase, walking);
    const desired = lift + 0.007 + drop;
    inv.copy(root.matrixWorld).invert();
    for (let pass = 0; pass < 3; pass++) {
      const wrist = point(left ? 8 : 12),
        elbow = point(left ? 7 : 11);
      const delta = desired - T.MathUtils.lerp(wrist.y, elbow.y, -0.19);
      if (Math.abs(delta) < 0.00005) break;
      target.applyMatrix4(inv).y += delta;
      target.applyMatrix4(root.matrixWorld);
      solve();
    }
  }
  for (const side of sides) {
    const sign = side === 'left' ? 1 : -1;
    for (const arm of [true, false]) {
      const choice = limbChoice(p, side, arm);
      if (!choice || choice === 'none' || (!arm && !legs)) continue;
      const base = arm ? (sign > 0 ? 7 : 11) : sign > 0 ? 14 : 17;
      const residual = choice === 'residual',
        wrap = choice === 'wrap';
      const cover = new T.Group();
      cover.name = side + (arm ? '_forearm_' : '_shin_') + choice;
      group.add(cover);
      const radius = (arm ? 0.047 : 0.073) * scale * T.MathUtils.clamp(p.buildScale ?? 1, 0.89, 1.32);
      const length = rest[base]!.distanceTo(rest[base + 1]!);
      const start = length * (residual ? 0.13 : wrap ? 0.28 : 0.14),
        end = length * (residual ? 0.55 : wrap ? 0.74 : 0.96);
      const endRadius = radius * (residual ? 0.93 : 0.69);
      const band = mesh(new T.CylinderGeometry(endRadius, radius, end - start, 32), residual ? seat : wrap ? cloth : trim, cover);
      band.position.y = (start + end) / 2;
      const rings = wrap ? 7 : 2;
      for (let j = 0; j < rings; j++) {
        const t = j / (rings - 1);
        const rim = mesh(cylinder, wrap ? mat(j % 2 ? 0xd5cbbc : 0xebe3d6) : residual ? trim : cloth, cover);
        const r = T.MathUtils.lerp(radius, endRadius, t) + 0.0018;
        rim.position.y = T.MathUtils.lerp(start, end, t);
        rim.scale.set(r, wrap ? 0.012 : 0.014, r);
        rim.rotation.z = wrap ? 0.085 : 0;
      }
      if (residual) {
        const cap = mesh(new T.SphereGeometry(endRadius, 24, 16), seat, cover);
        cap.scale.y = 0.55;
        cap.position.y = end;
      }
      updates.push(() => {
        const a = point(base);
        cover.position.copy(a);
        cover.quaternion.setFromUnitVectors(
          yAxis,
          point(base + 1)
            .sub(a)
            .normalize(),
        );
      });
    }
    if (owns(side)) {
      const aid = new T.Group();
      group.add(aid);
      aid.name = side + '_' + p.mobilityAid;
      const white = p.mobilityAid === 'white-cane';
      const shaft = mesh(cylinder, white ? cloth : steel, aid),
        tip = mesh(cylinder, white ? red : rubber, aid),
        handle = mesh(cylinder, rubber, aid);
      tip.name = side + '_aid_tip';
      // The shaft pivots in a ferrule. Its lower bearing stays flat even
      // when the tip leans across the body during a sweep.
      const pad = mesh(cylinder, rubber, aid);
      pad.name = side + '_aid_pad';
      const radius = white ? 0.011 : 0.019;
      pad.scale.set(radius, 0.014, radius);
      const cuff = crutches ? mesh(new T.TorusGeometry(0.047 * scale, 0.011, 10, 24), trim, aid) : undefined;
      const post = crutches ? mesh(cylinder, steel, aid) : undefined;
      updates.push((t, walking, busy) => {
        aid.visible = !busy.includes(side);
        if (!aid.visible) return;
        const wrist = point(sign > 0 ? 8 : 12),
          elbow = point(sign > 0 ? 7 : 11);
        const grip = wrist.clone().lerp(elbow, -0.19);
        const base = grip.clone();
        if (white) {
          // Sweep a circular arc on the floor around the hand. When the
          // hand lifts beyond reach the tip comes up with it.
          const angle = -0.32 + 0.49 * Math.sin(t * 2.9);
          const drop = T.MathUtils.clamp(grip.y - 0.007, 0, shaftLength);
          const reach = Math.sqrt(Math.max(0, shaftLength ** 2 - drop ** 2));
          base.x += sign * reach * Math.sin(angle);
          base.y -= drop;
          base.z += reach * Math.cos(angle);
        } else {
          const { x, z, drop } = step(sign, gait, walking);
          const fall = T.MathUtils.clamp(grip.y - 0.007, 0, drop);
          // If a short reach prevents the planned angle, tip the rigid
          // shaft outward until the foot clears the floor.
          const reach = Math.sqrt(Math.max(0, shaftLength ** 2 - fall ** 2 - z * z));
          base.x += Math.sign(x) * reach;
          base.y -= fall;
          base.z += z;
        }
        pad.position.copy(base);
        const rim = base.clone().lerp(grip, white ? 0.19 : 0.06);
        span(shaft, rim, grip, white ? 0.008 : 0.012);
        span(tip, base, rim, white ? 0.009 : 0.018);
        span(handle, grip.clone().add(new V(0, 0, -0.069)), grip.clone().add(new V(0, 0, 0.061)), 0.017);
        if (cuff && post) {
          const axis = elbow.clone().sub(wrist).normalize();
          cuff.position.lerpVectors(wrist, elbow, 0.73);
          cuff.quaternion.setFromUnitVectors(new V(0, 0, 1), axis);
          span(post, grip.clone().add(new V(0, 0, -0.056)), cuff.position.clone().add(new V(sign * 0.046 * scale, 0, 0)), 0.012);
        }
      });
    }
  }
  if (wheelchair) {
    const chair = new T.Group();
    chairGroup = chair;
    chair.name = 'wheelchair';
    group.add(chair);
    block(chair, seat, 0, 0.424, 0.075, 2 * width, 0.072, 0.41);
    block(chair, trim, 0, 0.382, 0.075, 2 * width, 0.017, 0.404);
    block(chair, seat, 0, 0.674, -0.151, 2 * width, 0.42, 0.041).rotation.x = -0.11;
    const wheels: T.Group[] = [],
      plates: T.Mesh[] = [];
    let lastTime: number | undefined,
      rotation = 0;
    for (const sign of [-1, 1]) {
      const x = sign * width;
      const tube = (a: number[], b: number[], r = 0.013, m = steel) => rod(chair, m, new V(...a), new V(...b), r);
      tube([x, 0.31, -0.12], [x, 0.91, -0.185]);
      tube([x, 0.91, -0.18], [x, 0.91, -0.3], 0.019, rubber);
      tube([x, 0.305, -0.105], [x, 0.305, 0.28], 0.018, trim);
      tube([x, 0.31, 0.27], [x, 0.085, 0.411]);
      tube([x, 0.08, 0.403], [x * 0.45, 0.08, 0.403]);
      plates.push(block(chair, rubber, x * 0.7, 0.071, 0.455, width * 0.82, 0.023, 0.27));
      tube([x, 0.32, 0.21], [x, 0.635, 0.21]);
      block(chair, seat, x, 0.635, 0.04, 0.052, 0.035, 0.38);
      const axle = new T.Group();
      chair.add(axle);
      axle.position.set(x + sign * 0.039, 0.305, -0.02);
      const wheel = new T.Group();
      wheel.name = 'push_rim';
      axle.add(wheel);
      wheels.push(wheel);
      for (const [r, z, m, thick] of [
        [0.285, 0, rubber, 0.02],
        [0.265, 0, steel, 0.009],
        [rimRadius, sign * 0.037, trim, rimTube],
      ] as const) {
        const rim = mesh(new T.TorusGeometry(r, thick, 10, 52), m, wheel);
        rim.rotation.y = Math.PI / 2;
        rim.position.x = z;
      }
      rod(wheel, trim, new V(-0.056, 0, 0), new V(0.056, 0, 0), 0.048);
      const spokes = new T.InstancedMesh(cylinder, steel, 16);
      spokes.name = 'wheel_spokes';
      spokes.raycast = () => {};
      wheel.add(spokes);
      resources.add(spokes);
      const shaft = new T.Mesh(cylinder, steel);
      let slot = 0;
      function spoke(a: T.Vector3, b: T.Vector3, radius: number) {
        span(shaft, a, b, radius);
        shaft.updateMatrix();
        spokes.setMatrixAt(slot++, shaft.matrix);
      }
      for (let j = 0; j < 12; j++) {
        const a = (j * Math.PI) / 6;
        spoke(new V(), new V(0, 0.265 * Math.sin(a), 0.265 * Math.cos(a)), 0.003);
        if (j % 3 === 0) {
          const inner = new V(0, rimRadius * Math.sin(a), rimRadius * Math.cos(a));
          const outer = inner.clone();
          outer.x = sign * 0.037;
          spoke(inner, outer, 0.005);
        }
      }
      tube([x, 0.075, 0.27], [x, 0.315, 0.27]);
      tube([x - 0.028, 0.07, 0.27], [x + 0.028, 0.07, 0.27], 0.065, rubber);
      tube([x - 0.031, 0.07, 0.27], [x + 0.031, 0.07, 0.27], 0.03, trim);
    }
    updates.push((t, walking) => {
      const { hip, sy } = fitChair();
      chair.position.set(hip.x, 0, hip.z);
      chair.scale.set(scale, sy, scale);
      for (const [i, plate] of plates.entries()) {
        const ankle = point(i === 0 ? 18 : 15);
        plate.position.set((ankle.x - hip.x) / scale, footrestHeight / chair.scale.y - 0.0115, (ankle.z - hip.z) / scale + 0.05);
      }
      if (walking && lastTime !== undefined) rotation = (rotation + Math.max(0, Math.min(0.1, t - lastTime)) * driveRate) % (Math.PI * 2);
      lastTime = t;
      for (const wheel of wheels) {
        wheel.parent!.scale.z = chair.scale.y / scale;
        wheel.rotation.x = rotation;
      }
    });
  }
  return {
    wheelchair,
    owns,
    footrestHeight,
    rimTarget,
    fitGrip,
    target(side: Side) {
      const sign = side === 'left' ? 1 : -1;
      return root.localToWorld(targets[side === 'left' ? 'l' : 'r'].set(sign * 0.32, 0.84, 0.16).multiplyScalar(scale));
    },
    update(t: number, walking: boolean, busy: Side[], riding = false, phase = 0) {
      gait = phase;
      if (chairGroup) chairGroup.visible = riding;
      root.updateMatrixWorld(true);
      inv.copy(root.matrixWorld).invert();
      for (const run of updates) run(t, walking, busy);
    },
    dispose() {
      group.removeFromParent();
      for (const r of resources) r.dispose();
    },
  };
}
