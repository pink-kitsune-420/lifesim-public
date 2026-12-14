import * as T from 'three';
import {
  sleeveRoll,
  outerwearPath,
  garmentHandles,
  handleSupported,
  handleValue,
  planGarmentAction,
  type GarmentHand,
  type HandleKey,
  type HandleValues,
} from '@lifesim/bundled';

type Action = {
  key: HandleKey;
  plan: ReturnType<typeof planGarmentAction>;
  elapsed: number;
  original: number;
  finish: (success: boolean, message: string) => void;
};
type Hands = { left?: T.Vector3; right?: T.Vector3; leftWeight: number; rightWeight: number };
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n));

/** Find the front of the fitted surface under a displaced panel.
 * A short parabolic falloff spans adjacent rows without imprinting the
 * exact edge of a triangle. Index the unadjusted shell once per fit.
 * The moving seam must never become its own support on the next tick. */
function frontSupport(origin: Float32Array, centerZ: number, width: number, low: number, high: number) {
  const dxMax = 0.09,
    dyMax = 0.06;
  const columns = Math.ceil((1.08 * width) / dxMax) + 4;
  const buckets = new Map<number, number[]>();
  const cell = (x: number, y: number) => Math.floor(x / dxMax) + columns * Math.floor(y / dyMax);
  for (let i = 0; i < origin.length; i += 3) {
    const x = origin[i]!,
      y = origin[i + 1]!,
      z = origin[i + 2]!;
    if (z < centerZ + 0.06 || Math.abs(x) > width * 0.54 || y > high + 0.04 || y < low - 0.04) continue;
    const at = cell(x, y);
    let group = buckets.get(at);
    if (!group) buckets.set(at, (group = []));
    group.push(i);
  }
  return (x: number, y: number) => {
    let front = -Infinity;
    const start = cell(x, y);
    for (let row = -1; row <= 1; row++)
      for (let col = -1; col <= 1; col++) {
        const group = buckets.get(start + row * columns + col);
        if (!group) continue;
        for (const i of group) {
          const dx = origin[i]! - x,
            dy = origin[i + 1]! - y;
          if (Math.abs(dx) < dxMax && Math.abs(dy) < dyMax) front = Math.max(front, origin[i + 2]! - (dx * dx) / 0.079 - (dy * dy) / 0.022);
        }
      }
    return front;
  };
}

/** All offsets are evaluated from the latest *unadjusted* fitted surface.
 * No state is accumulated by seeking backwards, repeated refits or IK. */
