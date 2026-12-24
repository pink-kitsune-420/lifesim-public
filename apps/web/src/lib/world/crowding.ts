/** Closer than this, two people would be standing in each other. */
const ARM = 0.7;
/** Room for everyone where several stop at the same spot, such as a door they all came out of. Only as drawn here. */
export function spread<T extends { id: string; x: number; z: number }>(me: { id: string; x: number; z: number }, others: T[]): T[] {
  const placed = [me];
  for (const o of [...others].sort((a, b) => a.id.localeCompare(b.id))) {
    // Each time round it can only have been pushed into somebody further along.
    for (let tries = 0; tries < 4; tries++) {
      const by = placed.find((p) => Math.hypot(o.x - p.x, o.z - p.z) < ARM - 0.01);
      if (!by) break;
      const [dx, dz] = [o.x - by.x, o.z - by.z];
      const d = Math.hypot(dx, dz);
      // At the very same spot, both of them see the other on the side they would step to.
      const side = o.id < me.id ? -1 : 1;
      o.x = by.x + (d > 0.05 ? dx / d : side) * ARM;
      o.z = by.z + (d > 0.05 ? dz / d : 0) * ARM;
    }
    placed.push(o);
  }
  return others;
}
