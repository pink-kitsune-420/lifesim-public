import * as T from 'three';
import { createContactReader } from './contact-reader';

// A bent shin pulls the weighted hem through the knee. Bound the drawn
// skin with supporting planes in thigh space so the cloth follows that
// bend even when secondary motion is off.
export function createSkirtFit(skin: T.SkinnedMesh, cut: T.BufferAttribute, rest: Float32Array) {
  const { bones, boneInverses } = skin.skeleton;
  const g = skin.geometry,
    idx = g.attributes.skinIndex,
    pos = g.attributes.position;
  if (!idx || !pos || !g.index) return;
  const ids = [...new Set(g.index.array)];
  const sample = createContactReader(),
    v = new T.Vector3();
  function section(side: string, lateral = false) {
    const sign = side === 'l' ? 1 : -1;
    const upper = bones.findIndex((b) => b.name === side + 'Thigh');
    const lower = bones.findIndex((b) => b.name === side + 'Shin');
    if (upper < 0 || lower < 0) return;
    const thigh = bones[upper]!,
      shin = bones[lower]!;
    const length = shin.position.length();
    const vertices = ids.filter((i) => {
      const k = idx!.getX(i);
      if (k !== upper && k !== lower) return false;
      v.fromBufferAttribute(pos!, i).applyMatrix4(skin.bindMatrix).applyMatrix4(boneInverses[upper]!);
      return lateral ? v.y < -0.08 * length && v.y > -0.82 * length : v.y < -0.15 * length && v.y > -1.32 * length;
    });
    if (!vertices.length) return;
    const front = new T.Vector3(),
      local = new T.Matrix4(),
      bind = new T.Matrix4();
    // For each slope, maximize z + ax + by on the drawn leg.
    // Each resulting plane lies outside every sampled triangle.
    const planes: { x: number; y: number; h: number }[] = [];
    for (let i = -6; i <= 6; i++) for (let j = -3; j <= 3; j++) planes.push({ x: i / 3, y: j / 4, h: 0 });
    // A triangle facing sideways needs a support plane across the outer
    // thigh. Rotate the query frame so +Z is its outward direction.
    const outer = new T.Matrix4().makeRotationY((-sign * Math.PI) / 2);
    let amount = 0;
    function prepare(read: ReturnType<typeof sample>) {
      const shinBend = T.MathUtils.smoothstep(1 - Math.abs(shin.quaternion.w), 0.004, 0.065);
      // Forward thigh swing during walk/run extends straight ahead with little knee bend; drive skirt fit from both.
      const thighBend = T.MathUtils.smoothstep(1 - Math.abs(thigh.quaternion.w), 0.002, 0.035);
      amount = Math.max(shinBend, thighBend);
      if (!amount) return false;
      local.copy(thigh.matrixWorld).invert();
      if (lateral) local.premultiply(outer);
      bind.multiplyMatrices(local, skin.matrixWorld);
      front.setFromMatrixColumn(thigh.matrixWorld, lateral ? 0 : 2);
      if (lateral) front.multiplyScalar(sign);
      for (const plane of planes) plane.h = -Infinity;
      for (const i of vertices) {
        read(i, v).applyMatrix4(bind);
        for (const p of planes) p.h = Math.max(p.h, v.z + p.x * v.x + p.y * v.y);
      }
      return true;
    }

    type Node = { i: number; p: T.Vector3; lift: number; next: number; links: Set<Node> };
    const nodes = new Map<number, Node>();
    function node(i: number) {
      let n = nodes.get(i);
      if (!n) nodes.set(i, (n = { i, p: new T.Vector3(), lift: 0, next: 0, links: new Set<Node>() }));
      return n;
    }
    const faces: ReturnType<typeof node>[][] = [];
    for (let f = 0; f < cut.count; f += 3) {
      const ids = [cut.getX(f), cut.getX(f + 1), cut.getX(f + 2)];
      if (
        !ids.every((i) => {
          const x = sign * rest[i * 3]!;
          return lateral ? x > sign * thigh.position.x && Math.abs(rest[3 * i + 2]!) < length * 0.23 : rest[i * 3 + 2]! > 0.015 && x > 0;
        })
      )
        continue;
      const face = ids.map(node);
      for (const a of face) for (const b of face) if (a !== b) a.links.add(b);
      faces.push(face);
    }
    function project(world: T.Vector3[]) {
      if (!amount) return;
      for (const n of nodes.values()) {
        n.p.copy(world[n.i]!).applyMatrix4(local);
        n.lift = 0;
      }
      // Choose a supporting plane at the centroid, then keep all three
      // corners on its outer side. Blend nearly tied planes across motion.
      for (const face of faces) {
        const a = face[0]!.p,
          b = face[1]!.p,
          c = face[2]!.p;
        const x = (a.x + b.x + c.x) / 3,
          y = (a.y + b.y + c.y) / 3;
        if (lateral ? -y < length * 0.19 || -y > length * 0.73 : -y < length * 0.27 || -y > length * 1.4) continue;
        let top = Infinity;
        for (const p of planes) top = Math.min(top, p.h - p.x * x - p.y * y);
        let sum = 0,
          h = 0,
          u = 0,
          w = 0;
        for (const p of planes) {
          const diff = top + 0.006 - (p.h - p.x * x - p.y * y);
          if (diff <= 0) continue;
          const weight = diff * diff;
          sum += weight;
          h += p.h * weight;
          u += p.x * weight;
          w += p.y * weight;
        }
        for (const n of face) {
          const q = n.p;
          n.lift = Math.max(n.lift, (h - u * q.x - w * q.y) / sum + 0.0055 - q.z);
        }
      }
      // Carry tension into adjacent rows while preserving the support
      // required at each vertex. Smooth displacement, not the original cut.
      for (let pass = 0; pass < 4; pass++) {
        for (const n of nodes.values()) {
          let tension = 0;
          for (const other of n.links) tension += other.lift;
          n.next = Math.max(n.lift, tension / n.links.size);
        }
        for (const n of nodes.values()) n.lift = n.next;
      }
      for (const n of nodes.values()) {
        if (n.lift > 0)
          world[n.i]!.addScaledVector(
            front,
            n.lift *
              amount *
              (lateral
                ? T.MathUtils.smoothstep(-n.p.y / length, 0.15, 0.28) * (1 - T.MathUtils.smoothstep(-n.p.y / length, 0.6, 0.8))
                : T.MathUtils.smoothstep(-n.p.y / length, 0.16, 0.38)),
          );
      }
    }
    return { prepare, project };
  }
  const l = section('l'),
    r = section('r'),
    leftSide = section('l', true),
    rightSide = section('r', true);
  if (!l || !r) return;
  return {
    prepare() {
      const read = sample(skin);
      const left = l.prepare(read),
        right = r.prepare(read);
      leftSide?.prepare(read);
      rightSide?.prepare(read);
      return left || right;
    },
    project(world: T.Vector3[]) {
      l.project(world);
      r.project(world);
      leftSide?.project(world);
      rightSide?.project(world);
    },
  };
}
