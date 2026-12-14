// Keep the spatial hash's deterministic vertex order (including ties at seams).
// Group contiguous vertices into a binary hierarchy of bounds. Large colliders
// can then prune whole rows instead of visiting every cell inside their radius.
export function skinNearest(rest: Float32Array, order: Uint32Array) {
  const block = 16;
  let leaves = 1;
  while (leaves * block < order.length) leaves *= 2;
  const bounds = new Float32Array(12 * leaves);
  for (let node = leaves * 2 - 1; node > 0; node--) {
    const off = node * 6;
    if (node < leaves) {
      const child = off * 2;
      for (let k = 0; k < 3; k++) {
        bounds[off + k] = Math.min(bounds[child + k]!, bounds[child + k + 6]!);
        bounds[off + k + 3] = Math.max(bounds[child + k + 3]!, bounds[child + k + 9]!);
      }
      continue;
    }
    const start = (node - leaves) * block;
    const end = Math.min(start + block, order.length);
    for (let k = 0; k < 3; k++) {
      let lo = Infinity,
        hi = -Infinity;
      for (let j = start; j < end; j++) {
        const v = rest[order[j]! * 3 + k]!;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      bounds[off + k] = lo;
      bounds[off + k + 3] = hi;
    }
  }
  function lower(node: number, x: number, y: number, z: number) {
    const off = node * 6;
    const a = Math.max(0, bounds[off]! - x, x - bounds[off + 3]!);
    const b = Math.max(0, bounds[off + 1]! - y, y - bounds[off + 4]!);
    const c = Math.max(0, bounds[off + 2]! - z, z - bounds[off + 5]!);
    return a * a + b * b + c * c;
  }
  return ({ x, y, z }: { x: number; y: number; z: number }, radius: number) => {
    let best = -1,
      d2 = radius * radius;
    function visit(node: number) {
      if (node >= leaves) {
        const start = (node - leaves) * block;
        const end = Math.min(order.length, start + block);
        for (let j = start; j < end; j++) {
          const off = order[j]! * 3;
          const dx = rest[off]! - x,
            dy = rest[off + 1]! - y,
            dz = rest[off + 2]! - z;
          const d = dx * dx + dy * dy + dz * dz;
          if (d < d2 || (d === d2 && j < best)) {
            best = j;
            d2 = d;
          }
        }
        return;
      }
      const l = node * 2,
        r = l + 1;
      const a = lower(l, x, y, z),
        b = lower(r, x, y, z);
      if (a <= b) {
        if (a <= d2) visit(l);
        if (b <= d2) visit(r);
      } else {
        if (b <= d2) visit(r);
        if (a <= d2) visit(l);
      }
    }
    if (radius > 0 && lower(1, x, y, z) <= d2) visit(1);
    return { i: best < 0 ? -1 : order[best]!, d: Math.sqrt(d2) };
  };
}
