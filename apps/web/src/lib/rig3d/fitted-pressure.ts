import { BufferAttribute, MathUtils, Vector3, type BufferGeometry, type Mesh } from 'three';
import type { SkinContactSystem } from './skin-contacts';
import { garmentSourceIndices, torsoSourceLookup } from './universal-human-data';

/** One original torso vertex per point of a fitted panel in the same bind
 * frame. Use 0xffffffff for a loose or unsupported point. */
export interface FittedContact {
  skinVertices: Uint32Array;
  /** How much inward movement to follow, from rigid (0) to flexible (1). */
  compliance?: number;
  /** Fraction of tangential movement transferred to fabric, in [0,1]. */
  friction?: number;
}

type ContactField = Pick<SkinContactSystem, 'addDisplacement' | 'touchedCount'>;

function links(source: Uint16Array, garment: Uint16Array) {
  const map = torsoSourceLookup(source);
  const out = new Uint32Array(garment.length);
  for (let i = 0; i < out.length; i++) out[i] = map.get(garment[i]!) ?? 0xffffffff;
  return out;
}

// Keep a snug layer attached, then taper coupling across a loose fold.
const coupling = (distance: number) => 1 - MathUtils.smoothstep(distance, 0.012, 0.04);

// A dense patch may span several edges between the skin and lining.
// At that scale projecting every cloth point onto the skin can send
// consecutive rows in opposite directions as a spring moves. Measure
// using the original skin edges so opening a jacket cannot change this
// length. Only needed once, when the upper layers register for paint.
function supportSpans(geometry: BufferGeometry, body: Float32Array, ids: Uint16Array) {
  const indices = geometry.index?.array;
  if (!indices) return;
  const spans = new Float32Array(ids.length).fill(Infinity);
  for (let i = 0; i < indices.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = indices[i + k]!,
        b = indices[i + ((k + 1) % 3)]!;
      const x = 3 * ids[a]!,
        y = 3 * ids[b]!;
      const d = (body[x]! - body[y]!) ** 2 + (body[x + 1]! - body[y + 1]!) ** 2 + (body[x + 2]! - body[y + 2]!) ** 2;
      if (d > 0) {
        spans[a] = Math.min(spans[a]!, d);
        spans[b] = Math.min(spans[b]!, d);
      }
    }
  }
  for (let i = 0; i < spans.length; i++) spans[i] = Math.sqrt(spans[i]!);
  return spans;
}

/** An offset garment painted at its outer surface can inherit a very
 * different share of the spring and thigh transforms from its underlying
 * skin. Sample at the fitted source for a snug layer. No pose feedback. */
export function fittedPaintPoint(geometry: BufferGeometry, body: Float32Array, upper = false) {
  const ids = garmentSourceIndices(geometry);
  if (!ids) return;
  const spans = upper ? supportSpans(geometry, body, ids) : undefined;
  const skin = new Vector3(),
    pos = new Vector3();
  return (i: number, x: number, y: number, z: number) => {
    pos.set(x, y, z);
    if (i >= ids.length) return pos;
    skin.fromArray(body, ids[i]! * 3);
    const gap = skin.distanceTo(pos);
    // Follow the fitted skin up to one edge length. By three edge
    // lengths use the actual cloth point. Keep the absolute cutoff too.
    const follow = spans ? 1 - MathUtils.smoothstep(gap / spans[i]!, 1, 3) : 1;
    return pos.lerp(skin, coupling(gap) * follow);
  };
}

// Pressure and the posed elbow patch can touch the same GPU buffer.
// A buffer version changes even when a distant sleeve vertex was the
// only other edit. Save just the triples we wrote and their predecessors.
// Keep any newer fit in place and undo the remaining pressure exactly.
function temporaryVectors(attribute: BufferAttribute) {
  let triples = new Float32Array(0);
  let used = 0;
  function write(i: number, next?: Vector3) {
    if (used === triples.length) {
      const expanded = new Float32Array(Math.max(96, 2 * used));
      expanded.set(triples);
      triples = expanded;
    }
    triples[used++] = attribute.getX(i);
    triples[used++] = attribute.getY(i);
    triples[used++] = attribute.getZ(i);
    if (next) attribute.setXYZ(i, next.x, next.y, next.z);
    // Read back the rounded Float32 values, so a later comparison is exact.
    triples[used++] = attribute.getX(i);
    triples[used++] = attribute.getY(i);
    triples[used++] = attribute.getZ(i);
  }
  function restore(indices: readonly number[]) {
    let changed = false;
    let j = 0;
    for (const i of indices) {
      if (attribute.getX(i) === triples[j + 3] && attribute.getY(i) === triples[j + 4] && attribute.getZ(i) === triples[j + 5]) {
        attribute.setXYZ(i, triples[j]!, triples[j + 1]!, triples[j + 2]!);
        changed = true;
      }
      j += 6;
    }
    used = 0;
    if (changed) attribute.needsUpdate = true;
  }
  return { write, restore };
}

