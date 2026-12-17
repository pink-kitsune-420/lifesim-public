import { Vector3 } from 'three';

export const MAX_FOLD_REPAIR_STEP = 0.0005;

// A morph or overlapping relief can push a triangle across its opposite edge.
// Project negative signed areas back onto the local tangent plane, with a small
// positive margin for rounding. The gradient distributes the minimum linearized
// correction over all three corners. Translate UV twins together.
export function repairFoldedFaces(
  p: Float32Array | number[],
  index: ArrayLike<number>,
  normals: Float32Array,
  refresh: (dirty: Uint8Array) => void,
  weld?: ArrayLike<number>,
  constrain?: (i: number, gradient: Vector3) => void,
  // Weld ids whose positions or normals may have changed in the last
  // refresh. Omit this for global refreshes and stateful constraints.
  changedWelds?: () => Uint8Array | undefined,
  // Optional scale-independent area support for elongated contact patches.
  minimumQuality = 0,
  maxPasses = weld ? 24 : 12,
  // Restrict the quality target only. All faces still get the winding check.
  qualityFace?: (i: number, j: number, k: number) => boolean,
) {
  const count = p.length / 3;
  const target = Number.isFinite(minimumQuality) ? Math.min(0.15, Math.max(0, minimumQuality)) / (2 * Math.sqrt(3)) : 0;
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    n = new Vector3(),
    face = new Vector3();
  const ab = new Vector3(),
    ac = new Vector3(),
    ga = new Vector3(),
    gb = new Vector3(),
    gc = new Vector3();
  const moves = new Map<number, Vector3>();
  const shift = (i: number, d: Vector3, s: number) => {
    if (!d.lengthSq()) return;
    const id = weld?.[i] ?? i;
    if (!moves.has(id)) moves.set(id, new Vector3());
    moves.get(id)!.addScaledVector(d, s);
  };
  let changed: Uint8Array | undefined;
  for (let pass = 0; pass < maxPasses; pass++) {
    moves.clear();
    for (let t = 0; t < index.length; t += 3) {
      const i = index[t]!,
        j = index[t + 1]!,
        k = index[t + 2]!;
      // Pass zero checks every face. An unchanged triangle with unchanged
      // normals passed the last check, or its gradient was fully constrained.
      if (changed && weld && !changed[weld[i]!] && !changed[weld[j]!] && !changed[weld[k]!]) continue;
      a.fromArray(p, i * 3);
      b.fromArray(p, j * 3);
      c.fromArray(p, k * 3);
      face.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
      n.fromArray(normals, i * 3)
        .add(ga.fromArray(normals, j * 3))
        .add(gb.fromArray(normals, k * 3));
      const dot = face.dot(n);
      const upright = dot >= 0 && (!weld || dot * dot >= 0.01 * face.lengthSq() * n.lengthSq());
      let deficit = 0;
      if (upright) {
        if (!target) continue;
        // q = 2√3 |AB × AC| / Σ edge². Grow thin faces in the local
        // tangent plane. Restore orientation first on a fold to avoid
        // pulling an inverted patch tighter.
        const sum = ab.lengthSq() + ac.lengthSq() + b.distanceToSquared(c);
        const area = face.length();
        if (area >= target * sum || (qualityFace && !qualityFace(i, j, k))) continue;
        deficit = target * sum - area;
        if (n.lengthSq() < 1e-16) n.copy(face);
      }
      n.normalize();
      gb.crossVectors(ac, n);
      gc.crossVectors(n, ab);
      ga.addVectors(gb, gc).negate();
      if (deficit > 0) {
        // Subtract the derivative of the target area. With a long,
        // immovable edge only the free corner can contribute.
        ga.addScaledVector(ab, 2 * target).addScaledVector(ac, 2 * target);
        gb.addScaledVector(ac, 2 * target).addScaledVector(ab, -4 * target);
        gc.addScaledVector(ab, 2 * target).addScaledVector(ac, -4 * target);
      }
      if (constrain) {
        constrain(i, ga);
        constrain(j, gb);
        constrain(k, gc);
      }
      const norm = ga.lengthSq() + gb.lengthSq() + gc.lengthSq();
      if (norm < 1e-14) continue;
      // Leave angular headroom for normal changes as contact settles.
      // Aim six degrees beyond edge-on even on very elongated faces.
      const step = deficit > 0 ? (1.03 * deficit) / norm : 0.025 + ((weld ? 0.105 * face.length() : 0) - face.dot(n)) / norm;
      shift(i, ga, step);
      shift(j, gb, step);
      shift(k, gc, step);
    }
    if (!moves.size) break;
    const dirty = new Uint8Array(weld ? count : 0);
    // Dynamic patches have no UV twins and need only the affected vertices.
    const apply = (i: number) => {
      const d = moves.get(weld?.[i] ?? i);
      if (!d) return;
      d.clampLength(0, MAX_FOLD_REPAIR_STEP);
      p[i * 3]! += d.x;
      p[i * 3 + 1]! += d.y;
      p[i * 3 + 2]! += d.z;
      if (weld) dirty[i] = 1;
    };
    if (weld) for (let i = 0; i < count; i++) apply(i);
    else for (const i of moves.keys()) apply(i);
    refresh(dirty);
    changed = changedWelds?.();
  }
}
