import { createSkirtFit } from './skirt-fit';
import * as T from 'three';
import { measure } from '../studio/profile';
import { effectiveVertexDqsWeight, evalPackedDqsMatrix4, getMeshDqsLegOnly, getMeshDqsWeight, prepareSkeletonDualQuats } from './dqs-skinning';

/** A single panel, with its seam at the highest local Y and its hem at the lowest.
 * A tube wraps in azimuth. A sheet spans local X and hangs behind the wearer. */
export type FabricPanel = 'tube' | 'back';
const V = T.Vector3,
  h = 1 / 120;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const finite = (v: T.Vector3) => Number.isFinite(v.x + v.y + v.z);
type SeatPlane = { height: number; front: number; weight: number };
type Capsule = { a: T.Vector3; axis: T.Vector3; inv: number; top: number; end: number };
type ContactField = { capsules: Capsule[]; inner: T.Vector3[]; back: T.Vector3; side: T.Vector3; scale: number };
const joint = (bones: T.Bone[], i: number, target: T.Vector3) => target.setFromMatrixPosition(bones[i]!.matrixWorld);

// The bone axis runs behind the middle of the thigh on several cuts.
// Measure cross sections on the fitted skin once, then carry them with the bone.
function legSection(skin: T.SkinnedMesh, bone: number, fraction: number) {
  const inverse = skin.skeleton.boneInverses[bone]!;
  const start = new V().setFromMatrixPosition(inverse.clone().invert());
  const end = new V().setFromMatrixPosition(skin.skeleton.boneInverses[bone + 1]!.clone().invert());
  const y = start.y + (end.y - start.y) * fraction;
  const pos = skin.geometry.getAttribute('position'),
    indices = skin.geometry.getAttribute('skinIndex');
  const band = Math.abs(start.y - end.y) * 0.085;
  const box = new T.Box3(),
    v = new V();
  for (let i = 0; i < pos.count; i++) {
    if (indices.getX(i) === bone && Math.abs(pos.getY(i) - y) < band) box.expandByPoint(v.fromBufferAttribute(pos, i));
  }
  const span = box.getSize(v);
  if (span.x < 0.045 || span.z < 0.045) return;
  // The straight taper spans the middle of a curved thigh. Leave room for
  // both that bulge and the chord between neighboring skirt vertices.
  const radius = Math.max(span.x, span.z) * 0.5 + 0.013;
  const center = box.getCenter(new V());
  center.y = y;
  return { center: center.applyMatrix4(inverse), radius };
}

function createField(skin?: T.SkinnedMesh) {
  const legs = skin ? [13, 16].map((i) => [legSection(skin, i, 0.18), legSection(skin, i, 0.86)]) : [];
  const field: ContactField = { capsules: [], inner: [], back: new V(), side: new V(), scale: 1 };
  const rules = [
    // Hips, knees and a short extension below each knee. Radii in model metres.
    [13, 14, 0.089, 0.065],
    [16, 17, 0.089, 0.065],
    [14, 15, 0.064, 0.04],
    [17, 18, 0.064, 0.04],
    [0, 1, 0.116, 0.103],
    [1, 2, 0.103, 0.113],
    [2, 3, 0.111, 0.08],
  ] as const;
  for (const _ of rules) field.capsules.push({ a: new V(), axis: new V(), inv: 0, top: 0, end: 0 });
  const scale = new V();
  function pose(bones: T.Bone[], size: number) {
    const hip = bones[0]!.matrixWorld;
    field.scale = Math.max(0.01, scale.setFromMatrixScale(hip).x * size);
    field.side.set(1, 0, 0).transformDirection(hip);
    field.back.set(0, 0, -1).transformDirection(hip);
    for (let i = 0; i < rules.length; i++) {
      const [a, b, top, end] = rules[i]!,
        c = field.capsules[i]!;
      const upper = legs[i]?.[0],
        lower = legs[i]?.[1];
      if (upper && lower) {
        c.a.copy(upper.center).applyMatrix4(bones[a]!.matrixWorld);
        c.axis.copy(lower.center).applyMatrix4(bones[a]!.matrixWorld).sub(c.a);
        c.top = upper.radius * scale.x;
        c.end = lower.radius * scale.x;
      } else {
        joint(bones, a, c.a);
        joint(bones, b, c.axis).sub(c.a);
        c.top = top * field.scale;
        c.end = end * field.scale;
      }
      c.inv = 1 / Math.max(1e-10, c.axis.lengthSq());
    }
    field.inner.length = 0;
  }
  return { pose, field };
}