export function createGarmentAdjustments(
  mesh: T.SkinnedMesh,
  style: string,
  rest: T.Vector3[],
  pull: T.Mesh | undefined,
  motion: { cancel(): void; readonly active: boolean },
  resumePose: () => void,
) {
  const path = outerwearPath(style);
  const geo = mesh.geometry,
    p = geo.getAttribute('position') as T.BufferAttribute;
  // Roll and opening are cut in the original bind space. The spring
  // painter can redistribute these four bone slots after the initial
  // fit, before the next zipper move. Preserve the cut on both paths.
  const indices = geo.getAttribute('skinIndex');
  const weights = geo.getAttribute('skinWeight');
  const primary = new Uint16Array(p.count);
  const panelWeight = path ? new Float32Array(p.count) : undefined;
  for (let i = 0; i < p.count; i++) {
    primary[i] = indices.getX(i);
    if (!panelWeight) continue;
    let sleeve = 0;
    for (let slot = 0; slot < 4; slot++) {
      const bone = indices.getComponent(i, slot);
      if (bone === 5 || bone === 6 || bone === 9 || bone === 10) sleeve += weights.getComponent(i, slot);
    }
    panelWeight[i] = 1 - smooth(sleeve / 0.65);
  }
  const seam = geo.userData.frontSeam as number[] | undefined;
  const sides = new Int8Array(p.count);
  for (const index of seam ?? []) sides[Math.abs(index) - 1] = Math.sign(index);
  const color = new T.BufferAttribute(new Float32Array(p.count * 3).fill(1), 3);
  geo.setAttribute('color', color);
  const values: HandleValues = {};
  let origin = new Float32Array(p.array);
  let surface: ReturnType<typeof frontSupport> | undefined;
  const arms = [7, 11].map((i) => {
    const elbow = rest[i]!,
      axis = rest[i + 1]!.clone().sub(elbow);
    const length = axis.length();
    axis.normalize();
    const bend = elbow
      .clone()
      .sub(rest[i - 1]!)
      .normalize()
      .add(axis)
      .normalize();
    bend.divideScalar(Math.max(0.01, bend.dot(axis)));
    return { elbow, axis, length, bend };
  });
  const front = [...(seam ?? [])]
    .filter((i) => i > 0)
    .map((i) => i - 1)
    .sort((a, b) => p.getY(b) - p.getY(a));
  // Match paired seam vertices in bind space. A turned torso moves both
  // panels, so compute the pull from both skinned edges in the current pose.
  const opposite = front.map((i) => {
    const other = seam?.find((j) => j < 0 && p.getY(i) === p.getY(-j - 1) && p.getZ(i) === p.getZ(-j - 1));
    return other ? -other - 1 : i;
  });
  const zipPosition = new T.Vector3(),
    edge = new T.Vector3(),
    pair = new T.Vector3();
  function midpoint(index: number, target: T.Vector3) {
    return mesh.getVertexPosition(front[index]!, target).lerp(mesh.getVertexPosition(opposite[index]!, pair), 0.5);
  }
  const high = p.getY(front[0] ?? 0),
    low = p.getY(front.at(-1) ?? 0);
  const height = Math.max(0.001, high - low);
  const hemOffset = path?.cut === 'storm' ? -0.14 : path?.cut === 'cropped' ? 0.23 : 0;
  const center = rest[2]!;
  const width = rest[6]!.distanceTo(rest[10]!);
  const point = new T.Vector3(),
    radial = new T.Vector3();
  let action: Action | undefined;
  let disposed = false;
  function render() {
    const open = path?.closure === 'open' ? 1 : (values.jacketOpenPct ?? 0) / 100;
    p.array.set(origin);
    for (let i = 0; i < p.count; i++) {
      point.fromBufferAttribute(p, i);
      const joint = primary[i]!;
      const side = joint === 7 ? 0 : joint === 11 ? 1 : -1;
      // Shape the lower shell in bind space before skinning. Keeping the
      // sleeve and lining untouched lets the shorter cut reveal the shirt.
      // Upper-arm rings can sit below the waistline too. Flaring only
      // their half of the elbow produces a ridge across the forearm.
      if (hemOffset && side < 0 && joint !== 6 && joint !== 10) {
        const fromHem = (point.y - low) / height;
        const weight = smooth((0.48 - fromHem) / 0.48);
        point.y += hemOffset * height * weight;
        const flare = (hemOffset < 0 ? 0.235 : 0.035) * weight;
        point.x *= 1 + flare;
        // The extended back clears the lining as it moves over the hips.
        point.z += (point.z - center.z - (hemOffset < 0 ? 0.043 : 0)) * flare;
        const band = 1 - smooth((fromHem - 0.035) / 0.035);
        const stripe = path?.cut === 'storm' ? 1 - smooth(Math.abs(fromHem - 0.19) / 0.032) : 0;
        const tone = 1 - 0.52 * band + 0.75 * stripe;
        color.setXYZ(i, tone, tone, tone);
      }
      if (side >= 0) {
        const { elbow, axis, length } = arms[side]!;
        const t = radial.copy(point).sub(elbow).dot(axis) / length;
        const amount = sleeveRoll(path, values[side === 0 ? 'leftCuffPct' : 'rightCuffPct'] ?? 0);
        // Share the elbow's bisector close to the joint. Measuring all
        // travel along the lower arm can push a vertex beyond its
        // neighbour on the opposite side of the skinning boundary.
        const near = radial.dot(arms[side]!.bend) / length;
        const along = T.MathUtils.lerp(near, t, smooth((t - 0.24) / 0.66));
        if (along > 0.12) {
          radial
            .copy(point)
            .sub(elbow)
            .addScaledVector(axis, -length * t);
          const cuff = smooth((t - 0.73) / 0.11);
          const fold = (0.002 + 0.003 * Math.sin(36 * t)) * smooth((along - 0.12) / 0.25);
          // Retain the authored travel at the wrist.
          point.addScaledVector(axis, -amount * (0.67 * 0.91) * ((along - 0.12) / 0.88) * length);
          point.addScaledVector(radial.normalize(), amount * (0.023 * smooth((along - 0.12) / 0.65) + fold + 0.009 * cuff));
          const tone = 1 - 0.44 * cuff;
          color.setXYZ(i, tone, tone, tone);
        }
      } else if ((pull || path?.closure === 'open') && point.z > center.z + 0.048 && Math.abs(point.x) < width * 0.46) {
        // The two panels share a line of rest positions but have independent indices.
        const across = clamp(Math.abs(point.x) / (width * 0.46));
        const above = (point.y - low - hemOffset * height) / (height * (1 - hemOffset));
        // Share the zip travel across the front of the chest. Keep the
        // smaller, eased motion where the panel turns into the armhole.
        const outer = clamp(Math.abs(point.x) / (width * 0.42));
        const panel = (panelWeight?.[i] ?? 1) * smooth((point.z - center.z - 0.053) / 0.046);
        const slide = (1 - panel) * (1 - outer) ** 1.4 + panel * (1 - across);
        const gap = width * 0.18 * open * smooth((above + open - 1 + 0.1) / 0.32) * slide;
        point.x += (sides[i] || Math.sign(point.x)) * gap;
        // A shared hem needs clearance from the very first millimetre
        // of lateral travel, before the larger support term takes over.
        point.z += gap * (0.14 + 0.18 * across + 0.35 * (1 - smooth(gap / 0.018)));
        if (path?.closure === 'open') {
          // Fold the two lapels back along the V of the open front.
          const lapel = smooth((above - 0.45) / 0.38) * smooth((0.44 - across) / 0.23);
          point.z += 0.018 * lapel;
          // Spread the slide over the panel and fade before the sleeve. Applying the short
          // turn of the lapel to x as well can reverse adjacent columns.
          point.x += (sides[i] || Math.sign(point.x)) * width * 0.05 * smooth((above - 0.45) / 0.38) * smooth(1 - across / 0.8);
          const tone = 0.86 + 0.46 * lapel;
          color.setXYZ(i, tone, tone, tone);
        } else if (sides[i]) color.setXYZ(i, 0.26, 0.27, 0.3);
        if (gap > 0) {
          surface ??= frontSupport(origin, center.z, width, low, high);
          const support = surface(point.x, origin[3 * i + 1]!);
          // Ease into contact. Leave a small allowance over the inner
          // layer for different spring weights and the rolled edge.
          point.z += smooth(gap / 0.025) * (Math.max(0, support + 0.002 - point.z) + 0.007);
        }
      }
      p.setXYZ(i, point.x, point.y, point.z);
    }
    p.needsUpdate = true;
    color.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
  }
  function zipAnchor() {
    const y = high - height * (1 - hemOffset) * (0.04 + (0.93 * (values.jacketOpenPct ?? 0)) / 100);
    let j = 1;
    while (j < front.length - 1 && p.getY(front[j]!) > y) j++;
    const a = front[j - 1]!,
      b = front[j]!;
    const pos = midpoint(j - 1, zipPosition).lerp(midpoint(j, edge), clamp((p.getY(a) - y) / Math.max(0.0001, p.getY(a) - p.getY(b))));
    pos.z += 0.012;
    return mesh.localToWorld(pos);
  }
  function positionPull() {
    if (!pull?.parent || front.length < 2) return;
    pull.position.copy(pull.parent.worldToLocal(zipAnchor()));
  }
  function cancel(reason = 'Adjustment cancelled') {
    if (!action) return;
    const current = action;
    action = undefined;
    motion.cancel();
    values[current.key] = current.original;
    render();
    positionPull();
    current.finish(false, reason);
  }
  function applyValues(next: HandleValues, posed: boolean) {
    if (disposed) return false;
    const adjusting = !!action;
    cancel();
    let changed = false,
      sleeveChanged = false;
    for (const { key } of garmentHandles) {
      const value = handleSupported(key, style) ? handleValue(next[key]) : 0;
      if (value !== values[key]) {
        changed = true;
        if (key === 'leftCuffPct' || key === 'rightCuffPct') sleeveChanged = true;
      }
      values[key] = value;
    }
    // A redundant write must preserve a paused pose, including active
    // pressure offsets. A live hand pull still has to be released.
    if (posed && !changed && !adjusting && !motion.active) return true;
    motion.cancel();
    if (changed) {
      render();
      positionPull();
    }
    // A cuff refit replaces the sleeve bind surface. Leave it ready for
    // the next pose pass, like a full garment refit. A zipper-only edit
    // should retain the current elbow contour even on a paused frame.
    if (posed && !sleeveChanged) resumePose();
    return true;
  }
  function start(key: HandleKey, to: number, occupied: GarmentHand[], finish: Action['finish']) {
    if (disposed || !handleSupported(key, style)) throw Error('This top has no matching handle.');
    cancel();
    motion.cancel();
    const original = values[key] ?? 0;
    action = {
      key,
      original,
      plan: planGarmentAction(
        garmentHandles.find((d) => d.key === key)!,
        original,
        to,
        occupied,
      ),
      elapsed: 0,
      finish,
    };
  }
  const bones = mesh.skeleton.bones;
  function step(dt: number, occupied: GarmentHand[], blocked?: (point: T.Vector3) => boolean): Hands | undefined {
    if (!action || !Number.isFinite(dt) || dt <= 0) return;
    const a = action,
      { hand, support } = a.plan;
    if (occupied.includes(hand) || (support && occupied.includes(support))) {
      cancel('Hands are busy. Use Instant to adjust directly.');
      return;
    }
    a.elapsed += Math.min(dt, 0.1);
    const sample = a.plan.sample(a.elapsed);
    if (values[a.key] !== sample.value) {
      values[a.key] = sample.value;
      render();
    }
    if (sample.done) {
      action = undefined;
      a.finish(true, '');
      return;
    }
    const targets: Hands = { leftWeight: 0, rightWeight: 0 };
    const setTarget = (which: GarmentHand, target: T.Vector3, weight: number) => {
      const i = which === 'left' ? 6 : 10;
      const shoulder = bones[i]!.getWorldPosition(new T.Vector3());
      const reach = (rest[i]!.distanceTo(rest[i + 1]!) + rest[i + 1]!.distanceTo(rest[i + 2]!)) * mesh.getWorldScale(new T.Vector3()).x;
      if (shoulder.distanceTo(target) > reach * 1.04) {
        cancel('Handle out of reach. Try a neutral pose or Instant.');
        return false;
      }
      if (blocked?.(target)) {
        cancel('Handle obstructed. Clear the space or use Instant.');
        return false;
      }
      targets[which] = target;
      targets[which === 'left' ? 'leftWeight' : 'rightWeight'] = weight;
      return true;
    };
    if (support) {
      // Bring the wrist in front of the chest. The other hand moves along
      // the forearm as the cuff travels toward the elbow.
      const sign = support === 'left' ? 1 : -1;
      const wrist = bones[2]!.localToWorld(new T.Vector3(sign * width * 0.05, -width * 0.37, width * 0.79));
      if (!setTarget(support, wrist, sample.supportWeight)) return;
      const elbow = bones[support === 'left' ? 7 : 11]!.getWorldPosition(new T.Vector3());
      const grip = wrist.clone().lerp(elbow, 0.12 + 0.5 * sleeveRoll(path, sample.value));
      grip.add(new T.Vector3(-sign * 0.027, 0.014, 0.052).applyQuaternion(mesh.getWorldQuaternion(new T.Quaternion())));
      if (!setTarget(hand, grip, sample.weight)) return;
    } else if (!setTarget(hand, zipAnchor().clone(), sample.weight)) return;
    return targets;
  }
  return {
    set: (next: HandleValues) => applyValues(next, true),
    // Removal and replacement write a fresh sleeve before the pose pass.
    // Applying an elbow patch here would bake the previous pose twice.
    fit: (next: HandleValues) => applyValues(next, false),
    cancel,
    start,
    step,
    positionPull,
    get active() {
      return !!action;
    },
    get progress() {
      return action ? values[action.key] : undefined;
    },
    get phase() {
      return action?.plan.sample(action.elapsed).phase;
    },
    get current() {
      return { ...values };
    },
    // Called around fit and morph writers. Their baselines must never include the roll.
    beforeFit() {
      cancel();
      p.array.set(origin);
      geo.computeVertexNormals();
    },
    afterFit() {
      origin = new Float32Array(p.array);
      surface = undefined;
      render();
      positionPull();
    },
    pick(object: T.Object3D, vertex: number): HandleKey | undefined {
      if (object === pull) return 'jacketOpenPct';
      if (object !== mesh || vertex < 0 || vertex >= p.count) return;
      const j = primary[vertex];
      if (j === 7) return 'leftCuffPct';
      if (j === 11) return 'rightCuffPct';
      if (pull && p.getZ(vertex) > center.z + 0.048 && Math.abs(p.getX(vertex)) < width * 0.27) return 'jacketOpenPct';
      return;
    },
    dispose() {
      cancel();
      disposed = true;
    },
  };
}
export type GarmentAdjustments = ReturnType<typeof createGarmentAdjustments>;
