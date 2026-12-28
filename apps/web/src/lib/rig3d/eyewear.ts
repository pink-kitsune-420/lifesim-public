import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Fit in head-local space, independently of gaze and blink. Rims and lenses
// share the same outline so the frame closes even on a swept outer corner.
export function buildEyewear(
  style: string,
  left: T.Vector3,
  right: T.Vector3,
  headRadius: number,
  opticFront: number | undefined,
  trackGeo: <G extends T.BufferGeometry>(g: G) => G,
  trackMat: <M extends T.Material>(m: M) => M,
) {
  const group = new T.Group();
  group.name = 'glasses_group';
  const shield = opticFront !== undefined;
  const round = style === 'round';
  const swept = style === 'cat-eye';
  const dark = style === 'sunglasses' || style === 'shades';
  const frame = trackMat(new T.MeshStandardMaterial({ color: '#272b36', roughness: 0.28, metalness: 0.65 }));
  const lens = trackMat(
    new T.MeshPhysicalMaterial({
      color: dark ? '#172941' : '#e8f2ff',
      transparent: true,
      opacity: dark ? 0.79 : 0.16,
      depthWrite: false,
      roughness: 0.05,
      clearcoat: 1,
    }),
  );
  const mid = left.clone().lerp(right, 0.5);
  const spacing = Math.max(0.052, Math.abs(left.x - right.x));
  const z = shield ? opticFront + 0.006 : Math.max(left.z, right.z) + 0.028;
  const w = spacing * (shield ? 0.94 : round ? 0.27 : 0.317);
  const h = spacing * (shield ? 0.37 : round ? 0.27 : 0.222);
  const center = spacing / 2 + 0.002;
  const v = (x: number, y: number, depth = z) => new T.Vector3(mid.x + x, mid.y + y, depth);
  const wire = (name: string, points: T.Vector3[], radius: number, closed = false) => {
    const path = new T.CatmullRomCurve3(points, closed);
    const geo = trackGeo(new T.TubeGeometry(path, closed ? points.length : 10, radius, 8, closed));
    const part = new T.Mesh(geo, frame);
    part.name = name;
    group.add(part);
  };
  const shape = (t: number) => (round || swept ? t : Math.sign(t) * Math.pow(Math.abs(t), 0.51));
  function outline(side: number, angle: number) {
    const x = shape(Math.cos(angle));
    const y = shape(Math.sin(angle));
    const lift = swept ? 0.32 * (side ? side * x : x * x) : 0;
    return v(side * center + w * x, h * (y + lift));
  }
  for (const side of shield ? [0] : [-1, 1]) {
    const ring = Array.from({ length: 32 }, (_, i) => outline(side, (i * Math.PI) / 16));
    const geometry = trackGeo(new T.BufferGeometry().setFromPoints([v(side * center, 0), ...ring]));
    geometry.setIndex(ring.flatMap((_, i) => [0, i + 1, ((i + 1) % ring.length) + 1]));
    geometry.computeVertexNormals();
    const glass = new T.Mesh(geometry, lens);
    glass.name = 'glasses_lens_' + side;
    group.add(glass);
    wire('glasses_rim_' + side, ring, round ? 0.0018 : 0.002, true);
  }
  for (const side of [-1, 1]) {
    const hinge = outline(shield ? 0 : side, side > 0 ? 0 : Math.PI);
    const temple = side * Math.max(0.88 * headRadius, Math.abs(hinge.x - mid.x));
    wire('glasses_arm_' + side, [hinge, v(temple, 0.003, z - 0.013), v(temple, 0.004, 0.012), v(temple, -0.004, -0.006)], 0.0014);
  }
  if (!shield) wire('glasses_bridge', [outline(-1, 0), v(0, h * 0.2, z + 0.002), outline(1, Math.PI)], 0.0015);
  return group;
}

/** For somebody in the street: the frame as one piece and the lenses as another, instead of a piece for every wire. */
export function joinEyewear(group: T.Object3D, trackGeo: <G extends T.BufferGeometry>(g: G) => G): void {
  const byLook = new Map<T.Material, T.Mesh[]>();
  for (const part of group.children)
    if (part instanceof T.Mesh) byLook.set(part.material as T.Material, [...(byLook.get(part.material as T.Material) ?? []), part]);
  for (const [look, parts] of byLook) {
    if (parts.length < 2) continue;
    const joined = mergeGeometries(parts.map((p) => p.geometry as T.BufferGeometry));
    if (!joined) continue;
    const mesh = new T.Mesh(trackGeo(joined), look);
    mesh.name = parts[0]!.name.startsWith('glasses_lens') ? 'glasses_lenses' : 'glasses_frame';
    group.remove(...parts);
    group.add(mesh);
  }
}