/** Coarse particles follow the animated cut. Only their displacement is mapped
 * back, retaining the original folds, weights, topology and pick indices. */
function makePanel(mesh: T.Mesh, kind: FabricPanel, body?: T.SkinnedMesh) {
  const geo = mesh.geometry,
    p = geo.getAttribute('position'),
    normal = geo.getAttribute('normal');
  if (
    !geo.index ||
    !(p instanceof T.BufferAttribute) ||
    !(normal instanceof T.BufferAttribute) ||
    !(p.array instanceof Float32Array) ||
    !(normal.array instanceof Float32Array) ||
    p.itemSize !== 3 ||
    normal.itemSize !== 3 ||
    p.count !== normal.count ||
    p.count > 50000 ||
    geo.index.count > 300000 ||
    geo.index.count % 3 !== 0
  )
    return;
  const rest = p.array.slice(),
    normals = normal.array.slice(),
    used = [...new Set<number>(geo.index.array)];
  if (used.length < 12 || used.some((i) => i >= p.count)) return;
  const tube = kind === 'tube',
    w = tube ? 16 : 11,
    rows = 8;
  const bounds = new T.Box3(),
    tmp = new V();
  for (const i of used) bounds.expandByPoint(tmp.fromArray(rest, i * 3));
  const span = bounds.getSize(new V()),
    mid = bounds.getCenter(new V());
  if (!finite(span) || span.x < 0.01 || span.y < 0.01 || (tube && span.z < 0.01)) return;
  const cells = Array.from({ length: w * rows }, () => ({
    guide: new V(),
    prior: new V(),
    target: new V(),
    pos: new V(),
    prev: new V(),
    offset: new V(),
    mass: 0,
    total: 0,
  }));
  const at = (x: number, y: number) => cells[y * w + (x % w)]!;
  const indices = geo.getAttribute('skinIndex'),
    weights = geo.getAttribute('skinWeight');
  // Normalize each horizontal strip independently for flared, tapered panels.
  const limits = Array.from({ length: rows }, () => ({ min: Infinity, max: -Infinity }));
  const rowAt = (y: number) => limits[Math.round(clamp((bounds.max.y - y) / span.y) * (rows - 1))]!;
  if (!tube)
    for (const i of used) {
      const row = rowAt(p.getY(i)),
        x = p.getX(i);
      row.min = Math.min(row.min, x);
      row.max = Math.max(row.max, x);
    }
  const skin = mesh instanceof T.SkinnedMesh ? mesh : undefined;
  if (skin) {
    if (
      !skin.skeleton ||
      !indices ||
      !weights ||
      indices.count !== p.count ||
      weights.count !== p.count ||
      indices.itemSize !== 4 ||
      weights.itemSize !== 4
    )
      return;
    for (const i of used)
      for (let k = 0; k < 4; k++) {
        if (weights.getComponent(i, k) && !skin.skeleton.bones[indices.getComponent(i, k)]) return;
      }
  }
  const fit = tube && skin && mesh.name === 'skirt' && body ? createSkirtFit(body, geo.index, rest) : undefined;
  const surface: T.Vector3[] = [];
  for (const i of used) surface[i] = new V();
  const matrices = skin?.skeleton.bones.map(() => new T.Matrix4());
  let dqsPacked: Float64Array<ArrayBufferLike> = new Float64Array(0);
  const dqsMat = new T.Matrix4();
  const world = new T.Matrix4(),
    weighted = new T.Matrix4();
  const points = used.map((i) => {
    const v = tmp.fromArray(rest, i * 3);
    const strip = rowAt(v.y);
    const u = tube
      ? ((Math.atan2((v.x - mid.x) / span.x, (v.z - mid.z) / span.z) / (2 * Math.PI) + 1) % 1) * w
      : clamp((v.x - strip.min) / Math.max(0.0001, strip.max - strip.min)) * (w - 1);
    const height = clamp((bounds.max.y - v.y) / span.y),
      t = height * (rows - 1);
    const x = Math.min(tube ? w - 1 : w - 2, Math.floor(u)),
      y = Math.min(rows - 2, Math.floor(t));
    const a = u - x,
      b = t - y;
    const nodes = [at(x, y), at(x + 1, y), at(x, y + 1), at(x + 1, y + 1)];
    const mix = [(1 - a) * (1 - b), a * (1 - b), (1 - a) * b, a * b];
    for (let k = 0; k < 4; k++) nodes[k]!.total += mix[k]!;
    const free = clamp((height - (tube ? 0.15 : 0.055)) / (tube ? 0.18 : 0.24));
    return { i, nodes, mix, free: free * free * (3 - 2 * free), guide: new V(), inverse: new T.Matrix3() };
  });
  if (cells.some((c) => c.total < 1e-7)) return;
  type Node = (typeof cells)[number];
  const links: { a: Node; b: Node; k: number }[] = [];
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < w; x++) {
      const a = at(x, y);
      a.mass = clamp((y - (tube ? 1.1 : 0)) / 2);
      const link = (dx: number, dy: number, k: number) => {
        if (y + dy < rows && (tube || x + dx < w)) links.push({ a, b: at(x + dx, y + dy), k });
      };
      link(1, 0, 0.65);
      link(0, 1, 0.83);
      link(1, 1, 0.28);
      link(2, 0, 0.18);
      link(0, 2, 0.23);
    }
  const delta = new V(),
    vel = new V(),
    push = new V(),
    radial = new V(),
    motion = new V(),
    wind = new V();
  let ready = false,
    dirty = false;
  function restore() {
    ready = false;
    maxOffset = 0;
    contacts = 0;
    layerHits = 0;
    layerSamples = 0;
    if (!dirty) return;
    p.array.set(rest);
    normal.array.set(normals);
    p.needsUpdate = normal.needsUpdate = true;
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    dirty = false;
  }
  function project(field: ContactField, point: T.Vector3, free: number) {
    let hit = false;
    const caps = field.capsules;
    for (let i = 0; i < (tube ? 4 : caps.length); i++) {
      const c = caps[i]!;
      radial.subVectors(point, c.a);
      const t = clamp(radial.dot(c.axis) * c.inv);
      radial.addScaledVector(c.axis, -t);
      const r = c.top + (c.end - c.top) * t + 0.004 * field.scale,
        d = radial.lengthSq();
      if (d >= r * r) continue;
      if (d < 1e-12) radial.copy(field.back).multiplyScalar(1e-6);
      point.addScaledVector(radial, (r / radial.length() - 1) * free);
      hit = true;
    }
    if (!tube) {
      // Short-range, one-way contact with rear samples of the inner layer.
      const range = 0.068 * field.scale;
      for (const other of field.inner) {
        radial.subVectors(point, other);
        if (radial.lengthSq() > range * range) continue;
        const depth = radial.dot(field.back);
        const gap = 0.014 * field.scale - depth;
        if (gap > 0) {
          layerHits++;
          point.addScaledVector(field.back, gap * free);
          hit = true;
        }
      }
    }
    return hit;
  }
  function pose() {
    const done = measure('fabric guides');
    mesh.updateWorldMatrix(true, false);
    const dqsBaseW = skin && matrices ? getMeshDqsWeight(skin) : 0;
    const dqsLegOnly = skin && matrices ? getMeshDqsLegOnly(skin) : false;
    if (skin && matrices) {
      for (let i = 0; i < matrices.length; i++) {
        matrices[i]!.multiplyMatrices(skin.skeleton.bones[i]!.matrixWorld, skin.skeleton.boneInverses[i]!).multiply(skin.bindMatrix);
      }
      if (dqsBaseW > 1e-6) {
        dqsPacked = prepareSkeletonDualQuats(skin.skeleton, dqsPacked);
      }
      world.multiplyMatrices(mesh.matrixWorld, skin.bindMatrixInverse);
    }
    for (const c of cells) {
      c.prior.copy(c.guide);
      c.guide.setScalar(0);
    }
    for (const pt of points) {
      const { i, guide, mix, nodes, inverse } = pt;
      let transform = mesh.matrixWorld;
      if (matrices) {
        // Invert the blended linear map, not an individual dominant bone.
        const out = weighted.elements;
        out.fill(0);
        for (let k = 0; k < 4; k++) {
          const weight = weights.getComponent(i, k);
          if (!weight) continue;
          const m = matrices[indices.getComponent(i, k)]!.elements;
          for (let j = 0; j < 16; j++) out[j] = out[j]! + weight * m[j]!;
        }
        if (dqsBaseW > 1e-6 && skin) {
          const i0 = indices.getComponent(i, 0),
            i1 = indices.getComponent(i, 1),
            i2 = indices.getComponent(i, 2),
            i3 = indices.getComponent(i, 3);
          const w0 = weights.getComponent(i, 0),
            w1 = weights.getComponent(i, 1),
            w2 = weights.getComponent(i, 2),
            w3 = weights.getComponent(i, 3);
          const effW = effectiveVertexDqsWeight(dqsBaseW, dqsLegOnly, i0, i1, i2, i3, w0, w1, w2, w3);
          if (effW > 1e-6) {
            evalPackedDqsMatrix4(dqsPacked, i0, i1, i2, i3, w0, w1, w2, w3, dqsMat);
            dqsMat.multiply(skin.bindMatrix);
            const de = dqsMat.elements;
            for (let j = 0; j < 16; j++) out[j] = out[j]! * (1 - effW) + de[j]! * effW;
          }
        }
        transform = weighted.premultiply(world);
      }
      guide.fromArray(rest, i * 3).applyMatrix4(transform);
      inverse.setFromMatrix4(transform).invert();
      for (let k = 0; k < 4; k++) nodes[k]!.guide.addScaledVector(guide, mix[k]!);
    }
    for (const c of cells) c.guide.divideScalar(c.total);
    done();
  }
  let maxOffset = 0,
    contacts = 0,
    layerSamples = 0,
    layerHits = 0;
  const local = new T.Matrix4(),
    up = new V();
  function run(field: ContactField, steps: number, gustTime: number, direction: number, seat?: SeatPlane, wet = 0) {
    const fitting = fit?.prepare();
    if (!steps && !fitting) {
      restore();
      return;
    }
    pose();
    const scale = field.scale;
    contacts = 0;
    layerHits = 0;
    maxOffset = 0;
    layerSamples = 0;
    if (!steps) ready = false;
    const jump = ready && cells.some((c) => c.prior.distanceToSquared(c.guide) > (0.32 * scale) ** 2);
    if (!ready || jump) {
      for (const c of cells) {
        c.pos.copy(c.guide);
        c.prev.copy(c.guide);
        c.prior.copy(c.guide);
      }
      ready = true;
    }
    const end = measure('fabric solve');
    for (let step = 1; step <= steps; step++) {
      const breeze = direction * Math.sin((Math.PI * Math.max(0, gustTime - step * h)) / 0.85);
      for (const c of cells) {
        c.target.lerpVectors(c.prior, c.guide, step / steps);
        if (!c.mass) {
          c.pos.copy(c.target);
          c.prev.copy(c.target);
          continue;
        }
        vel.subVectors(c.pos, c.prev).multiplyScalar(0.934 - 0.05 * wet);
        c.prev.copy(c.pos);
        motion.subVectors(c.target, c.pos);
        const strength = tube ? 142 : 80;
        wind
          .copy(field.side)
          .multiplyScalar(breeze * 18)
          .addScaledVector(field.back, Math.abs(breeze) * (tube ? 4 : 12))
          .multiplyScalar(1 - 0.6 * wet);
        // Water is heavy.
        wind.y -= 1.45 + 1.6 * wet;
        c.pos
          .add(vel)
          .addScaledVector(motion, strength * h * h)
          .addScaledVector(wind, c.mass * scale * h * h);
      }
      for (let pass = 0; pass < 3; pass++) {
        for (const { a, b, k } of links) {
          const sum = a.mass + b.mass;
          if (!sum) continue;
          delta.subVectors(b.pos, a.pos);
          const len = delta.length();
          if (len < 1e-7) continue;
          const stiffness = (k * (len - a.target.distanceTo(b.target))) / (len * sum);
          a.pos.addScaledVector(delta, stiffness * a.mass);
          b.pos.addScaledVector(delta, -stiffness * b.mass);
        }
        for (const c of cells)
          if (c.mass) {
            push.subVectors(c.pos, c.target).clampLength(0, c.mass * scale * (tube ? 0.085 : 0.155));
            c.pos.copy(c.target).add(push);
            if (project(field, c.pos, c.mass)) {
              // Reduce sliding speed on contact without introducing another impulse.
              c.prev.lerp(c.pos, 0.24);
              contacts++;
            }
          }
      }
    }
    for (const c of cells) c.offset.subVectors(c.pos, c.guide);
    end();
    const write = measure('fabric surface');
    for (const pt of points) {
      const { free, guide, i, nodes, mix } = pt;
      const tmp = surface[i]!;
      tmp.copy(guide);
      if (!free) continue;
      for (let k = 0; k < 4; k++) tmp.addScaledVector(nodes[k]!.offset, mix[k]! * free);
      if (steps && project(field, tmp, free)) contacts++;
    }
    if (fitting) fit!.project(surface);
    // Press the underside against the same support used for the legs.
    // Ease past the front edge so the free hem can still hang down.
    if (seat && fit && mesh.parent) {
      local.copy(mesh.parent.matrixWorld).invert();
      up.setFromMatrixColumn(mesh.parent.matrixWorld, 1);
      for (const { free, i } of points) {
        if (!free) continue;
        const q = surface[i]!;
        tmp.copy(q).applyMatrix4(local);
        const gap = seat.height - tmp.y;
        if (gap > 0) q.addScaledVector(up, gap * seat.weight * free * (1 - T.MathUtils.smoothstep(tmp.z, seat.front, seat.front + 0.05)));
      }
    }
    for (const { free, guide, inverse, i } of points) {
      if (!free) continue;
      delta.subVectors(surface[i]!, guide);
      maxOffset = Math.max(maxOffset, delta.length());
      delta.applyMatrix3(inverse).clampLength(0, (tube ? 0.13 : 0.19) * free);
      if (!finite(delta)) {
        dirty = true;
        restore();
        write();
        return;
      }
      p.setXYZ(i, rest[3 * i]! + delta.x, rest[3 * i + 1]! + delta.y, rest[3 * i + 2]! + delta.z);
    }
    if (tube && steps) {
      for (let y = 1; y < rows; y++) for (let x = w / 4; x <= (3 * w) / 4; x++) field.inner.push(at(x, y).pos);
      layerSamples = field.inner.length;
    }
    p.needsUpdate = true;
    dirty = true;
    write();
    const endNormals = measure('fabric normals');
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    endNormals();
  }
  return {
    mesh,
    kind,
    run,
    restore,
    get stats() {
      return { particles: cells.length, contacts, maxOffset, layerSamples, layerHits };
    },
  };
}
type Panel = NonNullable<ReturnType<typeof makePanel>>;

