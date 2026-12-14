import * as T from 'three';

// A rectangular section at each station along the continuous loop.
export const strapSteps = 40;
export const halfBand = 0.015;
const maxStretch = 1.08;

// Use the same length budget for the shoulder and the guiding hand.
// The authored sweep has four corners per station, including both buckles.
export function strapLengthLimit(rest: Float32Array) {
  let length = 0;
  for (let i = 12; i < rest.length; i += 12) {
    const dx = rest[i]! + rest[i + 6]! - rest[i - 12]! - rest[i - 6]!;
    const dy = rest[i + 1]! + rest[i + 7]! - rest[i - 11]! - rest[i - 5]!;
    const dz = rest[i + 2]! + rest[i + 8]! - rest[i - 10]! - rest[i - 4]!;
    length += 0.5 * Math.hypot(dx, dy, dz);
  }
  return length * maxStretch;
}
const mid = strapSteps / 2;
const ringCount = strapSteps + 1;
const V = T.Vector3;
// Model metres. Allow for the messenger flap, trim and an air gap.
// Fade the response near the sides instead of snapping at the silhouette.
const caseDepth = 0.082,
  caseFeather = 0.13,
  maxSwing = 0.54;
const padding = 0.016,
  probeRadius = 0.05,
  maxPush = 0.12,
  slope = 0.014;

