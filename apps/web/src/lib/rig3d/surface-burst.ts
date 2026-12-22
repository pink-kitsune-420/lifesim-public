import * as THREE from 'three';

export interface FilmFragment {
  start: THREE.Vector3;
  velocity: THREE.Vector3;
  radius: number;
  impact?: {
    surface: THREE.Mesh;
    geometry: THREE.BufferGeometry;
    index: THREE.BufferAttribute;
    face: [number, number, number];
    weights: THREE.Vector3;
    flight: number;
    partner: boolean;
  };
}

export function projectile(fragment: FilmFragment, seconds: number, out: THREE.Vector3) {
  out.copy(fragment.start).addScaledVector(fragment.velocity, seconds);
  out.y -= 4.905 * seconds * seconds;
  return out;
}

type Segment = { path: FilmFragment; ray: THREE.Ray; length: number; time: number; stamp: number };

// Sweep ballistic segments against a snapshot of the posed triangles at
// rupture. Bin the short paths instead of building an acceleration structure
// for every triangle on every frame. Once hit, use the moving triangle.
export function traceFilm(paths: FilmFragment[], targets: { mesh?: THREE.Mesh; partner: boolean }[]) {
  const dt = 1 / 90;
  const grid = new Map<number, Segment[]>();
  const cell = (d: number) => Math.floor(d * 25);
  const key = (x: number, y: number, z: number) => (x * 4096 + y) * 4096 + z;
  const a = new THREE.Vector3(),
    b = new THREE.Vector3();
  const bounds = new THREE.Box3();
  for (const path of paths) {
    a.copy(path.start);
    bounds.expandByPoint(a);
    for (let i = 0; i < 32; i++) {
      projectile(path, (i + 1) * dt, b);
      bounds.expandByPoint(b);
      const length = a.distanceTo(b);
      if (length > 1e-8) {
        const ray = new THREE.Ray(a.clone(), b.clone().sub(a).normalize());
        const seg: Segment = { path, ray, length, time: i * dt, stamp: -1 };
        for (let x = cell(Math.min(a.x, b.x)); x <= cell(Math.max(a.x, b.x)); x++)
          for (let y = cell(Math.min(a.y, b.y)); y <= cell(Math.max(a.y, b.y)); y++)
            for (let z = cell(Math.min(a.z, b.z)); z <= cell(Math.max(a.z, b.z)); z++) {
              const k = key(x, y, z);
              let bin = grid.get(k);
              if (!bin) grid.set(k, (bin = []));
              bin.push(seg);
            }
      }
      a.copy(b);
    }
  }
  let stamp = 0;
  const tri = new THREE.Triangle(),
    hit = new THREE.Vector3(),
    box = new THREE.Box3();
  for (const { mesh, partner } of targets) {
    if (!mesh?.visible) continue;
    const geometry = mesh.geometry,
      index = geometry.index;
    if (!index) continue;
    const verts = geometry.getAttribute('position').count;
    const visited = new Uint8Array(verts);
    const cache = new Float32Array(verts * 3);
    const vertex = (i: number, out: THREE.Vector3) => {
      if (!visited[i]) {
        mesh
          .getVertexPosition(i, out)
          .applyMatrix4(mesh.matrixWorld)
          .toArray(cache, i * 3);
        visited[i] = 1;
      }
      return out.fromArray(cache, i * 3);
    };
    for (let i = 0; i < index.count; i += 3) {
      const ia = index.getX(i),
        ib = index.getX(i + 1),
        ic = index.getX(i + 2);
      vertex(ia, tri.a);
      vertex(ib, tri.b);
      vertex(ic, tri.c);
      box.makeEmpty().expandByPoint(tri.a).expandByPoint(tri.b).expandByPoint(tri.c);
      if (!bounds.intersectsBox(box)) continue;
      box.intersect(bounds);
      stamp++;
      for (let x = cell(box.min.x); x <= cell(box.max.x); x++)
        for (let y = cell(box.min.y); y <= cell(box.max.y); y++)
          for (let z = cell(box.min.z); z <= cell(box.max.z); z++) {
            const bin = grid.get(key(x, y, z));
            if (!bin) continue;
            for (const seg of bin) {
              const path = seg.path;
              if (seg.stamp === stamp || (path.impact && seg.time >= path.impact.flight)) continue;
              seg.stamp = stamp;
              if (!seg.ray.intersectTriangle(tri.a, tri.b, tri.c, true, hit)) continue;
              const distance = seg.ray.origin.distanceTo(hit);
              if (distance > seg.length) continue;
              const flight = seg.time + (distance / seg.length) * dt;
              if (path.impact && flight >= path.impact.flight) continue;
              const weights = tri.getBarycoord(hit, new THREE.Vector3());
              if (weights) path.impact = { surface: mesh, geometry, index, face: [ia, ib, ic], weights, flight, partner };
            }
          }
    }
  }
}