// Ordered face neighbours, built only on the first touch. A change to a
// vertex can only affect its incident faces and their other corners.
function normalPatch(geo: BufferGeometry, p: BufferAttribute, n: BufferAttribute) {
  const start = new Uint32Array(p.count + 1);
  const index = geo.index;
  const length = index?.count ?? p.count;
  const vertex = (k: number) => (index ? index.getX(k) : k);
  for (let i = 0; i < length; i++) start[vertex(i) + 1]! += 2;
  for (let i = 1; i < start.length; i++) start[i]! += start[i - 1]!;
  const pairs = new Uint32Array(start[p.count]!);
  const cursor = start.slice();
  for (let k = 0; k + 2 < length; k += 3) {
    for (let t = 0; t < 3; t++) {
      const id = vertex(k + t);
      pairs[cursor[id]!++] = vertex(k + ((t + 1) % 3));
      pairs[cursor[id]!++] = vertex(k + ((t + 2) % 3));
    }
  }
  const seen = new Uint8Array(p.count);
  const ring: number[] = [];
  const patch = temporaryVectors(n);
  function mark(i: number) {
    if (seen[i]) return;
    ring.push(i);
    seen[i] = 1;
  }
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    sum = new Vector3();
  return {
    write(changed: number[]) {
      for (const i of changed) {
        mark(i);
        for (let j = start[i]!; j < start[i + 1]!; j++) mark(pairs[j]!);
      }
      for (const i of ring) {
        a.fromBufferAttribute(p, i);
        sum.set(0, 0, 0);
        for (let j = start[i]!; j < start[i + 1]!; j += 2) {
          b.fromBufferAttribute(p, pairs[j]!).sub(a);
          c.fromBufferAttribute(p, pairs[j + 1]!).sub(a);
          sum.add(b.cross(c));
        }
        patch.write(i, sum.lengthSq() > 1e-24 ? sum.normalize() : undefined);
      }
      n.needsUpdate = true;
    },
    restore() {
      patch.restore(ring);
      for (const i of ring) seen[i] = 0;
      ring.length = 0;
    },
  };
}

/** Pressure is applied after fitted offsets and manipulation. Restore just
 * those points before the next shape writer runs, including a direct grip,
 * slider refit or release. No accumulation on paused or repeated frames. */
export function createFittedPressure(body: BufferGeometry, source: Uint16Array) {
  const panels = new Map<BufferGeometry, ReturnType<typeof panel>>();
  const delta = new Vector3(),
    gap = new Vector3(),
    point = new Vector3();
  let active = false;
  function panel(mesh: Mesh, custom?: FittedContact) {
    const geo = mesh.geometry;
    const src = garmentSourceIndices(geo);
    if (custom && (!(custom.skinVertices instanceof Uint32Array) || custom.skinVertices.some((i) => i !== 0xffffffff && i >= source.length))) {
      throw Error('Expected original skin vertex indices or 0xffffffff');
    }
    let indices = custom?.skinVertices.slice();
    const compliance = custom?.compliance ?? 0.74;
    const friction = custom?.friction ?? 0.55;
    const p = geo.getAttribute('position'),
      n = geo.getAttribute('normal');
    if (
      !(
        p instanceof BufferAttribute &&
        n instanceof BufferAttribute &&
        p.itemSize === 3 &&
        n.itemSize === 3 &&
        p.count === n.count &&
        p.array instanceof Float32Array &&
        n.array instanceof Float32Array
      ) ||
      (indices?.length ?? src?.length) !== p.count ||
      ![compliance, friction].every((t) => Number.isFinite(t) && t >= 0 && t <= 1)
    )
      throw Error('Expected a fitted panel with float positions, normals and one skin link per vertex');
    const positions = p;
    const changes: number[] = [];
    const patch = temporaryVectors(positions);
    let normals: ReturnType<typeof normalPatch> | undefined;

    return {
      restore() {
        if (!changes.length) return;
        patch.restore(changes);
        normals!.restore();
        changes.length = 0;
      },
      follow(contacts: ContactField) {
        if (!mesh.visible || mesh.geometry !== geo || geo.getAttribute('position') !== positions || geo.getAttribute('normal') !== n) return;
        indices ??= links(source, src!);
        const skin = body.getAttribute('position');
        for (let i = 0; i < indices.length; i++) {
          const j = indices[i]!;
          if (j >= source.length || !contacts.addDisplacement(j, delta.set(0, 0, 0)) || delta.lengthSq() < 1e-16) continue;
          // Infer the gap before compression from the actual panel and skin.
          // A lifted hem or open jacket can move out of range altogether.
          point.fromBufferAttribute(positions, i);
          gap.fromBufferAttribute(skin, j).sub(delta).sub(point).negate();
          const distance = gap.length();
          const gain = coupling(distance);
          if (gain <= 0) continue;
          if (distance > 1e-6) gap.multiplyScalar(1 / distance);
          else gap.fromBufferAttribute(n, i).normalize();
          const normal = gap.dot(delta);
          // In compression, material can bridge a dent. When the surface
          // rises, keep some of the original clearance rather than crossing it.
          const travel = normal > 0 ? Math.max(compliance * normal, normal - distance * 0.4) : compliance * normal;
          delta
            .multiplyScalar(friction)
            .addScaledVector(gap, travel - friction * normal)
            .multiplyScalar(gain);
          if (delta.lengthSq() < 1e-16) continue;
          changes.push(i);
          patch.write(i, point.add(delta));
        }
        if (!changes.length) return;
        positions.needsUpdate = true;
        normals ??= normalPatch(geo, positions, n);
        normals.write(changes);
        active = true;
      },
    };
  }
  function restore() {
    if (!active) return;
    for (const p of panels.values()) p.restore();
    active = false;
  }
  return {
    register(mesh: Mesh, custom?: FittedContact) {
      const geo = mesh.geometry;
      if (panels.has(geo)) throw Error('Expected a separate fitted geometry');
      const binding = panel(mesh, custom);
      panels.set(geo, binding);
      return () => {
        if (panels.get(geo) === binding) {
          binding.restore();
          panels.delete(geo);
        }
      };
    },
    restore,
    follow(contacts: ContactField | null) {
      restore();
      if (!contacts?.touchedCount()) return;
      for (const p of panels.values()) p.follow(contacts);
    },
    dispose() {
      restore();
      panels.clear();
    },
  };
}