export function createStrapContact(shells: T.Mesh[], sign: number, width: number) {
  // Everything here is per bag. Work in the plane of its loop so a room
  // transform, the actor's facing and the bag's handedness cancel out.
  const inv = new T.Matrix4(),
    local = new T.Matrix4(),
    point = new V();
  const stations = Array.from({ length: ringCount }, (_, i) => {
    const a = (Math.PI * i) / strapSteps;
    return { center: new V(), nx: Math.cos(a), ny: Math.sin(a), push: 0 };
  });
  const shifts = stations.map(() => new V());
  const layers = shells.map((mesh) => {
    // Bind-space broad phase. Include the shoulder, side seam and sleeve
    // down to the cuff. Read live positions and skin weights at solve time.
    const p = mesh.geometry.getAttribute('position');
    const ids: number[] = [];
    for (let i = 0; i < p.count; i++) if (sign * p.getX(i) > 0.01) ids.push(i);
    return { mesh, ids, points: ids.map(() => new V()) };
  });
  const pivot = new V(),
    axis = new V(1, 0, 0),
    rotation = new T.Quaternion();
  function solve(bag: T.Mesh, rest: Float32Array, weight: number, release: number) {
    bag.updateWorldMatrix(true, false);
    inv.copy(bag.matrixWorld).invert();
    for (let i = 0; i < ringCount; i++) {
      const station = stations[i]!,
        j = i * 12;
      station.center.set((rest[j]! + rest[j + 6]!) * 0.5, (rest[j + 1]! + rest[j + 7]!) * 0.5, (rest[j + 2]! + rest[j + 8]!) * 0.5);
      station.push = 0;
    }
    const apex = stations[mid]!.center,
      lip = stations[0]!.center.y;
    // Once the hand lifts the loop, the case can pivot further. Account
    // for the rising top edge when choosing the nearby sleeve samples.
    const rimClearance = 0.063 + 0.167 * release;
    const minReach = 0.15 - 0.06 * release;
    const angleLimit = maxSwing + 0.68 * release;
    let swing = 0;
    for (const { mesh, ids, points } of layers) {
      if (!mesh.visible || !weight) continue;
      local.multiplyMatrices(inv, mesh.matrixWorld);
      for (let j = 0; j < ids.length; j++) {
        const p = mesh.getVertexPosition(ids[j]!, points[j]!).applyMatrix4(local);
        const over = Math.max(0, Math.abs(p.x) - width * 0.5, p.y - lip - rimClearance, -p.y);
        if (over >= caseFeather || p.z <= -caseDepth) continue;
        const reach = Math.max(minReach, apex.y - p.y);
        // Find the tilt that puts the inner wall past this sleeve
        // sample. Include the case's offset relative to the bridge.
        const depth = p.z - apex.z;
        const radius = Math.sqrt(reach * reach + depth * depth);
        const angle = Math.atan2(depth, reach) + Math.asin(T.MathUtils.clamp((caseDepth + apex.z) / radius, -1, 1));
        swing = Math.max(swing, Math.min(angleLimit, angle) * (1 - T.MathUtils.smoothstep(over, 0, caseFeather)));
      }
    }
    swing *= weight;
    // Rotate around the bridge, then resolve the smaller local deflections
    // in the new plane. Keep both buckles attached to the same rigid case.
    rotation.setFromAxisAngle(axis, -swing);
    pivot.copy(apex).applyQuaternion(rotation);
    bag.position.add(pivot.subVectors(apex, pivot).applyQuaternion(bag.quaternion));
    bag.quaternion.multiply(rotation);
    rotation.invert();
    for (const { mesh, points } of layers) {
      if (!mesh.visible || !weight) continue;
      for (const p of points) {
        point.subVectors(p, apex).applyQuaternion(rotation).add(apex);
        if (point.z < apex.z - halfBand - probeRadius || point.z > halfBand + probeRadius || point.y < lip - 0.06) continue;
        for (let i = 0; i < ringCount; i++) {
          const s = stations[i]!,
            c = s.center;
          const dz = Math.max(0, Math.abs(point.z - c.z) - halfBand);
          if (dz > probeRadius) continue;
          const x = point.x - c.x,
            y = point.y - c.y;
          const along = x * s.nx + y * s.ny;
          if (along + padding <= s.push) continue;
          const cross = x * s.ny - y * s.nx;
          const dist = dz * dz + cross * cross;
          // A soft support envelope spans gaps between neighbouring
          // vertices and accounts for the strap's half thickness.
          if (dist < probeRadius * probeRadius)
            s.push = Math.max(s.push, Math.min(maxPush, along + padding) * (1 - T.MathUtils.smoothstep(dist, 0.019 ** 2, probeRadius * probeRadius)));
        }
      }
    }
    // Distribute the load over adjacent rings with a bounded slope. No
    // temporal integrator, so seeks and interrupted actions have no drift.
    for (let i = 1; i < ringCount; i++) stations[i]!.push = Math.max(stations[i]!.push, stations[i - 1]!.push - slope);
    for (let i = strapSteps - 1; i >= 0; i--) stations[i]!.push = Math.max(stations[i]!.push, stations[i + 1]!.push - slope);
    for (let i = 0; i < ringCount; i++) {
      const s = stations[i]!;
      const smooth = ((stations[i - 1] ?? s).push + 2 * s.push + (stations[i + 1] ?? s).push) * 0.25;
      const lift = weight * Math.max(s.push * 0.96, smooth);
      shifts[i]!.set(s.nx * lift, s.ny * lift, 0);
    }
    // Move the rigid case with the loaded buckle. Both strap ends stay
    // welded to their hardware, and the apex is free of case translation.
    const start = shifts[0]!.x,
      end = shifts[strapSteps]!.x,
      travel = start + end;
    for (let i = 0; i < ringCount; i++) {
      const far = i < mid ? end : start;
      shifts[i]!.x += far * Math.max(0, 1 - Math.min(i, strapSteps - i) / 6) - travel;
    }
    // Take up extra length by lifting the case. Travel fades from the
    // hardware to the bridge, preserving the shoulder or palm anchor.
    let nominal = 0,
      deformed = 0;
    const span = Math.max(0.001, apex.y - lip);
    const step = point;
    for (let i = 1; i < ringCount; i++) {
      step.subVectors(stations[i]!.center, stations[i - 1]!.center);
      nominal += step.length();
      deformed += step
        .add(shifts[i]!)
        .sub(shifts[i - 1]!)
        .length();
    }
    const limit = nominal * maxStretch;
    const takeUp = Math.min(span * 0.19, Math.max(0, deformed - nominal * 1.05) * 0.67);
    if (takeUp > 0) {
      deformed = 0;
      for (let i = 1; i < ringCount; i++) {
        const center = stations[i]!.center;
        shifts[i]!.y -= takeUp * T.MathUtils.smoothstep(center.y - lip, 0, span);
        deformed += step
          .subVectors(center, stations[i - 1]!.center)
          .add(shifts[i]!)
          .sub(shifts[i - 1]!)
          .length();
      }
    }
    // Length is convex along the segment from authored to deflected
    // positions. Blend all displacements together if the budget is spent.
    const fraction = deformed > limit ? (limit - nominal) / (deformed - nominal) : 1;
    if (fraction < 1) for (const shift of shifts) shift.multiplyScalar(fraction);
    return { shifts, travel: travel * fraction, raise: takeUp * fraction };
  }
  return solve;
}