export function createFabricMotion(bones: T.Bone[], size: number, beforeReset?: () => void, skin?: T.SkinnedMesh) {
  const panels: Panel[] = [];
  let disposed = false;
  let body: ReturnType<typeof createField> | undefined;
  let enabled = true,
    accumulator = 0,
    gustTime = 0,
    direction = 1,
    lastSteps = 0,
    resets = 0,
    wet = 0;
  function reset() {
    beforeReset?.();
    accumulator = 0;
    gustTime = 0;
    lastSteps = 0;
    resets++;
    for (const panel of panels) panel.restore();
  }
  function register(mesh: T.Mesh, kind: FabricPanel) {
    if (disposed || panels.some((p) => p.mesh === mesh || p.mesh.geometry === mesh.geometry)) return;
    if (kind !== 'tube' && kind !== 'back') throw Error('Unknown fabric panel');
    const panel = makePanel(mesh, kind, skin);
    if (!panel) return;
    body ??= createField(skin);
    panels.push(panel);
    panels.sort((a, b) => Number(a.kind === 'back') - Number(b.kind === 'back'));
    return () => {
      panel.restore();
      const i = panels.indexOf(panel);
      if (i >= 0) panels.splice(i, 1);
    };
  }
  function update(dt: number, held?: T.Mesh, seat?: SeatPlane) {
    if (!panels.length || !body) return;
    if (!Number.isFinite(dt) || dt < 0 || dt > 0.2) {
      reset();
      return;
    }
    if (dt === 0) return;
    // Keep the posed cut fitted without advancing particles or gusts.
    if (!enabled) {
      for (const panel of panels) if (panel.mesh !== held && panel.mesh.name === 'skirt') panel.run(body.field, 0, 0, 0, seat);
      return;
    }
    accumulator += dt;
    const steps = Math.min(24, Math.floor((accumulator + 1e-9) / h));
    if (!steps) return;
    lastSteps = steps;
    accumulator -= steps * h;
    const start = measure('fabric frame');
    body.pose(bones, size);

    for (const panel of panels) if (panel.mesh !== held) panel.run(body.field, steps, gustTime, direction, seat, wet);
    gustTime = Math.max(0, gustTime - steps * h);
    start();
  }
  return {
    register,
    reset,
    update,
    get count() {
      return panels.length;
    },
    get enabled() {
      return enabled;
    },
    enable(value: boolean) {
      if (value !== enabled) {
        reset();
        enabled = value;
      }
    },
    /** 0 dry, 1 dripping: how heavily it hangs. */
    weigh(wetness: number) {
      wet = wetness;
    },
    gust(side: 1 | -1 = 1) {
      if (!enabled || !panels.length) return false;
      direction = side;
      gustTime = 0.85;
      return true;
    },
    get stats() {
      return { enabled, lastSteps, resets, panels: panels.map((p) => ({ kind: p.kind, ...p.stats })) };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      reset();
      panels.length = 0;
      body = undefined;
    },
  };
}
export type FabricMotion = ReturnType<typeof createFabricMotion>;
